/**
 * M7 refinement: knockdown recovery (pure logic, deterministic, tested).
 *
 * A knocked-down boxer must beat the referee's count by completing a timing challenge: a marker sweeps back and
 * forth across a bar; pressing the recovery button while the marker is inside the green zone scores a "lift".
 * The challenge is built from the boxer's real condition at the moment of the knockdown:
 *   - energy (stamina) sets the zone width, marker speed and number of lifts needed,
 *   - each previous knockdown shrinks the zone a little,
 *   - the rise itself takes longer when exhausted.
 * A press outside the zone (or a press during the lockout) is a miss: it locks input for a moment, so mashing
 * is always slower than timing. The player and the AI use the very same challenge; the AI's presses carry a
 * difficulty-dependent timing error.
 */
import { mulberry32 } from './boxingAI.ts';
import type { AIDifficulty } from './boxingAI.ts';

export type EnergyTier = 'high' | 'medium' | 'low' | 'critical';

export type RecoveryParams = {
  tier: EnergyTier;
  /** Zone width as a fraction of the bar (0..1). */
  zone: number;
  /** Marker speed in bar widths per second (ping-pong). */
  speed: number;
  /** Successful lifts needed. */
  required: number;
  /** Seconds on the canvas before the first attempt is possible (the fall plays out). */
  minDown: number;
  /** Input lockout after a miss (s). */
  lockout: number;
  /** Seconds the get-up animation takes once successful. */
  riseDuration: number;
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));

export const tierOf = (stamina: number): EnergyTier => (stamina >= 60 ? 'high' : stamina >= 30 ? 'medium' : stamina >= 12 ? 'low' : 'critical');

/** Challenge parameters from the boxer's condition at the knockdown. */
export const recoveryParams = (stamina: number, knockdowns: number): RecoveryParams => {
  const e = Math.min(1, Math.max(0, stamina / 100));
  const kdPenalty = Math.max(0, knockdowns - 1);
  const tier = tierOf(stamina);
  const zone = lerp(0.07, 0.3, e) * Math.pow(0.88, kdPenalty);
  const speed = lerp(1.7, 0.85, e) * (1 + 0.06 * kdPenalty);
  const required = tier === 'high' ? 1 : tier === 'critical' ? 3 : 2;
  return {
    tier,
    zone: +zone.toFixed(4),
    speed: +speed.toFixed(4),
    required,
    minDown: lerp(2.2, 1.2, e) + 0.3 * kdPenalty,
    lockout: lerp(0.9, 0.55, e),
    riseDuration: lerp(2.6, 1.3, e),
  };
};

export type PressResult = 'ignored' | 'locked' | 'miss' | 'lift' | 'success';

export class RecoveryChallenge {
  readonly params: RecoveryParams;
  /** Marker position 0..1. */
  marker = 0;
  private dir = 1;
  /** Green zone start (0..1 - zone). */
  zoneStart: number;
  lifts = 0;
  misses = 0;
  elapsed = 0;
  private lockLeft = 0;
  done = false;
  private readonly rng: () => number;

  constructor(stamina: number, knockdowns: number, seed = 1) {
    this.params = recoveryParams(stamina, knockdowns);
    this.rng = mulberry32(seed);
    this.zoneStart = this.newZone();
    this.marker = this.rng() * 0.2;
  }

  private newZone(): number {
    // keep the zone away from the bar ends (no "rest on the wall" trick)
    const free = 1 - this.params.zone - 0.16;
    return 0.08 + this.rng() * Math.max(0, free);
  }

  get zoneEnd(): number {
    return this.zoneStart + this.params.zone;
  }

  get inZone(): boolean {
    return this.marker >= this.zoneStart && this.marker <= this.zoneEnd;
  }

  /** Accepting presses (after the fall, not locked out, not finished). */
  get ready(): boolean {
    return !this.done && this.elapsed >= this.params.minDown && this.lockLeft <= 0;
  }

  get locked(): boolean {
    return this.lockLeft > 0;
  }

  update(dt: number): void {
    if (this.done || dt <= 0) return;
    this.elapsed += dt;
    this.lockLeft = Math.max(0, this.lockLeft - dt);
    let m = this.marker + this.dir * this.params.speed * dt;
    while (m > 1 || m < 0) {
      if (m > 1) {
        m = 2 - m;
        this.dir = -1;
      } else {
        m = -m;
        this.dir = 1;
      }
    }
    this.marker = m;
  }

  press(): PressResult {
    if (this.done || this.elapsed < this.params.minDown) return 'ignored';
    if (this.lockLeft > 0) {
      // pressing during the lockout extends it: mashing never helps
      this.lockLeft = Math.min(this.params.lockout * 1.5, this.lockLeft + 0.25);
      return 'locked';
    }
    if (!this.inZone) {
      this.misses++;
      this.lockLeft = this.params.lockout;
      return 'miss';
    }
    this.lifts++;
    if (this.lifts >= this.params.required) {
      this.done = true;
      return 'success';
    }
    this.zoneStart = this.newZone();
    this.lockLeft = 0.25;
    return 'lift';
  }
}

/** Timing error (s, standard deviation) and hesitation between attempts, per difficulty. */
export const AI_RECOVERY: Record<AIDifficulty, { sigma: number; hesitation: number }> = {
  easy: { sigma: 0.11, hesitation: 0.45 },
  normal: { sigma: 0.06, hesitation: 0.25 },
  hard: { sigma: 0.035, hesitation: 0.12 },
};

/**
 * AI player for the same challenge: aims to press as the marker crosses the zone centre, with a Gaussian
 * timing error. Lower energy (narrow zone, fast marker) therefore makes the AI fail more, exactly like a human.
 */
export class AIRecoveryPlayer {
  private readonly sigma: number;
  private readonly hesitation: number;
  private readonly rng: () => number;
  private pressIn: number | null = null;
  private wait = 0;
  private wasBefore = true;
  private lastZone = -1;

  constructor(difficulty: AIDifficulty, seed = 7) {
    this.sigma = AI_RECOVERY[difficulty].sigma;
    this.hesitation = AI_RECOVERY[difficulty].hesitation;
    this.rng = mulberry32(seed);
  }

  private gauss(): number {
    const u = Math.max(1e-9, this.rng());
    const v = this.rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Returns true when the AI presses this frame. */
  update(dt: number, c: RecoveryChallenge): boolean {
    if (c.done) return false;
    this.wait = Math.max(0, this.wait - dt);
    if (this.pressIn !== null) {
      this.pressIn -= dt;
      if (this.pressIn <= 0) {
        this.pressIn = null;
        this.wait = this.hesitation;
        return true;
      }
      return false;
    }
    const centre = c.zoneStart + c.params.zone / 2;
    const before = c.marker < centre;
    // a new zone (after a lift) is not a marker crossing: re-arm on the next real crossing
    if (c.zoneStart !== this.lastZone) {
      this.lastZone = c.zoneStart;
      this.wasBefore = before;
      return false;
    }
    if (!c.ready || this.wait > 0) {
      this.wasBefore = before;
      return false;
    }
    // marker crosses the centre this frame: commit to a press with a timing error
    if (before !== this.wasBefore) {
      this.pressIn = Math.max(0, this.gauss() * this.sigma);
    }
    this.wasBefore = before;
    return false;
  }
}

/** AI recovery timing runs at this fixed step (s), so its success rate does not depend on the frame rate. */
export const RECOVERY_SUBSTEP = 1 / 120;

/** Advance the challenge and the AI over one frame in fixed sub-steps; true when the AI presses (the press is not applied). */
export const stepAIRecovery = (ai: AIRecoveryPlayer, c: RecoveryChallenge, dt: number): boolean => {
  const n = Math.max(1, Math.ceil(dt / RECOVERY_SUBSTEP));
  const h = dt / n;
  for (let i = 0; i < n; i += 1) {
    c.update(h);
    if (ai.update(h, c)) return true;
  }
  return false;
};
