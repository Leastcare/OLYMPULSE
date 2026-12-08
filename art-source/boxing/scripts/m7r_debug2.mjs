// M7 milestone A browser check (footwork, circling, ropes, AI spacing): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7rdbg';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5244, DEBUG = 9384;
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
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&lowfx=1&timeScale=0.35&roundSeconds=60&breakSeconds=2` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true); await sleep(800);
  await realClick(200, 150);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  await T('ai(false)');
  // ---------- 1. punch contact at distances (dummy idle, no guard) ----------
  const punchAt = async (punch, sep) => {
    await T('reset()'); await T(`place(${sep})`); await sleep(500);
    const before = (await T('hits()')).length;
    await T(`input('red', { punch: { type: '${punch}', heavy: false } })`);
    await sleep(120); await T(`input('red', { punch: null })`);
    let impact = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 2600) { const s = await stats(); impact = Math.max(impact, B(s, 'blue').impact); if (!B(s, 'red').attack && Date.now() - t0 > 600) break; await sleep(60); }
    await T(`release('red')`);
    const hits = (await T('hits()')).slice(before);
    return { hit: hits.length > 0, zone: hits[0]?.zone ?? null, dmg: hits[0]?.damage ?? 0, impact };
  };
  const segD = (p, a, b) => { const v = b.map((x, i) => x - a[i]); const w = p.map((x, i) => x - a[i]); const t = Math.max(0, Math.min(1, (v[0]*w[0]+v[1]*w[1]+v[2]*w[2]) / (v[0]*v[0]+v[1]*v[1]+v[2]*v[2]))); return Math.hypot(...p.map((x, i) => x - (a[i] + v[i] * t))); };
  for (const sep of [0.56, 0.66]) {
    await T('reset()'); await T(`place(${sep})`); await sleep(4000); await T(`place(${sep})`); await T('hitDebug(true)');
    const vol = await T(`volumes('blue')`);
    console.log('blue body', JSON.stringify(vol));
    await T(`input('red', { punch: { type: 'hook', heavy: false } })`);
    const rows = [];
    for (let k = 0; k < 200; k++) { const d = await T(`diag('red')`); if (d.phase !== 'ready') { const g = d.glove; const vb = await T(`volumes('blue')`); rows.push([d.phase, +d.elapsed.toFixed(3), g.map((x) => +x.toFixed(3)).join(','), +segD(g, vb.bodyA, vb.bodyB).toFixed(3), +Math.hypot(...g.map((x, i) => x - vb.head[i])).toFixed(3)]); } if (rows.length && d.phase === 'ready') break; await sleep(10); }
    await T(`release('red')`);
    const uniq = rows.filter((r, i) => i === 0 || r[1] !== rows[i - 1][1]);
    console.log('hook sep', sep, 'hits', (await T('hits()')).length, JSON.stringify(await T('hitDebug(true)')), '[phase,t,glove,distBodyAxis(<0.2 hit),distHead(<0.17)]');
    for (const r of uniq) console.log('  ', JSON.stringify(r));
  }
  clearTimeout(HARD_DEADLINE); ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);