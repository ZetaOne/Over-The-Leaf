import './styles.css';
import * as store from './store';
import { settings, isTextPath, safePath, isJunkPath, type Project } from './store';
import { applyTheme, THEMES } from './themes';
import { App, leafLogo, githubMark } from './app';
import { installDialogs, githubLoginDialog, repoPicker, settingsDialog, restoreSnapshot } from './dialogs';
import { TEMPLATES, TEMPLATE_CATEGORIES, loadGallery, withAssets, templatePreview, type GalleryEntry } from './templates';
import { projectsSection, savedTemplateCards, createFromUserTemplate } from './projects-view';
import { loadLibrary, libraryThumb, fetchLibraryTemplate, type LibraryTemplate } from './library';
import { loadUniverse, fetchUniverseTemplate, universeThumb, universePage, type UniverseTemplate } from './universe';
import * as gh from './github';
import { exposeApi, AgentBridge, type AgentApi } from './agent';
import { CollabSession } from './collab';
import { h, $, modal, toast, menu, confirmDialog, promptDialog, timeAgo, progressOverlay } from './ui/dom';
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
  const user = settings.get().githubUser;
  const hour = new Date().getHours();
  const greeting = `${hour < 5 ? 'Working late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}${user ? `, ${user}` : ''}.`;
  const blank = async () => { const p = await store.createProject('Untitled project', { ...TEMPLATES['Blank document'].files }); location.hash = `#/project/${p.id}`; };
  const action = (icon: string, title: string, sub: string, onclick: () => void) =>
    h('button', { class: 'action-tile', onclick }, h('span', { class: 'action-icon' }, icon), h('span', null, h('b', null, title), h('small', null, sub)));
  const FEATURED = ['Article', 'Typst — article', 'PLOS-style research article', 'eLife-style research article', 'IEEE conference paper', 'Nature-style article (Nature, Nature Neuroscience)', 'Thesis / dissertation', 'Beamer — Metropolis theme', 'CV — moderncv'].filter((k) => TEMPLATES[k]);
  const featured = h('div', { class: 'tpl-strip' }, ...FEATURED.map((k) =>
    h('button', { class: 'tpl-mini', title: `New project from “${k}”`, onclick: () => createFromBuiltin(k) },
      h('div', { class: 'tpl-mini-page' }, h('img', { src: templatePreview(k), alt: '', loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).style.visibility = 'hidden'),
        onload: (e: Event) => { const i = e.target as HTMLImageElement; if (i.naturalWidth > i.naturalHeight) i.classList.add('landscape'); } })),
      h('span', null, k.replace(/ \(.*\)$/, '')))),
    h('button', { class: 'tpl-mini more', onclick: () => newProjectDialog('templates') }, h('div', { class: 'tpl-mini-page' }, h('span', null, `${Object.keys(TEMPLATES).length}+`)), h('span', null, 'Browse all →')));
  $('#app').replaceChildren(
    h('div', { class: 'topbar dash-top' },
      h('span', { class: 'brand' }, leafLogo(), 'Over-The-Leaf'),
      h('span', { class: 'grow' }),
      h('button', { class: 'cmdk-pill', onclick: () => commandPalette(projects) }, h('span', null, '⌕  Search projects, templates, actions…'), h('kbd', null, navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')),
      h('span', { class: 'grow' }),
      h('button', { class: 'icon-btn', title: 'Theme', onclick: (e: Event) => menu(e.currentTarget as HTMLElement, THEMES.map((t) => ({ label: t.name, checked: settings.get().theme === t.id, onClick: () => settings.set({ theme: t.id }) }))) }, '🎨'),
      h('button', { class: 'icon-btn', title: 'Settings', onclick: () => settingsDialog(null) }, '⚙'),
      user ? h('button', { class: 'icon-btn user-chip', onclick: (e: Event) => menu(e.currentTarget as HTMLElement, [{ label: `Signed in as ${user}`, disabled: true, onClick: () => {} }, { label: 'Sign out of GitHub', onClick: () => { gh.signOut(); showDashboard(); } }]) }, githubMark(), ` ${user}`)
        : h('button', { class: 'btn', onclick: () => githubLoginDialog(() => showDashboard()) }, githubMark(), ' Sign in')),
    h('div', { class: 'dashboard' }, h('div', { class: 'dash-inner' },
      h('section', { class: 'dash-hero' },
        h('div', { class: 'hero-text' },
          h('h1', null, greeting),
          h('p', null, 'Write LaTeX or Typst that compiles right here in your browser. Your files never leave this computer.')),
        h('div', { class: 'action-row' },
          action('＋', 'Blank document', 'Start from nothing', blank),
          action('▤', 'From a template', `${Object.keys(TEMPLATES).length} papers, theses, slides, CVs`, () => newProjectDialog('templates')),
          action('⎇', 'From GitHub', 'Import a repo or URL', () => importFromGithub()),
          action('⤒', 'Upload .zip', 'Open an existing project', () => importZip()))),
      h('div', { class: 'section-head' }, h('h2', null, 'Start from a template'), h('span', { class: 'grow' }),
        settings.get().libraryRepo.trim() ? h('button', { class: 'link-btn', onclick: () => newProjectDialog('library') }, 'My library →') : '',
        h('button', { class: 'link-btn', onclick: () => newProjectDialog('universe') }, 'Typst Universe →'),
        h('button', { class: 'link-btn', onclick: () => newProjectDialog('gallery') }, 'GitHub gallery →')),
      featured,
      projectsSection(projects, () => showDashboard()),
      h('div', { class: 'feature-pills' },
        ...[['🔒', 'Local-first', 'Projects live in this browser. Nothing is uploaded unless you choose to.'],
          ['𝘵', 'Typst built in', 'Official Typst compiler in WebAssembly: live preview, Universe templates, LaTeX→Typst conversion.'],
          ['⚙', 'TeX Live 2026 in WebAssembly', 'pdfLaTeX, XeLaTeX and LuaLaTeX with BibTeX, Biber and makeindex.'],
          ['↔', 'SyncTeX', 'Double-click the PDF to jump to the source.'],
          ['👥', 'Live collaboration', 'Peer-to-peer and end-to-end encrypted.'],
          ['🐙', 'GitHub sync', 'Push commits and pull changes.'],
          ['🤖', 'Agent-drivable', 'MCP bridge for Claude Code and local agents.'],
          ['🕘', 'History & review', 'Versions with diffs; line comments.'],
          ['🎨', `${THEMES.length} themes`, 'Vim/Emacs keys; dark PDF mode.']].map(([i, t, d]) => h('span', { class: 'pill', title: d }, `${i} ${t}`))),
      h('p', { class: 'dash-credits' }, 'Over-The-Leaf · by JKG and Claude · ', h('a', { href: 'https://github.com/ZetaOne/Over-The-Leaf', target: '_blank', rel: 'noopener' }, 'source (AGPL-3.0)')),
    )),
  );
  // Start fetching the engine in the background so the first compile is quick.
  setTimeout(() => initEngine().catch(() => {}), 1500);
}

/** ⌘K / Ctrl+K palette: jump to a project, start from a template, or run an action. */
function commandPalette(projects: Project[]) {
  type Item = { kind: string; label: string; run: () => void };
  const items: Item[] = [
    ...projects.filter((p) => !p.archived).map((p) => ({ kind: 'Project', label: p.name, run: () => (location.hash = `#/project/${p.id}`) })),
    { kind: 'Action', label: 'New blank document', run: async () => { const p = await store.createProject('Untitled project', { ...TEMPLATES['Blank document'].files }); location.hash = `#/project/${p.id}`; } },
    { kind: 'Action', label: 'Import from GitHub', run: () => importFromGithub() },
    { kind: 'Action', label: 'Upload .zip', run: () => importZip() },
    { kind: 'Action', label: 'Settings', run: () => settingsDialog(null) },
    ...Object.keys(TEMPLATES).map((k) => ({ kind: 'Template', label: k, run: () => newProjectDialog('templates', k) })),
  ];
  const input = h('input', { class: 'cmdk-input', placeholder: 'Type to search…' });
  const list = h('div', { class: 'cmdk-list' });
  let sel = 0, shown: Item[] = [];
  const overlay = h('div', { class: 'modal-overlay', onclick: (e: Event) => { if (e.target === overlay) close(); } }, h('div', { class: 'cmdk' }, input, list));
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); };
  const draw = () => {
    const f = input.value.toLowerCase().trim();
    shown = items.filter((i) => !f || i.label.toLowerCase().includes(f)).slice(0, 40);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.replaceChildren(...shown.map((i, n) => h('button', { class: `cmdk-item ${n === sel ? 'sel' : ''}`, onclick: () => { close(); i.run(); } }, h('span', null, i.label), h('small', null, i.kind))));
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); draw(); }
    else if (e.key === 'Enter' && shown[sel]) { e.preventDefault(); const i = shown[sel]; close(); i.run(); }
  };
  input.oninput = () => { sel = 0; draw(); };
  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  draw();
  input.focus();
}

/** One click on a built-in template (start page): create the project right away. */
async function createFromBuiltin(k: string) {
  const t = TEMPLATES[k];
  const pr = t.assets ? progressOverlay(`Creating “${k}”`) : null;
  try {
    const files = await withAssets(t, (d, n) => pr?.set('Copying the class and style files…', d, n));
    const p = await store.createProject(k.replace(/ \(.*\)$/, ''), files, { engine: t.engine || 'pdflatex', mainFile: t.main || 'main.tex' });
    pr?.close();
    location.hash = `#/project/${p.id}`;
  } catch (e) { if (pr) pr.fail((e as Error).message); else toast((e as Error).message, 'error'); }
}

function newProjectDialog(initialTab: 'templates' | 'saved' | 'library' | 'universe' | 'gallery' | 'url' = 'templates', preselect?: string) {
  let tab = initialTab;
  let chosen = preselect && TEMPLATES[preselect] ? preselect : 'Article';
  let cat = 'All';
  let gallery: GalleryEntry[] | null = null;
  let universe: UniverseTemplate[] | null = null;
  let universeError = '';
  let ucat = 'paper';
  let galleryError = '';
  let saved: store.UserTemplate[] = [];
  store.listUserTemplates().then((t) => { saved = t; if (t.length || tab === 'saved') render(); });
  let library: LibraryTemplate[] | null = null;
  let libraryError = '';
  let lcat = 'All';
  let showBroken = false;
  const libRepo = settings.get().libraryRepo.trim();
  const name = h('input', { class: 'input', value: 'Untitled project' });
  const search = h('input', { class: 'input', placeholder: 'Search templates…' });
  const status = h('div', { class: 'small muted', style: 'min-height:18px;margin-top:6px' });
  const body = h('div');
  const create = async (title: string, files: Record<string, string | Uint8Array>, opts: Partial<Project> = {}) => {
    const p = await store.createProject(title, files, opts);
    m.close();
    location.hash = `#/project/${p.id}`;
  };
  const busy = (title: string) => progressOverlay(title, m.el.querySelector('.modal') as HTMLElement);
  const importRepo = async (owner: string, repo: string, branch: string | undefined, opts: Partial<Project> = {}) => {
    const pr = busy(`Importing ${owner}/${repo}`);
    try {
      pr.set('Reading the repository…');
      const br = branch || (gh.isSignedIn() ? (await gh.getRepo(owner, repo)).default_branch : 'HEAD');
      const { files, sha } = await gh.fetchRepoFiles(owner, repo, br, (d, t, b) => pr.set('Downloading files…', d, t, b));
      pr.set('Creating the project…');
      const linked = gh.isSignedIn() && settings.get().githubUser === owner;
      await create(name.value && name.value !== 'Untitled project' ? name.value : repo, files, {
        ...opts, ...(linked ? { github: { owner, repo, branch: br, lastSha: sha, paths: Object.keys(files) } } : {}),
        ...(opts.mainFile && !(opts.mainFile in files) ? { mainFile: undefined } : {}),
      });
    } catch (e) { pr.fail((e as Error).message); }
  };
  const render = () => {
    const f = search.value.toLowerCase();
    const tabs = h('div', { class: 'tabs' },
      ...([['templates', `Templates (${Object.keys(TEMPLATES).length})`], ...(saved.length ? [['saved', `Saved (${saved.length})`]] as const : []), ...(libRepo ? [['library', library ? `My library (${library.filter((t) => t.compiles !== false).length})` : 'My library']] as const : []), ['universe', universe ? `Typst Universe (${universe.length})` : 'Typst Universe'], ['gallery', gallery ? `GitHub gallery (${gallery.length})` : 'GitHub gallery'], ['url', 'From GitHub URL']] as const).map(([k, l]) =>
        h('button', { class: tab === k ? 'active' : '', onclick: () => { tab = k; render(); } }, l)));
    let content: HTMLElement;
    if (tab === 'templates') {
      const list = Object.entries(TEMPLATES).filter(([k, t]) => (cat === 'All' || t.category === cat) && (k + t.description + t.category).toLowerCase().includes(f));
      content = h('div', null,
        h('div', { class: 'row', style: 'flex-wrap:wrap;margin-bottom:8px' }, ...['All', ...TEMPLATE_CATEGORIES].map((c) =>
          h('button', { class: `btn ${c === cat ? 'primary' : ''}`, style: 'padding:3px 10px;font-size:12px', onclick: () => { cat = c; render(); } }, c))),
        h('div', { class: 'template-grid' },
          ...list.map(([k, t]) => h('div', { class: `template-card ${k === chosen ? 'sel' : ''}`, title: `${k} — click to create`, onclick: () => { chosen = k; createFromTemplate(); }, },
            h('div', { class: 'thumb' }, h('img', { src: templatePreview(k), alt: `Preview of ${k}`, loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).parentElement!.classList.add('none')) })),
            h('b', null, k), h('div', { class: 'small muted' }, t.description),
            h('div', { class: 'small', style: 'margin-top:4px;color:var(--fg-2)' }, t.category, t.engine ? ` · ${t.engine}` : '', t.assets ? ' · includes class files' : '')))));
    } else if (tab === 'saved') {
      const list = saved.filter((t) => t.name.toLowerCase().includes(f));
      content = list.length ? h('div', null, h('p', { class: 'small muted' }, 'Templates you saved from your own projects (⋯ → Save as template). Click to create.'),
        savedTemplateCards(list, async (t) => { m.close(); await createFromUserTemplate(t, name.value && name.value !== 'Untitled project' ? name.value : undefined); }))
        : h('p', { class: 'muted' }, 'No saved templates yet. In a project, use Export ▾ → Save as template…');
    } else if (tab === 'library') {
      if (!library) {
        if (!libraryError) loadLibrary(libRepo).then((l) => { library = l; render(); }).catch((e) => { libraryError = (e as Error).message; render(); });
        content = h('div', { class: 'muted', style: 'padding:12px' }, libraryError ? `Could not load ${libRepo}: ${libraryError}` : `Loading ${libRepo}…`);
        body.replaceChildren(h('label', { class: 'field' }, h('span', null, 'Project name'), name), tabs, h('div', { style: 'margin-bottom:8px' }, search), content, status);
        return;
      }
      const usable = library.filter((t) => showBroken || t.compiles !== false);
      const cats = ['All', ...[...new Set(usable.map((t) => t.category))].sort()];
      const list = usable.filter((t) => (lcat === 'All' || t.category === lcat) && (t.title + t.id + t.category + (t.origin || '')).toLowerCase().includes(f));
      const broken = library.length - library.filter((t) => t.compiles !== false).length;
      // Previews come from the (possibly private) repo with the token, so load them as cards scroll into view.
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        const img = e.target as HTMLImageElement, t = library!.find((x) => x.id === img.dataset.id)!;
        libraryThumb(libRepo, t).then((u) => (img.src = u)).catch(() => img.parentElement!.classList.add('none'));
      }), { rootMargin: '200px' });
      content = h('div', null,
        h('p', { class: 'small muted' }, 'Your template collection from ', h('a', { href: `https://github.com/${libRepo}`, target: '_blank', rel: 'noopener' }, libRepo), '. Each template keeps its own licence (shown on the card). Click to create.',
          broken ? [' ', h('label', { style: 'white-space:nowrap' }, h('input', { type: 'checkbox', checked: showBroken, onchange: () => { showBroken = !showBroken; lcat = 'All'; render(); } }), ` show ${broken} that don't compile in the browser yet`)] : ''),
        h('div', { class: 'row', style: 'flex-wrap:wrap;margin-bottom:8px' }, ...cats.map((c) =>
          h('button', { class: `btn ${c === lcat ? 'primary' : ''}`, style: 'padding:3px 10px;font-size:12px', onclick: () => { lcat = c; render(); } },
            `${c} (${c === 'All' ? usable.length : usable.filter((t) => t.category === c).length})`))),
        h('div', { class: 'template-grid' }, ...list.map((t) => {
          const img = h('img', { alt: `Preview of ${t.title}`, 'data-id': t.id }) as HTMLImageElement;
          if (t.preview) io.observe(img);
          return h('div', { class: 'template-card', title: `${t.title} — click to create`, onclick: () => createFromLibrary(t) },
            h('div', { class: `thumb ${t.preview ? '' : 'none'}` }, img),
            h('b', null, t.title), t.compiles === false ? h('span', { class: 'tag' }, 'needs work') : '',
            h('div', { class: 'small muted' }, `${t.category} · ${t.engine}`),
            h('div', { class: 'small', style: 'margin-top:4px;color:var(--fg-2)' }, t.license, t.source ? [' · ', h('a', { href: t.source, target: '_blank', rel: 'noopener', onclick: (e: Event) => e.stopPropagation() }, 'source')] : ''));
        })));
    } else if (tab === 'universe') {
      if (!universe) {
        if (!universeError) loadUniverse().then((u) => { universe = u; render(); }).catch((e) => { universeError = (e as Error).message; render(); });
        content = h('div', { class: 'muted', style: 'padding:12px' }, universeError || 'Loading the Typst Universe index…');
        body.replaceChildren(h('label', { class: 'field' }, h('span', null, 'Project name'), name), tabs, content, status);
        return;
      }
      const cats = ['all', 'paper', 'thesis', 'report', 'presentation', 'cv', 'book', 'poster', 'office', 'layout'];
      const list = universe.filter((u) => (ucat === 'all' || u.categories.includes(ucat)) && (u.name + u.description + u.keywords.join(' ') + u.disciplines.join(' ')).toLowerCase().includes(f));
      content = h('div', null,
        h('p', { class: 'small muted' }, 'Community Typst templates from ', h('a', { href: 'https://typst.app/universe', target: '_blank', rel: 'noopener' }, 'Typst Universe'), ', each under its own licence. The template is downloaded only when you pick it; its packages are fetched on first compile. Click to create.'),
        h('div', { class: 'row', style: 'flex-wrap:wrap;margin-bottom:8px' }, ...cats.map((c) =>
          h('button', { class: `btn ${c === ucat ? 'primary' : ''}`, style: 'padding:3px 10px;font-size:12px', onclick: () => { ucat = c; render(); } },
            `${c[0].toUpperCase()}${c.slice(1)} (${c === 'all' ? universe!.length : universe!.filter((u) => u.categories.includes(c)).length})`))),
        h('div', { class: 'template-grid' }, ...list.slice(0, 300).map((u) => h('div', { class: 'template-card', title: `${u.name} ${u.version} — click to create`, onclick: () => createFromUniverse(u) },
          h('div', { class: 'thumb' }, h('img', { src: universeThumb(u), alt: `Preview of ${u.name}`, loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).parentElement!.classList.add('none')) })),
          h('b', null, u.name), h('div', { class: 'small muted' }, u.description),
          h('div', { class: 'small', style: 'margin-top:4px;color:var(--fg-2)' }, `${u.version} · ${u.license}`, ' · ', h('a', { href: universePage(u), target: '_blank', rel: 'noopener', onclick: (e: Event) => e.stopPropagation() }, 'details')))),
          list.length > 300 ? h('p', { class: 'small muted' }, `Showing 300 of ${list.length}; refine the search.`) : ''));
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
  const createFromLibrary = async (t: LibraryTemplate) => {
    const pr = busy(`Downloading ${t.title}`);
    try {
      pr.set(`From ${libRepo}…`);
      const files = await fetchLibraryTemplate(libRepo, t, (d, n, b) => pr.set(d < t.files.length ? 'Template files…' : 'TeX packages it needs…', d, n, b));
      pr.set('Creating the project…');
      await create(name.value && name.value !== 'Untitled project' ? name.value : t.title, files, { engine: (t.engine as Project['engine']) || 'pdflatex', mainFile: t.main, ...(t.vendored?.length ? { texPackages: t.vendored } : {}) });
    } catch (e) { pr.fail((e as Error).message); }
  };
  const createFromUniverse = async (u: UniverseTemplate) => {
    const pr = busy(`Downloading ${u.name} ${u.version}`);
    try {
      pr.set('From Typst Universe…');
      const { files, main } = await fetchUniverseTemplate(u, (l, n) => pr.set('From Typst Universe…', n ? l : undefined, n || undefined, l));
      pr.set('Creating the project…');
      await create(name.value && name.value !== 'Untitled project' ? name.value : u.name, files, { engine: 'typst', mainFile: main });
    } catch (e) { pr.fail((e as Error).message); }
  };
  const createFromTemplate = async () => {
    const t = TEMPLATES[chosen];
    const pr = t.assets ? busy(`Creating “${chosen}”`) : null;
    try {
      const files = await withAssets(t, (d, n) => pr?.set('Copying the class and style files…', d, n));
      await create(name.value && name.value !== 'Untitled project' ? name.value : chosen, files, { engine: t.engine || 'pdflatex', mainFile: t.main || 'main.tex' });
    } catch (e) { if (pr) pr.fail((e as Error).message); else toast((e as Error).message, 'error'); }
  };
  search.oninput = () => { const pos = search.selectionStart; render(); search.focus(); search.setSelectionRange(pos, pos); };
  render();
  const m = modal('New project', body, [
    { label: 'Cancel' },
    { label: 'Create from template', primary: true, onClick: async () => { if (tab !== 'templates') return false; await createFromTemplate(); return false; } },
  ], { wide: true });
}

/** Text from a file: UTF-8, or — for older projects saved as Latin-1/Windows-1252 — decoded as that instead of turning accents into �. */
function decodeText(bytes: Uint8Array, onLegacy: () => void): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { onLegacy(); return new TextDecoder('windows-1252').decode(bytes); }
}

function importZip() {
  const input = h('input', { type: 'file', accept: '.zip', onchange: async () => {
    const f = input.files?.[0];
    if (!f) return;
    const { unzipSync } = await import('fflate');
    let entries: Record<string, Uint8Array>;
    try { entries = unzipSync(new Uint8Array(await f.arrayBuffer())); }
    catch (e) { toast(`Could not read ${f.name} as a .zip file: ${e instanceof Error ? e.message : String(e)}`, 'error', 8000); return; }
    const names = Object.keys(entries).filter((n) => !n.endsWith('/') && !isJunkPath('/' + n) && safePath(n));
    const first = names[0]?.split('/') || [];
    let prefix = '';
    if (first.length > 1 && names.every((n) => n.startsWith(first[0] + '/'))) prefix = first[0] + '/';
    const files: Record<string, string | Uint8Array> = {};
    const legacy: string[] = [];
    for (const n of names) { const p = safePath(n.slice(prefix.length)); if (p) files[p] = isTextPath(p) ? decodeText(entries[n], () => legacy.push(p)) : entries[n]; }
    if (!Object.keys(files).length) { toast(`${f.name} has no files to import`, 'error'); return; }
    if (legacy.length) toast(`Read ${legacy.slice(0, 3).join(', ')}${legacy.length > 3 ? '…' : ''} as Latin-1 (not UTF-8); they are saved as UTF-8 now — use \\usepackage[utf8]{inputenc} or remove [latin1]`, 'info', 10000);
    const p = await store.createProject(f.name.replace(/\.zip$/i, ''), files);
    location.hash = `#/project/${p.id}`;
  } });
  input.click();
}

function importFromGithub() {
  if (!gh.isSignedIn()) return githubLoginDialog(() => importFromGithub());
  const status = h('div', { class: 'small muted', style: 'margin-top:8px' });
  const m = modal('Import from GitHub', h('div', null, repoPicker(async (r) => {
    const pr = progressOverlay(`Importing ${r.full_name}`, m.el.querySelector('.modal') as HTMLElement);
    try {
      pr.set('Reading the repository…');
      const { files, sha } = await gh.fetchRepoFiles(r.owner.login, r.name, r.default_branch, (d, t, b) => pr.set('Downloading files…', d, t, b));
      pr.set('Creating the project…');
      const p = await store.createProject(r.name, files, { github: { owner: r.owner.login, repo: r.name, branch: r.default_branch, lastSha: sha, paths: Object.keys(files) } });
      m.close();
      location.hash = `#/project/${p.id}`;
    } catch (e) { pr.fail((e as Error).message); }
  }), status), [{ label: 'Cancel' }], { wide: true });
}

// ================= Join a live session =================
async function joinSession(room: string, password: string) {
  // The shared files replace the stored copy of an existing project: close it first so the open app can't save over them.
  if (app.project) await app.closeProject();
  const existing = (await store.listProjects()).find((p) => p.collabRoom === `${room}#${password}`);
  const status = h('p', null, 'Connecting to peers…');
  const m = modal('Joining live session', h('div', null, status, h('div', { class: 'spinner' })), [{ label: 'Cancel', onClick: () => { clearInterval(timer); probe.destroy(); location.hash = '#/'; } }]);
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
      pendingJoin = { room, password, pid };
      location.hash = `#/project/${pid}`;
    } else if (Date.now() - started > 30000) {
      status.textContent = 'No peers found yet. Make sure the host still has the project open and that you both use the same signaling server (Settings → Share).';
    }
  }, 500);
}
let pendingJoin: { room: string; password: string; pid: string } | null = null;

// ================= Routing =================
async function route() {
  const hash = location.hash || '#/';
  const proj = /^#\/project\/([^/]+)/.exec(hash);
  const join = /^#\/join\/([^/]+)\/([^/]+)/.exec(hash);
  if (proj) {
    if (app.project?.id !== proj[1]) await app.openProject(proj[1]);
    if (pendingJoin && pendingJoin.pid !== proj[1]) pendingJoin = null; // only for the project it was made for
    if (pendingJoin && app.project?.id === proj[1]) { const j = pendingJoin; pendingJoin = null; app.startCollab(j.room, j.password, false); toast('Joined live session', 'success'); }
  } else if (join) joinSession(decodeURIComponent(join[1]), decodeURIComponent(join[2]));
  else showDashboard();
}
window.addEventListener('hashchange', route);

// ================= Keyboard shortcuts =================
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!app.project) {
    if (mod && e.key.toLowerCase() === 'k' && !document.querySelector('.cmdk')) { e.preventDefault(); store.listProjects().then(commandPalette); }
    return;
  }
  if (mod && (e.key === 's' || e.key === 'Enter')) { e.preventDefault(); app.compile(); }
  else if (mod && e.altKey && e.key === 'ArrowRight') { e.preventDefault(); app.syncToPdf(); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); app.toggleDrawer('comments'); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); app.toggleDrawer('history'); }
  else if (mod && e.shiftKey && (e.code === 'Slash' || e.key === '?')) { e.preventDefault(); app.coach.toggle(); }
  else if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') { e.preventDefault(); app.setVisual(!settings.get().visualMode); }
});
window.addEventListener('beforeunload', () => {
  const a = app as unknown as { flushSaves?: { flush(): void }; flushTrack?: { flush(): void } };
  a.flushTrack?.flush(); // suggestions first: they are saved through the same queue as the text
  a.flushSaves?.flush();
});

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
const cleanPath = (p: string) => { const c = safePath(p); if (!c) throw new Error(`Not a valid file path: ${p}`); return c; };

const api: AgentApi = {
  async listProjects() {
    return (await store.listProjects()).map((p) => ({ id: p.id, name: p.name, mainFile: p.mainFile, engine: p.engine, updated: new Date(p.updated).toISOString(), open: p.id === app.project?.id, github: p.github ? `${p.github.owner}/${p.github.repo}` : null }));
  },
  async createProject({ name, template, files }) {
    const t = template ? TEMPLATES[template] : undefined;
    if (template && !t) throw new Error(`Unknown template. Available: ${Object.keys(TEMPLATES).join(', ')}`);
    const p = await store.createProject(name, files || (t ? await withAssets(t) : TEMPLATES['Blank document'].files), { engine: t?.engine || 'pdflatex', ...(t ? { mainFile: t.main || 'main.tex' } : {}) });
    return { id: p.id, name: p.name, mainFile: p.mainFile };
  },
  async openProject({ projectId }) {
    // Opening goes through the router (one place), so the project is never opened twice at once.
    if (location.hash !== `#/project/${projectId}`) location.hash = `#/project/${projectId}`;
    else if (app.project?.id !== projectId) await app.openProject(projectId);
    for (let i = 0; i < 100 && app.project?.id !== projectId; i++) await new Promise((r) => setTimeout(r, 50));
    if (app.project?.id !== projectId) throw new Error(`Could not open project ${projectId}`);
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
    const t = await filesOf(projectId);
    if (t.files[cleanPath(path)] === undefined) throw new Error(`${path} does not exist`);
    if (t.live) await app.removeFile(cleanPath(path), 'agent'); else await store.deleteFile(t.project.id, cleanPath(path));
    return { deleted: path };
  },
  async renameFile({ from, to, projectId }) {
    const t = await target(projectId);
    const a = cleanPath(from), b = cleanPath(to);
    if (t.live) {
      const has = (p: string) => [...app.files.keys()].some((k) => k === p || k.startsWith(p + '/'));
      if (!has(a)) throw new Error(`${from} does not exist`);
      if (a !== b && has(b)) throw new Error(`${to} already exists`);
      await app.renamePath(a, b);
    } else await store.renameFile(t.project.id, a, b);
    return { renamed: `${from} → ${to}` };
  },
  async setMainFile({ path, projectId }) {
    const t = await filesOf(projectId);
    if (typeof t.files[cleanPath(path)] !== 'string') throw new Error(`${path} is not a text file in the project`);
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
    const before = app.lastCompile;
    await app.compile();
    const out = app.lastCompile;
    if (!out || out === before) throw new Error('The compile did not finish (engine error); see getLog or the app status');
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
  async saveVersion({ label, projectId }) { const t = await target(projectId); if (t.live) await app.saveNow(); const s = await store.takeSnapshot(t.project.id, label); return { id: s?.id, label }; },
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
  async openFile({ path, line }) { if (!app.project) throw new Error('No project open'); if (!app.files.has(cleanPath(path))) throw new Error(`${path} does not exist`); app.openFile(cleanPath(path), line); return { opened: path }; },
  async getSelection() { return { file: app.current, line: app.current ? app.editor.cursorLine() : null, selection: app.current ? app.editor.selectionText() : '' }; },
};
exposeApi(api);
const bridge = new AgentBridge(api);
bridge.onStatus = (s, d) => { app.setBridgeStatus(s, d); if (s === 'error' && d) toast(`Agent bridge: ${d}`, 'error'); };
bridge.onActivity = (m) => app.setStatus(`🤖 Agent: ${m}`);
void bridge;

route();
