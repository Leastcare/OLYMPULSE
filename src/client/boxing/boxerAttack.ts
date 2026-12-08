/**
 * Boxer attack state machine (M3). Pure logic, no three.js, no damage.
 * Phases: ready -> startup -> active -> recovery -> ready. Timing is in clip frames (30 fps) taken from the
 * M0 glove paths (boxer-glove-paths.json: strikeFrame / activeFrames), so the active window matches the
 * visible glove extension. The animation plays the same clip from `startFrame` at `speed`.
 */

export type PunchType = 'jab' | 'cross' | 'hook' | 'uppercut';
export type AttackPhase = 'ready' | 'startup' | 'active' | 'recovery';
export type Hand = 'left' | 'right';

export type PunchSpec = {
  clip: string;
  hand: Hand;
  /** First clip frame played (skips the source's idle lead-in for hook/uppercut). */
  startFrame: number;
  activeStartFrame: number;
  strikeFrame: number;
  activeEndFrame: number;
  /** Clip frame at which the attack hands back to movement animation (cross-fade). */
  endFrame: number;
  /** Walking speed scale while attacking. */
  moveScale: number;
  staminaCost: number;
  /**
   * M7 weight transfer: the boxer steps into the punch by `lunge` m, finished `lungeTime` s after the start
   * (before the strike frame), so straight punches land from a real boxing distance instead of face to face.
   */
  lunge: number;
  lungeTime: number;
};

export type HeavySpec = {
  holdMs: number;
  /** Clip playback speed for heavy variants (slower = more weight). */
  speed: number;
  /** Extra recovery after the clip hands back (s). */
  extraRecovery: number;
  staminaScale: number;
};

export const CLIP_FPS = 30;

export const PUNCHES: Record<PunchType, PunchSpec> = {
  // glove paths: jab strike 5, active 4-11; cross strike 7, active 5-13; hook strike 15, active 12-15;
  // uppercut strike 16, active 13-18
  jab: { clip: 'jab', hand: 'left', startFrame: 0, activeStartFrame: 4, strikeFrame: 5, activeEndFrame: 9, endFrame: 20, moveScale: 0.35, staminaCost: 4, lunge: 0.16, lungeTime: 0.12 },
  cross: { clip: 'cross', hand: 'right', startFrame: 0, activeStartFrame: 5, strikeFrame: 7, activeEndFrame: 11, endFrame: 25, moveScale: 0.2, staminaCost: 7, lunge: 0.2, lungeTime: 0.17 },
  // M7 refinement: hook_v2 = the same KinemIQ lead hook with the shoulders rotating through the target (offline
  // twist): its arc crosses the centreline 0.48-0.55 m forward at body height (was 0.45 m and off-line).
  hook: { clip: 'hook_v2', hand: 'left', startFrame: 5, activeStartFrame: 12, strikeFrame: 15, activeEndFrame: 16, endFrame: 30, moveScale: 0.15, staminaCost: 9, lunge: 0.06, lungeTime: 0.2 },
  // M7 refinement: uppercut_v2 = the same KinemIQ right uppercut with the hips/shoulder rotation into the punch
  // (offline twist, boxer-anims-m7b.glb). Measured glove path: rises through 1.19 m (f14) to 1.63 m (f18) on the
  // centreline 0.41-0.54 m forward; active while rising and at the top (f13-f21).
  uppercut: { clip: 'uppercut_v2', hand: 'right', startFrame: 5, activeStartFrame: 13, strikeFrame: 17, activeEndFrame: 21, endFrame: 34, moveScale: 0.15, staminaCost: 10, lunge: 0.08, lungeTime: 0.2 },
};

/** M7: closest root distance a lunge steps to (no stepping in when already close). */
export const LUNGE_STOP_M = 0.66;

/** Lunge distance for a punch thrown from `separation` m. */
export const lungeFor = (spec: PunchSpec, separation: number): number => Math.min(spec.lunge, Math.max(0, separation - LUNGE_STOP_M));

export const HEAVY: HeavySpec = { holdMs: 350, speed: 0.8, extraRecovery: 0.25, staminaScale: 1.8 };

export type PunchRequest = { type: PunchType; heavy: boolean };

export class BoxerAttack {
  phase: AttackPhase = 'ready';
  punch: PunchType | null = null;
  heavy = false;
  /** Scene time (s) the current attack started; -1 when ready. */
  startedAt = -1;
  /** Seconds since the attack started. */
  elapsed = 0;
  /** Set when M4 registers a hit, so one attack can land at most once. */
  hitConsumed = false;
  /** Number of attacks completed (handy for tests and stats). */
  completed = 0;

  get spec(): PunchSpec | null {
    return this.punch ? PUNCHES[this.punch] : null;
  }

  /** M5 fatigue: punch playback/timing scale set when the punch starts (1 = fresh, lower = tired). */
  fatigue = 1;

  get speed(): number {
    return (this.heavy ? HEAVY.speed : 1) * this.fatigue;
  }

  /** Current clip time (s) of the punch animation. */
  get clipTime(): number {
    const s = this.spec;
    return s ? s.startFrame / CLIP_FPS + this.elapsed * this.speed : 0;
  }

  get clipFrame(): number {
    return this.clipTime * CLIP_FPS;
  }

  get isAttacking(): boolean {
    return this.phase !== 'ready';
  }

  /** True while the active window is open and no hit has been registered yet. */
  get canHit(): boolean {
    return this.phase === 'active' && !this.hitConsumed;
  }

  /** Active window in scene time (s), or null when ready. */
  get activeWindow(): { start: number; end: number } | null {
    const s = this.spec;
    if (!s) return null;
    return {
      start: this.startedAt + (s.activeStartFrame - s.startFrame) / CLIP_FPS / this.speed,
      end: this.startedAt + (s.activeEndFrame - s.startFrame) / CLIP_FPS / this.speed,
    };
  }

  get staminaCost(): number {
    const s = this.spec;
    return s ? s.staminaCost * (this.heavy ? HEAVY.staminaScale : 1) : 0;
  }

  /** Total attack duration (s), including heavy extra recovery. */
  get duration(): number {
    const s = this.spec;
    if (!s) return 0;
    return (s.endFrame - s.startFrame) / CLIP_FPS / this.speed + (this.heavy ? HEAVY.extraRecovery : 0);
  }

  /** Start a punch if ready; inputs during an attack are ignored (no buffering). */
  request(req: PunchRequest, now: number): boolean {
    if (this.phase !== 'ready') return false;
    this.punch = req.type;
    this.heavy = req.heavy;
    this.startedAt = now;
    this.elapsed = 0;
    this.hitConsumed = false;
    this.phase = 'startup';
    return true;
  }

  consumeHit(): void {
    this.hitConsumed = true;
  }

  /** Abort (M4 hit stun, knockdown). */
  cancel(): void {
    if (this.phase === 'ready') return;
    this.reset();
  }

  update(dt: number): void {
    const s = this.spec;
    if (!s || this.phase === 'ready') return;
    this.elapsed += dt;
    const f = this.clipFrame;
    if (this.elapsed >= this.duration) {
      this.completed++;
      this.reset();
    } else if (f >= s.activeEndFrame) this.phase = 'recovery';
    else if (f >= s.activeStartFrame) this.phase = 'active';
    else this.phase = 'startup';
  }

  private reset(): void {
    this.phase = 'ready';
    this.punch = null;
    this.heavy = false;
    this.startedAt = -1;
    this.elapsed = 0;
  }
}
