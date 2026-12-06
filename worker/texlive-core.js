// Shared logic for the on-demand TeX Live endpoint (used by the vite dev server and by
// worker/texlive-proxy.js). busytex's kpathsea asks GET <endpoint>/<format>/<name> whenever
// TeX can't find a file in the WebAssembly bundles; we look the file up in texlive-index.txt,
// download that package from CTAN (tlnet .tar.xz), and return the file.

export const CTAN = 'https://mirrors.ctan.org/systems/texlive/tlnet/archive';

/** kpathsea format number → default suffixes (kpse_file_format_type, TeX Live 2026). */
const SUFFIX = {
  3: ['.tfm'], 4: ['.afm'], 6: ['.bib'], 7: ['.bst'], 11: ['.map'], 20: ['.ofm', '.tfm'], 23: ['.ovf', '.vf'],
  26: ['.tex', '.sty', '.cls'], 30: ['.pro'], 32: ['.pfb', '.pfa'], 33: ['.vf'], 35: ['.ist'], 36: ['.ttf', '.ttc'],
  44: ['.enc'], 45: [''], 46: ['.sfd'], 47: ['.otf'], 51: ['.lua', '.luc'], 52: ['.fea'], 53: ['.cid'],
};

export function parseIndex(text) {
  const map = new Map();
  for (const line of text.split('\n')) {
    const [pkg, ...files] = line.split('\t');
    if (pkg) for (const f of files) if (!map.has(f)) map.set(f, pkg);
  }
  return map;
}

/** Formats whose loaders need the exact file name (luaotfload probes names without extensions
 *  and decides the font type from the extension), so we never serve them under another name. */
const EXACT = new Set([36, 47, 51, 52]);

/** Basenames to try for a lookup: the name itself, then with the format's suffixes. */
export function candidates(format, name) {
  const base = String(name).split('/').pop();
  const out = [base];
  // Only formats we know get suffixes; anything else (e.g. 39 "other text files", which luaotfload
  // uses to probe font names) must match exactly, or we'd hand back a file under the wrong name.
  if (EXACT.has(format) || !SUFFIX[format]) return out;
  if (!SUFFIX[format].some((s) => s && base.endsWith(s))) for (const s of SUFFIX[format]) if (s) out.push(base + s);
  return [...new Set(out)];
}

/** Minimal POSIX tar reader (ustar + GNU long names). */
export function untar(buf) {
  const out = new Map();
  const dec = new TextDecoder();
  const str = (o, n) => dec.decode(buf.subarray(o, o + n)).replace(/\0.*$/s, '');
  let off = 0, longName = null;
  while (off + 512 <= buf.length) {
    const name0 = str(off, 100);
    if (!name0) break;
    const size = parseInt(str(off + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(buf[off + 156] || 48);
    const prefix = str(off + 345, 155);
    const data = buf.subarray(off + 512, off + 512 + size);
    const name = longName ?? (prefix ? `${prefix}/${name0}` : name0);
    longName = null;
    if (type === 'L') longName = dec.decode(data).replace(/\0.*$/s, '');
    else if (type === '0' || type === '\0') out.set(name, data.slice());
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** The runtime file with this basename inside an unpacked package (skipping doc/ and source/). */
export function pick(entries, base) {
  for (const [path, data] of entries) if ((path === base || path.endsWith('/' + base)) && !/\/(doc|source)\//.test(path)) return data;
  return null;
}

export const contentType = (name) => (/\.(otf|ttf|ttc|pfb|tfm|vf|ofm|ovf|luc)$/i.test(name) ? 'application/octet-stream' : 'text/plain; charset=utf-8');
