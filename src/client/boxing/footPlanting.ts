import * as THREE from 'three';

/**
 * M7 foot planting. The prepared boxing clips are in place (their travel was removed in M0), so moving the
 * root makes the feet slide. After the mixer has posed the skeleton, each foot is locked to the canvas
 * where it last landed and the leg is bent with analytic two-bone IK to reach it. When the animated foot
 * ("home") drifts too far from the planted spot, the foot takes a short arcing step to where home is
 * heading. Only one foot steps at a time unless the error becomes large, which gives an alternating
 * boxing shuffle whose stride follows the actual displacement. No root motion, no extra clips.
 */
export type FootPlantConfig = {
  /** Horizontal error (m) between planted and animated foot that triggers a step. */
  stepTrigger: number;
  /** Error at which the second foot may step while the first is still in the air. */
  forceStep: number;
  /** Step duration (s) at rest speed; faster movement shortens it down to `minStepTime`. */
  stepTime: number;
  minStepTime: number;
  /** Peak foot lift during a step (m). */
  lift: number;
  /** How far ahead (s of velocity) the landing spot is predicted. */
  lead: number;
  /** Blend rate (1/s) when planting is switched on/off (knockdown, cinematics). */
  blendRate: number;
};

export const DEFAULT_FOOT_PLANT: FootPlantConfig = {
  stepTrigger: 0.085,
  forceStep: 0.22,
  stepTime: 0.22,
  minStepTime: 0.14,
  lift: 0.07,
  lead: 0.16,
  blendRate: 8,
};

type Leg = {
  upper: THREE.Bone;
  lower: THREE.Bone;
  foot: THREE.Bone;
  planted: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  swing: number; // <0 = planted, 0..1 = stepping
  duration: number;
  steps: number;
};

const vH = new THREE.Vector3();
const vK = new THREE.Vector3();
const vA = new THREE.Vector3();
const vT = new THREE.Vector3();
const u = new THREE.Vector3();
const w = new THREE.Vector3();
const axis = new THREE.Vector3();
const q = new THREE.Quaternion();
const qWorld = new THREE.Quaternion();
const qParent = new THREE.Quaternion();
const qFoot = new THREE.Quaternion();
const home = new THREE.Vector3();
const target = new THREE.Vector3();

/** Apply a world-space delta rotation to a bone (about its own origin) and refresh its subtree. */
const rotateWorld = (bone: THREE.Bone, delta: THREE.Quaternion): void => {
  bone.getWorldQuaternion(qWorld);
  const parent = bone.parent;
  if (parent) parent.getWorldQuaternion(qParent);
  else qParent.identity();
  qWorld.premultiply(delta);
  bone.quaternion.copy(qParent.invert().multiply(qWorld));
  bone.updateMatrixWorld(true);
};

/** Two-bone IK: bend `lower` so the chain length matches, then aim `upper` at the target. */
export const solveTwoBone = (upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, t: THREE.Vector3): void => {
  vH.setFromMatrixPosition(upper.matrixWorld);
  vK.setFromMatrixPosition(lower.matrixWorld);
  vA.setFromMatrixPosition(end.matrixWorld);
  const l1 = vK.distanceTo(vH);
  const l2 = vA.distanceTo(vK);
  if (l1 < 1e-4 || l2 < 1e-4) return;
  const d = THREE.MathUtils.clamp(t.distanceTo(vH), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  u.subVectors(vH, vK).normalize();
  w.subVectors(vA, vK).normalize();
  const cur = Math.acos(THREE.MathUtils.clamp(u.dot(w), -1, 1));
  const want = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  axis.crossVectors(u, w);
  // nearly straight leg: no reliable bend plane, leave the knee as animated (boxing stance knees are bent)
  if (axis.lengthSq() > 1e-8) {
    axis.normalize();
    rotateWorld(lower, q.setFromAxisAngle(axis, want - cur));
    vA.setFromMatrixPosition(end.matrixWorld);
  }
  u.subVectors(vA, vH).normalize();
  w.subVectors(t, vH).normalize();
  if (u.dot(w) < 0.999999) rotateWorld(upper, q.setFromUnitVectors(u, w));
};

export class FootPlanter {
  private readonly legs: Leg[] = [];
  private readonly config: FootPlantConfig;
  /** Current blend (0 = pure animation, 1 = planted). */
  weight = 0;
  private initialised = false;

  constructor(bones: Map<string, THREE.Bone>, config: FootPlantConfig = DEFAULT_FOOT_PLANT) {
    this.config = config;
    for (const side of ['Left', 'Right']) {
      const upper = bones.get(`${side}UpLeg`);
      const lower = bones.get(`${side}Leg`);
      const foot = bones.get(`${side}Foot`);
      if (upper && lower && foot) {
        this.legs.push({ upper, lower, foot, planted: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), swing: -1, duration: 0.2, steps: 0 });
      }
    }
  }

  get available(): boolean {
    return this.legs.length === 2;
  }

  /** Total steps taken (tests / stats). */
  get steps(): number {
    return this.legs.reduce((n, l) => n + l.steps, 0);
  }

  /** Max horizontal distance (m) between a planted foot and where it is drawn (should stay ~0). */
  lastSlip = 0;

  /** Re-plant both feet where the animation has them (after a teleport-style reset). */
  reset(): void {
    this.initialised = false;
  }

  /**
   * Call after the mixer update with the skeleton's world matrices current.
   * `enabled` false fades planting out (knockdown fall, scripted cinematics with their own foot motion).
   */
  update(dt: number, vx: number, vz: number, enabled: boolean): void {
    if (!this.available) return;
    const c = this.config;
    const k = 1 - Math.exp(-c.blendRate * Math.max(dt, 0));
    this.weight += ((enabled ? 1 : 0) - this.weight) * k;
    const speed = Math.hypot(vx, vz);
    if (!this.initialised || this.weight < 0.01) {
      for (const leg of this.legs) {
        leg.planted.setFromMatrixPosition(leg.foot.matrixWorld);
        leg.swing = -1;
      }
      this.initialised = true;
      if (this.weight < 0.01) return;
    }
    const stepTime = THREE.MathUtils.clamp(c.stepTime - speed * 0.05, c.minStepTime, c.stepTime);
    let anySwinging = this.legs.some((l) => l.swing >= 0);
    let slip = 0;
    // the leg further from its home steps first
    const order = [...this.legs].sort((a, b) => this.error(b) - this.error(a));
    for (const leg of order) {
      home.setFromMatrixPosition(leg.foot.matrixWorld);
      if (leg.swing < 0) {
        const err = Math.hypot(home.x - leg.planted.x, home.z - leg.planted.z);
        if ((err > c.stepTrigger && !anySwinging) || err > c.forceStep) {
          leg.swing = 0;
          leg.duration = stepTime;
          leg.from.copy(leg.planted);
          leg.steps++;
          anySwinging = true;
        }
      }
      if (leg.swing >= 0 && dt > 0) {
        leg.swing = Math.min(1, leg.swing + dt / leg.duration);
        // land where home will be: a little ahead along the body's velocity
        leg.to.set(home.x + vx * c.lead * (1 - leg.swing), home.y, home.z + vz * c.lead * (1 - leg.swing));
        const e = leg.swing * leg.swing * (3 - 2 * leg.swing);
        target.lerpVectors(leg.from, leg.to, e);
        target.y = home.y + Math.sin(Math.PI * leg.swing) * c.lift;
        if (leg.swing >= 1) {
          leg.planted.copy(leg.to);
          leg.swing = -1;
        }
      } else if (leg.swing >= 0) {
        target.lerpVectors(leg.from, leg.to, leg.swing);
      } else {
        // planted: keep x/z, follow the animated height (heel raises, knockdown handled by `enabled`)
        target.set(leg.planted.x, home.y, leg.planted.z);
      }
      vT.lerpVectors(home, target, this.weight);
      qFoot.copy(leg.foot.getWorldQuaternion(new THREE.Quaternion()));
      solveTwoBone(leg.upper, leg.lower, leg.foot, vT);
      // keep the foot's animated world orientation (flat on the canvas)
      const parent = leg.foot.parent;
      if (parent) {
        parent.getWorldQuaternion(qParent);
        leg.foot.quaternion.copy(qParent.invert().multiply(qFoot));
        leg.foot.updateMatrixWorld(true);
      }
      if (leg.swing < 0) {
        vA.setFromMatrixPosition(leg.foot.matrixWorld);
        slip = Math.max(slip, Math.hypot(vA.x - leg.planted.x, vA.z - leg.planted.z) * this.weight);
      }
    }
    this.lastSlip = slip;
  }

  private error(leg: Leg): number {
    home.setFromMatrixPosition(leg.foot.matrixWorld);
    return Math.hypot(home.x - leg.planted.x, home.z - leg.planted.z);
  }
}
