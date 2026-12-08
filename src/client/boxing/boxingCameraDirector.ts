import * as THREE from 'three';
import { BoxingCameraRig } from './boxingCamera.ts';

/**
 * M7 camera manager: the one camera of the boxing scene. Modes are shot specs; switching blends smoothly
 * from the current pose (or cuts). The M1 gameplay rig still computes the fight framing ('gameplay').
 *   static   fixed position / target (establishing, ring-wide, corner, low-angle)
 *   dolly    moves from one pose to another over a duration (stadium pan, ring approach)
 *   orbit    circles a centre (character select, winner, podium)
 *   track    follows a moving point with an offset (walkout front/side tracking, knockdown, referee count)
 */
export type CameraPose = { pos: THREE.Vector3; target: THREE.Vector3; fov: number };

export type CameraShot =
  | { kind: 'gameplay' }
  | { kind: 'static'; pos: THREE.Vector3; target: THREE.Vector3; fov?: number }
  | { kind: 'dolly'; from: CameraPose; to: CameraPose; duration: number }
  | { kind: 'orbit'; centre: THREE.Vector3; radius: number; height: number; speed: number; angle: number; fov?: number; lookShift?: number }
  | { kind: 'track'; follow: () => THREE.Vector3; offset: THREE.Vector3; lookOffset?: THREE.Vector3; fov?: number; rate?: number };

export type CameraName =
  | 'stadium' | 'select' | 'tunnel' | 'track-front' | 'track-side' | 'ring-approach' | 'low-angle' | 'ring-wide'
  | 'gameplay' | 'impact' | 'knockdown' | 'count' | 'between-rounds' | 'winner' | 'podium';

const smooth = (t: number): number => t * t * (3 - 2 * t);

export class CameraDirector {
  readonly camera: THREE.PerspectiveCamera;
  private readonly rig: BoxingCameraRig;
  private shot: CameraShot = { kind: 'gameplay' };
  /** Name of the current shot (stats / tests). */
  name: CameraName = 'gameplay';
  private shotTime = 0;
  private blendFrom: CameraPose | null = null;
  private blendTime = 0;
  private blendLeft = 0;
  private readonly cur: CameraPose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };
  private readonly want: CameraPose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };
  private readonly trackPos = new THREE.Vector3();
  private trackInit = false;
  private orbitAngle = 0;

  constructor(aspect: number) {
    this.rig = new BoxingCameraRig(aspect);
    this.camera = this.rig.camera;
    this.cur.pos.copy(this.camera.position);
    this.cur.target.set(0, 1.95, 0);
  }

  /** Switch shot: `blend` seconds of smooth interpolation from the current pose (0 = cut). */
  set(name: CameraName, shot: CameraShot, blend = 0.8): void {
    this.name = name;
    this.shot = shot;
    this.shotTime = 0;
    this.trackInit = false;
    if (shot.kind === 'orbit') this.orbitAngle = shot.angle;
    if (blend > 0) {
      this.blendFrom = { pos: this.cur.pos.clone(), target: this.cur.target.clone(), fov: this.cur.fov };
      this.blendTime = blend;
      this.blendLeft = blend;
    } else {
      this.blendFrom = null;
      this.blendLeft = 0;
    }
  }

  /** M7 refinement: short impact shake (m of camera offset), decays in ~0.25 s. Gameplay framing only. */
  private shakeAmount = 0;
  private shakeT = 0;

  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, Math.min(0.12, amount));
  }

  get shaking(): number {
    return this.shakeAmount;
  }

  get isGameplay(): boolean {
    return this.shot.kind === 'gameplay';
  }

  private compute(aspect: number, focusX: number, focusZ: number, sep: number, dt: number): void {
    const s = this.shot;
    const w = this.want;
    switch (s.kind) {
      case 'gameplay':
        this.rig.update(aspect, focusX, focusZ, sep, dt);
        w.pos.copy(this.rig.camera.position);
        w.target.copy(this.rig.lookTarget);
        w.fov = 40;
        break;
      case 'static':
        w.pos.copy(s.pos);
        w.target.copy(s.target);
        w.fov = s.fov ?? 40;
        break;
      case 'dolly': {
        const t = smooth(Math.min(1, this.shotTime / Math.max(0.01, s.duration)));
        w.pos.lerpVectors(s.from.pos, s.to.pos, t);
        w.target.lerpVectors(s.from.target, s.to.target, t);
        w.fov = s.from.fov + (s.to.fov - s.from.fov) * t;
        break;
      }
      case 'orbit': {
        this.orbitAngle += s.speed * dt;
        // portrait screens: the horizontal field is narrow; back off, centre the subject and aim below it so
        // it sits in the upper part of the screen (menus use the lower part)
        const portrait = aspect < 1;
        const radius = portrait ? s.radius * (1.25 / Math.max(0.45, aspect)) : s.radius;
        w.pos.set(s.centre.x + Math.sin(this.orbitAngle) * radius, s.centre.y + s.height, s.centre.z + Math.cos(this.orbitAngle) * radius);
        w.target.copy(s.centre);
        if (portrait && s.lookShift) w.target.y -= 0.95;
        if (s.lookShift && !portrait) {
          // shift the aim sideways so the subject sits off-centre (UI on the other side)
          const rx = Math.cos(this.orbitAngle);
          const rz = -Math.sin(this.orbitAngle);
          w.target.x += rx * s.lookShift;
          w.target.z += rz * s.lookShift;
        }
        w.fov = s.fov ?? 40;
        break;
      }
      case 'track': {
        const p = s.follow();
        const k = this.trackInit ? 1 - Math.exp(-(s.rate ?? 4) * dt) : 1;
        this.trackInit = true;
        this.trackPos.lerp(p, k);
        if (k === 1) this.trackPos.copy(p);
        w.pos.copy(this.trackPos).add(s.offset);
        w.target.copy(this.trackPos);
        if (s.lookOffset) w.target.add(s.lookOffset);
        w.fov = s.fov ?? 40;
        break;
      }
      default:
        break;
    }
  }

  update(aspect: number, focusX: number, focusZ: number, sep: number, dt: number): void {
    this.shotTime += dt;
    this.compute(aspect, focusX, focusZ, sep, dt);
    const c = this.cur;
    if (this.blendFrom && this.blendLeft > 0) {
      this.blendLeft = Math.max(0, this.blendLeft - dt);
      const t = smooth(1 - this.blendLeft / this.blendTime);
      c.pos.lerpVectors(this.blendFrom.pos, this.want.pos, t);
      c.target.lerpVectors(this.blendFrom.target, this.want.target, t);
      c.fov = this.blendFrom.fov + (this.want.fov - this.blendFrom.fov) * t;
      if (this.blendLeft <= 0) this.blendFrom = null;
    } else {
      c.pos.copy(this.want.pos);
      c.target.copy(this.want.target);
      c.fov = this.want.fov;
    }
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = c.fov;
    cam.position.copy(c.pos);
    if (this.shakeAmount > 0.001) {
      this.shakeT += dt;
      const a = this.shakeAmount;
      cam.position.x += Math.sin(this.shakeT * 71) * a;
      cam.position.y += Math.sin(this.shakeT * 53 + 1.3) * a * 0.6;
      this.shakeAmount *= Math.exp(-14 * dt);
    }
    cam.lookAt(c.target);
    cam.updateProjectionMatrix();
  }
}
