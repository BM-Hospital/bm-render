#!/usr/bin/env bash
# gclient sync of PDFium's DEPS into this vendored tree (gitignored paths only).
#
# The solution has url None, so gclient never touches the vendored sources
# themselves; it only fetches DEPS entries (build/, buildtools/, third_party/*)
# and runs the hooks (gn, ninja, clang). The .gclient lives in the parent
# directory (bm-pdf-view/), as in the fork's own sync-deps.sh.
#
# Environment:
#   DEPOT_TOOLS_DIR   depot_tools checkout (default: out/depot_tools; cloned if missing)
#   BM_SYNC_SKIA=0    leave third_party/skia out (when skia.googlesource.com is
#                     unreachable; build-lib.sh then uses prebuilt pathops objects).
#                     Default: 1 if skia.googlesource.com answers, else 0.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WS="$(cd "$SRC/.." && pwd)"
NAME="$(basename "$SRC")"
DEPOT_TOOLS_DIR="${DEPOT_TOOLS_DIR:-$SRC/out/depot_tools}"

if [[ ! -x "$DEPOT_TOOLS_DIR/gclient" ]]; then
  git clone --depth 1 https://chromium.googlesource.com/chromium/tools/depot_tools.git "$DEPOT_TOOLS_DIR"
fi

if [[ -z "${BM_SYNC_SKIA:-}" ]]; then
  if git ls-remote https://skia.googlesource.com/skia.git HEAD >/dev/null 2>&1; then
    BM_SYNC_SKIA=1
  else
    BM_SYNC_SKIA=0
  fi
fi
CUSTOM_DEPS=""
if [[ "$BM_SYNC_SKIA" != 1 ]]; then
  CUSTOM_DEPS="\"$NAME/third_party/skia\": None,"
fi

cat > "$WS/.gclient" <<GCLIENT
solutions = [
  { "name": "$NAME",
    "url": None,
    "deps_file": "DEPS",
    "managed": False,
    "custom_deps": { $CUSTOM_DEPS },
    "custom_vars": {
      "checkout_configuration": "small",
      "checkout_v8": False,
    },
  },
]
target_os = [ "emscripten" ]
GCLIENT

# Take local patches out of gclient-managed checkouts first (build-lib.sh puts
# them back): the fork's own wasm/skia patches and bm's.
unpatch() { # <dir> <patch>
  if [[ -d "$1" ]] && (cd "$1" && patch --dry-run --reverse --batch -p1 < "$2" >/dev/null 2>&1); then
    (cd "$1" && patch --reverse --batch -p1 < "$2" >/dev/null)
  fi
}
unpatch "$SRC/build" "$SRC/bm/patches/build-wasm-no-pthread.patch"
unpatch "$SRC/third_party/libjpeg_turbo" "$SRC/bm/patches/libjpeg-turbo-wasm-simd.patch"
if [[ -x "$SRC/scripts/embedpdf-runtime/unapply-patches.sh" && -d "$SRC/build/config" ]]; then
  "$SRC/scripts/embedpdf-runtime/unapply-patches.sh" || true
fi

export PATH="$DEPOT_TOOLS_DIR:$PATH"
export DEPOT_TOOLS_UPDATE=0 GCLIENT_SUPPRESS_GIT_VERSION_WARNING=1
# vpython's package bootstrap needs us-python.pkg.dev; gclient and the DEPS
# hooks run fine on the system python3.
export VPYTHON_BYPASS="manually managed python not supported by chrome operations"
cd "$WS"
gclient sync --no-history --shallow -j"$(nproc)"
