#!/usr/bin/env bash
# Write an archive with cpdf_path_redactor.o and Skia's geometry/pathops
# objects taken from the upstream wasm32 release of the same fork commit
# (d70edea37), for builds where third_party/skia could not be synced.
#
#   bm/prebuilt-pathops.sh <out.a> <built libembedpdf.a>
#
# The members taken are exactly those of the release archive that the local
# build lacks (Sk*.o, google_logging.o, cpdf_path_redactor.o).
# Only the vector redactor uses these; nothing on the render/text paths does.
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_A="$1"
BUILT_A="$2"
URL=https://github.com/embedpdf/runtime/releases/download/runtime-d70edea379fbd6e40cd4748d0ee7029e72bbe00e/libembedpdf-runtime-wasm32-d70edea37.tar.gz
SHA256=980e49fa86ef9983c0004c9700d46942b705adc6641a656786c3e21389a99965
CACHE="$SRC/out/bm/release-d70edea37"
EMAR="${EMSDK_DIR:-$SRC/out/emsdk}/upstream/emscripten/emar"

if [[ ! -f "$CACHE/lib/libembedpdf.a" ]]; then
  mkdir -p "$CACHE"
  curl -fsSL -o "$CACHE/release.tar.gz" "$URL"
  echo "$SHA256  $CACHE/release.tar.gz" | sha256sum -c -
  tar -xzf "$CACHE/release.tar.gz" -C "$CACHE"
fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
REL_A="$CACHE/lib/libembedpdf.a"
members=$(comm -23 <("$EMAR" t "$REL_A" | sort -u) <("$EMAR" t "$BUILT_A" | sort -u))
dups=$(for x in $members; do "$EMAR" t "$REL_A" | grep -cx "$x" | grep -qv '^1$' && echo "$x"; done || true)
[[ -z "$dups" ]] || { echo "ambiguous members: $dups" >&2; exit 1; }
(cd "$TMP" && "$EMAR" x "$CACHE/lib/libembedpdf.a" $members)
rm -f "$OUT_A"
(cd "$TMP" && "$EMAR" rcs "$OUT_A" $members)
echo "prebuilt pathops: $(echo "$members" | wc -l) objects -> $OUT_A"
