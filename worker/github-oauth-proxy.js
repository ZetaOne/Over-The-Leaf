// Optional: CORS proxy for GitHub's OAuth Device Flow endpoints, for production
// deployments of Over-The-Leaf ("Sign in with GitHub"). It holds no secrets and
// stores nothing; it only forwards two endpoints that lack CORS headers.
// Deploy as a Cloudflare Worker (wrangler deploy) and set its URL in
// Settings → GitHub → OAuth proxy URL. Set ALLOWED_ORIGIN to your app's origin.
const ALLOWED_PATHS = new Set(['/login/device/code', '/login/oauth/access_token']);

export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (request.method !== 'POST' || !ALLOWED_PATHS.has(url.pathname)) {
      return new Response('Not found', { status: 404, headers: cors });
    }
    const upstream = await fetch('https://github.com' + url.pathname, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: await request.text(),
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  },
};
