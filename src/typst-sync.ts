// Exact PDF ↔ source jumps for Typst, which has no SyncTeX.
// For a jump we compile a throwaway copy of the sources in which every line of markup starts
// with an invisible marker, #metadata("otl:file:line");, and ask Typst where each marker
// landed (page, x, y). The live preview is never instrumented.

export interface SyncPoint { file: string; line: number; page: number; x: number; y: number }

const LABEL = '__otl';
const STMT = /^(let|set|show|import|include|if|else|for|while|return|break|continue|context)\b/;

/** Line numbers (0-based) whose start is in markup mode, with the column to insert the marker at. */
export function markupLineStarts(src: string): Map<number, number> {
  const out = new Map<number, number>();
  // Modes: m = markup, c = code (braces/parens), l = code until end of line (#let …), x = #expr chain
  const stack: string[] = ['m'];
  const top = () => stack[stack.length - 1];
  let i = 0, line = 0, lineStart = true;
  const n = src.length;
  const consider = () => {
    if (top() !== 'm') return;
    let j = i;
    while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
    const rest = src.slice(j, j + 8);
    if (j >= n || src[j] === '\n' || src[j] === '\r') return;
    let col = j - i;
    if (/^(-|\+|\d+\.)[ \t]*(\r?\n|$)/.test(src.slice(j, j + 12))) return; // an empty list item: nothing to mark
    const head = /^(=+|-|\+|\d+\.)[ \t]+/.exec(src.slice(j, j + 12)); // headings, bullets and numbered items
    if (head) col += head[0].length; // after the heading/list marker
    else if (/^[#$`<\]/)}]|^\/ /.test(rest)) return; // code, maths, raw, labels, comments, term lists
    out.set(line, col);
  };
  while (i < n) {
    if (lineStart) { consider(); lineStart = false; }
    const ch = src[i], m = top();
    if (ch === '\n') {
      if (m === 'l') stack.pop();
      if (top() === 'x') stack.pop();
      line++; i++; lineStart = true; continue;
    }
    if (m === 'x') {
      // after `#name`: calls, content arguments and fields keep the expression going
      if (ch === '(') { stack.push('c'); i++; continue; }
      if (ch === '[') { stack.push('m'); i++; continue; }
      if (ch === '.' && /[A-Za-z_]/.test(src[i + 1] || '')) { i++; while (i < n && /[\w-]/.test(src[i])) i++; continue; }
      stack.pop(); continue;
    }
    if (m === 'm') {
      if (ch === '\\') { i += src[i + 1] === '\n' ? 1 : 2; continue; } // `\` at a line end is a line break: keep the newline
      if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); line += (src.slice(i, e < 0 ? n : e).match(/\n/g) || []).length; i = e < 0 ? n : e + 2; continue; }
      if (ch === '`') {
        let k = i; while (src[k] === '`') k++;
        const ticks = src.slice(i, k);
        const e = ticks.length >= 3 ? src.indexOf(ticks, k) : src.indexOf('`', k);
        const end = e < 0 ? n : e + (ticks.length >= 3 ? ticks.length : 1);
        line += (src.slice(i, end).match(/\n/g) || []).length; i = end; continue;
      }
      if (ch === '$') {
        let k = i + 1; while (k < n && !(src[k] === '$' && src[k - 1] !== '\\')) k++;
        line += (src.slice(i, k).match(/\n/g) || []).length; i = k + 1; continue;
      }
      if (ch === ']' && stack.length > 1) { stack.pop(); i++; continue; }
      if (ch === '#') {
        const nx = src[i + 1] || '';
        if (nx === '{') { stack.push('c'); i += 2; continue; }
        if (nx === '[') { stack.push('m'); i += 2; continue; }
        if (nx === '(') { stack.push('c'); i += 2; continue; }
        const kw = STMT.exec(src.slice(i + 1, i + 12));
        if (kw) { stack.push('l'); i += 1 + kw[0].length; continue; }
        if (/[A-Za-z_]/.test(nx)) { i++; while (i < n && /[\w-]/.test(src[i])) i++; stack.push('x'); continue; }
        i++; continue;
      }
      i++; continue;
    }
    // code (c or l)
    if (ch === '"') { i++; while (i < n && src[i] !== '"') { if (src[i] === '\\') i++; if (src[i] === '\n') line++; i++; } i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); line += (src.slice(i, e < 0 ? n : e).match(/\n/g) || []).length; i = e < 0 ? n : e + 2; continue; }
    if (ch === '{' || ch === '(') { stack.push('c'); i++; continue; }
    if (ch === '[') { stack.push('m'); i++; continue; }
    if ((ch === '}' || ch === ')') && m === 'c') { stack.pop(); if (top() === 'x') { i++; continue; } i++; continue; }
    i++;
  }
  return out;
}

/** The source with a marker at the start of every markup line. */
export function instrument(src: string, file: string): string {
  const starts = markupLineStarts(src);
  const lines = src.split('\n');
  return lines.map((l, k) => {
    const col = starts.get(k);
    if (col === undefined) return l;
    // No label (it would attach to an enclosing heading); `;` ends the expression so what follows stays text.
    return l.slice(0, col) + `#metadata("otl:${file}:${k + 1}");` + l.slice(col);
  }).join('\n');
}

/** Appended to the main file: one metadata element listing every marker's position. */
export const POSITIONS = `\n#context [#metadata(query(metadata).filter(m => type(m.value) == str and m.value.starts-with("otl:")).map(m => { let p = m.location().position(); (m.value.slice(4), p.page, p.x.pt(), p.y.pt()) }))<${LABEL}_pos>]\n`;
export const POSITIONS_SELECTOR = `<${LABEL}_pos>`;

export function parsePoints(raw: unknown): SyncPoint[] {
  const arr = Array.isArray(raw) ? (Array.isArray(raw[0]) && typeof raw[0][0] !== 'string' ? raw[0] : raw) : [];
  const out: SyncPoint[] = [];
  for (const e of arr as unknown[]) {
    if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
    const at = e[0].lastIndexOf(':');
    out.push({ file: e[0].slice(0, at), line: Number(e[0].slice(at + 1)), page: Number(e[1]), x: Number(e[2]), y: Number(e[3]) });
  }
  return out;
}

/** The marker for a source line: the last one at or before it in that file. */
export function forwardPoint(points: SyncPoint[], file: string, line: number): SyncPoint | null {
  let best: SyncPoint | null = null;
  for (const p of points) if (p.file === file && p.line <= line && (!best || p.line > best.line)) best = p;
  return best;
}

/** The source line for a click: the nearest marker above the click on that page (closest by x on ties). */
export function inversePoint(points: SyncPoint[], page: number, x: number, y: number): SyncPoint | null {
  let best: SyncPoint | null = null, bestScore = Infinity;
  for (const p of points) {
    if (p.page !== page) continue;
    const dy = y - p.y; // markers sit at the start of their line; prefer ones just above the click
    const score = (dy >= -4 ? dy : 1000 - dy) + Math.abs(x - p.x) * 0.02;
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best;
}
