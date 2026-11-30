import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Web app build (npm run dev:web / build:web). Separate from WXT's extension build.
// '@platform' points at the web implementation, so no chrome.* or wxt/browser code
// is bundled. Output: .output/web/ (WXT only cleans .output/chrome-mv3/).

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./web'),
  // Relative asset URLs, so the build works from any static host path.
  base: './',
  // Same .env files and WXT_ variables as the extension (frontend/.env.local).
  envDir: here('.'),
  envPrefix: 'WXT_',
  plugins: [react()],
  resolve: {
    alias: {
      '@platform': here('./platform/web.ts'),
      // The Data team's code in ../data imports these; resolve from frontend/node_modules.
      'pdfjs-dist': here('./node_modules/pdfjs-dist'),
      'dom-accessibility-api': here('./node_modules/dom-accessibility-api'),
    },
  },
  // Dev only: the dependency pre-bundler turns 'pdf.worker.min.mjs?url' into the worker's
  // code instead of a URL, so PDFs fail to parse under the dev server. Builds are unaffected.
  optimizeDeps: { exclude: ['pdfjs-dist'] },
  server: {
    port: 5175,
    strictPort: true,
    // Shared code imports ../data and ../ai/fixtures.
    fs: { allow: [here('..')] },
  },
  preview: { port: 5175, strictPort: true },
  build: {
    outDir: here('./.output/web'),
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: here('./web/index.html'),
        'resume-preview': here('./web/resume-preview.html'),
      },
    },
  },
});
