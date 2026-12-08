import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { JUDGES, decide, emptyRoundStats, performance, scoreRound } from './boxingScoring.ts';
import type { RoundCard, RoundStats } from './boxingScoring.ts';

const s = (p: Partial<RoundStats> = {}): RoundStats => ({ ...emptyRoundStats(), ...p });
const J = JUDGES[0];

void describe('boxing scoring', () => {
  void it('three judges with limited variation', () => {
    assert.equal(JUDGES.length, 3);
    for (const j of JUDGES) assert.ok(j.evenThreshold > 0 && j.evenThreshold < 1);
  });

  void it('clean punches win the round 10-9 on every card', () => {
    for (const j of JUDGES) assert.deepEqual(scoreRound(s({ clean: 5, cleanDamage: 30 }), s({ clean: 1, cleanDamage: 4 }), j), { red: 10, blue: 9 });
  });

  void it('volume alone (thrown, missed) earns nothing', () => {
    assert.ok(J);
    assert.equal(performance(s({ thrown: 50 }), J), 0);
    for (const j of JUDGES) assert.deepEqual(scoreRound(s({ thrown: 50 }), s(), j), { red: 10, blue: 10 });
  });

  void it('pressure without clean work is not credited', () => {
    assert.ok(J);
    assert.equal(performance(s({ pressureS: 60 }), J), 0);
    assert.ok(performance(s({ pressureS: 60, clean: 1 }), J) > performance(s({ clean: 1 }), J));
  });

  void it('blocked punches credit the defender, not the attacker', () => {
    assert.ok(J);
    assert.equal(performance(s({ blockedByOpponent: 10 }), J), 0);
    assert.ok(performance(s({ blocked: 10 }), J) > 0);
  });

  void it('knockdowns decide the round: 10-9 for one, 10-8 for two', () => {
    for (const j of JUDGES) {
      assert.deepEqual(scoreRound(s({ knockdownsScored: 1 }), s({ clean: 8, cleanDamage: 50 }), j), { red: 10, blue: 9 });
      assert.deepEqual(scoreRound(s(), s({ knockdownsScored: 2 }), j), { red: 8, blue: 10 });
    }
  });

  void it('valid cards: winner always 10, loser 7..10', () => {
    for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) for (const j of JUDGES) {
      const c = scoreRound(s({ clean: a, cleanDamage: a * 5 }), s({ clean: b, cleanDamage: b * 5 }), j);
      assert.equal(Math.max(c.red, c.blue), 10);
      assert.ok(Math.min(c.red, c.blue) >= 7);
    }
  });

  const cards = (...totals: [number, number][]): RoundCard[][] => totals.map(([r, b]) => [{ red: r, blue: b }]);

  void it('decision types and totals', () => {
    assert.deepEqual(decide(cards([30, 27], [29, 28], [30, 28])).type, 'unanimous');
    assert.equal(decide(cards([30, 27], [29, 28], [30, 28])).winner, 'red');
    assert.deepEqual(decide(cards([29, 28], [28, 29], [29, 28])), { winner: 'red', type: 'split', totals: [[29, 28], [28, 29], [29, 28]] });
    assert.equal(decide(cards([28, 29], [28, 28], [27, 30])).type, 'majority');
    assert.equal(decide(cards([28, 29], [28, 28], [27, 30])).winner, 'blue');
    assert.deepEqual(decide(cards([28, 28], [29, 29], [30, 30])).type, 'draw');
    assert.equal(decide(cards([28, 28], [29, 29], [30, 30])).winner, null);
    assert.equal(decide(cards([28, 28], [29, 28], [30, 30])).type, 'majority-draw');
    assert.equal(decide(cards([28, 29], [29, 28], [30, 30])).type, 'split-draw');
  });

  void it('is deterministic', () => {
    const a = s({ clean: 3, cleanDamage: 15, blocked: 2, avoided: 3, ringControlS: 20 });
    const b = s({ clean: 3, cleanDamage: 14, blocked: 1, avoided: 1, ringControlS: 10 });
    for (const j of JUDGES) assert.deepEqual(scoreRound(a, b, j), scoreRound(a, b, j));
  });
});
