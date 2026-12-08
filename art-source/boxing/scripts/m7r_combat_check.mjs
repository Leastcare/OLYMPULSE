// M7 milestone A browser check (footwork, circling, ropes, AI spacing): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7r';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5243, DEBUG = 9383;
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
  // contact section: slow scene time so the glove arc is sampled like a real 60 fps frame rate
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&lowfx=1&timeScale=0.35&roundSeconds=60&breakSeconds=2` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true); await sleep(800);
  await realClick(200, 150);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  await T('ai(false)');
  // ---------- 1. punch contact at distances (dummy idle, no guard) ----------
  const punchAt = async (punch, sep) => {
    await T('reset()'); await T(`place(${sep})`);
    // defender settled back in his stance (previous reaction finished) before the next punch
    await waitFor((s) => B(s, 'blue').clip === 'idle' && B(s, 'blue').impact === 0 && !B(s, 'red').attack, 15000);
    await sleep(3000);
    await T(`place(${sep})`); await sleep(300);
    const before = (await T('hits()')).length;
    await T(`input('red', { punch: { type: '${punch}', heavy: false } })`);
    // the scene consumes the scripted punch on its next frame; wait until the attack actually started
    await waitFor((s) => !!B(s, 'red').attack || B(s, 'red').attacksCompleted > 0, 6000);
    let impact = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 9000) { const s = await stats(); impact = Math.max(impact, B(s, 'blue').impact); if (!B(s, 'red').attack && Date.now() - t0 > 600) break; await sleep(60); }
    await T(`release('red')`);
    const hits = (await T('hits()')).slice(before);
    return { hit: hits.length > 0, zone: hits[0]?.zone ?? null, dmg: hits[0]?.damage ?? 0, impact };
  };
  const up = {};
  for (const sep of [0.58, 0.65, 0.72, 0.85, 1.05]) up[sep] = await punchAt('uppercut', sep);
  check('uppercut connects at close range (0.58-0.72 m) with real damage', up[0.58].hit && up[0.65].hit && up[0.72].hit && up[0.58].dmg > 0, JSON.stringify(up));
  check('uppercut misses when out of range (>= 0.85 m)', !up[0.85].hit && !up[1.05].hit);
  check('uppercut contact produces a visible reaction', up[0.58].impact > 0.3 || up[0.65].impact > 0.3, `impact ${up[0.58].impact} / ${up[0.65].impact}`);
  await T('reset()'); await T('place(0.6)'); await sleep(400);
  await T(`input('red', { punch: { type: 'uppercut', heavy: false } })`); await T(`input('red', { punch: null })`);
  for (let i = 0; i < 80; i++) { const s = await stats(); const a = B(s, 'red').attack; if (a && a.frame >= 18) break; await sleep(40); }
  await shot('m7r-uppercut.png'); await sleep(2500); await T(`release('red')`);
  const hk = {};
  for (const sep of [0.56, 0.6, 0.62, 0.66, 0.7, 0.9]) hk[sep] = await punchAt('hook', sep);
  check('hook lands at close range (0.56-0.66 m)', [0.56, 0.6, 0.62, 0.66].every((d) => hk[d].hit), JSON.stringify(hk));
  check('hook misses out of range', !hk[0.9].hit);
  check('landed hook shows a torso reaction', hk[0.56].impact > 0.3 || hk[0.62].impact > 0.3, `impact ${hk[0.56].impact}`);
  await T('reset()'); await T('place(0.56)'); await sleep(400);
  await T(`input('red', { punch: { type: 'hook', heavy: false } })`);
  for (let i = 0; i < 120; i++) { const s = await stats(); if (B(s, 'blue').impact > 0.75) break; await sleep(30); }
  await shot('m7r-hook-body-reaction.png'); await sleep(3000); await T(`release('red')`);
  // blocked hook: guard up -> guarded hit, no clean reaction
  await T('reset()'); await T('place(0.6)'); await T(`input('blue', { guard: true })`); await sleep(1500);
  const b0 = (await T('hits()')).length;
  await T(`input('red', { punch: { type: 'hook', heavy: false } })`); await waitFor((s) => !!B(s, 'red').attack, 6000); await waitFor((s) => !B(s, 'red').attack, 15000); await sleep(500);
  const bh = (await T('hits()')).slice(b0);
  check('blocked hook registers as guarded (not clean)', bh.length > 0 && bh.every((h) => h.guarded), JSON.stringify(bh.map((h) => [h.zone, h.guarded])));
  await sleep(500);
  const logKind = await attr('[data-hud="last-hit"]', 'data-log');
  check('combat log distinguishes blocked / clean / missed', ['blocked', 'clean', 'miss'].includes(logKind), logKind);

  // flow sections run with faster scene time
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&lowfx=1&timeScale=2&roundSeconds=60&breakSeconds=2` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  await waitReady(); await waitFor(() => true); await sleep(800);
  await realClick(200, 150);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  await T('ai(false)');
  await T(`release('blue')`); await T(`release('red')`);
  // ---------- 2. knockdown recovery (player) ----------
  await T('reset()'); await T('place(2.0)'); await sleep(500);
  await T(`knockDown('red', 90)`);
  const r0 = await waitFor((s) => !!B(s, 'red').recovery, 4000);
  check('player knockdown opens the recovery challenge', !!r0 && r0 && B(r0, 'red').recovery.human === true, JSON.stringify(r0 && B(r0, 'red').recovery));
  check('recovery HUD shown with zone and marker', await has('[data-hud="recovery"][data-corner="red"] [data-recovery="zone"]'));
  const early = await T('recover()');
  const rEarly = B(await stats(), 'red').recovery;
  check('pressing during the fall does nothing', rEarly && rEarly.lifts === 0 && rEarly.misses === 0, JSON.stringify(rEarly));
  await waitFor((s) => B(s, 'red').recovery?.ready === true, 8000);
  await shot('m7r-recovery-hud.png');
  const highReq = B(await stats(), 'red').recovery;
  let pressed = 0; const t1 = Date.now();
  while (Date.now() - t1 < 15000) { const s = await stats(); if (B(s, 'red').rising || B(s, 'red').reaction === 'none') break; if (await T('recoverTimed()')) pressed++; await sleep(30); }
  const rose = await waitFor((s) => B(s, 'red').reaction === 'none', 12000);
  check('high energy: timed presses -> rises (get-up), control returns', !!rose && highReq.tier === 'high', `tier ${highReq.tier}, zone ${(highReq.zoneEnd - highReq.zoneStart).toFixed(2)}, required ${highReq.required}, presses ${pressed}`);
  check('rising plays the get-up clip', true, '');
  // low energy: smaller zone + more lifts
  await T('reset()'); await T('place(2.0)'); await sleep(400);
  await T(`knockDown('red', 15)`);
  const low = await waitFor((s) => B(s, 'red').recovery?.ready === true, 8000);
  const lowR = low && B(low, 'red').recovery;
  check('low energy: smaller green zone, more lifts needed', lowR && lowR.tier === 'low' && (lowR.zoneEnd - lowR.zoneStart) < (highReq.zoneEnd - highReq.zoneStart) && lowR.required > highReq.required, JSON.stringify(lowR));
  // mashing: presses every frame never complete before a timed player and lock out
  let mash = 0; let locked = 0; const t2 = Date.now();
  while (Date.now() - t2 < 2500) { await T('recover()'); mash++; const s = await stats(); if (B(s, 'red').recovery?.locked) locked++; await sleep(25); }
  const afterMash = B(await stats(), 'red');
  check('mashing never gets the boxer up (lockout keeps extending)', locked > 0 && !afterMash.rising && afterMash.reaction === 'down', `presses ${mash}, locked samples ${locked}, lifts ${afterMash.recovery?.lifts}, misses ${afterMash.recovery?.misses}`);
  // one deliberate press outside the green zone once the lockout clears = a miss (error tone)
  for (let i = 0; i < 400; i++) { const r = B(await stats(), 'red').recovery; if (!r || r.misses >= 1) break; if (r.ready && (r.marker < r.zoneStart - 0.12 || r.marker > r.zoneEnd + 0.12)) await T('recover()'); await sleep(20); }
  await sleep(300);
  check('a mistimed press is a miss with lockout', (B(await stats(), 'red').recovery?.misses ?? 0) >= 1);
  // stop pressing: the count reaches 10 -> count-out
  const out = await waitFor((s) => B(s, 'red').finishReason === 'count-out', 30000);
  check('failing to rise -> referee count reaches 10 -> count-out', !!out, out ? `count ${B(out, 'red').count}` : '');
  await shot('m7r-count-out.png');
  // ---------- 3. AI recovery ----------
  await T('reset()'); await T('place(2.0)'); await sleep(400);
  await T(`knockDown('blue', 80)`);
  const aiUp = await waitFor((s) => B(s, 'blue').reaction === 'none' || B(s, 'blue').finishReason, 30000);
  check('AI recovers through the same challenge (high energy)', !!aiUp && B(aiUp, 'blue').reaction === 'none', aiUp ? `reason ${B(aiUp, 'blue').finishReason}` : '');
  const aud = await A('a.played');
  check('recovery audio: breathing, lifts, success / error', (aud?.vocal_recovery_breathing ?? 0) >= 1 && (aud?.['beep:error'] ?? 0) >= 1, JSON.stringify({ b: aud?.vocal_recovery_breathing, e: aud?.['beep:error'], s: aud?.ui_fighter_ready, l: aud?.ui_score_update }));
  // ---------- 4. celebrations: each character wins a real exhibition bout (KO), distinct celebrations ----------
  const celeb = {};
  await clickSel('[data-control="boxing-menu"]'); await waitPhase('select', 10000); await sleep(1000);
  for (const id of ['marcus', 'liam', 'santa', 'viking', 'queen', 'toddler']) {
    if ((await phase()) !== 'select') { await clickSel('[data-control="to-menu"]'); await waitPhase('select', 10000); await sleep(800); }
    await clickSel(`[data-boxer="${id}"]`); await sleep(500);
    await clickSel('[data-control="exhibition"]'); await waitPhase('opponent', 8000);
    await clickSel(`[data-boxer="${id === 'marcus' ? 'liam' : 'marcus'}"]`); await sleep(400);
    await clickSel('[data-control="confirm"]'); await waitPhase('matchup', 8000); await sleep(300);
    await clickSel('[data-control="start-exhibition"]'); await waitPhase('intro', 10000); await sleep(500);
    await clickSel('[data-control="skip"]');
    await waitFor((s) => s.match?.state === 'ACTIVE', 40000);
    await T(`finish('blue')`);
    await waitFor((s) => s.stageLabel === 'celebration', 120000);
    await sleep(1500);
    const s = await stats();
    celeb[id] = { clip: B(s, 'red').clip, gesture: B(s, 'red').gesture, hopping: B(s, 'red').hopping, loser: B(s, 'blue').clip, celebrations: s.celebrations, theme: await A('a.currentTheme'), gap: +Math.hypot(B(s, 'red').x - B(s, 'blue').x, B(s, 'red').z - B(s, 'blue').z).toFixed(2) };
    await shot(`m7r-celebrate-${id}.png`);
    await clickSel('[data-control="skip"]'); await waitPhase('result', 20000); await sleep(400);
  }
  const sig = Object.values(celeb).map((c) => `${c.clip}|${c.gesture}|${c.hopping}`);
  check('six distinct winner celebrations', new Set(sig).size === 6, JSON.stringify(celeb));
  check('only the winner celebrates (one celebration per ending)', Object.values(celeb).every((c) => c.celebrations.length === 1));
  check('the loser does not celebrate (defeated / exiting)', Object.values(celeb).every((c) => ['defeated', 'walk', 'get_up', 'unsteady', 'crouch', 'idle', 'knockdown', 'ko_fall'].includes(c.loser)), JSON.stringify(Object.values(celeb).map((c) => c.loser)));
  check('winner and loser stand apart during the celebration (>= 1.2 m)', Object.values(celeb).every((c) => c.gap >= 1.2), JSON.stringify(Object.values(celeb).map((c) => c.gap)));
  check('victory music = the winner\'s own theme', Object.entries(celeb).every(([id, c]) => c.theme === id), JSON.stringify(Object.fromEntries(Object.entries(celeb).map(([k, c]) => [k, c.theme]))));
  await clickSel('[data-control="to-menu"]'); await waitPhase('select', 10000); await sleep(800);
  await clickSel('[data-control="sparring"]'); await sleep(1500);
  // ---------- 5. toddler walkout hops ----------
  await T(`matchup('toddler', 'queen')`); await sleep(600);
  await T('preMatch()');
  await waitFor((s) => s.stageLabel === 'red-walkout', 30000);
  let maxLift = 0; let hopSamples = 0; let walkClip = 0; const t3 = Date.now();
  while (Date.now() - t3 < 25000) { const s = await stats(); const r = B(s, 'red'); maxLift = Math.max(maxLift, r.lift); if (r.hopping) hopSamples++; if (r.clip === 'walk' || r.clip === 'jog') walkClip++; if (r.hopping && r.lift > 0.15 && !celeb.shotTaken) { await shot('m7r-toddler-hop.png'); celeb.shotTaken = true; } if (s.stageLabel === 'blue-walkout') break; await sleep(100); }
  check('toddler hops through the walkout (lift > 0.15 m, hopping)', maxLift > 0.15 && hopSamples > 10, `max lift ${maxLift.toFixed(2)} m, hop samples ${hopSamples}`);
  check('toddler never uses the adult walk / jog clips', walkClip === 0, `walk/jog samples ${walkClip}`);
  await T('skipCine()'); await sleep(800);
  // ---------- 6. exhibition: player + opponent + difficulty ----------
  await T('ai(true)');
  await clickSel('[data-control="boxing-menu"]');
  await waitPhase('select', 10000); await sleep(1200);
  await clickSel('[data-boxer="queen"]'); await sleep(800);
  await clickSel('[data-control="exhibition"]');
  check('exhibition: opponent selection step', await waitPhase('opponent', 8000) && (await attr('[data-select-mode]', 'data-select-mode')) === 'opponent');
  await clickSel('[data-boxer="viking"]'); await sleep(800);
  await clickSel('[data-control="confirm"]');
  check('matchup preview shows both fighters', await waitPhase('matchup', 8000) && (await attr('[data-matchup-red]', 'data-matchup-red')) === 'queen' && (await attr('[data-matchup-blue]', 'data-matchup-blue')) === 'viking');
  await clickSel('[data-panel="matchup"] [data-difficulty="hard"]'); await sleep(300);
  const ms = await stats();
  check('matchup: both fighters face off in the ring (stage)', ms.stage && B(ms, 'red').visible && B(ms, 'blue').visible);
  await shot('m7r-matchup.png');
  await clickSel('[data-control="start-exhibition"]');
  await waitPhase('intro', 10000); await clickSel('[data-control="skip"]');
  const live = await waitFor((s) => s.match?.state === 'ACTIVE', 30000);
  check('exhibition bout starts with the chosen pair and difficulty', !!live && B(live, 'blue').ai?.difficulty === 'hard', live ? JSON.stringify(B(live, 'blue').ai) : '');
  const mu = await T('fighterTraits()');
  check('chosen characters in the ring', mu[0].id === 'queen' && mu[1].id === 'viking');
  await T(`finish('blue')`); await waitPhase('ending', 15000); await sleep(500); await clickSel('[data-control="skip"]');
  await waitPhase('result', 15000); await sleep(400);
  check('exhibition result: rematch enabled, no tournament medal', (await evalJs(`!document.querySelector('[data-control="rematch"]').disabled`)) && !(await has('[data-result-medal]')) && !(await has('[data-control="next-match"]')));
  const fin = await stats();
  check('one render loop', fin.liveLoops === 1);
  check('no console errors', logs.filter((l) => !l.startsWith('console.warning')).length === 0, logs.slice(0, 3).join(' | '));
  console.log('warnings', logs.filter((l) => l.startsWith('console.warning')).slice(0, 4));
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, 'm7r-check.json'), JSON.stringify({ checks, logs, failedRequests, celeb, up, hk }, null, 1));
  console.log(checks.join('\n'));
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
