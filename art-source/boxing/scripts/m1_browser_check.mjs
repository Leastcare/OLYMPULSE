// M1 browser check: serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m1';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5231, DEBUG = 9371;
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

  const open = async (w, h, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html` });
    await sleep(1500);
    const t0 = Date.now();
    check(`${w}x${h} hub boxing card`, await clickSel('[data-event="boxing"]'));
    const s = await waitReady();
    check(`${w}x${h} scene ready`, s === 'ready', `(${s}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    await sleep(2500);
  };

  // --- desktop ---
  await open(1280, 720, false);
  let st = await waitStats();
  const idleOk = st && st.boxers.every((b) => b.clip === 'idle' && b.bindings.bound === b.bindings.total && b.bindings.total > 0);
  check('desktop idle on both boxers, all tracks bound', !!idleOk, JSON.stringify(st?.boxers));
  check('desktop one render loop', st?.liveLoops === 1, `liveLoops=${st?.liveLoops}`);
  await shot('d1-idle.png');
  await clickSel('[data-stance="guard"]'); await sleep(2600);
  st = await waitStats();
  check('desktop guard_enter -> guard_hold on both', !!st && st.boxers.every((b) => b.clip === 'guard_hold'), JSON.stringify(st?.boxers.map((b) => [b.clip, b.activeActions])));
  check('desktop at most 2 active actions per boxer', !!st && st.boxers.every((b) => b.activeActions <= 2));
  await shot('d2-guard.png');
  await clickSel('[data-stance="idle"]'); await sleep(1500);
  st = await waitStats();
  check('desktop guard -> idle on both', !!st && st.boxers.every((b) => b.clip === 'idle'));
  const first = st;
  // --- leave / re-enter cycles ---
  const memory = [];
  for (let i = 0; i < 3; i++) {
    await clickText('Events'); await sleep(800);
    check(`cycle ${i + 1} canvas removed on exit`, (await canvases()) === 0);
    await clickSel('[data-event="boxing"]');
    const s = await waitReady(); await sleep(2500);
    const m = await waitStats();
    memory.push({ state: s, geometries: m?.geometries, textures: m?.textures, liveLoops: m?.liveLoops, canvases: await canvases() });
  }
  check('re-entry keeps one loop and one canvas', memory.every((m) => m.liveLoops === 1 && m.canvases === 1), JSON.stringify(memory));
  check('re-entry geometry/texture counts stable', memory.every((m) => m.geometries === first.geometries && m.textures === first.textures),
    `first=${first.geometries}/${first.textures} cycles=${memory.map((m) => `${m.geometries}/${m.textures}`).join(',')}`);
  const perf = await waitStats();
  // --- mobile ---
  await open(390, 844, true);
  check('portrait stats', !!(await waitStats()));
  await shot('m1-portrait-idle.png');
  await clickSel('[data-stance="guard"]'); await sleep(2600); await shot('m2-portrait-guard.png');
  const mob = await waitStats();
  await open(844, 390, true);
  await shot('m3-landscape-idle.png');
  fs.writeFileSync(path.join(OUT, 'm1-browser-check.json'), JSON.stringify({ checks, logs, failedRequests, desktopStats: perf, mobileStats: mob, memory }, null, 1));
  console.log(checks.join('\n'));
  console.log('desktop stats', JSON.stringify({ fps: perf?.fps, calls: perf?.calls, triangles: perf?.triangles, geometries: perf?.geometries, textures: perf?.textures, shadows: perf?.shadows }));
  console.log('mobile stats', JSON.stringify({ fps: mob?.fps, calls: mob?.calls, triangles: mob?.triangles, shadows: mob?.shadows }));
  console.log('console errors/warnings', logs.length, logs.slice(0, 8));
  console.log('failed requests', failedRequests);
  if (logs.some((l) => l.startsWith('EXCEPTION') || l.startsWith('console.error')) || failedRequests.length) exitCode = 1;
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
