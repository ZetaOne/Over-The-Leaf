// Writing aids on top of the editor:
//  - a live KaTeX preview of the maths you are editing (the source never hides the result),
//  - a small formatting bubble over selected text,
//  - a "/" insert menu at the start of a line,
//  - typed auto-format: "- ", "1. ", "# " and smart quotes, undone by an immediate Backspace.
import { StateField, StateEffect, type EditorState, type Extension } from '@codemirror/state';
import { EditorView, showTooltip, keymap, type Tooltip } from '@codemirror/view';
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { Prec } from '@codemirror/state';
import * as RE from './richedit';
import { renderMath, docMacros, displayBody } from './visual';
import { keyLabel } from './platform';

// ---------- maths under the cursor ----------
export interface MathSpan { from: number; to: number; tex: string; display: boolean }

const ENV_RE = /\\(begin|end)\{(equation|align|gather|multline|flalign|eqnarray|displaymath|math)(\*?)\}/g;

/** The maths around `pos` in LaTeX source, with its body ready for KaTeX; null outside maths. */
export function mathSpanAt(state: EditorState, pos: number): MathSpan | null {
  const W = 6000, base = Math.max(0, pos - W);
  const s = state.doc.sliceString(base, Math.min(state.doc.length, pos + W));
  const p = pos - base;
  // Environments: the last \begin before the cursor whose \end is after it.
  let best: MathSpan | null = null;
  for (const m of s.matchAll(ENV_RE)) {
    if (m.index! > p) break;
    if (m[1] !== 'begin') continue;
    const name = m[2] + m[3], open = m.index! + m[0].length, endTag = `\\end{${name}}`;
    const close = s.indexOf(endTag, open);
    if (close >= 0 && close + endTag.length >= p) best = { from: base + m.index!, to: base + close + endTag.length, tex: displayBody(name, s.slice(open, close)), display: true };
  }
  if (best) return best.tex.trim() ? best : null;
  // \[ … \] and $$ … $$ (may span lines)
  for (const [o, c] of [['\\[', '\\]'], ['$$', '$$']] as const) {
    let open = s.lastIndexOf(o, p - 1);
    while (open > 0 && o === '\\[' && s[open - 1] === '\\') open = s.lastIndexOf(o, open - 2); // "\\[2pt]" is a row end
    if (open < 0) continue;
    if (o === '$$') {
      // Count $$ before the cursor (from the start of the document, not of this window): odd means inside one.
      const before = state.doc.sliceString(0, pos).replace(/\\\$/g, '').split('$$').length - 1;
      if (before % 2 === 0) continue;
    } else if (s.lastIndexOf(c, p - 1) > open) continue;
    const close = s.indexOf(c, open + 2);
    if (close < 0 || close + 2 < p) continue;
    const tex = s.slice(open + 2, close);
    return tex.trim() ? { from: base + open, to: base + close + 2, tex, display: true } : null;
  }
  // Inline: $…$ and \(…\) on the current line.
  const ls = s.lastIndexOf('\n', p - 1) + 1, le = s.indexOf('\n', p) < 0 ? s.length : s.indexOf('\n', p);
  const line = s.slice(ls, le);
  let open = -1, kind = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '%' && !kind) break;
    if (ch === '\\') {
      if (line[i + 1] === '(' && !kind) { open = i; kind = '('; i++; continue; }
      if (line[i + 1] === ')' && kind === '(') { if (ls + open <= p && p <= ls + i + 2) return span(open, i + 2, line.slice(open + 2, i)); kind = ''; i++; continue; }
      i++; continue;
    }
    if (ch === '$') {
      if (line[i + 1] === '$') { i++; continue; }
      if (!kind) { open = i; kind = '$'; }
      else if (kind === '$') { if (ls + open <= p && p <= ls + i + 1) return span(open, i + 1, line.slice(open + 1, i)); kind = ''; }
    }
  }
  return null;
  function span(a: number, b: number, tex: string): MathSpan | null {
    return tex.trim() ? { from: base + ls + a, to: base + ls + b, tex, display: false } : null;
  }
}

/** Shows the rendered maths just above the formula while the cursor is inside its source. */
export function mathPreview(onEdit?: () => void): Extension {
  const field = StateField.define<Tooltip | null>({
    create: (st) => previewFor(st, onEdit),
    update: (v, tr) => (tr.docChanged || tr.selection ? previewFor(tr.state, onEdit) : v),
    provide: (f) => showTooltip.from(f),
  });
  return [field, EditorView.baseTheme({
    '.cm-tooltip.cm-math-preview': { padding: '6px 12px', maxWidth: 'min(640px, 90vw)', overflowX: 'auto', borderRadius: '6px', boxShadow: '0 4px 14px rgba(0,0,0,.16)' },
    '.cm-math-preview .katex-display': { margin: '2px 0' },
    '.cm-math-preview-hint': { font: '10px var(--font-ui, system-ui, sans-serif)', opacity: '0.55', marginTop: '2px', textAlign: 'right' },
    '.cm-math-preview': { position: 'relative' },
    '.cm-math-edit': { position: 'absolute', top: '2px', right: '4px', border: 'none', background: 'none', cursor: 'pointer', opacity: '0.55', font: '11px var(--font-ui, system-ui, sans-serif)', color: 'inherit', padding: '1px 4px', borderRadius: '4px' },
    '.cm-math-edit:hover': { opacity: '1', background: 'color-mix(in srgb, currentColor 10%, transparent)' },
    '.cm-math-preview:has(.cm-math-edit)': { paddingRight: '52px' },
  })];
}

/** The small "✎ Edit" button that opens the equation editor. */
function editButton(onEdit?: () => void): HTMLElement[] {
  if (!onEdit) return [];
  const b = document.createElement('button');
  b.className = 'cm-math-edit';
  b.textContent = '✎ Edit';
  b.title = `Edit in the equation editor (${keyLabel('Alt-=')})`;
  b.dataset.coach = 'mathEditor';
  // Open on click (after the mouse is released), so nothing takes the focus back from the editor panel.
  b.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); };
  b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); onEdit(); };
  return [b];
}

function previewFor(st: EditorState, onEdit?: () => void): Tooltip | null {
  const sel = st.selection.main;
  if (st.selection.ranges.length > 1) return null;
  const m = mathSpanAt(st, sel.head);
  if (!m || (!sel.empty && (sel.from < m.from || sel.to > m.to))) return null;
  // Display maths: below the formula, where it covers nothing you are reading. Inline maths: above the line,
  // out of the way of autocomplete (which opens below the cursor). Anchored to the formula, not the cursor,
  // so it does not jump around as you type.
  const anchor = m.display ? st.doc.lineAt(m.to).from : m.from;
  return {
    pos: anchor, above: !m.display, strictSide: false, arrow: false,
    create: () => {
      const dom = document.createElement('div');
      dom.className = 'cm-math-preview';
      const out = document.createElement('div');
      renderMath(out, m.tex, m.display, docMacros(st.doc));
      dom.append(out, ...editButton(onEdit));
      return { dom };
    },
  };
}

// ---------- Typst maths ----------
const typSpans = new WeakMap<object, { from: number; to: number }[]>();

/** Whether position i (outside maths) is in Typst code rather than markup: inside the ( ) or { } of a #call
 *  on this line, or on a #let/#set/#show/#import line outside any [content]. */
function inTypCode(s: string, i: number): boolean {
  const ls = s.lastIndexOf('\n', i - 1) + 1;
  const line = s.slice(ls, i);
  const hash = line.lastIndexOf('#');
  if (hash < 0) return false;
  const stack: string[] = [];
  for (const ch of line.slice(hash)) { if ('([{'.includes(ch)) stack.push(ch); else if (')]}'.includes(ch)) stack.pop(); }
  const top = stack[stack.length - 1];
  if (top) return top !== '[';
  return /^\s*#(let|set|show|import|include)\b/.test(line) && line.indexOf('[', hash) < 0;
}

/** Every $…$ in a Typst document (escaped dollars, comments and raw text skipped). */
function typMathSpans(state: EditorState) {
  const hit = typSpans.get(state.doc);
  if (hit) return hit;
  const s = state.doc.toString(), out: { from: number; to: number }[] = [];
  let open = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (open < 0 && c === '/' && s[i + 1] === '/') { const nl = s.indexOf('\n', i); i = nl < 0 ? s.length : nl; continue; }
    if (open < 0 && c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 1; continue; }
    if (open < 0 && c === '`') { const fence = s.startsWith('```', i) ? '```' : '`'; const e = s.indexOf(fence, i + fence.length); i = e < 0 ? s.length : e + fence.length - 1; continue; }
    if (open >= 0 && c === '"') { const e = s.indexOf('"', i + 1); if (e > 0 && !s.slice(i, e).includes('\n')) { i = e; continue; } }
    // Strings in code (#let s = "cost $5", #link("…$")) are not maths; quotes in markup text are just quotes.
    if (open < 0 && c === '"' && inTypCode(s, i)) { let e = i + 1; while (e < s.length && s[e] !== '"') e += s[e] === '\\' ? 2 : 1; i = e; continue; }
    if (c === '$') { if (open < 0) open = i; else { out.push({ from: open, to: i + 1 }); open = -1; } }
  }
  typSpans.set(state.doc, out);
  return out;
}

/** The Typst formula around `pos`: body, and whether it is display maths ($ x $ with spaces). */
export function typMathAt(state: EditorState, pos: number): MathSpan | null {
  for (const sp of typMathSpans(state)) {
    if (sp.from > pos) break;
    if (pos <= sp.from || pos > sp.to) continue;
    const body = state.doc.sliceString(sp.from + 1, sp.to - 1);
    if (!body.trim()) return null;
    return { from: sp.from, to: sp.to, tex: body, display: /^\s/.test(body) && /\s$/.test(body) };
  }
  return null;
}

/** Live preview of Typst maths, drawn by the Typst compiler. */
export function typstMathPreview(onEdit?: () => void): Extension {
  let last: string | null = null; // the previous image stays up (faded) while the next one compiles
  const field = StateField.define<Tooltip | null>({
    create: (st) => typPreviewFor(st),
    update: (v, tr) => (tr.docChanged || tr.selection ? typPreviewFor(tr.state) : v),
    provide: (f) => showTooltip.from(f),
  });
  function typPreviewFor(st: EditorState): Tooltip | null {
    const sel = st.selection.main;
    if (st.selection.ranges.length > 1) return null;
    const m = typMathAt(st, sel.head);
    if (!m || (!sel.empty && (sel.from < m.from || sel.to > m.to))) return null;
    return {
      pos: m.display ? st.doc.lineAt(m.to).from : m.from, above: !m.display, strictSide: false, arrow: false,
      create: (view) => {
        const dom = document.createElement('div');
        dom.className = 'cm-math-preview cm-typ-preview';
        const img = document.createElement('img');
        img.alt = m.tex;
        const scale = Math.max(1, window.devicePixelRatio || 1);
        img.onload = () => { img.style.width = `${img.naturalWidth / scale}px`; };
        const status = document.createElement('div');
        status.className = 'cm-math-preview-hint';
        if (last) { img.src = last; img.style.opacity = '0.45'; } else status.textContent = 'Rendering…';
        dom.append(img, status, ...editButton(onEdit));
        const color = cssHex(getComputedStyle(view.contentDOM).color);
        import('./typmath').then(({ typstMathImage, typPreamble }) => typstMathImage(m.tex, m.display, color, typPreamble(st.doc.toString()))).then((url) => {
          if (url) { last = url; img.src = url; img.style.opacity = ''; status.textContent = ''; }
          else { img.style.opacity = '0.3'; status.textContent = 'Not valid Typst maths yet'; }
        }).catch(() => { status.textContent = 'Preview unavailable'; });
        return { dom };
      },
    };
  }
  return [field, EditorView.baseTheme({
    '.cm-tooltip.cm-math-preview': { padding: '6px 12px', maxWidth: 'min(640px, 90vw)', overflowX: 'auto', borderRadius: '6px', boxShadow: '0 4px 14px rgba(0,0,0,.16)' },
    '.cm-math-preview': { position: 'relative' },
    '.cm-math-edit': { position: 'absolute', top: '2px', right: '4px', border: 'none', background: 'none', cursor: 'pointer', opacity: '0.55', font: '11px var(--font-ui, system-ui, sans-serif)', color: 'inherit', padding: '1px 4px', borderRadius: '4px' },
    '.cm-math-preview:has(.cm-math-edit)': { paddingRight: '52px' },
    '.cm-typ-preview img': { display: 'block', margin: '0 auto', maxWidth: 'none', transition: 'opacity .1s' },
    '.cm-math-preview-hint': { font: '10px var(--font-ui, system-ui, sans-serif)', opacity: '0.55', marginTop: '2px', textAlign: 'right' },
  })];
}

function cssHex(c: string): string {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  return m ? '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('') : '#000000';
}

// ---------- selection bubble ----------
export type BubbleAct = 'bold' | 'italic' | 'underline' | 'mono' | 'link' | 'math' | 'comment';
export interface BubbleHooks {
  lang(): RE.Lang | null;
  act(a: BubbleAct): void;
}

const pointer = StateEffect.define<boolean>();
const focus = StateEffect.define<boolean>();

/** A small toolbar over the selection (Docs/Notion style), hidden while the mouse is still dragging. */
export function selectionBubble(hooks: BubbleHooks): Extension {
  const field = StateField.define<{ down: boolean; focused: boolean; tip: Tooltip | null }>({
    create: () => ({ down: false, focused: true, tip: null }),
    update(v, tr) {
      let { down, focused } = v;
      for (const e of tr.effects) { if (e.is(pointer)) down = e.value; if (e.is(focus)) focused = e.value; }
      if (down === v.down && focused === v.focused && !tr.docChanged && !tr.selection) return v;
      return { down, focused, tip: down || !focused ? null : bubbleFor(tr.state, hooks) };
    },
    provide: (f) => showTooltip.from(f, (v) => v.tip),
  });
  return [
    field,
    EditorView.focusChangeEffect.of((_s, on) => focus.of(on)),
    EditorView.domEventHandlers({
      mousedown: (e, view) => {
        if (e.button !== 0) return false;
        view.dispatch({ effects: pointer.of(true) });
        const up = () => { window.removeEventListener('mouseup', up, true); setTimeout(() => view.dispatch({ effects: pointer.of(false) })); };
        window.addEventListener('mouseup', up, true);
        return false;
      },
    }),
    EditorView.baseTheme({
      '.cm-tooltip.cm-bubble': { display: 'flex', gap: '1px', padding: '3px', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.18)', fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
      '.cm-bubble button': { all: 'unset', cursor: 'pointer', minWidth: '26px', height: '26px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '5px', fontSize: '13px', padding: '0 4px' },
      '.cm-bubble button:hover': { background: 'color-mix(in srgb, currentColor 12%, transparent)' },
      '.cm-bubble button.on': { background: 'color-mix(in srgb, var(--accent, #3b82f6) 22%, transparent)' },
      '.cm-bubble .sep': { width: '1px', margin: '4px 3px', background: 'color-mix(in srgb, currentColor 20%, transparent)' },
    }),
  ];
}

function bubbleFor(st: EditorState, hooks: BubbleHooks): Tooltip | null {
  const L = hooks.lang();
  const sel = st.selection.main;
  if (!L || sel.empty || st.selection.ranges.length > 1 || sel.to - sel.from > 20000) return null;
  if (!st.sliceDoc(sel.from, sel.to).trim()) return null;
  const on = (k: RE.InlineKind) => RE.inlineActive(st, L, k);
  return {
    pos: sel.from, above: true, strictSide: false, arrow: false,
    create: () => {
      const dom = document.createElement('div');
      dom.className = 'cm-bubble';
      dom.setAttribute('role', 'toolbar');
      const btn = (label: string, title: string, a: BubbleAct, active = false, style = '') => {
        const b = document.createElement('button');
        b.textContent = label; b.title = title; b.dataset.act = a;
        b.dataset.coach = ({ math: 'inlineMath', comment: 'lineComment' } as Record<string, string>)[a] || a;
        if (style) b.style.cssText = style;
        if (active) b.classList.add('on');
        // Keep the selection: act on mousedown and never take focus.
        b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); hooks.act(a); });
        return b;
      };
      const sep = () => Object.assign(document.createElement('span'), { className: 'sep' });
      dom.append(
        btn('B', `Bold (${keyLabel('Mod-b')})`, 'bold', on('bold'), 'font-weight:700'),
        btn('I', `Italic (${keyLabel('Mod-i')})`, 'italic', on('italic'), 'font-style:italic;font-family:Georgia,serif'),
        btn('U', `Underline (${keyLabel('Mod-u')})`, 'underline', on('underline'), 'text-decoration:underline'),
        btn('</>', 'Monospace / code', 'mono', on('mono'), 'font-family:ui-monospace,monospace;font-size:11px'),
        sep(),
        btn('🔗', `Link (${keyLabel('Mod-k')})`, 'link'),
        btn('∑', 'Make it maths ($…$)', 'math'),
        btn('💬', 'Comment on this', 'comment'),
      );
      return { dom };
    },
  };
}

// ---------- "/" insert menu ----------
export interface SlashItem { id: string; label: string; detail: string; words?: string; langs?: RE.Lang[] }
export const SLASH_ITEMS: SlashItem[] = [
  { id: 'h1', label: 'Heading 1', detail: '\\section', words: 'title section' },
  { id: 'h2', label: 'Heading 2', detail: '\\subsection', words: 'subsection' },
  { id: 'h3', label: 'Heading 3', detail: '\\subsubsection', words: 'subsubsection' },
  { id: 'bullets', label: 'Bulleted list', detail: 'itemize', words: 'bullet list itemize ul' },
  { id: 'numbers', label: 'Numbered list', detail: 'enumerate', words: 'number ordered list enumerate ol' },
  { id: 'table', label: 'Table…', detail: 'grid editor', words: 'table tabular grid' },
  { id: 'image', label: 'Image / figure…', detail: 'upload or pick', words: 'image picture figure graphic photo' },
  { id: 'equation', label: 'Equation', detail: 'numbered display maths', words: 'equation maths formula display' },
  { id: 'math', label: 'Inline maths', detail: '$ … $', words: 'inline maths formula dollar' },
  { id: 'cite', label: 'Citation…', detail: '\\cite from your .bib', words: 'citation cite reference bibliography' },
  { id: 'ref', label: 'Cross-reference…', detail: '\\ref to a label', words: 'cross reference ref label figure' },
  { id: 'mathEditor', label: 'Equation editor…', detail: 'build maths visually', words: 'equation editor visual maths formula wysiwyg mathlive' },
  { id: 'symbols', label: 'Symbol…', detail: 'α ≤ → ∑ ⇌ ℏ', words: 'symbol greek arrow operator chemistry physics units statistics' },
  { id: 'footnote', label: 'Footnote', detail: '\\footnote{}', words: 'footnote note' },
  { id: 'quote', label: 'Quote', detail: 'quotation block', words: 'quote blockquote quotation' },
  { id: 'code', label: 'Code block', detail: 'verbatim', words: 'code verbatim listing monospace' },
  { id: 'link', label: 'Link…', detail: 'web address', words: 'link url href hyperlink' },
  { id: 'pagebreak', label: 'Page break', detail: '\\newpage', words: 'page break newpage clearpage' },
  { id: 'toc', label: 'Table of contents', detail: '\\tableofcontents', words: 'contents toc outline' },
];

/** Completion source: "/" alone at the start of a line opens the insert menu. */
export function slashSource(lang: () => RE.Lang | null, onPick: (id: string) => void) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const L = lang();
    if (!L) return null;
    const m = ctx.matchBefore(/^\s*\/[\w -]{0,24}$/);
    if (!m) return null;
    const slash = m.from + m.text.indexOf('/');
    const line = ctx.state.doc.lineAt(ctx.pos);
    if (ctx.state.sliceDoc(ctx.pos, line.to).trim()) return null; // only on an otherwise empty line
    const s = ctx.state.doc.sliceString(Math.max(0, slash - 4000), slash);
    if (RE.mathAt(s, s.length, L) || (L === 'tex' && RE.insideEnv(s, s.length, 'verbatim|lstlisting|minted|comment'))) return null;
    const typ = L === 'typ';
    const detail = (it: SlashItem) => typ ? ({ h1: '=', h2: '==', h3: '===', bullets: '-', numbers: '+', equation: '$ … $', footnote: '#footnote[]', quote: '#quote', code: '```', pagebreak: '#pagebreak()', toc: '#outline()', cite: '@key', ref: '@label' } as Record<string, string>)[it.id] || it.detail : it.detail;
    return {
      from: slash + 1,
      validFor: /^[\w -]*$/,
      options: SLASH_ITEMS.filter((it) => !it.langs || it.langs.includes(L)).map((it, i) => ({
        label: it.label, detail: detail(it), boost: -i / 100,
        apply: (view: EditorView, _c: unknown, _from: number, to: number) => {
          // Remove the "/query" (and the line's indentation if that is all that is left), then insert.
          view.dispatch({ changes: { from: slash, to, insert: '' }, selection: { anchor: slash }, userEvent: 'delete' });
          onPick(it.id);
        },
      })),
    };
  };
}

// ---------- typed auto-format ----------
interface Undo { from: number; to: number; literal: string; at: number; back?: number }
const setUndo = StateEffect.define<Undo | null>();
const undoField = StateField.define<Undo | null>({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setUndo)) return e.value;
    return tr.docChanged || tr.selection ? null : v;
  },
});

/** Markdown-like shortcuts while typing LaTeX: "- " / "* " bullets, "1. " numbers, "#"/"##"/"### " headings,
 *  and "…" quotes as ``…''. Backspace straight afterwards puts back exactly what was typed. */
export function autoFormat(lang: () => RE.Lang | null): Extension {
  return [
    undoField,
    // Highest precedence: the bracket auto-closer would otherwise take the " first.
    Prec.highest(EditorView.inputHandler.of((view, from, to, text) => {
      if (lang() !== 'tex' || from !== to || view.state.selection.ranges.length > 1) return false;
      if (text !== ' ' && text !== '"') return false;
      const st = view.state, line = st.doc.lineAt(from);
      const before = st.doc.sliceString(line.from, from);
      if (/(^|[^\\])%/.test(before)) return false; // in a comment
      const ctx = st.doc.sliceString(Math.max(0, from - 4000), from);
      if (RE.mathAt(ctx, ctx.length, 'tex') || RE.insideEnv(ctx, ctx.length, 'verbatim|lstlisting|minted|comment|tikzpicture')) return false;
      const doc = st.doc.toString();
      const apply = (rf: number, rt: number, insert: string, cursor: number, literal: string, back?: number) => {
        view.dispatch({
          changes: { from: rf, to: rt, insert }, selection: { anchor: rf + cursor }, userEvent: 'input.type', scrollIntoView: true,
          effects: setUndo.of({ from: rf, to: rf + insert.length, literal, at: rf + cursor, back: back === undefined ? undefined : rf + back }),
        });
        return true;
      };
      if (text === '"') {
        const prev = st.doc.sliceString(from - 1, from);
        if (prev === '\\') return false;
        const open = !prev || /[\s([{~`]/.test(prev);
        return apply(from, from, open ? '``' : "''", 2, '"');
      }
      if (st.doc.sliceString(from, line.to).trim()) return false;
      // "#" on the last, empty item leaves the list and starts a heading below it.
      const hi = /^\s*\\item\s+(#{1,3})$/.exec(before);
      if (hi) {
        const env = RE.enclosingList(doc, from);
        if (!env || RE.enclosingList(doc, env.begin)) return false;
        const endLine = st.doc.lineAt(env.end);
        if (endLine.number !== line.number + 1 || st.doc.sliceString(endLine.from, env.end).trim()) return false;
        const bl = st.doc.lineAt(env.begin), ind = /^\s*/.exec(bl.text)![0];
        const head = `${ind}\\${['section', 'subsection', 'subsubsection'][hi[1].length - 1]}{}`;
        const only = !doc.slice(env.beginEnd, line.from).trim();
        const rf = only ? bl.from : line.from;
        const ins = only ? head : `${endLine.text}\n${head}`;
        const literal = st.doc.sliceString(rf, from) + ' ' + st.doc.sliceString(from, endLine.to);
        return apply(rf, endLine.to, ins, ins.length - 1, literal, from - rf + 1);
      }
      // Markdown habit right after an \item (Enter in a list already made one): drop the marker.
      const it = /^(\s*\\item\s+)([-*]|1[.)])$/.exec(before);
      if (it) return apply(line.from, from, it[1], it[1].length, before + ' ');
      const m = /^(\s*)([-*]|1[.)]|#{1,3})$/.exec(before);
      if (!m) return false;
      const [, ind, mark] = m;
      const literal = before + ' ';
      if (mark.startsWith('#')) {
        const cmd = ['section', 'subsection', 'subsubsection'][mark.length - 1];
        const ins = `${ind}\\${cmd}{}`;
        return apply(line.from, from, ins, ins.length - 1, literal);
      }
      const kind = /\d/.test(mark) ? 'enumerate' : 'itemize';
      if (RE.enclosingList(doc, from)) {
        const ins = `${ind}\\item `;
        return apply(line.from, from, ins, ins.length, literal);
      }
      const ins = `${ind}\\begin{${kind}}\n${ind}  \\item \n${ind}\\end{${kind}}`;
      return apply(line.from, line.to, ins, `${ind}\\begin{${kind}}\n${ind}  \\item `.length, literal);
    })),
    Prec.highest(keymap.of([
      {
        key: 'Backspace',
        run: (view) => {
          const u = view.state.field(undoField, false);
          const sel = view.state.selection.main;
          if (!u || !sel.empty || sel.head !== u.at) return false;
          view.dispatch({ changes: { from: u.from, to: u.to, insert: u.literal }, selection: { anchor: u.back ?? u.from + u.literal.length }, userEvent: 'delete', effects: setUndo.of(null) });
          return true;
        },
      },
      {
        // Enter at the end of a heading's braces leaves the heading instead of breaking it.
        key: 'Enter',
        run: (view) => {
          if (lang() !== 'tex') return false;
          const sel = view.state.selection.main;
          if (!sel.empty || view.state.selection.ranges.length > 1) return false;
          const line = view.state.doc.lineAt(sel.head);
          if (!/^\s*\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?\{.*\}\s*$/.test(line.text)) return false;
          if (view.state.sliceDoc(sel.head, line.to).trim() !== '}') return false;
          view.dispatch({ changes: { from: line.to, insert: '\n' }, selection: { anchor: line.to + 1 }, userEvent: 'input', scrollIntoView: true });
          return true;
        },
      },
    ])),
  ];
}
