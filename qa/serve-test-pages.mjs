import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.pdf': 'application/pdf' };
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const job = path === '/job' || path.startsWith('/job/');
    const base = job ? join(root, 'demo-site') : join(root, 'qa/overnight-artifacts/mock-web');
    const tail = (job ? path.replace(/^\/job\/?/, '') : path.replace(/^\//, '')) || 'index.html';
    const file = resolve(base, tail);
    if (!file.startsWith(base + '/') && !file.startsWith(base + '\\')) throw new Error('Bad path');
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream'); res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('File not found. Use the exact test URL in the morning guide.'); }
}).listen(5176, '127.0.0.1', () => {
  console.log('Expanded autofill local review: http://127.0.0.1:5176/');
  console.log('Fake application: http://127.0.0.1:5176/job/');
  console.log('This web preview uses sample data and makes no AI calls. Keep this window open.');
});
