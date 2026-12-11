#!/usr/bin/env bash
# Rebuild the packages this perf work touches, then the viewer's snippet build the browser bench loads.
set -euo pipefail
cd "$(dirname "$0")/.."
for pkg in "$@"; do
  echo "== build $pkg"
  pnpm --filter "$pkg" run build > /tmp/rebuild-$$.log 2>&1 || { tail -40 /tmp/rebuild-$$.log; exit 1; }
done
echo "== viewer snippet"
(cd packages/viewer/main && npx vite build --mode snippet > /tmp/rebuild-$$.log 2>&1) || { tail -40 /tmp/rebuild-$$.log; exit 1; }
rm -f /tmp/rebuild-$$.log
