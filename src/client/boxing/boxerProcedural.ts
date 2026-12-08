import * as THREE from 'three';

/**
 * M7 refinement: procedural animation layers applied after the mixer (rig-independent: every rotation is built in
 * the character's own frame from the root orientation, so the same code works on all six characters and the
 * referee despite their different bone rolls).
 *
 *  - ImpactLayer: torso / head reaction to a registered hit. Body hits fold the torso forward and bend it towards
 *    the struck side; head hits snap the head back and away from the punch. Strength follows the real hit (zone,
 *    side, damage, stagger); it is only ever triggered by an actual contact.
 *  - GestureLayer: arm poses for celebrations (arms up, double-biceps flex, royal wave, toddler cheer, referee
 *    raising the winner's arm), aimed by limb direction and blended in / out.
 */
const qWorld = new THREE.Quaternion();
const qParent = new THREE.Quaternion();
const qDelta = new THREE.Quaternion();
const qIdentity = new THREE.Quaternion();
const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vCur = new THREE.Vector3();
const vWant = new THREE.Vector3();

/** Apply a world-space delta rotation to a bone (about its own origin) and refresh its subtree. */
export const rotateBoneWorld = (bone: THREE.Bone, delta: THREE.Quaternion): void => {
  bone.getWorldQuaternion(qWorld);
  const parent = bone.parent;
  if (parent) parent.getWorldQuaternion(qParent);
  else qParent.identity();
  qWorld.premultiply(delta);
  bone.quaternion.copy(qParent.invert().multiply(qWorld));
  bone.updateMatrixWorld(true);
};

export type ImpactKind = { /** 'guard' = a punch caught on the gloves (small recoil). */ zone: 'head' | 'body' | 'guard'; /** +1 = struck on the defender's left side, -1 = right. */ side: number; strength: number; stagger: boolean };

/** Envelope 0..1: fast attack, short hold, smooth release (pure, tested). */
export const impactEnvelope = (t: number, duration: number): number => {
  if (t < 0 || t >= duration) return 0;
  const attack = 0.06;
  const hold = 0.06;
  if (t < attack) return t / attack;
  if (t < attack + hold) return 1;
  const u = (t - attack - hold) / Math.max(0.01, duration - attack - hold);
  return 1 - u * u * (3 - 2 * u);
};

const deg = Math.PI / 180;

export class ImpactLayer {
  private kind: ImpactKind | null = null;
  private t = 0;
  private duration = 0;

  trigger(k: ImpactKind): void {
    this.kind = k;
    this.t = 0;
    this.duration = k.zone === 'guard' ? 0.3 : k.stagger ? 0.95 : 0.5;
  }

  get active(): boolean {
    return this.kind !== null && this.t < this.duration;
  }

  /** Stop at once: a punch the boxer starts must follow its own clip path, not a leftover recoil. */
  cancel(): void {
    this.kind = null;
  }

  /** Current envelope (tests / stats). */
  get amount(): number {
    return this.kind ? impactEnvelope(this.t, this.duration) : 0;
  }

  apply(dt: number, bones: Map<string, THREE.Bone>, rootQuat: THREE.Quaternion): void {
    const k = this.kind;
    if (!k) return;
    this.t += dt;
    const e = impactEnvelope(this.t, this.duration);
    if (e <= 0) {
      if (this.t >= this.duration) this.kind = null;
      return;
    }
    const s = Math.min(1.3, k.strength) * e;
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(rootQuat);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rootQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rootQuat);
    const rot = (name: string, ax: THREE.Vector3, angle: number) => {
      const b = bones.get(name);
      if (b && Math.abs(angle) > 1e-4) rotateBoneWorld(b, qDelta.setFromAxisAngle(ax, angle));
    };
    if (k.zone === 'guard') {
      // blocked: the guard is driven back, the upper body gives a little, the head stays tucked
      const push = 7 * deg * s;
      rot('Spine01', left, -push * 0.5);
      rot('Spine', left, -push * 0.5);
      rot('Head', left, push * 0.4);
      for (const arm of ['LeftArm', 'RightArm']) rot(arm, left, -push * 0.8);
    } else if (k.zone === 'body') {
      // fold forward around the punch and bend towards the struck side (a hook to the ribs)
      const fold = (k.stagger ? 30 : 18) * deg * s;
      const bend = (k.stagger ? 15 : 9) * deg * s * -k.side;
      for (const [b, w] of [['Spine02', 0.35], ['Spine01', 0.35], ['Spine', 0.3]] satisfies [string, number][]) {
        rot(b, left, fold * w);
        rot(b, fwd, bend * w);
      }
      rot('Head', left, -fold * 0.3);
    } else {
      // head snaps back and turns away from the punch
      const back = (k.stagger ? 22 : 13) * deg * s;
      const turn = (k.stagger ? 28 : 18) * deg * s * -k.side;
      rot('Spine', left, -back * 0.3);
      for (const [b, w] of [['neck', 0.4], ['Head', 0.6]] satisfies [string, number][]) {
        rot(b, left, -back * w);
        rot(b, up, turn * w);
      }
    }
  }
}

export type GestureKind = 'none' | 'arms-up' | 'flex' | 'royal-wave' | 'cheer' | 'raise-right' | 'raise-left';

type ArmGoal = { arm: [number, number, number]; fore: [number, number, number] };

/** Limb directions in the character's frame (x = own left, y = up, z = forward) for time t (s). */
export const gestureGoals = (g: GestureKind, t: number): { left: ArmGoal | null; right: ArmGoal | null } => {
  const mir = (a: ArmGoal): ArmGoal => ({ arm: [-a.arm[0], a.arm[1], a.arm[2]], fore: [-a.fore[0], a.fore[1], a.fore[2]] });
  switch (g) {
    case 'arms-up': {
      const l: ArmGoal = { arm: [0.42, 0.88, 0.15], fore: [0.22, 0.96, 0.12] };
      return { left: l, right: mir(l) };
    }
    case 'flex': {
      const pump = 0.12 * Math.sin(t * 4);
      const l: ArmGoal = { arm: [0.97, 0.2 + pump, 0.1], fore: [0.05, 0.97, 0.22] };
      return { left: l, right: mir(l) };
    }
    case 'royal-wave':
      return { left: null, right: { arm: [-0.5, 0.7, 0.5], fore: [-0.15 + 0.32 * Math.sin(t * 5.5), 0.93, 0.25] } };
    case 'cheer': {
      const w = Math.sin(t * 9);
      return {
        left: { arm: [0.55, 0.8, 0.2], fore: [0.2 + 0.25 * w, 0.95, 0.1] },
        right: { arm: [-0.55, 0.8, 0.2], fore: [-0.2 + 0.25 * w, 0.95, 0.1] },
      };
    }
    case 'raise-right':
      return { left: null, right: { arm: [-0.3, 0.95, 0.12], fore: [-0.12, 0.99, 0.05] } };
    case 'raise-left':
      return { left: { arm: [0.3, 0.95, 0.12], fore: [0.12, 0.99, 0.05] }, right: null };
    default:
      return { left: null, right: null };
  }
};

export class GestureLayer {
  kind: GestureKind = 'none';
  private shown: GestureKind = 'none';
  private weight = 0;
  private t = 0;

  set(kind: GestureKind): void {
    if (kind !== 'none') {
      if (kind !== this.shown) this.t = 0;
      this.shown = kind;
    }
    this.kind = kind;
  }

  get blend(): number {
    return this.weight;
  }

  apply(dt: number, bones: Map<string, THREE.Bone>, rootQuat: THREE.Quaternion): void {
    const target = this.kind === 'none' ? 0 : 1;
    this.weight += (target - this.weight) * (1 - Math.exp(-7 * Math.max(0, dt)));
    if (this.weight < 0.01) {
      if (this.kind === 'none') this.shown = 'none';
      return;
    }
    this.t += dt;
    const goals = gestureGoals(this.shown, this.t);
    for (const [side, goal] of [['Left', goals.left], ['Right', goals.right]] satisfies [string, ArmGoal | null][]) {
      if (!goal) continue;
      this.aim(bones, `${side}Arm`, `${side}ForeArm`, goal.arm, rootQuat);
      this.aim(bones, `${side}ForeArm`, `${side}Hand`, goal.fore, rootQuat);
    }
  }

  private aim(bones: Map<string, THREE.Bone>, from: string, to: string, local: [number, number, number], rootQuat: THREE.Quaternion): void {
    const a = bones.get(from);
    const b = bones.get(to);
    if (!a || !b) return;
    vA.setFromMatrixPosition(a.matrixWorld);
    vB.setFromMatrixPosition(b.matrixWorld);
    vCur.subVectors(vB, vA);
    if (vCur.lengthSq() < 1e-8) return;
    vCur.normalize();
    vWant.set(local[0], local[1], local[2]).normalize().applyQuaternion(rootQuat);
    qDelta.setFromUnitVectors(vCur, vWant);
    qIdentity.identity();
    qIdentity.slerp(qDelta, this.weight);
    rotateBoneWorld(a, qIdentity);
  }
}

/** Toddler hop cycle: crouch weight and root lift (fraction of `height`) for phase 0..1 (pure, tested). */
export const hopShape = (phase: number): { crouch: number; lift: number } => {
  const p = ((phase % 1) + 1) % 1;
  const crouch = 0.8 * Math.max(0, 1 - p / 0.22) + 0.8 * Math.max(0, (p - 0.82) / 0.18);
  const air = Math.min(1, Math.max(0, (p - 0.2) / 0.62));
  const lift = air > 0 && air < 1 ? Math.sin(Math.PI * air) : 0;
  return { crouch: Math.min(0.8, crouch), lift };
};
