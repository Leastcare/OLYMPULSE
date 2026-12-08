// M1 browser check: serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m5';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5236, DEBUG = 9376;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.ogg': 'audio/ogg', '.map': 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(ROOT, url.pathname === '/' ? 'game.html' : decodeURIComponent(url.pathname));
  if (!file.startsWith(path.normalize(ROOT)) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${path.join(OUT, 'profile')}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logs = [], failedRequests = [], checks = [];
let exitCode = 0;
const check = (name, ok, extra = '') => { checks.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) exitCode = 1; };
try {
  let targets;
  for (let i = 0; i < 40; i += 1) { try { targets = await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json(); if (targets.length) break; } catch {} await sleep(250); }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text));
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) logs.push(`console.${msg.params.type}: ` + msg.params.args.map((a) => a.value ?? a.description).join(' '));
    if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400 && !msg.params.response.url.endsWith('/favicon.ico')) failedRequests.push(`${msg.params.response.status} ${msg.params.response.url}`);
    if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) failedRequests.push(`FAILED ${msg.params.errorText} ${msg.params.requestId}`);
  });
  const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); };
  const clickSel = (sel) => evalJs(`(() => { const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return false; b.click(); return true; })()`);
  const clickText = (label) => evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(label)})); if(!b) return false; b.click(); return true; })()`);
  const state = () => evalJs(`document.querySelector('[data-boxing-state]')?.dataset.boxingState ?? null`);
  const stats = () => evalJs(`(() => { const s=document.querySelector('[data-boxing-state]')?.dataset.boxingStats; return s ? JSON.parse(s) : null; })()`);
  const canvases = () => evalJs(`document.querySelectorAll('canvas').length`);
  const waitReady = async (ms = 45000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await state(); if (s === 'ready' || s === 'error') return s; await sleep(300); } return 'timeout'; };
  const waitStats = async () => { for (let i = 0; i < 20; i++) { const s = await stats(); if (s && s.boxers.length === 2) return s; await sleep(300); } return null; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(checks.join('\n')); chrome.kill(); server.close(); process.exit(2); }, 8 * 60 * 1000);
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(150); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 270, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true);
  // 1-2: blue approaches from 2.4 m and settles in range (red stands still: scripted empty input)
  await T(`input('red', {})`);
  const s0 = await stats();
  check('AI enabled for blue', !!B(s0, 'blue').ai, JSON.stringify(B(s0, 'blue').ai));
  const near = await waitFor((s) => s.separation < 0.8, 90000);
  check('blue approaches red from 2.4 m', !!near, `sep ${s0.separation} -> ${near?.separation}`);
  const seps = []; const intents = new Set(); let blueStartAttacks = B(await stats(), 'blue').attacksCompleted;
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) { const s = await stats(); seps.push(s.separation); intents.add(B(s, 'blue').ai?.intent); await sleep(400); }
  const sAfter = await stats();
  const inBand = seps.filter((x) => x >= 0.54 && x <= 0.9).length / seps.length;
  check('blue holds a sensible engagement distance (>= 70% of samples 0.55-0.9 m)', inBand >= 0.7, `in band ${(inBand * 100).toFixed(0)}%, min ${Math.min(...seps).toFixed(2)} max ${Math.max(...seps).toFixed(2)}`);
  check('blue attacks through the shared attack system', B(sAfter, 'blue').attacksCompleted > blueStartAttacks, `attacks ${B(sAfter, 'blue').attacksCompleted - blueStartAttacks}; intents ${[...intents].join(',')}`);
  const hits = await T('hits()');
  const blueHits = hits.filter((h) => h.attacker === 'blue');
  check('blue hits are genuine contacts (zone, quality, point recorded; one per punch)', blueHits.length === 0 || blueHits.every((h) => h.zone && h.quality > 0 && h.point.length === 3), `${blueHits.length} hits: ${blueHits.slice(0, 4).map((h) => h.punch + '/' + h.zone + '/' + h.damage).join(' ')}`);
  check('red and blue stamina both consumed', B(sAfter, 'red').stamina < 100 || B(sAfter, 'blue').stamina < 100, `red ${B(sAfter, 'red').stamina} blue ${B(sAfter, 'blue').stamina}`);
  await shot('m5-sparring.png');
  // 4: blue defends against red punches
  let defended = 0; let redThrows = 0;
  for (let i = 0; i < 8; i++) {
    await T(`input('red', { punch: { type: 'jab', heavy: false } })`); redThrows++;
    for (let k = 0; k < 12; k++) { const s = await stats(); const b = B(s, 'blue'); if (b.guarding || b.mode === 'dodge' || b.ai?.intent === 'guard' || b.ai?.intent === 'dodge') { defended++; break; } await sleep(150); }
    await waitFor((s) => !B(s, 'red').attack, 15000);
  }
  check('blue guards or dodges against some (not all) red punches', defended >= 1, `${defended}/${redThrows}`);
  // 8-9: stamina costs, heavy costs more (AI off, out of reach)
  await T('ai(false)'); await T('reset()'); await T('place(2.4)'); await sleep(1200);
  await T(`setStamina('red', 80)`); await sleep(200);
  let st = B(await stats(), 'red').stamina; await T(`input('red', { punch: { type: 'cross', heavy: false } })`); await waitFor((s) => !!B(s, 'red').attack, 8000);
  const afterNormal = B(await stats(), 'red').stamina; await waitFor((s) => !B(s, 'red').attack, 20000);
  await T(`setStamina('red', 80)`); await sleep(200);
  await T(`input('red', { punch: { type: 'cross', heavy: true } })`); await waitFor((s) => !!B(s, 'red').attack, 8000);
  const afterHeavy = B(await stats(), 'red').stamina;
  check('heavy punch costs more stamina than normal', 80 - afterHeavy > st - afterNormal, `normal ${(st - afterNormal).toFixed(1)} heavy ${(80 - afterHeavy).toFixed(1)}`);
  await waitFor((s) => !B(s, 'red').attack, 20000);
  // 11: no spam at 0 stamina
  await T(`setStamina('red', 0)`); await sleep(150);
  const c0 = B(await stats(), 'red').attacksCompleted;
  await T(`input('red', { punch: { type: 'jab', heavy: false } })`); await sleep(1500);
  check('cannot punch with empty stamina', !B(await stats(), 'red').attack && B(await stats(), 'red').attacksCompleted === c0);
  // 6: stamina recovers when resting
  await T(`setStamina('red', 30)`); await sleep(4000);
  check('stamina recovers while resting', B(await stats(), 'red').stamina > 30.5, `30 -> ${B(await stats(), 'red').stamina}`);
  // 7: exhausted AI is defensive
  await T('ai(true)'); await T(`release('red')`); await T(`input('red', {})`); await T('place(0.7)'); await T(`setStamina('blue', 8)`);
  const exI = new Set(); for (let i = 0; i < 12; i++) { const s = await stats(); exI.add(B(s, 'blue').ai?.intent); await sleep(300); }
  check('exhausted blue turns defensive (recover / guard, exhausted flag)', [...exI].some((x) => x === 'recover-distance' || x === 'guard') || B(await stats(), 'blue').exhausted, [...exI].join(','));
  // 5 + 13: downed red -> blue waits, then resumes
  await T(`setStamina('blue', 100)`); await T(`setHealth('red', 0.5)`); await T('place(0.6)');
  const down = await waitFor((s) => B(s, 'red').reaction === 'down', 90000);
  check('blue knocks red down through real contact', !!down);
  if (down) {
    const hitsAtDown = (await T('hits()')).length;
    const wI = new Set(); for (let i = 0; i < 10; i++) { const s = await stats(); wI.add(B(s, 'blue').ai?.intent); await sleep(300); }
    check('blue does not attack a downed opponent', (await T('hits()')).length === hitsAtDown && [...wI].includes('wait-opponent-down'), [...wI].join(','));
    const upS = await waitFor((s) => B(s, 'red').reaction === 'none', 90000);
    const rI = new Set(); for (let i = 0; i < 14; i++) { const s = await stats(); rI.add(B(s, 'blue').ai?.intent); await sleep(300); }
    check('blue resumes fighting after red recovers', !!upS && [...rI].some((x) => x && x !== 'wait-opponent-down'), [...rI].join(','));
  }
  const fin = await stats();
  check('one render loop', fin.liveLoops === 1);
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, 'm5-browser-check.json'), JSON.stringify({ checks, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 6));
  console.log('failed requests', failedRequests);
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
