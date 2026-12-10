// Hover cards for citations and cross-references, and the short "(Smith et al., 2024)" text used
// for citation chips in visual mode. Data comes from the project's .bib files and its labels.
import { hoverTooltip, EditorView, type Tooltip } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import type { BibEntry, LabelInfo } from './texttools';
import { renderMath, docMacros, displayBody } from './visual';

export interface RefData {
  lang(): 'tex' | 'typ' | null;
  bib(): Map<string, BibEntry>;
  labels(): Map<string, LabelInfo>;
  go(file: string, at: number, key?: string): void;
}

const CITE = /^(cite[a-zA-Z]*|[pP]arencite|[tT]extcite|[aA]utocite|[fF]ootcite|[sS]martcite|nocite)$/;
const REF = /^(ref|eqref|autoref|[cC]ref|pageref|nameref|vref|labelcref|[cC]pageref)$/;
const CMD = /\\([a-zA-Z]+)\*?((?:\s*\[[^\]]*\]){0,2})\s*\{([^}]*)\}/g;

/** Text for a citation chip: \citet → "Smith et al. (2024)", \cite → "(Smith et al., 2024; Doe, 2023)". */
export function citeLabel(cmd: string, keys: string[], bib: Map<string, BibEntry>): string | null {
  const es = keys.map((k) => bib.get(k));
  if (!es.length || es.some((e) => !e)) return null;
  const who = (e: BibEntry) => e.author || e.title.split(/\s+/).slice(0, 3).join(' ') || e.key;
  const yr = (e: BibEntry) => e.year || 'n.d.';
  if (/^(citet|textcite|Textcite|citealt)$/.test(cmd)) return es.map((e) => `${who(e!)} (${yr(e!)})`).join('; ');
  if (/^(citeauthor|Citeauthor)$/.test(cmd)) return es.map((e) => who(e!)).join('; ');
  if (/^citeyear/.test(cmd)) return es.map((e) => yr(e!)).join('; ');
  return `(${es.map((e) => `${who(e!)}, ${yr(e!)}`).join('; ')})`;
}

const KIND: Record<LabelInfo['kind'], string> = { figure: 'Figure', table: 'Table', equation: 'Equation', section: 'Section', other: 'Label' };

/** Text for a reference chip: "→ Figure: Growth curves of…" */
export function refLabel(keys: string[], labels: Map<string, LabelInfo>): string | null {
  const parts = keys.map((k) => labels.get(k));
  if (parts.some((p) => !p)) return null;
  return '→ ' + parts.map((p) => {
    const t = p!.kind === 'equation' ? '' : p!.text.length > 28 ? p!.text.slice(0, 27) + '…' : p!.text;
    return t ? `${KIND[p!.kind]}: ${t}` : `${KIND[p!.kind]} ${p!.label}`;
  }).join(', ');
}

interface Target { kind: 'cite' | 'ref'; keys: string[]; from: number; to: number }

/** The citation or reference under `pos`; hovering one key of a list shows just that key. */
function targetAt(view: EditorView, pos: number, lang: 'tex' | 'typ', data: RefData): Target | null {
  const line = view.state.doc.lineAt(pos), t = line.text, p = pos - line.from;
  if (lang === 'tex') {
    for (const m of t.matchAll(CMD)) {
      const a = m.index!, b = a + m[0].length;
      if (p < a || p > b) continue;
      const kind = CITE.test(m[1]) ? 'cite' : REF.test(m[1]) ? 'ref' : null;
      if (!kind) return null;
      const open = b - m[3].length - 1;
      let keys = m[3].split(',').map((k) => k.trim()).filter(Boolean);
      if (p > open && p < b) {
        let off = open + 1;
        for (const part of m[3].split(',')) { if (p >= off && p <= off + part.length) { keys = [part.trim()].filter(Boolean); break; } off += part.length + 1; }
      }
      return keys.length ? { kind, keys, from: line.from + a, to: line.from + b } : null;
    }
    return null;
  }
  // Typst: @key is a citation if the key is in the .bib, otherwise a reference; also #cite(<key>) / #ref(<key>).
  for (const m of t.matchAll(/@([\w:.-]*\w)|#(cite|ref)\(<([\w:.-]+)>/g)) {
    const a = m.index!, b = a + m[0].length;
    if (p < a || p > b) continue;
    if (m[1] && a > 0 && /[\w.]/.test(t[a - 1])) return null; // an e-mail address
    const key = m[1] || m[3];
    const kind = m[2] === 'cite' || (!m[2] && data.bib().has(key) && !data.labels().has(key)) ? 'cite' : 'ref';
    return { kind, keys: [key], from: line.from + a, to: line.from + b };
  }
  return null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function citeCard(e: BibEntry | undefined, key: string, data: RefData, lang: 'tex' | 'typ'): HTMLElement {
  const box = el('div', 'rc-item');
  if (!e) {
    box.classList.add('rc-missing');
    box.append(el('div', 'rc-title', `No entry “${key}”`), el('div', 'rc-meta', lang === 'tex' ? 'It isn’t in any .bib file of the project, so LaTeX will print “?”.' : 'It isn’t in the bibliography or a label of the project.'));
    return box;
  }
  const names = e.names.length > 6 ? [...e.names.slice(0, 6), 'et al.'] : e.names;
  box.append(el('div', 'rc-title', e.title || e.key));
  if (names.length) box.append(el('div', 'rc-authors', names.join(', ')));
  const meta = [e.venue, e.year].filter(Boolean).join(' · ');
  if (meta) box.append(el('div', 'rc-meta', meta));
  const foot = el('div', 'rc-foot');
  foot.append(el('span', 'rc-key', e.key));
  const link = e.doi ? `https://doi.org/${e.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}` : e.url;
  if (link && /^https?:\/\//.test(link)) { const a = el('a', 'rc-link', e.doi ? 'DOI ↗' : 'Link ↗'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; foot.append(a); }
  const go = el('button', 'rc-go', `Open ${e.file}`);
  go.onmousedown = (ev) => { ev.preventDefault(); data.go(e.file, -1, e.key); };
  go.dataset.key = e.key;
  foot.append(go);
  box.append(foot);
  return box;
}

function refCard(l: LabelInfo | undefined, key: string, view: EditorView, data: RefData, lang: 'tex' | 'typ'): HTMLElement {
  const box = el('div', 'rc-item');
  if (!l) {
    box.classList.add('rc-missing');
    box.append(el('div', 'rc-title', `No label “${key}”`), el('div', 'rc-meta', lang === 'tex' ? 'Nothing in the project has \\label{' + key + '}, so LaTeX will print “??”.' : 'Nothing in the project has <' + key + '>.'));
    return box;
  }
  box.append(el('div', 'rc-kind', KIND[l.kind]));
  if (l.kind === 'equation' && l.tex) {
    const m = el('div', 'rc-math');
    if (lang === 'tex') renderMath(m, displayBody(l.env || 'equation', l.tex), true, docMacros(view.state.doc));
    else {
      m.textContent = l.text;
      const color = getComputedStyle(view.contentDOM).color.match(/\d+/g)?.slice(0, 3).map((x) => (+x).toString(16).padStart(2, '0')).join('') || '000000';
      import('./typmath').then(({ typstMathImage, typPreamble }) => typstMathImage(l.tex!, true, '#' + color, typPreamble(view.state.doc.toString()))).then((url) => {
        if (!url) return;
        const img = document.createElement('img');
        img.onload = () => { img.style.width = `${img.naturalWidth / Math.max(1, window.devicePixelRatio || 1)}px`; };
        img.src = url;
        m.replaceChildren(img);
      }).catch(() => {});
    }
    box.append(m);
  } else if (l.text) box.append(el('div', 'rc-title', l.text));
  const foot = el('div', 'rc-foot');
  foot.append(el('span', 'rc-key', l.label));
  const go = el('button', 'rc-go', `Go to it${l.file ? ` (${l.file})` : ''}`);
  go.onmousedown = (ev) => { ev.preventDefault(); data.go(l.file, l.at ?? -1); };
  foot.append(go);
  box.append(foot);
  return box;
}

/** Hovering \cite{…}, \ref{…} (or Typst @key) shows what it points to. */
export function refHover(data: RefData): Extension {
  return [
    hoverTooltip((view, pos): Tooltip | null => {
      const lang = data.lang();
      if (!lang) return null;
      const t = targetAt(view, pos, lang, data);
      if (!t) return null;
      return {
        pos: t.from, end: t.to, above: true,
        create: () => {
          const dom = el('div', 'cm-refcard');
          const bib = t.kind === 'cite' ? data.bib() : null, labels = t.kind === 'ref' ? data.labels() : null;
          for (const k of t.keys.slice(0, 6)) dom.append(bib ? citeCard(bib.get(k), k, data, lang) : refCard(labels!.get(k), k, view, data, lang));
          if (t.keys.length > 6) dom.append(el('div', 'rc-meta', `…and ${t.keys.length - 6} more`));
          return { dom };
        },
      };
    }, { hoverTime: 350 }),
    EditorView.baseTheme({
      '.cm-tooltip.cm-tooltip-hover:has(.cm-refcard)': { borderRadius: '8px', boxShadow: '0 6px 20px rgba(0,0,0,.18)' },
      '.cm-refcard': { maxWidth: '420px', padding: '4px 0', font: '13px/1.4 var(--font-ui, system-ui, sans-serif)' },
      '.cm-refcard .rc-item': { padding: '6px 12px' },
      '.cm-refcard .rc-item + .rc-item': { borderTop: '1px solid color-mix(in srgb, currentColor 12%, transparent)' },
      '.cm-refcard .rc-title': { fontWeight: '600' },
      '.cm-refcard .rc-authors': { opacity: '0.85' },
      '.cm-refcard .rc-meta, .cm-refcard .rc-kind': { opacity: '0.65', fontSize: '12px' },
      '.cm-refcard .rc-kind': { textTransform: 'uppercase', letterSpacing: '.04em', fontSize: '10.5px' },
      '.cm-refcard .rc-math': { padding: '2px 0', overflowX: 'auto' },
      '.cm-refcard .rc-math .katex-display': { margin: '2px 0' },
      '.cm-refcard .rc-foot': { display: 'flex', gap: '10px', alignItems: 'center', marginTop: '4px', fontSize: '11.5px' },
      '.cm-refcard .rc-key': { fontFamily: 'ui-monospace, monospace', opacity: '0.6' },
      '.cm-refcard .rc-link': { color: 'var(--accent, #3b82f6)' },
      '.cm-refcard .rc-go': { marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--accent, #3b82f6)', cursor: 'pointer', padding: '0', font: 'inherit' },
      '.cm-refcard .rc-missing .rc-title': { color: '#dc2626' },
    }),
  ];
}
