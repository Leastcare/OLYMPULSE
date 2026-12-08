// M7 refinement regression check (pause / tab hide during recovery, mobile recovery UI, effects persistence,
// leave + re-enter disposal and caching). Run after `npm run build`: node art-source/boxing/scripts/m7r_regress_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7reg';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5247, DEBUG = 9387;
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
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', '--autoplay-policy=no-user-gesture-required', 'about:blank',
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

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(checks.join('\n')); console.log(logs.slice(0, 6)); chrome.kill(); server.close(); process.exit(2); }, 26 * 60 * 1000);
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(120); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  const A = (expr) => evalJs(`(() => { const a = window.__boxingAudio; return a ? (${expr}) : null; })()`);
  const has = (sel) => evalJs(`!!document.querySelector(${JSON.stringify(sel)})`);
  const attr = (sel, a) => evalJs(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(a)}) ?? null`);
  const phase = () => attr('[data-phase]', 'data-phase');
  const waitPhase = async (p, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await phase()) === p) return true; await sleep(250); } return false; };
  const realClick = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
  await send('Emulation.setDeviceMetricsOverride', { width: 560, height: 315, deviceScaleFactor: 1, mobile: false });

  const view = async (w, h, mobile) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 }); };
  await view(560, 315, false);
  const open = async () => {
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&timeScale=2` });
    await sleep(1500); await clickSel('[data-event="boxing"]');
    return waitReady();
  };
  check('scene ready', (await open()) === 'ready');
  await waitFor(() => true); await sleep(800);
  await realClick(200, 200);
  // ---- 1. low-effects setting persists across a reload ----
  await clickSel('[data-control="settings"]'); await sleep(300);
  const fx0 = await attr('[data-control="effects"]', 'data-effects');
  await clickSel('[data-control="effects"]'); await sleep(300);
  const fx1 = await attr('[data-control="effects"]', 'data-effects');
  const stored = await evalJs(`localStorage.getItem('olympulse.boxing.fx')`);
  check('effects toggle switches and is saved', fx0 !== fx1 && stored !== null, `${fx0} -> ${fx1}, stored ${stored}`);
  // ---- 2. pause during a knockdown recovery freezes the marker and the count ----
  await clickText('Done'); await sleep(300);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  await T(`knockDown('red', 40)`);
  const ready = await waitFor((s) => B(s, 'red').recovery?.ready === true, 8000);
  check('recovery challenge running', !!ready);
  await clickSel('[data-control="pause"]'); await sleep(900);
  const p1 = await stats(); await sleep(1200); const p2 = await stats();
  const r1 = B(p1, 'red').recovery, r2 = B(p2, 'red').recovery;
  check('pause freezes the recovery marker and the referee count', p1.paused && p2.paused && r1 && r2 && r1.marker === r2.marker && r1.count === r2.count, JSON.stringify({ m: [r1?.marker, r2?.marker], c: [r1?.count, r2?.count], paused: p2.paused }));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
  await sleep(400);
  const p4 = B(await stats(), 'red').recovery;
  check('no recovery press is taken while paused', p4 && p4.lifts === r2.lifts && p4.misses === r2.misses && !p4.rising, JSON.stringify(p4));
  await clickSel('[data-control="pause"]'); await sleep(600);
  const p3 = await stats();
  check('resume: the marker moves again', !p3.paused && B(p3, 'red').recovery && B(p3, 'red').recovery.marker !== r2.marker);
  await T(`recover('red')`); await sleep(500);
  // ---- 3. tab hidden during a match auto-pauses (and suspends audio) ----
  await T('startMatchNow(60)');
  await waitFor((s) => s.match?.state === 'ACTIVE', 30000);
  await evalJs(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await sleep(500);
  const h1 = await stats();
  check('tab hidden during a match: game pauses', h1.paused === true);
  await evalJs(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await sleep(500);
  check('tab visible again: stays paused until the player resumes', (await stats()).paused === true);
  await clickSel('[data-control="pause"]'); await sleep(300);
  check('resume after tab return', (await stats()).paused === false);
  // ---- 4. mobile portrait: recovery meter + GET UP button fit the screen ----
  // touch is detected at mount (pointer: coarse, as on a real phone): reload under touch emulation
  await view(360, 640, true); await sleep(300);
  check('touch reload ready', (await open()) === 'ready');
  await waitFor(() => true); await sleep(800);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  await T(`knockDown('red', 40)`);
  await waitFor((s) => B(s, 'red').recovery?.ready === true, 8000);
  const box = await evalJs(`(() => { const b = document.querySelector('[data-control="get-up"]'); const m = document.querySelector('[data-hud="recovery"][data-corner="red"]'); if (!b || !m) return null; const r = b.getBoundingClientRect(), q = m.getBoundingClientRect(); return { b: [r.left, r.top, r.right, r.bottom], m: [q.left, q.top, q.right, q.bottom], w: innerWidth, h: innerHeight }; })()`);
  check('portrait touch: GET UP button and meter fully on screen', !!box && box.b[0] >= 0 && box.b[1] >= 0 && box.b[2] <= box.w && box.b[3] <= box.h && box.m[0] >= 0 && box.m[2] <= box.w && (box.b[2] - box.b[0]) >= 44 && (box.b[3] - box.b[1]) >= 40, JSON.stringify(box));
  await shot('m7reg-portrait-recovery.png');
  await view(640, 360, true); await sleep(1000);
  const boxL = await evalJs(`(() => { const b = document.querySelector('[data-control="get-up"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; })()`);
  check('landscape touch: GET UP button on screen', !!boxL && boxL[0] >= 0 && boxL[1] >= 0 && boxL[2] <= boxL[4] && boxL[3] <= boxL[5], JSON.stringify(boxL));
  await shot('m7reg-landscape-recovery.png');
  check('while down: punch / defence buttons hidden, pause kept', !(await has('[data-control="punch-jab"]')) && !(await has('[data-control="guard"]')) && (await has('[data-control="pause"]')));
  for (let i = 0; i < 200; i++) { await T('recoverTimed()'); const s = await stats(); if (B(s, 'red').rising || B(s, 'red').reaction === 'none') break; await sleep(60); }
  const upT = await waitFor((s) => B(s, 'red').reaction === 'none', 20000); await sleep(800);
  check('after getting up: touch fight controls return, guard not stuck', !!upT && (await has('[data-control="punch-jab"]')) && (await has('[data-control="joystick"]')) && B(await stats(), 'red').guarding !== true, JSON.stringify({ up: !!upT, jab: await has('[data-control="punch-jab"]'), stick: await has('[data-control="joystick"]'), red: (({ reaction, guarding, recovery, down }) => ({ reaction, guarding, down, rec: !!recovery }))(B(await stats(), 'red')), match: (await stats()).match?.state }));
  await view(560, 315, false); await sleep(600);
  // ---- 4b. free sparring: a count-out does not leave the boxer on the canvas for good ----
  await T(`knockDown('red', 5)`);
  const out = await waitFor((s) => !!B(s, 'red').finishReason, 30000);
  check('sparring: no input -> counted out', !!out && B(out, 'red').finishReason === 'count-out', out ? B(out, 'red').finishReason : '');
  const fresh = await waitFor((s) => !B(s, 'red').finishReason && B(s, 'red').reaction === 'none' && B(s, 'red').knockdowns === 0, 15000);
  check('sparring restarts a fresh exchange after the count-out', !!fresh && B(fresh, 'red').stamina > 90, fresh ? JSON.stringify({ st: B(fresh, 'red').stamina, x: B(fresh, 'red').x }) : '');
  // ---- 5. leave to the hub and re-enter: one canvas, one loop, assets from cache ----
  const before = (await stats()).liveLoops;
  await clickText('Events'); await sleep(1500);
  const gone = await evalJs(`({ canvases: document.querySelectorAll('canvas').length, boxing: !!document.querySelector('[data-boxing-state]') })`);
  check('leaving boxing removes its canvas and scene', gone.boxing === false, JSON.stringify(gone));
  const reqStart = failedRequests.length;
  const t0 = Date.now(); await clickSel('[data-event="boxing"]');
  check('re-entering boxing loads again', (await waitReady()) === 'ready', `${Date.now() - t0} ms`);
  await waitFor(() => true); await sleep(800);
  const re = await stats();
  check('after re-entry: exactly one render loop and one canvas', re.liveLoops === 1 && (await canvases()) === 1, `loops ${before} -> ${re.liveLoops}, canvases ${await canvases()}`);
  check('no failed requests on re-entry', failedRequests.length === reqStart, failedRequests.slice(reqStart).join(' | '));
  // ---- 6. reload: the effects choice is still applied ----
  check('scene ready after reload', (await open()) === 'ready');
  await waitFor(() => true); await sleep(500);
  await clickSel('[data-control="settings"]'); await sleep(300);
  check('effects choice persisted across reload', (await attr('[data-control="effects"]', 'data-effects')) === fx1, `${await attr('[data-control="effects"]', 'data-effects')} vs ${fx1}`);
  await clickSel('[data-control="effects"]'); // restore the default for later runs
  check('no console errors', logs.filter((l) => !l.startsWith('console.warning')).length === 0, logs.slice(0, 3).join(' | '));
  clearTimeout(HARD_DEADLINE);
  console.log(checks.join('\n'));
  console.log('failed requests', failedRequests);
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
