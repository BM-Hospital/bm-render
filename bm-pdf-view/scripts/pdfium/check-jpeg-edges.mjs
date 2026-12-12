#!/usr/bin/env node
// Edge checks for reduced-size JPEG decoding, on the fixtures written by
// make-edge-fixtures.py.
//
//   node scripts/pdfium/check-jpeg-edges.mjs [--scales 1,2,0.2] name=lib-dir ...
//
// The first runtime is the reference (normally the stock one, which decodes
// these non-MCU-aligned images at full resolution).
//
// - edge-border.pdf: mean luminance of the outermost device row/column on each
//   side of the page (the 3 px black frame of the scan lies there). A runtime
//   that drops or shifts edge content shows a paper-light value where the
//   reference shows the dark frame.
// - edge-blackpad.pdf: the same on images whose JPEG edge padding is black.
//   Must stay paper-coloured like the reference (no dark fringe).
// - edge-formats.pdf: the frame test on progressive, 4:4:4, 4:2:2, restart-
//   marker and Adobe CMYK JPEGs.
// - edge-floor.pdf: inside each runtime, the MCU-aligned crop (decoded at
//   reduced size by every runtime) against the full image over their shared
//   area: the difference reduced decoding makes by itself, independent of
//   any edge handling. Also each runtime's full image against the reference.

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadRuntime, openDoc, renderPage } from './bench.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, '../../pdfium/out/bm-fixtures');
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : d;
};
const scales = opt('scales', '1,2,0.2').split(',').map(Number);
const runtimes = argv
  .filter((a) => a.includes('='))
  .map((a) => {
    const [name, dir] = a.split('=');
    return { name, dir: path.resolve(dir) };
  });
for (const r of runtimes) r.m = (await loadRuntime(r.dir)).m;

const lum = (px, i) => (px[i] + px[i + 1] + px[i + 2]) / 3;
function edges({ width: w, height: h, pixels: px }) {
  const row = (y) => {
    let s = 0;
    for (let x = 0; x < w; x++) s += lum(px, (y * w + x) * 4);
    return s / w;
  };
  const col = (x) => {
    let s = 0;
    for (let y = 0; y < h; y++) s += lum(px, (y * w + x) * 4);
    return s / h;
  };
  return { top: row(0), bottom: row(h - 1), left: col(0), right: col(w - 1) };
}
function diff(a, b, w, x1, y1) {
  // a, b: same-size renders of width w; compare [0, x1) x [0, y1).
  let max = 0;
  let sq = 0;
  let n = 0;
  for (let y = 0; y < y1; y++) {
    for (let x = 0; x < x1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const d = a[i + c] - b[i + c];
        if (Math.abs(d) > max) max = Math.abs(d);
        sq += d * d;
      }
      n += 3;
    }
  }
  return { max, psnr: sq ? 10 * Math.log10((255 * 255 * n) / sq) : Infinity };
}
const f1 = (v) => v.toFixed(0);
const fp = (v) => (Number.isFinite(v) ? v.toFixed(1) : 'inf');

function edgeTable(file, title) {
  const bytes = readFileSync(path.join(fixtures, file));
  const docs = runtimes.map((r) => openDoc(r.m, bytes));
  console.log(`\n### ${title} (${file})\n`);
  console.log(
    `| page | scale | ${runtimes.map((r) => `${r.name} top/bottom/left/right`).join(' | ')} | max abs delta vs ${runtimes[0].name} |`,
  );
  console.log(`|---|---|${runtimes.map(() => '---|').join('')}---|`);
  let worst = 0;
  for (let p = 0; p < docs[0].pages; p++) {
    for (const s of scales) {
      const e = runtimes.map((r, k) => edges(renderPage(r.m, docs[k].doc, p, s, true)));
      const deltas = e.slice(1).map((x) =>
        Math.max(...['top', 'bottom', 'left', 'right'].map((k) => Math.abs(x[k] - e[0][k]))),
      );
      worst = Math.max(worst, ...deltas);
      console.log(
        `| ${p + 1} | ${s} | ${e.map((x) => [x.top, x.bottom, x.left, x.right].map(f1).join(' / ')).join(' | ')} | ${deltas.map(f1).join(', ')} |`,
      );
    }
  }
  docs.forEach((d) => d.close());
  return worst;
}

const wBorder = edgeTable('edge-border.pdf', 'Black frame on the outermost scan pixels');
const wFormats = edgeTable('edge-formats.pdf', 'Black frame, other JPEG flavours');
const wPad = edgeTable('edge-blackpad.pdf', 'Black JPEG edge padding (edge must stay paper-coloured)');

{
  const bytes = readFileSync(path.join(fixtures, 'edge-floor.pdf'));
  const docs = runtimes.map((r) => openDoc(r.m, bytes));
  console.log('\n### Resampling floor (edge-floor.pdf)\n');
  console.log(
    `| scale | ${runtimes.map((r) => `${r.name}: aligned crop vs full image, max / PSNR`).join(' | ')} | ${runtimes
      .slice(1)
      .map((r) => `${r.name} vs ${runtimes[0].name}, full image, max / PSNR`)
      .join(' | ')} |`,
  );
  console.log(`|---|${runtimes.map(() => '---|').join('')}${runtimes.slice(1).map(() => '---|').join('')}`);
  for (const s of scales) {
    const full = runtimes.map((r, k) => renderPage(r.m, docs[k].doc, 1, s, true));
    const cut = runtimes.map((r, k) => renderPage(r.m, docs[k].doc, 0, s, true));
    const { width: w, height: h } = full[0];
    // The crop covers 2480/2481 x 3504/3507 of the page; leave a 2 px margin
    // where its own edge resampling differs.
    const x1 = Math.floor((w * 2480) / 2481) - 2;
    const y1 = Math.floor((h * 3504) / 3507) - 2;
    const within = runtimes.map((_, k) => diff(cut[k].pixels, full[k].pixels, w, x1, y1));
    const cross = runtimes.slice(1).map((_, k) => diff(full[k + 1].pixels, full[0].pixels, w, w, h));
    console.log(
      `| ${s} | ${within.map((d) => `${d.max} / ${fp(d.psnr)} dB`).join(' | ')} | ${cross
        .map((d) => `${d.max} / ${fp(d.psnr)} dB`)
        .join(' | ')} |`,
    );
  }
  docs.forEach((d) => d.close());
}
console.log(
  `\nworst edge-luminance delta vs ${runtimes[0].name}: frame ${f1(wBorder)}, other flavours ${f1(wFormats)}, black padding ${f1(wPad)} (0-255)`,
);
