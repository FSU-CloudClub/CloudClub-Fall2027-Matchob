import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';

const frontendModules = fileURLToPath(new URL('./node_modules/', import.meta.url));

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Matchob',
    host_permissions: ['http://localhost/*', 'http://127.0.0.1/*'],
    description: 'AI-powered resume tailoring',
    // storage: chrome.storage.session keeps the parsed resume in memory while the
    //   popup is closed.
    // activeTab + scripting (from the Nick_fogarty branch): autofill injects a script
    //   into the current tab only after the user clicks Matchob. No content scripts
    //   are registered, and there's no <all_urls> or tabs permission.
    permissions: ['storage', 'activeTab', 'scripting'],
  },
  vite: () => ({
    resolve: {
      // The Data team's code in ../data imports these packages. Resolve them from
      // frontend/node_modules so the build doesn't need `npm ci` in data/.
      alias: {
        // Shared code imports '@platform'; the web build points it at platform/web.ts.
        '@platform': fileURLToPath(new URL('./platform/extension.ts', import.meta.url)),
        'pdfjs-dist': `${frontendModules}pdfjs-dist`,
        'dom-accessibility-api': `${frontendModules}dom-accessibility-api`,
      },
    },
    // Dev only: the dependency pre-bundler turns 'pdf.worker.min.mjs?url' into the worker's
    // code instead of a URL, so PDFs fail to parse under `npm run dev`. Builds are unaffected.
    optimizeDeps: { exclude: ['pdfjs-dist'] },
    server: {
      // The popup imports ../data (parser) and ../ai/fixtures (sample suggestions).
      fs: { allow: ['..'] },
    },
  }),
});
