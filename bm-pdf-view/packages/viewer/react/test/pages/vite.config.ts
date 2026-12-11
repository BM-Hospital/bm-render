/**
 * Builds the test pages into `test/pages/dist` against the npm build of `@bm-pdf-view/viewer`
 * (`packages/viewer/main/dist`), which leaves the shared `@bm-pdf-view/*` packages to this
 * bundler, as an app installed from npm does; the wrapper comes from its source. A development
 * build, so the wrapper's development warnings are there to check.
 */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../../../..');
const viewerDist = join(repo, 'packages/viewer/main/dist');

/** The pages, by name: `<name>.html` next to this file. */
export const PAGES = ['hooks', 'live-props', 'components', 'viewer-code', 'quick-start'] as const;

export default defineConfig({
  root: here,
  mode: 'development',
  logLevel: 'warn',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@bm-pdf-view\/viewer$/, replacement: join(viewerDist, 'index.js') },
      { find: /^@bm-pdf-view\/viewer\/core$/, replacement: join(viewerDist, 'core.js') },
      {
        find: /^@bm-pdf-view\/viewer-react$/,
        replacement: join(repo, 'packages/viewer/react/src/index.ts'),
      },
    ],
    // The wrapper's `@bm-pdf-view/react` and the pages' own are one copy, as in an app.
    dedupe: ['@bm-pdf-view/react', 'react', 'react-dom'],
  },
  build: {
    outDir: join(here, 'dist'),
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      input: Object.fromEntries(PAGES.map((page) => [page, join(here, `${page}.html`)])),
    },
  },
});
