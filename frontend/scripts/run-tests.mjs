// `npm test`: runs `vitest run` (extra arguments are passed through).
//
// On Windows, a terminal can report the working directory with a lowercase drive letter
// ("c:\..."; VS Code's terminal does this). Vitest then loads itself twice, once as
// "c:/..." and once as "C:/...", and every test file fails with "Vitest failed to find the
// current suite". Starting vitest from the same folder with an uppercase drive letter avoids it.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = process.cwd().replace(/^[a-z](?=:)/, (letter) => letter.toUpperCase());
const cli = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url))
  .replace(/^[a-z](?=:)/, (letter) => letter.toUpperCase());

const result = spawnSync(process.execPath, [cli, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
