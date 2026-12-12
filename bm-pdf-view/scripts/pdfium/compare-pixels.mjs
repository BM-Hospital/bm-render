#!/usr/bin/env node
// Render the same pages with two runtimes and compare the pixels.
//
//   node scripts/pdfium/compare-pixels.mjs <ref-lib-dir> <candidate-lib-dir> \
//        [--pages 6] [--set all|scan|repo] [--fixtures a.pdf,b.pdf] [--scales 1,2,0.2]
//
// Prints, per fixture and scale: pages compared, pages identical, the largest
// per-channel difference, the share of differing pixels and the PSNR over the
// RGB channels of all compared pages (inf when identical), plus text equality.
// Exits 1 if any render size or extracted text differs.

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRuntime, openDoc, renderPage, extractText, SCAN_FIXTURES, REPO_FIXTURES } from './bench.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : d;
};
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
const [refDir, candDir] = positional;
const maxPages = Number(opt('pages', 6));
const scales = opt('scales', '1,2,0.2').split(',').map(Number);
const sets = { scan: SCAN_FIXTURES, repo: REPO_FIXTURES, all: [...SCAN_FIXTURES, ...REPO_FIXTURES] };
const fixtures = (opt('fixtures') ? opt('fixtures').split(',') : sets[opt('set', 'all')]).map((f) =>
  path.resolve(repo, f),
);

const A = (await loadRuntime(path.resolve(refDir))).m;
const B = (await loadRuntime(path.resolve(candDir))).m;
let bad = false;
let worst = 0;
for (const file of fixtures) {
  const bytes = readFileSync(file);
  const da = openDoc(A, bytes);
  const db = openDoc(B, bytes);
  const n = Math.min(maxPages, da.pages);
  const idx = Array.from({ length: n }, (_, i) => Math.floor((i * da.pages) / n));
  const parts = [];
  for (const s of scales) {
    let same = 0;
    let maxDiff = 0;
    let diffPx = 0;
    let totalPx = 0;
    let sqErr = 0;
    for (const p of idx) {
      const ra = renderPage(A, da.doc, p, s, true);
      const rb = renderPage(B, db.doc, p, s, true);
      if (ra.width !== rb.width || ra.height !== rb.height) {
        bad = true;
        parts.push(`SIZE MISMATCH p${p}`);
        continue;
      }
      const a = ra.pixels;
      const b = rb.pixels;
      let pageSame = true;
      for (let i = 0; i < a.length; i += 4) {
        let d = 0;
        for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
        for (let c = 0; c < 3; c++) sqErr += (a[i + c] - b[i + c]) ** 2;
        if (d) {
          pageSame = false;
          diffPx++;
          if (d > maxDiff) maxDiff = d;
        }
      }
      totalPx += a.length / 4;
      if (pageSame) same++;
    }
    worst = Math.max(worst, maxDiff);
    const psnr = sqErr ? (10 * Math.log10((255 * 255 * 3 * totalPx) / sqErr)).toFixed(1) : 'inf';
    parts.push(
      `${s}x: ${same}/${n} identical, max ${maxDiff}, ${((100 * diffPx) / totalPx).toFixed(3)}% px, PSNR ${psnr} dB`,
    );
  }
  let textSame = true;
  for (const p of idx) if (extractText(A, da.doc, p) !== extractText(B, db.doc, p)) textSame = false;
  if (!textSame) bad = true;
  parts.push(`text ${textSame ? 'same' : 'DIFFERENT'}`);
  console.log(`${path.basename(file)}: ${parts.join(' | ')}`);
  da.close();
  db.close();
}
console.log(`worst channel difference: ${worst}`);
process.exit(bad ? 1 : 0);
