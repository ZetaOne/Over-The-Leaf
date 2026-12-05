// Pure text helpers: outline, labels, bib keys, word count, line diff.
import type { FileContent } from './store';

export interface OutlineItem { level: number; title: string; file: string; line: number }

const LEVELS: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, frametitle: 6 };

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
        if (/^\s*```/.test(l)) raw = !raw;
        if (raw) return;
        const hd = /^\s*(=+)\s+(.+?)\s*(<[^>]+>)?\s*$/.exec(l);
        if (hd) out.push({ level: Math.min(hd[1].length + 1, 5), title: hd[2].replace(/[*_`]/g, ''), file, line: i + 1 });
        const inc = /#include\s+"([^"]+)"/.exec(l);
        if (inc) { const r = resolve(inc[1]); if (r) walk(r, depth + 1); }
      });
      return;
    }
    lines.forEach((raw, i) => {
      const line = raw.replace(/(^|[^\\])%.*$/, '$1');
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
    if (p.endsWith('.tex')) for (const m of c.matchAll(/\\label\{([^}]+)\}/g)) s.add(m[1]);
    if (p.endsWith('.typ')) for (const m of c.matchAll(/(?<![<\w])<([\w:.-]+)>(?!>)/g)) s.add(m[1]);
  }
  return [...s].sort();
}

export function citeKeys(files: Record<string, FileContent>): { key: string; info?: string }[] {
  const out: { key: string; info?: string }[] = [];
  for (const [p, c] of Object.entries(files)) {
    if (typeof c !== 'string') continue;
    if (p.endsWith('.bib')) {
      for (const m of c.matchAll(/@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)(?=\n@|$)/g)) {
        if (/^(comment|string|preamble)$/i.test(m[1])) continue;
        const title = /title\s*=\s*[{"]([^\n]*?)[}"]\s*,?\s*$/im.exec(m[3])?.[1];
        const author = /author\s*=\s*[{"]([^\n]*?)[}"]\s*,?\s*$/im.exec(m[3])?.[1];
        out.push({ key: m[2], info: [title, author].filter(Boolean).join(' — ') || m[1] });
      }
    } else if (p.endsWith('.tex')) {
      for (const m of c.matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/g)) out.push({ key: m[1] });
    }
  }
  return out;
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
  body = body.replace(/(^|[^\\])%.*$/gm, '$1');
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
