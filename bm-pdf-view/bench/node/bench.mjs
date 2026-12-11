#!/usr/bin/env node
/**
 * Engine scenarios in Node, through the public engine API, ours vs upstream.
 *
 *   pnpm bench                       # all scenarios, 5 runs each
 *   pnpm bench -- --runs 9 --only render-all,search
 *
 * Both engines run the same PDFium wasm (in this thread, InlineTransport), so
 * this isolates the JS engine layer. Each run builds a fresh engine; runs of
 * the two implementations alternate, so machine load hits both alike. The
 * table reports the median (and min) of the runs.
 *
 * Fixtures: bench/out/fixtures (python3 bench/fixtures/gen.py). Without them
 * the scenarios fall back to a generated document.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const out = join(repo, 'bench/out');

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const RUNS = Number(arg('runs', '5'));
const ONLY = arg('only', '')?.split(',').filter(Boolean) ?? [];
const UPSTREAM_ROOT = process.env.UPSTREAM_ROOT ?? arg('upstream', '');
const IMPLS = (arg('impl', UPSTREAM_ROOT ? 'ours,upstream' : 'ours')).split(',');

const engines = {
  ours: join(repo, 'packages/engine/main/dist/index.js'),
  upstream: UPSTREAM_ROOT ? join(UPSTREAM_ROOT, 'packages/engine/main/dist/index.js') : null,
};

function fixture(name) {
  const file = join(out, 'fixtures', name);
  return existsSync(file) ? new Uint8Array(readFileSync(file)) : null;
}
const report = fixture('report-500.pdf');
const scans = fixture('scans-1000.pdf');
if (!report || !scans) {
  console.error('bench: run `python3 bench/fixtures/gen.py` first (fixtures in bench/out/fixtures)');
  process.exit(1);
}

const W = 640;
const width = (w) => ({ viewport: { kind: 'width', width: w } });

async function open(engine, bytes, id) {
  const doc = await engine.open({ kind: 'bytes', id, bytes: bytes.slice() });
  const { pages } = await doc.pages.list();
  return { doc, pages };
}
async function renderRange(doc, pages, from, to, options) {
  for (let i = from; i < to; i++) await doc.page(pages[i].ref).render.raw(options);
}

/** Each scenario: (create, t) => measured ms. `t(fn)` times one section. */
const scenarios = {
  'engine-init': async ({ create }) => {
    const t0 = performance.now();
    const engine = await create();
    const ms = performance.now() - t0;
    await engine.destroy();
    return ms;
  },
  'open+list (500p text)': async ({ engine }) => {
    const t0 = performance.now();
    const { doc } = await open(engine, report, 'open');
    const ms = performance.now() - t0;
    await doc.close?.();
    return ms;
  },
  'open+list (1000p scans, 274 MB)': async ({ engine }) => {
    const t0 = performance.now();
    const { doc } = await open(engine, scans, 'open-scans');
    const ms = performance.now() - t0;
    await doc.close?.();
    return ms;
  },
  'time-to-first-page (open+render p1 PNG)': async ({ engine }) => {
    const t0 = performance.now();
    const { doc, pages } = await open(engine, report, 'ttfp');
    await doc.page(pages[0].ref).render.image({ format: 'png', ...width(W) });
    return performance.now() - t0;
  },
  'render 100 pages raw @640 (text)': async ({ engine }) => {
    const { doc, pages } = await open(engine, report, 'all');
    const t0 = performance.now();
    await renderRange(doc, pages, 0, 100, width(W));
    return performance.now() - t0;
  },
  'render 50 pages raw @640 (scans)': async ({ engine }) => {
    const { doc, pages } = await open(engine, scans, 'all-scans');
    const t0 = performance.now();
    await renderRange(doc, pages, 0, 50, width(W));
    return performance.now() - t0;
  },
  'render 50 pages PNG @640 (text)': async ({ engine }) => {
    const { doc, pages } = await open(engine, report, 'png');
    const t0 = performance.now();
    for (let i = 0; i < 50; i++)
      await doc.page(pages[i].ref).render.image({ format: 'png', ...width(W) });
    return performance.now() - t0;
  },
  're-render 20 pages after zoom 640->1280': async ({ engine }) => {
    const { doc, pages } = await open(engine, report, 'zoom');
    await renderRange(doc, pages, 0, 20, width(W));
    const t0 = performance.now();
    await renderRange(doc, pages, 0, 20, width(1280));
    return performance.now() - t0;
  },
  'revisit 20 pages (2nd pass, scans)': async ({ engine }) => {
    const { doc, pages } = await open(engine, scans, 'revisit');
    await renderRange(doc, pages, 0, 20, width(W));
    const t0 = performance.now();
    await renderRange(doc, pages, 0, 20, width(W));
    return performance.now() - t0;
  },
  'thumbnails 100 pages (text)': async ({ engine }) => {
    const { doc, pages } = await open(engine, report, 'thumbs');
    const t0 = performance.now();
    for (let i = 0; i < 100; i++)
      await doc.page(pages[i].ref).render.image({ format: 'png', viewport: { kind: 'thumbnail' } });
    return performance.now() - t0;
  },
  'search "stress" all 500 pages': async ({ engine }) => {
    const { doc } = await open(engine, report, 'search');
    const t0 = performance.now();
    let cursor;
    let matches = 0;
    do {
      const slice = await doc.search.query({ text: 'stress', ...(cursor ? { cursor } : {}) });
      matches += slice.matches.length;
      cursor = slice.nextCursor;
    } while (cursor);
    const ms = performance.now() - t0;
    if (matches === 0) throw new Error('search found nothing');
    return ms;
  },
};

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const mods = {};
for (const impl of IMPLS) {
  if (!engines[impl]) throw new Error(`no engine for ${impl} (set UPSTREAM_ROOT)`);
  mods[impl] = await import(pathToFileURL(engines[impl]).href);
}
const createOf = (impl) => () => mods[impl].createLocalEngine({ runtime: { prefer: 'wasm' } });

const results = {};
const names = Object.keys(scenarios).filter((n) => !ONLY.length || ONLY.some((o) => n.includes(o)));
for (const name of names) {
  results[name] = Object.fromEntries(IMPLS.map((impl) => [impl, []]));
  for (let run = 0; run < RUNS; run++) {
    // Alternate which implementation goes first.
    const order = run % 2 ? [...IMPLS].reverse() : IMPLS;
    for (const impl of order) {
      const create = createOf(impl);
      const engine = name === 'engine-init' ? null : await create();
      try {
        const ms = await scenarios[name]({ create, engine });
        results[name][impl].push(ms);
      } finally {
        await engine?.destroy();
      }
    }
  }
  const row = IMPLS.map((impl) => `${impl} ${median(results[name][impl]).toFixed(1)} ms`).join('  ');
  console.error(`${name}: ${row}`);
}

const header = ['scenario', ...IMPLS.map((i) => `${i} median (min) ms`)];
if (IMPLS.includes('upstream') && IMPLS.includes('ours')) header.push('speedup');
const lines = [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`];
for (const name of names) {
  const cells = IMPLS.map((impl) => {
    const xs = results[name][impl];
    return `${median(xs).toFixed(1)} (${Math.min(...xs).toFixed(1)})`;
  });
  if (header.at(-1) === 'speedup') {
    cells.push(`${(median(results[name].upstream) / median(results[name].ours)).toFixed(2)}x`);
  }
  lines.push(`| ${name} | ${cells.join(' | ')} |`);
}
console.log(`\nNode engine bench, ${RUNS} runs each, median (min)\n`);
console.log(lines.join('\n'));
mkdirSync(out, { recursive: true });
const file = join(out, `node-bench-${Date.now()}.json`);
writeFileSync(file, JSON.stringify({ runs: RUNS, results }, null, 2));
console.log(`\n${file}`);
process.exit(0);
