import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFEAT_CLIPS,
  VICTORY_CLIPS,
  isVictory,
  pickCelebrationClip,
  reactionForRound,
} from './athletePresentation.ts';
import type { PistolCelebrationClip } from './athletePresentation.ts';

void describe('pistol athlete presentation', () => {
  void it('wins only by finishing first in the standings', () => {
    assert.equal(isVictory(1), true);
    assert.equal(isVictory(2), false);
    assert.equal(isVictory(6), false);
  });

  void it('picks from the approved pools and never repeats consecutively', () => {
    let previous: PistolCelebrationClip | null = null;
    for (let i = 0; i < 60; i += 1) {
      const victory = i % 4 < 2;
      const clip = pickCelebrationClip(victory, previous, () => (i * 0.37) % 1);
      const pool: readonly string[] = victory ? VICTORY_CLIPS : DEFEAT_CLIPS;
      assert.ok(pool.includes(clip));
      assert.notEqual(clip, previous);
      previous = clip;
    }
    for (const r of [0, 0.5, 0.999]) {
      assert.notEqual(
        pickCelebrationClip(true, 'salsa_dancing', () => r),
        'salsa_dancing'
      );
    }
  });

  void it('picks the round reaction from the round score', () => {
    assert.equal(reactionForRound(50, 50), 'happy_idle');
    assert.equal(reactionForRound(30, 50), 'happy_idle');
    assert.equal(reactionForRound(25, 50), 'sad_idle');
    assert.equal(reactionForRound(0, 50), 'sad_idle');
  });
});
