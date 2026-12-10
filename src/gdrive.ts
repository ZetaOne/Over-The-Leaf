// Google Drive sync: keeps a project in a Drive folder (My Drive/Over-The-Leaf/<project>), in any
// browser and with no server. Sign-in uses Google Identity Services' token model (a short-lived
// access token in this tab, never a password or refresh token); files go straight to the Drive API.
//
// Scope: by default drive.file, which lets the app see only files it created. "Full access" (the
// drive scope) also sees files you add to the folder yourself, e.g. from Drive for desktop.
import { settings, isTextPath, type FileContent } from './store';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const ROOT_NAME = 'Over-The-Leaf';
const TOKEN_KEY = 'otl-gdrive-token';
/** Build products and scratch files never go to Drive. */
const IGNORE = /(^|\/)(\.git|node_modules|\.DS_Store|.*\.(aux|log|synctex\.gz|fls|fdb_latexmk|out|toc|bbl|blg|bcf|run\.xml))(\/|$)/;

export class DriveAuthError extends Error { constructor(msg = 'Sign in to Google Drive again') { super(msg); } }

// ---------------------------------------------------------------- sign-in
interface Token { value: string; exp: number; scope: string }
let token: Token | null = (() => { try { const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); return t && t.exp > Date.now() + 60_000 ? t : null; } catch { return null; } })();

const wantedScope = () => (settings.get().googleDriveFullAccess ? 'https://www.googleapis.com/auth/drive' : 'https://www.googleapis.com/auth/drive.file');
export const driveConfigured = () => !!settings.get().googleClientId.trim();
const testToken = () => (import.meta.env.DEV ? (window as unknown as { __OTL_DRIVE_TOKEN__?: string }).__OTL_DRIVE_TOKEN__ : undefined);
export const driveSignedIn = () => !!testToken() || (!!token && token.exp > Date.now() + 30_000 && token.scope.split(' ').includes(wantedScope()));

let gis: Promise<void> | null = null;
function loadGis(): Promise<void> {
  gis ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => resolve(); s.onerror = () => { gis = null; reject(new Error('Could not load Google sign-in (offline or blocked?)')); };
    document.head.appendChild(s);
  });
  return gis;
}

/** Ask Google for an access token. Must be called from a click (it opens Google's popup). */
export async function driveSignIn(): Promise<void> {
  const clientId = settings.get().googleClientId.trim();
  if (!clientId) throw new Error('Set a Google OAuth client ID first (Settings → Google)');
  await loadGis();
  const g = (window as unknown as { google: { accounts: { oauth2: { initTokenClient(o: object): { requestAccessToken(o?: object): void } } } } }).google;
  const scope = wantedScope();
  await new Promise<void>((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: clientId, scope,
      callback: (r: { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }) => {
        if (!r.access_token) return reject(new Error(r.error_description || r.error || 'Google sign-in failed'));
        if (!(r.scope || '').split(' ').includes(scope)) return reject(new Error('Google Drive access was not granted (tick the Drive box on Google’s consent screen)'));
        token = { value: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000, scope: r.scope || scope };
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        resolve();
      },
      error_callback: (e: { type?: string; message?: string }) => reject(new Error(e.type === 'popup_closed' ? 'Sign-in window closed' : e.message || e.type || 'Google sign-in failed')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export function driveSignOut() {
  const t = token; token = null; sessionStorage.removeItem(TOKEN_KEY);
  const g = (window as unknown as { google?: { accounts?: { oauth2?: { revoke(t: string, cb?: () => void): void } } } }).google;
  if (t) g?.accounts?.oauth2?.revoke(t.value);
}

function bearer(): string {
  // Dev/test hook: automated tests inject a token instead of going through Google's popup.
  const t = testToken();
  if (t) return t;
  if (!token || token.exp < Date.now() + 15_000) throw new DriveAuthError();
  return token.value;
}

// ---------------------------------------------------------------- REST
async function call(method: string, url: string, body?: BodyInit | object, headers: Record<string, string> = {}): Promise<Response> {
  const init: RequestInit = { method, headers: { Authorization: `Bearer ${bearer()}`, ...headers } };
  if (body !== undefined) {
    if (body instanceof Blob || body instanceof FormData || typeof body === 'string' || body instanceof Uint8Array) init.body = body as BodyInit;
    else { init.body = JSON.stringify(body); (init.headers as Record<string, string>)['Content-Type'] = 'application/json'; }
  }
  const res = await fetch(url, init);
  if (res.status === 401) { token = null; sessionStorage.removeItem(TOKEN_KEY); throw new DriveAuthError(); }
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error?.message || msg; } catch { /* not JSON */ }
    throw new Error(`Google Drive: ${msg}`);
  }
  return res;
}
const json = async <T>(method: string, url: string, body?: object) => (await call(method, url, body)).json() as Promise<T>;
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export interface RemoteFile { id: string; name: string; mimeType: string; md5Checksum?: string; modifiedTime?: string; parents?: string[] }
const FIELDS = 'id,name,mimeType,md5Checksum,modifiedTime,parents';

async function list(query: string): Promise<RemoteFile[]> {
  const out: RemoteFile[] = [];
  let page = '';
  do {
    const u = `${API}/files?q=${encodeURIComponent(query)}&fields=nextPageToken,files(${FIELDS})&pageSize=1000&spaces=drive${page ? `&pageToken=${page}` : ''}`;
    const r = await json<{ files: RemoteFile[]; nextPageToken?: string }>('GET', u);
    out.push(...r.files);
    page = r.nextPageToken || '';
  } while (page);
  return out;
}

export async function driveAccount(): Promise<string> {
  const r = await json<{ user?: { displayName?: string; emailAddress?: string } }>('GET', `${API}/about?fields=user(displayName,emailAddress)`);
  return r.user?.emailAddress || r.user?.displayName || 'Google account';
}

async function createFolder(name: string, parent: string): Promise<string> {
  return (await json<{ id: string }>('POST', `${API}/files?fields=id`, { name, mimeType: FOLDER, parents: [parent] })).id;
}

/** My Drive/Over-The-Leaf, created on first use. */
export async function rootFolder(): Promise<string> {
  const found = await list(`name = '${ROOT_NAME}' and mimeType = '${FOLDER}' and 'root' in parents and trashed = false`);
  return found[0]?.id ?? createFolder(ROOT_NAME, 'root');
}

/** Project folders under Over-The-Leaf that this app can see. */
export async function projectFolders(): Promise<RemoteFile[]> {
  const root = await rootFolder();
  return (await list(`'${root}' in parents and mimeType = '${FOLDER}' and trashed = false`)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function newProjectFolder(name: string): Promise<RemoteFile> {
  const root = await rootFolder();
  const taken = new Set((await list(`'${root}' in parents and mimeType = '${FOLDER}' and trashed = false`)).map((f) => f.name));
  let n = name.replace(/[/\\]/g, '-').trim() || 'Untitled project', k = 2;
  while (taken.has(n)) n = `${name} (${k++})`;
  return { id: await createFolder(n, root), name: n, mimeType: FOLDER };
}

/** Every file below a folder, by relative path (Google Docs/Sheets are skipped: they have no bytes). */
async function listTree(folderId: string): Promise<{ files: Map<string, RemoteFile>; folders: Map<string, string> }> {
  const files = new Map<string, RemoteFile>(), folders = new Map<string, string>([['', folderId]]);
  let level: [string, string][] = [['', folderId]];
  while (level.length) {
    const next: [string, string][] = [];
    // One query per batch of folders keeps big projects to a few requests.
    for (let i = 0; i < level.length; i += 40) {
      const batch = level.slice(i, i + 40);
      const byId = new Map(batch.map(([p, id]) => [id, p]));
      for (const f of await list(`(${batch.map(([, id]) => `'${id}' in parents`).join(' or ')}) and trashed = false`)) {
        const parentPath = byId.get((f.parents || []).find((x) => byId.has(x)) || '') ?? '';
        const path = parentPath ? `${parentPath}/${f.name}` : f.name;
        if (f.mimeType === FOLDER) { folders.set(path, f.id); next.push([path, f.id]); }
        else if (!f.mimeType.startsWith('application/vnd.google-apps.') && !IGNORE.test(path)) files.set(path, f);
      }
    }
    level = next;
  }
  return { files, folders };
}

async function download(id: string, path: string): Promise<FileContent> {
  const buf = new Uint8Array(await (await call('GET', `${API}/files/${id}?alt=media`)).arrayBuffer());
  if (isTextPath(path)) { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* binary after all */ } }
  return buf;
}

async function upload(name: string, content: FileContent, parent: string, existing?: string): Promise<RemoteFile> {
  const blob = new Blob([content as BlobPart], { type: typeof content === 'string' ? 'text/plain; charset=utf-8' : 'application/octet-stream' });
  if (existing) return (await call('PATCH', `${UPLOAD}/files/${existing}?uploadType=media&fields=${FIELDS}`, blob)).json();
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({ name, parents: [parent] })], { type: 'application/json' }));
  form.append('file', blob);
  return (await call('POST', `${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, form)).json();
}

const trash = (id: string) => call('PATCH', `${API}/files/${id}?fields=id`, { trashed: true });

// ---------------------------------------------------------------- sync
export interface DriveLink {
  folderId: string;
  folderName: string;
  /** Per path at the last sync: Drive file id, Drive's md5 of it, and a hash of our copy. */
  files: Record<string, { id: string; md5?: string; hash: string }>;
  lastSync?: number;
}

function hashContent(c: FileContent): string {
  let h = 0x811c9dc5;
  if (typeof c === 'string') for (let i = 0; i < c.length; i++) { h ^= c.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  else for (let i = 0; i < c.length; i++) { h ^= c[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + (typeof c === 'string' ? 's' : 'b') + c.length;
}
const sameContent = (a: FileContent, b: FileContent) => hashContent(a) === hashContent(b);
const conflictName = (p: string) => p.replace(/(\.[^./]+)?$/, (ext) => ` (from Drive)${ext}`);

export type DriveChanges = Map<string, FileContent | null>;

export class DriveSync {
  private timer: number | undefined;
  private busy: Promise<void> = Promise.resolve();
  private pendingWrites = new Map<string, FileContent | null>();
  private flushTimer: number | undefined;
  private folders = new Map<string, string>();
  status: 'idle' | 'syncing' | 'error' | 'signin' = 'idle';
  lastError = '';

  constructor(
    public link: DriveLink,
    /** Called with changes that came from Drive (null = deleted there). */
    private onRemote: (changes: DriveChanges) => void,
    /** Called whenever the link's bookkeeping changes, to persist it with the project. */
    private save: (link: DriveLink) => void,
    private onStatus: (s: DriveSync) => void = () => {},
    /** The current local content of a file, to notice edits not yet uploaded when Drive's copy changes. */
    private local: (path: string) => FileContent | undefined = () => undefined,
  ) {}
  private stopped = false;
  private deliver(changes: DriveChanges) { if (changes.size && !this.stopped) this.onRemote(changes); }

  private set(s: DriveSync['status'], err = '') { this.status = s; this.lastError = err; this.onStatus(this); }
  private run(fn: () => Promise<void>): Promise<void> {
    this.busy = this.busy.then(async () => {
      this.set('syncing');
      try { await fn(); this.link.lastSync = Date.now(); this.save(this.link); this.set('idle'); }
      catch (e) { this.set(e instanceof DriveAuthError ? 'signin' : 'error', (e as Error).message); }
    });
    return this.busy;
  }

  private async folderFor(path: string): Promise<string> {
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (this.folders.has(dir)) return this.folders.get(dir)!;
    const parent = await this.folderFor(dir);
    const name = dir.split('/').pop()!;
    const found = (await list(`'${parent}' in parents and name = '${q(name)}' and mimeType = '${FOLDER}' and trashed = false`))[0];
    const id = found?.id ?? (await createFolder(name, parent));
    this.folders.set(dir, id);
    return id;
  }

  private async push(path: string, content: FileContent) {
    const known = this.link.files[path];
    const name = path.split('/').pop()!, parent = await this.folderFor(path);
    // The file was deleted in Drive since the last sync: create it again instead of failing on every sync.
    const f = await upload(name, content, parent, known?.id).catch((e) => {
      if (known?.id && /\b404\b|not found/i.test(String(e?.message ?? e))) return upload(name, content, parent);
      throw e;
    });
    this.link.files[path] = { id: f.id, md5: f.md5Checksum, hash: hashContent(content) };
  }

  /** First reconcile (and the "Sync now" button). `prefer` decides first-time clashes. */
  start(local: Record<string, FileContent>, prefer: 'local' | 'drive' = 'local'): Promise<void> {
    const p = this.run(async () => {
      const { files: remote, folders } = await listTree(this.link.folderId);
      this.folders = folders;
      const changes: DriveChanges = new Map();
      const paths = new Set([...Object.keys(local).filter((p) => !IGNORE.test(p)), ...remote.keys(), ...Object.keys(this.link.files)]);
      for (const path of paths) {
        const L = local[path], R = remote.get(path), S = this.link.files[path];
        if (L !== undefined && !R) {
          if (S && S.hash === hashContent(L)) { changes.set(path, null); delete this.link.files[path]; } // deleted in Drive
          else { delete this.link.files[path]; await this.push(path, L); } // edited here after Drive deleted (or trashed) it: upload as a new file
        } else if (L === undefined && R) {
          if (S && S.md5 === R.md5Checksum) { await trash(R.id); delete this.link.files[path]; } // deleted here
          else { const c = await download(R.id, path); changes.set(path, c); this.link.files[path] = { id: R.id, md5: R.md5Checksum, hash: hashContent(c) }; }
        } else if (L !== undefined && R) {
          const localChanged = !S || S.hash !== hashContent(L);
          const remoteChanged = !S || S.md5 !== R.md5Checksum;
          if (!localChanged && !remoteChanged) continue;
          if (localChanged && !remoteChanged) { await this.push(path, L); continue; }
          const c = await download(R.id, path);
          if (sameContent(c, L)) { this.link.files[path] = { id: R.id, md5: R.md5Checksum, hash: hashContent(L) }; continue; }
          if (!localChanged || (!S && prefer === 'drive')) { changes.set(path, c); this.link.files[path] = { id: R.id, md5: R.md5Checksum, hash: hashContent(c) }; continue; }
          // Both sides changed: keep ours in place, Drive's next to it, and upload ours.
          changes.set(conflictName(path), c);
          this.link.files[path] = { id: R.id, md5: R.md5Checksum, hash: '' };
          await this.push(path, L);
        } else if (S) delete this.link.files[path];
      }
      this.deliver(changes);
    });
    clearInterval(this.timer);
    this.timer = window.setInterval(() => { if (document.visibilityState === 'visible' && this.status !== 'signin') this.poll(); }, 15_000);
    return p;
  }

  /** Pick up edits made in Drive (web, other computers, Drive for desktop). */
  poll(): Promise<void> {
    if (this.pendingWrites.size) return this.busy;
    return this.run(async () => {
      const { files: remote, folders } = await listTree(this.link.folderId);
      this.folders = folders;
      const changes: DriveChanges = new Map();
      for (const [path, R] of remote) {
        const S = this.link.files[path];
        if (S && S.md5 === R.md5Checksum) continue;
        if (S && !R.md5Checksum) continue;
        const c = await download(R.id, path);
        const L = this.local(path);
        if (S && L !== undefined && hashContent(L) !== S.hash && !sameContent(c, L)) {
          // Changed on both sides (an edit here not uploaded yet): keep ours, put Drive's next to it, upload ours.
          changes.set(conflictName(path), c);
          this.link.files[path] = { id: R.id, md5: R.md5Checksum, hash: '' };
          this.queue(path, L);
          continue;
        }
        changes.set(path, c);
        this.link.files[path] = { id: R.id, md5: R.md5Checksum, hash: hashContent(c) };
      }
      for (const path of Object.keys(this.link.files)) {
        if (remote.has(path)) continue;
        const L = this.local(path), S = this.link.files[path];
        delete this.link.files[path];
        // Deleted in Drive but edited here since: keep it and upload it again, rather than lose the edit.
        if (L !== undefined && hashContent(L) !== S.hash) this.queue(path, L);
        else changes.set(path, null);
      }
      this.deliver(changes);
    });
  }

  /** A local edit: uploaded after a short pause (batched). */
  write(path: string, content: FileContent) { if (!IGNORE.test(path)) this.queue(path, content); }
  remove(path: string) { if (this.link.files[path]) this.queue(path, null); }
  private queue(path: string, content: FileContent | null) {
    this.pendingWrites.set(path, content);
    clearTimeout(this.flushTimer);
    this.flushTimer = window.setTimeout(() => this.flush(), 2000);
  }
  flush(): Promise<void> {
    if (!this.pendingWrites.size) return this.busy;
    const batch = [...this.pendingWrites];
    this.pendingWrites.clear();
    return this.run(async () => {
      try {
        for (const [path, c] of batch) {
          if (c === null) { const S = this.link.files[path]; if (S) { await trash(S.id); delete this.link.files[path]; } }
          else if (this.link.files[path]?.hash !== hashContent(c)) await this.push(path, c);
        }
      } catch (e) {
        // Keep what didn't go up for the next try (newer edits queued meanwhile win).
        for (const [p, c] of batch) if (!this.pendingWrites.has(p)) this.pendingWrites.set(p, c);
        throw e;
      }
    });
  }

  stop() { this.stopped = true; clearInterval(this.timer); clearTimeout(this.flushTimer); }
}

export const driveFolderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
