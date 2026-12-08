import type { PointerEvent as ReactPointerEvent } from 'react';
import { KEIRIN_ROSTER } from '../../keirin/config';
import type { KeirinEffortMode, KeirinHudSnapshot } from '../../keirin/types';
import { UnifiedSoundControl } from '../SoundControlModal';

type KeirinHudOverlayProps = {
  hud: KeirinHudSnapshot;
  isMobileLayout: boolean;
  isPortrait: boolean;
  touchSteerValue: number;
  onTogglePause: () => void;
  onSkipIntro: () => void;
  onResetToSetup: () => void;
  onReturnToHub: () => void;
  onRidePointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onRidePointerEnd: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onSteerPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onSteerPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onSteerPointerEnd: (e: ReactPointerEvent<HTMLDivElement>) => void;
};

const EFFORT_LABELS: Record<KeirinEffortMode, { label: string; color: string }> = {
  coast: { label: 'COASTING', color: 'text-slate-300' },
  cruise: { label: 'CRUISE • RECOVER', color: 'text-emerald-300' },
  accelerate: { label: 'ACCELERATING', color: 'text-amber-300' },
  sprint: { label: 'FULL SPRINT', color: 'text-cyan-300' },
};

const formatClock = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;

export const KeirinHudOverlay = ({
  hud,
  isMobileLayout,
  isPortrait,
  touchSteerValue,
  onTogglePause,
  onSkipIntro,
  onResetToSetup,
  onReturnToHub,
  onRidePointerDown,
  onRidePointerEnd,
  onSteerPointerDown,
  onSteerPointerMove,
  onSteerPointerEnd,
}: KeirinHudOverlayProps) => {
  const effort = EFFORT_LABELS[hud.playerEffortMode];
  const staminaPct = Math.round(hud.playerStaminaRatio * 100);
  const staminaColor =
    staminaPct < 24
      ? 'bg-rose-500'
      : hud.playerEffortMode === 'cruise'
        ? 'bg-emerald-400'
        : 'bg-orange-500';

  const isIntro = hud.status === 'intro';
  const isPaused = hud.status === 'paused';

  const introElapsedSec = Math.max(0, hud.introTotalSec - hud.introRemainingSec);
  const focusRoster =
    (hud.introFocusRiderId
      ? KEIRIN_ROSTER.find((r) => r.id === hud.introFocusRiderId)
      : undefined) ?? null;
  const focusStanding =
    (hud.introFocusRiderId
      ? hud.standings.find((s) => s.riderId === hud.introFocusRiderId)
      : undefined) ?? null;

  // Collision motion-blur / impact ring parameters (lightweight WebView-safe peripheral filter)
  const bumpIntensity =
    hud.status === 'running' && hud.playerBumpActive
      ? Math.min(1, Math.max(0.2, hud.playerContactSeverity))
      : 0;
  const isRearClip = hud.playerContactReason === 'rear-wheel';

  // High-speed & positive acceleration streaks (lightweight peripheral conic speed lines)
  const accelSurge =
    hud.status === 'running' && hud.playerAccelMps2 > 0.55
      ? Math.min(1, (hud.playerAccelMps2 - 0.55) / 2.2)
      : 0;
  const highSpeedFactor =
    hud.status === 'running' && hud.playerSpeedKmh >= 50
      ? Math.min(1, (hud.playerSpeedKmh - 50) / 22)
      : 0;
  const streakOpacity =
    hud.status === 'running'
      ? Math.min(0.45, highSpeedFactor * 0.25 + accelSurge * 0.28)
      : 0;

  return (
    <>
      {/* Lightweight High-Speed / Acceleration Peripheral Streaks */}
      {streakOpacity > 0.03 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-150"
          style={{
            opacity: streakOpacity,
            backgroundImage:
              'repeating-conic-gradient(from 0deg at 50% 54%, rgba(255,255,255,0.16) 0deg 1.4deg, transparent 1.4deg 11deg)',
            maskImage:
              'radial-gradient(circle at 50% 54%, transparent 46%, rgba(0,0,0,0.55) 75%, black 100%)',
            WebkitMaskImage:
              'radial-gradient(circle at 50% 54%, transparent 46%, rgba(0,0,0,0.55) 75%, black 100%)',
          }}
        />
      )}

      {/* Lightweight Edge Contact Vignette (no backdrop-filter over WebGL for mobile 60fps) */}
      {bumpIntensity > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: isRearClip
              ? `inset 0 0 ${Math.round(45 + bumpIntensity * 55)}px rgba(244, 63, 94, ${0.35 + bumpIntensity * 0.35})`
              : `inset 0 0 ${Math.round(35 + bumpIntensity * 45)}px rgba(251, 146, 60, ${0.28 + bumpIntensity * 0.32})`,
          }}
        />
      )}

      {/* Pre-Race Broadcast Intro Overlay */}
      {isIntro && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-[max(0.75rem,env(safe-area-inset-top))] px-[max(0.75rem,env(safe-area-inset-left))] pb-[max(1rem,env(safe-area-inset-bottom))] pr-[max(0.75rem,env(safe-area-inset-right))]">
          <div className="flex items-start justify-between gap-2">
            <div className="animate-broadcast-in border-l-4 border-orange-500 bg-[#0b0f17]/92 px-3.5 py-2 shadow-xl">
              <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
                OLYMPULSE VELODROME • {hud.difficultyName}
              </div>
              <div className="text-sm font-black uppercase tracking-wide text-white sm:text-base">
                Keirin • 750m 3-Lap Heat
              </div>
            </div>

            <button
              type="button"
              onClick={onSkipIntro}
              className="pointer-events-auto cursor-pointer border border-white/25 bg-[#0b0f17]/92 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-white shadow-lg transition hover:border-orange-400 hover:text-orange-300"
            >
              Skip Intro ▶
            </button>
          </div>

          <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
            {introElapsedSec < 1.5 ? (
              <div className="animate-broadcast-in border border-white/15 bg-[#0b0f17]/92 px-4 py-3 shadow-2xl">
                <div className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300">
                  Event Format
                </div>
                <div className="mt-0.5 text-sm font-black uppercase text-white sm:text-base">
                  6 Riders Behind Motorised Derny Pacer
                </div>
                <p className="mt-0.5 text-xs text-slate-300">
                  Hold slipstream behind the Derny before the bell-lap sprint to the line.
                </p>
              </div>
            ) : focusRoster ? (
              <div
                className={`animate-broadcast-in border-l-4 bg-[#0b0f17]/94 px-4 py-3 shadow-2xl ${
                  focusStanding?.isPlayer ? 'border-orange-400' : 'border-white/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-black uppercase tracking-[0.22em] ${
                      focusStanding?.isPlayer ? 'text-orange-400' : 'text-[#d4a72c]'
                    }`}
                  >
                    {focusStanding?.isPlayer
                      ? 'Your Cyclist • Starting Spotlight'
                      : `Challenger • Slot ${focusRoster.startSlot}`}
                  </span>
                  <span
                    className="px-2 py-0.5 font-mono text-[10px] font-black text-slate-950"
                    style={{ backgroundColor: focusRoster.primaryColor }}
                  >
                    #{focusRoster.bibNumber} • {focusRoster.teamCode}
                  </span>
                </div>
                <div className="mt-1 text-base font-black uppercase tracking-wide text-white sm:text-lg">
                  {focusRoster.displayName}
                </div>
                <div className="mt-0.5 flex gap-4 font-mono text-[10px] text-slate-300 tabular-nums">
                  <span>{focusRoster.teamName}</span>
                  <span>TOP {Math.round(focusRoster.maxSpeed * 3.6)} KM/H</span>
                  <span>STM {focusRoster.staminaCapacity}</span>
                </div>
              </div>
            ) : null}

            {/* Compact 6-rider lineup strip */}
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
              {KEIRIN_ROSTER.map((r) => {
                const isPlayerRider =
                  hud.standings.find((s) => s.riderId === r.id)?.isPlayer ?? false;
                const isSpotlit = hud.introFocusRiderId === r.id;
                return (
                  <div
                    key={r.id}
                    className={`border px-2 py-1 text-[10px] ${
                      isSpotlit
                        ? 'border-white bg-[#171e2b]/95 text-white'
                        : isPlayerRider
                          ? 'border-orange-400/70 bg-[#0b0f17]/92 text-orange-200'
                          : 'border-white/15 bg-[#0b0f17]/88 text-slate-300'
                    }`}
                  >
                    <div
                      className="mb-0.5 h-0.5 w-full"
                      style={{ backgroundColor: r.primaryColor }}
                    />
                    <div className="flex items-center justify-between font-mono font-black">
                      <span>#{r.bibNumber}</span>
                      <span>{isPlayerRider ? 'YOU' : r.teamCode}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Top Broadcast Bug & Lap/Distance/Position Strip */}
      {!isIntro && (
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-1.5 px-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] sm:flex-nowrap sm:gap-2 sm:px-[max(0.75rem,env(safe-area-inset-left))] sm:pr-[max(0.75rem,env(safe-area-inset-right))]">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center overflow-hidden rounded border border-white/15 bg-[#0b0f17]/94 shadow-lg">
            <span className="bg-orange-500 px-1.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-950 sm:px-2">
              KEIRIN
            </span>
            <span className="px-2 py-1 font-mono text-[10px] font-black text-white tabular-nums sm:px-2.5 sm:text-[11px]">
              L{hud.currentLap}/{hud.totalLaps}
            </span>
            <span className="border-l border-white/15 px-2 py-1 font-mono text-[10px] font-bold text-[#e5b842] tabular-nums sm:px-2.5 sm:text-[11px]">
              {hud.distanceRemainingMeters}M
            </span>
            <span
              className={`border-l border-white/15 px-2 py-1 text-[9px] font-extrabold uppercase tracking-wider sm:px-2.5 sm:text-[10px] ${
                hud.phase === 'sprint'
                  ? 'text-cyan-300'
                  : hud.phase === 'derny-exit'
                    ? 'text-amber-300'
                    : 'text-slate-300'
              }`}
            >
              {hud.phase === 'sprint'
                ? hud.distanceRemainingMeters <= 250
                  ? 'BELL • SPRINT'
                  : 'SPRINT OPEN'
                : hud.phase === 'derny-exit'
                  ? 'DERNY EXIT'
                  : 'PACED'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span
              className={`border border-white/15 bg-[#0b0f17]/92 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider sm:text-[10px] ${effort.color}`}
            >
              {effort.label}
            </span>
            {hud.playerIsDrafting && (
              <span className="animate-broadcast-in border border-cyan-400/60 bg-cyan-950/90 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-cyan-200 sm:text-[10px]">
                SLIPSTREAM DRAFT
              </span>
            )}
            {hud.playerContactReason && (
              <span className="animate-broadcast-in border border-rose-400/70 bg-rose-950/92 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-200 sm:text-[10px]">
                {hud.playerContactReason === 'rear-wheel'
                  ? 'WHEEL CLIP -SPD'
                  : hud.playerContactReason === 'side-rub'
                    ? 'PACK CONTACT'
                    : 'APRON DRAG'}
              </span>
            )}
          </div>
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div className="flex items-center gap-1.5 rounded border border-white/15 bg-[#0b0f17]/94 px-2 py-1 shadow-lg sm:gap-2 sm:px-2.5">
            <span className="font-mono text-[11px] font-black text-[#e5b842] tabular-nums sm:text-xs">
              #{hud.playerPosition}/{hud.totalRiders}
            </span>
            <span className="h-3 w-px bg-white/15" />
            <span className="font-mono text-[11px] font-black text-white tabular-nums sm:text-xs">
              {hud.playerSpeedKmh} <span className="text-[9px] font-bold text-slate-400">KM/H</span>
              {accelSurge > 0.15 && (
                <span className="ml-0.5 text-[9px] text-emerald-300">▲</span>
              )}
            </span>
            <span className="hidden h-3 w-px bg-white/15 sm:inline" />
            <span className="hidden font-mono text-xs font-bold text-slate-300 tabular-nums sm:inline">
              {formatClock(hud.elapsedMs)}
            </span>
          </div>

          <UnifiedSoundControl
            compact
            title="Keirin • Sound Controls"
            className="px-2 py-1"
          />

          <button
            type="button"
            onClick={onTogglePause}
            className="cursor-pointer rounded border border-white/20 bg-[#0b0f17]/90 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white hover:border-orange-400 sm:px-2.5"
          >
            {isPaused ? 'GO' : 'II'}
          </button>
        </div>
      </header>
      )}

      {/* Left-Edge Overlay Vertical Stamina Gauge */}
      {!isIntro && (
      <div className="pointer-events-none absolute left-2 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-1 sm:left-3">
        <span className="text-[9px] font-black uppercase tracking-wider text-slate-200 drop-shadow">
          STM
        </span>
        <div
          className={`relative overflow-hidden rounded-xs border border-white/20 bg-[#0b0f17]/75 ${
            isPortrait ? 'h-24 w-2.5' : 'h-32 w-3'
          }`}
        >
          <div
            className={`absolute inset-0 origin-bottom transition-transform duration-75 will-change-transform ${staminaColor}`}
            style={{ transform: `scaleY(${hud.playerStaminaRatio})` }}
          />
          <div className="absolute inset-x-0 bottom-[24%] h-px bg-white/45" />
        </div>
        <span className="font-mono text-[9px] font-bold text-white tabular-nums drop-shadow">
          {staminaPct}%
        </span>
      </div>
      )}

      {/* Countdown Banner */}
      {hud.status === 'countdown' && (
        <div className="pointer-events-none absolute inset-x-0 top-[16%] z-20 flex justify-center px-4">
          <div className="animate-broadcast-in border-l-4 border-orange-500 bg-[#0b0f17]/92 px-6 py-2 shadow-2xl">
            <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
              Follow Derny Pacer
            </div>
            <div className="font-mono text-2xl font-black uppercase tracking-[0.2em] text-white tabular-nums sm:text-3xl">
              START IN {Math.max(1, hud.countdownValue)}
            </div>
          </div>
        </div>
      )}

      {/* Derny Departure Alert Banner */}
      {hud.status === 'running' && hud.phase === 'derny-exit' && (
        <div className="pointer-events-none absolute inset-x-0 top-[15%] z-20 flex justify-center px-4">
          <div className="animate-broadcast-in border-l-4 border-amber-400 bg-[#0b0f17]/92 px-5 py-1.5 shadow-xl">
            <span className="text-xs font-black uppercase tracking-[0.18em] text-amber-300 sm:text-sm">
              Derny Pulling Off — Prepare Final Sprint
            </span>
          </div>
        </div>
      )}

      {/* Progress Track Bar & Controls */}
      {!isPaused && !isIntro && !hud.playerFinished && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col gap-1.5 px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {isMobileLayout ? (
            <>
              {/* Slim non-intrusive race progress strip above thumb controls */}
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full bg-orange-500"
                  style={{ width: `${hud.progressRatio * 100}%` }}
                />
              </div>
              <div className="flex items-end justify-between gap-3">
                {/* Left-side ergonomic horizontal touch steering pad */}
                <div
                  role="slider"
                  aria-label="Touch Steering"
                  aria-valuemin={-100}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(touchSteerValue * 100)}
                  onPointerDown={onSteerPointerDown}
                  onPointerMove={onSteerPointerMove}
                  onPointerUp={onSteerPointerEnd}
                  onPointerCancel={onSteerPointerEnd}
                  onLostPointerCapture={onSteerPointerEnd}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`pointer-events-auto relative flex touch-none select-none items-center justify-between overflow-hidden rounded border-2 bg-[#10151e]/92 px-3 ${
                    Math.abs(touchSteerValue) > 0.05
                      ? 'border-orange-400/75'
                      : 'border-white/20'
                  } ${isPortrait ? 'h-16 w-[44%]' : 'h-14 w-48'}`}
                >
                  <span
                    className={`relative z-10 text-[10px] font-black uppercase transition-colors ${
                      touchSteerValue < -0.1 ? 'text-orange-300' : 'text-slate-400'
                    }`}
                  >
                    ◀ IN
                  </span>
                  <span className="relative z-10 rounded bg-[#10151e]/85 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-200">
                    STEER
                  </span>
                  <span
                    className={`relative z-10 text-[10px] font-black uppercase transition-colors ${
                      touchSteerValue > 0.1 ? 'text-orange-300' : 'text-slate-400'
                    }`}
                  >
                    OUT ▶
                  </span>
                  <div
                    className="pointer-events-none absolute top-1 bottom-1 z-0 w-2.5 -translate-x-1/2 rounded-xs bg-orange-400/90 shadow"
                    style={{ left: `${(touchSteerValue + 1) * 50}%` }}
                  />
                </div>

                {/* Single large mobile RIDE pad */}
                <button
                  type="button"
                  onPointerDown={onRidePointerDown}
                  onPointerUp={onRidePointerEnd}
                  onPointerCancel={onRidePointerEnd}
                  onLostPointerCapture={onRidePointerEnd}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`pointer-events-auto flex touch-none select-none flex-col items-center justify-center rounded border-2 px-3 text-center shadow-xl transition-colors active:scale-[0.98] ${
                    isPortrait ? 'h-16 w-[50%]' : 'h-14 w-52'
                  } ${
                    hud.playerEffortMode === 'sprint'
                      ? 'border-cyan-200 bg-cyan-400 text-slate-950'
                      : hud.playerEffortMode === 'cruise'
                        ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                        : hud.playerEffortMode === 'accelerate'
                          ? 'border-orange-300 bg-orange-500 text-slate-950'
                          : 'border-white/25 bg-[#10151e]/92 text-white'
                  }`}
                >
                  <span className="text-sm font-black uppercase tracking-wider">
                    RIDE
                  </span>
                  <span className="mt-0.5 text-[9px] font-bold leading-tight opacity-85">
                    Tap Accel • Hold Cruise • Fast Sprint
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 border border-white/12 bg-[#0b0f17]/92 px-4 py-2 text-[11px] text-slate-300">
              <div className="flex items-center gap-3">
                <span>
                  <kbd className="mr-1 rounded-xs border border-white/25 bg-[#151c28] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    SPACE
                  </kbd>
                  Tap Accel • Hold Cruise • Rapid-Tap Sprint
                </span>
                <span>
                  <kbd className="mr-1 rounded-xs border border-white/25 bg-[#151c28] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    A / D
                  </kbd>
                  or Arrows Steer
                </span>
              </div>
              <div className="w-28">
                <div className="h-1.5 w-full overflow-hidden bg-slate-800">
                  <div
                    className="h-full bg-orange-500"
                    style={{ width: `${hud.progressRatio * 100}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pause Modal Overlay */}
      {isPaused && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080b10]/85 px-4">
          <div className="animate-broadcast-in w-full max-w-sm border border-white/15 bg-[#10151e] p-5 text-center shadow-2xl">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
              Race Paused
            </p>
            <h3 className="mt-1 text-lg font-black uppercase text-white">
              750m Keirin Heat
            </h3>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="cursor-pointer bg-orange-500 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
              >
                Resume Race
              </button>
              <button
                type="button"
                onClick={onResetToSetup}
                className="cursor-pointer border border-white/20 bg-[#151c28] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:border-white/40"
              >
                Restart / Rider Select
              </button>
              <button
                type="button"
                onClick={onReturnToHub}
                className="cursor-pointer border border-white/10 bg-[#0b0f17] py-2 text-[11px] font-bold uppercase tracking-wider text-slate-300 hover:text-white"
              >
                Return to Game Selection
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
