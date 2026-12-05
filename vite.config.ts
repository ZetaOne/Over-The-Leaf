import { defineConfig } from 'vite';

// The GitHub OAuth device-flow endpoints don't send CORS headers, so the dev
// server proxies them. In production, deploy worker/github-oauth-proxy.js (or
// any equivalent) and set its URL in Settings → GitHub.
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/github-oauth': {
        target: 'https://github.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/github-oauth/, ''),
      },
    },
  },
  optimizeDeps: { exclude: ['texlyre-busytex'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' },
});
