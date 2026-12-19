// bm-render internal (Node.js / Bun / Deno only): finds and loads the native Node-API addon and wraps it as an
// engine backend for js/engine.mjs. Imported by js/node.mjs (`bm-render` on Node: native when available, else
// wasm), js/node-pdf.mjs (`bm-render/pdf` on Node, likewise, with the addon's PDF output) and js/node-native.mjs
// (`bm-render/native`: native or an error). The wasm-only entries never import
// this file, so bundles for browsers / edge runtimes contain no `require` of a `.node` file.
//
// Where the addon is looked for (first that loads wins; nothing here ever throws):
//   1. $BM_RENDER_NATIVE_PATH: a `.node` file. When set, it is the ONLY candidate.
//   2. a source checkout's build output: ../native/dist/<name>/bm-render.<name>.node (scripts/build-native.mjs)
//   3. the per-platform npm package `@hunghg255/bm-render-<name>` (an optional dependency whose main is the `.node` file)
// with <name> = win32-x64-msvc | win32-arm64-msvc | linux-x64-gnu | linux-x64-musl | linux-arm64-gnu |
// linux-arm64-musl | darwin-x64 | darwin-arm64. On Linux the C library is detected (glibc / musl); the other
// variant is tried when the detected one does not load.
//
// Bundlers and output tracing: 1 and 2 are opened with process.dlopen (not a module request, so bundlers and
// file tracers ignore them: they are never part of an installed package). 3 is `require("@hunghg255/bm-render-<name>")`
// with a literal package name per platform on `createRequire(import.meta.url)`, the form @vercel/nft follows
// (Next.js with webpack + serverExternalPackages, Vercel functions of other frameworks), so the installed platform
// package is traced into deployments. The webpackIgnore / turbopackIgnore comments stop bundlers from trying to
// bundle the packages (Turbopack fails the build on the ones that are not installed; a .node file cannot be
// bundled anyway): the require happens at run time. Next.js 16 + Turbopack honours the comment in its own output
// tracing too, so there the platform package is added with outputFileTracingIncludes (docs: frameworks/nextjs).
// When the module is bundled into a CommonJS file (no import.meta.url) the require is based on __filename, then
// on the working directory; whatever fails, the caller falls back to wasm.
//
// Design, build and the internal addon interface: docs/NATIVE.md.
import { createRequire } from "node:module";
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createBinding, builtInWoffDecoder } from "./engine.mjs";
import { moduleBase } from "./wasm-file.mjs";

/** Interface version of the addon this file understands (src/native.zig `abi_version`). */
export const NATIVE_ABI = 1;

const dec = new TextDecoder();
const proc = typeof process !== "undefined" ? process : { env: {}, platform: "", arch: "" };

/** True when the process runs on musl libc (Alpine, ...). */
function isMusl() {
  if (proc.platform !== "linux") return false;
  try {
    if (existsSync("/etc/alpine-release")) return true;
  } catch {}
  try {
    // what the running node binary itself is linked against
    if (proc.report && typeof proc.report.getReport === "function") {
      const prev = proc.report.excludeNetwork;
      try {
        if (prev !== undefined) proc.report.excludeNetwork = true; // (the network section can be slow)
        const report = proc.report.getReport();
        if (report && report.header && report.header.glibcVersionRuntime) return false;
        if (report && Array.isArray(report.sharedObjects) && report.sharedObjects.some((f) => /libc\.musl-|ld-musl-/.test(f))) return true;
      } finally {
        if (prev !== undefined) proc.report.excludeNetwork = prev;
      }
    }
  } catch {}
  try {
    const ldd = readFileSync("/usr/bin/ldd", "utf8");
    if (ldd.includes("musl")) return true;
  } catch {}
  return false;
}

/** Addon names for this process, most likely first ([] on an unsupported platform). */
export function nativeNames() {
  const arch = proc.arch === "x64" || proc.arch === "arm64" ? proc.arch : null;
  if (!arch) return [];
  if (proc.platform === "win32") return [`win32-${arch}-msvc`];
  if (proc.platform === "darwin") return [`darwin-${arch}`];
  if (proc.platform === "linux") return isMusl() ? [`linux-${arch}-musl`, `linux-${arch}-gnu`] : [`linux-${arch}-gnu`, `linux-${arch}-musl`];
  return [];
}

/**
 * require() of the platform package `@hunghg255/bm-render-<name>`. Written the way file tracers (@vercel/nft) recognise: `createRequire(import.meta.url)` assigned to a `require`
 * in the same scope as one literal request per package. Do not "simplify" into a template string or pass
 * `require` around: the platform package would silently disappear from traced deployments. Throws when
 * import.meta.url is unusable (a CommonJS bundle); the caller then uses requirePlatformPackageFrom().
 */
function requirePlatformPackage(name) {
  const require = createRequire(import.meta.url);
  switch (name) {
    case "win32-x64-msvc": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-win32-x64-msvc");
    case "win32-arm64-msvc": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-win32-arm64-msvc");
    case "linux-x64-gnu": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-linux-x64-gnu");
    case "linux-x64-musl": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-linux-x64-musl");
    case "linux-arm64-gnu": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-linux-arm64-gnu");
    case "linux-arm64-musl": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-linux-arm64-musl");
    case "darwin-x64": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-darwin-x64");
    case "darwin-arm64": return require(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@hunghg255/bm-render-darwin-arm64");
  }
  throw new Error(`no package for ${name}`);
}

/** The same from moduleBase() (a bundle's __filename, or the working directory). Not traced; a fallback. */
function requirePlatformPackageFrom(base, name) {
  return createRequire(base)(`@hunghg255/bm-render-${name}`);
}

/**
 * Throws when `file` is a 64-bit ELF whose segments reach past its end (a truncated download / copy). glibc maps
 * such a file and the process dies of SIGBUS inside dlopen, so nothing could catch it and fall back to wasm; with
 * this check the candidate fails like any other. Not ELF / 32-bit / unreadable: left to dlopen, which reports
 * those itself. Reads only the header and the program header table.
 */
function checkElf(file) {
  if (proc.platform !== "linux") return;
  let fd;
  try {
    fd = openSync(file, "r");
  } catch {
    return;
  }
  try {
    const size = fstatSync(fd).size;
    const h = new Uint8Array(64);
    const hv = new DataView(h.buffer);
    if (readSync(fd, h, 0, 64, 0) < 64 || hv.getUint32(0) !== 0x7f454c46 || h[4] !== 2 || h[5] !== 1) return;
    const phoff = Number(hv.getBigUint64(32, true));
    const phentsize = hv.getUint16(54, true);
    const phnum = hv.getUint16(56, true);
    const bad = () => new Error("invalid ELF file: truncated (a segment reaches past the end of the file)");
    if (phentsize < 56 || phnum === 0 || phoff + phentsize * phnum > size) throw bad();
    const ph = new Uint8Array(phentsize * phnum);
    const pv = new DataView(ph.buffer);
    if (readSync(fd, ph, 0, ph.length, phoff) < ph.length) throw bad();
    for (let i = 0; i < phnum; i++) {
      const o = i * phentsize;
      const type = pv.getUint32(o, true);
      if (type !== 1 && type !== 2) continue; // PT_LOAD, PT_DYNAMIC
      if (Number(pv.getBigUint64(o + 8, true)) + Number(pv.getBigUint64(o + 32, true)) > size) throw bad();
    }
  } finally {
    closeSync(fd);
  }
}

/** Loads a `.node` file by path (process.dlopen: what require() does for `.node`, without a module request). */
function dlopen(file) {
  checkElf(file);
  const m = { exports: {} };
  proc.dlopen(m, file);
  return m.exports;
}

let loaded; // undefined = not tried yet; null = unavailable
const errors = [];

/** The addon's exports, or null when no usable addon is installed for this platform. Never throws. */
export function loadNative() {
  if (loaded !== undefined) return loaded;
  loaded = null;
  try {
    const names = nativeNames();
    if (names.length === 0) errors.push(`no native build for ${proc.platform}-${proc.arch}`);
    const candidates = []; // [label, load()]
    const forced = proc.env.BM_RENDER_NATIVE_PATH;
    if (forced) {
      const file = resolve(forced); // (relative to the working directory)
      candidates.push([file, () => dlopen(file)]);
    } else {
      let here = null;
      try { here = fileURLToPath(moduleBase()); } catch {}
      for (const name of here ? names : []) {
        const dev = resolve(here, "..", "..", "native", "dist", name, `bm-render.${name}.node`);
        if (existsSync(dev)) candidates.push([dev, () => dlopen(dev)]);
      }
      let metaUrl = false;
      try {
        metaUrl = String(import.meta.url).startsWith("file:");
      } catch {}
      for (const name of names) {
        candidates.push([`@hunghg255/bm-render-${name}`, () => {
          // (resolve only, to check the file before require() dlopens it; the require below stays the traced form)
          let file = null;
          try {
            file = createRequire(metaUrl ? import.meta.url : moduleBase()).resolve(`@hunghg255/bm-render-${name}`);
          } catch {}
          if (file) checkElf(file);
          return metaUrl ? requirePlatformPackage(name) : requirePlatformPackageFrom(moduleBase(), name);
        }]);
      }
    }
    for (const [id, load] of candidates) {
      try {
        const addon = load();
        if (!addon || addon.abi !== NATIVE_ABI || typeof addon.run !== "function") {
          errors.push(`${id}: addon interface version ${addon && addon.abi}, expected ${NATIVE_ABI}`);
          continue;
        }
        loaded = addon;
        break;
      } catch (e) {
        const missing = e && e.code === "MODULE_NOT_FOUND" && String(e.message).includes(id);
        errors.push(`${id}: ${missing ? "not installed" : String(e && e.message).split("\n")[0]}`);
      }
    }
  } catch (e) {
    errors.push(String(e && e.message));
  }
  return loaded;
}

/** Why loadNative() returned null (for error messages). */
export function nativeError() {
  return errors.join("; ") || "not tried";
}

/** Bit of the `pdf` feature in the addon's `features` (src/config.zig `feature_bits`, js/engine.mjs FEATURE_NAMES). */
const PDF_BIT = 1 << 18;
const PDF_OPS = new Set(["pdf", "pdfMeasure", "pdfNeeds"]);

/** Whether the addon was built with PDF output (the published ones are). */
export function nativeHasPdf(addon) {
  return !!addon && (addon.features & PDF_BIT) !== 0 && addon.ops.pdf !== undefined && addon.ops.pdfMeasure !== undefined;
}

/**
 * The addon as a js/engine.mjs backend (see the interface there). `pdf`: expose its PDF output. One addon serves
 * two entries: `bm-render` / `bm-render/native` (pdf = false: the feature set of the full wasm build, so
 * `features.pdf` is false and renderPdf rejects exactly as it does on wasm) and `bm-render/pdf` (pdf = true).
 */
export function nativeBackend(addon, pdf = false) {
  const ops = addon.ops;
  const id = (op) => {
    const i = ops[op];
    if (i === undefined || (!pdf && PDF_OPS.has(op))) throw new Error(`bm-render: ${op} is not supported by this native build`);
    return i;
  };
  // V8 (Node.js, Deno, Electron) hands out zero-filled ArrayBuffers: raw frames are then painted straight into
  // the result's buffer without clearing it first. Unknown engines (Bun: JavaScriptCore) keep the explicit clear.
  try {
    if (typeof addon.tune === "function" && proc.versions && proc.versions.v8 && !proc.versions.bun) addon.tune(0, 0, 0, 1);
  } catch {}
  return {
    name: "native",
    /** what init() / initSync() resolve to */
    exports: addon,
    ready: () => true,
    featureBits: () => (pdf ? addon.features : addon.features & ~PDF_BIT) >>> 0,
    has: (op) => ops[op] !== undefined && (pdf || !PDF_OPS.has(op)),
    create: () => addon.create(),
    destroy: (h) => addon.destroy(h),
    memoryBytes: () => addon.memoryBytes(),
    run(h, op, arg0, arg1, input, options, atts, text) {
      const out = addon.run(h, id(op), arg0, arg1, input, options, atts);
      return text ? dec.decode(out) : out;
    },
    runAsync(h, op, arg0, arg1, input, options, atts, text) {
      const p = addon.runAsync(h, id(op), arg0, arg1, input, options, atts);
      return text ? p.then((out) => dec.decode(out)) : p;
    },
  };
}

let binding; // undefined = not tried yet

/**
 * The public API (`{ init, initSync, Renderer, features, setGlyphCacheMaxBytes, backend }`, see js/engine.mjs
 * `createBinding`) on the native addon, or null when it is unavailable. One instance per module realm.
 */
export function nativeBinding() {
  if (binding !== undefined) return binding;
  const addon = loadNative();
  if (!addon) return (binding = null);
  binding = createBinding(undefined, nativeBackend(addon));
  // WOFF / WOFF2 is compiled in: wasm entries without it (bm-render/core) decode through the addon as well,
  // and bm-render/woff's loadWoff() has nothing to load.
  if (addon.ops.woffDecode !== undefined) {
    builtInWoffDecoder((bytes) => {
      const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength);
      return addon.run(null, addon.ops.woffDecode, 0, 0, null, null, ["", src, 0, 0, 0]);
    });
  }
  return binding;
}

let pdfBinding; // undefined = not tried yet

/**
 * The same API on the same addon with its PDF output exposed (`bm-render/pdf` on Node: js/node-pdf.mjs), or null
 * when no addon is available or it was built without the `pdf` feature (the caller then uses bm_render.pdf.wasm).
 */
export function nativePdfBinding() {
  if (pdfBinding !== undefined) return pdfBinding;
  const addon = loadNative();
  if (!addon) return (pdfBinding = null);
  if (!nativeHasPdf(addon)) {
    errors.push("the addon was built without PDF output");
    return (pdfBinding = null);
  }
  nativeBinding(); // (installs the built-in WOFF decoder)
  return (pdfBinding = createBinding(undefined, nativeBackend(addon, true)));
}
