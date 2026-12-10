// The main tab's side of the shortcuts panel: works out the current situation (Ctx), notices habits
// a shortcut would help with (arrowing line by line, backspacing letter by letter, clicking toolbar
// buttons), counts which shortcuts the user already uses, and feeds the docked panel and any
// pop-out windows (over a BroadcastChannel, which also carries their clicks back).
import type { EditorView } from '@codemirror/view';
import {
  SHORTCUTS, ShortcutPanel, emptyCtx, idsForEvent, loadStats, saveStats, specsFor, applies, CHANNEL,
  type Ctx, type Stats, type Msg, type AppAction, type Habit,
} from './shortcuts';

export interface CoachHost {
  /** The situation in the editor, without the coach's own fields. */
  ctx(): Partial<Ctx>;
  act(a: AppAction): void;
  view(): EditorView | null;
  /** Show (el) or hide (null) the docked panel. */
  dock(el: HTMLElement | null): void;
}

const OPEN_KEY = 'otl-shortcuts-open';
const BARE = /^(Enter|Escape|Tab|Shift-Tab|Home|End|PageUp|PageDown)$/;

export class Coach {
  readonly tab = Math.random().toString(36).slice(2, 10);
  private stats: Stats = loadStats();
  private panel: ShortcutPanel | null = null;
  private ch: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
  private mouse: Ctx['mouse'] = null;
  private habit: Ctx['habit'] = null;
  private run = { key: '', n: 0, t: 0 };
  private last: Ctx = emptyCtx();
  private timer = 0;

  constructor(private host: CoachHost) {
    this.ch?.addEventListener('message', (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === 'hello') this.publish();
      else if (m.type === 'run' && m.tab === this.tab) this.runId(m.id);
    });
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('focus', () => this.refresh());
    document.addEventListener('pointerdown', (e) => { if (this.habit && (e.target as HTMLElement | null)?.closest?.('.cm-editor')) { this.habit = null; this.refresh(); } }, true);
    // Toolbar buttons marked data-coach="<shortcut id>": using the mouse for something that has a shortcut.
    // pointerdown, not click: the selection bubble acts on mousedown and is redrawn before any click.
    document.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement | null)?.closest?.('[data-coach]') as HTMLElement | null;
      if (b && !b.closest('.sc-panel')) { this.mouse = { id: b.dataset.coach!, at: Date.now() }; this.refresh(); }
    }, true);
  }

  get open() { return !!this.panel; }

  /** A new workspace was built: put the panel back (or open it if it was open last time). */
  attach() {
    if (this.panel) { this.host.dock(this.panel.el); this.refresh(0); }
    else if (localStorage.getItem(OPEN_KEY) === '1') this.toggle(true);
    else this.refresh(0);
  }

  toggle(force?: boolean) {
    const on = force ?? !this.panel;
    if (on && !this.panel) {
      this.panel = new ShortcutPanel({ run: (id) => this.runId(id), popOut: () => this.popOut(), close: () => this.toggle(false) });
      this.host.dock(this.panel.el);
      this.refresh(0);
    } else if (!on && this.panel) {
      this.panel = null;
      this.host.dock(null);
    }
    localStorage.setItem(OPEN_KEY, on ? '1' : '0');
    if (on) setTimeout(() => this.panel?.focusSearch(), 0);
  }

  popOut() {
    const w = window.open(`${import.meta.env.BASE_URL}shortcuts.html`, 'otl-shortcuts', 'popup,width=420,height=860');
    if (!w) { window.alert('Your browser blocked the pop-up. Allow pop-ups for this site to open the shortcuts in their own window.'); return; }
    this.toggle(false);
  }

  /** Something changed: recompute soon (cheaply debounced). */
  refresh(delay = 120) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.publish(), delay);
  }

  private publish() {
    const base = this.host.ctx();
    this.last = { ...emptyCtx(this.tab), ...base, tab: this.tab, at: Date.now(), mouse: this.mouse, habit: this.habit };
    this.panel?.update(this.last, this.stats);
    this.ch?.postMessage({ type: 'ctx', ctx: this.last, stats: this.stats, focused: document.hasFocus() } satisfies Msg);
  }

  private runId(id: string) {
    const s = SHORTCUTS.find((x) => x.id === id);
    if (!s?.run) return;
    s.run({ view: this.host.view(), act: (a) => this.host.act(a) });
    this.refresh();
  }

  private onKey(e: KeyboardEvent) {
    if (e.repeat && !/^Arrow|Backspace/.test(e.key)) return;
    const inEditor = !!(e.target as HTMLElement | null)?.closest?.('.cm-editor');
    // Learned: count shortcuts the user actually presses (bare keys only where they mean something).
    const c = this.last;
    const ids = idsForEvent(e).filter((id) => {
      const s = SHORTCUTS.find((x) => x.id === id)!;
      if (id === 'palette') return !c.project;
      if (!c.project || !applies(s, c)) return false;
      const bare = specsFor(s).every((k) => BARE.test(k));
      return !bare || (inEditor && (s.when?.(c) || 0) > 0.2);
    });
    let fresh = false;
    for (const id of ids) {
      const st = (this.stats[id] ||= { n: 0, last: 0 });
      if (!st.n) fresh = true;
      st.n++; st.last = Date.now();
    }
    if (ids.length) { saveStats(this.stats); if (fresh) this.panel?.setStats(this.stats); this.mouse = null; this.habit = null; }
    // Habits: the same slow key over and over.
    if (inEditor) {
      const mod = e.ctrlKey || e.metaKey || e.altKey;
      const kind: Habit | null =
        !mod && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') ? 'arrowsV'
          : !mod && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? 'arrowsH'
            : !mod && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? 'shiftSelect'
              : !mod && e.key === 'Backspace' ? 'backspace'
                : (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' ? 'undoMany' : null;
      const now = Date.now();
      if (kind && kind === this.run.key && now - this.run.t < 1500) this.run.n++;
      else this.run = { key: kind || '', n: kind ? 1 : 0, t: now };
      this.run.t = now;
      const need = { arrowsV: 10, arrowsH: 12, shiftSelect: 8, backspace: 10, undoMany: 6, homeEnd: 99 }[kind || 'homeEnd'];
      if (kind && this.run.n === need) this.habit = { kind, at: now };
      // Typing or editing normally again: the habit tip has done its job.
      else if (this.habit && !kind && !/^(Shift|Control|Alt|Meta)$/.test(e.key) && now - this.habit.at > 1500) this.habit = null;
    }
    this.refresh();
  }
}
