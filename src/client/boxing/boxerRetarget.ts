import * as THREE from 'three';

/**
 * M7 runtime retarget. The M0 clips were baked for the red boxer's rest pose. The special characters share
 * the 24 bone names but not the bone frames (rolls differ up to 20 deg; the viking's axes are flipped).
 * Copying local rotations would twist them, so each clip is converted once per character with the same
 * world-delta method M0 used offline:
 *   D(b) = W_ref(b, frame) * W_ref_rest(b)^-1,  W_tgt(b) = D(b) * W_tgt_rest(b),  L_tgt = W_tgt(parent)^-1 * W_tgt(b)
 * Hips translation is scaled by the hip-offset length ratio. Extra target bones (viking fingers) keep rest.
 */
export type RestBone = { parent: string | null; q: [number, number, number, number]; p: [number, number, number] };
export type RestPose = Record<string, RestBone>;

/** Rest pose of a loaded skinned model (bones as loaded from the GLB = rest/bind pose). */
export const restPoseOf = (model: THREE.Object3D): RestPose => {
  const out: RestPose = {};
  const bones = new Set<THREE.Bone>();
  model.traverse((o) => {
    if (o instanceof THREE.Bone) bones.add(o);
  });
  for (const b of bones) {
    const parent = b.parent instanceof THREE.Bone && bones.has(b.parent) ? b.parent.name : null;
    out[b.name] = { parent, q: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], p: [b.position.x, b.position.y, b.position.z] };
  }
  return out;
};

/** Parents before children. */
const order = (pose: RestPose): string[] => {
  const done: string[] = [];
  const seen = new Set<string>();
  const visit = (n: string): void => {
    if (seen.has(n)) return;
    const b = pose[n];
    if (!b) return;
    if (b.parent) visit(b.parent);
    seen.add(n);
    done.push(n);
  };
  for (const n of Object.keys(pose)) visit(n);
  return done;
};

const worldRest = (pose: RestPose): Map<string, THREE.Quaternion> => {
  const w = new Map<string, THREE.Quaternion>();
  for (const n of order(pose)) {
    const b = pose[n];
    if (!b) continue;
    const local = new THREE.Quaternion(...b.q);
    const parent = b.parent ? w.get(b.parent) : undefined;
    w.set(n, parent ? parent.clone().multiply(local) : local);
  }
  return w;
};

/** True when two rest poses are the same (within `tolDeg` per bone): no retarget needed. */
export const sameRest = (a: RestPose, b: RestPose, tolDeg = 1.5): boolean => {
  const wa = worldRest(a);
  const wb = worldRest(b);
  for (const [n, qa] of wa) {
    const qb = wb.get(n);
    if (!qb) return false;
    if ((qa.angleTo(qb) * 180) / Math.PI > tolDeg) return false;
  }
  return true;
};

const trackBone = (name: string): [string, string] => {
  const i = name.lastIndexOf('.');
  return [name.slice(0, i), name.slice(i + 1)];
};

export const retargetClip = (clip: THREE.AnimationClip, ref: RestPose, tgt: RestPose): THREE.AnimationClip => {
  const refOrder = order(ref);
  const tgtOrder = order(tgt).filter((n) => ref[n]);
  const refRestW = worldRest(ref);
  const tgtRestW = worldRest(tgt);
  const quatTracks = new Map<string, THREE.QuaternionKeyframeTrack>();
  const others: THREE.KeyframeTrack[] = [];
  let hipsPos: THREE.VectorKeyframeTrack | null = null;
  for (const t of clip.tracks) {
    const [bone, prop] = trackBone(t.name);
    if (prop === 'quaternion' && t instanceof THREE.QuaternionKeyframeTrack && ref[bone]) quatTracks.set(bone, t);
    else if (prop === 'position' && bone === 'Hips' && t instanceof THREE.VectorKeyframeTrack) hipsPos = t;
    else if (prop !== 'quaternion' && prop !== 'position' && prop !== 'scale') others.push(t);
  }
  // common key times (the M0 clips are baked: every track shares them); fall back to the longest track
  let times: Float32Array = new Float32Array([0]);
  for (const t of quatTracks.values()) if (t.times.length > times.length) times = Float32Array.from(t.times);
  const interps = new Map<string, THREE.Interpolant>();
  for (const [b, t] of quatTracks) interps.set(b, new THREE.QuaternionLinearInterpolant(t.times, t.values, 4, new Float32Array(4)));
  const outQ = new Map<string, Float32Array>();
  for (const n of tgtOrder) outQ.set(n, new Float32Array(times.length * 4));
  const wRef = new Map<string, THREE.Quaternion>();
  const wTgt = new Map<string, THREE.Quaternion>();
  const local = new THREE.Quaternion();
  const d = new THREE.Quaternion();
  for (let f = 0; f < times.length; f++) {
    const time = times[f] ?? 0;
    wRef.clear();
    wTgt.clear();
    for (const n of refOrder) {
      const b = ref[n];
      if (!b) continue;
      const it = interps.get(n);
      if (it) {
        const v = it.evaluate(time);
        local.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 1);
      } else {
        local.set(...b.q);
      }
      const p = b.parent ? wRef.get(b.parent) : undefined;
      wRef.set(n, p ? p.clone().multiply(local) : local.clone());
    }
    for (const n of tgtOrder) {
      const b = tgt[n];
      const wr = wRef.get(n);
      const rr = refRestW.get(n);
      const tr = tgtRestW.get(n);
      if (!b || !wr || !rr || !tr) continue;
      d.copy(wr).multiply(rr.clone().invert());
      const wt = d.clone().multiply(tr);
      wTgt.set(n, wt);
      const pw = b.parent ? wTgt.get(b.parent) ?? tgtRestW.get(b.parent) : undefined;
      const l = pw ? pw.clone().invert().multiply(wt) : wt;
      const arr = outQ.get(n);
      if (arr) arr.set([l.x, l.y, l.z, l.w], f * 4);
    }
  }
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [n, arr] of outQ) {
    if (!quatTracks.has(n) && !ref[n]) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, Float32Array.from(times), arr));
  }
  if (hipsPos) {
    const rp = ref.Hips?.p ?? [0, 0, 1];
    const tp = tgt.Hips?.p ?? rp;
    const ratio = Math.hypot(...tp) / (Math.hypot(...rp) || 1);
    const v = Float32Array.from(hipsPos.values);
    for (let i = 0; i < v.length; i += 3) {
      v[i] = tp[0] + ((v[i] ?? 0) - rp[0]) * ratio;
      v[i + 1] = tp[1] + ((v[i + 1] ?? 0) - rp[1]) * ratio;
      v[i + 2] = tp[2] + ((v[i + 2] ?? 0) - rp[2]) * ratio;
    }
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', Float32Array.from(hipsPos.times), v));
  }
  tracks.push(...others);
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
};

/** Retarget a whole clip set (no-op copy if the rest poses already match). */
export const retargetClips = (clips: readonly THREE.AnimationClip[], ref: RestPose, tgt: RestPose): THREE.AnimationClip[] =>
  sameRest(ref, tgt) ? [...clips] : clips.map((c) => retargetClip(c, ref, tgt));
