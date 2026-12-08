import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { roundRobin } from './boxingBalance.ts';
import { ROSTER, SPECIAL_STAT_BUDGET, STAT_BUDGET, TOURNAMENT_FIELD, budgetOf, character, statTotal, traitsFor } from './boxingRoster.ts';

void describe('M7 roster', () => {
  void it('has the two primary boxers and the four special characters', () => {
    assert.deepEqual(ROSTER.filter((c) => !c.special).map((c) => c.model).sort(), ['blue', 'red']);
    assert.deepEqual(ROSTER.filter((c) => c.special).map((c) => c.id).sort(), ['queen', 'santa', 'toddler', 'viking']);
    assert.equal(new Set(ROSTER.map((c) => c.id)).size, ROSTER.length);
  });

  void it('stat budgets: primaries 35, specials a modest 37; stats in 1..10', () => {
    assert.equal(SPECIAL_STAT_BUDGET - STAT_BUDGET, 2);
    for (const c of ROSTER) {
      assert.equal(statTotal(c.stats), budgetOf(c), c.id);
      for (const v of Object.values(c.stats)) assert.ok(v >= 1 && v <= 10, `${c.id} ${v}`);
      assert.ok(c.strengths.length > 0 && c.weaknesses.length > 0, `${c.id} strengths/weaknesses`);
    }
  });

  void it('traits are small and bounded (no character is broken)', () => {
    for (const c of ROSTER) {
      const t = traitsFor(c.stats);
      for (const [k, v] of Object.entries(t)) {
        if (k === 'accuracy') continue;
        assert.ok(v >= 0.75 && v <= 1.3, `${c.id} ${k} ${v}`);
      }
      assert.ok(Math.abs(t.accuracy) <= 0.06);
    }
  });

  void it('specials have a modest edge in power / durability, but every special still has a clear weakness', () => {
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const prim = ROSTER.filter((c) => !c.special).map((c) => traitsFor(c.stats));
    const spec = ROSTER.filter((c) => c.special).map((c) => traitsFor(c.stats));
    const toughness = (t: ReturnType<typeof traitsFor>) => t.power / t.durability;
    assert.ok(avg(spec.map(toughness)) > avg(prim.map(toughness)), 'specials hit harder or absorb more on average');
    assert.ok(avg(spec.map(toughness)) < avg(prim.map(toughness)) * 1.15, 'but only modestly');
    for (const c of ROSTER.filter((x) => x.special)) assert.ok(Object.values(c.stats).some((v) => v <= 5), `${c.id} keeps a weakness`);
  });

  void it('specials are not universally stronger: each has a stat below the primary boxers best', () => {
    const primaries = ROSTER.filter((c) => !c.special);
    for (const s of ROSTER.filter((c) => c.special)) {
      const weaker = Object.entries(s.stats).some(([k, v]) => primaries.some((p) => (Object.entries(p.stats).find(([pk]) => pk === k)?.[1] ?? 0) > v));
      assert.ok(weaker, s.id);
    }
  });

  void it('archetypes differ in the expected direction', () => {
    const m = traitsFor(character('marcus').stats);
    const l = traitsFor(character('liam').stats);
    const v = traitsFor(character('viking').stats);
    const q = traitsFor(character('queen').stats);
    assert.ok(m.power > l.power && l.punchSpeed > m.punchSpeed, 'power vs speed');
    assert.ok(v.durability < q.durability && v.walk < q.walk, 'tank vs technician');
    assert.ok(q.guardLeak < v.guardLeak, 'queen defends better');
    const santa = traitsFor(character('santa').stats);
    // M7 refinement (AI-vs-AI measurement): neutral speed and footwork, a little extra power, a sturdier chin and a
    // better engine, paid for with slightly wilder accuracy
    assert.ok(santa.punchSpeed === 1 && santa.walk === 1 && santa.power > 1 && santa.durability < 1 && santa.staminaCost < 1 && santa.accuracy < 0, 'balanced, sturdier');
  });

  void it('tournament field has 8 unique entrants', () => {
    assert.equal(TOURNAMENT_FIELD.length, 8);
    assert.equal(new Set(TOURNAMENT_FIELD.map((e) => e.entrantId)).size, 8);
  });

  void it('every character has a distinct victory celebration', () => {
    const keys = ROSTER.map((c) => `${c.victory.clip}|${c.victory.gesture}|${c.victory.hop ? 'hop' : ''}`);
    assert.equal(new Set(keys).size, ROSTER.length, keys.join(' / '));
  });

  void it('balance model: no matchup is lopsided (every expected ratio within 0.8-1.25)', () => {
    const rr = roundRobin();
    for (const r of rr) {
      assert.ok(r.worst >= 0.8 && r.best <= 1.25, `${r.id}: ${r.worst.toFixed(2)}-${r.best.toFixed(2)}`);
    }
    const specials = rr.filter((r) => ROSTER.find((c) => c.id === r.id)?.special);
    const prims = rr.filter((r) => !ROSTER.find((c) => c.id === r.id)?.special);
    assert.ok(specials.reduce((a, r) => a + r.wins, 0) / specials.length > prims.reduce((a, r) => a + r.wins, 0) / prims.length, 'specials slightly ahead');
  });
});

