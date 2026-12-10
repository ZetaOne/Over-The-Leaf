// Shortcut coach: every keyboard shortcut and toolbar action in one searchable list, ranked by what
// the user is doing right now. The main tab describes its situation as a Ctx (file type, what the
// cursor is in, what was just clicked or typed repeatedly) and the panel, docked or popped out into
// its own window, suggests the shortcuts that fit and scrolls the list to the best one.
import type { EditorView } from '@codemirror/view';
import {
  undo, redo, selectAll, moveLineUp, moveLineDown, copyLineUp, copyLineDown, deleteLine, selectLine,
  addCursorAbove, addCursorBelow, indentMore, indentLess, cursorMatchingBracket, simplifySelection,
  cursorDocEnd, cursorGroupRight, deleteGroupBackward, selectParentSyntax,
} from '@codemirror/commands';
import { openSearchPanel, findNext, gotoLine, selectNextOccurrence, selectSelectionMatches } from '@codemirror/search';
import { foldCode, foldAll } from '@codemirror/language';
import { startCompletion } from '@codemirror/autocomplete';
import { nextDiagnostic, openLintPanel } from '@codemirror/lint';
import { h } from './ui/dom';

export type Habit = 'arrowsV' | 'arrowsH' | 'backspace' | 'shiftSelect' | 'undoMany' | 'homeEnd';

/** What the main tab is doing; sent to the panel (also across windows). */
export interface Ctx {
  tab: string;
  at: number;
  project: string | null;
  file: string | null;
  lang: 'tex' | 'typ' | 'bib' | 'other' | null;
  sel: number;
  cursors: number;
  words: boolean; // the selection is a word or phrase on one line
  list: 'itemize' | 'enumerate' | null;
  table: boolean;
  math: 'inline' | 'display' | null;
  figure: boolean;
  cite: boolean;
  ref: boolean;
  heading: boolean;
  lineEmpty: boolean;
  before: string; // text before the cursor on its line (≤ 40 chars)
  visual: boolean;
  tracking: boolean;
  changes: number; // tracked changes waiting for review
  errors: number;
  dirty: number; // edits since the last compile
  compiling: boolean;
  search: boolean;
  completion: boolean;
  drawer: string | null;
  mouse: { id: string; at: number } | null; // last toolbar action done with the mouse
  habit: { kind: Habit; at: number } | null;
  hasBib: boolean;
  hasImages: boolean;
}

export const emptyCtx = (tab = ''): Ctx => ({
  tab, at: Date.now(), project: null, file: null, lang: null, sel: 0, cursors: 1, words: false, list: null, table: false, math: null,
  figure: false, cite: false, ref: false, heading: false, lineEmpty: false, before: '', visual: false, tracking: false, changes: 0,
  errors: 0, dirty: 0, compiling: false, search: false, completion: false, drawer: null, mouse: null, habit: null, hasBib: false, hasImages: false,
});

/** App actions the panel can trigger (implemented by the main tab). */
export type AppAction =
  | 'compile' | 'syncToPdf' | 'comments' | 'history' | 'visual' | 'track' | 'link' | 'figure' | 'table' | 'cite' | 'ref'
  | 'symbols' | 'inlineMath' | 'displayMath' | 'lineComment' | 'logs' | 'downloadPdf' | 'zoomIn' | 'zoomOut' | 'wordCount'
  | 'newFile' | 'upload' | 'settings' | 'formatTypst' | 'bold' | 'italic' | 'underline' | 'mono' | 'bullets' | 'numbers'
  | 'style:p' | 'style:section' | 'style:subsection' | 'style:subsubsection' | 'style:paragraph' | 'toggleComment' | 'slash'
  | 'color' | 'highlight' | 'mathEditor';

export interface Host { view: EditorView | null; act(a: AppAction): void }

export interface Shortcut {
  id: string;
  title: string;
  group: string;
  /** CodeMirror-style key specs ("Mod-Shift-8"); several = alternatives. */
  keys?: string[];
  /** macOS-specific specs, when they differ. */
  mac?: string[];
  /** A mouse gesture or typing pattern instead of (or as well as) keys. */
  gesture?: string;
  desc: string;
  words?: string;
  langs?: Ctx['lang'][];
  when?: (c: Ctx) => number;
  run?: (h: Host) => void;
}

const tex = (c: Ctx) => c.lang === 'tex' || c.lang === 'typ';
const ed = (cmd: (v: EditorView) => boolean) => (hst: Host) => { if (hst.view) { cmd(hst.view); hst.view.focus(); } };
const recent = (t: { at: number } | null, ms = 15000) => !!t && Date.now() - t.at < ms;
const clicked = (c: Ctx, id: string) => (recent(c.mouse) && c.mouse!.id === id ? 1 : 0);
const habit = (c: Ctx, k: Habit) => (recent(c.habit, HABIT_MS) && c.habit!.kind === k ? 0.97 : 0);
/** How long a noticed habit stays relevant (it also clears as soon as the user does something else). */
export const HABIT_MS = 12000;

export const GROUPS = ['Formatting', 'Paragraphs & lists', 'Insert', 'Editing', 'Find & navigate', 'Compile & PDF', 'Review & view', 'Typst', 'App'];

export const SHORTCUTS: Shortcut[] = [
  // ---------- Formatting ----------
  { id: 'bold', title: 'Bold', group: 'Formatting', keys: ['Mod-b'], desc: 'Make the selection bold, or un-bold it.', words: 'strong textbf', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'bold'), c.words ? 0.8 : 0), run: (h) => h.act('bold') },
  { id: 'italic', title: 'Italic', group: 'Formatting', keys: ['Mod-i'], desc: 'Italicise the selection, or undo it.', words: 'emphasis emph textit', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'italic'), c.words ? 0.75 : 0), run: (h) => h.act('italic') },
  { id: 'underline', title: 'Underline', group: 'Formatting', keys: ['Mod-u'], desc: 'Underline the selection, or remove the underline.', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'underline'), c.words ? 0.6 : 0), run: (h) => h.act('underline') },
  { id: 'mono', title: 'Monospace / code', group: 'Formatting', desc: 'Typewriter font for code, file names and commands (\\texttt).', words: 'texttt code typewriter', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'mono'), c.words ? 0.35 : 0), run: (h) => h.act('mono') },
  { id: 'link', title: 'Insert or edit a link', group: 'Formatting', keys: ['Mod-k'], desc: 'Turn the selection into a web link. Pasting a web address over selected text does it too.', words: 'url href hyperlink web', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'link'), c.words ? 0.55 : 0, /https?:\/\/\S*$/.test(c.before) ? 0.8 : 0), run: (h) => h.act('link') },
  { id: 'color', title: 'Text colour', group: 'Formatting', gesture: 'A in the bar', desc: 'Colour the selected text (\\textcolor, or #text(fill:) in Typst); “Automatic” removes it.', words: 'colour color red blue font textcolor xcolor', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'color'), c.words ? 0.25 : 0), run: (h) => h.act('color') },
  { id: 'highlight', title: 'Highlight', group: 'Formatting', gesture: '🖍 in the bar', desc: 'Mark the selected text with a highlighter (\\hl, or #highlight in Typst); again to remove it.', words: 'highlighter marker yellow hl soul mark', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'highlight'), c.words ? 0.3 : 0), run: (h) => h.act('highlight') },
  { id: 'toggleComment', title: 'Comment out lines', group: 'Formatting', keys: ['Mod-/'], desc: 'Hide the selected lines from the PDF with %, or bring them back.', words: 'percent disable hide uncomment', langs: ['tex', 'typ', 'bib'],
    when: (c) => (c.sel > 40 ? 0.45 : /^\s*%/.test(c.before) ? 0.5 : 0), run: (h) => h.act('toggleComment') },

  // ---------- Paragraphs & lists ----------
  { id: 'style:p', title: 'Normal text', group: 'Paragraphs & lists', keys: ['Mod-Alt-0'], desc: 'Turn a heading back into an ordinary paragraph.', words: 'paragraph style body', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'style'), c.heading ? 0.7 : 0), run: (h) => h.act('style:p') },
  { id: 'style:section', title: 'Heading 1 (section)', group: 'Paragraphs & lists', keys: ['Mod-Alt-1'], desc: 'Make the line a section heading.', words: 'section title style', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'style'), c.heading ? 0.65 : 0, c.lineEmpty ? 0.45 : 0, /^\s*\\section\*?\{?$/.test(c.before) ? 0.9 : 0), run: (h) => h.act('style:section') },
  { id: 'style:subsection', title: 'Heading 2 (subsection)', group: 'Paragraphs & lists', keys: ['Mod-Alt-2'], desc: 'Make the line a subsection heading.', words: 'subsection style', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'style') * 0.9, c.heading ? 0.6 : 0, /^\s*\\subsection\*?\{?$/.test(c.before) ? 0.9 : 0), run: (h) => h.act('style:subsection') },
  { id: 'style:subsubsection', title: 'Heading 3 (subsubsection)', group: 'Paragraphs & lists', keys: ['Mod-Alt-3'], desc: 'A third-level heading.', words: 'subsubsection style', langs: ['tex', 'typ'],
    when: (c) => (c.heading ? 0.4 : 0), run: (h) => h.act('style:subsubsection') },
  { id: 'style:paragraph', title: 'Heading 4 (paragraph)', group: 'Paragraphs & lists', keys: ['Mod-Alt-4'], desc: 'A run-in fourth-level heading (\\paragraph).', words: 'paragraph heading style', langs: ['tex', 'typ'],
    when: (c) => (c.heading ? 0.3 : 0), run: (h) => h.act('style:paragraph') },
  { id: 'bullets', title: 'Bulleted list', group: 'Paragraphs & lists', keys: ['Mod-Shift-8'], desc: 'Make a bulleted list from the selected lines; again to remove it.', words: 'itemize bullet list', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'bullets'), c.list === 'enumerate' ? 0.6 : c.list ? 0.5 : 0, c.sel > 0 && !c.words ? 0.5 : 0, /\\begin\{itemize?$/.test(c.before) ? 0.9 : 0), run: (h) => h.act('bullets') },
  { id: 'numbers', title: 'Numbered list', group: 'Paragraphs & lists', keys: ['Mod-Shift-7'], desc: 'Make a numbered list from the selected lines; again to remove it.', words: 'enumerate numbered list', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'numbers'), c.list === 'itemize' ? 0.6 : c.list ? 0.5 : 0, c.sel > 0 && !c.words ? 0.45 : 0, /\\begin\{enum?$/.test(c.before) ? 0.9 : 0), run: (h) => h.act('numbers') },
  { id: 'listEnter', title: 'Next list item', group: 'Paragraphs & lists', keys: ['Enter'], desc: 'In a list, Enter starts the next \\item for you.', words: 'item new bullet', langs: ['tex', 'typ'],
    when: (c) => (c.list ? (/\\item\s*$/.test(c.before) ? 0.4 : 0.9) : 0) },
  { id: 'listExit', title: 'End the list', group: 'Paragraphs & lists', keys: ['Enter'], gesture: 'on an empty item', desc: 'Enter on an empty item ends the list (or steps out of a nested list).', words: 'leave exit stop list outdent', langs: ['tex', 'typ'],
    when: (c) => (c.list && /\\item\s*$|^\s*[-+]\s*$/.test(c.before) ? 0.95 : c.list ? 0.4 : 0) },
  { id: 'nestItem', title: 'Sub-item / back out', group: 'Paragraphs & lists', keys: ['Tab', 'Shift-Tab'], desc: 'In a list, Tab makes the item a sub-item of the one above; Shift+Tab moves it back out.', words: 'nest indent outdent sub item level demote promote', langs: ['tex', 'typ'],
    when: (c) => (c.list ? (/\\item\s*\S*$|^\s*[-+]\s\S*$/.test(c.before) ? 0.7 : 0.45) : 0) },
  { id: 'autoFormat', title: 'Lists and headings as you type', group: 'Paragraphs & lists', gesture: '- , 1. or # then Space', desc: 'At the start of a line, “- ” starts a bulleted list, “1. ” a numbered one, “# ” / “## ” / “### ” a heading (also on the last, empty list item, which ends the list), and "quotes" become ``quotes’’. Bare web addresses you paste become links. Backspace straight away puts back what you typed.', words: 'markdown auto format bullet dash hash quotes smart', langs: ['tex'],
    when: (c) => (c.lineEmpty && !c.list && !c.math ? 0.5 : /^\s*(-|\*|1\.|#{1,3})$/.test(c.before) ? 0.95 : 0) },
  { id: 'indent', title: 'Indent', group: 'Paragraphs & lists', keys: ['Mod-]', 'Tab'], desc: 'Indent the selected lines.', words: 'tab indent more', run: ed(indentMore),
    when: (c) => (c.list || c.table ? 0.3 : 0) },
  { id: 'outdent', title: 'Outdent', group: 'Paragraphs & lists', keys: ['Mod-[', 'Shift-Tab'], desc: 'Indent the selected lines less.', words: 'dedent unindent less', run: ed(indentLess),
    when: (c) => (c.list ? 0.25 : 0) },

  // ---------- Insert ----------
  { id: 'slashMenu', title: 'Insert menu', group: 'Insert', gesture: 'Type / on an empty line', desc: 'Headings, lists, tables, images, equations, citations, symbols, quotes, code…: type / and pick one, or keep typing to filter (“/tab”).', words: 'slash insert menu block command add', langs: ['tex', 'typ'],
    when: (c) => (c.lineEmpty && !c.math && !c.table ? 0.62 : 0), run: (h) => h.act('slash') },
  { id: 'image', title: 'Insert an image', group: 'Insert', gesture: 'Drag or paste a picture into the text', desc: 'Saved under figures/ and added as a figure with its caption selected. The 🖼 button opens a picker with upload.', words: 'figure picture graphics includegraphics photo screenshot', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'image'), c.figure ? 0.7 : 0, /\\includegraphics|\\begin\{fig/.test(c.before) ? 0.85 : 0), run: (h) => h.act('figure') },
  { id: 'table', title: 'Insert or edit a table', group: 'Insert', gesture: '▦ button', desc: 'A grid editor: Tab between cells, add rows and columns, choose lines and alignment. In a table it edits that table (also ▦ Edit table in visual mode).', words: 'tabular grid rows columns booktabs', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'table'), c.table ? 0.98 : 0, /\\begin\{tab/.test(c.before) ? 0.9 : 0, /&/.test(c.before) ? 0.6 : 0), run: (h) => h.act('table') },
  { id: 'cite', title: 'Insert a citation', group: 'Insert', gesture: '📚 button', desc: 'Search your bibliography by author, title or year; tick several to cite them together, or paste a BibTeX entry.', words: 'reference bibliography bibtex cite zotero scholar', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'cite'), c.cite ? 0.9 : 0, /\bet al\.?\s*$|\(\s*$|\[\s*$/.test(c.before) ? 0.5 : 0), run: (h) => h.act('cite') },
  { id: 'ref', title: 'Insert a cross-reference', group: 'Insert', gesture: '🏷 button', desc: 'Find a figure, table, equation or section by its caption or title; writes Fig.~\\ref{…} for you.', words: 'ref label figure table equation section see', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'ref'), c.ref ? 0.9 : 0, !c.heading && /(^|[\s(])(see|cf\.|Fig\.?|Figure|Table|Eq\.?|Equation|Section|Chapter)\s*~?$/i.test(c.before) ? 0.75 : 0), run: (h) => h.act('ref') },
  { id: 'complete', title: 'Autocomplete', group: 'Insert', keys: ['Ctrl-Space'], desc: 'Suggest commands, environments, citation keys and labels as you type. Inside \\cite{ or \\ref{ it lists your keys.', words: 'suggest complete intellisense', langs: ['tex', 'typ', 'bib'],
    when: (c) => (c.cite || c.ref ? 0.85 : /\\[a-zA-Z]{2,}$|\\begin\{[a-z]*$/.test(c.before) && !c.completion ? 0.7 : 0), run: ed(startCompletion) },
  { id: 'inlineMath', title: 'Inline maths', group: 'Insert', gesture: '∑ button or $…$', desc: 'Maths inside a sentence, like $E=mc^2$.', words: 'equation formula dollar', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'inlineMath'), c.math === 'inline' ? 0.4 : 0), run: (h) => h.act('inlineMath') },
  { id: 'displayMath', title: 'Numbered equation', group: 'Insert', gesture: '∫∫ button', desc: 'An equation on its own line with a number you can \\ref.', words: 'equation display align formula', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'displayMath'), c.math === 'display' ? 0.35 : 0), run: (h) => h.act('displayMath') },
  { id: 'mathEditor', title: 'Equation editor', group: 'Insert', keys: ['Alt-='], desc: 'Build or edit a formula visually, with an on-screen keyboard for calculus, algebra, physics and statistics. With the cursor in maths it edits that formula; it is written back as LaTeX (or Typst).', words: 'equation editor visual maths formula wysiwyg keyboard', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'mathEditor'), c.math ? 0.75 : 0), run: (h) => h.act('mathEditor') },
  { id: 'symbols', title: 'Symbol palette', group: 'Insert', gesture: 'Ω button', desc: 'Search by name or meaning (“alpha”, “less or equal”, “derivative”, “ket”, “joule”, “equilibrium”); maths, calculus, linear algebra, statistics, physics, units and chemistry (\\ce). Recent symbols come first. Outside maths it adds $…$, and any package needed.', words: 'greek alpha arrow special character fraction matrix chemistry physics units statistics calculus', langs: ['tex', 'typ'],
    when: (c) => Math.max(clicked(c, 'symbols'), c.math ? 0.8 : 0), run: (h) => h.act('symbols') },
  { id: 'lineComment', title: 'Comment on this line', group: 'Insert', gesture: '💬 button', desc: 'Leave a note for co-authors on the current line (not printed).', words: 'note review annotate', langs: ['tex', 'typ', 'bib'],
    when: (c) => clicked(c, 'lineComment'), run: (h) => h.act('lineComment') },

  // ---------- Editing ----------
  { id: 'undo', title: 'Undo', group: 'Editing', keys: ['Mod-z'], desc: 'Undo the last change.', run: ed(undo), when: (c) => clicked(c, 'undo') },
  { id: 'redo', title: 'Redo', group: 'Editing', keys: ['Mod-y', 'Mod-Shift-z'], mac: ['Mod-Shift-z'], desc: 'Redo what you undid.', run: ed(redo), when: (c) => clicked(c, 'redo') },
  { id: 'pastePlain', title: 'Paste without formatting', group: 'Editing', keys: ['Mod-Shift-v'], desc: 'Pasting from Word, Google Docs or a web page keeps bold, italics, links, headings, lists and tables. This pastes the plain text instead (or undo once after a normal paste).', words: 'paste plain text unformatted clipboard word docs web', langs: ['tex', 'typ'] },
  { id: 'history', title: 'Version history', group: 'Review & view', keys: ['Mod-Shift-h'], desc: 'Every saved version with a diff; restore any of them. Quicker than undoing many times.', words: 'versions restore snapshot diff backup',
    when: (c) => Math.max(habit(c, 'undoMany'), clicked(c, 'history'), c.drawer === 'history' ? 0.3 : 0), run: (h) => h.act('history') },
  { id: 'moveLine', title: 'Move line up / down', group: 'Editing', keys: ['Alt-ArrowUp', 'Alt-ArrowDown'], desc: 'Move the current line or selected lines; great for reordering list items and table rows.', words: 'reorder swap drag line row item',
    when: (c) => (c.list ? 0.7 : c.table ? 0.65 : 0), run: ed(moveLineUp) },
  { id: 'copyLine', title: 'Duplicate line', group: 'Editing', keys: ['Shift-Alt-ArrowDown', 'Shift-Alt-ArrowUp'], desc: 'Copy the line below (or above): a quick way to add a similar table row or list item.', words: 'duplicate copy clone row',
    when: (c) => (c.table ? 0.75 : c.list ? 0.45 : 0), run: ed(copyLineDown) },
  { id: 'deleteLine', title: 'Delete line', group: 'Editing', keys: ['Mod-Shift-k'], desc: 'Delete the whole line at once.', words: 'remove line erase',
    when: (c) => habit(c, 'backspace') * 0.95, run: ed(deleteLine) },
  { id: 'deleteWord', title: 'Delete word', group: 'Editing', keys: ['Mod-Backspace'], mac: ['Alt-Backspace'], desc: 'Delete back to the start of the word instead of letter by letter.', words: 'backspace erase word',
    when: (c) => habit(c, 'backspace'), run: ed(deleteGroupBackward) },
  { id: 'selectLine', title: 'Select line', group: 'Editing', keys: ['Alt-l'], mac: ['Ctrl-l'], desc: 'Select the whole line; repeat to extend.', words: 'select line row',
    when: (c) => habit(c, 'shiftSelect') * 0.9 + (c.heading ? 0.1 : 0), run: ed(selectLine) },
  { id: 'selectWord', title: 'Select word by word', group: 'Editing', keys: ['Mod-Shift-ArrowRight', 'Mod-Shift-ArrowLeft'], mac: ['Alt-Shift-ArrowRight', 'Alt-Shift-ArrowLeft'], desc: 'Extend the selection a word at a time.', words: 'select extend shift',
    when: (c) => habit(c, 'shiftSelect') },
  { id: 'selectParent', title: 'Expand selection', group: 'Editing', keys: ['Mod-i'], gesture: 'outside .tex/.typ files', desc: 'Select the enclosing syntax node (in files where this key isn’t italic).', words: 'expand select syntax', langs: ['bib', 'other'], run: ed(selectParentSyntax) },
  { id: 'nextOccurrence', title: 'Select next occurrence', group: 'Editing', keys: ['Mod-d'], desc: 'Add the next match of the selected word as another cursor, to edit them all at once.', words: 'multi cursor rename occurrence',
    when: (c) => (c.words && c.sel < 40 ? 0.6 : c.cursors > 1 ? 0.6 : 0), run: ed(selectNextOccurrence) },
  { id: 'allOccurrences', title: 'Select all occurrences', group: 'Editing', keys: ['Mod-Shift-l'], desc: 'A cursor on every match of the selection: rename everywhere at once.', words: 'multi cursor rename all',
    when: (c) => (c.words && c.sel < 40 ? 0.45 : 0), run: ed(selectSelectionMatches) },
  { id: 'cursorAbove', title: 'Add cursor above / below', group: 'Editing', keys: ['Mod-Alt-ArrowUp', 'Mod-Alt-ArrowDown'], gesture: 'or Alt+click', desc: 'Type on several lines at once, e.g. a column of a table.', words: 'multi cursor column',
    when: (c) => (c.table ? 0.5 : c.cursors > 1 ? 0.5 : 0), run: ed(addCursorBelow) },
  { id: 'singleCursor', title: 'Back to one cursor', group: 'Editing', keys: ['Escape'], desc: 'Drop the extra cursors.', words: 'escape cancel cursors',
    when: (c) => (c.cursors > 1 ? 0.9 : 0), run: ed(simplifySelection) },
  { id: 'selectAll', title: 'Select all', group: 'Editing', keys: ['Mod-a'], desc: 'Select the whole file.', run: ed(selectAll) },
  { id: 'matchBracket', title: 'Jump to matching brace', group: 'Editing', keys: ['Mod-Shift-\\'], desc: 'Jump between { and its closing }.', words: 'bracket brace match', langs: ['tex', 'typ', 'bib'],
    when: (c) => (/[{}]$/.test(c.before) && !c.visual ? 0.35 : 0), run: ed(cursorMatchingBracket) },

  // ---------- Find & navigate ----------
  { id: 'find', title: 'Find and replace', group: 'Find & navigate', keys: ['Mod-f'], desc: 'Search this file, with replace, case and regular-expression options.', words: 'search replace regex',
    when: (c) => clicked(c, 'find'), run: ed(openSearchPanel) },
  { id: 'findNext', title: 'Next / previous match', group: 'Find & navigate', keys: ['Mod-g', 'Mod-Shift-g'], gesture: 'or F3 / Shift+F3', desc: 'Step through the search results.', words: 'next previous match search',
    when: (c) => (c.search ? 0.95 : 0), run: ed(findNext) },
  { id: 'gotoLine', title: 'Go to line', group: 'Find & navigate', keys: ['Mod-Alt-g'], desc: 'Jump to a line number, e.g. the one in an error message.', words: 'line number jump',
    when: (c) => Math.max(habit(c, 'arrowsV') * 0.9, c.errors ? 0.5 : 0), run: ed(gotoLine) },
  { id: 'docEnds', title: 'Start / end of file', group: 'Find & navigate', keys: ['Mod-Home', 'Mod-End'], desc: 'Jump to the top or the bottom of the file.', words: 'top bottom beginning end',
    when: (c) => habit(c, 'arrowsV'), run: ed(cursorDocEnd) },
  { id: 'pageMove', title: 'Page up / down', group: 'Find & navigate', keys: ['PageUp', 'PageDown'], desc: 'Move a screenful at a time.', words: 'scroll screen',
    when: (c) => habit(c, 'arrowsV') * 0.8 },
  { id: 'wordMove', title: 'Move word by word', group: 'Find & navigate', keys: ['Mod-ArrowLeft', 'Mod-ArrowRight'], mac: ['Alt-ArrowLeft', 'Alt-ArrowRight'], desc: 'Jump over whole words instead of letters.', words: 'word jump cursor',
    when: (c) => habit(c, 'arrowsH'), run: ed(cursorGroupRight) },
  { id: 'lineEnds', title: 'Start / end of line', group: 'Find & navigate', keys: ['Home', 'End'], desc: 'Jump to the start or end of the line.', words: 'home end line',
    when: (c) => habit(c, 'arrowsH') * 0.85 },
  { id: 'fold', title: 'Fold / unfold a section', group: 'Find & navigate', keys: ['Ctrl-Shift-[', 'Ctrl-Shift-]'], mac: ['Cmd-Alt-[', 'Cmd-Alt-]'], desc: 'Collapse the section or environment at the cursor to see the big picture.', words: 'collapse expand hide section',
    when: (c) => (c.heading ? 0.55 : c.figure || c.table ? 0.25 : 0), run: ed(foldCode) },
  { id: 'foldAll', title: 'Fold / unfold everything', group: 'Find & navigate', keys: ['Ctrl-Alt-[', 'Ctrl-Alt-]'], desc: 'Collapse every section at once for an outline view.', words: 'collapse all outline overview',
    when: (c) => habit(c, 'arrowsV') * 0.6, run: ed(foldAll) },
  { id: 'nextError', title: 'Next error', group: 'Find & navigate', keys: ['F8'], desc: 'Jump to the next compile error or warning in this file.', words: 'error warning problem diagnostic',
    when: (c) => (c.errors ? (c.dirty ? 0.5 : 0.9) : 0), run: ed(nextDiagnostic) },
  { id: 'errorList', title: 'List of problems', group: 'Find & navigate', keys: ['Mod-Shift-m'], desc: 'Open the list of errors and warnings in this file.', words: 'errors warnings problems panel',
    when: (c) => (c.errors ? (c.dirty ? 0.35 : 0.6) : 0), run: ed(openLintPanel) },

  // ---------- Compile & PDF ----------
  { id: 'compile', title: 'Compile', group: 'Compile & PDF', keys: ['Mod-s', 'Mod-Enter'], desc: 'Typeset now and refresh the PDF (it also compiles by itself as you type).', words: 'build render recompile save typeset pdf',
    when: (c) => Math.max(clicked(c, 'compile'), c.dirty > 25 && !c.compiling ? 0.55 : 0), run: (h) => h.act('compile') },
  { id: 'syncToPdf', title: 'Show this place in the PDF', group: 'Compile & PDF', keys: ['Mod-Alt-ArrowRight'], desc: 'Scroll the PDF to what the cursor is on (SyncTeX).', words: 'synctex forward search pdf jump',
    when: (c) => Math.max(clicked(c, 'syncToPdf'), c.figure ? 0.35 : 0), run: (h) => h.act('syncToPdf') },
  { id: 'pdfToSource', title: 'From the PDF to the source', group: 'Compile & PDF', gesture: 'Double-click the PDF', desc: 'Double-click anything in the PDF to jump to the line that made it.', words: 'synctex inverse search jump' },
  { id: 'logs', title: 'Errors and logs', group: 'Compile & PDF', gesture: '⚠ Logs', desc: 'See what went wrong in the last compile, with links to the lines.', words: 'error log warnings problems',
    when: (c) => (c.errors ? (c.dirty ? 0.4 : 0.7) : 0), run: (h) => h.act('logs') },
  { id: 'downloadPdf', title: 'Download the PDF', group: 'Compile & PDF', gesture: '⤓ PDF', desc: 'Save the compiled PDF.', words: 'export save pdf', run: (h) => h.act('downloadPdf') },
  { id: 'zoomIn', title: 'Zoom the PDF in / out', group: 'Compile & PDF', gesture: '+ / −', desc: 'Make the PDF bigger or smaller.', words: 'zoom scale size', run: (h) => h.act('zoomIn') },

  // ---------- Review & view ----------
  { id: 'visual', title: 'Visual mode on / off', group: 'Review & view', keys: ['Mod-Shift-e'], desc: 'See headings, bold, lists, maths and images as they will look, while the file stays LaTeX.', words: 'wysiwyg preview rich word docs',
    when: (c) => Math.max(clicked(c, 'visual'), c.lang === 'tex' && !c.visual ? 0.2 : 0), run: (h) => h.act('visual') },
  { id: 'track', title: 'Track changes on / off', group: 'Review & view', gesture: '✎ Track', desc: 'Keep edits as suggestions to accept or reject, like Word.', words: 'suggest review changes redline',
    when: (c) => clicked(c, 'track'), run: (h) => h.act('track') },
  { id: 'comments', title: 'Review: comments and changes', group: 'Review & view', keys: ['Mod-Shift-c'], desc: 'Open comments and tracked changes to reply, accept or reject.', words: 'review comments accept reject suggestions',
    when: (c) => Math.max(clicked(c, 'comments'), c.changes ? 0.8 : 0, c.tracking ? 0.4 : 0), run: (h) => h.act('comments') },
  { id: 'wordCount', title: 'Word count', group: 'Review & view', gesture: '⤓ menu → Word count', desc: 'Words in the whole project, by file. The status bar shows the current file.', words: 'count words length limit', run: (h) => h.act('wordCount') },

  // ---------- Typst ----------
  { id: 'formatTypst', title: 'Format Typst code', group: 'Typst', keys: ['Shift-Alt-f'], desc: 'Tidy the indentation and spacing of this Typst file.', words: 'prettier format tidy', langs: ['typ'],
    when: (c) => (c.lang === 'typ' ? Math.max(0.3, clicked(c, 'formatTypst')) : 0), run: (h) => h.act('formatTypst') },

  // ---------- App ----------
  { id: 'shortcuts', title: 'This shortcuts panel', group: 'App', keys: ['Mod-Shift-/'], desc: 'Show or hide this list. ⧉ opens it in its own window, e.g. on a second screen.', words: 'help keyboard cheatsheet' },
  { id: 'palette', title: 'Search projects and templates', group: 'App', keys: ['Mod-k'], gesture: 'on the dashboard', desc: 'Jump to a project, template or action from the dashboard.', words: 'command palette open project' },
  { id: 'newFile', title: 'New file', group: 'App', gesture: '＋📄 in Files', desc: 'Add a .tex chapter, .bib file or anything else to the project.', words: 'create add file chapter', run: (h) => h.act('newFile') },
  { id: 'upload', title: 'Upload files', group: 'App', gesture: '⤒ in Files, or drag onto the file list', desc: 'Add images, data or a .zip to the project.', words: 'upload import add drag', run: (h) => h.act('upload') },
  { id: 'settings', title: 'Settings', group: 'App', gesture: '⚙', desc: 'Editor, compiler, keymap (Vim/Emacs), spell check and more.', words: 'preferences options vim emacs', run: (h) => h.act('settings') },
];

// ---------- keys ----------
export { isMac, keyCaps } from './platform';
import { isMac, keyCaps, keyLabel } from './platform';

export function specsFor(s: Shortcut): string[] { return (isMac && s.mac) || s.keys || []; }

/** Canonical form of a key spec for matching: "mod+alt+shift+k". */
function canon(spec: string): string {
  const parts = spec.split(/-(?!$)/);
  const key = parts.pop()!.toLowerCase();
  const m = new Set(parts.map((p) => p.toLowerCase()).map((p) => (p === 'cmd' || p === 'meta' ? (isMac ? 'mod' : 'meta') : p === 'ctrl' && !isMac ? 'mod' : p)));
  return [...['mod', 'ctrl', 'alt', 'shift'].filter((x) => m.has(x)), key].join('+');
}

const SPEC_INDEX = new Map<string, string[]>();
for (const s of SHORTCUTS) for (const k of specsFor(s)) { const c = canon(k); SPEC_INDEX.set(c, [...(SPEC_INDEX.get(c) || []), s.id]); }

/** The shortcut ids a keyboard event triggers (for "learned" stats). */
export function idsForEvent(e: KeyboardEvent): string[] {
  const mods: string[] = [];
  if (isMac ? e.metaKey : e.ctrlKey) mods.push('mod');
  if (isMac && e.ctrlKey) mods.push('ctrl');
  if (e.altKey) mods.push('alt');
  if (e.shiftKey) mods.push('shift');
  let key = e.key;
  // Shifted digits and punctuation: use the physical key ("Shift-8", not "*").
  if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (e.code === 'BracketLeft') key = '[';
  else if (e.code === 'BracketRight') key = ']';
  else if (e.code === 'Slash') key = '/';
  else if (e.code === 'Backslash') key = '\\';
  else if (/^Key[A-Z]$/.test(e.code) && mods.length) key = e.code.slice(3);
  if (!mods.length && !/^(Enter|Escape|Tab|F\d+|Page(Up|Down)|Home|End)$/.test(key)) return [];
  const c = [...mods, key.toLowerCase()].join('+');
  return SPEC_INDEX.get(c) || [];
}

// ---------- ranking ----------
export interface Stats { [id: string]: { n: number; last: number } }
const STATS_KEY = 'otl-shortcut-stats';
export const loadStats = (): Stats => { try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch { return {}; } };
export const saveStats = (s: Stats) => { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch { /* private mode */ } };

export function applies(s: Shortcut, c: Ctx): boolean { return !s.langs || (c.lang !== null && s.langs.includes(c.lang)); }

/** Shortcuts that fit the moment, best first. */
export function suggest(c: Ctx, stats: Stats, n = 6): { s: Shortcut; score: number }[] {
  if (!c.file) return [];
  const out: { s: Shortcut; score: number }[] = [];
  for (const s of SHORTCUTS) {
    if (!s.when || !applies(s, c)) continue;
    let score = s.when(c);
    if (score <= 0.2) continue;
    // Nudge towards shortcuts not used yet; the mouse-click tip always wins.
    if (stats[s.id]?.n && clicked(c, s.id) < 1) score *= 0.97; // a tie-breaker towards ones not learned yet
    out.push({ s, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}

/** One line saying what the panel thinks you're doing. */
export function describe(c: Ctx): string {
  if (!c.tab) return 'Waiting for an Over-The-Leaf tab — open a project there and this window will follow it.';
  if (!c.project) return 'No project open — open one to get suggestions as you work.';
  if (!c.file) return 'Pick a file to edit.';
  const bits: string[] = [];
  if (recent(c.habit, HABIT_MS)) bits.push({ arrowsV: 'moving line by line', arrowsH: 'moving letter by letter', backspace: 'deleting letter by letter', shiftSelect: 'selecting letter by letter', undoMany: 'undoing a lot', homeEnd: 'moving around' }[c.habit!.kind]);
  if (c.search) bits.push('searching');
  else if (c.cursors > 1) bits.push(`${c.cursors} cursors`);
  else if (c.sel) bits.push(c.words ? `“${c.sel} characters” selected` : `${c.sel} characters selected`);
  if (c.cite) bits.push('in a citation');
  else if (c.ref) bits.push('in a cross-reference');
  else if (c.table) bits.push('in a table');
  else if (c.list) bits.push(c.list === 'itemize' ? 'in a bulleted list' : 'in a numbered list');
  else if (c.math) bits.push(c.math === 'inline' ? 'in inline maths' : 'in an equation');
  else if (c.figure) bits.push('in a figure');
  else if (c.heading) bits.push('on a heading');
  else if (c.lineEmpty) bits.push('on an empty line');
  if (c.errors) bits.push(`${c.errors} error${c.errors > 1 ? 's' : ''} in the last compile`);
  const name = c.file.split('/').pop();
  return `${name}${bits.length ? ' · ' + bits.join(' · ') : ''}`;
}

/** Key spec in searchable words: "Mod-Shift-8" → "cmd command shift 8" on a Mac, "ctrl control shift 8" elsewhere. */
function spoken(spec: string): string {
  const say: Record<string, string> = isMac
    ? { mod: 'cmd command', cmd: 'cmd command', ctrl: 'ctrl control', alt: 'option opt alt', shift: 'shift' }
    : { mod: 'ctrl control', ctrl: 'ctrl control', cmd: 'win meta', alt: 'alt', shift: 'shift' };
  return spec.split(/-(?!$)/).map((p) => say[p.toLowerCase()] || p).join(' ');
}

// ---------- the panel ----------
export interface PanelOpts {
  /** Run a shortcut's action in the main tab. */
  run: (id: string) => void;
  popOut?: () => void;
  close?: () => void;
  standalone?: boolean;
}

/** The searchable, self-scrolling shortcut list. Used docked in the workspace and in the pop-out window. */
export class ShortcutPanel {
  readonly el: HTMLElement;
  private q: HTMLInputElement;
  private list: HTMLElement;
  private nowEl: HTMLElement;
  private ctxLine: HTMLElement;
  private tipEl: HTMLElement;
  private progress: HTMLElement;
  private followBtn: HTMLButtonElement;
  private ctx: Ctx = emptyCtx();
  private stats: Stats = loadStats();
  private filter: 'all' | 'file' | 'learn' = 'all';
  private follow = true;
  private userBusyUntil = 0;
  private hi = 0;
  private rows = new Map<string, HTMLElement>();
  private lastTop = '';

  constructor(private opts: PanelOpts) {
    this.q = h('input', { class: 'input sc-search', type: 'search', placeholder: `Search ${SHORTCUTS.length} shortcuts and actions…`, 'aria-label': 'Search shortcuts' });
    this.q.oninput = () => { this.hi = 0; this.renderList(); };
    this.q.onkeydown = (e) => this.onSearchKey(e);
    this.list = h('div', { class: 'sc-list', role: 'listbox' });
    this.nowEl = h('div', { class: 'sc-now-list' });
    this.ctxLine = h('div', { class: 'sc-ctx' });
    this.tipEl = h('div', { class: 'sc-tip hidden' });
    this.progress = h('div', { class: 'sc-progress' });
    this.followBtn = h('button', { class: 'sc-chip on', title: 'Scroll to the best shortcut as you work', onclick: () => { this.follow = !this.follow; this.followBtn.classList.toggle('on', this.follow); if (this.follow) this.scrollToTop(true); } }, '◎ Follow');
    const chip = (id: typeof this.filter, label: string, title: string) => h('button', { class: `sc-chip ${this.filter === id ? 'on' : ''}`, 'data-f': id, title, onclick: () => { this.filter = id; this.el.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.f === id)); this.renderList(); } }, label);
    this.el = h('div', { class: `sc-panel ${opts.standalone ? 'standalone' : ''}`, onmouseenter: () => this.busy(), onmousemove: () => this.busy(), onwheel: () => this.busy(6000) },
      h('div', { class: 'pane-head sc-head' },
        h('span', { class: 'title grow' }, '⌨ Shortcuts'),
        opts.popOut ? h('button', { class: 'icon-btn', title: 'Open in its own window (e.g. on a second screen)', onclick: () => opts.popOut!() }, '⧉') : '',
        opts.close ? h('button', { class: 'icon-btn', title: `Close (${keyLabel('Mod-Shift-/')})`, onclick: () => opts.close!() }, '✕') : ''),
      h('div', { class: 'sc-top' },
        this.q,
        h('div', { class: 'sc-chips' }, chip('all', 'All', 'Every shortcut'), chip('file', 'This file', 'Only what works in the current file'), chip('learn', 'To learn', 'Shortcuts you haven’t used yet'), h('span', { class: 'grow' }), this.followBtn),
        h('div', { class: 'sc-now' }, h('div', { class: 'sc-now-head' }, h('span', { class: 'sc-dot' }), h('span', null, 'Right now')), this.ctxLine, this.tipEl, this.nowEl)),
      this.list,
      this.progress);
    this.renderList();
    this.update(this.ctx);
  }

  private busy(ms = 3500) { this.userBusyUntil = Date.now() + ms; }

  /** New situation from the main tab. */
  update(c: Ctx, stats?: Stats) {
    this.ctx = c;
    if (stats) this.stats = stats;
    this.ctxLine.textContent = describe(c);
    const sug = suggest(c, this.stats);
    // Tip: you just used the mouse for something that has a shortcut.
    const m = recent(c.mouse) ? SHORTCUTS.find((s) => s.id === c.mouse!.id && specsFor(s).length) : null;
    const hb = recent(c.habit, HABIT_MS) ? sug[0] : null;
    this.tipEl.classList.toggle('hidden', !m && !hb);
    if (m) this.tipEl.replaceChildren(h('b', null, 'Faster: '), ...this.caps(m), h('span', null, ` instead of clicking ${m.title.toLowerCase()}.`));
    else if (hb) this.tipEl.replaceChildren(h('b', null, 'Tip: '), h('span', null, `${hb.s.title} `), ...this.caps(hb.s), h('span', null, ` — ${hb.s.desc}`));
    this.nowEl.replaceChildren(...(sug.length ? sug.map(({ s }, i) => this.row(s, i === 0 ? 'sc-row now best' : 'sc-row now')) : [h('div', { class: 'sc-empty' }, c.file ? 'Keep working — suggestions appear as you select text, enter a list, a table, a citation…' : '')]));
    // Mark matching rows in the full list and follow the best one.
    const scores = new Map(sug.map(({ s, score }) => [s.id, score]));
    const byId = new Map(SHORTCUTS.map((s) => [s.id, s]));
    for (const [id, r] of this.rows) {
      r.classList.toggle('fits', scores.has(id));
      r.classList.toggle('best', sug[0]?.s.id === id);
      r.classList.toggle('na', !!c.file && !applies(byId.get(id)!, c));
    }
    if (this.filter === 'file') this.renderList();
    const top = sug[0]?.s.id || '';
    if (top !== this.lastTop) { this.lastTop = top; this.scrollToTop(); }
    this.renderProgress();
  }

  setStats(s: Stats) { this.stats = s; this.renderList(); this.renderProgress(); }

  private scrollToTop(force = false) {
    if (!this.lastTop || this.q.value || (!force && (!this.follow || Date.now() < this.userBusyUntil))) return;
    const r = this.rows.get(this.lastTop);
    if (!r) return;
    const lr = this.list.getBoundingClientRect(), rr = r.getBoundingClientRect();
    this.list.scrollTo({ top: this.list.scrollTop + (rr.top - lr.top) - lr.height / 2 + rr.height / 2, behavior: 'smooth' });
    r.classList.remove('pulse'); void r.offsetWidth; r.classList.add('pulse');
  }

  private caps(s: Shortcut): Node[] {
    const specs = specsFor(s);
    const out: Node[] = [];
    specs.slice(0, 2).forEach((k, i) => {
      if (i) out.push(h('span', { class: 'sc-or' }, 'or'));
      out.push(h('span', { class: 'sc-keys' }, ...keyCaps(k).map((x) => h('kbd', null, x))));
    });
    if (s.gesture && (!specs.length || /^(or|on|outside)\b/.test(s.gesture))) out.push(h('span', { class: 'sc-gesture' }, s.gesture));
    return out;
  }

  private row(s: Shortcut, cls = 'sc-row'): HTMLElement {
    const learned = !!this.stats[s.id]?.n;
    const runnable = !!s.run;
    const el = h('div', { class: `${cls} ${runnable ? 'runnable' : ''} ${applies(s, this.ctx) || !this.ctx.file ? '' : 'na'}`, role: 'option', 'data-id': s.id, title: runnable ? 'Click to do it now' : '',
      onclick: () => { if (runnable) this.opts.run(s.id); } },
      h('div', { class: 'sc-row-main' },
        h('span', { class: 'sc-title' }, s.title, learned && specsFor(s).length ? h('span', { class: 'sc-learned', title: `You've used this ${this.stats[s.id].n}×` }, '✓') : ''),
        h('span', { class: 'sc-right' }, ...this.caps(s), runnable ? h('span', { class: 'sc-run' }, '▶') : '')),
      h('div', { class: 'sc-desc' }, s.desc));
    return el;
  }

  private matches(s: Shortcut, words: string[]) {
    const hay = `${s.title} ${s.group} ${s.desc} ${s.words || ''} ${s.gesture || ''} ${specsFor(s).map((k) => keyCaps(k).join(' ') + ' ' + spoken(k)).join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }

  private renderList() {
    const words = this.q.value.toLowerCase().replace(/[+]/g, ' ').split(/\s+/).filter(Boolean);
    this.rows.clear();
    const shown = SHORTCUTS.filter((s) => (!words.length || this.matches(s, words))
      && (this.filter !== 'file' || applies(s, this.ctx))
      && (this.filter !== 'learn' || (specsFor(s).length > 0 && !this.stats[s.id]?.n)));
    const kids: Node[] = [];
    if (words.length) {
      shown.forEach((s, i) => { const r = this.row(s, `sc-row ${i === this.hi ? 'hi' : ''}`); this.rows.set(s.id, r); kids.push(r); });
    } else {
      for (const g of GROUPS) {
        const items = shown.filter((s) => s.group === g);
        if (!items.length) continue;
        kids.push(h('div', { class: 'sc-group' }, g));
        for (const s of items) { const r = this.row(s); this.rows.set(s.id, r); kids.push(r); }
      }
    }
    if (!shown.length) kids.push(h('div', { class: 'sc-empty' }, words.length ? 'No shortcut matches. Try a word like “bold”, “table” or “cite”.' : 'All learned here — nice!'));
    this.list.replaceChildren(...kids);
    const sug = suggest(this.ctx, this.stats);
    const ids = new Set(sug.map((x) => x.s.id));
    for (const [id, r] of this.rows) { r.classList.toggle('fits', ids.has(id)); r.classList.toggle('best', sug[0]?.s.id === id); }
  }

  private renderProgress() {
    const keyed = SHORTCUTS.filter((s) => specsFor(s).length);
    const used = keyed.filter((s) => this.stats[s.id]?.n).length;
    this.progress.replaceChildren(
      h('div', { class: 'sc-bar' }, h('div', { class: 'sc-bar-fill', style: `width:${Math.round((used / keyed.length) * 100)}%` })),
      h('span', null, `You’ve used ${used} of ${keyed.length} keyboard shortcuts · ${isMac ? 'Mac keys (⌘ ⌥ ⇧)' : 'Windows/Linux keys'}`));
  }

  private onSearchKey(e: KeyboardEvent) {
    const words = this.q.value.trim();
    if (e.key === 'Escape') {
      // A menu or dialog that is open takes the Escape; only then does it clear the search or close the panel.
      if (document.querySelector('.popup-menu, .modal-overlay')) { document.querySelectorAll('.popup-menu').forEach((m) => m.remove()); return; }
      if (words) { this.q.value = ''; this.renderList(); } else this.opts.close?.();
      e.preventDefault();
      return;
    }
    if (!words) return;
    const rows = [...this.rows.values()];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.hi = Math.max(0, Math.min(rows.length - 1, this.hi + (e.key === 'ArrowDown' ? 1 : -1)));
      rows.forEach((r, i) => r.classList.toggle('hi', i === this.hi));
      rows[this.hi]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const id = rows[this.hi]?.dataset.id;
      const s = SHORTCUTS.find((x) => x.id === id);
      if (s?.run) this.opts.run(s.id);
    }
  }

  focusSearch() { this.q.focus(); this.q.select(); }
}

// ---------- cross-window channel ----------
export type Msg =
  | { type: 'ctx'; ctx: Ctx; stats: Stats; focused: boolean }
  | { type: 'hello' }
  | { type: 'run'; tab: string; id: string }
  | { type: 'stats'; stats: Stats };

export const CHANNEL = 'otl-shortcuts';
