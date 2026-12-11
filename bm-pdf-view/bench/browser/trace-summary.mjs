// Break a Chromium trace's renderer threads down by event name (self time of complete events).
import fs from 'node:fs';
const t = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const ev = t.traceEvents ?? t;
const names = new Map();
for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args.name);
const byThread = new Map();
for (const e of ev) {
  if (e.ph !== 'X' || !e.dur) continue;
  const k = `${e.pid}:${e.tid}`;
  if (!byThread.has(k)) byThread.set(k, []);
  byThread.get(k).push(e);
}
for (const [k, list] of byThread) {
  const name = names.get(k) ?? k;
  if (!/CrRendererMain|DedicatedWorker|Compositor|Raster|ThreadPoolForeg/.test(name)) continue;
  list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  // self time: subtract direct children
  const self = new Map(); const stack = [];
  let top = 0;
  for (const e of list) {
    while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
    if (stack.length) { const p = stack.at(-1); self.set(p, (self.get(p) ?? p.dur) - e.dur); } else top += e.dur;
    self.set(e, self.get(e) ?? e.dur);
    stack.push(e);
  }
  const agg = new Map();
  for (const [e, s] of self) agg.set(e.name, (agg.get(e.name) ?? 0) + s);
  console.log(`\n== ${name} (${k}) busy ${(top / 1000).toFixed(0)} ms`);
  for (const [n, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log((us / 1000).toFixed(1).padStart(9), n);
}
