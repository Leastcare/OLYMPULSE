import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BoxingMatch, DEFAULT_MATCH, advancingCorner } from './boxingMatch.ts';
import type { MatchConfig, MatchEvent, MatchResult, MatchSignals } from './boxingMatch.ts';
import type { HitEvent } from './boxingCombat.ts';

const CFG: MatchConfig = { ...DEFAULT_MATCH, roundSeconds: 10, breakSeconds: 3, introSeconds: 1, roundStartSeconds: 1, roundEndSeconds: 1, matchEndSeconds: 1 };
const calm: MatchSignals = { anyDown: false, finishedCorner: null };
const tick = (m: BoxingMatch, seconds: number, sig: MatchSignals = calm, dt = 0.1) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) m.update(dt, sig);
};
const hit = (p: Partial<HitEvent> = {}): HitEvent => ({
  attacker: 'red', defender: 'blue', punch: 'cross', heavy: false, zone: 'head', quality: 1, clean: true,
  guarded: false, damage: 7, time: 0, point: [0, 0, 0], reaction: 'hit', ...p,
});
const toActive = (m: BoxingMatch) => {
  m.start();
  tick(m, 2.05);
  assert.equal(m.state, 'ACTIVE');
};

void describe('BoxingMatch lifecycle', () => {
  void it('starts in PRE_MATCH and the clock does not run before start', () => {
    const m = new BoxingMatch(CFG);
    tick(m, 5);
    assert.equal(m.state, 'PRE_MATCH');
    assert.equal(m.clock, 10);
  });

  void it('intro -> round start -> active, start() only once', () => {
    const m = new BoxingMatch(CFG);
    const ev: MatchEvent[] = [];
    m.on((e) => ev.push(e));
    m.start();
    m.start();
    assert.equal(m.state, 'INTRODUCTION');
    tick(m, 1.05);
    assert.equal(m.state, 'ROUND_START');
    assert.equal(m.round, 1);
    tick(m, 1.05);
    assert.equal(m.state, 'ACTIVE');
    assert.deepEqual(ev, ['introStarted', 'roundStarted', 'fightStarted']);
  });

  void it('clock counts down only while active; dt 0 (pause) freezes it', () => {
    const m = new BoxingMatch(CFG);
    toActive(m);
    tick(m, 2);
    assert.ok(Math.abs(m.clock - 8) < 0.15);
    const frozen = m.clock;
    for (let i = 0; i < 100; i++) m.update(0, calm);
    assert.equal(m.clock, frozen);
    tick(m, 1);
    assert.ok(m.clock < frozen);
  });

  void it('knockdown stops the clock', () => {
    const m = new BoxingMatch(CFG);
    toActive(m);
    const c = m.clock;
    tick(m, 3, { anyDown: true, finishedCorner: null });
    assert.equal(m.clock, c);
  });

  void it('round ends exactly once, break, then next round starts exactly once with full clock', () => {
    const m = new BoxingMatch(CFG);
    const ev: MatchEvent[] = [];
    m.on((e) => ev.push(e));
    toActive(m);
    tick(m, 10.1);
    assert.equal(m.state, 'ROUND_END');
    assert.equal(m.roundsCompleted, 1);
    tick(m, 1.05);
    assert.equal(m.state, 'BETWEEN_ROUNDS');
    const clockInBreak = m.clock;
    tick(m, 1);
    assert.equal(m.clock, clockInBreak, 'clock frozen during break');
    m.continueBreak();
    m.update(0.01, calm);
    assert.equal(m.state, 'ROUND_START');
    assert.equal(m.round, 2);
    assert.equal(m.clock, 10);
    assert.equal(ev.filter((e) => e === 'roundEnded').length, 1);
    assert.equal(ev.filter((e) => e === 'roundStarted').length, 2);
    m.continueBreak();
    assert.equal(m.state, 'ROUND_START', 'continue outside the break is ignored');
  });

  void it('three rounds then MATCH_END -> RESULT with a decision; no 4th round', () => {
    const m = new BoxingMatch(CFG);
    toActive(m);
    m.recordHit(hit());
    tick(m, 60);
    assert.equal(m.state, 'RESULT');
    assert.equal(m.round, 3);
    assert.equal(m.roundsCompleted, 3);
    assert.equal(m.cards.length, 3);
    for (const c of m.cards) assert.equal(c.length, 3);
    assert.ok(m.result);
    assert.equal(m.result.method === 'decision' || m.result.method === 'draw', true);
    tick(m, 20);
    assert.equal(m.round, 3);
    assert.equal(m.transitions.filter((s) => s === 'RESULT').length, 1);
  });

  void it('KO (finished corner) ends the match exactly once and scores the partial round', () => {
    const m = new BoxingMatch(CFG);
    const ev: MatchEvent[] = [];
    m.on((e) => ev.push(e));
    toActive(m);
    tick(m, 2);
    const sig: MatchSignals = { anyDown: true, finishedCorner: 'blue' };
    m.update(0.1, sig);
    m.update(0.1, sig);
    tick(m, 5, sig);
    assert.equal(m.state, 'RESULT');
    assert.equal(m.result?.method, 'KO');
    assert.equal(m.result?.winner, 'red');
    assert.equal(m.result?.endRound, 1);
    assert.equal(m.roundsCompleted, 1);
    assert.equal(ev.filter((e) => e === 'matchEnded').length, 1);
  });

  void it('hits outside ACTIVE are ignored; blocked hits never count as clean', () => {
    const m = new BoxingMatch(CFG);
    m.start();
    m.recordHit(hit());
    tick(m, 2.05);
    m.recordHit(hit({ guarded: true, clean: false, damage: 1 }));
    m.recordHit(hit());
    const r = m.stats.red[0];
    const b = m.stats.blue[0];
    assert.equal(r?.clean, 1);
    assert.equal(r?.blockedByOpponent, 1);
    assert.equal(b?.blocked, 1);
  });

  void it('a draw still produces exactly one advancing corner (countback)', () => {
    const m = new BoxingMatch(CFG);
    toActive(m);
    tick(m, 60);
    assert.equal(m.result?.method, 'draw');
    assert.ok(m.result);
    assert.equal(advancingCorner(m.result, { red: 50, blue: 70 }), 'blue');
    assert.equal(advancingCorner(m.result, { red: 70, blue: 50 }), 'red');
    const ko: MatchResult = { ...m.result, winner: 'blue' };
    assert.equal(advancingCorner(ko, { red: 100, blue: 1 }), 'blue');
  });

  void it('in-range misses are credited to the defender as avoided at round end', () => {
    const m = new BoxingMatch(CFG);
    toActive(m);
    for (let i = 0; i < 4; i++) m.recordThrow('red', true);
    m.recordThrow('red', false);
    m.recordHit(hit());
    tick(m, 10.1);
    assert.equal(m.stats.red[0]?.thrown, 5);
    assert.equal(m.stats.blue[0]?.avoided, 3);
  });

  void it('M7: ten-second warning fires once per round (long rounds only)', () => {
    const m = new BoxingMatch({ ...CFG, roundSeconds: 30 });
    const ev: MatchEvent[] = [];
    m.on((e) => ev.push(e));
    m.start();
    tick(m, 2.05);
    tick(m, 25);
    assert.equal(ev.filter((e) => e === 'tenSeconds').length, 1);
    const short = new BoxingMatch(CFG);
    const ev2: MatchEvent[] = [];
    short.on((e) => ev2.push(e));
    short.start();
    tick(short, 14);
    assert.equal(ev2.includes('tenSeconds'), false);
  });
});

