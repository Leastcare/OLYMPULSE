import * as THREE from 'three';
import type { BoxerAttack, Hand } from './boxerAttack.ts';
import { CLIP_FPS } from './boxerAttack.ts';
import type { BoxerMovement } from './boxerMovement.ts';
import { disposeObject } from './disposeObject.ts';
import { FootPlanter } from './footPlanting.ts';
import { GestureLayer, ImpactLayer, hopShape } from './boxerProcedural.ts';
import type { GestureKind, ImpactKind } from './boxerProcedural.ts';

export type BoxerCorner = 'red' | 'blue';

const FADE_S = 0.2;
const ONCE = new Set([
  'guard_enter', 'guard_exit', 'dodge_left', 'dodge_right', 'weave_left', 'weave_right',
  'jab', 'cross', 'hook', 'uppercut', 'hit_head',
  // M7 presentation one-shots
  'knockdown', 'ko_fall', 'get_up', 'ref_separate',
  // M7 refinement
  'uppercut_v2', 'hook_v2', 'defeated',
]);
const PUNCH_FADE_IN_S = 0.08;
/**
 * M7 refinement: standard hit-target anatomy. The head and torso targets of every character are placed at the same
 * offsets from their own Head / Spine02 joints (world metres, model frame at rest), measured on the base boxer
 * (boxer-red.glb: head-mesh centroid 0.117 m above / 0.044 m in front of the Head joint, lower-torso centroid 0.069 m
 * above / 0.019 m in front of Spine02; the Spine target is the joint itself). Mesh centroids of the specials sat
 * up to 0.26 m higher (toddler head, headdress, Santa hat) or 0.18 m behind the spine (Viking fur), an invisible
 * defensive advantage measured in AI-vs-AI fights. Target sizes are unchanged.
 */
/** Depth of the head target centre behind the visible face front on the base boxer (0.171 - 0.044 m). */
const FACE_DEPTH_M = 0.127;
const STANDARD_TARGET: Record<'head' | 'Spine02', [number, number, number]> = {
  head: [0, 0.1172, 0.0441],
  Spine02: [-0.013, 0.0685, 0.0185],
};
/** M7: the get-up clip is played over the last GET_UP_S seconds of a knockdown, from its lying frame. */
const GET_UP_S = 1.8;
const GET_UP_FROM_S = 1.67;
const STRAFE_ANIM_THRESHOLD = 0.25;

/**
 * One boxer: the prepared GLB model plus its own AnimationMixer. Clips come from the shared
 * boxer-anims-stage1.glb; tracks bind by bone name (identical on both boxers, verified in M0).
 * `applyMovement` derives the clip from movement state each frame and only cross-fades when the
 * wanted clip changes.
 */
export class BoxerActor {
  readonly root = new THREE.Group();
  readonly corner: BoxerCorner;
  private readonly model: THREE.Group;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private lastMode = 'free';
  private onceFinished = false;
  currentClip = '';

  /** False when the model's GPU resources are owned elsewhere (CharacterLibrary clones). */
  ownsResources = true;

  constructor(corner: BoxerCorner, model: THREE.Group, clips: readonly THREE.AnimationClip[], castShadow: boolean) {
    this.corner = corner;
    this.model = model;
    this.root.name = `boxer-${corner}`;
    model.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) {
        // animated bounds differ from the bind pose; avoid culling pops
        obj.frustumCulled = false;
        obj.castShadow = castShadow;
      }
    });
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      if (ONCE.has(clip.name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(clip.name, action);
    }
    this.mixer.addEventListener('finished', this.handleFinished);
    this.measureGloveOffsets();
    this.feet = new FootPlanter(this.bonesByName);
    this.play('idle', 1);
  }

  private readonly handBones: Partial<Record<Hand, THREE.Bone>> = {};
  private readonly gloveOffsets: Partial<Record<Hand, THREE.Vector3>> = {};
  private headBone: THREE.Bone | null = null;
  private headOffset: THREE.Vector3 | null = null;
  private readonly bonesByName = new Map<string, THREE.Bone>();

  /** Live world position of a skeleton bone's origin (writes into `out`). */
  boneWorld(name: string, out: THREE.Vector3): boolean {
    const bone = this.bonesByName.get(name);
    if (!bone) return false;
    out.setFromMatrixPosition(bone.matrixWorld);
    return true;
  }

  private readonly torsoOffsets = new Map<string, THREE.Vector3>();

  /**
   * Body capsule endpoint: centroid of the torso vertices weighted to `bone` (Spine02 = lower torso,
   * Spine = chest), following the live bone. Falls back to the bone origin if unmeasured.
   */
  torsoWorld(bone: 'Spine02' | 'Spine', out: THREE.Vector3): boolean {
    const b = this.bonesByName.get(bone);
    if (!b) return false;
    const off = this.torsoOffsets.get(bone);
    if (off) out.copy(off).applyMatrix4(b.matrixWorld);
    else out.setFromMatrixPosition(b.matrixWorld);
    return true;
  }

  /** Live head centre (head-mesh centroid, same definition as the M0 eval), world space. */
  headWorld(out: THREE.Vector3): boolean {
    if (!this.headBone || !this.headOffset) return false;
    out.copy(this.headOffset).applyMatrix4(this.headBone.matrixWorld);
    return true;
  }

  /**
   * Glove centre = centroid of the hand-mesh vertices (same definition as M0 boxer-glove-paths.json),
   * stored in hand-bone space so the live position follows the animated, scaled skeleton. The head centre
   * is measured the same way (M4 target zone).
   */
  private measureGloveOffsets(): void {
    this.model.updateMatrixWorld(true);
    const meshes: THREE.SkinnedMesh[] = [];
    this.model.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) meshes.push(o);
    });
    const skinned = meshes[0];
    if (!skinned) return;
    const bones = skinned.skeleton.bones;
    const pos = skinned.geometry.getAttribute('position');
    const si = skinned.geometry.getAttribute('skinIndex');
    const sw = skinned.geometry.getAttribute('skinWeight');
    const v = new THREE.Vector3();
    for (const b of bones) this.bonesByName.set(b.name, b);
    for (const part of ['left', 'right', 'head', 'Spine02', 'Spine'] satisfies (Hand | 'head' | 'Spine02' | 'Spine')[]) {
      const boneName = part === 'left' ? 'LeftHand' : part === 'right' ? 'RightHand' : part === 'head' ? 'Head' : part;
      const boneIndex = bones.findIndex((b) => b.name === boneName);
      const bone = bones[boneIndex];
      if (!bone) continue;
      const sum = new THREE.Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) {
        for (let k = 0; k < 4; k++) {
          if (si.getComponent(i, k) === boneIndex && sw.getComponent(i, k) >= 0.5) {
            sum.add(v.fromBufferAttribute(pos, i));
            n++;
            break;
          }
        }
      }
      if (!n) continue;
      // Skinning: world = bone.matrixWorld * boneInverse * bindMatrix * position. So in hand-bone space the
      // centroid is boneInverse * bindMatrix * meanPosition (independent of the mesh node's own transform,
      // which for these GLBs is not the bind space: vertices are in armature centimetres).
      const boneInverse = skinned.skeleton.boneInverses[boneIndex];
      if (!boneInverse) continue;
      const offset = sum.divideScalar(n).applyMatrix4(skinned.bindMatrix).applyMatrix4(boneInverse);
      if (part === 'head') {
        this.headBone = bone;
        // face front (forward-most head vertex, world rest) relative to the Head joint: big heads (the arcade toddler)
        // put the face much further forward; the target keeps the base boxer's depth behind the visible face
        const jointZ = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).z;
        let front = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          for (let k = 0; k < 4; k++) {
            if (si.getComponent(i, k) === boneIndex && sw.getComponent(i, k) >= 0.5) {
              const q = v.fromBufferAttribute(pos, i).applyMatrix4(skinned.bindMatrix).applyMatrix4(boneInverse).applyMatrix4(bone.matrixWorld);
              front = Math.max(front, q.z);
              break;
            }
          }
        }
        const fwd = Number.isFinite(front) ? Math.max(STANDARD_TARGET.head[2], front - jointZ - FACE_DEPTH_M) : STANDARD_TARGET.head[2];
        this.headTargetForward = fwd;
        this.headOffset = this.standardOffset(bone, [STANDARD_TARGET.head[0], STANDARD_TARGET.head[1], fwd]) ?? offset;
      } else if (part === 'Spine02' || part === 'Spine') {
        // M4.1: torso-mesh centroid for the body capsule axis (the spine bones sit at the back of the torso);
        // M7 refinement: the standard anatomy offset for Spine02, the joint itself for Spine (as on the base boxer)
        if (part === 'Spine02') this.torsoOffsets.set(part, this.standardOffset(bone, STANDARD_TARGET.Spine02) ?? offset);
      } else {
        this.gloveOffsets[part] = offset;
        this.handBones[part] = bone;
      }
    }
  }

  /** M7: planted feet (two-bone leg IK after the mixer). */
  readonly feet: FootPlanter;

  /**
   * M7: lock the feet to the canvas for this frame. Call after `update` (mixer), with the root transform
   * already set. Disabled while falling / down so the knockdown tilt is not fought by the legs.
   */
  plantFeet(dt: number, vx: number, vz: number, enabled: boolean): void {
    this.root.updateMatrixWorld(true);
    this.feet.update(dt, vx, vz, enabled && Math.abs(this.fallAngle) < 0.08);
  }

  private struggleLeft = 0;

  /** Failed recovery attempt: push up from the canvas, then sink back (only while down, not rising). */
  struggle(): void {
    if (!this.actions.has('get_up')) return;
    this.struggleLeft = 0.55;
    this.play('get_up', 0.9, true, GET_UP_FROM_S, 0.2);
  }

  /** M7 refinement: procedural layers (applied after the mixer each frame). */
  readonly impact = new ImpactLayer();
  readonly gesture = new GestureLayer();

  /** Torso / head reaction to a real registered hit. */
  react(k: ImpactKind): void {
    this.impact.trigger(k);
  }

  setGesture(g: GestureKind): void {
    this.gesture.set(g);
  }

  /** Toddler hop: phase 0..1 of the current hop (null = stop hopping). `lift` is applied by the scene. */
  private hopPhase: number | null = null;
  lift = 0;
  /** Peak hop height (m, world). */
  hopHeight = 0.32;

  setHop(phase: number | null): void {
    this.hopPhase = phase;
    if (phase === null) this.hopAuto = 0;
  }

  /** In-place hopping (celebrations): hops per second, 0 = off. */
  private hopAuto = 0;

  setAutoHop(rate: number): void {
    this.hopAuto = rate;
    if (rate > 0 && this.hopPhase === null) this.hopPhase = 0;
    if (rate <= 0) this.hopPhase = null;
  }

  get hopping(): boolean {
    return this.hopPhase !== null;
  }

  private applyHop(dt = 0): void {
    if (this.hopAuto > 0 && this.hopPhase !== null) this.hopPhase = (this.hopPhase + dt * this.hopAuto) % 1;
    const crouch = this.actions.get('crouch');
    if (!crouch) return;
    if (this.hopPhase === null) {
      if (crouch.isRunning() && crouch !== this.current) {
        crouch.setEffectiveWeight(Math.max(0, crouch.getEffectiveWeight() - 0.08));
        if (crouch.getEffectiveWeight() <= 0.001) crouch.stop();
      }
      this.lift = 0;
      return;
    }
    const h = hopShape(this.hopPhase);
    if (!crouch.isRunning()) crouch.reset().play();
    crouch.setEffectiveTimeScale(0);
    crouch.time = 1;
    crouch.setEffectiveWeight(h.crouch);
    this.current?.setEffectiveWeight(1 - h.crouch);
    this.lift = h.lift * this.hopHeight;
  }

  /** Forward offset (m) of the head target from the Head joint (diagnostics). */
  headTargetForward = 0;

  /** Bone-space offset that puts a point `worldOffset` metres (model frame, rest pose) from the bone origin. */
  private standardOffset(bone: THREE.Bone, worldOffset: [number, number, number]): THREE.Vector3 | null {
    const origin = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
    const want = origin.add(new THREE.Vector3(...worldOffset));
    const inv = bone.matrixWorld.clone().invert();
    return want.applyMatrix4(inv);
  }

  /** M5: low stamina, idle shows the exhausted clip. */
  tired = false;
  private reactionKey = '';
  /** Knockdown tilt (rad), eased towards the target each frame. */
  fallAngle = 0;

  /**
   * Hit reactions have priority over attacks and movement. Head hits/staggers play `hit_head` (the only
   * M0 reaction clip); body hits and blocks use no clip (short freeze + knockback from the controller);
   * down plays `exhausted` while the root is tipped over. Keyed by hit time so one hit = one reaction.
   */
  /**
   * M7 refinement: `rise` = the boxer is actively getting up (recovery succeeded): the get-up clip plays over
   * `riseDur` seconds (slow when exhausted). `struggle()` plays a failed push-up attempt.
   */
  applyReaction(reaction: string, zone: string, key: string, dt: number, riseIn = 99, finished = false, rise: { rising: boolean; riseDur: number } | null = null): boolean {
    // M7: real knockdown / get-up clips when available; the M4 root tilt is only the fallback
    const clips = this.actions.has('knockdown') && this.actions.has('get_up');
    const target = reaction === 'down' && !clips ? -1.35 : 0;
    this.fallAngle += (target - this.fallAngle) * (1 - Math.exp(-6 * dt));
    if (reaction === 'none' || reaction === 'block' || (reaction === 'hit' && zone === 'body')) {
      this.reactionKey = '';
      return reaction === 'hit';
    }
    if (reaction === 'down' && clips) {
      if (key !== this.reactionKey) {
        this.reactionKey = key;
        this.play(finished && this.actions.has('ko_fall') ? 'ko_fall' : 'knockdown', 1.15, true, 0, 0.12);
      } else if (rise) {
        // manual recovery: rise only after a successful recovery; failed attempts push up and sink back
        if (rise.rising && this.currentClip !== 'get_up') {
          this.struggleLeft = 0;
          this.play('get_up', (4.4 - GET_UP_FROM_S) / Math.max(0.6, rise.riseDur), true, GET_UP_FROM_S, 0.25);
        } else if (!rise.rising && this.struggleLeft > 0) {
          this.struggleLeft -= dt;
          if (this.struggleLeft <= 0) {
            const d = this.clipDuration('knockdown');
            this.play('knockdown', 1, true, Math.max(0, d - 0.05), 0.35);
          }
        }
      } else if (!finished && riseIn <= GET_UP_S && this.currentClip !== 'get_up') {
        // get_up: lying at 1.67 s, standing by ~4.4 s of the source clip
        this.play('get_up', (4.4 - GET_UP_FROM_S) / GET_UP_S, true, GET_UP_FROM_S, 0.25);
      }
      return true;
    }
    if (key !== this.reactionKey) {
      this.reactionKey = key;
      if (reaction === 'down') this.play('exhausted', 1, true);
      else this.play('hit_head', reaction === 'stagger' ? 1.0 : 1.6, true, 0.15, 0.06);
    }
    return true;
  }

  /** Live glove centre in world space (writes into `out`). Returns false if unavailable. */
  gloveWorld(hand: Hand, out: THREE.Vector3): boolean {
    const bone = this.handBones[hand];
    const off = this.gloveOffsets[hand];
    if (!bone || !off) return false;
    out.copy(off).applyMatrix4(bone.matrixWorld);
    return true;
  }

  private attackClip = '';

  /**
   * Punch animation has priority over movement: while `attack` is active the punch clip plays (started once,
   * at the spec's start frame); returns true so the caller skips `applyMovement`.
   */
  applyAttack(attack: BoxerAttack): boolean {
    const spec = attack.spec;
    if (!spec || !attack.isAttacking) {
      this.attackClip = '';
      return false;
    }
    const key = `${spec.clip}@${attack.startedAt}`;
    if (key !== this.attackClip) {
      this.attackClip = key;
      this.impact.cancel();
      this.play(spec.clip, attack.speed, true, spec.startFrame / CLIP_FPS, PUNCH_FADE_IN_S);
    }
    // after the hand-back frame the attack may still be in heavy extra recovery: hold the clip, no blending
    return true;
  }

  get clipNames(): string[] {
    return [...this.actions.keys()];
  }

  /** Bound / total tracks of the current clip (0 unbound expected). */
  get bindingReport(): { bound: number; total: number } {
    const clip = this.current?.getClip();
    if (!clip) return { bound: 0, total: 0 };
    let bound = 0;
    for (const track of clip.tracks) {
      const nodeName = track.name.split('.')[0] ?? '';
      if (this.model.getObjectByName(nodeName)) bound++;
    }
    return { bound, total: clip.tracks.length };
  }

  get activeActions(): number {
    return this.mixer.stats.actions.inUse;
  }

  clipDuration(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 1;
  }

  /** Cross-fade to `name` unless it is already the current clip (never restarts every frame). */
  play(name: string, timeScale: number, restart = false, startTime = 0, fade = FADE_S): void {
    const next = this.actions.get(name);
    if (!next) return;
    if (next === this.current && !restart) {
      next.setEffectiveTimeScale(timeScale);
      return;
    }
    next.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).fadeIn(fade).play();
    next.time = startTime;
    if (this.current && this.current !== next) this.current.fadeOut(fade);
    this.current = next;
    this.currentClip = name;
    this.onceFinished = false;
  }

  private readonly handleFinished = (event: { action: THREE.AnimationAction }): void => {
    if (event.action === this.current) this.onceFinished = true;
  };

  /** Pick the clip for the boxer's movement state. */
  applyMovement(m: BoxerMovement): void {
    const c = m.config;
    const modeChanged = m.mode !== this.lastMode;
    this.lastMode = m.mode;
    if (m.mode === 'dodge') {
      if (modeChanged) {
        const name = m.defenceSide === 'left' ? 'dodge_left' : 'dodge_right';
        this.play(name, this.clipDuration(name) / (c.dodgeDuration + c.recoverDuration), true);
      }
      return;
    }
    if (m.mode === 'weave') {
      if (modeChanged) {
        const name = m.defenceSide === 'left' ? 'weave_left' : 'weave_right';
        this.play(name, this.clipDuration(name) / (c.weaveDuration + c.recoverDuration), true);
      }
      return;
    }
    if (m.mode === 'recover' && !this.onceFinished && this.currentClip.startsWith('d')) return;
    if (m.mode === 'recover' && !this.onceFinished && this.currentClip.startsWith('w')) return;

    if (m.guarding) {
      if (this.currentClip === 'guard_enter') {
        if (this.onceFinished) this.play('guard_hold', 1);
      } else if (this.currentClip !== 'guard_hold') {
        this.play('guard_enter', 1.4);
      }
      return;
    }
    if (this.currentClip === 'guard_enter' || this.currentClip === 'guard_hold') {
      this.play('guard_exit', 1.4);
      return;
    }
    if (this.currentClip === 'guard_exit' && !this.onceFinished && m.speed < 0.2) return;

    const s = m.localStrafe;
    if (s > STRAFE_ANIM_THRESHOLD) this.play('step_right', 0.8 + Math.min(1, s) * 0.6);
    else if (s < -STRAFE_ANIM_THRESHOLD) this.play('step_left', 0.8 + Math.min(1, -s) * 0.6);
    else if (this.tired && m.speed < 0.2) this.play('exhausted', 1);
    else this.play('idle', 1 + Math.min(0.5, Math.abs(m.localForward) * 0.5));
  }

  /** Test only: show the skinned bind pose instead of the animation. */
  debugBindPose = false;

  update(dtSec: number): void {
    this.applyHop(dtSec);
    this.mixer.update(dtSec);
    if (this.impact.active || this.gesture.blend > 0.005 || this.gesture.kind !== 'none') {
      this.root.updateMatrixWorld(true);
      const q = this.root.getWorldQuaternion(new THREE.Quaternion());
      this.gesture.apply(dtSec, this.bonesByName, q);
      this.impact.apply(dtSec, this.bonesByName, q);
    }
    if (this.debugBindPose) {
      this.model.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) o.skeleton.pose();
      });
    }
    // stop faded-out actions; isScheduled (not isRunning) also catches finished clamped one-shots
    for (const action of this.actions.values()) {
      if (action !== this.current && action.isScheduled() && action.getEffectiveWeight() === 0 && !(this.hopPhase !== null && action === this.actions.get('crouch'))) action.stop();
    }
  }

  dispose(): void {
    this.mixer.removeEventListener('finished', this.handleFinished);
    this.mixer.stopAllAction();
    for (const action of this.actions.values()) this.mixer.uncacheAction(action.getClip(), this.model);
    this.mixer.uncacheRoot(this.model);
    this.actions.clear();
    this.current = null;
    // M7: geometry/materials are shared by the CharacterLibrary (skeleton clones); it frees them at scene end
    if (this.ownsResources) disposeObject(this.root);
    this.root.removeFromParent();
  }
}
