import { Suspense, lazy, useCallback, useState } from 'react';
import { useSprintEngine } from '../hooks/useSprintEngine';
import { isWebGLAvailable } from '../three/webglSupport';
import type { CountdownStep, RacePhase, TimingGrade } from '../types/sprint';
import { AthleteSprite } from './AthleteSprite';
import { BurstMeter } from './BurstMeter';
import { DifficultySelectCard } from './DifficultySelectCard';
import { PodiumResultsCard } from './PodiumResultsCard';

const LazyThreeSprintViewport = lazy(() =>
  import('./ThreeSprintViewport').then((mod) => ({
    default: mod.ThreeSprintViewport,
  }))
);

const PHASE_LABELS: Record<RacePhase, string> = {
  start: 'PHASE 1 • START (0–15m)',
  drive: 'PHASE 2 • DRIVE (15–75m)',
  finish: 'PHASE 3 • FINISH (75–100m)',
};

const PHASE_BADGES: Record<RacePhase, string> = {
  start: 'border-sky-400/50 bg-sky-500/20 text-sky-200',
  drive: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
  finish: 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200',
};

const COUNTDOWN_TEXT: Record<CountdownStep, string> = {
  ready: 'READY',
  '3': '3',
  '2': '2',
  '1': '1',
  set: 'SET...',
};

const FEEDBACK_STYLES: Record<TimingGrade, string> = {
  perfect: 'border-emerald-300 bg-emerald-500/25 text-emerald-200',
  good: 'border-amber-300 bg-amber-500/25 text-amber-200',
  early: 'border-rose-400 bg-rose-500/25 text-rose-200',
  late: 'border-orange-400 bg-orange-500/25 text-orange-200',
};

const formatRaceTime = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;

const formatOrdinal = (rank: number): string => {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `${rank}th`;
};

export const SprintRaceView = () => {
  const {
    hud,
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
    onSprintPointerEnd,
    onActionPointerDown,
  } = useSprintEngine();

  const [webglAvailable] = useState<boolean>(() => isWebGLAvailable());
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(() =>
    isWebGLAvailable() ? '3d' : '2d'
  );

  const handleFallbackTo2D = useCallback((reason: string) => {
    setFallbackReason(reason);
    setViewMode('2d');
  }, []);

  const canUse3D = webglAvailable && fallbackReason === null;
  const activeViewMode: '3d' | '2d' =
    viewMode === '3d' && canUse3D ? '3d' : '2d';

  const toggleViewMode = () => {
    if (!canUse3D) return;
    setViewMode((prev) => (prev === '3d' ? '2d' : '3d'));
  };

  const isActiveRace = hud.status === 'countdown' || hud.status === 'running';
  const showStartAction =
    hud.status === 'countdown' ||
    (hud.status === 'running' && hud.startReactionPending);
  const showBurstAction = hud.canActivateBurst;
  const actionEnabled = showStartAction || showBurstAction;

  const canHoldSprint =
    hud.status === 'running' &&
    !hud.startReactionPending &&
    !hud.falseStartActive &&
    !hud.playerFinished;

  return (
    <div className="flex min-h-screen w-full select-none flex-col justify-between bg-slate-950 px-3 py-2.5 text-slate-100 sm:px-6 sm:py-4">
      {/* Top Broadcast Header */}
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-400 font-black text-slate-950 shadow">
            OP
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-orange-400">
              OLYMPULSE • {hud.difficultyName}
            </p>
            <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
              100m Sprint Heat
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={!canUse3D}
            onClick={toggleViewMode}
            className={`cursor-pointer rounded-xl border px-2.5 py-2 text-xs font-extrabold tracking-wide transition disabled:cursor-not-allowed disabled:opacity-50 ${
              activeViewMode === '3d'
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
            }`}
            title={
              canUse3D
                ? `Switch to ${activeViewMode === '3d' ? '2D' : '3D'} view`
                : (fallbackReason ?? 'WebGL unavailable — using 2D fallback')
            }
          >
            {activeViewMode.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleSound}
            className="cursor-pointer rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-600"
            title={soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {soundEnabled ? '🔊' : '🔇'}
          </button>

          <div className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-right sm:px-3">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">
              Pos • Clock
            </div>
            <div className="font-mono text-base font-black leading-none text-white sm:text-lg">
              <span className="mr-1.5 text-amber-300">
                {formatOrdinal(hud.playerRank)}/{hud.totalRacers}
              </span>
              {formatRaceTime(hud.elapsedMs)}
            </div>
          </div>
        </div>
      </header>

      {/* Main Stadium & Track */}
      <main className="mx-auto my-2 flex w-full max-w-3xl flex-1 flex-col justify-center gap-2.5">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide sm:text-[11px] ${PHASE_BADGES[hud.phase]}`}
          >
            {PHASE_LABELS[hud.phase]}
          </span>

          {hud.playerFinished && hud.status === 'running' ? (
            <div className="animate-pop rounded-full border border-emerald-400/60 bg-emerald-500/20 px-3 py-0.5 text-xs font-bold text-emerald-200">
              Crossed line in {formatRaceTime(hud.elapsedMs)} — waiting for
              heat...
            </div>
          ) : (
            hud.lastFeedback && (
              <div
                key={hud.lastFeedback.detailText}
                className={`animate-pop rounded-full border px-3 py-0.5 text-xs font-extrabold tracking-wide ${FEEDBACK_STYLES[hud.lastFeedback.grade]}`}
              >
                {hud.lastFeedback.detailText}
              </div>
            )
          )}
        </div>

        {/* 3D Stadium or 2D 4-Lane Track */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-xl">
          {activeViewMode === '3d' ? (
            <div className="relative">
              <Suspense
                fallback={
                  <div className="flex h-56 w-full items-center justify-center bg-slate-950 text-xs font-semibold text-slate-400 sm:h-72">
                    Loading 3D Stadium...
                  </div>
                }
              >
                <LazyThreeSprintViewport
                  renderSnapshotRef={renderSnapshotRef}
                  onFallbackTo2D={handleFallbackTo2D}
                />
              </Suspense>

              {/* Top Stadium Overlay Pill */}
              <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-2">
                <span className="rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200 backdrop-blur-xs">
                  3D Broadcast
                </span>
              </div>

              {/* Countdown / GO! Overlay over 3D Viewport */}
              {(hud.status === 'countdown' ||
                (hud.status === 'running' && hud.startReactionPending)) && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/40">
                  {hud.startReactionPending ? (
                    <div className="animate-pop rounded-xl border-2 border-emerald-300 bg-emerald-500 px-5 py-1.5 text-lg font-black tracking-widest text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.85)] sm:text-2xl">
                      GO! PRESS START!
                    </div>
                  ) : (
                    <div
                      key={hud.countdownStep}
                      className={`animate-pop rounded-xl border px-5 py-1.5 font-mono text-xl font-black tracking-widest shadow-lg sm:text-2xl ${
                        hud.countdownStep === 'set'
                          ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                          : 'border-slate-600 bg-slate-900/90 text-white'
                      }`}
                    >
                      {COUNTDOWN_TEXT[hud.countdownStep]}
                    </div>
                  )}
                </div>
              )}

              {/* Compact 4-Lane Telemetry Strip (until 3D athlete models arrive in Stage 4C) */}
              <div className="grid grid-cols-4 gap-1 border-t border-slate-800 bg-slate-950/90 px-2 py-1.5">
                {hud.racers.map((racer) => {
                  const isPlayer = racer.identity.controller === 'human';
                  return (
                    <div
                      key={racer.racerId}
                      className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 text-[10px] ${
                        isPlayer
                          ? 'border-amber-400/60 bg-orange-500/15 font-bold text-white'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: racer.identity.jersey.primary,
                          }}
                        />
                        <span className="truncate">
                          {isPlayer ? 'YOU' : racer.identity.team.code}
                        </span>
                      </div>
                      <span className="font-mono text-[10px]">
                        {racer.finished && racer.finishTimeMs !== null
                          ? formatRaceTime(racer.finishTimeMs)
                          : `${racer.distanceMeters.toFixed(0)}m`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {/* Floodlit Stadium Header (2D Fallback) */}
              <div className="relative h-14 w-full overflow-hidden bg-gradient-to-b from-slate-950 via-indigo-950/60 to-slate-900 px-4 pt-2 sm:h-16">
                <div className="flex justify-between opacity-75">
                  <div className="flex gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200 shadow-[0_0_10px_rgba(253,230,138,0.9)]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200 shadow-[0_0_10px_rgba(253,230,138,0.9)]" />
                  </div>
                  <span className="text-[9px] font-bold uppercase tracking-[0.24em] text-slate-400/80 sm:text-[10px]">
                    OLYMPULSE STADIUM • 4-LANE FINAL
                  </span>
                  <div className="flex gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200 shadow-[0_0_10px_rgba(253,230,138,0.9)]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200 shadow-[0_0_10px_rgba(253,230,138,0.9)]" />
                  </div>
                </div>
                <div className="mt-1.5 h-6 w-full rounded-t-xl border-t border-slate-700/60 bg-[radial-gradient(circle_at_center,rgba(251,146,60,0.22),transparent_70%)] opacity-80" />

                {(hud.status === 'countdown' ||
                  (hud.status === 'running' && hud.startReactionPending)) && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px]">
                    {hud.startReactionPending ? (
                      <div className="animate-pop rounded-xl border-2 border-emerald-300 bg-emerald-500 px-5 py-1 text-lg font-black tracking-widest text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.85)] sm:text-2xl">
                        GO! PRESS START!
                      </div>
                    ) : (
                      <div
                        key={hud.countdownStep}
                        className={`animate-pop rounded-xl border px-5 py-1 font-mono text-xl font-black tracking-widest shadow-lg sm:text-2xl ${
                          hud.countdownStep === 'set'
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-slate-600 bg-slate-900/90 text-white'
                        }`}
                      >
                        {COUNTDOWN_TEXT[hud.countdownStep]}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 4-Lane Clay Track (2D Fallback) */}
              <div className="relative border-t-2 border-white/25 bg-gradient-to-r from-[#8c2d19] via-[#9e331b] to-[#7c2314] px-3 py-2 sm:px-5">
                <div className="pointer-events-none absolute inset-y-0 left-12 right-10 sm:left-16 sm:right-14">
                  <div
                    className="absolute inset-y-0 border-l border-dashed border-sky-300/60"
                    style={{ left: '15%' }}
                  >
                    <span className="ml-0.5 rounded bg-slate-950/65 px-1 text-[8px] font-bold text-sky-200">
                      15m
                    </span>
                  </div>
                  <div
                    className="absolute inset-y-0 border-l border-dashed border-cyan-300/75"
                    style={{ left: '75%' }}
                  >
                    <span className="ml-0.5 rounded bg-slate-950/70 px-1 text-[8px] font-bold text-cyan-200">
                      75m
                    </span>
                  </div>
                  <div className="absolute inset-y-0 right-0 w-1.5 bg-[repeating-linear-gradient(to_bottom,#fff_0_5px,#0f172a_5px_10px)] opacity-90" />
                </div>

                <div className="space-y-1.5">
                  {hud.racers.map((racer) => {
                    const isPlayer = racer.identity.controller === 'human';
                    return (
                      <div
                        key={racer.racerId}
                        className={`relative flex items-center rounded-lg border px-1.5 py-0.5 ${
                          isPlayer
                            ? 'border-amber-300/80 bg-orange-950/55 shadow-[inset_0_0_12px_rgba(251,191,36,0.22)]'
                            : 'border-white/15 bg-black/15'
                        }`}
                      >
                        <div className="z-10 flex w-9 shrink-0 items-center gap-1 sm:w-12">
                          <span
                            className="flex h-5 w-5 items-center justify-center rounded text-[9px] font-black text-slate-950"
                            style={{
                              backgroundColor: racer.identity.jersey.primary,
                            }}
                          >
                            L{racer.lane}
                          </span>
                          <span className="hidden text-[9px] font-extrabold text-white/90 sm:inline">
                            {racer.identity.team.code}
                          </span>
                        </div>

                        <div className="relative h-10 flex-1 overflow-visible sm:h-11">
                          <div className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 text-[9px] font-bold text-white/60">
                            {isPlayer ? (
                              <span className="rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black text-slate-950">
                                YOU • {racer.identity.team.code}
                              </span>
                            ) : (
                              <span>
                                {racer.identity.displayName} •{' '}
                                {racer.identity.team.code}
                              </span>
                            )}
                          </div>

                          <div
                            ref={registerRunnerRef(racer.racerId)}
                            className="pointer-events-none absolute inset-y-0 left-0 right-4 will-change-transform"
                          >
                            <div className="flex h-full -translate-x-1/2 items-center">
                              <AthleteSprite
                                pose={racer.pose}
                                jersey={racer.identity.jersey}
                                compact
                              />
                            </div>
                          </div>
                        </div>

                        <div className="z-10 w-11 shrink-0 text-right font-mono text-[10px] font-bold text-orange-100 sm:w-14">
                          {racer.finished && racer.finishTimeMs !== null
                            ? formatRaceTime(racer.finishTimeMs)
                            : `${racer.distanceMeters.toFixed(0)}m`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Player Stamina, Speed & Burst Charge HUD */}
          <div className="grid grid-cols-3 gap-2.5 border-t border-slate-800 bg-slate-900/95 p-2.5 sm:gap-3 sm:p-3.5">
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Stamina</span>
                <span
                  className={`font-bold ${
                    hud.isExhausted
                      ? 'text-rose-400'
                      : hud.isSprinting && canHoldSprint
                        ? 'text-orange-300'
                        : 'text-sky-300'
                  }`}
                >
                  {hud.isExhausted
                    ? 'TIRED'
                    : hud.isSprinting && canHoldSprint
                      ? 'PUSH'
                      : 'REST'}
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.isExhausted
                      ? 'bg-rose-500'
                      : hud.stamina < 25
                        ? 'bg-amber-400'
                        : hud.stamina >= 50
                          ? 'bg-emerald-400'
                          : 'bg-lime-400'
                  }`}
                  style={{ width: `${hud.stamina}%` }}
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-white/40"
                  style={{ left: '50%' }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Pace</span>
                <span className="font-mono font-bold text-amber-300">
                  {hud.speedPercent}%
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.burstActive
                      ? 'bg-cyan-300'
                      : 'bg-gradient-to-r from-orange-500 to-amber-300'
                  }`}
                  style={{ width: `${hud.speedPercent}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Burst</span>
                <span className="font-mono font-bold text-cyan-300">
                  {hud.burstUsed
                    ? hud.burstActive
                      ? 'ACTIVE'
                      : 'USED'
                    : `${Math.round(hud.burstCharge)}%`}
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-75"
                  style={{
                    width: `${hud.burstActive ? 100 : hud.burstCharge}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* WebGL Fallback Banner (only shown if WebGL failed or is unavailable) */}
        {(!webglAvailable || fallbackReason !== null) && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-center text-[11px] text-amber-200">
            2D Track active ({fallbackReason ?? 'WebGL unavailable on this device'}).
          </div>
        )}

        {/* Phase 3 Final Burst Timing Meter (Appears at 75m!) */}
        {hud.phase === 'finish' &&
          hud.status === 'running' &&
          !hud.playerFinished && (
            <BurstMeter
              burstNeedleRef={burstNeedleRef}
              targetCenter={hud.burstTargetCenter}
              perfectHalfWidth={hud.burstPerfectHalfWidth}
              goodHalfWidth={hud.burstGoodHalfWidth}
              burstCharge={hud.burstCharge}
              burstChargeConsumed={hud.burstChargeConsumed}
              burstUsed={hud.burstUsed}
              burstActive={hud.burstActive}
              activeBurstPower={hud.activeBurstPower}
              burstGrade={hud.burstGrade}
            />
          )}

        {/* Pre-race Difficulty Selection */}
        {hud.status === 'idle' && (
          <DifficultySelectCard
            selectedDifficultyId={selectedDifficultyId}
            onSelectDifficulty={selectDifficulty}
            onStartRace={startRace}
          />
        )}

        {/* Post-race Podium & Full Heat Standings */}
        {hud.status === 'finished' && hud.raceResult && (
          <PodiumResultsCard
            result={hud.raceResult}
            difficultyName={hud.difficultyName}
            playerRank={hud.playerRank}
            playerStartGrade={hud.startGrade}
            playerStartReactionMs={hud.startReactionMs}
            playerBurstGrade={hud.burstGrade}
            playerBurstChargeConsumed={hud.burstChargeConsumed}
            playerPeakSpeedPercent={hud.peakSpeedPercent}
            onRaceAgain={startRace}
            onChangeDifficulty={resetRace}
          />
        )}
      </main>

      {/* Bottom Desktop + Mobile Arcade Controls */}
      <footer className="mx-auto w-full max-w-3xl pt-1">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!isActiveRace || hud.playerFinished}
            onPointerDown={onSprintPointerDown}
            onPointerUp={onSprintPointerEnd}
            onPointerCancel={onSprintPointerEnd}
            onLostPointerCapture={onSprintPointerEnd}
            onContextMenu={(e) => e.preventDefault()}
            className={`flex min-h-16 touch-none flex-col items-center justify-center rounded-2xl border-2 px-3 py-2.5 text-center transition active:scale-[0.98] disabled:opacity-40 sm:min-h-20 ${
              hud.isSprinting && canHoldSprint
                ? 'border-orange-300 bg-orange-500 text-slate-950 shadow-[0_0_22px_rgba(249,115,22,0.5)]'
                : 'border-slate-700 bg-slate-900 text-white hover:border-slate-500'
            }`}
          >
            <span className="text-sm font-black uppercase tracking-wide sm:text-base">
              {hud.isSprinting && canHoldSprint
                ? 'Sprinting!'
                : 'Hold to Sprint'}
            </span>
            <span className="mt-0.5 text-[10px] font-medium opacity-80 sm:text-[11px]">
              Release to recover • SPACE
            </span>
          </button>

          <button
            type="button"
            disabled={!actionEnabled}
            onPointerDown={onActionPointerDown}
            onContextMenu={(e) => e.preventDefault()}
            className={`flex min-h-16 touch-none flex-col items-center justify-center rounded-2xl border-2 px-3 py-2.5 text-center transition active:scale-[0.97] sm:min-h-20 ${
              showBurstAction
                ? 'border-cyan-200 bg-cyan-400 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.65)]'
                : hud.startReactionPending
                  ? 'border-emerald-200 bg-emerald-400 text-slate-950 shadow-[0_0_24px_rgba(52,211,153,0.7)]'
                  : hud.status === 'countdown'
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
            }`}
          >
            <span className="text-sm font-black uppercase tracking-wide sm:text-base">
              {showBurstAction
                ? 'BURST!'
                : showStartAction
                  ? hud.startReactionPending
                    ? 'START NOW!'
                    : 'WAIT FOR GO...'
                  : hud.phase === 'finish'
                    ? hud.burstUsed
                      ? 'BURST USED'
                      : 'FINISH'
                    : `BURST CHARGE: ${Math.round(hud.burstCharge)}%`}
            </span>
            <span className="mt-0.5 text-[10px] font-medium opacity-85 sm:text-[11px]">
              {showBurstAction || showStartAction
                ? 'Press ENTER or Tap'
                : 'Unlocks at 75m'}
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
};
