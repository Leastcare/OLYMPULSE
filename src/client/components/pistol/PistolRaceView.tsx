import { useCallback, useEffect, useRef, useState } from 'react';
import { usePistolEngine } from '../../hooks/usePistolEngine';
import { useViewportLayout } from '../../hooks/viewportLayout';
import { PistolSceneController } from '../../pistol/PistolSceneController';
import { isWebGLAvailable } from '../../three/webglSupport';
import { PistolFallbackRange } from './PistolFallbackRange';
import { PistolHudOverlay } from './PistolHudOverlay';
import { PistolIntroCard } from './PistolIntroCard';
import { PistolReticle } from './PistolReticle';
import { PistolResultsCard } from './PistolResultsCard';
import { PistolRoundResultsCard } from './PistolRoundResultsCard';

type PistolRaceViewProps = {
  onReturnToHub: () => void;
};

const readCoarsePointer = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches;

/**
 * Full-screen 25m Rapid-Fire Pistol shell. The WebGL canvas stays mounted for
 * the whole session (intro, series, results, orientation changes); only the
 * overlays change.
 */
export const PistolRaceView = ({ onReturnToHub }: PistolRaceViewProps) => {
  const engine = usePistolEngine();
  const {
    hud,
    competitionRef,
    updateViewAspect,
    getCinematicElapsedMs,
    getFinalElapsedMs,
  } = engine;
  const layout = useViewportLayout();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(() =>
    isWebGLAvailable() ? null : 'WebGL unavailable'
  );
  const [viewAspect, setViewAspect] = useState(16 / 9);
  const [coarsePointer] = useState(readCoarsePointer);

  const handleFallback = useCallback((reason: string) => {
    setFallbackReason(reason);
  }, []);

  // Track the viewport aspect: gameplay aim-to-world mapping depends on it.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const sync = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width > 0 && height > 0) {
        updateViewAspect(width / height);
        setViewAspect(width / height);
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(container);
    return () => {
      observer.disconnect();
    };
  }, [updateViewAspect]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || fallbackReason !== null) {
      return;
    }
    let controller: PistolSceneController | null = null;
    try {
      controller = new PistolSceneController({
        container,
        getState: () => competitionRef.current.round,
        getCompetition: () => competitionRef.current,
        getCinematicElapsedMs,
        getFinalElapsedMs,
        onFallbackTo2D: handleFallback,
      });
    } catch (err: unknown) {
      console.warn(
        '[OLYMPULSE Pistol] WebGL scene failed, using 2D fallback:',
        err
      );
      queueMicrotask(() => handleFallback('WebGL scene failed'));
    }
    return () => {
      controller?.dispose();
    };
  }, [
    fallbackReason,
    handleFallback,
    competitionRef,
    getCinematicElapsedMs,
    getFinalElapsedMs,
  ]);

  const showFireButton = layout !== 'desktop' || coarsePointer;
  // The reticle appears once the camera has zoomed to the targets (last countdown step).
  const reticleVisible =
    hud.phase === 'round' &&
    !hud.paused &&
    (hud.status === 'series' ||
      (hud.status === 'countdown' && hud.countdownStep === 1));
  const aimActive = hud.status !== 'idle' && !hud.resultsVisible;

  return (
    <div
      className="relative h-[100dvh] w-full touch-none select-none overflow-hidden overscroll-none bg-[#080b10]"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={containerRef} className="absolute inset-0" />

      {fallbackReason !== null && (
        <PistolFallbackRange
          aspect={viewAspect}
          statuses={hud.targetStatuses}
        />
      )}

      <div
        className={`absolute inset-0 z-10 touch-none ${
          aimActive && !coarsePointer ? 'cursor-none' : ''
        }`}
        onPointerDown={engine.onAimPointerDown}
        onPointerMove={engine.onAimPointerMove}
        onPointerUp={engine.onAimPointerEnd}
        onPointerCancel={engine.onAimPointerEnd}
        onLostPointerCapture={engine.onAimPointerEnd}
      >
        <PistolReticle
          reticleRef={engine.reticleRef}
          visible={reticleVisible}
        />
      </div>

      <PistolHudOverlay
        hud={hud}
        timerBarRef={engine.timerBarRef}
        showFireButton={showFireButton}
        soundEnabled={engine.soundEnabled}
        onToggleSound={engine.toggleSound}
        onTogglePause={engine.togglePause}
        onRestart={engine.restartCompetition}
        onReturnToHub={onReturnToHub}
        onFirePointerDown={engine.onFirePointerDown}
      />

      {engine.cinematicActive && (
        <div className="pointer-events-none absolute inset-0 z-30 select-none">
          <div className="absolute inset-x-0 top-0 h-[9%] bg-black/85" />
          <div className="absolute inset-x-0 bottom-0 h-[9%] bg-black/85" />
          <div className="animate-broadcast-in absolute bottom-[12%] left-3 border-l-4 border-orange-500 bg-[#0b0f17]/85 px-3 py-2 sm:left-6">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#d4a72c]">
              Shooting • 25m Rapid-Fire Pistol
            </p>
            <p className="text-lg font-black uppercase tracking-wider text-white sm:text-xl">
              Round 1 of {hud.totalRounds}
            </p>
          </div>
          <button
            type="button"
            onClick={engine.skipCinematic}
            className="pointer-events-auto absolute bottom-[12%] right-3 cursor-pointer border border-white/30 bg-[#0b0f17]/85 px-4 py-2 text-xs font-black uppercase tracking-wider text-white hover:border-orange-400 sm:right-6"
          >
            Skip ▸
          </button>
        </div>
      )}

      {hud.phase === 'idle' && !engine.cinematicActive && (
        <PistolIntroCard
          sensitivityLevel={engine.sensitivityLevel}
          onSensitivityChange={engine.setSensitivityLevel}
          difficulty={hud.difficulty}
          onDifficultyChange={engine.setDifficulty}
          shooterId={hud.playerShooterId}
          onShooterChange={engine.setShooter}
          onStart={engine.startCompetition}
          onReturnToHub={onReturnToHub}
        />
      )}

      {hud.phase === 'round-results' && (
        <PistolRoundResultsCard
          hud={hud}
          onNextRound={engine.skipRoundResults}
          onTogglePause={engine.togglePause}
          onRestart={engine.restartCompetition}
          onReturnToHub={onReturnToHub}
        />
      )}

      {hud.phase === 'finished' && hud.finalResult && !engine.finalRevealed && (
        <div className="pointer-events-none absolute inset-0 z-30 select-none">
          <div className="animate-broadcast-in absolute bottom-[6%] left-3 border-l-4 border-orange-500 bg-[#0b0f17]/85 px-3 py-2 sm:left-6">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#d4a72c]">
              Competition complete
            </p>
            <p className="font-mono text-2xl font-black tabular-nums text-white">
              {hud.finalResult.totalScore}
              <span className="text-sm text-slate-400">
                {' '}
                /{hud.finalResult.maxScore}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={engine.skipFinalCelebration}
            className="pointer-events-auto absolute bottom-[6%] right-3 cursor-pointer border border-white/30 bg-[#0b0f17]/85 px-4 py-2 text-xs font-black uppercase tracking-wider text-white hover:border-orange-400 sm:right-6"
          >
            Results ▸
          </button>
        </div>
      )}

      {hud.phase === 'finished' && hud.finalResult && engine.finalRevealed && (
        <PistolResultsCard
          result={hud.finalResult}
          onPlayAgain={engine.startCompetition}
          onReturnToHub={onReturnToHub}
        />
      )}

      {fallbackReason !== null && (
        <p className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          2D fallback: {fallbackReason}
        </p>
      )}
    </div>
  );
};
