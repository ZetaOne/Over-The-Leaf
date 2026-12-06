<p align="center"><img src="public/logo.svg" width="120" alt="Over-The-Leaf logo: a cocktail glass of green juice with a leaf-shaped lime wedge and a straw"></p>

# Over-The-Leaf

A **local-first, open-source LaTeX editor** in the spirit of Overleaf. TeX Live 2026
runs **inside your browser as WebAssembly**, so your documents and the compilation stay
on your computer. Nothing is uploaded unless you push to GitHub or start a
peer-to-peer live session.

## Features

| | |
|---|---|
| **Compile in the browser** | pdfLaTeX, XeLaTeX, LuaLaTeX, plus BibTeX, Biber (BibLaTeX) and makeindex, using [texlyre-busytex](https://github.com/TeXlyre/texlyre-busytex) (TeX Live 2026 → WASM) in a Web Worker. Works offline after the first download. Recompiles are incremental, like latexmk: `.aux`/`.toc`/`.bbl` are kept between compiles, so an edit usually needs one TeX pass (0.5–2 s instead of 2.5–7 s); extra passes, BibTeX and makeindex run only when references, citations, `.bib` files or index entries change. *Compile ▾ → Clean build* starts fresh. |
| **Typst** | The official [Typst](https://github.com/typst/typst) compiler in WebAssembly ([typst.ts](https://github.com/Myriad-Dreamin/typst.ts)), loaded only when a Typst project is opened. Live preview as you type (typically 5–30 ms per compile), Typst highlighting, autocomplete, linting and folding ([codemirror-lang-typst](https://github.com/kxxt/codemirror-lang-typst)), code formatting with [typstyle](https://github.com/Enter-tainer/typstyle) (Shift+Alt+F), click-to-jump between PDF and source, and `@preview` packages fetched from Typst Universe on demand. Fonts are self-hosted in `public/typst-fonts/` so it works offline. |
| **Typst Universe** | Browse the community's Typst templates (834 that work with the bundled compiler: papers, theses, slides, CVs, books…) with thumbnails; the index and the chosen template are downloaded only when you open the tab. |
| **My library** | Point Settings → GitHub → *Template library repository* at a repo of your own (private works with your GitHub sign-in) containing a `library.json` catalogue, and its templates appear as a “My library” tab in New project. Only the chosen template's files are downloaded; TeX Live packages missing from the WebAssembly bundle can ride along as `texmf/<pkg>.tar.gz`: they go to a package cache in the browser shared by all projects and are added at compile time, so they never clutter the file tree, the GitHub push or the zip (normal TeX installs already have them). The project lists them under *Compile ▾ → Extra TeX packages*. |
| **LaTeX → Typst** | *Convert this project to Typst…* (compile menu) adds a `.typ` next to every `.tex` (sections, emphasis, lists, maths via [tex2typst](https://github.com/qwinsi/tex2typst), figures, tables, code, citations, cross-references, bibliography); commands without a Typst equivalent are listed at the top. All built-in LaTeX templates convert and compile. Pasting LaTeX maths into a `.typ` file converts it automatically. |
| **Editor** | CodeMirror 6 with LaTeX/BibTeX highlighting; autocomplete for commands, environments, `\ref`, `\cite` (from your .bib), `\input` and `\includegraphics`; folding of environments and sections; find & replace; spell check; Vim/Emacs keybindings; formatting toolbar; symbol palette; figure/table/reference inserters. |
| **PDF preview** | pdf.js with zoom, fit width/page, selectable text and dark mode. |
| **SyncTeX** | Double-click the PDF to jump to the source line; **→ PDF** (Ctrl+Alt+→) goes from source to PDF. |
| **Errors** | Parsed log with errors, warnings and bad boxes, each linked to file and line; inline markers in the editor; raw log. |
| **Projects** | Multi-file projects, folders, drag & drop and upload, zip import/export, rename/move, main-document selection, duplicate, archive. |
| **Templates** | 66 built-in templates, including 25 **Created by LLM** templates modelled on the venues and books of a computational-neuroscience reading library (PLOS, eLife, Cell Press, J Neurosci, PNAS, Nature, PRL, Frontiers, SIAM, IOP, bioRxiv/arXiv preprints, reviews, textbooks, response-to-reviewers, grant proposals; unofficial look-alikes using standard packages) and 5 **Typst** templates. The original 36 (with page-1 thumbnails), all tested to compile: IEEE (conference and journal), ACM, Springer LNCS, Elsevier, APS REVTeX, MNRAS, AMS, theses, KOMA-Script, memoir book, Beamer (incl. Metropolis), posters (tikzposter, beamerposter), CVs, letters, exams, homework, lecture notes, Tufte, lab reports, algorithms, chemistry, circuits, TikZ/pgfplots. Also a **gallery of open-licensed GitHub template repos** (loaded only when opened, `public/template-gallery.json`) and **import from any GitHub URL**. |
| **History** | Automatic and labelled versions, side-by-side line diffs, restore a single file or the whole project. |
| **Review** | Line comments with replies, resolve and re-open. Stored in `.overtheleaf/comments.json`, so they travel with GitHub, folder sync and live sessions. |
| **Live collaboration** | Real-time co-editing with Yjs over WebRTC (peer-to-peer, encrypted with the room password), with remote cursors, presence and chat. |
| **GitHub** | Sign in with GitHub (OAuth device flow) or a personal access token. Import repos, create repos, push the project as one commit, pull, and see recent commits. Public repos import without signing in. |
| **Folder sync** | Link a project to a real folder (File System Access API, Chromium-based browsers). Edits made on disk by your own editor, git or an AI agent appear in the app within about 2 s. |
| **Agent-drivable** | MCP server (`bridge/`) for Claude Code, Claude Desktop or any MCP client, plus an in-page `window.overTheLeaf` API. |
| **Themes** | 10 themes: Leaf light/dark, Solarized light/dark, Dracula, Nord, Monokai, GitHub Light, Sepia, High Contrast. Each theme is a small set of CSS variables in `src/themes.ts`. |

## Quick start

```bash
npm install
npm run setup     # downloads the TeX Live WASM bundles (~690 MB) + template class files, installs the bridge
npm run dev       # http://localhost:5173
```

On first compile the browser fetches the basic TeX Live bundle (~95 MB). If a document
needs more, it switches automatically to the *recommended* (~205 MB) or *extra*
(~350 MB) bundle. Bundles are cached by the browser. You can choose a bundle in
Settings → Compiler.

`npm run build` produces a static site in `dist/` that any static host can serve.

### Missing TeX files and fonts

The three bundles hold most of TeX Live, not all of it. When TeX asks for a file that isn't in
them (a font's metrics, a rare package, a class's logo), the engine can fetch that one file
on demand: it asks `GET <endpoint>/<kpathsea format>/<file name>`, the endpoint looks the file
up in `texlive-index.txt` (built by `npm run texlive-index` from TeX Live's package database),
downloads that package from CTAN and returns the file. The browser caches every answer.

- **`npm run dev`** serves the endpoint at `/texlive` (packages cached in `node_modules/.cache/texlive/`).
- **Static deployments** need a small proxy, because CTAN mirrors don't send CORS headers.
  `worker/texlive-proxy.js` is a Cloudflare Worker (free tier is enough); deployment steps are at
  the top of the file. Point the app at it with Settings → Compiler → *Fetch missing TeX files
  from*, or build with `VITE_TEXLIVE_ENDPOINT=<worker URL>` (the Pages workflow reads the
  `TEXLIVE_ENDPOINT` repository variable). Leave it empty to turn fetching off.

XeLaTeX and LuaLaTeX have no system fonts in the browser. `\setmainfont{Arial}`, `{Times New
Roman}`, `{Calibri}`, `{Cambria}`, `{Courier New}`, `{Georgia}`, `{Verdana}` and a few others are
replaced, on a copy of the sources, by free fonts with the same metrics (Arimo, Tinos, Carlito,
Caladea, TeX Gyre Cursor, Gelasio, DejaVu Sans), and the compiler tells you which. To use the
real font, upload its `.ttf`/`.otf` files to the project (e.g. `fonts/MyFont-Regular.ttf`,
`fonts/MyFont-Bold.ttf`); `\setmainfont{My Font}` then finds them by name.

### GitHub Pages

`.github/workflows/pages.yml` deploys on every push to `main`. In the repo, set
**Settings → Pages → Source: GitHub Actions**. The workflow downloads the TeX Live WASM
bundles during the build (they are never committed) and `scripts/prepare-pages.mjs`
splits files over 100 MB (GitHub Pages' per-file limit) into parts; `public/sw.js`, a
service worker, joins them back in the browser. Optional repository variables:
`GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_PROXY`, `SIGNALING_URL`, `TEXLIVE_ENDPOINT`.
Test locally with `BASE_PATH=/Over-The-Leaf/ npm run build:pages && BASE_PATH=/Over-The-Leaf/ npx vite preview`.

### Template thumbnails

`npm run previews` (with `npm run dev` running) compiles every built-in template and
saves page 1 as `public/template-previews/<slug>.png`.

## Driving it with an agent (Claude Code etc.)

```bash
claude mcp add over-the-leaf -- node /path/to/Over-The-Leaf/bridge/server.js
```

The bridge prints a pairing token (also saved in `~/.config/over-the-leaf/bridge-token`).
In the app, open **Settings → Agents**, turn on *Agent bridge* and paste the token. The
agent then gets these tools:

`list_projects, current_project, create_project, open_project, list_files, read_file,
write_file, edit_file, delete_file, rename_file, set_main_file, set_engine, compile,
get_diagnostics, get_log, get_pdf, search_project, save_version, list_versions,
restore_version, list_comments, add_comment, open_file, get_selection`

A typical loop is *edit_file → compile → read errors → fix*. The bridge listens on
`127.0.0.1` only, accepts browser connections only from localhost origins (extend with
`OTL_ALLOWED_ORIGINS`), and requires the pairing token. You can change the port with
`OTL_BRIDGE_PORT` and the token with `OTL_BRIDGE_TOKEN`.

There are two alternatives:
- **Folder sync**: link the project to a folder and let the agent edit files on disk.
- **In-page API**: browser automation can call `await window.overTheLeaf.compile({})`,
  `readFile({path})`, `writeFile({path, content})`, `editFile(...)` and so on. The methods
  match the MCP tools.

## GitHub sign-in

- **Personal access token**: works right away. Use a fine-grained token with *Contents:
  read & write* (and *Administration: write* to create repos), or a classic token with
  the `repo` scope.
- **Sign in with GitHub**: register a GitHub OAuth App, enable *Device Flow*, and set its
  client ID in Settings → GitHub (or `VITE_GITHUB_CLIENT_ID` at build time). GitHub's
  device-flow endpoints lack CORS headers. The dev server proxies them at
  `/github-oauth`; in production, deploy `worker/github-oauth-proxy.js` (a Cloudflare
  Worker that holds no secrets) and set its URL as the OAuth proxy
  (`VITE_GITHUB_OAUTH_PROXY`).

Tokens are stored only in your browser.

## Live collaboration

Peers find each other through a WebRTC signaling server. It only introduces peers and
never sees content, which is encrypted with the room password. Run one with:

```bash
npm run signaling        # ws://localhost:4444 (the default in Settings)
```

For collaborators on other machines, host the signaling server somewhere everyone can
reach, and set its `wss://` URL in the Share dialog. Click **Share → Start live
session** and send the invite link, which contains the room password.

## Architecture

```
src/
  main.ts        boot, dashboard, routing, agent API implementation
  app.ts         project state; one path for edits from editor/agent/disk/collaborators; workspace UI
  editor.ts      CodeMirror 6 setup, LaTeX language, completion, folding, comments gutter
  compiler.ts    texlyre-busytex wrapper, incremental compiles, automatic bundle selection, log parser
  typst.ts       Typst worker client      typst-worker.ts  typst.ts compiler in a Web Worker
  typst-format.ts typstyle (WASM)          tex-to-typst.ts  LaTeX → Typst converter
  universe.ts    Typst Universe index + template download (tar.gz reader)
  library.ts     “My library”: personal template repo (library.json) over the GitHub API
  pdfview.ts     pdf.js viewer        synctex.ts   SyncTeX parser (forward + inverse)
  github.ts      GitHub REST (auth, import, push, pull)
  collab.ts      Yjs + y-webrtc session, presence, chat
  localfolder.ts File System Access API two-way sync
  agent.ts       window API + WebSocket client for the MCP bridge
  templates.ts   template library + GitHub gallery   themes.ts   themes
  store.ts       IndexedDB persistence and settings
bridge/server.js MCP server ⇄ WebSocket ⇄ browser tab
worker/          optional OAuth CORS proxy
scripts/         fetch-template-assets.mjs (publisher classes from CTAN), fetch-typst-fonts.mjs,
                 generate-previews.mjs (template thumbnails), prepare-pages.mjs
```

## Limitations and roadmap

- No shell escape (so `minted` and similar packages won't work): the engine runs in a browser sandbox.
- No visual (rich-text) editor or track changes yet. Comments and history cover review for now.
- TeX's `--halt-on-error` mode means a fatal error produces no PDF; the previous PDF stays visible.
- Folder sync needs a Chromium-based browser.
- Typst: the bundled compiler is Typst 0.14.2; Universe templates that need a newer Typst are offered in their newest compatible version or hidden. Typst has no SyncTeX, so PDF↔source jumps match text.
- A desktop wrapper (Tauri) would remove the need for the OAuth proxy and allow larger local TeX trees.

## License

AGPL-3.0-or-later, matching texlyre-busytex, which it builds on. Template class files
in `public/template-assets/` keep their own licenses (see the README there).
Inspired by Overleaf, TeXlyre, Aldine, ColTex, TexLite and Scribe.
