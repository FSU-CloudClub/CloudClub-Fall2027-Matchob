import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit checks for the frontend's pure logic. Run with `npm test` (scripts/run-tests.mjs),
// not `npx vitest`, on Windows. Not used by the extension or web builds: WXT reads
// wxt.config.ts and the web app reads vite.web.config.ts.

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // Same as the web build: no chrome.* APIs in Node.
      '@platform': here('./platform/web.ts'),
    },
  },
  server: {
    // Tests import ../ai/fixtures (labeled samples).
    fs: { allow: [here('..')] },
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
