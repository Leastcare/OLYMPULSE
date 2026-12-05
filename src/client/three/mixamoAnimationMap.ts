import { getLaneCenterX } from './buildStadium.ts';
import type {
  AthletePose,
  CountdownStep,
  RacerRenderState,
  RaceRenderSnapshot,
} from '../types/sprint';

export type MixamoClipName =
  | 'breathing_idle'
  | 'crouched_to_sprinting'
  | 'defeated'
  | 'falling'
  | 'falling_down'
  | 'fast_run'
  | 'happy_idle'
  | 'injured_idle'
  | 'jogging'
  | 'neutral_idle'
  | 'sad_idle'
  | 'sad_idle_kick'
  | 'salsa_dancing'
  | 'slow_run'
  | 'sprint'
  | 'standard_run'
  | 'standing_idle'
  | 'victory'
  | 'walking';

export const REQUIRED_ROSTER_CLIPS: readonly MixamoClipName[] = [
  'breathing_idle',
  'crouched_to_sprinting',
  'defeated',
  'falling',
  'fast_run',
  'happy_idle',
  'jogging',
  'sad_idle',
  'sad_idle_kick',
  'salsa_dancing',
  'slow_run',
  'sprint',
  'standard_run',
  'standing_idle',
  'victory',
  'walking',
];

export const REQUIRED_MIXAMO_CLIPS: readonly MixamoClipName[] = [
  'breathing_idle',
  'crouched_to_sprinting',
  'falling',
  'fast_run',
  'happy_idle',
  'jogging',
  'slow_run',
  'sprint',
  'standard_run',
  'standing_idle',
  'victory',
];

const LOCOMOTION_CLIPS: ReadonlySet<MixamoClipName> = new Set([
  'sprint',
  'fast_run',
  'standard_run',
  'slow_run',
  'jogging',
  'walking',
]);

export type RunTier = 'fast' | 'standard' | 'slow';

export type AthleteAnimMachineState = {
  activeClip: MixamoClipName;
  prevPose: AthletePose;
  prevStatus: RaceRenderSnapshot['status'];
  runTier: RunTier;
  blockLaunchRemainingSec: number;
  finishCooldownRemainingSec: number;
  finishedAgeSec: number;
  allFinishedAgeSec: number;
  lockedFinishRank: number | null;
};

export type PostFinishTransformState = {
  x: number;
  z: number;
  yawRad: number;
  isWalkingToTarget: boolean;
};

export type PostFinishLineupSlot = {
  targetX: number;
  targetZ: number;
};

export type AnimationCommand = {
  clip: MixamoClipName;
  loopMode: 'repeat' | 'once';
  timeScale: number;
  crossFadeDurationSec: number;
  paused: boolean;
  holdTimeSec: number | null;
  syncCyclePhase: boolean;
  burstGlow: number;
};

export type ResolvedAnimationCommand = {
  clip: MixamoClipName;
  timeScale: number;
  stumbleTilt: boolean;
};

/**
 * Resolves the requested animation clip against the active bundle's clips so both the
 * expanded 16-clip roster library and the legacy X Bot fallback drive all states cleanly.
 */
export const resolveAvailableAnimationCommand = (
  cmd: AnimationCommand,
  availableClips: { has: (clip: MixamoClipName) => boolean }
): ResolvedAnimationCommand => {
  if (availableClips.has(cmd.clip)) {
    return {
      clip: cmd.clip,
      timeScale: cmd.timeScale,
      stumbleTilt: false,
    };
  }

  if (cmd.clip === 'falling' && availableClips.has('slow_run')) {
    return {
      clip: 'slow_run',
      timeScale: 1.35,
      stumbleTilt: true,
    };
  }

  if (cmd.clip === 'walking') {
    if (availableClips.has('jogging')) {
      return {
        clip: 'jogging',
        timeScale: Math.max(0.65, cmd.timeScale * 0.72),
        stumbleTilt: false,
      };
    }
    if (availableClips.has('slow_run')) {
      return {
        clip: 'slow_run',
        timeScale: Math.max(0.65, cmd.timeScale * 0.72),
        stumbleTilt: false,
      };
    }
  }

  if (cmd.clip === 'jogging' && availableClips.has('slow_run')) {
    return {
      clip: 'slow_run',
      timeScale: Math.max(0.72, cmd.timeScale * 0.85),
      stumbleTilt: false,
    };
  }

  if (cmd.clip === 'salsa_dancing') {
    if (availableClips.has('happy_idle')) {
      return {
        clip: 'happy_idle',
        timeScale: 1,
        stumbleTilt: false,
      };
    }
    if (availableClips.has('victory')) {
      return {
        clip: 'victory',
        timeScale: 1,
        stumbleTilt: false,
      };
    }
  }

  if (
    (cmd.clip === 'sad_idle_kick' || cmd.clip === 'defeated') &&
    availableClips.has('sad_idle')
  ) {
    return {
      clip: 'sad_idle',
      timeScale: 1,
      stumbleTilt: false,
    };
  }

  if (
    (cmd.clip === 'sad_idle' ||
      cmd.clip === 'sad_idle_kick' ||
      cmd.clip === 'defeated') &&
    availableClips.has('breathing_idle')
  ) {
    return {
      clip: 'breathing_idle',
      timeScale: 1.15,
      stumbleTilt: false,
    };
  }

  if (cmd.clip === 'happy_idle' && availableClips.has('standing_idle')) {
    return {
      clip: 'standing_idle',
      timeScale: 1,
      stumbleTilt: false,
    };
  }

  const safeFallback: MixamoClipName = availableClips.has('standing_idle')
    ? 'standing_idle'
    : 'breathing_idle';

  return {
    clip: safeFallback,
    timeScale: 1,
    stumbleTilt: false,
  };
};

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

export const isLocomotionClip = (clip: MixamoClipName): boolean =>
  LOCOMOTION_CLIPS.has(clip);

export const createInitialAnimMachineState = (): AthleteAnimMachineState => ({
  activeClip: 'breathing_idle',
  prevPose: 'blocks',
  prevStatus: 'idle',
  runTier: 'standard',
  blockLaunchRemainingSec: 0,
  finishCooldownRemainingSec: 0,
  finishedAgeSec: 0,
  allFinishedAgeSec: 0,
  lockedFinishRank: null,
});

const resolveRunTier = (speedRatio: number, prevTier: RunTier): RunTier => {
  if (prevTier === 'fast') {
    if (speedRatio < 0.45) return 'slow';
    if (speedRatio < 0.59) return 'standard';
    return 'fast';
  }
  if (prevTier === 'standard') {
    if (speedRatio >= 0.63) return 'fast';
    if (speedRatio < 0.45) return 'slow';
    return 'standard';
  }
  if (speedRatio >= 0.63) return 'fast';
  if (speedRatio >= 0.49) return 'standard';
  return 'slow';
};

/** Computes authoritative finish standing across finished/in-flight racers, tie-broken by lane. */
export const getAuthoritativeFinishRank = (
  racerId: string,
  racers: readonly RacerRenderState[]
): number => {
  const sorted = [...racers].sort((a, b) => {
    if (a.finished && b.finished) {
      const timeDiff = (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
      return timeDiff !== 0 ? timeDiff : a.lane - b.lane;
    }
    if (a.finished !== b.finished) {
      return a.finished ? -1 : 1;
    }
    const distDiff = b.distanceMeters - a.distanceMeters;
    return distDiff !== 0 ? distDiff : a.lane - b.lane;
  });
  const index = sorted.findIndex((entry) => entry.racerId === racerId);
  return index >= 0 ? index + 1 : 1;
};

const clipForRunTier = (tier: RunTier): MixamoClipName => {
  if (tier === 'fast') return 'fast_run';
  if (tier === 'standard') return 'standard_run';
  return 'slow_run';
};

// Staggered post-finish timing offsets per lane so all 4 athletes transition naturally without lockstep
const getFinishStaggerSec = (lane: number): number => ((lane - 1) * 0.22) % 0.72;

const stepPostFinishCommand = (
  state: AthleteAnimMachineState,
  racer: RacerRenderState,
  prevClip: MixamoClipName,
  cadenceBias: number
): AnimationCommand => {
  const rank = state.lockedFinishRank ?? 1;
  const age = state.finishedAgeSec;
  const walkEndSec = rank === 1 ? 1.85 : 2.0 + getFinishStaggerSec(racer.lane);

  // 1. High-momentum post-tape deceleration jog -> smooth walk to zero velocity
  if (age < 0.72) {
    const jogScale = clamp(1.08 - (age / 0.72) * 0.22, 0.82, 1.12);
    state.activeClip = 'jogging';
    return {
      clip: 'jogging',
      loopMode: 'repeat',
      timeScale: jogScale * cadenceBias,
      crossFadeDurationSec: 0.26,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: isLocomotionClip(prevClip),
      burstGlow: 0,
    };
  }

  if (age < walkEndSec) {
    const walkFrac = clamp((age - 0.72) / Math.max(0.4, walkEndSec - 0.72), 0, 1);
    const walkScale = clamp(1.02 - walkFrac * 0.3, 0.68, 1.05);
    state.activeClip = 'walking';
    return {
      clip: 'walking',
      loopMode: 'repeat',
      timeScale: walkScale,
      crossFadeDurationSec: 0.3,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: isLocomotionClip(prevClip),
      burstGlow: 0,
    };
  }

  const reactAge = age - walkEndSec;

  // 2. First place (Winner): Victory -> bounded celebratory Salsa Dancing -> Happy Idle
  if (rank === 1) {
    if (reactAge < 4.6) {
      state.activeClip = 'victory';
      return {
        clip: 'victory',
        loopMode: 'once',
        timeScale: 1,
        crossFadeDurationSec: 0.36,
        paused: false,
        holdTimeSec: null,
        syncCyclePhase: false,
        burstGlow: 0,
      };
    }

    if (reactAge < 8.15) {
      state.activeClip = 'salsa_dancing';
      return {
        clip: 'salsa_dancing',
        loopMode: 'once',
        timeScale: 1,
        crossFadeDurationSec: 0.36,
        paused: false,
        holdTimeSec: null,
        syncCyclePhase: false,
        burstGlow: 0,
      };
    }

    state.activeClip = 'happy_idle';
    return {
      clip: 'happy_idle',
      loopMode: 'repeat',
      timeScale: 1,
      crossFadeDurationSec: 0.42,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  // 3. Second place: Frustrated ground-kick (Sad Idle (1)) -> Breathing Idle -> Sad Idle
  if (rank === 2) {
    if (reactAge < 3.0) {
      state.activeClip = 'sad_idle_kick';
      return {
        clip: 'sad_idle_kick',
        loopMode: 'once',
        timeScale: 1,
        crossFadeDurationSec: 0.35,
        paused: false,
        holdTimeSec: null,
        syncCyclePhase: false,
        burstGlow: 0,
      };
    }
    if (reactAge < 7.2) {
      state.activeClip = 'breathing_idle';
      return {
        clip: 'breathing_idle',
        loopMode: 'repeat',
        timeScale: 1.2,
        crossFadeDurationSec: 0.4,
        paused: false,
        holdTimeSec: null,
        syncCyclePhase: false,
        burstGlow: 0,
      };
    }
    state.activeClip = 'sad_idle';
    return {
      clip: 'sad_idle',
      loopMode: 'repeat',
      timeScale: 0.95,
      crossFadeDurationSec: 0.45,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  // 4. Third place: Defeated reaction -> heavy Breathing Idle recovery
  if (rank === 3) {
    if (reactAge < 6.4) {
      state.activeClip = 'defeated';
      return {
        clip: 'defeated',
        loopMode: 'once',
        timeScale: 1,
        crossFadeDurationSec: 0.35,
        paused: false,
        holdTimeSec: null,
        syncCyclePhase: false,
        burstGlow: 0,
      };
    }
    state.activeClip = 'breathing_idle';
    return {
      clip: 'breathing_idle',
      loopMode: 'repeat',
      timeScale: 1.15,
      crossFadeDurationSec: 0.45,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  // 5. Fourth place: Sad Idle -> Breathing Idle -> calm Standing Idle recovery
  if (reactAge < 3.8) {
    state.activeClip = 'sad_idle';
    return {
      clip: 'sad_idle',
      loopMode: 'repeat',
      timeScale: 1,
      crossFadeDurationSec: 0.35,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }
  if (reactAge < 8.4) {
    state.activeClip = 'breathing_idle';
    return {
      clip: 'breathing_idle',
      loopMode: 'repeat',
      timeScale: 1.22,
      crossFadeDurationSec: 0.42,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }
  state.activeClip = 'standing_idle';
  return {
    clip: 'standing_idle',
    loopMode: 'repeat',
    timeScale: 1,
    crossFadeDurationSec: 0.45,
    paused: false,
    holdTimeSec: null,
    syncCyclePhase: false,
    burstGlow: 0,
  };
};

export const stepAthleteAnimationState = (
  state: AthleteAnimMachineState,
  racer: RacerRenderState,
  snapshot: RaceRenderSnapshot,
  dtSec: number,
  cadenceBias = 1.0
): AnimationCommand => {
  const stepDt = clamp(dtSec, 0, 0.1);
  const runTier = resolveRunTier(racer.speedRatio, state.runTier);
  state.runTier = runTier;

  // Detect leaving blocks cleanly (without stumbling) -> play crouch-to-sprint drive
  const leftBlocksCleanly =
    state.prevPose === 'blocks' &&
    snapshot.status === 'running' &&
    racer.pose !== 'blocks' &&
    racer.pose !== 'stumble' &&
    racer.pose !== 'finished' &&
    racer.distanceMeters < 4;

  if (leftBlocksCleanly) {
    state.blockLaunchRemainingSec = 0.32;
  } else if (racer.pose === 'blocks' || racer.pose === 'stumble') {
    state.blockLaunchRemainingSec = 0;
  } else if (state.blockLaunchRemainingSec > 0) {
    state.blockLaunchRemainingSec = Math.max(
      0,
      state.blockLaunchRemainingSec - stepDt
    );
  }

  // Lock authoritative rank once on finish entry so mid-celebration states never flip
  if (racer.pose !== 'finished') {
    state.finishCooldownRemainingSec = 0;
    state.finishedAgeSec = 0;
    state.allFinishedAgeSec = 0;
    state.lockedFinishRank = null;
  } else {
    if (state.prevPose !== 'finished') {
      state.finishCooldownRemainingSec = 0.72;
      state.finishedAgeSec = 0;
    } else {
      state.finishCooldownRemainingSec = Math.max(
        0,
        state.finishCooldownRemainingSec - stepDt
      );
      state.finishedAgeSec += stepDt;
    }
    if (snapshot.status === 'finished') {
      state.allFinishedAgeSec += stepDt;
    } else {
      state.allFinishedAgeSec = 0;
    }
    if (state.lockedFinishRank === null) {
      state.lockedFinishRank = getAuthoritativeFinishRank(
        racer.racerId,
        snapshot.racers
      );
    }
  }

  const prevClip = state.activeClip;
  state.prevPose = racer.pose;
  state.prevStatus = snapshot.status;

  // 1. Pre-race idle -> relaxed breathing on the start line
  if (snapshot.status === 'idle') {
    state.activeClip = 'breathing_idle';
    return {
      clip: 'breathing_idle',
      loopMode: 'repeat',
      timeScale: 0.95 + (cadenceBias - 1) * 0.5,
      crossFadeDurationSec: 0.28,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  // 2. Starting blocks (countdown ready/3/2/1 -> low crouch, set/reaction -> raised hips crouch)
  if (racer.pose === 'blocks') {
    const step: CountdownStep = snapshot.countdownStep;
    const isSet = step === 'set' || snapshot.status === 'running';
    state.activeClip = 'crouched_to_sprinting';
    return {
      clip: 'crouched_to_sprinting',
      loopMode: 'once',
      timeScale: 1,
      crossFadeDurationSec: prevClip === 'crouched_to_sprinting' ? 0.1 : 0.24,
      paused: true,
      holdTimeSec: isSet ? 0.095 : 0.015,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  // 3. False start stumble -> off-balance falling flail before resuming sprint
  if (racer.pose === 'stumble') {
    state.activeClip = 'falling';
    return {
      clip: 'falling',
      loopMode: 'repeat',
      timeScale: 1.45,
      crossFadeDurationSec: 0.1,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  // 4. Block explosion drive during initial ~0.32s out of the blocks
  if (state.blockLaunchRemainingSec > 0 && racer.pose !== 'finished') {
    state.activeClip = 'crouched_to_sprinting';
    return {
      clip: 'crouched_to_sprinting',
      loopMode: 'once',
      timeScale: 1.25 * cadenceBias,
      crossFadeDurationSec: 0.08,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: racer.burstActive ? 1 : 0,
    };
  }

  // 5. Post-finish deceleration & rank-specific celebration / recovery behaviours
  if (racer.pose === 'finished') {
    return stepPostFinishCommand(state, racer, prevClip, cadenceBias);
  }

  // 6. Phase 3 Burst -> explosive sprint clip
  if (racer.pose === 'burst') {
    const speedFactor = clamp(0.95 + (racer.velocityMps / 4.7) * 0.48, 0.92, 1.45);
    state.activeClip = 'sprint';
    return {
      clip: 'sprint',
      loopMode: 'repeat',
      timeScale: speedFactor * cadenceBias,
      crossFadeDurationSec: prevClip === 'crouched_to_sprinting' ? 0.16 : 0.14,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: isLocomotionClip(prevClip),
      burstGlow: clamp(0.45 + racer.activeBurstPower * 0.55, 0, 1),
    };
  }

  // 7. Coast / recovery -> relaxed upright jogging
  if (racer.pose === 'recover') {
    const jogScale = clamp(0.9 + racer.speedRatio * 0.65, 0.85, 1.35);
    state.activeClip = 'jogging';
    return {
      clip: 'jogging',
      loopMode: 'repeat',
      timeScale: jogScale * cadenceBias,
      crossFadeDurationSec: 0.24,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: isLocomotionClip(prevClip),
      burstGlow: 0,
    };
  }

  // 8. Exhausted -> heavy fatigued slow run
  if (racer.pose === 'exhausted') {
    const slowScale = clamp(0.74 + (racer.velocityMps / 2.5) * 0.3, 0.7, 1.05);
    state.activeClip = 'slow_run';
    return {
      clip: 'slow_run',
      loopMode: 'repeat',
      timeScale: slowScale * cadenceBias,
      crossFadeDurationSec: 0.24,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: isLocomotionClip(prevClip),
      burstGlow: 0,
    };
  }

  // 9. Active sprint: speed-tiered fast_run / standard_run / slow_run
  const clip = clipForRunTier(runTier);
  state.activeClip = clip;

  let baseScale: number;
  if (clip === 'fast_run') {
    baseScale = clamp(0.86 + (racer.velocityMps / 3.4) * 0.42, 0.84, 1.35);
  } else if (clip === 'standard_run') {
    baseScale = clamp(0.84 + (racer.velocityMps / 2.95) * 0.38, 0.8, 1.28);
  } else {
    baseScale = clamp(0.82 + (racer.velocityMps / 2.35) * 0.34, 0.78, 1.18);
  }

  return {
    clip,
    loopMode: 'repeat',
    timeScale: baseScale * cadenceBias,
    crossFadeDurationSec: prevClip === 'crouched_to_sprinting' ? 0.16 : 0.2,
    paused: false,
    holdTimeSec: null,
    syncCyclePhase: isLocomotionClip(prevClip),
    burstGlow: 0,
  };
};

export const POST_FINISH_LINEUP_START_SEC = 6.8;
const POST_FINISH_LINEUP_Z = -103.5;
const POST_FINISH_WALK_SPEED_MPS = 1.65;
const POST_FINISH_TURN_RATE_RAD_PER_SEC = 5.8;

const wrapAnglePi = (angle: number): number => {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const stepAngleToward = (
  current: number,
  target: number,
  maxDelta: number
): number => {
  const diff = wrapAnglePi(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return wrapAnglePi(current + Math.sign(diff) * maxDelta);
};

/** Official side-by-side results presentation coordinates ordered [2nd, 1st (central/forward), 3rd, 4th]. */
export const getPostFinishLineupSlot = (
  rank: number
): PostFinishLineupSlot => {
  if (rank === 2) return { targetX: -2.1, targetZ: POST_FINISH_LINEUP_Z };
  if (rank === 1) return { targetX: -0.7, targetZ: POST_FINISH_LINEUP_Z + 0.25 };
  if (rank === 3) return { targetX: 0.7, targetZ: POST_FINISH_LINEUP_Z };
  return { targetX: 2.1, targetZ: POST_FINISH_LINEUP_Z };
};

export const createInitialPostFinishTransform = (
  lane: number
): PostFinishTransformState => ({
  x: getLaneCenterX(lane),
  z: 0,
  yawRad: 0,
  isWalkingToTarget: false,
});

const getWalkOffStagingPoint = (
  lane: number,
  rank: number
): { x: number; z: number } => {
  const laneX = getLaneCenterX(lane);
  const sideSign = laneX >= 0 ? 1 : -1;
  if (rank === 4) {
    return { x: sideSign * 2.75, z: -105.35 };
  }
  return { x: sideSign * 1.9, z: -105.9 };
};

/** Computes smooth, non-overlapping post-finish walk-off & lineup motion inside track bounds. */
export const stepPostFinishTransform = (
  prev: PostFinishTransformState,
  racer: RacerRenderState,
  snapshot: RaceRenderSnapshot,
  rank: number,
  runoffDistanceMeters: number,
  finishedAgeSec: number,
  allFinishedAgeSec: number,
  dtSec: number
): PostFinishTransformState => {
  const laneX = getLaneCenterX(racer.lane);
  if (
    !racer.finished ||
    snapshot.status === 'idle' ||
    snapshot.status === 'countdown'
  ) {
    return {
      x: laneX,
      z: -runoffDistanceMeters,
      yawRad: 0,
      isWalkingToTarget: false,
    };
  }

  const walkEndSec = rank === 1 ? 1.85 : 2.0 + getFinishStaggerSec(racer.lane);
  if (finishedAgeSec < walkEndSec) {
    return {
      x: laneX,
      z: -runoffDistanceMeters,
      yawRad: 0,
      isWalkingToTarget: false,
    };
  }

  const stepDt = clamp(dtSec, 0, 0.08);
  let targetX = prev.x;
  let targetZ = prev.z;
  let wantsMove = false;

  if (
    snapshot.status === 'finished' &&
    allFinishedAgeSec >= POST_FINISH_LINEUP_START_SEC
  ) {
    const slot = getPostFinishLineupSlot(rank);
    const dxToSlot = slot.targetX - prev.x;
    // Route lateral crossers via per-rank back depth band so athletes never clip through one another
    if (Math.abs(dxToSlot) > 0.32 && prev.z > -104.3) {
      targetX = prev.x;
      targetZ = -104.7 - rank * 0.34;
    } else if (Math.abs(dxToSlot) > 0.12) {
      targetX = slot.targetX;
      targetZ = prev.z < -104.5 ? prev.z : -104.7 - rank * 0.34;
    } else {
      targetX = slot.targetX;
      targetZ = slot.targetZ;
    }
    wantsMove = Math.hypot(slot.targetX - prev.x, slot.targetZ - prev.z) > 0.06;
  } else if (rank >= 3) {
    const departDelaySec = rank === 4 ? walkEndSec + 1.8 : walkEndSec + 2.7;
    if (finishedAgeSec >= departDelaySec) {
      const stage = getWalkOffStagingPoint(racer.lane, rank);
      targetX = stage.x;
      targetZ = stage.z;
      wantsMove = Math.hypot(stage.x - prev.x, stage.z - prev.z) > 0.06;
    }
  }

  const dx = targetX - prev.x;
  const dz = targetZ - prev.z;
  const dist = Math.hypot(dx, dz);

  if (!wantsMove || dist <= 0.04) {
    const yawRad = stepAngleToward(
      prev.yawRad,
      0,
      POST_FINISH_TURN_RATE_RAD_PER_SEC * stepDt
    );
    return {
      x: clamp(prev.x, -2.95, 2.95),
      z: clamp(prev.z, -106.4, -99.0),
      yawRad,
      isWalkingToTarget: false,
    };
  }

  const moveStep = Math.min(dist, POST_FINISH_WALK_SPEED_MPS * stepDt);
  const nextX = clamp(prev.x + (dx / dist) * moveStep, -2.95, 2.95);
  const nextZ = clamp(prev.z + (dz / dist) * moveStep, -106.4, -99.0);
  const moveYaw = Math.atan2(-dx, -dz);
  const nextYaw = stepAngleToward(
    prev.yawRad,
    moveYaw,
    POST_FINISH_TURN_RATE_RAD_PER_SEC * stepDt
  );

  return {
    x: nextX,
    z: nextZ,
    yawRad: nextYaw,
    isWalkingToTarget: true,
  };
};

/** Overrides clip smoothly to walking during walk-off/lineup movement and settled idle once posed in lineup. */
export const resolvePostFinishCommandWithMovement = (
  baseCmd: AnimationCommand,
  state: AthleteAnimMachineState,
  rank: number,
  isWalkingToTarget: boolean
): AnimationCommand => {
  if (isWalkingToTarget) {
    state.activeClip = 'walking';
    return {
      clip: 'walking',
      loopMode: 'repeat',
      timeScale: 0.96,
      crossFadeDurationSec: 0.32,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: isLocomotionClip(state.activeClip),
      burstGlow: 0,
    };
  }

  if (state.allFinishedAgeSec >= POST_FINISH_LINEUP_START_SEC + 1.2) {
    const settledClip: MixamoClipName =
      rank === 1
        ? 'happy_idle'
        : rank === 2
          ? 'breathing_idle'
          : rank === 3
            ? 'sad_idle'
            : 'standing_idle';
    state.activeClip = settledClip;
    return {
      clip: settledClip,
      loopMode: 'repeat',
      timeScale: rank === 2 ? 1.1 : 1,
      crossFadeDurationSec: 0.42,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
  }

  return baseCmd;
};
