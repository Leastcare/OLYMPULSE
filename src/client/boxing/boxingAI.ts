/**
 * Boxing AI (M5, rebuilt in M7). Pure logic: reads only what a player could see (positions, distance, both
 * conditions, the opponent's *visible* attack phase and movement) and writes a BoxerInput, the same
 * interface the player uses. It never reads future player input, never deals damage itself and has no
 * hidden multipliers: every punch goes through the shared attack, collision, damage and stamina rules.
 *
 * M7 behaviour: an explicit state machine with dwell times (no jitter). The boxer holds a working distance
 * just outside the opponent's reach, circles and steps laterally, steps in to throw a 1-3 punch combination
 * (the punch lunge carries it into range), then steps out again. It retreats under pressure, escapes ropes
 * and corners, and waits while the opponent is down. Difficulty changes reactions, judgement and mistakes,
 * never damage, reach or collision.
 */
import type { PunchType } from './boxerAttack.ts';
import type { BoxerInput } from './boxerMovement.ts';

export type AIDifficulty = 'easy' | 'normal' | 'hard';

export type AIProfile = {
  /** Seconds between tactical decisions. */
  think: number;
  /** Delay before reacting to a visible incoming punch (s). */
  reaction: number;
  /** Chances to guard / dodge / weave when a credible punch is seen. */
  guardChance: number;
  dodgeChance: number;
  weaveChance: number;
  /** Chance per decision (in hold range) to start an attack. */
  attackChance: number;
  /** Minimum pause between combinations (s). */
  attackCooldown: number;
  /** Longest combination. */
  maxCombo: number;
  /** Distance judgement error (m, +-) applied to the working distance. */
  rangeError: number;
  /** Chance per decision to do nothing useful (hesitation). */
  mistakeChance: number;
  /** Chance to counter right after defending. */
  counterChance: number;
};

export const AI_PROFILES: Record<AIDifficulty, AIProfile> = {
  easy: { think: 0.5, reaction: 0.3, guardChance: 0.3, dodgeChance: 0.06, weaveChance: 0.04, attackChance: 0.3, attackCooldown: 1.6, maxCombo: 1, rangeError: 0.18, mistakeChance: 0.25, counterChance: 0.05 },
  normal: { think: 0.32, reaction: 0.18, guardChance: 0.5, dodgeChance: 0.14, weaveChance: 0.08, attackChance: 0.5, attackCooldown: 1.0, maxCombo: 2, rangeError: 0.08, mistakeChance: 0.08, counterChance: 0.25 },
  hard: { think: 0.22, reaction: 0.11, guardChance: 0.62, dodgeChance: 0.2, weaveChance: 0.12, attackChance: 0.65, attackCooldown: 0.7, maxCombo: 3, rangeError: 0.03, mistakeChance: 0.02, counterChance: 0.45 },
};

/** Character style (M7 roster archetypes); neutral = 0 / 1. */
export type AIStyle = {
  /** Added to the working distance (m): positive = outboxer, negative = pressure fighter. */
  rangeBias: number;
  /** Multiplier on attack chance. */
  aggression: number;
  /** Multiplier on circling / lateral movement. */
  footwork: number;
  /** Multiplier on guard chance. */
  guard: number;
};

export const NEUTRAL_STYLE: AIStyle = { rangeBias: 0, aggression: 1, footwork: 1, guard: 1 };

/** Distances (root to root, m). Reach includes the M7 punch lunge (jab 0.16 m, cross 0.2, hook 0.06). */
export const AI_RANGES = {
  /** Jab / cross can connect at or inside this. */
  attackMax: 0.86,
  /** Lead hook only connects close. */
  hookMax: 0.6,
  /** Rear uppercut (close range). */
  uppercutMax: 0.68,
  /** Default working distance: just outside a straight punch. */
  hold: 1.08,
  /** Closer than this without attacking = step back out. */
  tooClose: 0.7,
  /** Start closing in beyond hold + this. */
  approachSlack: 0.3,
  /** Kept for the M5 tests / UI: start closing in beyond this. */
  approach: 1.38,
};

export type AIState =
  | 'approach'
  | 'hold'
  | 'circle'
  | 'step-in'
  | 'attack'
  | 'step-out'
  | 'retreat'
  | 'corner-escape'
  | 'recover'
  | 'guard'
  | 'dodge'
  | 'weave'
  | 'wait-opponent-down'
  | 'down'
  | 'reacting';

export type AIView = {
  separation: number;
  selfStamina: number;
  selfCanAttack: boolean;
  selfDown: boolean;
  selfReacting: boolean;
  oppDown: boolean;
  /** Opponent attack phase as visible on screen (null when not attacking). */
  oppAttackPhase: 'startup' | 'active' | 'recovery' | null;
  ringEdge: boolean;
  /** M7: ring-plane positions (m; ring centre 0,0) and the opponent's closing speed (m/s, + = coming in). */
  selfX?: number;
  selfZ?: number;
  oppX?: number;
  oppZ?: number;
  oppClosing?: number;
  /** M7: own health 0-100 (visible on the HUD). */
  selfHealth?: number;
  /** M7: the opponent is staggered / reacting to a hit (an opening). */
  oppReacting?: boolean;
};

type Rng = () => number;

export const mulberry32 = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Minimum time (s) in a movement state before a non-urgent switch. */
const MIN_DWELL = 0.4;
const RING_EDGE = 2.35;

export class BoxingAI {
  profile: AIProfile;
  difficulty: AIDifficulty;
  style: AIStyle = NEUTRAL_STYLE;
  private readonly rng: Rng;
  private thinkLeft = 0;
  private sinceCombo = 99;
  private guardLeft = 0;
  private seenThreat = -1;
  private defendedAt = -99;
  private clock = 0;
  private strafeDir: -1 | 1 = 1;
  private state: AIState = 'approach';
  private stateTime = 0;
  private combo: PunchType[] = [];
  private comboWait = 0;
  private lastPunch: PunchType | null = null;
  private holdError = 0;
  private pressure = 0;
  private smoothF = 0;
  private smoothS = 0;
  /** Last decision / state label, for stats and tests. */
  intent: string = 'approach';
  /** State transitions so far (jitter checks). */
  transitions = 0;

  constructor(difficulty: AIDifficulty = 'normal', seed = 12345) {
    this.difficulty = difficulty;
    this.profile = AI_PROFILES[difficulty];
    this.rng = mulberry32(seed);
  }

  setDifficulty(d: AIDifficulty): void {
    this.difficulty = d;
    this.profile = AI_PROFILES[d];
  }

  setStyle(style: AIStyle): void {
    this.style = style;
  }

  get currentState(): AIState {
    return this.state;
  }

  private go(s: AIState): void {
    if (s === this.state) return;
    this.state = s;
    this.stateTime = 0;
    this.transitions++;
  }

  private get holdRange(): number {
    return AI_RANGES.hold + this.style.rangeBias + this.holdError;
  }

  private pickPunch(sep: number): PunchType {
    const w: [PunchType, number][] = [
      ['jab', sep <= AI_RANGES.attackMax ? 0.55 : 0],
      ['cross', sep <= AI_RANGES.attackMax - 0.02 ? 0.35 : 0],
      ['hook', sep <= AI_RANGES.hookMax ? 0.4 : 0],
      // M7 refinement: uppercut_v2 rises on the centreline and connects up close (measured 0.55-0.75 m)
      ['uppercut', sep <= AI_RANGES.uppercutMax ? 0.3 : 0],
    ];
    for (const e of w) if (e[0] === this.lastPunch) e[1] *= 0.4;
    const total = w.reduce((s, e) => s + e[1], 0);
    if (total <= 0) return 'jab';
    let r = this.rng() * total;
    for (const [p, wt] of w) {
      r -= wt;
      if (r <= 0) return p;
    }
    return 'jab';
  }

  private planCombo(): void {
    const n = 1 + Math.floor(this.rng() * this.profile.maxCombo);
    // straight punches lead (they reach from the step-in), a hook may finish close in
    const seq: PunchType[] = this.rng() < 0.3 ? ['jab', 'cross', 'uppercut'] : ['jab', 'cross', 'hook'];
    const start = this.rng() < 0.7 ? 0 : 1;
    this.combo = seq.slice(start, start + n);
    if (this.combo.length === 0) this.combo = ['jab'];
  }

  /** Lateral direction (-1/+1 strafe) that leads away from the nearest ropes / corner. */
  private escapeSide(v: AIView): -1 | 1 {
    const sx = v.selfX ?? 0;
    const sz = v.selfZ ?? 0;
    const ox = v.oppX ?? sx - 1;
    const oz = v.oppZ ?? sz;
    let fx = ox - sx;
    let fz = oz - sz;
    const d = Math.hypot(fx, fz) || 1;
    fx /= d;
    fz /= d;
    // boxer's right (see BoxerMovement): (-fz, fx); pick the side that points more towards the ring centre
    const dot = -fz * -sx + fx * -sz;
    return dot >= 0 ? 1 : -1;
  }

  /** Writes this frame's decision into `out` (edge fields are consumed by the scene each frame). */
  update(dt: number, v: AIView, out: BoxerInput): void {
    const p = this.profile;
    this.clock += dt;
    this.stateTime += dt;
    this.sinceCombo += dt;
    this.comboWait = Math.max(0, this.comboWait - dt);
    this.guardLeft = Math.max(0, this.guardLeft - dt);
    this.pressure = Math.max(0, this.pressure - dt * 0.6);
    out.dodge = null;
    out.weave = false;
    out.punch = null;
    out.circle = false;

    if (v.selfDown || v.selfReacting) {
      out.forward = 0;
      out.strafe = 0;
      out.guard = false;
      this.combo = [];
      this.seenThreat = -1;
      this.go(v.selfDown ? 'down' : 'reacting');
      this.intent = this.state;
      if (v.selfReacting) this.pressure += dt * 2;
      return;
    }
    if (v.oppDown) {
      // never attack a downed opponent: back off to a neutral distance and wait
      this.combo = [];
      out.forward = v.separation < 1.6 ? -0.7 : 0;
      out.strafe = 0;
      out.guard = false;
      this.go('wait-opponent-down');
      this.intent = this.state;
      return;
    }

    const tired = v.selfStamina < 25;
    const hurt = (v.selfHealth ?? 100) < 30;
    if ((v.oppClosing ?? 0) > 0.35 && v.separation < this.holdRange) this.pressure += dt * 1.5;

    // ---- defence: react (after the reaction delay) to a punch that is visibly coming and could land ----
    const threat = v.oppAttackPhase === 'startup' || v.oppAttackPhase === 'active';
    let defending = false;
    if (threat && v.separation < AI_RANGES.attackMax + 0.12) {
      if (this.seenThreat < 0) this.seenThreat = 0;
      this.seenThreat += dt;
      if (this.seenThreat >= p.reaction && this.seenThreat - dt < p.reaction) {
        const r = this.rng();
        const g = p.guardChance * this.style.guard;
        if (r < p.dodgeChance && v.selfStamina > 15) {
          out.dodge = this.rng() < 0.5 ? 'left' : 'right';
          this.intent = 'dodge';
          defending = true;
        } else if (r < p.dodgeChance + p.weaveChance && v.selfStamina > 15) {
          out.weave = true;
          this.intent = 'weave';
          defending = true;
        } else if (r < p.dodgeChance + p.weaveChance + g) {
          this.guardLeft = 0.55;
          this.intent = 'guard';
          defending = true;
        }
        if (defending) {
          this.defendedAt = this.clock;
          this.pressure += 0.3;
        }
      }
    } else {
      this.seenThreat = -1;
    }
    out.guard = this.guardLeft > 0 || (tired && v.separation < this.holdRange);

    // ---- combination in progress: throw the next punch as soon as the previous one has finished ----
    if (this.state === 'attack' || this.state === 'step-in') {
      const next = this.combo[0];
      if (!next) {
        this.go('step-out');
      } else if (v.selfCanAttack && this.comboWait <= 0) {
        const reach = next === 'hook' ? AI_RANGES.hookMax : next === 'uppercut' ? AI_RANGES.uppercutMax : AI_RANGES.attackMax;
        if (v.separation <= reach) {
          this.combo.shift();
          const heavy = !tired && (v.oppReacting === true ? this.rng() < 0.35 : this.rng() < 0.1);
          out.punch = { type: next, heavy };
          out.guard = false;
          this.lastPunch = next;
          this.comboWait = 0.05;
          this.go('attack');
          this.intent = `attack-${next}`;
          if (this.combo.length === 0) this.sinceCombo = 0;
        } else if ((next === 'hook' && v.separation > AI_RANGES.hookMax + 0.03) || (next === 'uppercut' && v.separation > AI_RANGES.uppercutMax + 0.03)) {
          // the hook would miss from here: finish the combination instead of chasing (no face-to-face lock)
          this.combo = [];
          this.sinceCombo = 0;
          this.go('step-out');
        } else if (this.stateTime > 1.2) {
          this.combo = [];
          this.go('step-out');
        }
      }
    }

    // ---- tactical decisions on a think tick ----
    this.thinkLeft -= dt;
    if (this.thinkLeft <= 0) {
      this.thinkLeft = p.think * (0.8 + this.rng() * 0.4);
      this.decide(v, tired, hurt);
    }

    // ---- continuous movement for the current state (smoothed so outputs never flicker) ----
    let f = 0;
    let s = 0;
    const hold = this.holdRange;
    switch (this.state) {
      case 'approach':
        f = tired ? 0.6 : 1;
        s = this.strafeDir * 0.15;
        break;
      case 'hold':
        f = Math.max(-1, Math.min(1, (v.separation - hold) * 3));
        break;
      case 'circle':
        f = Math.max(-0.6, Math.min(0.6, (v.separation - hold) * 3));
        s = this.strafeDir * 0.85 * this.style.footwork;
        out.circle = true;
        break;
      case 'step-in':
      case 'attack':
        f = v.separation > AI_RANGES.attackMax - 0.04 ? 1 : v.separation < AI_RANGES.tooClose - 0.02 ? -0.4 : 0;
        break;
      case 'step-out':
        f = -1;
        s = this.strafeDir * 0.45 * this.style.footwork;
        break;
      case 'retreat':
        f = -1;
        s = this.strafeDir * 0.6;
        break;
      case 'corner-escape':
        f = -0.2;
        s = this.escapeSide(v);
        break;
      case 'recover':
        f = Math.max(-1, Math.min(0.5, (v.separation - (hold + 0.35)) * 3));
        s = this.strafeDir * 0.4;
        out.circle = true;
        break;
      default:
        break;
    }
    const k = 1 - Math.exp(-12 * dt);
    this.smoothF += (f - this.smoothF) * k;
    this.smoothS += (s - this.smoothS) * k;
    out.forward = Math.abs(this.smoothF) < 0.03 ? 0 : this.smoothF;
    out.strafe = Math.abs(this.smoothS) < 0.03 ? 0 : this.smoothS;
    if (!out.punch && !defending) this.intent = this.state;
  }

  private decide(v: AIView, tired: boolean, hurt: boolean): void {
    const p = this.profile;
    const hold = this.holdRange;
    const busy = this.state === 'step-in' || this.state === 'attack';
    const dwellOk = this.stateTime >= MIN_DWELL;
    const nearEdge = v.ringEdge || Math.max(Math.abs(v.selfX ?? 0), Math.abs(v.selfZ ?? 0)) > RING_EDGE;
    const inCorner = Math.abs(v.selfX ?? 0) > RING_EDGE - 0.2 && Math.abs(v.selfZ ?? 0) > RING_EDGE - 0.2;

    // occasional re-judging of distance (easy misjudges more)
    if (this.rng() < 0.15) this.holdError = (this.rng() * 2 - 1) * p.rangeError;

    // urgent: trapped on the ropes / in a corner
    if ((inCorner || (nearEdge && v.separation < hold + 0.2)) && !busy) {
      if (this.state !== 'corner-escape') this.strafeDir = this.escapeSide(v);
      this.go('corner-escape');
      return;
    }
    if (this.state === 'corner-escape' && !nearEdge && this.stateTime > 0.5) this.go('hold');
    if (this.state === 'corner-escape') {
      // M7 refinement: punch your way off the ropes. Without this, a pressured out-boxer stayed trapped and
      // never threw (measured: 2-11 punches vs 22-26 in 60 s, Liam vs Marcus AI-vs-AI)
      const escapeOk = v.selfCanAttack && this.sinceCombo >= p.attackCooldown && v.selfStamina >= 10 && v.separation <= AI_RANGES.attackMax;
      if (escapeOk && this.rng() < p.attackChance * this.style.aggression * 0.8) {
        this.combo = v.separation <= AI_RANGES.hookMax && p.maxCombo > 1 ? ['jab', 'hook'] : ['jab'];
        this.go('step-in');
      }
      return;
    }

    if (busy) return;
    if (this.state === 'step-out') {
      if (v.separation >= hold - 0.05 || this.stateTime > 1.1) this.go(this.rng() < 0.5 * this.style.footwork ? 'circle' : 'hold');
      return;
    }

    // under pressure or hurt: give ground
    if ((this.pressure > 1.1 || hurt) && v.separation < hold && this.state !== 'retreat') {
      // M7 refinement: sometimes fire back instead of giving ground, so pressure does not become a
      // hit -> retreat -> ropes -> hit spiral
      const fightBack = v.selfCanAttack && this.sinceCombo >= p.attackCooldown && v.selfStamina >= 10 && v.separation <= AI_RANGES.attackMax;
      if (fightBack && this.rng() < 0.3 * this.style.aggression) {
        this.pressure *= 0.5;
        this.combo = p.maxCombo > 1 ? ['jab', 'cross'] : ['jab'];
        this.go('step-in');
        return;
      }
      this.strafeDir = this.rng() < 0.5 ? -1 : 1;
      this.go('retreat');
      return;
    }
    if (this.state === 'retreat') {
      if (this.stateTime > 0.9 || v.separation > hold + 0.25) this.go(tired ? 'recover' : 'circle');
      return;
    }
    if (tired) {
      if (this.state !== 'recover') this.go('recover');
      if (v.selfStamina < 45 || !dwellOk) return;
    } else if (this.state === 'recover' && v.selfStamina > 45) {
      this.go('hold');
    }

    // counter right after a successful defence
    const canStart = v.selfCanAttack && this.sinceCombo >= p.attackCooldown && v.selfStamina >= 10;
    if (canStart && this.clock - this.defendedAt < 0.5 && v.separation <= AI_RANGES.attackMax + 0.1 && this.rng() < p.counterChance) {
      this.combo = ['cross'];
      if (p.maxCombo > 1 && v.separation <= AI_RANGES.hookMax + 0.05) this.combo.push('hook');
      this.go('step-in');
      return;
    }

    if (v.separation > hold + AI_RANGES.approachSlack) {
      this.go('approach');
      return;
    }
    if (this.state === 'approach' && v.separation <= hold + 0.1) this.go('hold');

    // too close without a plan: punch out (if able) or step back
    if (v.separation < AI_RANGES.tooClose && canStart && this.rng() < 0.5) {
      this.combo = [this.pickPunch(v.separation)];
      this.go('step-in');
      return;
    }
    if (v.separation < AI_RANGES.tooClose && dwellOk) {
      this.strafeDir = this.rng() < 0.5 ? -1 : 1;
      this.go('step-out');
      return;
    }

    if (this.rng() < p.mistakeChance) return; // hesitation
    const opening = v.oppReacting === true ? 1.6 : 1;
    if (canStart && this.rng() < p.attackChance * this.style.aggression * opening * (tired ? 0.3 : 1)) {
      this.planCombo();
      this.go('step-in');
      return;
    }
    if (!dwellOk) return;
    // footwork: alternate holding and circling, change direction now and then
    if (this.state === 'hold' && this.rng() < 0.4 * this.style.footwork) {
      if (this.rng() < 0.5) this.strafeDir = this.strafeDir === 1 ? -1 : 1;
      this.go('circle');
    } else if (this.state === 'circle' && this.stateTime > 0.8 && this.rng() < 0.35) {
      this.go('hold');
    } else if (this.state !== 'hold' && this.state !== 'circle') {
      this.go('hold');
    }
  }
}
