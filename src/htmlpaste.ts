// Paste from Word, Google Docs and web pages: the clipboard's HTML becomes LaTeX or Typst markup.
// Bold/italic/underline/code/super/subscript, links, headings, (nested) lists, quotes, code blocks,
// tables (with merged cells) and maths (KaTeX/MathML TeX annotations, Wikipedia formula images).
import { mathToTypst } from './tex-to-typst';

type Lang = 'tex' | 'typ';
interface Flags { b: boolean; i: boolean; u: boolean; code: boolean; sup: boolean; sub: boolean; href: string }
type Run = { text: string; f: Flags; br?: boolean } | { math: string; f: Flags };
interface Cell { runs: Run[]; span: number; rows: number; head: boolean }
type Block =
  | { kind: 'p'; runs: Run[] }
  | { kind: 'h'; level: number; runs: Run[] }
  | { kind: 'list'; ordered: boolean; items: Block[][] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'pre'; text: string }
  | { kind: 'dmath'; tex: string }
  | { kind: 'table'; rows: Cell[][] }
  | { kind: 'wordli'; level: number; ordered: boolean; runs: Run[] };

export interface Converted { text: string; packages: string[] }

const NONE: Flags = { b: false, i: false, u: false, code: false, sup: false, sub: false, href: '' };
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH',
  'BLOCKQUOTE', 'PRE', 'HR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'NAV', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'ADDRESS', 'CENTER', 'CAPTION']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IFRAME', 'OBJECT', 'VIDEO', 'AUDIO', 'CANVAS', 'SVG', 'MATH']);

/** null when the HTML carries no formatting worth keeping (then the plain text is pasted). */
export function htmlToMarkup(html: string, lang: Lang): Converted | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = groupWordLists(blocksOf(doc.body, NONE));
  if (!meaningful(blocks)) return null;
  const w = new Writer(lang);
  let text = w.blocks(blocks).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // A "[" straight after \\ or \item would be read as an optional argument.
  if (lang === 'tex') text = text.replace(/(\\\\\s*|\\item\s*)\[/g, '$1{[}');
  return text ? { text, packages: [...w.packages] } : null;
}

// ---------- reading ----------
function styleFlags(el: HTMLElement, f: Flags): Flags {
  const g = { ...f };
  const tag = el.tagName.toUpperCase();
  if (tag === 'B' || tag === 'STRONG') g.b = true;
  if (tag === 'I' || tag === 'EM' || tag === 'CITE' || tag === 'DFN' || tag === 'VAR') g.i = true;
  if (tag === 'U' || tag === 'INS') g.u = true;
  if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP' || tag === 'TT') g.code = true;
  if (tag === 'SUP') g.sup = true;
  if (tag === 'SUB') g.sub = true;
  if (tag === 'A') { const h = el.getAttribute('href') || ''; if (/^(https?:|mailto:|ftp:)/i.test(h)) g.href = h; }
  const st = (el.getAttribute('style') || '').toLowerCase();
  if (st) {
    const fw = /font-weight\s*:\s*([a-z0-9]+)/.exec(st)?.[1];
    if (fw) g.b = /^(bold|bolder|[6-9]00)$/.test(fw); // Google Docs wraps everything in <b style="font-weight:normal">
    const fs = /font-style\s*:\s*([a-z]+)/.exec(st)?.[1];
    if (fs) g.i = fs === 'italic' || fs === 'oblique';
    if (/text-decoration(-line)?\s*:[^;]*underline/.test(st) && !g.href) g.u = true;
    const va = /vertical-align\s*:\s*([a-z]+)/.exec(st)?.[1];
    if (va === 'super') g.sup = true; else if (va === 'sub') g.sub = true;
    if (/font-family\s*:[^;]*(courier|consolas|monospace|menlo|monaco|source code|roboto mono)/.test(st)) g.code = true;
  }
  if (g.href) g.u = false; // links are underlined by the browser, not by the author
  return g;
}

function hidden(el: HTMLElement): boolean {
  const st = (el.getAttribute('style') || '').toLowerCase().replace(/\s/g, '');
  return /display:none|visibility:hidden|mso-list:ignore/.test(st) || el.getAttribute('aria-hidden') === 'true' || el.classList.contains('katex-html');
}

/** TeX for a maths element (KaTeX, MathML with a TeX annotation, Wikipedia's formula image), or null. */
function mathOf(el: HTMLElement): { tex: string; display: boolean } | null {
  const tag = el.tagName.toUpperCase();
  const ann = () => el.querySelector('annotation[encoding*="tex" i]')?.textContent?.trim() || '';
  if (el.classList.contains('katex-display')) { const t = ann(); if (t) return { tex: t, display: true }; }
  if (el.classList.contains('katex') || tag === 'MATH') {
    const t = ann();
    if (t) return { tex: t, display: tag === 'MATH' ? el.getAttribute('display') === 'block' : !!el.closest('.katex-display') };
  }
  if (tag === 'IMG' && /mwe-math-fallback/.test(el.className)) {
    const alt = (el.getAttribute('alt') || '').trim();
    const m = /^\{\\(display|text)style\s*(.*)\}$/s.exec(alt);
    return { tex: (m ? m[2] : alt).trim(), display: m?.[1] === 'display' || /mwe-math-fallback-image-display/.test(el.className) };
  }
  if (el.classList.contains('mwe-math-element')) {
    const img = el.querySelector('img.mwe-math-fallback-image-inline, img.mwe-math-fallback-image-display') as HTMLElement | null;
    const t = ann();
    if (t) return { tex: t.replace(/^\{\\(display|text)style\s*(.*)\}$/s, '$2').trim(), display: !!el.querySelector('.mwe-math-fallback-image-display') };
    if (img) return mathOf(img);
  }
  return null;
}

const isBlockEl = (n: Node) => n.nodeType === 1 && BLOCK.has((n as Element).tagName.toUpperCase());
const hasBlock = (el: Element): boolean => [...el.children].some((c) => isBlockEl(c) || hasBlock(c));

function inlineRuns(el: Node, f: Flags): Run[] {
  const out: Run[] = [];
  for (const n of el.childNodes) {
    if (n.nodeType === 3) { out.push({ text: n.textContent || '', f }); continue; }
    if (n.nodeType !== 1) continue;
    const c = n as HTMLElement, tag = c.tagName.toUpperCase();
    const m = mathOf(c);
    if (m) { out.push({ math: m.tex, f }); continue; }
    if (SKIP.has(tag) || hidden(c)) continue;
    if (tag === 'BR') { out.push({ text: '\n', f, br: true }); continue; }
    if (tag === 'IMG') continue;
    out.push(...inlineRuns(c, styleFlags(c, f)));
    if (isBlockEl(c)) out.push({ text: ' ', f }); // e.g. paragraphs inside a table cell
  }
  return out;
}

function blocksOf(parent: Node, f: Flags): Block[] {
  const out: Block[] = [];
  let cur: Run[] = [];
  const flush = () => { if (cur.some((r) => 'math' in r || r.text.trim())) out.push({ kind: 'p', runs: cur }); cur = []; };
  for (const n of parent.childNodes) {
    if (n.nodeType === 3) { cur.push({ text: n.textContent || '', f }); continue; }
    if (n.nodeType !== 1) continue;
    const el = n as HTMLElement, tag = el.tagName.toUpperCase();
    const m = mathOf(el);
    if (m) { if (m.display) { flush(); out.push({ kind: 'dmath', tex: m.tex }); } else cur.push({ math: m.tex, f }); continue; }
    if (SKIP.has(tag) || hidden(el)) continue;
    if (tag === 'BR') { cur.push({ text: '\n', f, br: true }); continue; }
    const g = styleFlags(el, f);
    if (!BLOCK.has(tag)) {
      if (hasBlock(el)) { flush(); out.push(...blocksOf(el, g)); } else cur.push(...inlineRuns(el, g));
      continue;
    }
    flush();
    if (/^H[1-6]$/.test(tag)) out.push({ kind: 'h', level: +tag[1], runs: inlineRuns(el, { ...g, b: false }) });
    else if (tag === 'UL' || tag === 'OL') out.push(listOf(el, g));
    else if (tag === 'TABLE') { const t = tableOf(el, g); if (t) out.push(t); }
    else if (tag === 'BLOCKQUOTE') out.push({ kind: 'quote', blocks: blocksOf(el, g) });
    else if (tag === 'PRE') out.push({ kind: 'pre', text: (el.textContent || '').replace(/\n$/, '') });
    else if (tag === 'HR') continue;
    else if (tag === 'P' && wordList(el)) out.push(wordList(el)!);
    else if (tag === 'P' && /\btitle\b/i.test(el.className)) out.push({ kind: 'h', level: 1, runs: inlineRuns(el, { ...g, b: false }) });
    else out.push(...blocksOf(el, g));
  }
  flush();
  return out;
}

function listOf(el: HTMLElement, f: Flags): Block {
  const items: Block[][] = [];
  for (const li of el.children) {
    const tag = li.tagName.toUpperCase();
    if (tag === 'LI') items.push(blocksOf(li, styleFlags(li as HTMLElement, f)));
    else if (tag === 'UL' || tag === 'OL') { // a nested list placed directly in the list (Docs does this)
      if (!items.length) items.push([]);
      items[items.length - 1].push(listOf(li as HTMLElement, f));
    }
  }
  return { kind: 'list', ordered: el.tagName.toUpperCase() === 'OL', items };
}

/** Word marks list paragraphs with mso-list styles and a hidden bullet span instead of <ul>/<ol>. */
function wordList(el: HTMLElement): Block | null {
  const st = el.getAttribute('style') || '';
  if (!/MsoListParagraph/i.test(el.className) && !/mso-list\s*:\s*l\d/i.test(st)) return null;
  const level = +(/level(\d+)/i.exec(st)?.[1] || 1);
  const bullet = el.querySelector('[style*="mso-list" i]')?.textContent?.trim() || '';
  return { kind: 'wordli', level, ordered: /^[\w]{1,4}[.)]$/.test(bullet), runs: inlineRuns(el, NONE) };
}

function groupWordLists(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < blocks.length; ) {
    const b = blocks[i];
    if (b.kind !== 'wordli') { out.push(b.kind === 'quote' ? { ...b, blocks: groupWordLists(b.blocks) } : b); i++; continue; }
    const run: Extract<Block, { kind: 'wordli' }>[] = [];
    while (i < blocks.length && blocks[i].kind === 'wordli') run.push(blocks[i++] as Extract<Block, { kind: 'wordli' }>);
    out.push(nest(run, run[0].level));
  }
  return out;
  function nest(items: Extract<Block, { kind: 'wordli' }>[], level: number): Block {
    const list: Block & { kind: 'list' } = { kind: 'list', ordered: items[0].ordered, items: [] };
    for (let k = 0; k < items.length; ) {
      if (items[k].level <= level || !list.items.length) { list.items.push([{ kind: 'p', runs: items[k].runs }]); k++; continue; }
      const deeper: typeof items = [];
      while (k < items.length && items[k].level > level) deeper.push(items[k++]);
      list.items[list.items.length - 1].push(nest(deeper, deeper[0].level));
    }
    return list;
  }
}

function tableOf(el: HTMLElement, f: Flags): Block | null {
  const rows: Cell[][] = [];
  for (const tr of el.querySelectorAll('tr')) {
    if (tr.closest('table') !== el) continue; // skip nested tables' rows
    const cells: Cell[] = [];
    for (const td of tr.children) {
      const tag = td.tagName.toUpperCase();
      if (tag !== 'TD' && tag !== 'TH') continue;
      cells.push({ runs: inlineRuns(td, styleFlags(td as HTMLElement, f)), span: Math.max(1, +(td.getAttribute('colspan') || 1)), rows: Math.max(1, +(td.getAttribute('rowspan') || 1)), head: tag === 'TH' });
    }
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return null;
  // A one-cell table is a layout box, not data: keep its text.
  if (rows.length === 1 && rows[0].length === 1) return { kind: 'p', runs: rows[0][0].runs };
  return { kind: 'table', rows };
}

function meaningful(blocks: Block[]): boolean {
  const runOk = (r: Run) => 'math' in r || (r.text.trim() && (r.f.b || r.f.i || r.f.u || r.f.code || r.f.sup || r.f.sub || !!r.f.href));
  return blocks.some((b) => b.kind !== 'p' || b.runs.some(runOk));
}

// ---------- writing ----------
const TEX_ESC: Record<string, string> = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' };

class Writer {
  packages = new Set<string>();
  constructor(readonly lang: Lang) {}

  esc(t: string): string {
    if (this.lang === 'tex') return t.replace(/[\\{}&%$#_^~]/g, (c) => TEX_ESC[c]);
    return t.replace(/[\\*_#@$`<>[\]~]/g, '\\$&').replace(/\/(?=[/*])/g, '\\/');
  }

  /** Escaped text with bare web addresses as \url{…}. */
  escLinks(t: string): string {
    let out = '', last = 0;
    for (const m of t.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>{}\\"]+[^\s<>{}\\"'.,;:!?)\]]/g)) {
      out += this.esc(t.slice(last, m.index));
      out += `\\url{${(m[0].startsWith('www.') ? 'https://' + m[0] : m[0]).replace(/[%#]/g, '\\$&')}}`;
      last = m.index! + m[0].length;
      this.packages.add('hyperref');
    }
    return out + this.esc(t.slice(last));
  }

  /** Inline runs → markup. Neighbouring runs with the same formatting are merged first. */
  inline(runs: Run[]): string {
    const groups: { f: Flags; text: string; math?: string; br?: boolean }[] = [];
    for (const r of runs) {
      if ('math' in r) { groups.push({ f: r.f, text: '', math: r.math }); continue; }
      if (r.br) { groups.push({ f: r.f, text: '', br: true }); continue; }
      const text = r.f.code ? r.text.replace(/[\s ]+/g, ' ') : r.text.replace(/[\s ]+/g, ' ');
      const last = groups[groups.length - 1];
      if (last && !last.math && !last.br && same(last.f, r.f)) last.text += text; else groups.push({ f: r.f, text });
    }
    let out = '';
    for (let k = 0; k < groups.length; k++) {
      const g = groups[k];
      if (g.br) {
        // No line break at the very start, and none straight after another (LaTeX: "There's no line here to end").
        if (!out.trim() || / \\{1,2}\n$/.test(out)) continue;
        out = out.replace(/ +$/, '') + (this.lang === 'tex' ? ' \\\\\n' : ' \\\n');
        continue;
      }
      if (g.math !== undefined) { out += this.lang === 'tex' ? `$${g.math}$` : `$${mathToTypst(g.math)}$`; continue; }
      const lead = /^\s*/.exec(g.text)![0], trail = /\s*$/.exec(g.text)![0];
      const core = g.text.trim();
      if (!core) { out += g.text ? ' ' : ''; continue; }
      const nx = groups[k + 1];
      const next = trail || !nx || nx.br ? '' : nx.math !== undefined ? '$' : nx.text[0] || '';
      out += (lead ? ' ' : '') + this.wrap(core, g.f, out.slice(-1), next) + (trail ? ' ' : '');
    }
    return out.replace(/ {2,}/g, ' ').replace(/^ +| +$/gm, '').replace(/( \\\\\n|\n)+$/, '');
  }

  private wrap(core: string, f: Flags, prev: string, next = ''): string {
    if (this.lang === 'tex') {
      let s = f.code || f.href ? this.esc(core) : this.escLinks(core);
      if (f.code) s = `\\texttt{${s}}`;
      if (f.sup) s = `\\textsuperscript{${s}}`;
      if (f.sub) s = `\\textsubscript{${s}}`;
      if (f.u) s = `\\underline{${s}}`;
      if (f.i) s = `\\textit{${s}}`;
      if (f.b) s = `\\textbf{${s}}`;
      if (f.href) {
        this.packages.add('hyperref');
        const url = f.href.replace(/[%#]/g, '\\$&');
        s = core === f.href || core === f.href.replace(/^mailto:/, '') ? `\\url{${url}}` : `\\href{${url}}{${s}}`;
      }
      return s;
    }
    // Typst: *…* and _…_ only work at word boundaries; inside words use the function forms.
    const word = /\w/.test(prev) || /\w/.test(next);
    let s = f.code ? (core.includes('`') ? `#raw(${JSON.stringify(core)})` : '`' + core + '`') : this.esc(core);
    if (f.sup) s = `#super[${s}]`;
    if (f.sub) s = `#sub[${s}]`;
    if (f.u) s = `#underline[${s}]`;
    if (f.i) s = word ? `#emph[${s}]` : `_${s}_`;
    if (f.b) s = word || f.i ? `#strong[${s}]` : `*${s}*`;
    if (f.href) s = core === f.href ? `#link(${JSON.stringify(f.href)})` : `#link(${JSON.stringify(f.href)})[${s}]`;
    return s;
  }

  blocks(bs: Block[], indent = ''): string {
    return bs.map((b) => this.block(b, indent)).filter((x) => x.trim()).join('\n\n');
  }

  private block(b: Block, ind: string): string {
    const tex = this.lang === 'tex';
    switch (b.kind) {
      case 'p': {
        const t = this.inline(b.runs);
        return ind + (tex ? t : t.replace(/^([=+\-/])(\s)/gm, '\\$1$2').replace(/^(\d+)\.(\s)/gm, '$1\\.$2')).replace(/\n/g, '\n' + ind);
      }
      case 'h': {
        const t = this.inline(b.runs).replace(/\s*\\\\\n/g, ' ').replace(/\n/g, ' ');
        if (!tex) return ind + '='.repeat(Math.min(b.level, 4)) + ' ' + t;
        return ind + `\\${['section', 'section', 'subsection', 'subsubsection', 'paragraph', 'paragraph', 'paragraph'][b.level]}{${t}}`;
      }
      case 'dmath': return tex ? `${ind}\\[\n${ind}  ${b.tex}\n${ind}\\]` : `${ind}$ ${mathToTypst(b.tex)} $`;
      case 'pre': return tex ? `${ind}\\begin{verbatim}\n${b.text}\n\\end{verbatim}` : `${ind}\`\`\`\n${b.text}\n\`\`\``;
      case 'quote': return tex ? `${ind}\\begin{quote}\n${this.blocks(b.blocks, ind + '  ')}\n${ind}\\end{quote}` : `${ind}#quote(block: true)[\n${this.blocks(b.blocks, ind + '  ')}\n${ind}]`;
      case 'list': {
        const env = b.ordered ? 'enumerate' : 'itemize';
        const items = b.items.map((blocks) => {
          const [first, ...rest] = blocks;
          const head = first && first.kind === 'p' ? this.inline(first.runs).replace(/\n/g, '\n' + ind + '    ') : '';
          const more = (first && first.kind !== 'p' ? [first, ...rest] : rest).map((x) => this.block(x, ind + '  ')).join('\n');
          const mark = tex ? '\\item ' : b.ordered ? '+ ' : '- ';
          return `${ind}${tex ? '  ' : ''}${mark}${head}${more ? '\n' + more : ''}`;
        });
        return tex ? `${ind}\\begin{${env}}\n${items.join('\n')}\n${ind}\\end{${env}}` : items.join('\n');
      }
      case 'table': return this.table(b.rows, ind);
      case 'wordli': return ind + this.inline(b.runs);
    }
  }

  private table(rows: Cell[][], ind: string): string {
    // Lay the cells out on a grid so row-spanning cells leave the right gaps below them.
    const grid: ({ cell: Cell; text: string } | 'span' | 'cover' | null)[][] = [];
    rows.forEach((cells, r) => {
      grid[r] ||= [];
      let c = 0;
      for (const cell of cells) {
        while (grid[r][c]) c++;
        const text = this.inline(cell.runs).replace(/\s*\\\\\n|\s*\\\n|\n/g, ' ').trim();
        grid[r][c] = { cell, text };
        for (let k = 1; k < cell.span; k++) grid[r][c + k] = 'span';
        for (let rr = 1; rr < cell.rows; rr++) { grid[r + rr] ||= []; for (let k = 0; k < cell.span; k++) grid[r + rr][c + k] = 'cover'; }
        c += cell.span;
      }
    });
    const cols = Math.max(...grid.map((row) => row.length));
    const head = rows[0].every((c) => c.head) || rows[0].every((c) => c.runs.every((r) => !('text' in r) || !r.text.trim() || r.f.b));
    if (this.lang === 'tex') {
      const lines = grid.map((row) => {
        const out: string[] = [];
        for (let c = 0; c < cols; c++) {
          const x = row[c];
          if (x === 'span') continue;
          if (!x || x === 'cover') { out.push(''); continue; }
          out.push(x.cell.span > 1 ? `\\multicolumn{${x.cell.span}}{l}{${x.text}}` : x.text);
        }
        return `${ind}${out.join(' & ')} \\\\`;
      });
      if (head && lines.length > 1) lines.splice(1, 0, `${ind}\\hline`);
      return `${ind}\\begin{tabular}{${'l'.repeat(cols)}}\n${ind}\\hline\n${lines.join('\n')}\n${ind}\\hline\n${ind}\\end{tabular}`;
    }
    const cellsOf = (row: (typeof grid)[number]) => {
      const out: string[] = [];
      for (let c = 0; c < cols; c++) {
        const x = row[c];
        if (x === 'span' || x === 'cover') continue;
        if (!x) { out.push('[]'); continue; }
        const opts = [x.cell.span > 1 ? `colspan: ${x.cell.span}` : '', x.cell.rows > 1 ? `rowspan: ${x.cell.rows}` : ''].filter(Boolean).join(', ');
        out.push(opts ? `table.cell(${opts})[${x.text}]` : `[${x.text}]`);
      }
      return out.join(', ');
    };
    const body = grid.map((row, r) => (r === 0 && head ? `${ind}  table.header(${cellsOf(row)}),` : `${ind}  ${cellsOf(row)},`));
    return `${ind}#table(\n${ind}  columns: ${cols},\n${body.join('\n')}\n${ind})`;
  }
}

const same = (a: Flags, b: Flags) => a.b === b.b && a.i === b.i && a.u === b.u && a.code === b.code && a.sup === b.sup && a.sub === b.sub && a.href === b.href;
