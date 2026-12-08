import type { PunchRequest } from './boxerAttack.ts';

/**
 * Boxer movement (M2). Pure logic, no three.js: positions on the ring plane (x, z), yaw, velocity and
 * defensive states. Driven each frame by a BoxerInput from any source (keyboard/touch for the player,
 * scripted or AI later) through the same `update` call. Animation choice is derived from the public
 * state elsewhere (BoxerActor); this module never touches animation.
 */

export type BoxerInput = {
  /** +1 towards the opponent, -1 away. */
  forward: number;
  /** +1 step right, -1 step left (from the boxer's own view). */
  strafe: number;
  /**
   * M7: true = the lateral input circles around the opponent at constant distance (double-tap A/D, or the
   * touch stick pushed fully sideways). False = a plain lateral step along the boxer's own right axis.
   */
  circle?: boolean;
  guard: boolean;
  /** Edge-triggered requests (consumed by the input source after sampling). */
  dodge: 'left' | 'right' | null;
  weave: boolean;
  /** Edge-triggered punch request (M3); ignored by movement, consumed by BoxerAttack. */
  punch: PunchRequest | null;
};

export type MovementMode = 'free' | 'dodge' | 'weave' | 'recover';
export type DefenceSide = 'left' | 'right';

export type CameraMoveBasis = {
  forwardX: number;
  forwardZ: number;
  rightX: number;
  rightZ: number;
};

export type MovementConfig = {
  walkSpeed: number; // m/s at full input (forward); other directions scale from it
  /** M7 direction scales: stepping back and sideways is slower than pressing forward; circling a bit quicker. */
  backScale: number;
  lateralScale: number;
  circleScale: number;
  guardSpeedScale: number;
  accel: number; // 1/s smoothing rate towards target velocity
  decel: number;
  turnRate: number; // 1/s smoothing rate of yaw towards the opponent
  ringHalf: number; // |x|,|z| beyond which the boxer is near the ropes (AI awareness, corner checks)
  /** M7 ropes: the body starts pressing the ropes at this |x|/|z| (rope line 3.07 m minus body radius). */
  ropeContact: number;
  /** Furthest the root can stretch the ropes. */
  ropeMax: number;
  /** Spring rate (1/s^2) of the rope pushing a fighter back in. */
  ropeSpring: number;
  minSeparation: number; // closest the two roots may get
  dodgeDistance: number; // lateral displacement of a dodge (m)
  dodgeDuration: number; // s
  weaveDuration: number; // s
  recoverDuration: number; // s after a dodge/weave before the next one
};

export const DEFAULT_MOVEMENT: MovementConfig = {
  // M7: 1.6 m/s read as gliding; a boxer's working footwork is ~1-1.3 m/s (feet are now planted by IK)
  walkSpeed: 1.3,
  backScale: 0.85,
  lateralScale: 0.8,
  circleScale: 0.95,
  guardSpeedScale: 0.6,
  accel: 10,
  decel: 12,
  turnRate: 14,
  ringHalf: 2.6,
  ropeContact: 2.72,
  ropeMax: 2.92,
  ropeSpring: 40,
  // torso capsules are 0.14 m radius each: 0.55 m keeps bodies apart and lets the short hook/uppercut (about 0.45 m forward reach) land (M4)
  minSeparation: 0.55,
  dodgeDistance: 0.35,
  dodgeDuration: 0.6,
  weaveDuration: 0.75,
  recoverDuration: 0.2,
};

/** Restriction applied by other systems (M3 punch phases, M4 hit reactions). */
export type MovementRestriction = {
  /** 0 = no walking, 1 = full speed. */
  moveScale: number;
  allowDefence: boolean;
  /** Seconds; <= 0 means until cleared. */
  duration: number;
};

export const NO_INPUT: BoxerInput = { forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const wrapAngle = (a: number): number => {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
};

export class BoxerMovement {
  x: number;
  z: number;
  vx = 0;
  vz = 0;
  /** Yaw in three.js convention: the model faces +Z at 0, so facing (dx, dz) is atan2(dx, dz). */
  yaw: number;
  mode: MovementMode = 'free';
  guarding = false;
  /** M5 fatigue scale on walking speed (1 = fresh). */
  speedScale = 1;
  /** Side of the current or last dodge/weave. */
  defenceSide: DefenceSide = 'left';
  /** Normalised -1..1 speeds in the boxer's own frame, for animation selection. */
  localForward = 0;
  localStrafe = 0;
  private modeTime = 0;
  private dodgeStartX = 0;
  private dodgeStartZ = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = 0;
  private restriction: MovementRestriction | null = null;
  private restrictionLeft = 0;
  private nextWeaveSide: DefenceSide = 'left';
  /** M7 punch weight transfer: forward displacement still to apply (m) and its rate (m/s). */
  private lungeLeft = 0;
  private lungeRate = 0;
  /** M7: how far the body presses into the ropes on each axis (m, signed by side; 0 = free). */
  ropeX = 0;
  ropeZ = 0;
  /** True while the last lateral input was circling (animation / stats). */
  circling = false;
  readonly config: MovementConfig;

  constructor(x: number, z: number, yaw: number, config: MovementConfig = DEFAULT_MOVEMENT) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.config = config;
  }

  /** Seconds since the current mode started (dodge/weave progress for M4). */
  get modeElapsed(): number {
    return this.modeTime;
  }

  get isDodging(): boolean {
    return this.mode === 'dodge';
  }

  get isWeaving(): boolean {
    return this.mode === 'weave';
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** Velocity impulse (m/s, world x/z), e.g. knockback from a clean hit; decays with normal deceleration. */
  push(vx: number, vz: number): void {
    this.vx += vx;
    this.vz += vz;
  }

  /** Test/match setup: place the boxer (ring plane) and face the given point immediately. */
  place(x: number, z: number, faceX: number, faceZ: number): void {
    this.x = x;
    this.z = z;
    this.vx = 0;
    this.vz = 0;
    this.yaw = Math.atan2(faceX - x, faceZ - z);
    this.mode = 'free';
    this.modeTime = 0;
  }

  /** M7: step into a punch (weight transfer) by `distance` m over `duration` s; respects separation and ropes. */
  lunge(distance: number, duration: number): void {
    this.lungeLeft = Math.max(0, distance);
    this.lungeRate = duration > 0 ? distance / duration : 0;
  }

  /** Rope press depth (m) of the deepest side; 0 when clear of the ropes. */
  get ropePress(): number {
    return Math.max(Math.abs(this.ropeX), Math.abs(this.ropeZ));
  }

  restrict(r: MovementRestriction): void {
    this.restriction = r;
    this.restrictionLeft = r.duration;
  }

  clearRestriction(): void {
    this.restriction = null;
  }

  get activeRestriction(): MovementRestriction | null {
    return this.restriction;
  }

  update(
    dt: number,
    input: BoxerInput,
    oppX: number,
    oppZ: number,
    cameraBasis?: CameraMoveBasis
  ): void {
    const c = this.config;
    if (this.restriction && this.restriction.duration > 0) {
      this.restrictionLeft -= dt;
      if (this.restrictionLeft <= 0) this.restriction = null;
    }
    const moveScale = this.restriction ? clamp(this.restriction.moveScale, 0, 1) : 1;
    const allowDefence = this.restriction ? this.restriction.allowDefence : true;

    // opponent-relative frame
    let fx = oppX - this.x;
    let fz = oppZ - this.z;
    const dist = Math.hypot(fx, fz) || 1;
    fx /= dist;
    fz /= dist;
    // boxer's right when facing (fx, fz), Y up: (-fz, fx). (Facing +Z, the model's left hand is at +X.)
    const rx = -fz;
    const rz = fx;
    const dodgeAlign = cameraBasis && (rx * cameraBasis.rightX + rz * cameraBasis.rightZ < 0) ? -1 : 1;

    this.modeTime += dt;
    if (this.mode === 'dodge' && this.modeTime >= c.dodgeDuration) this.enter('recover');
    else if (this.mode === 'weave' && this.modeTime >= c.weaveDuration) this.enter('recover');
    else if (this.mode === 'recover' && this.modeTime >= c.recoverDuration) this.enter('free');

    const canStartDefence = allowDefence && this.mode === 'free';
    if (canStartDefence && input.dodge) {
      this.defenceSide = input.dodge;
      this.enter('dodge');
      this.dodgeStartX = this.x;
      this.dodgeStartZ = this.z;
      // dodge left/right follows screen-consistent lateral side when cameraBasis is supplied
      const s = (input.dodge === 'left' ? -1 : 1) * dodgeAlign;
      this.dodgeDirX = rx * s;
      this.dodgeDirZ = rz * s;
    } else if (canStartDefence && input.weave) {
      this.defenceSide = input.strafe < -0.3 ? 'left' : input.strafe > 0.3 ? 'right' : this.nextWeaveSide;
      this.nextWeaveSide = this.defenceSide === 'left' ? 'right' : 'left';
      this.enter('weave');
    }

    this.guarding = input.guard && this.mode !== 'dodge' && this.mode !== 'weave';

    // target velocity: normalised so diagonals are not faster
    let tvx = 0;
    let tvz = 0;
    let circleFollowsOpp = false;
    if (this.mode === 'free' || this.mode === 'recover') {
      let f = clamp(input.forward, -1, 1);
      let s = clamp(input.strafe, -1, 1);
      const rawMag = Math.hypot(f, s);
      if (rawMag > 1) {
        f /= rawMag;
        s /= rawMag;
      }
      const speed = c.walkSpeed * moveScale * this.speedScale * (this.guarding ? c.guardSpeedScale : 1);

      if (cameraBasis) {
        let wx = cameraBasis.forwardX * f + cameraBasis.rightX * s;
        let wz = cameraBasis.forwardZ * f + cameraBasis.rightZ * s;
        const wLen = Math.hypot(wx, wz);
        if (wLen > 1e-6) {
          wx /= wLen;
          wz /= wLen;
        }
        const alignOpp = wx * fx + wz * fz;
        const dirScale =
          alignOpp >= 0
            ? c.lateralScale + (1 - c.lateralScale) * alignOpp
            : c.lateralScale + (c.backScale - c.lateralScale) * -alignOpp;
        const canCircle = !!input.circle && wLen > 0.05 && Math.abs(alignOpp) < 0.45;
        this.circling = canCircle;
        circleFollowsOpp = canCircle;
        const effMag = Math.min(1, rawMag);
        const effScale = canCircle ? c.circleScale : dirScale;
        tvx = wx * effMag * effScale * speed;
        tvz = wz * effMag * effScale * speed;
      } else {
        this.circling = !!input.circle && Math.abs(s) > 0.05;
        circleFollowsOpp = this.circling && Math.abs(input.forward) < 0.05;
        const fScale = f < 0 ? c.backScale : 1;
        const sScale = this.circling ? c.circleScale : c.lateralScale;
        tvx = (fx * f * fScale + rx * s * sScale) * speed;
        tvz = (fz * f * fScale + rz * s * sScale) * speed;
      }
    } else {
      this.circling = false;
    }
    const rate = tvx === 0 && tvz === 0 ? c.decel : c.accel;
    const k = 1 - Math.exp(-rate * dt);
    this.vx += (tvx - this.vx) * k;
    this.vz += (tvz - this.vz) * k;

    if (this.mode === 'dodge') {
      // ease-out lateral offset over the first 60% of the dodge, then hold (the clip returns the upper body)
      const t = clamp(this.modeTime / (c.dodgeDuration * 0.6), 0, 1);
      const e = 1 - (1 - t) * (1 - t);
      this.x = this.dodgeStartX + this.dodgeDirX * c.dodgeDistance * e;
      this.z = this.dodgeStartZ + this.dodgeDirZ * c.dodgeDistance * e;
      this.vx = 0;
      this.vz = 0;
    } else {
      const prevDist = dist;
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      if (this.lungeLeft > 0) {
        const step = Math.min(this.lungeLeft, this.lungeRate * dt);
        this.lungeLeft -= step;
        this.x += fx * step;
        this.z += fz * step;
      }
      // circling keeps the distance: remove the outward drift of moving along a tangent (plain steps do drift)
      if (circleFollowsOpp && this.mode === 'free') {
        const dx = this.x - oppX;
        const dz = this.z - oppZ;
        const d = Math.hypot(dx, dz) || 1;
        this.x = oppX + (dx / d) * prevDist;
        this.z = oppZ + (dz / d) * prevDist;
      }
    }

    // keep apart from the opponent and inside the ropes
    const sx = this.x - oppX;
    const sz = this.z - oppZ;
    const sep = Math.hypot(sx, sz);
    if (sep < c.minSeparation) {
      const n = sep > 1e-6 ? 1 / sep : 0;
      this.x = oppX + (n ? sx * n : -fx) * c.minSeparation;
      this.z = oppZ + (n ? sz * n : -fz) * c.minSeparation;
    }
    // ropes: soft boundary. Past `ropeContact` the ropes give (outward speed fades out with depth) and spring
    // the fighter back in; they never let the root past `ropeMax`.
    this.ropeX = this.ropeAxis('x', dt);
    this.ropeZ = this.ropeAxis('z', dt);

    // face the opponent
    const targetYaw = Math.atan2(oppX - this.x, oppZ - this.z);
    const ky = 1 - Math.exp(-c.turnRate * dt);
    this.yaw = wrapAngle(this.yaw + wrapAngle(targetYaw - this.yaw) * ky);

    // local speeds for animation (own facing)
    const ws = c.walkSpeed || 1;
    const ffx = Math.sin(this.yaw);
    const ffz = Math.cos(this.yaw);
    this.localForward = (this.vx * ffx + this.vz * ffz) / ws;
    this.localStrafe = (this.vx * -ffz + this.vz * ffx) / ws;
  }

  private ropeAxis(axis: 'x' | 'z', dt: number): number {
    const c = this.config;
    const p = axis === 'x' ? this.x : this.z;
    const depth = Math.abs(p) - c.ropeContact;
    if (depth <= 0) return 0;
    const side = Math.sign(p);
    const span = c.ropeMax - c.ropeContact;
    let v = axis === 'x' ? this.vx : this.vz;
    // outward velocity is absorbed by the stretching rope; the rope pushes back
    if (v * side > 0) v *= Math.max(0, 1 - depth / span);
    v -= side * c.ropeSpring * depth * dt;
    let np = clamp(p, -c.ropeMax, c.ropeMax);
    if (Math.abs(np) >= c.ropeMax && v * side > 0) v = 0;
    np = clamp(np, -c.ropeMax, c.ropeMax);
    if (axis === 'x') {
      this.x = np;
      this.vx = v;
    } else {
      this.z = np;
      this.vz = v;
    }
    return side * Math.min(span, Math.abs(np) - c.ropeContact);
  }

  private enter(mode: MovementMode): void {
    this.mode = mode;
    this.modeTime = 0;
  }
}
