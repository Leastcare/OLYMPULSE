import type { CpuArchetype, CpuAthleteConfig } from '../config/athletes.ts';
import type { DifficultyConfig } from '../types/sprint';
import { createSeededRng, deriveSubSeed } from './prng.ts';
import {
  applyRaceInputEvent,
  canRacerTriggerFinalBurst,
  clamp,
  createInitialRacerState,
  createRaceInputEvent,
} from './sprintPhysics.ts';
import type { RaceSessionState, RacerState } from '../types/sprint';

export type CpuRacerPlan = {
  racerId: string;
  archetype: CpuArchetype;
  paceMultiplier: number;
  reactionDelayMs: number;
  releaseBelowStamina: number;
  resumeAboveStamina: number;
  overpushMistakeOnce: boolean;
  overpushDone: boolean;
  burstTargetGaugePos: number;
  burstTriggered: boolean;
  coastMinDurationMs: number;
  releasedAtMs: number | null;
};

const getArchetypeParams = (archetype: CpuArchetype) => {
  if (archetype === 'fast-starter') {
    return {
      reactionBiasMs: -40,
      baseReleaseStamina: 26,
      baseResumeStamina: 64,
      burstBias: -0.02,
      coastExtraMs: 0,
    };
  }
  if (archetype === 'steady-pacemaker') {
    return {
      reactionBiasMs: 0,
      baseReleaseStamina: 44,
      baseResumeStamina: 74,
      burstBias: 0,
      coastExtraMs: 120,
    };
  }
  return {
    reactionBiasMs: 35,
    baseReleaseStamina: 50,
    baseResumeStamina: 82,
    burstBias: 0.01,
    coastExtraMs: 180,
  };
};

export const createCpuPlan = (
  cpu: CpuAthleteConfig,
  difficulty: DifficultyConfig,
  raceSeed: number
): CpuRacerPlan => {
  const subSeed = deriveSubSeed(raceSeed, cpu.preferredLane * 131 + 17);
  const rng = createSeededRng(subSeed);
  const arch = getArchetypeParams(cpu.archetype);
  const discipline = difficulty.cpu.staminaDiscipline;

  const [minPace, maxPace] = difficulty.cpu.paceMultiplierRange;
  const paceMultiplier = Number(rng.range(minPace, maxPace).toFixed(4));

  const [minReact, maxReact] = difficulty.cpu.reactionMsRange;
  const rawReaction = rng.range(minReact, maxReact) + arch.reactionBiasMs;
  const startMistake = rng.chance(difficulty.cpu.mistakeChance * 0.35);
  const reactionDelayMs = startMistake
    ? Math.round(rng.range(720, 1080))
    : Math.round(clamp(rawReaction, 145, 980));

  // Discipline shapes how well the CPU avoids over-draining or over-resting
  const releaseJitter = rng.range(-6, 6) * (1.2 - discipline);
  const releaseBelowStamina = clamp(
    arch.baseReleaseStamina - (1 - discipline) * 10 + releaseJitter,
    10,
    58
  );

  // Lower discipline causes longer unnecessary recovery breaths on Easy
  const extraRest = (1 - discipline) * 20;
  const resumeAboveStamina = clamp(
    arch.baseResumeStamina + extraRest + rng.range(-4, 4),
    58,
    97
  );

  const overpushMistakeOnce = rng.chance(difficulty.cpu.mistakeChance);

  // Burst timing target relative to difficulty's targetCenter
  const offsetSign = rng.chance(0.5) ? 1 : -1;
  const minOffset = (1 - discipline) * 0.45 * difficulty.cpu.burstOffsetMax;
  const offsetMag = rng.range(minOffset, difficulty.cpu.burstOffsetMax);
  const burstTargetGaugePos = clamp(
    difficulty.burstTiming.targetCenter +
      offsetSign * offsetMag +
      arch.burstBias,
    0.15,
    0.94
  );

  const coastMinDurationMs = Math.round(
    arch.coastExtraMs + (1 - discipline) * rng.range(450, 1100)
  );

  return {
    racerId: cpu.identity.id,
    archetype: cpu.archetype,
    paceMultiplier,
    reactionDelayMs,
    releaseBelowStamina,
    resumeAboveStamina,
    overpushMistakeOnce,
    overpushDone: false,
    burstTargetGaugePos,
    burstTriggered: false,
    coastMinDurationMs,
    releasedAtMs: null,
  };
};

export const createCpuRacersAndPlans = (
  cpus: readonly CpuAthleteConfig[],
  difficulty: DifficultyConfig,
  raceSeed: number
): {
  racers: readonly RacerState[];
  plans: Record<string, CpuRacerPlan>;
} => {
  const plans: Record<string, CpuRacerPlan> = {};
  const racers: RacerState[] = [];
  for (const cpu of cpus) {
    const plan = createCpuPlan(cpu, difficulty, raceSeed);
    plans[cpu.identity.id] = plan;
    racers.push(
      createInitialRacerState(
        cpu.identity,
        cpu.preferredLane,
        plan.paceMultiplier
      )
    );
  }
  return { racers, plans };
};

export const createCpuPlans = (
  cpus: readonly CpuAthleteConfig[],
  difficulty: DifficultyConfig,
  raceSeed: number
): Record<string, CpuRacerPlan> => {
  const plans: Record<string, CpuRacerPlan> = {};
  for (const cpu of cpus) {
    plans[cpu.identity.id] = createCpuPlan(cpu, difficulty, raceSeed);
  }
  return plans;
};

const evaluateCpuSprintIntent = (
  racer: RacerState,
  plan: CpuRacerPlan,
  difficulty: DifficultyConfig,
  elapsedMs: number
): boolean => {
  if (
    racer.finished ||
    racer.startReactionPending ||
    racer.falseStartPenaltyRemainingMs > 0
  ) {
    return false;
  }

  // Always sprint during an active Final Burst or right before finish tape
  if (racer.burstRemainingMs > 0 || racer.distance >= 92) {
    return !racer.isExhausted || racer.burstRemainingMs > 0;
  }

  // Late closer conserves slightly more stamina before 75m; Fast starter pushes early
  let effectiveRelease = plan.releaseBelowStamina;
  if (plan.archetype === 'fast-starter' && racer.distance < 35) {
    effectiveRelease = Math.max(12, plan.releaseBelowStamina - 10);
  } else if (plan.archetype === 'late-closer' && racer.distance >= 55) {
    effectiveRelease = Math.min(55, plan.releaseBelowStamina + 6);
  }

  // Occasional mistake: over-push past release threshold into exhaustion once
  if (
    plan.overpushMistakeOnce &&
    !plan.overpushDone &&
    racer.phase === 'drive' &&
    racer.distance >= 30
  ) {
    if (racer.isExhausted) {
      plan.overpushDone = true;
      return false;
    }
    return true;
  }

  if (racer.isExhausted) {
    return false;
  }

  if (racer.isSprinting && racer.stamina <= effectiveRelease) {
    plan.releasedAtMs = elapsedMs;
    return false;
  }

  if (!racer.isSprinting) {
    const minResume = Math.max(
      plan.resumeAboveStamina,
      difficulty.stamina.exhaustedRecoverThreshold + 10
    );
    const restedLongEnough =
      plan.releasedAtMs === null ||
      elapsedMs - plan.releasedAtMs >= plan.coastMinDurationMs;
    return racer.stamina >= minResume && restedLongEnough;
  }

  return racer.isSprinting;
};

export const applyCpuDecisions = (
  session: RaceSessionState,
  plans: Record<string, CpuRacerPlan>
): RaceSessionState => {
  if (session.status !== 'running') {
    return session;
  }

  let nextSession = session;

  for (const racer of nextSession.racers) {
    if (
      racer.racerId === nextSession.primaryRacerId ||
      racer.identity.controller !== 'cpu' ||
      racer.finished
    ) {
      continue;
    }

    const plan = plans[racer.racerId];
    if (!plan) {
      continue;
    }

    // Phase 1 reaction after GO!
    if (
      racer.startReactionPending &&
      nextSession.elapsedMs >= plan.reactionDelayMs
    ) {
      nextSession = applyRaceInputEvent(
        nextSession,
        createRaceInputEvent(
          racer.racerId,
          nextSession.elapsedMs,
          'ACTION_PRESS'
        )
      );
      nextSession = applyRaceInputEvent(
        nextSession,
        createRaceInputEvent(
          racer.racerId,
          nextSession.elapsedMs,
          'SPRINT_HOLD'
        )
      );
      continue;
    }

    // Phase 3 final burst activation
    if (
      !plan.burstTriggered &&
      canRacerTriggerFinalBurst(racer, nextSession.status) &&
      racer.burstGaugePos >= plan.burstTargetGaugePos
    ) {
      plan.burstTriggered = true;
      nextSession = applyRaceInputEvent(
        nextSession,
        createRaceInputEvent(
          racer.racerId,
          nextSession.elapsedMs,
          'ACTION_PRESS'
        )
      );
      nextSession = applyRaceInputEvent(
        nextSession,
        createRaceInputEvent(
          racer.racerId,
          nextSession.elapsedMs,
          'SPRINT_HOLD'
        )
      );
      continue;
    }

    // Phase 2 strategic stamina management
    const wantSprint = evaluateCpuSprintIntent(
      racer,
      plan,
      nextSession.difficulty,
      nextSession.elapsedMs
    );

    if (wantSprint !== racer.isSprinting) {
      if (!wantSprint) {
        plan.releasedAtMs = nextSession.elapsedMs;
      }
      nextSession = applyRaceInputEvent(
        nextSession,
        createRaceInputEvent(
          racer.racerId,
          nextSession.elapsedMs,
          wantSprint ? 'SPRINT_HOLD' : 'SPRINT_RELEASE'
        )
      );
    }
  }

  return nextSession;
};
