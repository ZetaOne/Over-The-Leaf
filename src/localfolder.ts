// Two-way sync between a project and a real folder on disk (File System Access API,
// Chromium-based browsers). With a folder linked, any local tool — your own editor,
// git, Claude Code or another agent — can edit the files, and the app picks the
// changes up within a couple of seconds.
import { isTextPath, type FileContent } from './store';

const IGNORE = /(^|\/)(\.git|node_modules|\.DS_Store|.*\.(aux|log|synctex\.gz|fls|fdb_latexmk|out|toc|bbl|blg|bcf|run\.xml))(\/|$)/;

type FSHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(o: { mode: string }): Promise<PermissionState>;
  requestPermission(o: { mode: string }): Promise<PermissionState>;
};

export const folderSupported = () => 'showDirectoryPicker' in window;

export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  return (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker({ mode: 'readwrite' });
}

export async function ensurePermission(h: FileSystemDirectoryHandle, interactive: boolean): Promise<boolean> {
  const fh = h as FSHandle;
  if ((await fh.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  if (!interactive) return false;
  return (await fh.requestPermission({ mode: 'readwrite' })) === 'granted';
}

export interface DiskEntry { content: FileContent; lastModified: number }

export async function readFolder(root: FileSystemDirectoryHandle): Promise<Map<string, DiskEntry>> {
  const out = new Map<string, DiskEntry>();
  async function walk(dir: FSHandle, prefix: string) {
    for await (const h of dir.values()) {
      const path = prefix + h.name;
      if (IGNORE.test(path)) continue;
      if (h.kind === 'directory') await walk(h as FSHandle, path + '/');
      else {
        const file = await (h as FileSystemFileHandle).getFile();
        if (file.size > 50 * 1024 * 1024) continue;
        const content = isTextPath(path) ? await file.text() : new Uint8Array(await file.arrayBuffer());
        out.set(path, { content, lastModified: file.lastModified });
      }
    }
  }
  await walk(root as FSHandle, '');
  return out;
}

async function dirFor(root: FileSystemDirectoryHandle, path: string, create: boolean) {
  const parts = path.split('/');
  const name = parts.pop()!;
  let dir = root;
  for (const p of parts) dir = await dir.getDirectoryHandle(p, { create });
  return { dir, name };
}

export async function writeToFolder(root: FileSystemDirectoryHandle, path: string, content: FileContent) {
  const { dir, name } = await dirFor(root, path, true);
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(content as FileSystemWriteChunkType);
  await w.close();
}

export async function deleteFromFolder(root: FileSystemDirectoryHandle, path: string) {
  try {
    const { dir, name } = await dirFor(root, path, false);
    await dir.removeEntry(name);
  } catch { /* already gone */ }
}

function equal(a: FileContent, b: FileContent) {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** A short fingerprint of a file's content, kept between visits to tell who changed what. */
function fingerprint(c: FileContent): string {
  let h = 0x811c9dc5;
  if (typeof c === 'string') for (let i = 0; i < c.length; i++) { h ^= c.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  else for (let i = 0; i < c.byteLength; i++) { h ^= c[i]; h = Math.imul(h, 0x01000193); }
  return `${typeof c === 'string' ? 't' : 'b'}${typeof c === 'string' ? c.length : c.byteLength}:${(h >>> 0).toString(36)}`;
}

/** "chapter.tex" → "chapter (browser copy).tex" */
function copyName(p: string) {
  const m = /^(.*?)(\.[^./]+)?$/.exec(p)!;
  return `${m[1]} (browser copy)${m[2] || ''}`;
}

/**
 * Polls the folder; reports files that changed on disk since the last poll.
 * Writes made through `write()` are remembered so they are not echoed back.
 * What the folder held at the last sync is kept (as fingerprints, under `baseKey`), so that on the next
 * visit edits made on disk while the app was closed are picked up instead of overwritten.
 */
export class FolderSync {
  private known = new Map<string, FileContent>();
  /** Bumped on every write/remove of a path; a poll ignores paths that changed while it was reading. */
  private version = new Map<string, number>();
  private pending = new Map<string, number>();
  private timer: number | undefined;
  private busy = false;
  private stopped = false;
  private saveTimer: number | undefined;

  constructor(public root: FileSystemDirectoryHandle, private onDiskChange: (changes: Map<string, FileContent | null>) => void, private baseKey?: string) {}

  private loadBase(): Record<string, string> | null {
    if (!this.baseKey) return null;
    try { return JSON.parse(localStorage.getItem(this.baseKey) || 'null'); } catch { return null; }
  }

  private saveBase() {
    if (!this.baseKey) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      const base: Record<string, string> = {};
      for (const [p, c] of this.known) base[p] = fingerprint(c);
      try { localStorage.setItem(this.baseKey!, JSON.stringify(base)); } catch { /* storage full: next visit falls back to "project wins" */ }
    }, 300);
  }

  private bump(path: string) { this.version.set(path, (this.version.get(path) || 0) + 1); }

  /** Initial reconcile. Returns the disk snapshot; changes found on disk are passed to `onDiskChange`. */
  async start(local: Record<string, FileContent>, preferDisk: boolean): Promise<Map<string, DiskEntry>> {
    const disk = await readFolder(this.root);
    const fromDisk = new Map<string, FileContent | null>();
    if (preferDisk) {
      for (const [p, e] of disk) this.known.set(p, e.content);
    } else {
      const base = this.loadBase();
      for (const [p, c] of Object.entries(local)) {
        if (IGNORE.test(p)) continue;
        const d = disk.get(p);
        if (d && equal(d.content, c)) { this.known.set(p, c); continue; }
        const was = base?.[p];
        const localSame = was !== undefined && fingerprint(c) === was;
        const diskSame = was !== undefined && !!d && fingerprint(d.content) === was;
        if (was !== undefined && localSame && !diskSame) {
          // Only the folder changed (edited or deleted there) since the last sync: take it.
          if (d) { fromDisk.set(p, d.content); this.known.set(p, d.content); } else fromDisk.set(p, null);
        } else if (was !== undefined && d && !localSame && !diskSame) {
          // Both changed: the folder's version wins and the browser's is kept beside it.
          const cp = copyName(p);
          fromDisk.set(p, d.content); this.known.set(p, d.content);
          fromDisk.set(cp, c); await writeToFolder(this.root, cp, c); this.known.set(cp, c);
        } else {
          await writeToFolder(this.root, p, c);
          this.known.set(p, c);
        }
      }
      for (const [p, e] of disk) {
        if (p in local) continue;
        this.known.set(p, e.content);
        // New in the folder since the last sync (or never synced): bring it in.
        if (!base || base[p] === undefined) fromDisk.set(p, e.content);
      }
    }
    this.saveBase();
    if (fromDisk.size) this.onDiskChange(fromDisk);
    if (!this.stopped) this.timer = window.setInterval(() => this.poll(), 2000);
    return disk;
  }

  stop() { this.stopped = true; clearInterval(this.timer); }

  async write(path: string, content: FileContent) {
    if (IGNORE.test(path)) return;
    const prev = this.known.get(path);
    if (prev !== undefined && equal(prev, content)) return;
    this.known.set(path, content);
    this.bump(path);
    this.pending.set(path, (this.pending.get(path) || 0) + 1);
    try { await writeToFolder(this.root, path, content); } finally { this.pending.set(path, this.pending.get(path)! - 1); this.bump(path); }
    this.saveBase();
  }

  async remove(path: string) {
    this.known.delete(path);
    this.bump(path);
    await deleteFromFolder(this.root, path);
    this.saveBase();
  }

  private async poll() {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      const before = new Map(this.version);
      const disk = await readFolder(this.root);
      if (this.stopped) return;
      // A path written or removed while the folder was being read may have been read half-way: leave it to the next poll.
      const settled = (p: string) => !this.pending.get(p) && this.version.get(p) === before.get(p);
      const changes = new Map<string, FileContent | null>();
      for (const [p, e] of disk) {
        if (!settled(p)) continue;
        const k = this.known.get(p);
        if (k === undefined || !equal(k, e.content)) { changes.set(p, e.content); this.known.set(p, e.content); }
      }
      for (const p of [...this.known.keys()]) if (!disk.has(p) && settled(p)) { changes.set(p, null); this.known.delete(p); }
      if (changes.size) { this.saveBase(); this.onDiskChange(changes); }
    } catch (e) {
      console.warn('Folder sync poll failed', e);
    } finally {
      this.busy = false;
    }
  }
}
