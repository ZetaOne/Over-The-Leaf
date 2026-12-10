// Local persistence: everything lives in the browser's IndexedDB on the
// user's own machine. Nothing is sent to a server unless the user explicitly
// pushes to GitHub or joins a peer-to-peer collaboration room.

export type Engine = 'pdflatex' | 'xelatex' | 'lualatex' | 'typst';

export interface Project {
  id: string;
  name: string;
  created: number;
  updated: number;
  mainFile: string;
  engine: Engine;
  tags?: string[];
  /** User-chosen group (folder) shown on the dashboard. */
  group?: string;
  archived?: boolean;
  github?: { owner: string; repo: string; branch: string; lastSha?: string; /** Files in the repo at the last pull/push: only these are deleted on GitHub when removed here. */ paths?: string[] };
  collabRoom?: string;
  /** TeX Live packages the WebAssembly bundle lacks, kept in the browser's package cache (not in the
   *  project's files) and added to every compile. Standard TeX installs already have them. */
  texPackages?: string[];
  /** Two-way sync with a Google Drive folder (gdrive.ts). */
  drive?: import('./gdrive').DriveLink;
}

export type FileContent = string | Uint8Array;

export interface ProjectFile {
  projectId: string;
  path: string;
  content: FileContent;
  updated: number;
}

export interface Snapshot {
  id: string;
  projectId: string;
  time: number;
  label?: string;
  auto: boolean;
  files: Record<string, FileContent>;
}

const DB_NAME = 'over-the-leaf';
const DB_VERSION = 3;
let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        const has = (n: string) => d.objectStoreNames.contains(n);
        if (!has('projects')) d.createObjectStore('projects', { keyPath: 'id' });
        if (!has('files')) d.createObjectStore('files', { keyPath: ['projectId', 'path'] }).createIndex('byProject', 'projectId');
        if (!has('snapshots')) d.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('byProject', 'projectId');
        if (!has('handles')) d.createObjectStore('handles'); // FileSystemDirectoryHandle per project
        if (!has('texpkgs')) d.createObjectStore('texpkgs'); // TeX Live package name → { file name: bytes }
        if (!has('usertemplates')) d.createObjectStore('usertemplates', { keyPath: 'id' }); // projects saved as templates
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Resolves when the transaction commits; rejects (instead of waiting forever) if it fails or is aborted, e.g. when storage is full. */
function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error || new Error('Saving failed'));
    t.onabort = () => reject(t.error || new Error('Saving was aborted (is the browser storage full?)'));
  });
}

async function tx(storeNames: string | string[], mode: IDBTransactionMode = 'readonly') {
  return (await db()).transaction(storeNames, mode);
}

export const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);

// ---------- text / binary detection ----------
const TEXT_EXT = new Set([
  'tex', 'typ', 'bib', 'cls', 'sty', 'bst', 'bbx', 'cbx', 'lbx', 'dtx', 'ins', 'ltx', 'def', 'cfg', 'clo', 'fd',
  'txt', 'md', 'markdown', 'json', 'yml', 'yaml', 'toml', 'csv', 'tsv', 'dat', 'xml', 'svg', 'html', 'css',
  'js', 'ts', 'py', 'r', 'm', 'jl', 'lua', 'sh', 'tikz', 'pgf', 'asy', 'gnuplot', 'gp', 'latexmkrc', 'gitignore',
  'bbl', 'aux', 'log', 'ist', 'glo', 'nlo', 'idx', 'rnw', 'rtex', 'lco', 'cbx', 'mkii', 'mkiv', 'org', 'rst',
]);
export function isTextPath(path: string): boolean {
  const name = path.split('/').pop() || '';
  if (!name.includes('.')) return true; // Makefile, LICENSE, latexmkrc...
  const ext = name.split('.').pop()!.toLowerCase();
  return TEXT_EXT.has(ext);
}

// ---------- projects ----------
export async function listProjects(): Promise<Project[]> {
  const t = await tx('projects');
  const all = await wrap(t.objectStore('projects').getAll() as IDBRequest<Project[]>);
  return all.sort((a, b) => b.updated - a.updated);
}

export async function getProject(id: string): Promise<Project | undefined> {
  const t = await tx('projects');
  return wrap(t.objectStore('projects').get(id) as IDBRequest<Project | undefined>);
}

export async function saveProject(p: Project): Promise<void> {
  const t = await tx('projects', 'readwrite');
  await wrap(t.objectStore('projects').put(p));
}

/** Bump a project's "updated" time. Read and write happen in one transaction, so a change saved meanwhile is not undone. */
export async function touchProject(id: string): Promise<void> {
  const t = await tx('projects', 'readwrite');
  const os = t.objectStore('projects');
  const p = await wrap(os.get(id)) as Project | undefined;
  if (p) os.put({ ...p, updated: Date.now() });
  await done(t).catch(() => {});
}

export async function createProject(
  name: string,
  files: Record<string, FileContent>,
  opts: Partial<Project> = {},
): Promise<Project> {
  const now = Date.now();
  const mainFile =
    opts.mainFile ||
    (Object.keys(files).includes('main.tex') ? 'main.tex' : guessMainFile(files) || 'main.tex');
  const p: Project = { id: uid(), name, created: now, updated: now, mainFile, engine: mainFile.endsWith('.typ') ? 'typst' : guessEngine(files[mainFile]), ...opts };
  if (mainFile.endsWith('.typ')) p.engine = 'typst';
  await saveProject(p);
  const t = await tx('files', 'readwrite');
  const store = t.objectStore('files');
  for (const [path, content] of Object.entries(files)) {
    store.put({ projectId: p.id, path, content, updated: now } satisfies ProjectFile);
  }
  await done(t);
  return p;
}

/** A project path made safe: forward slashes, no leading slash, no empty, "." or ".." parts. */
export function safePath(p: string): string {
  return p.replace(/\\/g, '/').split('/').filter((s) => s && s !== '.' && s !== '..').join('/');
}

/** Files in a zip or folder that are not part of the project. */
export function isJunkPath(p: string): boolean {
  return /(^|\/)(__MACOSX|\.git|\.svn|node_modules)\//.test(p) || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/.test(p);
}

/** The TeX engine a document asks for: a "% !TEX program" line, or packages that need XeLaTeX/LuaLaTeX. */
export function guessEngine(main: FileContent | undefined): 'pdflatex' | 'xelatex' | 'lualatex' {
  if (typeof main !== 'string') return 'pdflatex';
  const magic = /^%\s*!\s*TEX\s+(?:TS-)?program\s*=\s*(\w+)/im.exec(main)?.[1].toLowerCase();
  if (magic === 'xelatex' || magic === 'lualatex' || magic === 'pdflatex') return magic;
  const code = main.replace(/(^|[^\\])%.*$/gm, '$1');
  if (/\\directlua|\\usepackage(\[[^\]]*\])?\{[^}]*\b(luacode|luatextra|lua-visual-debug)\b/.test(code)) return 'lualatex';
  if (/\\usepackage(\[[^\]]*\])?\{[^}]*\b(fontspec|unicode-math|polyglossia|xeCJK|xltxtra|mathspec)\b/.test(code) || /\\documentclass(\[[^\]]*\])?\{(ctexart|ctexrep|ctexbook)\}/.test(code)) return 'xelatex';
  return 'pdflatex';
}

export function guessMainFile(files: Record<string, FileContent>): string | undefined {
  const tex = Object.entries(files).filter(([p]) => p.endsWith('.tex'));
  const withDoc = tex.filter(([, c]) => typeof c === 'string' && /\\documentclass/.test(c));
  const pick = withDoc.sort((a, b) => a[0].split('/').length - b[0].split('/').length)[0] || tex[0];
  if (pick) return pick[0];
  // Typst project: prefer main.typ, then the shallowest .typ file.
  const typ = Object.keys(files).filter((p) => p.endsWith('.typ')).sort((a, b) => a.split('/').length - b.split('/').length || (b.endsWith('main.typ') ? 1 : 0) - (a.endsWith('main.typ') ? 1 : 0));
  return typ[0];
}

export async function deleteProject(id: string): Promise<void> {
  const t = await tx(['projects', 'files', 'snapshots', 'handles'], 'readwrite');
  t.objectStore('projects').delete(id);
  t.objectStore('handles').delete(id);
  for (const storeName of ['files', 'snapshots']) {
    const idx = t.objectStore(storeName).index('byProject');
    const keys = await wrap(idx.getAllKeys(id));
    for (const k of keys) t.objectStore(storeName).delete(k);
  }
  await done(t);
}

// ---------- files ----------
export async function listFiles(projectId: string): Promise<ProjectFile[]> {
  const t = await tx('files');
  const res = await wrap(
    t.objectStore('files').index('byProject').getAll(projectId) as IDBRequest<ProjectFile[]>,
  );
  return res.sort((a, b) => a.path.localeCompare(b.path));
}

export async function getFile(projectId: string, path: string): Promise<ProjectFile | undefined> {
  const t = await tx('files');
  return wrap(t.objectStore('files').get([projectId, path]) as IDBRequest<ProjectFile | undefined>);
}

export async function putFile(projectId: string, path: string, content: FileContent): Promise<void> {
  const t = await tx('files', 'readwrite');
  await wrap(t.objectStore('files').put({ projectId, path, content, updated: Date.now() }));
  touchProject(projectId);
}

export async function deleteFile(projectId: string, path: string): Promise<void> {
  const t = await tx('files', 'readwrite');
  await wrap(t.objectStore('files').delete([projectId, path]));
  touchProject(projectId);
}

export async function renameFile(projectId: string, from: string, to: string): Promise<void> {
  if (from === to) return; // putting then deleting the same path would lose the file
  const f = await getFile(projectId, from);
  if (!f) throw new Error(`${from} does not exist`);
  if (await getFile(projectId, to)) throw new Error(`${to} already exists`);
  await putFile(projectId, to, f.content);
  await deleteFile(projectId, from);
}

export async function replaceAllFiles(projectId: string, files: Record<string, FileContent>) {
  const t = await tx('files', 'readwrite');
  const store = t.objectStore('files');
  const keys = await wrap(store.index('byProject').getAllKeys(projectId));
  for (const k of keys) store.delete(k);
  const now = Date.now();
  for (const [path, content] of Object.entries(files)) store.put({ projectId, path, content, updated: now });
  await done(t);
  touchProject(projectId);
}

export async function filesAsRecord(projectId: string): Promise<Record<string, FileContent>> {
  const out: Record<string, FileContent> = {};
  for (const f of await listFiles(projectId)) out[f.path] = f.content;
  return out;
}

// ---------- snapshots (version history) ----------
export async function listSnapshots(projectId: string): Promise<Snapshot[]> {
  const t = await tx('snapshots');
  const res = await wrap(
    t.objectStore('snapshots').index('byProject').getAll(projectId) as IDBRequest<Snapshot[]>,
  );
  return res.sort((a, b) => b.time - a.time);
}

function sameFiles(a: Record<string, FileContent>, b: Record<string, FileContent>) {
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const x = a[k], y = b[k];
    if (y === undefined) return false;
    if (typeof x === 'string' || typeof y === 'string') {
      if (x !== y) return false;
    } else if (x.byteLength !== y.byteLength || x.some((v, i) => v !== y[i])) return false;
  }
  return true;
}

/** Saves a snapshot unless nothing changed since the latest one. Keeps the newest 200 auto snapshots. */
export async function takeSnapshot(projectId: string, label?: string, auto = false): Promise<Snapshot | null> {
  const files = await filesAsRecord(projectId);
  const snaps = await listSnapshots(projectId);
  if (auto && snaps[0] && sameFiles(snaps[0].files, files)) return null;
  const s: Snapshot = { id: uid(), projectId, time: Date.now(), label, auto, files };
  const t = await tx('snapshots', 'readwrite');
  const store = t.objectStore('snapshots');
  store.put(s);
  const autos = snaps.filter((x) => x.auto && !x.label);
  for (const old of autos.slice(199)) store.delete(old.id);
  await done(t);
  return s;
}

export async function labelSnapshot(id: string, label: string) {
  const t = await tx('snapshots', 'readwrite');
  const store = t.objectStore('snapshots');
  const s = (await wrap(store.get(id))) as Snapshot | undefined;
  if (s) {
    s.label = label;
    store.put(s);
  }
  await done(t);
}

// ---------- local folder handles ----------
export async function saveHandle(projectId: string, handle: FileSystemDirectoryHandle | null) {
  const t = await tx('handles', 'readwrite');
  if (handle) await wrap(t.objectStore('handles').put(handle, projectId));
  else await wrap(t.objectStore('handles').delete(projectId));
}
export async function getHandle(projectId: string): Promise<FileSystemDirectoryHandle | undefined> {
  const t = await tx('handles');
  return wrap(t.objectStore('handles').get(projectId) as IDBRequest<FileSystemDirectoryHandle | undefined>);
}

// ---------- settings (localStorage) ----------
export interface Settings {
  theme: string;
  fontSize: number;
  fontFamily: string;
  keymap: 'default' | 'vim' | 'emacs';
  lineWrap: boolean;
  spellcheck: boolean;
  autoCompile: boolean;
  typstLive: boolean;
  autoCompileDelay: number;
  pdfDark: boolean;
  autocomplete: boolean;
  closeBrackets: boolean;
  lineNumbers: boolean;
  githubToken: string;
  githubUser: string;
  githubClientId: string;
  githubOAuthProxy: string;
  /** owner/repo of a personal template library (library.json at its root), shown as “My library”. */
  libraryRepo: string;
  signaling: string;
  displayName: string;
  agentBridge: boolean;
  agentBridgeUrl: string;
  agentBridgeToken: string;
  texPackages: 'auto' | 'basic' | 'recommended' | 'extra';
  /** On-demand TeX Live endpoint: files missing from the bundles are fetched from <url>/<format>/<name>. */
  texliveEndpoint: string;
  googleClientId: string;
  googleDriveFullAccess: boolean;
  draftMode: boolean;
  stopOnFirstError: boolean;
  /** Visual (rich) view of LaTeX in the editor */
  visualMode: boolean;
  /** "- ", "1. ", "# " and quotes turn into LaTeX as you type; "/" opens the insert menu. */
  autoFormat: boolean;
  /** Formatting bubble over selected text. */
  selectionBar: boolean;
  /** Rendered preview above the maths being edited. */
  mathPreview: boolean;
  /** Keep bold, links, lists, tables… when pasting from Word, Docs or web pages. */
  richPaste: boolean;
  /** Cards on hover over \cite / \ref, and "(Smith, 2024)" citation chips in visual mode. */
  refCards: boolean;
}

const DEFAULTS: Settings = {
  theme: 'leaf-light',
  fontSize: 14,
  fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, Menlo, Consolas, monospace",
  keymap: 'default',
  lineWrap: true,
  spellcheck: true,
  autoCompile: false,
  typstLive: true,
  autoCompileDelay: 1500,
  pdfDark: false,
  autocomplete: true,
  closeBrackets: true,
  lineNumbers: true,
  githubToken: '',
  githubUser: '',
  githubClientId: import.meta.env.VITE_GITHUB_CLIENT_ID || '',
  githubOAuthProxy: import.meta.env.VITE_GITHUB_OAUTH_PROXY || '/github-oauth',
  libraryRepo: '',
  signaling: import.meta.env.VITE_SIGNALING || 'ws://localhost:4444',
  displayName: '',
  agentBridge: false,
  agentBridgeUrl: 'ws://127.0.0.1:7878',
  agentBridgeToken: '',
  texPackages: 'auto',
  texliveEndpoint: import.meta.env.VITE_TEXLIVE_ENDPOINT || (import.meta.env.DEV ? '/texlive' : ''),
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
  googleDriveFullAccess: false,
  draftMode: false,
  stopOnFirstError: false,
  visualMode: false,
  autoFormat: true,
  selectionBar: true,
  mathPreview: true,
  richPaste: true,
  refCards: true,
};

const SETTINGS_KEY = 'otl-settings';
type Listener = (s: Settings, changed: (keyof Settings)[]) => void;
const listeners = new Set<Listener>();
/** Stored settings; damaged JSON (a crash mid-write, a bad edit) falls back to the defaults instead of breaking the app. */
function storedSettings(): Partial<Settings> {
  try { const v = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
let current: Settings = { ...DEFAULTS, ...storedSettings() };
// Another tab changed settings (signed in to GitHub, switched theme…): take them, so this tab doesn't write the old ones back.
window.addEventListener('storage', (e) => {
  if (e.key !== SETTINGS_KEY) return;
  const next: Settings = { ...DEFAULTS, ...storedSettings() };
  const changed = (Object.keys(next) as (keyof Settings)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(current[k]));
  if (!changed.length) return;
  current = next;
  listeners.forEach((l) => l(current, changed));
});

export const settings = {
  get: () => current,
  set(patch: Partial<Settings>) {
    const changed = (Object.keys(patch) as (keyof Settings)[]).filter((k) => patch[k] !== current[k]);
    if (!changed.length) return;
    current = { ...current, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(current));
    listeners.forEach((l) => l(current, changed));
  },
  on(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

// ---- Extra TeX Live packages (shared by all projects) ----------------------------------------
const pkgMemo = new Map<string, Record<string, Uint8Array>>();
export async function saveTexPackage(name: string, files: Record<string, Uint8Array>) {
  pkgMemo.set(name, files);
  const t = await tx('texpkgs', 'readwrite');
  await wrap(t.objectStore('texpkgs').put(files, name));
}
/** Files of the named packages that are in the cache, plus the names that are missing. */
export async function loadTexPackages(names: string[]): Promise<{ files: Record<string, Uint8Array>; missing: string[] }> {
  const files: Record<string, Uint8Array> = {}, missing: string[] = [];
  for (const n of names) {
    let p = pkgMemo.get(n);
    if (!p) { const t = await tx('texpkgs'); p = await wrap(t.objectStore('texpkgs').get(n) as IDBRequest<Record<string, Uint8Array> | undefined>); if (p) pkgMemo.set(n, p); }
    if (p) for (const [f, c] of Object.entries(p)) files[f] ??= c; else missing.push(n);
  }
  return { files, missing };
}

export async function listTexPackages(): Promise<{ name: string; files: number; bytes: number }[]> {
  const t = await tx('texpkgs');
  const st = t.objectStore('texpkgs');
  const [keys, vals] = await Promise.all([wrap(st.getAllKeys()), wrap(st.getAll() as IDBRequest<Record<string, Uint8Array>[]>)]);
  return keys.map((k, i) => ({ name: String(k), files: Object.keys(vals[i]).length, bytes: Object.values(vals[i]).reduce((a, f) => a + f.length, 0) }));
}
export async function deleteTexPackage(name: string) {
  pkgMemo.delete(name);
  const t = await tx('texpkgs', 'readwrite');
  await wrap(t.objectStore('texpkgs').delete(name));
}

// ---- Saved templates (a project's files kept for reuse) ----------------------------------------
export interface UserTemplate {
  id: string; name: string; created: number; engine: Engine; mainFile: string;
  description?: string; texPackages?: string[]; files: Record<string, FileContent>;
}
export async function saveUserTemplate(tpl: Omit<UserTemplate, 'id' | 'created'> & Partial<Pick<UserTemplate, 'id' | 'created'>>): Promise<UserTemplate> {
  const full: UserTemplate = { id: uid(), created: Date.now(), ...tpl };
  const t = await tx('usertemplates', 'readwrite');
  await wrap(t.objectStore('usertemplates').put(full));
  return full;
}
export async function listUserTemplates(): Promise<UserTemplate[]> {
  const t = await tx('usertemplates');
  return ((await wrap(t.objectStore('usertemplates').getAll())) as UserTemplate[]).sort((a, b) => b.created - a.created);
}
export async function deleteUserTemplate(id: string) {
  const t = await tx('usertemplates', 'readwrite');
  await wrap(t.objectStore('usertemplates').delete(id));
}
/** Approximate bytes a project's files take (for the Storage view). */
export async function projectSize(projectId: string): Promise<number> {
  return (await listFiles(projectId)).reduce((a, f) => a + (typeof f.content === 'string' ? new Blob([f.content]).size : f.content.length), 0);
}

/** Close the database connection (needed before deleting the whole database). */
export async function closeDb() {
  const p = dbPromise; dbPromise = null;
  try { (await p)?.close(); } catch { /* never opened */ }
}
export const DATABASE_NAME = DB_NAME;
