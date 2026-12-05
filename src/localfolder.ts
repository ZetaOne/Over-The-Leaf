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

/**
 * Polls the folder; reports files that changed on disk since the last poll.
 * Writes made through `write()` are remembered so they are not echoed back.
 */
export class FolderSync {
  private known = new Map<string, FileContent>();
  private timer: number | undefined;
  private busy = false;

  constructor(public root: FileSystemDirectoryHandle, private onDiskChange: (changes: Map<string, FileContent | null>) => void) {}

  /** Initial reconcile. Returns the disk snapshot. */
  async start(local: Record<string, FileContent>, preferDisk: boolean): Promise<Map<string, DiskEntry>> {
    const disk = await readFolder(this.root);
    if (preferDisk) {
      for (const [p, e] of disk) this.known.set(p, e.content);
    } else {
      for (const [p, c] of Object.entries(local)) {
        if (IGNORE.test(p)) continue;
        const d = disk.get(p);
        if (!d || !equal(d.content, c)) await writeToFolder(this.root, p, c);
        this.known.set(p, c);
      }
      for (const [p, e] of disk) if (!(p in local)) this.known.set(p, e.content);
    }
    this.timer = window.setInterval(() => this.poll(), 2000);
    return disk;
  }

  stop() { clearInterval(this.timer); }

  async write(path: string, content: FileContent) {
    if (IGNORE.test(path)) return;
    const prev = this.known.get(path);
    if (prev !== undefined && equal(prev, content)) return;
    this.known.set(path, content);
    await writeToFolder(this.root, path, content);
  }

  async remove(path: string) {
    this.known.delete(path);
    await deleteFromFolder(this.root, path);
  }

  private async poll() {
    if (this.busy) return;
    this.busy = true;
    try {
      const disk = await readFolder(this.root);
      const changes = new Map<string, FileContent | null>();
      for (const [p, e] of disk) {
        const k = this.known.get(p);
        if (k === undefined || !equal(k, e.content)) { changes.set(p, e.content); this.known.set(p, e.content); }
      }
      for (const p of [...this.known.keys()]) if (!disk.has(p)) { changes.set(p, null); this.known.delete(p); }
      if (changes.size) this.onDiskChange(changes);
    } catch (e) {
      console.warn('Folder sync poll failed', e);
    } finally {
      this.busy = false;
    }
  }
}
