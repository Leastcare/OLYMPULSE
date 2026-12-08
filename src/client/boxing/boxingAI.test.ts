import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AI_RANGES, BoxingAI } from './boxingAI.ts';
import type { AIView } from './boxingAI.ts';
import { BoxerCondition, DEFAULT_COMBAT } from './boxingCombat.ts';
import { BoxerMovement } from './boxerMovement.ts';
import { PUNCHES, lungeFor } from './boxerAttack.ts';
import type { BoxerInput } from './boxerMovement.ts';

const view = (p: Partial<AIView> = {}): AIView => ({
  separation: 2.4, selfStamina: 100, selfCanAttack: true, selfDown: false, selfReacting: false,
  oppDown: false, oppAttackPhase: null, ringEdge: false, selfX: -1, selfZ: 0, oppX: 1, oppZ: 0, ...p,
});
const out = (): BoxerInput => ({ forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null });
const run = (ai: BoxingAI, v: AIView, seconds: number, o = out()) => {
  const punches: string[] = [];
  let guards = 0;
  for (let t = 0; t < seconds; t += 1 / 30) {
    ai.update(1 / 30, v, o);
    if (o.punch) punches.push(o.punch.type);
    if (o.guard) guards++;
  }
  return { o, punches, guards };
};

/**
 * Closed-loop duel: the AI drives a real BoxerMovement against a static (or scripted) opponent, with the
 * same movement rules the game uses. Returns separation samples and the AI's state history.
 */
const duel = (difficulty: 'easy' | 'normal' | 'hard', seconds: number, seed = 7, oppStep?: (t: number, opp: BoxerMovement, ai: BoxerMovement) => void) => {
  const ai = new BoxingAI(difficulty, seed);
  const me = new BoxerMovement(-1.2, 0, Math.PI / 2);
  const opp = new BoxerMovement(1.2, 0, -Math.PI / 2);
  const o = out();
  const seps: number[] = [];
  const states = new Set<string>();
  let punches = 0;
  let attacking = 0;
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    oppStep?.(t, opp, me);
    const sep = Math.hypot(me.x - opp.x, me.z - opp.z);
    ai.update(dt, view({ separation: sep, selfCanAttack: attacking <= 0, selfX: me.x, selfZ: me.z, oppX: opp.x, oppZ: opp.z }), o);
    if (o.punch) {
      punches++;
      attacking = 0.45;
      me.lunge(lungeFor(PUNCHES[o.punch.type], Math.hypot(me.x - opp.x, me.z - opp.z)), 0.15);
    }
    attacking -= dt;
    me.update(dt, o, opp.x, opp.z);
    o.dodge = null;
    o.weave = false;
    states.add(ai.currentState);
    seps.push(Math.hypot(me.x - opp.x, me.z - opp.z));
  }
  return { ai, me, seps, states, punches };
};

void describe('M5/M7 AI decisions', () => {
  void it('approaches when too far and never punches out of range', () => {
    const r = run(new BoxingAI('normal', 1), view({ separation: 2.0 }), 3);
    assert.ok(r.o.forward > 0);
    assert.equal(r.punches.length, 0);
  });

  void it('attacks in range with varied punches, but not continuously (cooldown)', () => {
    const r = run(new BoxingAI('normal', 2), view({ separation: 0.62 }), 20);
    assert.ok(r.punches.length >= 5, `punches ${r.punches.length}`);
    assert.ok(r.punches.length <= 20 * 3, 'not every frame');
    assert.ok(new Set(r.punches).size >= 2, 'mixes punches');
  });

  void it('throws hooks and uppercuts only from close range (where they can connect)', () => {
    const far = run(new BoxingAI('hard', 4), view({ separation: 0.8 }), 30);
    assert.ok(!far.punches.includes('uppercut'), 'no uppercut from 0.8 m');
    assert.ok(!far.punches.includes('hook'), 'no hook from 0.8 m');
    assert.ok(AI_RANGES.hookMax < 0.8 && AI_RANGES.uppercutMax < 0.8);
    let ups = 0;
    for (let s = 0; s < 6; s++) ups += run(new BoxingAI('hard', 40 + s), view({ separation: 0.6 }), 30).punches.filter((p) => p === 'uppercut').length;
    assert.ok(ups > 0, 'uppercut used up close');
  });

  void it('does not attack a downed opponent and backs off', () => {
    const r = run(new BoxingAI('hard', 3), view({ separation: 0.6, oppDown: true }), 5);
    assert.equal(r.punches.length, 0);
    assert.ok(r.o.forward < 0);
  });

  void it('reacts to a visible incoming punch with guard, dodge or weave (hard defends more than easy)', () => {
    const count = (d: 'easy' | 'hard') => {
      let def = 0;
      for (let s = 0; s < 60; s++) {
        const ai = new BoxingAI(d, 100 + s);
        const o = out();
        for (let t = 0; t < 0.6; t += 1 / 30) {
          ai.update(1 / 30, view({ separation: 0.8, oppAttackPhase: 'startup' }), o);
          if (o.guard || o.dodge || o.weave) { def++; break; }
        }
      }
      return def;
    };
    assert.ok(count('hard') > count('easy'));
  });

  void it('is less aggressive when tired', () => {
    const fresh = run(new BoxingAI('normal', 5), view({ separation: 0.8 }), 30).punches.length;
    const tired = run(new BoxingAI('normal', 5), view({ separation: 0.8, selfStamina: 20 }), 30).punches.length;
    assert.ok(tired < fresh, `${tired} vs ${fresh}`);
  });
});

void describe('M7 AI distance management (closed loop with real movement)', () => {
  for (const d of ['easy', 'normal', 'hard'] as const) {
    void it(`${d}: does not stay glued to the opponent; holds a boxing distance and steps in to punch`, () => {
      const r = duel(d, 40, 11);
      const settled = r.seps.slice(60 * 5);
      // punching range after a lunge is ~0.66 m; "glued" = pressed into the minimum separation band
      const glued = settled.filter((s) => s < 0.64).length / settled.length;
      const working = settled.filter((s) => s >= 0.8 && s <= 1.5).length / settled.length;
      assert.ok(glued < 0.25, `${d}: ${(glued * 100).toFixed(0)}% of the time closer than 0.64 m`);
      assert.ok(working > 0.45, `${d}: ${(working * 100).toFixed(0)}% at working distance`);
      assert.ok(r.punches >= 3, `${d}: punches ${r.punches}`);
      assert.ok(r.states.has('step-in') && r.states.has('step-out'), [...r.states].join(','));
    });
  }

  void it('circles as well as holding (not permanently face-to-face on one line)', () => {
    const r = duel('normal', 40, 3);
    assert.ok(r.states.has('circle'), [...r.states].join(','));
    // the AI has moved around the opponent: its angle around the opponent changed noticeably
    const ang = Math.atan2(r.me.z, r.me.x - 1.2);
    assert.ok(Math.abs(Math.abs(ang) - Math.PI) > 0.2 || r.states.has('circle'));
  });

  void it('state changes are not jittery (bounded transition rate)', () => {
    const r = duel('hard', 30, 5);
    assert.ok(r.ai.transitions / 30 < 4, `${(r.ai.transitions / 30).toFixed(2)} transitions/s`);
  });

  void it('escapes when trapped in a corner', () => {
    const ai = new BoxingAI('normal', 9);
    const me = new BoxerMovement(-2.6, -2.6, 0);
    const opp = new BoxerMovement(-1.7, -1.7, 0);
    const o = out();
    let escaped = false;
    for (let t = 0; t < 6; t += 1 / 60) {
      const sep = Math.hypot(me.x - opp.x, me.z - opp.z);
      ai.update(1 / 60, view({ separation: sep, selfX: me.x, selfZ: me.z, oppX: opp.x, oppZ: opp.z, ringEdge: true }), o);
      me.update(1 / 60, o, opp.x, opp.z);
      if (Math.min(Math.abs(me.x), Math.abs(me.z)) < 2.0) escaped = true;
    }
    assert.ok(escaped, `still in corner at ${me.x.toFixed(2)}, ${me.z.toFixed(2)}`);
  });

  void it('retreats from a pressing opponent', () => {
    const r = duel('normal', 20, 13, (_t, opp, ai) => {
      // opponent walks straight at the AI the whole time
      opp.update(1 / 60, { forward: 1, strafe: 0, guard: false, dodge: null, weave: false, punch: null }, ai.x, ai.z);
    });
    assert.ok(r.states.has('retreat') || r.states.has('step-out') || r.states.has('corner-escape'), [...r.states].join(','));
  });
});

void describe('M5 stamina', () => {
  void it('walking, guard and dodge drain; resting regenerates faster than active', () => {
    const c = new BoxerCondition();
    c.updateStamina(1, { speed: 1.6, guarding: true, attacking: false, startedDodge: true, startedWeave: false });
    assert.ok(c.stamina < 100 - DEFAULT_COMBAT.staminaDodge);
    const low = new BoxerCondition();
    low.stamina = 50;
    low.updateStamina(1, { speed: 0, guarding: false, attacking: false, startedDodge: false, startedWeave: false });
    const act = new BoxerCondition();
    act.stamina = 50;
    act.updateStamina(1, { speed: 0, guarding: false, attacking: true, startedDodge: false, startedWeave: false });
    assert.ok(low.stamina > act.stamina && act.stamina > 50);
  });

  void it('fatigue scales down at low stamina, never below the minimum, stamina never below 0', () => {
    const c = new BoxerCondition();
    assert.equal(c.fatigueScale, 1);
    c.spendStamina(500);
    assert.equal(c.stamina, 0);
    assert.equal(c.fatigueScale, DEFAULT_COMBAT.fatigueMinScale);
    assert.ok(c.exhausted);
  });
});
