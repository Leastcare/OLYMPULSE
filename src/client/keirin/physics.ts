import {
  getKeirinDifficultyConfig,
  KEIRIN_CONFIG,
  KEIRIN_PHYSICS_TUNING,
  KEIRIN_ROSTER,
} from './config.ts';
import type {
  DernyState,
  KeirinConfig,
  KeirinHudSnapshot,
  KeirinPhase,
  KeirinRaceState,
  KeirinRiderControlInput,
  KeirinRiderProfile,
  KeirinRiderState,
} from './types.ts';
import type { DifficultyId } from '../../shared/olympulse';
import { sampleVelodromeTrack } from './velodromeMath.ts';

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

export type KeirinInitOptions = {
  raceId?: string;
  difficultyId?: DifficultyId;
  seed?: number;
  playerRiderId?: string;
  config?: KeirinConfig;
};

const advanceDrivetrainAngles = (
  prevWheelRad: number,
  prevPedalRad: number,
  stepDistanceMeters: number
): { wheelAngleRad: number; pedalPhaseRad: number } => {
  const twoPi = Math.PI * 2;
  const ds = Math.max(0, stepDistanceMeters);
  const wheelDelta = ds / KEIRIN_PHYSICS_TUNING.wheelRadiusMeters;
  const crankDelta =
    (ds / KEIRIN_PHYSICS_TUNING.gearRolloutMetersPerCrank) * twoPi;
  return {
    wheelAngleRad: (prevWheelRad + wheelDelta) % twoPi,
    pedalPhaseRad: (prevPedalRad + crankDelta) % twoPi,
  };
};

const createRiderState = (
  profile: KeirinRiderProfile,
  isPlayer: boolean
): KeirinRiderState => ({
  riderId: profile.id,
  isPlayer,
  profile,
  distanceMeters: -0.6 * (profile.startSlot - 1),
  laneMeters: profile.startLaneMeters,
  laneVelocityMps: 0,
  speedMps: 0,
  accelMps2: 0,
  stamina: profile.staminaCapacity,
  effortMode: 'coast',
  cadenceHz: 0,
  draftIntensity: 0,
  leanAngleRad: 0,
  wheelAngleRad: 0,
  pedalPhaseRad: (profile.startSlot * 0.9) % (Math.PI * 2),
  bumpTimerSec: 0,
  contactCooldownSec: 0,
  contactReason: null,
  lastContactSeverity: 0,
  edgePenaltyActive: false,
  aiState: 'following-derny',
  targetLaneMeters: profile.preferredLane,
  aiDecisionCooldownSec: 0.08 * profile.startSlot,
  finished: false,
  finishRank: null,
  finishTimeMs: null,
  postFinishClockSec: 0,
  peakSpeedMps: 0,
});

export const createInitialKeirinRace = (
  options: KeirinInitOptions = {}
): KeirinRaceState => {
  const cfg = options.config ?? KEIRIN_CONFIG;
  const difficulty = getKeirinDifficultyConfig(
    options.difficultyId ?? 'intermediate'
  );
  const seed = options.seed ?? 101;
  const playerId = options.playerRiderId ?? 'rider-nova';

  const riders = KEIRIN_ROSTER.map((profile) =>
    createRiderState(profile, profile.id === playerId)
  );

  return {
    raceId: options.raceId ?? `keirin-${seed}`,
    seed,
    difficulty,
    status: 'idle',
    phase: 'pre-race',
    introRemainingSec: KEIRIN_PHYSICS_TUNING.introTotalSec,
    introTotalSec: KEIRIN_PHYSICS_TUNING.introTotalSec,
    countdownRemainingSec: KEIRIN_PHYSICS_TUNING.countdownTotalSec,
    elapsedMs: 0,
    clockSec: 0,
    derny: {
      distanceMeters: cfg.dernyStartOffsetMeters,
      laneMeters: 1.15,
      speedMps: 0,
      exiting: false,
      exited: false,
    },
    riders,
    finishedCount: 0,
    dernyExitAnnounced: false,
    winnerRiderId: null,
    finishWinnerAtMs: null,
  };
};

export const startKeirinIntro = (
  options: KeirinInitOptions = {}
): KeirinRaceState => ({
  ...createInitialKeirinRace(options),
  status: 'intro',
  phase: 'pre-race',
  introRemainingSec: KEIRIN_PHYSICS_TUNING.introTotalSec,
  introTotalSec: KEIRIN_PHYSICS_TUNING.introTotalSec,
  countdownRemainingSec: KEIRIN_PHYSICS_TUNING.fastCountdownTotalSec,
});

export const skipKeirinIntro = (race: KeirinRaceState): KeirinRaceState => {
  if (race.status !== 'intro') return race;
  return {
    ...race,
    status: 'countdown',
    introRemainingSec: 0,
    countdownRemainingSec: KEIRIN_PHYSICS_TUNING.fastCountdownTotalSec,
  };
};

export const startKeirinCountdown = (
  options: KeirinInitOptions = {}
): KeirinRaceState => ({
  ...createInitialKeirinRace(options),
  status: 'countdown',
  phase: 'pre-race',
  introRemainingSec: 0,
});

export const toggleKeirinPause = (race: KeirinRaceState): KeirinRaceState => {
  if (race.status === 'running' || race.status === 'countdown' || race.status === 'intro') {
    return { ...race, status: 'paused' };
  }
  if (race.status === 'paused') {
    const resumeStatus =
      race.introRemainingSec > 0
        ? 'intro'
        : race.countdownRemainingSec > 0
          ? 'countdown'
          : 'running';
    return { ...race, status: resumeStatus };
  }
  return race;
};

const stepDernyState = (
  derny: DernyState,
  leadDistance: number,
  dtSec: number,
  cfg: KeirinConfig
): DernyState => {
  if (derny.exited) {
    return {
      ...derny,
      speedMps: Math.max(0, derny.speedMps - 5.5 * dtSec),
      distanceMeters: derny.distanceMeters + Math.max(0, derny.speedMps * 0.4) * dtSec,
    };
  }

  const triggerDist = Math.max(derny.distanceMeters, leadDistance);
  const shouldExit =
    derny.exiting || triggerDist >= cfg.dernyExitStartMeters;

  if (!shouldExit) {
    const pacedProgress = clamp(
      derny.distanceMeters / cfg.dernyExitStartMeters,
      0,
      1
    );
    const targetSpeed =
      cfg.dernyMinSpeedMps +
      (cfg.dernyMaxSpeedMps - cfg.dernyMinSpeedMps) * pacedProgress;
    const nextSpeed =
      derny.speedMps + (targetSpeed - derny.speedMps) * (1 - Math.exp(-3.2 * dtSec));
    // Smoothly keep pacer ahead of pack when riders draft fast, without warping
    const minPacerLead = Math.max(
      derny.distanceMeters + nextSpeed * dtSec,
      leadDistance + 1.8
    );
    return {
      distanceMeters: minPacerLead,
      laneMeters: 1.15,
      speedMps: nextSpeed,
      exiting: false,
      exited: false,
    };
  }

  // Pull smoothly left inward onto Cote d'Azur inner apron cleanly off racing line
  const nextLane = Math.max(-1.25, derny.laneMeters - 2.35 * dtSec);
  const decelFactor = nextLane < 0.15 ? 4.2 : 0.8;
  const nextSpeed = Math.max(4.5, derny.speedMps - decelFactor * dtSec);
  const nextDistance = derny.distanceMeters + nextSpeed * dtSec;
  const exited =
    nextLane <= -0.65 && nextDistance >= cfg.dernyExitCompleteMeters;

  return {
    distanceMeters: nextDistance,
    laneMeters: nextLane,
    speedMps: nextSpeed,
    exiting: true,
    exited,
  };
};

/**
 * Computes slipstream drafting intensity (0..1) from riders cleanly ahead
 * and from the Derny during paced racing. Side-by-side riders earn 0 draft.
 */
export const computeRiderDraftIntensity = (
  rider: KeirinRiderState,
  allRiders: readonly KeirinRiderState[],
  derny: DernyState
): number => {
  if (rider.finished) return 0;

  let bestDraft = 0;

  // Draft off Derny while Derny remains in racing corridor
  if (!derny.exited && derny.laneMeters > 0.25) {
    const gapDist = derny.distanceMeters - rider.distanceMeters;
    const gapLane = Math.abs(derny.laneMeters - rider.laneMeters);
    if (gapDist >= 1.1 && gapDist <= 7.0 && gapLane <= 1.05) {
      const longScore = 1 - Math.abs(gapDist - 3.0) / 4.0;
      const latScore = 1 - gapLane / 1.05;
      bestDraft = Math.max(bestDraft, clamp(longScore * latScore * 0.95, 0, 1));
    }
  }

  for (const other of allRiders) {
    if (other.riderId === rider.riderId || other.finished) continue;
    const gapDist = other.distanceMeters - rider.distanceMeters;
    if (gapDist < 1.15 || gapDist > 6.4) continue;
    const gapLane = Math.abs(other.laneMeters - rider.laneMeters);
    if (gapLane > 1.05) continue;

    // Peak drafting between 1.8m and 3.8m directly behind competitor
    const distNorm =
      gapDist <= 2.8
        ? (gapDist - 1.15) / 1.65
        : 1 - (gapDist - 2.8) / 3.6;
    const latNorm = 1 - gapLane / 1.05;
    bestDraft = Math.max(bestDraft, clamp(distNorm * latNorm, 0, 1));
  }

  return bestDraft;
};

const stepRiderMotion = (
  rider: KeirinRiderState,
  input: KeirinRiderControlInput,
  derny: DernyState,
  allRiders: readonly KeirinRiderState[],
  raceElapsedMs: number,
  dtSec: number,
  cfg: KeirinConfig
): {
  nextRider: KeirinRiderState;
  justFinished: boolean;
} => {
  const prevDist = rider.distanceMeters;
  const prevLane = rider.laneMeters;
  const maxStam = rider.profile.staminaCapacity;
  const nextCooldown = Math.max(0, rider.contactCooldownSec - dtSec);
  const nextBumpTimer = Math.max(0, rider.bumpTimerSec - dtSec);
  const clearedContact =
    nextBumpTimer <= 0 && !rider.edgePenaltyActive ? null : rider.contactReason;
  const clearedSeverity =
    nextBumpTimer <= 0 && !rider.edgePenaltyActive ? 0 : rider.lastContactSeverity;

  // Natural deceleration & coordinated cool-down lane after crossing finish (no freeze!)
  if (rider.finished) {
    const targetCoastSpeed = 4.2;
    const decelRate = 0.68;
    const nextSpeed =
      rider.speedMps + (targetCoastSpeed - rider.speedMps) * (1 - Math.exp(-decelRate * dtSec));
    const accelMps2 = dtSec > 0 ? (nextSpeed - rider.speedMps) / dtSec : 0;
    const stepDist = Math.max(0, nextSpeed * dtSec);
    const nextDist = prevDist + stepDist;
    const rankOffset = ((rider.finishRank ?? 1) - 1) * 0.68;
    const rolloutLane = clamp(
      1.35 + rankOffset,
      cfg.minSafeLaneMeters + 0.2,
      cfg.maxSafeLaneMeters - 0.3
    );
    const nextLane =
      prevLane + (rolloutLane - prevLane) * (1 - Math.exp(-1.15 * dtSec));
    const nextLaneVel = rider.laneVelocityMps * Math.exp(-3.2 * dtSec);
    const pose = sampleVelodromeTrack(nextDist, nextLane, cfg);
    const drivetrain = advanceDrivetrainAngles(
      rider.wheelAngleRad,
      rider.pedalPhaseRad,
      stepDist
    );
    const smoothLean =
      rider.leanAngleRad +
      (pose.bankAngleRad * 0.68 - rider.leanAngleRad) * (1 - Math.exp(-6.5 * dtSec));

    return {
      justFinished: false,
      nextRider: {
        ...rider,
        distanceMeters: nextDist,
        laneMeters: nextLane,
        laneVelocityMps: nextLaneVel,
        speedMps: nextSpeed,
        accelMps2,
        effortMode: 'coast',
        draftIntensity: 0,
        leanAngleRad: smoothLean,
        wheelAngleRad: drivetrain.wheelAngleRad,
        pedalPhaseRad: drivetrain.pedalPhaseRad,
        bumpTimerSec: nextBumpTimer,
        contactCooldownSec: nextCooldown,
        contactReason: null,
        lastContactSeverity: 0,
        postFinishClockSec: rider.postFinishClockSec + dtSec,
      },
    };
  }

  const draft = computeRiderDraftIntensity(rider, allRiders, derny);
  const staminaRatio = clamp(rider.stamina / maxStam, 0, 1);
  const isLowStamina = staminaRatio < KEIRIN_PHYSICS_TUNING.lowStaminaThresholdRatio;

  // Stamina update
  let nextStamina = rider.stamina;
  const draftRecovery = draft * KEIRIN_PHYSICS_TUNING.draftRecoveryBonusPerSec;
  if (input.effortMode === 'sprint') {
    const drainScale = 1 - draft * 0.25;
    nextStamina -=
      KEIRIN_PHYSICS_TUNING.sprintStaminaDrainPerSec * drainScale * dtSec;
  } else if (input.effortMode === 'accelerate') {
    const netAccelDrain = Math.max(
      0,
      KEIRIN_PHYSICS_TUNING.accelerateStaminaDrainPerSec - draftRecovery * 0.65
    );
    nextStamina -= netAccelDrain * dtSec;
  } else if (input.effortMode === 'cruise') {
    nextStamina +=
      (KEIRIN_PHYSICS_TUNING.cruiseStaminaRecoveryPerSec *
        rider.profile.staminaRecovery +
        draftRecovery) *
      dtSec;
  } else {
    nextStamina +=
      (KEIRIN_PHYSICS_TUNING.coastStaminaRecoveryPerSec *
        rider.profile.staminaRecovery +
        draftRecovery) *
      dtSec;
  }
  nextStamina = clamp(nextStamina, 0, maxStam);

  // Target speed & propulsion response
  const effectiveSprintFactor = isLowStamina
    ? KEIRIN_PHYSICS_TUNING.lowStaminaSprintPenalty
    : 0.72 + 0.28 * staminaRatio;

  let targetSpeed: number;
  let accelRate: number;

  if (input.effortMode === 'sprint') {
    const topEnd =
      rider.profile.maxSpeed *
      rider.profile.sprintPower *
      (isLowStamina ? 0.82 : 1);
    const effectiveCadenceHz = input.cadenceHz > 0.1 ? input.cadenceHz : 4.4;
    const cadenceFactor = clamp((effectiveCadenceHz - 2.3) / 2.3, 0.58, 1.02);
    targetSpeed =
      KEIRIN_PHYSICS_TUNING.cruiseBaseSpeedMps +
      (topEnd - KEIRIN_PHYSICS_TUNING.cruiseBaseSpeedMps) *
        effectiveSprintFactor *
        cadenceFactor;
    accelRate =
      (KEIRIN_PHYSICS_TUNING.baseAccelResponse +
        Math.max(2.5, effectiveCadenceHz) * KEIRIN_PHYSICS_TUNING.tapAccelBonusPerHz * 0.6) *
      rider.profile.acceleration *
      (isLowStamina ? 0.65 : 1.08);
  } else if (input.effortMode === 'accelerate') {
    targetSpeed = Math.min(
      rider.profile.maxSpeed * 0.93,
      KEIRIN_PHYSICS_TUNING.cruiseBaseSpeedMps + clamp(input.cadenceHz, 0.6, 3.3) * 1.18
    );
    accelRate =
      (KEIRIN_PHYSICS_TUNING.baseAccelResponse * 1.18 +
        input.cadenceHz * KEIRIN_PHYSICS_TUNING.tapAccelBonusPerHz * 0.68) *
      rider.profile.acceleration;
  } else if (input.effortMode === 'cruise') {
    targetSpeed = Math.min(
      rider.profile.maxSpeed * 0.84,
      KEIRIN_PHYSICS_TUNING.cruiseBaseSpeedMps + draft * 0.65
    );
    accelRate = 2.35;
  } else {
    const dragDecel =
      KEIRIN_PHYSICS_TUNING.coastDecelRate *
      (1 - KEIRIN_PHYSICS_TUNING.maxDraftDragReduction * draft);
    targetSpeed = Math.max(4.5, rider.speedMps - dragDecel * dtSec);
    accelRate = 2.0;
  }

  // Aero drag resistance scaled smoothly (reduced when drafting cleanly!)
  const aeroDrag =
    rider.speedMps *
    rider.speedMps *
    KEIRIN_PHYSICS_TUNING.airDragScale *
    (1 - KEIRIN_PHYSICS_TUNING.maxDraftDragReduction * draft);

  let nextSpeed =
    rider.speedMps +
    ((targetSpeed - rider.speedMps) * clamp(accelRate * dtSec, 0, 1) -
      aeroDrag * dtSec);

  // Smooth lateral steering & track-edge constraints
  const targetLaneVel = clamp(input.steerDir, -1, 1) * KEIRIN_PHYSICS_TUNING.steerSpeedMps;
  const nextLaneVel =
    rider.laneVelocityMps +
    (targetLaneVel - rider.laneVelocityMps) * (1 - Math.exp(-9.5 * dtSec));
  let nextLane = prevLane + nextLaneVel * dtSec;
  let edgePenaltyActive = false;

  if (nextLane < cfg.minSafeLaneMeters) {
    nextLane = cfg.minSafeLaneMeters;
    edgePenaltyActive = true;
  } else if (nextLane > cfg.maxSafeLaneMeters) {
    nextLane = cfg.maxSafeLaneMeters;
    edgePenaltyActive = true;
  }

  if (edgePenaltyActive) {
    nextSpeed *= Math.pow(KEIRIN_PHYSICS_TUNING.edgeSpeedPenaltyFactor, dtSec * 8);
  }

  // Banking potential-to-kinetic energy exchange (diving down high bank gains carry!)
  const prevPose = sampleVelodromeTrack(prevDist, prevLane, cfg);
  const provisionalDist = prevDist + nextSpeed * dtSec;
  const nextPose = sampleVelodromeTrack(provisionalDist, nextLane, cfg);
  const climbDelta = nextPose.y - prevPose.y;
  nextSpeed = Math.max(
    4.0,
    nextSpeed - climbDelta * KEIRIN_PHYSICS_TUNING.bankElevationExchangeFactor
  );

  // Soft progressive Derny pacing buffer (no sudden brick-wall velocity clip!)
  const pacerActive = !derny.exiting && !derny.exited;
  if (pacerActive) {
    const projectedGap = derny.distanceMeters - (prevDist + nextSpeed * dtSec);
    if (projectedGap < KEIRIN_PHYSICS_TUNING.dernySoftBufferMeters) {
      const bufferRatio = clamp(
        (projectedGap - KEIRIN_PHYSICS_TUNING.dernyHardFloorMeters) /
          (KEIRIN_PHYSICS_TUNING.dernySoftBufferMeters -
            KEIRIN_PHYSICS_TUNING.dernyHardFloorMeters),
        0,
        1
      );
      const softCap = derny.speedMps * (0.985 + 0.055 * bufferRatio);
      if (nextSpeed > softCap) {
        nextSpeed =
          nextSpeed + (softCap - nextSpeed) * clamp(dtSec * 8.5, 0, 1);
      }
    }
  }

  nextSpeed = clamp(nextSpeed, 0, rider.profile.maxSpeed * 1.12);
  let nextDist = prevDist + nextSpeed * dtSec;
  if (pacerActive && nextDist > derny.distanceMeters - KEIRIN_PHYSICS_TUNING.dernyHardFloorMeters) {
    nextDist = derny.distanceMeters - KEIRIN_PHYSICS_TUNING.dernyHardFloorMeters;
  }

  const stepDistance = Math.max(0, nextDist - prevDist);
  const trackPose = sampleVelodromeTrack(nextDist, nextLane, cfg);
  const bumpWobble =
    nextBumpTimer > 0
      ? Math.sin(nextBumpTimer * 28) * 0.14 * Math.max(0.35, clearedSeverity)
      : 0;
  const targetLean =
    trackPose.bankAngleRad + nextLaneVel * 0.072 + bumpWobble;
  const leanAngleRad =
    rider.leanAngleRad +
    (targetLean - rider.leanAngleRad) * (1 - Math.exp(-12 * dtSec));

  const drivetrain = advanceDrivetrainAngles(
    rider.wheelAngleRad,
    rider.pedalPhaseRad,
    stepDistance
  );

  const accelMps2 = dtSec > 0 ? (nextSpeed - rider.speedMps) / dtSec : 0;
  const nextContactReason = edgePenaltyActive ? 'apron-edge' : clearedContact;
  const nextContactSeverity = edgePenaltyActive ? 0.35 : clearedSeverity;

  // Finish line check & exact crossing time interpolation
  if (nextDist >= cfg.totalDistanceMeters) {
    const stepDelta = nextDist - prevDist;
    const frac =
      stepDelta > 0
        ? clamp((cfg.totalDistanceMeters - prevDist) / stepDelta, 0, 1)
        : 1;
    const finishTimeMs = raceElapsedMs + frac * dtSec * 1000;

    return {
      justFinished: true,
      nextRider: {
        ...rider,
        distanceMeters: nextDist,
        laneMeters: nextLane,
        laneVelocityMps: nextLaneVel,
        speedMps: nextSpeed,
        accelMps2,
        stamina: nextStamina,
        effortMode: input.effortMode,
        cadenceHz: input.cadenceHz,
        draftIntensity: 0,
        leanAngleRad,
        wheelAngleRad: drivetrain.wheelAngleRad,
        pedalPhaseRad: drivetrain.pedalPhaseRad,
        bumpTimerSec: nextBumpTimer,
        contactCooldownSec: nextCooldown,
        contactReason: null,
        lastContactSeverity: 0,
        edgePenaltyActive,
        aiState: 'finished',
        finished: true,
        finishTimeMs,
        postFinishClockSec: 0,
        peakSpeedMps: Math.max(rider.peakSpeedMps, nextSpeed),
      },
    };
  }

  return {
    justFinished: false,
    nextRider: {
      ...rider,
      distanceMeters: nextDist,
      laneMeters: nextLane,
      laneVelocityMps: nextLaneVel,
      speedMps: nextSpeed,
      accelMps2,
      stamina: nextStamina,
      effortMode: input.effortMode,
      cadenceHz: input.cadenceHz,
      draftIntensity: draft,
      leanAngleRad,
      wheelAngleRad: drivetrain.wheelAngleRad,
      pedalPhaseRad: drivetrain.pedalPhaseRad,
      bumpTimerSec: nextBumpTimer,
      contactCooldownSec: nextCooldown,
      contactReason: nextContactReason,
      lastContactSeverity: nextContactSeverity,
      edgePenaltyActive,
      peakSpeedMps: Math.max(rider.peakSpeedMps, nextSpeed),
    },
  };
};

const resolveRiderCollisions = (
  riders: KeirinRiderState[],
  dtSec: number,
  cfg: KeirinConfig
): void => {
  const longRange = KEIRIN_PHYSICS_TUNING.collisionLongitudinalRangeMeters;
  const rearThreshold = KEIRIN_PHYSICS_TUNING.collisionRearOverlapThresholdMeters;
  const latLimit = KEIRIN_PHYSICS_TUNING.collisionLateralRangeMeters;

  for (let i = 0; i < riders.length; i++) {
    for (let j = i + 1; j < riders.length; j++) {
      const a = riders[i];
      const b = riders[j];
      if (!a || !b || a.finished || b.finished) continue;

      const dLong = a.distanceMeters - b.distanceMeters;
      if (Math.abs(dLong) >= longRange) continue;

      const dLat = a.laneMeters - b.laneMeters;
      const absLat = Math.abs(dLat);
      if (absLat >= latLimit) continue;

      const overlapFrac = clamp((latLimit - absLat) / latLimit, 0.05, 1);
      const sign =
        dLat === 0
          ? a.laneVelocityMps !== b.laneVelocityMps
            ? Math.sign(a.laneVelocityMps - b.laneVelocityMps)
            : a.riderId < b.riderId
              ? -1
              : 1
          : Math.sign(dLat);

      const push = clamp(
        (latLimit - absLat) * 0.56 +
          KEIRIN_PHYSICS_TUNING.collisionSeparationStrength * dtSec * 0.24,
        0.025,
        0.38
      );

      a.laneMeters = clamp(
        a.laneMeters + sign * push,
        cfg.minSafeLaneMeters,
        cfg.maxSafeLaneMeters
      );
      b.laneMeters = clamp(
        b.laneMeters - sign * push,
        cfg.minSafeLaneMeters,
        cfg.maxSafeLaneMeters
      );

      // Apply directional, severity-proportional speed loss respecting contact cooldown
      if (overlapFrac < 0.14) continue;
      const canPenalizeA = a.contactCooldownSec <= 0;
      const canPenalizeB = b.contactCooldownSec <= 0;

      if (Math.abs(dLong) >= rearThreshold) {
        // Directional rear-wheel overlap: trailing rider loses noticeably more momentum
        const trailing = dLong < 0 ? a : b;
        const leading = dLong < 0 ? b : a;
        const trailCooldownReady = dLong < 0 ? canPenalizeA : canPenalizeB;
        const closingSpeed = Math.max(0, trailing.speedMps - leading.speedMps);
        const severity = clamp(
          0.25 + overlapFrac * 0.45 + closingSpeed * 0.14,
          0.2,
          1.0
        );

        if (trailCooldownReady) {
          const lossScale =
            1 - (1 - KEIRIN_PHYSICS_TUNING.collisionRearBumpDamp) * severity;
          trailing.speedMps *= lossScale;
          trailing.bumpTimerSec = Math.max(
            trailing.bumpTimerSec,
            0.22 + severity * 0.18
          );
          trailing.contactCooldownSec = KEIRIN_PHYSICS_TUNING.collisionCooldownSec;
          trailing.contactReason = 'rear-wheel';
          trailing.lastContactSeverity = severity;
          leading.speedMps *= 0.994;
        }
      } else {
        // Side-by-side shoulder / bar rub: scaled by lateral closing velocity + overlap
        const latClosing = Math.abs(a.laneVelocityMps - b.laneVelocityMps);
        const severity = clamp(overlapFrac * 0.52 + latClosing * 0.18, 0.12, 1.0);
        const minDamp = KEIRIN_PHYSICS_TUNING.collisionMinorBrushDamp;
        const maxDamp = KEIRIN_PHYSICS_TUNING.collisionHardRubDamp;
        const dampFactor = minDamp + (maxDamp - minDamp) * severity;

        if (canPenalizeA) {
          a.speedMps *= dampFactor;
          a.contactCooldownSec = KEIRIN_PHYSICS_TUNING.collisionCooldownSec;
          if (severity >= 0.28) {
            a.bumpTimerSec = Math.max(a.bumpTimerSec, 0.18 + severity * 0.16);
            a.contactReason = 'side-rub';
            a.lastContactSeverity = severity;
          }
        }
        if (canPenalizeB) {
          b.speedMps *= dampFactor;
          b.contactCooldownSec = KEIRIN_PHYSICS_TUNING.collisionCooldownSec;
          if (severity >= 0.28) {
            b.bumpTimerSec = Math.max(b.bumpTimerSec, 0.18 + severity * 0.16);
            b.contactReason = 'side-rub';
            b.lastContactSeverity = severity;
          }
        }
      }
    }
  }
};

export const stepKeirinRaceState = (
  prev: KeirinRaceState,
  inputsByRiderId: ReadonlyMap<string, KeirinRiderControlInput>,
  rawDtSec: number,
  cfg: KeirinConfig = KEIRIN_CONFIG
): KeirinRaceState => {
  if (prev.status === 'idle' || prev.status === 'paused') {
    return prev;
  }

  const dtSec = clamp(rawDtSec, 0, 0.05);
  if (dtSec <= 0) return prev;

  if (prev.status === 'intro') {
    const nextIntro = prev.introRemainingSec - dtSec;
    if (nextIntro > 0) {
      return {
        ...prev,
        introRemainingSec: nextIntro,
        clockSec: prev.clockSec + dtSec,
      };
    }
    return {
      ...prev,
      status: 'countdown',
      introRemainingSec: 0,
      countdownRemainingSec:
        prev.countdownRemainingSec > 0
          ? prev.countdownRemainingSec
          : KEIRIN_PHYSICS_TUNING.fastCountdownTotalSec,
      clockSec: prev.clockSec + dtSec,
    };
  }

  if (prev.status === 'countdown') {
    const nextCountdown = prev.countdownRemainingSec - dtSec;
    if (nextCountdown > 0) {
      return {
        ...prev,
        countdownRemainingSec: nextCountdown,
        clockSec: prev.clockSec + dtSec,
      };
    }

    return {
      ...prev,
      status: 'running',
      phase: 'paced',
      countdownRemainingSec: 0,
      derny: {
        ...prev.derny,
        speedMps: cfg.dernyMinSpeedMps * 0.85,
      },
      riders: prev.riders.map((r) => ({
        ...r,
        speedMps: 7.5,
      })),
    };
  }

  const leadDist = prev.riders.reduce(
    (max, r) => (r.distanceMeters > max ? r.distanceMeters : max),
    0
  );
  const nextDerny = stepDernyState(prev.derny, leadDist, dtSec, cfg);

  let nextPhase: KeirinPhase;
  if (nextDerny.exited) {
    nextPhase = 'sprint';
  } else if (nextDerny.exiting) {
    nextPhase = 'derny-exit';
  } else {
    nextPhase = 'paced';
  }

  const nextRiders: KeirinRiderState[] = [];
  const newlyFinishedIndices: number[] = [];

  for (let i = 0; i < prev.riders.length; i++) {
    const r = prev.riders[i];
    if (!r) continue;
    const ctrl = inputsByRiderId.get(r.riderId) ?? {
      effortMode: 'cruise',
      cadenceHz: 0,
      steerDir: 0,
    };
    const res = stepRiderMotion(
      r,
      ctrl,
      nextDerny,
      prev.riders,
      prev.elapsedMs,
      dtSec,
      cfg
    );
    nextRiders.push(res.nextRider);
    if (res.justFinished) {
      newlyFinishedIndices.push(i);
    }
  }

  resolveRiderCollisions(nextRiders, dtSec, cfg);

  // Assign immutable sequential finish ranks ordered cleanly by exact crossing finishTimeMs
  let finishedCount = prev.finishedCount;
  let winnerRiderId = prev.winnerRiderId;
  let finishWinnerAtMs = prev.finishWinnerAtMs;
  if (newlyFinishedIndices.length > 0) {
    newlyFinishedIndices.sort((idxA, idxB) => {
      const timeA = nextRiders[idxA]?.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
      const timeB = nextRiders[idxB]?.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
      return timeA - timeB;
    });
    for (const idx of newlyFinishedIndices) {
      const fin = nextRiders[idx];
      if (!fin) continue;
      finishedCount += 1;
      fin.finishRank = finishedCount;
      if (finishedCount === 1 && !winnerRiderId) {
        winnerRiderId = fin.riderId;
        finishWinnerAtMs = fin.finishTimeMs ?? prev.elapsedMs;
      }
    }
  }

  const allFinished = finishedCount >= nextRiders.length;
  const nextStatus = allFinished ? 'finished' : 'running';
  if (allFinished) {
    nextPhase = 'finished';
  }

  // Keep elapsedMs frozen once all finish, while clockSec continues driving smooth rollout & celebration!
  return {
    ...prev,
    status: nextStatus,
    phase: nextPhase,
    elapsedMs: prev.status === 'finished' ? prev.elapsedMs : prev.elapsedMs + dtSec * 1000,
    clockSec: prev.clockSec + dtSec,
    derny: nextDerny,
    riders: nextRiders,
    finishedCount,
    dernyExitAnnounced: prev.dernyExitAnnounced || nextDerny.exiting,
    winnerRiderId,
    finishWinnerAtMs,
  };
};

export const sortKeirinStandings = (
  riders: readonly KeirinRiderState[]
): readonly KeirinRiderState[] =>
  [...riders].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishRank ?? 99) - (b.finishRank ?? 99);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.distanceMeters - a.distanceMeters;
  });

export const toKeirinHudSnapshot = (
  race: KeirinRaceState,
  cfg: KeirinConfig = KEIRIN_CONFIG
): KeirinHudSnapshot => {
  const ordered = sortKeirinStandings(race.riders);
  const rankById = new Map<string, number>();
  ordered.forEach((r, idx) => rankById.set(r.riderId, idx + 1));

  const player = race.riders.find((r) => r.isPlayer) ?? race.riders[0];
  const playerPos = player ? (rankById.get(player.riderId) ?? 1) : 1;
  const distClamped = clamp(player?.distanceMeters ?? 0, 0, cfg.totalDistanceMeters);
  const currentLap = Math.min(
    cfg.totalLaps,
    Math.floor(distClamped / cfg.lapLengthMeters) + 1
  );

  // Determine intro spotlight rider during pre-race broadcast roll-call
  let introFocusRiderId: string | null = null;
  if (race.status === 'intro' && race.introTotalSec > 0) {
    const introElapsed = race.introTotalSec - race.introRemainingSec;
    if (introElapsed >= 1.5 && introElapsed < 4.3) {
      const rivals = race.riders.filter((r) => !r.isPlayer);
      const rivalIdx = Math.min(
        Math.max(0, rivals.length - 1),
        Math.floor(((introElapsed - 1.5) / 2.8) * rivals.length)
      );
      introFocusRiderId = rivals[rivalIdx]?.riderId ?? null;
    } else if (introElapsed >= 4.3) {
      introFocusRiderId = player?.riderId ?? null;
    }
  }

  const winner =
    (race.winnerRiderId
      ? race.riders.find((r) => r.riderId === race.winnerRiderId)
      : undefined) ?? null;
  const finishWinnerElapsedSec =
    winner?.finished ? winner.postFinishClockSec : 0;

  return {
    status: race.status,
    phase: race.phase,
    difficultyId: race.difficulty.id,
    difficultyName: race.difficulty.displayName,
    countdownValue: Math.ceil(race.countdownRemainingSec),
    elapsedMs: player?.finishTimeMs ?? race.elapsedMs,
    playerPosition: playerPos,
    totalRiders: race.riders.length,
    playerSpeedKmh: Math.round((player?.speedMps ?? 0) * 3.6),
    playerAccelMps2: player?.accelMps2 ?? 0,
    playerStaminaRatio: player
      ? clamp(player.stamina / player.profile.staminaCapacity, 0, 1)
      : 1,
    playerEffortMode: player?.effortMode ?? 'coast',
    playerIsDrafting: (player?.draftIntensity ?? 0) > 0.25,
    playerContactReason: player?.contactReason ?? null,
    playerContactSeverity: player?.lastContactSeverity ?? 0,
    playerBumpActive: (player?.bumpTimerSec ?? 0) > 0,
    introRemainingSec: race.introRemainingSec,
    introTotalSec: race.introTotalSec,
    introFocusRiderId,
    finishWinnerElapsedSec,
    playerFinished: player?.finished ?? false,
    distanceRemainingMeters: Math.max(
      0,
      Math.ceil(cfg.totalDistanceMeters - distClamped)
    ),
    progressRatio: distClamped / cfg.totalDistanceMeters,
    currentLap,
    totalLaps: cfg.totalLaps,
    dernyExiting: race.derny.exiting,
    dernyExited: race.derny.exited,
    standings: ordered.map((r, idx) => ({
      riderId: r.riderId,
      displayName: r.profile.displayName,
      teamCode: r.profile.teamCode,
      bibNumber: r.profile.bibNumber,
      primaryColor: r.profile.primaryColor,
      isPlayer: r.isPlayer,
      liveRank: idx + 1,
      distanceMeters: r.distanceMeters,
      speedKmh: Math.round(r.speedMps * 3.6),
      finished: r.finished,
      finishRank: r.finishRank,
      finishTimeMs: r.finishTimeMs,
    })),
  };
};
