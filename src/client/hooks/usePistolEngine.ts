import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { PISTOL_AIM } from '../pistol/config';
import {
  advanceToNextRound,
  buildCompetitionResult,
  createInitialCompetition,
  fireCompetition,
  isCompetitionLoopActive,
  restartCompetition,
  returnToCompetitionIntro,
  setCompetitionAimTarget,
  setCompetitionPaused,
  setCompetitionSetup,
  setCompetitionViewAspect,
  startCompetition,
  stepCompetition,
  toCompetitionHudSnapshot,
  toggleCompetitionPause,
} from '../pistol/competition';
import { applyAimDelta, pointerToAim } from '../pistol/controlsParser';
import type { PistolDifficulty, PistolShooterId } from '../pistol/pistolAI';
import {
  FINAL_CELEBRATION_MS,
  OPENING_CINEMATIC_MS,
} from '../pistol/pistolDirector';
import {
  playApplause,
  playHandlingClick,
  playPistolShot,
  playPistolTone,
  playResultsFanfare,
  playRoundEndChime,
  setCrowdLevel,
  startCrowdAmbience,
  stopCrowdAmbience,
  unlockPistolAudio,
} from '../pistol/pistolAudio';
import type {
  PistolCompetitionHudSnapshot,
  PistolCompetitionState,
} from '../pistol/types';

const HUD_SYNC_INTERVAL_MS = 50;

/** New AI-field seed per competition, so no winner is predetermined. */
const newAiSeed = (): number => Math.floor(Math.random() * 0x7fffffff);

export type PistolSensitivityLevel =
  keyof typeof PISTOL_AIM.touchSensitivityLevels;

type TouchDrag = { pointerId: number; x: number; y: number };

export type PistolEngineBindings = {
  hud: PistolCompetitionHudSnapshot;
  /** Live competition state; `competitionRef.current.round` is the active round. */
  competitionRef: RefObject<PistolCompetitionState>;
  reticleRef: RefObject<HTMLDivElement | null>;
  timerBarRef: RefObject<HTMLDivElement | null>;
  soundEnabled: boolean;
  toggleSound: () => void;
  sensitivityLevel: PistolSensitivityLevel;
  setSensitivityLevel: (level: PistolSensitivityLevel) => void;
  /** Intro: AI difficulty and the athlete the player shoots as. */
  setDifficulty: (difficulty: PistolDifficulty) => void;
  setShooter: (shooterId: PistolShooterId) => void;
  /** From the intro: plays the opening cinematic, then starts Round 1. Otherwise starts directly. */
  startCompetition: () => void;
  /** True while the opening cinematic plays (competition still idle: firing is ignored). */
  cinematicActive: boolean;
  skipCinematic: () => void;
  getCinematicElapsedMs: () => number | null;
  /** True once the final celebration is over (or skipped): show the results panel. */
  finalRevealed: boolean;
  skipFinalCelebration: () => void;
  getFinalElapsedMs: () => number | null;
  restartCompetition: () => void;
  skipRoundResults: () => void;
  returnToIntro: () => void;
  togglePause: () => void;
  updateViewAspect: (aspect: number) => void;
  onAimPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onAimPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onAimPointerEnd: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onFirePointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
};

/**
 * React integration for the six-round 25m Rapid-Fire Pistol competition. All
 * gameplay lives in the pure `pistol/competition` and `pistol/physics`
 * modules; this hook only feeds them time and input. PC mouse and mobile touch
 * both produce normalised aim + a fire call, so they share one shooting,
 * timing and scoring implementation.
 */
export const usePistolEngine = (): PistolEngineBindings => {
  const competitionRef = useRef<PistolCompetitionState>(
    createInitialCompetition()
  );
  const reticleRef = useRef<HTMLDivElement | null>(null);
  const timerBarRef = useRef<HTMLDivElement | null>(null);
  const touchDragRef = useRef<TouchDrag | null>(null);
  const soundEnabledRef = useRef(true);
  const sensitivityRef = useRef<number>(PISTOL_AIM.defaultTouchSensitivity);

  const [hud, setHud] = useState<PistolCompetitionHudSnapshot>(() =>
    toCompetitionHudSnapshot(createInitialCompetition())
  );
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [sensitivityLevel, setSensitivityLevelState] =
    useState<PistolSensitivityLevel>('normal');

  const syncDom = useCallback((state: PistolCompetitionState) => {
    const { round } = state;
    const reticle = reticleRef.current;
    if (reticle) {
      reticle.style.left = `${(round.aim.x + 1) * 50}%`;
      reticle.style.top = `${(1 - round.aim.y) * 50}%`;
    }
    const bar = timerBarRef.current;
    if (bar) {
      bar.style.transform = `scaleX(${Math.max(
        0,
        Math.min(1, round.seriesRemainingMs / round.config.durationMs)
      )})`;
    }
  }, []);

  // Final celebration clock: starts once when the competition finishes; the
  // results panel is revealed after FINAL_CELEBRATION_MS (or on skip).
  const finalStartRef = useRef<number | null>(null);
  const [finalRevealed, setFinalRevealed] = useState(false);
  const finalSoundTimers = useRef<number[]>([]);
  const clearFinalSounds = useCallback(() => {
    for (const id of finalSoundTimers.current) {
      window.clearTimeout(id);
    }
    finalSoundTimers.current = [];
  }, []);
  const trackFinal = useCallback(
    (next: PistolCompetitionState) => {
      if (next.phase === 'finished') {
        if (finalStartRef.current === null) {
          finalStartRef.current = performance.now();
          // Final sound script, aligned with the controller's handling and
          // podium timeline (handling clicks, applause, podium fanfare).
          const victory = buildCompetitionResult(next)?.playerRank === 1;
          const at = (ms: number, fn: () => void) => {
            finalSoundTimers.current.push(
              window.setTimeout(() => {
                if (soundEnabledRef.current) {
                  fn();
                }
              }, ms)
            );
          };
          clearFinalSounds();
          setCrowdLevel(1);
          at(0, playRoundEndChime);
          at(1250, () => playHandlingClick('magazine'));
          at(2550, () => playHandlingClick('set-down'));
          at(3650, () => playHandlingClick('set-down'));
          at(3900, () => playApplause(victory ? 1 : 0.5, 3));
          at(FINAL_CELEBRATION_MS, () => {
            playResultsFanfare(victory);
            playApplause(1, 3.5);
          });
        }
      } else if (finalStartRef.current !== null) {
        finalStartRef.current = null;
        clearFinalSounds();
        setFinalRevealed(false);
      }
    },
    [clearFinalSounds]
  );

  const commit = useCallback(
    (next: PistolCompetitionState) => {
      competitionRef.current = next;
      trackFinal(next);
      syncDom(next);
      setHud(toCompetitionHudSnapshot(next));
    },
    [syncDom, trackFinal]
  );

  const getFinalElapsedMs = useCallback(
    () =>
      finalStartRef.current === null
        ? null
        : performance.now() - finalStartRef.current,
    []
  );

  const skipFinalCelebration = useCallback(() => {
    if (finalStartRef.current !== null) {
      finalStartRef.current = Math.min(
        finalStartRef.current,
        performance.now() - FINAL_CELEBRATION_MS
      );
    }
    setFinalRevealed(true);
  }, []);

  const finalPending = hud.phase === 'finished' && !finalRevealed;
  useEffect(() => {
    if (!finalPending) {
      return;
    }
    const id = window.setTimeout(
      () => setFinalRevealed(true),
      FINAL_CELEBRATION_MS
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [finalPending]);

  const toggleSound = useCallback(() => {
    const next = !soundEnabledRef.current;
    soundEnabledRef.current = next;
    if (next) {
      startCrowdAmbience();
    } else {
      stopCrowdAmbience();
    }
    setSoundEnabled(next);
  }, []);

  // Arena ambience: one loop, started after the first user gesture, stopped on exit.
  const ensureAmbience = useCallback(() => {
    window.setTimeout(() => {
      if (soundEnabledRef.current) {
        startCrowdAmbience();
      }
    }, 250);
  }, []);
  useEffect(
    () => () => {
      stopCrowdAmbience();
      clearFinalSounds();
    },
    [clearFinalSounds]
  );

  const setDifficulty = useCallback(
    (difficulty: PistolDifficulty) => {
      commit(setCompetitionSetup(competitionRef.current, { difficulty }));
    },
    [commit]
  );

  const setShooter = useCallback(
    (playerShooterId: PistolShooterId) => {
      commit(setCompetitionSetup(competitionRef.current, { playerShooterId }));
    },
    [commit]
  );

  const setSensitivityLevel = useCallback((level: PistolSensitivityLevel) => {
    sensitivityRef.current = PISTOL_AIM.touchSensitivityLevels[level];
    setSensitivityLevelState(level);
  }, []);

  const start = useCallback(() => {
    const prev = competitionRef.current;
    const next = startCompetition(prev, newAiSeed());
    if (next === prev) {
      return;
    }
    touchDragRef.current = null;
    unlockPistolAudio();
    ensureAmbience();
    commit(next);
  }, [commit, ensureAmbience]);

  const [cinematicActive, setCinematicActive] = useState(false);
  const cinematicStartRef = useRef<number | null>(null);

  const endCinematic = useCallback(() => {
    if (cinematicStartRef.current === null) {
      return;
    }
    cinematicStartRef.current = null;
    setCinematicActive(false);
    start();
  }, [start]);

  const beginCompetition = useCallback(() => {
    if (
      competitionRef.current.phase !== 'idle' ||
      cinematicStartRef.current !== null
    ) {
      start();
      return;
    }
    touchDragRef.current = null;
    unlockPistolAudio();
    ensureAmbience();
    cinematicStartRef.current = performance.now();
    setCinematicActive(true);
  }, [start, ensureAmbience]);

  const getCinematicElapsedMs = useCallback(
    () =>
      cinematicStartRef.current === null
        ? null
        : performance.now() - cinematicStartRef.current,
    []
  );

  useEffect(() => {
    if (!cinematicActive) {
      return;
    }
    const id = window.setTimeout(endCinematic, OPENING_CINEMATIC_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [cinematicActive, endCinematic]);

  const restart = useCallback(() => {
    touchDragRef.current = null;
    unlockPistolAudio();
    ensureAmbience();
    commit(restartCompetition(competitionRef.current, newAiSeed()));
  }, [commit, ensureAmbience]);

  const skipRoundResults = useCallback(() => {
    const prev = competitionRef.current;
    const next = advanceToNextRound(prev);
    if (next === prev) {
      return;
    }
    touchDragRef.current = null;
    commit(next);
  }, [commit]);

  const returnToIntro = useCallback(() => {
    touchDragRef.current = null;
    commit(returnToCompetitionIntro(competitionRef.current));
  }, [commit]);

  const togglePause = useCallback(() => {
    const prev = competitionRef.current;
    const next = toggleCompetitionPause(prev);
    if (next === prev) {
      return;
    }
    touchDragRef.current = null;
    commit(next);
  }, [commit]);

  const updateViewAspect = useCallback((aspect: number) => {
    competitionRef.current = setCompetitionViewAspect(
      competitionRef.current,
      aspect
    );
  }, []);

  const setAimTarget = useCallback(
    (x: number, y: number) => {
      const prev = competitionRef.current;
      const snap = !isCompetitionLoopActive(prev);
      const next = setCompetitionAimTarget(prev, { x, y }, snap);
      competitionRef.current = next;
      if (snap) {
        syncDom(next);
      }
    },
    [syncDom]
  );

  const fire = useCallback(() => {
    const prev = competitionRef.current;
    const next = fireCompetition(prev);
    if (next === prev) {
      return;
    }
    competitionRef.current = next;
    if (next.round.shots.length === prev.round.shots.length) {
      return;
    }
    const shot = next.round.shots[next.round.shots.length - 1];
    if (shot && soundEnabledRef.current) {
      playPistolShot(shot.zone);
    }
    syncDom(next);
    setHud(toCompetitionHudSnapshot(next));
  }, [syncDom]);

  // Logic loop: only runs while there is time-based work and the game is not paused.
  const loopActive = hud.loopActive;

  useEffect(() => {
    if (!loopActive) {
      return;
    }
    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = lastTime;

    const tick = (now: number) => {
      const dtMs = now - lastTime;
      lastTime = now;
      const prev = competitionRef.current;
      const next = stepCompetition(prev, dtMs);
      competitionRef.current = next;
      trackFinal(next);
      syncDom(next);

      const prevRound = prev.round;
      const nextRound = next.round;
      if (soundEnabledRef.current) {
        if (
          nextRound.status === 'countdown' &&
          nextRound.countdownStep !== prevRound.countdownStep
        ) {
          playPistolTone(520, 0.09, 'sine', 0.06);
        } else if (
          prevRound.status === 'countdown' &&
          nextRound.status === 'series'
        ) {
          playPistolTone(980, 0.24, 'square', 0.06);
        } else if (
          prevRound.status === 'series' &&
          nextRound.endReason === 'time-expired'
        ) {
          playPistolTone(220, 0.4, 'sawtooth', 0.06);
        }
        // Between rounds: chime + applause scaled by the round score, then
        // clicks synchronised with the controller's handling timeline.
        if (prev.phase === 'round' && next.phase === 'round-results') {
          const latest = next.completedRounds[next.completedRounds.length - 1];
          playRoundEndChime();
          playApplause(latest ? latest.totalScore / latest.maxScore : 0.3);
        }
        if (next.phase === 'round-results') {
          const crossed = (ms: number) =>
            prev.phase === 'round-results' &&
            prev.transitionElapsedMs < ms &&
            next.transitionElapsedMs >= ms;
          if (crossed(1250)) {
            playHandlingClick('magazine');
          }
          if (crossed(2550) || crossed(3650)) {
            playHandlingClick('set-down');
          }
        }
      }
      // Crowd hushes during a live series, livelier between rounds.
      if (next.phase !== prev.phase || nextRound.status !== prevRound.status) {
        setCrowdLevel(
          next.phase === 'round' && nextRound.status === 'series' ? 0 : 0.6
        );
      }

      const discrete =
        next.phase !== prev.phase ||
        next.roundIndex !== prev.roundIndex ||
        nextRound.status !== prevRound.status ||
        nextRound.countdownStep !== prevRound.countdownStep ||
        (prevRound.status === 'series' &&
          prevRound.seriesElapsedMs < prevRound.config.goFlashMs &&
          nextRound.seriesElapsedMs >= nextRound.config.goFlashMs) ||
        isCompetitionLoopActive(next) !== isCompetitionLoopActive(prev);
      if (discrete || now - lastHudSync >= HUD_SYNC_INTERVAL_MS) {
        lastHudSync = now;
        setHud(toCompetitionHudSnapshot(next));
      }

      if (isCompetitionLoopActive(next)) {
        rafId = requestAnimationFrame(tick);
      } else {
        setHud(toCompetitionHudSnapshot(next));
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [loopActive, syncDom, trackFinal]);

  // Keyboard, focus loss and visibility handling.
  useEffect(() => {
    const autoPause = () => {
      touchDragRef.current = null;
      const prev = competitionRef.current;
      const next = setCompetitionPaused(prev, true);
      if (next !== prev) {
        commit(next);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) {
        return;
      }
      const state = competitionRef.current;
      if (
        cinematicStartRef.current !== null &&
        (e.code === 'Escape' ||
          e.code === 'Enter' ||
          e.code === 'NumpadEnter' ||
          e.code === 'Space')
      ) {
        e.preventDefault();
        endCinematic();
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault();
        togglePause();
        return;
      }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        if (state.paused) {
          togglePause();
        } else if (
          state.phase === 'finished' &&
          (getFinalElapsedMs() ?? Infinity) < FINAL_CELEBRATION_MS
        ) {
          skipFinalCelebration();
        } else if (state.phase === 'idle' || state.phase === 'finished') {
          beginCompetition();
        } else if (state.phase === 'round-results') {
          skipRoundResults();
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        autoPause();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', autoPause);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', autoPause);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    beginCompetition,
    commit,
    endCinematic,
    getFinalElapsedMs,
    skipFinalCelebration,
    skipRoundResults,
    togglePause,
  ]);

  const onAimPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.pointerType === 'mouse') {
        if (e.button !== 0) {
          return;
        }
        const aim = pointerToAim(e.clientX, e.clientY, rect);
        setAimTarget(aim.x, aim.y);
        fire();
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture can be unavailable for synthetic events.
      }
      if (touchDragRef.current === null) {
        touchDragRef.current = {
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
        };
      }
    },
    [fire, setAimTarget]
  );

  const onAimPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.pointerType === 'mouse') {
        const aim = pointerToAim(e.clientX, e.clientY, rect);
        setAimTarget(aim.x, aim.y);
        return;
      }
      const drag = touchDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) {
        return;
      }
      e.preventDefault();
      const current = competitionRef.current.round.aim;
      const aim = applyAimDelta(
        { x: current.targetX, y: current.targetY },
        e.clientX - drag.x,
        e.clientY - drag.y,
        rect,
        sensitivityRef.current
      );
      drag.x = e.clientX;
      drag.y = e.clientY;
      setAimTarget(aim.x, aim.y);
    },
    [setAimTarget]
  );

  const onAimPointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (touchDragRef.current?.pointerId === e.pointerId) {
        touchDragRef.current = null;
      }
    },
    []
  );

  const onFirePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      fire();
    },
    [fire]
  );

  return {
    hud,
    competitionRef,
    reticleRef,
    timerBarRef,
    soundEnabled,
    toggleSound,
    sensitivityLevel,
    setSensitivityLevel,
    setDifficulty,
    setShooter,
    startCompetition: beginCompetition,
    cinematicActive,
    skipCinematic: endCinematic,
    getCinematicElapsedMs,
    finalRevealed,
    skipFinalCelebration,
    getFinalElapsedMs,
    restartCompetition: restart,
    skipRoundResults,
    returnToIntro,
    togglePause,
    updateViewAspect,
    onAimPointerDown,
    onAimPointerMove,
    onAimPointerEnd,
    onFirePointerDown,
  };
};
