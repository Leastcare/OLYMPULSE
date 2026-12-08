import * as THREE from 'three';

/**
 * Minimal analytic two-bone IK (upper arm → forearm → hand) applied on top of
 * the animation mixer each frame. Used for equipment handling so the hands
 * themselves carry the pistol and magazine. Weight 0 leaves the animated pose
 * untouched; weights in between blend (slerp) towards the IK pose.
 */
export type ArmChain = {
  upper: THREE.Bone;
  lower: THREE.Bone;
  end: THREE.Bone;
};

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _cb = new THREE.Vector3();
const _n = new THREE.Vector3();
const _ca = new THREE.Vector3();
const _ta = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _pInv = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _u0 = new THREE.Quaternion();
const _l0 = new THREE.Quaternion();

/** Rotates `bone` by the world-space rotation `r` (local' = P⁻¹·R·P·local). */
const rotateWorld = (bone: THREE.Bone, r: THREE.Quaternion): void => {
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_p);
  } else {
    _p.identity();
  }
  _pInv.copy(_p).invert();
  _q.copy(_pInv).multiply(r).multiply(_p);
  bone.quaternion.premultiply(_q);
  bone.updateMatrixWorld(true);
};

/**
 * Solves `chain` so the end bone reaches `targetWorld` (clamped to reach),
 * keeping the animated bend plane; `pole` is used only if the arm is straight.
 */
export const solveArmIK = (
  chain: ArmChain,
  targetWorld: THREE.Vector3,
  weight: number,
  pole: THREE.Vector3
): void => {
  const w = Math.min(1, Math.max(0, weight));
  if (w <= 0) {
    return;
  }
  const { upper, lower, end } = chain;
  _u0.copy(upper.quaternion);
  _l0.copy(lower.quaternion);
  upper.getWorldPosition(_a);
  lower.getWorldPosition(_b);
  end.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b);
  const l2 = _b.distanceTo(_c);
  if (l1 < 1e-5 || l2 < 1e-5) {
    return;
  }
  const d = Math.min(
    Math.max(_a.distanceTo(targetWorld), 0.02),
    l1 + l2 - 1e-4
  );

  // 1) Elbow: open/close to the law-of-cosines angle in the current bend plane.
  _ab.subVectors(_a, _b);
  _cb.subVectors(_c, _b);
  const current = _ab.angleTo(_cb);
  const desired = Math.acos(
    Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)))
  );
  _n.crossVectors(_ab, _cb);
  if (_n.lengthSq() < 1e-10) {
    _n.crossVectors(_ab, pole);
  }
  if (_n.lengthSq() > 1e-10) {
    _r.setFromAxisAngle(_n.normalize(), desired - current);
    rotateWorld(lower, _r);
  }

  // 2) Shoulder: swing the whole chain so the hand points at the target.
  end.getWorldPosition(_c);
  _ca.subVectors(_c, _a).normalize();
  _ta.subVectors(targetWorld, _a).normalize();
  _r.setFromUnitVectors(_ca, _ta);
  rotateWorld(upper, _r);

  if (w < 1) {
    upper.quaternion.copy(_u0.slerp(upper.quaternion, w));
    lower.quaternion.copy(_l0.slerp(lower.quaternion, w));
    upper.updateMatrixWorld(true);
  }
};
