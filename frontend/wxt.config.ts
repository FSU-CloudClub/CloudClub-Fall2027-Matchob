import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';

const frontendModules = fileURLToPath(new URL('./node_modules/', import.meta.url));

// Pins the extension ID to dgdmadlibgpinhfhppjdfgjgjpbiodpc for every unpacked load, so the
// Cognito callback URL stays the same on every machine:
//   https://dgdmadlibgpinhfhppjdfgjgjpbiodpc.chromiumapp.org/
// This is the PUBLIC half of an RSA-2048 key (base64 DER SubjectPublicKeyInfo); it isn't a
// secret. The ID is the first 32 hex digits of its SHA-256 with 0-9a-f mapped to a-p. The
// private key isn't in the repo and isn't needed to load the extension unpacked.
// Not applied to `--mode mock`, so the mock build keeps its own ID and both can be loaded
// side by side. Remove `key` before uploading to the Chrome Web Store, which assigns its own.
const EXTENSION_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqRwzIkoY5TSs5hG9GOiwPApiFoFfIDVopsY2H+BefakOWys6wxcbO9WWb1WXNBBBXGUTQEr/8pfU8lWqP0MThnmgOksuQGiyAvoN48sq7gNHMXPalF1WKU50NPyBKj5TU7DmqFoMN1/3k6dhnB6oRmbJB6BBPvCnS63Y0gyZh6ivQoZBYEB4AEOcqL3C0LcZovExLf72MHMuaHd1CfiTbDO6a13vO+gI4JXgXtjAF6NcD//U0sDlatIdf8EprxCO04sRd+PT9+9WPdRcyRaDyBOrwAdklYFCuE0yS+VuRiG3AIzKKeJPvZsKy2gol6xVZY6de2n7GCtYX9bGLi6DDQIDAQAB';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: ({ mode }) => ({
    name: 'Matchob',
    ...(mode === 'mock' ? {} : { key: EXTENSION_KEY }),
    // localhost: the local backend (backend/SAMproject/dev.py) and S3Mock.
    // Deployed backend (not the mock build): the three API Gateway APIs (they send no CORS
    // headers, so the extension needs host access to call them), Cognito's token endpoint,
    // and S3 presigned uploads and downloads.
    host_permissions: [
      'http://localhost/*',
      'http://127.0.0.1/*',
      ...(mode === 'mock' ? [] : [
        'https://*.execute-api.us-east-1.amazonaws.com/*',
        'https://*.amazoncognito.com/*',
        'https://*.s3.amazonaws.com/*',
        'https://*.s3.us-east-1.amazonaws.com/*',
      ]),
    ],
    description: 'AI-powered resume tailoring',
    // storage: chrome.storage.session keeps the parsed resume in memory while the
    //   popup is closed.
    // activeTab + scripting (from the Nick_fogarty branch): autofill injects a script
    //   into the current tab only after the user clicks Matchob. No content scripts
    //   are registered, and there's no <all_urls> or tabs permission.
    // identity (not the mock build): chrome.identity.launchWebAuthFlow for Cognito sign-in.
    permissions: ['storage', 'activeTab', 'scripting', ...(mode === 'mock' ? [] : ['identity'])],
  }),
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
