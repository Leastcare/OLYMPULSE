import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { computeAiControlsForRace } from '../keirin/aiDriver';
import { KEIRIN_CONFIG, KEIRIN_ROSTER } from '../keirin/config';
import {
  createInitialRideParserState,
  stepRideParser,
} from '../keirin/controlsParser';
import {
  createInitialKeirinRace,
  skipKeirinIntro,
  startKeirinCountdown,
  startKeirinIntro,
  stepKeirinRaceState,
  toggleKeirinPause,
  toKeirinHudSnapshot,
} from '../keirin/physics';
import type {
  KeirinHudSnapshot,
  KeirinRaceState,
  RideParserState,
} from '../keirin/types';
import type { DifficultyId } from '../../shared/olympulse';

const HUD_SYNC_INTERVAL_MS = 40;

const playKeirinTone = (
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  gainLevel = 0.07
): void => {
  try {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return;
    const ctx = new window.AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainLevel, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Audio cue optional in sandboxed WebViews
  }
};

export type KeirinEngineBindings = {
  hud: KeirinHudSnapshot;
  selectedDifficultyId: DifficultyId;
  selectDifficulty: (id: DifficultyId) => void;
  selectedRiderId: string;
  selectRider: (id: string) => void;
  raceStateRef: RefObject<KeirinRaceState>;
  soundEnabled: boolean;
  toggleSound: () => void;
  touchSteerValue: number;
  startRace: (skipIntro?: boolean) => void;
  skipIntro: () => void;
  togglePause: () => void;
  resetToSetup: () => void;
  onRidePointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onRidePointerEnd: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onSteerPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onSteerPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onSteerPointerEnd: (e: ReactPointerEvent<HTMLDivElement>) => void;
};

export const useKeirinEngine = (): KeirinEngineBindings => {
  const [selectedDifficultyId, setSelectedDifficultyId] =
    useState<DifficultyId>('intermediate');
  const [selectedRiderId, setSelectedRiderId] = useState<string>(
    KEIRIN_ROSTER[1]?.id ?? 'rider-nova'
  );
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [touchSteerValue, setTouchSteerValue] = useState(0);

  const [initialRace] = useState<KeirinRaceState>(() =>
    createInitialKeirinRace({
      difficultyId: 'intermediate',
      playerRiderId: 'rider-nova',
      seed: 101,
    })
  );
  const raceStateRef = useRef<KeirinRaceState>(initialRace);
  const [hud, setHud] = useState<KeirinHudSnapshot>(() =>
    toKeirinHudSnapshot(initialRace)
  );

  const parserRef = useRef<RideParserState>(createInitialRideParserState());
  const rideKeyHeldRef = useRef(false);
  const ridePointersRef = useRef<Set<number>>(new Set());
  const pendingTapsRef = useRef(0);

  const leftKeyHeldRef = useRef(false);
  const rightKeyHeldRef = useRef(false);
  const touchSteerValRef = useRef(0);
  const activeSteerPointerRef = useRef<number | null>(null);
  const soundRef = useRef(true);

  const syncHudNow = useCallback(() => {
    setHud(toKeirinHudSnapshot(raceStateRef.current));
  }, []);

  const clearInputs = useCallback(() => {
    rideKeyHeldRef.current = false;
    ridePointersRef.current.clear();
    pendingTapsRef.current = 0;
    leftKeyHeldRef.current = false;
    rightKeyHeldRef.current = false;
    touchSteerValRef.current = 0;
    activeSteerPointerRef.current = null;
    setTouchSteerValue(0);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundRef.current = next;
      return next;
    });
  }, []);

  const selectDifficulty = useCallback(
    (id: DifficultyId) => {
      if (
        raceStateRef.current.status !== 'idle' &&
        raceStateRef.current.status !== 'finished'
      ) {
        return;
      }
      setSelectedDifficultyId(id);
      raceStateRef.current = createInitialKeirinRace({
        difficultyId: id,
        playerRiderId: selectedRiderId,
        seed: 101,
      });
      syncHudNow();
    },
    [selectedRiderId, syncHudNow]
  );

  const selectRider = useCallback(
    (riderId: string) => {
      if (
        raceStateRef.current.status !== 'idle' &&
        raceStateRef.current.status !== 'finished'
      ) {
        return;
      }
      setSelectedRiderId(riderId);
      raceStateRef.current = createInitialKeirinRace({
        difficultyId: selectedDifficultyId,
        playerRiderId: riderId,
        seed: 101,
      });
      syncHudNow();
    },
    [selectedDifficultyId, syncHudNow]
  );

  const startRace = useCallback(
    (skipIntro = false) => {
      clearInputs();
      parserRef.current = createInitialRideParserState();
      const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
      raceStateRef.current = skipIntro
        ? startKeirinCountdown({
            difficultyId: selectedDifficultyId,
            playerRiderId: selectedRiderId,
            seed,
          })
        : startKeirinIntro({
            difficultyId: selectedDifficultyId,
            playerRiderId: selectedRiderId,
            seed,
          });
      if (soundRef.current) {
        playKeirinTone(440, 0.1);
      }
      syncHudNow();
    },
    [clearInputs, selectedDifficultyId, selectedRiderId, syncHudNow]
  );

  const skipIntro = useCallback(() => {
    clearInputs();
    raceStateRef.current = skipKeirinIntro(raceStateRef.current);
    if (soundRef.current) {
      playKeirinTone(520, 0.08);
    }
    syncHudNow();
  }, [clearInputs, syncHudNow]);

  const togglePause = useCallback(() => {
    clearInputs();
    raceStateRef.current = toggleKeirinPause(raceStateRef.current);
    syncHudNow();
  }, [clearInputs, syncHudNow]);

  const resetToSetup = useCallback(() => {
    clearInputs();
    parserRef.current = createInitialRideParserState();
    raceStateRef.current = createInitialKeirinRace({
      difficultyId: selectedDifficultyId,
      playerRiderId: selectedRiderId,
      seed: 101,
    });
    syncHudNow();
  }, [clearInputs, selectedDifficultyId, selectedRiderId, syncHudNow]);

  // Fixed-timestep simulation loop across intro, countdown, running, and post-finish rollout
  const activeStatus = hud.status;
  useEffect(() => {
    if (
      activeStatus !== 'intro' &&
      activeStatus !== 'countdown' &&
      activeStatus !== 'running' &&
      activeStatus !== 'finished'
    ) {
      return;
    }

    let rafId = 0;
    let lastMs = performance.now();
    let accumulatorSec = 0;
    let lastHudSync = lastMs;
    const stepSec = KEIRIN_CONFIG.fixedStepSec;

    const frame = (now: number) => {
      const elapsedSec = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
      lastMs = now;
      accumulatorSec += elapsedSec;

      const prevRace = raceStateRef.current;
      let nextRace = prevRace;

      while (accumulatorSec >= stepSec) {
        accumulatorSec -= stepSec;
        if (
          nextRace.status !== 'intro' &&
          nextRace.status !== 'countdown' &&
          nextRace.status !== 'running' &&
          nextRace.status !== 'finished'
        ) {
          break;
        }

        const isRideHeld =
          rideKeyHeldRef.current || ridePointersRef.current.size > 0;
        const freshTaps = pendingTapsRef.current;
        pendingTapsRef.current = 0;

        parserRef.current = stepRideParser(
          parserRef.current,
          isRideHeld,
          freshTaps,
          stepSec
        );

        const keySteer =
          (rightKeyHeldRef.current ? 1 : 0) - (leftKeyHeldRef.current ? 1 : 0);
        const steerDir =
          keySteer !== 0 ? keySteer : touchSteerValRef.current;

        const aiResult = computeAiControlsForRace(nextRace, stepSec);
        nextRace = { ...nextRace, riders: aiResult.updatedRiders };
        const player = nextRace.riders.find((r) => r.isPlayer);
        if (player) {
          aiResult.inputs.set(player.riderId, {
            effortMode: parserRef.current.effortMode,
            cadenceHz: parserRef.current.recentCadenceHz,
            steerDir,
          });
        }

        nextRace = stepKeirinRaceState(nextRace, aiResult.inputs, stepSec);
      }

      raceStateRef.current = nextRace;

      if (soundRef.current) {
        if (prevRace.status === 'countdown' && nextRace.status === 'running') {
          playKeirinTone(880, 0.22, 'square', 0.08);
        } else if (!prevRace.derny.exiting && nextRace.derny.exiting) {
          playKeirinTone(660, 0.24, 'triangle', 0.08);
        } else if (prevRace.status === 'running' && nextRace.status === 'finished') {
          playKeirinTone(784, 0.28, 'triangle', 0.09);
        }
      }

      const discreteEvent =
        nextRace.status !== prevRace.status ||
        nextRace.phase !== prevRace.phase ||
        nextRace.finishedCount !== prevRace.finishedCount ||
        nextRace.derny.exiting !== prevRace.derny.exiting;

      const shouldPollHud =
        nextRace.status !== 'finished' &&
        now - lastHudSync >= HUD_SYNC_INTERVAL_MS;

      if (discreteEvent || shouldPollHud) {
        lastHudSync = now;
        setHud(toKeirinHudSnapshot(nextRace));
      }

      if (
        nextRace.status === 'intro' ||
        nextRace.status === 'countdown' ||
        nextRace.status === 'running' ||
        nextRace.status === 'finished'
      ) {
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [activeStatus]);

  // PC keyboard bindings: Space (Ride/Skip Intro), A/D or Arrows (Steer), Esc (Pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const status = raceStateRef.current.status;

      if (status === 'intro' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        if (!e.repeat) skipIntro();
        return;
      }

      if (e.code === 'Escape') {
        if (
          status === 'intro' ||
          status === 'countdown' ||
          status === 'running' ||
          status === 'paused'
        ) {
          e.preventDefault();
          if (!e.repeat) togglePause();
        }
        return;
      }

      if (status !== 'countdown' && status !== 'running') return;

      if (e.code === 'Space') {
        e.preventDefault();
        rideKeyHeldRef.current = true;
        if (!e.repeat) {
          pendingTapsRef.current += 1;
        }
        return;
      }

      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        e.preventDefault();
        leftKeyHeldRef.current = true;
        return;
      }

      if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        e.preventDefault();
        rightKeyHeldRef.current = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        rideKeyHeldRef.current = false;
      } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        leftKeyHeldRef.current = false;
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        rightKeyHeldRef.current = false;
      }
    };

    const onVisibility = () => {
      if (document.hidden) clearInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clearInputs, skipIntro, togglePause]);

  const onRidePointerDown = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    ridePointersRef.current.add(e.pointerId);
    pendingTapsRef.current += 1;
  }, []);

  const onRidePointerEnd = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    ridePointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  }, []);

  const updateSteerFromPointer = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawRel = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const clamped = Math.max(-1, Math.min(1, rawRel * 1.18));
    const deadzone = 0.14;
    const absVal = Math.abs(clamped);
    if (absVal < deadzone) {
      touchSteerValRef.current = 0;
    } else {
      const normalized = (absVal - deadzone) / (1 - deadzone);
      touchSteerValRef.current = Math.sign(clamped) * Math.pow(normalized, 1.12);
    }
    setTouchSteerValue(touchSteerValRef.current);
  }, []);

  const onSteerPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      activeSteerPointerRef.current = e.pointerId;
      updateSteerFromPointer(e);
    },
    [updateSteerFromPointer]
  );

  const onSteerPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (activeSteerPointerRef.current !== e.pointerId) return;
      updateSteerFromPointer(e);
    },
    [updateSteerFromPointer]
  );

  const onSteerPointerEnd = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (activeSteerPointerRef.current !== e.pointerId) return;
    activeSteerPointerRef.current = null;
    touchSteerValRef.current = 0;
    setTouchSteerValue(0);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  }, []);

  return {
    hud,
    selectedDifficultyId,
    selectDifficulty,
    selectedRiderId,
    selectRider,
    raceStateRef,
    soundEnabled,
    toggleSound,
    touchSteerValue,
    startRace,
    skipIntro,
    togglePause,
    resetToSetup,
    onRidePointerDown,
    onRidePointerEnd,
    onSteerPointerDown,
    onSteerPointerMove,
    onSteerPointerEnd,
  };
};
