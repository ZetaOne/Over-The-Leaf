// Pure text helpers: outline, labels, bib keys, word count, line diff.
import type { FileContent } from './store';

export interface OutlineItem { level: number; title: string; file: string; line: number }

const LEVELS: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, frametitle: 6 };

/** LaTeX comments replaced by spaces (same length, so offsets stay valid). A % after an even run of backslashes starts a comment. */
export function blankTexComments(s: string): string {
  return s.replace(/(^|[^\\])((?:\\\\)*)%.*$/gm, (m, a: string, b: string) => a + b + ' '.repeat(m.length - a.length - b.length));
}

/** Environments whose contents LaTeX doesn't read as commands. */
const VERBATIM_ENV = /\\(begin|end)\{(verbatim|Verbatim|lstlisting|minted|comment|filecontents)\*?\}/;

/** BibTeX fields in order, as written (values keep their braces or quotes). Braces, quotes, escapes and # joins are respected. */
export function bibFields(body: string): [string, string][] {
  const out: [string, string][] = [];
  let i = 0;
  while (i < body.length) {
    const f = /^[\s,]*([A-Za-z][\w:.+-]*)\s*=\s*/.exec(body.slice(i));
    if (!f) break;
    i += f[0].length;
    const start = i;
    for (;;) {
      if (body[i] === '{') {
        for (let d = 0; i < body.length; i++) { const ch = body[i]; if (ch === '\\') { i++; continue; } if (ch === '{') d++; else if (ch === '}' && --d === 0) { i++; break; } }
      } else if (body[i] === '"') {
        i++;
        for (let d = 0; i < body.length; i++) { const ch = body[i]; if (ch === '\\') { i++; continue; } if (ch === '{') d++; else if (ch === '}') d--; else if (ch === '"' && d <= 0) { i++; break; } }
      } else i += /^[^,#}\s]*/.exec(body.slice(i))![0].length;
      const join = /^\s*#\s*/.exec(body.slice(i));
      if (join) i += join[0].length; else break;
    }
    out.push([f[1].toLowerCase(), body.slice(start, Math.min(i, body.length)).trim()]);
    if (i === start) i++;
  }
  return out;
}

/** A field value without its outer braces or quotes (and # joins). */
export function bibValue(v: string): string {
  return v.split(/\s*#\s*(?=["{\w])/).map((part) => part.replace(/^\{([\s\S]*)\}$/, '$1').replace(/^"([\s\S]*)"$/, '$1')).join('');
}

/** Outline following \input/\include from the main file (falls back to all .tex files). */
export function outline(files: Record<string, FileContent>, mainFile: string): OutlineItem[] {
  const out: OutlineItem[] = [];
  const visited = new Set<string>();
  const resolve = (name: string) => {
    for (const c of [name, name + '.tex', name.replace(/^\.?\//, '')]) if (typeof files[c] === 'string') return c;
    return null;
  };
  const walk = (file: string, depth: number) => {
    if (visited.has(file) || depth > 20) return;
    visited.add(file);
    const lines = (files[file] as string).split('\n');
    if (file.endsWith('.typ')) {
      // Typst: "= Heading" (level = number of =), and #include "file.typ".
      let raw = false;
      lines.forEach((l, i) => {
        if (((l.match(/```/g) || []).length) % 2) raw = !raw;
        else if (/^\s*```.*```/.test(l)) return;
        if (raw) return;
        const hd = /^\s*(=+)\s+(.+?)\s*(<[^>]+>)?\s*$/.exec(l);
        if (hd) out.push({ level: Math.min(hd[1].length + 1, 5), title: hd[2].replace(/[*_`]/g, ''), file, line: i + 1 });
        const inc = /#include\s+"([^"]+)"/.exec(l);
        if (inc) { const r = resolve(inc[1]); if (r) walk(r, depth + 1); }
      });
      return;
    }
    let verb = '';
    lines.forEach((raw, i) => {
      const v = VERBATIM_ENV.exec(raw);
      if (verb) { if (v && v[1] === 'end' && v[2] === verb) verb = ''; return; }
      if (v && v[1] === 'begin' && !new RegExp(`\\\\end\\{${v[2]}`).test(raw)) { verb = v[2]; return; }
      const line = blankTexComments(raw);
      const sec = /\\(part|chapter|section|subsection|subsubsection|paragraph|frametitle)\*?\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(line);
      if (sec) out.push({ level: LEVELS[sec[1]], title: sec[2].replace(/\\[a-zA-Z]+\s*/g, '').replace(/[{}]/g, ''), file, line: i + 1 });
      const inc = /\\(?:input|include|subfile)\{([^}]+)\}/g;
      let m;
      while ((m = inc.exec(line))) { const r = resolve(m[1].trim()); if (r) walk(r, depth + 1); }
    });
  };
  if (typeof files[mainFile] === 'string') walk(mainFile, 0);
  else for (const f of Object.keys(files)) if (/\.(tex|typ)$/.test(f)) walk(f, 0);
  return out;
}

export function labels(files: Record<string, FileContent>): string[] {
  const s = new Set<string>();
  for (const [p, c] of Object.entries(files)) {
    if (typeof c !== 'string') continue;
    if (p.endsWith('.tex')) for (const m of blankTexComments(c).matchAll(/\\label\{([^}]+)\}/g)) s.add(m[1]);
    if (p.endsWith('.typ')) for (const m of c.matchAll(/(?<![<\w])<([\w:.-]+)>(?!>)/g)) s.add(m[1]);
  }
  return [...s].sort();
}

export function citeKeys(files: Record<string, FileContent>): { key: string; info?: string }[] {
  const out: { key: string; info?: string }[] = [];
  for (const [p, c] of Object.entries(files)) {
    if (typeof c !== 'string') continue;
    if (p.endsWith('.bib')) {
      for (const e of bibEntries({ [p]: c })) out.push({ key: e.key, info: [e.title, e.names.join(', ')].filter(Boolean).join(' — ') || e.type });
    } else if (p.endsWith('.tex')) {
      for (const m of c.matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/g)) out.push({ key: m[1] });
    }
  }
  return out;
}

export interface BibEntry { key: string; type: string; title: string; author: string; year: string; venue: string; file: string; names: string[]; doi: string; url: string }

const TEX_ACCENT: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307',
  u: '\u0306', v: '\u030C', H: '\u030B', c: '\u0327', k: '\u0328', r: '\u030A' };
const TEX_LETTER: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ', '&': '&', '%': '%', '_': '_', '$': '$', '#': '#' };

/** Turn TeX accents and special letters (St{\'e}fan, G\"{o}del, {\o}, \ss) into Unicode. */
export function texToUnicode(v: string) {
  return v
    .replace(/\\(['`^"~=.]|[uvHckr](?=[\s{]))\s*(?:\{\s*(\\?[a-zA-Z])\s*\}|(\\?[a-zA-Z]))/g, (_m, a, b1, b2) => {
      const base = (b1 || b2).replace(/^\\([ij])$/, '$1');
      return (base + TEX_ACCENT[a]).normalize('NFC');
    })
    .replace(/\\([&%_$#])/g, '$1')
    .replace(/\\([a-zA-Z]{1,2})(?![a-zA-Z])\s*(?:\{\})?/g, (m, w) => (w in TEX_LETTER && !(w in TEX_ACCENT) ? TEX_LETTER[w] : m));
}

/** Strip TeX markup from a bib field for display. */
function plainField(v: string) {
  return texToUnicode(v).replace(/\\[a-zA-Z]+\*?\s*/g, '').replace(/[{}]/g, '').replace(/~/g, ' ').replace(/\s+/g, ' ').trim();
}

/** BibTeX entries with the fields a citation picker shows. */
export function bibEntries(files: Record<string, FileContent>): BibEntry[] {
  const out: BibEntry[] = [];
  for (const [p, c] of Object.entries(files)) {
    if (typeof c !== 'string' || !p.endsWith('.bib')) continue;
    for (const m of c.matchAll(/@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)(?=\n\s*@|$)/g)) {
      if (/^(comment|string|preamble)$/i.test(m[1])) continue;
      const fields = bibFields(m[3]);
      const field = (name: string) => { const f = fields.find(([n]) => n === name); return f ? plainField(bibValue(f[1])) : ''; };
      const author = field('author');
      const names = author.split(/\s+and\s+/i).map((a) => (a.includes(',') ? a.split(',')[0] : a.split(' ').pop() || '').trim()).filter(Boolean);
      out.push({ key: m[2], type: m[1].toLowerCase(), title: field('title'), year: field('year') || field('date').slice(0, 4),
        author: names.length > 2 ? `${names[0]} et al.` : names.join(' & '), venue: field('journal') || field('booktitle') || field('publisher'), file: p,
        names: author.split(/\s+and\s+/i).map((a) => (a.includes(',') ? a.split(',').slice(1).join(' ').trim() + ' ' + a.split(',')[0].trim() : a).trim()).filter(Boolean),
        doi: field('doi'), url: field('url') });
    }
  }
  return out;
}

/** Content of the first/last `re` match (ending in an opening brace) up to its matching brace. */
function braced(s: string, re: RegExp, last: boolean): string | null {
  const all = [...s.matchAll(re)];
  const m = last ? all[all.length - 1] : all[0];
  if (!m) return null;
  let d = 1, i = m.index! + m[0].length;
  for (const start = i; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') d++;
    else if (s[i] === '}' && --d === 0) return s.slice(start, i);
  }
  return s.slice(m.index! + m[0].length);
}

export interface LabelInfo { label: string; kind: 'figure' | 'table' | 'equation' | 'section' | 'other'; text: string; file: string; /** Equations: the maths and its environment */ tex?: string; env?: string; at?: number }

/** \label{...}s with what they label: the figure/table caption, the section title or the equation. */
export function labelInfo(files: Record<string, FileContent>): LabelInfo[] {
  const out: LabelInfo[] = [];
  for (const [p, raw] of Object.entries(files)) {
    if (typeof raw !== 'string' || !p.endsWith('.tex')) continue;
    const c = blankTexComments(raw);
    for (const m of c.matchAll(/\\label\{([^}]+)\}/g)) {
      const back = c.slice(Math.max(0, m.index! - 1500), m.index!);
      const env = [...back.matchAll(/\\(begin|end)\{(figure|table|equation|align|gather|multline|eqnarray|subfigure|wrapfigure)\*?\}/g)];
      const open = env.length && env[env.length - 1][1] === 'begin' ? env[env.length - 1][2] : '';
      // The caption of the same float: the last one before the label, else the first one after it.
      const capBefore = braced(back.split(/\\begin\{(?:figure|table)/).pop() || '', /\\caption(?:\[[^\]]*\])?\{/g, true);
      const cap = capBefore !== null ? [, capBefore] : (() => { const a = braced(c.slice(m.index!, m.index! + 600).split(/\\end\{(?:figure|table)/)[0], /\\caption(?:\[[^\]]*\])?\{/g, false); return a !== null ? [, a] : null; })();
      const sec = /\\(chapter|section|subsection|subsubsection|paragraph)\*?\{([^\n]*)\}\s*$/.exec(back);
      const kind: LabelInfo['kind'] = /figure/.test(open) ? 'figure' : open === 'table' ? 'table' : open ? 'equation' : sec ? 'section'
        : /^fig/.test(m[1]) ? 'figure' : /^tab/.test(m[1]) ? 'table' : /^eq/.test(m[1]) ? 'equation' : /^(sec|ch)/.test(m[1]) ? 'section' : 'other';
      // The innermost display-maths environment still open at the label (not a pmatrix or cases inside it).
      const stack: RegExpMatchArray[] = [];
      for (const e of back.matchAll(/\\(begin|end)\{((?:equation|align|flalign|alignat|gather|multline|eqnarray)\*?)\}/g)) { if (e[1] === 'begin') stack.push(e); else stack.pop(); }
      const b = stack.pop();
      const text = kind === 'section' && sec ? sec[2] : (kind === 'figure' || kind === 'table') && cap ? cap[1]! : kind === 'equation' ? (b ? back.slice(b.index! + b[0].length) : back.split(/\\begin\{[a-z]+\*?\}/).pop()!).trim().slice(-80) : '';
      let tex: string | undefined, envName: string | undefined;
      if (kind === 'equation' && open) {
        if (b) {
          const start = m.index! - back.length + b.index! + b[0].length, end = c.indexOf(`\\end{${b[2]}}`, m.index!);
          if (end > 0) { tex = c.slice(start, end); envName = b[2]; }
        }
      }
      out.push({ label: m[1], kind, text: plainField(text).slice(0, 120), file: p, tex, env: envName, at: m.index });
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

/** Typst <label>s with what they label: heading, figure/table caption or equation. */
export function typLabelInfo(files: Record<string, FileContent>): LabelInfo[] {
  const out: LabelInfo[] = [];
  for (const [p, c] of Object.entries(files)) {
    if (typeof c !== 'string' || !p.endsWith('.typ')) continue;
    for (const m of c.matchAll(/(?<![<\w])<([\w:.-]+)>(?!>)/g)) {
      const ls = c.lastIndexOf('\n', m.index! - 1) + 1, line = c.slice(ls, m.index!);
      const before = c.slice(Math.max(0, m.index! - 3000), m.index!).trimEnd();
      const label = m[1];
      const hd = /^\s*=+\s+(.*)$/.exec(line);
      if (hd) { out.push({ label, kind: 'section', text: hd[1].replace(/[*_`]/g, '').trim(), file: p, at: m.index }); continue; }
      if (before.endsWith('$')) {
        const open = before.lastIndexOf('$', before.length - 2);
        if (open >= 0) { out.push({ label, kind: 'equation', text: before.slice(open + 1, -1).trim().slice(0, 80), tex: before.slice(open + 1, -1), file: p, at: m.index }); continue; }
      }
      if (before.endsWith(')')) {
        const fig = before.lastIndexOf('#figure(');
        if (fig >= 0) {
          const body = before.slice(fig);
          const cap = /caption:\s*\[([\s\S]*?)\]\s*,?\s*(?:\w+\s*:|\)\s*$)/.exec(body)?.[1] || '';
          out.push({ label, kind: /(?<![.\w])table\(/.test(body) ? 'table' : 'figure', text: cap.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120), file: p, at: m.index });
          continue;
        }
      }
      out.push({ label, kind: /^fig/.test(label) ? 'figure' : /^tab/.test(label) ? 'table' : /^eq/.test(label) ? 'equation' : /^(sec|ch)/.test(label) ? 'section' : 'other', text: '', file: p, at: m.index });
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

export interface Unlabelled { kind: 'section' | 'figure' | 'table' | 'equation'; text: string; file: string; at: number }

/** Headings, captioned figures/tables and numbered equations that have no \label yet; `at` is where one goes. */
export function unlabelled(files: Record<string, FileContent>): Unlabelled[] {
  const out: Unlabelled[] = [];
  const close = (c: string, open: number) => { let d = 0; for (let i = open; i < c.length && i < open + 4000; i++) { if (c[i] === '\\') { i++; continue; } if (c[i] === '{') d++; else if (c[i] === '}' && --d === 0) return i; } return -1; };
  const commented = (c: string, i: number) => /(^|[^\\])%/.test(c.slice(c.lastIndexOf('\n', i - 1) + 1, i));
  for (const [file, c] of Object.entries(files)) {
    if (typeof c !== 'string' || !file.endsWith('.tex')) continue;
    const body = c.indexOf('\\begin{document}');
    for (const m of c.matchAll(/\\(chapter|section|subsection|subsubsection)\{/g)) {
      if (m.index! < body || commented(c, m.index!)) continue;
      const e = close(c, m.index! + m[0].length - 1);
      if (e < 0 || /^\s*\\label\{/.test(c.slice(e + 1, e + 200))) continue;
      out.push({ kind: 'section', text: plainField(c.slice(m.index! + m[0].length, e)), file, at: e + 1 });
    }
    for (const m of c.matchAll(/\\begin\{(figure|table|equation)(\*?)\}/g)) {
      if (commented(c, m.index!) || (m[1] === 'equation' && m[2])) continue;
      const endTag = `\\end{${m[1]}${m[2]}}`, start = m.index! + m[0].length, end = c.indexOf(endTag, start);
      if (end < 0) continue;
      const inner = c.slice(start, end);
      if (/\\label\{/.test(inner)) continue;
      if (m[1] === 'equation') { out.push({ kind: 'equation', text: inner.trim().replace(/\s+/g, ' ').slice(0, 80), file, at: start }); continue; }
      const cap = /\\caption(\[[^\]]*\])?\{/.exec(inner);
      if (!cap) continue;
      const ce = close(c, start + cap.index + cap[0].length - 1);
      if (ce < 0) continue;
      out.push({ kind: m[1] as 'figure' | 'table', text: plainField(c.slice(start + cap.index + cap[0].length, ce)).slice(0, 120), file, at: ce + 1 });
    }
  }
  return out;
}

/** A readable, unused label for `u`: sec:results, fig:growth-curves, eq:3, … */
export function newLabel(u: Unlabelled, taken: Set<string>): string {
  const pre = { section: 'sec', figure: 'fig', table: 'tab', equation: 'eq' }[u.kind];
  const words = u.kind === 'equation' ? [] : u.text.toLowerCase().replace(/\\[a-z]+/g, ' ').match(/[a-z0-9]+/g)?.filter((w) => !/^(the|a|an|of|and|in|on|for|to|with)$/.test(w)).slice(0, 3) || [];
  const base = `${pre}:${words.join('-') || '1'}`;
  let l = base, n = 2;
  while (taken.has(l)) l = `${base}-${n++}`;
  if (u.kind === 'equation') { n = 1; while (taken.has(`eq:${n}`)) n++; l = `eq:${n}`; }
  return l;
}

/** Approximate word count in the spirit of texcount. */
/** Word count for Typst: drop comments, maths, code (#...) and markup, then count as text. */
export function typstWordCount(src: string) {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ').replace(/\$[^$]*\$/g, ' ')
    .replace(/^\s*#(set|show|let|import|include)\b.*$/gm, ' ').replace(/#[a-zA-Z][\w.-]*(\([^()]*\))?/g, ' ')
    .replace(/<[\w:.-]+>|@[\w:.-]+/g, ' ').replace(/[*_=`\[\]]/g, ' ');
  return wordCount(text);
}

export function wordCount(src: string) {
  let body = src;
  const b = body.indexOf('\\begin{document}');
  if (b >= 0) body = body.slice(b + 16);
  const e = body.indexOf('\\end{document}');
  if (e >= 0) body = body.slice(0, e);
  body = blankTexComments(body).replace(/\\\$/g, ' ');
  const mathCount = (body.match(/\$\$[\s\S]*?\$\$|\$[^$]+\$|\\\[[\s\S]*?\\\]|\\begin\{(equation|align|gather|multline)\*?\}[\s\S]*?\\end\{\1\*?\}/g) || []).length;
  body = body.replace(/\$\$[\s\S]*?\$\$|\$[^$]+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g, ' ')
    .replace(/\\begin\{(equation|align|gather|multline|figure|table|tikzpicture|verbatim|lstlisting)\*?\}[\s\S]*?\\end\{\1\*?\}/g, ' ');
  const headers = (body.match(/\\(part|chapter|section|subsection|subsubsection)\*?\{/g) || []).length;
  body = body.replace(/\\(label|ref|eqref|cite\w*|includegraphics|input|include|usepackage|bibliography\w*|begin|end|vspace|hspace)\*?(\[[^\]]*\])?\{[^}]*\}/g, ' ')
    .replace(/\\[a-zA-Z@]+\*?/g, ' ').replace(/[{}[\]~&\\]/g, ' ');
  const words = body.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return { words, headers, math: mathCount, chars: body.replace(/\s/g, '').length };
}

export type DiffLine = { type: 'same' | 'add' | 'del'; text: string; a?: number; b?: number };

/** Line diff (LCS); falls back to a coarse diff for very large inputs. */
export function diffLines(a: string, b: string): DiffLine[] {
  const A = a.split('\n'), B = b.split('\n');
  let start = 0;
  while (start < A.length && start < B.length && A[start] === B[start]) start++;
  let endA = A.length, endB = B.length;
  while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) { endA--; endB--; }
  const out: DiffLine[] = [];
  for (let i = 0; i < start; i++) out.push({ type: 'same', text: A[i], a: i + 1, b: i + 1 });
  const a2 = A.slice(start, endA), b2 = B.slice(start, endB);
  if (a2.length * b2.length > 4_000_000) {
    a2.forEach((t, i) => out.push({ type: 'del', text: t, a: start + i + 1 }));
    b2.forEach((t, i) => out.push({ type: 'add', text: t, b: start + i + 1 }));
  } else {
    const n = a2.length, m = b2.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a2[i] === b2[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a2[i] === b2[j]) { out.push({ type: 'same', text: a2[i], a: start + i + 1, b: start + j + 1 }); i++; j++; }
      else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { out.push({ type: 'add', text: b2[j], b: start + j + 1 }); j++; }
      else { out.push({ type: 'del', text: a2[i], a: start + i + 1 }); i++; }
    }
  }
  for (let i = endA, j = endB; i < A.length; i++, j++) out.push({ type: 'same', text: A[i], a: i + 1, b: j + 1 });
  return out;
}

export interface Comment {
  id: string;
  path: string;
  line: number;
  anchor: string; // text of the line when the comment was made, to re-anchor after edits
  text: string;
  author: string;
  time: number;
  resolved?: boolean;
  replies: { author: string; text: string; time: number }[];
}
export const COMMENTS_PATH = '.overtheleaf/comments.json';

export function parseComments(c: FileContent | undefined): Comment[] {
  if (typeof c !== 'string') return [];
  try { return JSON.parse(c); } catch { return []; }
}

/** Find the comment's current line by looking for its anchor text near the stored line. */
export function reanchor(cm: Comment, content: string): number {
  const lines = content.split('\n');
  if (lines[cm.line - 1] === cm.anchor) return cm.line;
  let best = -1, dist = Infinity;
  lines.forEach((l, i) => { if (l === cm.anchor && Math.abs(i + 1 - cm.line) < dist) { dist = Math.abs(i + 1 - cm.line); best = i + 1; } });
  return best > 0 ? best : Math.min(cm.line, lines.length);
}
