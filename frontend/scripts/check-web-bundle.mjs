// Fails if the web build contains extension-only API calls. Shared code must reach
// browser features through '@platform' (platform/web.ts in this build).
// Usage: node scripts/check-web-bundle.mjs .output/web
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? '.output/web';
const PATTERNS = [
  /storage\.session/,
  /runtime\.getURL/,
  /scripting\.executeScript/,
  /tabs\.(create|query)/,
  /sidePanel\.(open|setPanelBehavior)/,
  /action\.setPopup/,
  /chrome\.runtime/,
  /matchob\.openIn/, // the extension-only "Open Matchob in" preference
  // Side-panel UI (features/flow/) must not reach the web app.
  /Open in side panel|Continue in side panel|Open Matchob in/,
];

const hits = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { walk(path); continue; }
    if (!/\.(m?js|html)$/.test(entry.name)) continue;
    const text = readFileSync(path, 'utf8');
    for (const pattern of PATTERNS) if (pattern.test(text)) hits.push(`${relative(root, path)}: ${pattern}`);
  }
};
walk(root);

if (hits.length) {
  console.error(`check-web-bundle: extension-only APIs found in the web build (import them through @platform):\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-web-bundle: ${root} OK (no extension-only APIs).`);
