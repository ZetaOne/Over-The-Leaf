// Typst Universe (packages.typst.org): the community package and template registry.
// Everything is fetched on demand, straight from the registry's CDN (it allows
// cross-origin requests), so nothing is downloaded until the user opens the tab.
const REG = 'https://packages.typst.org/preview';
/** Typst version inside the bundled WebAssembly compiler (typst.ts 0.8.0-rc4). Templates that need a newer
 *  compiler are offered in their newest compatible version, or hidden if none exists. */
export const TYPST_VERSION = '0.15.1';

export interface UniverseTemplate {
  name: string; version: string; description: string; license: string;
  authors: string[]; categories: string[]; disciplines: string[]; keywords: string[];
}

let indexPromise: Promise<UniverseTemplate[]> | null = null;

/** Latest version of every package that ships a template. */
export function loadUniverse(): Promise<UniverseTemplate[]> {
  indexPromise ??= fetch(`${REG}/index.json`)
    .then((r) => { if (!r.ok) throw new Error(`Typst Universe unavailable (${r.status})`); return r.json(); })
    .then((all: (UniverseTemplate & { template?: unknown; compiler?: string })[]) => {
      const latest = new Map<string, UniverseTemplate & { template?: unknown }>();
      const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
      for (const p of all) {
        if (p.compiler && newer(p.compiler, TYPST_VERSION)) continue; // needs a newer Typst than we ship
        const cur = latest.get(p.name); if (!cur || newer(p.version, cur.version)) latest.set(p.name, p);
      }
      return [...latest.values()].filter((p) => p.template).map((p) => ({
        name: p.name, version: p.version, description: p.description || '', license: p.license || '',
        authors: p.authors || [], categories: p.categories || [], disciplines: p.disciplines || [], keywords: p.keywords || [],
      })).sort((a, b) => a.name.localeCompare(b.name));
    })
    .catch((e) => { indexPromise = null; throw e; });
  return indexPromise;
}

export const universeThumb = (t: UniverseTemplate, size: 'small' | 'large' = 'small') =>
  `${REG}/thumbnails/${t.name}-${t.version}${size === 'small' ? '-small' : ''}.webp`;
export const universePage = (t: UniverseTemplate) => `https://typst.app/universe/package/${t.name}`;

/** Minimal POSIX tar reader (ustar, with GNU/pax long names). */
export function untar(buf: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  const str = (o: number, n: number) => dec.decode(buf.subarray(o, o + n)).replace(/\0.*$/s, '');
  let off = 0, longName: string | null = null;
  while (off + 512 <= buf.length) {
    const name0 = str(off, 100);
    if (!name0) break;
    const size = parseInt(str(off + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(buf[off + 156] || 48);
    const prefix = str(off + 345, 155);
    const data = buf.subarray(off + 512, off + 512 + size);
    let name = longName ?? (prefix ? `${prefix}/${name0}` : name0);
    longName = null;
    if (type === 'L') longName = dec.decode(data).replace(/\0.*$/s, '');
    else if (type === 'x') { const m = /\d+ path=([^\n]+)\n/.exec(dec.decode(data)); if (m) longName = m[1]; }
    else if (type === '0' || type === '\0') { name = name.replace(/^\.\//, ''); out.set(name, data.slice()); }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

function tomlValue(toml: string, table: string, key: string): string | undefined {
  const sec = new RegExp(`^\\[${table.replace('.', '\\.')}\\]\\s*$([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`, 'm').exec(toml);
  const m = sec && new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm').exec(sec[1]);
  return m?.[1];
}

/** Download a template and return its starter files, ready to become a project. */
export async function fetchUniverseTemplate(t: UniverseTemplate, onProgress?: (loaded: number, total: number) => void): Promise<{ files: Record<string, string | Uint8Array>; main: string }> {
  const res = await fetch(`${REG}/${t.name}-${t.version}.tar.gz`);
  if (!res.ok || !res.body) throw new Error(`Could not download ${t.name} (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  let loaded = 0;
  const counted = res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, c) { loaded += chunk.length; onProgress?.(loaded, total); c.enqueue(chunk); } }));
  const tar = new Uint8Array(await new Response(counted.pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
  const entries = untar(tar);
  const toml = new TextDecoder().decode(entries.get('typst.toml') || new Uint8Array());
  const dir = (tomlValue(toml, 'template', 'path') || 'template').replace(/^\.?\/|\/$/g, '');
  const entry = tomlValue(toml, 'template', 'entrypoint') || 'main.typ';
  const files: Record<string, string | Uint8Array> = {};
  const text = /\.(typ|bib|yml|yaml|toml|txt|md|csv|json|svg|xml|tex)$/i;
  for (const [path, data] of entries) {
    if (!path.startsWith(dir + '/')) continue;
    const rel = path.slice(dir.length + 1);
    files[rel] = text.test(rel) ? new TextDecoder().decode(data) : data;
  }
  if (!(entry in files)) throw new Error(`${t.name}: template entry point ${entry} not found`);
  return { files, main: entry };
}
