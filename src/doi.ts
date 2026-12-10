// Look up a reference by DOI or arXiv ID and get it as tidy BibTeX (Crossref, or doi.org content
// negotiation, which also covers DataCite DOIs such as arXiv's 10.48550/arXiv.…).
import { bibFields, bibValue } from './texttools';

/** The DOI in a pasted string (a bare DOI, doi:…, a doi.org link, or an arXiv ID/link); null if none. */
export function findDoi(q: string): string | null {
  const s = q.trim();
  if (/^@\w+\s*\{/.test(s)) return null;
  // Old Wiley/SICI DOIs contain < > ( ) ; (10.1002/(SICI)1097-4636(199709)36:3<327::AID-JBM7>3.0.CO;2-H):
  // allow < > when they are balanced, and drop trailing punctuation only when it isn't part of the DOI.
  let t = s;
  try { if (/%[0-9a-f]{2}/i.test(t)) t = decodeURIComponent(t); } catch { /* keep as typed */ }
  const doi = /(?:doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s"]+)/i.exec(t)?.[1];
  if (doi) {
    let d = doi;
    const cut = (open: string, close: string) => { const i = d.indexOf(close); if (i >= 0 && !d.slice(0, i).includes(open)) d = d.slice(0, i); };
    cut('<', '>');
    // SICI uses <digits…>; any other < starts HTML (</a>) or a bracket around the DOI.
    const lt = d.search(/<(?!\d)/);
    if (lt >= 0) d = d.slice(0, lt);
    if (/</.test(d) && !/>/.test(d)) d = d.slice(0, d.indexOf('<'));
    for (;;) {
      const last = d.slice(-1);
      const unbalanced = (o: string, c: string) => d.split(c).length > d.split(o).length;
      if (/[.,;]/.test(last) || (last === ')' && unbalanced('(', ')')) || (last === ']' && unbalanced('[', ']')) || (last === '>' && unbalanced('<', '>'))) d = d.slice(0, -1);
      else break;
    }
    return d;
  }
  const ax = /(?:arxiv\.org\/(?:abs|pdf)\/|arxiv:\s*)?(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?$/i.exec(s)?.[1];
  return ax ? `10.48550/arXiv.${ax}` : null;
}

async function get(url: string, accept: string): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { Accept: accept } });
    if (!r.ok) return null;
    const t = (await r.text()).trim();
    return /^@\w+\s*\{/.test(t) ? t : null;
  } catch { return null; }
}

/** BibTeX for a DOI, laid out one field per line with a readable key (smith2024growth). */
export async function bibtexForDoi(doi: string): Promise<string | null> {
  const raw = (await get(`https://api.crossref.org/works/${encodeURIComponent(doi)}/transform/application/x-bibtex`, 'application/x-bibtex'))
    || (await get(`https://doi.org/${encodeURI(doi)}`, 'application/x-bibtex; charset=utf-8'));
  return raw ? tidyBibtex(raw, doi) : null;
}

/** One field per line, a readable key, and the DOI field present. */
export function tidyBibtex(raw: string, doi?: string): string {
  const m = /^@(\w+)\s*\{\s*([^,\s]*)\s*,([\s\S]*)\}\s*$/.exec(raw.trim());
  if (!m) return raw.trim();
  const fields = bibFields(m[3]).filter(([k]) => !/^(keywords|copyright|issn|isbn|abstract|language)$/.test(k)).map(([k, v]) => [k, v.replace(/\s+/g, ' ')] as [string, string]);
  const val = (k: string) => bibValue(fields.find(([n]) => n === k)?.[1] || '');
  if (doi && !fields.some(([n]) => n === 'doi')) fields.push(['doi', `{${doi}}`]);
  const last = (val('author').split(/\s+and\s+/i)[0] || '').split(',')[0].trim().split(/\s+/).pop() || 'ref';
  const word = (val('title').replace(/[{}\\]/g, '').toLowerCase().match(/[a-z]{3,}/g) || []).find((w) => !/^(the|and|for|with|from|into|via|its|are|our|how|why|what|on|of)$/.test(w)) || '';
  const key = `${last}${val('year')}${word}`.normalize('NFD').replace(/[^\w]/g, '').toLowerCase() || m[2];
  const order = ['author', 'title', 'journal', 'booktitle', 'publisher', 'year', 'volume', 'number', 'pages', 'doi', 'url'];
  fields.sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99));
  return `@${m[1].toLowerCase()}{${key},\n${fields.map(([k, v]) => `  ${k} = ${v},`).join('\n')}\n}`;
}
