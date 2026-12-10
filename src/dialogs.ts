import type { App } from './app';
import { githubMark } from './app';
import * as store from './store';
import { settings, type Settings } from './store';
import * as gh from './github';
import { newRoomId, newPassword, safeColor } from './collab';
import { folderSupported, pickFolder, ensurePermission } from './localfolder';
import { THEMES } from './themes';
import { resetEngine, initEngine } from './compiler';
import { clearAllPackageCache } from 'texlyre-busytex';
import * as T from './texttools';
import { h, modal, toast, confirmDialog, promptDialog, timeAgo, progressOverlay } from './ui/dom';

export function installDialogs(app: App) {
  const d = { share: () => shareDialog(app), github: () => githubDialog(app), folder: () => folderDialog(app), drive: () => driveDialog(app), settings: () => settingsDialog(app) };
  (window as unknown as { otlDialogs: typeof d }).otlDialogs = d;
  app.setHooks({ ...(app as unknown as { hooks: object }).hooks, drawer: (k) => renderDrawer(app, k) });
  return d;
}

// ================= Share / collaboration =================
function shareDialog(app: App) {
  if (!app.project) return;
  const s = app.collab;
  const signaling = h('input', { class: 'input', value: settings.get().signaling });
  const name = h('input', { class: 'input', value: settings.get().displayName || settings.get().githubUser, placeholder: 'Shown to collaborators' });
  const body = h('div');
  const render = () => {
    const c = app.collab;
    body.replaceChildren(
      h('p', null, 'Edit together in real time, peer-to-peer. Text is synced directly between browsers (WebRTC) and encrypted with the room password. No server stores your project.'),
      h('label', { class: 'field' }, h('span', null, 'Your display name'), name),
      h('label', { class: 'field' }, h('span', null, 'Signaling server(s) — only introduces peers; run your own with `npx y-webrtc-signaling`'), signaling),
      c ? h('div', null,
        h('p', null, h('b', null, 'Live session active. '), 'Send this link to collaborators (it contains the room password):'),
        h('div', { class: 'code' }, inviteLink(c.room, c.password)),
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'btn', onclick: () => { navigator.clipboard.writeText(inviteLink(c.room, c.password)); toast('Invite link copied', 'success'); } }, 'Copy link'),
          h('button', { class: 'btn danger', onclick: () => { app.stopCollab(); render(); } }, 'Stop sharing')),
        h('h4', null, 'Online now'),
        ...c.peers().map((p) => h('div', { class: 'peer' }, h('span', { class: 'dot', style: `background:${p.color}` }), p.name, p.self ? ' (you)' : '', p.file ? h('span', { class: 'muted small' }, ` — ${p.file}`) : null)))
        : h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => { save(); app.startCollab(newRoomId(), newPassword(), true); render(); } }, 'Start live session'),
          app.project?.collabRoom ? h('button', { class: 'btn', onclick: () => { save(); const [r, p] = app.project!.collabRoom!.split('#'); app.startCollab(r, p, true); render(); } }, 'Rejoin previous room') : null),
    );
  };
  const save = () => settings.set({ signaling: signaling.value.trim(), displayName: name.value.trim() });
  render();
  modal('Share & collaborate', body, [{ label: 'Close', onClick: () => save() }], { wide: true });
  void s;
}

export function inviteLink(room: string, password: string) {
  return `${location.origin}${location.pathname}#/join/${encodeURIComponent(room)}/${encodeURIComponent(password)}`;
}

// ================= GitHub =================
export function githubLoginDialog(onDone?: () => void) {
  const body = h('div');
  let abort: AbortController | null = null;
  const tokenInput = h('input', { class: 'input', type: 'password', placeholder: 'github_pat_… or ghp_…' });
  body.append(
    h('p', null, 'Over-The-Leaf talks to GitHub directly from your browser. Your token is stored only in this browser.'),
    h('h4', null, 'Option 1 — Sign in with GitHub (OAuth device flow)'),
    settings.get().githubClientId
      ? h('button', { class: 'btn primary', onclick: async (e: Event) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        abort = new AbortController();
        const codeBox = h('div', { class: 'code', style: 'font-size:22px;text-align:center;letter-spacing:4px' }, '…');
        btn.after(h('div', { style: 'margin-top:8px' }, h('p', null, 'Enter this code at ', h('a', { href: 'https://github.com/login/device', target: '_blank', rel: 'noopener' }, 'github.com/login/device'), ':'), codeBox));
        try {
          const u = await gh.deviceFlowSignIn((code, url) => { codeBox.textContent = code; window.open(url, '_blank', 'noopener'); }, abort.signal);
          toast(`Signed in as ${u.login}`, 'success');
          m.close();
          onDone?.();
        } catch (err) { toast((err as Error).message, 'error', 6000); btn.disabled = false; }
      } }, githubMark(), ' Sign in with GitHub')
      : h('p', { class: 'small muted' }, 'To enable this, register a GitHub OAuth App with Device Flow enabled and put its Client ID in Settings → GitHub (or VITE_GITHUB_CLIENT_ID at build time).'),
    h('h4', null, 'Option 2 — Personal access token'),
    h('p', { class: 'small' }, 'Create a ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'fine-grained token'),
      ' with “Contents: read and write” (and “Administration: write” to create repos), or a classic token with the ', h('code', null, 'repo'), ' scope.'),
    h('label', { class: 'field' }, h('span', null, 'Token'), tokenInput),
  );
  const m = modal('Connect GitHub', body, [
    { label: 'Cancel' },
    { label: 'Connect with token', primary: true, onClick: async () => {
      if (!tokenInput.value.trim()) return false;
      try { const u = await gh.signInWithToken(tokenInput.value); toast(`Signed in as ${u.login}`, 'success'); onDone?.(); }
      catch (e) { toast((e as Error).message, 'error', 6000); return false; }
    } },
  ], { onClose: () => abort?.abort() }); // ✕, Esc and Cancel all stop waiting for GitHub
}

function githubDialog(app: App) {
  if (!app.project) return; // signed in after leaving the project
  if (!gh.isSignedIn()) return githubLoginDialog(() => githubDialog(app));
  const p = app.project!;
  const body = h('div');
  const status = h('div', { class: 'small muted', style: 'min-height:18px;margin-top:8px' });
  const render = async () => {
    const link = p.github;
    body.replaceChildren(h('p', null, 'Signed in as ', h('b', null, settings.get().githubUser), ' · ', h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); gh.signOut(); m.close(); toast('Signed out of GitHub'); } }, 'sign out')));
    if (link) {
      body.append(
        h('p', null, 'Linked to ', h('a', { href: `https://github.com/${link.owner}/${link.repo}/tree/${link.branch}`, target: '_blank', rel: 'noopener' }, `${link.owner}/${link.repo}`), ` (branch ${link.branch})`),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => push() }, '⤒ Push to GitHub'),
          h('button', { class: 'btn', onclick: () => pull() }, '⤓ Pull from GitHub'),
          h('button', { class: 'btn', onclick: async () => { await app.updateProject({ github: undefined }); render(); } }, 'Unlink')),
        status, h('h4', null, 'Recent commits'), h('div', { class: 'repo-list', id: 'gh-commits' }, h('div', { class: 'muted', style: 'padding:8px' }, 'Loading…')));
      gh.listCommits(link.owner, link.repo, link.branch).then((cs) => {
        const el = body.querySelector('#gh-commits');
        el?.replaceChildren(...cs.map((c) => h('div', { class: 'list-item' }, c.commit.message.split('\n')[0], h('div', { class: 'meta' }, `${c.commit.author.name} · ${timeAgo(Date.parse(c.commit.author.date))} · ${c.sha.slice(0, 7)}`))));
      }).catch((e) => body.querySelector('#gh-commits')?.replaceChildren(h('div', { style: 'padding:8px' }, (e as Error).message)));
    } else {
      const repoName = h('input', { class: 'input', value: p.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-') });
      const priv = h('input', { type: 'checkbox', checked: true });
      body.append(
        h('h4', null, 'Create a new repository from this project'),
        h('div', { class: 'row' }, repoName, h('label', { class: 'check-row' }, priv, 'Private'),
          h('button', { class: 'btn primary', onclick: async () => {
            try {
              status.textContent = 'Creating repository…';
              const r = await gh.createRepo(repoName.value, priv.checked);
              await app.updateProject({ github: { owner: r.owner.login, repo: r.name, branch: r.default_branch || 'main' } });
              await push('Initial commit from Over-The-Leaf');
              render();
            } catch (e) { status.textContent = (e as Error).message; }
          } }, 'Create & push')),
        h('h4', null, 'Or link an existing repository'),
        repoPicker(async (r) => {
          // Remember where the remote is, so a push warns about commits made there since.
          const head = await gh.remoteHead(r.owner.login, r.name, r.default_branch).catch(() => undefined);
          await app.updateProject({ github: { owner: r.owner.login, repo: r.name, branch: r.default_branch, lastSha: head } });
          render();
        }),
        status);
    }
  };
  const push = async (msg?: string) => {
    const proj = app.project!, link = proj.github!;
    const message = msg || (await promptDialog('Commit', 'Commit message', 'Update from Over-The-Leaf', 'Push'));
    if (!message) return;
    try {
      // Refuse to clobber remote work we have not pulled.
      if (link.lastSha) {
        const head = await gh.remoteHead(link.owner, link.repo, link.branch).catch(() => null);
        if (head && head !== link.lastSha && !(await confirmDialog('Remote has new commits', 'GitHub has commits you have not pulled. Pushing will replace the remote files with your version (history is kept on GitHub). Continue?', 'Push anyway', true))) return;
      }
      const files = app.fileRecord();
      const pr = progressOverlay(`Pushing to ${link.owner}/${link.repo}`, m.el.querySelector('.modal') as HTMLElement);
      pr.set('Comparing with GitHub…');
      const sha = await gh.pushFiles(link.owner, link.repo, link.branch, files, message, (s, d, t) => pr.set(s, d, t), link.paths).catch((e) => { pr.fail((e as Error).message); throw e; });
      pr.close();
      const github = { ...link, lastSha: sha, paths: Object.keys(files).filter((p) => !p.startsWith('.git/')) };
      // Another project was opened while pushing: record the push on the project it came from, not the open one.
      if (app.project !== proj) { proj.github = github; await store.saveProject(proj); toast('Pushed to GitHub', 'success'); return; }
      await app.updateProject({ github });
      status.textContent = `Pushed ${sha.slice(0, 7)}`;
      toast('Pushed to GitHub', 'success');
      render();
    } catch (e) { status.textContent = (e as Error).message; toast((e as Error).message, 'error', 6000); }
  };
  const pull = async () => {
    const proj = app.project!, link = proj.github!;
    if (!(await confirmDialog('Pull from GitHub', 'Replace the project files with the version on GitHub? Your current state is saved to History first.', 'Pull'))) return;
    try {
      await app.saveNow();
      await store.takeSnapshot(app.project!.id, 'Before GitHub pull');
      const pr = progressOverlay(`Pulling ${link.owner}/${link.repo}`, m.el.querySelector('.modal') as HTMLElement);
      pr.set('Reading the repository…');
      const { files, sha } = await gh.fetchRepoFiles(link.owner, link.repo, link.branch, (dn, t, b) => pr.set('Downloading files…', dn, t, b)).catch((e) => { pr.fail((e as Error).message); throw e; });
      pr.close();
      // The project was closed (or another opened) during the download: don't apply it to whatever is open now.
      if (app.project !== proj) { toast(`Pull of ${link.owner}/${link.repo} cancelled: the project was closed`, 'info', 6000); return; }
      for (const path of [...app.files.keys()]) if (!(path in files) && !path.startsWith('.overtheleaf/')) await app.removeFile(path, 'ui');
      for (const [path, c] of Object.entries(files)) app.setFile(path, c, 'ui');
      await app.updateProject({ github: { ...link, lastSha: sha, paths: Object.keys(files) } });
      toast('Pulled from GitHub', 'success');
      app.compile();
      render();
    } catch (e) { status.textContent = (e as Error).message; }
  };
  const m = modal('GitHub', body, [{ label: 'Close' }], { wide: true });
  render();
}

export function repoPicker(onPick: (r: gh.GhRepo) => void) {
  const q = h('input', { class: 'input', placeholder: 'Filter repositories…' });
  const list = h('div', { class: 'repo-list' }, h('div', { class: 'muted', style: 'padding:8px' }, 'Loading repositories…'));
  let repos: gh.GhRepo[] = [];
  const render = () => {
    const f = q.value.toLowerCase();
    list.replaceChildren(...repos.filter((r) => r.full_name.toLowerCase().includes(f)).slice(0, 200).map((r) =>
      h('div', { class: 'list-item', onclick: () => onPick(r) }, r.full_name, r.private ? h('span', { class: 'tag' }, 'private') : null,
        h('div', { class: 'meta' }, `${r.description || ''} · updated ${timeAgo(Date.parse(r.updated_at))}`))));
  };
  q.oninput = render;
  gh.listRepos().then((r) => { repos = r; render(); }).catch((e) => list.replaceChildren(h('div', { style: 'padding:8px' }, (e as Error).message)));
  return h('div', null, q, h('div', { style: 'height:6px' }), list);
}

// ================= Local folder =================
// ================= Google Drive =================
const DRIVE_SETUP = () => h('div', { class: 'small' },
  h('p', null, 'Google Drive sync needs a (free) Google OAuth client ID for this site. It is not a secret and needs no server:'),
  h('ol', null,
    h('li', null, 'Open ', h('a', { href: 'https://console.cloud.google.com/apis/credentials', target: '_blank', rel: 'noopener' }, 'Google Cloud Console → Credentials'), ' (create a project if asked) and enable the ', h('b', null, 'Google Drive API'), '.'),
    h('li', null, h('b', null, 'OAuth consent screen'), ': External; add yourself as a test user (or publish the app).'),
    h('li', null, h('b', null, 'Create credentials → OAuth client ID → Web application'), '. Under ', h('i', null, 'Authorized JavaScript origins'), ' add ', h('code', null, location.origin), '.'),
    h('li', null, 'Paste the client ID below (or build the site with ', h('code', null, 'VITE_GOOGLE_CLIENT_ID'), ').')));

async function driveDialog(app: App) {
  const g = await import('./gdrive');
  const body = h('div');
  let m: ReturnType<typeof modal> | null = null;
  const close = () => m?.close();
  const busy = (el: HTMLButtonElement, label: string) => { el.disabled = true; el.textContent = label; };
  const render = async () => {
    const project = app.project!;
    if (!g.driveConfigured()) {
      const id = h('input', { class: 'input', placeholder: '1234567890-abc….apps.googleusercontent.com' }) as HTMLInputElement;
      body.replaceChildren(
        h('p', null, 'Keep this project in a Google Drive folder and edit it from any browser or computer (Firefox and Safari included). Edits sync both ways: change a file in Drive and it appears here within ~15 s.'),
        DRIVE_SETUP(),
        h('label', { class: 'field' }, h('span', null, 'Google OAuth client ID'), id),
        h('button', { class: 'btn primary', onclick: () => { if (id.value.trim()) { settings.set({ googleClientId: id.value.trim() }); render(); } } }, 'Save'));
      return;
    }
    if (!g.driveSignedIn()) {
      const signIn = h('button', { class: 'btn primary' }, h('span', null, 'Sign in with Google')) as HTMLButtonElement;
      signIn.onclick = async () => {
        busy(signIn, 'Waiting for Google…');
        try { await g.driveSignIn(); if (project.drive) { if (app.drive) await app.drive.start(app.fileRecord()); else await app.startDriveSync(project.drive); } render(); } // signing in again resumes a paused sync
        catch (e) { toast((e as Error).message, 'error', 8000); render(); }
      };
      body.replaceChildren(
        h('p', null, project.drive ? `This project is linked to the Drive folder “${project.drive.folderName}”. Sign in to resume syncing.` : 'Sign in with your Google account to keep this project in Google Drive.'),
        h('p', { class: 'small muted' }, settings.get().googleDriveFullAccess
          ? 'Full access: Over-The-Leaf can see every file in your Drive (needed to pick up files you add to the folder yourself).'
          : 'Over-The-Leaf only sees files and folders it created (drive.file). Change this in Settings → Google.'),
        signIn);
      return;
    }
    const account = await g.driveAccount().catch(() => '');
    if (project.drive) {
      const ds = app.drive;
      const syncNow = h('button', { class: 'btn primary' }, '⟳ Sync now') as HTMLButtonElement;
      syncNow.onclick = async () => { busy(syncNow, 'Syncing…'); if (app.drive) await app.drive.start(app.fileRecord()); else await app.startDriveSync(project.drive!); render(); };
      body.replaceChildren(
        h('p', null, '✅ Linked to ', h('a', { href: g.driveFolderUrl(project.drive.folderId), target: '_blank', rel: 'noopener' }, `My Drive › Over-The-Leaf › ${project.drive.folderName}`), account ? ` (${account})` : ''),
        h('p', { class: 'small' }, ds ? ({ idle: `Up to date${project.drive.lastSync ? ` · last sync ${new Date(project.drive.lastSync).toLocaleTimeString()}` : ''}`, syncing: 'Syncing…', error: `Error: ${ds.lastError}`, signin: 'Sign in again to continue.' }[ds.status]) : 'Not syncing in this tab.'),
        h('p', { class: 'small muted' }, 'Edits here are uploaded after a 2-second pause; changes made in Drive are picked up every 15 seconds while this tab is visible. If both sides change the same file, yours stays and Drive’s copy is added as “… (from Drive)”.'),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, syncNow,
          h('button', { class: 'btn', onclick: async () => { if (await confirmDialog('Unlink Google Drive?', 'The project stays here and the Drive folder stays in Drive; they just stop syncing.', 'Unlink')) { await app.stopDriveSync(); render(); } } }, 'Unlink'),
          h('button', { class: 'btn', onclick: () => { g.driveSignOut(); app.drive?.stop(); app.drive = null; render(); } }, 'Sign out of Google')));
      return;
    }
    // Signed in, not linked yet.
    const create = h('button', { class: 'btn primary' }, `＋ Create “${project.name}” in Drive`) as HTMLButtonElement;
    create.onclick = async () => {
      busy(create, 'Creating folder…');
      try { const f = await g.newProjectFolder(project.name); await app.startDriveSync({ folderId: f.id, folderName: f.name, files: {} }); render(); }
      catch (e) { toast((e as Error).message, 'error', 8000); render(); }
    };
    const existing = h('div', { class: 'small muted' }, 'Looking for existing folders…');
    body.replaceChildren(
      h('p', null, 'Signed in', account ? ` as ${account}` : '', '. Link this project to a folder in ', h('b', null, 'My Drive › Over-The-Leaf'), ':'),
      create, h('h4', null, 'Or link an existing folder'), existing);
    try {
      const folders = await g.projectFolders();
      existing.replaceChildren(...(folders.length ? folders.map((f) => h('div', { class: 'row', style: 'gap:8px;margin:4px 0' },
        h('span', { class: 'grow' }, '📁 ', f.name),
        h('button', { class: 'btn small', onclick: async () => {
          const prefer = await new Promise<'local' | 'drive' | null>((res) => modal('Which version wins?', h('p', null, `If “${f.name}” and this project both have a file, which copy should be kept?`), [
            { label: 'Cancel', onClick: () => res(null) }, { label: 'Drive’s files', onClick: () => res('drive') }, { label: 'This project’s files', primary: true, onClick: () => res('local') }]));
          if (!prefer) return;
          await app.startDriveSync({ folderId: f.id, folderName: f.name, files: {} }, prefer); render();
        } }, 'Link'))) : [h('span', null, 'No project folders yet.')]));
    } catch (e) { existing.textContent = (e as Error).message; }
  };
  m = modal('Google Drive', body, [{ label: 'Close' }], { wide: true });
  void close;
  await render();
}

async function folderDialog(app: App) {
  if (!folderSupported()) {
    modal('Folder sync', h('p', null, 'Folder sync uses the File System Access API, available in Chromium-based browsers (Chrome, Edge, Brave, Opera). You can still upload/download zips and use the agent bridge.'), [{ label: 'OK' }]);
    return;
  }
  const handle = await store.getHandle(app.project!.id);
  const body = h('div',
    null,
    h('p', null, 'Link this project to a folder on your computer. Edits in the app are written to disk, and changes made on disk — by your own editor, git, or a local agent such as Claude Code — appear in the app within ~2 seconds.'),
    app.folder ? h('p', null, '✅ Syncing with ', h('b', null, app.folder.root.name)) : handle ? h('p', null, 'Previously linked to ', h('b', null, handle.name), ' (needs permission).') : null,
  );
  modal('Folder sync', body, [
    ...(app.folder || handle ? [{ label: 'Unlink', onClick: () => { app.stopFolderSync(); } }] : []),
    ...(handle && !app.folder ? [{ label: 'Reconnect', primary: true, onClick: async () => { if (await ensurePermission(handle, true)) await app.startFolderSync(handle, false); } }] : []),
    { label: app.folder ? 'Choose another folder…' : 'Choose folder…', primary: !handle, onClick: async () => {
      try { const hd = await pickFolder(); if (await ensurePermission(hd, true)) await app.startFolderSync(hd, true); }
      catch (e) { if ((e as Error).name !== 'AbortError') toast((e as Error).message, 'error'); }
    } },
  ]);
}

// ================= Settings =================
export function settingsDialog(app: App | null) {
  const s = settings.get();
  const tabs = ['Appearance', 'Editor', 'Compiler', 'GitHub', 'Google', 'Agents', 'Storage', 'Reset'];
  let active = 'Appearance';
  const body = h('div');
  const bind = <K extends keyof Settings>(k: K, el: HTMLInputElement | HTMLSelectElement, conv: (v: string) => Settings[K] = (v) => v as Settings[K]) => {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') { el.checked = !!settings.get()[k]; el.onchange = () => settings.set({ [k]: el.checked } as Partial<Settings>); }
    else { el.value = String(settings.get()[k]); el.onchange = () => settings.set({ [k]: conv(el.value) } as Partial<Settings>); }
    return el;
  };
  const check = (k: keyof Settings, label: string) => h('label', { class: 'check-row' }, bind(k, h('input', { type: 'checkbox' })), label);
  const field = (label: string, el: HTMLElement) => h('label', { class: 'field' }, h('span', null, label), el);
  const render = () => {
    const panes: Record<string, () => HTMLElement> = {
      Appearance: () => h('div', null,
        h('div', { class: 'theme-grid' }, THEMES.map((t) => h('div', { class: `theme-swatch ${settings.get().theme === t.id ? 'sel' : ''}`, onclick: () => { settings.set({ theme: t.id }); render(); } },
          h('div', { class: 'bars' }, ['--bg', '--bg-2', '--accent', '--syn-cmd', '--syn-env'].map((v) => h('span', { style: `background:${t.vars[v]}` }))), t.name))),
        h('div', { style: 'height:12px' }),
        check('pdfDark', 'Dark PDF preview (inverts page colours)')),
      Editor: () => h('div', null,
        field('Font size', bind('fontSize', h('input', { class: 'input', type: 'number', min: '9', max: '32' }), (v) => Math.min(32, Math.max(9, Number(v) || 14)))),
        field('Font family', bind('fontFamily', h('input', { class: 'input' }))),
        field('Keybindings', bind('keymap', h('select', { class: 'input' }, h('option', { value: 'default' }, 'Default'), h('option', { value: 'vim' }, 'Vim'), h('option', { value: 'emacs' }, 'Emacs')))),
        check('lineWrap', 'Wrap long lines'), check('lineNumbers', 'Line numbers'), check('spellcheck', 'Spell check (browser dictionary)'),
        check('autocomplete', 'Autocomplete commands, \\ref, \\cite and files'), check('closeBrackets', 'Auto-close brackets'),
        check('autoFormat', 'Auto-format as you type: “- ”, “1. ”, “# ” and quotes; “/” opens the insert menu'),
        check('selectionBar', 'Formatting bubble over selected text'),
        check('mathPreview', 'Show the rendered maths next to the formula you are editing (LaTeX and Typst)'),
        check('richPaste', 'Keep formatting when pasting from Word, Docs or web pages'),
        check('refCards', 'Show what a citation or reference points to on hover, and citations as (Author, year) in visual mode'),
        field('Your display name (comments, collaboration)', bind('displayName', h('input', { class: 'input' })))),
      Compiler: () => h('div', null,
        check('autoCompile', 'Auto-compile while typing'),
        field('Auto-compile delay (ms)', bind('autoCompileDelay', h('input', { class: 'input', type: 'number', min: '300', step: '100' }), (v) => Math.max(300, Number(v) || 1500))),
        check('draftMode', 'Draft mode (skips images, faster)'),
        check('stopOnFirstError', 'Stop at the first error (no PDF until every error is fixed; off = keep going like Overleaf)'),
        field('TeX Live package bundles', bind('texPackages', h('select', { class: 'input' },
          h('option', { value: 'auto' }, 'Automatic — start with basic, switch to a bigger bundle when a document needs it'),
          h('option', { value: 'basic' }, 'Basic (~95 MB download)'),
          h('option', { value: 'recommended' }, 'Recommended — more fonts & packages (~205 MB)'),
          h('option', { value: 'extra' }, 'Extra — most of TeX Live (~350 MB)')))),
        h('p', { class: 'small muted' }, 'Changing bundles restarts the engine. Bundles are cached in the browser after the first download.'),
        field('Fetch missing TeX files from (on-demand TeX Live; empty = off)', bind('texliveEndpoint', h('input', { class: 'input', placeholder: 'https://otl-texlive.<you>.workers.dev' }))),
        h('p', { class: 'small muted' }, 'When a package, font or style isn’t in the bundles, TeX asks this server for just that file (like MiKTeX’s install-on-the-fly). The dev server provides /texlive; for the live site deploy worker/texlive-proxy.js (see README). Only file names are sent.'),
        h('button', { class: 'btn', onclick: () => { resetEngine(); toast('Engine restarted'); app?.compile(); } }, 'Restart TeX engine')),
      Google: () => h('div', null,
        h('p', null, 'Google Drive sync (☁ Drive in a project) keeps projects in My Drive › Over-The-Leaf, in any browser.'),
        DRIVE_SETUP(),
        field('Google OAuth client ID', bind('googleClientId', h('input', { class: 'input', placeholder: '…apps.googleusercontent.com' }))),
        check('googleDriveFullAccess', 'Full Drive access: also pick up files I add to project folders myself (e.g. via Drive for desktop). Off = Over-The-Leaf only sees files it created.')),
      GitHub: () => h('div', null,
        gh.isSignedIn() ? h('p', null, 'Signed in as ', h('b', null, settings.get().githubUser), ' ', h('button', { class: 'btn', onclick: () => { gh.signOut(); render(); } }, 'Sign out'))
          : h('button', { class: 'btn primary', onclick: () => githubLoginDialog(render) }, githubMark(), ' Connect GitHub'),
        h('div', { style: 'height:12px' }),
        field('OAuth App client ID (for “Sign in with GitHub”)', bind('githubClientId', h('input', { class: 'input', placeholder: 'Iv1.… or Ov23…' }))),
        field('OAuth proxy URL (dev server provides /github-oauth; deploy worker/github-oauth-proxy.js for production)', bind('githubOAuthProxy', h('input', { class: 'input' }))),
        field('Template library repository (owner/repo with a library.json; shown as “My library” in New project)', bind('libraryRepo', h('input', { class: 'input', placeholder: 'owner/latex-paper-templates' })))),
      Agents: () => h('div', null,
        h('p', null, 'Let local AI agents (Claude Code, Claude Desktop, any MCP client) and scripts drive this editor: read/write files, compile, read errors, comment.'),
        h('h4', null, '1. In-page API'), h('p', { class: 'small' }, 'Browser automation can call ', h('code', null, 'await window.overTheLeaf.compile({})'), ', ', h('code', null, 'readFile'), ', ', h('code', null, 'writeFile'), ' … (see README).'),
        h('h4', null, '2. MCP bridge for local agents'),
        h('div', { class: 'code' }, `claude mcp add over-the-leaf -- node ${'<repo>'}/bridge/server.js`),
        h('p', { class: 'small' }, 'Start it once; it prints a pairing token (also saved in ~/.config/over-the-leaf/bridge-token). Paste it here and enable the bridge.'),
        check('agentBridge', 'Enable agent bridge'),
        field('Bridge URL', bind('agentBridgeUrl', h('input', { class: 'input' }))),
        field('Pairing token', bind('agentBridgeToken', h('input', { class: 'input', type: 'password' }))),
        h('h4', null, '3. Folder sync'), h('p', { class: 'small' }, 'Or link the project to a folder (📁 Folder) and let any agent edit the files on disk directly.')),
      Storage: () => {
        const el = h('div', null, h('p', null, 'All projects, history and settings are stored in this browser (IndexedDB). Nothing is uploaded unless you push to GitHub or start a live session.'));
        navigator.storage?.estimate?.().then((e) => el.append(h('p', null, `Using ${((e.usage || 0) / 1e6).toFixed(0)} MB of ${((e.quota || 0) / 1e9).toFixed(1)} GB available.`)));
        navigator.storage?.persisted?.().then((p) => el.append(p ? h('p', null, '✅ Storage is persistent (the browser will not evict it).')
          : h('button', { class: 'btn', onclick: async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Storage is now persistent' : 'The browser declined persistent storage', ok ? 'success' : 'error'); } }, 'Request persistent storage')));
        el.append(h('div', { style: 'height:8px' }), h('button', { class: 'btn', onclick: async () => {
          if (!(await confirmDialog('Clear TeX cache', 'Delete the cached TeX Live bundles? They will be downloaded again on next compile.', 'Clear', true))) return;
          resetEngine(); await clearAllPackageCache(); toast('TeX cache cleared');
        } }, 'Clear cached TeX Live bundles'));
        return el;
      },
      Reset: () => resetPane(app),
    };
    body.replaceChildren(h('div', { class: 'tabs' }, tabs.map((t) => h('button', { class: t === active ? 'active' : '', onclick: () => { active = t; render(); } }, t))), panes[active]());
  };
  render();
  const off = settings.on((_n, changed) => { if (changed.includes('texPackages')) { resetEngine(); initEngine().catch(() => {}); } });
  modal('Settings', body, [{ label: 'Done' }], { wide: true, onClose: () => off() });
  void s;
}

// ================= Reset everything =================
function resetPane(app: App | null): HTMLElement {
  const keepTex = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const keepAuth = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const confirmBox = h('input', { class: 'input', placeholder: 'Type RESET to enable the button', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const go = h('button', { class: 'btn danger', disabled: true }, '⚠ Erase everything and start from scratch') as HTMLButtonElement;
  const counts = h('ul', { class: 'small' }, h('li', null, 'Counting…'));
  confirmBox.oninput = () => (go.disabled = confirmBox.value.trim() !== 'RESET');
  (async () => {
    const [projects, tpls, pkgs] = await Promise.all([store.listProjects(), store.listUserTemplates(), store.listTexPackages()]);
    counts.replaceChildren(
      h('li', null, h('b', null, `${projects.length} project(s)`), ' with all their files, version history, comments and review notes'),
      h('li', null, h('b', null, `${tpls.length} saved template(s)`), ` and ${pkgs.length} cached TeX package(s)`),
      h('li', null, 'All settings: theme, editor options and compiler options'),
      h('li', null, 'Unless kept below: your GitHub sign-in' + (settings.get().githubUser ? ` (${settings.get().githubUser})` : '') + ', access token, template library repo, agent bridge pairing token and TeX Live endpoint'),
      h('li', null, 'Links to local folders (the folders and files on your disk are not touched)'),
      h('li', null, 'Unless kept below: the downloaded TeX Live engine (~100–350 MB, downloaded again on the next compile)'));
  })();
  go.onclick = async () => {
    const projects = await store.listProjects();
    if (!(await confirmDialog('Last chance', `This permanently deletes ${projects.length} project(s) and everything else listed from this browser. It cannot be undone, and there is no recycle bin. Did you download a backup?`, 'Erase everything', true))) return;
    go.disabled = true; go.textContent = 'Erasing…';
    try { await resetEverything(keepTex.checked, keepAuth.checked); }
    catch (e) { toast(`Reset failed: ${(e as Error).message}`, 'error', 8000); go.disabled = false; go.textContent = '⚠ Erase everything and start from scratch'; }
  };
  void app;
  return h('div', { class: 'reset-pane' },
    h('div', { class: 'danger-box' },
      h('h3', null, '⚠ Reset Over-The-Leaf to a fresh install'),
      h('p', null, 'This permanently deletes, from ', h('b', null, 'this browser only'), ':'),
      counts,
      h('p', { class: 'small' }, h('b', null, 'Not affected: '), 'repositories on GitHub, files in linked local folders, copies your collaborators have, and other browsers or computers.'),
      h('p', { class: 'small' }, h('b', null, 'This cannot be undone.'), ' Projects that were never pushed to GitHub or downloaded exist only here.')),
    h('h4', null, '1. Back up first (recommended)'),
    h('button', { class: 'btn primary', onclick: async () => { try { const n = await (await import('./projects-view')).backupEverything(); toast(`Backup downloaded (${n} files)`, 'success'); } catch (e) { toast((e as Error).message, 'error'); } } }, '⤓ Download a backup of all projects (.zip)'),
    h('h4', null, '2. Choose'),
    h('label', { class: 'check-row' }, keepAuth, 'Keep my sign-in and keys (GitHub login and token, library repo, agent bridge token)'),
    h('label', { class: 'check-row' }, keepTex, 'Keep the downloaded TeX Live engine (avoids re-downloading 100–350 MB)'),
    h('h4', null, '3. Confirm'),
    confirmBox, h('div', { style: 'height:8px' }), go);
}

/** Settings that make up "who I am and what I'm connected to"; kept by Reset unless asked otherwise. */
const AUTH_KEYS = ['githubToken', 'githubUser', 'githubClientId', 'githubOAuthProxy', 'libraryRepo', 'agentBridge', 'agentBridgeUrl', 'agentBridgeToken', 'texliveEndpoint', 'displayName', 'googleClientId', 'googleDriveFullAccess'] as const;

async function resetEverything(keepTex: boolean, keepAuth: boolean) {
  // Only what the user actually stored, so built-in defaults (e.g. a new OAuth client id) still apply later.
  const stored: Record<string, unknown> = (() => { try { return JSON.parse(localStorage.getItem('otl-settings') || '{}'); } catch { return {}; } })();
  const kept: Record<string, unknown> = {};
  if (keepAuth) for (const k of AUTH_KEYS) if (k in stored) kept[k] = stored[k];
  const level = keepTex ? localStorage.getItem('otl-auto-tex-level') : null;
  resetEngine();
  await store.closeDb();
  const del = (name: string) => new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => toast('Waiting for other Over-The-Leaf tabs to close…', 'info', 8000);
  });
  const names = new Set([store.DATABASE_NAME]);
  try { for (const d of (await indexedDB.databases?.()) || []) if (d.name) names.add(d.name); } catch { /* not supported: delete what we know */ }
  if (!keepTex) names.add('EM_PRELOAD_CACHE'); else names.delete('EM_PRELOAD_CACHE');
  await Promise.race([Promise.all([...names].map(del)), new Promise((_, rej) => setTimeout(() => rej(new Error('another tab is still using the data; close other Over-The-Leaf tabs and try again')), 15000))]);
  localStorage.clear();
  sessionStorage.clear();
  if (keepAuth) localStorage.setItem('otl-settings', JSON.stringify(kept));
  if (level) localStorage.setItem('otl-auto-tex-level', level);
  if (!keepTex) {
    try { await clearAllPackageCache(); } catch { /* already gone */ }
    try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* no Cache API */ }
    try { for (const r of (await navigator.serviceWorker?.getRegistrations()) || []) await r.unregister(); } catch { /* none */ }
  }
  location.replace(import.meta.env.BASE_URL + '#/');
  location.reload();
}

// ================= Drawers =================
function renderDrawer(app: App, kind: 'history' | 'comments' | 'chat' | null) {
  const el = app.drawerElement;
  if (!kind) { el.replaceChildren(); delete el.dataset.kind; return; }
  // Drawers are rebuilt when a peer's message, a comment or a suggestion arrives: keep what is being typed.
  const kept = new Map<string, { value: string; focused: boolean; at: number | null }>();
  if (el.dataset.kind === kind) for (const i of el.querySelectorAll<HTMLInputElement>('[data-keep]')) kept.set(i.dataset.keep!, { value: i.value, focused: document.activeElement === i, at: i.selectionStart });
  const reopened = el.dataset.kind === kind;
  el.dataset.kind = kind;
  const head = (title: string, ...extra: HTMLElement[]) => h('div', { class: 'pane-head' }, h('span', { class: 'title grow' }, title), ...extra, h('button', { class: 'icon-btn', onclick: () => app.toggleDrawer(kind) }, '✕'));
  if (kind === 'history') historyDrawer(app, el, head);
  if (kind === 'comments') commentsDrawer(app, el, head);
  if (kind === 'chat') chatDrawer(app, el, head, !reopened);
  for (const i of el.querySelectorAll<HTMLInputElement>('[data-keep]')) {
    const k = kept.get(i.dataset.keep!);
    if (!k) continue;
    if (k.value && !i.value) i.value = k.value;
    if (k.focused) { i.focus(); if (k.at !== null) i.setSelectionRange(k.at, k.at); }
  }
}

async function historyDrawer(app: App, el: HTMLElement, head: (t: string, ...x: HTMLElement[]) => HTMLElement) {
  const pid = app.project!.id;
  const list = h('div', { class: 'pane-body' });
  el.replaceChildren(head('History', h('button', { class: 'icon-btn', title: 'Save a labelled version now', onclick: async () => {
    const label = await promptDialog('Save version', 'Label', 'Draft ' + new Date().toLocaleDateString(), 'Save');
    if (label === null) return;
    await app.saveNow();
    await store.takeSnapshot(pid, label || undefined);
    historyDrawer(app, el, head);
  } }, '＋ Save version')), list);
  const snaps = await store.listSnapshots(pid);
  if (!snaps.length) { list.append(h('p', { class: 'muted', style: 'padding:12px' }, 'No versions yet. Versions are saved automatically after successful compiles (at most every 5 minutes), before pulls/restores, and whenever you click “Save version”.')); return; }
  list.append(...snaps.map((s, i) => h('div', { class: 'list-item', onclick: () => showSnapshot(app, s, snaps[i + 1]) },
    h('div', null, new Date(s.time).toLocaleString(), s.label ? h('span', { class: 'tag' }, s.label) : null),
    h('div', { class: 'meta' }, `${timeAgo(s.time)} · ${Object.keys(s.files).length} files · ${s.auto ? 'auto' : 'manual'}`))));
}

function showSnapshot(app: App, s: store.Snapshot, prev?: store.Snapshot) {
  const current = app.fileRecord();
  const paths = [...new Set([...Object.keys(s.files), ...Object.keys(current)])].filter((p) => !p.startsWith('.overtheleaf/')).sort();
  const changed = paths.filter((p) => s.files[p] !== current[p] && (typeof s.files[p] === 'string' || typeof current[p] === 'string' || s.files[p] === undefined || current[p] === undefined));
  const sel = h('select', { class: 'input' }, (changed.length ? changed : paths).map((p) => h('option', { value: p }, p + (s.files[p] === undefined ? ' (not in version)' : current[p] === undefined ? ' (deleted since)' : ''))));
  const diffEl = h('pre', { class: 'diff' });
  const compareTo = h('select', { class: 'input', style: 'width:auto' }, h('option', { value: 'current' }, 'vs current'), prev ? h('option', { value: 'prev' }, 'vs previous version') : null);
  const render = () => {
    const p = sel.value;
    const other = compareTo.value === 'prev' && prev ? prev.files : current;
    const a = typeof (compareTo.value === 'prev' ? other[p] : s.files[p]) === 'string' ? String(compareTo.value === 'prev' ? other[p] ?? '' : s.files[p] ?? '') : '';
    const b = typeof (compareTo.value === 'prev' ? s.files[p] : other[p]) === 'string' ? String(compareTo.value === 'prev' ? s.files[p] ?? '' : other[p] ?? '') : '';
    const lines = T.diffLines(a, b);
    const out: HTMLElement[] = [];
    let sameRun: T.DiffLine[] = [];
    const flush = (end: boolean) => {
      if (sameRun.length > 6) {
        if (out.length) sameRun.slice(0, 3).forEach((l) => out.push(h('div', null, '  ' + l.text)));
        out.push(h('div', { class: 'gap' }, `  … ${sameRun.length - (out.length ? 3 : 0) - (end ? 0 : 3)} unchanged lines …`));
        if (!end) sameRun.slice(-3).forEach((l) => out.push(h('div', null, '  ' + l.text)));
      } else sameRun.forEach((l) => out.push(h('div', null, '  ' + l.text)));
      sameRun = [];
    };
    for (const l of lines) {
      if (l.type === 'same') { sameRun.push(l); continue; }
      flush(false);
      out.push(h('div', { class: l.type }, (l.type === 'add' ? '+ ' : '- ') + l.text));
    }
    flush(true);
    diffEl.replaceChildren(...(out.length ? out : [h('div', { class: 'gap' }, 'No differences')]));
  };
  sel.onchange = render;
  compareTo.onchange = render;
  render();
  modal(`Version — ${new Date(s.time).toLocaleString()}${s.label ? ' · ' + s.label : ''}`, h('div', null,
    h('p', { class: 'small muted' }, compareTo.value === 'current' ? 'Red = in this version, green = in the current project.' : ''),
    h('div', { class: 'row', style: 'margin-bottom:8px' }, sel, compareTo), diffEl), [
    { label: 'Label…', onClick: async () => { const l = await promptDialog('Label version', 'Label', s.label || ''); if (l !== null) { await store.labelSnapshot(s.id, l); s.label = l || undefined; } if (app.drawer === 'history') renderDrawer(app, 'history'); } },
    { label: 'Restore this file', onClick: async () => {
      const p = sel.value; const c = s.files[p];
      if (c === undefined) {
        // The file didn't exist in that version: restoring it means removing it.
        if (!(await confirmDialog('Not in this version', `${p} did not exist in this version. Delete it from the project?`, 'Delete', true))) return false;
        await app.removeFile(p, 'ui'); toast(`Removed ${p}`, 'success'); return;
      }
      app.setFile(p, c, 'ui'); toast(`Restored ${p}`, 'success');
    } },
    { label: 'Restore entire project', danger: true, onClick: async () => {
      if (!(await confirmDialog('Restore version', 'Replace all project files with this version? The current state is saved to History first.', 'Restore', true))) return false;
      await restoreSnapshot(app, s);
    } },
    { label: 'Close' },
  ], { wide: true });
}

export async function restoreSnapshot(app: App, s: store.Snapshot) {
  await app.saveNow();
  await store.takeSnapshot(app.project!.id, 'Before restore');
  for (const p of [...app.files.keys()]) if (!(p in s.files)) await app.removeFile(p, 'ui');
  for (const [p, c] of Object.entries(s.files)) app.setFile(p, c, 'ui');
  toast('Version restored', 'success');
  app.compile();
}

function commentsDrawer(app: App, el: HTMLElement, head: (t: string, ...x: HTMLElement[]) => HTMLElement) {
  const showResolved = (el as HTMLElement & { _showResolved?: boolean })._showResolved ?? false;
  const all = app.comments();
  const list = all.filter((c) => showResolved || !c.resolved).sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  const me = settings.get().displayName || settings.get().githubUser || 'Me';
  const update = (fn: (c: T.Comment) => void, id: string) => { const l = app.comments(); const c = l.find((x) => x.id === id); if (c) { fn(c); app.saveComments(l); } };
  el.replaceChildren(head(`Review (${all.filter((c) => !c.resolved).length})`,
    h('button', { class: `icon-btn ${showResolved ? 'active' : ''}`, title: 'Show resolved', onclick: () => { (el as HTMLElement & { _showResolved?: boolean })._showResolved = !showResolved; commentsDrawer(app, el, head); } }, '✓ resolved')),
    h('div', { class: 'pane-body' },
      trackedSection(app),
      h('div', { class: 'track-head' }, h('b', null, 'Comments')),
      list.length ? list.map((c) => {
        const content = app.files.get(c.path);
        const line = typeof content === 'string' ? T.reanchor(c, content) : c.line;
        const reply = h('input', { class: 'input', placeholder: 'Reply…', 'data-keep': `reply:${c.id}`, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && reply.value.trim()) { const text = reply.value.trim(); reply.value = ''; update((x) => x.replies.push({ author: me, text, time: Date.now() }), c.id); } } });
        return h('div', { class: `comment-card ${c.resolved ? 'resolved' : ''}` },
          h('div', { class: 'row' }, h('span', { class: 'who grow' }, c.author), h('span', { class: 'small muted' }, timeAgo(c.time))),
          h('div', { class: 'quote', title: 'Go to line', onclick: () => app.openFile(c.path, line) }, `${c.path}:${line}  ${c.anchor.trim()}`),
          h('div', null, c.text),
          ...c.replies.map((r) => h('div', { class: 'reply' }, h('b', null, r.author), ' ', r.text, h('span', { class: 'small muted' }, ' · ' + timeAgo(r.time)))),
          h('div', { style: 'margin-top:6px' }, reply),
          h('div', { class: 'row', style: 'margin-top:6px' },
            h('button', { class: 'btn', onclick: () => update((x) => (x.resolved = !x.resolved), c.id) }, c.resolved ? 'Reopen' : 'Resolve'),
            h('button', { class: 'icon-btn', onclick: () => app.saveComments(app.comments().filter((x) => x.id !== c.id)) }, 'Delete')));
      }) : h('p', { class: 'muted', style: 'padding:12px' }, 'No comments. Put the cursor on a line and click 💬 in the editor toolbar. Comments are stored in .overtheleaf/comments.json, so they sync through GitHub, live sessions and folder sync.'),
    ));
}

/** Tracked changes, per file, with accept/reject. */
function trackedSection(app: App): HTMLElement {
  const d = app.trackData();
  if (app.current) { const live = app.editor.trackChanges(); if (live.length) d.files[app.current] = live; else delete d.files[app.current]; }
  const entries = Object.entries(d.files).filter(([p, l]) => l.length && app.files.has(p)).sort(([a], [b]) => a.localeCompare(b));
  const total = entries.reduce((n, [, l]) => n + l.length, 0);
  const ago = (t: number) => timeAgo(t);
  const snip = (t: string) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > 90 ? x.slice(0, 87) + '…' : x || '(whitespace)'; };
  const all = (how: 'accept' | 'reject') => { for (const [p, l] of entries) app.resolveChanges(p, l.map((c) => c.id), how); };
  return h('div', { class: 'track-section' },
    h('div', { class: 'track-head row' },
      h('b', { class: 'grow' }, `Tracked changes${total ? ` (${total})` : ''}`),
      h('label', { class: 'check-row small', title: 'Keep your edits (and an agent’s) as suggestions' },
        h('input', { type: 'checkbox', checked: d.tracking, onchange: (e: Event) => app.setTracking((e.target as HTMLInputElement).checked) }), ' Track')),
    total ? h('div', { class: 'row', style: 'gap:6px;margin:4px 0 8px' },
      h('button', { class: 'btn small', onclick: () => all('accept') }, '✓ Accept all'),
      h('button', { class: 'btn small', onclick: () => all('reject') }, '✗ Reject all')) : null,
    ...entries.flatMap(([path, l]) => [
      h('div', { class: 'small muted', style: 'margin-top:6px' }, path),
      ...[...l].sort((a, b) => a.from - b.from).map((c) => {
        const content = app.files.get(path);
        const line = typeof content === 'string' ? content.slice(0, c.from).split('\n').length : 1;
        return h('div', { class: `change-card ${c.kind}` },
          h('div', { class: 'row' }, h('span', { class: 'who grow' }, c.author, h('span', { class: 'small muted' }, ` ${c.kind === 'ins' ? 'inserted' : 'deleted'} · ${ago(c.time)}`))),
          h('div', { class: `change-text ${c.kind}`, title: 'Go to the change', onclick: () => app.openFile(path, line) }, snip(c.text)),
          h('div', { class: 'row', style: 'gap:6px;margin-top:4px' },
            h('button', { class: 'btn small', onclick: () => app.resolveChanges(path, [c.id], 'accept') }, '✓ Accept'),
            h('button', { class: 'btn small', onclick: () => app.resolveChanges(path, [c.id], 'reject') }, '✗ Reject')));
      }),
    ]),
    !total ? h('p', { class: 'small muted' }, d.tracking ? 'Tracking is on. Edits will appear here as suggestions.' : 'Turn on ✎ Track to keep edits as suggestions that can be accepted or rejected. With an agent connected, its edits are tracked too.') : null);
}

function chatDrawer(app: App, el: HTMLElement, head: (t: string, ...x: HTMLElement[]) => HTMLElement, first = true) {
  const c = app.collab;
  if (!c) {
    el.replaceChildren(head('Chat'), h('div', { class: 'pane-body', style: 'padding:12px' }, h('p', { class: 'muted' }, 'Chat is available during a live session.'),
      h('button', { class: 'btn primary', onclick: () => (window as unknown as { otlDialogs: { share(): void } }).otlDialogs.share() }, 'Start or join a session')));
    return;
  }
  const msgs = h('div', { class: 'chat-msgs' }, c.chat.toArray().map((m) => h('div', { class: 'chat-msg' },
    h('div', { class: 'who', style: `color:${safeColor(m.color)}` }, m.name, h('span', { class: 'small muted' }, ' · ' + new Date(m.time).toLocaleTimeString())), h('div', { class: 'txt' }, m.text))));
  const input = h('input', { class: 'input', placeholder: 'Message…', 'data-keep': 'chat', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && input.value.trim()) { const text = input.value.trim(); input.value = ''; c.sendChat(text); } } });
  el.replaceChildren(head('Chat'), msgs, h('div', { class: 'chat-input' }, input));
  msgs.scrollTop = msgs.scrollHeight;
  if (first) input.focus(); // only when the chat is opened, not on every incoming message
}
