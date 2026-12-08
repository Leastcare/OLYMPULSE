import { useCallback, useEffect, useRef, useState } from 'react';
import { useKeirinEngine } from '../../hooks/useKeirinEngine';
import { useLeaderboardSubmit } from '../../hooks/useLeaderboardSubmit';
import { useViewportLayout } from '../../hooks/viewportLayout';
import { KEIRIN_CONFIG } from '../../keirin/config';
import { KeirinSceneController } from '../../keirin/KeirinSceneController';
import { normalizeSportDifficulty } from '../../../shared/leaderboard';
import type { LeaderboardDifficulty } from '../../../shared/leaderboard';
import { isWebGLAvailable } from '../../three/webglSupport';
import { EventLoadingOverlay } from '../EventLoadingOverlay';
import { KeirinHudOverlay } from './KeirinHudOverlay';
import { KeirinResultsCard } from './KeirinResultsCard';
import { KeirinSetupCard } from './KeirinSetupCard';

type KeirinRaceViewProps = {
  onReturnToHub: () => void;
  onOpenLeaderboard?: (difficulty: LeaderboardDifficulty) => void;
};

export const KeirinRaceView = ({
  onReturnToHub,
  onOpenLeaderboard,
}: KeirinRaceViewProps) => {
  const {
    hud,
    selectedDifficultyId,
    selectDifficulty,
    selectedRiderId,
    selectRider,
    raceStateRef,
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
  } = useKeirinEngine();

  const layout = useViewportLayout();
  const isMobileLayout = layout !== 'desktop';
  const isPortrait = layout === 'mobile-portrait';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(() =>
    isWebGLAvailable() ? null : 'WebGL unavailable'
  );

  const [peekTrackOnResults, setPeekTrackOnResults] = useState(false);
  const [skipCelebrationWait, setSkipCelebrationWait] = useState(false);
  const [celebrationDelayElapsed, setCelebrationDelayElapsed] = useState(false);
  const [assetsReady, setAssetsReady] = useState(() => fallbackReason !== null);
  const [hideLoader, setHideLoader] = useState(() => fallbackReason !== null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadLabel, setLoadLabel] = useState('Initializing Velodrome...');
  const [runNonce, setRunNonce] = useState(1);
  const {
    saveState,
    submit: submitRecord,
    retry: retrySave,
    reset: resetSaveState,
  } = useLeaderboardSubmit();

  const handleFallback = useCallback((reason: string) => {
    setFallbackReason(reason);
  }, []);

  useEffect(() => {
    if (hud.status !== 'finished') {
      return;
    }
    const playerStanding = hud.standings.find((s) => s.isPlayer);
    if (playerStanding && playerStanding.finishTimeMs !== null) {
      const rank = playerStanding.finishRank ?? playerStanding.liveRank;
      const diff = normalizeSportDifficulty(hud.difficultyId) ?? 'medium';
      submitRecord({
        sport: 'keirin',
        difficulty: diff,
        submissionId: `keirin-${runNonce}-${Math.round(playerStanding.finishTimeMs)}-${rank}-${selectedRiderId}`,
        finishTimeMs: Math.round(playerStanding.finishTimeMs),
        rank,
        riderName: playerStanding.displayName,
        peakSpeedKmh: Math.round(playerStanding.speedKmh),
      });
    }
    const timer = window.setTimeout(() => {
      setCelebrationDelayElapsed(true);
    }, 3000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    hud.status,
    hud.standings,
    hud.difficultyId,
    selectedRiderId,
    runNonce,
    submitRecord,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || fallbackReason !== null) return;

    let active = true;
    let fadeTimer = 0;
    let controller: KeirinSceneController | null = null;
    try {
      controller = new KeirinSceneController({
        container,
        getRaceState: () => raceStateRef.current,
        onLoadProgress: (fraction, label) => {
          if (active) {
            setLoadProgress(fraction);
            setLoadLabel(label);
          }
        },
        onAssetsReady: () => {
          if (active) {
            setLoadProgress(1);
            setLoadLabel('Velodrome Ready');
            setAssetsReady(true);
            fadeTimer = window.setTimeout(() => {
              if (active) setHideLoader(true);
            }, 320);
          }
        },
        onFallbackTo2D: handleFallback,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Velodrome WebGL initialization failed';
      queueMicrotask(() => {
        if (active) {
          setAssetsReady(true);
          setHideLoader(true);
          handleFallback(msg);
        }
      });
      return;
    }

    return () => {
      active = false;
      window.clearTimeout(fadeTimer);
      controller?.dispose();
    };
  }, [fallbackReason, handleFallback, raceStateRef]);

  const isIdle = hud.status === 'idle';
  const isActive =
    hud.status === 'intro' ||
    hud.status === 'countdown' ||
    hud.status === 'running' ||
    hud.status === 'paused';
  const isFinished = hud.status === 'finished';
  const showResultsCard =
    isFinished &&
    !peekTrackOnResults &&
    (skipCelebrationWait || celebrationDelayElapsed);

  const winnerEntry = hud.standings[0];
  const bumpPx =
    hud.status === 'running' && hud.playerBumpActive
      ? Math.round(hud.playerContactSeverity * 4)
      : 0;

  return (
    <div className="relative h-[100dvh] w-full select-none overflow-hidden bg-[#080b10] text-[#f5f7fa]">
      {/* Persistent 3D Velodrome Viewport or Lightweight 2D Oval Fallback */}
      <section
        className="absolute inset-0 h-full w-full overflow-hidden transition-transform duration-75"
        style={
          bumpPx > 0
            ? {
                transform: `translate3d(${((hud.elapsedMs % 2 === 0 ? 1 : -1) * bumpPx).toString()}px, ${(bumpPx * 0.5).toString()}px, 0)`,
              }
            : undefined
        }
      >
        {fallbackReason === null ? (
          <div
            ref={containerRef}
            className="h-full w-full touch-none"
            aria-label="OLYMPULSE 3D Indoor Velodrome"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-[#0b0f17] p-4">
            <div className="w-full max-w-2xl border border-white/15 bg-[#10151e] p-4">
              <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300">
                <span>2D Velodrome Monitor ({fallbackReason})</span>
                <span className="font-mono text-white">
                  Lap {hud.currentLap}/{hud.totalLaps}
                </span>
              </div>
              <div className="space-y-1.5">
                {hud.standings.map((entry) => {
                  const pct = Math.min(
                    100,
                    Math.max(
                      0,
                      (entry.distanceMeters / KEIRIN_CONFIG.totalDistanceMeters) *
                        100
                    )
                  );
                  return (
                    <div
                      key={entry.riderId}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span className="w-14 shrink-0 font-mono font-bold text-slate-300">
                        #{entry.bibNumber} {entry.teamCode}
                      </span>
                      <div className="h-3 flex-1 overflow-hidden bg-slate-800">
                        <div
                          className="h-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: entry.primaryColor,
                          }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono text-[10px] text-slate-300">
                        {entry.speedKmh} km/h
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {isIdle && (
          <div className="pointer-events-none absolute inset-0 bg-[#080b10]/82" />
        )}
      </section>

      {!hideLoader && fallbackReason === null && (
        <EventLoadingOverlay
          eventKind="keirin"
          progress={loadProgress}
          stageLabel={loadLabel}
          visible={!assetsReady}
        />
      )}

      {/* Active Race & Pause Broadcast HUD */}
      {isActive && (
        <KeirinHudOverlay
          hud={hud}
          isMobileLayout={isMobileLayout}
          isPortrait={isPortrait}
          touchSteerValue={touchSteerValue}
          onTogglePause={togglePause}
          onSkipIntro={skipIntro}
          onResetToSetup={resetToSetup}
          onReturnToHub={onReturnToHub}
          onRidePointerDown={onRidePointerDown}
          onRidePointerEnd={onRidePointerEnd}
          onSteerPointerDown={onSteerPointerDown}
          onSteerPointerMove={onSteerPointerMove}
          onSteerPointerEnd={onSteerPointerEnd}
        />
      )}

      {/* Pre-Race Keirin Setup Overlay */}
      {isIdle && (
        <div className="relative z-10 flex h-full w-full flex-col overflow-y-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:justify-center sm:px-6">
          <div className="mx-auto w-full max-w-4xl">
            <KeirinSetupCard
              selectedRiderId={selectedRiderId}
              selectedDifficultyId={selectedDifficultyId}
              onSelectRider={selectRider}
              onSelectDifficulty={selectDifficulty}
              onStartRace={() => {
                setPeekTrackOnResults(false);
                setSkipCelebrationWait(false);
                setCelebrationDelayElapsed(false);
                setRunNonce((n) => n + 1);
                resetSaveState();
                startRace(false);
              }}
              onOpenLeaderboard={
                onOpenLeaderboard
                  ? () =>
                      onOpenLeaderboard(
                        normalizeSportDifficulty(selectedDifficultyId) ?? 'medium'
                      )
                  : undefined
              }
              onReturnToHub={onReturnToHub}
            />
          </div>
        </div>
      )}

      {/* Post-Race Celebration Beat & Delayed Results Presentation */}
      {isFinished && !showResultsCard && (
        <div className="pointer-events-none relative z-20 flex h-full w-full flex-col justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3 border-l-4 border-[#d4a72c] bg-[#0b0f17]/94 px-4 py-3 shadow-2xl">
            <div>
              <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
                Official Result • Track Celebration
              </div>
              {winnerEntry && (
                <div className="mt-0.5 text-sm font-black uppercase tracking-wide text-white sm:text-base">
                  {winnerEntry.displayName} ({winnerEntry.teamCode}) —{' '}
                  <span className="font-mono text-[#e5b842] tabular-nums">
                    {winnerEntry.finishTimeMs !== null
                      ? `${(winnerEntry.finishTimeMs / 1000).toFixed(2)}s`
                      : '--'}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setPeekTrackOnResults(false);
                setSkipCelebrationWait(true);
              }}
              className="pointer-events-auto cursor-pointer bg-orange-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400"
            >
              View Results ▶
            </button>
          </div>
        </div>
      )}

      {showResultsCard && (
        <div className="pointer-events-none relative z-20 flex h-full w-full flex-col justify-end p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5">
          <div className="pointer-events-auto mx-auto flex max-h-[64dvh] w-full max-w-2xl flex-col gap-1.5 overflow-y-auto">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPeekTrackOnResults(true)}
                className="cursor-pointer border border-white/20 bg-[#0b0f17]/94 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-slate-200 hover:border-orange-400"
              >
                View Track Celebration
              </button>
            </div>
            <KeirinResultsCard
              hud={hud}
              saveState={saveState}
              onRetrySave={retrySave}
              onOpenLeaderboard={
                onOpenLeaderboard
                  ? () =>
                      onOpenLeaderboard(
                        normalizeSportDifficulty(hud.difficultyId) ?? 'medium'
                      )
                  : undefined
              }
              onRaceAgain={() => {
                setPeekTrackOnResults(false);
                setSkipCelebrationWait(false);
                setCelebrationDelayElapsed(false);
                setRunNonce((n) => n + 1);
                resetSaveState();
                startRace(true);
              }}
              onChangeSetup={() => {
                setPeekTrackOnResults(false);
                setSkipCelebrationWait(false);
                setCelebrationDelayElapsed(false);
                resetSaveState();
                resetToSetup();
              }}
              onReturnToHub={onReturnToHub}
            />
          </div>
        </div>
      )}
    </div>
  );
};
