import { createSeededRng, deriveSubSeed } from '../engine/prng.ts';
import { KEIRIN_CONFIG } from './config.ts';
import type {
  KeirinAiState,
  KeirinConfig,
  KeirinRaceState,
  KeirinRiderControlInput,
  KeirinRiderState,
} from './types.ts';

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const isLaneBlockedAhead = (
  rider: KeirinRiderState,
  candidateLane: number,
  allRiders: readonly KeirinRiderState[],
  checkDist: number
): boolean => {
  for (const other of allRiders) {
    if (other.riderId === rider.riderId || other.finished) continue;
    const dx = other.distanceMeters - rider.distanceMeters;
    if (dx > -0.6 && dx < checkDist && Math.abs(other.laneMeters - candidateLane) < 0.92) {
      return true;
    }
  }
  return false;
};

const isSideCorridorOccupied = (
  rider: KeirinRiderState,
  candidateLane: number,
  allRiders: readonly KeirinRiderState[]
): boolean => {
  for (const other of allRiders) {
    if (other.riderId === rider.riderId || other.finished) continue;
    const dx = Math.abs(other.distanceMeters - rider.distanceMeters);
    if (dx < 2.0 && Math.abs(other.laneMeters - candidateLane) < 0.88) {
      return true;
    }
  }
  return false;
};

const pickSlipstreamTarget = (
  rider: KeirinRiderState,
  allRiders: readonly KeirinRiderState[]
): KeirinRiderState | null => {
  let bestTarget: KeirinRiderState | null = null;
  let bestScore = -1;
  for (const other of allRiders) {
    if (other.riderId === rider.riderId || other.finished) continue;
    const gap = other.distanceMeters - rider.distanceMeters;
    if (gap > 1.35 && gap < 8.5) {
      // Prefer tight slipstream range ~2.0..3.6m ahead on lower/middle lanes
      const gapScore = 1 - Math.min(1, Math.abs(gap - 2.6) / 6.0);
      const laneScore = 1 - Math.min(1, Math.abs(other.laneMeters - 1.4) / 4.5);
      const score = gapScore * 0.72 + laneScore * 0.28;
      if (score > bestScore) {
        bestScore = score;
        bestTarget = other;
      }
    }
  }
  return bestTarget;
};

const getLiveRankAmongActive = (
  rider: KeirinRiderState,
  allRiders: readonly KeirinRiderState[]
): number => {
  let aheadCount = 0;
  for (const other of allRiders) {
    if (other.riderId === rider.riderId) continue;
    if (other.finished || other.distanceMeters > rider.distanceMeters) {
      aheadCount += 1;
    }
  }
  return aheadCount + 1;
};

/**
 * Evaluates structured tactical AI state & steering/effort controls for all 5 CPU cyclists.
 * Difficulty governs decision speed, slipstream seeking, clean overtaking, and stamina timing.
 */
export const computeAiControlsForRace = (
  race: KeirinRaceState,
  dtSec: number,
  cfg: KeirinConfig = KEIRIN_CONFIG
): {
  inputs: Map<string, KeirinRiderControlInput>;
  updatedRiders: readonly KeirinRiderState[];
} => {
  const inputs = new Map<string, KeirinRiderControlInput>();
  const diff = race.difficulty;

  const updatedRiders = race.riders.map((rider, index) => {
    if (rider.isPlayer) return rider;

    if (rider.finished) {
      inputs.set(rider.riderId, { effortMode: 'coast', cadenceHz: 0, steerDir: 0 });
      const finishedState: KeirinAiState = 'finished';
      return { ...rider, aiState: finishedState };
    }

    const cooldown = rider.aiDecisionCooldownSec - dtSec;
    let nextAiState: KeirinAiState = rider.aiState;
    let nextTargetLane = rider.targetLaneMeters;
    let nextCooldown = cooldown;

    const metersToGo = cfg.totalDistanceMeters - rider.distanceMeters;
    const staminaRatio = rider.stamina / rider.profile.staminaCapacity;

    if (cooldown <= 0) {
      nextCooldown = diff.aiDecisionIntervalSec * (0.85 + (index % 3) * 0.12);
      const rng = createSeededRng(
        deriveSubSeed(race.seed, Math.round(race.elapsedMs * 0.1) + index * 97)
      );

      if (race.phase === 'paced' || race.phase === 'derny-exit') {
        const gapToDerny = race.derny.distanceMeters - rider.distanceMeters;
        nextAiState = gapToDerny < 6.0 ? 'following-derny' : 'pack-positioning';

        // Compact single/double echelon directly aligned with Derny & pack draft
        const echelonBaseLane = clamp(
          race.derny.laneMeters + (index % 2 === 0 ? 0.08 : 0.92),
          cfg.minSafeLaneMeters + 0.2,
          2.65
        );
        const draftCandidate = pickSlipstreamTarget(rider, race.riders);
        if (draftCandidate && rng.chance(diff.aiDraftSkill)) {
          nextTargetLane = clamp(
            draftCandidate.laneMeters,
            cfg.minSafeLaneMeters + 0.2,
            cfg.maxSafeLaneMeters - 0.6
          );
        } else if (gapToDerny < 9.5 && !race.derny.exiting) {
          nextTargetLane = echelonBaseLane;
        } else {
          nextTargetLane = clamp(
            rider.profile.preferredLane * 0.7 + echelonBaseLane * 0.3,
            cfg.minSafeLaneMeters + 0.2,
            cfg.maxSafeLaneMeters - 0.6
          );
        }

        // Shift cleanly into clear air only if blocked ahead AND side lane is free
        if (isLaneBlockedAhead(rider, nextTargetLane, race.riders, 2.35)) {
          const outsideOpt = clamp(
            nextTargetLane + 1.05,
            cfg.minSafeLaneMeters,
            cfg.maxSafeLaneMeters - 0.45
          );
          const insideOpt = clamp(
            nextTargetLane - 0.95,
            cfg.minSafeLaneMeters + 0.2,
            cfg.maxSafeLaneMeters
          );
          if (
            !isLaneBlockedAhead(rider, outsideOpt, race.riders, 3.1) &&
            !isSideCorridorOccupied(rider, outsideOpt, race.riders)
          ) {
            nextTargetLane = outsideOpt;
          } else if (
            !isLaneBlockedAhead(rider, insideOpt, race.riders, 3.1) &&
            !isSideCorridorOccupied(rider, insideOpt, race.riders)
          ) {
            nextTargetLane = insideOpt;
          }
        }
      } else {
        // Free Sprint phase after Derny departure!
        const liveRank = getLiveRankAmongActive(rider, race.riders);
        const triggerThreshold =
          rider.profile.sprintTriggerMetersToGo -
          (1 - diff.aiStaminaDiscipline) * 35;

        if (metersToGo <= 175) {
          nextAiState = 'final-sprint';
        } else if (metersToGo <= triggerThreshold) {
          nextAiState = 'attacking';
        } else {
          nextAiState = 'sprint-prep';
        }

        const blockedClose = isLaneBlockedAhead(rider, rider.laneMeters, race.riders, 3.6);
        const defendingLead = liveRank <= 2 && !blockedClose;

        if (defendingLead && metersToGo <= 250) {
          // Protect the fast inner sprinter corridor cleanly unless side is occupied
          const defenseLane = cfg.minSafeLaneMeters + 0.5;
          if (!isSideCorridorOccupied(rider, defenseLane, race.riders)) {
            nextTargetLane = defenseLane;
          }
        } else if (
          (nextAiState === 'attacking' || nextAiState === 'final-sprint' || blockedClose) &&
          rng.chance(diff.aiOvertakeSkill * rider.profile.overtakingTendency)
        ) {
          // High-bank sling-shot pass outside first, or dive inside if open and safe
          const candidates = [
            clamp(rider.laneMeters + 1.18, cfg.minSafeLaneMeters, cfg.maxSafeLaneMeters - 0.4),
            clamp(rider.laneMeters + 2.1, cfg.minSafeLaneMeters, cfg.maxSafeLaneMeters - 0.4),
            clamp(rider.laneMeters - 1.05, cfg.minSafeLaneMeters + 0.2, cfg.maxSafeLaneMeters),
            cfg.minSafeLaneMeters + 0.55,
          ];
          for (const opt of candidates) {
            if (
              !isLaneBlockedAhead(rider, opt, race.riders, 4.4) &&
              !isSideCorridorOccupied(rider, opt, race.riders)
            ) {
              nextTargetLane = opt;
              break;
            }
          }
        } else if (nextAiState === 'sprint-prep') {
          const target = pickSlipstreamTarget(rider, race.riders);
          if (target && rng.chance(diff.aiDraftSkill)) {
            const candidate = clamp(
              target.laneMeters,
              cfg.minSafeLaneMeters + 0.2,
              cfg.maxSafeLaneMeters - 0.45
            );
            if (!isSideCorridorOccupied(rider, candidate, race.riders)) {
              nextTargetLane = candidate;
            }
          }
        } else if (
          nextAiState === 'final-sprint' &&
          !isLaneBlockedAhead(rider, cfg.minSafeLaneMeters + 0.5, race.riders, 4.2) &&
          !isSideCorridorOccupied(rider, cfg.minSafeLaneMeters + 0.5, race.riders)
        ) {
          // Dive down banking cleanly toward inner finish line if clear
          nextTargetLane = cfg.minSafeLaneMeters + 0.5;
        }
      }
    }

    // Effort selection from tactical AI state + stamina health & difficulty scaling
    let effortMode: KeirinRiderControlInput['effortMode'] = 'cruise';
    let cadenceHz = 0;

    // Deterministic per-second micro-variation using mistake rate & difficulty scaling
    const difficultyScale =
      diff.id === 'beginner' ? 0.78 : diff.id === 'intermediate' ? 0.92 : 1.06;
    const mistakeSlot = Math.floor(race.clockSec * 1.6) + index * 31;
    const hesitationRng = createSeededRng(deriveSubSeed(race.seed + 701, mistakeSlot));
    const hesitatesThisBeat = hesitationRng.chance(diff.aiMistakeRate * 0.45);

    if (nextAiState === 'following-derny') {
      const gapToDerny = race.derny.distanceMeters - rider.distanceMeters;
      if (gapToDerny > 6.5 && staminaRatio > 0.35) {
        effortMode = 'accelerate';
        cadenceHz = 2.35 * difficultyScale;
      } else if (gapToDerny < 2.1 || hesitatesThisBeat) {
        effortMode = 'cruise';
      } else {
        effortMode = staminaRatio < 0.72 ? 'cruise' : 'accelerate';
        cadenceHz = 1.85 * difficultyScale;
      }
    } else if (nextAiState === 'pack-positioning' || nextAiState === 'sprint-prep') {
      const gapBehindDerny = race.derny.distanceMeters - rider.distanceMeters;
      if (!race.derny.exited && gapBehindDerny > 8.5) {
        effortMode = 'accelerate';
        cadenceHz = 2.55 * difficultyScale;
      } else if (staminaRatio < 0.68 || rider.draftIntensity > 0.28 || hesitatesThisBeat) {
        effortMode = 'cruise';
      } else {
        effortMode = 'accelerate';
        cadenceHz = 1.95 * difficultyScale;
      }
    } else if (nextAiState === 'attacking') {
      if (staminaRatio > 0.3 && !hesitatesThisBeat) {
        effortMode = 'sprint';
        cadenceHz = (3.45 + diff.aiOvertakeSkill * 0.85) * difficultyScale;
      } else if (staminaRatio > 0.22) {
        effortMode = 'accelerate';
        cadenceHz = 2.5 * difficultyScale;
      } else {
        effortMode = 'cruise';
      }
    } else if (nextAiState === 'final-sprint') {
      if ((staminaRatio > 0.08 || metersToGo < 85) && !hesitatesThisBeat) {
        effortMode = 'sprint';
        cadenceHz =
          (3.85 + rider.profile.aggression * 0.55 + diff.aiOvertakeSkill * 0.55) *
          difficultyScale;
      } else {
        effortMode = 'accelerate';
        cadenceHz = 2.75 * difficultyScale;
      }
    }

    const laneErr = nextTargetLane - rider.laneMeters;
    const steerDir = Math.abs(laneErr) < 0.12 ? 0 : clamp(laneErr * 1.35, -1, 1);

    inputs.set(rider.riderId, { effortMode, cadenceHz, steerDir });

    return {
      ...rider,
      aiState: nextAiState,
      targetLaneMeters: nextTargetLane,
      aiDecisionCooldownSec: nextCooldown,
    };
  });

  return { inputs, updatedRiders };
};
