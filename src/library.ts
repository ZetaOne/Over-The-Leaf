// "My library": a personal template collection kept in a GitHub repository (private is fine;
// the signed-in token reads it). The repository has library.json at its root:
//   { templates: [{ id, title, category, engine, main, license, source, compiles, files: [...],
//                   vendored?: [pkg], preview?: "previews/<id>.png" }] }
// Template files live in templates/<id>/; TeX Live packages missing from the WebAssembly
// bundle are stored once as texmf/<pkg>.tar.gz and unpacked into the project when needed.
// Build such a repository with tools/build-library.py from the latex-paper-templates kit.
import { fetchRawFile } from './github';
import { isTextPath } from './store';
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
    thumbs.set(key, fetchRawFile(owner, name, t.preview).then((b) => URL.createObjectURL(new Blob([b as BlobPart], { type: 'image/png' }))));
  }
  return thumbs.get(key)!;
}

/** Download one template (and any vendored TeX Live packages) as project files. */
export async function fetchLibraryTemplate(repo: string, t: LibraryTemplate, onProgress?: (done: number, total: number) => void) {
  const { owner, name } = split(repo);
  const files: Record<string, string | Uint8Array> = {};
  const queue = [...t.files.map((f) => ({ path: `templates/${t.id}/${f}`, rel: f })), ...(t.vendored || []).map((p) => ({ path: `texmf/${p}.tar.gz`, rel: '' }))];
  const total = queue.length;
  let done = 0;
  const vendoredFiles: Record<string, Uint8Array> = {};
  const worker = async () => {
    while (queue.length) {
      const { path, rel } = queue.shift()!;
      const bytes = await fetchRawFile(owner, name, path);
      if (rel) files[rel] = isTextPath(rel) ? new TextDecoder().decode(bytes) : bytes;
      else {
        const tar = new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        for (const [p, data] of untar(tar)) vendoredFiles[p.split('/').pop()!] = data;
      }
      onProgress?.(++done, total);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  // Vendored package files sit at the project root, where TeX finds them; the template's own files win.
  for (const [f, data] of Object.entries(vendoredFiles)) if (!(f in files)) files[f] = isTextPath(f) ? new TextDecoder().decode(data) : data;
  return files;
}
