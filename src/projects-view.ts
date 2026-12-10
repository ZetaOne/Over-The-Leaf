// Dashboard project manager: Recent / All projects / Saved templates / Storage tabs, with
// multi-select (bulk delete, archive, group, zip download) and grouping.
import * as store from './store';
import type { Project, UserTemplate, FileContent } from './store';
import { h, menu, promptDialog, confirmDialog, toast, timeAgo, download, fmtBytes } from './ui/dom';

type Tab = 'recent' | 'all' | 'saved' | 'storage';
type GroupBy = 'none' | 'group' | 'engine' | 'source' | 'edited';
type SortBy = 'edited' | 'name' | 'created';

const VIEW_KEY = 'otl-projects-view';
const view: { tab: Tab; groupBy: GroupBy; sortBy: SortBy } = { tab: 'recent', groupBy: 'group', sortBy: 'edited', ...(() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'); } catch { return {}; } })() };
const saveView = () => localStorage.setItem(VIEW_KEY, JSON.stringify(view));

const open = (p: Project) => (location.hash = `#/project/${p.id}`);
const sourceOf = (p: Project) => (p.github ? 'GitHub' : p.collabRoom ? 'Live session' : 'This browser');
function editedBucket(t: number) {
  const day = 86400000, now = Date.now(), d = new Date(); d.setHours(0, 0, 0, 0);
  if (t >= d.getTime()) return '1|Today';
  if (t >= d.getTime() - day) return '2|Yesterday';
  if (now - t < 7 * day) return '3|This week';
  if (now - t < 31 * day) return '4|This month';
  if (now - t < 365 * day) return '5|This year';
  return '6|Older';
}
const safeName = (s: string) => s.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '_') || 'project';

async function zipProjects(list: Project[]) {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const p of list) {
    let dir = safeName(p.name); for (let i = 2; used.has(dir); i++) dir = `${safeName(p.name)}_${i}`; used.add(dir);
    for (const [path, c] of Object.entries(await store.filesAsRecord(p.id))) if (!path.startsWith('.overtheleaf/'))
      entries[list.length > 1 ? `${dir}/${path}` : path] = typeof c === 'string' ? new TextEncoder().encode(c) : c;
  }
  download(list.length > 1 ? `over-the-leaf-${list.length}-projects.zip` : `${safeName(list[0].name)}.zip`, zipSync(entries) as BlobPart, 'application/zip');
}

async function askGroup(projects: Project[], current = ''): Promise<string | null> {
  const groups = [...new Set(projects.map((p) => p.group).filter(Boolean))].sort();
  return promptDialog('Move to group', groups.length ? `Group name (existing: ${groups.join(', ')}); leave empty to ungroup` : 'Group name, e.g. “Papers 2026”, “Teaching”; leave empty to ungroup', current, 'Move');
}

/** Save a project's current files as a reusable template. */
export async function saveAsTemplate(p: Project, files?: Record<string, FileContent>) {
  const name = await promptDialog('Save as template', 'Template name (find it later under New project → Saved, and on the dashboard)', p.name, 'Save');
  if (!name) return;
  const f = files || (await store.filesAsRecord(p.id));
  for (const k of Object.keys(f)) if (k.startsWith('.overtheleaf/')) delete f[k];
  await store.saveUserTemplate({ name, engine: p.engine, mainFile: p.mainFile, files: f, ...(p.texPackages?.length ? { texPackages: p.texPackages } : {}) });
  toast(`Saved “${name}” as a template`, 'success');
}

export async function createFromUserTemplate(t: UserTemplate, name?: string) {
  const p = await store.createProject(name || t.name, { ...t.files }, { engine: t.engine, mainFile: t.mainFile, ...(t.texPackages?.length ? { texPackages: t.texPackages } : {}) });
  location.hash = `#/project/${p.id}`;
}

export function projectsSection(projects: Project[], refresh: () => void): HTMLElement {
  const root = h('section', { class: 'projects-section' });
  let templates: UserTemplate[] | null = null;
  let selecting = false, showArchived = false, lastClicked = -1;
  const selected = new Set<string>();
  const q = h('input', { class: 'input dash-filter', placeholder: 'Filter…' }) as HTMLInputElement;
  q.oninput = () => render();
  store.listUserTemplates().then((t) => { templates = t; render(); });

  const visible = () => {
    const f = q.value.toLowerCase();
    let list = projects.filter((p) => !!p.archived === showArchived && (p.name + ' ' + (p.group || '')).toLowerCase().includes(f));
    if (view.tab === 'recent') return list.sort((a, b) => b.updated - a.updated).slice(0, 12);
    const cmp = { edited: (a: Project, b: Project) => b.updated - a.updated, created: (a: Project, b: Project) => b.created - a.created, name: (a: Project, b: Project) => a.name.localeCompare(b.name) }[view.sortBy];
    return list.sort(cmp);
  };

  const card = (p: Project, idx: number, list: Project[]) => {
    const isSel = selected.has(p.id);
    return h('div', {
      class: `card ${isSel ? 'selected' : ''}`,
      onclick: (e: MouseEvent) => {
        if (!selecting) return open(p);
        if (e.shiftKey && lastClicked >= 0) { const [a, b] = [Math.min(lastClicked, idx), Math.max(lastClicked, idx)]; for (let i = a; i <= b; i++) selected.add(list[i].id); }
        else if (isSel) selected.delete(p.id); else selected.add(p.id);
        lastClicked = idx; render();
      },
    },
      selecting ? h('input', { type: 'checkbox', class: 'card-check', checked: isSel, 'aria-label': `Select ${p.name}`, onclick: (e: Event) => e.preventDefault() }) : '',
      h('div', { class: 'card-doc' }, h('span', null, p.engine === 'typst' ? 't' : 'TeX')),
      h('div', { class: 'card-body' },
        h('h3', { title: p.name }, p.name),
        h('div', { class: 'small muted' }, `Edited ${timeAgo(p.updated)}`),
        h('div', { class: 'card-tags' },
          p.group ? h('span', { class: 'tag group-tag' }, `▣ ${p.group}`) : '',
          h('span', { class: 'tag' }, p.engine),
          h('span', { class: 'tag' }, p.github ? `⎇ ${p.github.repo}` : 'local'))),
      selecting ? '' : h('button', { class: 'icon-btn more', title: 'More', onclick: (e: Event) => { e.stopPropagation(); cardMenu(e.currentTarget as HTMLElement, p); } }, '⋯'));
  };

  const cardMenu = (anchor: HTMLElement, p: Project) => menu(anchor, [
    { label: 'Open', onClick: () => open(p) },
    { label: 'Rename…', onClick: async () => { const n = await promptDialog('Rename', 'Name', p.name); if (n) { p.name = n; await store.saveProject(p); render(); } } },
    { label: 'Duplicate', onClick: async () => { const files = await store.filesAsRecord(p.id); await store.createProject(p.name + ' (copy)', files, { mainFile: p.mainFile, engine: p.engine, group: p.group, texPackages: p.texPackages }); refresh(); } },
    { label: 'Move to group…', onClick: async () => { const g = await askGroup(projects, p.group); if (g !== null) { p.group = g.trim() || undefined; await store.saveProject(p); render(); } } },
    { label: 'Save as template…', onClick: async () => { await saveAsTemplate(p); templates = await store.listUserTemplates(); render(); } },
    { label: 'Download .zip', onClick: () => zipProjects([p]) },
    { label: p.archived ? 'Unarchive' : 'Archive', onClick: async () => { p.archived = !p.archived; await store.saveProject(p); render(); } },
    '-',
    { label: 'Delete…', danger: true, onClick: async () => { if (await confirmDialog('Delete project', `Delete “${p.name}” and all its history from this browser? This cannot be undone.`, 'Delete', true)) { await store.deleteProject(p.id); refresh(); } } },
  ]);

  const bulkBar = (list: Project[]) => {
    const chosen = () => projects.filter((p) => selected.has(p.id));
    const n = selected.size;
    const act = (label: string, fn: () => unknown, cls = 'btn') => h('button', { class: cls, disabled: !n, onclick: fn }, label);
    return h('div', { class: 'bulk-bar' },
      h('b', null, n ? `${n} selected` : 'Select projects'),
      h('span', { class: 'small muted' }, 'click to tick · Shift-click for a range'),
      h('button', { class: 'link-btn', onclick: () => { const all = list.every((p) => selected.has(p.id)); list.forEach((p) => (all ? selected.delete(p.id) : selected.add(p.id))); render(); } }, list.length && list.every((p) => selected.has(p.id)) ? 'Select none' : 'Select all'),
      h('span', { class: 'grow' }),
      act('▣ Group…', async () => { const g = await askGroup(projects); if (g === null) return; for (const p of chosen()) { p.group = g.trim() || undefined; await store.saveProject(p); } toast(`Moved ${n} project(s)`, 'success'); render(); }),
      act(showArchived ? 'Unarchive' : 'Archive', async () => { for (const p of chosen()) { p.archived = !showArchived; await store.saveProject(p); } selected.clear(); render(); }),
      act('⤓ .zip', () => zipProjects(chosen())),
      act('Delete…', async () => {
        const list = chosen();
        if (!(await confirmDialog(`Delete ${list.length} project(s)`, `Delete ${list.slice(0, 5).map((p) => `“${p.name}”`).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''} and their history from this browser? This cannot be undone. (Tip: download a .zip first.)`, 'Delete', true))) return;
        for (const p of list) await store.deleteProject(p.id);
        toast(`Deleted ${list.length} project(s)`, 'success');
        selected.clear(); selecting = false; refresh();
      }, 'btn danger'),
      h('button', { class: 'btn primary', onclick: () => { selecting = false; selected.clear(); render(); } }, 'Done'));
  };

  const grouped = (list: Project[]) => {
    if (view.tab !== 'all' || view.groupBy === 'none') return h('div', { class: 'cards' }, ...list.map((p, i) => card(p, i, list)));
    const key = (p: Project) => view.groupBy === 'group' ? `${p.group ? '1' : '2'}|${p.group || 'Ungrouped'}` : view.groupBy === 'engine' ? `1|${p.engine}` : view.groupBy === 'source' ? `1|${sourceOf(p)}` : editedBucket(p.updated);
    const buckets = new Map<string, Project[]>();
    for (const p of list) { const k = key(p); buckets.set(k, [...(buckets.get(k) || []), p]); }
    // Keep the global index so Shift-click ranges follow what is on screen.
    const ordered = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b));
    const flat = ordered.flatMap(([, ps]) => ps);
    return h('div', null, ...ordered.map(([k, ps]) => h('div', { class: 'group-block' },
      h('h4', { class: 'group-head' }, k.split('|')[1], h('span', { class: 'muted small' }, ` ${ps.length}`)),
      h('div', { class: 'cards' }, ...ps.map((p) => card(p, flat.indexOf(p), flat))))));
  };

  const empty = (title: string, sub: string) => h('div', { class: 'empty-recent' }, h('b', null, title), h('span', { class: 'muted' }, sub));

  const savedTab = () => {
    if (!templates) return h('div', { class: 'muted' }, 'Loading…');
    const f = q.value.toLowerCase();
    const list = templates.filter((t) => t.name.toLowerCase().includes(f));
    if (!list.length) return empty(templates.length ? 'No matching templates' : 'No saved templates yet', 'Open a project’s ⋯ menu (or Export ▾ in the editor) and choose “Save as template…” to reuse its files and settings.');
    return h('div', { class: 'cards' }, ...list.map((t) => h('div', { class: 'card', title: 'Click to create a project from this template', onclick: () => createFromUserTemplate(t) },
      h('div', { class: 'card-doc saved' }, h('span', null, '★')),
      h('div', { class: 'card-body' },
        h('h3', { title: t.name }, t.name),
        h('div', { class: 'small muted' }, `Saved ${timeAgo(t.created)} · ${Object.keys(t.files).length} files`),
        h('div', { class: 'card-tags' }, h('span', { class: 'tag' }, t.engine), h('span', { class: 'tag' }, t.mainFile))),
      h('button', { class: 'icon-btn more', title: 'More', onclick: (e: Event) => { e.stopPropagation(); menu(e.currentTarget as HTMLElement, [
        { label: 'New project from it', onClick: () => createFromUserTemplate(t) },
        { label: 'Rename…', onClick: async () => { const n = await promptDialog('Rename template', 'Name', t.name); if (n) { t.name = n; await store.saveUserTemplate(t); render(); } } },
        { label: 'Download .zip', onClick: async () => { const { zipSync } = await import('fflate'); const e: Record<string, Uint8Array> = {}; for (const [k, c] of Object.entries(t.files)) e[k] = typeof c === 'string' ? new TextEncoder().encode(c) : c; download(`${safeName(t.name)}.zip`, zipSync(e) as BlobPart, 'application/zip'); } },
        '-',
        { label: 'Delete…', danger: true, onClick: async () => { if (await confirmDialog('Delete template', `Delete the saved template “${t.name}”? Projects made from it are not affected.`, 'Delete', true)) { await store.deleteUserTemplate(t.id); templates = templates!.filter((x) => x.id !== t.id); render(); } } },
      ]); } }, '⋯'))));
  };

  const storageTab = () => {
    const box = h('div', { class: 'storage-view' }, h('div', { class: 'muted' }, 'Measuring…'));
    (async () => {
      const est = await navigator.storage?.estimate?.().catch(() => null);
      const persisted = await navigator.storage?.persisted?.().catch(() => false);
      const pkgs = await store.listTexPackages();
      const sizes = new Map<string, number>();
      await Promise.all(projects.map(async (p) => sizes.set(p.id, await store.projectSize(p.id))));
      const tplBytes = (templates || []).reduce((a, t) => a + Object.values(t.files).reduce((s, c) => s + (typeof c === 'string' ? c.length : c.length), 0), 0);
      const total = [...sizes.values()].reduce((a, b) => a + b, 0);
      const row = (cells: (string | Node)[], onDelete?: () => void) => h('tr', null, ...cells.map((c) => h('td', null, c)), h('td', { class: 'right' }, onDelete ? h('button', { class: 'btn small-btn danger', onclick: onDelete }, 'Delete') : ''));
      box.replaceChildren(
        h('div', { class: 'storage-summary' },
          h('div', null, h('b', null, fmtBytes(est?.usage || 0)), h('span', { class: 'muted small' }, ` used by this site${est?.quota ? ` of ${fmtBytes(est.quota)} available` : ''} (includes the TeX Live download cache)`)),
          h('div', null, persisted ? h('span', { class: 'tag' }, '✓ Protected from automatic clean-up')
            : h('button', { class: 'btn', title: 'Asks the browser not to evict this site’s data when disk space runs low', onclick: async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'The browser will keep your projects even when space runs low' : 'The browser declined (it may grant this after you use the site more or bookmark it)', ok ? 'success' : 'info', 6000); render(); } }, '🔒 Keep my data'))),
        h('h4', null, `Projects — ${projects.length}, ${fmtBytes(total)}`),
        projects.length ? h('table', { class: 'storage-table' }, h('tbody', null, ...[...projects].sort((a, b) => (sizes.get(b.id) || 0) - (sizes.get(a.id) || 0)).map((p) =>
          row([h('a', { href: `#/project/${p.id}` }, p.name), p.group || '', p.archived ? 'archived' : '', fmtBytes(sizes.get(p.id) || 0), `edited ${timeAgo(p.updated)}`],
            async () => { if (await confirmDialog('Delete project', `Delete “${p.name}” and its history from this browser?`, 'Delete', true)) { await store.deleteProject(p.id); refresh(); } })))) : h('p', { class: 'muted' }, 'None.'),
        projects.some((p) => p.archived) ? h('button', { class: 'btn danger', style: 'margin-top:6px', onclick: async () => {
          const arch = projects.filter((p) => p.archived);
          if (await confirmDialog('Delete archived projects', `Delete all ${arch.length} archived project(s)?`, 'Delete', true)) { for (const p of arch) await store.deleteProject(p.id); refresh(); }
        } }, 'Delete all archived projects') : '',
        h('h4', null, `Saved templates — ${templates?.length || 0}, ${fmtBytes(tplBytes)}`),
        (templates || []).length ? h('table', { class: 'storage-table' }, h('tbody', null, ...templates!.map((t) =>
          row([t.name, t.engine, `${Object.keys(t.files).length} files`, `saved ${timeAgo(t.created)}`], async () => { if (await confirmDialog('Delete template', `Delete “${t.name}”?`, 'Delete', true)) { await store.deleteUserTemplate(t.id); templates = templates!.filter((x) => x.id !== t.id); render(); } })))) : h('p', { class: 'muted' }, 'None.'),
        h('h4', null, `Cached TeX packages — ${pkgs.length}, ${fmtBytes(pkgs.reduce((a, p) => a + p.bytes, 0))}`),
        h('p', { class: 'small muted' }, 'TeX Live packages missing from the in-browser bundle, shared by all projects that need them. A deleted package is downloaded again from your template library when a project needs it.'),
        pkgs.length ? h('table', { class: 'storage-table' }, h('tbody', null, ...pkgs.sort((a, b) => b.bytes - a.bytes).map((pk) => {
          const users = projects.filter((p) => p.texPackages?.includes(pk.name)).map((p) => p.name);
          return row([pk.name, `${pk.files} files`, fmtBytes(pk.bytes), users.length ? `used by ${users.slice(0, 3).join(', ')}${users.length > 3 ? '…' : ''}` : 'unused'], async () => { await store.deleteTexPackage(pk.name); render(); });
        }))) : h('p', { class: 'muted' }, 'None.'),
      );
    })();
    return box;
  };

  function render() {
    const tabs: [Tab, string][] = [['recent', 'Recent'], ['all', `All projects (${projects.filter((p) => !p.archived).length})`], ['saved', `Saved templates${templates ? ` (${templates.length})` : ''}`], ['storage', 'Storage']];
    const list = view.tab === 'recent' || view.tab === 'all' ? visible() : [];
    const tools: (Node | string)[] = [];
    if (view.tab === 'recent' || view.tab === 'all' || view.tab === 'saved') tools.push(q);
    if (view.tab === 'all') {
      tools.push(
        h('select', { class: 'input compact', title: 'Group by', onchange: (e: Event) => { view.groupBy = (e.target as HTMLSelectElement).value as GroupBy; saveView(); render(); } },
          ...([['none', 'No grouping'], ['group', 'Group by: my groups'], ['engine', 'Group by: engine'], ['source', 'Group by: source'], ['edited', 'Group by: last edited']] as const).map(([v, l]) => h('option', { value: v, selected: view.groupBy === v }, l))),
        h('select', { class: 'input compact', title: 'Sort', onchange: (e: Event) => { view.sortBy = (e.target as HTMLSelectElement).value as SortBy; saveView(); render(); } },
          ...([['edited', 'Last edited'], ['created', 'Newest'], ['name', 'Name A–Z']] as const).map(([v, l]) => h('option', { value: v, selected: view.sortBy === v }, l))));
    }
    if (view.tab === 'recent' || view.tab === 'all') {
      tools.push(h('label', { class: 'check-row small' }, h('input', { type: 'checkbox', checked: showArchived, onchange: (e: Event) => { showArchived = (e.target as HTMLInputElement).checked; selected.clear(); render(); } }), 'Archived'));
      if (!selecting && projects.length) tools.push(h('button', { class: 'btn', onclick: () => { selecting = true; lastClicked = -1; render(); } }, '☑ Select'));
    }
    let content: Node;
    if (view.tab === 'saved') content = savedTab();
    else if (view.tab === 'storage') content = storageTab();
    else content = list.length ? grouped(list) : empty(projects.length ? 'No matching projects' : 'No projects yet', projects.length ? 'Try another filter.' : 'Start with a blank document or pick one of the templates above.');
    const hadFocus = document.activeElement === q;
    root.replaceChildren(
      h('div', { class: 'section-head projects-head' },
        h('div', { class: 'seg-tabs', role: 'tablist' }, ...tabs.map(([k, l]) => h('button', { role: 'tab', class: view.tab === k ? 'active' : '', 'aria-selected': String(view.tab === k), onclick: () => { view.tab = k; selecting = false; selected.clear(); saveView(); render(); } }, l))),
        h('span', { class: 'grow' }), ...tools),
      selecting && (view.tab === 'recent' || view.tab === 'all') ? bulkBar(list) : '',
      content);
    if (hadFocus) { q.focus(); }
  }
  render();
  return root;
}

/** Small helper used by the New project dialog: the saved-template cards. */
export function savedTemplateCards(list: UserTemplate[], onPick: (t: UserTemplate) => void) {
  return h('div', { class: 'template-grid' }, ...list.map((t) => h('div', { class: 'template-card', title: `${t.name} — click to create`, onclick: () => onPick(t) },
    h('div', { class: 'thumb none' }), h('b', null, `★ ${t.name}`),
    h('div', { class: 'small muted' }, `${t.engine} · ${Object.keys(t.files).length} files · saved ${timeAgo(t.created)}`))));
}

/** Everything the user made, as one .zip: every project in its own folder, saved templates under _saved-templates/. */
export async function backupEverything() {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  const enc = (c: FileContent) => (typeof c === 'string' ? new TextEncoder().encode(c) : c);
  const used = new Set<string>();
  const dirFor = (name: string) => { let d = safeName(name) || 'untitled'; for (let i = 2; used.has(d); i++) d = `${safeName(name)}_${i}`; used.add(d); return d; };
  for (const p of await store.listProjects()) { const d = dirFor(p.name); for (const [path, c] of Object.entries(await store.filesAsRecord(p.id))) entries[`projects/${d}/${path}`] = enc(c); }
  for (const t of await store.listUserTemplates()) { const d = dirFor(t.name); for (const [path, c] of Object.entries(t.files)) entries[`_saved-templates/${d}/${path}`] = enc(c); }
  download(`over-the-leaf-backup-${new Date().toISOString().slice(0, 10)}.zip`, zipSync(entries) as BlobPart, 'application/zip');
  return Object.keys(entries).length;
}
