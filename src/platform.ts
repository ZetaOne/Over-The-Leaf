// Which keyboard the user has: macOS shows ⌘ ⌥ ⇧ ⌃, everything else Ctrl / Alt / Shift.
// CodeMirror's "Mod" is ⌘ on a Mac and Ctrl elsewhere, so labels made here match what the keys do.

function detectMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  const p = n.userAgentData?.platform || n.platform || n.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(p);
}

export const isMac = detectMac();

const KEY_NAME: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Backspace: '⌫', Delete: 'Del', Enter: '↵ Enter',
  Space: 'Space', PageUp: 'PgUp', PageDown: 'PgDn',
};
// Apple's order is ⌃ ⌥ ⇧ ⌘; elsewhere Ctrl, Alt, Shift.
const ORDER_MAC = ['⌃', '⌥', '⇧', '⌘'];
const ORDER_PC = ['Ctrl', 'Alt', 'Shift', 'Win'];

/** "Mod-Shift-8" → ["⌘", "⇧", "8"] on a Mac, ["Ctrl", "Shift", "8"] elsewhere. */
export function keyCaps(spec: string): string[] {
  const parts = spec.split(/-(?!$)/);
  const key = parts.pop()!;
  const mods = parts.map((m) => {
    const x = m.toLowerCase();
    if (x === 'mod') return isMac ? '⌘' : 'Ctrl';
    if (x === 'cmd' || x === 'meta') return isMac ? '⌘' : 'Win';
    if (x === 'ctrl') return isMac ? '⌃' : 'Ctrl';
    if (x === 'alt') return isMac ? '⌥' : 'Alt';
    if (x === 'shift') return isMac ? '⇧' : 'Shift';
    return m;
  });
  const order = isMac ? ORDER_MAC : ORDER_PC;
  mods.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const k = KEY_NAME[key] || (key.length === 1 ? key.toUpperCase() : key);
  return [...mods, isMac && k === '↵ Enter' ? '↩' : k];
}

/** One label for tooltips: "⌘⇧8" on a Mac, "Ctrl+Shift+8" elsewhere. */
export function keyLabel(spec: string): string {
  const caps = keyCaps(spec);
  return isMac ? caps.join('') : caps.join('+');
}

/** Several alternatives: "Ctrl+S / Ctrl+Enter". */
export const keyLabels = (...specs: string[]) => specs.map(keyLabel).join(' / ');
