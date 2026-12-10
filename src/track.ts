// Track changes ("suggest mode"). While tracking is on, insertions are kept as marked ranges and
// deletions are removed from the text but remembered, so the document (and the PDF) always shows
// the edits applied, like Overleaf. Each change can be accepted (forget the record) or rejected
// (undo that edit). Changes are stored per file in .overtheleaf/changes.json.
import { Annotation, EditorState, Facet, StateEffect, StateField, type Extension, type Transaction } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, hoverTooltip, type DecorationSet } from '@codemirror/view';
import { ySyncAnnotation } from 'y-codemirror.next';
import type { FileContent } from './store';

export interface Change {
  id: string;
  kind: 'ins' | 'del';
  /** ins: the inserted range; del: from === to, the point where the deleted text was. */
  from: number;
  to: number;
  /** ins: the inserted text (to re-find it after outside edits); del: the deleted text. */
  text: string;
  author: string;
  time: number;
  /** del: a little of the text before and after the deletion point, to find it again after outside edits. */
  ctx?: [string, string];
}
export interface TrackData { tracking: boolean; files: Record<string, Change[]> }

export const CHANGES_PATH = '.overtheleaf/changes.json';

export function parseTrackData(c: FileContent | undefined): TrackData {
  if (typeof c !== 'string') return { tracking: false, files: {} };
  try { const d = JSON.parse(c); return { tracking: !!d.tracking, files: d.files && typeof d.files === 'object' ? d.files : {} }; } catch { return { tracking: false, files: {} }; }
}

/** Edits made by this transaction are applied without being tracked (rejecting, loading, outside changes). */
export const untracked = Annotation.define<boolean>();
/** Track this transaction's edits under another author (e.g. an agent). Implies tracking. */
export const trackAs = Annotation.define<string>();

interface TrackConfig { on: boolean; author: string }
export const trackConfig = Facet.define<TrackConfig, TrackConfig>({ combine: (v) => v[v.length - 1] || { on: false, author: 'Me' } });

export const setChanges = StateEffect.define<Change[]>();
const dropChanges = StateEffect.define<string[]>();

const newId = () => Math.random().toString(36).slice(2, 10);

function record(list: Change[], tr: Transaction, author: string): Change[] {
  const old = tr.startState.field(trackField, false) || [];
  const oldIns = old.filter((c) => c.kind === 'ins');
  const now = Date.now();
  tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
    if (toA > fromA) {
      // Deleting text that is itself a pending insertion just shrinks it; the rest becomes a deletion.
      let text = '', pos = fromA;
      const cuts = oldIns.filter((c) => c.to > fromA && c.from < toA).sort((a, b) => a.from - b.from);
      for (const c of cuts) { if (c.from > pos) text += tr.startState.sliceDoc(pos, c.from); pos = Math.max(pos, c.to); }
      if (pos < toA) text += tr.startState.sliceDoc(pos, toA);
      if (text) {
        // Backspacing or forward-deleting next to an earlier deletion of yours grows that one.
        const before = old.find((c) => c.kind === 'del' && c.author === author && c.from === toA);
        const after = old.find((c) => c.kind === 'del' && c.author === author && c.from === fromA);
        const prev = before || after;
        const mine = prev && list.find((c) => c.id === prev.id);
        if (mine) mine.text = before ? text + mine.text : mine.text + text;
        else list.push({ id: newId(), kind: 'del', from: fromB, to: fromB, text, author, time: now });
      }
    }
    if (toB > fromB) {
      const ins = inserted.toString();
      // Re-inserting exactly what a deletion removed (undo, retyping) cancels that deletion.
      const del = list.findIndex((c) => c.kind === 'del' && c.from === fromB && c.text === ins);
      if (del >= 0) { list.splice(del, 1); return; }
      const near = list.find((c) => c.kind === 'ins' && c.author === author && c.from <= toB && c.to >= fromB);
      if (near) { near.from = Math.min(near.from, fromB); near.to = Math.max(near.to, toB); }
      else list.push({ id: newId(), kind: 'ins', from: fromB, to: toB, text: ins, author, time: now });
    }
  });
  return list;
}

export const trackField = StateField.define<Change[]>({
  create: () => [],
  update(value, tr) {
    let list = value;
    for (const e of tr.effects) {
      if (e.is(setChanges)) list = e.value;
      if (e.is(dropChanges)) list = list.filter((c) => !e.value.includes(c.id));
    }
    if (!tr.docChanged) return list;
    const cfg = tr.startState.facet(trackConfig);
    const as = tr.annotation(trackAs);
    const recording = (cfg.on || !!as) && !tr.annotation(untracked) && !tr.annotation(ySyncAnnotation);
    if (!list.length && !recording) return list;
    list = list.map((c) => c.kind === 'ins'
      ? { ...c, from: tr.changes.mapPos(c.from, 1), to: tr.changes.mapPos(c.to, -1) }
      : { ...c, from: tr.changes.mapPos(c.from, -1), to: tr.changes.mapPos(c.from, -1) })
      .filter((c) => c.kind === 'del' || c.to > c.from);
    if (recording) list = record(list, tr, as || cfg.author);
    for (const c of list) if (c.kind === 'ins') c.text = tr.newDoc.sliceString(c.from, c.to);
    return list;
  },
  provide: (f) => EditorView.decorations.from(f, (list) => decorate(list)),
});

class DeletedWidget extends WidgetType {
  constructor(readonly c: Change) { super(); }
  eq(o: DeletedWidget) { return o.c.text === this.c.text && o.c.id === this.c.id; }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-track-del';
    const t = this.c.text.length > 300 ? this.c.text.slice(0, 140) + ' … ' + this.c.text.slice(-140) : this.c.text;
    el.textContent = t.replace(/\n/g, '↵');
    el.title = `Deleted by ${this.c.author}`;
    el.dataset.change = this.c.id;
    return el;
  }
  ignoreEvent() { return false; }
}

function decorate(list: Change[]): DecorationSet {
  const ranges = list.map((c) => c.kind === 'ins'
    ? Decoration.mark({ class: 'cm-track-ins', attributes: { 'data-change': c.id, title: `Inserted by ${c.author}` } }).range(c.from, c.to)
    : Decoration.widget({ widget: new DeletedWidget(c), side: -1 }).range(c.from));
  return Decoration.set(ranges, true);
}

// ---------- accept / reject ----------
export function acceptChanges(view: EditorView, ids: string[]) {
  view.dispatch({ effects: dropChanges.of(ids) });
}

export function rejectChanges(view: EditorView, ids: string[]) {
  const list = view.state.field(trackField).filter((c) => ids.includes(c.id));
  const changes = list.map((c) => (c.kind === 'ins' ? { from: c.from, to: c.to } : { from: c.from, insert: c.text }));
  view.dispatch({ changes, effects: dropChanges.of(ids), annotations: untracked.of(true) });
}

/** Load stored changes for a document, dropping or re-finding ones that no longer fit its text. */
export function validChanges(list: Change[] | undefined, doc: string): Change[] {
  const out: Change[] = [];
  for (const c of list || []) {
    if (c.kind === 'del') {
      if (!c.ctx) { if (c.from >= 0 && c.from <= doc.length) out.push({ ...c, to: c.from }); continue; }
      const [b, a] = c.ctx;
      if (doc.slice(c.from - b.length, c.from) === b && doc.slice(c.from, c.from + a.length) === a) { out.push({ ...c, to: c.from }); continue; }
      // The text around it moved (edited while the file wasn't open): find the same surroundings, else drop it.
      if (b.length + a.length >= 6) { const near = nearestIndex(doc, b + a, c.from - b.length); if (near >= 0) out.push({ ...c, from: near + b.length, to: near + b.length }); }
      continue;
    }
    if (doc.slice(c.from, c.to) === c.text) { out.push(c); continue; }
    // The file changed while it wasn't open: look for the inserted text nearby.
    const near = c.text.length >= 3 ? nearestIndex(doc, c.text, c.from) : -1;
    if (near >= 0) out.push({ ...c, from: near, to: near + c.text.length });
  }
  return out;
}
function nearestIndex(doc: string, s: string, at: number): number {
  let best = -1, dist = Infinity;
  for (let i = doc.indexOf(s); i >= 0; i = doc.indexOf(s, i + 1)) { const d = Math.abs(i - at); if (d < dist) { dist = d; best = i; } }
  return best;
}

/** Apply an edit made outside the editor (e.g. by an agent) to a file's change list, tracked as `author`. */
export function trackEdit(before: string, after: string, list: Change[] | undefined, author: string): Change[] {
  const state = EditorState.create({ doc: before, extensions: [trackField, trackConfig.of({ on: true, author })] });
  const st = state.update({ effects: setChanges.of(validChanges(list, before)) }).state;
  return st.update({ changes: minimalChanges(before, after), annotations: trackAs.of(author) }).state.field(trackField);
}

/** A line-level diff as CodeMirror changes, so separate edits become separate suggestions. */
export function minimalChanges(a: string, b: string): { from: number; to: number; insert: string }[] {
  if (a === b) return [];
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0; while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const A = a.slice(p, a.length - s), B = b.slice(p, b.length - s);
  const al = A.split(/(?<=\n)/), bl = B.split(/(?<=\n)/);
  if (al.length * bl.length > 4e6) return [{ from: p, to: a.length - s, insert: B }];
  // LCS over lines
  const n = al.length, m = bl.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = al[i] === bl[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { from: number; to: number; insert: string }[] = [];
  let i = 0, j = 0, pos = p, cur: { from: number; to: number; insert: string } | null = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && al[i] === bl[j]) { flush(); pos += al[i].length; i++; j++; continue; }
    if (!cur) cur = { from: pos, to: pos, insert: '' };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { cur.insert += bl[j]; j++; }
    else { cur.to += al[i].length; pos += al[i].length; i++; }
  }
  flush();
  // Trim each hunk to the characters that actually differ (word edits inside a line).
  return out.map((c) => {
    const old = a.slice(c.from, c.to);
    let q = 0; while (q < old.length && q < c.insert.length && old[q] === c.insert[q]) q++;
    let r = 0; while (r < old.length - q && r < c.insert.length - q && old[old.length - 1 - r] === c.insert[c.insert.length - 1 - r]) r++;
    return { from: c.from + q, to: c.to - r, insert: c.insert.slice(q, c.insert.length - r) };
  });
}

// ---------- hover card ----------
const ago = (t: number) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(t).toLocaleDateString(); };

const trackHover = hoverTooltip((view, pos) => {
  const list = view.state.field(trackField);
  const c = list.find((x) => (x.kind === 'ins' ? pos >= x.from && pos <= x.to : Math.abs(pos - x.from) <= 1));
  if (!c) return null;
  return {
    pos: c.from, end: c.to, above: true,
    create: () => {
      const dom = document.createElement('div');
      dom.className = 'cm-track-card';
      const who = document.createElement('div');
      who.innerHTML = `<b></b> <span class="muted"></span>`;
      (who.firstChild as HTMLElement).textContent = c.author;
      (who.lastChild as HTMLElement).textContent = `${c.kind === 'ins' ? 'inserted' : 'deleted'} · ${ago(c.time)}`;
      const btn = (label: string, title: string, fn: () => void) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = label; b.title = title; b.onmousedown = (e) => { e.preventDefault(); fn(); }; return b; };
      const row = document.createElement('div');
      row.className = 'row';
      row.style.cssText = 'gap:6px;margin-top:4px';
      row.append(btn('✓ Accept', 'Keep this change', () => acceptChanges(view, [c.id])), btn('✗ Reject', 'Undo this change', () => rejectChanges(view, [c.id])));
      dom.append(who, row);
      return { dom };
    },
  };
}, { hoverTime: 250 });

const trackTheme = EditorView.baseTheme({
  '.cm-track-ins': { background: 'color-mix(in srgb, #2ea043 22%, transparent)', borderBottom: '2px solid #2ea043' },
  '.cm-track-del': { color: '#e5534b', textDecoration: 'line-through', background: 'color-mix(in srgb, #e5534b 12%, transparent)', borderRadius: '2px', padding: '0 1px' },
  '.cm-track-card': { padding: '6px 8px', fontSize: '12px', fontFamily: 'var(--font-ui, system-ui)' },
});

/** The field, decorations and hover card; the on/off switch and author come from `trackConfig`. */
export function trackExtension(): Extension {
  return [trackField, trackHover, trackTheme];
}
