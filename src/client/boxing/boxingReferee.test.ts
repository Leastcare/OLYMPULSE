import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { REF_CONFIG, RefereeBrain, neutralCornerFor } from './boxingReferee.ts';
import type { RefView } from './boxingReferee.ts';

const view = (p: Partial<RefView> = {}): RefView => ({
  red: { x: 0.5, z: 0, down: false, count: 0 },
  blue: { x: -0.5, z: 0, down: false, count: 0 },
  cameraX: 4,
  cameraZ: 6,
  live: true,
  ...p,
});
const run = (r: RefereeBrain, v: RefView, seconds: number, dt = 1 / 30) => {
  let last = r.update(dt, v);
  for (let t = dt; t < seconds; t += dt) last = r.update(dt, v);
  return last;
};
/** Distance from point p to the segment a-b. */
const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const vx = bx - ax;
  const vz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
};

void describe('M7 referee', () => {
  void it('observes from the side, never between the fighters and never too close', () => {
    const r = new RefereeBrain(0, 0.2); // starts right between them
    const v = view();
    run(r, v, 4);
    assert.equal(r.state, 'observe');
    assert.ok(Math.hypot(r.x - v.red.x, r.z - v.red.z) >= REF_CONFIG.minDistance - 1e-6);
    assert.ok(Math.hypot(r.x - v.blue.x, r.z - v.blue.z) >= REF_CONFIG.minDistance - 1e-6);
    assert.ok(segDist(r.x, r.z, v.red.x, v.red.z, v.blue.x, v.blue.z) > 0.9, 'off the line between the fighters');
    assert.ok(Math.abs(r.x) <= REF_CONFIG.ringLimit && Math.abs(r.z) <= REF_CONFIG.ringLimit);
  });

  void it('walks at a bounded speed (no teleport)', () => {
    const r = new RefereeBrain(-2.5, -2.5);
    let px = r.x;
    let pz = r.z;
    for (let i = 0; i < 120; i++) {
      r.update(1 / 30, view());
      const step = Math.hypot(r.x - px, r.z - pz);
      assert.ok(step <= REF_CONFIG.walkSpeed / 30 + 0.05, `step ${step}`);
      px = r.x;
      pz = r.z;
    }
  });

  void it('goes to a downed boxer and calls each count once', () => {
    const r = new RefereeBrain();
    const calls: number[] = [];
    for (let c = 0; c <= 6; c++) {
      for (let i = 0; i < 30; i++) {
        const o = r.update(1 / 30, view({ blue: { x: -0.5, z: 0, down: true, count: c } }));
        if (o.countCalled !== null) calls.push(o.countCalled);
      }
    }
    assert.equal(r.state, 'count');
    assert.deepEqual(calls, [1, 2, 3, 4, 5, 6]);
    assert.ok(Math.hypot(r.x + 0.5, r.z) < REF_CONFIG.countDistance + 0.35, 'stands over the downed boxer');
  });

  void it('separates fighters locked together, then goes back to observing', () => {
    const r = new RefereeBrain();
    let broke = 0;
    for (let i = 0; i < 30 * 4; i++) if (r.update(1 / 30, view({ red: { x: 0.25, z: 0, down: false, count: 0 }, blue: { x: -0.25, z: 0, down: false, count: 0 } })).breakCalled) broke++;
    assert.equal(broke, 1);
    run(r, view(), 2);
    assert.equal(r.state, 'observe');
  });

  void it('neutral corner is the one away from the downed boxer', () => {
    assert.deepEqual(neutralCornerFor(2, -2), [-2.4, 2.4]);
    assert.deepEqual(neutralCornerFor(-2, 2), [2.4, -2.4]);
  });

  void it('fighters fighting in a corner: the referee still keeps clear and off their line', () => {
    const r = new RefereeBrain(2.3, 2.3); // starts in that very corner
    const v = view({ red: { x: 2.2, z: 2.0, down: false, count: 0 }, blue: { x: 1.6, z: 1.6, down: false, count: 0 } });
    run(r, v, 6);
    assert.ok(Math.hypot(r.x - 2.2, r.z - 2.0) >= REF_CONFIG.minDistance - 1e-6, `to red ${Math.hypot(r.x - 2.2, r.z - 2.0)}`);
    assert.ok(Math.hypot(r.x - 1.6, r.z - 1.6) >= REF_CONFIG.minDistance - 1e-6, `to blue ${Math.hypot(r.x - 1.6, r.z - 1.6)}`);
    assert.ok(segDist(r.x, r.z, 2.2, 2.0, 1.6, 1.6) > 0.8, 'off the line');
  });
});

