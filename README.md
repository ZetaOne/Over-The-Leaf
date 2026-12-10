<p align="center"><img src="public/logo.svg" width="110" alt="Over-The-Leaf logo: a cocktail glass of green juice with a leaf-shaped lime wedge and a straw"></p>

<h1 align="center">Over-The-Leaf</h1>

<p align="center">
  <b>A local-first, open-source LaTeX and Typst editor that compiles in your browser.</b><br>
  TeX Live 2026 and Typst run as WebAssembly on your own computer, so your documents never leave it<br>
  unless you push to GitHub or start a live session.
</p>

<p align="center"><sub>By <b>JKG</b> and <b>Claude</b></sub></p>

<p align="center">
  <a href="https://zetaone.github.io/Over-The-Leaf/"><b>▶ Open the app</b></a> ·
  <a href="#using-it">Using it</a> ·
  <a href="#adding-your-own-templates">Your own templates</a> ·
  <a href="#install-and-run-it-yourself">Install</a> ·
  <a href="#deploying">Deploy</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

<p align="center"><img src="docs/media/workspace.png" alt="The Over-The-Leaf workspace: file tree and outline on the left, LaTeX source in the middle, the compiled PDF of an eLife-style paper on the right" width="900"></p>

## Why

- **Private by default.** No account and no server: projects live in your browser's storage and the TeX engine runs on your own computer.
- **Works offline** after the first visit: TeX Live and Typst are cached by the browser.
- **Fast enough to live in.** Recompiles are incremental (often under a second for LaTeX), and Typst updates the preview as you type.
- **Batteries included.** 66 built-in templates (journals, conferences, theses, slides, posters, CVs), 834 Typst Universe templates, a gallery of GitHub template repos, and your own template library.
- **Edits like a word processor, writes LaTeX.** A Word-style toolbar, a visual equation editor, paste from Word and Google Docs, a `/` insert menu, citation and reference pickers with hover cards, and symbols for maths, physics, chemistry and statistics. The file stays ordinary LaTeX or Typst.
- **Plays well with others.** GitHub push/pull, sync with a folder on disk, peer-to-peer live collaboration, version history, review comments, and an MCP bridge for AI agents.

## Contents

- [Using it](#using-it)
  - [Start a project](#start-a-project) · [Browse templates](#browse-templates) · [Errors and SyncTeX](#errors-logs-and-synctex) · [Typst](#typst) · [Editing like a word processor](#editing-like-a-word-processor) · [Maths and science](#maths-and-science) · [Visual mode and track changes](#visual-mode-and-track-changes) · [Shortcuts panel](#shortcuts-panel) · [Organise projects](#organise-projects) · [Themes](#themes)
  - [GitHub, folders, history, collaboration](#github-folders-history-and-collaboration) · [Keyboard shortcuts](#keyboard-shortcuts) · [Where your data lives](#where-your-data-lives)
- [Adding your own templates](#adding-your-own-templates)
- [Install and run it yourself](#install-and-run-it-yourself)
- [Deploying](#deploying) · [Google Drive sync](#google-drive-sync)
- [Missing TeX files and fonts](#missing-tex-files-and-fonts)
- [Driving it with an agent](#driving-it-with-an-agent-claude-code-etc)
- [Troubleshooting](#troubleshooting)
- [Features in detail](#features-in-detail) · [Architecture](#architecture) · [Limitations](#limitations-and-roadmap) · [License](#license)

---

## Using it

Open **https://zetaone.github.io/Over-The-Leaf/** (or your own copy, see [Install](#install-and-run-it-yourself)).
It runs in any modern desktop browser (tested in Chrome); folder sync needs Chrome or Edge.

The first compile downloads the basic TeX Live bundle (~95 MB) once. If a document needs more,
Over-The-Leaf switches by itself to the *recommended* (~205 MB) or *extra* (~350 MB) bundle.
After that, compiles work offline.

### Start a project

Click a template on the dashboard (or **Blank document**). The project opens and compiles.
Edit the source and press **Ctrl+S** (⌘S on macOS) or **Recompile**. Later compiles reuse the
previous run's `.aux`/`.toc`/`.bbl`, so a small edit usually takes one TeX pass.

<p align="center"><img src="docs/media/quickstart.gif" alt="Clicking the Article template, the project opens and compiles; the title is edited and the PDF updates after Ctrl+S" width="800"></p>

The dashboard also has **From GitHub** (import a repository or URL) and **Upload .zip** (open an
existing project, e.g. one downloaded from Overleaf).

### Browse templates

**From a template** opens the template browser:

| Tab | What's there |
|---|---|
| **Templates** | 66 built-in templates, filterable by category and searchable: IEEE, ACM, Springer LNCS, Elsevier, REVTeX, MNRAS, AMS, theses, Beamer, posters, CVs, letters, exams, lecture notes, plus 25 *Created by LLM* look-alikes of journals such as PLOS, eLife, Cell Press, PNAS and Nature. |
| **Saved** | Templates you saved from your own projects ([see below](#1-save-any-project-as-a-template-no-setup)). |
| **My library** | Your personal template repository, if you set one up ([see below](#3-your-own-template-library-on-github)). |
| **Typst Universe** | The 834 community Typst templates that work with the bundled compiler, with thumbnails. |
| **GitHub gallery** | Open-licensed LaTeX template repositories (résumés, theses, papers…). |
| **From GitHub URL** | Any public repository, or a private one once you sign in. |

Type a project name first, then click a card to create the project.

<p align="center"><img src="docs/media/templates.gif" alt="The template browser: filtering by category, searching, the Typst Universe and GitHub gallery tabs, then creating an IEEE paper" width="800"></p>

### Errors, logs and SyncTeX

When a compile reports errors, the **Logs** panel opens with the parsed errors and warnings. Click
one to jump to the file and line; the line is also marked in the editor. *Raw log* shows TeX's full
output. As on Overleaf, TeX keeps going past errors, so you still get a PDF to look at. To stop at
the first error instead, tick Settings → Compiler → *Stop at the first error*.

`minted` works without shell escape. The app swaps in a stand-in built on `listings` with
Pygments-like colours. It supports `minted`, `\mintinline`, `\inputminted`, `\setminted` and the usual
options (`linenos`, `frame`, `bgcolor`, `fontsize`, `breaklines`…). If the project has its own
`minted.sty`, that file is used instead.

**SyncTeX** links the PDF and the source:
- **Double-click** the PDF to jump to the source line.
- **→ PDF** (Ctrl+Alt+→) jumps from the cursor to the PDF and highlights the spot.

<p align="center"><img src="docs/media/errors.gif" alt="A typo (\textbff) causes an Undefined control sequence error; clicking it jumps to line 21; fixing it recompiles in 0.7 s; double-clicking the PDF jumps to the source and → PDF highlights the Conclusion heading" width="800"></p>

### Typst

Typst projects (built-in *Typst* templates, Typst Universe, or any `.typ` file) compile in
milliseconds and the preview updates **as you type**. You also get Typst highlighting,
autocomplete, formatting (Shift+Alt+F), and `@preview` packages fetched on demand.
**Compile ▾ → Convert this project to Typst…** translates a LaTeX project. The compiler is
Typst 0.15.1. Typst has no SyncTeX, so the app makes its own: double-click the PDF and you land on
the exact source line, and **→ PDF** highlights the exact spot. Both work across `#include`d files.

<p align="center"><img src="docs/media/typst.gif" alt="Typing a heading, inline maths and a table into a Typst document; the PDF preview updates after each keystroke, in about 30 ms" width="800"></p>

### Editing like a word processor

The bar above the text works like Word or Google Docs, and writes ordinary LaTeX (or Typst) for
you:

<p align="center"><img src="docs/media/editing.png" alt="Visual mode: a highlighted phrase, a citation shown as (Harris et al., 2020) with a hover card giving the paper's title, authors, journal and DOI, a rendered equation with its label, coloured text, and the compiled PDF beside it" width="900"></p>

- **Paragraph style** menu (*Normal text*, *Heading 1–4*, plus *Chapter* in books and theses).
  It shows the style of the line you're on.
- **B / I / U / T** turn bold, italic, underline and monospace on and off; the buttons light up
  when the cursor is inside formatted text. **🔗** adds or edits a link.
- **A** colours the selected text (`\textcolor`, or `#text(fill:)` in Typst) and **🖍** highlights
  it (`\hl`, or `#highlight`); *Automatic* or a second click removes it. `xcolor` and `soul` are
  added when needed.
- **Bulleted and numbered lists** are made from the selected lines. Enter starts the next item;
  Enter on an empty item ends the list (or steps out of a nested one). Tab makes an item a
  sub-item of the one above and Shift+Tab moves it back out (in Typst too). Click the button
  again to switch between bullets and numbers, or to remove the list.
- **Images**: drag a picture into the text or paste it (Ctrl+V). It's saved in `figures/` and a
  figure with its caption selected is inserted; GIF, WebP and SVG are converted to PNG for
  LaTeX. **🖼** opens a picker with thumbnails, upload, caption and size.
- **Tables**: **▦** opens a grid editor: type in cells, Tab to the next one (Tab in the last cell
  adds a row), add or delete rows and columns, choose alignment and lines (including
  publication-style *booktabs*). With the cursor in an existing table, or with **▦ Edit table**
  in visual mode, it edits that table and keeps merged cells as written. Above the grid, **B** and
  **I** format the cell you're in, **Merge right** and **Merge down** join cells (`\multicolumn`,
  `\multirow`, with the `multirow` package added) and **Split** undoes it. Typst tables work the
  same way: the grid keeps the column sizes, header, `colspan` cells and settings it doesn't
  show (such as `inset`) as written.
- **📚 Citations**: search your `.bib` by author, title or year, tick several to cite them
  together. To add a reference, paste a DOI, a doi.org link or an arXiv ID: it is looked up
  (Crossref, or doi.org for DataCite DOIs such as arXiv's) and saved as tidy BibTeX with a
  readable key (`harris2020array`). Pasted BibTeX from Google Scholar or Zotero works too, and a
  paper that is already in the `.bib` (same DOI) is cited instead of added twice.
- **🏷 Cross-references**: search figures, tables, equations and sections by caption or title;
  `Fig.~\ref{…}` and friends are written for you. Headings, captioned figures and tables, and
  equations that have no label yet are listed too: picking one adds a readable label
  (`fig:growth-curves`) and the reference in one go.
While you type:

- **Selection bubble**: select text and a small bar appears over it: bold, italic, underline,
  code, link, make it maths, comment.
- **“/” menu**: type `/` on an empty line for headings, lists, tables, images, equations,
  citations, symbols, footnotes, quotes, code blocks, page breaks and a table of contents.
  Keep typing to filter (`/tab`, `/eq`).
- **Auto-format** (LaTeX): at the start of a line `- ` starts a bulleted list, `1. ` a numbered
  one, `# ` / `## ` / `### ` a heading, and `"quotes"` become ``` ``quotes'' ```. `## ` on the
  last, empty item of a list ends the list and starts the heading. Backspace straight afterwards
  puts back exactly what you typed.
- **Paste from Word, Google Docs or a web page** keeps bold, italics, underline, sub- and
  superscripts, links, headings, nested lists, quotes, code blocks, tables (with merged cells)
  and maths copied from KaTeX pages or Wikipedia. Special characters (`%`, `&`, `_`, `$`…) are
  escaped, and bare web addresses become `\url{…}` (also when pasting plain text into LaTeX
  prose). One undo gives the plain text back; Ctrl+Shift+V always pastes plain text. LaTeX
  source copied from a page, or anything pasted inside a command's `{…}`, is pasted as it is.
- **Hover cards**: rest the mouse on a `\cite`, `\ref` (or Typst `@key`) to see what it points to:
  the paper's title, authors, journal, year and DOI link; the figure or table caption; the
  section title; or the equation, rendered. Keys with no entry or label are flagged, and *Go to
  it* opens the place it is defined.
- **Move sections by dragging them in the outline**: a section moves with its text and its
  subsections (drop on the top or bottom half of another heading); one undo puts it back.

Each of these can be switched off in **⚙ Settings → Editor**.

Missing packages (`graphicx`, `hyperref`, `booktabs`, `multirow`, `xcolor`, `soul`, `amssymb`,
`mhchem`…) and a bibliography are added to the main file when a feature needs them, with a note
saying so.

### Maths and science

<p align="center"><img src="docs/media/equation-editor.png" alt="The equation editor editing E = ∫₀ᵀ P(t) dt, with its LaTeX shown underneath and the on-screen keyboard open on the Physics tab: ℏ, bra and ket, commutator, ∇·, ∇×, physical constants and units" width="760"></p>

- **Maths preview**: with the cursor in a formula, its rendered form floats beside it (below
  display maths, above inline maths) and updates as you type, in both code and visual mode.
  Typst maths is drawn by the Typst compiler itself, so it looks exactly as in the PDF and can
  use the file's own `#let` definitions; while a formula is unfinished the last good picture
  stays, faded.
- **√x Equation editor** (Alt+=, as in Word, or **✎ Edit** on the maths preview): build or edit a
  formula visually — type “sqrt”, “alpha”, “/” for a fraction, “^” to raise — with an on-screen
  keyboard that has Calculus, Algebra, Physics and Statistics tabs next to numbers, symbols and
  Greek. With the cursor in maths it edits that formula (including `align`, keeping its `\label`);
  elsewhere it makes a new one, in the text or on its own line. The result is written back as
  ordinary LaTeX, or Typst in `.typ` files. It is [MathLive](https://github.com/arnog/mathlive)
  (MIT), bundled and loaded on first use: it runs offline, with no account and nothing fetched.
- **Ω Symbols**: search by name or meaning (“alpha”, “less or equal”, “derivative”, “ket”,
  “joule”, “equilibrium”, “variance”); recent symbols come first. Besides Greek, operators,
  relations, arrows and logic there are groups for calculus, linear algebra, probability and
  statistics, physics (bra-ket, ℏ, ∇·, ∇×, constants), units (`\,\mathrm{m\,s^{-1}}`, °C,
  molar…) and chemistry (`\ce{…}` formulas, reactions, equilibria, ions, isotopes, states,
  ΔH°, pKₐ). Templates put the cursor where you type next. Outside maths it wraps the symbol in
  `$…$`; chemistry is inserted as it is (and inside `\ce{…}` without another `\ce`). Packages are
  added when needed (`amssymb`, `amsmath`, `mhchem`). In Typst, chemistry is written as upright
  maths (`$"H"_2"O"$`).
- **Chemistry** written with `\ce{…}` (mhchem) is drawn like maths in visual mode, both inside
  formulas and in running text, and in the maths preview.

### Visual mode and track changes

Two buttons in the editor toolbar:

- **👁 Visual** draws LaTeX the way it will look, while the file stays plain LaTeX:
  - headings and title as headings;
  - `\textbf`, `\emph` and similar without their braces;
  - list items as bullets or numbers;
  - maths rendered with KaTeX, using your `\newcommand` macros, and chemistry (`\ce{…}`, in maths
    or in the text) with KaTeX's mhchem extension;
  - images from the project shown inline;
  - `\textcolor`, `{\color …}`, `\colorbox` and `\hl` in their colours (including `\definecolor`
    colours and mixes such as `blue!50!black`);
  - `\cite` as *(Smith et al., 2024)* (or *Smith et al. (2024)* for `\citet`), `\ref` as
    *→ Figure: Growth curves…*, and `\label` as a small chip; unknown keys are outlined in red.

  Click or move into anything and its source appears for editing.
- **✎ Track** keeps edits as suggestions, like *Track changes* in Overleaf or Word:
  - insertions are underlined in green;
  - deletions stay visible, struck through in red;
  - hover a change, or open **💬 Review**, to accept or reject it, one at a time or all at once.

  The PDF always shows the edits applied. With tracking on, edits made by an agent through the
  bridge are tracked too, under the author *Agent*: you can let Claude Code edit and then review
  each change. Changes are saved in `.overtheleaf/changes.json`, so they travel with the project.

### Shortcuts panel

**⌨ Shortcuts** (top bar, or Ctrl+Shift+/) opens a searchable list of every keyboard shortcut
and toolbar action, about 70 of them, that follows what you're doing:

- **Right now** names what the cursor is in (a list, a table, an equation, a citation, a
  heading, a selection) and puts the shortcuts that fit at the top. The full list scrolls to the
  best one as you move; **◎ Follow** turns the scrolling off.
- **Tips from your habits**: click **B** with the mouse and it shows *Faster: Ctrl B*; press ↓
  ten times and it suggests *Go to line* or *Ctrl+End*; backspace letter by letter and it
  suggests *Ctrl+Backspace*.
- **Search** by name or by keys (“ctrl b”, “table”, “cite”); ↑/↓ and Enter run the result.
  Click any row to do it now.
- **This file** shows only what works in the open file (LaTeX, Typst or BibTeX). **To learn**
  shows the shortcuts you haven't used yet; a ✓ marks the ones you have, and the bar at the
  bottom counts them. Nothing leaves your browser.
- Keys are shown for your computer: ⌘ ⌥ ⇧ ⌃ on a Mac, Ctrl / Alt / Shift on Windows and Linux
  (tooltips too). Search understands both, e.g. “cmd b” or “option backspace” on a Mac.
- **⧉** opens the panel in its own window, e.g. on a second screen. It follows the editor tab
  you're working in, and clicking a row there acts in that tab.

### Organise projects

The **Projects** section of the dashboard has four tabs:
- **Recent:** what you edited last.
- **All projects:** grouped by your own groups, engine, source or date, and sortable.
- **Saved templates:** templates you saved from your projects.
- **Storage:** how much space each project takes, with a *Keep my data* button that asks the browser to store your projects persistently.

**☑ Select** lets you tick several projects (Shift-click for a range) to group, archive, download
as `.zip` or delete them together. Each card's **⋯** menu has rename, duplicate, move to group,
save as template, download and archive.

<p align="center"><img src="docs/media/projects.gif" alt="All projects grouped into Grants, Papers 2026 and Ungrouped; two lectures are selected and moved into a new Teaching group; the Storage tab lists sizes" width="800"></p>

### Themes

Ten themes are in the 🎨 menu: Leaf light/dark, Solarized light/dark, Dracula, Nord, Monokai,
GitHub Light, Sepia and High Contrast. **◐** in the PDF toolbar gives a dark PDF.

<p align="center"><img src="docs/media/themes.gif" alt="Switching between Leaf dark, Dracula, Nord, Solarized Light and Sepia themes" width="800"></p>

### GitHub, folders, history and collaboration

| Button | What it does |
|---|---|
| **GitHub** | Sign in (or paste a token), create a repository from the project, **push** it as one commit, **pull** changes, see recent commits. See [GitHub sign-in](#github-sign-in). |
| **☁ Drive** | Keep the project in your Google Drive (*My Drive › Over-The-Leaf › project*). Works in any browser, including Firefox and Safari. Edits upload after a 2 s pause, and changes made in Drive (another computer, Drive for desktop) arrive within about 15 s. See [Google Drive sync](#google-drive-sync). |
| **📁 Folder** | Link the project to a folder on your computer (Chrome/Edge). Edits made on disk by your own editor, git or an AI agent appear within about 2 s, and edits in the app are written back. |
| **🕘 History** | Automatic and labelled versions, side-by-side diffs, restore a file or the whole project. |
| **💬 Review** | Tracked changes to accept or reject, and line comments with replies (resolve and re-open). Both travel with the project in `.overtheleaf/`. |
| **👥 Share** | Real-time co-editing with remote cursors and chat, peer-to-peer over WebRTC and encrypted with the room password. See [Live collaboration](#live-collaboration). |
| **⤓** | Download the project as `.zip`, the PDF, or save the project as a template. |

### Keyboard shortcuts

| Keys (⌘ on macOS) | Action |
|---|---|
| Ctrl+S / Ctrl+Enter | Compile |
| Ctrl+K (dashboard) | Search projects, templates and actions |
| Ctrl+B / Ctrl+I / Ctrl+U | Bold / italic / underline, on and off (LaTeX or Typst syntax) |
| Ctrl+K (editor) | Insert or edit a link |
| Ctrl+Alt+0 … 4 | Normal text, Heading 1 … 4 |
| Ctrl+Shift+8 / Ctrl+Shift+7 | Bulleted / numbered list |
| Enter in a list | Next item; on an empty item, end the list |
| Tab / Shift+Tab in a list | Make a sub-item / move it back out |
| Ctrl+/ | Comment or uncomment lines |
| Ctrl+F | Find and replace |
| Ctrl+Alt+→ | Jump from the source to the PDF (SyncTeX) |
| Double-click the PDF | Jump from the PDF to the source |
| Ctrl+Shift+H / Ctrl+Shift+C | History / review comments |
| Ctrl+Shift+/ | Shortcuts panel |
| Ctrl+Shift+E | Visual mode on/off |
| F8 / Ctrl+Shift+M | Next error / list of problems |
| Ctrl+Shift+V | Paste as plain text |
| `/` on an empty line | Insert menu |
| Alt+= | Equation editor |
| Shift+Alt+F | Format Typst code |

Vim and Emacs keybindings are in Settings → Editor.

### Where your data lives

Everything is stored in **this browser** (IndexedDB): projects, history, comments, saved templates
and settings. Nothing is uploaded unless you push to GitHub, link Google Drive or start a live
session. Adding a reference by DOI or arXiv ID sends just that identifier to Crossref or doi.org. To move to another computer, link the project to Google Drive, push it to GitHub, or
download a `.zip`.

- **Back up:** Settings → Reset → *Download a backup of all projects (.zip)*, or select projects and click *.zip*.
- **Start from scratch:** Settings → **Reset** erases all of it after a backup offer and a typed confirmation. Two boxes, ticked by default, keep your GitHub sign-in and keys and the downloaded TeX Live engine.

---

## Adding your own templates

There are five ways, from no setup at all to contributing a built-in template.

### 1. Save any project as a template (no setup)

Make a project look the way you like (class, preamble, macros, logo, bibliography style), then
choose **⋯ → Save as template…** on its dashboard card, or **⤓ → Save as template…** in the editor.
It appears under **Saved templates** on the dashboard and in the **Saved** tab of *New project*.
Saved templates keep the engine, main file and every file, and live in this browser.

<p align="center"><img src="docs/media/own-template.gif" alt="Saving the Lab report project as the template My lab report, then creating Lab report — week 4 from it via New project → Saved" width="800"></p>

### 2. Import from GitHub or a .zip

- **From GitHub** on the dashboard (or the *From GitHub URL* tab) accepts `owner/repo`, a full URL,
  or a `…/tree/<branch>` URL for a specific branch. Public repositories need no sign-in.
- **Upload .zip** opens any zipped LaTeX project, such as one downloaded from Overleaf or a
  publisher's author kit. The main file is detected automatically; change it with the file's ⋯ menu.

### 3. Your own template library on GitHub

For a collection you want on every computer, keep the templates in a GitHub repository (private
is fine) and point Over-The-Leaf at it. They appear in a **My library** tab in *New project*.
Only the chosen template's files are downloaded.

**Repository layout:**

```
library.json                ← the catalogue (required)
templates/<id>/...          ← each template's files
previews/<id>.png           ← optional thumbnail (page 1)
texmf/<pkg>.tar.gz          ← optional: TeX Live packages the browser bundles lack
```

**`library.json`:**

```json
{
  "templates": [
    {
      "id": "my-thesis",
      "title": "University thesis",
      "category": "Theses",
      "engine": "pdflatex",
      "main": "thesis.tex",
      "license": "MIT",
      "source": "https://github.com/me/thesis-template",
      "files": ["thesis.tex", "uni-thesis.cls", "references.bib", "figures/logo.pdf"],
      "preview": "previews/my-thesis.png",
      "vendored": ["epsf"]
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `id` | Folder name under `templates/`. |
| `title`, `category` | Shown on the card; categories become filter buttons. |
| `engine` | `pdflatex`, `xelatex`, `lualatex` or `typst`. |
| `main` | The main document, relative to `templates/<id>/`. |
| `files` | Every file to copy into the new project (paths relative to `templates/<id>/`). |
| `license`, `source` | Shown on the card. |
| `preview` | Optional PNG thumbnail. |
| `vendored` | Optional TeX Live packages, stored once as `texmf/<pkg>.tar.gz` (a gzipped tar of the package's files). They go to a package cache in the browser shared by all projects and are added at compile time, so they never clutter the project, the zip or your GitHub push. |
| `compiles` | Optional; `false` marks a template that doesn't compile in the browser. It's hidden unless you choose to show templates that need work. |

**Connect it:** Settings → GitHub → *Template library repository* → `owner/repo`. For a private
repository, sign in to GitHub first (or use a token with read access to it).

<p align="center"><img src="docs/media/settings-github.png" alt="Settings → GitHub with the Template library repository field" width="560"></p>

> **Tip:** the companion kit `latex-paper-templates` (`tools/import-kits.py`, `tools/compile-test.mjs`,
> `tools/build-library.py`) builds such a repository: it imports publisher kits and CTAN sample
> papers, tests that each compiles in Over-The-Leaf's engine, renders previews, and writes `library.json`.

### 4. Add a built-in template (contributors)

Built-in templates are plain TypeScript objects:

- **LaTeX:** `src/templates.ts`
- **Typst:** `src/templates-typst.ts`
- ***Created by LLM* look-alikes:** `src/templates-llm.ts`

```ts
// src/templates.ts, inside TEMPLATES
'My society journal': {
  category: 'Journals & conferences',
  description: 'Two-column layout of the Society Journal.',
  engine: 'pdflatex',           // optional, default pdflatex
  main: 'main.tex',             // optional, default main.tex
  assets: ['mysociety'],        // optional: class files from public/template-assets/mysociety/
  files: {
    'main.tex': r`\documentclass{mysociety} ...`,
    'references.bib': BIB,
  },
},
```

- **Class files** that the browser's TeX Live lacks: add the CTAN package name to `PACKAGES` in
  `scripts/fetch-template-assets.mjs` and run `npm run template-assets`. The files land in
  `public/template-assets/<pkg>/` and are copied into new projects.
- **Thumbnail:** with `npm run dev` running, `npm run previews` compiles every built-in template
  and writes `public/template-previews/<slug>.png`.
- Check that it compiles: open it in the app with Settings → Compiler → bundle *basic*, which is
  what most users start with.

### 5. Add a repository to the GitHub gallery

Append an entry to `public/template-gallery.json`:

```json
{ "repo": "owner/name", "title": "Shown title", "category": "Theses", "license": "MIT",
  "engine": "xelatex", "main": "path/to/main.tex", "note": "optional remark" }
```

Only open-licensed repositories, please: users copy them into their own projects.

---

## Install and run it yourself

**You need:** Node.js 22 or newer, npm, `xz` (preinstalled on most Linux and macOS systems), and
about 1.5 GB of disk space for the TeX Live WebAssembly bundles.

```bash
git clone https://github.com/ZetaOne/Over-The-Leaf.git
cd Over-The-Leaf
npm install
npm run setup     # TeX Live WASM bundles (~690 MB), template class files, Typst fonts,
                  # the TeX Live file index, and the agent bridge
npm run dev       # → http://localhost:5173
```

| Script | What it does |
|---|---|
| `npm run dev` | Development server with hot reload, the on-demand TeX Live endpoint (`/texlive`) and the GitHub OAuth proxy (`/github-oauth`). |
| `npm run build` | Static site in `dist/`. |
| `npm run build:pages` | `build`, plus TeX Live assets split for GitHub Pages' 100 MB file limit. |
| `npm run setup` | All the downloads below. |
| `npm run assets` | TeX Live 2026 WebAssembly bundles → `public/core/` (not committed). |
| `npm run template-assets` | Publisher classes from CTAN → `public/template-assets/`. |
| `npm run typst-fonts` | Fonts for offline Typst → `public/typst-fonts/`. |
| `npm run texlive-index` | Index of which TeX Live package has which file → `public/texlive-index.txt`. |
| `npm run previews` | Template thumbnails (needs `npm run dev` running). |
| `npm run signaling` | WebRTC signaling server for live collaboration (`ws://localhost:4444`). |
| `npm run bridge` | MCP bridge for AI agents. |
| `npm run typecheck` | TypeScript check. |

## Deploying

`npm run build` produces a static site that any static host can serve. Some features need a
small helper service, because the browser can't call those servers directly (no CORS):

| Feature | Without a helper | Helper (free Cloudflare Worker tier is enough) |
|---|---|---|
| Fetching TeX files missing from the bundles | Off | `worker/texlive-proxy.js` → set `TEXLIVE_ENDPOINT` |
| *Sign in with GitHub* button | Personal access tokens still work | `worker/github-oauth-proxy.js` → set `GITHUB_OAUTH_PROXY` |
| Live collaboration across machines | Same machine only | Any `y-webrtc` signaling server → set `SIGNALING_URL` |

Deployment steps for each worker are at the top of its file.

### GitHub Pages

`.github/workflows/pages.yml` deploys on every push to `main`:
1. In the repository, set **Settings → Pages → Source: GitHub Actions**.
2. The workflow downloads the TeX Live bundles during the build (they are never committed).
3. `scripts/prepare-pages.mjs` splits files over 100 MB into parts, and the service worker
   `public/sw.js` joins them back in the browser.

Optional repository variables (Settings → Secrets and variables → Actions → Variables):
`GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_PROXY`, `GOOGLE_CLIENT_ID`, `SIGNALING_URL`, `TEXLIVE_ENDPOINT`.

To test the Pages build locally:

```bash
BASE_PATH=/Over-The-Leaf/ npm run build:pages && BASE_PATH=/Over-The-Leaf/ npx vite preview
```

### GitHub sign-in

- **Personal access token:** works right away. Use a fine-grained token with *Contents: read &
  write* (and *Administration: write* to create repositories), or a classic token with the `repo` scope.
- **Sign in with GitHub:** register a GitHub OAuth App, enable *Device Flow*, and set its client ID
  in Settings → GitHub (or `VITE_GITHUB_CLIENT_ID` at build time). GitHub's device-flow endpoints
  lack CORS headers: the dev server proxies them at `/github-oauth`; in production, deploy
  `worker/github-oauth-proxy.js` (it holds no secrets) and set its URL as the OAuth proxy
  (`VITE_GITHUB_OAUTH_PROXY`).

Tokens are stored only in your browser.

### Google Drive sync

The browser talks to the Drive API directly, so no server is needed. You do need a Google OAuth
client ID, which is free:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Google Drive API**.
2. Under *Google Auth Platform*, set up the consent screen. While the app is in *Testing*, add your own Google account as a test user.
3. Create an OAuth client of type **Web application**. Under *Authorized JavaScript origins*, add the site's origin: for example `https://<you>.github.io`, and `http://localhost:5173` for development.
4. Paste the client ID into **☁ Drive** or Settings → Google, or build with `VITE_GOOGLE_CLIENT_ID` (the `GOOGLE_CLIENT_ID` repository variable for Pages).

By default the app asks for the `drive.file` scope, which only covers files the app itself created.
That's enough to sync projects between browsers that use this app. To link folders you made or
uploaded in Drive yourself, tick Settings → Google → *full Drive access*.

The sign-in token lives in the tab's session storage and expires after about an hour. The
**☁ Drive** button signs you back in. If both sides changed the same file between syncs, your copy
stays and Drive's copy is added next to it as `name (from Drive).ext`. Unlinking keeps the Drive
folder.

### Live collaboration

Peers find each other through a WebRTC signaling server. It only introduces peers and never sees
content, which is encrypted with the room password.

```bash
npm run signaling        # ws://localhost:4444 (the default in Settings)
```

For collaborators on other machines, host a signaling server everyone can reach and set its
`wss://` URL in the Share dialog. Then **Share → Start live session** and send the invite link,
which contains the room password.

## Missing TeX files and fonts

The three bundles hold most of TeX Live, not all of it. When TeX asks for a file that isn't in
them (a font's metrics, a rare package, a class's logo), the engine can fetch that one file on
demand:
1. It asks `GET <endpoint>/<kpathsea format>/<file name>`.
2. The endpoint looks the file up in `texlive-index.txt`, built by `npm run texlive-index` from
   TeX Live's package database.
3. It downloads that package from CTAN and returns the file. The browser caches every answer.

- **`npm run dev`** serves the endpoint at `/texlive` (packages cached in `node_modules/.cache/texlive/`).
- **Static deployments** need `worker/texlive-proxy.js`, because CTAN mirrors don't send CORS
  headers. Point the app at it with Settings → Compiler → *Fetch missing TeX files from*, or build
  with `VITE_TEXLIVE_ENDPOINT=<worker URL>`. Leave it empty to turn fetching off.

XeLaTeX and LuaLaTeX have no system fonts in the browser. When a document asks for one of these
fonts, Over-The-Leaf uses a free font with the same letter widths instead, on a copy of the
sources, and the compiler tells you which:

| Asked for | Used instead |
|---|---|
| Arial, Liberation Sans | Arimo |
| Times New Roman, Liberation Serif | Tinos |
| Helvetica · Times · Courier, Courier New · Palatino, Book Antiqua | TeX Gyre Heros · Termes · Cursor · Pagella |
| Calibri · Cambria | Carlito · Caladea |
| Georgia | Gelasio |
| Verdana, Tahoma · Consolas | DejaVu Sans · DejaVu Sans Mono |

To use the real font, upload its `.ttf`/`.otf` files to the project (e.g.
`fonts/MyFont-Regular.ttf`, `fonts/MyFont-Bold.ttf`); `\setmainfont{My Font}` then finds them by name.

## Driving it with an agent (Claude Code etc.)

```bash
claude mcp add over-the-leaf -- node /path/to/Over-The-Leaf/bridge/server.js
```

The bridge prints a pairing token (also saved in `~/.config/over-the-leaf/bridge-token`). In the
app, open **Settings → Agents**, turn on *Agent bridge* and paste the token. The agent then gets
these tools:

`list_projects, current_project, create_project, open_project, list_files, read_file,
write_file, edit_file, delete_file, rename_file, set_main_file, set_engine, compile,
get_diagnostics, get_log, get_pdf, search_project, save_version, list_versions,
restore_version, list_comments, add_comment, open_file, get_selection`

A typical loop is *edit_file → compile → read errors → fix*. The bridge listens on `127.0.0.1`
only, accepts browser connections only from localhost origins (extend with
`OTL_ALLOWED_ORIGINS`), and requires the pairing token. Change the port with `OTL_BRIDGE_PORT`
and the token with `OTL_BRIDGE_TOKEN`.

There are two alternatives:
- **Folder sync:** link the project to a folder and let the agent edit files on disk.
- **In-page API:** browser automation can call `await window.overTheLeaf.compile({})`,
  `readFile({path})`, `writeFile({path, content})`, `editFile(...)` and so on. The methods match the MCP tools.

## Troubleshooting

| Symptom | Fix |
|---|---|
| *The TeX engine could not start* | When self-hosting: run `npm run assets` and reload. Otherwise check the browser has a few hundred MB of free storage. |
| *Template class files are missing* | Run `npm run template-assets` and restart the dev server. |
| *File `something.sty` not found* or *Font … not loadable* | Settings → Compiler → choose the *extra* bundle, or set up [on-demand TeX files](#missing-tex-files-and-fonts). |
| A package needs `--shell-escape` (`svg`, `gnuplottex`…) | Not possible in a browser sandbox. Convert SVGs to PDF before uploading. (`minted` works through a built-in stand-in.) |
| An old PDF stays on screen | Some errors are fatal (for example a missing file or a runaway argument), and TeX can't produce a PDF. Fix the first error shown in Logs. |
| The compile seems stuck after an update | **Compile ▾ → Clean build** clears the cached auxiliary files. |
| *📁 Folder* is missing | Folder sync needs Chrome or Edge (File System Access API). In other browsers, use **☁ Drive**. |
| ☁ Drive says *sign in* or *Error 400: redirect_uri_mismatch / origin* | Sign in again (tokens last about an hour). Add the exact site origin to the OAuth client's *Authorized JavaScript origins*. |
| My library says *sign in* | The repository is private: sign in to GitHub in Settings → GitHub, or make the repository public. |
| Want to start over | Settings → Reset (your sign-in and the TeX engine are kept unless you untick them). |

## Features in detail

| | |
|---|---|
| **Compile in the browser** | pdfLaTeX, XeLaTeX, LuaLaTeX, plus BibTeX, Biber (BibLaTeX) and makeindex, using [texlyre-busytex](https://github.com/TeXlyre/texlyre-busytex) (TeX Live 2026 → WASM) in a Web Worker. Recompiles are incremental, like latexmk: extra passes, BibTeX and makeindex run only when references, citations, `.bib` files or index entries change. |
| **Typst** | The official [Typst](https://github.com/typst/typst) compiler in WebAssembly ([typst.ts](https://github.com/Myriad-Dreamin/typst.ts)), loaded only when a Typst project is opened. Live preview (typically 5–30 ms per compile), highlighting, autocomplete, linting and folding ([codemirror-lang-typst](https://github.com/kxxt/codemirror-lang-typst)), formatting with [typstyle](https://github.com/Enter-tainer/typstyle), click-to-jump between PDF and source. Fonts are self-hosted, so it works offline. |
| **LaTeX → Typst** | Adds a `.typ` next to every `.tex`: sections, emphasis, lists, maths via [tex2typst](https://github.com/qwinsi/tex2typst), figures, tables, code, citations, cross-references and bibliography. Commands without a Typst equivalent are listed at the top. Pasting LaTeX maths into a `.typ` file converts it. |
| **Editor** | CodeMirror 6 with LaTeX/BibTeX highlighting; autocomplete for commands, environments, `\ref`, `\cite` (from your .bib), `\input` and `\includegraphics`; folding; find & replace; spell check; Vim/Emacs keybindings; document outline with drag-to-move sections. |
| **Word-style editing** | Toolbar with paragraph styles, B/I/U, colour and highlight, lists (Tab to nest), links; image, table-grid, citation and cross-reference inserters; selection bubble; `/` insert menu; typed auto-format; paste from Word, Google Docs and web pages; a shortcuts panel that suggests keys for what you're doing, with Mac or Windows/Linux keys. |
| **Maths and science** | Live maths preview (KaTeX for LaTeX, the Typst compiler for Typst); visual equation editor ([MathLive](https://github.com/arnog/mathlive), MIT, bundled, offline); symbol palette with calculus, linear algebra, statistics, physics, units and chemistry (`\ce` via KaTeX's mhchem). |
| **References** | Citation picker over your `.bib`; add a reference by DOI or arXiv ID (Crossref / doi.org); cross-reference picker that adds missing labels; hover cards for `\cite` and `\ref` (title, authors, DOI, caption, rendered equation); *(Author, year)* chips in visual mode. |
| **PDF preview** | pdf.js with zoom, fit width/page, selectable text and dark mode. |
| **Projects** | Multi-file projects, folders, drag & drop and upload, zip import/export, rename/move, main-document selection, duplicate, archive, groups, bulk actions, storage overview. |
| **Themes** | Each theme is a small set of CSS variables in `src/themes.ts`. |

## Architecture

```
src/
  main.ts        boot, dashboard, routing, agent API implementation
  app.ts         project state; one path for edits from editor/agent/disk/collaborators; workspace UI
  editor.ts      CodeMirror 6 setup, LaTeX language, completion, folding, comments gutter
  compiler.ts    texlyre-busytex wrapper, incremental compiles, automatic bundle selection, log parser
  fontsubst.ts   system-font substitution for XeLaTeX/LuaLaTeX
  typst.ts       Typst worker client      typst-worker.ts  typst.ts compiler in a Web Worker
  typst-format.ts typstyle (WASM)          tex-to-typst.ts  LaTeX → Typst converter
  universe.ts    Typst Universe index + template download (tar.gz reader)
  library.ts     “My library”: personal template repo (library.json) over the GitHub API
  projects-view.ts dashboard project manager, saved templates, storage
  pdfview.ts     pdf.js viewer        synctex.ts   SyncTeX parser (forward + inverse)
  github.ts      GitHub REST (auth, import, push, pull)
  collab.ts      Yjs + y-webrtc session, presence, chat
  localfolder.ts File System Access API two-way sync
  gdrive.ts      Google Drive sign-in (Google Identity Services) and two-way sync over Drive REST v3
  typst-sync.ts  exact PDF ↔ source jumps for Typst (position markers in a throwaway compile)
  track.ts       track changes: CodeMirror field, accept/reject, line diff for agent edits
  visual.ts      visual mode for LaTeX (decorations + KaTeX)
  richedit.ts    Word-style commands: formatting, styles, lists (nesting), links, colours, table models (LaTeX + Typst)
  assist.ts      maths preview, selection bubble, "/" menu, typed auto-format
  htmlpaste.ts   paste from Word / Docs / web pages → LaTeX or Typst
  refcards.ts    hover cards for \cite / \ref and (Author, year) chips
  mathedit.ts    equation editor (MathLive)   typmath.ts  Typst maths preview images
  doi.ts         DOI / arXiv → BibTeX lookup   latex-data.ts  commands, packages, symbol palette data
  texttools.ts   outline, labels, bib entries, word count, diff
  shortcuts.ts   shortcuts panel data and ranking   coach.ts  tips   platform.ts  Mac vs other keys
  tex/minted.sty listings-based stand-in for minted
  agent.ts       window API + WebSocket client for the MCP bridge
  templates*.ts  built-in templates + GitHub gallery   themes.ts   themes
  store.ts       IndexedDB persistence and settings
bridge/server.js MCP server ⇄ WebSocket ⇄ browser tab
worker/          optional Cloudflare Workers: GitHub OAuth proxy, on-demand TeX Live files
scripts/         asset downloads, TeX Live index, template previews, Pages packaging
docs/media/      screenshots and GIFs in this README
```

## Limitations and roadmap

- No shell escape: the engine runs in a browser sandbox. `minted` is covered by a stand-in, but packages that run external programs (`svg` via Inkscape, `gnuplottex`…) won't work.
- Visual mode is a view of the LaTeX source, not a word processor: tables (edit them in the grid) and custom environments stay as source. There is no visual mode for Typst yet. In a live session each person's tracked changes are recorded on their own side, and the last person to save `changes.json` wins.
- Citation chips and hover cards show author and year, not the numbers your bibliography style prints, and references show what they point to rather than "Figure 3".
- The equation editor reads most Typst maths but not everything (custom functions, `#` code); such formulas are left for the source. The Typst maths preview knows the file's own single-line `#let` and `#import` lines only.
- The table grid can't merge cells downwards in Typst tables, or edit Typst tables with row spans or vertical lines.
- Folder sync needs a Chromium-based browser. Other browsers can use Google Drive sync instead.
- Typst: the bundled compiler is Typst 0.15.1. Universe templates that need a newer Typst are offered in their newest compatible version or hidden.
- A desktop wrapper (Tauri) would remove the need for the OAuth proxy and allow larger local TeX trees.

## Authors

**JKG** and **Claude**.

## License

Copyright © 2026 JKG and Claude.
AGPL-3.0-or-later, matching texlyre-busytex, which it builds on. Template class files in
`public/template-assets/` keep their own licenses (see the README there).
Inspired by Overleaf, TeXlyre, Aldine, ColTex, TexLite and Scribe.
