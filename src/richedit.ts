// Word-style editing commands that write ordinary LaTeX (or Typst) markup.
// Formatting toggles on and off like in a word processor, the paragraph style can be read and set
// for the current line, lists are made from the selected lines and continue on Enter, and tables
// are parsed into a grid that a dialog can edit and write back.
import { EditorSelection, type EditorState, type ChangeSpec, type SelectionRange } from '@codemirror/state';
import type { EditorView, KeyBinding } from '@codemirror/view';

export type Lang = 'tex' | 'typ';
export type InlineKind = 'bold' | 'italic' | 'underline' | 'mono';
export type BlockStyle = 'p' | 'chapter' | 'section' | 'subsection' | 'subsubsection' | 'paragraph';

const TEX_CMD: Record<InlineKind, string[]> = {
  // The first name is the one written; the others are recognised when toggling off.
  bold: ['textbf', 'mathbf'], italic: ['textit', 'emph', 'textsl'], underline: ['underline', 'uline'], mono: ['texttt'],
};
const TYP_MARK: Record<InlineKind, [string, string]> = { bold: ['*', '*'], italic: ['_', '_'], underline: ['#underline[', ']'], mono: ['`', '`'] };

export const STYLE_LABEL: Record<BlockStyle, string> = {
  p: 'Normal text', chapter: 'Chapter', section: 'Heading 1', subsection: 'Heading 2', subsubsection: 'Heading 3', paragraph: 'Heading 4',
};
const TYP_LEVEL: Partial<Record<BlockStyle, number>> = { chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4 };

/** Index of the brace closing the `{` at `open`, or -1. Skips escaped characters and comments. */
export function closeBrace(s: string, open: number, limit = 20000): number {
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

interface Wrapped { start: number; inner: number; close: number; name: string }

/** The innermost \name{...} among `names` whose argument contains [from, to]. */
function enclosingCmd(s: string, from: number, to: number, names: string[]): Wrapped | null {
  const re = new RegExp(`\\\\(${names.join('|')})\\s*\\{`, 'g');
  let best: Wrapped | null = null;
  const lo = Math.max(0, from - 4000);
  re.lastIndex = lo;
  for (let m = re.exec(s); m && m.index <= from; m = re.exec(s)) {
    const open = m.index + m[0].length - 1;
    if (open + 1 > from) continue;
    const close = closeBrace(s, open);
    if (close >= to && (!best || m.index > best.start)) best = { start: m.index, inner: open + 1, close, name: m[1] };
  }
  // A selection of the whole command, braces included, also counts.
  if (!best) {
    const m = new RegExp(`^\\\\(${names.join('|')})\\s*\\{`).exec(s.slice(from, to));
    if (m) { const close = closeBrace(s, from + m[0].length - 1); if (close === to - 1) best = { start: from, inner: from + m[0].length, close, name: m[1] }; }
  }
  return best;
}

// ---------- inline formatting ----------

export function inlineActive(state: EditorState, lang: Lang, kind: InlineKind): boolean {
  const r = state.selection.main, s = state.doc.toString();
  if (lang === 'tex') return !!enclosingCmd(s, r.from, r.to, TEX_CMD[kind]);
  return !!typWrapped(s, r, kind);
}

function typWrapped(s: string, r: SelectionRange, kind: InlineKind): { from: number; to: number; a: number; b: number } | null {
  const [o, c] = TYP_MARK[kind];
  if (s.slice(r.from - o.length, r.from) === o && s.slice(r.to, r.to + c.length) === c) return { from: r.from - o.length, to: r.to + c.length, a: r.from, b: r.to };
  const t = s.slice(r.from, r.to);
  if (t.length > o.length + c.length && t.startsWith(o) && t.endsWith(c)) return { from: r.from, to: r.to, a: r.from + o.length, b: r.to - c.length };
  // Cursor inside a short span on the same line: *bo|ld*
  if (r.empty && o.length === 1) {
    const line = s.lastIndexOf('\n', r.from - 1) + 1, end = s.indexOf('\n', r.from);
    const L = s.slice(line, end < 0 ? s.length : end), p = r.from - line;
    // Markers count only at word edges (my_var_name and 2*3 are not emphasis) and when not escaped.
    const marks: number[] = [];
    for (let i = 0; i < L.length; i++) if (L[i] === o && L[i - 1] !== '\\' && !(/\w/.test(L[i - 1] || '') && /\w/.test(L[i + 1] || ''))) marks.push(i);
    const before = marks.filter((i) => i < p), after = marks.filter((i) => i >= p);
    // Inside a span only if an odd number of markers come before.
    if (before.length % 2 === 1 && after.length) {
      const left = before[before.length - 1], right = after[0];
      return { from: line + left, to: line + right + 1, a: line + left + 1, b: line + right };
    }
  }
  return null;
}

/** Bold/italic/underline/monospace: unwrap if the selection is already formatted, otherwise wrap it. */
/** Where to put the closing brace of a command wrapped around from..to: before a % comment on the last line
 *  (a brace inside the comment would be commented out and the argument would never end). */
export function closeAt(s: string, from: number, to: number): number {
  const ls = s.lastIndexOf('\n', to - 1) + 1;
  const line = s.slice(ls, to);
  const m = /(^|[^\\])((?:\\\\)*)%/.exec(line);
  if (!m) return to;
  let c = ls + m.index + m[1].length + m[2].length;
  if (c <= from) return to; // the whole selection is in the comment
  while (c > from && /[ \t]/.test(s[c - 1])) c--;
  return c;
}

export function toggleInline(view: EditorView, lang: Lang, kind: InlineKind): boolean {
  const s = view.state.doc.toString();
  view.dispatch(view.state.changeByRange((r) => {
    if (lang === 'tex') {
      const w = enclosingCmd(s, r.from, r.to, TEX_CMD[kind]);
      if (w) {
        const d = w.inner - w.start;
        return { changes: [{ from: w.start, to: w.inner }, { from: w.close, to: w.close + 1 }],
          range: EditorSelection.range(Math.max(w.start, r.from - d), Math.max(w.start, Math.min(r.to, w.close) - d)) };
      }
      const before = `\\${TEX_CMD[kind][0]}{`;
      const end = closeAt(s, r.from, r.to);
      return { changes: [{ from: r.from, insert: before }, { from: end, insert: '}' }], range: EditorSelection.range(r.from + before.length, end + before.length) };
    }
    const w = typWrapped(s, r, kind);
    const [o, c] = TYP_MARK[kind];
    if (w) return { changes: [{ from: w.from, to: w.a }, { from: w.b, to: w.to }], range: EditorSelection.range(Math.max(w.from, r.from - (w.a - w.from)), Math.max(w.from, Math.min(r.to, w.b) - (w.a - w.from))) };
    return { changes: [{ from: r.from, insert: o }, { from: r.to, insert: c }], range: EditorSelection.range(r.from + o.length, r.to + o.length) };
  }), { scrollIntoView: true, userEvent: 'input.format' });
  return true;
}

// ---------- links ----------

export interface LinkInfo { from: number; to: number; url: string; text: string }

/** The link under the selection (\href{url}{text}, \url{url}, #link("url")[text]) or the selected text. */
export function linkAt(state: EditorState, lang: Lang): LinkInfo {
  const r = state.selection.main, s = state.doc.toString();
  if (lang === 'tex') {
    const href = enclosingCmd(s, r.from, r.to, ['href']);
    if (href && s[href.close + 1] === '{') {
      const c2 = closeBrace(s, href.close + 1);
      if (c2 > 0) return { from: href.start, to: c2 + 1, url: s.slice(href.inner, href.close), text: s.slice(href.close + 2, c2) };
    }
    // \href{url}{te|xt}: the cursor is in the second argument
    const re = /\\href\s*\{/g;
    re.lastIndex = Math.max(0, r.from - 2000);
    for (let m = re.exec(s); m && m.index <= r.from; m = re.exec(s)) {
      const c1 = closeBrace(s, m.index + m[0].length - 1);
      if (c1 > 0 && s[c1 + 1] === '{') { const c2 = closeBrace(s, c1 + 1); if (c2 >= r.to && c1 < r.from) return { from: m.index, to: c2 + 1, url: s.slice(m.index + m[0].length, c1), text: s.slice(c1 + 2, c2) }; }
    }
    const url = enclosingCmd(s, r.from, r.to, ['url']);
    if (url) return { from: url.start, to: url.close + 1, url: s.slice(url.inner, url.close), text: '' };
  } else {
    const re = /#link\("([^"]*)"\)(\[)?/g;
    re.lastIndex = Math.max(0, r.from - 2000);
    for (let m = re.exec(s); m && m.index <= r.from; m = re.exec(s)) {
      let end = m.index + m[0].length, text = '';
      if (m[2]) { const close = s.indexOf(']', end); if (close < 0) continue; text = s.slice(end, close); end = close + 1; }
      if (end >= r.to) return { from: m.index, to: end, url: m[1], text };
    }
  }
  const text = state.sliceDoc(r.from, r.to);
  return { from: r.from, to: r.to, url: /^(https?:\/\/|www\.|mailto:)\S+$/.test(text) ? text : '', text: /^(https?:\/\/|mailto:)\S+$/.test(text) ? '' : text };
}

export function linkMarkup(lang: Lang, url: string, text: string): string {
  if (lang === 'typ') return text && text !== url ? `#link("${url}")[${text}]` : `#link("${url}")`;
  const u = url.replace(/([%#])/g, '\\$1');
  return text && text !== url ? `\\href{${u}}{${text}}` : `\\url{${u}}`;
}

// ---------- paragraph styles ----------

interface HeadLine { cmd: string; star: string; from: number; inner: number; close: number }

function texHeading(line: string): HeadLine | null {
  const m = /^(\s*)\\(chapter|section|subsection|subsubsection|paragraph|subparagraph)(\*?)\s*(\[[^\]]*\])?\s*\{/.exec(line);
  if (!m) return null;
  const close = closeBrace(line, m[0].length - 1);
  if (close < 0) return null;
  return { cmd: m[2], star: m[3], from: m[1].length, inner: m[0].length, close };
}

export function blockStyleAt(state: EditorState, lang: Lang): BlockStyle {
  const line = state.doc.lineAt(state.selection.main.head).text;
  if (lang === 'typ') {
    const m = /^\s*(=+)\s/.exec(line);
    if (!m) return 'p';
    return (['section', 'subsection', 'subsubsection', 'paragraph'] as BlockStyle[])[Math.min(m[1].length, 4) - 1];
  }
  const h = texHeading(line);
  if (!h) return 'p';
  return h.cmd === 'subparagraph' ? 'paragraph' : (h.cmd as BlockStyle);
}

/** Turn the selected lines into a heading of the given level, or back into normal text. */
export function setBlockStyle(view: EditorView, lang: Lang, style: BlockStyle): boolean {
  const { state } = view;
  const changes: ChangeSpec[] = [];
  const seen = new Set<number>();
  let cursor: number | null = null;
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) {
      if (seen.has(n)) continue;
      seen.add(n);
      const line = state.doc.line(n), text = line.text;
      if (lang === 'typ') {
        const m = /^(\s*)(=+\s+)?/.exec(text)!;
        const lvl = TYP_LEVEL[style];
        changes.push({ from: line.from + m[1].length, to: line.from + m[0].length, insert: lvl ? '='.repeat(lvl) + ' ' : '' });
        continue;
      }
      const h = texHeading(text);
      if (h) {
        if (style === 'p') changes.push({ from: line.from + h.from, to: line.from + h.inner, insert: '' }, { from: line.from + h.close, to: line.from + h.close + 1, insert: '' });
        else changes.push({ from: line.from + h.from + 1, to: line.from + h.from + 1 + h.cmd.length, insert: style });
      } else if (style !== 'p') {
        if (!text.trim() && seen.size === 1 && state.selection.ranges.length === 1) {
          changes.push({ from: line.from, to: line.to, insert: `\\${style}{}` });
          cursor = line.from + style.length + 2;
        } else if (text.trim()) {
          const lead = /^\s*/.exec(text)![0].length;
          changes.push({ from: line.from + lead, insert: `\\${style}{` }, { from: closeAt(state.doc.toString(), line.from + lead, line.to), insert: '}' });
        }
      }
    }
  }
  if (!changes.length) return true;
  const tr = state.update({ changes, userEvent: 'input.format' });
  view.dispatch(cursor !== null ? { changes, selection: { anchor: cursor }, userEvent: 'input.format' } : { changes, selection: state.selection.map(tr.changes, 1), userEvent: 'input.format' });
  return true;
}

// ---------- lists ----------

const LIST_ENVS = 'itemize|enumerate|description';

/** The innermost itemize/enumerate/description around `pos`. */
export function enclosingList(s: string, pos: number): { kind: string; begin: number; beginEnd: number; end: number; endEnd: number } | null {
  const re = new RegExp(`\\\\(begin|end)\\{(${LIST_ENVS})\\}`, 'g');
  const stack: { kind: string; begin: number; beginEnd: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) && m.index < pos) {
    if (m[1] === 'begin') stack.push({ kind: m[2], begin: m.index, beginEnd: m.index + m[0].length });
    else stack.pop();
  }
  const top = stack[stack.length - 1];
  if (!top) return null;
  // find its \end
  re.lastIndex = top.beginEnd;
  let depth = 0;
  while ((m = re.exec(s))) {
    if (m[1] === 'begin') depth++;
    else if (depth-- === 0) return m.index + m[0].length < pos ? null : { ...top, end: m.index, endEnd: m.index + m[0].length };
  }
  return null;
}

export function listKindAt(state: EditorState, lang: Lang): 'itemize' | 'enumerate' | null {
  const pos = state.selection.main.head;
  if (lang === 'typ') {
    const t = state.doc.lineAt(pos).text;
    return /^\s*-\s/.test(t) ? 'itemize' : /^\s*\+\s/.test(t) ? 'enumerate' : null;
  }
  const l = enclosingList(state.doc.toString(), pos);
  return l?.kind === 'itemize' || l?.kind === 'enumerate' ? l.kind : null;
}

/** Bulleted/numbered list button: make a list from the selected lines, switch its kind, or remove it. */
export function toggleList(view: EditorView, lang: Lang, kind: 'itemize' | 'enumerate'): boolean {
  const { state } = view, s = state.doc.toString(), r = state.selection.main;
  const first = state.doc.lineAt(r.from), last = state.doc.lineAt(r.to);
  if (lang === 'typ') {
    const mark = kind === 'itemize' ? '-' : '+';
    const lines = [];
    for (let n = first.number; n <= last.number; n++) lines.push(state.doc.line(n));
    const filled = lines.filter((l) => l.text.trim());
    const all = filled.length > 0 && filled.every((l) => new RegExp(`^\\s*\\${mark}\\s`).test(l.text));
    const changes = lines.flatMap((l) => {
      const m = /^(\s*)([-+]\s+)?/.exec(l.text)!;
      if (!l.text.trim() && lines.length > 1) return [];
      return [{ from: l.from + m[1].length, to: l.from + m[0].length, insert: all ? '' : mark + ' ' }];
    });
    view.dispatch({ changes, userEvent: 'input.format' });
    return true;
  }
  const env = enclosingList(s, r.head);
  if (env && (env.kind === 'itemize' || env.kind === 'enumerate')) {
    if (env.kind !== kind) {
      // Switch bullets <-> numbers
      view.dispatch({ changes: [{ from: env.begin + 7, to: env.begin + 7 + env.kind.length, insert: kind }, { from: env.end + 5, to: env.end + 5 + env.kind.length, insert: kind }], userEvent: 'input.format' });
      return true;
    }
    // Remove the list: drop \begin/\end lines and the \item markers of its own items.
    const bl = state.doc.lineAt(env.begin), el = state.doc.lineAt(env.endEnd);
    const inner = s.slice(env.beginEnd, env.end);
    let depth = 0, out = '';
    for (const part of inner.split(/(\\begin\{(?:itemize|enumerate|description)\}|\\end\{(?:itemize|enumerate|description)\}|\\item\b\s?)/)) {
      if (/^\\begin\{/.test(part)) { depth++; out += part; } else if (/^\\end\{/.test(part)) { depth--; out += part; } else if (/^\\item\b/.test(part)) { if (depth > 0) out += part; else if (out.trim()) out = out.replace(/\s*$/, '') + '\n\n'; } else out += part;
    }
    const before = s.slice(bl.from, env.begin).trim() ? s.slice(bl.from, env.begin) + '\n' : '';
    const after = s.slice(env.endEnd, el.to).trim() ? '\n' + s.slice(env.endEnd, el.to) : '';
    const body = out.split('\n').map((l) => l.replace(/^\s{2}/, '')).join('\n').replace(/^\s*\n/, '').replace(/\n\s*$/, '');
    view.dispatch({ changes: { from: bl.from, to: el.to, insert: before + body + after }, selection: { anchor: bl.from + before.length }, userEvent: 'input.format' });
    return true;
  }
  // New list from the selected lines (blank lines are skipped). An empty line starts an empty list.
  const indent = /^\s*/.exec(first.text)![0];
  const items: string[] = [];
  for (let n = first.number; n <= last.number; n++) { const t = state.doc.line(n).text.trim(); if (t) items.push(t); }
  const head = `${indent}\\begin{${kind}}\n`;
  const body = (items.length ? items : ['']).map((t) => `${indent}  \\item ${t}`).join('\n');
  const insert = `${head}${body}\n${indent}\\end{${kind}}`;
  const cursor = items.length ? first.from + head.length + body.length : first.from + head.length + indent.length + 8;
  view.dispatch({ changes: { from: first.from, to: last.to, insert }, selection: { anchor: cursor }, userEvent: 'input.format' });
  return true;
}

/** Enter in a list item starts a new item; Enter on an empty item leaves the list (like Word/Docs). */
export function listEnter(lang: () => Lang | null): KeyBinding {
  return {
    key: 'Enter',
    run: (view) => {
      const L = lang();
      const { state } = view, r = state.selection.main;
      if (!L || !r.empty || state.selection.ranges.length > 1) return false;
      const line = state.doc.lineAt(r.head);
      if (L === 'typ') {
        const m = /^(\s*)([-+])\s(.*)$/.exec(line.text);
        if (!m || r.head - line.from < m[1].length + 2) return false;
        if (!m[3].trim()) { view.dispatch({ changes: { from: line.from, to: line.to, insert: '' }, userEvent: 'input' }); return true; }
        const ins = `\n${m[1]}${m[2]} `;
        view.dispatch({ changes: { from: r.head, insert: ins }, selection: { anchor: r.head + ins.length }, scrollIntoView: true, userEvent: 'input' });
        return true;
      }
      const m = /^(\s*)\\item(\[[^\]]*\])?\s?(.*)$/.exec(line.text);
      if (!m) return false;
      const prefix = m[1].length + 5 + (m[2]?.length || 0);
      if (r.head - line.from < prefix) return false;
      const s = state.doc.toString();
      const env = enclosingList(s, r.head);
      if (!env) return false;
      if (!m[3].trim() && !m[2]) {
        // Empty item: if it is the last one, end the list and continue below it.
        const endLine = state.doc.lineAt(env.end);
        if (endLine.number === line.number + 1 && !s.slice(endLine.from, env.end).trim()) {
          const nest = enclosingList(s, env.begin);
          const after = endLine.to;
          if (nest) {
            // Nested list: the new item belongs to the outer list.
            const outerIndent = /^\s*/.exec(state.doc.lineAt(nest.begin).text)![0] + '  ';
            const ins = `\n${outerIndent}\\item `;
            view.dispatch({ changes: [{ from: line.from - 1, to: line.to }, { from: after, insert: ins }], selection: { anchor: after - (line.to - line.from + 1) + ins.length }, userEvent: 'input' });
          } else {
            view.dispatch({ changes: [{ from: line.from - 1, to: line.to }, { from: after, insert: '\n' }], selection: { anchor: after - (line.to - line.from + 1) + 1 }, userEvent: 'input' });
          }
          return true;
        }
        return false;
      }
      const ins = `\n${m[1]}\\item `;
      view.dispatch({ changes: { from: r.head, insert: ins }, selection: { anchor: r.head + ins.length }, scrollIntoView: true, userEvent: 'input' });
      return true;
    },
  };
}

// ---------- tables ----------

export interface TableRow { cells: string[]; spans: number[]; before: string; end: string; /** % comment lines before the row, kept as written */ notes?: string }
export interface TableModel {
  env: string; envArg: string; spec: string; cols: string[]; bars: boolean;
  rows: TableRow[]; after: string;
  /** Range of the whole \begin{tabular}...\end{tabular} */
  from: number; to: number; indent: string;
  merged: boolean; simpleSpec: boolean;
}

const RULE = /^\s*((\\(hline|toprule|midrule|bottomrule|cline\{[^}]*\}|cmidrule(\([^)]*\))?\{[^}]*\}|addlinespace(\[[^\]]*\])?)\s*)+)/;

/** Split at top-level occurrences of `sep` (not inside braces). */
function splitTop(s: string, sep: '&' | '\\\\'): string[] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      if (sep === '\\\\' && s[i + 1] === '\\' && depth === 0) { out.push(s.slice(start, i)); start = i + 2; i++; continue; }
      i++; continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === sep && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out;
}

function parseSpec(spec: string): { cols: string[]; bars: boolean; simple: boolean } {
  const cols: string[] = [];
  let simple = true;
  for (let i = 0; i < spec.length; i++) {
    const c = spec[i];
    if (/\s|\|/.test(c)) continue;
    if (/[lcrX]/.test(c)) { cols.push(c); if (c === 'X') simple = false; continue; }
    if (/[pmb]/.test(c) && spec[i + 1] === '{') { const e = closeBrace(spec, i + 1); cols.push(spec.slice(i, e + 1)); i = e; simple = false; continue; }
    if (/[@!<>]/.test(c) && spec[i + 1] === '{') { i = closeBrace(spec, i + 1); simple = false; continue; }
    if (c === '*' && spec[i + 1] === '{') {
      const e1 = closeBrace(spec, i + 1), n = parseInt(spec.slice(i + 2, e1), 10);
      const e2 = closeBrace(spec, e1 + 1);
      const inner = parseSpec(spec.slice(e1 + 2, e2));
      for (let k = 0; k < (n || 1); k++) cols.push(...inner.cols);
      i = e2; simple = false; continue;
    }
    simple = false;
  }
  return { cols, bars: spec.includes('|'), simple };
}

/** The tabular (or tabularx/tabular*) around `pos`, or inside the table/figure float around it. */
export function tableAt(s: string, pos: number): TableModel | null {
  const re = /\\begin\{(tabular\*?|tabularx|longtable|array)\}/g;
  let m: RegExpExecArray | null, best: { m: RegExpExecArray; end: number } | null = null;
  while ((m = re.exec(s)) && m.index <= pos + 200) {
    const endTag = `\\end{${m[1]}}`;
    const end = s.indexOf(endTag, m.index);
    if (end < 0) continue;
    if (m.index <= pos && end + endTag.length >= pos) best = { m, end };
  }
  if (!best) {
    // Cursor inside a table float but outside its tabular
    const fl = /\\begin\{table\*?\}/g;
    let f: RegExpExecArray | null;
    while ((f = fl.exec(s)) && f.index <= pos) {
      const e = s.indexOf('\\end{table', f.index);
      if (e >= pos) { const t = /\\begin\{(tabular\*?|tabularx|longtable)\}/.exec(s.slice(f.index, e)); if (t) return tableAt(s, f.index + t.index + 1); }
    }
    return null;
  }
  const { m: bm, end } = best;
  let i = bm.index + bm[0].length;
  let envArg = '';
  if (bm[1] === 'tabular*' || bm[1] === 'tabularx') { const c = closeBrace(s, s.indexOf('{', i)); envArg = s.slice(i, c + 1); i = c + 1; }
  while (s[i] === '[') i = s.indexOf(']', i) + 1;
  const so = s.indexOf('{', i);
  if (so < 0 || s.slice(i, so).trim()) return null;
  const sc = closeBrace(s, so);
  if (sc < 0) return null;
  const spec = s.slice(so + 1, sc);
  const body = s.slice(sc + 1, end);
  const parts = splitTop(body, '\\\\');
  const rows: TableRow[] = [];
  let merged = false;
  for (let k = 0; k < parts.length; k++) {
    let p = parts[k];
    let endExtra = '';
    if (k > 0) { const ex = /^(\*?\[[^\]]*\])/.exec(p); if (ex) { endExtra = ex[1]; p = p.slice(ex[1].length); rows[rows.length - 1].end = endExtra; } }
    const lead = /^\s*/.exec(p)![0];
    let rest = p.slice(lead.length);
    let before = '', notes = '';
    for (;;) {
      const rm = RULE.exec(rest);
      if (rm) { before += rm[1].trim() + ' '; rest = rest.slice(rm[0].length).replace(/^\s*/, ''); continue; }
      const cm = /^%[^\n]*\n?\s*/.exec(rest);
      if (cm) { notes += cm[0].trim() + '\n'; rest = rest.slice(cm[0].length); continue; }
      break;
    }
    before = before.trim();
    if (k === parts.length - 1 && !rest.trim()) { rows.push({ cells: [], spans: [], before, end: '' }); break; }
    const cells = splitTop(rest, '&').map((c) => c.trim());
    const spans = cells.map((c) => { const mm = /^\\multicolumn\{(\d+)\}/.exec(c); if (mm) merged = true; if (/\\multirow/.test(c)) merged = true; return mm ? +mm[1] : 1; });
    rows.push({ cells, spans, before, end: '', ...(notes ? { notes } : {}) });
  }
  const tail = rows.length && !rows[rows.length - 1].cells.length ? rows.pop()! : null;
  const { cols, bars, simple } = parseSpec(spec);
  const lineStart = s.lastIndexOf('\n', bm.index - 1) + 1;
  return {
    env: bm[1], envArg, spec, cols, bars, rows, after: tail?.before || '',
    from: bm.index, to: end + `\\end{${bm[1]}}`.length, indent: /^\s*/.exec(s.slice(lineStart, bm.index))![0],
    merged, simpleSpec: simple,
  };
}

export type Borders = 'keep' | 'none' | 'header' | 'all' | 'booktabs';

export function detectBorders(t: TableModel): Borders {
  const b = t.rows.map((r) => r.before);
  if (!b.length) return 'header';
  if (b.every((x) => !x) && !t.after) return 'none';
  if (/toprule/.test(b[0]) && /bottomrule/.test(t.after)) return 'booktabs';
  if (b.every((x) => x === '\\hline') && t.after === '\\hline') return 'all';
  if (b[0] === '\\hline' && (b.length < 2 || b[1] === '\\hline') && b.slice(2).every((x) => !x) && t.after === '\\hline') return 'header';
  return 'keep';
}

/** Write a (possibly edited) table back as LaTeX. Columns: alignment letters or p{..} tokens. */
export function serializeTable(t: TableModel, borders: Borders): string {
  const ind = t.indent + '  ';
  let spec: string;
  // Rewrite the column spec only if the columns (or, for a plain spec, the vertical lines) changed.
  const was = parseSpec(t.spec);
  if (t.cols.join('') !== was.cols.join('') || (t.simpleSpec && t.bars !== was.bars)) spec = t.bars ? `|${t.cols.join('|')}|` : t.cols.join('');
  else spec = t.spec;
  const n = t.cols.length;
  const rule = (i: number): string => {
    if (borders === 'keep') return t.rows[i]?.before || '';
    if (borders === 'none') return '';
    if (borders === 'all') return '\\hline';
    if (borders === 'header') return i <= 1 ? '\\hline' : '';
    return i === 0 ? '\\toprule' : i === 1 ? '\\midrule' : '';
  };
  const last = borders === 'keep' ? t.after : borders === 'none' ? '' : borders === 'booktabs' ? '\\bottomrule' : '\\hline';
  const lines: string[] = [];
  t.rows.forEach((r, i) => {
    for (const l of (r.notes || '').split('\n').filter(Boolean)) lines.push(ind + l);
    const rb = rule(i);
    if (rb) lines.push(ind + rb);
    const used = r.spans.reduce((a, b) => a + b, 0);
    const cells = used < n ? [...r.cells, ...Array(n - used).fill('')] : r.cells;
    lines.push(ind + cells.join(' & ') + ' \\\\' + r.end);
  });
  if (last) lines.push(ind + last);
  return `\\begin{${t.env}}${t.envArg}{${spec}}\n${lines.join('\n')}\n${t.indent}\\end{${t.env}}`;
}

export function newTable(rows: number, cols: number): TableModel {
  return {
    env: 'tabular', envArg: '', spec: 'l'.repeat(cols), cols: Array(cols).fill('l'), bars: false,
    rows: Array.from({ length: rows }, () => ({ cells: Array(cols).fill(''), spans: Array(cols).fill(1), before: '', end: '' })),
    after: '', from: -1, to: -1, indent: '  ', merged: false, simpleSpec: true,
  };
}

export function typstTable(t: TableModel, borders: Borders): string {
  const al = t.cols.map((c) => (c[0] === 'c' ? 'center' : c[0] === 'r' ? 'right' : 'left'));
  const head = borders !== 'none';
  const lines = [`columns: ${t.cols.length},`, `align: (${al.join(', ')},),`,
    `stroke: ${borders === 'none' ? 'none' : borders === 'all' ? '0.5pt' : '(x, y) => if y <= 1 { (top: 0.5pt) }'},`];
  t.rows.forEach((r, i) => lines.push(r.cells.map((c) => (i === 0 && head && c.trim() ? `[*${c}*]` : `[${c}]`)).join(', ') + ','));
  if (borders === 'header' || borders === 'booktabs') lines.push('table.hline(),');
  return `table(\n${lines.map((l) => '    ' + l).join('\n')}\n  )`;
}

/** Name of the innermost environment around `pos` whose name matches `names` (a regex source). */
export function insideEnv(s: string, pos: number, names: string): string | null {
  const re = new RegExp(`\\\\(begin|end)\\{(${names})\\}`, 'g');
  const stack: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) && m.index < pos) { if (m[1] === 'begin') stack.push(m[2]); else stack.pop(); }
  return stack.length ? stack[stack.length - 1] : null;
}

/** Inline maths ($…$, \(…\)) or display maths (\[…\], equation, align…) around the cursor. */
export function mathAt(s: string, pos: number, lang: Lang): 'inline' | 'display' | null {
  if (lang === 'typ') {
    const line = s.slice(s.lastIndexOf('\n', pos - 1) + 1, pos);
    return (line.replace(/\\\$/g, '').split('$').length - 1) % 2 ? 'inline' : null;
  }
  if (insideEnv(s, pos, 'equation\\*?|align\\*?|gather\\*?|multline\\*?|eqnarray\\*?|displaymath|math')) return 'display';
  let open = s.lastIndexOf('\\[', pos - 1);
  while (open > 0 && s[open - 1] === '\\') open = s.lastIndexOf('\\[', open - 2); // "\\[2pt]" is a row end
  const close = s.lastIndexOf('\\]', pos - 1);
  if (open >= 0 && open > close && pos - open < 3000) return 'display';
  const line = s.slice(s.lastIndexOf('\n', pos - 1) + 1, pos).replace(/\\./g, '');
  if ((line.replace(/\$\$/g, '').split('$').length - 1) % 2) return 'inline';
  return null;
}

// ---------- nesting list items (Tab / Shift-Tab) ----------

const LIST_TAG = /\\(begin|end)\{(itemize|enumerate|description)\}/g;

/** Line numbers [first, last] of the selection, if every non-blank line belongs to list items. */
function itemLines(state: EditorState): [number, number] | null {
  const r = state.selection.main;
  if (state.selection.ranges.length > 1) return null;
  const a = state.doc.lineAt(r.from).number, b = state.doc.lineAt(r.to).number;
  if (!/^\s*\\item\b/.test(state.doc.line(a).text)) return null;
  return [a, b];
}

/** Tab in a list item makes it (and any selected items after it) a sub-item of the item above. */
export function nestItems(view: EditorView, lang: Lang): boolean {
  const { state } = view;
  if (lang === 'typ') {
    const r = state.selection.main, a = state.doc.lineAt(r.from), b = state.doc.lineAt(r.to);
    if (!/^\s*[-+]\s/.test(a.text) || a.number < 2) return false;
    const prev = state.doc.line(a.number - 1).text;
    if (!/^\s*[-+]\s/.test(prev) && !/^\s+\S/.test(prev)) return false;
    const changes: ChangeSpec[] = [];
    for (let n = a.number; n <= b.number; n++) { const l = state.doc.line(n); if (l.text.trim()) changes.push({ from: l.from, insert: '  ' }); }
    view.dispatch({ changes, userEvent: 'input.indent' });
    return true;
  }
  const lines = itemLines(state);
  if (!lines) return false;
  const s = state.doc.toString(), first = state.doc.line(lines[0]), last = state.doc.line(lines[1]);
  const itemPos = first.from + /^\s*/.exec(first.text)![0].length;
  const env = enclosingList(s, itemPos);
  if (!env || state.doc.lineAt(env.end).number <= lines[1]) return false;
  // There must be an item of the same list above this one.
  let depth = 0, sibling = -1;
  const re = /\\(begin|end)\{(?:itemize|enumerate|description)\}|\\item\b/g;
  re.lastIndex = env.beginEnd;
  for (let m = re.exec(s); m && m.index < first.from; m = re.exec(s)) {
    if (m[1] === 'begin') depth++; else if (m[1] === 'end') depth--; else if (depth === 0) sibling = m.index;
  }
  if (sibling < 0) return false;
  const itemIndent = /^\s*/.exec(first.text)![0];
  const moved: string[] = [];
  for (let n = lines[0]; n <= lines[1]; n++) { const t = state.doc.line(n).text; moved.push(t.trim() ? '  ' + t : t); }
  const prevLine = state.doc.line(lines[0] - 1);
  const pm = /^(\s*)\\end\{(itemize|enumerate|description)\}\s*$/.exec(prevLine.text);
  if (pm && pm[1].length >= itemIndent.length && enclosingList(s, prevLine.from + pm[1].length + 1)?.begin === env.begin) {
    // The item above already has sub-items: join them.
    const insert = moved.join('\n') + '\n' + prevLine.text;
    view.dispatch({ changes: { from: prevLine.from, to: last.to, insert }, selection: { anchor: prevLine.from + Math.min(insert.length, (state.selection.main.head - first.from) + 2) }, userEvent: 'input.indent' });
    return true;
  }
  const kind = env.kind === 'description' ? 'itemize' : env.kind;
  const head = `${itemIndent}\\begin{${kind}}\n`;
  const insert = head + moved.join('\n') + `\n${itemIndent}\\end{${kind}}`;
  const off = state.selection.main.head - first.from;
  view.dispatch({ changes: { from: first.from, to: last.to, insert }, selection: { anchor: first.from + head.length + off + 2 }, userEvent: 'input.indent' });
  return true;
}

/** Shift-Tab in a sub-item moves it up a level; the sub-items after it stay under it. */
export function unnestItems(view: EditorView, lang: Lang): boolean {
  const { state } = view;
  if (lang === 'typ') {
    const r = state.selection.main, a = state.doc.lineAt(r.from), b = state.doc.lineAt(r.to);
    if (!/^\s+[-+]\s/.test(a.text)) return false;
    const changes: ChangeSpec[] = [];
    for (let n = a.number; n <= b.number; n++) { const l = state.doc.line(n); const w = Math.min(2, /^ */.exec(l.text)![0].length); if (w) changes.push({ from: l.from, to: l.from + w }); }
    view.dispatch({ changes, userEvent: 'input.indent' });
    return true;
  }
  const lines = itemLines(state);
  if (!lines) return false;
  const s = state.doc.toString(), first = state.doc.line(lines[0]);
  const env = enclosingList(s, first.from + /^\s*/.exec(first.text)![0].length);
  if (!env || !enclosingList(s, env.begin)) return false; // not a sub-item
  const bl = state.doc.lineAt(env.begin), el = state.doc.lineAt(env.end);
  if (bl.text.trim() !== s.slice(env.begin, env.beginEnd) || el.text.trim() !== s.slice(env.end, env.endEnd) || el.number <= lines[1]) return false;
  const text = (n: number) => state.doc.line(n).text;
  const out: string[] = [];
  const before: string[] = [];
  for (let n = bl.number + 1; n < lines[0]; n++) before.push(text(n));
  if (before.some((t) => t.trim())) out.push(bl.text, ...before, el.text.replace(/^(\s*)\\end/, `$1\\end`));
  const dedent = (t: string) => t.replace(/^ {1,2}/, '');
  for (let n = lines[0]; n <= lines[1]; n++) out.push(dedent(text(n)));
  const after: string[] = [];
  for (let n = lines[1] + 1; n < el.number; n++) after.push(text(n));
  if (after.some((t) => t.trim())) out.push(bl.text, ...after, el.text);
  const insert = out.join('\n');
  const startOfMoved = before.some((t) => t.trim()) ? [bl.text, ...before, el.text].join('\n').length + 1 : 0;
  const off = Math.max(0, state.selection.main.head - first.from - (first.text.length - dedent(first.text).length));
  view.dispatch({ changes: { from: bl.from, to: el.to, insert }, selection: { anchor: bl.from + startOfMoved + off }, userEvent: 'input.indent' });
  return true;
}

// ---------- web addresses in pasted text ----------

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>{}\\"]+[^\s<>{}\\"'.,;:!?)\]]/g;

/** Bare web addresses in plain LaTeX text become \url{…}; null when there are none. */
export function linkifyTex(text: string): string | null {
  if (!URL_RE.test(text)) return null;
  URL_RE.lastIndex = 0;
  return text.replace(URL_RE, (u) => `\\url{${(u.startsWith('www.') ? 'https://' + u : u).replace(/([%#])/g, '\\$1')}}`);
}

/** True when `pos` is inside a command's {argument} (where a \url would be wrong or already there). */
export function inArgument(s: string, pos: number): boolean {
  return /\\[a-zA-Z]+\*?(\[[^\]]*\])?\{[^{}\n]*$/.test(s.slice(Math.max(0, pos - 300), pos));
}

// ---------- Typst tables ----------

export interface TypTableMeta { named: string[]; columnsRaw: string; alignRaw: string | null; strokeRaw: string | null; header: number; bold: boolean; hasHash: boolean; /** table.header settings such as repeat: false */ headerOpts?: string[] }

/** Split Typst call arguments at top-level commas (brackets, strings and content blocks respected). */
/** End of the Typst string starting at `i` (the closing quote), or -1. */
function strEnd(s: string, i: number) {
  for (let j = i + 1; j < s.length; j++) { if (s[j] === '\\') j++; else if (s[j] === '"') return j; }
  return -1;
}

export function typArgs(s: string): string[] {
  const out: string[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    // A quote is a string only in code, not in [content] (5" screen).
    if (c === '"' && stack[stack.length - 1] !== '[') { const e = strEnd(s, i); if (e < 0) break; i = e; continue; }
    if (c === '/' && s[i + 1] === '/') { const nl = s.indexOf('\n', i); i = nl < 0 ? s.length : nl; continue; }
    if ('([{'.includes(c)) stack.push(c);
    else if (')]}'.includes(c)) stack.pop();
    else if (c === ',' && !stack.length) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out.map((a) => a.trim()).filter(Boolean);
}

/** Index of the bracket closing the one at `open` (any of ( [ {), or -1. */
function closeTyp(s: string, open: number): number {
  const stack: string[] = [];
  for (let i = open; i < s.length && i < open + 40000; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === '"' && stack[stack.length - 1] !== '[') { const e = strEnd(s, i); if (e < 0) return -1; i = e; continue; }
    if ('([{'.includes(c)) stack.push(c);
    else if (')]}'.includes(c)) { stack.pop(); if (!stack.length) return i; }
  }
  return -1;
}

/** The Typst table(...) around `pos`, as a grid; null if there is none or it is too unusual to edit safely. */
export function typTableAt(s: string, pos: number): (TableModel & { typ: TypTableMeta }) | null {
  let best: { at: number; open: number; close: number } | null = null;
  for (const m of s.matchAll(/(?<![.\w])table\(/g)) {
    if (m.index! > pos) break;
    const open = m.index! + m[0].length - 1, close = closeTyp(s, open);
    if (close >= pos - 1) best = { at: m.index!, open, close };
  }
  if (!best) {
    // Cursor in the figure around a table
    const fig = [...s.slice(0, pos).matchAll(/#figure\(/g)].pop();
    if (fig) { const c = closeTyp(s, fig.index! + 7); if (c >= pos) { const t = /(?<![.\w])table\(/.exec(s.slice(fig.index!, c)); if (t) return typTableAt(s, fig.index! + t.index + 6); } }
    return null;
  }
  const args = typArgs(s.slice(best.open + 1, best.close));
  const named: string[] = [];
  let columnsRaw = '', alignRaw: string | null = null, strokeRaw: string | null = null;
  const cells: { text: string; span: number; head: boolean; before?: string }[] = [];
  let pendingRule = '';
  const cellText = (a: string): string | null => {
    if (a.startsWith('[') && closeTyp(a, 0) === a.length - 1) return a.slice(1, -1).trim();
    if (/^(\$|"|[a-z][\w.-]*\()/.test(a)) return a.startsWith('$') ? a : `#${a}`;
    return null;
  };
  const take = (a: string, head: boolean): boolean => {
    if (/^table\.hline\(/.test(a)) { pendingRule = (pendingRule + ' ' + a).trim(); return true; }
    if (/^table\.vline\(/.test(a)) return false;
    const cm = /^table\.cell\(([^)]*)\)\s*(\[[\s\S]*\])$/.exec(a);
    if (cm) {
      if (/rowspan|[xy]\s*:/.test(cm[1])) return false;
      const span = +(/colspan\s*:\s*(\d+)/.exec(cm[1])?.[1] || 1);
      if (cm[1].replace(/colspan\s*:\s*\d+/, '').trim().replace(/^,|,$/g, '').trim()) return false;
      cells.push({ text: cm[2].slice(1, -1).trim(), span, head, before: pendingRule }); pendingRule = '';
      return true;
    }
    const t = cellText(a);
    if (t === null) return false;
    cells.push({ text: t, span: 1, head, before: pendingRule }); pendingRule = '';
    return true;
  };
  let header = 0;
  const headerOpts: string[] = [];
  for (const a of args) {
    const nm = /^([a-z][\w-]*)\s*:\s*([\s\S]*)$/.exec(a);
    if (nm) {
      if (nm[1] === 'columns') columnsRaw = nm[2];
      else if (nm[1] === 'align') alignRaw = nm[2];
      else if (nm[1] === 'stroke') strokeRaw = nm[2];
      else named.push(a);
      continue;
    }
    const hm = /^table\.header\(([\s\S]*)\)$/.exec(a);
    if (hm) {
      const all = typArgs(hm[1]);
      headerOpts.push(...all.filter((x) => /^[a-z][\w-]*\s*:/.test(x)));
      const inner = all.filter((x) => !/^[a-z][\w-]*\s*:/.test(x));
      const n0 = cells.length;
      for (const x of inner) if (!take(x, true)) return null;
      header = cells.length - n0;
      continue;
    }
    if (!take(a, false)) return null;
  }
  // Column count: a number, or a tuple of sizes.
  let ncols = 0;
  if (/^\d+$/.test(columnsRaw)) ncols = +columnsRaw;
  else if (/^\(.*\)$/s.test(columnsRaw)) ncols = typArgs(columnsRaw.slice(1, -1)).length;
  if (!ncols || !cells.length) return null;
  const rows: TableRow[] = [];
  let cur: TableRow | null = null, used = 0;
  for (const c of cells) {
    if (!cur || used >= ncols) { cur = { cells: [], spans: [], before: c.before || '', end: '' }; rows.push(cur); used = 0; }
    cur.cells.push(c.text); cur.spans.push(c.span); used += c.span;
  }
  const headerRows = header ? Math.max(1, Math.round(header / ncols)) : 0;
  const bold = headerRows > 0 ? rows[0].cells.every((c) => /^\*[^*]+\*$/.test(c) || !c) : rows[0].cells.length > 0 && rows[0].cells.every((c) => /^\*[^*]+\*$/.test(c));
  if (bold) rows[0].cells = rows[0].cells.map((c) => c.replace(/^\*([^*]+)\*$/, '$1'));
  const AL: Record<string, string> = { left: 'l', center: 'c', right: 'r' };
  let cols = Array(ncols).fill('l');
  if (alignRaw && /^\(.*\)$/s.test(alignRaw)) {
    const al = typArgs(alignRaw.slice(1, -1));
    if (al.length === ncols && al.every((x) => x in AL)) { cols = al.map((x) => AL[x]); alignRaw = null; }
  } else if (alignRaw && alignRaw in AL) { cols = Array(ncols).fill(AL[alignRaw]); alignRaw = null; }
  const lineStart = s.lastIndexOf('\n', best.at - 1) + 1;
  const hasHash = s[best.at - 1] === '#';
  const from = hasHash ? best.at - 1 : best.at;
  return {
    env: 'typst', envArg: '', spec: columnsRaw, cols, bars: false, rows, after: pendingRule,
    from, to: best.close + 1, indent: /^\s*/.exec(s.slice(lineStart, from))![0], merged: rows.some((r) => r.spans.some((x) => x > 1)), simpleSpec: /^\d+$/.test(columnsRaw),
    typ: { named, columnsRaw, alignRaw, strokeRaw, header: headerRows, bold, hasHash, headerOpts },
  };
}

export function detectTypBorders(t: TableModel & { typ: TypTableMeta }): Borders {
  const s = t.typ.strokeRaw;
  if (s === 'none' && !t.rows.some((r) => r.before) && !t.after) return 'none';
  if (s === '0.5pt' && !t.rows.some((r) => r.before)) return 'all';
  if (s && /^\(x, y\) => if y <= 1/.test(s)) return 'header';
  return 'keep';
}

/** Write a Typst table (edited in the grid) back; settings the grid doesn't show are kept as written. */
export function typstTableOut(t: TableModel, borders: Borders, meta?: TypTableMeta): string {
  const n = t.cols.length;
  const bold = meta ? meta.bold : borders !== 'none';
  const header = meta ? meta.header : borders !== 'none' ? 1 : 0;
  const al = t.cols.map((c) => (c[0] === 'c' ? 'center' : c[0] === 'r' ? 'right' : 'left'));
  const columns = meta && meta.columnsRaw && !/^\d+$/.test(meta.columnsRaw) && typArgs(meta.columnsRaw.slice(1, -1)).length === n ? meta.columnsRaw : String(n);
  const lines = [`columns: ${columns},`];
  if (meta?.alignRaw) lines.push(`align: ${meta.alignRaw},`);
  else if (!meta || al.some((a) => a !== 'left')) lines.push(`align: (${al.join(', ')},),`);
  const stroke = borders === 'keep' ? meta?.strokeRaw : borders === 'none' ? 'none' : borders === 'all' ? '0.5pt' : '(x, y) => if y <= 1 { (top: 0.5pt) }';
  if (stroke) lines.push(`stroke: ${stroke},`);
  for (const x of meta?.named || []) lines.push(x.replace(/,?\s*$/, ','));
  const cell = (r: TableRow, i: number, ri: number) => {
    let c = r.cells[i] ?? '';
    if (ri === 0 && bold && c.trim()) c = `*${c}*`;
    return r.spans[i] > 1 ? `table.cell(colspan: ${r.spans[i]})[${c}]` : `[${c}]`;
  };
  const headerRows: string[] = [];
  t.rows.forEach((r, ri) => {
    const used = r.spans.reduce((a, b) => a + b, 0);
    const row = { ...r, cells: used < n ? [...r.cells, ...Array(n - used).fill('')] : r.cells, spans: used < n ? [...r.spans, ...Array(n - used).fill(1)] : r.spans };
    if (borders === 'keep' && r.before) lines.push(r.before.split(/\s+(?=table\.hline)/).join(', ') + ',');
    const body = row.cells.map((_, i) => cell(row, i, ri)).join(', ');
    // All header rows go in one table.header(…), with its own settings (repeat: …) kept.
    if (ri < header) { headerRows.push(body); if (ri === Math.min(header, t.rows.length) - 1) lines.push(`table.header(${[...(meta?.headerOpts || []), ...headerRows].join(', ')}),`); }
    else lines.push(body + ',');
  });
  if (borders === 'keep' && t.after) lines.push(t.after + ',');
  else if (borders === 'header' || borders === 'booktabs') lines.push('table.hline(),');
  const ind = t.indent;
  return `${meta?.hasHash ? '#' : ''}table(\n${lines.map((l) => ind + '  ' + l).join('\n')}\n${ind})`;
}

// ---------- text colour and highlight ----------

/** Colours offered in the toolbar: [LaTeX (xcolor) name, Typst name, label, CSS]. */
export const TEXT_COLORS: [string, string, string, string][] = [
  ['red', 'red', 'Red', '#dc2626'], ['orange', 'orange', 'Orange', '#ea7a0c'], ['teal', 'green', 'Green', '#0f8a6a'],
  ['blue', 'blue', 'Blue', '#2563eb'], ['violet', 'purple', 'Purple', '#8b3fd9'], ['gray', 'gray', 'Grey', '#6b7280'],
];

interface ColorSpan { start: number; colFrom: number; colTo: number; open: number; close: number; end: number }

/** The \textcolor{c}{…} (or Typst #text(fill: c)[…]) whose text contains [from, to]. */
function colorAt(s: string, from: number, to: number, lang: Lang): ColorSpan | null {
  const re = lang === 'tex' ? /\\textcolor\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}\s*\{/g : /#text\(\s*fill:\s*([^()\[\]]+?)\s*\)\[/g;
  re.lastIndex = Math.max(0, from - 4000);
  let best: ColorSpan | null = null;
  for (let m = re.exec(s); m && m.index <= from; m = re.exec(s)) {
    const open = m.index + m[0].length - 1;
    if (open + 1 > from) continue;
    const close = lang === 'tex' ? closeBrace(s, open) : closeSquare(s, open);
    const colFrom = m.index + m[0].indexOf(m[1], lang === 'tex' ? 10 : 6);
    if (close >= to) best = { start: m.index, colFrom, colTo: colFrom + m[1].length, open, close, end: close + 1 };
  }
  return best;
}

function closeSquare(s: string, open: number): number {
  let d = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '[') d++; else if (s[i] === ']' && --d === 0) return i;
  }
  return -1;
}

/** Name of the text colour at the cursor ('' if none). */
export function colorActive(state: EditorState, lang: Lang): string {
  const r = state.selection.main, s = state.doc.toString();
  const c = colorAt(s, r.from, r.to, lang);
  return c ? s.slice(c.colFrom, c.colTo) : '';
}

/** Colour the selection (or change/remove the colour around it). color null = automatic (remove). */
export function setTextColor(view: EditorView, lang: Lang, color: string | null): boolean {
  const s = view.state.doc.toString();
  view.dispatch(view.state.changeByRange((r) => {
    const c = colorAt(s, r.from, r.to, lang);
    if (c && color) return { changes: { from: c.colFrom, to: c.colTo, insert: color }, range: EditorSelection.range(r.from + color.length - (c.colTo - c.colFrom), r.to + color.length - (c.colTo - c.colFrom)) };
    if (c) {
      const d = c.open + 1 - c.start;
      return { changes: [{ from: c.start, to: c.open + 1 }, { from: c.close, to: c.end }], range: EditorSelection.range(Math.max(c.start, r.from - d), Math.max(c.start, Math.min(r.to, c.close) - d)) };
    }
    if (!color) return { range: r };
    const before = lang === 'tex' ? `\\textcolor{${color}}{` : `#text(fill: ${color})[`;
    const end = lang === 'tex' ? closeAt(view.state.doc.toString(), r.from, r.to) : r.to;
    return { changes: [{ from: r.from, insert: before }, { from: end, insert: lang === 'tex' ? '}' : ']' }], range: EditorSelection.range(r.from + before.length, end + before.length) };
  }), { scrollIntoView: true, userEvent: 'input.format' });
  return true;
}

export function highlightActive(state: EditorState, lang: Lang): boolean {
  const r = state.selection.main, s = state.doc.toString();
  if (lang === 'tex') return !!enclosingCmd(s, r.from, r.to, ['hl']);
  return !!typHighlight(s, r.from, r.to);
}

function typHighlight(s: string, from: number, to: number): { start: number; open: number; close: number } | null {
  let best: { start: number; open: number; close: number } | null = null;
  for (const m of s.slice(0, from).matchAll(/#highlight(\([^()]*\))?\[/g)) {
    const open = m.index! + m[0].length - 1, close = closeSquare(s, open);
    if (close >= to) best = { start: m.index!, open, close };
  }
  return best;
}

/** Highlighter pen: \hl{…} (soul) or #highlight[…]; again to remove. */
export function toggleHighlight(view: EditorView, lang: Lang): boolean {
  const s = view.state.doc.toString();
  view.dispatch(view.state.changeByRange((r) => {
    const w = lang === 'tex' ? enclosingCmd(s, r.from, r.to, ['hl']) : null;
    const t = lang === 'typ' ? typHighlight(s, r.from, r.to) : null;
    const span = w ? { start: w.start, open: w.inner - 1, close: w.close } : t;
    if (span) {
      const d = span.open + 1 - span.start;
      return { changes: [{ from: span.start, to: span.open + 1 }, { from: span.close, to: span.close + 1 }], range: EditorSelection.range(Math.max(span.start, r.from - d), Math.max(span.start, Math.min(r.to, span.close) - d)) };
    }
    const before = lang === 'tex' ? '\\hl{' : '#highlight[';
    const end = lang === 'tex' ? closeAt(view.state.doc.toString(), r.from, r.to) : r.to;
    return { changes: [{ from: r.from, insert: before }, { from: end, insert: lang === 'tex' ? '}' : ']' }], range: EditorSelection.range(r.from + before.length, end + before.length) };
  }), { scrollIntoView: true, userEvent: 'input.format' });
  return true;
}
