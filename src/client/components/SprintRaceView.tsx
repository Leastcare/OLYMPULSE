import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { getAthleteProfile } from '../config/athletes';
import { useSprintEngine } from '../hooks/useSprintEngine';
import { useLeaderboardSubmit } from '../hooks/useLeaderboardSubmit';
import { useViewportLayout } from '../hooks/viewportLayout';
import { normalizeSportDifficulty } from '../../shared/leaderboard';
import type { LeaderboardDifficulty } from '../../shared/leaderboard';
import type { RosterTeamId } from '../three/rosterModelSpec';
import { isWebGLAvailable } from '../three/webglSupport';
import type { CountdownStep, RacePhase, TimingGrade } from '../types/sprint';
import { AthleteSelectCard } from './AthleteSelectCard';
import { AthleteSprite } from './AthleteSprite';
import { BurstMeter } from './BurstMeter';
import { DifficultySelectCard } from './DifficultySelectCard';
import { EventLoadingOverlay } from './EventLoadingOverlay';
import { MobileOverlayHudBars } from './MobileOverlayHudBars';
import { OlympulseLogo } from './OlympulseLogo';
import { PodiumResultsCard } from './PodiumResultsCard';
import { UnifiedSoundControl } from './SoundControlModal';

const LazyThreeSprintViewport = lazy(() =>
  import('./ThreeSprintViewport').then((mod) => ({
    default: mod.ThreeSprintViewport,
  }))
);

const PHASE_LABELS: Record<RacePhase, string> = {
  start: 'START • 0–15M',
  drive: 'DRIVE • 15–75M',
  finish: 'FINAL SURGE • 75–100M',
};

const PHASE_ACCENTS: Record<RacePhase, string> = {
  start: 'border-sky-400/50 text-sky-300',
  drive: 'border-amber-400/50 text-amber-300',
  finish: 'border-cyan-400/70 text-cyan-200',
};

const COUNTDOWN_TEXT: Record<CountdownStep, string> = {
  ready: 'ON YOUR MARKS',
  '3': '3',
  '2': '2',
  '1': '1',
  set: 'SET',
};

const FEEDBACK_STYLES: Record<TimingGrade, string> = {
  perfect: 'border-emerald-400/70 bg-emerald-950/85 text-emerald-200',
  good: 'border-amber-400/70 bg-amber-950/85 text-amber-200',
  early: 'border-rose-400/70 bg-rose-950/85 text-rose-200',
  late: 'border-orange-400/70 bg-orange-950/85 text-orange-200',
};

const formatRaceTime = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;

const formatOrdinal = (rank: number): string => {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
};

type SprintRaceViewProps = {
  onOpenLeaderboard?: (difficulty: LeaderboardDifficulty) => void;
};

export const SprintRaceView = ({ onOpenLeaderboard }: SprintRaceViewProps) => {
  const {
    hud,
    selectedAthleteId,
    selectAthlete,
    selectedDifficultyId,
    selectDifficulty,
    renderSnapshotRef,
    registerRunnerRef,
    burstNeedleRef,
    startRace,
    resetRace,
    onSprintPointerDown,
    onMobileSprintPointerDown,
    onSprintPointerEnd,
    onMobileBurstPointerDown,
    onActionPointerDown,
  } = useSprintEngine();

  const viewportLayout = useViewportLayout();
  const isMobileLayout = viewportLayout !== 'desktop';
  const isPortraitMobile = viewportLayout === 'mobile-portrait';

  const [setupStep, setSetupStep] = useState<'athlete' | 'difficulty'>(
    'athlete'
  );
  const [portraitsByTeam, setPortraitsByTeam] = useState<
    Partial<Record<RosterTeamId, string>>
  >({});
  const [resultsPeekMode, setResultsPeekMode] = useState(false);
  const [celebrationDelayElapsed, setCelebrationDelayElapsed] = useState(false);
  const [skipCelebrationWait, setSkipCelebrationWait] = useState(false);
  const [runNonce, setRunNonce] = useState(1);
  const {
    saveState,
    submit: submitRecord,
    retry: retrySave,
    reset: resetSaveState,
  } = useLeaderboardSubmit();

  const selectedProfile = getAthleteProfile(selectedAthleteId);

  const [webglAvailable] = useState<boolean>(() => isWebGLAvailable());
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(() =>
    isWebGLAvailable() ? '3d' : '2d'
  );

  const handlePortraitsReady = useCallback(
    (portraits: Partial<Record<RosterTeamId, string>>) => {
      setPortraitsByTeam((prev) => ({ ...prev, ...portraits }));
    },
    []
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

  const handleStartRace = () => {
    setResultsPeekMode(false);
    setCelebrationDelayElapsed(false);
    setSkipCelebrationWait(false);
    setRunNonce((n) => n + 1);
    resetSaveState();
    startRace();
  };

  const handleResetSetup = () => {
    setResultsPeekMode(false);
    setCelebrationDelayElapsed(false);
    setSkipCelebrationWait(false);
    resetSaveState();
    resetRace();
  };

  useEffect(() => {
    if (hud.status !== 'finished' || !hud.raceResult) {
      return;
    }
    const playerStanding = hud.raceResult.standings.find(
      (s) => s.identity.controller === 'human'
    );
    if (playerStanding) {
      const diff = normalizeSportDifficulty(hud.difficultyId) ?? 'medium';
      submitRecord({
        sport: 'sprint-100m',
        difficulty: diff,
        submissionId: `${hud.raceResult.raceId}-${runNonce}-${Math.round(playerStanding.finishTimeMs)}`,
        finishTimeMs: Math.round(playerStanding.finishTimeMs),
        reactionMs: playerStanding.startReactionMs,
        burstGrade: hud.burstGrade,
        peakSpeedPercent: hud.peakSpeedPercent,
        athleteId: selectedAthleteId,
        rank: playerStanding.rank,
      });
    }
    const celebrationDelayMs = isMobileLayout ? 3600 : 2800;
    const timer = window.setTimeout(() => {
      setCelebrationDelayElapsed(true);
    }, celebrationDelayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    hud.status,
    hud.raceResult,
    hud.difficultyId,
    hud.burstGrade,
    hud.peakSpeedPercent,
    selectedAthleteId,
    isMobileLayout,
    runNonce,
    submitRecord,
  ]);

  const isIdle = hud.status === 'idle';
  const isActiveRace = hud.status === 'countdown' || hud.status === 'running';
  const isFinished = hud.status === 'finished';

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

  const showMobileOverlayBars =
    isMobileLayout && activeViewMode === '3d' && isActiveRace;
  const showDesktopHorizontalBars =
    !isMobileLayout && isActiveRace && activeViewMode === '3d';
  const is2DStageVisible = activeViewMode === '2d';

  return (
    <div className="relative h-[100dvh] w-full select-none overflow-hidden bg-[#080b10] text-[#f5f7fa]">
      {/* Persistent Full-Viewport Stage Container (never unmounts across orientation or state changes) */}
      <section
        className={
          is2DStageVisible
            ? 'flex h-full w-full flex-col justify-center bg-[#080b10] px-3 pt-16 pb-28 sm:px-6 sm:pb-44'
            : 'absolute inset-0 h-full w-full overflow-hidden bg-[#080b10]'
        }
      >
        {activeViewMode === '3d' ? (
          <div className="relative h-full w-full">
            <Suspense
              fallback={
                <EventLoadingOverlay
                  eventKind="sprint-100m"
                  progress={null}
                  stageLabel="Preparing Stadium..."
                  visible
                />
              }
            >
              <LazyThreeSprintViewport
                renderSnapshotRef={renderSnapshotRef}
                className="h-full w-full"
                onPortraitsReady={handlePortraitsReady}
                onFallbackTo2D={handleFallbackTo2D}
              />
            </Suspense>

            {/* Setup veil over live stadium during pre-race selection */}
            {isIdle && (
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#080b10]/70 via-[#080b10]/78 to-[#080b10]/92 backdrop-blur-[2px]" />
            )}

            {/* Mobile Vertical Overlay HUD Bars (Left: Stamina, Right: Burst + Pace) */}
            {showMobileOverlayBars && (
              <MobileOverlayHudBars
                hud={hud}
                canHoldSprint={canHoldSprint}
                isPortrait={isPortraitMobile}
              />
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-lg border border-white/15 bg-[#10151e] shadow-2xl">
            <div className="relative flex h-12 items-center justify-between border-b border-white/10 bg-[#0c1017] px-4">
              <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">
                OLYMPULSE • 2D TRACK MONITOR
              </span>
              <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                {formatRaceTime(hud.elapsedMs)}
              </span>
            </div>

            <div className="relative border-t border-white/15 bg-gradient-to-r from-[#7f2816] via-[#913019] to-[#722112] px-3 py-3 sm:px-5">
              <div className="pointer-events-none absolute inset-y-0 left-12 right-10 sm:left-16 sm:right-14">
                <div
                  className="absolute inset-y-0 border-l border-dashed border-sky-300/55"
                  style={{ left: '15%' }}
                />
                <div
                  className="absolute inset-y-0 border-l border-dashed border-cyan-300/75"
                  style={{ left: '75%' }}
                />
                <div className="absolute inset-y-0 right-0 w-1.5 bg-[repeating-linear-gradient(to_bottom,#fff_0_5px,#0f172a_5px_10px)] opacity-90" />
              </div>

              <div className="space-y-1.5">
                {hud.racers.map((racer) => {
                  const isPlayer = racer.identity.controller === 'human';
                  return (
                    <div
                      key={racer.racerId}
                      className={`relative flex items-center rounded border px-2 py-1 ${
                        isPlayer
                          ? 'border-orange-400/75 bg-orange-950/55'
                          : 'border-white/15 bg-black/20'
                      }`}
                    >
                      <div className="z-10 flex w-10 shrink-0 items-center gap-1 sm:w-12">
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-sm text-[9px] font-black text-slate-950"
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
                        <div className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 text-[9px] font-bold text-white/65">
                          {isPlayer ? (
                            <span className="rounded-sm bg-amber-400 px-1 py-0.5 text-[8px] font-black text-slate-950">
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

                      <div className="z-10 w-12 shrink-0 text-right font-mono text-[10px] font-bold text-orange-100 tabular-nums sm:w-14">
                        {racer.finished && racer.finishTimeMs !== null
                          ? formatRaceTime(racer.finishTimeMs)
                          : `${racer.distanceMeters.toFixed(0)}m`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ACTIVE RACE OVERLAYS: Broadcast Timing Bug + Phase/Feedback + Countdown */}
      {isActiveRace && (
        <>
          {/* Top Broadcast Telemetry Strip */}
          <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))]">
            {/* Top-Left Broadcast Identification & Phase */}
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center overflow-hidden rounded border border-white/15 bg-[#0b0f17]/94 shadow-lg">
                <div className="flex items-center gap-1.5 bg-red-600 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                  <span>100M</span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap px-2 py-1 text-[10px] font-bold text-white sm:gap-2 sm:px-2.5 sm:text-[11px]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: selectedProfile.jersey.primary }}
                  />
                  <span>
                    {selectedProfile.team.code} • L{selectedProfile.lane}
                  </span>
                </div>
                <div
                  className={`whitespace-nowrap border-l px-2 py-1 text-[9px] font-extrabold tracking-wider sm:px-2.5 sm:text-[10px] ${PHASE_ACCENTS[hud.phase]}`}
                >
                  <span className="sm:hidden">
                    {hud.phase === 'start'
                      ? '0–15M'
                      : hud.phase === 'drive'
                        ? '15–75M'
                        : 'BURST'}
                  </span>
                  <span className="hidden sm:inline">{PHASE_LABELS[hud.phase]}</span>
                </div>
              </div>

              {hud.playerFinished && hud.status === 'running' ? (
                <div className="animate-broadcast-in self-start rounded border border-emerald-400/60 bg-emerald-950/88 px-2.5 py-1 text-[11px] font-bold text-emerald-200 backdrop-blur-xs">
                  FINISHED IN{' '}
                  <span className="font-mono font-black tabular-nums">
                    {formatRaceTime(hud.playerFinishTimeMs ?? hud.elapsedMs)}
                  </span>{' '}
                  • HEAT COMPLETING
                </div>
              ) : (
                hud.lastFeedback && (
                  <div
                    key={hud.lastFeedback.detailText}
                    className={`animate-broadcast-in self-start rounded border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-xs ${FEEDBACK_STYLES[hud.lastFeedback.grade]}`}
                  >
                    {hud.lastFeedback.detailText}
                  </div>
                )
              )}
            </div>

            {/* Top-Right Position, Clock & Compact Controls */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              <div className="flex items-center gap-1.5 rounded border border-white/15 bg-[#0b0f17]/94 px-2 py-1 shadow-lg sm:gap-2 sm:px-2.5">
                <span className="font-mono text-[11px] font-black tracking-wide text-[#e5b842] tabular-nums sm:text-xs">
                  {formatOrdinal(hud.playerRank)}
                </span>
                <span className="h-3 w-px bg-white/15" />
                <span className="font-mono text-xs font-black tracking-tight text-white tabular-nums sm:text-base">
                  {formatRaceTime(hud.elapsedMs)}
                </span>
              </div>

              <button
                type="button"
                disabled={!canUse3D}
                onClick={toggleViewMode}
                className="cursor-pointer rounded border border-white/15 bg-[#0b0f17]/92 px-2 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-200 transition hover:border-white/35 disabled:opacity-45"
                title={
                  canUse3D
                    ? `Switch to ${activeViewMode === '3d' ? '2D' : '3D'} view`
                    : (fallbackReason ?? 'WebGL unavailable')
                }
              >
                {activeViewMode.toUpperCase()}
              </button>

              <UnifiedSoundControl
                compact
                title="100m Dash • Sound Controls"
                className="py-1.5"
              />

              <button
                type="button"
                onClick={handleResetSetup}
                className="cursor-pointer rounded border border-white/15 bg-[#0b0f17]/92 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-300 transition hover:border-orange-400/60 hover:text-white"
                title="Exit heat to setup"
              >
                EXIT
              </button>
            </div>
          </header>

          {/* Controlled Broadcast Countdown / GO Signal (Upper-Center, Never Covers Runners) */}
          {(hud.status === 'countdown' ||
            (hud.status === 'running' && hud.startReactionPending)) && (
            <div className="pointer-events-none absolute inset-x-0 top-[15%] z-20 flex justify-center px-4">
              {hud.startReactionPending ? (
                <div className="animate-broadcast-in flex items-center gap-3 rounded border-l-4 border-emerald-400 bg-[#0b0f17]/92 px-6 py-2.5 shadow-2xl backdrop-blur-xs">
                  <span className="text-xl font-black uppercase tracking-[0.2em] text-emerald-300 sm:text-3xl">
                    GO!
                  </span>
                  <span className="h-5 w-px bg-white/15" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-white sm:text-sm">
                    {isMobileLayout ? 'HOLD SPRINT TO LAUNCH' : 'PRESS ENTER'}
                  </span>
                </div>
              ) : (
                <div
                  key={hud.countdownStep}
                  className={`animate-broadcast-in rounded border-l-4 bg-[#0b0f17]/90 px-6 py-2 shadow-2xl backdrop-blur-xs ${
                    hud.countdownStep === 'set'
                      ? 'border-amber-400 text-amber-200'
                      : 'border-orange-500 text-white'
                  }`}
                >
                  <span className="font-mono text-2xl font-black uppercase tracking-[0.22em] tabular-nums sm:text-3xl">
                    {COUNTDOWN_TEXT[hud.countdownStep]}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Phase 3 Final Burst Timing Gauge Overlay (75m–100m) */}
          {hud.phase === 'finish' &&
            hud.status === 'running' &&
            !hud.playerFinished && (
              <div
                className={
                  isMobileLayout
                    ? isPortraitMobile
                      ? 'pointer-events-none absolute inset-x-3 bottom-24 z-20'
                      : 'pointer-events-none absolute left-1/2 top-14 z-20 w-[min(360px,56vw)] -translate-x-1/2'
                    : 'pointer-events-none absolute bottom-44 left-1/2 z-20 w-[min(480px,68vw)] -translate-x-1/2'
                }
              >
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
                  compact={isMobileLayout}
                />
              </div>
            )}

          {/* DESKTOP ACTIVE HUD + CONTROLS (Horizontal Broadcast Dock at Bottom) */}
          {!isMobileLayout && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 bg-gradient-to-t from-[#080b10]/92 via-[#080b10]/55 to-transparent px-6 pb-4 pt-8">
              {/* Compact 4-Lane Live Timing Ticker + 3 Horizontal Meters */}
              {(showDesktopHorizontalBars || is2DStageVisible) && (
                <div className="w-full max-w-3xl overflow-hidden rounded border border-white/15 bg-[#0c1119]/92 shadow-2xl backdrop-blur-xs">
                  <div className="grid grid-cols-4 border-b border-white/10 bg-[#080b10]/70 px-2 py-1 text-[10px]">
                    {hud.racers.map((racer) => {
                      const isPlayer = racer.identity.controller === 'human';
                      return (
                        <div
                          key={racer.racerId}
                          className={`flex items-center justify-between gap-1.5 px-2 py-0.5 ${
                            isPlayer
                              ? 'font-black text-orange-300'
                              : 'font-semibold text-slate-300'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{
                                backgroundColor: racer.identity.jersey.primary,
                              }}
                            />
                            <span className="truncate">
                              {isPlayer
                                ? `YOU • ${racer.identity.team.code}`
                                : racer.identity.team.code}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums">
                            {racer.finished && racer.finishTimeMs !== null
                              ? formatRaceTime(racer.finishTimeMs)
                              : `${racer.distanceMeters.toFixed(0)}m`}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-3 gap-4 px-4 py-2.5">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-slate-300">Stamina</span>
                        <span
                          className={`font-mono tabular-nums ${
                            hud.isExhausted
                              ? 'text-rose-400'
                              : hud.isSprinting && canHoldSprint
                                ? 'text-orange-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {hud.isExhausted
                            ? 'TIRED'
                            : hud.isSprinting && canHoldSprint
                              ? 'PUSH'
                              : `${Math.round(hud.stamina)}%`}
                        </span>
                      </div>
                      <div className="relative h-2 w-full overflow-hidden rounded-sm bg-slate-800">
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
                          className="absolute inset-y-0 w-px bg-white/45"
                          style={{ left: '50%' }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-slate-300">Pace</span>
                        <span className="font-mono text-amber-300 tabular-nums">
                          {hud.speedPercent}%
                        </span>
                      </div>
                      <div className="relative h-2 w-full overflow-hidden rounded-sm bg-slate-800">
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
                      <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-slate-300">Burst</span>
                        <span className="font-mono text-cyan-300 tabular-nums">
                          {hud.burstUsed
                            ? hud.burstActive
                              ? 'ACTIVE'
                              : 'USED'
                            : `${Math.round(hud.burstCharge)}%`}
                        </span>
                      </div>
                      <div className="relative h-2 w-full overflow-hidden rounded-sm bg-slate-800">
                        <div
                          className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-75"
                          style={{
                            width: `${hud.burstActive ? 100 : hud.burstCharge}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Desktop Dual Action Strip */}
              <div className="pointer-events-auto grid w-full max-w-3xl grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!isActiveRace || hud.playerFinished}
                  onPointerDown={onSprintPointerDown}
                  onPointerUp={onSprintPointerEnd}
                  onPointerCancel={onSprintPointerEnd}
                  onLostPointerCapture={onSprintPointerEnd}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`flex h-12 touch-none items-center justify-between rounded border px-4 transition-colors active:scale-[0.99] disabled:opacity-40 ${
                    hud.isSprinting && canHoldSprint
                      ? 'border-orange-300 bg-orange-500 text-slate-950'
                      : 'border-white/20 bg-[#111722]/92 text-white hover:border-orange-400/60'
                  }`}
                >
                  <span className="text-xs font-black uppercase tracking-wider">
                    {hud.isSprinting && canHoldSprint
                      ? 'Sprinting'
                      : 'Hold to Sprint'}
                  </span>
                  <kbd className="rounded border border-current/30 px-2 py-0.5 font-mono text-[10px] font-bold opacity-85">
                    SPACE
                  </kbd>
                </button>

                <button
                  type="button"
                  disabled={!actionEnabled}
                  onPointerDown={onActionPointerDown}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`flex h-12 touch-none items-center justify-between rounded border px-4 transition-colors active:scale-[0.99] ${
                    showBurstAction
                      ? 'border-cyan-200 bg-cyan-400 text-slate-950'
                      : hud.startReactionPending
                        ? 'border-emerald-300 bg-emerald-400 text-slate-950'
                        : hud.status === 'countdown'
                          ? 'border-amber-400/60 bg-[#171e2b]/90 text-amber-200'
                          : 'border-white/10 bg-[#0d121a]/85 text-slate-400'
                  }`}
                >
                  <span className="text-xs font-black uppercase tracking-wider">
                    {showBurstAction
                      ? 'Trigger Burst'
                      : showStartAction
                        ? hud.startReactionPending
                          ? 'Start Now'
                          : 'Wait for GO'
                        : hud.phase === 'finish'
                          ? hud.burstUsed
                            ? 'Burst Used'
                            : 'Final Straight'
                          : `Burst ${Math.round(hud.burstCharge)}%`}
                  </span>
                  <kbd className="rounded border border-current/30 px-2 py-0.5 font-mono text-[10px] font-bold opacity-85">
                    ENTER
                  </kbd>
                </button>
              </div>
            </div>
          )}

          {/* MOBILE ACTIVE TOUCH CONTROLS (Separate Physical Sprint + Burst Corner Pads) */}
          {isMobileLayout && (
            <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={hud.playerFinished}
                onPointerDown={onMobileSprintPointerDown}
                onPointerUp={onSprintPointerEnd}
                onPointerCancel={onSprintPointerEnd}
                onLostPointerCapture={onSprintPointerEnd}
                onContextMenu={(e) => e.preventDefault()}
                className={`pointer-events-auto flex touch-none flex-col items-center justify-center rounded-md border-2 px-3 text-center shadow-xl transition-colors active:scale-[0.98] disabled:opacity-40 ${
                  isPortraitMobile ? 'h-[72px] w-[47%]' : 'h-16 w-44'
                } ${
                  hud.isSprinting && canHoldSprint
                    ? 'border-orange-300 bg-orange-500 text-slate-950'
                    : hud.startReactionPending
                      ? 'border-emerald-300 bg-emerald-400 text-slate-950'
                      : hud.status === 'countdown'
                        ? 'border-amber-400/70 bg-[#10151e]/88 text-amber-200'
                        : 'border-white/25 bg-[#10151e]/88 text-white'
                }`}
              >
                <span className="text-sm font-black uppercase tracking-wider">
                  {hud.status === 'countdown'
                    ? 'Wait for GO'
                    : hud.startReactionPending
                      ? 'Hold to Launch'
                      : hud.isSprinting && canHoldSprint
                        ? 'Sprinting'
                        : hud.isExhausted
                          ? 'Recovering'
                          : 'Sprint'}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold opacity-80">
                  {hud.status === 'countdown'
                    ? 'Hold at GO signal'
                    : 'Hold • Release to recover'}
                </span>
              </button>

              <button
                type="button"
                disabled={!showBurstAction}
                onPointerDown={onMobileBurstPointerDown}
                onContextMenu={(e) => e.preventDefault()}
                className={`pointer-events-auto flex touch-none flex-col items-center justify-center rounded-md border-2 px-3 text-center shadow-xl transition-colors active:scale-[0.98] ${
                  isPortraitMobile ? 'h-[72px] w-[47%]' : 'h-16 w-44'
                } ${
                  showBurstAction
                    ? 'border-cyan-200 bg-cyan-400 text-slate-950'
                    : hud.burstUsed
                      ? 'border-white/10 bg-[#0c1119]/80 text-cyan-300/75'
                      : 'border-white/10 bg-[#0c1119]/75 text-slate-400'
                }`}
              >
                <span className="text-sm font-black uppercase tracking-wider">
                  {showBurstAction
                    ? 'Burst Now'
                    : hud.burstActive
                      ? 'Burst Active'
                      : hud.burstUsed
                        ? 'Burst Used'
                        : 'Burst'}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold opacity-80">
                  {showBurstAction
                    ? 'Tap sweet spot'
                    : hud.burstUsed
                      ? 'Single use complete'
                      : `Locked • ${Math.round(hud.burstCharge)}%`}
                </span>
              </button>
            </footer>
          )}
        </>
      )}

      {/* PRE-RACE SETUP OVERLAY (Athlete Selection <-> Difficulty Selection over Live Stadium) */}
      {isIdle && (
        <div className="relative z-10 flex h-full w-full flex-col overflow-y-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 sm:py-5">
          {/* Broadcast Header Bar (Only in Pre-Race Setup) */}
          <header className="mx-auto mb-3 flex w-full max-w-4xl items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <OlympulseLogo variant="emblem" className="h-10 w-10" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#d4a72c]">
                  OLYMPULSE CHAMPIONSHIPS
                </p>
                <h1 className="text-base font-black uppercase tracking-wide text-white sm:text-lg">
                  100m Sprint Final
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {onOpenLeaderboard && (
                <button
                  type="button"
                  data-control="sprint-leaderboard"
                  onClick={() =>
                    onOpenLeaderboard(
                      normalizeSportDifficulty(selectedDifficultyId) ?? 'medium'
                    )
                  }
                  className="cursor-pointer rounded border border-[#d4a72c]/50 bg-[#10151e]/90 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#e5b842] transition hover:border-[#d4a72c] hover:bg-[#1a1812]"
                >
                  Records
                </button>
              )}
              <button
                type="button"
                disabled={!canUse3D}
                onClick={toggleViewMode}
                className="cursor-pointer rounded border border-white/15 bg-[#10151e]/90 px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-200 transition hover:border-white/35 disabled:opacity-45"
              >
                {activeViewMode.toUpperCase()}
              </button>
              <UnifiedSoundControl
                title="100m Dash • Sound Controls"
                className="px-2.5 py-1.5 text-[11px]"
              />
            </div>
          </header>

          {(!webglAvailable || fallbackReason !== null) && (
            <div className="mx-auto mb-2 w-full max-w-4xl rounded border border-amber-400/40 bg-amber-950/50 px-3 py-1.5 text-center text-[11px] text-amber-200">
              2D Track active ({fallbackReason ?? 'WebGL unavailable'}).
            </div>
          )}

          <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-start sm:justify-center">
            {setupStep === 'athlete' ? (
              <AthleteSelectCard
                selectedAthleteId={selectedAthleteId}
                portraitsByTeam={portraitsByTeam}
                onSelectAthlete={selectAthlete}
                onContinueToDifficulty={() => setSetupStep('difficulty')}
              />
            ) : (
              <DifficultySelectCard
                selectedAthleteId={selectedAthleteId}
                selectedDifficultyId={selectedDifficultyId}
                onSelectDifficulty={selectDifficulty}
                onBackToAthleteSelect={() => setSetupStep('athlete')}
                onStartRace={handleStartRace}
              />
            )}
          </main>
        </div>
      )}

      {/* POST-RACE CELEBRATION BEAT (DESKTOP 2.8s / MOBILE 3.6s PRESERVED) & RESULTS OVERLAY */}
      {isFinished &&
        hud.raceResult &&
        !celebrationDelayElapsed &&
        !skipCelebrationWait &&
        (isMobileLayout ? (
          <div className="pointer-events-none relative z-20 flex h-full w-full flex-col justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3 border-l-4 border-[#d4a72c] bg-[#0b0f17]/94 px-4 py-3 shadow-2xl">
              <div>
                <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
                  Official Result • Celebration
                </div>
                <div className="mt-0.5 text-sm font-black uppercase tracking-wide text-white">
                  {formatOrdinal(hud.playerRank)} • {selectedProfile.team.code}{' '}
                  <span className="font-mono text-[#e5b842] tabular-nums">
                    {hud.playerFinishTimeMs !== null
                      ? formatRaceTime(hud.playerFinishTimeMs)
                      : ''}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSkipCelebrationWait(true)}
                className="pointer-events-auto cursor-pointer bg-orange-500 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400"
              >
                Results ▶
              </button>
            </div>
          </div>
        ) : (
          <div className="pointer-events-none relative z-20 flex h-full w-full items-end justify-between p-6">
            <div className="animate-broadcast-in border-l-4 border-[#d4a72c] bg-[#0b0f17]/88 px-4 py-2.5 shadow-xl backdrop-blur-xs">
              <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
                Official Finish • Victory Celebration
              </div>
              <div className="mt-0.5 text-sm font-black uppercase tracking-wide text-white">
                {formatOrdinal(hud.playerRank)} • {selectedProfile.team.code}{' '}
                <span className="font-mono text-[#e5b842] tabular-nums">
                  {hud.playerFinishTimeMs !== null
                    ? formatRaceTime(hud.playerFinishTimeMs)
                    : ''}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSkipCelebrationWait(true)}
              className="pointer-events-auto cursor-pointer border border-white/25 bg-[#0b0f17]/88 px-3.5 py-2 text-xs font-black uppercase tracking-wider text-white transition hover:border-orange-400"
            >
              Results ▶
            </button>
          </div>
        ))}

      {/* POST-RACE RESULTS & LIVE LINEUP PRESENTATION OVERLAY */}
      {isFinished &&
        hud.raceResult &&
        (celebrationDelayElapsed || skipCelebrationWait) && (
        <div className="pointer-events-none relative z-20 flex h-full w-full flex-col justify-between p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.55rem,env(safe-area-inset-top))] sm:p-5">
          {/* Top Finish Banner + Peek Stadium Lineup Toggle */}
          <div className="pointer-events-auto mx-auto flex w-full max-w-4xl items-center justify-between gap-2">
            <div className="flex items-center gap-2 rounded border border-[#d4a72c]/50 bg-[#0b0f17]/90 px-3 py-1.5 shadow-lg backdrop-blur-xs">
              <span className="h-2 w-2 rounded-full bg-[#d4a72c]" />
              <span className="text-[11px] font-black uppercase tracking-[0.18em] text-[#e5b842]">
                Official Results
              </span>
              <span className="hidden text-xs font-semibold text-slate-300 sm:inline">
                • {hud.difficultyName}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setResultsPeekMode((prev) => !prev)}
              className="cursor-pointer rounded border border-white/20 bg-[#0b0f17]/90 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white backdrop-blur-xs transition hover:border-orange-400/60"
            >
              {resultsPeekMode ? 'Show Podium Card' : 'View Track Lineup'}
            </button>
          </div>

          {!resultsPeekMode ? (
            <div className="pointer-events-auto mx-auto mt-auto max-h-[68dvh] w-full max-w-2xl overflow-y-auto">
              <PodiumResultsCard
                result={hud.raceResult}
                difficultyName={hud.difficultyName}
                playerRank={hud.playerRank}
                playerStartGrade={hud.startGrade}
                playerStartReactionMs={hud.startReactionMs}
                playerBurstGrade={hud.burstGrade}
                playerBurstChargeConsumed={hud.burstChargeConsumed}
                playerPeakSpeedPercent={hud.peakSpeedPercent}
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
                onRaceAgain={handleStartRace}
                onChangeDifficulty={handleResetSetup}
              />
            </div>
          ) : (
            <div className="pointer-events-auto mx-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleStartRace}
                className="cursor-pointer rounded bg-orange-500 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg transition hover:bg-orange-400"
              >
                Race Again
              </button>
              <button
                type="button"
                onClick={handleResetSetup}
                className="cursor-pointer rounded border border-white/20 bg-[#0b0f17]/90 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-xs transition hover:border-white/40"
              >
                Setup
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
