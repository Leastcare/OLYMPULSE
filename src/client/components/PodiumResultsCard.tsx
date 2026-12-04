import type { RaceResult, TimingGrade } from '../types/sprint';

type PodiumResultsCardProps = {
  result: RaceResult;
  difficultyName: string;
  playerRank: number;
  playerStartGrade: TimingGrade | null;
  playerStartReactionMs: number | null;
  playerBurstGrade: TimingGrade | null;
  playerBurstChargeConsumed: number;
  playerPeakSpeedPercent: number;
  onRaceAgain: () => void;
  onChangeDifficulty: () => void;
};

const formatTime = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;

const RANK_LABELS: Record<number, { medal: string; style: string }> = {
  1: { medal: '1ST • GOLD', style: 'text-amber-300 border-amber-400/60 bg-amber-500/15' },
  2: { medal: '2ND • SILVER', style: 'text-slate-200 border-slate-400/50 bg-slate-500/15' },
  3: { medal: '3RD • BRONZE', style: 'text-orange-300 border-orange-500/50 bg-orange-500/15' },
  4: { medal: '4TH PLACE', style: 'text-slate-400 border-slate-700 bg-slate-800/60' },
};

export const PodiumResultsCard = ({
  result,
  difficultyName,
  playerRank,
  playerStartGrade,
  playerStartReactionMs,
  playerBurstGrade,
  playerBurstChargeConsumed,
  playerPeakSpeedPercent,
  onRaceAgain,
  onChangeDifficulty,
}: PodiumResultsCardProps) => {
  const rankBadge = RANK_LABELS[playerRank] ?? {
    medal: `#${playerRank}`,
    style: 'text-slate-300 border-slate-700 bg-slate-800',
  };

  const first = result.standings[0];
  const second = result.standings[1];
  const third = result.standings[2];
  const podiumOrder = [second, first, third].filter(
    (entry): entry is NonNullable<typeof entry> => entry !== undefined
  );

  return (
    <section className="animate-pop rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-3.5 shadow-xl sm:p-4">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">
            Official 100m Results • {difficultyName}
          </div>
          <div className="mt-0.5 text-sm font-bold text-slate-200">
            Your Finish:{' '}
            <span className="font-mono text-lg font-black text-white">
              {formatTime(
                result.standings.find((s) => s.identity.controller === 'human')
                  ?.finishTimeMs ?? 0
              )}
            </span>
          </div>
        </div>

        <span
          className={`rounded-xl border px-3 py-1.5 text-xs font-black tracking-wider ${rankBadge.style}`}
        >
          {rankBadge.medal}
        </span>
      </div>

      {/* Visual Podium (Top 3) */}
      <div className="mt-3 grid grid-cols-3 items-end gap-2">
        {podiumOrder.map((entry) => {
          const isGold = entry.rank === 1;
          const heightClass = isGold
            ? 'min-h-20 border-amber-400/60 bg-amber-500/15'
            : entry.rank === 2
              ? 'min-h-16 border-slate-400/50 bg-slate-500/10'
              : 'min-h-14 border-orange-500/50 bg-orange-500/10';
          return (
            <div
              key={entry.racerId}
              className={`flex flex-col items-center justify-between rounded-xl border p-2 text-center ${heightClass}`}
            >
              <div className="flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: entry.identity.jersey.primary }}
                />
                <span className="text-[10px] font-black uppercase text-slate-300">
                  #{entry.rank} {entry.identity.team.code}
                </span>
              </div>
              <div className="mt-1 truncate max-w-full text-xs font-extrabold text-white">
                {entry.identity.displayName}
              </div>
              <div className="font-mono text-xs font-bold text-emerald-300">
                {formatTime(entry.finishTimeMs)}
              </div>
            </div>
          );
        })}
      </div>

      {/* Full 4-Lane Standings Table */}
      <div className="mt-3 space-y-1">
        {result.standings.map((entry) => {
          const isPlayer = entry.identity.controller === 'human';
          return (
            <div
              key={entry.racerId}
              className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                isPlayer
                  ? 'border-orange-400/60 bg-orange-500/15 font-bold text-white'
                  : 'border-slate-800 bg-slate-950/60 text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-5 font-mono font-black text-slate-400">
                  #{entry.rank}
                </span>
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-white/40"
                  style={{ backgroundColor: entry.identity.jersey.primary }}
                />
                <span className="truncate">{entry.identity.displayName}</span>
                <span className="hidden text-[10px] text-slate-400 sm:inline">
                  ({entry.identity.team.name})
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  L{entry.lane}
                </span>
              </div>

              <span className="font-mono font-bold text-white">
                {formatTime(entry.finishTimeMs)}
              </span>
            </div>
          );
        })}
      </div>

      {/* Player Performance Breakdown */}
      <div className="mt-3 flex flex-wrap justify-center gap-2 text-[11px]">
        <span className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-slate-200">
          Start:{' '}
          <strong className="uppercase text-sky-300">
            {playerStartGrade ?? 'n/a'}
          </strong>
          {playerStartReactionMs !== null && playerStartReactionMs > 0
            ? ` (${playerStartReactionMs}ms)`
            : ''}
        </span>
        <span className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-slate-200">
          Burst:{' '}
          <strong className="uppercase text-cyan-300">
            {playerBurstGrade ?? 'unused'}
          </strong>
          {playerBurstGrade ? ` (${playerBurstChargeConsumed}% charge)` : ''}
        </span>
        <span className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-slate-200">
          Peak Pace:{' '}
          <strong className="text-amber-300">{playerPeakSpeedPercent}%</strong>
        </span>
      </div>

      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onRaceAgain}
          className="cursor-pointer rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400 sm:text-sm"
        >
          Race Again
        </button>
        <button
          type="button"
          onClick={onChangeDifficulty}
          className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 sm:text-sm"
        >
          Change Difficulty
        </button>
      </div>
    </section>
  );
};
