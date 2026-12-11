import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// This app consumes `bm-pdf-view` (re-exporting @bm-pdf-view/viewer-react, source)
// over @bm-pdf-view/viewer (prebuilt dist — the Preact artifact). No aliasing here: the host React and
// the viewer's interior Preact coexist by design.
export default defineConfig({
  server: {
    port: 5240,
    strictPort: true,
    allowedHosts: ['.ngrok-free.app'],
  },
  // One React for the app and the linked workspace packages.
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [react()],
});
