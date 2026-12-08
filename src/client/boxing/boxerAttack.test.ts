import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BoxerAttack, CLIP_FPS, HEAVY, PUNCHES } from './boxerAttack.ts';
import type { AttackPhase, PunchType } from './boxerAttack.ts';

const step = (a: BoxerAttack, seconds: number, dt = 1 / 60): AttackPhase[] => {
  const seen: AttackPhase[] = [];
  for (let t = 0; t < seconds; t += dt) {
    a.update(dt);
    if (seen[seen.length - 1] !== a.phase) seen.push(a.phase);
  }
  return seen;
};

void describe('M3 attack state machine', () => {
  for (const type of ['jab', 'cross', 'hook', 'uppercut'] satisfies PunchType[]) {
    void it(`${type}: startup -> active -> recovery -> ready, active window contains the glove-path strike frame`, () => {
      const a = new BoxerAttack();
      assert.ok(a.request({ type, heavy: false }, 10));
      assert.equal(a.phase, 'startup');
      const phases = step(a, 3);
      assert.deepEqual(phases, ['startup', 'active', 'recovery', 'ready'].slice(phases[0] === 'startup' ? 0 : 1));
      const s = PUNCHES[type];
      assert.ok(s.activeStartFrame <= s.strikeFrame && s.strikeFrame <= s.activeEndFrame);
      assert.equal(a.completed, 1);
    });
  }

  void it('ignores new punches until the attack has fully recovered (no buffering, no spam)', () => {
    const a = new BoxerAttack();
    assert.ok(a.request({ type: 'jab', heavy: false }, 0));
    step(a, 0.2);
    assert.equal(a.request({ type: 'cross', heavy: false }, 0.2), false);
    assert.equal(a.punch, 'jab');
    step(a, 2);
    assert.ok(a.request({ type: 'cross', heavy: false }, 2.2));
  });

  void it('active window timing, canHit and consumeHit', () => {
    const a = new BoxerAttack();
    a.request({ type: 'cross', heavy: false }, 5);
    const w = a.activeWindow;
    assert.ok(w);
    assert.ok(Math.abs(w.start - (5 + PUNCHES.cross.activeStartFrame / CLIP_FPS)) < 1e-9);
    step(a, (PUNCHES.cross.strikeFrame - PUNCHES.cross.startFrame) / CLIP_FPS);
    assert.equal(a.phase, 'active');
    assert.ok(a.canHit);
    a.consumeHit();
    assert.equal(a.canHit, false);
  });

  void it('heavy variant is slower, recovers longer and costs more stamina', () => {
    const n = new BoxerAttack();
    const h = new BoxerAttack();
    n.request({ type: 'jab', heavy: false }, 0);
    h.request({ type: 'jab', heavy: true }, 0);
    assert.ok(h.duration > n.duration + HEAVY.extraRecovery - 1e-9);
    assert.ok(h.staminaCost > n.staminaCost);
    const nw = n.activeWindow;
    const hw = h.activeWindow;
    assert.ok(nw && hw && hw.start > nw.start);
  });

  void it('cancel returns to ready immediately', () => {
    const a = new BoxerAttack();
    a.request({ type: 'hook', heavy: false }, 0);
    step(a, 0.1);
    a.cancel();
    assert.equal(a.phase, 'ready');
    assert.equal(a.isAttacking, false);
  });
});
