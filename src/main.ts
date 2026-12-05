import './styles.css';
import * as store from './store';
import { settings, isTextPath, type Project } from './store';
import { applyTheme, THEMES } from './themes';
import { App, leafLogo, githubMark } from './app';
import { installDialogs, githubLoginDialog, repoPicker, settingsDialog, restoreSnapshot } from './dialogs';
import { TEMPLATES, TEMPLATE_CATEGORIES, loadGallery, withAssets, templatePreview, type GalleryEntry } from './templates';
import * as gh from './github';
import { exposeApi, AgentBridge, type AgentApi } from './agent';
import { CollabSession } from './collab';
import { h, $, modal, toast, menu, confirmDialog, promptDialog, timeAgo } from './ui/dom';
import * as T from './texttools';
import { initEngine } from './compiler';

applyTheme(settings.get().theme);
settings.on((s, changed) => { if (changed.includes('theme')) applyTheme(s.theme); });

const app = new App();
installDialogs(app);
app.setHooks({ ...(app as unknown as { hooks: object }).hooks, dashboard: () => { location.hash = '#/'; } });

// ================= Dashboard =================
async function showDashboard() {
  await app.closeProject();
  document.title = 'Over-The-Leaf';
  const projects = await store.listProjects();
  const q = h('input', { class: 'input', placeholder: 'Search projects…', style: 'max-width:280px' });
  const grid = h('div', { class: 'cards' });
  let showArchived = false;
  const render = () => {
    const f = q.value.toLowerCase();
    const list = projects.filter((p) => !!p.archived === showArchived && p.name.toLowerCase().includes(f));
    grid.replaceChildren(...(list.length ? list.map(projectCard) : [h('p', { class: 'muted' }, projects.length ? 'No matching projects.' : 'No projects yet — create one to get started.')]));
  };
  const projectCard = (p: Project) => h('div', { class: 'card', onclick: () => (location.hash = `#/project/${p.id}`) },
    h('h3', { title: p.name }, p.name),
    h('div', { class: 'small muted' }, `Edited ${timeAgo(p.updated)} · ${p.engine}`),
    h('div', { class: 'small muted' }, p.github ? [githubMark(), ` ${p.github.owner}/${p.github.repo}`] : 'Local only'),
    h('button', { class: 'icon-btn more', onclick: (e: Event) => { e.stopPropagation(); cardMenu(e.currentTarget as HTMLElement, p); } }, '⋯'));
  const cardMenu = (anchor: HTMLElement, p: Project) => menu(anchor, [
    { label: 'Open', onClick: () => (location.hash = `#/project/${p.id}`) },
    { label: 'Rename…', onClick: async () => { const n = await promptDialog('Rename', 'Name', p.name); if (n) { p.name = n; await store.saveProject(p); render(); } } },
    { label: 'Duplicate', onClick: async () => { const files = await store.filesAsRecord(p.id); await store.createProject(p.name + ' (copy)', files, { mainFile: p.mainFile, engine: p.engine }); showDashboard(); } },
    { label: p.archived ? 'Unarchive' : 'Archive', onClick: async () => { p.archived = !p.archived; await store.saveProject(p); render(); } },
    '-',
    { label: 'Delete…', danger: true, onClick: async () => { if (await confirmDialog('Delete project', `Delete “${p.name}” and all its history from this browser? This cannot be undone.`, 'Delete', true)) { await store.deleteProject(p.id); showDashboard(); } } },
  ]);
  q.oninput = render;
  const user = settings.get().githubUser;
  $('#app').replaceChildren(
    h('div', { class: 'topbar' },
      h('span', { class: 'brand' }, leafLogo(), 'Over-The-Leaf'),
      h('span', { class: 'grow' }),
      h('button', { class: 'icon-btn', title: 'Theme', onclick: (e: Event) => menu(e.currentTarget as HTMLElement, THEMES.map((t) => ({ label: t.name, checked: settings.get().theme === t.id, onClick: () => settings.set({ theme: t.id }) }))) }, '🎨 Theme'),
      user ? h('button', { class: 'icon-btn', onclick: (e: Event) => menu(e.currentTarget as HTMLElement, [{ label: `Signed in as ${user}`, disabled: true, onClick: () => {} }, { label: 'Sign out of GitHub', onClick: () => { gh.signOut(); showDashboard(); } }]) }, githubMark(), ` ${user}`)
        : h('button', { class: 'btn', onclick: () => githubLoginDialog(() => showDashboard()) }, githubMark(), ' Sign in with GitHub'),
      h('button', { class: 'icon-btn', title: 'Settings', onclick: () => settingsDialog(null) }, '⚙')),
    h('div', { class: 'dashboard' }, h('div', { class: 'dash-inner' },
      h('div', { class: 'dash-hero' },
        h('h1', null, 'Your projects'),
        h('span', { class: 'grow' }),
        q,
        h('button', { class: 'btn primary', onclick: () => newProjectDialog() }, '＋ New project'),
        h('button', { class: 'btn', onclick: () => importZip() }, '⤒ Upload .zip'),
        h('button', { class: 'btn', onclick: () => newProjectDialog('gallery') }, '📚 Template gallery'),
        h('button', { class: 'btn', onclick: () => importFromGithub() }, githubMark(), ' Import my repo'),
        h('label', { class: 'check-row small' }, h('input', { type: 'checkbox', onchange: (e: Event) => { showArchived = (e.target as HTMLInputElement).checked; render(); } }), 'Archived')),
      grid,
      h('div', { class: 'features' },
        feature('🔒 Local-first', 'Projects live in your browser (IndexedDB). Nothing is uploaded unless you choose to.'),
        feature('⚙ TeX Live 2026 in WebAssembly', 'pdfLaTeX, XeLaTeX and LuaLaTeX with BibTeX, Biber and makeindex, compiled on your machine.'),
        feature('↔ SyncTeX', 'Double-click the PDF to jump to the source; “→ PDF” jumps from source to PDF.'),
        feature('👥 Live collaboration', 'Peer-to-peer and end-to-end encrypted, with cursors, chat and presence.'),
        feature('🐙 GitHub sync', 'Sign in with GitHub to import repos, push commits and pull changes.'),
        feature('🤖 Agent-drivable', 'MCP bridge for Claude Code and other local agents, plus folder sync and a window.overTheLeaf API.'),
        feature('🕘 History & review', 'Automatic and labelled versions with diffs; line comments with replies.'),
        feature('🎨 Themes', `${THEMES.length} themes; Vim/Emacs keybindings; dark PDF mode.`)),
    )),
  );
  render();
  // Start fetching the engine in the background so the first compile is quick.
  setTimeout(() => initEngine().catch(() => {}), 1500);
}

const feature = (title: string, text: string) => h('div', { class: 'feature' }, h('b', null, title), text);

function newProjectDialog(initialTab: 'templates' | 'gallery' | 'url' = 'templates') {
  let tab = initialTab;
  let chosen = 'Article';
  let cat = 'All';
  let gallery: GalleryEntry[] | null = null;
  let galleryError = '';
  const name = h('input', { class: 'input', value: 'Untitled project' });
  const search = h('input', { class: 'input', placeholder: 'Search templates…' });
  const status = h('div', { class: 'small muted', style: 'min-height:18px;margin-top:6px' });
  const body = h('div');
  const create = async (title: string, files: Record<string, string | Uint8Array>, opts: Partial<Project> = {}) => {
    const p = await store.createProject(title, files, opts);
    m.close();
    location.hash = `#/project/${p.id}`;
  };
  const importRepo = async (owner: string, repo: string, branch: string | undefined, opts: Partial<Project> = {}) => {
    try {
      status.textContent = `Fetching ${owner}/${repo}…`;
      const br = branch || (gh.isSignedIn() ? (await gh.getRepo(owner, repo)).default_branch : 'HEAD');
      const { files, sha } = await gh.fetchRepoFiles(owner, repo, br, (d, t) => (status.textContent = `Downloading ${d}/${t} files…`));
      const linked = gh.isSignedIn() && settings.get().githubUser === owner;
      await create(name.value && name.value !== 'Untitled project' ? name.value : repo, files, {
        ...opts, ...(linked ? { github: { owner, repo, branch: br, lastSha: sha } } : {}),
        ...(opts.mainFile && !(opts.mainFile in files) ? { mainFile: undefined } : {}),
      });
    } catch (e) { status.textContent = (e as Error).message; }
  };
  const render = () => {
    const f = search.value.toLowerCase();
    const tabs = h('div', { class: 'tabs' },
      ...([['templates', `Templates (${Object.keys(TEMPLATES).length})`], ['gallery', gallery ? `GitHub gallery (${gallery.length})` : 'GitHub gallery'], ['url', 'From GitHub URL']] as const).map(([k, l]) =>
        h('button', { class: tab === k ? 'active' : '', onclick: () => { tab = k; render(); } }, l)));
    let content: HTMLElement;
    if (tab === 'templates') {
      const list = Object.entries(TEMPLATES).filter(([k, t]) => (cat === 'All' || t.category === cat) && (k + t.description + t.category).toLowerCase().includes(f));
      content = h('div', null,
        h('div', { class: 'row', style: 'flex-wrap:wrap;margin-bottom:8px' }, ...['All', ...TEMPLATE_CATEGORIES].map((c) =>
          h('button', { class: `btn ${c === cat ? 'primary' : ''}`, style: 'padding:3px 10px;font-size:12px', onclick: () => { cat = c; render(); } }, c))),
        h('div', { class: 'template-grid' },
          ...list.map(([k, t]) => h('div', { class: `template-card ${k === chosen ? 'sel' : ''}`, title: `${k} — double-click to create`, onclick: () => { chosen = k; render(); }, ondblclick: () => createFromTemplate() },
            h('div', { class: 'thumb' }, h('img', { src: templatePreview(k), alt: `Preview of ${k}`, loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).parentElement!.classList.add('none')) })),
            h('b', null, k), h('div', { class: 'small muted' }, t.description),
            h('div', { class: 'small', style: 'margin-top:4px;color:var(--fg-2)' }, t.category, t.engine ? ` · ${t.engine}` : '', t.assets ? ' · includes class files' : '')))));
    } else if (tab === 'gallery') {
      if (!gallery) {
        if (!galleryError) loadGallery().then((g) => { gallery = g; render(); }).catch((e) => { galleryError = (e as Error).message; render(); });
        content = h('div', { class: 'muted', style: 'padding:12px' }, galleryError || 'Loading gallery…');
        body.replaceChildren(h('label', { class: 'field' }, h('span', null, 'Project name'), name), tabs, content, status);
        return;
      }
      const list = gallery.filter((g) => (g.title + g.repo + g.category).toLowerCase().includes(f));
      content = h('div', null,
        h('p', { class: 'small muted' }, 'Open-source templates maintained by their authors on GitHub. They are imported with their own license and README; check the license before reuse. Public repos import without signing in. Looking for more? Browse ',
          h('a', { href: 'https://voltlatex.com/templates/new/', target: '_blank', rel: 'noopener' }, 'VoltLaTeX'), ', ', h('a', { href: 'https://www.overleaf.com/latex/templates', target: '_blank', rel: 'noopener' }, 'Overleaf'), ' or ', h('a', { href: 'https://ctan.org/topic/class', target: '_blank', rel: 'noopener' }, 'CTAN'), ', then paste a GitHub link in “From GitHub URL”.'),
        h('div', { class: 'template-grid' }, ...list.map((g) => h('div', { class: 'template-card', title: `Import github.com/${g.repo}`, onclick: () => importRepo(g.repo.split('/')[0], g.repo.split('/')[1], undefined, { engine: g.engine || 'pdflatex', mainFile: g.main }) },
          h('div', { class: 'thumb wide' }, h('img', { src: `https://opengraph.githubassets.com/1/${g.repo}`, alt: g.repo, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e: Event) => ((e.target as HTMLElement).parentElement!.classList.add('none')) })),
          h('b', null, g.title), h('span', { class: 'tag' }, g.license),
          h('div', { class: 'small muted' }, `${g.category} · ${g.repo}${g.engine ? ' · ' + g.engine : ''}${g.note ? ' · ' + g.note : ''}`)))));
    } else {
      const url = h('input', { class: 'input', placeholder: 'https://github.com/owner/repo  or  owner/repo', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') go(); } });
      const go = () => { const r = gh.parseRepoUrl(url.value); if (!r) { status.textContent = 'Not a GitHub repository URL'; return; } importRepo(r.owner, r.repo, r.branch); };
      content = h('div', null,
        h('p', null, 'Use any public GitHub repository as a template — journal templates, university thesis classes, your group’s house style… (private repos need GitHub sign-in).'),
        h('div', { class: 'row' }, url, h('button', { class: 'btn primary', onclick: go }, 'Import')));
    }
    body.replaceChildren(h('label', { class: 'field' }, h('span', null, 'Project name'), name), tabs, tab !== 'url' ? h('div', { style: 'margin-bottom:8px' }, search) : '', content, status);
  };
  const createFromTemplate = async () => {
    const t = TEMPLATES[chosen];
    try {
      status.textContent = t.assets ? 'Copying class files…' : '';
      await create(name.value || chosen, await withAssets(t), { engine: t.engine || 'pdflatex', mainFile: 'main.tex' });
    } catch (e) { status.textContent = (e as Error).message; }
  };
  search.oninput = () => { const pos = search.selectionStart; render(); search.focus(); search.setSelectionRange(pos, pos); };
  render();
  const m = modal('New project', body, [
    { label: 'Cancel' },
    { label: 'Create from template', primary: true, onClick: async () => { if (tab !== 'templates') return false; await createFromTemplate(); return false; } },
  ], { wide: true });
}

function importZip() {
  const input = h('input', { type: 'file', accept: '.zip', onchange: async () => {
    const f = input.files?.[0];
    if (!f) return;
    const { unzipSync } = await import('fflate');
    const entries = unzipSync(new Uint8Array(await f.arrayBuffer()));
    const names = Object.keys(entries).filter((n) => !n.endsWith('/') && !n.startsWith('__MACOSX') && !n.includes('/.git/'));
    const first = names[0]?.split('/') || [];
    let prefix = '';
    if (first.length > 1 && names.every((n) => n.startsWith(first[0] + '/'))) prefix = first[0] + '/';
    const files: Record<string, string | Uint8Array> = {};
    for (const n of names) { const p = n.slice(prefix.length); files[p] = isTextPath(p) ? new TextDecoder().decode(entries[n]) : entries[n]; }
    const p = await store.createProject(f.name.replace(/\.zip$/i, ''), files);
    location.hash = `#/project/${p.id}`;
  } });
  input.click();
}

function importFromGithub() {
  if (!gh.isSignedIn()) return githubLoginDialog(() => importFromGithub());
  const status = h('div', { class: 'small muted', style: 'margin-top:8px' });
  const m = modal('Import from GitHub', h('div', null, repoPicker(async (r) => {
    try {
      status.textContent = `Fetching ${r.full_name}…`;
      const { files, sha } = await gh.fetchRepoFiles(r.owner.login, r.name, r.default_branch, (d, t) => (status.textContent = `Downloading ${d}/${t}`));
      const p = await store.createProject(r.name, files, { github: { owner: r.owner.login, repo: r.name, branch: r.default_branch, lastSha: sha } });
      m.close();
      location.hash = `#/project/${p.id}`;
    } catch (e) { status.textContent = (e as Error).message; }
  }), status), [{ label: 'Cancel' }], { wide: true });
}

// ================= Join a live session =================
async function joinSession(room: string, password: string) {
  const existing = (await store.listProjects()).find((p) => p.collabRoom === `${room}#${password}`);
  const status = h('p', null, 'Connecting to peers…');
  const m = modal('Joining live session', h('div', null, status, h('div', { class: 'spinner' })), [{ label: 'Cancel', onClick: () => { probe.destroy(); location.hash = '#/'; } }]);
  // Connect a probe session to fetch the shared project, then open it as a local project bound to the room.
  const probe = new CollabSession(room, password);
  const started = Date.now();
  const timer = setInterval(async () => {
    if (probe.texts.size > 0) {
      clearInterval(timer);
      const files = probe.snapshotFiles();
      const meta = probe.meta.toJSON() as { mainFile?: string; engine?: store.Engine; name?: string };
      probe.destroy();
      let pid: string;
      if (existing) { await store.replaceAllFiles(existing.id, files); pid = existing.id; }
      else pid = (await store.createProject(`${meta.name || 'Shared project'} (shared)`, files, { mainFile: meta.mainFile, engine: meta.engine || 'pdflatex', collabRoom: `${room}#${password}` })).id;
      m.close();
      location.hash = `#/project/${pid}`;
      pendingJoin = { room, password };
    } else if (Date.now() - started > 30000) {
      status.textContent = 'No peers found yet. Make sure the host still has the project open and that you both use the same signaling server (Settings → Share).';
    }
  }, 500);
}
let pendingJoin: { room: string; password: string } | null = null;

// ================= Routing =================
async function route() {
  const hash = location.hash || '#/';
  const proj = /^#\/project\/([^/]+)/.exec(hash);
  const join = /^#\/join\/([^/]+)\/([^/]+)/.exec(hash);
  if (proj) {
    if (app.project?.id === proj[1]) return;
    await app.openProject(proj[1]);
    if (pendingJoin) { const j = pendingJoin; pendingJoin = null; app.startCollab(j.room, j.password, false); toast('Joined live session', 'success'); }
  } else if (join) joinSession(decodeURIComponent(join[1]), decodeURIComponent(join[2]));
  else showDashboard();
}
window.addEventListener('hashchange', route);

// ================= Keyboard shortcuts =================
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!app.project) return;
  if (mod && (e.key === 's' || e.key === 'Enter')) { e.preventDefault(); app.compile(); }
  else if (mod && e.altKey && e.key === 'ArrowRight') { e.preventDefault(); app.syncToPdf(); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); app.toggleDrawer('comments'); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); app.toggleDrawer('history'); }
});
window.addEventListener('beforeunload', () => { (app as unknown as { flushSaves: { flush(): void } }).flushSaves?.flush(); });

// ================= Agent API =================
async function target(projectId?: string) {
  if (!projectId || projectId === app.project?.id) {
    if (!app.project) throw new Error('No project is open. Call open_project first (list_projects shows ids).');
    return { live: true as const, project: app.project };
  }
  const p = await store.getProject(projectId);
  if (!p) throw new Error(`No project with id ${projectId}`);
  return { live: false as const, project: p };
}
async function filesOf(projectId?: string) {
  const t = await target(projectId);
  return { ...t, files: t.live ? app.fileRecord() : await store.filesAsRecord(t.project.id) };
}
async function writeTo(projectId: string | undefined, path: string, content: string | Uint8Array) {
  const t = await target(projectId);
  if (t.live) app.setFile(path, content, 'agent'); else await store.putFile(t.project.id, path, content);
}
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const cleanPath = (p: string) => p.replace(/^\/+/, '').replace(/\\/g, '/');

const api: AgentApi = {
  async listProjects() {
    return (await store.listProjects()).map((p) => ({ id: p.id, name: p.name, mainFile: p.mainFile, engine: p.engine, updated: new Date(p.updated).toISOString(), open: p.id === app.project?.id, github: p.github ? `${p.github.owner}/${p.github.repo}` : null }));
  },
  async createProject({ name, template, files }) {
    const t = template ? TEMPLATES[template] : undefined;
    if (template && !t) throw new Error(`Unknown template. Available: ${Object.keys(TEMPLATES).join(', ')}`);
    const p = await store.createProject(name, files || (t ? await withAssets(t) : TEMPLATES['Blank document'].files), { engine: t?.engine || 'pdflatex', ...(t ? { mainFile: 'main.tex' } : {}) });
    return { id: p.id, name: p.name, mainFile: p.mainFile };
  },
  async openProject({ projectId }) {
    location.hash = `#/project/${projectId}`;
    await app.openProject(projectId);
    return { opened: app.project?.name };
  },
  async currentProject() {
    if (!app.project) return { open: false };
    return { open: true, id: app.project.id, name: app.project.name, mainFile: app.project.mainFile, engine: app.project.engine, currentFile: app.current, files: [...app.files.keys()] };
  },
  async listFiles({ projectId }) {
    const { files } = await filesOf(projectId);
    return Object.entries(files).map(([path, c]) => ({ path, type: typeof c === 'string' ? 'text' : 'binary', bytes: typeof c === 'string' ? new TextEncoder().encode(c).length : c.byteLength }));
  },
  async readFile({ path, projectId }) {
    const { files } = await filesOf(projectId);
    const c = files[cleanPath(path)];
    if (c === undefined) throw new Error(`File not found: ${path}`);
    return typeof c === 'string' ? { path, encoding: 'utf-8', content: c } : { path, encoding: 'base64', content: b64(c) };
  },
  async writeFile({ path, content, encoding, projectId }) {
    const p = cleanPath(path);
    await writeTo(projectId, p, encoding === 'base64' ? unb64(content) : content);
    return { written: p };
  },
  async editFile({ path, oldText, newText, projectId }) {
    const p = cleanPath(path);
    const { files } = await filesOf(projectId);
    const c = files[p];
    if (typeof c !== 'string') throw new Error(`Not a text file: ${path}`);
    const i = c.indexOf(oldText);
    if (i < 0) throw new Error('oldText not found');
    if (c.indexOf(oldText, i + 1) >= 0) throw new Error('oldText occurs more than once; include more context');
    await writeTo(projectId, p, c.slice(0, i) + newText + c.slice(i + oldText.length));
    return { edited: p, line: c.slice(0, i).split('\n').length };
  },
  async deleteFile({ path, projectId }) {
    const t = await target(projectId);
    if (t.live) await app.removeFile(cleanPath(path), 'agent'); else await store.deleteFile(t.project.id, cleanPath(path));
    return { deleted: path };
  },
  async renameFile({ from, to, projectId }) {
    const t = await target(projectId);
    if (t.live) await app.renamePath(cleanPath(from), cleanPath(to)); else await store.renameFile(t.project.id, cleanPath(from), cleanPath(to));
    return { renamed: `${from} → ${to}` };
  },
  async setMainFile({ path, projectId }) {
    const t = await target(projectId);
    if (t.live) { await app.updateProject({ mainFile: cleanPath(path) }); app.renderTree(); } else { t.project.mainFile = cleanPath(path); await store.saveProject(t.project); }
    return { mainFile: path };
  },
  async setEngine({ engine, projectId }) {
    const t = await target(projectId);
    if (t.live) await app.updateProject({ engine }); else { t.project.engine = engine; await store.saveProject(t.project); }
    return { engine };
  },
  async compile({ projectId }) {
    if (projectId && projectId !== app.project?.id) await api.openProject({ projectId });
    if (!app.project) throw new Error('No project open');
    while (app.compiling) await new Promise((r) => setTimeout(r, 200));
    await app.compile();
    const out = app.lastCompile!;
    return {
      success: out.success, durationMs: Math.round(out.durationMs), pages: app.pdf.pageCount,
      errors: out.diagnostics.filter((d) => d.severity === 'error'),
      warnings: out.diagnostics.filter((d) => d.severity === 'warning').slice(0, 50),
      badBoxes: out.diagnostics.filter((d) => d.severity === 'info').length,
    };
  },
  async getDiagnostics() { return app.lastCompile ? { success: app.lastCompile.success, diagnostics: app.lastCompile.diagnostics } : { error: 'No compile yet' }; },
  async getLog({ tail }) { const l = app.lastCompile?.log || ''; return l.split('\n').slice(-(tail || 200)).join('\n'); },
  async getPdf() { const pdf = app.lastCompile?.pdf; if (!pdf) throw new Error('No PDF yet; compile first'); return { pages: app.pdf.pageCount, bytes: pdf.byteLength, base64: b64(pdf) }; },
  async searchProject({ query, regex, projectId }) {
    const { files } = await filesOf(projectId);
    const re = regex ? new RegExp(query, 'g') : null;
    const hits: { path: string; line: number; text: string }[] = [];
    for (const [p, c] of Object.entries(files)) {
      if (typeof c !== 'string') continue;
      c.split('\n').forEach((l, i) => { if (re ? (re.lastIndex = 0, re.test(l)) : l.includes(query)) hits.push({ path: p, line: i + 1, text: l.slice(0, 300) }); });
      if (hits.length > 500) break;
    }
    return hits;
  },
  async saveVersion({ label, projectId }) { const t = await target(projectId); const s = await store.takeSnapshot(t.project.id, label); return { id: s?.id, label }; },
  async listVersions({ projectId }) { const t = await target(projectId); return (await store.listSnapshots(t.project.id)).map((s) => ({ id: s.id, time: new Date(s.time).toISOString(), label: s.label, auto: s.auto, files: Object.keys(s.files).length })); },
  async restoreVersion({ versionId, projectId }) {
    const t = await target(projectId);
    const s = (await store.listSnapshots(t.project.id)).find((x) => x.id === versionId);
    if (!s) throw new Error('No such version');
    if (t.live) await restoreSnapshot(app, s); else { await store.takeSnapshot(t.project.id, 'Before restore'); await store.replaceAllFiles(t.project.id, s.files); }
    return { restored: versionId };
  },
  async listComments({ projectId }) { const { files } = await filesOf(projectId); return T.parseComments(files[T.COMMENTS_PATH]); },
  async addComment({ path, line, text, projectId }) {
    const t = await target(projectId);
    if (!t.live) throw new Error('Open the project first to comment');
    return app.addComment(cleanPath(path), line, text, 'Agent');
  },
  async openFile({ path, line }) { if (!app.project) throw new Error('No project open'); app.openFile(cleanPath(path), line); return { opened: path }; },
  async getSelection() { return { file: app.current, line: app.current ? app.editor.cursorLine() : null, selection: app.current ? app.editor.selectionText() : '' }; },
};
exposeApi(api);
const bridge = new AgentBridge(api);
bridge.onStatus = (s, d) => { app.setBridgeStatus(s, d); if (s === 'error' && d) toast(`Agent bridge: ${d}`, 'error'); };
bridge.onActivity = (m) => app.setStatus(`🤖 Agent: ${m}`);
void bridge;

route();
