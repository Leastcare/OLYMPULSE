import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BoxerMovement, DEFAULT_MOVEMENT } from './boxerMovement.ts';
import type { BoxerInput } from './boxerMovement.ts';

const input = (p: Partial<BoxerInput> = {}): BoxerInput => ({ forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null, ...p });
const run = (m: BoxerMovement, seconds: number, inp: BoxerInput, ox = -1.2, oz = 0, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) {
    m.update(dt, inp, ox, oz);
    inp.dodge = null;
    inp.weave = false;
  }
};

void describe('M2 boxer movement', () => {
  void it('moves towards and away from the opponent (opponent-relative W/S)', () => {
    const m = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(m, 0.3, input({ forward: 1 }));
    assert.ok(m.x < 1.2, 'forward closes distance');
    const fwd = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(fwd, 0.3, input({ forward: -1 }));
    assert.ok(fwd.x > 1.2, 'back increases distance');
  });

  void it('diagonal input is not faster than straight input', () => {
    const a = new BoxerMovement(1.2, 0, -Math.PI / 2);
    const b = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(a, 1, input({ forward: 1 }), -1.2, 0);
    run(b, 1, input({ forward: 1, strafe: 1 }), -1.2, 0);
    assert.ok(b.speed <= a.speed + 1e-6, `diagonal ${b.speed} vs straight ${a.speed}`);
    assert.ok(a.speed <= DEFAULT_MOVEMENT.walkSpeed + 1e-6);
  });

  void it('circling keeps the distance and keeps facing the opponent', () => {
    const m = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(m, 2, input({ strafe: 1, circle: true }), 0, 0);
    assert.ok(m.circling);
    assert.ok(Math.abs(Math.hypot(m.x, m.z) - 1.2) < 0.02, `radius ${Math.hypot(m.x, m.z)}`);
    const want = Math.atan2(0 - m.x, 0 - m.z);
    let err = want - m.yaw;
    while (err > Math.PI) err -= 2 * Math.PI;
    while (err < -Math.PI) err += 2 * Math.PI;
    assert.ok(Math.abs(err) < 0.1, `facing error ${err}`);
  });

  void it('stays inside the ring and never closer than the minimum separation', () => {
    const m = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(m, 5, input({ forward: -1, strafe: 0.4 }));
    assert.ok(Math.abs(m.x) <= DEFAULT_MOVEMENT.ropeMax + 1e-9 && Math.abs(m.z) <= DEFAULT_MOVEMENT.ropeMax + 1e-9);
    const n = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(n, 5, input({ forward: 1 }));
    assert.ok(Math.hypot(n.x + 1.2, n.z) >= DEFAULT_MOVEMENT.minSeparation - 1e-6);
  });

  void it('dodge moves sideways, blocks walking, then recovers to free', () => {
    const m = new BoxerMovement(1.2, 0, -Math.PI / 2); // facing -X
    m.update(1 / 60, input({ dodge: 'left' }), -1.2, 0);
    assert.equal(m.mode, 'dodge');
    run(m, DEFAULT_MOVEMENT.dodgeDuration * 0.9, input({ forward: 1 }));
    // facing -X, the boxer's left hand side is +Z (model faces +Z with its left hand at +X)
    assert.ok(m.z > 0.2, `dodge left offset z=${m.z}`);
    assert.ok(Math.abs(m.x - 1.2) < 0.02, 'no walking during the dodge');
    run(m, DEFAULT_MOVEMENT.recoverDuration + 0.2, input());
    assert.equal(m.mode, 'free');
  });

  void it('weave alternates sides, guard slows walking, restriction blocks movement and defence', () => {
    const m = new BoxerMovement(1.2, 0, -Math.PI / 2);
    m.update(1 / 60, input({ weave: true }), -1.2, 0);
    assert.equal(m.mode, 'weave');
    const first = m.defenceSide;
    run(m, 1.2, input());
    m.update(1 / 60, input({ weave: true }), -1.2, 0);
    assert.notEqual(m.defenceSide, first);

    const g = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(g, 1, input({ forward: -1, guard: true }));
    assert.ok(g.guarding);
    assert.ok(g.speed <= DEFAULT_MOVEMENT.walkSpeed * DEFAULT_MOVEMENT.guardSpeedScale + 1e-6);

    const r = new BoxerMovement(1.2, 0, -Math.PI / 2);
    r.restrict({ moveScale: 0, allowDefence: false, duration: 0.5 });
    run(r, 0.3, input({ forward: -1 }));
    r.update(1 / 60, input({ dodge: 'right' }), -1.2, 0);
    assert.equal(r.mode, 'free');
    assert.ok(Math.abs(r.x - 1.2) < 1e-6);
    run(r, 0.5, input());
    assert.equal(r.activeRestriction, null);
  });

  void it('M7: a single lateral step moves straight sideways (distance grows), circling does not', () => {
    const m = new BoxerMovement(1.2, 0, -Math.PI / 2);
    run(m, 1, input({ strafe: 1 }), 0, 0);
    assert.equal(m.circling, false);
    assert.ok(Math.hypot(m.x, m.z) > 1.25, `plain step drifts outward: ${Math.hypot(m.x, m.z)}`);
    assert.ok(Math.abs(m.z) > 0.4, 'moved sideways');
  });

  void it('M7: back and lateral steps are slower than forward', () => {
    const f = new BoxerMovement(0, 0, 0);
    const b = new BoxerMovement(0, 0, 0);
    const l = new BoxerMovement(0, 0, 0);
    run(f, 1, input({ forward: 1 }), 0, -1.5);
    run(b, 1, input({ forward: -1 }), 0, -1.5);
    run(l, 1, input({ strafe: 1 }), 0, -1.5);
    assert.ok(b.speed < f.speed && l.speed < f.speed, `${f.speed} ${b.speed} ${l.speed}`);
  });

  void it('M7: ropes give and push back; the fighter is never stuck', () => {
    const m = new BoxerMovement(2.3, 0, Math.PI / 2);
    run(m, 2, input({ forward: -1 }), 0, 0); // backing into the +X ropes
    assert.ok(m.x > DEFAULT_MOVEMENT.ropeContact, `pressing the ropes x=${m.x}`);
    assert.ok(m.x <= DEFAULT_MOVEMENT.ropeMax + 1e-9);
    assert.ok(m.ropeX > 0 && m.ropePress > 0);
    run(m, 1, input(), 0, 0); // let go: the rope springs the fighter back in
    assert.ok(m.x < DEFAULT_MOVEMENT.ropeContact + 0.02, `rebound x=${m.x}`);
    run(m, 1, input({ forward: 1 }), 0, 0); // walks off the ropes freely
    assert.ok(m.x < 2.3, `escaped x=${m.x}`);
  });

  void it('M7: punch lunge steps towards the opponent but respects the minimum separation', () => {
    const m = new BoxerMovement(1.0, 0, -Math.PI / 2);
    m.lunge(0.2, 0.15);
    run(m, 0.3, input(), 0, 0);
    assert.ok(Math.abs(m.x - 0.8) < 0.02, `lunged to ${m.x}`);
    const n = new BoxerMovement(0.6, 0, -Math.PI / 2);
    n.lunge(0.3, 0.1);
    run(n, 0.3, input(), 0, 0);
    assert.ok(n.x >= DEFAULT_MOVEMENT.minSeparation - 1e-6, `separation kept ${n.x}`);
  });

  void it('uses cameraBasis for consistent screen-relative movement even when facing the camera', () => {
    // Camera at +Z looking toward -Z (screen forward = -Z, screen right = +X)
    const camBasis = { forwardX: 0, forwardZ: -1, rightX: 1, rightZ: 0 };
    // Fighter is at -Z facing +Z (facing the camera, opponent at (0, +1.5))
    const fwd = new BoxerMovement(0, -1.0, 0);
    for (let i = 0; i < 20; i++) {
      fwd.update(1 / 60, input({ forward: 1 }), 0, 1.5, camBasis);
    }
    assert.ok(fwd.z < -1.0, `W moves toward camera-forward (-Z), got z=${fwd.z}`);

    const right = new BoxerMovement(0, -1.0, 0);
    for (let i = 0; i < 20; i++) {
      right.update(1 / 60, input({ strafe: 1 }), 0, 1.5, camBasis);
    }
    assert.ok(right.x > 0, `D moves toward camera-right (+X), got x=${right.x}`);

    // Boxer still faces the opponent (+Z) while moving camera-relative
    let err = Math.atan2(0 - right.x, 1.5 - right.z) - right.yaw;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    assert.ok(Math.abs(err) < 0.25, `facing opponent maintained, err=${err}`);
  });
});
