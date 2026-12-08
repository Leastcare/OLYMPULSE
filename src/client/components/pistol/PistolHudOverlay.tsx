import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type {
  PistolCompetitionHudSnapshot,
  PistolTargetStatus,
  PistolZone,
} from '../../pistol/types';

type PistolHudOverlayProps = {
  hud: PistolCompetitionHudSnapshot;
  timerBarRef: RefObject<HTMLDivElement | null>;
  showFireButton: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onReturnToHub: () => void;
  onFirePointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
};

const ZONE_LABEL: Record<PistolZone, string> = {
  inner: 'HIT',
  outer: 'HIT',
  miss: 'MISS',
};

const pillClass = (
  status: PistolTargetStatus,
  zone: PistolZone | null
): string => {
  switch (status) {
    case 'active':
      return 'border-[#d4a72c] bg-[#d4a72c] text-slate-950 animate-pulse';
    case 'scored':
      return zone === 'outer'
        ? 'border-lime-400 bg-lime-400/25 text-lime-200'
        : 'border-emerald-400 bg-emerald-500/30 text-emerald-200';
    case 'missed':
      return 'border-red-500 bg-red-500/25 text-red-200';
    case 'expired':
      return 'border-slate-600 bg-slate-700/40 text-slate-400';
    default:
      return 'border-white/20 bg-[#10151e]/80 text-slate-400';
  }
};

const hudButtonClass =
  'pointer-events-auto cursor-pointer whitespace-nowrap border border-white/20 bg-[#0b0f17]/90 px-2 py-1.5 text-[9px] font-extrabold uppercase tracking-wide text-slate-200 transition hover:border-orange-400 hover:text-white sm:px-2.5 sm:text-[10px] sm:tracking-wider';

export const PistolHudOverlay = ({
  hud,
  timerBarRef,
  showFireButton,
  soundEnabled,
  onToggleSound,
  onTogglePause,
  onRestart,
  onReturnToHub,
  onFirePointerDown,
}: PistolHudOverlayProps) => {
  const showHud = hud.status !== 'idle' && !hud.resultsVisible;
  const lastShot = hud.lastShot;
  const lowTime = hud.status === 'series' && hud.secondsRemaining <= 2;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {showHud && (
        <>
          <div className="absolute left-0 top-0 flex gap-1.5 p-2 sm:p-3">
            <button
              type="button"
              className={hudButtonClass}
              onClick={onReturnToHub}
            >
              Events
            </button>
            <button
              type="button"
              className={hudButtonClass}
              onClick={onTogglePause}
              disabled={hud.status === 'finished'}
            >
              Pause
            </button>
            <button
              type="button"
              className={hudButtonClass}
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
            >
              {soundEnabled ? 'Sfx On' : 'Sfx Off'}
            </button>
          </div>

          {/* Countdown clock + yellow bar: both read the live round timer. */}
          <div className="absolute left-1/2 top-[44px] flex w-[min(52vw,380px)] min-w-[170px] -translate-x-1/2 flex-col items-center sm:top-3">
            <p className="whitespace-nowrap text-[9px] font-black uppercase tracking-[0.2em] text-[#f5c518] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              Round {hud.roundNumber}/{hud.totalRounds} • {hud.roundDurationSec}
              s
            </p>
            <p
              className={`font-mono text-3xl font-black tabular-nums leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] sm:text-4xl ${
                lowTime ? 'text-red-400' : 'text-white'
              }`}
            >
              {hud.secondsRemaining.toFixed(1)}
            </p>
            <div className="mt-1 h-2.5 w-full overflow-hidden border border-black/60 bg-black/55 sm:h-3">
              <div
                ref={timerBarRef}
                className="h-full origin-left bg-[#f5c518]"
                style={{ transform: `scaleX(${hud.timerFraction})` }}
              />
            </div>
          </div>

          <div className="absolute inset-x-0 top-[26%] flex justify-center">
            {hud.status === 'ready' && (
              <p className="border-y border-[#d4a72c]/60 bg-[#080b10]/70 px-8 py-2 text-3xl font-black uppercase tracking-[0.3em] text-white">
                Ready
              </p>
            )}
            {hud.status === 'countdown' && hud.countdownStep !== null && (
              <p
                key={hud.countdownStep}
                className="animate-pop text-8xl font-black tabular-nums text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]"
              >
                {hud.countdownStep}
              </p>
            )}
            {hud.showGo && (
              <p className="animate-pop text-7xl font-black uppercase tracking-widest text-[#d4a72c] drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">
                Go!
              </p>
            )}
            {hud.status === 'finished' && !hud.resultsVisible && (
              <p className="animate-pop border-y border-[#d4a72c]/60 bg-[#080b10]/70 px-8 py-2 text-2xl font-black uppercase tracking-[0.25em] text-white">
                {hud.result?.endReason === 'time-expired'
                  ? 'Time'
                  : 'Round complete'}
              </p>
            )}
          </div>

          {/* Compact score strip: bottom centre on desktop, above FIRE on touch. */}
          <div
            className={`absolute flex flex-col gap-1 ${
              showFireButton
                ? 'bottom-[120px] right-2 items-end'
                : 'bottom-3 left-1/2 -translate-x-1/2 items-center'
            }`}
          >
            <div
              className={`flex items-center gap-2 border border-white/25 bg-[#0b0f17]/92 px-2.5 py-2 shadow-[0_2px_10px_rgba(0,0,0,0.6)] ${
                showFireButton ? 'max-w-[240px] flex-wrap justify-end' : ''
              }`}
            >
              <div
                className="flex gap-0.5"
                aria-label={`Round ${hud.roundNumber} of ${hud.totalRounds}`}
              >
                {Array.from({ length: hud.totalRounds }, (_, index) => {
                  const done = index < hud.completedRounds.length;
                  const current = index === hud.roundNumber - 1;
                  return (
                    <span
                      key={index}
                      className={`flex h-4 w-4 items-center justify-center border text-[9px] font-black tabular-nums ${
                        current
                          ? 'border-[#f5c518] bg-[#f5c518] text-slate-950'
                          : done
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/15 bg-[#10151e]/80 text-slate-500'
                      }`}
                    >
                      {index + 1}
                    </span>
                  );
                })}
              </div>
              <span className="h-5 w-px bg-white/20" />
              <div className="flex gap-1">
                {hud.targetStatuses.map((status, index) => (
                  <div
                    key={index}
                    className={`flex h-6 w-6 items-center justify-center border text-[10px] font-black tabular-nums sm:w-7 ${pillClass(
                      status,
                      hud.targetZones[index] ?? null
                    )}`}
                    title={`Target ${hud.targetStatuses.length - index}`}
                  >
                    {hud.targetStatuses.length - index}
                  </div>
                ))}
              </div>
              <span className="h-5 w-px bg-white/20" />
              <div className="text-right leading-none">
                <p className="whitespace-nowrap text-[8px] font-black uppercase tracking-[0.16em] text-orange-400">
                  Rd {hud.score} • Total
                </p>
                <p className="whitespace-nowrap font-mono text-xl font-black tabular-nums text-white">
                  {hud.cumulativeScore}
                  <span className="text-[10px] text-slate-500">
                    {' '}
                    /{hud.maxCumulativeScore}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-[#0b0f17]/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              <span>
                Shots {hud.shotsFiredTotal}/{hud.shotOpportunities}
              </span>
              <span className="hidden [@media(pointer:fine)]:inline">
                Mouse aim • Click fire • Esc pause
              </span>
              <span className="[@media(pointer:fine)]:hidden">Drag to aim</span>
              {lastShot && (
                <span
                  key={lastShot.seq}
                  className={`animate-pop border px-1.5 py-0.5 ${
                    lastShot.zone === 'miss'
                      ? 'border-red-500 text-red-300'
                      : 'border-emerald-400 text-emerald-200'
                  }`}
                >
                  {lastShot.zone === 'miss'
                    ? 'MISS'
                    : ZONE_LABEL[lastShot.zone]}{' '}
                  {lastShot.points}
                </span>
              )}
            </div>
          </div>

          {showFireButton && (
            <button
              type="button"
              onPointerDown={onFirePointerDown}
              onContextMenu={(e) => e.preventDefault()}
              className="pointer-events-auto absolute bottom-4 right-4 flex h-24 w-24 touch-none select-none items-center justify-center rounded-full border-4 border-orange-300 bg-orange-500 text-lg font-black uppercase tracking-wider text-slate-950 shadow-[0_0_0_4px_rgba(8,11,16,0.6)] active:scale-95 active:bg-orange-400"
              aria-label="Fire"
            >
              Fire
            </button>
          )}
        </>
      )}

      {hud.paused && !hud.resultsVisible && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-[#080b10]/80">
          <div className="w-72 border border-white/20 bg-[#10151e] p-5 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#d4a72c]">
              Paused • Round {hud.roundNumber}/{hud.totalRounds}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              The round timer is stopped. Resume when you are ready.
            </p>
            <button
              type="button"
              onClick={onTogglePause}
              className="mt-4 w-full cursor-pointer bg-orange-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="mt-2 w-full cursor-pointer border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:border-orange-400"
            >
              Restart Competition
            </button>
            <button
              type="button"
              onClick={onReturnToHub}
              className="mt-2 w-full cursor-pointer border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:border-orange-400"
            >
              Exit to Events
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
