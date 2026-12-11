#!/usr/bin/env node
// Downloads the large test fixtures (PDFs, fonts) that are not committed to
// git, from the upstream EmbedPDF repository at the pinned commit, and checks
// each file's SHA-256. Run with `pnpm fixtures`.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'scripts/fixtures.json'), 'utf8'));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

let fetched = 0;
await Promise.all(
  manifest.files.map(async (file) => {
    const target = join(root, file.path);
    if (existsSync(target) && sha(readFileSync(target)) === file.sha256) return;
    const url = `https://raw.githubusercontent.com/${manifest.upstreamRepo}/${manifest.commit}/${file.upstream}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (sha(buf) !== file.sha256) throw new Error(`${file.path}: checksum mismatch`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, buf);
    fetched++;
  }),
);
console.log(`fixtures: ${fetched} downloaded, ${manifest.files.length - fetched} already present`);
