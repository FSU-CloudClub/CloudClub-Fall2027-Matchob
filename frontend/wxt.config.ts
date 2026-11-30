import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';

const frontendModules = fileURLToPath(new URL('./node_modules/', import.meta.url));

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Matchob',
    host_permissions: ['http://localhost/*', 'http://127.0.0.1/*'],
    // storage: chrome.storage.session keeps the parsed resume in memory while the
    // popup is closed. No install warning.
    permissions: ['storage'],
    description: 'AI-powered resume tailoring',
  },
  vite: () => ({
    resolve: {
      // The Data team's parser (../data/pdfParser.ts) imports pdfjs-dist. Resolve it
      // from frontend/node_modules so the build doesn't need `npm ci` in data/.
      alias: { 'pdfjs-dist': `${frontendModules}pdfjs-dist` },
    },
    server: {
      // The popup imports ../data (parser) and ../ai/fixtures (sample suggestions).
      fs: { allow: ['..'] },
    },
  }),
});
