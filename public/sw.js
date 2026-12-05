// Service worker: serves TeX Live data files that were split into <100 MB parts
// (scripts/prepare-pages.mjs) as single files, streaming the parts in order.
// Requests for anything else pass through untouched.
const scopeUrl = new URL(self.registration.scope);
const CHUNKS_URL = new URL('core/busytex/chunks.json', scopeUrl).href;
let manifestPromise = null;

function manifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(CHUNKS_URL).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  }
  return manifestPromise;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== scopeUrl.origin || !url.pathname.includes('/core/busytex/') || event.request.method !== 'GET') return;
  const name = url.pathname.split('/').pop();
  event.respondWith((async () => {
    const m = await manifest();
    const entry = m[name];
    if (!entry) return fetch(event.request);
    const base = url.href.split('?')[0];
    let i = 0;
    const stream = new ReadableStream({
      async pull(controller) {
        if (i >= entry.parts) { controller.close(); return; }
        const res = await fetch(`${base}.part${i++}`);
        if (!res.ok) { controller.error(new Error(`Missing part ${i - 1} of ${name}`)); return; }
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
      },
    });
    return new Response(stream, {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(entry.size) },
    });
  })());
});
