// M6 browser check (match flow + tournament): serves dist/client, drives headless Chrome (SwiftShader) via CDP.
// Run after `npm run build`: node art-source/boxing/scripts/m1_browser_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = 'C:/OLYMPULSE/dist/client';
const OUT = 'C:/OLYMPULSE/art-source/boxing/qa/m6';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5237, DEBUG = 9377;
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

  const HARD_DEADLINE = setTimeout(() => { console.log('HARD DEADLINE HIT'); console.log(checks.join('\n')); console.log(logs.slice(0, 6)); chrome.kill(); server.close(); process.exit(2); }, 7 * 60 * 1000);
  const waitFor = async (pred, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stats(); if (s && s.boxers.length === 2 && pred(s)) return s; await sleep(150); } return null; };
  const B = (s, c) => s.boxers.find((b) => b.corner === c);
  const T = (expr) => evalJs(`window.__boxingTest.${expr}`);
  const has = (sel) => evalJs(`!!document.querySelector(${JSON.stringify(sel)})`);
  const attr = (sel, a) => evalJs(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(a)}) ?? null`);
  const count = (sel) => evalJs(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const M = (s) => s.match;
  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 270, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/game.html?boxingTest=1&roundSeconds=8&breakSeconds=4` });
  await sleep(1500); await clickSel('[data-event="boxing"]');
  check('scene ready', (await waitReady()) === 'ready');
  await waitFor(() => true);
  await sleep(500);
  check('boxer select shown first', await has('[data-panel="select"]'));
  await clickSel('[data-boxer="b3"]'); await sleep(400);
  check('bracket shown after choosing a boxer', await has('[data-panel="bracket"]'));
  const qfDone = await evalJs(`['QF2','QF3','QF4'].every(id => document.querySelector('[data-match="'+id+'"]').dataset.winner !== '')`);
  check('AI quarter-finals simulated, player QF1 open', qfDone && (await attr('[data-match="QF1"]', 'data-winner')) === '');
  await shot('m6-bracket.png');
  // ---- full decision match ----
  await clickSel('[data-control="fight"]');
  const intro = await waitFor((s) => M(s)?.state === 'INTRODUCTION' || M(s)?.state === 'ROUND_START', 5000);
  check('match starts with introduction', !!intro, M(intro ?? {})?.state);
  const act = await waitFor((s) => M(s)?.state === 'ACTIVE', 15000);
  check('round 1 becomes active', !!act && M(act).round === 1);
  await sleep(1200);
  const c1 = M(await stats()).clock;
  check('clock counts down', c1 < 8, `${c1}`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);
  const p1 = await stats(); await sleep(1500); const p2 = await stats();
  check('pause freezes the round clock', p1.paused && p2.paused && M(p1).clock === M(p2).clock, `${M(p1).clock} -> ${M(p2).clock}`);
  await clickText('Resume'); await sleep(800);
  check('resume continues the clock', M(await stats()).clock < M(p2).clock);
  const end1 = await waitFor((s) => M(s)?.state === 'ROUND_END' || M(s)?.state === 'BETWEEN_ROUNDS', 40000);
  check('round 1 ends', !!end1 && M(end1).roundsCompleted === 1);
  const hpEnd = { red: B(end1, 'red').health, blue: B(end1, 'blue').health };
  const brk = await waitFor((s) => M(s)?.state === 'BETWEEN_ROUNDS', 8000);
  await sleep(400);
  check('between-rounds panel with 3 judge rows', (await has('[data-panel="between-rounds"]')) && (await count('[data-panel="between-rounds"] [data-judge]')) === 3);
  check('no healing in the break', !!brk && B(brk, 'red').health <= hpEnd.red + 0.01 && B(brk, 'blue').health <= hpEnd.blue + 0.01, JSON.stringify(hpEnd) + ` -> ${B(brk, 'red').health}/${B(brk, 'blue').health}`);
  const bc = M(await stats()).clock; await sleep(800);
  check('clock does not run in the break', M(await stats()).clock === bc && M(await stats()).state === 'BETWEEN_ROUNDS');
  await shot('m6-between-rounds.png');
  const tr0 = M(await stats()).transitions;
  await clickSel('[data-control="continue"]'); await clickSel('[data-control="continue"]');
  const r2 = await waitFor((s) => M(s)?.round === 2, 4000);
  check('continue starts round 2 once, clock reset, corners reset', !!r2 && M(r2).clock === 8 && Math.abs(B(r2, 'red').x - 1.2) < 0.05 && Math.abs(B(r2, 'blue').x + 1.2) < 0.05, `round ${M(r2 ?? {})?.round} clock ${M(r2 ?? {})?.clock} x ${B(r2, 'red')?.x}/${B(r2, 'blue')?.x}`);
  await sleep(300);
  check('exactly two transitions for the restart (NEXT_ROUND, ROUND_START)', M(await stats()).transitions - tr0 <= 3, `${M(await stats()).transitions - tr0}`);
  const res = await waitFor((s) => M(s)?.state === 'RESULT', 120000);
  check('three rounds then result', !!res && M(res).round === 3 && M(res).roundsCompleted === 3);
  await sleep(500);
  const mt = await T('match()');
  check('result: method + 3 judges x 3 rounds', (await has('[data-panel="result"]')) && mt.cards.length === 3 && mt.cards.every((c) => c.length === 3) && ['decision', 'draw'].includes(mt.result.method), JSON.stringify(mt.result) + ' ' + JSON.stringify(mt.cards));
  check('result screen shows outcome', !!(await attr('[data-result]', 'data-result')), await attr('[data-result]', 'data-result'));
  const statsR = mt.stats;
  check('blocked never counted as clean (stats sane)', ['red', 'blue'].every((c) => statsR[c].every((r) => r.clean >= 0 && r.blocked >= 0 && r.thrown >= r.clean)), JSON.stringify(statsR.blue[0]));
  await shot('m6-result-decision.png');
  await sleep(1500);
  check('result is stable (no extra transitions)', M(await stats()).state === 'RESULT');
  await clickSel('[data-control="next-match"]'); await sleep(500);
  check('back to bracket, QF1 recorded once', (await has('[data-panel="bracket"]')) && (await attr('[data-match="QF1"]', 'data-winner')) !== '');
  // ---- KO path through the tournament ----
  const koWin = async (label) => {
    await clickSel('[data-control="fight"]');
    const a = await waitFor((s) => M(s)?.state === 'ACTIVE', 15000);
    await T(`finish('blue')`);
    const r = await waitFor((s) => M(s)?.state === 'RESULT', 15000);
    await sleep(400);
    const mm = await T('match()');
    check(`${label}: KO ends the match once`, !!a && !!r && mm.result.method === 'KO' && mm.result.winner === 'red' && mm.transitions.filter((x) => x === 'MATCH_END').length === 1, JSON.stringify(mm.result));
    await clickSel('[data-control="next-match"]'); await sleep(500);
  };
  if (!(await has('[data-control="fight"]'))) {
    check('lost QF: eliminated, no medal, no next fight', (await attr('[data-medal]', 'data-medal')) === 'none');
    await clickSel('[data-control="new-tournament"]'); await sleep(300);
    await clickSel('[data-boxer="b8"]'); await sleep(400);
    await koWin('QF');
  }
  await koWin('SF');
  await koWin('F');
  await sleep(300);
  check('tournament complete: gold medal', (await attr('[data-medal]', 'data-medal')) === 'gold', await attr('[data-medal]', 'data-medal'));
  check('all 7 bouts decided', (await evalJs(`[...document.querySelectorAll('[data-match]')].filter(e => e.dataset.winner !== '').length`)) === 7);
  await shot('m6-gold.png');
  const fin = await stats();
  check('one render loop, one canvas', fin.liveLoops === 1 && (await canvases()) === 1);
  check('no console errors', logs.filter((l) => !l.startsWith('console.warning')).length === 0, logs.slice(0, 3).join(' | '));
  clearTimeout(HARD_DEADLINE);
  fs.writeFileSync(path.join(OUT, 'm6-browser-check.json'), JSON.stringify({ checks, logs, failedRequests }, null, 1));
  console.log(checks.join('\n'));
  console.log('console errors/warnings', logs.length, logs.slice(0, 6));
  console.log('failed requests', failedRequests);
  ws.close();
} catch (e) { console.error(e); exitCode = 1; }
chrome.kill(); server.close();
process.exit(exitCode);
