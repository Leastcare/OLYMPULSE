// M1 browser check: serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m2';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5232, DEBUG = 9372;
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

  const waitFor = async (pred, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(150); } return null; };
  const red = (s) => s.boxers.find((b) => b.corner === 'red');
  const key = async (type, code, keyName) => send('Input.dispatchKeyEvent', { type, code, key: keyName ?? code, windowsVirtualKeyCode: 0 });
  const hold = async (code, keyName, ms) => { await key('keyDown', code, keyName); await sleep(ms); await key('keyUp', code, keyName); };
  const open = async (w, h, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html` });
    await sleep(1500);
    await clickSel('[data-event="boxing"]');
    check(`${w}x${h} scene ready`, (await waitReady()) === 'ready');
    await waitFor(() => true);
  };

  // --- desktop (800x450: no shadows, faster SwiftShader frames) ---
  await open(800, 450, false);
  let s = await stats();
  console.log('fps', s?.fps);
  const sep0 = s.separation;
  await key('keyDown', 'KeyW', 'w');
  s = await waitFor((x) => x.separation < sep0 - 0.25);
  check('W moves towards the opponent', !!s, `sep ${sep0} -> ${s?.separation}`);
  await key('keyUp', 'KeyW', 'w');
  s = await waitFor((x) => red(x).speed < 0.05);
  check('W release stops (decelerates to 0)', !!s, `speed ${s ? red(s).speed : '?'}`);
  const sep1 = s?.separation ?? sep0;
  await key('keyDown', 'KeyS', 's');
  s = await waitFor((x) => x.separation > sep1 + 0.25);
  check('S moves away', !!s, `sep ${sep1} -> ${s?.separation}`);
  await key('keyUp', 'KeyS', 's');
  await waitFor((x) => red(x).speed < 0.05);
  // circling
  s = await stats(); const start = red(s); const sepC = s.separation;
  await key('keyDown', 'KeyA', 'a');
  s = await waitFor((x) => Math.hypot(red(x).x - start.x, red(x).z - start.z) > 0.5);
  const circ = s ? red(s) : null;
  check('A circles (position moves around the opponent)', !!s, s ? `moved to ${circ.x},${circ.z} clip ${circ.clip}` : '');
  check('circling keeps distance (+-0.15 m)', !!s && Math.abs(s.separation - sepC) < 0.15, `sep ${sepC} -> ${s?.separation}`);
  check('circling keeps facing the opponent (<12 deg)', !!s && Math.abs(circ.facingErrorDeg) < 12, `err ${circ?.facingErrorDeg}`);
  check('circling plays a step clip', !!s && circ.clip.startsWith('step_'), circ?.clip);
  await key('keyUp', 'KeyA', 'a');
  await key('keyDown', 'KeyD', 'd'); await sleep(1500);
  s = await stats(); check('D circles the other way (step clip)', red(s).clip.startsWith('step_'), red(s).clip);
  await key('keyUp', 'KeyD', 'd');
  await waitFor((x) => red(x).speed < 0.05);
  await shot('d1-moved.png');
  // boundary: back away for a long time
  await key('keyDown', 'KeyS', 's'); await key('keyDown', 'KeyA', 'a');
  s = await waitFor((x) => Math.max(Math.abs(red(x).x), Math.abs(red(x).z)) >= 2.59, 40000);
  await sleep(1500); s = await stats();
  await key('keyUp', 'KeyS', 's'); await key('keyUp', 'KeyA', 'a');
  check('ring boundary holds (|x|,|z| <= 2.6)', Math.abs(red(s).x) <= 2.6001 && Math.abs(red(s).z) <= 2.6001, `${red(s).x},${red(s).z}`);
  await shot('d2-boundary.png');
  await waitFor((x) => red(x).speed < 0.05);
  // dodges and weave
  await hold('KeyQ', 'q', 80);
  s = await waitFor((x) => red(x).mode === 'dodge' && red(x).clip === 'dodge_left', 8000);
  check('Q dodge left (mode + clip)', !!s);
  await shot('d3-dodge-left.png');
  s = await waitFor((x) => red(x).mode === 'free', 20000); check('dodge recovers to free', !!s);
  await hold('KeyE', 'e', 80);
  s = await waitFor((x) => red(x).mode === 'dodge' && red(x).clip === 'dodge_right', 8000);
  check('E dodge right (mode + clip)', !!s);
  await waitFor((x) => red(x).mode === 'free', 20000);
  await hold('Space', ' ', 80);
  s = await waitFor((x) => red(x).mode === 'weave' && red(x).clip.startsWith('weave_'), 8000);
  check('Space weave (mode + clip)', !!s, s ? red(s).clip : '');
  await shot('d4-weave.png');
  await waitFor((x) => red(x).mode === 'free', 20000);
  // guard
  await key('keyDown', 'ShiftLeft', 'Shift');
  s = await waitFor((x) => red(x).guarding && red(x).clip === 'guard_hold', 20000);
  check('Shift guard -> guard_enter -> guard_hold', !!s);
  await shot('d5-guard.png');
  await key('keyUp', 'ShiftLeft', 'Shift');
  s = await waitFor((x) => !red(x).guarding && (red(x).clip === 'guard_exit' || red(x).clip === 'idle'), 8000);
  check('Shift release -> guard_exit/idle', !!s, s ? red(s).clip : '');
  s = await waitFor((x) => red(x).clip === 'idle', 20000);
  check('returns to idle', !!s);
  check('at most 2 active actions per boxer', !!s && s.boxers.every((b) => b.activeActions <= 2), JSON.stringify(s?.boxers.map((b) => b.activeActions)));
  // focus loss while holding W
  await key('keyDown', 'KeyW', 'w'); await sleep(600);
  await evalJs(`window.dispatchEvent(new Event('blur'))`);
  s = await waitFor((x) => red(x).speed < 0.05, 15000);
  check('blur releases held keys (no stuck movement)', !!s);
  await key('keyUp', 'KeyW', 'w');
  // pause
  await hold('Escape', 'Escape', 60);
  s = await waitFor((x) => x.paused, 5000);
  const overlay = await evalJs(`!!document.querySelector('[data-overlay="paused"]')`);
  check('Esc pauses (overlay shown)', !!s && overlay);
  const pPos = red(s);
  await key('keyDown', 'KeyW', 'w'); await sleep(1200); s = await stats(); await key('keyUp', 'KeyW', 'w');
  check('no movement while paused', Math.abs(red(s).x - pPos.x) < 1e-3 && Math.abs(red(s).z - pPos.z) < 1e-3);
  await hold('Escape', 'Escape', 60);
  s = await waitFor((x) => !x.paused, 5000); check('Esc resumes', !!s);
  // dummy preview toggle affects only blue
  await clickSel('[data-control="dummy-guard"]');
  s = await waitFor((x) => x.boxers.find((b) => b.corner === 'blue').guarding, 8000);
  check('dummy toggle guards blue only', !!s && !red(s).guarding);
  await clickSel('[data-control="dummy-guard"]');
  // re-entry
  const first = await stats();
  const memory = [];
  for (let i = 0; i < 3; i++) {
    await clickText('Events'); await sleep(800);
    await clickSel('[data-event="boxing"]'); await waitReady(); const m = await waitFor(() => true);
    memory.push({ g: m.geometries, t: m.textures, loops: m.liveLoops, canvases: await canvases() });
  }
  check('re-entry: 1 loop, 1 canvas, stable counts', memory.every((m) => m.loops === 1 && m.canvases === 1 && m.g === memory[0].g && m.t === memory[0].t), JSON.stringify(memory) + ' first=' + first.geometries + '/' + first.textures);

  // --- mobile portrait with touch ---
  await open(390, 844, true);
  const box = await evalJs(`(() => { const r=document.querySelector('[data-control="joystick"]')?.getBoundingClientRect(); return r ? {x:r.left+r.width/2, y:r.top+r.height/2} : null; })()`);
  check('joystick shown on touch device', !!box);
  const hint = await evalJs(`document.body.innerText.includes('Shift guard')`);
  check('desktop key hint hidden on touch', !hint);
  s = await stats(); const msep = s.separation;
  const tp = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await tp('touchStart', box.x, box.y); await tp('touchMove', box.x, box.y - 30); await tp('touchMove', box.x, box.y - 60);
  s = await waitFor((x) => x.separation < msep - 0.25);
  check('joystick up moves towards the opponent', !!s, `sep ${msep} -> ${s?.separation}`);
  await shot('m1-joystick.png');
  await tp('touchEnd');
  s = await waitFor((x) => red(x).speed < 0.05);
  check('joystick release stops', !!s);
  await tp('touchStart', box.x, box.y); await tp('touchMove', box.x + 60, box.y);
  s = await waitFor((x) => red(x).clip.startsWith('step_'), 15000);
  check('joystick right circles (step clip)', !!s);
  await tp('touchEnd');
  const defend = await evalJs(`(() => { const r=document.querySelector('[data-control="defend"]').getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; })()`);
  await waitFor((x) => red(x).speed < 0.05);
  await tp('touchStart', defend.x, defend.y); await tp('touchEnd');
  s = await waitFor((x) => red(x).mode === 'weave', 8000);
  check('DODGE button with centred stick = weave', !!s);
  await waitFor((x) => red(x).mode === 'free', 20000);
  const guard = await evalJs(`(() => { const r=document.querySelector('[data-control="guard"]').getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; })()`);
  await tp('touchStart', guard.x, guard.y);
  s = await waitFor((x) => red(x).guarding, 8000);
  check('GUARD button hold guards', !!s);
  await shot('m2-guard.png');
  await tp('touchEnd');
  s = await waitFor((x) => !red(x).guarding, 8000);
  check('GUARD release', !!s);
  const scrollY = await evalJs('window.scrollY');
  check('no page scroll during touch controls', scrollY === 0);

  fs.writeFileSync(path.join(OUT, 'm2-browser-check.json'), JSON.stringify({ checks, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 8));
  console.log('failed requests', failedRequests);
  if (logs.some((l) => l.startsWith('EXCEPTION') || l.startsWith('console.error')) || failedRequests.length) exitCode = 1;
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
