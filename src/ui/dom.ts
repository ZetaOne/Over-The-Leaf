// Tiny DOM helpers, modal dialogs and toasts.

type Attrs = Record<string, unknown> & { class?: string; style?: string };
type Child = Node | string | number | null | undefined | false | Child[];

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;

export function icon(name: string) {
  return h('span', { class: `ico ico-${name}`, 'aria-hidden': 'true' });
}

export function modal(title: string, body: Node, buttons: { label: string; primary?: boolean; danger?: boolean; onClick?: () => boolean | void | Promise<boolean | void> }[] = [], opts: { wide?: boolean; onClose?: () => void } = {}) {
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); opts.onClose?.(); };
  // Esc closes only the dialog on top (a prompt opened from another dialog), not every open one.
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && overlay === [...document.querySelectorAll('.modal-overlay')].pop()) { e.stopImmediatePropagation(); close(); } };
  document.addEventListener('keydown', onKey);
  const overlay = h('div', { class: 'modal-overlay', onmousedown: (e: Event) => { if (e.target === overlay) close(); } },
    h('div', { class: `modal ${opts.wide ? 'wide' : ''}`, role: 'dialog', 'aria-label': title },
      h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'icon-btn', title: 'Close', onclick: close }, '✕')),
      h('div', { class: 'modal-body' }, body),
      buttons.length ? h('div', { class: 'modal-foot' }, buttons.map((b) =>
        h('button', {
          class: `btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`,
          onclick: async () => { if ((await b.onClick?.()) !== false) close(); },
        }, b.label))) : null,
    ));
  document.body.appendChild(overlay);
  setTimeout(() => (overlay.querySelector('input,textarea,select') as HTMLElement | null)?.focus(), 0);
  return { close, el: overlay };
}

export function promptDialog(title: string, label: string, value = '', okLabel = 'OK'): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const input = h('input', { class: 'input', value, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { done = true; resolve(input.value); m.close(); } } });
    const m = modal(title, h('label', { class: 'field' }, h('span', null, label), input), [
      { label: 'Cancel' },
      { label: okLabel, primary: true, onClick: () => { done = true; resolve(input.value); } },
    ], { onClose: () => { if (!done) resolve(null); } });
    setTimeout(() => input.select(), 0);
  });
}

export function confirmDialog(title: string, message: string, okLabel = 'OK', danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    modal(title, h('p', null, message), [
      { label: 'Cancel' },
      { label: okLabel, primary: !danger, danger, onClick: () => { done = true; resolve(true); } },
    ], { onClose: () => { if (!done) resolve(false); } });
  });
}

export function toast(msg: string, kind: 'info' | 'error' | 'success' = 'info', ms = 3500) {
  let host = document.getElementById('toasts');
  if (!host) { host = h('div', { id: 'toasts' }); document.body.appendChild(host); }
  const t = h('div', { class: `toast ${kind}` }, msg);
  host.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

export function menu(anchor: HTMLElement, items: ({ label: string; onClick: () => void; checked?: boolean; danger?: boolean; disabled?: boolean; swatch?: string } | '-')[]) {
  document.querySelectorAll('.popup-menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'popup-menu', style: `top:${r.bottom + 4}px;left:${Math.min(r.left, window.innerWidth - 240)}px` },
    items.map((it) => it === '-' ? h('div', { class: 'sep' }) : h('button', {
      class: `${it.danger ? 'danger' : ''}`, disabled: it.disabled,
      onclick: () => { m.remove(); it.onClick(); },
    }, h('span', { class: 'check' }, it.checked ? '✓' : ''), it.swatch ? h('span', { class: 'swatch', style: `background:${it.swatch}` }) : '', it.label)));
  document.body.appendChild(m);
  setTimeout(() => document.addEventListener('mousedown', function off(e) {
    if (!m.contains(e.target as Node)) { m.remove(); document.removeEventListener('mousedown', off); }
  }), 0);
  return m;
}

/** `ms` may be a function, read on every call (for delays the user can change in Settings). */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number | (() => number)) {
  let t: number | undefined;
  const d = (...a: A) => { clearTimeout(t); t = window.setTimeout(() => fn(...a), typeof ms === 'function' ? ms() : ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a: A) => { clearTimeout(t); fn(...a); };
  return d;
}

export function timeAgo(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString();
}

export function download(name: string, data: BlobPart, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export interface Progress {
  /** Update the label; with `total`, the bar shows done/total (otherwise it animates). `bytes` adds a size readout. */
  set(label: string, done?: number, total?: number, bytes?: number): void;
  /** Show an error in place of the bar (and as a toast); the overlay stays until closed. */
  fail(message: string): void;
  close(): void;
}

/** A progress overlay for downloads and uploads. Covers `host` (a dialog) or, by default, the whole page,
 *  so the user always sees that something is happening and can't start a second transfer by accident. */
export function progressOverlay(title: string, host?: HTMLElement | null): Progress {
  const label = h('div', { class: 'small' });
  const fill = h('div', { class: 'pfill' });
  const bar = h('div', { class: 'pbar indeterminate', role: 'progressbar', 'aria-label': title }, fill);
  const detail = h('div', { class: 'small muted' });
  const card = h('div', { class: 'progress-card' }, h('b', null, title), label, bar, detail);
  const overlay = h('div', { class: `progress-overlay ${host ? 'in-host' : ''}` }, card);
  (host || document.body).appendChild(overlay);
  return {
    set(text, done, total, bytes) {
      label.textContent = text;
      if (total) {
        bar.classList.remove('indeterminate');
        const pct = Math.min(100, Math.round((100 * (done || 0)) / total));
        fill.style.width = `${pct}%`;
        bar.setAttribute('aria-valuenow', String(pct));
      } else bar.classList.add('indeterminate');
      detail.textContent = [total ? `${done || 0} / ${total}` : '', bytes ? fmtBytes(bytes) : ''].filter(Boolean).join(' · ');
    },
    fail(message) {
      bar.remove(); detail.remove();
      label.className = 'small error-text';
      label.textContent = message;
      card.append(h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:6px' }, h('button', { class: 'btn', onclick: () => overlay.remove() }, 'Close')));
      toast(message, 'error', 6000);
    },
    close() { overlay.remove(); },
  };
}
