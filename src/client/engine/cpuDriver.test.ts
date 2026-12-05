import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ATHLETE_IDS,
  buildHeatRoster,
  CPU_ROSTER,
  HUMAN_DEFAULT_LANE,
  HUMAN_PLAYER_IDENTITY,
} from '../config/athletes.ts';
import { getDifficultyConfig } from '../config/difficulty.ts';
import type { DifficultyId } from '../types/sprint.ts';
import { applyCpuDecisions, createCpuRacersAndPlans } from './cpuDriver.ts';
import {
  applyRaceInputEvent,
  buildRaceResult,
  BURST_TARGET_CENTER,
  canRacerTriggerFinalBurst,
  createInitialRacerState,
  createRaceInputEvent,
  getPrimaryRacer,
  startSessionCountdown,
  stepRaceSession,
} from './sprintPhysics.ts';

const runFourLaneRace = (
  difficultyId: DifficultyId,
  seed: number,
  humanOptimal = true
) => {
  const difficulty = getDifficultyConfig(difficultyId);
  const { racers: cpuRacers, plans } = createCpuRacersAndPlans(
    CPU_ROSTER,
    difficulty,
    seed
  );
  const human = createInitialRacerState(
    HUMAN_PLAYER_IDENTITY,
    HUMAN_DEFAULT_LANE,
    1
  );
  const racers = [human, ...cpuRacers].sort((a, b) => a.lane - b.lane);

  let session = startSessionCountdown({
    difficultyId,
    seed,
    racers,
    primaryRacerId: HUMAN_PLAYER_IDENTITY.id,
  });

  const dtMs = 1000 / 60;
  while (session.status === 'countdown') {
    session = stepRaceSession(session, dtMs);
  }

  let humanSprinting = false;
  let humanBurstFired = false;
  const maxSteps = 60 * 90;

  for (let i = 0; i < maxSteps && session.status === 'running'; i++) {
    session = applyCpuDecisions(session, plans);
    let primary = getPrimaryRacer(session);

    if (!primary.finished) {
      if (
        primary.startReactionPending &&
        session.elapsedMs >= (humanOptimal ? 190 : 480)
      ) {
        session = applyRaceInputEvent(
          session,
          createRaceInputEvent(
            primary.racerId,
            session.elapsedMs,
            'ACTION_PRESS'
          )
        );
        humanSprinting = true;
        primary = getPrimaryRacer(session);
      }

      if (!primary.startReactionPending && humanOptimal) {
        if (humanSprinting && primary.stamina <= 45) humanSprinting = false;
        else if (!humanSprinting && primary.stamina >= 78) humanSprinting = true;
      }

      if (humanSprinting !== primary.isSprinting) {
        session = applyRaceInputEvent(
          session,
          createRaceInputEvent(
            primary.racerId,
            session.elapsedMs,
            humanSprinting ? 'SPRINT_HOLD' : 'SPRINT_RELEASE'
          )
        );
        primary = getPrimaryRacer(session);
      }

      if (
        !humanBurstFired &&
        canRacerTriggerFinalBurst(primary, session.status) &&
        primary.burstGaugePos >=
          (humanOptimal ? BURST_TARGET_CENTER : BURST_TARGET_CENTER + 0.12)
      ) {
        session = applyRaceInputEvent(
          session,
          createRaceInputEvent(
            primary.racerId,
            session.elapsedMs,
            'ACTION_PRESS'
          )
        );
        humanBurstFired = true;
      }
    }

    session = stepRaceSession(session, dtMs);
  }

  return session;
};

void describe('Stage 3 CPU Opponents & 4-Lane Heat', () => {
  void it('assigns four unique lanes, athletes, and fictional club identities', () => {
    const cfg = getDifficultyConfig('intermediate');
    const { racers: cpuRacers } = createCpuRacersAndPlans(CPU_ROSTER, cfg, 100);
    const all = [
      createInitialRacerState(HUMAN_PLAYER_IDENTITY, HUMAN_DEFAULT_LANE, 1),
      ...cpuRacers,
    ];

    const lanes = new Set(all.map((r) => r.lane));
    const ids = new Set(all.map((r) => r.racerId));
    const teams = new Set(all.map((r) => r.identity.team.code));

    assert.equal(all.length, 4);
    assert.equal(lanes.size, 4);
    assert.equal(ids.size, 4);
    assert.equal(teams.size, 4);
    for (const cpu of cpuRacers) {
      assert.ok(cpu.paceMultiplier <= 1);
    }
  });

  void it('is deterministic for identical seeds across all 4 racers', () => {
    const runA = runFourLaneRace('intermediate', 2026, true);
    const runB = runFourLaneRace('intermediate', 2026, true);

    assert.equal(runA.status, 'finished');
    assert.deepEqual(
      runA.racers.map((r) => r.finishTimeMs),
      runB.racers.map((r) => r.finishTimeMs)
    );
  });

  void it('completes all 4 racers across all 3 difficulties and builds sorted podium results', () => {
    const easy = runFourLaneRace('beginner', 55, true);
    const mid = runFourLaneRace('intermediate', 55, true);
    const hard = runFourLaneRace('advanced', 55, true);

    for (const session of [easy, mid, hard]) {
      assert.equal(session.status, 'finished');
      const result = buildRaceResult(session, '2026-12-02T12:00:00.000Z');
      assert.equal(result.standings.length, 4);
      assert.equal(result.winnerRacerId, result.standings[0]?.racerId);

      for (let i = 0; i < result.standings.length; i++) {
        assert.equal(result.standings[i]?.rank, i + 1);
        if (i > 0) {
          assert.ok(
            (result.standings[i - 1]?.finishTimeMs ?? 0) <=
              (result.standings[i]?.finishTimeMs ?? 0)
          );
        }
      }
    }

    const avgCpuMs = (s: typeof easy) => {
      const cpus = s.racers.filter((r) => r.identity.controller === 'cpu');
      return (
        cpus.reduce((acc, r) => acc + (r.finishTimeMs ?? 0), 0) / cpus.length
      );
    };

    const easyAvg = avgCpuMs(easy);
    const midAvg = avgCpuMs(mid);
    const hardAvg = avgCpuMs(hard);
    console.log(
      `CPU Heat Averages -> Easy: ${(easyAvg / 1000).toFixed(2)}s, Intermediate: ${(midAvg / 1000).toFixed(2)}s, Hard: ${(hardAvg / 1000).toFixed(2)}s`
    );

    assert.ok(
      easyAvg > midAvg,
      `Expected Easy CPUs (${easyAvg}) slower than Intermediate (${midAvg})`
    );
    assert.ok(hardAvg <= midAvg + 1000);
  });

  void it('supports selecting each of the four athletes with CPU AI restricted to the other three lanes', () => {
    const cfg = getDifficultyConfig('intermediate');
    for (const selectedId of ATHLETE_IDS) {
      const heat = buildHeatRoster(selectedId);
      const { racers: cpuRacers, plans } = createCpuRacersAndPlans(
        heat.cpuConfigs,
        cfg,
        303
      );
      const playerRacer = createInitialRacerState(
        heat.playerIdentity,
        heat.playerLane,
        1
      );
      const racers = [playerRacer, ...cpuRacers].sort((a, b) => a.lane - b.lane);

      let session = startSessionCountdown({
        difficultyId: 'intermediate',
        seed: 303,
        racers,
        primaryRacerId: heat.playerIdentity.id,
      });

      while (session.status === 'countdown') {
        session = stepRaceSession(session, 1000 / 60);
      }

      // Advance 600ms letting CPU AI react, without human input -> player stays untouched in blocks
      for (let step = 0; step < 36; step++) {
        session = applyCpuDecisions(session, plans);
        session = stepRaceSession(session, 1000 / 60);
      }

      const untouchedPlayer = getPrimaryRacer(session);
      assert.equal(untouchedPlayer.identity.team.id, selectedId);
      assert.equal(untouchedPlayer.lane, heat.playerLane);
      assert.equal(untouchedPlayer.startReactionPending, true);
      assert.equal(untouchedPlayer.isSprinting, false);

      // Now drive player via ACTION_PRESS + SPRINT_HOLD and confirm all 4 complete cleanly
      session = applyRaceInputEvent(
        session,
        createRaceInputEvent(
          heat.playerIdentity.id,
          session.elapsedMs,
          'ACTION_PRESS'
        )
      );
      session = applyRaceInputEvent(
        session,
        createRaceInputEvent(
          heat.playerIdentity.id,
          session.elapsedMs,
          'SPRINT_HOLD'
        )
      );
      for (let step = 0; step < 3600 && session.status === 'running'; step++) {
        session = applyCpuDecisions(session, plans);
        session = stepRaceSession(session, 1000 / 60);
      }

      assert.equal(session.status, 'finished');
      const result = buildRaceResult(session);
      assert.equal(result.standings.length, 4);
      assert.equal(
        result.standings.filter((s) => s.identity.controller === 'human').length,
        1
      );
      assert.equal(
        result.standings.filter((s) => s.identity.controller === 'cpu').length,
        3
      );
    }
  });
});
