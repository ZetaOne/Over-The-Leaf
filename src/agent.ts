// Agent / automation surface.
//
// 1. `window.overTheLeaf` — a promise-based API any in-page automation
//    (Claude in Chrome, Playwright, devtools snippets) can call.
// 2. Agent bridge — when enabled in Settings, the app connects to a local
//    WebSocket (bridge/server.js). That bridge is an MCP server, so Claude Code,
//    Claude Desktop or any MCP-capable local agent can read/write files, compile
//    and read errors in the projects open in this browser.
//
// Both expose the same methods (see AgentApi).
import { settings } from './store';

export interface AgentApi {
  listProjects(): Promise<unknown>;
  createProject(p: { name: string; template?: string; files?: Record<string, string> }): Promise<unknown>;
  openProject(p: { projectId: string }): Promise<unknown>;
  currentProject(): Promise<unknown>;
  listFiles(p: { projectId?: string }): Promise<unknown>;
  readFile(p: { path: string; projectId?: string }): Promise<unknown>;
  writeFile(p: { path: string; content: string; encoding?: 'utf-8' | 'base64'; projectId?: string }): Promise<unknown>;
  editFile(p: { path: string; oldText: string; newText: string; projectId?: string }): Promise<unknown>;
  deleteFile(p: { path: string; projectId?: string }): Promise<unknown>;
  renameFile(p: { from: string; to: string; projectId?: string }): Promise<unknown>;
  setMainFile(p: { path: string; projectId?: string }): Promise<unknown>;
  setEngine(p: { engine: 'pdflatex' | 'xelatex' | 'lualatex'; projectId?: string }): Promise<unknown>;
  compile(p: { projectId?: string }): Promise<unknown>;
  getDiagnostics(): Promise<unknown>;
  getLog(p: { tail?: number }): Promise<unknown>;
  getPdf(): Promise<unknown>;
  searchProject(p: { query: string; regex?: boolean; projectId?: string }): Promise<unknown>;
  saveVersion(p: { label: string; projectId?: string }): Promise<unknown>;
  listVersions(p: { projectId?: string }): Promise<unknown>;
  restoreVersion(p: { versionId: string; projectId?: string }): Promise<unknown>;
  listComments(p: { projectId?: string }): Promise<unknown>;
  addComment(p: { path: string; line: number; text: string; projectId?: string }): Promise<unknown>;
  openFile(p: { path: string; line?: number }): Promise<unknown>;
  getSelection(): Promise<unknown>;
}

export function exposeApi(api: AgentApi) {
  (window as unknown as { overTheLeaf: AgentApi }).overTheLeaf = api;
}

type BridgeStatus = 'off' | 'connecting' | 'connected' | 'error';

export class AgentBridge {
  private ws: WebSocket | null = null;
  private retry: number | undefined;
  status: BridgeStatus = 'off';
  onStatus: (s: BridgeStatus, detail?: string) => void = () => {};
  onActivity: (method: string) => void = () => {};

  constructor(private api: AgentApi) {
    settings.on((s, changed) => {
      if (changed.some((k) => k === 'agentBridge' || k === 'agentBridgeUrl' || k === 'agentBridgeToken')) {
        this.stop();
        if (s.agentBridge) this.start();
      }
    });
    if (settings.get().agentBridge) this.start();
  }

  private set(s: BridgeStatus, d?: string) { this.status = s; this.onStatus(s, d); }
  private rejected = false;

  start() {
    this.rejected = false;
    const { agentBridgeUrl, agentBridgeToken } = settings.get();
    this.set('connecting');
    let ws: WebSocket;
    try { ws = new WebSocket(agentBridgeUrl); } catch (e) { this.set('error', String(e)); return this.schedule(); }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token: agentBridgeToken, client: 'over-the-leaf', version: 1 }));
    ws.onmessage = async (ev) => {
      let msg: { type?: string; id?: number; method?: string; params?: Record<string, unknown>; error?: string };
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'welcome') return this.set('connected');
      if (msg.type === 'rejected') { this.rejected = true; this.set('error', msg.error || 'Bridge rejected the pairing token'); ws.close(); return; }
      if (msg.id === undefined || !msg.method) return;
      const fn = (this.api as unknown as Record<string, (p: unknown) => Promise<unknown>>)[msg.method];
      this.onActivity(msg.method);
      try {
        if (!fn) throw new Error(`Unknown method ${msg.method}`);
        const result = await fn.call(this.api, msg.params || {});
        ws.send(JSON.stringify({ id: msg.id, result }));
      } catch (e) {
        ws.send(JSON.stringify({ id: msg.id, error: e instanceof Error ? e.message : String(e) }));
      }
    };
    // A rejected token stays rejected: don't retry every few seconds until the user pairs again.
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; if (this.rejected) return; if (this.status !== 'error') this.set('connecting'); this.schedule(); } };
    ws.onerror = () => {};
  }

  private schedule() {
    clearTimeout(this.retry);
    if (settings.get().agentBridge) this.retry = window.setTimeout(() => this.start(), 3000);
  }

  stop() {
    clearTimeout(this.retry);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.set('off');
  }
}
