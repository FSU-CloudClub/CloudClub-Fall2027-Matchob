import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../frontend/node_modules/vite/dist/node/index.js';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontend = join(root, 'frontend');
const out = join(root, 'qa/overnight-artifacts');
function build(script, additions) {
  const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `npm run ${script}`], { cwd: frontend, env: { ...process.env, WXT_EXPANDED_AUTOFILL: 'true', WXT_SHOW_TEST_CONTROLS: 'false', ...(additions.WXT_AUTH_ENABLED === 'false' ? { WXT_COGNITO_DOMAIN: '', WXT_COGNITO_CLIENT_ID: '' } : {}), ...additions }, stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) throw new Error(`Build failed: ${script}`);
}
function keep(source, destination) {
  const target = resolve(out, destination);
  if (!['mock-web', 'mock-extension', 'live-extension'].includes(destination) || dirname(target) !== out) throw new Error('Unexpected generated output path');
  mkdirSync(out, { recursive: true });
  // Only the verified generated child folder is replaced; old experiment chunks
  // must not linger in an otherwise clean unpacked extension.
  rmSync(target, { recursive: true, force: true });
  cpSync(join(frontend, '.output', source), target, { recursive: true });
}
// Mock builds work without credentials, network or a cloud account.
build('build:web', { WXT_BACKEND_MODE: 'mock', WXT_SUGGESTIONS_MODE: 'mock', WXT_AUTH_ENABLED: 'false' }); keep('web', 'mock-web');
build('build:mock', { WXT_BACKEND_MODE: 'mock', WXT_SUGGESTIONS_MODE: 'mock', WXT_AUTH_ENABLED: 'false' }); keep('chrome-mv3-mock', 'mock-extension');
// Live mode uses the team's existing local configuration. Never store endpoints,
// tokens or a particular developer's settings in this reusable build helper.
if (process.argv.includes('--live')) {
  const configured = { ...loadEnv('production', frontend, 'WXT_'), ...process.env };
  const keys = ['WXT_COGNITO_DOMAIN', 'WXT_COGNITO_CLIENT_ID', 'WXT_PROFILE_API_URL', 'WXT_RESUMES_API_URL', 'WXT_SUGGESTIONS_API_URL'];
  const missing = keys.filter(key => !configured[key]);
  if (missing.length) throw new Error(`Configure these in frontend/.env.local before --live: ${missing.join(', ')}`);
  build('build', { ...Object.fromEntries(keys.map(key => [key, configured[key]])), WXT_BACKEND_MODE: 'api', WXT_SUGGESTIONS_MODE: 'api', WXT_AUTH_ENABLED: 'true' });
  keep('chrome-mv3', 'live-extension');
}
console.log(`Testing builds saved in ${out}. Nothing was uploaded or deployed.`);
