import type { PistolStanding } from '../../pistol/types';

type PistolPodiumProps = {
  /** Final standings (already ranked from the actual totals). */
  standings: readonly PistolStanding[];
};

const STEP: Record<number, { block: string; height: string; label: string }> = {
  1: { block: 'bg-[#d4a72c] text-slate-950', height: 'h-12', label: 'Gold' },
  2: { block: 'bg-slate-300 text-slate-950', height: 'h-8', label: 'Silver' },
  3: { block: 'bg-[#b87333] text-slate-950', height: 'h-6', label: 'Bronze' },
};

/** Compact 2D podium: 2nd – 1st – 3rd from the actual standings. */
export const PistolPodium = ({ standings }: PistolPodiumProps) => {
  const top = standings.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter((s): s is PistolStanding =>
    Boolean(s)
  );
  return (
    <div
      className="mt-3 flex items-end justify-center gap-1.5"
      aria-label="Podium"
    >
      {order.map((s) => {
        const step = STEP[Math.min(3, s.rank)] ?? STEP[3]!;
        return (
          <div
            key={s.competitorId}
            className="flex w-1/3 max-w-[110px] flex-col items-center"
          >
            <p
              className={`truncate text-[11px] font-black uppercase tracking-wide ${
                s.isPlayer ? 'text-orange-300' : 'text-white'
              }`}
            >
              {s.name}
              {s.isPlayer && ' (you)'}
            </p>
            <p className="font-mono text-sm font-black tabular-nums text-slate-200">
              {s.totalScore}
            </p>
            <div
              className={`mt-0.5 flex w-full items-center justify-center text-[10px] font-black uppercase tracking-wider ${step.block} ${step.height}`}
            >
              {s.rank} • {step.label}
            </div>
          </div>
        );
      })}
    </div>
  );
};
