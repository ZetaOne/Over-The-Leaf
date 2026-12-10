// The shortcuts panel in its own window (e.g. on a second screen). It follows whichever
// Over-The-Leaf tab was used last, over a BroadcastChannel, and runs actions back in that tab.
import './styles.css';
import { applyTheme } from './themes';
import { ShortcutPanel, CHANNEL, emptyCtx, type Msg } from './shortcuts';

const themeOf = () => { try { return JSON.parse(localStorage.getItem('otl-settings') || '{}').theme || 'light'; } catch { return 'light'; } };
applyTheme(themeOf());
window.addEventListener('storage', (e) => { if (e.key === 'otl-settings') applyTheme(themeOf()); });

const ch = new BroadcastChannel(CHANNEL);
let following = '';
let lastSeen = 0;
const panel = new ShortcutPanel({
  standalone: true,
  run: (id) => { if (following) ch.postMessage({ type: 'run', tab: following, id } satisfies Msg); },
});
document.getElementById('app')!.append(panel.el);

ch.addEventListener('message', (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type !== 'ctx') return;
  // Follow the tab the user is working in: the focused one, or the only one we know.
  if (m.focused || !following || m.ctx.tab === following) {
    following = m.ctx.tab;
    lastSeen = Date.now();
    panel.update(m.ctx, m.stats);
    document.title = m.ctx.file ? `Shortcuts — ${m.ctx.file.split('/').pop()}` : 'Shortcuts — Over-The-Leaf';
  }
});
ch.postMessage({ type: 'hello' } satisfies Msg);

// No editor tab answered: say how to connect.
setTimeout(() => {
  if (!lastSeen) panel.update({ ...emptyCtx(), project: null });
}, 1500);
