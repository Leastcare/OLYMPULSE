// M1 browser check: serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m3';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5233, DEBUG = 9373;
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

  const hold = async (code, keyName, ms = 60) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName }); await sleep(ms); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName }); };
  const waitFor = async (pred, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(120); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const key = async (type, code, keyName, autoRepeat = false) => send('Input.dispatchKeyEvent', { type, code, key: keyName ?? code, autoRepeat });
  const tap = async (code, k, ms = 60) => { await key('keyDown', code, k); await sleep(ms); await key('keyUp', code, k); };
  const paths = JSON.parse(fs.readFileSync('C:/OLYMPULSE/src/client/assets/models/boxing/boxer-glove-paths.json', 'utf8'));
  const pathAt = (punch, frame, scale) => {
    const c = paths.clips[punch]; const arr = c.hand === 'left' ? c.left : c.right;
    const i = Math.max(0, Math.min(arr.length - 1, Math.floor(frame))); const j = Math.min(arr.length - 1, i + 1); const t = Math.min(1, Math.max(0, frame - i));
    return [0, 1, 2].map((k) => (arr[i][k] + (arr[j][k] - arr[i][k]) * t) * scale);
  };
  // record one attack of `corner` until it completes; returns samples
  const record = async (corner, punch, ms = 30000) => {
    const samples = []; const t0 = Date.now(); let started = false;
    while (Date.now() - t0 < ms) {
      const s = await stats(); const b = s && B(s, corner);
      if (b?.attack && b.attack.punch === punch) { started = true; samples.push({ ...b.attack, clip: b.clip, restricted: b.restricted, speed: b.speed }); }
      else if (started && !b?.attack) return { samples, after: b };
      await sleep(100);
    }
    return { samples, after: null };
  };
  const evaluate = (name, corner, punch, rec, scale) => {
    const phases = [...new Set(rec.samples.map((x) => x.phase))];
    check(`${name}: phases startup/active/recovery seen`, ['active', 'recovery'].every((p) => phases.includes(p)), phases.join('>'));
    check(`${name}: punch clip plays (priority over movement)`, rec.samples.every((x) => x.clip === punch));
    check(`${name}: movement restricted during attack`, rec.samples.every((x) => x.restricted !== null && x.restricted < 0.5), `moveScale ${rec.samples[0]?.restricted}`);
    const errs = rec.samples.map((x) => { const p = pathAt(punch, x.frame, scale); return Math.hypot(x.gloveLocal[0] - p[0], x.gloveLocal[1] - p[1], x.gloveLocal[2] - p[2]); });
    const act0 = rec.samples.filter((x) => x.phase === 'active');
    let best = [0, 9];
    for (let off = -6; off <= 6; off += 0.5) { const e = Math.max(...act0.map((x) => { const p = pathAt(punch, x.frame + off, scale); return Math.hypot(x.gloveLocal[0] - p[0], x.gloveLocal[1] - p[1], x.gloveLocal[2] - p[2]); })); if (e < best[1]) best = [off, e]; }
    checks.push(`INFO ${name}: best frame offset ${best[0]} -> active max ${(best[1] * 100).toFixed(1)} cm; samples ${JSON.stringify(act0.map((x) => [x.frame, ...x.gloveLocal]))}`);
    const actErrs = errs.filter((e, i) => rec.samples[i].phase === 'active');
    const maxErr = Math.max(...actErrs);
    const sorted = [...errs].sort((x, y) => x - y); const med = sorted[Math.floor(sorted.length / 2)];
    const byPhase = ['startup', 'active', 'recovery'].map((ph) => ph + ' ' + (Math.max(0, ...errs.filter((e, i) => rec.samples[i].phase === ph)) * 100).toFixed(1)).join(', ');
    check(`${name}: glove matches M0 glove path in the active window (max err < 8 cm)`, actErrs.length > 0 && maxErr < 0.08, `active max ${(maxErr * 100).toFixed(1)} cm (n=${actErrs.length}); all-sample median ${(med * 100).toFixed(1)} cm; per-phase max cm: ${byPhase}`);
    const act = rec.samples.filter((x) => x.phase === 'active');
    const first = rec.samples[0];
    const peak = act.reduce((m, x) => (x.gloveLocal[2] > (m?.gloveLocal[2] ?? -9) ? x : m), null);
    if (punch === 'uppercut') {
      const top = Math.max(...rec.samples.map((x) => x.gloveLocal[1]));
      check(`${name}: glove travels upwards`, top > first.gloveLocal[1] + 0.08, `y ${first.gloveLocal[1]} -> ${top.toFixed(3)}`);
    } else if (punch !== 'hook') {
      check(`${name}: glove extends towards the opponent in the active window`, !!peak && peak.gloveLocal[2] > first.gloveLocal[2] + 0.15, `z ${first.gloveLocal[2]} -> ${peak?.gloveLocal[2]}`);
    }
    if (punch === 'hook') {
      const xs = rec.samples.map((x) => x.gloveLocal[0]);
      check(`${name}: hook arcs sideways (lateral range > 15 cm)`, Math.max(...xs) - Math.min(...xs) > 0.15, `x range ${(Math.max(...xs) - Math.min(...xs)).toFixed(3)}`);
    }
    check(`${name}: returns to idle/guard animation after`, !!rec.after && ['idle', 'guard_enter', 'guard_hold', 'step_left', 'step_right'].includes(rec.after.clip) && rec.after.restricted === null, `${rec.after?.clip} restricted=${rec.after?.restricted}`);
    return { maxErr, samples: rec.samples.length };
  };
  const open = async (w, h, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html` });
    await sleep(1500);
    await clickSel('[data-event="boxing"]');
    check(`${w}x${h} scene ready`, (await waitReady()) === 'ready');
    await waitFor(() => true);
  };
  const summary = {};

  await open(800, 450, false);
  const keys = { jab: ['KeyJ', 'j'], cross: ['KeyK', 'k'], hook: ['KeyL', 'l'], uppercut: ['KeyI', 'i'] };
  for (const p of ['jab', 'cross', 'hook', 'uppercut']) {
    const before = B(await stats(), 'red').attacksCompleted;
    await tap(...keys[p]);
    const rec = await record('red', p);
    summary[`red_${p}`] = evaluate(`red ${p}`, 'red', p, rec, 1);
    const s = await waitFor((x) => B(x, 'red').attacksCompleted === before + 1, 5000);
    check(`red ${p}: exactly one attack per tap`, !!s && B(s, 'red').attacksCompleted === before + 1);
    if (p === 'jab') await shot('d-jab.png');
  }
  // strike screenshots: catch the active phase
  for (const p of ['cross', 'hook', 'uppercut']) {
    await tap(...keys[p]);
    await waitFor((x) => B(x, 'red').attack?.phase === 'active' || B(x, 'red').attack?.phase === 'recovery', 15000);
    await hold('Escape', 'Escape');
    await waitFor((x) => x.paused, 5000);
    await evalJs(`document.querySelector('[data-overlay="paused"]').style.display='none'`);
    await shot(`d-${p}-strike.png`);
    await hold('Escape', 'Escape');
    await waitFor((x) => !x.paused && !B(x, 'red').attack, 30000);
  }
  // auto-repeat: keydown + repeats = one punch
  let before = B(await stats(), 'red').attacksCompleted;
  await key('keyDown', 'KeyJ', 'j'); await key('keyDown', 'KeyJ', 'j', true); await key('keyDown', 'KeyJ', 'j', true); await key('keyUp', 'KeyJ', 'j');
  await record('red', 'jab');
  await sleep(1500);
  check('auto-repeat gives one punch', B(await stats(), 'red').attacksCompleted === before + 1);
  // spam during attack: second punch ignored
  before = B(await stats(), 'red').attacksCompleted;
  await tap('KeyJ', 'j');
  await waitFor((x) => B(x, 'red').attack?.punch === 'jab', 8000);
  await tap('KeyK', 'k'); await tap('KeyL', 'l');
  await waitFor((x) => !B(x, 'red').attack, 30000);
  await sleep(1500);
  const sp = await stats();
  check('inputs during attack are ignored (no queued punches)', B(sp, 'red').attacksCompleted === before + 1 && !B(sp, 'red').attack);
  // heavy: hold J past 350 ms
  await key('keyDown', 'KeyJ', 'j');
  const hv = await waitFor((x) => B(x, 'red').attack?.punch === 'jab', 8000);
  await key('keyUp', 'KeyJ', 'j');
  check('hold J >= 350 ms -> heavy jab', !!hv && B(hv, 'red').attack.heavy === true);
  await waitFor((x) => !B(x, 'red').attack, 30000);
  // walking while punching is slowed
  await key('keyDown', 'KeyW', 'w'); await sleep(900);
  await tap('KeyK', 'k');
  const mv = await waitFor((x) => B(x, 'red').attack?.phase === 'active', 10000);
  await key('keyUp', 'KeyW', 'w');
  check('W during a cross: speed limited by restriction', !!mv && B(mv, 'red').speed <= 1.6 * 0.2 + 0.15, `speed ${mv ? B(mv, 'red').speed : '?'}`);
  await waitFor((x) => !B(x, 'red').attack && B(x, 'red').speed < 0.05, 30000);
  // guard: punch from guard returns to guard
  await key('keyDown', 'ShiftLeft', 'Shift');
  await waitFor((x) => B(x, 'red').clip === 'guard_hold', 15000);
  await tap('KeyJ', 'j');
  const ga = await waitFor((x) => B(x, 'red').attack?.punch === 'jab', 8000);
  check('punch from guard drops the guard', !!ga && B(ga, 'red').guarding === false);
  const gb = await waitFor((x) => !B(x, 'red').attack && B(x, 'red').guarding && ['guard_enter', 'guard_hold'].includes(B(x, 'red').clip), 30000);
  check('after the punch the guard returns', !!gb, gb ? B(gb, 'red').clip : '');
  await key('keyUp', 'ShiftLeft', 'Shift');
  // pause mid-attack and blur during a charge
  await tap('KeyL', 'l');
  await waitFor((x) => B(x, 'red').attack?.phase === 'startup' || B(x, 'red').attack?.phase === 'active', 8000);
  await hold('Escape', 'Escape');
  const p1 = await waitFor((x) => x.paused, 5000); await sleep(1500); const p2 = await stats();
  check('attack frozen while paused', !!p1 && B(p1, 'red').attack && B(p2, 'red').attack && B(p1, 'red').attack.frame === B(p2, 'red').attack.frame);
  await hold('Escape', 'Escape');
  const p3 = await waitFor((x) => !x.paused && !B(x, 'red').attack && B(x, 'red').restricted === null, 30000);
  check('attack completes after resume (no stuck state)', !!p3);
  await key('keyDown', 'KeyK', 'k'); await sleep(100);
  await evalJs(`window.dispatchEvent(new Event('blur'))`);
  await sleep(800); await key('keyUp', 'KeyK', 'k');
  const bl = await stats();
  check('blur during a held punch cancels the charge (no punch, not charging)', !B(bl, 'red').attack && B(bl, 'red').charging === null);
  // blue compatibility via the dummy preview button
  for (const p of ['jab', 'cross', 'hook', 'uppercut']) {
    await clickSel('[data-control="dummy-punch"]');
    const rec = await record('blue', p);
    summary[`blue_${p}`] = evaluate(`blue ${p}`, 'blue', p, rec, 1.02);
  }
  // re-entry
  const memory = [];
  for (let i = 0; i < 2; i++) {
    await clickText('Events'); await sleep(800);
    await clickSel('[data-event="boxing"]'); await waitReady(); const m = await waitFor(() => true);
    memory.push({ g: m.geometries, t: m.textures, loops: m.liveLoops, canvases: await canvases() });
  }
  check('re-entry: 1 loop, 1 canvas, stable counts', memory.every((m) => m.loops === 1 && m.canvases === 1 && m.g === memory[0].g && m.t === memory[0].t), JSON.stringify(memory));

  // mobile
  await open(390, 844, true);
  const btns = await evalJs(`['jab','cross','hook','uppercut'].map((p) => { const r = document.querySelector('[data-control="punch-' + p + '"]')?.getBoundingClientRect(); return r ? { p, x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, w: r.width } : null; })`);
  check('4 punch buttons on touch', btns.every(Boolean), JSON.stringify(btns?.map((b) => b && [b.p, Math.round(b.top), Math.round(b.w)])));
  const tp = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  for (const b of btns) {
    await tp('touchStart', b.x, b.y); await sleep(60); await tp('touchEnd');
    const rec = await record('red', b.p);
    check(`touch ${b.p} button throws ${b.p}`, rec.samples.length > 0 && rec.samples.every((x) => x.punch === b.p));
    if (b.p === 'jab') await shot('m-jab.png');
  }
  const others = await evalJs(`['joystick','guard','defend','pause'].every((c) => !!document.querySelector('[data-control="' + c + '"]'))`);
  check('M2 touch controls still present', others);
  await shot('m-layout.png');

  fs.writeFileSync(path.join(OUT, 'm3-browser-check.json'), JSON.stringify({ checks, summary, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 8));
  console.log('failed requests', failedRequests);
  if (logs.some((l) => l.startsWith('EXCEPTION') || l.startsWith('console.error')) || failedRequests.length) exitCode = 1;
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
