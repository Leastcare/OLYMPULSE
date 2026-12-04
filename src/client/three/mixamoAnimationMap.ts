import type {
  AthletePose,
  CountdownStep,
  RacerRenderState,
  RaceRenderSnapshot,
} from '../types/sprint';

export type MixamoClipName =
  | 'breathing_idle'
  | 'crouched_to_sprinting'
  | 'falling'
  | 'falling_down'
  | 'fast_run'
  | 'happy_idle'
  | 'injured_idle'
  | 'jogging'
  | 'neutral_idle'
  | 'sad_idle'
  | 'slow_run'
  | 'sprint'
  | 'standard_run'
  | 'standing_idle'
  | 'victory';

export const REQUIRED_ROSTER_CLIPS: readonly MixamoClipName[] = [
  'breathing_idle',
  'crouched_to_sprinting',
  'fast_run',
  'slow_run',
  'sprint',
  'standard_run',
  'standing_idle',
  'victory',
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
};

export type ResolvedAnimationCommand = {
  clip: MixamoClipName;
  timeScale: number;
  stumbleTilt: boolean;
};

/**
 * Resolves the requested animation clip against the active bundle's clips so the
 * shared 8-clip roster library and 15-clip X Bot fallback both drive all states cleanly.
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

  if (cmd.clip === 'jogging' && availableClips.has('slow_run')) {
    return {
      clip: 'slow_run',
      timeScale: Math.max(0.72, cmd.timeScale * 0.85),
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

const getRacerRank = (
  racerId: string,
  racers: readonly RacerRenderState[]
): number => {
  const sorted = [...racers].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    }
    if (a.finished !== b.finished) {
      return a.finished ? -1 : 1;
    }
    return b.distanceMeters - a.distanceMeters;
  });
  const index = sorted.findIndex((entry) => entry.racerId === racerId);
  return index >= 0 ? index + 1 : 1;
};

const clipForRunTier = (tier: RunTier): MixamoClipName => {
  if (tier === 'fast') return 'fast_run';
  if (tier === 'standard') return 'standard_run';
  return 'slow_run';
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

  // Detect crossing finish line while moving -> short cooldown jog before victory / breathing
  const justFinished =
    state.prevPose !== 'finished' && racer.pose === 'finished';
  if (justFinished && state.prevPose !== 'blocks') {
    state.finishCooldownRemainingSec = 0.55;
    state.finishedAgeSec = 0;
  } else if (racer.pose !== 'finished') {
    state.finishCooldownRemainingSec = 0;
    state.finishedAgeSec = 0;
  } else {
    state.finishCooldownRemainingSec = Math.max(
      0,
      state.finishCooldownRemainingSec - stepDt
    );
    state.finishedAgeSec += stepDt;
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

  // 5. Post-finish: brief cool-down jog, then 1st place Victory or post-race Breathing
  if (racer.pose === 'finished') {
    if (state.finishCooldownRemainingSec > 0) {
      state.activeClip = 'jogging';
      return {
        clip: 'jogging',
        loopMode: 'repeat',
        timeScale: 1.05,
        crossFadeDurationSec: 0.28,
        paused: false,
        holdTimeSec: null,
        syncCyclePhase: isLocomotionClip(prevClip),
        burstGlow: 0,
      };
    }

    const rank = getRacerRank(racer.racerId, snapshot.racers);
    if (rank === 1) {
      const clip: MixamoClipName =
        state.finishedAgeSec > 8.6 ? 'happy_idle' : 'victory';
      state.activeClip = clip;
      return {
        clip,
        loopMode: clip === 'victory' ? 'once' : 'repeat',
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
      timeScale: 1.25,
      crossFadeDurationSec: 0.35,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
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
