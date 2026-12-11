// Summarize a .cpuprofile by self time, mapping minified frames through the dist source maps.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const tm = require(require.resolve('@jridgewell/trace-mapping', { paths: [path.resolve(import.meta.dirname, '../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules')] }));
const [file, distArg, mode = 'self'] = process.argv.slice(2);
const dist = distArg || path.resolve(import.meta.dirname, '../../packages/viewer/main/dist');
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const maps = new Map();
function mapFor(url) {
  const name = url.split('/').pop();
  if (!name) return null;
  if (maps.has(name)) return maps.get(name);
  let m = null;
  for (const dir of [dist, path.join(dist, 'chunks')]) {
    const p = path.join(dir, name + '.map');
    if (fs.existsSync(p)) { m = new tm.TraceMap(fs.readFileSync(p, 'utf8')); break; }
  }
  maps.set(name, m);
  return m;
}
function label(f) {
  const m = mapFor(f.url);
  if (m && f.lineNumber >= 0) {
    let o = tm.originalPositionFor(m, { line: f.lineNumber + 1, column: f.columnNumber });
    if (!o.source) o = tm.originalPositionFor(m, { line: f.lineNumber + 1, column: f.columnNumber, bias: tm.LEAST_UPPER_BOUND });
    if (o.source) return `${o.name ?? f.functionName ?? '?'} ${o.source.replace(/^.*?(packages|node_modules)\//, '$1/')}:${o.line}`;
  }
  return `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`;
}
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const time = new Map();
profile.samples.forEach((id, i) => time.set(id, (time.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
const agg = new Map();
for (const [id, us] of time) {
  if (mode === 'self') {
    const k = label(byId.get(id).callFrame);
    agg.set(k, (agg.get(k) ?? 0) + us);
  } else {
    // inclusive: credit every distinct frame on the stack
    const seen = new Set();
    for (let c = id; c !== undefined; c = parent.get(c)) {
      const k = label(byId.get(c).callFrame);
      if (seen.has(k)) continue;
      seen.add(k);
      agg.set(k, (agg.get(k) ?? 0) + us);
    }
  }
}
for (const [k, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.TOP ?? 45))) console.log((us / 1000).toFixed(1).padStart(8), k);
