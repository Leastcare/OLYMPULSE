import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AIRecoveryPlayer, RecoveryChallenge, recoveryParams, stepAIRecovery, tierOf } from './boxingRecovery.ts';

const DT = 1 / 60;
/** Simulate an AI recovery; returns seconds to success, or null if not done within `limit`. */
const aiRecover = (stamina: number, difficulty: 'easy' | 'normal' | 'hard', seed: number, limit = 10, kd = 1) => {
  const c = new RecoveryChallenge(stamina, kd, seed);
  const ai = new AIRecoveryPlayer(difficulty, seed * 3 + 1);
  for (let t = 0; t < limit; t += DT) {
    c.update(DT);
    if (ai.update(DT, c) && c.press() === 'success') return t;
  }
  return null;
};
/** A perfect player: presses the instant the marker is at the zone centre. */
const perfect = (c: RecoveryChallenge, limit = 10): number | null => {
  for (let t = 0; t < limit; t += DT) {
    c.update(DT);
    const centre = c.zoneStart + c.params.zone / 2;
    if (c.ready && Math.abs(c.marker - centre) < c.params.zone * 0.3 && c.press() === 'success') return t;
  }
  return null;
};

void describe('M7 knockdown recovery', () => {
  void it('energy sets the difficulty: zone shrinks, marker speeds up, more lifts, slower rise', () => {
    const hi = recoveryParams(85, 1);
    const mid = recoveryParams(45, 1);
    const lo = recoveryParams(20, 1);
    const crit = recoveryParams(5, 1);
    assert.deepEqual([hi.tier, mid.tier, lo.tier, crit.tier], ['high', 'medium', 'low', 'critical']);
    assert.ok(hi.zone > mid.zone && mid.zone > lo.zone && lo.zone > crit.zone);
    assert.ok(hi.speed < mid.speed && mid.speed < lo.speed && lo.speed < crit.speed);
    assert.ok(hi.required < mid.required && mid.required <= lo.required);
    assert.ok(hi.riseDuration < lo.riseDuration && hi.minDown < crit.minDown);
    assert.ok(crit.zone > 0.05, 'very low energy is hard but still possible');
    assert.ok(recoveryParams(85, 3).zone < hi.zone, 'repeated knockdowns make it harder');
    assert.equal(tierOf(60), 'high');
  });

  void it('presses only count after the fall and only inside the green zone', () => {
    const c = new RecoveryChallenge(80, 1, 3);
    assert.equal(c.press(), 'ignored', 'no input before the fall has played out');
    for (let t = 0; t < c.params.minDown + 0.01; t += DT) c.update(DT);
    // move the marker outside the zone, press: miss + lockout
    while (c.inZone) c.update(DT);
    assert.equal(c.press(), 'miss');
    assert.equal(c.locked, true);
    assert.equal(c.press(), 'locked', 'presses during the lockout do nothing');
  });

  void it('mashing is slower than timing (lockout), timing succeeds', () => {
    let mashT: number | null = null;
    const m = new RecoveryChallenge(50, 1, 5);
    for (let t = 0; t < 10; t += DT) {
      m.update(DT);
      if (Math.round(t / DT) % 2 === 0 && m.press() === 'success') {
        mashT = t;
        break;
      }
    }
    const timed = perfect(new RecoveryChallenge(50, 1, 5));
    assert.ok(timed !== null, 'perfect timing recovers');
    assert.ok(mashT === null || mashT > timed, `mash ${mashT} vs timed ${timed}`);
  });

  void it('high energy recovers faster than low energy (same perfect player)', () => {
    const hi = perfect(new RecoveryChallenge(90, 1, 9));
    const lo = perfect(new RecoveryChallenge(18, 1, 9));
    assert.ok(hi !== null && lo !== null && hi < lo, `${hi} vs ${lo}`);
  });

  void it('AI: hard recovers more reliably than easy; critical energy can fail (count-out possible)', () => {
    const rate = (d: 'easy' | 'hard', st: number) => {
      let ok = 0;
      for (let s = 1; s <= 40; s++) {
        const t = aiRecover(st, d, s, 8.2);
        if (t !== null) ok++;
      }
      return ok / 40;
    };
    const hardHi = rate('hard', 80);
    const easyLo = rate('easy', 8);
    assert.ok(hardHi > 0.9, `hard, high energy ${hardHi}`);
    assert.ok(easyLo < hardHi, `easy, critical ${easyLo}`);
    assert.ok(easyLo < 0.95, 'failure is a real possibility');
    assert.ok(rate('hard', 8) > rate('easy', 8) || rate('hard', 8) === 1);
  });

  void it('is deterministic for a seed', () => {
    assert.equal(aiRecover(40, 'normal', 4), aiRecover(40, 'normal', 4));
  });
});

void describe('M7 recovery is frame-rate independent', () => {
  /** AI recovery driven by frames of `frame` seconds through the fixed sub-step helper. */
  const rate = (frame: number, stamina: number): number => {
    let ok = 0;
    for (let s = 0; s < 200; s += 1) {
      const c = new RecoveryChallenge(stamina, 1, s * 11 + 3);
      const ai = new AIRecoveryPlayer('normal', s * 5 + 2);
      for (let t = 0; t < 10; t += frame) {
        if (stepAIRecovery(ai, c, frame) && c.press() === 'success') {
          ok += 1;
          break;
        }
      }
    }
    return ok / 200;
  };
  void it('a low-energy AI rises as often at 10 fps as at 60 fps', () => {
    const fast = rate(1 / 60, 20);
    const slow = rate(1 / 10, 20);
    assert.ok(fast > 0.85, `60 fps ${fast}`);
    assert.ok(Math.abs(fast - slow) < 0.08, `60 fps ${fast} vs 10 fps ${slow}`);
  });
});