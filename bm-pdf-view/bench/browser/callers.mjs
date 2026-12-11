// Who calls a given function (by name) in a .cpuprofile, with parent chains, weighted by self time.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const tm = require(path.resolve(import.meta.dirname, '../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping'));
const [file, target, depth = '4'] = process.argv.slice(2);
const dist = path.resolve(import.meta.dirname, '../../packages/viewer/main/dist');
const p = JSON.parse(fs.readFileSync(file, 'utf8'));
const maps = new Map();
const label = (f) => {
  const name = f.url.split('/').pop();
  if (!maps.has(name)) {
    let m = null;
    for (const d of [dist, path.join(dist, 'chunks')]) if (name && fs.existsSync(path.join(d, name + '.map'))) m = new tm.TraceMap(fs.readFileSync(path.join(d, name + '.map'), 'utf8'));
    maps.set(name, m);
  }
  const m = maps.get(name);
  if (m && f.lineNumber >= 0) {
    const o = tm.originalPositionFor(m, { line: f.lineNumber + 1, column: f.columnNumber });
    if (o.source) return `${o.name ?? f.functionName} ${o.source.split('/').slice(-2).join('/')}:${o.line}`;
  }
  return f.functionName || '(anon)';
};
const byId = new Map(p.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const t = new Map();
p.samples.forEach((id, i) => t.set(id, (t.get(id) ?? 0) + (p.timeDeltas[i] ?? 0)));
const agg = new Map();
for (const [id, us] of t) {
  if (byId.get(id).callFrame.functionName !== target) continue;
  const chain = [];
  for (let c = parent.get(id), k = 0; c !== undefined && k < Number(depth); c = parent.get(c), k++) chain.push(label(byId.get(c).callFrame));
  const key = chain.join(' < ');
  agg.set(key, (agg.get(key) ?? 0) + us);
}
for (const [k, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log((us / 1000).toFixed(1).padStart(8), k);
