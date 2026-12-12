#!/usr/bin/env bash
# Link libembedpdf.a into the JS-facing runtime: one embedpdf.wasm and the three
# environment-pure glues the package ships (same layout as
# packages/engine/runtime/build/compile.esm.sh, which this mirrors).
#
#   bm/link-runtime.sh <lib-dir> <out-dir>
#
# lib-dir   directory holding libembedpdf.a (and libbm_prebuilt_pathops.a when
#           Skia was not built from source), e.g. out/bm/opt/obj
# out-dir   receives embedpdf.wasm, embedpdf.browser.js, embedpdf.node.js,
#           embedpdf.node.cjs
#
# Environment:
#   BM_LINK_FLAGS   link flags replacing the defaults below (the chosen ones;
#                   see bm/README.md). BM_LINK_FLAGS="baseline" uses the flags
#                   of the shipped 3.6.0 runtime.
#   EMSDK_DIR       emsdk (default: out/emsdk).
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LIB_DIR="$(cd "$1" && pwd)"
OUT_DIR="$2"
EMSDK_DIR="${EMSDK_DIR:-$SRC/out/emsdk}"
# shellcheck disable=SC1091
source "$EMSDK_DIR/emsdk_env.sh" >/dev/null 2>&1
unset EMCC_CFLAGS

BASELINE_FLAGS="-O3 -sASSERTIONS=1"
DEFAULT_FLAGS="-O3 -sASSERTIONS=0 -mbulk-memory -mnontrapping-fptoint"
case "${BM_LINK_FLAGS-}" in
  "") FLAGS="$DEFAULT_FLAGS" ;;
  baseline) FLAGS="$BASELINE_FLAGS" ;;
  *) FLAGS="$BM_LINK_FLAGS" ;;
esac

LIBS=("$LIB_DIR/libembedpdf.a")
[[ -f "$LIB_DIR/libbm_prebuilt_pathops.a" ]] && LIBS+=("$LIB_DIR/libbm_prebuilt_pathops.a")

RUNTIME_METHODS="wasmExports,UTF16ToString,UTF8ToString,addFunction,ccall,cwrap,getValue,removeFunction,setValue,stringToUTF16,stringToUTF8"
EXPORTED_FUNCTIONS="$(cat "$SRC/bm/exported-functions.txt")"

mkdir -p "$OUT_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

link() { # <out-file> <environment> [extra flags...]
  local out="$1" environment="$2"
  shift 2
  # shellcheck disable=SC2086
  em++ "${LIBS[@]}" \
    $FLAGS \
    -sENVIRONMENT="$environment" \
    -sMODULARIZE=1 \
    -sWASM=1 \
    -sALLOW_MEMORY_GROWTH=1 \
    -sMAXIMUM_MEMORY=4GB \
    -sALLOW_TABLE_GROWTH=1 \
    -sEXPORT_NAME=createPdfRuntimeWasm \
    -sEXPORTED_RUNTIME_METHODS="$RUNTIME_METHODS" \
    -sEXPORTED_FUNCTIONS="$EXPORTED_FUNCTIONS" \
    -std=c++17 \
    --no-entry \
    "$@" \
    -o "$out"
}

mkdir -p "$TMP_DIR/browser" "$TMP_DIR/node-esm" "$TMP_DIR/node-cjs"
link "$TMP_DIR/browser/embedpdf.js" "web,worker" -sEXPORT_ES6=1 & p1=$!
link "$TMP_DIR/node-esm/embedpdf.js" "node" -sEXPORT_ES6=1 & p2=$!
link "$TMP_DIR/node-cjs/embedpdf.cjs" "node" & p3=$!
wait $p1; wait $p2; wait $p3

# ENVIRONMENT only shapes the JS glue; the wasm must be the same for all three.
cmp "$TMP_DIR/browser/embedpdf.wasm" "$TMP_DIR/node-esm/embedpdf.wasm"
cmp "$TMP_DIR/browser/embedpdf.wasm" "$TMP_DIR/node-cjs/embedpdf.wasm"

cp "$TMP_DIR/browser/embedpdf.js" "$OUT_DIR/embedpdf.browser.js"
cp "$TMP_DIR/node-esm/embedpdf.js" "$OUT_DIR/embedpdf.node.js"
cp "$TMP_DIR/node-cjs/embedpdf.cjs" "$OUT_DIR/embedpdf.node.cjs"
cp "$TMP_DIR/browser/embedpdf.wasm" "$OUT_DIR/embedpdf.wasm"
printf '%s\n' "$FLAGS" > "$OUT_DIR/link-flags.txt"
ls -l "$OUT_DIR"
