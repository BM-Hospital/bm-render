#!/usr/bin/env node
// Browser smoke test: builds examples/viewer-react (the drop-in `bm-pdf-view` <PDFViewer>),
// serves it with `vite preview`, opens it in headless Chromium, loads a fixture PDF and waits
// for page 1 to be painted with non-blank pixels. Fails on any console error or page error.
// Run with `pnpm smoke` (after `pnpm build`; library dists must exist).
//
// Env:
//   SMOKE_PDF         PDF to load (default: packages/engine/main/test/fixtures/demo/sample.pdf)
//   SMOKE_SCREENSHOT  where to save the screenshot (default: <os tmpdir>/bm-pdf-view-smoke.png)
//   SMOKE_PORT        preview port (default 4240)
//   SMOKE_SKIP_BUILD  =1 to reuse the existing examples/viewer-react/dist
//   SMOKE_TIMEOUT     ms to wait for page 1 (default 60000)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const exampleDir = join(root, 'examples/viewer-react');
const pdfPath = resolve(
  process.env.SMOKE_PDF ?? join(root, 'packages/engine/main/test/fixtures/demo/sample.pdf'),
);
const screenshot = resolve(process.env.SMOKE_SCREENSHOT ?? join(tmpdir(), 'bm-pdf-view-smoke.png'));
const port = Number(process.env.SMOKE_PORT ?? 4240);
const timeout = Number(process.env.SMOKE_TIMEOUT ?? 60_000);
const origin = `http://127.0.0.1:${port}`;
const t0 = performance.now();
const elapsed = () => `${((performance.now() - t0) / 1000).toFixed(1)}s`;
const log = (msg) => console.log(`[smoke ${elapsed()}] ${msg}`);

function loadPlaywright() {
  const candidates = [import.meta.url, join(root, 'packages/viewer/react/package.json')];
  for (const from of candidates) {
    for (const name of ['playwright', 'playwright-core']) {
      try {
        return createRequire(from)(name);
      } catch {}
    }
  }
  throw new Error('playwright not found (expected a preinstalled `playwright` package)');
}

if (!existsSync(pdfPath)) {
  throw new Error(`fixture missing: ${pdfPath} (run \`pnpm fixtures\`)`);
}
for (const dist of ['packages/engine/main/dist', 'packages/viewer/main/dist']) {
  if (!existsSync(join(root, dist))) throw new Error(`${dist} missing: run \`pnpm build\` first`);
}

const vite = join(exampleDir, 'node_modules/.bin/vite');
if (process.env.SMOKE_SKIP_BUILD !== '1') {
  log('vite build examples/viewer-react');
  const built = spawnSync(vite, ['build', '--logLevel', 'error'], { cwd: exampleDir, stdio: 'inherit' });
  if (built.status !== 0) throw new Error(`vite build failed (exit ${built.status})`);
}

log(`vite preview on ${origin}`);
const server = spawn(vite, ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: exampleDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', (d) => (serverOutput += d));
server.stderr.on('data', (d) => (serverOutput += d));

let browser;
let exitCode = 1;
try {
  await waitForServer();
  const { chromium } = loadPlaywright();
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.stack ?? err.message}`));
  page.on('requestfailed', (req) =>
    errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`),
  );

  // The fixture lives outside the app: serve it at a fixed URL from the test.
  const fixtureUrl = '/__smoke__/fixture.pdf';
  const bytes = readFileSync(pdfPath);
  await page.route(`**${fixtureUrl}`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/pdf', body: bytes }),
  );

  log(`open ${origin}/?pdf=${fixtureUrl} (${pdfPath})`);
  await page.goto(`${origin}/?pdf=${encodeURIComponent(fixtureUrl)}`);

  const deadline = Date.now() + timeout;
  let result = null;
  while (Date.now() < deadline) {
    result = await page.evaluate(probeFirstPage);
    if (result.ok) break;
    if (errors.length > 0) break;
    await page.waitForTimeout(250);
  }
  log(`page 1 probe: ${JSON.stringify(result)}`);
  await page.screenshot({ path: screenshot });
  log(`screenshot: ${screenshot}`);

  if (errors.length > 0) {
    console.error(`[smoke] FAIL: ${errors.length} browser error(s):\n  ${errors.join('\n  ')}`);
  } else if (!result?.ok) {
    console.error(`[smoke] FAIL: page 1 was not painted within ${timeout} ms`);
  } else {
    log('PASS');
    exitCode = 0;
  }
} catch (err) {
  console.error('[smoke] FAIL:', err);
  if (serverOutput) console.error(`--- vite preview output ---\n${serverOutput}`);
} finally {
  await browser?.close();
  server.kill();
}
process.exit(exitCode);

async function waitForServer() {
  const until = Date.now() + 30_000;
  while (Date.now() < until) {
    if (server.exitCode !== null) throw new Error(`vite preview exited (${server.exitCode})`);
    try {
      if ((await fetch(origin)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('vite preview did not start within 30 s');
}

/**
 * Runs in the page. Finds the rendered page images (open shadow roots included), takes the
 * largest painted one (page 1 at the top of the stage) and samples its pixels: a rendered PDF
 * page has a meaningful share of non-white pixels.
 */
function probeFirstPage() {
  const found = [];
  const walk = (node) => {
    for (const el of node.querySelectorAll('img, canvas')) found.push(el);
    for (const el of node.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  const painted = found
    .map((el) => {
      const rect = el.getBoundingClientRect();
      const ready = el instanceof HTMLImageElement ? el.complete && el.naturalWidth > 0 : el.width > 0;
      return { el, rect, ready };
    })
    .filter((x) => x.ready && x.rect.width >= 200 && x.rect.height >= 200 && x.rect.top < innerHeight)
    .sort((a, b) => a.rect.top - b.rect.top || b.rect.width * b.rect.height - a.rect.width * a.rect.height);
  if (painted.length === 0) return { ok: false, candidates: found.length, reason: 'no painted page yet' };
  const { el, rect } = painted[0];
  const w = el instanceof HTMLImageElement ? el.naturalWidth : el.width;
  const h = el instanceof HTMLImageElement ? el.naturalHeight : el.height;
  const sample = document.createElement('canvas');
  sample.width = Math.min(w, 400);
  sample.height = Math.round((sample.width / w) * h);
  const ctx = sample.getContext('2d');
  ctx.drawImage(el, 0, 0, sample.width, sample.height);
  const data = ctx.getImageData(0, 0, sample.width, sample.height).data;
  let ink = 0;
  let opaque = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    opaque++;
    if (data[i] < 200 || data[i + 1] < 200 || data[i + 2] < 200) ink++;
  }
  const pixels = data.length / 4;
  const inkRatio = ink / pixels;
  return {
    ok: opaque / pixels > 0.9 && inkRatio > 0.005,
    tag: el.tagName.toLowerCase(),
    natural: `${w}x${h}`,
    box: `${Math.round(rect.width)}x${Math.round(rect.height)}@${Math.round(rect.left)},${Math.round(rect.top)}`,
    opaqueRatio: +(opaque / pixels).toFixed(3),
    inkRatio: +inkRatio.toFixed(4),
  };
}
