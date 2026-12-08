/**
 * Boxing combat (M4). Pure logic, no three.js: contact geometry (swept glove sphere vs head sphere / body
 * capsule), damage, guard, condition (health, stamina, head/body damage), reactions and knockdown.
 * Positions are plain [x, y, z] world tuples supplied by the scene from the live skeletons.
 */
import type { PunchType } from './boxerAttack.ts';

export type Vec3 = [number, number, number];
export type HitZone = 'head' | 'body';
export type ReactionState = 'none' | 'block' | 'hit' | 'stagger' | 'down';

export type CombatConfig = {
  gloveRadius: number;
  headRadius: number;
  bodyRadius: number;
  /** Punch power before multipliers. */
  power: Record<PunchType, number>;
  heavyPowerScale: number;
  zoneMultiplier: Record<HitZone, number>;
  /** Damage kept when the defender is guarding and facing the punch (per zone; hook/uppercut get around a high guard). */
  guardKeep: Record<HitZone, Record<PunchType, number>>;
  /** Glancing contact (glove only grazes the zone) keeps this much; clean contact keeps 1. */
  glancingQuality: number;
  /** Body hits drain stamina by damage x this. */
  bodyStaminaDrain: number;
  staminaRegenPerS: number;
  staminaRegenActivePerS: number;
  staminaWalkPerS: number;
  staminaGuardPerS: number;
  staminaDodge: number;
  staminaWeave: number;
  fatigueThreshold: number;
  fatigueMinScale: number;
  exhaustedBelow: number;
  minPunchStamina: number;
  minDefenceStamina: number;
  /** Reaction lengths (s). */
  blockStun: number;
  hitStun: number;
  staggerStun: number;
  /** A single hit at or above this damage staggers. */
  staggerDamage: number;
  /** M7: base time (s) a knocked-down boxer needs to rise; grows with knockdowns and head damage. */
  downDuration: number;
  downPerKnockdown: number;
  downPerHeadDamage: number;
  /** Referee count interval (s per count); still down at 10 = counted out (KO). */
  countInterval: number;
  /** Health restored on getting up. */
  getUpHealth: number;
  maxKnockdowns: number;
  /** Knockback impulse (m/s) on a clean hit. */
  knockback: number;
};

export const DEFAULT_COMBAT: CombatConfig = {
  gloveRadius: 0.06,
  headRadius: 0.11,
  bodyRadius: 0.14,
  power: { jab: 4, cross: 7, hook: 8, uppercut: 9 },
  heavyPowerScale: 1.6,
  zoneMultiplier: { head: 1.25, body: 0.85 },
  guardKeep: {
    head: { jab: 0.15, cross: 0.2, hook: 0.35, uppercut: 0.45 },
    body: { jab: 0.6, cross: 0.6, hook: 0.7, uppercut: 0.6 },
  },
  glancingQuality: 0.5,
  bodyStaminaDrain: 1.5,
  staminaRegenPerS: 9,
  staminaRegenActivePerS: 3,
  staminaWalkPerS: 2.5,
  staminaGuardPerS: 2,
  staminaDodge: 7,
  staminaWeave: 6,
  /** Below this stamina, walking and punch speed scale down linearly to fatigueMinScale at 0. */
  fatigueThreshold: 35,
  fatigueMinScale: 0.7,
  /** Below this, the boxer counts as exhausted (idle plays the exhausted clip; AI defends). */
  exhaustedBelow: 15,
  /** Minimum stamina needed to start a punch / a dodge or weave (no unlimited spam). */
  minPunchStamina: 3,
  minDefenceStamina: 6,
  blockStun: 0.2,
  hitStun: 0.45,
  staggerStun: 0.9,
  staggerDamage: 10,
  downDuration: 3.2,
  downPerKnockdown: 2.4,
  downPerHeadDamage: 1 / 45,
  countInterval: 1,
  getUpHealth: 35,
  maxKnockdowns: 3,
  knockback: 0.9,
};

export type DefenderVolumes = {
  head: Vec3;
  bodyA: Vec3;
  bodyB: Vec3;
};

export type Contact = {
  zone: HitZone;
  /** Closest distance between glove path and zone (centre/axis), m. */
  distance: number;
  /** 0 = just touching, 1 = glove centre at the zone centre/axis. */
  depth: number;
  point: Vec3;
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Closest points between segments p0-p1 and q0-q1; returns [s, t]. */
export const closestSegmentParams = (p0: Vec3, p1: Vec3, q0: Vec3, q1: Vec3): [number, number] => {
  const d1 = sub(p1, p0);
  const d2 = sub(q1, q0);
  const r = sub(p0, q0);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  if (a < 1e-12 && e < 1e-12) return [0, 0];
  if (a < 1e-12) return [0, clamp01(f / e)];
  const c = dot(d1, r);
  if (e < 1e-12) return [clamp01(-c / a), 0];
  const b = dot(d1, d2);
  const denom = a * e - b * b;
  let s = denom > 1e-12 ? clamp01((b * f - c * e) / denom) : 0;
  let t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = clamp01(-c / a);
  } else if (t > 1) {
    t = 1;
    s = clamp01((b - c) / a);
  }
  return [s, t];
};

/**
 * Swept contact of the glove moving prev -> cur (sphere of gloveRadius) against head sphere and body capsule.
 * Returns the single deepest contact (one zone only) or null.
 */
/**
 * M7 refinement: true when the glove is travelling towards the zone it touched (not pulling back out of it).
 * Measured against the zone itself (head centre, or the nearest point on the body axis), so a rising uppercut
 * or a sweeping hook qualifies exactly like a straight punch; a retracting glove never does.
 */
export const approachesZone = (prev: Vec3, cur: Vec3, v: DefenderVolumes, zone: HitZone): boolean => {
  const vel = sub(cur, prev);
  if (Math.hypot(...vel) < 1e-5) return false;
  let target: Vec3 = v.head;
  if (zone === 'body') {
    const axis = sub(v.bodyB, v.bodyA);
    const l2 = axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2] || 1;
    const rel = sub(prev, v.bodyA);
    const t = Math.min(1, Math.max(0, (rel[0] * axis[0] + rel[1] * axis[1] + rel[2] * axis[2]) / l2));
    target = [v.bodyA[0] + axis[0] * t, v.bodyA[1] + axis[1] * t, v.bodyA[2] + axis[2] * t];
  }
  const to = sub(target, prev);
  return vel[0] * to[0] + vel[1] * to[1] + vel[2] * to[2] > 0;
};

export const findContact = (prev: Vec3, cur: Vec3, v: DefenderVolumes, c: CombatConfig = DEFAULT_COMBAT): Contact | null => {
  let best: Contact | null = null;
  // head: segment vs point
  {
    const [s] = closestSegmentParams(prev, cur, v.head, v.head);
    const g = lerp3(prev, cur, s);
    const d = Math.hypot(...sub(g, v.head));
    const reach = c.gloveRadius + c.headRadius;
    if (d < reach) best = { zone: 'head', distance: d, depth: 1 - d / reach, point: g };
  }
  // body: segment vs segment
  {
    const [s, t] = closestSegmentParams(prev, cur, v.bodyA, v.bodyB);
    const g = lerp3(prev, cur, s);
    const axis = lerp3(v.bodyA, v.bodyB, t);
    const d = Math.hypot(...sub(g, axis));
    const reach = c.gloveRadius + c.bodyRadius;
    const depth = 1 - d / reach;
    if (d < reach && (!best || depth > best.depth)) best = { zone: 'body', distance: d, depth, point: g };
  }
  return best;
};

/** Contact quality: glancing at the edge, clean once the glove centre is in the inner half. */
export const contactQuality = (depth: number, c: CombatConfig = DEFAULT_COMBAT): number =>
  c.glancingQuality + (1 - c.glancingQuality) * clamp01(depth / 0.5);

export type HitEvent = {
  attacker: 'red' | 'blue';
  defender: 'red' | 'blue';
  punch: PunchType;
  heavy: boolean;
  zone: HitZone;
  quality: number;
  clean: boolean;
  guarded: boolean;
  damage: number;
  time: number;
  point: Vec3;
  reaction: ReactionState;
};

export type DamageInput = {
  punch: PunchType;
  heavy: boolean;
  zone: HitZone;
  quality: number;
  guarded: boolean;
  /** Attacker character multiplier (1 = baseline). */
  character: number;
  /** Attacker stamina 0..100: tired punches are weaker (60% at 0). */
  attackerStamina: number;
};

/** Damage = PunchPower x ContactQuality x CharacterMultiplier x TargetZoneMultiplier x GuardReduction (x fatigue). */
export const computeDamage = (i: DamageInput, c: CombatConfig = DEFAULT_COMBAT): number => {
  const power = c.power[i.punch] * (i.heavy ? c.heavyPowerScale : 1);
  const guard = i.guarded ? c.guardKeep[i.zone][i.punch] : 1;
  const fatigue = 0.6 + 0.4 * clamp01(i.attackerStamina / 100);
  return power * i.quality * i.character * c.zoneMultiplier[i.zone] * guard * fatigue;
};

/** Per-boxer condition: health, stamina, damage totals, reaction and knockdown state. */
export class BoxerCondition {
  health = 100;
  stamina = 100;
  headDamage = 0;
  bodyDamage = 0;
  reaction: ReactionState = 'none';
  reactionLeft = 0;
  knockdowns = 0;
  /** True once knocked down more than maxKnockdowns allows, or counted out (M6/M7 end the bout). */
  finished = false;
  /** M7: why the boxer cannot continue. */
  finishReason: 'three-knockdowns' | 'count-out' | null = null;
  /** Seconds spent down in the current knockdown (referee count = floor(downElapsed / countInterval)). */
  downElapsed = 0;
  /** This knockdown will not beat the count. */
  private countOut = false;
  /**
   * M7 refinement: manual recovery. When true, a knocked-down boxer only rises after `beginRise` (the recovery
   * challenge succeeded); the referee counts to 10 meanwhile and still being down at 10 is a count-out.
   */
  manualRise = false;
  /** Rising (get-up animation running) and seconds left until standing. */
  rising = false;
  riseLeft = 0;
  riseDuration = 0;
  /** Stamina at the moment of the current knockdown (recovery difficulty). */
  downStamina = 100;
  character = 1;
  /** M7 character traits (roster stats): stamina cost and regeneration multipliers. */
  staminaCostScale = 1;
  staminaRegenScale = 1;
  lastHit: HitEvent | null = null;
  readonly config: CombatConfig;

  constructor(config: CombatConfig = DEFAULT_COMBAT) {
    this.config = config;
  }

  get isDown(): boolean {
    return this.reaction === 'down';
  }

  /** Can start a punch (not down, not stunned). */
  get canAttack(): boolean {
    return this.reaction === 'none' || this.reaction === 'block';
  }

  get canMove(): boolean {
    return this.reaction === 'none';
  }

  /** Can be hit at all (a downed boxer cannot). */
  get canBeHit(): boolean {
    return this.reaction !== 'down';
  }

  spendStamina(cost: number): void {
    this.stamina = Math.max(0, this.stamina - cost * this.staminaCostScale);
  }

  /** Apply a registered hit; returns the reaction it caused. */
  receive(e: Omit<HitEvent, 'reaction'>): ReactionState {
    const c = this.config;
    this.health = Math.max(0, this.health - e.damage);
    if (e.zone === 'head') this.headDamage += e.damage;
    else {
      this.bodyDamage += e.damage;
      this.stamina = Math.max(0, this.stamina - e.damage * c.bodyStaminaDrain);
    }
    let reaction: ReactionState;
    if (this.health <= 0) {
      reaction = 'down';
      this.knockdowns++;
      this.downElapsed = 0;
      this.downStamina = this.stamina;
      this.rising = false;
      this.riseLeft = 0;
      const rise = this.riseTime();
      this.countOut = !this.manualRise && rise >= 10 * c.countInterval;
      this.reactionLeft = this.manualRise || this.countOut ? 10 * c.countInterval : rise;
      if (this.knockdowns >= c.maxKnockdowns) {
        this.finished = true;
        this.finishReason = 'three-knockdowns';
      }
    } else if (e.guarded) {
      reaction = 'block';
      this.reactionLeft = c.blockStun;
    } else if (e.damage >= c.staggerDamage || (e.heavy && e.clean && e.zone === 'head')) {
      reaction = 'stagger';
      this.reactionLeft = c.staggerStun;
    } else {
      reaction = 'hit';
      this.reactionLeft = c.hitStun;
    }
    this.reaction = reaction;
    this.lastHit = { ...e, reaction };
    return reaction;
  }

  /** M7: seconds this boxer needs to rise from the current knockdown (deterministic, visible state only). */
  riseTime(): number {
    const c = this.config;
    // M7 refinement: the energy left at the knockdown matters (exhausted boxers take much longer)
    return c.downDuration + (this.knockdowns - 1) * c.downPerKnockdown + this.headDamage * c.downPerHeadDamage + (1 - Math.min(100, this.downStamina) / 100) * 2.5;
  }

  /** Manual recovery succeeded: start getting up (`duration` s of get-up animation). */
  beginRise(duration: number): boolean {
    if (this.reaction !== 'down' || this.finished || this.rising) return false;
    this.rising = true;
    this.riseLeft = duration;
    this.riseDuration = duration;
    return true;
  }

  /** Referee count 0..10 for the current knockdown. */
  get count(): number {
    return this.reaction === 'down' ? Math.min(10, Math.floor(this.downElapsed / this.config.countInterval)) : 0;
  }

  update(dt: number): void {
    const c = this.config;
    if (this.reaction !== 'none') {
      this.reactionLeft -= dt;
      if (this.reaction === 'down') this.downElapsed += dt;
      if (this.reaction === 'down' && this.manualRise && !this.finished) {
        if (this.rising) this.riseLeft -= dt;
        if (this.rising && this.riseLeft <= 0) {
          // standing before the count reached 10
          this.health = Math.max(this.health, c.getUpHealth);
          this.reaction = 'none';
          this.reactionLeft = 0;
          this.rising = false;
          return;
        }
        if (this.downElapsed >= 10 * c.countInterval) {
          this.finished = true;
          this.finishReason = 'count-out';
          this.reactionLeft = 0;
        }
        return;
      }
      if (this.reactionLeft <= 0) {
        if (this.reaction === 'down') {
          if (this.countOut && !this.finished) {
            this.finished = true;
            this.finishReason = 'count-out';
          }
          if (this.finished) {
            this.reactionLeft = 0; // stays down; the match ends the bout
            return;
          }
          this.health = Math.max(this.health, c.getUpHealth);
        }
        this.reaction = 'none';
        this.reactionLeft = 0;
      }
    }
    }

  /**
   * M5 stamina: drains with walking (by speed), held guard and dodge/weave starts; regenerates faster when
   * resting than while active. Punch costs are charged separately at punch start (M3 values).
   */
  updateStamina(dt: number, s: StaminaActivity): void {
    const c = this.config;
    if (this.reaction === 'down') return;
    let delta = 0;
    delta -= c.staminaWalkPerS * Math.min(1, s.speed / 1.6) * dt;
    if (s.guarding) delta -= c.staminaGuardPerS * dt;
    if (s.startedDodge) delta -= c.staminaDodge;
    if (s.startedWeave) delta -= c.staminaWeave;
    delta *= this.staminaCostScale;
    const resting = s.speed < 0.2 && !s.guarding && !s.attacking;
    delta += (resting ? c.staminaRegenPerS : c.staminaRegenActivePerS) * dt * this.staminaRegenScale;
    this.stamina = Math.min(100, Math.max(0, this.stamina + delta));
  }

  /** 1 when fresh, down to `fatigueMinScale` at 0 stamina (applied to walking speed and punch speed). */
  get fatigueScale(): number {
    const c = this.config;
    const t = Math.min(1, this.stamina / c.fatigueThreshold);
    return c.fatigueMinScale + (1 - c.fatigueMinScale) * t;
  }

  get exhausted(): boolean {
    return this.stamina < this.config.exhaustedBelow;
  }
}

export type StaminaActivity = {
  speed: number;
  guarding: boolean;
  attacking: boolean;
  startedDodge: boolean;
  startedWeave: boolean;
};
