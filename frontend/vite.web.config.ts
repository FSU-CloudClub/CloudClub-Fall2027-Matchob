import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Web app build (npm run dev:web / build:web). Separate from WXT's extension build.
// '@platform' points at the web implementation, so no chrome.* or wxt/browser code
// is bundled. Output: .output/web/ (WXT only cleans .output/chrome-mv3/).

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Dev only: API Gateway sends no CORS headers, so the browser can't call it from
// localhost:5175. For each API URL in .env.local that's a deployed (non-localhost) URL,
// this dev server forwards a local path to it, Authorization header included, and points
// the app at that path. So one .env.local, with the real URLs, works for both
// `npm run dev` (the extension calls them directly) and `npm run dev:web` (via the proxy):
//   /live-profile/*     → WXT_PROFILE_API_URL
//   /live-resumes/*     → WXT_RESUMES_API_URL
//   /live-suggestions/* → WXT_SUGGESTIONS_API_URL
// S3 presigned uploads and downloads go straight to S3, whose bucket CORS allows them.
// `npm run build:web` isn't proxied: a hosted web app needs CORS on the APIs instead.
const PORT = 5175;
const PROXIED_APIS = {
  '/live-profile': 'WXT_PROFILE_API_URL',
  '/live-resumes': 'WXT_RESUMES_API_URL',
  '/live-suggestions': 'WXT_SUGGESTIONS_API_URL',
} as const;

function devProxy() {
  const env = loadEnv('development', here('.'), 'WXT_');
  const proxy: Record<string, { target: string; changeOrigin: boolean; rewrite: (path: string) => string }> = {};
  for (const [prefix, name] of Object.entries(PROXIED_APIS)) {
    const target = env[name];
    if (!target || /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(target)) continue;
    proxy[prefix] = {
      target,
      changeOrigin: true,
      // The target's own path (/dev) is kept by the proxy; only drop our prefix.
      rewrite: (path) => path.slice(prefix.length),
    };
    // Variables already in process.env win over .env files, so the app gets the local path.
    process.env[name] = `http://localhost:${PORT}${prefix}`;
  }
  return proxy;
}

export default defineConfig(({ command }) => ({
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
    port: PORT,
    strictPort: true,
    // Shared code imports ../data and ../ai/fixtures.
    fs: { allow: [here('..')] },
    proxy: command === 'serve' ? devProxy() : undefined,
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
}));
