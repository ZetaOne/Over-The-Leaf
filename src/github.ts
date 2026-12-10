// GitHub integration, done entirely from the browser with the user's own token.
// - Sign-in: OAuth Device Flow (needs a GitHub OAuth App client id + a tiny CORS
//   proxy for the two github.com/login endpoints), or a fine-grained Personal Access Token.
// - Sync: import a repo into a local project; push the project as a single commit;
//   pull remote changes. Uses the Git Data REST API (api.github.com supports CORS).
import { settings, isTextPath, type FileContent } from './store';

const API = 'https://api.github.com';

export interface GhUser { login: string; name: string | null; avatar_url: string }
export interface GhRepo { full_name: string; name: string; owner: { login: string }; private: boolean; default_branch: string; description: string | null; updated_at: string }

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = settings.get().githubToken;
  // Public repositories can be read without signing in (GitHub allows 60 requests/hour).
  if (!token && init.method && init.method !== 'GET') throw new Error('Not signed in to GitHub');
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).message || msg; } catch { /* ignore */ }
    if (res.status === 403 && !token && /rate limit/i.test(msg)) msg += ' — sign in with GitHub to raise the limit';
    const err = new Error(`GitHub ${res.status}: ${msg}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

/** Raw bytes of one file in a repository (works for private repos with the signed-in token). */
export async function fetchRawFile(owner: string, repo: string, path: string, ref?: string): Promise<Uint8Array> {
  const token = settings.get().githubToken;
  const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}${q}`, {
    headers: { Accept: 'application/vnd.github.raw', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).message || ''; } catch { /* not JSON */ }
    const hint = res.status === 429 || /rate limit/i.test(msg) ? ' GitHub rate limit reached; sign in or wait a few minutes.'
      : [401, 403, 404].includes(res.status)
        ? (token ? ` Your GitHub token can't read ${owner}/${repo}: give it access to this repository with “Contents: Read” (fine-grained token) or the “repo” scope (classic token), then sign in again.`
          : ' Private repositories need GitHub sign-in (top right → Sign in).')
        : '';
    throw Object.assign(new Error(`GitHub ${res.status} for ${path}${msg ? ` (${msg})` : ''}.${hint}`), { status: res.status });
  }
  return new Uint8Array(await res.arrayBuffer());
}

export const isSignedIn = () => !!settings.get().githubToken;

export async function signInWithToken(token: string): Promise<GhUser> {
  settings.set({ githubToken: token.trim() });
  try {
    const u = await gh<GhUser>('/user');
    settings.set({ githubUser: u.login });
    return u;
  } catch (e) {
    settings.set({ githubToken: '', githubUser: '' });
    throw e;
  }
}

export function signOut() { settings.set({ githubToken: '', githubUser: '' }); }

export const getUser = () => gh<GhUser>('/user');

/** OAuth device flow. Calls onCode with the code the user must enter at github.com/login/device. */
export async function deviceFlowSignIn(onCode: (code: string, url: string) => void, signal?: AbortSignal): Promise<GhUser> {
  const { githubClientId: clientId, githubOAuthProxy: proxy } = settings.get();
  if (!clientId) throw new Error('No GitHub OAuth client id configured (Settings → GitHub). You can use a Personal Access Token instead.');
  const post = async (path: string, body: Record<string, string>) => {
    const r = await fetch(proxy.replace(/\/$/, '') + path, {
      method: 'POST', signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`OAuth proxy error ${r.status}`);
    return r.json();
  };
  const dc = await post('/login/device/code', { client_id: clientId, scope: 'repo read:user' });
  if (dc.error) throw new Error(dc.error_description || dc.error);
  onCode(dc.user_code, dc.verification_uri);
  let interval = (dc.interval || 5) * 1000;
  const deadline = Date.now() + dc.expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, interval));
    if (signal?.aborted) throw new Error('Cancelled');
    const tk = await post('/login/oauth/access_token', {
      client_id: clientId, device_code: dc.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
    if (tk.access_token) return signInWithToken(tk.access_token);
    if (tk.error === 'slow_down') interval += 5000;
    else if (tk.error && tk.error !== 'authorization_pending') throw new Error(tk.error_description || tk.error);
  }
  throw new Error('Device code expired');
}

export async function listRepos(): Promise<GhRepo[]> {
  const out: GhRepo[] = [];
  for (let page = 1; page <= 5; page++) {
    const batch = await gh<GhRepo[]>(`/user/repos?per_page=100&sort=updated&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

export async function createRepo(name: string, isPrivate: boolean, description = 'LaTeX project (Over-The-Leaf)'): Promise<GhRepo> {
  return gh<GhRepo>('/user/repos', { method: 'POST', body: JSON.stringify({ name, private: isPrivate, description, auto_init: true }) });
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\n/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Git blob SHA-1, to skip uploading unchanged files. */
async function gitBlobSha(content: FileContent): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const buf = new Uint8Array(header.length + bytes.byteLength);
  buf.set(header);
  buf.set(bytes, header.length);
  const h = await crypto.subtle.digest('SHA-1', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface TreeEntry { path: string; mode: string; type: 'blob' | 'tree' | 'commit'; sha: string; size?: number }

export async function fetchRepoFiles(owner: string, repo: string, branch: string, onProgress?: (done: number, total: number, bytes: number) => void) {
  const signedIn = !!settings.get().githubToken;
  let treeSha: string, commitSha: string;
  if (signedIn) {
    const ref = await gh<{ object: { sha: string } }>(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    commitSha = ref.object.sha;
    treeSha = (await gh<{ tree: { sha: string } }>(`/repos/${owner}/${repo}/git/commits/${commitSha}`)).tree.sha;
  } else {
    // Anonymous: one API call for the listing; contents come from raw.githubusercontent.com (CORS, no API quota).
    commitSha = branch || 'HEAD';
    treeSha = commitSha;
  }
  const tree = await gh<{ tree: TreeEntry[]; truncated: boolean }>(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`);
  const blobs = tree.tree.filter((e) => e.type === 'blob' && (e.size ?? 0) < 50 * 1024 * 1024);
  const total = blobs.length;
  const files: Record<string, FileContent> = {};
  let done = 0, bytesDone = 0;
  onProgress?.(0, total, 0);
  const worker = async () => {
    while (blobs.length) {
      const e = blobs.shift()!;
      let bytes: Uint8Array;
      if (signedIn) {
        const blob = await gh<{ content: string; encoding: string }>(`/repos/${owner}/${repo}/git/blobs/${e.sha}`);
        bytes = b64ToBytes(blob.content);
      } else {
        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(commitSha)}/${e.path.split('/').map(encodeURIComponent).join('/')}`;
        const r = await fetch(url);
        if (!r.ok) throw new Error(`Download failed for ${e.path} (${r.status})`);
        bytes = new Uint8Array(await r.arrayBuffer());
      }
      files[e.path] = isTextPath(e.path) ? new TextDecoder().decode(bytes) : bytes;
      bytesDone += bytes.length;
      onProgress?.(++done, total, bytesDone);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { files, sha: signedIn ? commitSha : '' };
}

/**
 * Commit the project to `branch`. The new tree is built on the remote one, so files the project never had
 * (too large to import, submodules, …) stay; a remote file is deleted only if it was in `known` (the repo's
 * files at the last pull/push) and has been removed here since.
 */
export async function pushFiles(owner: string, repo: string, branch: string, files: Record<string, FileContent>, message: string, onProgress?: (msg: string, done?: number, total?: number) => void, known?: string[]): Promise<string> {
  let parentSha: string | null = null;
  let baseTree: string | null = null;
  let remoteTree = new Map<string, string>();
  const remoteMode = new Map<string, string>();
  try {
    const ref = await gh<{ object: { sha: string } }>(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    parentSha = ref.object.sha;
    const commit = await gh<{ tree: { sha: string } }>(`/repos/${owner}/${repo}/git/commits/${parentSha}`);
    baseTree = commit.tree.sha;
    const tree = await gh<{ tree: TreeEntry[] }>(`/repos/${owner}/${repo}/git/trees/${commit.tree.sha}?recursive=1`);
    remoteTree = new Map(tree.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));
    for (const e of tree.tree) remoteMode.set(e.path, e.mode);
  } catch (e) {
    if ((e as { status?: number }).status === 409) {
      // Empty repository: create an initial commit via the contents API.
      await gh(`/repos/${owner}/${repo}/contents/.gitkeep`, { method: 'PUT', body: JSON.stringify({ message: 'Initialize', content: '', branch }) });
      return pushFiles(owner, repo, branch, files, message, onProgress);
    }
    if ((e as { status?: number }).status !== 404) throw e;
  }
  const entries: { path: string; mode: string; type: 'blob'; sha: string | null }[] = [];
  const paths = Object.keys(files).filter((p) => !p.startsWith('.git/'));
  let i = 0, checked = 0;
  for (const path of paths) {
    const content = files[path];
    const sha = await gitBlobSha(content);
    checked++;
    if (remoteTree.get(path) !== sha) {
      onProgress?.(`Uploading ${path} (${++i} changed)`, checked, paths.length);
      const body = typeof content === 'string'
        ? { content, encoding: 'utf-8' }
        : { content: bytesToB64(content), encoding: 'base64' };
      await gh(`/repos/${owner}/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify(body) });
      entries.push({ path, mode: remoteMode.get(path) === '100755' ? '100755' : '100644', type: 'blob', sha });
    }
  }
  const here = new Set(paths);
  for (const p of known || []) if (!here.has(p) && remoteTree.has(p)) entries.push({ path: p, mode: remoteMode.get(p) || '100644', type: 'blob', sha: null });
  if (parentSha && !entries.length) return parentSha; // nothing changed
  onProgress?.('Creating commit…');
  const tree = await gh<{ sha: string }>(`/repos/${owner}/${repo}/git/trees`, { method: 'POST', body: JSON.stringify(baseTree ? { base_tree: baseTree, tree: entries } : { tree: entries }) });
  const commit = await gh<{ sha: string }>(`/repos/${owner}/${repo}/git/commits`, {
    method: 'POST', body: JSON.stringify({ message, tree: tree.sha, parents: parentSha ? [parentSha] : [] }),
  });
  if (parentSha) {
    await gh(`/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  } else {
    await gh(`/repos/${owner}/${repo}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) });
  }
  return commit.sha;
}

export async function getRepo(owner: string, repo: string) {
  return gh<GhRepo & { license: { spdx_id: string } | null }>(`/repos/${owner}/${repo}`);
}

/** Accepts owner/repo, https://github.com/owner/repo[/tree/branch]. */
export function parseRepoUrl(input: string): { owner: string; repo: string; branch?: string } | null {
  const m = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^/?#]+))?\/?$/.exec(input.trim());
  return m ? { owner: m[1], repo: m[2], branch: m[3] } : null;
}

export async function remoteHead(owner: string, repo: string, branch: string): Promise<string> {
  const ref = await gh<{ object: { sha: string } }>(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  return ref.object.sha;
}

export async function listCommits(owner: string, repo: string, branch: string) {
  return gh<{ sha: string; commit: { message: string; author: { name: string; date: string } } }[]>(
    `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=30`);
}
