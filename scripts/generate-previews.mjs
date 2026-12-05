#!/usr/bin/env node
// Renders a thumbnail of page 1 of every built-in template into
// public/template-previews/<slug>.png, by compiling each template in a headless
// browser through the app's own engine (so previews show real output).
//
//   npm run dev                       # in another terminal (default http://localhost:5173)
//   npm run previews [-- <url>] [-- <name filter | cat:<category>>]
//
// Needs Chrome/Chromium; set CHROME=/path/to/chrome if it is not /usr/bin/google-chrome.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const url = process.argv[2] || 'http://localhost:5173/';
const filter = process.argv[3] || '';
const out = new URL('../public/template-previews/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await page.goto(url);
await page.waitForSelector('.dash-hero');
const all = await page.evaluate(async () => Object.entries((await import('/src/templates.ts')).TEMPLATES).map(([n, t]) => [n, t.category]));
// filter: a name substring, or "cat:<category>" for a whole category
const names = all.filter(([n, c]) => (filter.startsWith('cat:') ? c === filter.slice(4) : n.includes(filter))).map(([n]) => n);
for (const name of names) {
  const res = await page.evaluate(async (name) => {
    const { templateSlug } = await import('/src/templates.ts');
    const { firstPagePng } = await import('/src/pdfview.ts');
    const a = window.overTheLeaf;
    const proj = await a.createProject({ name: `preview ${name}`, template: name });
    await a.openProject({ projectId: proj.id });
    const c = await a.compile({});
    if (!c.success) return { name, error: c.errors.map((e) => e.message).join('; ') };
    const { base64 } = await a.getPdf();
    const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
    const png = (await firstPagePng(bytes, 400)).split(',')[1];
    await (await import('/src/store.ts')).deleteProject(proj.id);
    return { name, slug: templateSlug(name), png };
  }, name);
  if (res.error) { console.log(`✗ ${name}: ${res.error}`); continue; }
  writeFileSync(`${out}${res.slug}.png`, Buffer.from(res.png, 'base64'));
  console.log(`✓ ${name} → template-previews/${res.slug}.png`);
}
await browser.close();
