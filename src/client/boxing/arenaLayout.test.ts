import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARENA, CANVAS_Y, ROPE_LINE, announceSpot, pathLength, pointAt } from './arenaLayout.ts';

void describe('M7 arena layout (walkouts are physical paths, no teleport)', () => {
  for (const corner of ['red', 'blue'] as const) {
    void it(`${corner}: walkout path is continuous from tunnel floor to the apron, steps climb monotonically`, () => {
      const w = ARENA[corner].walkout;
      assert.equal(w[0]?.y, 0);
      assert.equal(w[w.length - 1]?.y, CANVAS_Y);
      for (let i = 1; i < w.length; i++) {
        const a = w[i - 1];
        const b = w[i];
        assert.ok(a && b);
        assert.ok(b.y >= a.y, 'never steps down on the way in');
        assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 6.5, 'no jumps between path points');
      }
      // ends on the apron outside the ropes; the rope gap is on the rope line
      const end = w[w.length - 1];
      assert.ok(end && Math.abs(end.z) > ROPE_LINE && Math.abs(end.z) < 3.66);
      assert.equal(Math.abs(ARENA[corner].ropeGap.z), ROPE_LINE);
    });
  }

  void it('pointAt walks the polyline at constant speed and reports heading', () => {
    const pts = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 }, { x: 2, y: 0, z: 2 }];
    assert.equal(pathLength(pts), 4);
    const a = pointAt(pts, 1);
    assert.deepEqual(a.p, { x: 0, y: 0, z: 1 });
    assert.ok(Math.abs(a.yaw) < 1e-9);
    const b = pointAt(pts, 3);
    assert.ok(Math.abs(b.p.x - 1) < 1e-9 && Math.abs(b.yaw - Math.PI / 2) < 1e-9);
    assert.deepEqual(pointAt(pts, 99).p, { x: 2, y: 0, z: 2 });
  });
});

void describe('M7 ending: announcement spot', () => {
  void it('uses the ring centre unless the knocked-out loser lies there', () => {
    assert.deepEqual(announceSpot(null), { x: 0, y: CANVAS_Y, z: 0.6 });
    assert.deepEqual(announceSpot({ x: 2.2, z: -2 }), { x: 0, y: CANVAS_Y, z: 0.6 });
  });
  void it('keeps the winner >= 1.5 m from the loser, inside the ring', () => {
    for (const l of [{ x: 0, z: 0.6 }, { x: 0.3, z: 0.2 }, { x: -1, z: 1.4 }, { x: 1.5, z: -0.4 }]) {
      const p = announceSpot(l);
      assert.ok(Math.hypot(p.x - l.x, p.z - l.z) >= 1.5, JSON.stringify({ l, p }));
      assert.ok(Math.abs(p.x) <= 1.61 && Math.abs(p.z) <= 1.61);
    }
  });
});