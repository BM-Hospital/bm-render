// Output-identity + timing harness for performance work: renders every bench fixture with one build and
// records, per fixture and format, the sha256 of the output and the median render time.
//
//   node bench/perf/hashbench.mjs --native=<file.node> | --wasm=<file.wasm>  [--formats=raw,png] [--iters=7]
//                                 [--out=<file.json>] [--compare=<earlier out.json>] [--filter=<regex on id>]
//
// --compare prints every fixture whose output bytes differ from the earlier run (an optimisation must not change
// any) and the geomean time ratio new / old.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT_DIR } from "../lib/assets.mjs";
import { fontsFor } from "../lib/fonts.mjs";
import { ALL_CASES } from "../fixtures/index.mjs";
import { renderOpts } from "../lib/pipeline.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const ITERS = +(args.iters ?? 7);
const formats = String(args.formats ?? "raw,png").split(",");
const filter = args.filter ? new RegExp(args.filter, "i") : null;

const { createBinding } = await import(pathToFileURL(path.join(ROOT_DIR, "js", "engine.mjs")).href);
let binding;
if (args.native) {
  const { nativeBackend } = await import(pathToFileURL(path.join(ROOT_DIR, "js", "native.mjs")).href);
  const m = { exports: {} };
  process.dlopen(m, path.resolve(String(args.native)));
  binding = createBinding(undefined, nativeBackend(m.exports));
} else {
  binding = createBinding();
  binding.initSync(readFileSync(String(args.wasm ?? path.join(ROOT_DIR, "js", "bm_render.wasm"))));
}

const fontBytes = new Map();
const renderers = new Map();
function rendererOf(fams) {
  const key = fams ? fams.join(",") : "*";
  if (!renderers.has(key)) {
    const r = new binding.Renderer();
    for (const f of fontsFor(fams)) {
      if (!fontBytes.has(f.path)) fontBytes.set(f.path, new Uint8Array(readFileSync(f.path)));
      r.registerFont({ name: f.name, data: fontBytes.get(f.path), weight: f.weight, style: f.style });
    }
    renderers.set(key, r);
  }
  return renderers.get(key);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const sha = (b) => createHash("sha256").update(b).digest("hex");

const rows = {};
for (const k of ALL_CASES) {
  if (filter && !filter.test(k.id)) continue;
  const r = rendererOf(k.fonts);
  for (const fmt of formats) {
    const key = `${k.id}:${fmt}`;
    try {
      const opts = renderOpts(k, fmt);
      const out = r.renderSync(k.node, opts);
      const times = [];
      for (let i = 0; i < ITERS; i++) { const a = performance.now(); r.renderSync(k.node, opts); times.push(performance.now() - a); }
      rows[key] = { hash: sha(out), bytes: out.length, ms: med(times) };
    } catch (e) {
      rows[key] = { error: String(e?.message ?? e).split("\n")[0] };
    }
  }
}
const ok = Object.values(rows).filter((r) => r.ms !== undefined);
const geo = Math.exp(ok.reduce((s, r) => s + Math.log(r.ms), 0) / ok.length);
const total = ok.reduce((s, r) => s + r.ms, 0);
console.log(`${ok.length} renders, geomean ${geo.toFixed(3)} ms, sum ${total.toFixed(1)} ms, errors ${Object.keys(rows).length - ok.length}`);
if (args.out) writeFileSync(String(args.out), JSON.stringify(rows, null, 1));
if (args.compare) {
  const old = JSON.parse(readFileSync(String(args.compare), "utf8"));
  let diff = 0, n = 0, lr = 0;
  const ratios = [];
  for (const [key, r] of Object.entries(rows)) {
    const o = old[key];
    if (!o) continue;
    if ((o.hash ?? o.error) !== (r.hash ?? r.error)) { diff++; console.log("OUTPUT DIFFERS", key, o.error ?? "", r.error ?? ""); }
    if (o.ms && r.ms) { n++; lr += Math.log(r.ms / o.ms); ratios.push([r.ms / o.ms, key, o.ms, r.ms]); }
  }
  ratios.sort((a, b) => a[0] - b[0]);
  if (args.verbose) for (const x of ratios) console.log(x[0].toFixed(3), x[1], x[2].toFixed(3), "->", x[3].toFixed(3));
  console.log(`compared ${n}: outputs differing ${diff}; time ratio new/old geomean ${Math.exp(lr / n).toFixed(3)}`);
}
process.exit(0);
