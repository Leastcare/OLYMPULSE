import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { GestureLayer, ImpactLayer, gestureGoals, hopShape, impactEnvelope } from './boxerProcedural.ts';

/** Minimal 4-bone chain: Hips > Spine02 > Spine01 > Spine > neck > Head, plus a left arm. */
const rig = () => {
  const mk = (name: string, parent: THREE.Object3D | null, y: number, x = 0) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, 0);
    parent?.add(b);
    return b;
  };
  const root = new THREE.Group();
  const hips = mk('Hips', root, 1);
  const s2 = mk('Spine02', hips, 0.1);
  const s1 = mk('Spine01', s2, 0.15);
  const sp = mk('Spine', s1, 0.15);
  const neck = mk('neck', sp, 0.2);
  const head = mk('Head', neck, 0.1);
  const la = mk('LeftArm', sp, 0.15, 0.2);
  const lf = mk('LeftForeArm', la, -0.28);
  const lh = mk('LeftHand', lf, -0.25);
  root.updateMatrixWorld(true);
  const bones = new Map<string, THREE.Bone>([['Hips', hips], ['Spine02', s2], ['Spine01', s1], ['Spine', sp], ['neck', neck], ['Head', head], ['LeftArm', la], ['LeftForeArm', lf], ['LeftHand', lh]]);
  return { root, bones, head, lh, la };
};
const world = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

void describe('M7 procedural animation layers', () => {
  void it('impact envelope: rises fast, holds, returns to zero', () => {
    assert.equal(impactEnvelope(0, 0.5), 0);
    assert.equal(impactEnvelope(0.07, 0.5), 1);
    assert.ok(impactEnvelope(0.3, 0.5) > 0 && impactEnvelope(0.3, 0.5) < 1);
    assert.equal(impactEnvelope(0.5, 0.5), 0);
  });

  void it('body hit folds the torso forward (head moves forward/down); head hit snaps the head back', () => {
    const body = rig();
    const h0 = world(body.head);
    const imp = new ImpactLayer();
    imp.trigger({ zone: 'body', side: 1, strength: 1, stagger: true });
    imp.apply(0.1, body.bones, new THREE.Quaternion());
    const h1 = world(body.head);
    assert.ok(h1.z > h0.z + 0.05 && h1.y < h0.y, `head ${h0.toArray()} -> ${h1.toArray()}`);
    const head = rig();
    const g0 = world(head.head);
    const imp2 = new ImpactLayer();
    imp2.trigger({ zone: 'head', side: 1, strength: 1, stagger: false });
    imp2.apply(0.1, head.bones, new THREE.Quaternion());
    assert.ok(world(head.head).z < g0.z, 'head goes back');
  });

  void it('blocked punch: short, small guard recoil (upper body goes back a few cm)', () => {
    const g = rig();
    const g0 = world(g.head);
    const imp = new ImpactLayer();
    imp.trigger({ zone: 'guard', side: 1, strength: 1, stagger: false });
    imp.apply(0.1, g.bones, new THREE.Quaternion());
    const back = g0.z - world(g.head).z;
    assert.ok(back > 0.01 && back < 0.06, `recoil ${back.toFixed(3)} m`);
    imp.apply(0.3, g.bones, new THREE.Quaternion());
    assert.equal(imp.active, false);
  });

  void it('gesture aims the arm in the character frame (arms-up raises the hand above the head)', () => {
    const r = rig();
    const g = new GestureLayer();
    g.set('arms-up');
    for (let i = 0; i < 60; i++) g.apply(1 / 60, r.bones, new THREE.Quaternion());
    assert.ok(world(r.lh).y > world(r.head).y, `hand ${world(r.lh).y} head ${world(r.head).y}`);
    g.set('none');
    for (let i = 0; i < 90; i++) g.apply(1 / 60, r.bones, new THREE.Quaternion());
    assert.ok(g.blend < 0.01, 'blends back out');
  });

  void it('every celebration gesture defines at least one arm; royal wave moves over time', () => {
    for (const k of ['arms-up', 'flex', 'royal-wave', 'cheer', 'raise-right', 'raise-left'] as const) {
      const goals = gestureGoals(k, 0.3);
      assert.ok(goals.left || goals.right, k);
    }
    assert.notDeepEqual(gestureGoals('royal-wave', 0).right, gestureGoals('royal-wave', 0.3).right);
  });

  void it('hop cycle: crouch at take-off and landing, lift only in the air', () => {
    assert.ok(hopShape(0).crouch > 0.5 && hopShape(0).lift === 0);
    assert.ok(hopShape(0.5).crouch === 0 && hopShape(0.5).lift > 0.9);
    assert.ok(hopShape(0.95).crouch > 0.3 && hopShape(0.95).lift === 0);
  });
});
