// M7 milestone A browser check (footwork, circling, ropes, AI spacing): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7bal';
fs.mkdirSync(OUT, { recursive: true });
const LANE = Number(process.env.LANE ?? 0);
const PORT = 5245 + LANE * 10, DEBUG = 9385 + LANE * 10;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.ogg': 'audio/ogg', '.map': 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(ROOT, url.pathname === '/' ? 'game.html' : decodeURIComponent(url.pathname));
  if (!file.startsWith(path.normalize(ROOT)) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${path.join(OUT, `profile${LANE}`)}`,
  '--use-angle=d3d11', '--enable-gpu', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--no-first-run', 'about:blank',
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

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(rows.join('\n')); chrome.kill(); server.close(); process.exit(2); }, 40 * 60 * 1000);
  const rows = [];
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(200); } return null; };
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&timeScale=2&lowfx=1` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true); await sleep(800);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  const pairs = (process.env.PAIRS ?? 'liam:marcus,santa:liam,santa:marcus,viking:liam,viking:marcus,queen:liam,queen:marcus,toddler:liam,toddler:marcus,viking:queen,santa:toddler').split(',').map((x) => x.split(':'));
  const SCENE_S = Number(process.env.SCENE ?? 45);
  const tally = {};
  const fight = async (red, blue, seed) => {
    await T(`matchup('${red}', '${blue}')`); await sleep(800);
    await T(`aiBoth(true, 'normal', ${seed})`); await T('ai(true)');
    await T(`startMatchNow(${SCENE_S + 5})`);
    await waitFor((s) => s.match?.state === 'ACTIVE', 20000);
    const t0 = (await T(`diag('red')`)).time;
    const dg = { red: { starts: 0, prev: 'ready', rope: 0, punches: {} }, blue: { starts: 0, prev: 'ready', rope: 0, punches: {} }, sep: [], states: {}, n: 0 };
    for (;;) {
      const d = await T(`diag('red')`); const s = await stats();
      if (process.env.DIAG) {
        const db = await T(`diag('blue')`); dg.n++;
        for (const [c, x] of [['red', d], ['blue', db]]) { if (x.phase !== 'ready' && dg[c].prev === 'ready') { dg[c].starts++; dg[c].punches[x.punch] = (dg[c].punches[x.punch] ?? 0) + 1; } dg[c].prev = x.phase; const b = B(s, c); if (Math.max(Math.abs(b.x), Math.abs(b.z)) > 2.3) dg[c].rope++; }
        dg.sep.push(Math.hypot(B(s, 'red').x - B(s, 'blue').x, B(s, 'red').z - B(s, 'blue').z));
        const st = B(s, 'blue').ai?.state ?? '-'; dg.states[st] = (dg.states[st] ?? 0) + 1;
      }
      if (d.time - t0 >= SCENE_S || B(s, 'red').finishReason || B(s, 'blue').finishReason) break; await sleep(process.env.DIAG ? 120 : 500);
    }
    if (process.env.DIAG) { const sp = dg.sep.slice().sort((a, b) => a - b); console.log(`  [${red} red vs ${blue} blue] starts ${dg.red.starts}/${dg.blue.starts} punches ${JSON.stringify(dg.red.punches)} / ${JSON.stringify(dg.blue.punches)} rope ${(dg.red.rope / dg.n).toFixed(2)}/${(dg.blue.rope / dg.n).toFixed(2)} sep p10/50/90 ${[0.1, 0.5, 0.9].map((q) => sp[Math.floor(q * (sp.length - 1))]?.toFixed(2)).join('/')} blueAI ${JSON.stringify(dg.states)}`); }
    const hits = await T('hits()');
    const dmg = { red: 0, blue: 0 }; const n = { red: 0, blue: 0 };
    for (const h of hits) { dmg[h.attacker] += h.damage; n[h.attacker]++; }
    const s = await stats();
    if (process.env.DIAG) console.log(`  [${red} red vs ${blue} blue] dmg ${dmg.red.toFixed(0)}/${dmg.blue.toFixed(0)} hits ${n.red}/${n.blue}`);
    return { dmg, n, kd: { red: B(s, 'blue').knockdowns, blue: B(s, 'red').knockdowns }, fps: s.fps };
  };
  for (const [a, b] of pairs) {
    const seed = Number(process.env.SEED ?? 0);
    const r1 = await fight(a, b, 11 + seed);
    const r2 = await fight(b, a, 23 + seed);
    // a's total damage dealt over both orientations vs b's
    const da = r1.dmg.red + r2.dmg.blue; const db = r1.dmg.blue + r2.dmg.red;
    const ratio = db > 0 ? da / db : 99;
    rows.push(`${a} vs ${b}: dmg ${da.toFixed(0)} - ${db.toFixed(0)} (ratio ${ratio.toFixed(2)}), hits ${r1.n.red + r2.n.blue}-${r1.n.blue + r2.n.red}, KDs ${r1.kd.red + r2.kd.blue}-${r1.kd.blue + r2.kd.red}, fps ${r1.fps}/${r2.fps}`);
    console.log(rows[rows.length - 1]);
    for (const [id, d, o] of [[a, da, db], [b, db, da]]) { tally[id] = tally[id] ?? { dealt: 0, taken: 0 }; tally[id].dealt += d; tally[id].taken += o; }
  }
  for (const [id, t] of Object.entries(tally)) rows.push(`${id}: dealt/taken ${(t.dealt / Math.max(1, t.taken)).toFixed(2)}`);
  await T('aiBoth(false)');
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, `m7-balance-probe-${LANE}.txt`), rows.join('\n'));
  console.log(rows.join('\n'));
  console.log(checks.join('\n'));
  console.log('console', logs.slice(0, 4));
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
