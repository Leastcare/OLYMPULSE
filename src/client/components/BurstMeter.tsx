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
    <section className="animate-pop rounded-2xl border-2 border-cyan-400/70 bg-gradient-to-r from-slate-900 via-cyan-950/60 to-slate-900 p-3 shadow-[0_0_24px_rgba(34,211,238,0.25)] sm:p-4">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-cyan-400 px-2 py-0.5 font-black uppercase tracking-wider text-slate-950">
            Final Burst Zone
          </span>
          <span className="font-semibold text-cyan-200">
            {burstUsed
              ? burstActive
                ? `${burstGrade?.toUpperCase()} BURST ACTIVE (${Math.round(activeBurstPower * 100)}% Power)`
                : `${burstGrade?.toUpperCase()} BURST COMPLETED`
              : 'Press ENTER or tap BURST in the sweet spot!'}
          </span>
        </div>

        <span className="font-mono font-bold text-amber-300">
          Charge: {displayCharge}%
        </span>
      </div>

      <div className="relative h-10 w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Early
        </span>
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Late
        </span>

        <div
          className="absolute inset-y-0 border-x border-amber-400/50 bg-amber-500/25"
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
            className={`h-full w-3 -translate-x-1/2 rounded-full ${
              burstUsed
                ? 'bg-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.95)]'
                : 'bg-white shadow-[0_0_14px_rgba(255,255,255,0.9)]'
            }`}
          />
        </div>
      </div>
    </section>
  );
};
