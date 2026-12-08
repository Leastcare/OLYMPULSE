// M7 milestone A browser check (footwork, circling, ropes, AI spacing): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7a';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5238, DEBUG = 9378;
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

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(checks.join('\n')); console.log(logs.slice(0, 6)); chrome.kill(); server.close(); process.exit(2); }, 8 * 60 * 1000);
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(150); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  const key = async (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
  await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&lowfx=1&timeScale=2` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true); await sleep(400);
  await clickSel('[data-control="sparring"]'); await sleep(400);
  // ---- 1. footwork: feet planted while walking (AI off, scripted red) ----
  await T('ai(false)'); await T('reset()'); await T('place(2.4)'); await sleep(600);
  const st0 = B(await stats(), 'red').feet.steps;
  await T(`input('red', { forward: 1 })`);
  let maxSlip = 0, n = 0, slipSum = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 1400) { const s = await stats(); const f = B(s, 'red').feet; maxSlip = Math.max(maxSlip, f.slip); slipSum += f.slip; n++; await sleep(100); }
  await shot('m7a-walk-forward.png');
  await T(`input('red', { forward: -1 })`);
  const t1 = Date.now();
  while (Date.now() - t1 < 1400) { const s = await stats(); const f = B(s, 'red').feet; maxSlip = Math.max(maxSlip, f.slip); slipSum += f.slip; n++; await sleep(100); }
  await T(`input('red', { forward: 0, strafe: 1 })`);
  const t2 = Date.now();
  while (Date.now() - t2 < 1400) { const s = await stats(); const f = B(s, 'red').feet; maxSlip = Math.max(maxSlip, f.slip); slipSum += f.slip; n++; await sleep(100); }
  await T(`release('red')`);
  const sWalk = await stats();
  const steps = B(sWalk, 'red').feet.steps - st0;
  check('feet take real steps while moving (forward, back, sideways)', steps >= 6, `${steps} steps in ~4.2 s`);
  check('planted feet do not slide (mean planted-foot slip < 2 cm)', slipSum / n < 0.02, `mean ${(slipSum / n * 100).toFixed(2)} cm, max ${(maxSlip * 100).toFixed(1)} cm`);
  check('planting active (weight ~1)', B(sWalk, 'red').feet.weight > 0.9);
  // ---- 2. keyboard: single D = lateral step, double-tap D = circling ----
  await T('place(1.2)'); await sleep(400);
  await key('keyDown', 'KeyD', 'd'); await sleep(350);
  const single = B(await stats(), 'red');
  await key('keyUp', 'KeyD', 'd'); await sleep(250);
  check('single D press = lateral step (not circling)', single.speed > 0.2 && single.circling === false, `speed ${single.speed} circling ${single.circling}`);
  await key('keyDown', 'KeyD', 'd'); await sleep(60); await key('keyUp', 'KeyD', 'd'); await sleep(60); await key('keyDown', 'KeyD', 'd'); await sleep(400);
  const dbl = B(await stats(), 'red');
  await key('keyUp', 'KeyD', 'd'); await sleep(300);
  check('double-tap D = circling while held', dbl.circling === true, `circling ${dbl.circling}`);
  await key('keyDown', 'KeyW', 'w'); await sleep(300);
  const w = B(await stats(), 'red'); await key('keyUp', 'KeyW', 'w');
  check('W moves towards the opponent', w.speed > 0.2 && w.circling === false);
  // ---- 3. ropes: back red into the ropes, ropes bulge, release, ropes recoil ----
  await T('place(5.0)'); await sleep(300);
  await T(`input('red', { forward: -1 })`);
  const pressed = await waitFor((s) => B(s, 'red').rope > 0.05 && s.ropeBulge > 0.04, 6000);
  check('fighter presses the ropes (soft boundary) and the ropes bulge', !!pressed, pressed ? `press ${B(pressed, 'red').rope} bulge ${pressed.ropeBulge} x ${B(pressed, 'red').x}` : 'no contact');
  await shot('m7a-ropes.png');
  check('never beyond the rope limit', !pressed || Math.abs(B(pressed, 'red').x) <= 2.921);
  await T(`release('red')`);
  const released = await waitFor((s) => s.ropeBulge < 0.01 && B(s, 'red').rope < 0.01, 6000);
  check('ropes spring back and release the fighter', !!released, released ? `x ${B(released, 'red').x}` : '');
  // ---- 4. AI spacing in the real scene (player idle, AI normal) ----
  await T('reset()'); await T('place(2.4)'); await T('ai(true)'); await T(`input('red', {})`);
  await sleep(4000);
  const seps = []; const states = new Set(); const start = await stats();
  const t3 = Date.now();
  while (Date.now() - t3 < 30000) { const s = await stats(); seps.push(s.separation); states.add(B(s, 'blue').ai?.state); await sleep(250); }
  const end = await stats();
  const glued = seps.filter((x) => x < 0.64).length / seps.length;
  const working = seps.filter((x) => x >= 0.75 && x <= 1.6).length / seps.length;
  check('AI is not glued to the player (< 25% of samples under 0.64 m)', glued < 0.25, `glued ${(glued * 100).toFixed(0)}%, working ${(working * 100).toFixed(0)}%, min ${Math.min(...seps).toFixed(2)} max ${Math.max(...seps).toFixed(2)}`);
  check('AI uses several states (hold / circle / step-in / step-out)', ['step-in', 'step-out'].every((x) => states.has(x)) && (states.has('circle') || states.has('hold')), [...states].join(','));
  check('AI punches through the shared attack system', B(end, 'blue').attacksCompleted > B(start, 'blue').attacksCompleted, `${B(end, 'blue').attacksCompleted - B(start, 'blue').attacksCompleted} attacks`);
  check('AI state changes are not jittery (< 4/s)', (B(end, 'blue').ai.transitions - B(start, 'blue').ai.transitions) / 30 < 4, `${((B(end, 'blue').ai.transitions - B(start, 'blue').ai.transitions) / 30).toFixed(2)}/s`);
  const hits = await T('hits()');
  check('AI hits are genuine contacts', hits.every((h) => h.zone && h.point.length === 3), `${hits.length} hits`);
  await shot('m7a-ai-spacing.png');
  const fin = await stats();
  check('one render loop', fin.liveLoops === 1);
  check('fps sampled', fin.fps > 0, `fps ${fin.fps}`);
  check('no console errors', logs.filter((l) => !l.startsWith('console.warning')).length === 0, logs.slice(0, 3).join(' | '));
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, 'm7a-browser-check.json'), JSON.stringify({ checks, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 6));
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
