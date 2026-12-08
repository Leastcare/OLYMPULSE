import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import {
  buildHeatRoster,
  DEFAULT_SELECTED_ATHLETE_ID,
} from '../config/athletes';
import {
  DEFAULT_DIFFICULTY_ID,
  getDifficultyConfig,
} from '../config/difficulty';
import {
  canDedicatedBurstButtonActivate,
  shouldSprintButtonTriggerStartAction,
} from '../config/responsiveLayout';
import { applyCpuDecisions, createCpuRacersAndPlans } from '../engine/cpuDriver';
import type { CpuRacerPlan } from '../engine/cpuDriver';
import {
  loadSharedAudioVolumes,
  subscribeSharedAudioVolumes,
  toggleSharedAudioMute,
} from '../services/audioPreferences';
import {
  applyRaceInputEvent,
  createInitialRacerState,
  createInitialSessionState,
  createRaceInputEvent,
  getPrimaryRacer,
  startSessionCountdown,
  stepRaceSession,
  toHudSnapshot,
  toRaceRenderSnapshot,
} from '../engine/sprintPhysics';
import type { AthleteId } from '../../shared/olympulse';
import type {
  DifficultyId,
  RaceRenderSnapshot,
  RaceSessionState,
  SprintHudSnapshot,
} from '../types/sprint';
import { SprintAudioEngine } from '../engine/sprintAudio';

const HUD_SYNC_INTERVAL_MS = 33;

const createRuntimeSeed = (): number =>
  (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;

const createFourLaneSetup = (
  difficultyId: DifficultyId,
  selectedAthleteId: AthleteId,
  seed: number,
  countdown: boolean
): {
  session: RaceSessionState;
  cpuPlans: Record<string, CpuRacerPlan>;
} => {
  const difficulty = getDifficultyConfig(difficultyId);
  const { playerIdentity, playerLane, cpuConfigs } =
    buildHeatRoster(selectedAthleteId);
  const { racers: cpuRacers, plans } = createCpuRacersAndPlans(
    cpuConfigs,
    difficulty,
    seed
  );
  const playerRacer = createInitialRacerState(playerIdentity, playerLane, 1);
  const racers = [playerRacer, ...cpuRacers].sort((a, b) => a.lane - b.lane);
  const options = {
    difficultyId,
    seed,
    racers,
    primaryRacerId: playerIdentity.id,
  };

  return {
    session: countdown
      ? startSessionCountdown(options)
      : createInitialSessionState(options),
    cpuPlans: plans,
  };
};

export type SprintEngineBindings = {
  hud: SprintHudSnapshot;
  selectedAthleteId: AthleteId;
  selectAthlete: (id: AthleteId) => void;
  selectedDifficultyId: DifficultyId;
  selectDifficulty: (id: DifficultyId) => void;
  renderSnapshotRef: RefObject<RaceRenderSnapshot>;
  registerRunnerRef: (racerId: string) => (el: HTMLDivElement | null) => void;
  burstNeedleRef: RefObject<HTMLDivElement | null>;
  soundEnabled: boolean;
  toggleSound: () => void;
  startRace: () => void;
  resetRace: () => void;
  onSprintPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onMobileSprintPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onSprintPointerEnd: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onMobileBurstPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onActionPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
};

export const useSprintEngine = (): SprintEngineBindings => {
  const [selectedAthleteId, setSelectedAthleteId] = useState<AthleteId>(
    DEFAULT_SELECTED_ATHLETE_ID
  );
  const [selectedDifficultyId, setSelectedDifficultyId] =
    useState<DifficultyId>(DEFAULT_DIFFICULTY_ID);

  const sessionRef = useRef<RaceSessionState>(
    createFourLaneSetup(DEFAULT_DIFFICULTY_ID, DEFAULT_SELECTED_ATHLETE_ID, 1, false).session
  );
  const cpuPlansRef = useRef<Record<string, CpuRacerPlan>>({});
  const renderSnapshotRef = useRef<RaceRenderSnapshot>(
    toRaceRenderSnapshot(
      createFourLaneSetup(DEFAULT_DIFFICULTY_ID, DEFAULT_SELECTED_ATHLETE_ID, 1, false).session
    )
  );
  const spaceHeldRef = useRef(false);
  const sprintPointersRef = useRef<Set<number>>(new Set());
  const soundEnabledRef = useRef(!loadSharedAudioVolumes().muted);
  const audioRef = useRef<SprintAudioEngine | null>(null);

  const getAudio = useCallback((): SprintAudioEngine => {
    if (!audioRef.current) {
      audioRef.current = new SprintAudioEngine();
      audioRef.current.setMuted(!soundEnabledRef.current);
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  const laneRunnerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const burstNeedleRef = useRef<HTMLDivElement | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(
    () => !loadSharedAudioVolumes().muted
  );

  useEffect(() => {
    return subscribeSharedAudioVolumes((next) => {
      const enabled = !next.muted;
      soundEnabledRef.current = enabled;
      setSoundEnabled(enabled);
      audioRef.current?.setMuted(next.muted);
    });
  }, []);
  const [hud, setHud] = useState<SprintHudSnapshot>(() =>
    toHudSnapshot(
      createFourLaneSetup(DEFAULT_DIFFICULTY_ID, DEFAULT_SELECTED_ATHLETE_ID, 1, false).session
    )
  );

  const registerRunnerRef = useCallback(
    (racerId: string) => (el: HTMLDivElement | null) => {
      laneRunnerRefs.current[racerId] = el;
    },
    []
  );

  const toggleSound = useCallback(() => {
    const nextVolumes = toggleSharedAudioMute();
    const enabled = !nextVolumes.muted;
    soundEnabledRef.current = enabled;
    setSoundEnabled(enabled);
    if (enabled) {
      getAudio().unlock();
      getAudio().setMuted(false);
    } else {
      audioRef.current?.setMuted(true);
    }
  }, [getAudio]);

  const syncDomDirect = useCallback((session: RaceSessionState) => {
    const primary = getPrimaryRacer(session);
    renderSnapshotRef.current = toRaceRenderSnapshot(session);

    for (const racer of session.racers) {
      const el = laneRunnerRefs.current[racer.racerId];
      if (el) {
        el.style.transform = `translate3d(${racer.distance}%, 0, 0)`;
      }
    }

    if (burstNeedleRef.current) {
      burstNeedleRef.current.style.transform = `translate3d(${primary.burstGaugePos * 100}%, 0, 0)`;
    }
  }, []);

  const syncHud = useCallback(() => {
    syncDomDirect(sessionRef.current);
    setHud(toHudSnapshot(sessionRef.current));
  }, [syncDomDirect]);

  const selectAthlete = useCallback(
    (athleteId: AthleteId) => {
      if (
        sessionRef.current.status === 'countdown' ||
        sessionRef.current.status === 'running'
      ) {
        return;
      }
      setSelectedAthleteId(athleteId);
      const setup = createFourLaneSetup(
        selectedDifficultyId,
        athleteId,
        1,
        false
      );
      sessionRef.current = setup.session;
      cpuPlansRef.current = setup.cpuPlans;
      if (soundEnabledRef.current) getAudio().playUiCue(520);
      syncHud();
    },
    [getAudio, selectedDifficultyId, syncHud]
  );

  const selectDifficulty = useCallback(
    (id: DifficultyId) => {
      if (
        sessionRef.current.status === 'countdown' ||
        sessionRef.current.status === 'running'
      ) {
        return;
      }
      setSelectedDifficultyId(id);
      const setup = createFourLaneSetup(id, selectedAthleteId, 1, false);
      sessionRef.current = setup.session;
      cpuPlansRef.current = setup.cpuPlans;
      if (soundEnabledRef.current) getAudio().playUiCue(500);
      syncHud();
    },
    [getAudio, selectedAthleteId, syncHud]
  );

  const syncSprintEffortEvent = useCallback(() => {
    const nextHeld =
      spaceHeldRef.current || sprintPointersRef.current.size > 0;
    const prevSession = sessionRef.current;
    const primary = getPrimaryRacer(prevSession);
    if (primary.isSprinting === nextHeld) {
      return;
    }

    const event = createRaceInputEvent(
      prevSession.primaryRacerId,
      prevSession.elapsedMs,
      nextHeld ? 'SPRINT_HOLD' : 'SPRINT_RELEASE'
    );
    sessionRef.current = applyRaceInputEvent(prevSession, event);
    syncHud();
  }, [syncHud]);

  const clearInputs = useCallback(() => {
    if (!spaceHeldRef.current && sprintPointersRef.current.size === 0) {
      return;
    }
    spaceHeldRef.current = false;
    sprintPointersRef.current.clear();
    syncSprintEffortEvent();
  }, [syncSprintEffortEvent]);

  const startRace = useCallback(() => {
    spaceHeldRef.current = false;
    sprintPointersRef.current.clear();
    const seed = createRuntimeSeed();
    const setup = createFourLaneSetup(
      selectedDifficultyId,
      selectedAthleteId,
      seed,
      true
    );
    sessionRef.current = setup.session;
    cpuPlansRef.current = setup.cpuPlans;
    getAudio().resetSpeechState();

    if (soundEnabledRef.current) {
      getAudio().playUiCue(460);
    }
    syncHud();
  }, [getAudio, selectedAthleteId, selectedDifficultyId, syncHud]);

  const resetRace = useCallback(() => {
    spaceHeldRef.current = false;
    sprintPointersRef.current.clear();
    audioRef.current?.silenceContinuous();
    audioRef.current?.resetSpeechState();
    const setup = createFourLaneSetup(
      selectedDifficultyId,
      selectedAthleteId,
      1,
      false
    );
    sessionRef.current = setup.session;
    cpuPlansRef.current = setup.cpuPlans;
    syncHud();
  }, [selectedAthleteId, selectedDifficultyId, syncHud]);

  const triggerAction = useCallback(() => {
    const prev = sessionRef.current;
    const prevPrimary = getPrimaryRacer(prev);
    const event = createRaceInputEvent(
      prev.primaryRacerId,
      prev.elapsedMs,
      'ACTION_PRESS'
    );
    const next = applyRaceInputEvent(prev, event);
    if (next === prev) {
      return;
    }

    sessionRef.current = next;
    const nextPrimary = getPrimaryRacer(next);

    if (soundEnabledRef.current) {
      const audio = getAudio();
      if (nextPrimary.startGrade === 'early' && prev.status === 'countdown') {
        audio.cancelSpeech();
        audio.playFalseStartRecall();
      } else if (nextPrimary.burstUsed && !prevPrimary.burstUsed) {
        audio.playBurstCue(nextPrimary.burstGrade);
      } else if (
        !nextPrimary.startReactionPending &&
        prevPrimary.startReactionPending
      ) {
        audio.playReactionFeedback(nextPrimary.startGrade);
      }
    }

    syncHud();
  }, [getAudio, syncHud]);

  // 60fps simulation loop
  const activeStatus = hud.status;
  useEffect(() => {
    if (activeStatus !== 'countdown' && activeStatus !== 'running') {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = lastTime;

    const tick = (now: number) => {
      const dtMs = now - lastTime;
      lastTime = now;

      const prev = sessionRef.current;
      const prevPrimary = getPrimaryRacer(prev);
      const withCpu = applyCpuDecisions(prev, cpuPlansRef.current);
      const next = stepRaceSession(withCpu, dtMs);
      const nextPrimary = getPrimaryRacer(next);

      sessionRef.current = next;
      syncDomDirect(next);

      if (soundEnabledRef.current && audioRef.current) {
        const audio = audioRef.current;
        if (
          prev.status === 'countdown' &&
          next.status === 'countdown' &&
          next.countdownStep !== prev.countdownStep
        ) {
          audio.playCountdownStep(next.countdownStep === 'set');
          audio.playCountdownVoice(next.raceId, next.countdownStep);
        } else if (prev.status === 'countdown' && next.status === 'running') {
          audio.playStartingPistol();
          audio.playGoVoice(next.raceId);
        } else if (!prevPrimary.finished && nextPrimary.finished) {
          const rankNow = next.racers.filter(
            (r) => r.finished && (r.finishTimeMs ?? 0) <= (nextPrimary.finishTimeMs ?? 0)
          ).length;
          audio.playFinishReaction(Math.max(1, rankNow));
        }

        if (next.status === 'finished') {
          audio.silenceContinuous();
        } else {
          audio.updateAmbience({
            active: next.status === 'countdown' || next.status === 'running',
            phase: nextPrimary.phase,
            velocityMps: nextPrimary.velocity,
            stumbling: nextPrimary.falseStartPenaltyRemainingMs > 0,
            playerFinished: nextPrimary.finished,
            dtSec: Math.min(0.05, Math.max(0, dtMs / 1000)),
          });
        }
      }

      const someoneFinished = next.racers.some(
        (r, i) => r.finished !== prev.racers[i]?.finished
      );

      const discreteEvent =
        next.status !== prev.status ||
        next.countdownStep !== prev.countdownStep ||
        someoneFinished ||
        nextPrimary.phase !== prevPrimary.phase ||
        nextPrimary.startReactionPending !== prevPrimary.startReactionPending ||
        nextPrimary.isExhausted !== prevPrimary.isExhausted ||
        nextPrimary.lastFeedback !== prevPrimary.lastFeedback;

      if (discreteEvent || now - lastHudSync >= HUD_SYNC_INTERVAL_MS) {
        lastHudSync = now;
        setHud(toHudSnapshot(next));
      }

      if (next.status === 'countdown' || next.status === 'running') {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [activeStatus, syncDomDirect]);

  // Desktop controls: SPACE (hold/release) + ENTER (Start / Final Burst)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const status = sessionRef.current.status;
      if (status !== 'countdown' && status !== 'running') {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!spaceHeldRef.current) {
          spaceHeldRef.current = true;
          syncSprintEffortEvent();
        }
        return;
      }

      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        if (!e.repeat) {
          triggerAction();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceHeldRef.current) {
        e.preventDefault();
        spaceHeldRef.current = false;
        syncSprintEffortEvent();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearInputs();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [clearInputs, syncSprintEffortEvent, triggerAction]);

  const onSprintPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic events
      }
      sprintPointersRef.current.add(e.pointerId);
      syncSprintEffortEvent();
    },
    [syncSprintEffortEvent]
  );

  const onMobileSprintPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic events
      }
      if (shouldSprintButtonTriggerStartAction(sessionRef.current)) {
        triggerAction();
      }
      sprintPointersRef.current.add(e.pointerId);
      syncSprintEffortEvent();
    },
    [syncSprintEffortEvent, triggerAction]
  );

  const onSprintPointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (sprintPointersRef.current.delete(e.pointerId)) {
        syncSprintEffortEvent();
      }
    },
    [syncSprintEffortEvent]
  );

  const onMobileBurstPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (canDedicatedBurstButtonActivate(sessionRef.current)) {
        triggerAction();
      }
    },
    [triggerAction]
  );

  const onActionPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      triggerAction();
    },
    [triggerAction]
  );

  return {
    hud,
    selectedAthleteId,
    selectAthlete,
    selectedDifficultyId,
    selectDifficulty,
    renderSnapshotRef,
    registerRunnerRef,
    burstNeedleRef,
    soundEnabled,
    toggleSound,
    startRace,
    resetRace,
    onSprintPointerDown,
    onMobileSprintPointerDown,
    onSprintPointerEnd,
    onMobileBurstPointerDown,
    onActionPointerDown,
  };
};
