// Visual mode for LaTeX: the source stays the document, but markup is drawn the way it will look.
// Headings get heading styles, \textbf/\emph and friends are shown bold/italic without their
// braces, list items get bullets or numbers, maths is rendered with KaTeX, images are shown and
// \cite/\ref become chips. Anything the cursor or selection touches shows its plain source again.
import { StateField, type EditorState, type Extension, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';

type Katex = typeof import('katex').default;
let katex: Katex | null = null;
let katexLoading: Promise<Katex> | null = null;
// mhchem adds \ce{…} for chemistry (formulas, reactions, ions) to KaTeX.
const loadKatex = () => (katexLoading ||= Promise.all([import('katex'), import('katex/dist/katex.min.css'), import('katex/contrib/mhchem')]).then(([m]) => (katex = m.default)));

interface Tok {
  kind: 'heading' | 'fmt' | 'item' | 'env' | 'imath' | 'dmath' | 'image' | 'chip' | 'title' | 'tablebtn';
  from: number; to: number;
  /** Inner content range (heading, fmt, title) */
  a?: number; b?: number;
  cls?: string; level?: number; label?: string; tex?: string; path?: string; display?: boolean;
  cmd?: string; keys?: string[]; style?: string;
}

// xcolor's base and common dvipsnames colours, as CSS.
const XCOLOR: Record<string, string> = {
  red: '#e00', green: '#0a0', blue: '#00e', cyan: '#0bb', magenta: '#d0d', yellow: '#dd0', black: '#000', white: '#fff',
  gray: '#808080', darkgray: '#404040', lightgray: '#bfbfbf', brown: '#a0522d', lime: '#7c0', olive: '#808000', orange: '#f80',
  pink: '#ff69b4', purple: '#8b008b', teal: '#008080', violet: '#7f00ff',
  ForestGreen: '#228b22', NavyBlue: '#000080', RoyalBlue: '#4169e1', Maroon: '#800000', BrickRed: '#b6321c', Orchid: '#da70d6',
  Emerald: '#00a99d', Goldenrod: '#daa520', Mahogany: '#a9341f', MidnightBlue: '#191970', OliveGreen: '#556b2f', Plum: '#8e4585',
  RedOrange: '#ff5349', SkyBlue: '#87ceeb', Turquoise: '#40e0d0', Periwinkle: '#7e83c9', Gray: '#808080', Black: '#000', White: '#fff',
};

/** A CSS colour for an xcolor expression ("red", "blue!30", "red!50!black", a \definecolor name); null if unknown. */
export function xcolorCss(expr: string, defs: Record<string, string>, model?: string): string | null {
  const e = expr.trim();
  if (model) {
    const m = model.toLowerCase();
    const n = e.split(/\s*,\s*/).map(Number);
    if (m === 'html' && /^[0-9a-f]{6}$/i.test(e)) return '#' + e;
    if (m === 'rgb' && n.length === 3 && n.every((x) => x >= 0 && x <= 1)) return `rgb(${n.map((x) => Math.round(x * 255)).join(',')})`;
    if (m === 'rgb' && n.length === 3) return `rgb(${n.join(',')})`; // RGB lower-cased
    if (m === 'gray' && n.length === 1) return `rgb(${Array(3).fill(Math.round(n[0] * 255)).join(',')})`;
    return null;
  }
  const parts = e.split('!');
  const base = (n: string) => (Object.hasOwn(defs, n) ? defs[n] : Object.hasOwn(XCOLOR, n) ? XCOLOR[n] : null);
  let col = base(parts[0]);
  if (!col) return null;
  for (let i = 1; i < parts.length; i += 2) {
    const pct = Math.max(0, Math.min(100, Number(parts[i])));
    if (Number.isNaN(pct)) return null;
    const other = parts[i + 1] !== undefined ? base(parts[i + 1]) : '#fff';
    if (!other) return null;
    col = `color-mix(in srgb, ${col} ${pct}%, ${other})`;
  }
  return col;
}

const HEAD: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, subparagraph: 5 };
const FMT: Record<string, string> = {
  textbf: 'cm-vis-b', textit: 'cm-vis-i', emph: 'cm-vis-i', textsl: 'cm-vis-i', texttt: 'cm-vis-tt', underline: 'cm-vis-u',
  textsc: 'cm-vis-sc', textsf: 'cm-vis-sf', textrm: '', textup: '', textmd: '', textnormal: '',
  caption: 'cm-vis-caption', footnote: 'cm-vis-footnote', url: 'cm-vis-url', href: '',
};
/** Layout commands that matter to TeX but not to reading: shown faded. */
const QUIET = /^(centering|raggedright|raggedleft|maketitle|tableofcontents|listoffigures|listoftables|noindent|newpage|clearpage|cleardoublepage|pagebreak|linebreak|bigskip|medskip|smallskip|hfill|vfill|par|appendix|printbibliography|bibliography|bibliographystyle|vspace|hspace|label)$/;
const REFS = /^(cite[pt]?|citet|citep|citeauthor|citeyear|parencite|textcite|autocite|footcite|nocite|ref|eqref|autoref|cref|Cref|pageref|nameref|vref)$/;
const DMATH_ENVS = /^(equation|align|gather|multline|flalign|eqnarray|displaymath|math)\*?$/;
const LISTS = /^(itemize|enumerate|description)$/;

/** Index of the brace that closes the one at `open` (which must be `{`), or -1. */
function closeBrace(s: string, open: number, limit = 4000): number {
  let depth = 0;
  for (let i = open, end = Math.min(s.length, open + limit); i < end; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === '%') { const nl = s.indexOf('\n', i); if (nl < 0) return -1; i = nl; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

/** Skip an optional [..] argument starting at i. */
function skipOpt(s: string, i: number): number {
  if (s[i] !== '[') return i;
  let depth = 0;
  for (let k = i; k < s.length && k < i + 500; k++) {
    if (s[k] === '[') depth++;
    else if (s[k] === ']' && --depth === 0) return k + 1;
  }
  return i;
}

const cache = new WeakMap<Text, { toks: Tok[]; macros: Record<string, string> }>();

function scan(doc: Text) {
  const hit = cache.get(doc);
  if (hit) return hit;
  const s = doc.toString();
  const toks: Tok[] = [];
  const macros: Record<string, string> = {};
  for (const m of s.matchAll(/\\(?:re)?newcommand\*?\s*\{?\\([A-Za-z]+)\}?\s*(?:\[(\d)\])?\s*\{/g)) {
    const open = m.index! + m[0].length - 1, close = closeBrace(s, open);
    if (close > 0) macros['\\' + m[1]] = s.slice(open + 1, close);
  }
  const colors: Record<string, string> = {};
  for (const m of s.matchAll(/\\definecolor\s*\{([^}]+)\}\s*\{([^}]+)\}\s*\{([^}]+)\}/g)) { const c = xcolorCss(m[3], colors, m[2]); if (c) colors[m[1].trim()] = c; }
  for (const m of s.matchAll(/\\colorlet\s*\{([^}]+)\}\s*\{([^}]+)\}/g)) { const c = xcolorCss(m[2], colors); if (c) colors[m[1].trim()] = c; }
  for (const m of s.matchAll(/\\DeclareMathOperator(\*?)\s*\{\\([A-Za-z]+)\}\s*\{([^}]*)\}/g)) macros['\\' + m[2]] = `\\operatorname${m[1]}{${m[3]}}`;
  const begin = /\\begin\{document\}/.exec(s);
  let i = begin ? begin.index + begin[0].length : 0;
  const lists: { kind: string; n: number }[] = [];
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '%') { const nl = s.indexOf('\n', i); i = nl < 0 ? n : nl; continue; }
    if (c === '$') {
      const dbl = s[i + 1] === '$';
      const close = dbl ? s.indexOf('$$', i + 2) : findDollar(s, i + 1);
      if (close < 0) { i++; continue; }
      const end = close + (dbl ? 2 : 1);
      const tex = s.slice(i + (dbl ? 2 : 1), close);
      if (dbl) pushDisplay(doc, toks, i, end, tex); else if (!tex.includes('\n\n')) toks.push({ kind: 'imath', from: i, to: end, tex });
      i = end; continue;
    }
    if (c !== '\\') { i++; continue; }
    const nx = s[i + 1];
    if (nx === '(' || nx === '[') {
      const close = s.indexOf(nx === '(' ? '\\)' : '\\]', i + 2);
      if (close < 0) { i += 2; continue; }
      const tex = s.slice(i + 2, close);
      if (nx === '(') toks.push({ kind: 'imath', from: i, to: close + 2, tex }); else pushDisplay(doc, toks, i, close + 2, tex);
      i = close + 2; continue;
    }
    const name = /^[A-Za-z]+/.exec(s.slice(i + 1, i + 40))?.[0];
    if (!name) { i += 2; continue; }
    const after = i + 1 + name.length;
    if (name === 'begin' || name === 'end') {
      const env = /^\{([^}]*)\}/.exec(s.slice(after, after + 60));
      if (!env) { i = after; continue; }
      const envEnd = after + env[0].length;
      if (name === 'begin' && DMATH_ENVS.test(env[1])) {
        const endTag = `\\end{${env[1]}}`;
        const close = s.indexOf(endTag, envEnd);
        if (close > 0) {
          const body = displayBody(env[1], s.slice(envEnd, close));
          const star = env[1].endsWith('*');
          pushDisplay(doc, toks, i, close + endTag.length, body, star ? undefined : env[1]);
          i = close + endTag.length; continue;
        }
      }
      if (name === 'begin' && /^(tabular\*?|tabularx|longtable)$/.test(env[1])) toks.push({ kind: 'tablebtn', from: i, to: i });
      if (LISTS.test(env[1])) {
        if (name === 'begin') lists.push({ kind: env[1], n: 0 }); else lists.pop();
        toks.push({ kind: 'env', from: i, to: envEnd });
      } else if (/^(figure|table|abstract|center|quote|quotation|theorem|lemma|proof|definition|tabular)\*?$/.test(env[1])) {
        toks.push({ kind: 'env', from: i, to: skipOpt(s, envEnd) });
      }
      i = envEnd; continue;
    }
    if (name === 'item') {
      const l = lists[lists.length - 1];
      const end = skipOpt(s, after);
      let label = '•';
      if (end > after) label = s.slice(after + 1, end - 1);
      else if (l?.kind === 'enumerate') label = `${++l.n}.`;
      else if (lists.length > 1) label = ['•', '–', '∗', '·'][Math.min(lists.length - 1, 3)];
      toks.push({ kind: 'item', from: i, to: end, label, level: lists.length });
      i = end; continue;
    }
    if (name in HEAD || name === 'title' || name === 'author' || name === 'date') {
      let j = after;
      if (s[j] === '*') j++;
      j = skipOpt(s, j);
      if (s[j] === '{') {
        const close = closeBrace(s, j);
        if (close > 0) {
          if (name in HEAD) toks.push({ kind: 'heading', from: i, to: close + 1, a: j + 1, b: close, level: HEAD[name] });
          else toks.push({ kind: 'title', from: i, to: close + 1, a: j + 1, b: close, cls: `cm-vis-${name}` });
          i = j + 1; continue; // keep scanning inside (formatting, maths)
        }
      }
      i = after; continue;
    }
    if (name === 'label' && s[after] === '{') {
      const close = s.indexOf('}', after);
      if (close > 0 && close - after < 200) { toks.push({ kind: 'chip', from: i, to: close + 1, label: `🏷 ${s.slice(after + 1, close)}`, cls: 'cm-vis-label' }); i = close + 1; continue; }
    }
    if (name === 'href' && s[after] === '{') {
      // \href{url}{text}: show the text as a link
      const c1 = closeBrace(s, after);
      if (c1 > 0 && s[c1 + 1] === '{') {
        const c2 = closeBrace(s, c1 + 1);
        if (c2 > 0) { toks.push({ kind: 'fmt', from: i, to: c2 + 1, a: c1 + 2, b: c2, cls: 'cm-vis-url' }); i = c1 + 2; continue; }
      }
    }
    if ((name === 'textcolor' || name === 'colorbox') && /^\s*[[{]/.test(s.slice(after, after + 3))) {
      // \textcolor[model]{colour}{text} and \colorbox{colour}{text}
      let j = after;
      let model: string | undefined;
      if (s[j] === '[') { const e = s.indexOf(']', j); if (e < 0) j = -1; else { model = s.slice(j + 1, e); j = e + 1; } }
      if (s[j] === '{') {
        const c1 = closeBrace(s, j);
        if (c1 > 0 && s[c1 + 1] === '{') {
          const c2 = closeBrace(s, c1 + 1);
          const css = xcolorCss(s.slice(j + 1, c1), colors, model);
          if (c2 > 0) {
            toks.push({ kind: 'fmt', from: i, to: c2 + 1, a: c1 + 2, b: c2, cls: name === 'colorbox' ? 'cm-vis-box' : 'cm-vis-color', style: css ? (name === 'colorbox' ? `background:${css}` : `color:${css}`) : '' });
            i = c1 + 2; continue;
          }
        }
      }
    }
    if ((name === 'ce' || name === 'pu') && s[after] === '{') {
      // Chemistry in running text: \ce{H2O} is drawn like inline maths.
      const close = closeBrace(s, after);
      if (close > 0) { toks.push({ kind: 'imath', from: i, to: close + 1, tex: s.slice(i, close + 1) }); i = close + 1; continue; }
    }
    if (name === 'hl' && s[after] === '{') {
      const close = closeBrace(s, after);
      if (close > 0) { toks.push({ kind: 'fmt', from: i, to: close + 1, a: after + 1, b: close, cls: 'cm-vis-hl' }); i = after + 1; continue; }
    }
    if (name === 'color' && s[after] === '{' && /\{\s*$/.test(s.slice(Math.max(0, i - 20), i))) {
      // {\color{red} text}: coloured to the end of the group
      const c1 = closeBrace(s, after), open = s.lastIndexOf('{', i - 1), end = closeBrace(s, open);
      const css = c1 > 0 ? xcolorCss(s.slice(after + 1, c1), colors) : null;
      if (c1 > 0 && end > c1) {
        const a = c1 + 1 + (/\s/.test(s[c1 + 1]) ? 1 : 0);
        toks.push({ kind: 'fmt', from: i, to: end, a, b: end, cls: 'cm-vis-color', style: css ? `color:${css}` : '' });
        i = c1 + 1; continue;
      }
    }
    if (QUIET.test(name)) {
      let j = after;
      if (s[j] === '*') j++;
      j = skipOpt(s, j);
      if (s[j] === '{' && /^(vspace|hspace|bibliography|bibliographystyle)$/.test(name)) { const c = closeBrace(s, j); if (c > 0) j = c + 1; }
      toks.push({ kind: 'env', from: i, to: j });
      i = j; continue;
    }
    if (name in FMT && s[after] === '{') {
      const close = closeBrace(s, after);
      if (close > 0) { toks.push({ kind: 'fmt', from: i, to: close + 1, a: after + 1, b: close, cls: FMT[name] }); i = after + 1; continue; }
    }
    if (REFS.test(name)) {
      let j = skipOpt(s, after); j = skipOpt(s, j);
      if (s[j] === '{') {
        const close = s.indexOf('}', j);
        if (close > 0 && close - j < 400) {
          const keys = s.slice(j + 1, close).split(',').map((k) => k.trim()).filter(Boolean);
          const label = /ref$/.test(name) || name === 'cref' || name === 'Cref' ? `→ ${keys.join(', ')}` : `[${keys.join(', ')}]`;
          toks.push({ kind: 'chip', from: i, to: close + 1, label, cls: /cite/.test(name) ? 'cm-vis-cite' : 'cm-vis-ref', cmd: name, keys });
          i = close + 1; continue;
        }
      }
    }
    if (name === 'includegraphics') {
      const j = skipOpt(s, after);
      if (s[j] === '{') {
        const close = s.indexOf('}', j);
        if (close > 0) { toks.push({ kind: 'image', from: i, to: close + 1, path: s.slice(j + 1, close).trim() }); i = close + 1; continue; }
      }
    }
    i = after;
  }
  const out = { toks, macros };
  cache.set(doc, out);
  return out;
}

function findDollar(s: string, from: number): number {
  for (let k = from; k < s.length && k < from + 2000; k++) {
    if (s[k] === '\\') { k++; continue; }
    if (s[k] === '$') return k;
  }
  return -1;
}

/** The body of a display-maths environment, in a form KaTeX renders (align → aligned, …). */
export function displayBody(env: string, body: string): string {
  const base = env.replace('*', '');
  if (/^(align|flalign|eqnarray)$/.test(base)) return `\\begin{aligned}${body.replace(/&\s*=\s*&/g, '&=')}\\end{aligned}`;
  if (base === 'gather' || base === 'multline') return `\\begin{gathered}${body}\\end{gathered}`;
  return body;
}

/** \newcommand / \DeclareMathOperator macros defined in a document, for KaTeX. */
export const docMacros = (doc: Text) => scan(doc).macros;

/** Render maths into `el` with KaTeX (loaded on first use). Labels and \nonumber are dropped. */
export function renderMath(el: HTMLElement, tex: string, display: boolean, macros: Record<string, string> = {}) {
  const clean = tex.replace(/\\label\{[^}]*\}/g, '').replace(/\\(nonumber|notag)\b/g, '').replace(/%[^\n]*/g, '');
  const draw = (k: Katex) => {
    el.textContent = '';
    try { k.render(clean, el, { displayMode: display, throwOnError: false, macros: { ...macros }, strict: 'ignore', trust: false }); }
    catch { el.textContent = clean; }
  };
  if (katex) draw(katex); else { el.textContent = clean; loadKatex().then(draw); }
}

/** Display maths renders as a block when it fills whole lines, otherwise inline (display style). */
function pushDisplay(doc: Text, toks: Tok[], from: number, to: number, tex: string, env?: string) {
  const l1 = doc.lineAt(from), l2 = doc.lineAt(to);
  const own = !doc.sliceString(l1.from, from).trim() && !doc.sliceString(to, l2.to).replace(/%.*$/, '').trim();
  const label = /\\label\{([^}]*)\}/.exec(tex)?.[1];
  const clean = tex.replace(/\\label\{[^}]*\}/g, '').replace(/\\(nonumber|notag)\b/g, '').replace(/%[^\n]*/g, '');
  toks.push({ kind: 'dmath', from: own ? l1.from : from, to: own ? l2.to : to, tex: clean, display: own, label: env && label ? label : env ? '' : undefined });
}

// ---------- widgets ----------
class MathWidget extends WidgetType {
  constructor(readonly tex: string, readonly display: boolean, readonly macros: Record<string, string>, readonly label?: string, readonly cls?: string) { super(); }
  eq(o: MathWidget) { return o.tex === this.tex && o.display === this.display && o.label === this.label; }
  toDOM() {
    const el = document.createElement(this.display ? 'div' : 'span');
    el.className = (this.display ? 'cm-vis-dmath' : 'cm-vis-imath') + (this.cls ? ' ' + this.cls : '');
    const draw = (k: Katex) => {
      try { k.render(this.tex, el, { displayMode: this.display, throwOnError: false, macros: { ...this.macros }, strict: 'ignore', trust: false }); }
      catch { el.textContent = this.tex; }
      if (this.label !== undefined) { const t = document.createElement('span'); t.className = 'cm-vis-eqlabel'; t.textContent = this.label ? `(${this.label})` : '(#)'; el.append(t); }
    };
    if (katex) draw(katex); else { el.textContent = this.tex; loadKatex().then(draw); }
    return el;
  }
  ignoreEvent() { return false; }
}

class TextWidget extends WidgetType {
  constructor(readonly text: string, readonly cls: string) { super(); }
  eq(o: TextWidget) { return o.text === this.text && o.cls === this.cls; }
  toDOM() { const el = document.createElement('span'); el.className = this.cls; el.textContent = this.text; return el; }
  ignoreEvent() { return false; }
}

class ImageWidget extends WidgetType {
  constructor(readonly path: string, readonly url: string | null) { super(); }
  eq(o: ImageWidget) { return o.path === this.path && o.url === this.url; }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-vis-img';
    if (this.url) { const img = document.createElement('img'); img.src = this.url; img.alt = this.path; el.append(img); }
    else el.textContent = `🖼 ${this.path}`;
    return el;
  }
  ignoreEvent() { return false; }
}

class TableButton extends WidgetType {
  constructor(readonly pos: number, readonly onEdit?: (pos: number) => void) { super(); }
  eq(o: TableButton) { return o.pos === this.pos; }
  toDOM() {
    const b = document.createElement('button');
    b.className = 'cm-vis-tablebtn';
    b.textContent = '▦ Edit table';
    b.title = 'Edit this table in a grid';
    b.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); this.onEdit?.(this.pos); };
    return b;
  }
  ignoreEvent() { return true; }
}

// ---------- decorations ----------
interface VisualOpts {
  fileUrl: (path: string) => string | null;
  onEditTable?: (pos: number) => void;
  /** Display text for \cite / \ref chips; null keeps the keys. */
  cite?: (cmd: string, keys: string[]) => string | null;
  ref?: (keys: string[]) => string | null;
}

function build(state: EditorState, opts: VisualOpts): DecorationSet {
  const { fileUrl, onEditTable } = opts;
  const { toks, macros } = scan(state.doc);
  const sel = state.selection.ranges;
  const touched = (from: number, to: number) => sel.some((r) => r.from <= to && r.to >= from);
  const out: Range<Decoration>[] = [];
  const hide = Decoration.replace({});
  for (const t of toks) {
    const raw = touched(t.from, t.to);
    switch (t.kind) {
      case 'heading': {
        const line = state.doc.lineAt(t.from);
        out.push(Decoration.line({ class: `cm-vis-h cm-vis-h${t.level}` }).range(line.from));
        if (!raw) { out.push(hide.range(t.from, t.a!)); out.push(hide.range(t.b!, t.to)); }
        break;
      }
      case 'title': {
        out.push(Decoration.line({ class: t.cls! }).range(state.doc.lineAt(t.from).from));
        if (!raw) { out.push(hide.range(t.from, t.a!)); out.push(hide.range(t.b!, t.to)); }
        break;
      }
      case 'fmt':
        if (t.b! > t.a! && t.cls) out.push(Decoration.mark({ class: t.cls, attributes: t.style ? { style: t.style } : undefined }).range(t.a!, t.b!));
        if (!raw && t.b! > t.a!) { out.push(hide.range(t.from, t.a!)); if (t.to > t.b!) out.push(hide.range(t.b!, t.to)); }
        break;
      case 'item':
        out.push(Decoration.line({ class: 'cm-vis-li', attributes: { style: `--vis-level:${t.level || 1}` } }).range(state.doc.lineAt(t.from).from));
        if (!raw) {
          const m = /^\$(.+)\$$/.exec(t.label!);
          out.push(Decoration.replace({ widget: m ? new MathWidget(m[1], false, macros, undefined, 'cm-vis-bullet') : new TextWidget(t.label!, 'cm-vis-bullet') }).range(t.from, t.to));
        }
        break;
      case 'env':
        if (!raw) out.push(Decoration.mark({ class: 'cm-vis-env' }).range(t.from, t.to));
        break;
      case 'imath':
        if (!raw && t.tex!.trim()) out.push(Decoration.replace({ widget: new MathWidget(t.tex!, false, macros) }).range(t.from, t.to));
        break;
      case 'dmath':
        if (!raw && t.tex!.trim()) out.push(Decoration.replace({ widget: new MathWidget(t.tex!, true, macros, t.label), block: t.display }).range(t.from, t.to));
        break;
      case 'image':
        if (!raw) out.push(Decoration.replace({ widget: new ImageWidget(t.path!, resolveImage(t.path!, fileUrl)) }).range(t.from, t.to));
        break;
      case 'tablebtn':
        if (onEditTable) out.push(Decoration.widget({ widget: new TableButton(t.from, onEditTable), side: 1 }).range(state.doc.lineAt(t.from).to));
        break;
      case 'chip': {
        if (raw) break;
        const nice = t.keys ? (t.cls === 'cm-vis-cite' ? opts.cite?.(t.cmd!, t.keys) : opts.ref?.(t.keys)) : null;
        out.push(Decoration.replace({ widget: new TextWidget(nice || t.label!, `cm-vis-chip ${t.cls}${t.keys && !nice && (opts.cite || opts.ref) ? ' cm-vis-unknown' : ''}`) }).range(t.from, t.to));
        break;
      }
        break;
    }
  }
  return Decoration.set(out, true);
}

function resolveImage(path: string, fileUrl: (p: string) => string | null): string | null {
  for (const ext of ['', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']) {
    const u = fileUrl(path + ext);
    if (u) return u;
  }
  return null;
}

const theme = EditorView.baseTheme({
  '.cm-vis-h': { fontWeight: '700', fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
  '.cm-vis-h0': { fontSize: '1.7em' }, '.cm-vis-h1': { fontSize: '1.55em' }, '.cm-vis-h2': { fontSize: '1.35em' },
  '.cm-vis-h3': { fontSize: '1.18em' }, '.cm-vis-h4': { fontSize: '1.06em' }, '.cm-vis-h5': { fontStyle: 'italic' },
  '.cm-vis-title': { fontSize: '1.6em', fontWeight: '700', textAlign: 'center', fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
  '.cm-vis-author, .cm-vis-date': { textAlign: 'center', fontStyle: 'italic' },
  '.cm-vis-b': { fontWeight: '700' }, '.cm-vis-i': { fontStyle: 'italic' }, '.cm-vis-u': { textDecoration: 'underline' },
  '.cm-vis-tt': { fontFamily: 'ui-monospace, monospace', background: 'color-mix(in srgb, currentColor 8%, transparent)', borderRadius: '3px' },
  '.cm-vis-sc': { fontVariant: 'small-caps' }, '.cm-vis-sf': { fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
  '.cm-vis-li': { paddingLeft: 'calc(var(--vis-level, 1) * 1.2em) !important' },
  '.cm-vis-bullet': { display: 'inline-block', minWidth: '1.4em', fontWeight: '700', opacity: '0.85' },
  '.cm-vis-env': { opacity: '0.45', fontSize: '0.85em' },
  '.cm-vis-imath': { padding: '0 1px' },
  '.cm-vis-dmath': { position: 'relative', padding: '4px 0', textAlign: 'center', cursor: 'text' },
  '.cm-vis-eqlabel': { position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', opacity: '0.55', fontSize: '0.85em' },
  '.cm-vis-chip': { borderRadius: '4px', padding: '0 4px', fontSize: '0.88em', fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
  '.cm-vis-cite': { background: 'color-mix(in srgb, #3b82f6 18%, transparent)' },
  '.cm-vis-ref': { background: 'color-mix(in srgb, #a855f7 18%, transparent)' },
  '.cm-vis-unknown': { outline: '1px dashed color-mix(in srgb, #dc2626 60%, transparent)' },
  '.cm-vis-img img': { maxWidth: 'min(60%, 420px)', maxHeight: '260px', verticalAlign: 'middle', borderRadius: '4px', border: '1px solid color-mix(in srgb, currentColor 15%, transparent)' },
  '.cm-vis-img': { display: 'inline-block', padding: '2px 0' },
  '.cm-vis-label': { opacity: '0.6', fontSize: '0.78em', background: 'color-mix(in srgb, currentColor 7%, transparent)' },
  '.cm-vis-caption': { fontStyle: 'italic', opacity: '0.9' },
  '.cm-vis-footnote': { fontSize: '0.85em', opacity: '0.8', verticalAlign: '0.15em' },
  '.cm-vis-tablebtn': { marginLeft: '10px', font: '12px var(--font-ui, system-ui, sans-serif)', padding: '1px 8px', borderRadius: '10px', cursor: 'pointer',
    border: '1px solid color-mix(in srgb, var(--accent, #3b82f6) 45%, transparent)', background: 'color-mix(in srgb, var(--accent, #3b82f6) 12%, transparent)', color: 'inherit', opacity: '1' },
  '.cm-vis-hl': { background: 'color-mix(in srgb, #facc15 45%, transparent)', borderRadius: '2px' },
  '.cm-vis-box': { borderRadius: '2px', padding: '0 2px' },
  '.cm-vis-url': { color: 'var(--accent, #3b82f6)', textDecoration: 'underline' },
  '&.cm-visual .cm-content': { fontFamily: 'var(--font-ui, system-ui, -apple-system, "Segoe UI", sans-serif)' },
});

export function visualMode(opts: VisualOpts): Extension {
  loadKatex();
  const field = StateField.define<DecorationSet>({
    create: (s) => build(s, opts),
    update: (deco, tr) => (tr.docChanged || tr.selection || tr.effects.length ? build(tr.state, opts) : deco),
    provide: (f) => EditorView.decorations.from(f),
  });
  return [field, theme, EditorView.editorAttributes.of({ class: 'cm-visual' })];
}
