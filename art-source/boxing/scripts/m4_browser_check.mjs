// M1 browser check: serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m4';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5234, DEBUG = 9374;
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

  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(120); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  const results = {};
  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 270, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1` });
  await sleep(1500);
  await clickSel('[data-event="boxing"]');
  check('scene ready (test hook)', (await waitReady()) === 'ready' && (await evalJs('!!window.__boxingTest')));
  await waitFor(() => true);
  const setup = async (sep, opts = {}) => {
    await T(`release('red')`); await T(`release('blue')`); await T('reset()'); await T(`place(${sep}, ${opts.lateral ?? 0})`);
    await T(`input('red', {})`); await T(`input('blue', {})`);
    await waitFor((s) => s.boxers.every((b) => !b.attack && b.reaction === 'none' && b.speed < 0.05 && b.clip === 'idle'), 30000);
    await sleep(400);
  };
  // throw a punch from `corner` and wait for it to finish; returns hits registered during it
  const throwPunch = async (corner, type, heavy = false) => {
    const before = (await T('hits()')).length;
    const done0 = B(await stats(), corner).attacksCompleted;
    await T(`input('${corner}', { punch: { type: '${type}', heavy: ${heavy} } })`);
    await waitFor((s) => B(s, corner).attack?.punch === type || B(s, corner).attacksCompleted > done0, 15000);
    await waitFor((s) => !B(s, corner).attack, 40000);
    await sleep(300);
    return (await T('hits()')).slice(before);
  };

  // 1-5: range sweep per punch, red -> blue
  const seps = [2.4, 1.6, 1.1, 0.8, 0.7, 0.6];
  for (const p of ['jab', 'cross', 'hook', 'uppercut']) {
    const row = [];
    for (const sep of seps) {
      await setup(sep);
      const hits = await throwPunch('red', p);
      row.push({ sep, n: hits.length, zone: hits[0]?.zone ?? '-', dmg: hits[0]?.damage ?? 0, q: hits[0]?.quality ?? 0, pt: hits[0]?.point?.map((v) => +v.toFixed(2)) });
    }
    results[p] = row;
    console.log('RANGE', p, JSON.stringify(row.map((r) => [r.sep, r.n, r.zone, r.dmg, r.q])));
    check(`${p}: no hit at 2.4 m and 1.6 m (out of reach)`, row.filter((r) => r.sep >= 1.6).every((r) => r.n === 0));
    check(`${p}: connects at close range`, row.some((r) => r.n === 1), JSON.stringify(row.filter((r) => r.n).map((r) => [r.sep, r.zone, r.dmg])));
    check(`${p}: never more than one hit per punch`, row.every((r) => r.n <= 1));
  }
  const best = (p) => { const hit = results[p].filter((r) => r.n === 1); return hit.length ? hit[hit.length - 1].sep : 0.7; };
  // hook strikes lower: zone recorded
  console.log('ZONES', JSON.stringify(Object.fromEntries(['jab', 'cross', 'hook', 'uppercut'].map((p) => [p, results[p].filter((r) => r.n).map((r) => r.zone)]))));
  const zonesSeen = new Set(Object.values(results).flat().filter((r) => r.n).map((r) => r.zone));
  check('head and body zones both registered across the punch set', zonesSeen.has('head') && zonesSeen.has('body'), [...zonesSeen].join(','));
  // 8: heavy damage
  const cs = best('cross');
  await setup(cs); const nH = await throwPunch('red', 'cross');
  await setup(cs); const hH = await throwPunch('red', 'cross', true);
  check('heavy cross deals more damage than normal at the same range', nH.length === 1 && hH.length === 1 && hH[0].heavy && hH[0].damage > nH[0].damage, `${nH[0]?.damage} -> ${hH[0]?.damage} (${hH[0]?.zone})`);
  // 9: guard
  await setup(cs); await T(`input('blue', { guard: true })`);
  await waitFor((s) => B(s, 'blue').guarding && B(s, 'blue').clip === 'guard_hold', 30000);
  const gH = await throwPunch('red', 'cross');
  check('guard reduces damage (hit registered, guarded, lower damage)', gH.length === 1 && gH[0].guarded && gH[0].damage < nH[0].damage, `${nH[0]?.damage} -> ${gH[0]?.damage} reaction ${gH[0]?.reaction}`);
  // 10: dodge away from the punch (actual displacement)
  const js = best('jab');
  for (const side of ['left', 'right']) {
    await setup(js);
    const v0 = await T(`volumes('blue')`);
    await T(`input('blue', { dodge: '${side}' })`);
    await waitFor(() => true);
    let moved = 0;
    for (let i = 0; i < 80 && moved < 0.25; i++) { const v = await T(`volumes('blue')`); moved = Math.hypot(v.x - v0.x, v.z - v0.z); await sleep(80); }
    const dH = await throwPunch('red', 'jab');
    check(`dodge ${side}: displaced ${moved.toFixed(2)} m, jab misses`, moved >= 0.25 && dH.length === 0, dH.map((h) => h.zone).join(','));
  }
  // dodge is not invincibility: same dodge but far too early (back to place before the punch)
  await setup(js);
  await T(`input('blue', { dodge: 'left' })`);
  await waitFor((s) => B(s, 'blue').mode === 'free', 40000);
  await T(`place(${js})`); await sleep(600);
  const late = await throwPunch('red', 'jab');
  check('after the dodge is over (blue back in line) the jab lands again', late.length === 1);
  // 11: weave lowers the head
  await setup(js);
  const h0 = (await T(`volumes('blue')`)).head[1];
  await T(`input('blue', { weave: true })`);
  let low = h0;
  for (let i = 0; i < 120 && h0 - low < 0.15; i++) { low = (await T(`volumes('blue')`)).head[1]; await sleep(80); }
  const wH = await throwPunch('red', 'jab');
  check(`weave: head lowered ${(h0 - low).toFixed(2)} m, no head hit`, h0 - low >= 0.15 && !wH.some((h) => h.zone === 'head'), wH.map((h) => h.zone).join(','));
  // 12: interruption: blue starts a hook (slow), red jabs (fast) -> blue's hook is cancelled
  await setup(js);
  const blueDone = B(await stats(), 'blue').attacksCompleted;
  await T(`input('blue', { punch: { type: 'hook', heavy: false } })`);
  await waitFor((s) => B(s, 'blue').attack?.punch === 'hook', 10000);
  const iH = await throwPunch('red', 'jab');
  const afterI = await stats();
  check('a hit interrupts the defender\'s attack (hook cancelled, reaction applied)', iH.length === 1 && B(afterI, 'blue').attacksCompleted === blueDone && iH[0].reaction !== 'block', `reaction ${iH[0]?.reaction}`);
  // reverse direction: blue hits red
  await setup(js);
  const rev = await throwPunch('blue', 'jab');
  check('blue -> red jab connects (both directions)', rev.length === 1 && rev[0].defender === 'red', rev.map((h) => `${h.zone} ${h.damage}`).join(','));
  // 13: knockdown
  await setup(cs);
  await T(`setHealth('blue', 3)`);
  const kd = await throwPunch('red', 'cross', true);
  const down = await waitFor((s) => B(s, 'blue').reaction === 'down' && B(s, 'blue').fall < -1.0, 30000);
  check('knockdown: low health + heavy cross -> down and tipped over', kd.length === 1 && kd[0].reaction === 'down' && !!down, `fall ${down ? B(down, 'blue').fall : '?'}`);
  await shot('kd-down.png');
  const onDown = await throwPunch('red', 'jab');
  check('downed boxer cannot be hit', onDown.length === 0);
  await T(`input('blue', { punch: { type: 'jab', heavy: false } })`); await sleep(1200);
  check('downed boxer cannot attack', !B(await stats(), 'blue').attack);
  const up = await waitFor((s) => B(s, 'blue').reaction === 'none' && B(s, 'blue').fall > -0.1, 90000);
  check('gets up after the down timer and returns to a fighting state', !!up && B(up, 'blue').health >= 35, up ? `health ${B(up, 'blue').health} KD ${B(up, 'blue').knockdowns}` : '');
  await shot('kd-up.png');
  // impact screenshot
  await setup(js);
  await T(`input('red', { punch: { type: 'jab', heavy: false } })`);
  await waitFor(() => false, 1400);
  await shot('hit-jab.png');
  // re-entry
  const memory = [];
  for (let i = 0; i < 2; i++) {
    await clickText('Events'); await sleep(800);
    await clickSel('[data-event="boxing"]'); await waitReady(); const m = await waitFor(() => true);
    memory.push({ g: m.geometries, t: m.textures, loops: m.liveLoops, canvases: await canvases() });
  }
  check('re-entry: 1 loop, 1 canvas, stable counts', memory.every((m) => m.loops === 1 && m.canvases === 1 && m.g === memory[0].g && m.t === memory[0].t), JSON.stringify(memory));

  fs.writeFileSync(path.join(OUT, 'm4-browser-check.json'), JSON.stringify({ checks, results, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 8));
  console.log('failed requests', failedRequests);
  if (logs.some((l) => l.startsWith('EXCEPTION') || l.startsWith('console.error')) || failedRequests.length) exitCode = 1;
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
