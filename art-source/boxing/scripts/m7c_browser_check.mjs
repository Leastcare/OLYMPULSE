// M7 milestone A browser check (footwork, circling, ropes, AI spacing): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7c';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5239, DEBUG = 9379;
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

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(checks.join('\n')); console.log(logs.slice(0, 6)); chrome.kill(); server.close(); process.exit(2); }, 10 * 60 * 1000);
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(150); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  await send('Emulation.setDeviceMetricsOverride', { width: 560, height: 315, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&lowfx=1&timeScale=2` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true); await sleep(400);
  await clickSel('[data-control="sparring"]'); await sleep(300);
  await T('ai(false)');
  await waitFor((s) => !!s.referee, 20000);
  check('referee loaded and in the ring', !!(await stats()).referee);
  // ---- pre-match cinematic ----
  await T('matchup("viking", "queen")'); await sleep(500);
  await T('preMatch()');
  const st = await waitFor((s) => s.stage && s.camera === 'stadium', 5000);
  check('stadium establishing shot first', !!st, st ? `${st.camera} ${st.lighting}` : '');
  await sleep(1500); await shot('m7c-stadium.png');
  const tunnel = await waitFor((s) => s.camera === 'tunnel', 30000);
  check('red walkout starts at the tunnel (red visible, on the arena floor)', !!tunnel && B(tunnel, 'red').visible && B(tunnel, 'red').y === 0 && !B(tunnel, 'blue').visible, tunnel ? JSON.stringify(B(tunnel, 'red')).slice(0, 160) : '');
  await sleep(1200); await shot('m7c-tunnel-red.png');
  // sample red positions through the walkout: monotonic towards the ring, never jumps
  const samples = []; const t0 = Date.now(); let maxJump = 0; let prev = null; let sawCrowd = false; let sawRopes = false; let sawSteps = false;
  while (Date.now() - t0 < 120000) {
    const s = await stats(); const r = B(s, 'red');
    if (prev && s.stageLabel === 'red-walkout') maxJump = Math.max(maxJump, Math.hypot(r.x - prev.x, r.z - prev.z));
    prev = r; samples.push([s.camera, +r.x.toFixed(2), +r.z.toFixed(2), r.y]);
    if (s.camera === 'track-front' || s.caption.includes('crowd') || s.caption.includes('roar') || s.caption.includes('shadow')) sawCrowd = true;
    if (s.ropeGap > 0.3) sawRopes = true;
    if (r.y > 0.2 && r.y < 0.9) sawSteps = true;
    if (s.camera === 'track-front' && !samples.some((x) => x[0] === 'shot-front')) { await sleep(1500); const s2 = await stats(); console.log('track-front cam', s2.cameraPos, 'red', B(s2, 'red').x, B(s2, 'red').y, B(s2, 'red').z); await shot('m7c-track-front.png'); samples.push(['shot-front']); prev = null; continue; }
    if (s.ropeGap > 0.5 && !samples.some((x) => x[0] === 'shot-rope')) { await shot('m7c-ropes-open.png'); samples.push(['shot-rope']); }
    if (s.camera === 'low-angle' && !samples.some((x) => x[0] === 'shot-low')) { await shot('m7c-corner.png'); samples.push(['shot-low']); }
    if (s.stageLabel === 'blue-walkout') break;
    await sleep(120);
  }
  check('red walks physically (no jumps > 0.6 m between samples)', maxJump < 0.6, `max jump ${maxJump.toFixed(2)} m over ${samples.length} samples`);
  check('red climbs the steps (y between floor and canvas seen)', sawSteps);
  check('ropes open for the ring entry', sawRopes);
  check('crowd interaction beat', sawCrowd);
  const blueStart = await waitFor((s) => s.stageLabel === 'blue-walkout' && B(s, 'blue').visible, 20000);
  check('blue walkout follows', !!blueStart);
  check('red is in the ring when blue walks out', !!blueStart && B(blueStart, 'red').y === 1, blueStart ? `red y ${B(blueStart, 'red').y}` : '');
  await sleep(1500); await shot('m7c-tunnel-blue.png');
  // skip the rest: must land on the end state
  await T('skipCine()');
  const after = await waitFor((s) => !s.stage, 8000);
  check('skip ends the cinematic cleanly (fight mode, gameplay camera)', !!after && after.camera === 'gameplay', after ? after.camera : '');
  check('after skip: both boxers in the ring at their marks', !!after && ['red', 'blue'].every((c) => B(after, c).y === 1 && B(after, c).visible) && Math.abs(B(after, 'red').x - 1.2) < 0.05 && Math.abs(B(after, 'blue').x + 1.2) < 0.05, after ? JSON.stringify(after.boxers.map((b) => [b.x, b.z, b.y])) : '');
  check('ropes restored after skip', !!after && after.ropeGap === 0);
  // ---- referee in a live round ----
  await T('startMatchNow(30)'); await sleep(2500);
  const live = await waitFor((s) => s.match?.state === 'ACTIVE', 10000);
  check('match live after the cinematic', !!live);
  await T('ai(true)');
  let refMin = 9; let refOnLine = 9;
  const t1 = Date.now();
  while (Date.now() - t1 < 12000) {
    const s = await stats(); const r = s.referee; const a = B(s, 'red'); const b = B(s, 'blue');
    refMin = Math.min(refMin, Math.hypot(r.x - a.x, r.z - a.z), Math.hypot(r.x - b.x, r.z - b.z));
    const vx = b.x - a.x, vz = b.z - a.z; const t = Math.max(0, Math.min(1, ((r.x - a.x) * vx + (r.z - a.z) * vz) / (vx * vx + vz * vz)));
    refOnLine = Math.min(refOnLine, Math.hypot(r.x - (a.x + vx * t), r.z - (a.z + vz * t)));
    await sleep(200);
  }
  check('referee keeps clear of both fighters (>= 0.95 m)', refMin >= 0.95, `min ${refMin.toFixed(2)} m`);
  check('referee is never on the line between the fighters (> 0.6 m)', refOnLine > 0.6, `min ${refOnLine.toFixed(2)} m`);
  await shot('m7c-referee-live.png');
  const hitsBefore = (await T('hits()')).length;
  // ---- knockdown + referee count ----
  await T('ai(false)');
  await T("knockDown('blue', 18)"); // M7 refinement: low energy = longer count (a fresh boxer now rises by ~2)
  const counting = await waitFor((s) => s.referee?.state === 'count' && B(s, 'blue').count >= 3, 60000);
  check('referee counts the knockdown', !!counting, counting ? `counts ${counting.referee.counts.join(',')}` : '');
  const clockA = (await stats()).match.clock; await sleep(1000); const clockB = (await stats()).match.clock;
  check('round clock stopped during the count', clockA === clockB, `${clockA} -> ${clockB}`);
  const cornerS = await stats();
  const red = B(cornerS, 'red'); const blueD = B(cornerS, 'blue');
  const nc = Math.hypot(2.4 - blueD.x, -2.4 - blueD.z) >= Math.hypot(-2.4 - blueD.x, 2.4 - blueD.z) ? [2.4, -2.4] : [-2.4, 2.4];
  const d0 = Math.hypot(nc[0] - red.x, nc[1] - red.z); await sleep(3000); const red2 = B(await stats(), 'red');
  const d1 = Math.hypot(nc[0] - red2.x, nc[1] - red2.z);
  check('standing boxer walks towards the far neutral corner', d1 < d0 - 0.05 || d1 < 0.4, `dist ${d0.toFixed(2)} -> ${d1.toFixed(2)} (corner ${nc})`);
  await shot('m7c-count.png');
  const up = await waitFor((s) => B(s, 'blue').reaction === 'none', 60000);
  check('downed boxer gets up using the get-up animation', !!up, up ? '' : JSON.stringify({ c: await T("condition('blue')"), m: (await stats()).match?.state, b: B(await stats(), 'blue') }).slice(0, 400));
  check('referee cannot be hit: no hit events involve the referee', (await T('hits()')).every((h) => h.attacker !== 'ref' && h.defender !== 'ref'), `${(await T('hits()')).length - hitsBefore} new hits`);
  const fin = await stats();
  check('one render loop', fin.liveLoops === 1);
  check('no console errors', logs.filter((l) => !l.startsWith('console.warning')).length === 0, logs.slice(0, 3).join(' | '));
  console.log('fps', fin.fps, 'crowd', fin.crowd);
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, 'm7c-browser-check.json'), JSON.stringify({ checks, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 6));
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
