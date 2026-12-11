// CPU-profile the main thread (and a Chromium trace) during a fast scroll.
//   node bench/browser/profile.mjs ours report-500.pdf
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW ?? '/opt/node-tools/node_modules/playwright/index.js');
const [impl = 'ours', pdf = 'report-500.pdf', speed = '15000'] = process.argv.slice(2);
const server = await startServer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(`http://127.0.0.1:${server.address().port}/?impl=${impl}&pdf=/fixtures/${pdf}`);
await page.waitForTimeout(4000);
await page.mouse.move(640, 480);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await browser.startTracing(page, { path: `/tmp/claude-0/s/561415570617/scratchpad/trace-${impl}.json`, categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'blink'] });
await cdp.send('Profiler.start');
const end = Date.now() + 6000; let last = Date.now();
while (Date.now() < end) { await new Promise((r) => setTimeout(r, 16)); const n = Date.now(); await page.mouse.wheel(0, Math.round(Number(speed) * (n - last) / 1000)); last = n; }
const { profile } = await cdp.send('Profiler.stop');
await browser.stopTracing();
fs.writeFileSync(`/tmp/claude-0/s/561415570617/scratchpad/main-${impl}.cpuprofile`, JSON.stringify(profile));
// self time by function
const self = new Map(); const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = profile.timeDeltas; const counts = new Map();
profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) ?? 0) + (dt[i] ?? 0)));
for (const [id, us] of counts) { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`; self.set(k, (self.get(k) ?? 0) + us); }
const total = [...self.values()].reduce((a, b) => a + b, 0);
console.log('total sampled ms', (total / 1000).toFixed(0));
for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 35)) console.log((us / 1000).toFixed(1).padStart(8), k);
await browser.close(); server.close();
