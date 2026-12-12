# bm: building a faster wasm32 PDFium runtime

Scripts that build `embedpdf.wasm` (plus the browser/node ESM/node CJS glues)
from this vendored PDFium tree (EmbedPDF's fork `embedpdf/runtime`,
d70edea379fbd6e40cd4748d0ee7029e72bbe00e), with performance changes aimed at
large scanned documents (hospital records: thousands of pages of JPEG, JPX,
CCITT and JBIG2 scans).

Nothing here touches the committed sources permanently. The build applies the
patches in `bm/patches/` and reverses the ones on the vendored tree when it
exits. Everything it produces lives in gitignored paths (`out/`, the gclient
deps, and `../.gclient*`).

## Prerequisites

- Linux x86-64, git, python3, curl, about 6 GB of disk (gclient deps about 3.5 GB,
  emsdk 1.5 GB, one out dir about 0.5 GB). 4 cores build in about 16 min.
- Node 22 to run the benchmarks.
- To generate fixtures: Pillow, numpy, and `jbig2` (jbig2enc, `apt-get install jbig2`).
- Network: chromium.googlesource.com (depot_tools, DEPS), github.com (emsdk,
  release archive), storage.googleapis.com (gn, ninja, emsdk), and the cipd
  backend.
  - When skia.googlesource.com is unreachable (it was blocked here with
    HTTP 403), the build leaves Skia out and links the
    81 Skia/pathops objects (plus `cpdf_path_redactor.o`) from the fork's
    release archive of the same commit, `libembedpdf-runtime-wasm32-d70edea37.tar.gz`
    (sha256-checked). See `prebuilt-pathops.sh`.
  - us-python.pkg.dev (vpython) was also blocked. `sync-deps.sh` sets
    `VPYTHON_BYPASS` so gclient runs on the system python3.

## Commands

Run from `bm-pdf-view/pdfium`:

```sh
bm/sync-deps.sh                      # gclient sync (depot_tools into out/depot_tools)
bm/build-lib.sh opt                  # emsdk 3.1.72 into out/emsdk if missing, sync, gn, ninja
                                     #   -> out/bm/opt/obj/libembedpdf.a (+ libbm_prebuilt_pathops.a)
bm/link-runtime.sh out/bm/opt/obj out/bm/stage-final
                                     #   -> embedpdf.{wasm,browser.js,node.js,node.cjs}
```

The four files in the output dir drop into
`packages/engine/runtime/npm/wasm32/lib/` as they are: same names, same exports
(`exported-functions.txt` is the 3.6.0 list, in the same order), same
`createPdfRuntimeWasm` factory.

The knobs (environment variables) are listed at the top of each script.

- `build-lib.sh`
  - `BM_CFLAGS`: compile flags. Default `-O3 -msimd128 -mbulk-memory -mnontrapping-fptoint`.
  - `BM_PATCH_DEPS`, `BM_PATCH_SRC`, `BM_JPEG_REDUCED`: each defaults to 1.
  - `BM_SKIP_SYNC=1`
  - `BM_GN_EXTRA`
- `link-runtime.sh`
  - `BM_LINK_FLAGS`: default `-O3 -sASSERTIONS=0 -mbulk-memory -mnontrapping-fptoint`;
    the value `baseline` uses the 3.6.0 flags.

Reproducing the shipped 3.6.0 runtime (checked here, all four files byte-identical
to `@embedpdf/engine-runtime-wasm32@3.6.0`):

```sh
BM_CFLAGS="" BM_PATCH_DEPS=0 BM_PATCH_SRC=0 BM_JPEG_REDUCED=0 bm/build-lib.sh release
BM_LINK_FLAGS=baseline bm/link-runtime.sh out/bm/release/obj out/bm/stage-release
```

Benchmarks and pixel checks (run from `bm-pdf-view/`):

```sh
python3 scripts/pdfium/make-scan-fixtures.py        # -> pdfium/out/bm-fixtures (about 2 min)
python3 scripts/pdfium/make-edge-fixtures.py        # edge-correctness fixtures (about 30 s)
node scripts/pdfium/bench.mjs compare --rounds 5 --iters 3 --pages 6 \
  base=packages/engine/runtime/npm/wasm32/lib final=pdfium/out/bm/stage-final
node scripts/pdfium/compare-pixels.mjs packages/engine/runtime/npm/wasm32/lib pdfium/out/bm/stage-final
node scripts/pdfium/check-jpeg-edges.mjs \
  base=packages/engine/runtime/npm/wasm32/lib final=pdfium/out/bm/stage-final
```

How `bench.mjs` works:

- Each runtime runs in a fresh Node process, round-robin. The result is the
  median over rounds of the per-round median.
- Pages are evenly spaced, and one warm-up pass is discarded.
- Metrics:
  - instantiate
  - `FPDF_LoadMemDocument64` (open)
  - all page sizes
  - render at 1x and 2x (72 dpi based, BGRA, `FPDF_ANNOT`)
  - thumbnail at 0.2x
  - text extraction

`compare-pixels.mjs` reports, per scale, the max channel difference, the
share of differing pixels and the PSNR. It also checks that the extracted
text is equal.

`check-jpeg-edges.mjs` runs the edge tests for reduced-size JPEG decoding:

- **Frame test:** scans with a 3 px black frame on their outermost pixels.
  The frame must stay visible at 1x, 2x and thumbnail scale.
- **Other JPEG flavours:** the same frame test on progressive, 4:4:4, 4:2:2,
  restart-marker and Adobe CMYK JPEGs.
- **Black padding:** JPEGs whose edge blocks are padded with black instead of
  a copy of the edge pixels. The page edge must stay paper-coloured.
- **Resampling floor:** how much the stock runtime's own reduced-size decode
  of an MCU-aligned image differs from a full decode. This is the yardstick
  for "differs only by resampling".

## What the build changes, and why

Every change was measured on its own. The table below is the cumulative
path; "pixels" compares against the previous step on 16 fixtures at
1x, 2x and 0.2x.

| step | change | effect (median of rounds) | pixels |
|---|---|---|---|
| simd | `-O3 -msimd128` for every compile (release is gn's `-O2`, scalar) | JBIG2 1.33-1.56x, CCITT thumbs 1.3x, text docs 1.03-1.18x, JPEG flat | identical |
| jpeg | `jpeg-reduced-decode-edge.patch` + `libjpeg-turbo-keep-ac.patch`: DCT-scaled (1/2, 1/4, 1/8) JPEG decode also for images whose size is not a multiple of the MCU (nearly every scan), keeping the whole image and making its edge exact (see below) | 300 dpi scans: colour 1x 2.4x, thumbs 2.4x; grey about 2x (over the no-reduction build); heap +10 MiB | differs on those images only, by resampling (see below) |
| stretch | `stretch-wasm-simd.patch`: wasm SIMD128 kernels in `CStretchEngine` (the image resampler, top of the profile for every scan) | 1x 1.1-1.3x on image pages | identical |
| neon | `libjpeg-turbo-wasm-simd.patch`: libjpeg-turbo's NEON intrinsics (IDCT, colour convert, upsample) built for wasm through Emscripten's NEON-on-SIMD128 header | about 15% at full zoom (scale 4); small at <=2x, where Huffman decode dominates | identical |
| opt | `build-wasm-no-pthread.patch` (`bm_wasm_pthread=false`), `-mbulk-memory -mnontrapping-fptoint`, `ASSERTIONS=0` | a few % overall; needed for the NEON step (see TLS below) | identical |
| sse | `openjpeg-wasm-sse.patch`: openjpeg built with `-msse4.1` (its SSE DWT/MCT paths through Emscripten's SSE-on-SIMD128 headers) | JPX 8-11% faster | identical |

### The JPEG change (not pixel-identical)

PDFium already decodes JPEGs at reduced size (libjpeg `scale_denom`, 1/2, 1/4
or 1/8) when the page shows them small. It only does so when the width and
height are multiples of the MCU (8 or 16 px). A scanner's A4 page is about
2480x3508 at 300 dpi, and 3508 is not a multiple of 16. So in practice every
real scan took a full-resolution decode plus a large downscale.

The reason for the restriction (crbug.com/890745): the encoder pads the
partial edge blocks. Reduced decoding averages each block, padding included,
and some encoders pad with black, which would leave a dark fringe along the
right/bottom edge.

`jpeg-reduced-decode-edge.patch` keeps reduced decoding for these images
without losing or tinting the edge:

1. **Whole image.** libjpeg decodes the whole image at 1/d. That gives
   n = ceil(w/d) by ceil(h/d) pixels; nothing is cropped.
2. **Exact edge pixels.** The output pixels in an edge zone are replaced: the
   last MCU, the one before it (chroma upsampling reads it), and at least 16
   output pixels in all. Each becomes the area-weighted mean of the real
   full-resolution pixels it covers, so padding never enters.
3. **Correct geometry at the edge.** PDFium spreads the n output pixels evenly
   over the image, but the last libjpeg pixel covers fewer than d real
   pixels. The zone's pixels therefore split the remaining source extent
   evenly (each slightly under d source pixels):
   - The image edge lands exactly on the bitmap edge.
   - Content at the edge keeps its true weight. Without this, a thin line on
     the edge was drawn up to 3x too dark at thumbnail scale.
4. **One decoding pass.** The full-resolution pixels come from the same pass:
   - A hook on libjpeg's per-block inverse DCT (`jpeg_edge_capture.c`) also
     runs the full 8x8 inverse DCT of the blocks inside the zones.
   - Those samples are upsampled by replication and converted with libjpeg's
     own fixed-point colour formulas.
   - At 1/8 libjpeg does not store AC coefficients, so
     `libjpeg-turbo-keep-ac.patch` keeps them while capturing (about 10% of
     the thumbnail time).
5. **Fallback.** Streams whose colour conversion the edge code does not
   reproduce are decoded at full size, as before. Supported conversions:
   - grey
   - YCbCr to RGB/BGR
   - RGB
   - CMYK
   - YCCK to CMYK
   - YCbCr kept as is

The decision is made before the bitmap size is fixed.

What remains is a sub-pixel geometric difference inside the image. Interior
pixels keep libjpeg's grid of d source pixels while PDFium assumes w/n.
Content therefore sits up to (n*d - w)/n of an output pixel off, growing
towards the edge zone, where it returns to exact:

| scale | max drift | example (2481x3507) |
|---|---|---|
| 1x | 0.7 device px | d=4 |
| 2x | 0.5 device px | d=2 |
| thumbnail | 0.35 device px | d=8 |

Removing it would mean passing a fractional source extent through PDFium's
image cache, mask compositing and every draw path; that was judged too
invasive for a vendored renderer. The edge test results and the resampling
floor are under Results.

Aligned JPEGs and every other image type are unchanged. `BM_JPEG_REDUCED=0`
leaves the change out, giving the stock full-size decode for these images.

### Thread-local storage bug (why `bm_wasm_pthread=false`)

Chromium's `//build` compiles every wasm object with `-pthread`, but the
runtime is linked without shared memory. In that combination, `__thread` or
`thread_local` variables lose their initializers: they read as 0 and live at
the bottom of the stack area (address 0x800). Verified with a test program.

Because of it, libjpeg-turbo's `simd_support` (initialized to ~0) read as 0
and every `jsimd_can_*()` said no: NEON compiled in but never ran. The patch
drops `-pthread` from the compiles, and libjpeg-turbo's `THREAD_LOCAL` is
empty on wasm.

The shipped 3.6.0 runtime is built the same way, so any `thread_local` in
PDFium or its deps with a non-zero initializer is silently zero there too.
That is worth an audit; with the patch they behave.

## Tried and rejected (measured, not faster or not worth it)

- **Cropped reduced JPEG decode** (the first version of the JPEG change):
  decode only the MCU-aligned area at reduced size.
  - Fastest of all: 300 dpi colour scan thumbnails 5x, 1x 3.7x.
  - But it drops up to 15 source px at the right/bottom edge and stretches
    the rest over the page. That shifts content by up to 1 device pixel, and
    a frame on the page edge vanishes.
  - Not acceptable for medical records.
- **Exact edge from separate decodes:** the right strip via
  `jpeg_crop_scanline`, the bottom via `jpeg_skip_scanlines`.
  - Same pixels as the shipped version, but each strip costs another full
    Huffman pass, which is most of a JPEG decode. Thumbnails got slower than
    the stock runtime on grey scans.
  - Replaced by the one-pass capture.

- **-O2** with the final flags: wasm 3.6% smaller, but 1x render 0.91x and thumbnails
  0.84x; JBIG2 0.65-0.76x.
- **-flto** (compile and link): wasm +6.1%. Open and text are about 10% faster,
  text-only pages render 5-15% faster. But CCITT renders 0.89x and JBIG2
  symbol-mode 0.86x, reproduced over 5 rounds. Scans are the target, so it
  stays off. Opt in with `BM_CFLAGS="... -flto"` and `BM_LINK_FLAGS="... -flto"`.
- **INITIAL_MEMORY=64MB**: no render gain; instantiate 43 to 78 ms.
- **mimalloc**: slower. **emmalloc**: no gain. dlmalloc (the default) stays.
- **JBIG2 arithmetic decoder inlining** (hand-inlined fast path): no measurable gain; reverted.
- **pthreads**: would need a `SharedArrayBuffer`, so the page must be
  cross-origin isolated (COOP `same-origin` + COEP `require-corp`). PDFium
  renders single-threaded anyway, so the gain would only come from running
  several documents or pages in workers, which the engine already does with
  separate instances. Not pursued.
- Still on the table, not done: the libjpeg Huffman decoder (`decode_mcu`) is
  now the top JPEG hotspot. It is scalar in libjpeg-turbo on every platform,
  except its x86 asm.

## Found in the stock runtime (not changed here)

**JPX edges are dropped at reduced resolution.** `CPDF_DIB::LoadJpxBitmap()`
sets the bitmap to `width >> levels` by `height >> levels`. openjpeg produces
ceil(w / 2^levels), so the partial last column/row is cut off when a JPEG
2000 image is drawn small, and the rest is stretched over the image.

- Size: up to 2^levels - 1 source pixels, e.g. 7 at 1/8.
- Same defect as the rejected JPEG crop, already in 3.6.0.
- Worth fixing upstream for medical scans; it is outside this build's patches.

## Browser support

The optimized wasm uses SIMD128, bulk memory and non-trapping float-to-int.
That means Chrome 91+, Firefox 89+, Safari 16.4+ (iOS 16.4+). The 3.6.0
runtime needs only MVP wasm. If older Safari matters, ship both and pick at
load time with a feature test such as `WebAssembly.validate` of a tiny SIMD
module.

## Results

Run on Node 22.
- Machine: 4-core x86-64 VM.
- Settings: `bench.mjs compare --rounds 5 --iters 3 --pages 6`; "base" is the
  shipped `@embedpdf/engine-runtime-wasm32@3.6.0`, "final" is
  `out/bm/stage-final` (the defaults above).
- Pages are A4 at 72 dpi, so 1x = 595x842 px, 2x = 1190x1684, thumb (0.2x) = 119x168.
- Times are ms per page (median), single thread.

"no-reduce" is the same build with `BM_JPEG_REDUCED=0` (all changes except
the JPEG one). It shows how much the JPEG change adds.

| fixture | 1x base -> final | 2x base -> final | thumb base -> final | thumb, no-reduce |
|---|---|---|---|---|
| scan-jpeg-color (300 dpi colour JPEG, 2481x3507) | 91.0 -> 31.2 (2.92x) | 106.3 -> 52.7 (2.02x) | 78.4 -> 26.8 (2.93x) | 64.3 |
| scan-jpeg-gray (300 dpi grey JPEG) | 50.0 -> 21.7 (2.30x) | 63.2 -> 32.0 (1.97x) | 38.7 -> 17.8 (2.18x) | 34.8 |
| scan-jpx (200 dpi colour JPX) | 75.7 -> 64.7 (1.17x) | 232.9 -> 185.1 (1.26x) | 9.83 -> 8.95 (1.10x) | 8.96 |
| scan-ccitt (300 dpi G4) | 20.2 -> 16.3 (1.24x) | 33.6 -> 30.0 (1.12x) | 8.11 -> 6.11 (1.33x) | 6.18 |
| scan-jbig2 (generic region) | 69.2 -> 45.6 (1.52x) | 82.0 -> 59.8 (1.37x) | 56.0 -> 35.9 (1.56x) | 35.4 |
| scan-jbig2-sym (symbol mode) | 27.1 -> 20.9 (1.30x) | 40.4 -> 35.1 (1.15x) | 15.2 -> 10.9 (1.39x) | 11.0 |
| records-1500 (150 dpi grey scans + text) | 16.8 -> 9.40 (1.79x) | 28.0 -> 16.4 (1.71x) | 11.4 -> 5.97 (1.91x) | 11.0 |
| color-jpeg (repo fixture) | 82.9 -> 28.6 (2.90x) | 94.0 -> 49.6 (1.90x) | 71.2 -> 24.3 (2.93x) | 56.7 |
| color-jpx (repo fixture) | 66.5 -> 61.8 (1.08x) | 209.0 -> 176.6 (1.18x) | 7.69 -> 7.23 (1.06x) | 7.31 |
| bw-ccitt (repo fixture) | 29.6 -> 22.8 (1.30x) | 37.8 -> 32.8 (1.15x) | 17.7 -> 13.4 (1.32x) | 13.4 |
| ebook.pdf (text) | 12.7 -> 12.2 (1.04x) | 26.4 -> 24.2 (1.09x) | 8.13 -> 8.11 (1.00x) | 7.90 |
| manual.pdf | 5.48 -> 5.03 (1.09x) | 9.38 -> 7.69 (1.22x) | 3.62 -> 3.37 (1.07x) | (noisy) |
| report.pdf | 7.58 -> 6.54 (1.16x) | 14.4 -> 10.9 (1.32x) | 4.41 -> 4.20 (1.05x) | 4.45 |
| image-masks | 9.57 -> 7.58 (1.26x) | 12.8 -> 11.2 (1.14x) | 6.85 -> 4.21 (1.63x) | 4.20 |

| whole run | base | final | |
|---|---|---|---|
| render 1x, all sampled pages (ms) | 2441 | 1516 | 1.61x |
| render 2x (ms) | 4155 | 2976 | 1.40x |
| thumbnails (ms) | 1504 | 811 | 1.86x |
| text extraction (ms) | 72.0 | 71.0 | 1.01x |
| open 1500-page doc (ms) | 0.55 | 0.59 | 1.0x (already lazy) |
| all 1500 page sizes (ms) | 10.5 | 10.4 | 1.0x |
| instantiate (ms) | 37.8 | 37.6 | 1.0x |
| wasm heap after the run (MiB) | 74.5 | 84.6 | +10 MiB (reduced-size JPEG decodes are cached per scale) |
| embedpdf.wasm (bytes) | 7,924,542 | 8,436,574 | +6.5% |

For comparison, the rejected cropped JPEG decode got the 300 dpi colour scan
to 24.5 ms at 1x and 15.4 ms as a thumbnail. The exact edge costs about 7 and
11 ms per page there: the capture hook, the extra full inverse DCTs and the
AC coefficients kept at 1/8.

Pixels, final against base, over all 16 fixtures at 1x, 2x and 0.2x:

- Identical except pages with JPEGs whose size is not a multiple of the MCU:

  | fixture | max diff (1x / 2x / 0.2x) | PSNR (1x / 2x / 0.2x) |
  |---|---|---|
  | scan-jpeg-color | 118 / 103 / 44 | 26.6 / 29.0 / 32.5 dB |
  | scan-jpeg-gray | 112 / 98 / 39 | 26.7 / 29.1 / 32.6 dB |
  | records-1500 | 90 / 0 / 89 | 30.3 / inf / 27.7 dB |
  | color-jpeg | 108 / 68 / 32 | 24.3 / 32.4 / 33.6 dB |
  | manual.pdf (one thumbnail) | max 4 on 0.05% of pixels | |

- Extracted text is identical everywhere.

These differences are the same kind the stock runtime already makes for MCU-
aligned JPEGs. In edge-floor.pdf, the stock runtime's reduced decode of the
aligned crop differs from its own full decode by:

| | 1x | 2x | 0.2x |
|---|---|---|---|
| max diff | 118 | 89 | 26 |
| PSNR | 25.3 dB | 29.3 dB | 35.4 dB |

Final against base on the same image differs by:

| | 1x | 2x | 0.2x |
|---|---|---|---|
| max diff | 111 | 96 | 44 |
| PSNR | 26.8 dB | 28.9 dB | 32.2 dB |

The largest diffs sit in the synthetic random-noise "photo" patches. The extra
3 dB at thumbnail scale is the sub-pixel drift described above. In
records-1500 the diff does not grow towards the bottom edge, and a visual
check shows it in those noise patches only.

Edge tests (`check-jpeg-edges.mjs`, mean luminance of the outermost device
row/column, 0-255):

- **Frame:** the 3 px black frame on the scan's outermost pixels stays
  visible on all four sides at 1x, 2x and 0.2x, for all 5 page sizes.
  - On the corrected right/bottom edges, final is within 5 levels of base,
    except one 200 dpi page at 1x (30 vs 0).
  - That page shows 34 vs 1 on its untouched top/left edges too: the
    reduced-size DCT filter itself.
  - The cropped variant lost the frame there (241, paper colour).
- **Other JPEG flavours** (progressive, 4:4:4, 4:2:2, restart markers, Adobe
  CMYK): within 5 levels. CMYK is within 15, the same on all four sides.
- **Black padding:** the edge stays paper-coloured, within 1 level of base.

Opening is already lazy in PDFium: a 1500-page file opens in about 0.5 ms and
reads all page sizes in about 10 ms, so there was nothing to gain there.

Rendering at 60 fps means about 16 ms per frame for the visible pages. That
needs the worker/tile cache above the runtime. The final runtime renders a
300 dpi colour scan:
- as a thumbnail in about 27 ms (base 78 ms)
- at 1x in about 31 ms (base 91 ms)
