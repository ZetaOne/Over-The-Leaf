// Application core: project state, file operations (one code path for edits coming
// from the editor, agents, the local folder or collaborators), compile, and the workspace UI.
import { DriveSync, driveSignedIn, type DriveLink } from './gdrive';
import { forwardPoint, inversePoint } from './typst-sync';
import * as store from './store';
import { settings, isTextPath, safePath, isJunkPath, type Project, type FileContent } from './store';
import { Editor } from './editor';
import { PdfView } from './pdfview';
import { SyncTex } from './synctex';
import { ensureTexPackages } from './library';
import { compile as runCompile, forgetAux, initEngine, engineReady, type CompileOutput, type Diagnostic } from './compiler';
import { CollabSession } from './collab';
import { FolderSync, ensurePermission } from './localfolder';
import * as T from './texttools';
import * as RE from './richedit';
import { Coach } from './coach';
import { isMac, keyLabel, keyLabels } from './platform';
import type { Ctx, AppAction } from './shortcuts';
import { CHANGES_PATH, parseTrackData, trackEdit, type Change, type TrackData } from './track';
import { h, $, modal, promptDialog, confirmDialog, toast, menu, debounce, download } from './ui/dom';
import { THEMES } from './themes';
import { logoElement } from './logo';

type Source = 'editor' | 'agent' | 'disk' | 'collab' | 'ui' | 'drive';
type DrawerKind = 'history' | 'comments' | 'chat' | null;

export class App {
  project: Project | null = null;
  files = new Map<string, FileContent>();
  current: string | null = null;
  lastCompile: CompileOutput | null = null;
  synctex: SyncTex | null = null;
  collab: CollabSession | null = null;
  folder: FolderSync | null = null;
  private folderStarting: FolderSync | null = null;
  drive: DriveSync | null = null;
  compiling = false;
  editor!: Editor;
  pdf!: PdfView;
  drawer: DrawerKind = null;
  private expanded = new Set<string>();
  private pendingSaves = new Map<string, FileContent>();
  private lastAutoSnapshot = 0;
  private recompileAfter = false;
  private boundYText: unknown = null; // the Y.Text the editor is currently bound to (live session)
  private hooks: { drawer?: (k: DrawerKind) => void; dashboard?: () => void } = {};

  // DOM refs (workspace)
  root!: HTMLElement;
  private treeEl!: HTMLElement;
  private outlineEl!: HTMLElement;
  private pdfEl!: HTMLElement;
  private pdfEmpty!: HTMLElement;
  private logsEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private compileBtn!: HTMLButtonElement;
  private editorHost!: HTMLElement;
  private binaryHost!: HTMLElement;
  private edStatus!: HTMLElement;
  private drawerEl!: HTMLElement;
  private diagBadge!: HTMLElement;
  private zoomLabel!: HTMLElement;

  setHooks(h: App['hooks']) { this.hooks = h; }

  // ================= file model =================
  fileRecord(): Record<string, FileContent> { return Object.fromEntries(this.files); }

  // Saves run one batch after another: two overlapping batches could otherwise finish out of order
  // and leave an older version of a file in storage.
  private saveChain: Promise<void> = Promise.resolve();
  private saveFailed = false;
  private flushSaves = debounce(() => {
    if (!this.project || !this.pendingSaves.size) return;
    const pid = this.project.id;
    const batch = [...this.pendingSaves];
    this.pendingSaves.clear();
    this.saveChain = this.saveChain.then(async () => {
      for (const [p, c] of batch) await store.putFile(pid, p, c);
      this.saveFailed = false;
    }).catch((e) => {
      console.error(e);
      if (!this.saveFailed) toast(`Could not save to browser storage: ${e instanceof Error ? e.message : String(e)}`, 'error', 10000);
      this.saveFailed = true;
    });
  }, 400);

  /** Writes every pending change to browser storage and waits for it (before snapshots, pushes, exports). */
  async saveNow() { this.flushSaves.flush(); await this.saveChain; }

  /** The single entry point for changing a file. */
  setFile(path: string, content: FileContent, source: Source) {
    if (!this.project) return;
    const isNew = !this.files.has(path);
    const prev = this.files.get(path);
    if (prev === content) return;
    this.files.set(path, content);
    this.pendingSaves.set(path, content);
    this.flushSaves();
    if (source !== 'disk') this.folder?.write(path, content).catch((e) => console.warn(e));
    if (source !== 'drive') this.drive?.write(path, content);
    const editorIsLive = source === 'editor' && !!this.boundYText && this.boundYText === this.collab?.text(path);
    if (this.collab && source !== 'collab' && !editorIsLive) this.collab.setFile(path, content);
    // With track changes on, an agent's edits become suggestions to accept or reject.
    const trackAgent = source === 'agent' && this.trackData().tracking && typeof content === 'string' && typeof prev === 'string' && !path.startsWith('.overtheleaf/');
    if (source !== 'editor' && path === this.current && typeof content === 'string' && !(this.collab && this.collab.text(path))) {
      this.editor.replaceContent(content, trackAgent ? 'Agent' : undefined);
    } else if (trackAgent) {
      this.saveTrack(path, trackEdit(prev as string, content as string, this.trackData().files[path], 'Agent'));
    }
    if (source !== 'editor' && path === this.current && typeof content !== 'string') this.showFile(path);
    if (isNew) this.renderTree();
    if (/\.(tex|typ)$/.test(path)) this.renderOutlineSoon();
    if (path === T.COMMENTS_PATH) { this.refreshCommentMarkers(); this.hooks.drawer?.(this.drawer); }
    if (path === CHANGES_PATH) {
      if (source !== 'ui') this.applyTrackToEditor();
      if (this.drawer === 'comments') this.hooks.drawer?.('comments');
      return; // bookkeeping only: no recompile
    }
    this.scheduleAutoCompile();
    this.scheduleTypstPreview();
  }

  async removeFile(path: string, source: Source) {
    if (!this.project || !this.files.has(path)) return;
    this.files.delete(path);
    this.pendingSaves.delete(path);
    // After any save of this file already under way, or that save would bring the file back.
    const pid = this.project.id;
    this.saveChain = this.saveChain.then(() => store.deleteFile(pid, path)).catch((e) => console.error(e));
    await this.saveChain;
    if (source !== 'disk') this.folder?.remove(path);
    if (source !== 'drive') this.drive?.remove(path);
    if (this.collab && source !== 'collab') this.collab.deleteFile(path);
    this.editor.forget(path);
    if (path === this.project.mainFile && !this.renaming) {
      const next = store.guessMainFile(this.fileRecord());
      if (next) { await this.updateProject({ mainFile: next }); toast(`${next} is now the main file`, 'info'); }
    }
    if (this.current === path) {
      this.current = null;
      const next = this.project.mainFile && this.files.has(this.project.mainFile) ? this.project.mainFile : [...this.files.keys()].find(isTextPath);
      if (next) this.openFile(next); else this.showFile(null);
    }
    this.renderTree();
    this.renderOutlineSoon();
  }

  private renaming = false;

  async renamePath(from: string, to: string) {
    to = safePath(to);
    if (!this.project || !to || from === to) return;
    const moves = [...this.files.keys()].filter((p) => p === from || p.startsWith(from + '/'));
    for (const p of moves) {
      const np = to + p.slice(from.length);
      if (this.files.has(np)) { toast(`${np} already exists`, 'error'); return; }
    }
    // Comments and suggestions move with their file.
    this.flushTrack.flush();
    const cur = this.current, track = this.trackData(), comments = this.comments();
    let trackMoved = false, commentsMoved = false;
    this.renaming = true;
    try {
      for (const p of moves) {
        const np = to + p.slice(from.length);
        const c = this.files.get(p)!;
        this.setFile(np, c, 'ui');
        await this.removeFile(p, 'ui');
        if (this.project.mainFile === p) await this.updateProject({ mainFile: np });
        if (track.files[p]) { track.files[np] = track.files[p]; delete track.files[p]; trackMoved = true; }
        for (const cm of comments) if (cm.path === p) { cm.path = np; commentsMoved = true; }
      }
    } finally { this.renaming = false; }
    if (trackMoved) this.setFile(CHANGES_PATH, JSON.stringify(track, null, 1), 'ui');
    if (commentsMoved) this.saveComments(comments);
    if (cur && moves.includes(cur)) this.openFile(to + cur.slice(from.length));
    this.renderTree();
  }

  async updateProject(patch: Partial<Project>) {
    if (!this.project) return;
    Object.assign(this.project, patch);
    await store.saveProject(this.project);
    if (this.collab && (patch.mainFile || patch.engine)) {
      if (patch.mainFile) this.collab.meta.set('mainFile', patch.mainFile);
      if (patch.engine) this.collab.meta.set('engine', patch.engine);
    }
    this.renderTopbarInfo();
  }

  // ================= project lifecycle =================
  private openSeq = 0;

  async openProject(id: string) {
    const seq = ++this.openSeq;
    await this.closeProject();
    const p = await store.getProject(id);
    if (seq !== this.openSeq) return; // another project was opened meanwhile
    if (!p) { toast('Project not found', 'error'); this.hooks.dashboard?.(); return; }
    const list = await store.listFiles(id);
    if (seq !== this.openSeq) return;
    this.project = p;
    for (const f of list) this.files.set(f.path, f.content);
    if (!this.files.size) this.files.set('main.tex', '');
    location.hash = `#/project/${id}`;
    this.buildWorkspace();
    const first = this.files.has(p.mainFile) ? p.mainFile : [...this.files.keys()].find((f) => /\.(tex|typ)$/.test(f)) || [...this.files.keys()][0];
    for (const dir of new Set([...this.files.keys()].map((f) => f.split('/').slice(0, -1).join('/')).filter(Boolean))) {
      if (first?.startsWith(dir + '/')) this.expanded.add(dir);
    }
    this.openFile(first);
    this.renderTree();
    this.renderOutline();
    // Re-attach a linked local folder if permission is still granted.
    const handle = await store.getHandle(id);
    if (seq !== this.openSeq) return;
    if (handle && (await ensurePermission(handle, false))) this.startFolderSync(handle, false);
    else if (handle) this.setStatus('Linked folder needs permission — click “Folder” to reconnect');
    if (p.drive) {
      if (driveSignedIn()) this.startDriveSync(p.drive);
      else this.setStatus('Google Drive link needs sign-in — click “Drive” to reconnect');
    }
    if (p.collabRoom) this.setStatus('This project was shared. Use Share → Rejoin to reconnect to collaborators.');
    // Warm up the engine, then compile once.
    this.compile();
  }

  async closeProject() {
    this.flushTrack.flush();
    this.flushSaves.flush();
    this.folder?.stop();
    this.folder = null;
    this.drive?.flush();
    this.drive?.stop();
    this.drive = null;
    this.collab?.destroy();
    this.collab = null;
    this.project = null;
    this.files.clear();
    this.current = null;
    this.lastCompile = null;
    this.synctex = null;
    this.editor?.dropCache();
    this.pdf?.clear();
    this.expanded.clear();
    for (const { url } of this.imageUrls.values()) URL.revokeObjectURL(url);
    this.imageUrls.clear();
    if (this.binaryUrl) { URL.revokeObjectURL(this.binaryUrl); this.binaryUrl = null; }
  }

  // ================= editor / files UI =================
  openFile(path: string | undefined, line?: number) {
    if (!path || !this.files.has(path)) return;
    this.flushTrack?.flush();
    this.current = path;
    this.showFile(path);
    if (line) this.editor.gotoLine(line);
    this.collab?.setActiveFile(path);
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) this.expanded.add(parts.slice(0, i).join('/'));
    this.renderTree();
    this.applyDiagnosticsToEditor();
    this.refreshCommentMarkers();
    this.applyTrackToEditor();
    this.refreshFormatBar();
    this.coach.refresh();
  }

  private showFile(path: string | null) {
    const content = path ? this.files.get(path) : undefined;
    if (path && typeof content === 'string') {
      this.binaryHost.classList.add('hidden');
      this.editorHost.classList.remove('hidden');
      const ytext = this.collab?.text(path);
      this.boundYText = ytext || null;
      this.editor.open(path, content, ytext ? { ytext, awareness: this.collab!.awareness } : {});
      this.updateEditorStatus();
    } else {
      this.editorHost.classList.add('hidden');
      this.binaryHost.classList.remove('hidden');
      this.binaryHost.replaceChildren();
      if (this.binaryUrl) { URL.revokeObjectURL(this.binaryUrl); this.binaryUrl = null; }
      if (!path || !content) { this.binaryHost.append(h('p', { class: 'muted' }, 'No file open')); return; }
      const ext = path.split('.').pop()!.toLowerCase();
      const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', pdf: 'application/pdf' } as Record<string, string>)[ext];
      if (mime?.startsWith('image/')) {
        const url = this.binaryUrl = URL.createObjectURL(new Blob([content as BlobPart], { type: mime }));
        this.binaryHost.append(h('img', { src: url, alt: path }));
      } else if (mime === 'application/pdf') {
        const url = this.binaryUrl = URL.createObjectURL(new Blob([content as BlobPart], { type: mime }));
        this.binaryHost.append(h('iframe', { src: url, style: 'width:100%;height:100%;border:0' }));
      }
      this.binaryHost.append(h('div', { class: 'muted' }, `${path} — ${((content as Uint8Array).byteLength / 1024).toFixed(1)} KB (binary file)`),
        h('button', { class: 'btn', onclick: () => download(path.split('/').pop()!, content as BlobPart) }, 'Download'));
    }
  }

  private updateEditorStatus = debounce(() => {
    if (!this.current || !this.edStatus) return;
    const content = this.files.get(this.current);
    const wc = typeof content !== 'string' ? null : this.current.endsWith('.tex') ? T.wordCount(content) : this.current.endsWith('.typ') ? T.typstWordCount(content) : null;
    this.edStatus.replaceChildren(...[
      h('span', null, this.current),
      h('span', null, `Ln ${this.editor.cursorLine()}`),
      wc ? h('span', { title: 'Approximate word count of this file (main text, excluding commands and maths)' }, `${wc.words} words`) : null,
      h('span', { class: 'grow' }),
      this.editor.tracking || this.editor.trackChanges().length ? h('span', { class: 'track-status', title: 'Open 💬 Review to accept or reject changes', onclick: () => { if (this.drawer !== 'comments') this.toggleDrawer('comments'); } },
        `${this.editor.tracking ? '✎ Tracking changes' : '✎ Suggestions'}${this.editor.trackChanges().length ? ` · ${this.editor.trackChanges().length}` : ''}`) : null,
      this.folder ? h('span', { title: 'Synced with a folder on disk' }, '📁 folder sync') : null,
      this.drive ? h('span', { title: this.drive.lastError || `Google Drive: ${this.drive.link.folderName}` , style: this.drive.status === 'error' || this.drive.status === 'signin' ? 'color:var(--danger)' : '' },
        { idle: '☁ Drive synced', syncing: '☁ syncing…', error: '☁ Drive error', signin: '☁ Drive: sign in' }[this.drive.status]) : null,
      this.collab ? h('span', null, `👥 ${this.collab.peers().length} online`) : null,
      h('span', null, settings.get().keymap !== 'default' ? settings.get().keymap.toUpperCase() : ''),
    ].filter((x): x is HTMLSpanElement => !!x));
  }, 150);

  // ================= compile =================
  private scheduleAutoCompile = debounce(() => {
    if (settings.get().autoCompile && this.project && !this.isTypst) this.compile();
  }, settings.get().autoCompileDelay);
  // Typst compiles in milliseconds, so its preview follows typing live.
  private scheduleTypstPreview = debounce(() => { if (this.project && this.isTypst && settings.get().typstLive) this.compile(); }, 250);

  async compile() {
    if (!this.project) return;
    if (this.compiling) { this.recompileAfter = true; return; }
    this.compiling = true;
    this.editsSinceCompile = 0;
    this.compileBtn.disabled = true;
    this.compileBtn.textContent = 'Compiling…';
    const showProgress = !this.isTypst && !engineReady();
    if (showProgress && !this.lastCompile) this.renderPdfEmpty('loading');
    const project = this.project;
    try {
      let extraFiles: Record<string, FileContent> | undefined;
      if (project.texPackages?.length && !this.isTypst) {
        const missing = await ensureTexPackages(settings.get().libraryRepo.trim(), project.texPackages);
        if (missing.length) toast(`TeX packages not available in this browser: ${missing.join(', ')} (set your template library in Settings → GitHub)`, 'error');
        extraFiles = (await store.loadTexPackages(project.texPackages)).files;
      }
      const out = await runCompile({ files: this.fileRecord(), mainFile: project.mainFile, engine: project.engine, draft: settings.get().draftMode, cacheKey: project.id, extraFiles },
        (msg, pct, loaded, total) => {
          const startup = pct !== undefined || /^Starting TeX engine/.test(msg);
          this.setStatus(startup ? 'One-time download of TeX Live; later runs work offline' : msg);
          if (pct !== undefined) { this.updateProgress(pct); this.showDownload(pct, loaded, total); }
          else if (/^Starting TeX engine|fetching the/.test(msg)) this.showDownload();
          else if (/^Compiling/.test(msg)) this.hideDownload();
        });
      if (this.project !== project) return;
      this.lastCompile = out;
      const errors = out.diagnostics.filter((d) => d.severity === 'error').length;
      const warnings = out.diagnostics.filter((d) => d.severity === 'warning').length;
      if (out.pdf?.byteLength) {
        this.pdfEmpty.classList.add('hidden');
        await this.pdf.load(out.pdf);
        this.synctex = out.synctex ? await SyncTex.fromGzip(out.synctex) : null;
      } else if (!this.pdf.pageCount) this.renderPdfEmpty('failed');
      this.setStatus(`${out.success ? 'Compiled' : 'Failed'} in ${out.durationMs < 1000 ? `${Math.max(1, Math.round(out.durationMs))} ms` : `${(out.durationMs / 1000).toFixed(1)}s`}` + (errors ? ` · ${errors} error(s)` : '') + (warnings ? ` · ${warnings} warning(s)` : ''));
      this.diagBadge.textContent = String(errors || warnings || '');
      this.diagBadge.className = `badge ${errors ? '' : 'warn'} ${errors || warnings ? '' : 'hidden'}`;
      this.renderLogs();
      if (errors && !out.success) this.toggleLogs(true);
      this.applyDiagnosticsToEditor();
      if (out.success && Date.now() - this.lastAutoSnapshot > 5 * 60_000) {
        this.lastAutoSnapshot = Date.now();
        this.saveNow().then(() => store.takeSnapshot(project.id, undefined, true));
      }
    } catch (e) {
      this.setStatus('Engine error: ' + (e instanceof Error ? e.message : String(e)));
      this.renderPdfEmpty('engine-error', e instanceof Error ? e.message : String(e));
    } finally {
      this.hideDownload();
      this.compiling = false;
      this.compileBtn.disabled = false;
      this.compileBtn.textContent = 'Recompile';
      this.coach.refresh();
      if (this.recompileAfter) { this.recompileAfter = false; this.compile(); }
    }
  }

  private applyDiagnosticsToEditor() {
    if (!this.current || !this.editor) return;
    const ds = (this.lastCompile?.diagnostics || []).filter((d) => d.file === this.current);
    this.editor.setDiagnostics(ds);
  }

  /** Marker positions for Typst PDF ↔ source jumps (an instrumented compile, a few ms to ~100 ms). */
  private typstPointsCache: { key: string; points: Promise<import('./typst-sync').SyncPoint[]> } | null = null;
  private async typstPoints() {
    if (!this.project) return [];
    const files = this.fileRecord();
    // Reuse the positions until a .typ source changes (a long deck takes a second or two to instrument).
    const key = this.project.mainFile + '\0' + Object.entries(files).filter(([p, c]) => p.endsWith('.typ') && typeof c === 'string').map(([p, c]) => `${p}\0${c}`).join('\0');
    if (this.typstPointsCache?.key !== key) {
      const { typstSyncPoints } = await import('./typst');
      this.typstPointsCache = { key, points: typstSyncPoints(files, this.project.mainFile) };
    }
    return this.typstPointsCache.points;
  }

  private get isTypst() { return !!this.project && (this.project.engine === 'typst' || this.project.mainFile.endsWith('.typ')); }

  async syncToPdf() {
    if (this.isTypst && this.current) {
      // Typst has no SyncTeX: ask an instrumented compile where this line landed (typst-sync.ts)…
      const pt = forwardPoint(await this.typstPoints(), this.current, this.editor.cursorLine());
      if (pt) return this.pdf.highlight([(await this.pdf.lineRect(pt.page, pt.x, pt.y)) ?? { page: pt.page, x: pt.x, y: pt.y - 1, w: 220, h: 12 }]);
      // …or, if that compile fails, look for the words of the cursor line in the PDF text.
      const line = this.editor.lineText(this.editor.cursorLine());
      const plain = line.replace(/\$[^$]*\$/g, ' ').replace(/#[a-zA-Z.-]+(\([^)]*\))?/g, ' ').replace(/[*_=`@<>\[\]{}\\]/g, ' ').replace(/\s+/g, ' ').trim();
      const words = plain.split(' ');
      for (let n = Math.min(words.length, 6); n >= 2; n--) {
        for (let i = 0; i + n <= words.length; i++) {
          const r = await this.pdf.findText(words.slice(i, i + n).join(' '));
          if (r) return this.pdf.highlight([r]);
        }
      }
      return toast('No matching text in the PDF for this line', 'info');
    }
    if (!this.synctex || !this.current) return toast('Compile first to enable SyncTeX', 'info');
    const rects = this.synctex.forward(this.current, this.editor.cursorLine());
    if (!rects.length) return toast('No matching location in the PDF', 'info');
    this.pdf.highlight(rects);
  }

  private async inverseSearch(page: number, x: number, y: number) {
    if (this.isTypst) {
      const pt = inversePoint(await this.typstPoints(), page, x, y);
      if (pt && this.files.has(pt.file)) return this.openFile(pt.file, pt.line);
      // Fallback: find the clicked PDF line's text in the Typst sources.
      const text = (await this.pdf.textAt(page, x, y)).replace(/\s+/g, ' ').trim();
      const words = text.split(' ').filter((w) => w.length > 1);
      const typ = [...this.files.entries()].filter(([p, c]) => p.endsWith('.typ') && typeof c === 'string') as [string, string][];
      for (let n = Math.min(words.length, 5); n >= 1; n--) {
        for (let i = 0; i + n <= words.length; i++) {
          const phrase = words.slice(i, i + n).join(' ');
          if (phrase.length < 4) continue;
          for (const [p, c] of typ) {
            const at = c.indexOf(phrase);
            if (at >= 0) return this.openFile(p, c.slice(0, at).split('\n').length);
          }
        }
      }
      return toast('Could not locate this text in the sources', 'info');
    }
    const loc = this.synctex?.inverse(page, x, y);
    if (!loc) return;
    if (!this.files.has(loc.file)) return toast(`Source ${loc.file} is not in the project`, 'info');
    this.openFile(loc.file, loc.line);
  }

  // ================= local folder =================
  async startFolderSync(handle: FileSystemDirectoryHandle, firstLink: boolean) {
    if (!this.project) return;
    this.folder?.stop();
    const fs = new FolderSync(handle, (changes) => {
      for (const [p, c] of changes) {
        if (c === null) this.removeFile(p, 'disk');
        else this.setFile(p, c, 'disk');
      }
      this.setStatus(`Picked up ${changes.size} change(s) from disk`);
    }, `otl-folder-base:${this.project.id}`);
    this.folderStarting = fs;
    let preferDisk = false;
    if (firstLink) {
      const disk = await (await import('./localfolder')).readFolder(handle);
      if (disk.size) {
        preferDisk = await confirmDialog('Folder is not empty',
          `“${handle.name}” already contains ${disk.size} file(s). Load them into this project (disk wins), or write the project into the folder (project wins)?`,
          'Load from folder');
      }
    }
    const project = this.project;
    const disk = await fs.start(this.fileRecord(), preferDisk);
    // The project was closed or another folder linked while the folder was being read.
    if (this.project !== project || this.folderStarting !== fs) { fs.stop(); return; }
    if (preferDisk) for (const [p, e] of disk) this.setFile(p, e.content, 'disk');
    this.folder = fs;
    await store.saveHandle(this.project.id, handle);
    this.setStatus(`Syncing with folder “${handle.name}”`);
    this.updateEditorStatus();
  }

  // ================= Google Drive =================
  /** Start syncing with a linked Drive folder; `prefer` settles clashes on the first link. */
  async startDriveSync(link: DriveLink, prefer: 'local' | 'drive' = 'local') {
    if (!this.project) return;
    this.drive?.stop();
    const project = this.project;
    const saveLink = debounce(() => { if (this.project === project) { project.drive = ds.link; store.saveProject(project); } }, 500);
    const ds = new DriveSync(link, (changes) => {
      // A sync that was already running when this project was closed or unlinked: its changes are not for the open project.
      if (this.project !== project || this.drive !== ds) return;
      for (const [p, c] of changes) {
        if (c === null) this.removeFile(p, 'drive');
        else this.setFile(p, c, 'drive');
      }
      this.setStatus(`Picked up ${changes.size} change(s) from Google Drive`);
    }, saveLink, () => this.updateEditorStatus(), (p) => (this.project === project ? this.files.get(p) : undefined));
    this.drive = ds;
    project.drive = link;
    await store.saveProject(project);
    this.updateEditorStatus();
    await ds.start(this.fileRecord(), prefer);
    if (ds.status === 'idle') this.setStatus(`Synced with Google Drive folder “${link.folderName}”`);
    else if (ds.lastError) toast(ds.lastError, 'error', 8000);
  }

  async stopDriveSync() {
    if (!this.project) return;
    await this.drive?.flush();
    this.drive?.stop();
    this.drive = null;
    delete this.project.drive;
    await store.saveProject(this.project);
    this.setStatus('Google Drive unlinked (the Drive folder is kept)');
    this.updateEditorStatus();
  }

  async stopFolderSync() {
    if (!this.project) return;
    this.folder?.stop();
    this.folder = null;
    this.folderStarting = null;
    await store.saveHandle(this.project.id, null);
    this.setStatus('Folder unlinked');
    this.updateEditorStatus();
  }

  // ================= collaboration =================
  startCollab(room: string, password: string, host: boolean, onReady?: () => void) {
    if (!this.project) return;
    this.collab?.destroy();
    const session = new CollabSession(room, password);
    this.collab = session;
    if (host) session.seed(this.fileRecord(), { mainFile: this.project.mainFile, engine: this.project.engine, name: this.project.name });
    session.onFilesChanged((changes) => {
      for (const [p, c] of changes) {
        if (c === null) this.removeFile(p, 'collab');
        else if (this.files.get(p) !== c) this.setFile(p, c, 'collab');
      }
      // The shared text for the open file arrived after the editor opened it: bind now.
      if (this.current && changes.has(this.current) && this.collab?.text(this.current) && this.boundYText !== this.collab.text(this.current)) {
        this.showFile(this.current);
      }
    });
    session.meta.observe(() => {
      const mf = session.meta.get('mainFile') as string | undefined;
      const en = session.meta.get('engine') as store.Engine | undefined;
      if (this.project && ((mf && mf !== this.project.mainFile) || (en && en !== this.project.engine))) {
        Object.assign(this.project, mf ? { mainFile: mf } : {}, en ? { engine: en } : {});
        store.saveProject(this.project);
        this.renderTree();
        this.renderTopbarInfo();
      }
    });
    session.awareness.on('change', () => { this.renderTree(); this.updateEditorStatus(); this.renderPresence(); });
    session.chat.observe(() => { if (this.drawer === 'chat') this.hooks.drawer?.('chat'); else this.setStatus('💬 New chat message'); });
    this.updateProject({ collabRoom: `${room}#${password}` });
    if (this.current) this.showFile(this.current); // rebind editor to the shared text
    this.renderPresence();
    onReady?.();
  }

  stopCollab() {
    this.collab?.destroy();
    this.collab = null;
    this.boundYText = null;
    this.updateProject({ collabRoom: undefined });
    if (this.current) this.showFile(this.current);
    this.renderPresence();
  }

  // ================= comments =================
  comments(): T.Comment[] { return T.parseComments(this.files.get(T.COMMENTS_PATH)); }
  saveComments(list: T.Comment[]) { this.setFile(T.COMMENTS_PATH, JSON.stringify(list, null, 2), 'ui'); }
  addComment(path: string, line: number, text: string, author?: string): T.Comment {
    const content = this.files.get(path);
    if (typeof content !== 'string') throw new Error(`${path} is not a text file`);
    const c: T.Comment = {
      id: store.uid(), path, line, anchor: content.split('\n')[line - 1] ?? '', text,
      author: author || settings.get().displayName || settings.get().githubUser || 'Me', time: Date.now(), replies: [],
    };
    this.saveComments([...this.comments(), c]);
    return c;
  }
  refreshCommentMarkers() {
    if (!this.current || !this.editor) return;
    const content = this.files.get(this.current);
    if (typeof content !== 'string') return;
    this.editor.setCommentLines(this.comments().filter((c) => c.path === this.current && !c.resolved).map((c) => T.reanchor(c, content)));
  }

  // ================= track changes =================
  trackData(): TrackData { return parseTrackData(this.files.get(CHANGES_PATH)); }
  me() { return settings.get().displayName || settings.get().githubUser || 'Me'; }
  /** Store one file's changes in .overtheleaf/changes.json. */
  saveTrack(path: string, list: Change[], tracking?: boolean) {
    const d = this.trackData();
    if (tracking !== undefined) d.tracking = tracking;
    // Deletions keep a little context, so they can be found again if the file is edited elsewhere.
    const doc = this.files.get(path);
    const withCtx = typeof doc === 'string' ? list.map((c) => (c.kind === 'del' ? { ...c, ctx: [doc.slice(Math.max(0, c.from - 24), c.from), doc.slice(c.from, c.from + 24)] as [string, string] } : c)) : list;
    if (list.length) d.files[path] = withCtx; else delete d.files[path];
    if (!d.tracking && !Object.keys(d.files).length && !this.files.has(CHANGES_PATH)) return;
    this.setFile(CHANGES_PATH, JSON.stringify(d, null, 1), 'ui');
  }
  private applyTrackToEditor() {
    if (!this.editor || !this.current) return;
    const d = this.trackData();
    if (this.editor.tracking !== d.tracking) this.editor.setTracking(d.tracking, this.me());
    this.editor.setTrackChanges(d.files[this.current]);
    this.trackBtn?.classList.toggle('active', d.tracking);
    this.updateEditorStatus();
  }
  setTracking(on: boolean) {
    this.editor.setTracking(on, this.me());
    const d = this.trackData();
    d.tracking = on;
    this.setFile(CHANGES_PATH, JSON.stringify(d, null, 1), 'ui');
    this.trackBtn?.classList.toggle('active', on);
    this.updateEditorStatus();
    toast(on ? 'Track changes is on: your edits are kept as suggestions to accept or reject' : 'Track changes is off', 'info');
  }
  /** Accept or reject changes in any file (opens it first, so the edit goes through the editor). */
  resolveChanges(path: string, ids: string[], how: 'accept' | 'reject') {
    if (this.current !== path) this.openFile(path);
    if (this.current !== path) return;
    if (how === 'accept') this.editor.acceptChanges(ids); else this.editor.rejectChanges(ids);
  }
  private imageUrls = new Map<string, { data: FileContent; url: string }>();
  private binaryUrl: string | null = null;
  private fileUrl(path: string): string | null {
    const p = path.replace(/^\.\//, '');
    const data = this.files.get(p);
    if (!data || typeof data === 'string') return null;
    const hit = this.imageUrls.get(p);
    if (hit?.data === data) return hit.url;
    if (hit) URL.revokeObjectURL(hit.url);
    const type = /\.svg$/i.test(p) ? 'image/svg+xml' : /\.jpe?g$/i.test(p) ? 'image/jpeg' : /\.gif$/i.test(p) ? 'image/gif' : /\.webp$/i.test(p) ? 'image/webp' : 'image/png';
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
    this.imageUrls.set(p, { data, url });
    return url;
  }
  setVisual(on: boolean) {
    settings.set({ visualMode: on });
    this.editor.setVisual(on);
    this.visualBtn?.classList.toggle('active', on);
    this.coach.refresh();
    if (on && this.current && !/\.(tex|ltx)$/.test(this.current)) toast('Visual mode applies to LaTeX (.tex) files', 'info');
  }

  // ================= workspace UI =================
  buildWorkspace() {
    const app = $('#app');
    this.treeEl = h('div', { class: 'tree' });
    this.outlineEl = h('div', { class: 'pane-body' });
    this.editorHost = h('div', { id: 'editor' });
    this.binaryHost = h('div', { class: 'binary-view hidden' });
    this.edStatus = h('div', { class: 'editor-status' });
    this.pdfEl = h('div');
    this.pdfEmpty = h('div', { class: 'pdf-empty' });
    this.logsEl = h('div', { class: 'logs hidden' });
    this.statusEl = h('span', { class: 'status-text' });
    this.drawerEl = h('div', { class: 'pane drawer hidden' });
    this.diagBadge = h('span', { class: 'badge hidden' });
    this.zoomLabel = h('span', { class: 'small muted', style: 'min-width:42px;text-align:center' }, '100%');
    this.compileBtn = h('button', { class: 'btn primary', 'data-coach': 'compile', title: `Compile (${keyLabels('Mod-s', 'Mod-Enter')})`, onclick: () => this.compile() }, 'Recompile');

    const sidebar = h('div', { class: 'pane sidebar' },
      h('div', { class: 'pane-head' },
        h('span', { class: 'title grow' }, 'Files'),
        h('button', { class: 'icon-btn', title: 'New file', onclick: () => this.newFileDialog() }, '＋📄'),
        h('button', { class: 'icon-btn', title: 'New folder', onclick: () => this.newFolderDialog() }, '＋📁'),
        h('button', { class: 'icon-btn', title: 'Upload files', onclick: () => this.uploadDialog() }, '⤒'),
      ),
      h('div', { class: 'pane-body', ondragover: (e: DragEvent) => e.preventDefault(), ondrop: (e: DragEvent) => this.onDropFiles(e, '') }, this.treeEl),
      h('div', { class: 'outline' }, h('div', { class: 'pane-head' }, h('span', { class: 'title' }, 'Outline')), this.outlineEl),
    );

    const COACH: Record<string, string> = { itemize: 'bullets', enumerate: 'numbers', typfmt: 'formatTypst' };
    const fmt = (label: string, title: string, fn: () => void, cls = '', key?: string) => {
      const b = h('button', { class: `icon-btn fmt-btn ${cls}`, title, 'data-coach': key ? COACH[key] || key : undefined, onmousedown: (e: Event) => e.preventDefault(), onclick: fn }, label);
      if (key) this.fmtButtons[key] = b;
      return b;
    };
    const isTyp = () => !!this.current?.endsWith('.typ');
    this.styleBtn = h('button', { class: 'icon-btn style-picker', title: `Paragraph style (${keyLabel('Mod-Alt-0')} … 4)`, 'data-coach': 'style', onmousedown: (e: Event) => e.preventDefault(), onclick: (e: Event) => this.styleMenu(e.currentTarget as HTMLElement) }, 'Normal text', h('span', { class: 'caret' }, '▾'));
    this.fmtBar = h('div', { class: 'fmt-bar' },
      fmt('↶', `Undo (${keyLabel('Mod-z')})`, () => this.editor.undo(), '', 'undo'),
      fmt('↷', `Redo (${keyLabel(isMac ? 'Mod-Shift-z' : 'Mod-y')})`, () => this.editor.redo(), '', 'redo'),
      h('span', { class: 'vsep' }),
      this.styleBtn,
      h('span', { class: 'vsep' }),
      fmt('B', `Bold (${keyLabel('Mod-b')})`, () => this.editor.toggleFormat('bold'), 'b', 'bold'),
      fmt('I', `Italic (${keyLabel('Mod-i')})`, () => this.editor.toggleFormat('italic'), 'i', 'italic'),
      fmt('U', `Underline (${keyLabel('Mod-u')})`, () => this.editor.toggleFormat('underline'), 'u', 'underline'),
      fmt('T', 'Monospace / code', () => this.editor.toggleFormat('mono'), 'tt', 'mono'),
      fmt('🔗', `Link (${keyLabel('Mod-k')})`, () => this.linkDialog(), '', 'link'),
      fmt('A', 'Text colour', () => this.colorMenu(this.fmtButtons.color), 'color', 'color'),
      fmt('🖍', 'Highlight', () => this.highlight(), 'hl', 'highlight'),
      h('span', { class: 'vsep' }),
      fmt('•≡', `Bulleted list (${keyLabel('Mod-Shift-8')})`, () => this.editor.list('itemize'), '', 'itemize'),
      fmt('1≡', `Numbered list (${keyLabel('Mod-Shift-7')})`, () => this.editor.list('enumerate'), '', 'enumerate'),
      h('span', { class: 'vsep' }),
      fmt('∑', 'Inline maths', () => this.editor.wrap('$', '$'), '', 'inlineMath'),
      fmt('∫∫', 'Display maths', () => (isTyp() ? this.editor.wrap('$ ', ' $') : this.editor.wrap('\\begin{equation}\n  ', '\n\\end{equation}')), '', 'displayMath'),
      fmt('√x', `Equation editor (${keyLabel('Alt-=')})`, () => this.editMath(), '', 'mathEditor'),
      fmt('Ω', 'Symbol palette', () => this.symbolPalette(), '', 'symbols'),
      h('span', { class: 'vsep' }),
      fmt('🖼', 'Insert image (or drag/paste an image into the text)', () => this.insertFigure(), 'labelled', 'image'),
      fmt('▦', 'Insert or edit a table', () => this.tableEditor(), 'labelled', 'table'),
      fmt('📚', 'Insert citation', () => this.citePicker(), 'labelled', 'cite'),
      fmt('🏷', 'Insert cross-reference', () => this.refPicker(), 'labelled', 'ref'),
      fmt('⇆', 'Format Typst code (Shift+Alt+F)', () => (isTyp() ? this.editor.formatTypst() : toast('Formatting is available for Typst (.typ) files', 'info')), '', 'typfmt'),
    );
    const editorPane = h('div', { class: 'pane editor-pane' },
      h('div', { class: 'pane-head' },
        fmt('💬', 'Comment on this line', () => this.commentOnLine(), '', 'lineComment'),
        fmt('🔍', `Find & replace (${keyLabel('Mod-f')})`, () => this.editor.search(), '', 'find'),
        h('span', { class: 'vsep' }),
        this.visualBtn = h('button', { class: `icon-btn ${settings.get().visualMode ? 'active' : ''}`, 'data-coach': 'visual', title: `Visual mode: show headings, formatting, lists, maths and images as they will look (LaTeX) — ${keyLabel('Mod-Shift-e')}`, onclick: () => this.setVisual(!settings.get().visualMode) }, '👁 Visual'),
        this.trackBtn = h('button', { class: 'icon-btn', 'data-coach': 'track', title: 'Track changes: keep edits as suggestions to accept or reject', onclick: () => this.setTracking(!this.trackData().tracking) }, '✎ Track'),
        h('span', { class: 'grow' }),
        h('button', { class: 'icon-btn', 'data-coach': 'syncToPdf', title: `Go to PDF location (SyncTeX) — ${keyLabel('Mod-Alt-ArrowRight')}`, onclick: () => this.syncToPdf() }, '→ PDF'),
      ),
      this.fmtBar,
      this.editorHost, this.binaryHost, this.edStatus,
    );

    const pdfPane = h('div', { class: `pane pdf-pane ${settings.get().pdfDark ? 'pdf-dark' : ''}` },
      h('div', { class: 'pane-head' },
        h('button', { class: 'icon-btn', title: 'Logs and errors', onclick: () => this.toggleLogs() }, '⚠ Logs ', this.diagBadge),
        h('span', { class: 'vsep' }),
        h('button', { class: 'icon-btn', title: 'Zoom out', onclick: () => this.pdf.zoomBy(1 / 1.15) }, '−'),
        this.zoomLabel,
        h('button', { class: 'icon-btn', title: 'Zoom in', onclick: () => this.pdf.zoomBy(1.15) }, '+'),
        h('button', { class: 'icon-btn', title: 'Fit width', onclick: () => this.pdf.setZoom('fit-width') }, '↔'),
        h('button', { class: 'icon-btn', title: 'Fit page', onclick: () => this.pdf.setZoom('fit-page') }, '⤢'),
        h('span', { class: 'vsep' }),
        h('button', { class: 'icon-btn', title: 'Dark PDF', onclick: (e: Event) => {
          settings.set({ pdfDark: !settings.get().pdfDark });
          pdfPane.classList.toggle('pdf-dark', settings.get().pdfDark);
          (e.currentTarget as HTMLElement).classList.toggle('active', settings.get().pdfDark);
        } }, '◐'),
        h('span', { class: 'grow' }),
        h('span', { class: 'small muted' }, 'Double-click PDF → source'),
        h('button', { class: 'icon-btn', title: 'Download PDF', onclick: () => this.downloadPdf() }, '⤓ PDF'),
      ),
      this.pdfEmpty, this.pdfEl, this.logsEl,
    );

    this.shortcutsHost = h('div', { class: 'pane shortcuts-dock hidden' });
    const ws = h('div', { class: 'workspace' }, sidebar, splitter(sidebar, 'left'), editorPane, splitter(editorPane, 'left'), pdfPane, this.drawerEl, this.shortcutsHost);
    const top = this.buildTopbar();
    app.replaceChildren(top, ws);
    this.root = ws;

    this.editor?.destroy();
    this.editor = new Editor(this.editorHost, {
      labels: () => T.labels(this.fileRecord()),
      citeKeys: () => T.citeKeys(this.fileRecord()),
      files: () => [...this.files.keys()],
      bib: () => this.bibMap(),
      labelMap: () => this.labelMap(),
      go: (file, at, key) => {
        const c = this.files.get(file);
        if (typeof c !== 'string') return;
        if (at < 0 && key) at = Math.max(0, c.search(new RegExp(`@\\w+\\s*\\{\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*,`)));
        this.openFile(file, c.slice(0, Math.max(0, at)).split('\n').length);
      },
    });
    this.editor.onChange = (path, content) => { this.setFile(path, content, 'editor'); this.updateEditorStatus(); this.editsSinceCompile++; };
    this.editor.onCursor = () => { this.updateEditorStatus(); this.highlightOutline(); this.refreshFormatBar(); this.coach.refresh(); };
    this.editor.onLink = () => this.linkDialog();
    this.editor.onEditMath = () => this.editMath();
    this.editor.onFiles = (files) => this.insertImages(files);
    this.editor.onEditTable = (pos) => this.tableEditor(pos);
    this.editor.onNotice = (msg) => toast(msg, 'info');
    this.editor.onBubble = (a) => {
      if (a === 'link') this.linkDialog();
      else if (a === 'math') this.editor.wrap('$', '$');
      else if (a === 'comment') this.commentOnLine();
      else this.editor.toggleFormat(a);
    };
    this.editor.onSlash = (id) => this.slashAct(id);
    this.editor.onNeedPackage = (pkg) => this.ensurePackage(pkg);
    this.editor.fileUrl = (p) => this.fileUrl(p);
    this.editor.setVisual(settings.get().visualMode);
    this.editor.onTrackChange = (path, list) => { this.saveTrackSoon(path, list); };
    this.pdf = new PdfView(this.pdfEl);
    this.pdfEl.classList.add('pdf-scroll');
    this.pdf.onInverseSearch = (p, x, y) => this.inverseSearch(p, x, y);
    this.pdf.onZoomChange = (l) => (this.zoomLabel.textContent = l);
    this.renderPdfEmpty('idle');
    this.renderTopbarInfo();
    this.coach.attach();
  }

  private visualBtn?: HTMLElement;
  private trackBtn?: HTMLElement;
  private shortcutsHost?: HTMLElement;
  private editsSinceCompile = 0;
  /** Keyboard-shortcut coach: the ⌨ Shortcuts panel, docked or in its own window. */
  readonly coach = new Coach({
    ctx: () => this.coachCtx(),
    act: (a) => this.coachAct(a),
    view: () => (this.editor && this.current && typeof this.files.get(this.current) === 'string' ? this.editor.view : null),
    dock: (el) => { if (!this.shortcutsHost) return; this.shortcutsHost.replaceChildren(...(el ? [el] : [])); this.shortcutsHost.classList.toggle('hidden', !el); },
  });

  /** What the user is doing, for the shortcuts panel. */
  private coachCtx(): Partial<Ctx> {
    const path = this.current;
    const files = [...this.files.keys()];
    const base: Partial<Ctx> = {
      project: this.project?.name || null, file: this.project ? path : null,
      lang: !path ? null : /\.(tex|ltx)$/.test(path) ? 'tex' : path.endsWith('.typ') ? 'typ' : path.endsWith('.bib') ? 'bib' : 'other',
      visual: settings.get().visualMode && !!path && /\.(tex|ltx)$/.test(path),
      tracking: !!this.project && this.trackData().tracking,
      errors: this.lastCompile?.diagnostics.filter((d) => d.severity === 'error').length || 0,
      dirty: this.editsSinceCompile, compiling: this.compiling, drawer: this.drawer,
      hasBib: files.some((f) => f.endsWith('.bib')), hasImages: files.some((f) => /\.(png|jpe?g|pdf|svg)$/i.test(f)),
    };
    if (!this.project || !path || typeof this.files.get(path) !== 'string' || !this.editor) return base;
    const st = this.editor.view.state, r = st.selection.main, L = this.editor.lang;
    const doc = st.doc.toString(), line = st.doc.lineAt(r.head);
    const before = doc.slice(line.from, r.head).slice(-40);
    const selText = st.sliceDoc(r.from, r.to);
    return {
      ...base,
      sel: r.to - r.from, cursors: st.selection.ranges.length,
      words: r.to > r.from && r.to - r.from < 80 && !selText.includes('\n'),
      list: L ? RE.listKindAt(st, L) : null,
      table: L === 'tex' ? !!RE.tableAt(doc, r.head) : L === 'typ' ? !!RE.typTableAt(doc, r.head) : false,
      math: L ? RE.mathAt(doc, r.head, L) : null,
      figure: L === 'tex' ? !!RE.insideEnv(doc, r.head, 'figure\\*?|wrapfigure|subfigure') : false,
      cite: /\\(no)?cite[a-zA-Z]*\*?(\[[^\]]*\]){0,2}\{[^}]*$/.test(before),
      ref: /\\(eq|auto|c|C|page|name|v)?ref\{[^}]*$/.test(before),
      heading: L ? RE.blockStyleAt(st, L) !== 'p' : false,
      lineEmpty: !line.text.trim(), before,
      changes: this.editor.trackChanges().length,
      search: !!this.editorHost.querySelector('.cm-search'),
      completion: !!document.querySelector('.cm-tooltip-autocomplete'),
    };
  }

  private coachAct(a: AppAction) {
    if (!this.project) return toast('Open a project first', 'info');
    const ed = this.editor;
    switch (a) {
      case 'compile': this.compile(); break;
      case 'syncToPdf': this.syncToPdf(); break;
      case 'comments': case 'history': this.toggleDrawer(a); break;
      case 'visual': this.setVisual(!settings.get().visualMode); break;
      case 'track': this.setTracking(!this.trackData().tracking); break;
      case 'link': this.linkDialog(); break;
      case 'figure': this.insertFigure(); break;
      case 'table': this.tableEditor(); break;
      case 'cite': this.citePicker(); break;
      case 'ref': this.refPicker(); break;
      case 'symbols': this.symbolPalette(); break;
      case 'inlineMath': ed.wrap('$', '$'); break;
      case 'displayMath': if (this.current?.endsWith('.typ')) ed.wrap('$ ', ' $'); else ed.wrap('\\begin{equation}\n  ', '\n\\end{equation}'); break;
      case 'lineComment': this.commentOnLine(); break;
      case 'logs': this.toggleLogs(true); break;
      case 'downloadPdf': this.downloadPdf(); break;
      case 'zoomIn': this.pdf.zoomBy(1.15); break;
      case 'zoomOut': this.pdf.zoomBy(1 / 1.15); break;
      case 'wordCount': this.wordCountDialog(); break;
      case 'newFile': this.newFileDialog(); break;
      case 'upload': this.uploadDialog(); break;
      case 'settings': (window as unknown as { otlDialogs: Dialogs }).otlDialogs.settings(); break;
      case 'formatTypst': if (this.current?.endsWith('.typ')) ed.formatTypst(); else toast('Formatting is available for Typst (.typ) files', 'info'); break;
      case 'bold': case 'italic': case 'underline': case 'mono': ed.toggleFormat(a); break;
      case 'highlight': this.highlight(); break;
      case 'mathEditor': this.editMath(); break;
      case 'color': this.colorMenu(this.fmtButtons.color); break;
      case 'bullets': ed.list('itemize'); break;
      case 'numbers': ed.list('enumerate'); break;
      case 'toggleComment': ed.toggleLineComment(); break;
      case 'slash': ed.slashMenu(); break;
      default: if (a.startsWith('style:')) ed.setStyle(a.slice(6) as RE.BlockStyle);
    }
  }
  private fmtBar?: HTMLElement;
  private styleBtn?: HTMLElement;
  private fmtButtons: Record<string, HTMLElement> = {};
  private fmtFrame = 0;
  /** Show which formatting is active at the cursor, like Word's ribbon. */
  refreshFormatBar() {
    cancelAnimationFrame(this.fmtFrame);
    this.fmtFrame = requestAnimationFrame(() => {
      if (!this.fmtBar || !this.editor) return;
      const st = this.editor.formatState();
      this.fmtBar.classList.toggle('disabled', !st);
      this.fmtButtons.typfmt?.classList.toggle('hidden', !this.current?.endsWith('.typ'));
      if (!st) return;
      for (const k of ['bold', 'italic', 'underline', 'mono'] as const) this.fmtButtons[k]?.classList.toggle('active', st[k]);
      this.fmtButtons.highlight?.classList.toggle('active', st.hl);
      const col = RE.TEXT_COLORS.find((c) => c[0] === st.color || c[1] === st.color);
      this.fmtButtons.color?.style.setProperty('--swatch', col ? col[3] : st.color ? 'currentColor' : 'transparent');
      this.fmtButtons.color?.classList.toggle('active', !!st.color);
      this.fmtButtons.itemize?.classList.toggle('active', st.list === 'itemize');
      this.fmtButtons.enumerate?.classList.toggle('active', st.list === 'enumerate');
      this.styleBtn!.firstChild!.textContent = RE.STYLE_LABEL[st.style];
    });
  }
  private pendingTrack = new Map<string, Change[]>();
  private saveTrackSoon = (path: string, list: Change[]) => { this.pendingTrack.set(path, list); this.flushTrack(); this.updateEditorStatus(); if (this.drawer === 'comments') this.refreshDrawerSoon(); };
  private flushTrack = debounce(() => { for (const [p, l] of this.pendingTrack) this.saveTrack(p, l); this.pendingTrack.clear(); }, 500);
  private refreshDrawerSoon = debounce(() => this.hooks.drawer?.(this.drawer), 300);
  private topInfo!: HTMLElement;
  private presenceEl!: HTMLElement;
  private bridgeDot!: HTMLElement;

  private buildTopbar() {
    this.topInfo = h('span', { class: 'project-title', title: 'Rename project', onclick: () => this.renameProject() });
    this.presenceEl = h('span', { class: 'row' });
    this.bridgeDot = h('span', { class: 'dot hidden', title: 'Agent bridge' });
    const engineBtn = h('button', { class: 'btn primary', title: 'Compiler options', onclick: (e: Event) => this.compileMenu(e.currentTarget as HTMLElement) }, '▾');
    return h('div', { class: 'topbar' },
      h('span', { class: 'brand', title: 'All projects', onclick: () => this.hooks.dashboard?.() }, leafLogo(), h('span', { class: 'lbl' }, 'Over-The-Leaf')),
      h('span', { class: 'vsep' }),
      this.topInfo,
      h('span', { class: 'compile-group' }, this.compileBtn, engineBtn),
      this.dlEl = h('span', { class: 'dl-progress hidden' }, h('span', { class: 'dl-track' }, h('span', { class: 'dl-fill' })), h('span', { class: 'dl-text' })),
      this.statusEl,
      h('span', { class: 'grow' }),
      this.presenceEl,
      h('button', { class: 'icon-btn', title: 'Share & collaborate live (peer-to-peer)', onclick: () => (window as unknown as { otlDialogs: Dialogs }).otlDialogs.share() }, '👥', h('span', { class: 'lbl' }, ' Share')),
      h('button', { class: 'icon-btn', title: 'GitHub sync', onclick: () => (window as unknown as { otlDialogs: Dialogs }).otlDialogs.github() }, githubMark(), h('span', { class: 'lbl' }, ' GitHub')),
      h('button', { class: 'icon-btn', title: 'Sync with a folder on this computer', onclick: () => (window as unknown as { otlDialogs: Dialogs }).otlDialogs.folder() }, '📁', h('span', { class: 'lbl' }, ' Folder')),
      h('button', { class: 'icon-btn', title: 'Sync with Google Drive (any browser)', onclick: () => (window as unknown as { otlDialogs: Dialogs }).otlDialogs.drive() }, '☁', h('span', { class: 'lbl' }, ' Drive')),
      h('button', { class: 'icon-btn', 'data-coach': 'history', title: `Version history (${keyLabel('Mod-Shift-h')})`, onclick: () => this.toggleDrawer('history') }, '🕘', h('span', { class: 'lbl' }, ' History')),
      h('button', { class: 'icon-btn', 'data-coach': 'comments', title: `Review comments and changes (${keyLabel('Mod-Shift-c')})`, onclick: () => this.toggleDrawer('comments') }, '💬', h('span', { class: 'lbl' }, ' Review')),
      h('button', { class: 'icon-btn', title: `Keyboard shortcuts — suggestions as you work (${keyLabel('Mod-Shift-/')})`, onclick: () => this.coach.toggle() }, '⌨', h('span', { class: 'lbl' }, ' Shortcuts')),
      h('button', { class: 'icon-btn', title: 'Chat with collaborators', onclick: () => this.toggleDrawer('chat') }, '🗨', h('span', { class: 'lbl' }, ' Chat')),
      h('button', { class: 'icon-btn', title: 'Theme', onclick: (e: Event) => menu(e.currentTarget as HTMLElement, THEMES.map((t) => ({ label: t.name, checked: settings.get().theme === t.id, onClick: () => settings.set({ theme: t.id }) }))) }, '🎨'),
      h('button', { class: 'icon-btn', title: 'Download / export', onclick: (e: Event) => this.exportMenu(e.currentTarget as HTMLElement) }, '⤓'),
      h('button', { class: 'icon-btn', title: 'Settings', onclick: () => (window as unknown as { otlDialogs: Dialogs }).otlDialogs.settings() }, this.bridgeDot, ' ⚙'),
    );
  }

  setBridgeStatus(s: string, detail?: string) {
    if (!this.bridgeDot) return;
    this.bridgeDot.className = `dot ${s === 'connected' ? 'on' : s === 'error' ? 'err' : s === 'connecting' ? 'wait' : ''}`;
    this.bridgeDot.title = `Agent bridge: ${s}${detail ? ' — ' + detail : ''}`;
    if (s === 'off') this.bridgeDot.classList.add('hidden'); else this.bridgeDot.classList.remove('hidden');
  }

  private renderTopbarInfo() {
    if (!this.topInfo || !this.project) return;
    this.topInfo.textContent = this.project.name;
    document.title = `${this.project.name} — Over-The-Leaf`;
  }

  private renderPresence() {
    if (!this.presenceEl) return;
    const peers = this.collab?.peers() || [];
    this.presenceEl.replaceChildren(...peers.map((p) =>
      h('span', { title: `${p.name}${p.self ? ' (you)' : ''}${p.file ? ' — ' + p.file : ''}`, style: `background:${p.color};color:#fff;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;cursor:pointer`, onclick: () => p.file && this.openFile(p.file) },
        p.name.slice(0, 2).toUpperCase())));
  }

  setStatus(msg: string) { if (this.statusEl) { this.statusEl.textContent = msg; this.statusEl.title = msg; } }

  // ---------- small TeX Live download bar in the top bar ----------
  private dlEl!: HTMLElement;
  private dlStart: { t: number; loaded: number } | null = null;
  /** Show download progress; without a percentage the bar just pulses (starting up, unpacking). */
  private showDownload(pct?: number, loaded?: number, total?: number) {
    if (!this.dlEl) return;
    const fill = this.dlEl.querySelector('.dl-fill') as HTMLElement, text = this.dlEl.querySelector('.dl-text') as HTMLElement;
    this.dlEl.classList.remove('hidden');
    const busy = pct === undefined || pct >= 100;
    this.dlEl.classList.toggle('indeterminate', busy);
    if (busy) {
      fill.style.width = '';
      text.textContent = pct === undefined ? 'Starting TeX…' : 'Unpacking TeX…';
      this.dlEl.title = 'Preparing the TeX engine. This happens once; later runs work offline.';
      this.dlStart = null;
      return;
    }
    fill.style.width = `${Math.max(2, pct)}%`;
    const mb = (b: number) => (b / 1048576).toFixed(0);
    let eta = '';
    if (loaded !== undefined) {
      const now = performance.now();
      if (!this.dlStart || loaded < this.dlStart.loaded) this.dlStart = { t: now, loaded };
      const dt = (now - this.dlStart.t) / 1000, rate = (loaded - this.dlStart.loaded) / Math.max(dt, 0.001);
      if (dt > 2 && rate > 0 && total) { const left = (total - loaded) / rate; eta = left < 60 ? ` · ${Math.ceil(left)} s left` : ` · ${Math.ceil(left / 60)} min left`; }
    }
    text.textContent = `${pct.toFixed(0)}%` + (loaded !== undefined && total ? ` · ${mb(loaded)}/${mb(total)} MB` : '') + eta;
    this.dlEl.title = 'Downloading TeX Live (once; cached in this browser for offline use)';
  }
  private hideDownload() { this.dlEl?.classList.add('hidden'); this.dlStart = null; }

  private progressBar: HTMLElement | null = null;
  private updateProgress(pct: number) { if (this.progressBar) (this.progressBar.firstChild as HTMLElement).style.width = `${pct}%`; }

  private renderPdfEmpty(kind: 'idle' | 'loading' | 'failed' | 'engine-error', detail = '') {
    this.pdfEmpty.classList.remove('hidden');
    this.progressBar = null;
    if (kind === 'loading') {
      this.progressBar = h('div', { class: 'progress' }, h('div', { style: 'width:0%' }));
      this.pdfEmpty.replaceChildren(h('div', { class: 'spinner' }), h('b', null, 'Preparing TeX Live (WebAssembly)…'),
        h('div', { class: 'small' }, 'The first run downloads the TeX distribution once (~130 MB); it is cached in your browser and later runs work offline.'), this.progressBar);
    } else if (kind === 'failed') {
      this.pdfEmpty.replaceChildren(h('b', null, 'No PDF yet'), h('div', null, 'The last compile failed. Open the logs to see the errors.'),
        h('button', { class: 'btn', onclick: () => this.toggleLogs(true) }, 'Show logs'));
    } else if (kind === 'engine-error') {
      this.pdfEmpty.replaceChildren(h('b', null, 'The TeX engine could not start'), h('div', { class: 'small' }, detail),
        h('div', { class: 'small' }, 'Make sure the WebAssembly assets are installed: run ', h('code', null, 'npm run assets'), ' and reload.'));
    } else {
      this.pdfEmpty.replaceChildren(h('div', { class: 'spinner' }), h('div', null, 'Compiling…'));
    }
  }

  toggleLogs(force?: boolean) {
    const show = force ?? this.logsEl.classList.contains('hidden');
    this.logsEl.classList.toggle('hidden', !show);
    if (show) this.renderLogs();
  }

  private logMode: 'diag' | 'raw' = 'diag';
  private renderLogs() {
    if (this.logsEl.classList.contains('hidden')) return;
    const out = this.lastCompile;
    const head = h('div', { class: 'pane-head' },
      h('div', { class: 'tabs', style: 'margin:0;border:0' },
        h('button', { class: this.logMode === 'diag' ? 'active' : '', onclick: () => { this.logMode = 'diag'; this.renderLogs(); } }, `Errors & warnings (${out?.diagnostics.length ?? 0})`),
        h('button', { class: this.logMode === 'raw' ? 'active' : '', onclick: () => { this.logMode = 'raw'; this.renderLogs(); } }, 'Raw log')),
      h('span', { class: 'grow' }),
      h('button', { class: 'icon-btn', title: 'Download log', onclick: () => out && download('output.log', out.log, 'text/plain') }, '⤓'),
      h('button', { class: 'icon-btn', onclick: () => this.toggleLogs(false) }, '✕'));
    let body: HTMLElement;
    if (!out) body = h('div', { class: 'pane-body muted', style: 'padding:10px' }, 'No compile yet.');
    else if (this.logMode === 'raw') body = h('div', { class: 'pane-body' }, h('pre', { class: 'rawlog' }, out.log));
    else body = h('div', { class: 'pane-body' }, out.diagnostics.length ? out.diagnostics.map((d) => diagRow(d, () => d.file && this.files.has(d.file) && this.openFile(d.file, d.line))) : h('div', { class: 'muted', style: 'padding:10px' }, '✓ No errors or warnings.'));
    this.logsEl.replaceChildren(head, body);
  }

  // ---------- file tree ----------
  renderTree() {
    if (!this.treeEl || !this.project) return;
    const paths = [...this.files.keys()].filter((p) => !p.startsWith('.overtheleaf/') && !p.endsWith('/.keep')).sort();
    const dirs = new Set<string>();
    for (const p of [...this.files.keys()]) { const parts = p.split('/'); for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/')); }
    dirs.delete('.overtheleaf');
    const peersByFile = new Map<string, string[]>();
    for (const peer of this.collab?.peers() || []) if (!peer.self && peer.file) peersByFile.set(peer.file, [...(peersByFile.get(peer.file) || []), peer.color]);
    const items: HTMLElement[] = [];
    const walk = (dir: string, depth: number) => {
      const childDirs = [...dirs].filter((d) => d.split('/').slice(0, -1).join('/') === dir && d !== dir).sort();
      const childFiles = paths.filter((p) => p.split('/').slice(0, -1).join('/') === dir);
      for (const d of childDirs) {
        const open = this.expanded.has(d);
        const el = h('div', {
          class: 'tree-item', style: `padding-left:${8 + depth * 14}px`, draggable: 'true',
          onclick: () => { open ? this.expanded.delete(d) : this.expanded.add(d); this.renderTree(); },
          oncontextmenu: (e: MouseEvent) => { e.preventDefault(); this.treeMenu(e.currentTarget as HTMLElement, d, true); },
          ondragstart: (e: DragEvent) => e.dataTransfer!.setData('text/otl-path', d),
          ondragover: (e: DragEvent) => { e.preventDefault(); el.classList.add('drop'); },
          ondragleave: () => el.classList.remove('drop'),
          ondrop: (e: DragEvent) => { el.classList.remove('drop'); this.onDropFiles(e, d); },
        }, h('span', { class: 'fi' }, open ? '▾' : '▸'), h('span', { class: 'fi' }, '📁'), h('span', { class: 'name' }, d.split('/').pop()!));
        items.push(el);
        if (open) walk(d, depth + 1);
      }
      for (const p of childFiles) {
        const name = p.split('/').pop()!;
        if (name === '.keep') continue;
        const el = h('div', {
          class: `tree-item ${p === this.current ? 'active' : ''}`, style: `padding-left:${8 + depth * 14 + 16}px`, draggable: 'true', title: p,
          onclick: () => this.openFile(p),
          oncontextmenu: (e: MouseEvent) => { e.preventDefault(); this.treeMenu(e.currentTarget as HTMLElement, p, false); },
          ondragstart: (e: DragEvent) => e.dataTransfer!.setData('text/otl-path', p),
        }, h('span', { class: 'fi' }, fileIcon(p)), h('span', { class: 'name' }, name),
          ...(peersByFile.get(p) || []).map((c) => h('span', { class: 'peer-dot', style: `background:${c}` })),
          p === this.project!.mainFile ? h('span', { class: 'main-mark', title: 'Main document' }, 'MAIN') : null,
          h('button', { class: 'icon-btn', style: 'padding:0 4px', title: 'More', onclick: (e: Event) => { e.stopPropagation(); this.treeMenu(e.currentTarget as HTMLElement, p, false); } }, '⋯'));
        items.push(el);
      }
    };
    walk('', 0);
    this.treeEl.replaceChildren(...items);
  }

  private treeMenu(anchor: HTMLElement, path: string, isDir: boolean) {
    menu(anchor, [
      ...(isDir ? [] : [{ label: 'Set as main document', disabled: !/\.(tex|typ)$/.test(path), onClick: () => { this.updateProject({ mainFile: path, ...(path.endsWith('.typ') ? { engine: 'typst' as const } : this.project!.engine === 'typst' ? { engine: 'pdflatex' as const } : {}) }); this.renderTree(); this.renderOutline(); this.compile(); } }]),
      { label: 'Rename / move…', onClick: async () => { const to = await promptDialog('Rename', 'New path', path); if (to && to !== path) this.renamePath(path, to.replace(/^\/+/, '')); } },
      ...(isDir ? [{ label: 'New file here…', onClick: () => this.newFileDialog(path + '/') }] : [{ label: 'Download', onClick: () => download(path.split('/').pop()!, this.files.get(path) as BlobPart) }]),
      '-',
      { label: 'Delete', danger: true, onClick: async () => {
        if (!(await confirmDialog('Delete', `Delete ${path}${isDir ? ' and everything inside it' : ''}?`, 'Delete', true))) return;
        for (const p of [...this.files.keys()].filter((p) => p === path || p.startsWith(path + '/'))) await this.removeFile(p, 'ui');
      } },
    ]);
  }

  private async onDropFiles(e: DragEvent, dir: string) {
    e.preventDefault();
    e.stopPropagation();
    const moved = e.dataTransfer?.getData('text/otl-path');
    if (moved) {
      const name = moved.split('/').pop()!;
      const to = dir ? `${dir}/${name}` : name;
      if (to !== moved && !to.startsWith(moved + '/')) this.renamePath(moved, to);
      return;
    }
    if (e.dataTransfer?.files.length) await this.addUploadedFiles([...e.dataTransfer.files], dir);
  }

  async addUploadedFiles(list: File[], dir = '') {
    for (const f of list) {
      const path = safePath((dir ? dir + '/' : '') + ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name));
      if (!path || isJunkPath('/' + path)) continue;
      if (f.name.toLowerCase().endsWith('.zip')) {
        const { unzipSync } = await import('fflate');
        const entries = unzipSync(new Uint8Array(await f.arrayBuffer()));
        const names = Object.keys(entries).filter((n) => !n.endsWith('/') && !isJunkPath('/' + n) && safePath(n));
        const common = commonPrefix(names);
        for (const n of names) {
          const p = safePath((dir ? dir + '/' : '') + n.slice(common.length));
          if (!p) continue;
          this.setFile(p, isTextPath(p) ? new TextDecoder().decode(entries[n]) : entries[n], 'ui');
        }
        continue;
      }
      this.setFile(path, isTextPath(path) ? await f.text() : new Uint8Array(await f.arrayBuffer()), 'ui');
    }
    toast(`Added ${list.length} file(s)`, 'success');
  }

  private async newFileDialog(prefix = '') {
    const name = await promptDialog('New file', 'File name (folders with “/”)', prefix || 'chapter.tex', 'Create');
    if (!name) return;
    const p = safePath(name.trim());
    if (!p) return toast('That isn’t a valid file name', 'error');
    if (this.files.has(p)) return toast('That file already exists', 'error');
    this.setFile(p, isTextPath(p) ? '' : new Uint8Array(), 'ui');
    this.openFile(p);
  }

  private async newFolderDialog() {
    const name = await promptDialog('New folder', 'Folder name', 'figures', 'Create');
    if (!name) return;
    const p = name.replace(/^\/+|\/+$/g, '');
    this.setFile(`${p}/.keep`, '', 'ui');
    this.expanded.add(p);
    this.renderTree();
  }

  private uploadDialog() {
    const input = h('input', { type: 'file', multiple: true, onchange: () => input.files && this.addUploadedFiles([...input.files]) });
    input.click();
  }

  // ---------- bibliography and labels, parsed once per file version ----------
  private parsed = new Map<string, { c: string; bib?: T.BibEntry[]; lab?: T.LabelInfo[] }>();
  private perFile<K extends 'bib' | 'lab'>(path: string, c: string, k: K, fn: () => NonNullable<{ bib: T.BibEntry[]; lab: T.LabelInfo[] }[K]>) {
    let e = this.parsed.get(path);
    if (!e || e.c !== c) this.parsed.set(path, (e = { c }));
    return (e[k] ??= fn() as never) as NonNullable<{ bib: T.BibEntry[]; lab: T.LabelInfo[] }[K]>;
  }
  bibMap() {
    const m = new Map<string, T.BibEntry>();
    for (const [p, c] of this.files) if (typeof c === 'string' && p.endsWith('.bib')) for (const e of this.perFile(p, c, 'bib', () => T.bibEntries({ [p]: c }))) if (!m.has(e.key)) m.set(e.key, e);
    return m;
  }
  labelMap() {
    const m = new Map<string, T.LabelInfo>();
    for (const [p, c] of this.files) {
      if (typeof c !== 'string' || !/\.(tex|typ)$/.test(p)) continue;
      for (const l of this.perFile(p, c, 'lab', () => (p.endsWith('.typ') ? T.typLabelInfo({ [p]: c }) : T.labelInfo({ [p]: c })))) if (!m.has(l.label)) m.set(l.label, l);
    }
    return m;
  }

  // ---------- outline ----------
  private renderOutlineSoon = debounce(() => this.renderOutline(), 500);
  private outlineItems: T.OutlineItem[] = [];
  renderOutline() {
    if (!this.outlineEl || !this.project) return;
    this.outlineItems = T.outline(this.fileRecord(), this.project.mainFile);
    const minLevel = Math.min(...this.outlineItems.map((i) => i.level), 9);
    this.outlineEl.replaceChildren(...(this.outlineItems.length ? this.outlineItems.map((it, idx) =>
      h('div', {
        class: 'outline-item', 'data-idx': idx, style: `padding-left:${8 + (it.level - minLevel) * 12}px`, title: `${it.file}:${it.line} — drag to move this section`, draggable: 'true',
        onclick: () => this.openFile(it.file, it.line),
        ondragstart: (e: DragEvent) => { e.dataTransfer!.setData('application/x-otl-section', String(idx)); e.dataTransfer!.effectAllowed = 'move'; (e.currentTarget as HTMLElement).classList.add('dragging'); },
        ondragend: (e: DragEvent) => { (e.currentTarget as HTMLElement).classList.remove('dragging'); this.outlineEl.querySelectorAll('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after')); },
        ondragover: (e: DragEvent) => {
          if (!e.dataTransfer?.types.includes('application/x-otl-section')) return;
          e.preventDefault();
          const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
          this.outlineEl.querySelectorAll('.drop-before,.drop-after').forEach((x) => x !== el && x.classList.remove('drop-before', 'drop-after'));
          el.classList.toggle('drop-before', !after); el.classList.toggle('drop-after', after);
        },
        ondragleave: (e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove('drop-before', 'drop-after'),
        ondrop: (e: DragEvent) => {
          const src = Number(e.dataTransfer?.getData('application/x-otl-section'));
          const el = e.currentTarget as HTMLElement, after = el.classList.contains('drop-after');
          el.classList.remove('drop-before', 'drop-after');
          if (Number.isNaN(src)) return;
          e.preventDefault();
          this.moveSection(src, idx, after);
        },
      }, it.title || '(untitled)'))
      : [h('div', { class: 'muted small', style: 'padding:6px 10px' }, 'No sections yet')]));
    this.highlightOutline();
  }
  /** Line range [start, end) (1-based) of outline item i: up to the next heading of the same or a higher level. */
  private sectionLines(i: number): [number, number] {
    const it = this.outlineItems[i];
    const lines = (this.files.get(it.file) as string).split('\n');
    let end = lines.length + 1;
    for (const o of this.outlineItems.slice(i + 1)) if (o.file === it.file && o.line > it.line && o.level <= it.level) { end = o.line; break; }
    const stop = it.file.endsWith('.typ') ? /^\s*#bibliography\(/ : /^\s*\\(end\{document\}|appendix\b|bibliography\{|printbibliography|bibliographystyle\{)/;
    let last = end === lines.length + 1;
    for (let n = it.line + 1; n < end; n++) if (stop.test(lines[n - 1])) { end = n; last = true; break; }
    // Blank lines before \end{document} or the end of the file stay where they are.
    if (last) while (end - 1 > it.line && !lines[end - 2].trim()) end--;
    return [it.line, end];
  }

  /** Drag a section in the outline: it moves with all its text and subsections. */
  private moveSection(src: number, dst: number, after: boolean) {
    const a = this.outlineItems[src], b = this.outlineItems[dst];
    if (!a || !b || src === dst) return;
    if (a.file !== b.file) return toast('Sections can be moved within one file; drag the file’s \\input line to move a whole file.', 'info');
    const [s0, s1] = this.sectionLines(src);
    let target = after ? this.sectionLines(dst)[1] : b.line;
    if (target > s0 && target < s1) return toast('A section can’t be moved inside itself.', 'info');
    if (target === s0 || target === s1) return;
    const text = this.files.get(a.file) as string;
    const lines = text.split('\n');
    const off = (n: number) => (n > lines.length ? text.length : lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0));
    let from = off(s0);
    const to = off(s1), at = off(target);
    let block = text.slice(from, to);
    // The last section of a file with no final newline: give it one, and take the newline before it instead.
    if (!block.endsWith('\n') && from > 0) { block += '\n'; from -= 1; }
    if (at === text.length && !text.endsWith('\n')) block = '\n' + block.replace(/\n$/, '');
    const go = () => { this.editor.moveBlock(from, to, at, block); this.renderOutline(); toast(`Moved “${a.title}”. ${keyLabel('Mod-z')} undoes it.`, 'info'); };
    if (this.current !== a.file) { this.openFile(a.file); setTimeout(go, 50); } else go();
  }

  private highlightOutline() {
    if (!this.current || !this.outlineEl) return;
    const line = this.editor.cursorLine();
    let cur = -1;
    this.outlineItems.forEach((it, i) => { if (it.file === this.current && it.line <= line) cur = i; });
    this.outlineEl.querySelectorAll('.outline-item').forEach((el, i) => el.classList.toggle('current', i === cur));
  }

  // ---------- drawers ----------
  toggleDrawer(kind: DrawerKind) {
    this.drawer = this.drawer === kind ? null : kind;
    this.drawerEl.classList.toggle('hidden', !this.drawer);
    this.hooks.drawer?.(this.drawer);
    this.coach.refresh();
  }
  get drawerElement() { return this.drawerEl; }

  // ---------- insert helpers ----------
  /** The symbol palette: search by name or meaning, recent symbols first; adds $…$ and packages as needed. */
  private symbolPalette() {
    const L = this.editor.lang;
    if (!L) return toast('Symbols can be inserted in .tex and .typ files', 'info');
    import('./latex-data').then(({ SYMBOLS, SYMBOL_WORDS, SYMBOL_PKG, SYMBOL_TEXT, SYMBOL_TYP, symbolPackage }) => {
      const KEY = 'otl-recent-symbols';
      const recent: string[] = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } })();
      const all = Object.entries(SYMBOLS).flatMap(([group, list]) => list.map(([ch, cmd]) => ({ group, ch, cmd, hay: `${ch} ${cmd} ${cmd.replace(/[\\{}^_[\]]/g, ' ')} ${SYMBOL_WORDS[cmd] || ''} ${group}`.toLowerCase() })));
      const q = h('input', { class: 'input sym-search', placeholder: 'Search: “alpha”, “less or equal”, “derivative”, “ket”, “joule”, “equilibrium”, “variance”…' }) as HTMLInputElement;
      const body = h('div', { class: 'sym-body' });
      const tip = h('div', { class: 'small muted sym-tip' }, L === 'tex' ? 'Outside maths the symbol is wrapped in $…$; packages it needs (amssymb, mhchem for chemistry) are added to the preamble.' : 'Inserted as Typst maths (wrapped in $…$ outside maths).');
      const insert = async (cmd: string) => {
        m.close();
        localStorage.setItem(KEY, JSON.stringify([cmd, ...recent.filter((x) => x !== cmd)].slice(0, 16)));
        const doc = this.editor.doc, pos = this.editor.cursor;
        const ctx = doc.slice(Math.max(0, pos - 4000), pos);
        const inMath = !!RE.mathAt(ctx, ctx.length, L);
        const CUR = '‸';
        let text = cmd;
        let raw = SYMBOL_TEXT(cmd); // chemistry: \ce{…} works in text and in maths
        if (L === 'typ') {
          if (SYMBOL_TYP[cmd]) { text = SYMBOL_TYP[cmd]; raw = true; if (inMath) text = text.replace(/^\$|\$$/g, ''); }
          else { const { mathToTypst } = await import('./tex-to-typst'); text = mathToTypst(cmd.replace(CUR, 'QQCURQQ')).trim().replace(/QQCURQQ|"QQCURQQ"|upright\(Q Q C U R Q Q\)/, CUR); }
        } else {
          // Inside \ce{…} already: insert the chemistry without another \ce.
          if (raw && /\\ce\{[^{}]*$/.test(ctx)) text = cmd.replace(/^\\ce\{([\s\S]*)\}$/, '$1');
          if (/\\[a-zA-Z]+$/.test(text) && inMath) text += ' ';
        }
        let wrapped = inMath || raw ? text : `$${text}$`;
        let at = wrapped.indexOf(CUR);
        if (at >= 0) wrapped = wrapped.replace(CUR, '');
        else if (L === 'tex') {
          // Otherwise the first empty {} or [] (or the inside of a pair of delimiters).
          const hole = wrapped.search(/\{\}|\[\]|\(\s+\\right|\[\s+\\right|\\lvert \\|\\lVert \\|\\lfloor \\|\\lceil \\|\{pmatrix\}\s/);
          at = hole >= 0 ? hole + wrapped.slice(hole).match(/^(\{|\[|\(\s|\[\s|\\lvert |\\lVert |\\lfloor |\\lceil |\{pmatrix\}\s)/)![0].length : wrapped.length;
        } else at = wrapped.length;
        this.editor.replaceRange(pos, pos, wrapped, [at, at]);
        // The package last: adding it first would move the text under the cursor position we computed.
        const pkg = L === 'tex' ? symbolPackage(cmd) : undefined;
        if (pkg) this.ensurePackage(pkg);
      };
      const tile = (x: (typeof all)[number]) => h('button', { class: 'sym-tile', title: `${x.cmd.replace('‸', '')}${SYMBOL_WORDS[x.cmd] ? ' — ' + SYMBOL_WORDS[x.cmd] : ''}${symbolPackage(x.cmd) && L === 'tex' ? ` (needs ${symbolPackage(x.cmd)})` : ''}`, onclick: () => insert(x.cmd) },
        h('span', { class: 'sym-ch' }, x.ch), h('span', { class: 'sym-cmd' }, x.cmd.replace('‸', '').replace(/\{\}|\[\]/g, '').replace(/\\begin\{(\w+)\}.*/, '$1').slice(0, 22)));
      let shown: typeof all = [];
      const render = () => {
        const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        body.replaceChildren();
        if (!words.length) {
          const rec = recent.map((c) => all.find((x) => x.cmd === c)).filter(Boolean) as typeof all;
          shown = rec.length ? rec : all;
          if (rec.length) body.append(h('div', { class: 'sym-group' }, 'Recently used'), h('div', { class: 'sym-grid' }, rec.map(tile)));
          for (const g of Object.keys(SYMBOLS)) body.append(h('div', { class: 'sym-group' }, g), h('div', { class: 'sym-grid' }, all.filter((x) => x.group === g).map(tile)));
          return;
        }
        shown = all.filter((x) => words.every((w) => x.hay.includes(w)));
        // Exact command names first: "in" should find \in before \int.
        shown.sort((a, b) => Number(b.cmd === '\\' + words[0]) - Number(a.cmd === '\\' + words[0]));
        body.append(shown.length ? h('div', { class: 'sym-grid' }, shown.map(tile)) : h('div', { class: 'muted', style: 'padding:12px' }, 'No symbol matches. Try a name like “alpha” or a meaning like “subset”.'));
      };
      q.addEventListener('input', render);
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && q.value.trim() && shown[0]) { e.preventDefault(); insert(shown[0].cmd); } });
      render();
      const m = modal('Symbols', h('div', { class: 'sym-pal' }, q, body, tip), [], { wide: true });
      q.focus();
    });
  }

  /** An entry from the "/" insert menu (the "/query" has already been removed). */
  private slashAct(id: string) {
    const ed = this.editor, typ = ed.lang === 'typ';
    const blk = (t: string) => { const i = t.indexOf('|'); this.insertBlock(t.replace('|', ''), i < 0 ? undefined : [i, i]); };
    switch (id) {
      case 'h1': ed.setStyle('section'); break;
      case 'h2': ed.setStyle('subsection'); break;
      case 'h3': ed.setStyle('subsubsection'); break;
      case 'bullets': ed.list('itemize'); break;
      case 'numbers': ed.list('enumerate'); break;
      case 'table': this.tableEditor(); break;
      case 'image': this.insertFigure(); break;
      case 'equation': blk(typ ? '$ | $' : '\\begin{equation}\n  |\n\\end{equation}'); break;
      case 'math': ed.wrap('$', '$'); break;
      case 'cite': this.citePicker(); break;
      case 'ref': this.refPicker(); break;
      case 'symbols': this.symbolPalette(); break;
      case 'mathEditor': this.editMath(); break;
      case 'link': this.linkDialog(); break;
      case 'footnote': ed.wrap(typ ? '#footnote[' : '\\footnote{', typ ? ']' : '}'); break;
      case 'quote': blk(typ ? '#quote(block: true)[\n  |\n]' : '\\begin{quote}\n  |\n\\end{quote}'); break;
      case 'code': blk(typ ? '```\n|\n```' : '\\begin{verbatim}\n|\n\\end{verbatim}'); break;
      case 'pagebreak': blk(typ ? '#pagebreak()\n|' : '\\newpage\n|'); break;
      case 'toc': blk(typ ? '#outline()\n|' : '\\tableofcontents\n|'); break;
    }
  }

  // ---------- Word-style editing ----------
  private styleMenu(anchor: HTMLElement) {
    const st = this.editor.formatState();
    if (!st) return toast('Styles apply to .tex and .typ files', 'info');
    const typ = this.current?.endsWith('.typ');
    const main = this.files.get(this.project?.mainFile || '');
    const chapters = !typ && typeof main === 'string' && /\\documentclass(\[[^\]]*\])?\{(book|report|memoir|scrbook|scrreprt|[\w-]*thesis[\w-]*)\}|\\chapter\b/.test(main);
    const styles: RE.BlockStyle[] = ['p', ...(chapters ? ['chapter' as const] : []), 'section', 'subsection', 'subsubsection', 'paragraph'];
    const cmd = (x: RE.BlockStyle) => (x === 'p' ? '' : typ ? ` · ${'='.repeat({ chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4 }[x])}` : ` · \\${x}`);
    const key = (x: RE.BlockStyle) => ({ p: keyLabel('Mod-Alt-0'), chapter: '', section: keyLabel('Mod-Alt-1'), subsection: keyLabel('Mod-Alt-2'), subsubsection: keyLabel('Mod-Alt-3'), paragraph: keyLabel('Mod-Alt-4') }[x]);
    menu(anchor, styles.map((x) => ({ label: `${x === st.style ? '✓ ' : '\u2003'}${RE.STYLE_LABEL[x]}${cmd(x)}${key(x) ? `   (${key(x)})` : ''}`, onClick: () => this.editor.setStyle(x) })));
  }

  /** Insert text on its own line(s) at the cursor; `select` picks a range inside it afterwards. */
  /** Equation editor for the formula at the cursor, or for a new one (Alt+=, ✎ Edit, √x). */
  private async editMath() {
    const L = this.editor.lang;
    if (!L) return toast('The equation editor works in .tex and .typ files', 'info');
    const at = this.editor.mathAtCursor(), path = this.current;
    const conv = L === 'typ' ? { ...(await import('./tex-to-typst')), ...(await import('tex2typst')) } : null;
    const box = at ? this.editor.boxOf(at.from, at.to) : this.editor.boxOf(this.editor.cursor, this.editor.cursor);
    if (!box) return;
    // What the equation editor gets: plain maths without labels, comments or alignment environments.
    let latex = '', wrapped = '';
    let labels: string[] = [], comments: string[] = [];
    if (at && L === 'tex') {
      labels = [...at.body.matchAll(/\\(label\{[^}]*\}|nonumber|notag)/g)].map((m) => m[0]);
      comments = [...at.body.matchAll(/(?:^|[^\\])(%[^\n]*)/g)].map((m) => m[1].trimEnd());
      const body = at.body.replace(/\\(label\{[^}]*\}|nonumber|notag)/g, '').replace(/(^|[^\\])%[^\n]*/g, '$1').trim();
      const base = at.env.replace('*', '');
      wrapped = /^(align|flalign|eqnarray)$/.test(base) ? 'aligned' : /^(gather|multline)$/.test(base) ? 'gathered' : '';
      latex = wrapped ? `\\begin{${wrapped}}${body}\\end{${wrapped}}` : body;
    } else if (at) {
      try { latex = conv!.typst2tex(at.body.trim()); } catch { return toast('This Typst formula uses something the equation editor can’t read; edit it in the source.', 'info'); }
    } else {
      const sel = this.editor.selectionText();
      if (L === 'typ' && sel) { try { latex = conv!.typst2tex(sel); } catch { latex = ''; } } else latex = sel;
    }
    const before = latex.trim();
    // The formula as it was when the editor opened, to find it again if the text moved meanwhile (collaborators, sync, agents).
    const orig = at ? this.editor.doc.slice(at.from, at.to) : '';
    const { openMathEditor } = await import('./mathedit');
    await openMathEditor({
      latex, display: at ? at.display : false, near: box, chooseDisplay: !at,
      onDone: (out, display) => {
        if (this.current !== path) return;
        if (at && out === before) return;
        if (!out && !at) return;
        let body = out;
        const sel = this.editor.selectionRange();
        if (at && this.editor.doc.slice(at.from, at.to) !== orig) {
          const doc = this.editor.doc, i = doc.indexOf(orig);
          if (i < 0 || doc.indexOf(orig, i + 1) >= 0) { navigator.clipboard?.writeText(out).catch(() => {}); toast('The formula changed while you were editing it, so it was not replaced. Your version is on the clipboard.', 'error', 8000); return; }
          const d = i - at.from;
          at.from += d; at.to += d; at.innerFrom += d; at.innerTo += d;
        }
        if (L === 'tex') {
          if (wrapped) {
            const m = new RegExp(`^\\\\begin\\{${wrapped}\\}([\\s\\S]*)\\\\end\\{${wrapped}\\}$`).exec(body);
            if (m) body = m[1].trim().replace(/\s*\\\\\s*/g, ' \\\\\n');
          }
          if (at) {
            // Keep the source's own layout: a formula on its own lines stays on its own lines.
            const lead = /^\s*/.exec(at.body)![0], trail = /\s*$/.exec(at.body)![0];
            const ind = /\n([ \t]*)$/.exec(lead)?.[1] ?? '';
            let text = (ind ? body.replace(/\n/g, '\n' + ind) : body) + (labels.length ? ' ' + labels.join(' ') : '');
            // Comments can't stay where they were inside the formula; keep them, each on its own line, after it.
            if (comments.length) text += ind ? comments.map((c) => '\n' + ind + c).join('') : ' ' + comments.join(' ') + '\n';
            this.editor.replaceRange(at.innerFrom, at.innerTo, lead + text + trail);
          } else if (display) this.insertBlock(`\\begin{equation}\n  ${body}\n\\end{equation}`);
          else this.editor.replaceRange(sel.from, sel.to, `$${body}$`);
        } else {
          const typ = conv!.mathToTypst(body);
          if (at) this.editor.replaceRange(at.innerFrom, at.innerTo, at.display ? ` ${typ} ` : typ);
          else if (display) this.insertBlock(`$ ${typ} $`);
          else this.editor.replaceRange(sel.from, sel.to, `$${typ}$`);
        }
      },
      onClose: () => this.editor.focus(),
    });
  }

  private insertBlock(text: string, select?: [number, number]) {
    const doc = this.editor.doc, pos = this.editor.cursor;
    const ls = doc.lastIndexOf('\n', pos - 1) + 1, le = doc.indexOf('\n', pos) < 0 ? doc.length : doc.indexOf('\n', pos);
    if (!doc.slice(ls, le).trim()) this.editor.replaceRange(ls, le, text, select);
    // At the start of a line: put it above that line (e.g. above \end{document}); otherwise below.
    else if (!doc.slice(ls, pos).trim()) this.editor.replaceRange(ls, ls, text + '\n', select);
    else this.editor.replaceRange(le, le, '\n' + text, select && [select[0] + 1, select[1] + 1]);
  }

  /** Add \usepackage{pkg} to the main file's preamble if no file in the project loads it yet. */
  private ensurePackage(pkg: string) {
    if (!this.project || this.current?.endsWith('.typ')) return;
    const loads = new RegExp(`\\\\(usepackage|RequirePackage)\\s*(\\[[^\\]]*\\])?\\s*\\{[^}]*\\b${pkg}\\b[^}]*\\}`);
    for (const [p, c] of this.files) if (typeof c === 'string' && /\.(tex|sty|cls)$/.test(p) && loads.test(c)) return;
    const mainPath = this.project.mainFile;
    const main = this.files.get(mainPath);
    if (typeof main !== 'string') return;
    const at = main.search(/^[ \t]*\\begin\{document\}/m);
    if (at < 0) return;
    const line = `\\usepackage{${pkg}}\n`;
    if (mainPath === this.current) this.editor.insertAt(at, line);
    else this.setFile(mainPath, main.slice(0, at) + line + main.slice(at), 'ui');
    toast(`Added \\usepackage{${pkg}} to ${mainPath}`, 'info');
  }

  /** Text colour menu (Word's "A" button). */
  private colorMenu(anchor?: HTMLElement) {
    const L = this.editor.lang;
    if (!L || !anchor) return toast('Colours can be used in .tex and .typ files', 'info');
    const cur = this.editor.formatState()?.color || '';
    menu(anchor, [
      { label: 'Automatic (no colour)', checked: !cur, onClick: () => this.editor.textColor(null) },
      '-',
      ...RE.TEXT_COLORS.map(([tex, typ, label, css]) => ({
        label, swatch: css, checked: cur === (L === 'tex' ? tex : typ),
        onClick: () => { this.editor.textColor(L === 'tex' ? tex : typ); if (L === 'tex') this.ensurePackage('xcolor'); },
      })),
    ]);
  }

  private highlight() {
    const L = this.editor.lang;
    if (!L) return toast('Highlighting can be used in .tex and .typ files', 'info');
    const on = this.editor.formatState()?.hl;
    this.editor.toggleHighlight();
    if (L === 'tex' && !on) { this.ensurePackage('xcolor'); this.ensurePackage('soul'); }
  }

  /** Replace from..to, which held `orig` when a dialog opened. If the text moved meanwhile (collaborators, sync, agents),
   *  replace it where it is now; if it can't be found exactly once, keep the document and say so. */
  private replaceStable(from: number, to: number, orig: string, text: string): boolean {
    const doc = this.editor.doc;
    if (doc.slice(from, to) !== orig) {
      const i = doc.indexOf(orig);
      if (!orig || i < 0 || doc.indexOf(orig, i + 1) >= 0) {
        navigator.clipboard?.writeText(text).catch(() => {});
        toast('The text changed while the dialog was open, so it was not replaced. Your version is on the clipboard.', 'error', 8000);
        return false;
      }
      to = i + (to - from); from = i;
    }
    this.editor.replaceRange(from, to, text);
    return true;
  }

  private linkDialog() {
    const L = this.editor.lang;
    const cur = this.editor.linkAt();
    if (!L || !cur) return toast('Links can be added in .tex and .typ files', 'info');
    const origLink = this.editor.doc.slice(cur.from, cur.to);
    const text = h('input', { class: 'input', value: cur.text, placeholder: 'Text to show (optional)' });
    const url = h('input', { class: 'input', value: cur.url, placeholder: 'https://…' });
    const ok = () => {
      let u = url.value.trim();
      if (!u) { toast('Enter a web address', 'error'); return false; }
      if (!/^[a-z]+:/i.test(u)) u = /@/.test(u) && !/\//.test(u) ? `mailto:${u}` : `https://${u}`;
      if (!this.replaceStable(cur.from, cur.to, origLink, RE.linkMarkup(L, u, text.value.trim()))) { m.close(); return true; }
      if (L === 'tex') this.ensurePackage('hyperref');
      m.close();
      return true;
    };
    const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
    text.onkeydown = enter; url.onkeydown = enter;
    const m = modal(cur.url ? 'Edit link' : 'Insert link', h('div', null,
      h('label', { class: 'field' }, h('span', null, 'Text'), text),
      h('label', { class: 'field' }, h('span', null, 'Link to'), url)), [
      ...(cur.url ? [{ label: 'Remove link', onClick: () => { this.replaceStable(cur.from, cur.to, origLink, cur.text || cur.url); } }] : []),
      { label: 'Cancel' },
      { label: cur.url ? 'Update' : 'Insert', primary: true, onClick: ok },
    ]);
    setTimeout(() => (cur.text && !cur.url ? url : text).focus(), 30);
  }

  // ---------- images ----------
  private imageDir() {
    for (const d of ['figures', 'images', 'img', 'figs', 'fig', 'graphics']) if ([...this.files.keys()].some((p) => p.startsWith(d + '/'))) return d;
    return 'figures';
  }

  /** Save an uploaded/pasted/dropped image into the project; LaTeX gets PNG for formats it can't read. */
  private async saveImage(f: File): Promise<string> {
    let name = f.name && f.name !== 'image.png' ? f.name : `pasted-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`;
    name = name.replace(/\s+/g, '-').replace(/[^\w.-]/g, '');
    let data = new Uint8Array(await f.arrayBuffer());
    if (!this.current?.endsWith('.typ') && /\.(gif|webp|svg|bmp)$/i.test(name)) {
      // pdfLaTeX/XeLaTeX can't include these: convert to PNG in the browser.
      const url = URL.createObjectURL(f);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const scale = /\.svg$/i.test(name) ? 2 : 1;
      const c = document.createElement('canvas');
      c.width = (img.naturalWidth || 800) * scale; c.height = (img.naturalHeight || 600) * scale;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
      data = new Uint8Array(await blob.arrayBuffer());
      name = name.replace(/\.\w+$/, '.png');
    }
    const dir = this.imageDir();
    let path = `${dir}/${name}`;
    for (let i = 2; this.files.has(path); i++) path = `${dir}/${name.replace(/(\.\w+)$/, `-${i}$1`)}`;
    this.setFile(path, data, 'ui');
    return path;
  }

  private figureMarkup(path: string, caption: string, label: string, widthPct: number) {
    if (this.current?.endsWith('.typ')) {
      const p = this.current.includes('/') ? '/' + path : path;
      const text = `#figure(\n  image("${p}", width: ${widthPct}%),\n  caption: [${caption}],\n) <${label}>`;
      const at = text.indexOf(`[${caption}]`) + 1;
      return { text, sel: [at, at + caption.length] as [number, number] };
    }
    const w = widthPct >= 100 ? '\\linewidth' : `${(widthPct / 100).toFixed(2).replace(/0$/, '')}\\linewidth`;
    const text = `\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=${w}]{${path}}\n  \\caption{${caption}}\n  \\label{${label}}\n\\end{figure}`;
    const at = text.indexOf(`\\caption{`) + 9;
    return { text, sel: [at, at + caption.length] as [number, number] };
  }

  private labelFor(prefix: string, path: string) {
    const base = path.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'figure';
    const taken = new Set(T.labels(this.fileRecord()));
    let l = `${prefix}:${base}`;
    for (let i = 2; taken.has(l); i++) l = `${prefix}:${base}-${i}`;
    return l;
  }

  /** Images dropped or pasted into the text: save them and insert a figure for each, caption selected. */
  private async insertImages(files: File[]) {
    if (!this.editor.lang) return;
    const paths: string[] = [];
    for (const f of files) {
      try { paths.push(await this.saveImage(f)); } catch { toast(`Couldn't read ${f.name || 'the pasted image'}`, 'error'); }
    }
    if (!paths.length) return;
    const blocks = paths.map((p) => this.figureMarkup(p, 'Caption', this.labelFor('fig', p), 80));
    const text = blocks.map((b) => b.text).join('\n\n');
    this.insertBlock(text, blocks[0].sel);
    this.ensurePackage('graphicx');
    toast(`Added ${paths.join(', ')} — type the caption`, 'success');
  }

  private insertFigure() {
    if (!this.editor.lang) return toast('Figures can be added in .tex and .typ files', 'info');
    const isImg = (f: string) => /\.(png|jpe?g|pdf|eps|svg|gif|webp)$/i.test(f);
    let chosen = '';
    const grid = h('div', { class: 'img-pick' });
    const cap = h('input', { class: 'input', value: '', placeholder: 'Describe the figure' });
    const label = h('input', { class: 'input', value: '' });
    const width = h('input', { type: 'range', min: '20', max: '100', step: '5', value: '80' });
    const wlabel = h('span', { class: 'small muted' }, '80% of the text width');
    width.oninput = () => (wlabel.textContent = `${width.value}% of the text width`);
    const draw = () => {
      const imgs = [...this.files.keys()].filter(isImg).sort();
      grid.replaceChildren(...imgs.map((p) => {
        const url = this.fileUrl(p);
        return h('button', { class: `img-tile ${p === chosen ? 'sel' : ''}`, title: p, onclick: () => { chosen = p; if (!label.value || label.dataset.auto) { label.value = this.labelFor('fig', p); label.dataset.auto = '1'; } draw(); } },
          url && !/\.(pdf|eps)$/i.test(p) ? h('img', { src: url, alt: '' }) : h('span', { class: 'img-ph' }, p.split('.').pop()!.toUpperCase()),
          h('span', { class: 'img-name' }, p.split('/').pop()!));
      }), h('button', { class: 'img-tile upload', onclick: () => {
        const input = h('input', { type: 'file', accept: 'image/*,.pdf,.eps', onchange: async () => {
          const f = input.files?.[0];
          if (!f) return;
          chosen = await this.saveImage(f);
          label.value = this.labelFor('fig', chosen); label.dataset.auto = '1';
          draw();
        } });
        input.click();
      } }, h('span', { class: 'img-ph' }, '⤒'), h('span', { class: 'img-name' }, 'Upload from computer…')));
    };
    draw();
    label.oninput = () => delete label.dataset.auto;
    const m = modal('Insert figure', h('div', null,
      h('div', { class: 'small muted', style: 'margin-bottom:6px' }, 'Pick an image, or upload one. Tip: you can also drag or paste an image straight into the text.'),
      grid,
      h('label', { class: 'field' }, h('span', null, 'Caption'), cap),
      h('div', { class: 'row' }, h('label', { class: 'field grow' }, h('span', null, 'Label (for cross-references)'), label),
        h('label', { class: 'field grow' }, h('span', null, 'Size'), width, wlabel))), [
      { label: 'Cancel' },
      { label: 'Insert', primary: true, onClick: () => {
        if (!chosen) { toast('Pick or upload an image first', 'error'); return false; }
        const b = this.figureMarkup(chosen, cap.value.trim() || 'Caption', label.value.trim() || this.labelFor('fig', chosen), +width.value);
        this.insertBlock(b.text, cap.value.trim() ? undefined : b.sel);
        this.ensurePackage('graphicx');
      } },
    ], { wide: true });
    void m;
  }

  // ---------- tables ----------
  /** Whether `at` is inside some table(...) call, parsable or not. */
  private cursorInTypTable(doc: string, at: number) {
    for (const m of doc.slice(0, at).matchAll(/(?<![.\w])table\(/g)) {
      let depth = 0;
      for (let i = m.index! + 5; i < doc.length; i++) { const c = doc[i]; if (c === '(') depth++; else if (c === ')' && --depth === 0) { if (i >= at) return true; break; } }
    }
    return false;
  }
  /** Grid editor for the table at `pos` (or the cursor); with no table there, makes a new one. */
  private tableEditor(pos?: number) {
    const L = this.editor.lang;
    if (!L) return toast('Tables can be added in .tex and .typ files', 'info');
    const doc = this.editor.doc;
    const at = pos ?? this.editor.cursor;
    const found = L === 'tex' ? RE.tableAt(doc, at) : null;
    const typFound = L === 'typ' ? RE.typTableAt(doc, at) : null;
    const origTable = found ? doc.slice(found.from, found.to) : typFound ? doc.slice(typFound.from, typFound.to) : '';
    if (found && /(^|[^\\])%/.test(doc.slice(found.from, found.to))) return toast('This table has % comments inside it, so it is safer to edit it in the source.', 'info');
    if (L === 'typ' && !typFound && /(?<![.\w])table\(/.test(doc.slice(Math.max(0, at - 3000), at + 200)) && this.cursorInTypTable(doc, at))
      return toast('This table uses features the grid can’t show (row spans, vertical lines or computed cells), so it is safer to edit it in the source.', 'info');
    if (typFound && /(^|\s)\/\//.test(doc.slice(typFound.from, typFound.to))) return toast('This table has // comments inside it, so it is safer to edit it in the source.', 'info');
    const t: RE.TableModel = found || typFound || RE.newTable(3, 3);
    if (!found && !typFound) t.rows[0].cells = t.rows[0].cells.map((_, i) => `Header ${i + 1}`);
    const detected = found ? RE.detectBorders(found) : typFound ? RE.detectTypBorders(typFound) : 'header';
    const borders = h('select', { class: 'input' },
      ...(detected === 'keep' ? [h('option', { value: 'keep' }, 'Keep as they are')] : []),
      h('option', { value: 'header' }, 'Lines above and below the header'),
      h('option', { value: 'all' }, 'All horizontal lines'),
      h('option', { value: 'booktabs' }, 'Publication style (booktabs)'),
      h('option', { value: 'none' }, 'No lines'));
    borders.value = detected;
    const vbars = h('input', { type: 'checkbox', checked: t.bars });
    const grid = h('table', { class: 'tbl-grid' });
    const cap = h('input', { class: 'input', value: 'Caption' });
    const label = h('input', { class: 'input', value: this.labelFor('tab', 'table') });

    /** Which cell of row r covers grid column c. */
    const cellAt = (r: RE.TableRow, c: number) => { let acc = 0; for (let i = 0; i < r.cells.length; i++) { acc += r.spans[i]; if (c < acc) return i; } return -1; };
    const sync = () => grid.querySelectorAll<HTMLInputElement>('input[data-r]').forEach((inp) => { t.rows[+inp.dataset.r!].cells[+inp.dataset.c!] = inp.value; });
    const addRow = (at: number) => { sync(); t.rows.splice(at, 0, { cells: Array(t.cols.length).fill(''), spans: Array(t.cols.length).fill(1), before: '', end: '' }); draw(); (grid.querySelector(`input[data-r="${at}"][data-c="0"]`) as HTMLInputElement)?.focus(); };
    const draw = () => {
      const alignSel = (c: number) => {
        const v = t.cols[c];
        const s = h('select', { class: 'tbl-align', title: 'Column alignment', onchange: () => { t.cols[c] = s.value; } },
          h('option', { value: 'l' }, '⇤ Left'), h('option', { value: 'c' }, '↔ Centre'), h('option', { value: 'r' }, '⇥ Right'),
          ...(/^[lcr]$/.test(v) ? [] : [h('option', { value: v }, v.length > 10 ? v.slice(0, 10) + '…' : v)]));
        s.value = v;
        return s;
      };
      grid.replaceChildren(
        h('tr', null, ...t.cols.map((_, c) => h('th', null, alignSel(c),
          h('button', { class: 'tbl-x', title: 'Delete column', onclick: () => {
            if (t.cols.length < 2) return;
            sync();
            t.cols.splice(c, 1);
            for (const r of t.rows) {
              const i = cellAt(r, c);
              if (i < 0) continue;
              if (r.spans[i] > 1) { r.spans[i]--; r.cells[i] = r.cells[i].replace(/^\\multicolumn\{\d+\}/, `\\multicolumn{${r.spans[i]}}`); }
              else { r.cells.splice(i, 1); r.spans.splice(i, 1); }
            }
            draw();
          } }, '✕'))), h('th')),
        ...t.rows.map((r, ri) => h('tr', { class: ri === 0 ? 'head' : '' },
          ...r.cells.map((cell, ci) => h('td', { colSpan: r.spans[ci] || 1 },
            h('input', { class: 'tbl-cell', value: cell, 'data-r': ri, 'data-c': ci, onkeydown: (e: KeyboardEvent) => {
              const last = ri === t.rows.length - 1 && ci === r.cells.length - 1;
              if (e.key === 'Tab' && !e.shiftKey && last) { e.preventDefault(); addRow(t.rows.length); }
              else if (e.key === 'Enter') { e.preventDefault(); const nx = grid.querySelector(`input[data-r="${ri + 1}"][data-c="${ci}"]`) as HTMLInputElement | null; if (nx) nx.focus(); else addRow(ri + 1); }
            } }))),
          ...Array(Math.max(0, t.cols.length - r.spans.reduce((a, b) => a + b, 0))).fill(0).map(() => h('td', { class: 'tbl-missing' })),
          h('td', { class: 'tbl-rowbtns' },
            h('button', { class: 'tbl-x', title: 'Insert a row below', onclick: () => addRow(ri + 1) }, '＋'),
            h('button', { class: 'tbl-x', title: 'Delete row', onclick: () => { if (t.rows.length < 2) return; sync(); t.rows.splice(ri, 1); draw(); } }, '✕')))),
      );
    };
    draw();
    const addCol = () => { sync(); t.cols.push('l'); for (const r of t.rows) { r.cells.push(''); r.spans.push(1); } draw(); };
    // ---- per-cell formatting and merging (the cell last focused) ----
    let focus: { r: number; c: number } | null = null;
    grid.addEventListener('focusin', (e) => { const i = e.target as HTMLElement; if (i.dataset.r) focus = { r: +i.dataset.r, c: +i.dataset.c! }; });
    const typ = L === 'typ';
    /** A cell's text split into a merge wrapper and its content. */
    const parts = (text: string) => {
      const m = typ ? null : /^(\\multicolumn\{\d+\}\{[^}]*\}\{|\\multirow\{\d+\}\{[^}]*\}\{)([\s\S]*)\}$/.exec(text.trim());
      return m ? { pre: m[1], inner: m[2], post: '}' } : { pre: '', inner: text.trim(), post: '' };
    };
    const refocus = (r: number, c: number) => setTimeout(() => (grid.querySelector(`input[data-r="${r}"][data-c="${c}"]`) as HTMLInputElement | null)?.focus(), 0);
    const cellFmt = (kind: 'b' | 'i') => {
      if (!focus) return toast('Click a cell first', 'info');
      sync();
      const row = t.rows[focus.r], p = parts(row.cells[focus.c] ?? '');
      const [o, c] = typ ? (kind === 'b' ? ['*', '*'] : ['_', '_']) : kind === 'b' ? ['\\textbf{', '}'] : ['\\textit{', '}'];
      const on = p.inner.startsWith(o) && p.inner.endsWith(c) && p.inner.length >= o.length + c.length;
      const inner = on ? p.inner.slice(o.length, p.inner.length - c.length) : p.inner ? o + p.inner + c : '';
      row.cells[focus.c] = p.pre + inner + p.post;
      draw(); refocus(focus.r, focus.c);
    };
    /** Grid column where cell i of row r starts. */
    const colOf = (r: RE.TableRow, i: number) => r.spans.slice(0, i).reduce((a, b) => a + b, 0);
    const mergeRight = () => {
      if (!focus) return toast('Click a cell first', 'info');
      sync();
      const row = t.rows[focus.r], i = focus.c;
      if (i + 1 >= row.cells.length) return toast('There is no cell to the right to merge with', 'info');
      const a = parts(row.cells[i]), b = parts(row.cells[i + 1]);
      if (/multirow/.test(a.pre + b.pre)) return toast('Split the cells merged downwards first', 'info');
      const span = row.spans[i] + row.spans[i + 1];
      const inner = [a.inner, b.inner].filter(Boolean).join(' ');
      row.cells.splice(i, 2, typ ? inner : `\\multicolumn{${span}}{c}{${inner}}`);
      row.spans.splice(i, 2, span);
      t.merged = true;
      draw(); refocus(focus.r, i);
    };
    const mergeDown = () => {
      if (!focus) return toast('Click a cell first', 'info');
      if (typ) return toast('Merging down isn’t available for Typst tables in the grid yet; use table.cell(rowspan: …) in the source', 'info');
      sync();
      const row = t.rows[focus.r], col = colOf(row, focus.c);
      const p = parts(row.cells[focus.c]);
      const cur = /^\\multirow\{(\d+)\}/.exec(p.pre), n = (cur ? +cur[1] : 1) + 1;
      const below = t.rows[focus.r + n - 1];
      if (!below) return toast('There is no row below to merge with', 'info');
      const bi = below.cells.findIndex((_, k) => colOf(below, k) === col);
      if (bi < 0 || below.spans[bi] !== row.spans[focus.c]) return toast('The cell below has a different width', 'info');
      const extra = parts(below.cells[bi]).inner;
      below.cells[bi] = '';
      const inner = [p.inner, extra].filter(Boolean).join(' ');
      row.cells[focus.c] = row.spans[focus.c] > 1 ? `\\multicolumn{${row.spans[focus.c]}}{c}{\\multirow{${n}}{*}{${inner}}}` : `\\multirow{${n}}{*}{${inner}}`;
      t.merged = true; needsMultirow = true;
      draw(); refocus(focus.r, focus.c);
    };
    const split = () => {
      if (!focus) return toast('Click a cell first', 'info');
      sync();
      const row = t.rows[focus.r], i = focus.c;
      let text = row.cells[i] ?? '';
      const span = row.spans[i];
      for (let k = 0; k < 2 && parts(text).pre; k++) text = parts(text).inner;
      if (span === 1 && text === row.cells[i]) return toast('This cell isn’t merged', 'info');
      row.cells.splice(i, 1, text, ...Array(span - 1).fill(''));
      row.spans.splice(i, 1, ...Array(span).fill(1));
      draw(); refocus(focus.r, i);
    };
    let needsMultirow = false;
    const cellBar = h('div', { class: 'row tbl-cellbar', style: 'gap:6px;margin:0 0 6px' },
      h('span', { class: 'small muted' }, 'Cell:'),
      h('button', { class: 'btn small-btn', title: 'Bold cell', onmousedown: (e: Event) => e.preventDefault(), onclick: () => cellFmt('b') }, h('b', null, 'B')),
      h('button', { class: 'btn small-btn', title: 'Italic cell', onmousedown: (e: Event) => e.preventDefault(), onclick: () => cellFmt('i') }, h('i', null, 'I')),
      h('span', { class: 'vsep' }),
      h('button', { class: 'btn small-btn', title: 'Merge with the cell to the right', onmousedown: (e: Event) => e.preventDefault(), onclick: mergeRight }, '⇥ Merge right'),
      ...(typ ? [] : [h('button', { class: 'btn small-btn', title: 'Merge with the cell below (\\multirow)', onmousedown: (e: Event) => e.preventDefault(), onclick: mergeDown }, '⤓ Merge down')]),
      h('button', { class: 'btn small-btn', title: 'Undo merging for this cell', onmousedown: (e: Event) => e.preventDefault(), onclick: split }, 'Split'));
    const editing = !!(found || typFound);
    const m = modal(editing ? 'Edit table' : 'Insert table', h('div', null,
      cellBar,
      h('div', { class: 'tbl-scroll' }, grid),
      h('div', { class: 'row', style: 'margin:8px 0 4px;gap:8px' },
        h('button', { class: 'btn', onclick: () => addRow(t.rows.length) }, '＋ Row'),
        h('button', { class: 'btn', onclick: addCol }, '＋ Column'),
        h('span', { class: 'grow' }),
        h('span', { class: 'small muted' }, `Tab moves to the next cell; Tab in the last cell adds a row. Cells can hold ${L === 'typ' ? 'Typst ($x^2$, *bold*)' : 'LaTeX ($x^2$, \\textbf{…})'}.`)),
      h('div', { class: 'row', style: 'gap:12px;align-items:flex-end' },
        h('label', { class: 'field grow' }, h('span', null, 'Lines'), borders),
        L === 'tex' ? h('label', { class: 'check-row', style: 'margin-bottom:14px' }, vbars, ' Vertical lines between columns') : ''),
      t.merged ? h('div', { class: 'small muted', style: 'margin-top:4px' }, `This table has merged cells (${L === 'typ' ? 'colspan' : '\\multicolumn / \\multirow'}). They are kept as written; check them after adding or removing columns.`) : '',
      editing ? '' : h('div', { class: 'row', style: 'gap:12px' }, h('label', { class: 'field grow' }, h('span', null, 'Caption'), cap), h('label', { class: 'field grow' }, h('span', null, 'Label'), label))), [
      { label: 'Cancel' },
      { label: editing ? 'Update table' : 'Insert table', primary: true, onClick: () => {
        sync();
        t.bars = vbars.checked;
        const b = borders.value as RE.Borders;
        if (typFound) { this.replaceStable(typFound.from, typFound.to, origTable, RE.typstTableOut(t, b, typFound.typ)); return; }
        if (L === 'typ') {
          this.insertBlock(`#figure(\n  ${RE.typstTable(t, b)},\n  caption: [${cap.value}],\n) <${label.value}>`);
          return;
        }
        // Packages after the table is written: adding one first would shift the table's position.
        const pkgs = () => {
          if (b === 'booktabs') this.ensurePackage('booktabs');
          if (needsMultirow || t.rows.some((r) => r.cells.some((c) => /\\multirow\{/.test(c)))) this.ensurePackage('multirow');
        };
        if (found) { if (this.replaceStable(found.from, found.to, origTable, RE.serializeTable(t, b))) pkgs(); return; }
        const body = RE.serializeTable({ ...t, indent: '  ' }, b);
        const text = `\\begin{table}[htbp]\n  \\centering\n  ${body}\n  \\caption{${cap.value}}\n  \\label{${label.value}}\n\\end{table}`;
        this.insertBlock(text); pkgs();
      } },
    ], { wide: true });
    setTimeout(() => (grid.querySelector('input.tbl-cell') as HTMLInputElement | null)?.focus(), 30);
    void m;
  }

  // ---------- citations and cross-references ----------
  /** A searchable list dialog with arrow keys, Enter and (optionally) multi-select. */
  private pickList<T>(title: string, items: T[], opts: { render: (it: T) => Node[]; text: (it: T) => string; onPick: (sel: T[]) => void; multi?: boolean; empty: Node; footer?: (close: () => void) => Node; placeholder: string }) {
    const q = h('input', { class: 'input', placeholder: opts.placeholder });
    const list = h('div', { class: 'pick-list' });
    const chosen = new Set<T>();
    let shown: T[] = [], hi = 0;
    const done = (sel: T[]) => { if (!sel.length) return; m.close(); opts.onPick(sel); };
    const draw = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      shown = items.filter((it) => { const t = opts.text(it).toLowerCase(); return words.every((w) => t.includes(w)); });
      hi = Math.min(hi, Math.max(0, shown.length - 1));
      list.replaceChildren(...(shown.length ? shown.slice(0, 300).map((it, i) => h('div', {
        class: `pick-item ${i === hi ? 'hi' : ''} ${chosen.has(it) ? 'chosen' : ''}`,
        onclick: (e: MouseEvent) => { if (opts.multi && (e.ctrlKey || e.metaKey || chosen.size)) { chosen.has(it) ? chosen.delete(it) : chosen.add(it); hi = i; draw(); } else done([it]); },
      }, opts.multi ? h('span', { class: 'pick-check', onclick: (e: Event) => { e.stopPropagation(); chosen.has(it) ? chosen.delete(it) : chosen.add(it); hi = i; draw(); } }, chosen.has(it) ? '☑' : '☐') : '', h('div', { class: 'pick-body' }, ...opts.render(it)))) : [opts.empty]));
      list.querySelector('.hi')?.scrollIntoView({ block: 'nearest' });
      insertBtn.textContent = chosen.size > 1 ? `Insert ${chosen.size}` : 'Insert';
    };
    const insertBtn = h('button', { class: 'btn primary', onclick: () => done(chosen.size ? [...chosen] : shown[hi] ? [shown[hi]] : []) }, 'Insert');
    q.oninput = () => { hi = 0; draw(); };
    q.onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.min(hi + 1, shown.length - 1); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); hi = Math.max(hi - 1, 0); draw(); }
      else if (e.key === ' ' && opts.multi && e.ctrlKey && shown[hi]) { e.preventDefault(); chosen.has(shown[hi]) ? chosen.delete(shown[hi]) : chosen.add(shown[hi]); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); done(chosen.size ? [...chosen] : shown[hi] ? [shown[hi]] : []); }
    };
    const m = modal(title, h('div', null, q, h('div', { style: 'height:8px' }), list,
      h('div', { class: 'row', style: 'margin-top:10px;gap:8px;align-items:center' }, opts.footer?.(() => m.close()) || '', h('span', { class: 'grow' }),
        opts.multi ? h('span', { class: 'small muted' }, 'Tick several to cite them together') : '', insertBtn)), [], { wide: true });
    draw();
    q.focus();
  }

  private citePicker(preselect?: string) {
    const L = this.editor.lang;
    if (!L) return toast('Citations can be added in .tex and .typ files', 'info');
    const entries = T.bibEntries(this.fileRecord());
    const insert = (keys: string[]) => {
      if (L === 'typ') { this.editor.insert(keys.map((k) => `@${k}`).join(' ')); return; }
      // Inside an existing \cite{...}: add to it.
      const doc = this.editor.doc, pos = this.editor.cursor;
      const m = /\\(?:no)?cite[a-zA-Z]*\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/.exec(doc.slice(Math.max(0, pos - 300), pos));
      if (m && doc.indexOf('}', pos) >= 0 && !doc.slice(pos, doc.indexOf('}', pos)).includes('\n')) {
        const close = doc.indexOf('}', pos);
        const have = doc.slice(pos - m[1].length, close).split(',').map((k) => k.trim()).filter(Boolean);
        const all = [...have, ...keys.filter((k) => !have.includes(k))];
        this.editor.replaceRange(pos - m[1].length, close + 1, all.join(',') + '}');
        return;
      }
      const before = doc.slice(Math.max(0, pos - 1), pos);
      this.editor.insert(`${before && !/[\s~(]/.test(before) ? '~' : ''}\\cite{${keys.join(',')}}`);
    };
    if (preselect) return insert([preselect]);
    this.pickList('Insert citation', entries, {
      placeholder: 'Search by author, title, year or key…', multi: true,
      text: (e) => `${e.key} ${e.author} ${e.title} ${e.year} ${e.venue}`,
      render: (e) => [h('div', { class: 'pick-title' }, e.title || e.key), h('div', { class: 'pick-meta' }, [e.author, e.year, e.venue].filter(Boolean).join(' · '), h('code', null, e.key))],
      onPick: (sel) => insert(sel.map((e) => e.key)),
      empty: h('div', { class: 'muted', style: 'padding:12px' }, entries.length ? 'Nothing matches.' : 'No bibliography yet. Add a reference by DOI, arXiv ID or BibTeX to start one.'),
      footer: (close) => h('button', { class: 'btn', onclick: () => { close(); this.addBibEntry(); } }, '＋ Add by DOI, arXiv ID or BibTeX…'),
    });
  }

  /** Paste a BibTeX entry: it goes into the project's .bib file (created if needed) and is cited. */
  private addBibEntry() {
    const ta = h('textarea', { class: 'input', rows: 9, placeholder: '10.1038/s41586-020-2649-2   or   arXiv:2101.00001   or\n\n@article{smith2024,\n  author = {Smith, Jane and Doe, John},\n  title = {…},\n  journal = {…},\n  year = {2024},\n}', style: 'font-family:var(--font-mono, monospace);font-size:12px' });
    const status = h('div', { class: 'small muted', style: 'min-height:1.4em;margin-top:4px' });
    const add = (text: string) => {
      const m = /@(\w+)\s*\{\s*([^,\s]+)\s*,/.exec(text);
      if (!m) { toast('That doesn’t look like a BibTeX entry, DOI or arXiv ID', 'error'); return false; }
      const bibs = [...this.files.keys()].filter((p) => p.endsWith('.bib'));
      const target = bibs[0] || 'references.bib';
      const old = (this.files.get(target) as string) || '';
      const doi = /doi\s*=\s*[{"]([^}"]+)/i.exec(text)?.[1];
      const same = doi ? T.bibEntries({ [target]: old }).find((e) => e.doi.toLowerCase() === doi.toLowerCase()) : null;
      if (same) { toast(`That paper is already in ${target} as ${same.key}; citing it`, 'info'); this.citePicker(same.key); return true; }
      if (new RegExp(`@\\w+\\s*\\{\\s*${m[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*,`).test(old)) toast(`${m[2]} is already in ${target}; citing it`, 'info');
      else this.setFile(target, (old.trim() ? old.replace(/\s*$/, '\n\n') : '') + text + '\n', 'ui');
      this.ensureBibliography(target);
      this.citePicker(m[2]);
      return true;
    };
    const dlg = modal('Add a reference', h('div', null,
      h('div', { class: 'small muted', style: 'margin-bottom:6px' }, 'Paste a DOI, a doi.org link or an arXiv ID and it is looked up for you; or paste BibTeX (Google Scholar: “Cite” → “BibTeX”; Zotero/Mendeley: export as BibTeX).'), ta, status), [
      { label: 'Cancel' },
      { label: 'Add and cite', primary: true, onClick: () => {
        const text = ta.value.trim();
        import('./doi').then(async ({ findDoi, bibtexForDoi, tidyBibtex }) => {
          const doi = findDoi(text);
          if (!doi) { if (add(/^@\w+\s*\{[^\n]*,\s*\w+\s*=/.test(text) && !text.includes('\n  ') ? tidyBibtex(text) : text)) dlg.close(); return; }
          status.textContent = `Looking up ${doi}…`;
          const bib = await bibtexForDoi(doi);
          if (!bib) { status.textContent = `Couldn’t find ${doi} at Crossref or doi.org. Check it, or paste the BibTeX instead.`; return; }
          dlg.close();
          add(bib);
        }).catch(() => { status.textContent = 'Lookup failed (offline?). Paste the BibTeX instead.'; });
        return false;
      } },
    ]);
    setTimeout(() => ta.focus(), 30);
  }

  /** If the document never prints a bibliography, add one so new citations resolve. */
  private ensureBibliography(bib: string) {
    if (!this.project) return;
    const all = [...this.files.entries()].filter(([p, c]) => typeof c === 'string' && /\.(tex|typ)$/.test(p)).map(([, c]) => c as string).join('\n');
    if (/\\bibliography\{|\\addbibresource|\\printbibliography|#bibliography\(|\\begin\{thebibliography\}/.test(all)) return;
    const mainPath = this.project.mainFile, main = this.files.get(mainPath);
    if (typeof main !== 'string') return;
    let next: string;
    if (mainPath.endsWith('.typ')) next = main.replace(/\s*$/, `\n\n#bibliography("${bib}")\n`);
    else {
      const at = main.lastIndexOf('\\end{document}');
      if (at < 0) return;
      next = main.slice(0, at) + `\\bibliographystyle{plain}\n\\bibliography{${bib.replace(/\.bib$/, '')}}\n\n` + main.slice(at);
    }
    if (mainPath === this.current) this.editor.replaceContent(next); else this.setFile(mainPath, next, 'ui');
    toast(`Added a bibliography to ${mainPath}`, 'info');
  }

  private refPicker() {
    const L = this.editor.lang;
    if (!L) return toast('Cross-references can be added in .tex and .typ files', 'info');
    const info: T.LabelInfo[] = L === 'typ' ? T.typLabelInfo(this.fileRecord()) : T.labelInfo(this.fileRecord());
    // Headings, captioned figures/tables and equations without a label: picking one adds the label too.
    type Item = T.LabelInfo & { add?: T.Unlabelled };
    const items: Item[] = [...info, ...(L === 'tex' ? T.unlabelled(this.fileRecord()).map((u) => ({ label: '', kind: u.kind, text: u.text, file: u.file, add: u })) : [])];
    const icon = { figure: '🖼', table: '▦', equation: '∑', section: '§', other: '🏷' };
    const word = { figure: 'Fig.~', table: 'Table~', equation: 'Eq.~', section: 'Section~', other: '' };
    const amsmath = [...this.files.values()].some((c) => typeof c === 'string' && /\\usepackage(\[[^\]]*\])?\{[^}]*\b(amsmath|mathtools)\b/.test(c));
    this.pickList<Item>('Insert cross-reference', items, {
      placeholder: 'Search labels, captions and headings…',
      text: (l) => `${l.label} ${l.kind} ${l.text}`,
      render: (l) => [h('div', { class: 'pick-title' }, `${icon[l.kind]} `, l.text || l.label),
        h('div', { class: 'pick-meta' }, l.kind === 'other' ? '' : l.kind, l.add ? h('span', { class: 'pick-add' }, '＋ adds a label') : h('code', null, l.label), l.add && l.file !== this.current ? ` · ${l.file}` : '')],
      onPick: ([l]) => {
        if (l.add) {
          l.label = T.newLabel(l.add, new Set(T.labels(this.fileRecord())));
          const ins = `\\label{${l.label}}`;
          if (l.add.file === this.current) this.editor.insertAt(l.add.at, ins);
          else { const c = this.files.get(l.add.file) as string; this.setFile(l.add.file, c.slice(0, l.add.at) + ins + c.slice(l.add.at), 'ui'); }
        }
        if (L === 'typ') return this.editor.insert(`@${l.label}`);
        const doc = this.editor.doc, pos = this.editor.cursor;
        const typed = /(Fig(ure)?s?\.?|Tables?|Tab\.|Eqs?\.?|Equations?|Sections?|Sec\.|Chapters?|Appendix)\s*~?$/i.test(doc.slice(Math.max(0, pos - 14), pos));
        const ref = l.kind === 'equation' ? (amsmath ? `\\eqref{${l.label}}` : `(\\ref{${l.label}})`) : `\\ref{${l.label}}`;
        const pre = typed ? (/~$/.test(doc.slice(pos - 1, pos)) || /\s$/.test(doc.slice(pos - 1, pos)) ? '' : '~') : (doc.slice(pos - 1, pos) && !/\s/.test(doc.slice(pos - 1, pos)) ? ' ' : '') + word[l.kind];
        this.editor.insert(pre + ref);
      },
      empty: h('div', { class: 'muted', style: 'padding:12px' }, items.length ? 'Nothing matches.' : 'No labels yet. Figures and tables inserted from the toolbar get a label automatically; you can also add \\label{name} after a heading or caption.'),
    });
  }

  private async commentOnLine() {
    if (!this.current || typeof this.files.get(this.current) !== 'string') return;
    const line = this.editor.cursorLine();
    const text = await promptDialog('Add comment', `Comment on ${this.current}, line ${line}`, '', 'Comment');
    if (!text) return;
    this.addComment(this.current, line, text);
    if (this.drawer !== 'comments') this.toggleDrawer('comments'); else this.hooks.drawer?.('comments');
  }

  // ---------- menus ----------
  /** Add a .typ copy of every .tex file (LaTeX sources are kept) and switch the project to Typst. */
  private async convertToTypst() {
    if (!this.project) return;
    const { latexToTypst } = await import('./tex-to-typst');
    const bibs = [...this.files.keys()].filter((p) => p.endsWith('.bib'));
    const tex = [...this.files.entries()].filter(([p, c]) => p.endsWith('.tex') && typeof c === 'string') as [string, string][];
    if (!tex.length) return toast('No .tex files to convert', 'info');
    for (const [p, c] of tex) {
      const target = p.replace(/\.tex$/, '.typ');
      const out = latexToTypst(c, { bib: bibs, files: [...this.files.keys()] });
      // Only the main file gets the page/text setup; included files are plain content.
      this.setFile(target, p === this.project.mainFile ? out : out.split('\n').filter((l) => !/^#set |^\/\/ (Converted|unrecognised)/.test(l)).join('\n').trim() + '\n', 'ui');
    }
    const main = this.project.mainFile.replace(/\.tex$/, '.typ');
    await this.updateProject({ mainFile: main, engine: 'typst' });
    this.renderTree();
    this.openFile(main);
    toast(`Converted ${tex.length} file(s) to Typst. Your .tex files are unchanged; set one as main to switch back.`, 'success');
    this.compile();
  }

  private compileMenu(anchor: HTMLElement) {
    const s = settings.get();
    const p = this.project!;
    menu(anchor, [
      { label: 'pdfLaTeX', checked: p.engine === 'pdflatex', onClick: () => { this.updateProject({ engine: 'pdflatex' }); this.compile(); } },
      { label: 'XeLaTeX', checked: p.engine === 'xelatex', onClick: () => { this.updateProject({ engine: 'xelatex' }); this.compile(); } },
      { label: 'LuaLaTeX', checked: p.engine === 'lualatex', onClick: () => { this.updateProject({ engine: 'lualatex' }); this.compile(); } },
      { label: 'Typst', checked: p.engine === 'typst', disabled: !p.mainFile.endsWith('.typ'), onClick: () => { this.updateProject({ engine: 'typst' }); this.compile(); } },
      { label: 'Convert this project to Typst…', disabled: this.isTypst, onClick: () => this.convertToTypst() },
      '-',
      this.isTypst
        ? { label: 'Live preview while typing (Typst)', checked: s.typstLive, onClick: () => settings.set({ typstLive: !s.typstLive }) }
        : { label: 'Auto-compile while typing', checked: s.autoCompile, onClick: () => settings.set({ autoCompile: !s.autoCompile }) },
      { label: 'Draft mode (faster, no images)', checked: s.draftMode, onClick: () => { settings.set({ draftMode: !s.draftMode }); this.compile(); } },
      ...(this.isTypst ? [] : [{ label: 'Clean build (forget .aux/.toc/.bbl, full recompile)', onClick: () => { forgetAux(p.id); this.compile(); } }]),
      ...(p.texPackages?.length ? [{ label: `Extra TeX packages: ${p.texPackages.join(', ')}`, onClick: async () => {
        const v = await promptDialog('Extra TeX packages', 'TeX Live packages missing from the in-browser bundle, cached in this browser and added to every compile (comma-separated; empty to remove). Normal TeX installs already have them.', p.texPackages!.join(', '));
        if (v !== null) { const list = v.split(/[\s,]+/).filter(Boolean); await this.updateProject({ texPackages: list.length ? list : undefined }); forgetAux(p.id); this.compile(); }
      } }] : []),
      '-',
      { label: `Main document: ${p.mainFile}`, onClick: async () => {
        const choices = [...this.files.keys()].filter((f) => /\.(tex|typ)$/.test(f));
        const v = await promptDialog('Main document', `One of: ${choices.join(', ')}`, p.mainFile);
        if (v && this.files.has(v)) { this.updateProject({ mainFile: v }); this.renderTree(); this.compile(); }
      } },
    ]);
  }

  private exportMenu(anchor: HTMLElement) {
    menu(anchor, [
      { label: 'Download PDF', disabled: !this.lastCompile?.pdf, onClick: () => this.downloadPdf() },
      { label: 'Download source (.zip)', onClick: () => this.downloadZip() },
      { label: 'Download log', disabled: !this.lastCompile, onClick: () => download('output.log', this.lastCompile!.log, 'text/plain') },
      { label: 'Word count (whole project)…', onClick: () => this.wordCountDialog() },
      '-',
      { label: 'Save as template…', onClick: () => import('./projects-view').then((m) => m.saveAsTemplate(this.project!, Object.fromEntries(this.files))) },
    ]);
  }

  downloadPdf() {
    if (!this.lastCompile?.pdf) return toast('Compile first', 'info');
    download(`${this.project!.name.replace(/[^\w.-]+/g, '_')}.pdf`, this.lastCompile.pdf as BlobPart, 'application/pdf');
  }

  async downloadZip() {
    const { zipSync } = await import('fflate');
    const entries: Record<string, Uint8Array> = {};
    for (const [p, c] of this.files) if (!p.startsWith('.overtheleaf/')) entries[p] = typeof c === 'string' ? new TextEncoder().encode(c) : c;
    download(`${this.project!.name.replace(/[^\w.-]+/g, '_')}.zip`, zipSync(entries) as BlobPart, 'application/zip');
  }

  private wordCountDialog() {
    const files = this.fileRecord();
    const rows = Object.entries(files).filter(([p, c]) => /\.(tex|typ)$/.test(p) && typeof c === 'string').map(([p, c]) => [p, p.endsWith('.typ') ? T.typstWordCount(c as string) : T.wordCount(c as string)] as const);
    const total = rows.reduce((a, [, w]) => ({ words: a.words + w.words, headers: a.headers + w.headers, math: a.math + w.math }), { words: 0, headers: 0, math: 0 });
    modal('Word count', h('div', null,
      h('p', null, h('b', null, `${total.words} words`), ` · ${total.headers} headings · ${total.math} maths blocks`),
      h('table', { style: 'width:100%;font-size:13px' }, rows.map(([p, w]) => h('tr', null, h('td', null, p), h('td', { style: 'text-align:right' }, `${w.words}`)))),
      h('p', { class: 'small muted' }, 'Approximation: counts text between \\begin{document} and \\end{document}, excluding commands, maths, figures and tables.')), [{ label: 'Close' }]);
  }

  private async renameProject() {
    const n = await promptDialog('Rename project', 'Name', this.project!.name, 'Rename');
    if (n) this.updateProject({ name: n });
  }
}

// ---------- small view helpers ----------
export interface Dialogs { share(): void; github(): void; folder(): void; drive(): void; settings(): void }

function diagRow(d: Diagnostic, onClick: () => void) {
  return h('div', { class: `diag ${d.severity}`, onclick: onClick },
    h('span', { class: 'sev' }, d.severity === 'info' ? 'box' : d.severity),
    h('div', { class: 'grow' }, h('div', null, d.message), h('div', { class: 'small muted' }, [d.file, d.line].filter(Boolean).join(':')), d.context ? h('pre', null, d.context) : null));
}

function fileIcon(p: string) {
  if (p.endsWith('.tex')) return '𝑇';
  if (p.endsWith('.typ')) return '𝘵';
  if (p.endsWith('.bib')) return '📚';
  if (/\.(png|jpe?g|gif|svg|webp|eps)$/i.test(p)) return '🖼';
  if (p.endsWith('.pdf')) return '📕';
  if (/\.(sty|cls|bst)$/.test(p)) return '⚙';
  return '📄';
}

function commonPrefix(names: string[]) {
  if (!names.length) return '';
  const first = names[0].split('/');
  let i = 0;
  while (i < first.length - 1 && names.every((n) => n.split('/')[i] === first[i])) i++;
  return i ? first.slice(0, i).join('/') + '/' : '';
}

function splitter(prev: HTMLElement, _side: 'left') {
  const el = h('div', { class: 'splitter' });
  el.addEventListener('mousedown', (e) => {
    e.preventDefault();
    el.classList.add('drag');
    const startX = e.clientX, startW = prev.getBoundingClientRect().width;
    document.body.style.cursor = 'col-resize';
    const move = (ev: MouseEvent) => { prev.style.flex = '0 0 auto'; prev.style.width = `${Math.max(120, startW + ev.clientX - startX)}px`; };
    const up = () => { el.classList.remove('drag'); document.body.style.cursor = ''; document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
  return el;
}

export function leafLogo() {
  return logoElement(24);
}

export function githubMark() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('width', '14');
  s.setAttribute('height', '14');
  s.style.verticalAlign = '-2px';
  s.innerHTML = '<path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>';
  return s;
}

export { initEngine };
