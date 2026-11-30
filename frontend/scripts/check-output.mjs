// Fails the build if any file or directory in a build output starts with "_".
// Chromium refuses to load an unpacked extension containing such names
// ("Filenames starting with '_' are reserved for use by the system"); the web
// build is checked too so the two outputs follow one rule.
// Usage: node scripts/check-output.mjs <dir> [<dir> ...]
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('check-output: pass at least one output directory.');
  process.exit(2);
}

let failed = false;
for (const root of dirs) {
  if (!existsSync(root)) {
    console.error(`check-output: ${root} does not exist. Did the build run?`);
    failed = true;
    continue;
  }
  const bad = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.name.startsWith('_')) bad.push(relative(root, path));
      if (entry.isDirectory()) walk(path);
    }
  };
  walk(root);
  if (bad.length) {
    console.error(`check-output: ${root} contains names starting with "_" (Chromium won't load them):\n  ${bad.join('\n  ')}`);
    failed = true;
  } else {
    console.log(`check-output: ${root} OK (no names starting with "_").`);
  }
}
process.exit(failed ? 1 : 0);
