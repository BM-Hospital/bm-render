#!/usr/bin/env bash
# Build the wasm32 static PDFium library (libembedpdf.a) from this vendored tree.
#
#   bm/build-lib.sh [variant]
#
# variant   name of the out dir under out/bm/<variant> (default: "opt").
#
# Environment:
#   BM_CFLAGS        extra compile flags appended to every emcc call through
#                    EMCC_CFLAGS (later flags win, so "-O3" overrides gn's -O2).
#                    Default: the flags chosen in bm/README.md. Set to "" for a
#                    build identical to the upstream release (-O2, scalar).
#   BM_GN_EXTRA      extra lines for args.gn.
#   EMSDK_DIR        emsdk checkout (default: out/emsdk; installed if missing).
#   BM_SKIP_SYNC=1   do not run gclient.
#   BM_PATCH_DEPS=0  leave out the patches to gclient deps (no-pthread objects,
#                    libjpeg-turbo NEON-on-wasm-SIMD).
#   BM_PATCH_SRC=0   leave out the patches to the vendored PDFium source
#                    (wasm SIMD stretch kernels, openjpeg SSE via wasm SIMD).
#   BM_JPEG_REDUCED=0  leave out reduced-size JPEG decoding for images whose
#                    size is not a multiple of the MCU (with an exact edge; the
#                    one change that is not pixel-identical; see README).
#   BM_JPX_EDGE=0    leave out the fix for JPX images drawn at reduced
#                    resolution (their last column/row was dropped; see README).
# BM_CFLAGS="" BM_PATCH_DEPS=0 BM_PATCH_SRC=0 BM_JPEG_REDUCED=0 BM_JPX_EDGE=0
# reproduces the upstream release library byte for byte.
#
# The gn args are the fork's own (scripts/embedpdf-runtime/build-target.sh,
# wasm32 case); only the compiler flags differ.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VARIANT="${1:-opt}"
EMSDK_VERSION=3.1.72
EMSDK_DIR="${EMSDK_DIR:-$SRC/out/emsdk}"
DEFAULT_CFLAGS="-O3 -msimd128 -mbulk-memory -mnontrapping-fptoint"
BM_CFLAGS="${BM_CFLAGS-$DEFAULT_CFLAGS}"
OUT="$SRC/out/bm/$VARIANT"

# --- toolchain -------------------------------------------------------------
if [[ ! -x "$EMSDK_DIR/upstream/emscripten/emcc" ]]; then
  [[ -d "$EMSDK_DIR" ]] || git clone --depth 1 https://github.com/emscripten-core/emsdk.git "$EMSDK_DIR"
  "$EMSDK_DIR/emsdk" install "$EMSDK_VERSION"
  "$EMSDK_DIR/emsdk" activate "$EMSDK_VERSION"
fi

# --- dependencies (gclient) -----------------------------------------------
if [[ "${BM_SKIP_SYNC:-0}" != 1 ]]; then
  "$SRC/bm/sync-deps.sh"
fi

# --- patches ---------------------------------------------------------------
# The fork's wasm32 patches to //build (same as apply-patches.sh wasm32).
apply() { # <dir> <patch>
  if (cd "$1" && patch --dry-run --forward --batch -p1 < "$2" >/dev/null 2>&1); then
    (cd "$1" && patch --forward --batch -p1 < "$2")
  elif (cd "$1" && patch --dry-run --reverse --batch -p1 < "$2" >/dev/null 2>&1); then
    echo "already applied: $2"
  else
    echo "cannot apply $2" >&2; exit 1
  fi
}
PATCHES="$SRC/patches/embedpdf-runtime"
apply "$SRC/build" "$PATCHES/wasm/build.patch"
mkdir -p "$SRC/build/config/wasm"
cmp -s "$PATCHES/wasm/config.gn" "$SRC/build/config/wasm/BUILD.gn" ||
  cp "$PATCHES/wasm/config.gn" "$SRC/build/config/wasm/BUILD.gn"

# bm-pdf-view patches to gclient-managed deps (never committed there):
#  - build: a bm_wasm_pthread gn arg (args.gn below sets it false), so objects
#    are not compiled with -pthread for a runtime linked without threads.
#  - libjpeg-turbo: its NEON intrinsics built for wasm SIMD.
#  - libjpeg-turbo: optionally keep AC coefficients at 1/8 (BM_JPEG_REDUCED).
# BM_PATCH_DEPS=0 leaves them out (and unapplies them).
toggle() { # <dir> <patch> <on>
  if [[ "$3" == 1 ]]; then apply "$1" "$2"
  elif (cd "$1" && patch --dry-run --reverse --batch -p1 < "$2" >/dev/null 2>&1); then
    (cd "$1" && patch --reverse --batch -p1 < "$2")
  fi
}
toggle "$SRC/build" "$SRC/bm/patches/build-wasm-no-pthread.patch" "${BM_PATCH_DEPS:-1}"
toggle "$SRC/third_party/libjpeg_turbo" "$SRC/bm/patches/libjpeg-turbo-wasm-simd.patch" "${BM_PATCH_DEPS:-1}"
# Needed by jpeg-reduced-decode-edge.patch (below): keeps AC coefficients at
# 1/8 scale while the edge blocks are captured.
toggle "$SRC/third_party/libjpeg_turbo" "$SRC/bm/patches/libjpeg-turbo-keep-ac.patch" "${BM_JPEG_REDUCED:-1}"
if [[ "${BM_PATCH_DEPS:-1}" == 1 ]]; then
  BM_GN_EXTRA="bm_wasm_pthread=false
${BM_GN_EXTRA:-}"
fi

# Skia (only its path/stroke/pathops geometry, used by the vector redactor) comes
# from skia.googlesource.com. If it could not be synced, build without it and
# link cpdf_path_redactor.o + Skia's objects from the upstream release archive
# of the same commit (bm/prebuilt-pathops.sh). Unapplied again on exit.
UNPATCH=""
if [[ -f "$SRC/third_party/skia/include/core/SkPath.h" ]]; then
  apply "$SRC/third_party/skia" "$PATCHES/skia/geometry-only-stroke.patch"
else
  echo "third_party/skia missing: using prebuilt redaction pathops objects"
  apply "$SRC" "$SRC/bm/patches/prebuilt-redaction-pathops.patch"
  UNPATCH="$UNPATCH $SRC/bm/patches/prebuilt-redaction-pathops.patch"
fi

# Patches to the vendored PDFium source. Applied for the build only and
# reversed on exit, so the committed tree stays the fork's.
src_patch() { # <patch> <on>
  if [[ "$2" == 1 ]]; then
    apply "$SRC" "$SRC/bm/patches/$1"
    UNPATCH="$UNPATCH $SRC/bm/patches/$1"
  fi
}
src_patch jpeg-reduced-decode-edge.patch "${BM_JPEG_REDUCED:-1}"
src_patch stretch-wasm-simd.patch "${BM_PATCH_SRC:-1}"
# A correctness fix (JPX edges at reduced resolution), not a speed-up: BM_JPX_EDGE=0 leaves it out.
src_patch jpx-reduced-edge.patch "${BM_JPX_EDGE:-1}"
# Emscripten's SSE headers need wasm SIMD.
if [[ " $BM_CFLAGS " == *" -msimd128 "* ]]; then
  src_patch openjpeg-wasm-sse.patch "${BM_PATCH_SRC:-1}"
fi

cleanup() {
  local p
  for p in $UNPATCH; do
    (cd "$SRC" && patch --reverse --batch -p1 < "$p" >/dev/null) || echo "warning: could not unapply $p" >&2
  done
}
trap cleanup EXIT

# --- gn + ninja ------------------------------------------------------------
mkdir -p "$OUT"
cat > "$OUT/args.gn" <<EOF
is_debug=false
treat_warnings_as_errors=false
pdf_use_skia=false
pdf_enable_xfa=false
pdf_enable_v8=false
is_component_build=false
clang_use_chrome_plugins=false
pdf_is_standalone=true
use_debug_fission=false
pdf_is_complete_lib=true
pdf_use_partition_alloc=false
pdf_enable_brotli=false
embedpdf_thread_local_globals=false
symbol_level=0
target_os="emscripten"
target_cpu="wasm"
is_clang=false
use_custom_libcxx=false
pdf_use_libyuv=false
emscripten_path="$EMSDK_DIR/upstream/emscripten/"
${BM_GN_EXTRA:-}
EOF

# EMCC_CFLAGS is not part of ninja's command lines: a change of BM_CFLAGS needs
# a fresh out dir (or a clean), which this records and enforces.
STAMP="$OUT/bm-cflags.txt"
if [[ -f "$STAMP" && "$(cat "$STAMP")" != "$BM_CFLAGS" ]]; then
  echo "BM_CFLAGS changed for $OUT; cleaning"
  rm -rf "$OUT/obj"
fi
printf '%s' "$BM_CFLAGS" > "$STAMP"

(
  cd "$SRC"
  buildtools/linux64/gn gen "$OUT"
  EMCC_CFLAGS="$BM_CFLAGS" third_party/ninja/ninja -C "$OUT" pdfium
)

# Prebuilt pathops objects, when Skia was not built here.
if [[ "$UNPATCH" == *prebuilt-redaction-pathops* ]]; then
  "$SRC/bm/prebuilt-pathops.sh" "$OUT/obj/libbm_prebuilt_pathops.a" "$OUT/obj/libembedpdf.a"
else
  rm -f "$OUT/obj/libbm_prebuilt_pathops.a"
fi
echo "$OUT/obj/libembedpdf.a"
