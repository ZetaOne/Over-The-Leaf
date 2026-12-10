// Real-time collaboration, peer-to-peer (WebRTC) with Yjs CRDTs.
// Documents travel directly between browsers, end-to-end encrypted with the
// room password. A signaling server only introduces peers; it never sees content.
// Run your own with:  npx y-webrtc-signaling   (PORT=4444 by default)
import * as Y from 'yjs';
import { WebrtcProvider } from 'y-webrtc';
import { isTextPath, settings, type FileContent } from './store';

export interface ChatMessage { name: string; color: string; text: string; time: number }
export interface Peer { name: string; color: string; file?: string; self?: boolean }

const COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#469990', '#9a6324', '#800000'];

export class CollabSession {
  doc = new Y.Doc();
  provider: WebrtcProvider;
  texts: Y.Map<Y.Text>;
  binaries: Y.Map<Uint8Array>;
  meta: Y.Map<unknown>;
  chat: Y.Array<ChatMessage>;
  color = COLORS[Math.floor(Math.random() * COLORS.length)];
  name: string;

  constructor(public room: string, public password: string) {
    this.texts = this.doc.getMap('texts');
    this.binaries = this.doc.getMap('binaries');
    this.meta = this.doc.getMap('meta');
    this.chat = this.doc.getArray('chat');
    const signaling = settings.get().signaling.split(/[\s,]+/).filter(Boolean);
    this.provider = new WebrtcProvider(room, this.doc, { signaling, password: password || undefined });
    this.name = settings.get().displayName || settings.get().githubUser || `Guest ${Math.floor(Math.random() * 1000)}`;
    this.provider.awareness.setLocalStateField('user', { name: this.name, color: this.color, colorLight: this.color + '33' });
  }

  get awareness() { return this.provider.awareness; }

  /** Host: put the local project into the shared document. */
  seed(files: Record<string, FileContent>, meta: Record<string, unknown>) {
    this.doc.transact(() => {
      for (const [path, content] of Object.entries(files)) {
        if (typeof content === 'string') {
          if (!this.texts.has(path)) { const t = new Y.Text(); t.insert(0, content); this.texts.set(path, t); }
        } else if (!this.binaries.has(path)) this.binaries.set(path, content);
      }
      for (const [k, v] of Object.entries(meta)) this.meta.set(k, v);
    });
  }

  snapshotFiles(): Record<string, FileContent> {
    const out: Record<string, FileContent> = {};
    this.texts.forEach((t, p) => (out[p] = t.toString()));
    this.binaries.forEach((b, p) => (out[p] = b));
    return out;
  }

  /** Called with changed paths (deleted paths map to null). */
  onFilesChanged(cb: (changes: Map<string, FileContent | null>) => void) {
    const handler = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
      const changes = new Map<string, FileContent | null>();
      for (const e of events) {
        if (e.target === this.texts || e.target === this.binaries) {
          const map = e.target as Y.Map<unknown>;
          for (const [key, change] of (e as Y.YMapEvent<unknown>).changes.keys) {
            if (change.action === 'delete') changes.set(key, null);
            else { const v = map.get(key); changes.set(key, v instanceof Y.Text ? v.toString() : (v as Uint8Array)); }
          }
        } else if (e.target instanceof Y.Text) {
          for (const [p, t] of this.texts) if (t === e.target) changes.set(p, t.toString());
        }
      }
      if (changes.size) cb(changes);
    };
    this.texts.observeDeep(handler);
    this.binaries.observeDeep(handler);
  }

  text(path: string): Y.Text | undefined { return this.texts.get(path); }

  setFile(path: string, content: FileContent) {
    this.doc.transact(() => {
      if (typeof content === 'string' && isTextPath(path)) {
        const t = this.texts.get(path);
        if (t) {
          if (t.toString() !== content) { t.delete(0, t.length); t.insert(0, content); }
        } else { const n = new Y.Text(); n.insert(0, content); this.texts.set(path, n); }
      } else this.binaries.set(path, content as Uint8Array);
    });
  }

  deleteFile(path: string) { this.doc.transact(() => { this.texts.delete(path); this.binaries.delete(path); }); }

  sendChat(text: string) { this.chat.push([{ name: this.name, color: this.color, text, time: Date.now() }]); }

  setActiveFile(file: string) { this.awareness.setLocalStateField('file', file); }

  peers(): Peer[] {
    const out: Peer[] = [];
    this.awareness.getStates().forEach((s, id) => {
      if (s.user) out.push({ name: String(s.user.name || 'Someone').slice(0, 60), color: safeColor(s.user.color), file: s.file, self: id === this.doc.clientID });
    });
    return out;
  }

  destroy() { this.provider.destroy(); this.doc.destroy(); }
}

export function newRoomId() {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return 'otl-' + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}
export function newPassword() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, '').slice(0, 16);
}

/** A colour sent by another person, kept only if it is a plain colour (no url(), no extra CSS). */
export function safeColor(c: unknown): string {
  return typeof c === 'string' && /^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([\d\s.,%]+\))$/.test(c.trim()) ? c.trim() : '#888';
}
