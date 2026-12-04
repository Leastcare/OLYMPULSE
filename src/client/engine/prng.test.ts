import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSeededRng, deriveSubSeed } from './prng.ts';

void describe('Seeded PRNG', () => {
  void it('produces reproducible sequences for identical seeds', () => {
    const a = createSeededRng(12345);
    const b = createSeededRng(12345);

    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());

    assert.deepEqual(seqA, seqB);
  });

  void it('produces distinct sequences for different seeds and sub-seeds', () => {
    const a = createSeededRng(101);
    const b = createSeededRng(102);
    assert.notEqual(a.next(), b.next());

    const sub1 = deriveSubSeed(999, 1);
    const sub2 = deriveSubSeed(999, 2);
    assert.notEqual(sub1, sub2);
    assert.equal(deriveSubSeed(999, 1), sub1);
  });

  void it('respects range, int, and chance bounds', () => {
    const rng = createSeededRng(42);
    for (let i = 0; i < 50; i++) {
      const val = rng.next();
      assert.ok(val >= 0 && val < 1);

      const ranged = rng.range(750, 2250);
      assert.ok(ranged >= 750 && ranged < 2250);

      const integer = rng.int(1, 4);
      assert.ok(Number.isInteger(integer) && integer >= 1 && integer <= 4);
    }

    assert.equal(rng.chance(0), false);
    assert.equal(rng.chance(1), true);
  });
});
