import type { RefObject } from 'react';
import type { TimingGrade } from '../types/sprint';

type BurstMeterProps = {
  burstNeedleRef: RefObject<HTMLDivElement | null>;
  targetCenter: number;
  perfectHalfWidth: number;
  goodHalfWidth: number;
  burstCharge: number;
  burstChargeConsumed: number;
  burstUsed: boolean;
  burstActive: boolean;
  activeBurstPower: number;
  burstGrade: TimingGrade | null;
  compact?: boolean;
};

export const BurstMeter = ({
  burstNeedleRef,
  targetCenter,
  perfectHalfWidth,
  goodHalfWidth,
  burstCharge,
  burstChargeConsumed,
  burstUsed,
  burstActive,
  activeBurstPower,
  burstGrade,
  compact = false,
}: BurstMeterProps) => {
  const goodLeftPct = (targetCenter - goodHalfWidth) * 100;
  const goodWidthPct = goodHalfWidth * 2 * 100;
  const perfectLeftPct = (targetCenter - perfectHalfWidth) * 100;
  const perfectWidthPct = perfectHalfWidth * 2 * 100;
  const targetCenterPct = targetCenter * 100;

  const displayCharge = burstUsed
    ? burstChargeConsumed
    : Math.round(burstCharge);

  return (
    <section
      className={`animate-broadcast-in border border-cyan-400/55 bg-[#0b0f17]/92 shadow-2xl backdrop-blur-xs ${
        compact ? 'p-2' : 'p-3'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 ${
          compact ? 'mb-1 text-[10px]' : 'mb-1.5 text-[11px]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 bg-cyan-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-slate-950">
            FINAL BURST
          </span>
          <span className="truncate font-bold uppercase tracking-wide text-cyan-200">
            {burstUsed
              ? burstActive
                ? `${burstGrade?.toUpperCase()} SURGE (${Math.round(activeBurstPower * 100)}%)`
                : `${burstGrade?.toUpperCase()} LOCKED IN`
              : compact
                ? 'Tap BURST on green zone'
                : 'Hit ENTER on target zone'}
          </span>
        </div>

        <span className="shrink-0 font-mono font-bold text-[#e5b842] tabular-nums">
          CHARGE {displayCharge}%
        </span>
      </div>

      <div
        className={`relative w-full overflow-hidden border border-white/15 bg-[#06090e] ${
          compact ? 'h-6' : 'h-8'
        }`}
      >
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-widest text-slate-500">
          Early
        </span>
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-widest text-slate-500">
          Late
        </span>

        <div
          className="absolute inset-y-0 border-x border-amber-400/45 bg-amber-500/20"
          style={{ left: `${goodLeftPct}%`, width: `${goodWidthPct}%` }}
        />

        <div
          className="absolute inset-y-0 border-x border-emerald-300/80 bg-emerald-400/40"
          style={{ left: `${perfectLeftPct}%`, width: `${perfectWidthPct}%` }}
        />

        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white"
          style={{ left: `${targetCenterPct}%` }}
        />

        <div
          ref={burstNeedleRef}
          className="pointer-events-none absolute inset-y-0 left-0 w-full will-change-transform"
        >
          <div
            className={`h-full w-2.5 -translate-x-1/2 ${
              burstUsed ? 'bg-cyan-300' : 'bg-white'
            }`}
          />
        </div>
      </div>
    </section>
  );
};
