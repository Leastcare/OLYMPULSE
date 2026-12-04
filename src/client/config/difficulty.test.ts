import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_DIFFICULTY_ID,
  DIFFICULTY_CONFIGS,
  getDifficultyConfig,
  getDifficultyList,
} from './difficulty.ts';
import {
  BURST_GAUGE_CYCLE_MS,
  BURST_GOOD_HALF_WIDTH,
  BURST_PERFECT_HALF_WIDTH,
  BURST_TARGET_CENTER,
  FALSE_START_PENALTY_MS,
  STAMINA_DRAIN_PER_SEC,
  STAMINA_EXHAUSTED_RECOVER_THRESHOLD,
  STAMINA_RECOVER_PER_SEC,
  START_AUTO_LATE_MS,
  START_GOOD_MAX_MS,
  START_PERFECT_MAX_MS,
} from '../engine/sprintPhysics.ts';

void describe('Difficulty Configuration', () => {
  void it('exposes the three required difficulty levels with exact display names', () => {
    const list = getDifficultyList();
    assert.equal(list.length, 3);
    assert.equal(DEFAULT_DIFFICULTY_ID, 'intermediate');

    assert.equal(
      getDifficultyConfig('beginner').displayName,
      'Just Here for the Medal'
    );
    assert.equal(
      getDifficultyConfig('intermediate').displayName,
      'Weekend Warrior'
    );
    assert.equal(
      getDifficultyConfig('advanced').displayName,
      'Who Hurt You?'
    );
  });

  void it('matches current sprintPhysics constants exactly under Weekend Warrior', () => {
    const warrior = DIFFICULTY_CONFIGS.intermediate;

    assert.equal(warrior.startReaction.perfectMaxMs, START_PERFECT_MAX_MS);
    assert.equal(warrior.startReaction.goodMaxMs, START_GOOD_MAX_MS);
    assert.equal(warrior.startReaction.autoLateMs, START_AUTO_LATE_MS);
    assert.equal(
      warrior.startReaction.falseStartPenaltyMs,
      FALSE_START_PENALTY_MS
    );

    assert.equal(warrior.stamina.drainPerSec, STAMINA_DRAIN_PER_SEC);
    assert.equal(warrior.stamina.recoverPerSec, STAMINA_RECOVER_PER_SEC);
    assert.equal(
      warrior.stamina.exhaustedRecoverThreshold,
      STAMINA_EXHAUSTED_RECOVER_THRESHOLD
    );

    assert.equal(warrior.burstTiming.gaugeCycleMs, BURST_GAUGE_CYCLE_MS);
    assert.equal(warrior.burstTiming.targetCenter, BURST_TARGET_CENTER);
    assert.equal(
      warrior.burstTiming.perfectHalfWidth,
      BURST_PERFECT_HALF_WIDTH
    );
    assert.equal(warrior.burstTiming.goodHalfWidth, BURST_GOOD_HALF_WIDTH);
  });

  void it('scales difficulty meaningfully from Easy to Intermediate to Hard', () => {
    const easy = DIFFICULTY_CONFIGS.beginner;
    const mid = DIFFICULTY_CONFIGS.intermediate;
    const hard = DIFFICULTY_CONFIGS.advanced;

    // Reaction windows narrow
    assert.ok(
      easy.startReaction.perfectMaxMs > mid.startReaction.perfectMaxMs &&
        mid.startReaction.perfectMaxMs > hard.startReaction.perfectMaxMs
    );
    assert.ok(
      easy.startReaction.goodMaxMs > mid.startReaction.goodMaxMs &&
        mid.startReaction.goodMaxMs > hard.startReaction.goodMaxMs
    );
    assert.ok(
      easy.startReaction.falseStartPenaltyMs <
        mid.startReaction.falseStartPenaltyMs &&
        mid.startReaction.falseStartPenaltyMs <
          hard.startReaction.falseStartPenaltyMs
    );

    // Stamina gets tighter
    assert.ok(
      easy.stamina.drainPerSec < mid.stamina.drainPerSec &&
        mid.stamina.drainPerSec < hard.stamina.drainPerSec
    );
    assert.ok(
      easy.stamina.recoverPerSec > mid.stamina.recoverPerSec &&
        mid.stamina.recoverPerSec > hard.stamina.recoverPerSec
    );

    // Burst timing speeds up & narrows
    assert.ok(
      easy.burstTiming.gaugeCycleMs > mid.burstTiming.gaugeCycleMs &&
        mid.burstTiming.gaugeCycleMs > hard.burstTiming.gaugeCycleMs
    );
    assert.ok(
      easy.burstTiming.perfectHalfWidth > mid.burstTiming.perfectHalfWidth &&
        mid.burstTiming.perfectHalfWidth > hard.burstTiming.perfectHalfWidth
    );

    // CPU opponents get faster, quicker, and make fewer mistakes
    assert.ok(
      easy.cpu.paceMultiplierRange[1] < mid.cpu.paceMultiplierRange[0] &&
        mid.cpu.paceMultiplierRange[1] < hard.cpu.paceMultiplierRange[0]
    );
    assert.ok(
      easy.cpu.reactionMsRange[0] > mid.cpu.reactionMsRange[0] &&
        mid.cpu.reactionMsRange[0] > hard.cpu.reactionMsRange[0]
    );
    assert.ok(
      easy.cpu.mistakeChance > mid.cpu.mistakeChance &&
        mid.cpu.mistakeChance > hard.cpu.mistakeChance
    );
  });
});
