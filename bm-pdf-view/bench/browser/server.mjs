// Static server for the browser benchmark: the snippet build of each viewer,
// the fixtures, and the bench page. Range requests are supported.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
export const UPSTREAM_ROOT =
  process.env.UPSTREAM_ROOT ?? '/tmp/claude-0/s/561415570617/scratchpad/upstream';

const mounts = {
  '/ours/': path.join(root, 'packages/viewer/main/dist'),
  '/upstream/': path.join(UPSTREAM_ROOT, 'packages/viewer/main/dist'),
  '/fixtures/': path.join(root, 'bench/out/fixtures'),
  '/repo-fixtures/': path.join(root, 'packages'),
  '/': path.join(here, 'public'),
};
const types = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.wasm': 'application/wasm',
  '.pdf': 'application/pdf', '.json': 'application/json', '.css': 'text/css', '.map': 'application/json',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};

export function startServer(port = 0) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const prefix = Object.keys(mounts).find((p) => url.pathname.startsWith(p));
    const base = mounts[prefix];
    const file = path.join(base, decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html');
    if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    const size = fs.statSync(file).size;
    const headers = {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      'accept-ranges': 'bytes',
      'cache-control': 'no-store',
    };
    const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Number(range[2]) : size - 1;
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...headers, 'content-length': size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer(Number(process.env.PORT ?? 5300));
  console.log(`bench server on http://127.0.0.1:${s.address().port}/`);
}
