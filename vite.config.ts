import { defineConfig } from 'vite';
// @ts-ignore plain-JS dev helper
import { texliveDevEndpoint } from './scripts/texlive-dev-endpoint.mjs';

// The GitHub OAuth device-flow endpoints don't send CORS headers, so the dev
// server proxies them. In production, deploy worker/github-oauth-proxy.js (or
// any equivalent) and set its URL in Settings → GitHub.
export default defineConfig({
  // GitHub Pages project sites live under /<repo>/; the deploy workflow sets BASE_PATH.
  base: process.env.BASE_PATH || '/',
  // On-demand TeX Live files at /texlive/<format>/<name> (production: worker/texlive-proxy.js).
  plugins: [texliveDevEndpoint()],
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
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    // The shortcuts panel can open in its own window (shortcuts.html).
    rollupOptions: { input: { main: 'index.html', shortcuts: 'shortcuts.html' } },
  },
  worker: { format: 'es' },
});
