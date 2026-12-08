// M7 milestone A browser check (footwork, circling, ropes, AI spacing): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m7full';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5240, DEBUG = 9380;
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

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(checks.join('\n')); console.log(logs.slice(0, 6)); chrome.kill(); server.close(); process.exit(2); }, 22 * 60 * 1000);
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(200); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  const A = (expr) => evalJs(`(() => { const a = window.__boxingAudio; return a ? (${expr}) : null; })()`);
  const has = (sel) => evalJs(`!!document.querySelector(${JSON.stringify(sel)})`);
  const attr = (sel, a) => evalJs(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(a)}) ?? null`);
  const phase = () => attr('[data-phase]', 'data-phase');
  const waitPhase = async (p, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await phase()) === p) return true; await sleep(250); } return false; };
  const realClick = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
  const view = async (w, h, mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await view(480, 270, false);
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&roundSeconds=6&breakSeconds=2&timeScale=3&lowfx=1` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true); await sleep(800);
  await realClick(200, 200); // user gesture: unlocks Web Audio
  // ---- character select ----
  check('character select first, with 6 roster entries', (await has('[data-panel="select"]')) && (await evalJs(`document.querySelectorAll('[data-boxer]').length`)) === 6);
  check('stat bars shown (7 stats)', (await evalJs(`document.querySelectorAll('[data-stat]').length`)) === 7);
  const st0 = (await waitFor((s) => s.camera === 'select', 20000)) ?? (await stats());
  check('3D showcase: selected character alone, select camera', st0.stage && st0.camera === 'select' && B(st0, 'red').visible && !B(st0, 'blue').visible, `${st0.camera}`);
  await shot('m7-select-desktop.png');
  await clickSel('[data-boxer="santa"]'); await sleep(2500);
  const st1 = await stats();
  check('highlight switches the 3D preview (Santa)', (await attr('[data-selected-name]', 'data-selected-name')) === 'santa' && B(st1, 'red').visible, JSON.stringify(st1.boxers.map((b) => b.clip)));
  check('selection sound played', ((await A('a.played.ui_character_select')) ?? 0) >= 1, `audio unlocked: ${await A('a.unlocked')}`);
  await shot('m7-select-santa.png');
  await view(360, 640, true); await sleep(1200); await shot('m7-select-portrait.png');
  await view(640, 360, true); await sleep(1200); await shot('m7-select-landscape-mobile.png');
  await view(480, 270, false); await sleep(600);
  // ---- exhibition bout: walkout themes, skip, KO, ending, dashboard, rematch ----
  await clickSel('[data-control="exhibition"]');
  // M7 refinement: exhibition now picks an opponent, then shows the matchup preview
  check('exhibition: opponent step', await waitPhase('opponent', 8000));
  await clickSel('[data-control="confirm"]');
  check('exhibition: matchup preview', await waitPhase('matchup', 8000));
  await sleep(300); await clickSel('[data-control="start-exhibition"]');
  check('intro phase starts', await waitPhase('intro', 15000));
  const walk = await waitFor((s) => s.stageLabel === 'red-walkout', 40000);
  check('red walkout runs', !!walk);
  await sleep(2500);
  check('character entrance theme plays (Santa)', (await A('a.currentTheme')) === 'santa', `theme ${await A('a.currentTheme')}`);
  await shot('m7-intro-hud.png');
  await clickSel('[data-control="skip"]');
  check('skip -> match', await waitPhase('match', 15000));
  const live = await waitFor((s) => s.match?.state === 'ACTIVE', 60000);
  await sleep(1500);
  check('round 1 live after the skip', !!live);
  check('match bell + "fight" audio cues', ((await A('a.played.bell_strike_single_a')) ?? 0) >= 1 && ((await A('a.played.announcer_fight')) ?? 0) >= 1);
  await shot('m7-fight-hud.png');
  await T(`finish('blue')`);
  check('KO -> ending cinematic', await waitPhase('ending', 15000));
  await sleep(3000); await shot('m7-ending-ko.png');
  const ann = await waitFor((s) => s.stageLabel === 'announcement', 40000);
  check('announcement beat', !!ann);
  await sleep(2500); await shot('m7-ending-announce.png');
  await waitFor(() => true, 100); for (let i = 0; i < 40 && !/winner/i.test((await A('a.announced.join(" | ")')) ?? ''); i++) await sleep(500);
  const annText = await A('a.announced.join(" | ")');
  check('announcer declares the real winner by knockout', /winner by knockout/i.test(annText ?? ''), (annText ?? '').slice(-140));
  await clickSel('[data-control="skip"]');
  check('ending -> result dashboard', await waitPhase('result', 15000));
  await sleep(600);
  check('dashboard: victory by KO, stats table and scorecards', (await attr('[data-result]', 'data-result')) === 'victory' && (await attr('[data-method]', 'data-method')) === 'KO' && (await has('[data-stats]')) && (await has('[data-scorecards]')));
  const exitS = await stats();
  check('loser left the ring physically (hidden at the tunnel after exit)', !B(exitS, 'blue').visible || B(exitS, 'blue').y === 0, JSON.stringify(B(exitS, 'blue')).slice(0, 120));
  await shot('m7-result-desktop.png');
  await view(360, 640, true); await sleep(900); await shot('m7-result-portrait.png');
  await view(480, 270, false); await sleep(500);
  check('rematch available in an exhibition', (await evalJs(`!document.querySelector('[data-control="rematch"]').disabled`)) === true);
  await clickSel('[data-control="rematch"]');
  check('rematch restarts the bout (intro)', await waitPhase('intro', 15000));
  await clickSel('[data-control="skip"]');
  await waitPhase('match', 15000);
  // decision path: 3 short rounds, no KO
  await T('ai(false)');
  const res = await waitPhase('ending', 300000);
  check('3 rounds -> decision ending', res);
  const cards = await waitFor((s) => s.stageLabel === 'scorecards' || s.stageLabel === 'announcement', 40000);
  check('final bell -> corners -> scorecards beat', !!cards);
  await sleep(1500); await shot('m7-ending-decision.png');
  await clickSel('[data-control="skip"]');
  await waitPhase('result', 15000); await sleep(500);
  check('decision / draw result shown', ['decision', 'draw'].includes(await attr('[data-method]', 'data-method')));
  await clickSel('[data-control="to-menu"]');
  check('boxing hub returns to select', await waitPhase('select', 15000));
  // ---- tournament: QF (KO), SF (KO), F (KO) -> podium -> summary ----
  await sleep(1500);
  await clickSel('[data-boxer="viking"]'); await sleep(1500);
  await clickSel('[data-control="confirm"]');
  check('confirm -> bracket', await waitPhase('bracket', 10000));
  await sleep(500); await shot('m7-bracket.png');
  for (const r of ['QF', 'SF', 'F']) {
    await clickSel('[data-control="fight"]');
    await waitPhase('intro', 10000); await sleep(1200);
    await clickSel('[data-control="skip"]');
    await waitPhase('match', 15000);
    await waitFor((s) => s.match?.state === 'ACTIVE', 60000);
    await T(`finish('blue')`);
    await waitPhase('ending', 15000); await sleep(800);
    await clickSel('[data-control="skip"]');
    const ok = await waitPhase('result', 15000); await sleep(600);
    const prog = await attr('[data-progression]', 'data-progression') ?? await evalJs(`document.querySelector('[data-progression]')?.textContent ?? ''`);
    check(`${r}: won by KO, progression shown`, ok && (await attr('[data-result]', 'data-result')) === 'victory', await evalJs(`document.querySelector('[data-progression]')?.textContent ?? ''`));
    await clickSel('[data-control="next-match"]');
    if (r !== 'F') await waitPhase('bracket', 10000);
  }
  check('final won -> medal ceremony', await waitPhase('podium', 20000));
  const pod = await waitFor((s) => s.stageLabel === 'ceremony', 30000);
  check('podium sequence running (ceremony camera)', !!pod, pod?.camera);
  await sleep(6000); await shot('m7-podium.png');
  check('medal fanfare played', ((await A('a.played.fanfare_medal_ceremony')) ?? 0) >= 1);
  const champ = await waitFor((s) => s.stageLabel === 'champion', 60000);
  check('champion beat reached', !!champ);
  await sleep(2500); await shot('m7-podium-champion.png');
  await clickSel('[data-control="skip"]');
  check('ceremony -> final standings', await waitPhase('summary', 15000));
  await sleep(500);
  const medals = await evalJs(`[...document.querySelectorAll('[data-final-medal]')].map(e => e.dataset.finalMedal)`);
  check('standings: 1 gold, 1 silver, 2 bronze; player champion', JSON.stringify(medals) === JSON.stringify(['gold', 'silver', 'bronze', 'bronze']) && (await attr('[data-champion]', 'data-champion')) === 'viking', JSON.stringify(medals));
  await shot('m7-summary.png');
  // ---- settings ----
  await clickSel('[data-control="to-menu"]'); await waitPhase('select', 10000);
  await clickSel('[data-control="settings"]'); await sleep(300);
  check('audio settings panel (4 sliders + mute)', (await evalJs(`document.querySelectorAll('[data-volume]').length`)) === 4 && (await has('[data-control="mute"]')));
  await clickSel('[data-control="mute"]'); await sleep(200);
  check('mute applies', (await A('a.volumes.muted')) === true);
  await clickSel('[data-control="mute"]');
  const fin = await stats();
  check('one render loop, one canvas', fin.liveLoops === 1 && (await canvases()) === 1);
  check('no console errors', logs.filter((l) => !l.startsWith('console.warning')).length === 0, logs.slice(0, 3).join(' | '));
  console.log('warnings', logs.filter((l) => l.startsWith('console.warning')).slice(0, 4));
  console.log('audio played', JSON.stringify(await A('a.played')));
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, 'm7-full-check.json'), JSON.stringify({ checks, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('failed requests', failedRequests);
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
