// "My library": a personal template collection kept in a GitHub repository (private is fine;
// the signed-in token reads it). The repository has library.json at its root:
//   { templates: [{ id, title, category, engine, main, license, source, compiles, files: [...],
//                   vendored?: [pkg], preview?: "previews/<id>.png" }] }
// Template files live in templates/<id>/; TeX Live packages missing from the WebAssembly
// bundle are stored once as texmf/<pkg>.tar.gz; they go to the browser's shared package cache and
// the project only records their names (Project.texPackages), so its file tree stays clean.
// Build such a repository with tools/build-library.py from the latex-paper-templates kit.
import { fetchRawFile } from './github';
import { isTextPath, loadTexPackages, saveTexPackage } from './store';
import { untar } from './universe';

export interface LibraryTemplate {
  id: string; title: string; category: string; engine: string; main: string;
  license: string; source: string; origin?: string; compiles?: boolean;
  files: string[]; vendored?: string[]; preview?: string;
}

const split = (repo: string) => { const [owner, name] = repo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('/'); return { owner, name }; };
let cache: { repo: string; p: Promise<LibraryTemplate[]> } | null = null;

export function loadLibrary(repo: string): Promise<LibraryTemplate[]> {
  if (cache?.repo === repo) return cache.p;
  const { owner, name } = split(repo);
  const p = fetchRawFile(owner, name, 'library.json')
    .then((b) => (JSON.parse(new TextDecoder().decode(b)).templates || []) as LibraryTemplate[])
    .catch((e) => { cache = null; throw e; });
  cache = { repo, p };
  return p;
}

const thumbs = new Map<string, Promise<string>>();
/** Object URL for a template's preview (fetched with the token, since the repo may be private). */
export function libraryThumb(repo: string, t: LibraryTemplate): Promise<string> {
  if (!t.preview) return Promise.reject(new Error('no preview'));
  const key = `${repo}/${t.preview}`;
  if (!thumbs.has(key)) {
    const { owner, name } = split(repo);
    // A failed fetch (offline, expired token) is forgotten, so the thumbnail is tried again next time.
    thumbs.set(key, fetchRawFile(owner, name, t.preview).then((b) => URL.createObjectURL(new Blob([b as BlobPart], { type: 'image/png' })), (e) => { thumbs.delete(key); throw e; }));
  }
  return thumbs.get(key)!;
}

async function fetchPackage(owner: string, name: string, pkg: string): Promise<Record<string, Uint8Array>> {
  const bytes = await fetchRawFile(owner, name, `texmf/${pkg}.tar.gz`);
  const tar = new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const out: Record<string, Uint8Array> = {};
  for (const [p, data] of untar(tar)) out[p.split('/').pop()!] = data;
  return out;
}

/** Make sure the named TeX Live packages are in the browser's package cache, fetching missing ones
 *  from the library repository. Returns the names that could not be found. */
export async function ensureTexPackages(repo: string, names: string[]): Promise<string[]> {
  const { missing } = await loadTexPackages(names);
  if (!missing.length || !repo) return missing;
  const { owner, name } = split(repo);
  const still: string[] = [];
  for (const pkg of missing) {
    try { await saveTexPackage(pkg, await fetchPackage(owner, name, pkg)); } catch { still.push(pkg); }
  }
  return still;
}

/** Download one template as project files; the TeX Live packages it needs go to the package cache. */
export async function fetchLibraryTemplate(repo: string, t: LibraryTemplate, onProgress?: (done: number, total: number, bytes: number) => void) {
  const { owner, name } = split(repo);
  const files: Record<string, string | Uint8Array> = {};
  const queue = t.files.map((f) => ({ path: `templates/${t.id}/${f}`, rel: f }));
  const total = queue.length + (t.vendored?.length || 0);
  let done = 0, bytes = 0;
  onProgress?.(0, total, 0);
  const worker = async () => {
    while (queue.length) {
      const { path, rel } = queue.shift()!;
      const data = await fetchRawFile(owner, name, path);
      files[rel] = isTextPath(rel) ? new TextDecoder().decode(data) : data;
      bytes += data.length;
      onProgress?.(++done, total, bytes);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const pkg of t.vendored || []) {
    const { missing } = await loadTexPackages([pkg]);
    if (missing.length) { const p = await fetchPackage(owner, name, pkg); await saveTexPackage(pkg, p); bytes += Object.values(p).reduce((a, f) => a + f.length, 0); }
    onProgress?.(++done, total, bytes);
  }
  return files;
}
