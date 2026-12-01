import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { rolldown } from '../frontend/node_modules/rolldown/dist/index.mjs';
import { build as viteBuild } from '../frontend/node_modules/vite/dist/node/index.js';
import react from '../frontend/node_modules/@vitejs/plugin-react/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = join(root, 'qa/runtime');
const output = join(root, 'qa/overnight-artifacts');
await mkdir(runtime, { recursive: true }); await mkdir(output, { recursive: true });
const bundle = await rolldown({ input: join(root, 'qa/browser-harness-entry.ts'), resolve: { alias: { 'dom-accessibility-api': join(root, 'frontend/node_modules/dom-accessibility-api/dist/index.mjs') } } });
await bundle.write({ file: join(runtime, 'harness.js'), format: 'iife' }); await bundle.close();
const script = await readFile(join(runtime, 'harness.js'), 'utf8');
await viteBuild({ configFile: false, root, plugins: [react()], resolve: { alias: { '@platform': join(root, 'frontend/platform/web.ts'), 'dom-accessibility-api': join(root, 'frontend/node_modules/dom-accessibility-api/dist/index.mjs'), 'react-dom': join(root, 'frontend/node_modules/react-dom'), react: join(root, 'frontend/node_modules/react') } },
  define: { 'import.meta.env.WXT_BACKEND_MODE': '"mock"', 'import.meta.env.WXT_AUTH_ENABLED': '"false"', 'process.env.NODE_ENV': '"production"' },
  build: { outDir: join(runtime, 'panel'), emptyOutDir: true, lib: { entry: join(root, 'qa/panel-harness-entry.tsx'), formats: ['iife'], name: 'PanelTest', cssFileName: 'PanelTest', fileName: () => 'panel.js' } } });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.pdf': 'application/pdf' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/panel/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end('<html><head><meta charset="UTF-8"><link rel="stylesheet" href="/panel/style.css"></head><body style="margin:0;display:grid;grid-template-columns:380px 1fr"><div id="root" style="height:100vh;overflow:auto"></div><iframe src="/job/" style="width:100%;height:100vh;border:0"></iframe><script src="/panel/panel.js"></script></body></html>'); return; }
    if (url.pathname.startsWith('/panel/')) { const name = url.pathname.endsWith('.css') ? 'PanelTest.css' : 'panel.js'; const content = await readFile(join(runtime, 'panel', name)); res.setHeader('Content-Type', name.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(content); return; }
    const base = url.pathname.startsWith('/app/') ? join(root, 'qa/overnight-artifacts/mock-web') : join(root, 'demo-site');
    const rel = decodeURIComponent(url.pathname.replace(/^\/(app|job)\/?/, '')) || 'index.html';
    const file = resolve(base, rel);
    if (!file.startsWith(base + '/') && !file.startsWith(base + '\\')) throw new Error('Bad path');
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('Not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const chrome = process.env.MATCHOB_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(runtime, 'chrome-profile')}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--window-size=1280,1000', 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let endpoint = '';
child.stderr.on('data', chunk => { const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) endpoint = m[1]; });
const delay = ms => new Promise(r => setTimeout(r, ms));
async function until(test, label, timeout = 15000) { const stop = Date.now() + timeout; while (Date.now() < stop) { if (await test()) return; await delay(100); } throw new Error(`Timed out: ${label}`); }
const results = [];
let socket; let closeBrowser; let lastPage;
try {
  await until(() => endpoint, 'Chrome startup');
  socket = new WebSocket(endpoint); await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });
  let serial = 0; const waiting = new Map();
  socket.onmessage = e => { const m = JSON.parse(e.data); if (!m.id) return; const p = waiting.get(m.id); waiting.delete(m.id); if (m.error) p?.reject(new Error(m.error.message)); else p?.resolve(m.result); };
  const command = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++serial; waiting.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  closeBrowser = () => command('Browser.close');
  async function page(url) {
    const { targetId } = await command('Target.createTarget', { url });
    const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
    await command('Runtime.enable', {}, sessionId); await command('Page.enable', {}, sessionId);
    const evaluate = async (expression, contextId) => {
      const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) }, sessionId);
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result?.value;
    };
    await until(() => evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === "complete"`), 'page load');
    lastPage = { sessionId, evaluate, screenshot: async name => { const { data } = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); await writeFile(join(output, name), Buffer.from(data, 'base64')); } };
    return lastPage;
  }
  const job = await page(`${origin}/job/`);
  const frame = await command('Page.getFrameTree', {}, job.sessionId);
  const { executionContextId } = await command('Page.createIsolatedWorld', { frameId: frame.frameTree.frame.id, worldName: 'matchob-autofill-test' }, job.sessionId);
  await job.evaluate(script, executionContextId);
  const native = await job.evaluate(`(() => {
    const t = window.__matchobTest;
    const values = { firstname:'Test',lastname:'Applicant',preferredName:'T',email:'test@example.com',phoneNumber:'8505550123',street:'123 Example Lane',city:'Tallahassee',state:'FL',postalCode:'03210',school:'Example University',degree:'B.S.',major:'Computer Science',graduation:'2028-05',jobTitle:'Assistant',employer:'Example Office',startDate:'2025-08',endDate:'2025-12',duties:'Helped migrate reports.',skills:'Python, SQL',linkedinUrl:'https://linkedin.com/in/example',githubUrl:'https://github.com/example',portfolioUrl:'https://example.com',coverLetter:'User supplied letter.',workAuthorization:'Yes',sponsorship:'No' };
    let submitted=0; document.querySelector('form').addEventListener('submit',()=>submitted++);
    const scan=t.scanDocument(); const plan=t.matchApplicationFields(values,scan.fields,true).filter(m=>m.status==='matched').map(m=>({fieldId:m.fieldId,value:m.value}));
    const first=t.fillDocument(plan,scan.scanId); const second=t.fillDocument(plan,scan.scanId);
    return { planned:plan.length,filled:first.filter(o=>o.status==='filled').length,secondSkipped:second.filter(o=>o.status==='has-value').length,state:document.querySelector('#state').value,degree:document.querySelector('#degree').value,month:document.querySelector('#graduation').value,authorized:document.querySelector('input[value="yes"]').checked,consent:document.querySelector('#consent').checked,resume:document.querySelector('#resume').files.length,salary:document.querySelector('#salary').value,gender:document.querySelector('#gender').value,submitted };
  })()`, executionContextId);
  assert.equal(native.planned, 25); assert.equal(native.filled, 25); assert.equal(native.secondSkipped, 25);
  assert.equal(native.state, 'Florida'); assert.equal(native.degree, "Bachelor's"); assert.equal(native.month, '2028-05');
  assert.equal(native.authorized, true); assert.equal(native.consent, false); assert.equal(native.resume, 0); assert.equal(native.salary, ''); assert.equal(native.gender, ''); assert.equal(native.submitted, 0);
  results.push({ check: 'real Chrome isolated-world native form fill and no overwrite', passed: true, evidence: native });
  const stale = await job.evaluate(`(() => { document.querySelector('#city').value=''; const s=window.__matchobTest.scanDocument(); const id=s.fields.find(f=>f.name==='city').id; history.pushState({},'',location.href); return window.__matchobTest.fillDocument([{fieldId:id,value:'Wrong'}],s.scanId)[0].status; })()`, executionContextId);
  assert.equal(stale, 'page-changed'); results.push({ check: 'same URL SPA navigation invalidates scan', passed: true });
  await job.screenshot('native-filled-form.png');

  const app = await page(`${origin}/app/`);
  // Exercise the merged privacy behavior on the redesigned landing before seeding a profile.
  await until(() => app.evaluate(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='I understand and agree')`), 'privacy notice');
  await app.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='I understand and agree').click()`);
  await until(() => app.evaluate(`!!document.querySelector('.profile-form input')`), 'new profile form');
  await app.evaluate(`const e=document.querySelector('.profile-form input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Draft survives');e.dispatchEvent(new Event('input',{bubbles:true}));`);
  await app.evaluate(`Array.from(document.querySelectorAll('.web-nav__sections button')).find(b=>b.textContent==='Privacy & data').click()`);
  await until(() => app.evaluate(`!!document.querySelector('.privacy-screen .privacy-actions')`), 'privacy before profile creation');
  await app.evaluate(`document.querySelector('.privacy-screen .privacy-actions button').click()`);
  assert.equal(await app.evaluate(`document.querySelector('.profile-form input').value`), 'Draft survives');
  assert.equal(await app.evaluate(`document.querySelector('.profile-form input').getClientRects().length > 0`), true);
  assert.equal(await app.evaluate(`Array.from(document.querySelectorAll('.profile-form label')).some(l=>/^Age\\b/.test(l.textContent))`), false);
  results.push({ check: 'redesigned landing preserves unfinished profile through Privacy and has no Age field', passed: true });
  // Seed only a fictional local profile. Upload and PDF parsing still use the product UI.
  await app.evaluate(`(async () => {
    localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('matchob.privacyAccepted',JSON.stringify({version:'2026-12-expanded-1'}));
    localStorage.setItem('matchob.flowStep.v1','1');
    localStorage.setItem('matchob.flowDraft.v1',JSON.stringify({jobDescription:{title:'Software Engineering Intern',company:'Fictional test',text:'Experience writing Python scripts to automate data work'},supportingContext:''}));
    const db=await new Promise((r,j)=>{const q=indexedDB.open('matchob-mock-backend',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    await new Promise((r,j)=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put({userId:'local-test',firstname:'Demo',lastname:'User',email:'demo@example.com',phoneNumber:'8505550123',year:'junior',major:'Computer Science',websites:[]},'profile');tx.oncomplete=r;tx.onerror=j});db.close();
  })()`);
  await command('Page.reload', {}, app.sessionId);
  const text = () => app.evaluate('document.body.innerText');
  await until(async () => (await text()).includes('Resume Vault'), 'Vault UI');
  await app.evaluate(`document.querySelector('.web-nav__brand').click()`);
  await until(() => app.evaluate(`!!document.querySelector('.web-hero')`), 'redesigned hero');
  await app.screenshot('combined-landing-light.png');
  await app.evaluate(`document.querySelector('.theme-toggle').click()`);
  await until(() => app.evaluate(`document.documentElement.dataset.theme === 'dark'`), 'dark theme toggle');
  await app.screenshot('combined-landing-dark.png');
  await app.evaluate(`document.querySelector('.theme-toggle').click();Array.from(document.querySelectorAll('.web-nav__sections button')).find(b=>b.textContent==='Resumes').click()`);
  const fixtures = ['alex', 'jordan', 'casey', 'morgan', 'sam'];
  for (const name of fixtures) {
    await app.evaluate(`document.querySelectorAll('.web-steps button')[1].click()`);
    await until(async () => (await text()).includes('Resume Vault'), 'Vault');
    await app.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Upload new').click()`);
    await until(() => app.evaluate(`!!document.querySelector('input[type=file]')`), 'upload chooser');
    const { root: dom } = await command('DOM.getDocument', {}, app.sessionId);
    const { nodeId } = await command('DOM.querySelector', { nodeId: dom.nodeId, selector: 'input[type=file]' }, app.sessionId);
    const fixturePath = ['casey', 'morgan'].includes(name) ? `qa/expanded-fixtures/${name}.pdf` : `ai/fixtures/resumes/${name}.pdf`;
    await command('DOM.setFileInputFiles', { nodeId, files: [join(root, fixturePath)] }, app.sessionId);
    await until(async () => (await text()).includes(`Uploaded ${name}.pdf`), `${name} PDF parse`, 30000);
    const resume = await app.evaluate(`JSON.parse(sessionStorage.getItem('matchob.currentResume') || 'null')`);
    assert.ok(resume?.text.includes('EDUCATION')); assert.ok(resume.sections.length >= 4);
    results.push({ check: `Chrome product PDF upload and parse ${name}`, passed: true, pages: resume.source.pageCount, sections: resume.sections.length });
    await app.evaluate(`document.querySelectorAll('.web-steps button')[6].click()`);
    await until(async () => (await text()).includes('Review your application details'), 'expanded review');
    await until(() => app.evaluate(`document.querySelectorAll('.af-expanded-fields input').length > 0`), 'loaded review');
    assert.equal(await app.evaluate(`document.querySelector('.af-expanded-fields input').value`), 'Demo');
    const expectedJobs = name === 'casey' ? 2 : name === 'morgan' ? 1 : 3;
    assert.equal(await app.evaluate(`document.querySelectorAll('.af-choice select')[1].options.length`), expectedJobs);
    if (name === 'casey') {
      assert.equal(await app.evaluate(`document.querySelectorAll('.af-choice select')[0].options.length`), 3);
      const dateValues = await app.evaluate(`Array.from(document.querySelectorAll('input[type=month]')).map(i=>i.value)`);
      assert.deepEqual(dateValues, ['', '', '']);
    }
    if (name === 'morgan') assert.equal(await app.evaluate(`document.querySelectorAll('.af-choice select')[0].options.length`), 1);
    results.push({ check: `review parsed ${name} candidates without inventing dates or records`, passed: true });
  }
  // Hidden testing scenarios must not put the new dashboard on a different saved review.
  await app.evaluate(`localStorage.setItem('matchob.mockScenario',JSON.stringify('unsupported'));document.querySelectorAll('.web-steps button')[5].click()`);
  await until(() => app.evaluate(`document.querySelectorAll('.rec-card').length === 4`), 'default review despite a hidden saved scenario');
  await app.evaluate(`Array.from(document.querySelector('.rec-card').querySelectorAll('button')).find(b=>b.textContent==='Accept').click()`);
  await until(() => app.evaluate(`document.body.innerText.includes('1 accepted')`), 'accepted suggestion');
  await app.evaluate(`document.querySelector('.web-nav__brand').click()`);
  await until(() => app.evaluate(`document.querySelector('.donut__value')?.textContent === '1/4'`), 'dashboard matches saved review');
  assert.equal(await app.evaluate(`document.querySelector('.web-float__head .web-tag').textContent`), 'Sample data');
  results.push({ check: 'redesign dashboard matches the review decisions and ignores hidden saved testing scenarios', passed: true });
  await app.evaluate(`document.querySelectorAll('.web-steps button')[6].click()`);
  await until(() => app.evaluate(`!!document.querySelector('.af-expanded-fields input')`), 'return to expanded review');
  // Editing and choosing records are actual React UI events.
  await app.evaluate(`document.querySelectorAll('.af-review-group').forEach(d=>d.open=true); const s=document.querySelectorAll('.af-choice select')[1]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,s.options[1].value);s.dispatchEvent(new Event('change',{bubbles:true}));`);
  await until(() => app.evaluate(`document.querySelectorAll('.af-expanded-fields input')[13].value !== ''`), 'job selection');
  await app.evaluate(`document.querySelector('.af-confirm input').click()`);
  assert.equal(await app.evaluate(`document.querySelector('.af-confirm input').checked`), true);
  await app.evaluate(`const e=document.querySelector('.af-expanded-fields input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Changed');e.dispatchEvent(new Event('input',{bubbles:true}));`);
  await until(() => app.evaluate(`document.querySelector('.af-confirm input').checked === false`), 'edit clears review');
  await until(() => app.evaluate(`JSON.parse(sessionStorage.getItem('matchob.applicationDraft.v1') || 'null')?.values.firstname === 'Changed'`), 'session draft save');
  assert.equal(await app.evaluate(`localStorage.getItem('matchob.applicationDraft.v1')`), null);
  await command('Page.reload', {}, app.sessionId);
  await until(() => app.evaluate(`document.querySelector('.af-expanded-fields input')?.value === 'Changed'`), 'draft restored');
  assert.equal(await app.evaluate(`document.querySelector('.af-confirm input').checked`), false);
  await command('Emulation.setDeviceMetricsOverride', { width: 360, height: 1100, deviceScaleFactor: 1, mobile: false }, app.sessionId);
  await app.screenshot('review-360.png');
  const overflow = await app.evaluate('document.documentElement.scrollWidth > innerWidth'); assert.equal(overflow, false);
  results.push({ check: 'actual review UI edit invalidates approval, session restore requires review, no persistent draft, 360px layout', passed: true });
  const themes = [];
  for (const theme of ['light','dark']) {
    await app.evaluate(`if(document.documentElement.dataset.theme!==${JSON.stringify(theme)})document.querySelector('.theme-toggle').click()`);
    await until(() => app.evaluate(`document.documentElement.dataset.theme===${JSON.stringify(theme)}`), 'review theme toggle');
    const appearance = await app.evaluate(`(() => { const e=document.querySelector('.af-expanded-fields input'); const s=getComputedStyle(e); const root=getComputedStyle(document.documentElement); return {theme:document.documentElement.dataset.theme,background:s.backgroundColor,ink:s.color,radius:s.borderRadius,expectedRadius:root.getPropertyValue('--radius-md').trim(),accent:root.getPropertyValue('--accent').trim(),overflow:document.documentElement.scrollWidth>innerWidth,sharedControl:e.classList.contains('field-control')}; })()`);
    assert.equal(appearance.radius, appearance.expectedRadius); assert.equal(appearance.sharedControl, true); assert.equal(appearance.overflow, false);
    assert.ok(appearance.accent); themes.push(appearance);
    await app.screenshot(`combined-review-360-${theme}.png`);
  }
  results.push({ check: 'expanded fields use the redesign shared controls and theme tokens in light and dark at 360px', passed: true, evidence: themes });
  await app.evaluate(`document.querySelector('.theme-toggle').click()`);
  const currentResume = await app.evaluate(`JSON.parse(sessionStorage.getItem('matchob.currentResume'))`);
  const panel = await page(`${origin}/panel/`);
  await until(() => panel.evaluate(`!!window.mountPanelTest && document.querySelector('iframe').contentDocument?.readyState === 'complete'`), 'panel harness load');
  await panel.evaluate(`sessionStorage.setItem('matchob.currentResume',${JSON.stringify(JSON.stringify(currentResume))});document.querySelector('iframe').contentWindow.eval(${JSON.stringify(script)});window.mountPanelTest();`);
  await until(() => panel.evaluate(`document.querySelectorAll('.af-expanded-fields input').length > 0`), 'panel review load');
  assert.equal(await panel.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Scan this page').disabled`), true);
  await panel.evaluate(`document.querySelectorAll('.af-review-group').forEach(d=>d.open=true);
    const fields={ 'Street address':'123 Example Lane','ZIP code':'03210','Portfolio website':'https://example.com','Preferred name':'D' };
    for(const label of document.querySelectorAll('.af-expanded-fields label')) {const key=label.querySelector('span').textContent;if(fields[key]){const e=label.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,fields[key]);e.dispatchEvent(new Event('input',{bubbles:true}));}}
    const exp=document.querySelectorAll('.af-choice select')[1];Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(exp,exp.options[1].value);exp.dispatchEvent(new Event('change',{bubbles:true}));
    for(const label of document.querySelectorAll('.af-expanded-fields label')) {const key=label.querySelector('span').textContent;if(key==='Authorized to work in the United States'||key==='Need visa sponsorship'){const e=label.querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,key.startsWith('Authorized')?'Yes':'No');e.dispatchEvent(new Event('change',{bubbles:true}));}}
  `);
  await panel.evaluate(`document.querySelector('.af-confirm input').click()`);
  await panel.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Scan this page').click()`);
  await until(() => panel.evaluate(`document.body.innerText.includes('Ready to fill')`), 'panel scan');
  const beforeEligible = await panel.evaluate(`Number(document.querySelectorAll('.af-card h3 span')[0].textContent)`);
  await panel.evaluate(`Array.from(document.querySelectorAll('.af-confirm')).find(l=>l.textContent.includes('eligibility answers')).querySelector('input').click()`);
  await until(() => panel.evaluate(`Number(document.querySelectorAll('.af-card h3 span')[0].textContent) === ${beforeEligible + 2}`), 'eligibility confirmation adds two fields');
  for (const width of [280,360,400]) {
    await panel.evaluate(`document.body.style.gridTemplateColumns='${width}px 1fr'`);
    const answers = await panel.evaluate(`Array.from(document.querySelectorAll('.af-row')).filter(r=>/authorized to work|visa sponsorship/i.test(r.textContent)).map(row=>{const value=row.querySelector('strong');const range=document.createRange();range.selectNodeContents(value);return {answer:value.textContent,lines:range.getClientRects().length,overflow:row.scrollWidth>row.clientWidth};})`);
    assert.equal(answers.length, 2);
    assert.ok(answers.every(a => a.lines === 1 && !a.overflow), JSON.stringify({width,answers}));
  }
  await panel.evaluate(`document.body.style.gridTemplateColumns='360px 1fr';Array.from(document.querySelectorAll('.af-row')).find(r=>/authorized to work/i.test(r.textContent)).scrollIntoView({block:'end'})`);
  await panel.screenshot('ready-answers-fixed.png');
  results.push({ check: 'eligibility yes and no stay on one line beside long questions at 280px, 360px and 400px', passed: true });
  await panel.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.startsWith('Fill ')&&b.textContent.endsWith(' fields')).click()`);
  await until(() => panel.evaluate(`document.body.innerText.includes('Nothing was submitted.')`), 'panel filled');
  const actual = await panel.evaluate(`(()=>{const d=document.querySelector('iframe').contentDocument;return { firstname:d.querySelector('#first-name').value,employer:d.querySelector('#employer').value,state:d.querySelector('#state').value,authorized:d.querySelector('input[value=yes]').checked,consent:d.querySelector('#consent').checked,resume:d.querySelector('#resume').files.length,results:document.querySelector('.af-card [role=status]')?.textContent }})()`);
  assert.equal(actual.firstname, 'Demo'); assert.equal(actual.employer, 'NHSU Campus Tech Services'); assert.equal(actual.state, 'Florida'); assert.equal(actual.authorized, true); assert.equal(actual.consent, false); assert.equal(actual.resume, 0);
  results.push({ check: 'expanded panel review scan per-application eligibility confirmation and native fill with local adapter', passed: true, evidence: actual });
  await panel.screenshot('panel-filled-preview.png');
  for (const width of [280,360]) {
    await panel.evaluate(`document.body.style.gridTemplateColumns='${width}px 1fr';if(document.documentElement.dataset.theme!=='dark')document.querySelector('.theme-toggle').click()`);
    const fits = await panel.evaluate(`document.querySelector('#root').scrollWidth <= document.querySelector('#root').clientWidth`);
    assert.equal(fits, true); await panel.screenshot(`combined-panel-${width}-dark.png`);
  }
  results.push({ check: 'expanded panel uses the redesign in dark mode without overflow at 280px and 360px', passed: true });
  await panel.evaluate(`document.body.style.gridTemplateColumns='360px 1fr';window.setPanelTestSurface('popup')`);
  await until(() => panel.evaluate(`!document.querySelector('.popup').classList.contains('sidepanel')`), 'popup frame');
  const popupFit = await panel.evaluate(`(()=>{const el=document.querySelector('.popup');const band=document.querySelector('.app-band');const items=[...band.querySelectorAll('button,.brand-mark,.brand-name')].map(e=>e.getBoundingClientRect());let overlap=false;for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){const a=items[i],b=items[j];if(Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top))overlap=true;}return { width:el.clientWidth,contentWidth:el.scrollWidth,bandWidth:band.clientWidth,bandContent:band.scrollWidth,containerWidth:document.querySelector('#root').clientWidth,overlap };})()`);
  assert.ok(popupFit.contentWidth <= popupFit.width, JSON.stringify(popupFit));
  assert.ok(popupFit.bandContent <= popupFit.bandWidth, JSON.stringify(popupFit));
  assert.ok(popupFit.width <= popupFit.containerWidth, JSON.stringify(popupFit));
  assert.equal(popupFit.overlap, false);
  await panel.screenshot('combined-popup-signed-in.png');
  results.push({ check: 'redesigned signed-in popup fits both sign out and side-panel controls at 360px', passed: true, evidence: popupFit });
  await panel.evaluate(`window.setPanelFillFailure(true);Array.from(document.querySelectorAll('button')).find(b=>b.textContent.startsWith('Fill ')).click()`);
  await until(() => panel.evaluate(`document.body.innerText.includes('Test page could not be read.')`), 'failed fill message');
  assert.equal(await panel.evaluate(`document.querySelector('.af-card [role=status]') === null`), true);
  results.push({ check: 'failed fill clears the previous success result', passed: true });
  await panel.evaluate(`window.setPanelFillFailure(false);Array.from(document.querySelectorAll('button')).find(b=>b.textContent.startsWith('Fill ')).click()`);
  await until(() => panel.evaluate(`document.querySelector('.af-card [role=status]')?.textContent.includes('0 filled.')`), 'repeat fill result');
  await panel.evaluate(`document.querySelector('iframe').contentWindow.location.reload()`);
  await until(() => panel.evaluate(`document.body.innerText.includes('The application page changed.')`), 'reload invalidation');
  assert.equal(await panel.evaluate(`document.body.innerText.includes('Ready to fill') || !!document.querySelector('.af-card [role=status]')`), false);
  assert.equal(await panel.evaluate(`document.querySelector('iframe').contentDocument.querySelector('#city').value`), '');
  results.push({ check: 'reloading the application clears the displayed scan and past fill result in the panel harness', passed: true });
  await panel.evaluate(`document.querySelector('iframe').contentWindow.eval(${JSON.stringify(script)});Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Scan this page').click()`);
  await until(() => panel.evaluate(`document.body.innerText.includes('Ready to fill')`), 'fresh scan after reload');
  await panel.evaluate(`Array.from(document.querySelectorAll('.af-confirm')).find(l=>l.textContent.includes('eligibility answers')).querySelector('input').click()`);
  await until(() => panel.evaluate(`Array.from(document.querySelectorAll('.af-confirm')).some(l=>l.textContent.includes('eligibility answers')&&l.querySelector('input').checked)`), 'reconfirm eligibility after reload');
  await panel.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Scan again').click()`);
  await until(() => panel.evaluate(`Array.from(document.querySelectorAll('.af-confirm')).some(l=>l.textContent.includes('eligibility answers')&&!l.querySelector('input').checked)`), 'rescan clears eligibility confirmation');
  results.push({ check: 'rescanning requires fresh eligibility confirmation', passed: true });
  // Reproduce the review screen after sign-out has removed the selected resume.
  await command('Emulation.clearDeviceMetricsOverride', {}, app.sessionId);
  await app.evaluate(`sessionStorage.removeItem('matchob.currentResume');sessionStorage.removeItem('matchob.applicationDraft.v1')`);
  await command('Page.reload', {}, app.sessionId);
  await until(() => app.evaluate(`document.body.innerText.includes('No resume selected')`), 'missing resume recovery notice');
  assert.equal(await app.evaluate(`document.querySelector('.af-expanded-fields input')?.value`), 'Demo');
  await app.screenshot('resume-selection-recovery.png');
  await app.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Choose a resume').click()`);
  await until(() => app.evaluate(`!!document.querySelector('#resume-context-select')`), 'resume shortcut opens picker');
  assert.ok(await app.evaluate(`document.querySelector('#resume-context-select').options.length > 1`));
  results.push({ check: 'missing resume notice preserves profile contacts and its shortcut opens the saved resume picker', passed: true });
  await writeFile(join(output, 'browser-results.json'), JSON.stringify({ at: new Date().toISOString(), browser: 'headless Chrome', results }, null, 2));
  console.log(JSON.stringify(results, null, 2));
  await command('Browser.close');
} catch (error) {
  if (lastPage) { await lastPage.screenshot('browser-failure.png').catch(() => {}); await writeFile(join(output, 'browser-failure.txt'), await lastPage.evaluate('document.body.innerText').catch(String)); }
  await writeFile(join(output, 'browser-results.json'), JSON.stringify({ at: new Date().toISOString(), results, error: String(error.stack || error) }, null, 2));
  console.error(error); process.exitCode = 1;
} finally {
  if (socket?.readyState === 1) await closeBrowser?.().catch(() => {});
  socket?.close(); child.kill(); server.close();
}
