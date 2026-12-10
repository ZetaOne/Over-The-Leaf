// Look up a reference by DOI or arXiv ID and get it as tidy BibTeX (Crossref, or doi.org content
// negotiation, which also covers DataCite DOIs such as arXiv's 10.48550/arXiv.…).

/** The DOI in a pasted string (a bare DOI, doi:…, a doi.org link, or an arXiv ID/link); null if none. */
export function findDoi(q: string): string | null {
  const s = q.trim();
  if (/^@\w+\s*\{/.test(s)) return null;
  const doi = /(?:doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s"<>]+)/i.exec(s)?.[1];
  if (doi) return doi.replace(/[.,;)\]]+$/, '');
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
  const fields: [string, string][] = [];
  const body = m[3];
  let i = 0;
  while (i < body.length) {
    const f = /^\s*([A-Za-z_-]+)\s*=\s*/.exec(body.slice(i));
    if (!f) break;
    i += f[0].length;
    let v = '';
    if (body[i] === '{') { let d = 0, j = i; for (; j < body.length; j++) { if (body[j] === '{') d++; else if (body[j] === '}' && --d === 0) break; } v = body.slice(i, j + 1); i = j + 1; }
    else if (body[i] === '"') { const j = body.indexOf('"', i + 1); v = body.slice(i, j + 1); i = j + 1; }
    else { const j = body.slice(i).search(/[,\n]|$/); v = body.slice(i, i + j).trim(); i += j; }
    if (!/^(keywords|copyright|issn|isbn|abstract|language)$/i.test(f[1])) fields.push([f[1].toLowerCase(), v.replace(/\s+/g, ' ')]);
    const c = body.slice(i).search(/\S/);
    if (c >= 0 && body[i + c] === ',') i += c + 1;
  }
  const val = (k: string) => fields.find(([n]) => n === k)?.[1].replace(/^[{"]|[}"]$/g, '') || '';
  if (doi && !fields.some(([n]) => n === 'doi')) fields.push(['doi', `{${doi}}`]);
  const last = (val('author').split(/\s+and\s+/i)[0] || '').split(',')[0].trim().split(/\s+/).pop() || 'ref';
  const word = (val('title').replace(/[{}\\]/g, '').toLowerCase().match(/[a-z]{3,}/g) || []).find((w) => !/^(the|and|for|with|from|into|via|its|are|our|how|why|what|on|of)$/.test(w)) || '';
  const key = `${last}${val('year')}${word}`.normalize('NFD').replace(/[^\w]/g, '').toLowerCase() || m[2];
  const order = ['author', 'title', 'journal', 'booktitle', 'publisher', 'year', 'volume', 'number', 'pages', 'doi', 'url'];
  fields.sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99));
  return `@${m[1].toLowerCase()}{${key},\n${fields.map(([k, v]) => `  ${k} = ${v},`).join('\n')}\n}`;
}
