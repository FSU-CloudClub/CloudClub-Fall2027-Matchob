// Actual Chrome scripting APIs, disposable extension copy and synthetic pages only.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { build } from '../frontend/node_modules/vite/dist/node/index.js';
const root = resolve(import.meta.dirname, '..');
const runtime = join(root, 'qa/runtime/native-extension');
const copy = join(runtime, 'extension'); await mkdir(runtime, { recursive: true });
await cp(join(root, 'qa/overnight-artifacts/mock-extension'), copy, { recursive: true });
await build({ configFile: false, root, resolve: { alias: { 'dom-accessibility-api': join(root, 'frontend/node_modules/dom-accessibility-api/dist/index.mjs') } }, define: { 'import.meta.env.WXT_EXPANDED_AUTOFILL': '"true"' }, build: { outDir: copy, emptyOutDir: false, lib: { entry: join(root, 'qa/extension-harness-entry.ts'), formats: ['iife'], name: 'NativeQA', fileName: () => 'native-qa.js' } } });
await writeFile(join(copy, 'native-qa.html'), '<!doctype html><meta charset="utf-8"><script src="native-qa.js"></script>');
const server = createServer(async (req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(req.url === '/unmarked' ? '<!doctype html><label>City<input name="city"></label>' : await readFile(join(root, 'demo-site/index.html'))); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port; const url = `http://127.0.0.1:${port}/`;
const child = spawn(process.env.MATCHOB_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--enable-unsafe-extension-debugging', '--remote-debugging-port=0', `--user-data-dir=${join(runtime, 'profile-' + Date.now())}`, '--host-resolver-rules=MAP application.example.test 127.0.0.1', '--no-proxy-server', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let endpoint = ''; child.stderr.on('data', b => { const m = b.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) endpoint = m[1]; });
const delay = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, label) { const end = Date.now() + 15000; while (Date.now() < end) { const result = await fn(); if (result) return result; await delay(100); } throw new Error(`Timed out: ${label}`); }
let socket; let command; const results = [];
try {
  await until(() => endpoint, 'browser startup'); socket = new WebSocket(endpoint); await new Promise((r,j) => { socket.onopen=r; socket.onerror=j; });
  let sequence = 0; const waiting = new Map();
  socket.onmessage = e => { const m=JSON.parse(e.data); if(!m.id)return; const p=waiting.get(m.id); waiting.delete(m.id); if(m.error)p?.reject(new Error(m.error.message)); else p?.resolve(m.result); };
  command = (method, params={}, sessionId) => new Promise((resolve,reject) => { const id=++sequence; waiting.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})); });
  const { id } = await command('Extensions.loadUnpacked', { path: copy });
  async function page(pageUrl, background=false) {
    const {targetId}=await command('Target.createTarget',{url:pageUrl,background});
    const {sessionId}=await command('Target.attachToTarget',{targetId,flatten:true}); await command('Runtime.enable',{},sessionId);
    const evaluate=async expression => { const r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId); if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text); return r.result.value; };
    await until(()=>evaluate(`document.readyState==='complete'`),'page load'); return {evaluate,sessionId};
  }
  const job = await page(url);
  const panel = await page(`chrome-extension://${id}/native-qa.html`, true);
  await until(()=>panel.evaluate(`!!globalThis.matchobExtensionQA`),'QA extension script');
  const planned = await panel.evaluate(`(async()=>{const q=globalThis.matchobExtensionQA;globalThis.savedDemoScan=await q.scanActivePage();const values={firstname:'Demo',lastname:'User',email:'demo@example.com',phoneNumber:'8505550123',street:'123 Example Lane',city:'North Harbor',state:'FL',postalCode:'32301',school:'Example University',degree:'B.S.',major:'Computer Science',graduation:'2028-05',jobTitle:'Developer',employer:'Example Office',startDate:'2026-01',duties:'Built the form.',skills:'Python, SQL',portfolioUrl:'https://example.com',workAuthorization:'Yes',sponsorship:'No'};globalThis.savedDemoPlan=q.matchApplicationFields(values,savedDemoScan.fields,true).filter(m=>m.status==='matched').map(m=>({fieldId:m.fieldId,value:m.value}));return {marker:savedDemoScan.demoApplication,document:!!savedDemoScan.documentId,count:savedDemoPlan.length};})()`);
  assert.equal(planned.marker,true); assert.equal(planned.document,true); assert.equal(planned.count,20);
  const first = await panel.evaluate(`matchobExtensionQA.fillActivePage(savedDemoPlan,savedDemoScan)`);
  assert.equal(first.filter(r=>r.status==='filled').length,20);
  const repeated = await panel.evaluate(`matchobExtensionQA.fillActivePage(savedDemoPlan,savedDemoScan)`);
  assert.equal(repeated.filter(r=>r.status==='has-value').length,20);
  assert.equal(await job.evaluate(`document.querySelector('#city').value`),'North Harbor');
  assert.equal(await job.evaluate(`document.querySelector('#consent').checked`),false);
  assert.equal(await job.evaluate(`document.querySelector('#resume').files.length`),0);
  results.push({check:'Installed QA extension scans and fills 20 reviewed demo fields through actual Chrome APIs; repeat preserves existing answers',passed:true});
  await command('Page.reload',{},job.sessionId);
  await until(()=>job.evaluate(`document.readyState==='complete'&&document.querySelector('#city')?.value===''`),'application reload');
  const stale=await panel.evaluate(`matchobExtensionQA.fillActivePage(savedDemoPlan,savedDemoScan)`);
  assert.ok(stale.every(r=>r.status==='page-changed'));
  assert.equal(await job.evaluate(`document.querySelector('#city').value`),'');
  results.push({check:'Actual Chrome document binding rejects the old scan after reload',passed:true});
  await page(url+'unmarked');
  const unmarked=await panel.evaluate(`matchobExtensionQA.scanActivePage().then(()=>'',e=>e.message)`);
  assert.match(unmarked,/included sample application only/);
  results.push({check:'Other localhost forms without the sample marker are rejected',passed:true});
  await page(`http://application.example.test:${port}/`);
  const external=await panel.evaluate(`matchobExtensionQA.scanActivePage().then(()=>'',e=>e.message)`);
  assert.match(external,/included sample application only/);
  results.push({check:'External-origin sample copy is rejected without requesting broader host access',passed:true});
  const manifest=JSON.parse(await readFile(join(copy,'manifest.json'),'utf8'));
  assert.equal(manifest.optional_host_permissions,undefined); assert.equal(manifest.permissions.includes('tabs'),false);
  assert.ok(manifest.host_permissions.every(h=>/^http:\/\/(localhost|127\.0\.0\.1)\//.test(h)));
  results.push({check:'Mock build retains only localhost hosts and has no optional all-site or tabs permission',passed:true});
  await writeFile(join(root,'qa/overnight-artifacts/extension-results.json'),JSON.stringify({at:new Date().toISOString(),results},null,2)); console.log(JSON.stringify(results,null,2));
} catch(error) {
  await writeFile(join(root,'qa/overnight-artifacts/extension-results.json'),JSON.stringify({at:new Date().toISOString(),results,error:String(error.stack||error)},null,2)); throw error;
} finally { await command?.('Browser.close').catch(()=>{}); socket?.close(); child.kill(); server.close(); }
