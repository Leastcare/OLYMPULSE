/**
 * M7 referee (pure logic). The referee is not a fighter: he is never in the hit-detection pairs, so he can
 * never be punched or damaged. He keeps a position to the side of the fighters' axis (never between them,
 * never closer than `minDistance` to either), walks (no teleports), goes to a downed boxer and counts, and
 * breaks up fighters who stay locked together.
 */
export type RefFighterView = { x: number; z: number; down: boolean; count: number };

export type RefView = {
  red: RefFighterView;
  blue: RefFighterView;
  /** Camera position on the ring plane: the referee prefers the far side of the action. */
  cameraX: number;
  cameraZ: number;
  /** True while the round is live (fighting). */
  live: boolean;
};

export type RefState = 'observe' | 'count' | 'separate' | 'wait';

export type RefOutput = {
  /** Where the referee walks to (ring plane). */
  targetX: number;
  targetZ: number;
  /** Point he faces. */
  faceX: number;
  faceZ: number;
  state: RefState;
  /** Edge events this frame. */
  countCalled: number | null;
  breakCalled: boolean;
};

export const REF_CONFIG = {
  /** Preferred distance from the fighters' midpoint, perpendicular to their axis. */
  sideDistance: 1.9,
  /** Never closer than this to a fighter (plus the walking corrections in the scene). */
  minDistance: 1.05,
  ringLimit: 2.55,
  /** Fighters closer than this for `clinchSeconds` are separated. */
  clinchDistance: 0.6,
  clinchSeconds: 2.6,
  walkSpeed: 1.3,
  /** Distance from a downed boxer while counting. */
  countDistance: 1.05,
  /** Re-plan only when the ideal spot moves this far (no jitter). */
  replan: 0.45,
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Distance from (px, pz) to the segment a-b. */
export const segDistance = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
};

export class RefereeBrain {
  x: number;
  z: number;
  state: RefState = 'wait';
  private goalX: number;
  private goalZ: number;
  private clinch = 0;
  private lastCount = 0;
  private breakCooldown = 0;
  private wasCounting = false;
  /** Counts called during the current knockdown (tests). */
  readonly counts: number[] = [];

  constructor(x = 1.9, z = 1.1) {
    this.x = x;
    this.z = z;
    this.goalX = x;
    this.goalZ = z;
  }

  /**
   * Ideal observing spot: sampled around the fighters' midpoint; only spots inside the ring, clear of both
   * fighters and well off the line between them are valid. Prefers staying put and the far side from the camera.
   */
  private observeSpot(v: RefView): [number, number] {
    const mx = (v.red.x + v.blue.x) / 2;
    const mz = (v.red.z + v.blue.z) / 2;
    const L = REF_CONFIG.ringLimit;
    let best: [number, number] = [this.x, this.z];
    let bestScore = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      for (const r of [1.5, 1.9, 2.3]) {
        const x = mx + Math.cos(a) * r;
        const z = mz + Math.sin(a) * r;
        if (Math.abs(x) > L || Math.abs(z) > L) continue;
        const dr = Math.hypot(x - v.red.x, z - v.red.z);
        const db = Math.hypot(x - v.blue.x, z - v.blue.z);
        if (Math.min(dr, db) < REF_CONFIG.minDistance + 0.15) continue;
        const line = segDistance(x, z, v.red.x, v.red.z, v.blue.x, v.blue.z);
        if (line < 0.9) continue;
        const travel = Math.hypot(x - this.x, z - this.z);
        const fromCam = Math.hypot(x - v.cameraX, z - v.cameraZ);
        const score = fromCam * 0.5 - travel * 0.6 + Math.min(line, 1.6) * 0.8 - Math.abs(r - REF_CONFIG.sideDistance) * 0.5;
        if (score > bestScore) {
          bestScore = score;
          best = [x, z];
        }
      }
    }
    return best;
  }

  /** Push a point out to at least minDistance from both fighters (repeated with the ring clamp). */
  private keepClear(x: number, z: number, v: RefView): [number, number] {
    let nx = x;
    let nz = z;
    for (let it = 0; it < 3; it++) {
      for (const f of [v.red, v.blue]) {
      const dx = nx - f.x;
      const dz = nz - f.z;
      const d = Math.hypot(dx, dz);
      if (d < REF_CONFIG.minDistance) {
        const k = d > 1e-4 ? REF_CONFIG.minDistance / d : 0;
        nx = d > 1e-4 ? f.x + dx * k : f.x + REF_CONFIG.minDistance;
        nz = d > 1e-4 ? f.z + dz * k : f.z;
      }
      }
      // the ring clamp can push back towards a fighter in a corner: slide along the ropes instead
      const cx = clamp(nx, -REF_CONFIG.ringLimit, REF_CONFIG.ringLimit);
      const cz = clamp(nz, -REF_CONFIG.ringLimit, REF_CONFIG.ringLimit);
      if (cx === nx && cz === nz) break;
      nx = cx;
      nz = cz;
    }
    nx = clamp(nx, -REF_CONFIG.ringLimit, REF_CONFIG.ringLimit);
    nz = clamp(nz, -REF_CONFIG.ringLimit, REF_CONFIG.ringLimit);
    // still squeezed (corner): slide round the fighter to the nearest valid spot inside the ring
    const L = REF_CONFIG.ringLimit;
    const tooClose = (x: number, z: number) => [v.red, v.blue].some((f) => Math.hypot(x - f.x, z - f.z) < REF_CONFIG.minDistance - 1e-6);
    if (tooClose(nx, nz)) {
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (const f of [v.red, v.blue]) {
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const x = f.x + Math.cos(a) * (REF_CONFIG.minDistance + 0.02);
          const z = f.z + Math.sin(a) * (REF_CONFIG.minDistance + 0.02);
          if (Math.abs(x) > L || Math.abs(z) > L || tooClose(x, z)) continue;
          const d = Math.hypot(x - nx, z - nz);
          if (d < bestD) {
            bestD = d;
            best = [x, z];
          }
        }
      }
      if (best) [nx, nz] = best;
    }
    return [nx, nz];
  }

  update(dt: number, v: RefView): RefOutput {
    this.breakCooldown = Math.max(0, this.breakCooldown - dt);
    let countCalled: number | null = null;
    let breakCalled = false;
    const downed = v.red.down ? v.red : v.blue.down ? v.blue : null;
    const standing = downed === v.red ? v.blue : v.red;
    let faceX = (v.red.x + v.blue.x) / 2;
    let faceZ = (v.red.z + v.blue.z) / 2;
    this.wasCounting = this.state === 'count';
    if (downed) {
      this.state = 'count';
      // stand beside the downed boxer (perpendicular to the fighters' axis, ring-centre side): shields him
      // from the opponent's approach line without standing on top of the opponent
      const dx = standing.x - downed.x;
      const dz = standing.z - downed.z;
      const d = Math.hypot(dx, dz) || 1;
      let px = -dz / d;
      let pz = dx / d;
      if (px * -downed.x + pz * -downed.z < 0) {
        px = -px;
        pz = -pz;
      }
      const k = REF_CONFIG.countDistance;
      this.goalX = clamp(downed.x + px * k + (dx / d) * 0.25, -REF_CONFIG.ringLimit, REF_CONFIG.ringLimit);
      this.goalZ = clamp(downed.z + pz * k + (dz / d) * 0.25, -REF_CONFIG.ringLimit, REF_CONFIG.ringLimit);
      faceX = downed.x;
      faceZ = downed.z;
      if (downed.count > this.lastCount) {
        this.lastCount = downed.count;
        countCalled = downed.count;
        this.counts.push(downed.count);
      }
    } else {
      if (this.lastCount > 0) this.counts.length = 0;
      this.lastCount = 0;
      const sep = Math.hypot(v.red.x - v.blue.x, v.red.z - v.blue.z);
      this.clinch = v.live && sep < REF_CONFIG.clinchDistance ? this.clinch + dt : 0;
      if (this.clinch >= REF_CONFIG.clinchSeconds && this.breakCooldown <= 0) {
        breakCalled = true;
        this.clinch = 0;
        this.breakCooldown = 3;
        this.state = 'separate';
      } else if (this.state === 'separate' && this.breakCooldown < 2.2) {
        this.state = v.live ? 'observe' : 'wait';
      } else if (this.state !== 'separate') {
        this.state = v.live ? 'observe' : 'wait';
      }
      const [ix, iz] = this.observeSpot(v);
      if (Math.hypot(ix - this.goalX, iz - this.goalZ) > REF_CONFIG.replan || this.wasCounting) {
        this.goalX = ix;
        this.goalZ = iz;
      }
    }
    // walk towards the goal (bounded speed), staying clear of both fighters
    const gx = this.goalX - this.x;
    const gz = this.goalZ - this.z;
    const gd = Math.hypot(gx, gz);
    if (gd > 0.02) {
      const step = Math.min(gd, REF_CONFIG.walkSpeed * dt);
      this.x += (gx / gd) * step;
      this.z += (gz / gd) * step;
    }
    const [cx, cz] = this.keepClear(this.x, this.z, v);
    this.x = cx;
    this.z = cz;
    return { targetX: this.goalX, targetZ: this.goalZ, faceX, faceZ, state: this.state, countCalled, breakCalled };
  }

  /** Distance to the goal (walking or standing). */
  get moving(): boolean {
    return Math.hypot(this.goalX - this.x, this.goalZ - this.z) > 0.05;
  }
}

/**
 * Neutral corner for the standing boxer during a count: the one farther from the downed boxer.
 */
export const neutralCornerFor = (downX: number, downZ: number): [number, number] => {
  const a: [number, number] = [2.4, -2.4];
  const b: [number, number] = [-2.4, 2.4];
  return Math.hypot(a[0] - downX, a[1] - downZ) >= Math.hypot(b[0] - downX, b[1] - downZ) ? a : b;
};
