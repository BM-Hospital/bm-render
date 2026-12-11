// Browser stress benchmark: the real viewer (snippet build: <embedpdf-viewer>, React-on-Preact
// chrome, the engine in its Web Worker) in headless Chromium, driven by real wheel input.
//
//   node bench/browser/stress.mjs [--impl ours|upstream|both] [--pdf scans-1000.pdf] [--runs 1]
//
// Per run it records, in the page: rAF frame times, long tasks, a 10 Hz sample of which visible
// pages are still blank, and from Node the RSS of every Chromium process plus the page's JS heap.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import { startServer } from './server.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PW ??
    (() => {
      try {
        return require.resolve('playwright');
      } catch {
        return '/opt/node-tools/node_modules/playwright/index.js';
      }
    })(),
);

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') ? 'true' : (all[i + 1] ?? 'true')]);
    return acc;
  }, []),
);
const impls = (args.impl ?? 'both') === 'both' ? ['upstream', 'ours'] : [args.impl];
const pdfs = (args.pdf ?? 'scans-1000.pdf,report-500.pdf,mixed.pdf').split(',');
const runs = Number(args.runs ?? 1);
const scrollSecs = Number(args.secs ?? 12);
const outFile =
  args.out ?? path.join(here, `../out/stress-${impls.join('+')}-${pdfs.join('+')}-${Date.now()}.json`);

// ---------------------------------------------------------------- in-page instrumentation
const INSTRUMENT = () => {
  const P = (window.__perf = { frames: [], longtasks: [], blank: [], firstPage: null, marks: {} });
  const tick = (t) => {
    P.frames.push(t);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) P.longtasks.push([e.startTime, e.duration]);
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  // A page box is the element painted with the page background; it is blank while its base
  // picture (<img>) has not decoded. Sampled every frame: which visible pages are blank, and per
  // page box how long after it became visible its picture first showed.
  P.pageLatency = []; // [tVisible, msToPaint, censored(0/1)]
  const seen = new Map();
  const isPainted = (box) => {
    for (const img of box.querySelectorAll('img')) {
      if (img.getAttribute('src') && img.complete && img.naturalWidth > 0) return true;
    }
    for (const c of box.querySelectorAll('canvas')) {
      if (c.width > 0 && c.dataset.painted !== 'false') return true;
    }
    return false;
  };
  const sample = () => {
    const root = document.querySelector('embedpdf-viewer')?.shadowRoot;
    if (!root) return;
    const boxes = root.querySelectorAll('div[style*="--epdf-page-background"]');
    if (!boxes.length) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const t = performance.now();
    let visible = 0;
    let blank = 0;
    const now = new Set();
    for (const box of boxes) {
      const r = box.getBoundingClientRect();
      if (r.bottom <= 60 || r.top >= vh || r.right <= 0 || r.left >= vw || r.width < 4) continue;
      visible++;
      now.add(box);
      const painted = isPainted(box);
      if (!painted) blank++;
      let rec = seen.get(box);
      if (!rec) seen.set(box, (rec = { t, done: false }));
      if (painted && !rec.done) {
        rec.done = true;
        P.pageLatency.push([rec.t, t - rec.t, 0]);
      }
    }
    for (const [box, rec] of seen) {
      if (now.has(box)) continue;
      if (!rec.done) P.pageLatency.push([rec.t, t - rec.t, 1]); // left the view still blank
      seen.delete(box);
    }
    P.blank.push([t, visible, blank]);
    if (P.firstPage === null && visible > 0 && blank < visible) P.firstPage = t;
  };
  const loop = () => {
    try {
      sample();
    } catch {}
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};

// ---------------------------------------------------------------- process memory
function descendants(pid) {
  const all = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d));
  const parent = new Map();
  for (const d of all) {
    try {
      const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
      parent.set(Number(d), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch {}
  }
  const out = new Set([pid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [c, p] of parent) if (out.has(p) && !out.has(c)) (out.add(c), (grew = true));
  }
  return [...out];
}
function rssMB(pid) {
  let kb = 0;
  for (const p of descendants(pid)) {
    try {
      const m = /VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${p}/status`, 'utf8'));
      if (m) kb += Number(m[1]);
    } catch {}
  }
  return kb / 1024;
}
/** The machine is shared with builds: give the browser's processes priority (both impls alike). */
function renice(pid) {
  if (process.env.BENCH_NO_RENICE) return;
  try {
    // Nice is per thread on Linux: every task of every process (the engine's worker included).
    const tids = descendants(pid).flatMap((p) => {
      try {
        return fs.readdirSync(`/proc/${p}/task`);
      } catch {
        return [];
      }
    });
    execFileSync('renice', ['-n', '-10', '-p', ...tids], { stdio: 'ignore' });
  } catch {}
}
function browserPid(browser) {
  // Playwright does not expose the pid for launch(); find the newest chrome child of this node.
  const kids = descendants(process.pid).filter((p) => p !== process.pid);
  return kids.length ? Math.min(...kids) : process.pid;
}

// ---------------------------------------------------------------- stats
const pct = (xs, p) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
function frameStats(frames, t0, t1) {
  const f = frames.filter((t) => t >= t0 && t <= t1);
  const d = [];
  for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]);
  const span = f.length > 1 ? f[f.length - 1] - f[0] : 0;
  return {
    fps: span ? ((f.length - 1) * 1000) / span : 0,
    p50: pct(d, 50),
    p95: pct(d, 95),
    p99: pct(d, 99),
    maxFrame: d.length ? Math.max(...d) : NaN,
    over16: d.length ? (100 * d.filter((x) => x > 17.5).length) / d.length : NaN,
  };
}
function blankStats(samples, t0, t1) {
  const s = samples.filter(([t]) => t >= t0 && t <= t1);
  let visible = 0;
  let blank = 0;
  let anyBlank = 0;
  for (const [, v, b] of s) {
    visible += v;
    blank += b;
    if (b > 0) anyBlank++;
  }
  // Longest stretch of consecutive samples with a blank visible page.
  let run = 0;
  let longest = 0;
  let prevT = null;
  for (const [t, , b] of s) {
    if (b > 0) {
      run += prevT === null ? 0 : t - prevT;
      longest = Math.max(longest, run);
    } else run = 0;
    prevT = t;
  }
  return {
    blankPct: visible ? (100 * blank) / visible : 0, // share of visible page-samples that were blank
    anyBlankPct: s.length ? (100 * anyBlank) / s.length : 0,
    longestBlankMs: longest,
  };
}
function latencyStats(lat, t0, t1) {
  const l = lat.filter(([t]) => t >= t0 && t <= t1);
  const ms = l.map(([, d]) => d);
  return {
    pagesSeen: l.length,
    neverPaintedPct: l.length ? (100 * l.filter(([, , c]) => c).length) / l.length : 0,
    paintP50: pct(ms, 50),
    paintP95: pct(ms, 95),
  };
}
function longTaskStats(tasks, t0, t1) {
  const l = tasks.filter(([t]) => t >= t0 && t <= t1).map(([, d]) => d);
  return { longTasks: l.length, longestTask: l.length ? Math.max(...l) : 0, longTaskMs: l.reduce((a, b) => a + b, 0) };
}

// ---------------------------------------------------------------- driving
async function scroll(page, pxPerSec, secs) {
  const end = Date.now() + secs * 1000;
  let last = Date.now();
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 16));
    const now = Date.now();
    const dy = Math.round((pxPerSec * (now - last)) / 1000);
    last = now;
    await page.mouse.wheel(0, dy);
  }
}
async function zoomSteps(page, steps, dir) {
  await page.keyboard.down('Control');
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < 6; k++) {
      await page.mouse.wheel(0, dir * 40);
      await new Promise((r) => setTimeout(r, 16));
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  await page.keyboard.up('Control');
}
const now = (page) => page.evaluate(() => performance.now());

async function runOnce(server, impl, pdf) {
  const browser = await chromium.launch({
    args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', '--disable-renderer-backgrounding'],
  });
  const pid = browserPid(browser);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(INSTRUMENT);
  const mem = [];
  const memTimer = setInterval(async () => {
    try {
      const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
      mem.push({ t: Date.now(), rss: rssMB(pid), heap: heap / 1048576 });
      if (mem.length % 6 === 1) renice(pid);
    } catch {}
  }, 500);
  const url = `http://127.0.0.1:${server.address().port}/?impl=${impl}&pdf=/fixtures/${pdf}`;
  const navStart = Date.now();
  renice(pid);
  await page.goto(url);
  renice(pid);
  await page.waitForFunction(() => window.__perf?.firstPage != null, null, { timeout: 120000, polling: 50 });
  const ttfp = await page.evaluate(() => window.__perf.firstPage);
  renice(pid);
  await page.waitForTimeout(1500);
  await page.mouse.move(640, 480);
  const phases = {};
  const phase = async (name, fn) => {
    const a = await now(page);
    const memA = mem.length;
    await fn();
    const b = await now(page);
    phases[name] = { t0: a, t1: b, memFrom: memA, memTo: mem.length };
  };
  await phase('scrollMedium', () => scroll(page, 3000, scrollSecs));
  await phase('settle1', () => page.waitForTimeout(1500));
  await phase('scrollFast', () => scroll(page, 15000, scrollSecs));
  if (args.quick) {
    clearInterval(memTimer);
  } else {
  await phase('settle2', () => page.waitForTimeout(1500));
  await phase('zoomIn', () => zoomSteps(page, 5, -1));
  await phase('settle3', () => page.waitForTimeout(1500));
  await phase('scrollZoomed', () => scroll(page, 4000, scrollSecs / 2));
  await phase('zoomOut', () => zoomSteps(page, 5, 1));
  await phase('scrollBack', () => scroll(page, -15000, scrollSecs));
  await phase('settle4', () => page.waitForTimeout(2000));
  clearInterval(memTimer);
  }
  // Retained memory: force a GC (--expose-gc) and sample once more.
  let afterGC = null;
  try {
    await page.evaluate(() => globalThis.gc?.());
    await page.waitForTimeout(500);
    afterGC = {
      rss: rssMB(pid),
      heap: (await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)) / 1048576,
    };
  } catch {}
  const perf = await page.evaluate(() => window.__perf);
  await browser.close();

  const result = { impl, pdf, ttfp, errors: errors.slice(0, 5), phases: {} };
  for (const [name, { t0, t1, memFrom, memTo }] of Object.entries(phases)) {
    const m = mem.slice(memFrom, memTo);
    result.phases[name] = {
      ...frameStats(perf.frames, t0, t1),
      ...blankStats(perf.blank, t0, t1),
      ...longTaskStats(perf.longtasks, t0, t1),
      ...latencyStats(perf.pageLatency, t0, t1),
      rssMaxMB: m.length ? Math.max(...m.map((x) => x.rss)) : NaN,
      heapMaxMB: m.length ? Math.max(...m.map((x) => x.heap)) : NaN,
    };
  }
  result.memory = {
    rssPeakMB: Math.max(...mem.map((x) => x.rss)),
    rssEndMB: mem.at(-1)?.rss,
    heapPeakMB: Math.max(...mem.map((x) => x.heap)),
    heapEndMB: mem.at(-1)?.heap,
    rssAfterGcMB: afterGC?.rss,
    heapAfterGcMB: afterGC?.heap,
    series: mem.filter((_, i) => i % 4 === 0).map((x) => [Math.round((x.t - navStart) / 100) / 10, Math.round(x.rss), Math.round(x.heap)]),
  };
  return result;
}

const fmt = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const server = await startServer();
const results = [];
try {
  for (const pdf of pdfs) {
    for (let r = 0; r < runs; r++) {
      for (const impl of impls) {
        process.stderr.write(`${pdf} ${impl} run ${r + 1}/${runs} ... `);
        const res = await runOnce(server, impl, pdf);
        results.push(res);
        const s = res.phases;
        process.stderr.write(
          `ttfp ${fmt(res.ttfp, 0)}ms | fast: ${fmt(s.scrollFast.fps)}fps p95 ${fmt(s.scrollFast.p95)} blank ${fmt(s.scrollFast.blankPct)}% paint p50/p95 ${fmt(s.scrollFast.paintP50, 0)}/${fmt(s.scrollFast.paintP95, 0)}ms never ${fmt(s.scrollFast.neverPaintedPct, 0)}% | med: ${fmt(s.scrollMedium.fps)}fps blank ${fmt(s.scrollMedium.blankPct)}% | rss peak ${fmt(res.memory.rssPeakMB, 0)}MB, after GC ${fmt(res.memory.rssAfterGcMB, 0)}MB heap ${fmt(res.memory.heapAfterGcMB, 0)}MB\n`,
        );
      }
    }
  }
} finally {
  server.close();
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(results, null, 1));

// Summary table: median over runs per (pdf, impl, phase).
const med = (xs) => pct(xs.filter(Number.isFinite), 50);
const keys = ['fps', 'p95', 'p99', 'over16', 'longestTask', 'blankPct', 'neverPaintedPct', 'paintP50', 'paintP95', 'rssMaxMB', 'heapMaxMB'];
console.log(`\n| pdf | impl | phase | ${keys.join(' | ')} |`);
console.log(`|${'---|'.repeat(keys.length + 3)}`);
for (const pdf of pdfs) {
  for (const impl of impls) {
    const rs = results.filter((r) => r.pdf === pdf && r.impl === impl);
    console.log(`| ${pdf} | ${impl} | TTFP ms | ${fmt(med(rs.map((r) => r.ttfp)), 0)} |`);
    for (const ph of ['scrollMedium', 'scrollFast', 'zoomIn', 'scrollZoomed', 'zoomOut', 'scrollBack']) {
      if (!rs[0]?.phases[ph]) continue;
      console.log(`| ${pdf} | ${impl} | ${ph} | ${keys.map((k) => fmt(med(rs.map((r) => r.phases[ph][k])))).join(' | ')} |`);
    }
  }
}

// Memory summary: median over runs per (pdf, impl).
const memKeys = ['rssPeakMB', 'rssEndMB', 'heapPeakMB', 'rssAfterGcMB', 'heapAfterGcMB'];
console.log(`\n| pdf | impl | ${memKeys.join(' | ')} |`);
console.log(`|${'---|'.repeat(memKeys.length + 2)}`);
for (const pdf of pdfs) {
  for (const impl of impls) {
    const rs = results.filter((r) => r.pdf === pdf && r.impl === impl);
    console.log(`| ${pdf} | ${impl} | ${memKeys.map((k) => fmt(med(rs.map((r) => r.memory[k])), 0)).join(' | ')} |`);
  }
}
console.log(`\n${outFile}`);
