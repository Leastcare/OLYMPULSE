import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { retargetClip, retargetClips, sameRest } from './boxerRetarget.ts';
import type { RestPose } from './boxerRetarget.ts';

const q = (axis: [number, number, number], deg: number): [number, number, number, number] => {
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(), (deg * Math.PI) / 180);
  return [r.x, r.y, r.z, r.w];
};
const ID: [number, number, number, number] = [0, 0, 0, 1];
const tuple = (r: THREE.Quaternion): [number, number, number, number] => [r.x, r.y, r.z, r.w];
const ref: RestPose = {
  Hips: { parent: null, q: ID, p: [0, 1, 0] },
  Spine: { parent: 'Hips', q: ID, p: [0, 0.2, 0] },
  Arm: { parent: 'Spine', q: q([0, 0, 1], -60), p: [0.2, 0.3, 0] },
};
// same posture, different bone frames (roll about the bone's own axis), shorter hips (toddler-like)
const tgt: RestPose = {
  Hips: { parent: null, q: q([0, 1, 0], 180), p: [0, 0.4, 0] },
  Spine: { parent: 'Hips', q: q([0, 1, 0], -180), p: [0, 0.1, 0] },
  Arm: { parent: 'Spine', q: tuple(new THREE.Quaternion(...q([0, 0, 1], -60)).multiply(new THREE.Quaternion(...q([0, 1, 0], 90)))), p: [0.1, 0.15, 0] },
};

const world = (pose: RestPose, locals: Record<string, THREE.Quaternion>, bone: string): THREE.Quaternion => {
  const b = pose[bone];
  if (!b) return new THREE.Quaternion();
  const l = locals[bone] ?? new THREE.Quaternion(...b.q);
  return b.parent ? world(pose, locals, b.parent).multiply(l) : l.clone();
};

void describe('M7 runtime retarget', () => {
  void it('identical rest poses are detected (no retarget for red/blue)', () => {
    assert.equal(sameRest(ref, ref), true);
    assert.equal(sameRest(ref, tgt), false);
    const clip = new THREE.AnimationClip('x', 1, []);
    assert.equal(retargetClips([clip], ref, ref)[0], clip);
  });

  void it('transfers world-space rotation deltas through different bone frames', () => {
    // animation: the arm swings 40 deg forward (about world X), the spine twists 20 deg (about Y)
    const armRefWorld = (t: number) => new THREE.Quaternion(...q([1, 0, 0], 40 * t)).multiply(new THREE.Quaternion(...ref.Arm!.q));
    const spineLocal = (t: number) => new THREE.Quaternion(...q([0, 1, 0], 20 * t));
    const times = [0, 0.5, 1];
    const spineVals: number[] = [];
    const armVals: number[] = [];
    for (const t of times) {
      const s = spineLocal(t);
      spineVals.push(s.x, s.y, s.z, s.w);
      const armLocal = s.clone().invert().multiply(armRefWorld(t));
      armVals.push(armLocal.x, armLocal.y, armLocal.z, armLocal.w);
    }
    const clip = new THREE.AnimationClip('swing', 1, [
      new THREE.QuaternionKeyframeTrack('Spine.quaternion', times, spineVals),
      new THREE.QuaternionKeyframeTrack('Arm.quaternion', times, armVals),
      new THREE.VectorKeyframeTrack('Hips.position', [0, 1], [0, 1, 0, 0, 0.9, 0.1]),
    ]);
    const out = retargetClip(clip, ref, tgt);
    const tr = (n: string) => out.tracks.find((t) => t.name === `${n}.quaternion`);
    for (const [i, t] of times.entries()) {
      const locals: Record<string, THREE.Quaternion> = {};
      for (const n of ['Hips', 'Spine', 'Arm']) {
        const track = tr(n);
        if (track) locals[n] = new THREE.Quaternion(...Array.from(track.values.slice(i * 4, i * 4 + 4)));
      }
      // target arm world = (ref delta) * target rest world
      const refDelta = world(ref, { Spine: spineLocal(t), Arm: spineLocal(t).invert().multiply(armRefWorld(t)) }, 'Arm').multiply(world(ref, {}, 'Arm').invert());
      const want = refDelta.multiply(world(tgt, {}, 'Arm'));
      const got = world(tgt, locals, 'Arm');
      assert.ok((got.angleTo(want) * 180) / Math.PI < 0.1, `frame ${i}: ${(got.angleTo(want) * 180) / Math.PI} deg`);
    }
    // hips translation scaled by the hip-offset ratio (0.4 / 1.0)
    const hp = out.tracks.find((t) => t.name === 'Hips.position');
    assert.ok(hp);
    assert.ok(Math.abs((hp.values[4] ?? 0) - (0.4 - 0.1 * 0.4)) < 1e-6, `hips y ${hp.values[4]}`);
    assert.ok(Math.abs((hp.values[5] ?? 0) - 0.04) < 1e-6);
  });
});
