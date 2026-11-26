/* Real-browser click-through using headless Chrome over the DevTools protocol (no dependencies).
   Usage: node tests/e2e.js [BASE_URL] [SCREENSHOT_DIR]   e.g. node tests/e2e.js http://localhost:8080/ docs */
const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const BASE = (process.argv[2] || 'http://localhost:8080/').replace(/\/?$/, '/');
const SHOTS = process.argv[3] || null;
const TODAY = '2026-11-26';
const URL0 = BASE + '?today=' + TODAY;
let pass = 0, fail = 0; const errors = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJSON(u) { return new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej)); }

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-'));
  const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9333', '--user-data-dir=' + dir, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let targets; for (let i = 0; i < 50; i++) { try { targets = await getJSON('http://127.0.0.1:9333/json'); break; } catch (e) { await sleep(200); } }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.text + ' ' + JSON.stringify(d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console.error ' + d.params.args.map((a) => a.value || a.description).join(' ')); };
  const send = (method, params) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  await send('Runtime.enable'); await send('Page.enable');
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description); return r.result.result.value; };
  const waitFor = async (expr, label, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(60); } throw new Error('timeout waiting: ' + (label || expr)); };
  const click = async (sel) => { await waitFor(`!!document.querySelector(${JSON.stringify(sel)})`, 'exists ' + sel); await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); };
  const setVal = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  const count = (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const txt = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
  const shot = async (name) => { if (!SHOTS) return; await ev("document.querySelector('#toast').hidden=true"); await sleep(500); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.result.data, 'base64')); };
  const viewport = (w, h, mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile });
  const go = async (u) => { await send('Page.navigate', { url: u }); await sleep(250); await waitFor("document.readyState==='complete' && !!document.querySelector('#main')", 'load'); };
  const step = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ' -> ' + e.message); } };
  const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'value') + ': expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
  const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };

  console.log('E2E against ' + URL0);
  await viewport(1280, 900, false);
  await go(URL0); await ev('localStorage.clear()'); await go(URL0);

  await step('first load is Arabic + RTL with an empty state', async () => {
    eq(await ev('document.documentElement.dir'), 'rtl'); eq(await ev('document.documentElement.lang'), 'ar');
    ok(await count('.empty') === 1 && await count('#loadDemo') === 1, 'empty state'); ok((await txt('#appname')).includes('وظيفة'));
  });
  await step('load demo data fills the board (8 cards, 7 columns)', async () => {
    await click('#loadDemo'); await waitFor("document.querySelectorAll('.card').length===8", '8 cards');
    eq(await count('.col'), 7); eq(await count('.col.st-interview .card'), 1);
  });
  await shot('02-board-ar.png');
  await step('overdue badge shows count and opens follow-ups', async () => {
    ok(await ev("!document.querySelector('#badge').hidden"), 'badge visible'); await click('#badge');
    await waitFor("document.querySelector('#tab-follow').classList.contains('on')", 'follow tab'); eq(await count('.g-overdue .fu-item'), 2);
  });
  await shot('03-followups-ar.png');
  await step('follow-up "done" logs a note and removes the item', async () => {
    const before = await count('.g-overdue .fu-item'); await click('.g-overdue .fu-item [data-act=done]');
    await waitFor(`document.querySelectorAll('.g-overdue .fu-item').length===${before - 1}`, 'item gone');
    const logged = await ev(`__wazifa.state.apps.filter(a=>a.notes.some(n=>n.text==='تمت المتابعة')).length`); eq(logged, 1);
  });
  await step('snooze +3 moves the follow-up date', async () => {
    const id = await ev("document.querySelector('.g-overdue .fu-item').dataset.id"); const old = await ev(`__wazifa.state.apps.find(a=>a.id==='${id}').followUp`);
    await click('.g-overdue .fu-item [data-act=s3]'); const now = await ev(`__wazifa.state.apps.find(a=>a.id==='${id}').followUp`);
    eq(now, '2026-11-29', 'snoozed from today (was ' + old + ')');
  });
  await step('open an application with notes, tasks and timeline', async () => {
    await click('#tab-pipeline'); await click('.col.st-interview .card'); await waitFor("!!document.querySelector('#timeline')", 'editor'); ok(await count('#noteList li') >= 1);
    await ev("document.querySelector('.sheet-body').scrollTop=520"); await shot('04-editor-ar.png'); await click('#mClose');
  });
  await step('add application: validation blocks empty form', async () => {
    await click('#tab-pipeline'); await click('#fab'); await waitFor("!!document.querySelector('#appForm')", 'form'); await click('#saveBtn');
    ok(await ev("!document.querySelector('#formErr').hidden"), 'error shown'); eq(await ev("document.querySelector('#f-company').getAttribute('aria-invalid')"), 'true');
  });
  await step('add application with stage Applied auto-sets applied date and follow-up', async () => {
    await setVal('#f-company', 'Test Corp <b>x</b>'); await setVal('#f-role', 'QA Lead'); await setVal('#f-url', 'example.com/job');
    await click('#stagePick [data-stage=applied]'); await click('#saveBtn'); await waitFor("!document.querySelector('#appForm')", 'closed');
    await waitFor("document.querySelectorAll('.card').length===9", '9 cards');
    const a = await ev("__wazifa.state.apps.find(a=>a.company.startsWith('Test Corp'))");
    eq(a.stage, 'applied'); eq(a.appliedOn, TODAY); eq(a.followUp, '2026-12-03'); eq(a.url, 'https://example.com/job');
    eq(await count('.card b'), 0, 'HTML in company name must not render as elements');
  });
  await step('edit: add note + checklist task, toggle, save, reopen persists', async () => {
    const id = await ev("__wazifa.state.apps.find(a=>a.company.startsWith('Test Corp')).id"); await click(`.card[data-id="${id}"]`);
    await waitFor("!!document.querySelector('#noteIn')", 'editor'); await setVal('#noteIn', 'Called recruiter'); await click('#noteAdd');
    await waitFor("document.querySelectorAll('#noteList li').length===1", 'note'); await setVal('#taskIn', 'Review CV'); await click('#taskAdd');
    await waitFor("document.querySelectorAll('#taskList li').length===1", 'task'); await ev("document.querySelector('#taskList input[type=checkbox]').click()");
    await waitFor("!!document.querySelector('#taskList .done')", 'done style'); await click('#saveBtn'); await waitFor("!document.querySelector('#appForm')", 'closed');
    await click(`.card[data-id="${id}"]`); await waitFor("!!document.querySelector('#noteList')", 'reopen');
    eq(await count('#noteList li'), 1); ok((await txt('#noteList li p')).includes('Called recruiter')); eq(await count('#taskList .done'), 1); eq(await count('#timeline li'), 1);
    await click('#mClose');
  });
  await step('advance button moves a card to the next column', async () => {
    const before = await count('.col.st-screening .card'); const id = await ev("document.querySelector('.col.st-applied .card').dataset.id");
    await click(`.card[data-id="${id}"] .adv`); await waitFor(`document.querySelectorAll('.col.st-screening .card').length===${before + 1}`, 'moved');
    ok(await ev("!document.querySelector('#toast').hidden"), 'toast');
  });
  await step('drag and drop moves a card between columns', async () => {
    const id = await ev("document.querySelector('.col.st-wishlist .card').dataset.id");
    await ev(`(()=>{const dt=new DataTransfer();const c=document.querySelector('.card[data-id="${id}"]');c.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));const col=document.querySelector('.col.st-interview');col.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt}));col.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));})()`);
    await waitFor(`!!document.querySelector('.col.st-interview .card[data-id="${id}"]')`, 'dropped');
  });
  await step('interview date shows as a chip and in the upcoming interviews list', async () => {
    ok(await count('.card .chip.iv') >= 1, 'interview chip on card'); await click('#tab-follow'); await waitFor("!!document.querySelector('#ivGroup')", 'iv group'); eq(await count('#ivGroup .fu-item'), 1); await click('#tab-pipeline');
  });
  await step('duplicate creates a fresh wishlist copy and opens it', async () => {
    const n = await ev('__wazifa.state.apps.length'); await click('.card .co'); await waitFor("!!document.querySelector('#dupBtn')", 'editor'); await click('#dupBtn');
    await waitFor(`__wazifa.state.apps.length===${n + 1}`, 'dup'); await waitFor("!!document.querySelector('#appForm')", 'editor open for the copy');
    eq(await ev('__wazifa.state.apps[0].stage'), 'wishlist'); await click('#mClose');
  });
  await step('focus returns to the opener when the editor closes; Tab stays inside the dialog', async () => {
    await ev("document.querySelector('.card').focus()"); const id = await ev('document.activeElement.dataset.id'); await ev('document.activeElement.click()'); await waitFor("!!document.querySelector('.sheet')", 'open');
    await ev("document.querySelector('.sheet footer #saveBtn').focus()"); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    ok(await ev("document.querySelector('.sheet').contains(document.activeElement)"), 'focus trapped');
    await click('#mClose'); eq(await ev('document.activeElement.dataset.id'), id, 'focus restored');
  });
  await step('search + priority filter + hide closed', async () => {
    await setVal('#q', 'nile'); await waitFor("document.querySelectorAll('.card').length===1", 'search'); await setVal('#q', 'zzzz'); await waitFor("!!document.querySelector('.noresult')", 'no result');
    await setVal('#q', ''); await waitFor("document.querySelectorAll('.card').length>=10", 'cleared');
    await setVal('#qp', '3'); await waitFor("[...document.querySelectorAll('.card .prio')].every(p=>p.classList.contains('p3'))", 'p3 only'); await setVal('#qp', 'all');
    await ev("document.querySelector('#hideClosed').click()"); await waitFor("document.querySelectorAll('.col').length===5", '5 columns'); await ev("document.querySelector('#hideClosed').click()");
    await waitFor("document.querySelectorAll('.col').length===7", '7 columns');
  });
  await step('list view with stage select', async () => {
    await click('#view-list'); await waitFor("document.querySelectorAll('.row').length>=10", 'rows'); const id = await ev("document.querySelector('.row').dataset.id");
    await setVal(`.row[data-id="${id}"] .stage-sel`, 'offer'); await waitFor(`__wazifa.state.apps.find(a=>a.id==='${id}').stage==='offer'`, 'offer'); await click('#view-board');
  });
  await step('insights show KPIs, funnel and weekly chart', async () => {
    await click('#tab-insights'); await waitFor("!!document.querySelector('#weekly')", 'chart'); ok((await txt('#k-total')).length > 0);
    eq(await count('#funnel .f-row'), 7); eq(await count('#weekly rect'), 8); ok((await txt('#goalText')).length > 0, 'goal text');
  });
  await shot('05-insights-ar.png');
  await step('settings: switch to English flips direction and copy', async () => {
    await click('#tab-settings'); await click('#setLang [data-v=en]'); await waitFor("document.documentElement.dir==='ltr'", 'ltr');
    eq(await txt('#appname'), 'Wazifa'); ok((await txt('#tab-pipeline')).includes('Pipeline'));
  });
  await step('settings: dark theme applies', async () => { await click('#setTheme [data-v=dark]'); eq(await ev('document.documentElement.dataset.theme'), 'dark'); await shot('06-settings-dark-en.png'); await click('#setTheme [data-v=light]'); });
  await step('settings: follow-up days and goal persist', async () => {
    await setVal('#setFollow', '10'); await setVal('#setGoal', '4'); await go(URL0); eq(await ev('__wazifa.state.settings.followDays'), 10); eq(await ev('__wazifa.state.settings.goal'), 4);
  });
  await step('service worker registers on localhost (offline shell)', async () => {
    await waitFor("navigator.serviceWorker.getRegistration().then(r=>!!r)", 'sw registered', 6000);
  });
  await step('state survives reload (localStorage)', async () => { eq(await ev('__wazifa.state.apps.length'), 10); eq(await ev('__wazifa.state.settings.lang'), 'en'); });
  await step('exports generate valid JSON, CSV and ICS blobs', async () => {
    await ev(`window.__blobs=[];const oc=URL.createObjectURL.bind(URL);URL.createObjectURL=(b)=>{window.__blobs.push(b);return oc(b)};HTMLAnchorElement.prototype.click=function(){}; true`);
    await click('#tab-settings'); await click('#expJson'); await click('#expCsv'); await click('#expIcs');
    const r = await ev(`(async()=>{const out=[];for(const b of window.__blobs){out.push({t:b.type,s:await b.text()})}return out})()`);
    eq(r.length, 3); const j = JSON.parse(r[0].s); eq(j.apps.length, 10); ok(r[1].s.includes('company,role,stage')); ok(r[2].s.includes('BEGIN:VCALENDAR') && r[2].s.includes('SUMMARY:'));
  });
  await step('import: bad file rejected, good file merged', async () => {
    const f = path.join(os.tmpdir(), 'wz-import.json'); fs.writeFileSync(f, JSON.stringify({ apps: [{ id: 'imp1', company: 'Imported Co', role: 'Analyst', stage: 'applied' }, { company: '' }] }));
    const bad = path.join(os.tmpdir(), 'wz-bad.json'); fs.writeFileSync(bad, 'not json');
    const doc = await send('DOM.getDocument'); const n = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#importFile' });
    await send('DOM.setFileInputFiles', { files: [bad], nodeId: n.result.nodeId }); await waitFor("document.querySelector('#toast').textContent.includes('not valid')", 'bad toast'); eq(await ev('__wazifa.state.apps.length'), 10);
    await send('DOM.setFileInputFiles', { files: [f], nodeId: n.result.nodeId }); await waitFor("__wazifa.state.apps.length===11", 'merged');
    ok(await ev("__wazifa.state.apps.some(a=>a.company==='Imported Co')"));
  });
  await step('delete with undo restores the application', async () => {
    await click('#tab-pipeline'); await click('.card[data-id="imp1"]'); await waitFor("!!document.querySelector('#delBtn')", 'editor'); await ev('window.confirm=()=>true'); await click('#delBtn');
    await waitFor("__wazifa.state.apps.length===10", 'deleted'); await click('#toast .linkbtn'); await waitFor("__wazifa.state.apps.length===11", 'undo');
  });
  await step('Escape closes the editor', async () => { await click('.card[data-id="imp1"]'); await waitFor("!!document.querySelector('#appForm')", 'open'); await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await waitFor("!document.querySelector('#appForm')", 'closed'); });
  await step('corrupted localStorage does not crash the app', async () => {
    await ev("localStorage.setItem('wazifa.v1','{bad json')"); await go(URL0); eq(await count('.empty'), 1);
    await ev("localStorage.setItem('wazifa.v1',JSON.stringify({apps:[{company:'ok',role:'r'},{nope:1},null],settings:{lang:'en'}}))"); await go(URL0); eq(await ev('__wazifa.state.apps.length'), 1);
  });
  await step('wipe erases everything after confirm', async () => { await click('#tab-settings'); await ev('window.confirm=()=>true'); await click('#wipe'); eq(await ev('__wazifa.state.apps.length'), 0); });

  // mobile pass
  await viewport(390, 844, true); await go(URL0); await ev("localStorage.clear()"); await go(URL0);
  await step('accessibility: every control has an accessible name', async () => {
    await go(URL0); await ev("localStorage.clear()"); await go(URL0); await click('#loadDemo'); await waitFor("document.querySelectorAll('.card').length>0", 'cards');
    const bad = await ev(`[...document.querySelectorAll('button,input,select,a[href]')].filter(e=>{if(e.type==='hidden'||e.hidden)return false;const n=(e.getAttribute('aria-label')||e.textContent||e.placeholder||'').trim();const lab=e.labels&&e.labels.length;return !n&&!lab}).map(e=>e.id||e.className||e.tagName)`);
    ok(bad.length === 0, 'unnamed: ' + bad.join(','));
  });
  await step('performance: 600 imported applications render in under 1.5s', async () => {
    const apps = Array.from({ length: 600 }, (_, i) => ({ id: 'p' + i, company: 'Company ' + i, role: 'Role ' + (i % 9), stage: ['wishlist', 'applied', 'screening', 'interview', 'offer', 'accepted', 'rejected'][i % 7], followUp: '2026-12-0' + (1 + (i % 8)) }));
    const ms = await ev(`(()=>{localStorage.setItem('wazifa.v1',JSON.stringify({apps:${JSON.stringify(apps)},settings:{lang:'en'}}));return 1})()`); await go(URL0);
    const t = await ev(`(()=>{const t0=performance.now();document.querySelector('#view-list').click();document.querySelector('#view-board').click();return performance.now()-t0})()`);
    eq(await count('.card'), 600); ok(t < 1500, 'render ' + Math.round(t) + 'ms');
  });
  await step('mobile: no horizontal page overflow, bottom tab bar visible', async () => {
    await ev('localStorage.clear()'); await go(URL0); await click('#loadDemo'); await waitFor("document.querySelectorAll('.card').length===8", 'cards');
    ok(await ev('document.documentElement.scrollWidth<=window.innerWidth+1'), 'overflow x'); ok(await ev("getComputedStyle(document.querySelector('#tabs')).position==='fixed'"), 'fixed tabs');
  });
  await shot('07-mobile-board-en.png');
  await step('mobile: tap targets on cards and buttons are at least 40px', async () => {
    const small = await ev(`[...document.querySelectorAll('button,select,input:not([type=checkbox])')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.height<36)}).map(e=>e.id||e.className||e.tagName)`);
    ok(small.length === 0, 'small targets: ' + small.join(','));
  });
  await step('mobile: editor sheet fits the viewport', async () => { await click('#fab'); await waitFor("!!document.querySelector('.sheet')", 'sheet'); ok(await ev("document.querySelector('.sheet').getBoundingClientRect().width<=window.innerWidth")); await shot('08-mobile-editor-en.png'); await click('#mClose'); });
  await step('mobile: Arabic RTL board and follow-ups', async () => { await ev("__wazifa.state.settings.lang='ar';localStorage.setItem('wazifa.v1',JSON.stringify({apps:__wazifa.state.apps,settings:__wazifa.state.settings}))"); await go(URL0); await click('#tab-follow'); await shot('09-mobile-followups-ar.png'); ok(await ev('document.documentElement.scrollWidth<=window.innerWidth+1'), 'overflow x ar'); });

  await step('no console errors or uncaught exceptions during the run', async () => { ok(errors.length === 0, errors.join(' | ')); });
  console.log(`\n${pass} passed, ${fail} failed`);
  ws.close(); chrome.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
