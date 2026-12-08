import { OlympulseLogo } from './OlympulseLogo';

type EventLoadingOverlayProps = {
  eventKind: 'sprint-100m' | 'keirin' | 'pistol-25m' | 'boxing';
  progress: number | null;
  stageLabel: string;
  visible: boolean;
};

export const EventLoadingOverlay = ({
  eventKind,
  progress,
  stageLabel,
  visible,
}: EventLoadingOverlayProps) => {
  const isSprint = eventKind === 'sprint-100m';
  const isKeirin = eventKind === 'keirin';
  const isPistol = eventKind === 'pistol-25m';
  const clampedPct =
    progress !== null ? Math.min(100, Math.max(0, Math.round(progress * 100))) : null;

  const accentGradient = isSprint
    ? 'bg-gradient-to-r from-red-600 via-orange-500 to-[#d4a72c]'
    : isKeirin
      ? 'bg-gradient-to-r from-cyan-400 via-orange-500 to-[#d4a72c]'
      : isPistol
        ? 'bg-gradient-to-r from-[#d4a72c] via-amber-400 to-emerald-400'
        : 'bg-gradient-to-r from-red-600 via-[#d4a72c] to-blue-600';

  const kicker = isSprint
    ? 'Track & Field • Event 01'
    : isKeirin
      ? 'Track Cycling • Event 02'
      : isPistol
        ? 'Precision Range • Event 03'
        : 'Championship Ring • Event 04';

  const heading = isSprint
    ? '100m Sprint Final'
    : isKeirin
      ? '750m Keirin Velodrome'
      : isPistol
        ? '25m Rapid-Fire Pistol'
        : 'Boxing Championship';

  const barFillClass = isSprint
    ? 'bg-orange-500'
    : isKeirin
      ? 'bg-cyan-400'
      : isPistol
        ? 'bg-[#d4a72c]'
        : 'bg-red-500';

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#080b10]/94 px-4 transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
      aria-live="polite"
      aria-busy={visible}
    >
      <div className="w-full max-w-md border border-white/15 bg-[#10151e] p-5 shadow-2xl">
        <div className={`mb-4 h-1 w-full ${accentGradient}`} />

        <div className="mb-3 flex justify-center">
          <OlympulseLogo variant="full" className="h-14 w-auto sm:h-16" />
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <OlympulseLogo variant="emblem" className="h-10 w-10" />
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
                {kicker}
              </p>
              <h2 className="text-base font-black uppercase tracking-wide text-white sm:text-lg">
                {heading}
              </h2>
            </div>
          </div>

          <span className="border border-white/15 bg-[#0b0f17] px-2 py-1 font-mono text-[10px] font-bold text-slate-300 tabular-nums">
            {clampedPct !== null ? `${clampedPct}%` : 'INIT'}
          </span>
        </div>

        {/* Event-specific minimalist broadcast graphic */}
        <div className="mt-4 border border-white/10 bg-[#0b0f17] px-3 py-2.5">
          {isSprint && (
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { code: 'VOLT', color: '#06b6d4' },
                { code: 'NOVA', color: '#f97316' },
                { code: 'TERRA', color: '#10b981' },
                { code: 'AETHER', color: '#a855f7' },
              ].map((lane, idx) => (
                <div
                  key={lane.code}
                  className="border border-white/10 bg-[#10151e] px-1.5 py-1 text-center"
                >
                  <div
                    className="mb-1 h-0.5 w-full"
                    style={{ backgroundColor: lane.color }}
                  />
                  <div className="font-mono text-[9px] font-bold text-slate-300">
                    L{idx + 1} • {lane.code}
                  </div>
                </div>
              ))}
            </div>
          )}
          {isKeirin && (
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-300">
              <span className="text-cyan-300">250m Banked Timber Oval</span>
              <span className="font-mono text-[#e5b842]">6 Riders • Derny</span>
            </div>
          )}
          {isPistol && (
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-300">
              <span className="text-[#d4a72c]">25m Indoor Range</span>
              <div className="flex gap-1" aria-hidden="true">
                {[5, 4, 3, 2, 1].map((n) => (
                  <span
                    key={n}
                    className="flex h-4 w-4 items-center justify-center border border-[#d4a72c]/50 bg-[#10151e] font-mono text-[9px] text-slate-200"
                  >
                    {n}
                  </span>
                ))}
              </div>
              <span className="font-mono text-emerald-300">6 Rounds</span>
            </div>
          )}
          {!isSprint && !isKeirin && !isPistol && (
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-300">
              <span className="text-red-400">Red Corner</span>
              <span className="font-mono text-[#d4a72c]">Canvas Ring • 3 Rounds</span>
              <span className="text-blue-400">Blue Corner</span>
            </div>
          )}
        </div>

        {/* Real Progress Bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
            <span className="text-slate-300">{stageLabel}</span>
            <span className="font-mono text-[#e5b842] tabular-nums">
              {clampedPct !== null ? `${clampedPct}%` : 'Preparing...'}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden bg-[#06090e]">
            {clampedPct !== null ? (
              <div
                className={`h-full transition-[width] duration-150 ${barFillClass}`}
                style={{ width: `${clampedPct}%` }}
              />
            ) : (
              <div className={`h-full w-1/3 animate-pulse ${barFillClass}/80`} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
