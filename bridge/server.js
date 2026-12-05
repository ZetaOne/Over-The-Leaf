#!/usr/bin/env node
// Over-The-Leaf agent bridge: an MCP server (stdio) that forwards tool calls to
// the Over-The-Leaf tab open in your browser, over a localhost WebSocket.
//
//   Claude Code:   claude mcp add over-the-leaf -- node /path/to/bridge/server.js
//   Any MCP host:  command "node", args ["/path/to/bridge/server.js"]
//
// In the app: Settings → Agents → enable the bridge and paste the pairing token
// printed below (also saved in ~/.config/over-the-leaf/bridge-token).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.OTL_BRIDGE_PORT || 7878);
const log = (...a) => console.error('[over-the-leaf bridge]', ...a); // stdout is reserved for MCP

function loadToken() {
  if (process.env.OTL_BRIDGE_TOKEN) return process.env.OTL_BRIDGE_TOKEN;
  const dir = join(homedir(), '.config', 'over-the-leaf');
  const file = join(dir, 'bridge-token');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(dir, { recursive: true });
  const t = randomBytes(18).toString('base64url');
  writeFileSync(file, t + '\n', { mode: 0o600 });
  return t;
}
const TOKEN = loadToken();
const ALLOWED_ORIGINS = (process.env.OTL_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const originOk = (o) => !o || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o) || ALLOWED_ORIGINS.includes(o);

// ---------- WebSocket side (browser app connects here) ----------
let app = null; // the authenticated browser connection
let nextId = 1;
const pending = new Map();
let portError = null;

const wss = new WebSocketServer({ host: '127.0.0.1', port: PORT, verifyClient: ({ origin }) => originOk(origin) });
wss.on('error', (e) => { portError = e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use (another bridge running?)` : String(e); log(portError); });
wss.on('listening', () => log(`listening on ws://127.0.0.1:${PORT}  pairing token: ${TOKEN}`));
wss.on('connection', (ws) => {
  let authed = false;
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!authed) {
      if (msg.type === 'hello' && msg.token === TOKEN) {
        authed = true;
        if (app && app !== ws) app.close();
        app = ws;
        ws.send(JSON.stringify({ type: 'welcome' }));
        log('app connected');
      } else {
        ws.send(JSON.stringify({ type: 'rejected', error: 'Wrong pairing token' }));
        ws.close();
      }
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(msg.error));
    else p.resolve(msg.result);
  });
  ws.on('close', () => { if (app === ws) { app = null; log('app disconnected'); } });
});

function call(method, params = {}, timeoutMs = 120000) {
  if (portError) return Promise.reject(new Error(portError));
  if (!app) return Promise.reject(new Error('Over-The-Leaf is not connected. Open the app in your browser, then Settings → Agents → enable "Agent bridge" with the pairing token from ~/.config/over-the-leaf/bridge-token.'));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out waiting for ${method}`)); }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    app.send(JSON.stringify({ id, method, params }));
  });
}

// ---------- MCP side ----------
const server = new McpServer({ name: 'over-the-leaf', version: '0.1.0' }, {
  instructions: 'Tools for the Over-The-Leaf LaTeX editor running in the user\'s browser. Projects live in the browser (local-first). Typical loop: list_projects → open_project → list_files/read_file → edit_file or write_file → compile → get_diagnostics. Paths are relative to the project root. When projectId is omitted, the project currently open in the app is used.',
});

const text = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });
const pid = { projectId: z.string().optional().describe('Project id; defaults to the open project') };

function tool(name, description, shape, method, opts = {}) {
  server.registerTool(name, { description, inputSchema: shape, annotations: opts.annotations }, async (args) => {
    try {
      const r = await call(method, args, opts.timeout);
      return opts.format ? opts.format(r) : text(r);
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: e.message }] };
    }
  });
}

const RO = { readOnlyHint: true };
tool('list_projects', 'List all LaTeX projects stored in the browser.', {}, 'listProjects', { annotations: RO });
tool('current_project', 'Show the project open in the editor, its main file, engine and file list.', {}, 'currentProject', { annotations: RO });
tool('create_project', 'Create a new project, from a template name (see the New project dialog, e.g. "Article", "IEEE conference paper", "Thesis / dissertation", "Beamer presentation", "CV — moderncv") or explicit files.', {
  name: z.string(), template: z.string().optional(), files: z.record(z.string(), z.string()).optional().describe('path → text content'),
}, 'createProject');
tool('open_project', 'Open a project in the editor.', { projectId: z.string() }, 'openProject');
tool('list_files', 'List the files of a project with sizes.', { ...pid }, 'listFiles', { annotations: RO });
tool('read_file', 'Read a file. Text files return their content; binary files return base64.', { path: z.string(), ...pid }, 'readFile', {
  annotations: RO,
  format: (r) => (r && r.encoding === 'utf-8' ? text(r.content) : text(r)),
});
tool('write_file', 'Create or overwrite a file. Use encoding "base64" for binary files such as images.', {
  path: z.string(), content: z.string(), encoding: z.enum(['utf-8', 'base64']).optional(), ...pid,
}, 'writeFile');
tool('edit_file', 'Replace one exact occurrence of oldText with newText in a text file. Fails if oldText is missing or not unique.', {
  path: z.string(), oldText: z.string(), newText: z.string(), ...pid,
}, 'editFile');
tool('delete_file', 'Delete a file.', { path: z.string(), ...pid }, 'deleteFile', { annotations: { destructiveHint: true } });
tool('rename_file', 'Rename or move a file.', { from: z.string(), to: z.string(), ...pid }, 'renameFile');
tool('set_main_file', 'Choose the root .tex file that gets compiled.', { path: z.string(), ...pid }, 'setMainFile');
tool('set_engine', 'Choose the TeX engine.', { engine: z.enum(['pdflatex', 'xelatex', 'lualatex']), ...pid }, 'setEngine');
tool('compile', 'Compile the project to PDF in the browser (WebAssembly TeX Live). Returns success, errors and warnings with file and line.', { ...pid }, 'compile', { timeout: 600000 });
tool('get_diagnostics', 'Errors, warnings and bad boxes from the last compile.', {}, 'getDiagnostics', { annotations: RO });
tool('get_log', 'The raw TeX log of the last compile (tail by default).', { tail: z.number().optional().describe('Number of trailing lines, default 200') }, 'getLog', { annotations: RO });
tool('get_pdf', 'The last compiled PDF, base64-encoded, with its page count.', {}, 'getPdf', { annotations: RO });
tool('search_project', 'Search all text files of the project. Returns matching lines.', { query: z.string(), regex: z.boolean().optional(), ...pid }, 'searchProject', { annotations: RO });
tool('save_version', 'Save a labelled version (snapshot) to the project history.', { label: z.string(), ...pid }, 'saveVersion');
tool('list_versions', 'List saved versions of the project.', { ...pid }, 'listVersions', { annotations: RO });
tool('restore_version', 'Restore the project to a saved version (the current state is saved first).', { versionId: z.string(), ...pid }, 'restoreVersion', { annotations: { destructiveHint: true } });
tool('list_comments', 'List review comments in the project.', { ...pid }, 'listComments', { annotations: RO });
tool('add_comment', 'Add a review comment anchored at a line of a file.', { path: z.string(), line: z.number(), text: z.string(), ...pid }, 'addComment');
tool('open_file', 'Show a file (optionally at a line) in the user\'s editor.', { path: z.string(), line: z.number().optional() }, 'openFile');
tool('get_selection', 'The file, line and selected text in the user\'s editor right now.', {}, 'getSelection', { annotations: RO });

await server.connect(new StdioServerTransport());
log('MCP server ready on stdio');
