import type { RaceResult, TimingGrade } from '../types/sprint';
import type { LeaderboardSaveState } from '../hooks/useLeaderboardSubmit';
import { LeaderboardSaveBadge } from './LeaderboardSaveBadge';
import { OlympulseLogo } from './OlympulseLogo';

type PodiumResultsCardProps = {
  result: RaceResult;
  difficultyName: string;
  playerRank: number;
  playerStartGrade: TimingGrade | null;
  playerStartReactionMs: number | null;
  playerBurstGrade: TimingGrade | null;
  playerBurstChargeConsumed: number;
  playerPeakSpeedPercent: number;
  saveState?: LeaderboardSaveState | undefined;
  onRetrySave?: (() => void) | undefined;
  onOpenLeaderboard?: (() => void) | undefined;
  onRaceAgain: () => void;
  onChangeDifficulty: () => void;
};

const formatTime = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;

const RANK_LABELS: Record<number, { medal: string; style: string }> = {
  1: {
    medal: '1ST • GOLD',
    style: 'border-[#d4a72c]/70 bg-[#251f10] text-[#e5b842]',
  },
  2: {
    medal: '2ND • SILVER',
    style: 'border-slate-400/55 bg-slate-800/80 text-slate-200',
  },
  3: {
    medal: '3RD • BRONZE',
    style: 'border-orange-500/60 bg-orange-950/60 text-orange-300',
  },
  4: {
    medal: '4TH PLACE',
    style: 'border-white/15 bg-[#151c28] text-slate-400',
  },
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
  saveState,
  onRetrySave,
  onOpenLeaderboard,
  onRaceAgain,
  onChangeDifficulty,
}: PodiumResultsCardProps) => {
  const rankBadge = RANK_LABELS[playerRank] ?? {
    medal: `#${playerRank}`,
    style: 'border-white/15 bg-[#151c28] text-slate-300',
  };

  const first = result.standings[0];
  const second = result.standings[1];
  const third = result.standings[2];
  const podiumOrder = [second, first, third].filter(
    (entry): entry is NonNullable<typeof entry> => entry !== undefined
  );
  const playerEntry = result.standings.find(
    (s) => s.identity.controller === 'human'
  );

  return (
    <section className="animate-broadcast-in border border-white/15 bg-[#0e131c]/95 p-3.5 shadow-2xl backdrop-blur-sm sm:p-4">
      {/* Broadcast Winner & Player Finish Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2.5">
          <OlympulseLogo variant="emblem" className="h-8 w-8" />
          <div>
            <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
              Official Championship Finish • {difficultyName}
            </div>
            {first && (
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <span className="text-sm font-black uppercase tracking-wide text-white sm:text-base">
                  {first.identity.displayName} ({first.identity.team.code})
                </span>
                <span className="font-mono text-base font-black text-[#e5b842] tabular-nums sm:text-lg">
                  {formatTime(first.finishTimeMs)}
                </span>
              </div>
            )}
            {playerEntry && playerEntry.rank !== 1 && (
              <div className="mt-0.5 text-[11px] text-slate-300">
                Your time:{' '}
                <span className="font-mono font-bold text-white tabular-nums">
                  {formatTime(playerEntry.finishTimeMs)}
                </span>
              </div>
            )}
          </div>
        </div>

        <span
          className={`border px-3 py-1 text-[11px] font-black uppercase tracking-wider ${rankBadge.style}`}
        >
          {rankBadge.medal}
        </span>
      </div>

      {/* Broadcast Podium (Top 3 — Elevated Gold Winner) */}
      <div className="mt-3 grid grid-cols-3 items-end gap-2">
        {podiumOrder.map((entry) => {
          const isGold = entry.rank === 1;
          const isSilver = entry.rank === 2;
          const heightClass = isGold
            ? 'min-h-20 border-[#d4a72c]/70 bg-[#1e1b12]'
            : isSilver
              ? 'min-h-16 border-slate-400/45 bg-[#151b24]'
              : 'min-h-14 border-orange-500/45 bg-[#1a1514]';
          return (
            <div
              key={entry.racerId}
              className={`flex flex-col items-center justify-between border p-2 text-center ${heightClass}`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.identity.jersey.primary }}
                />
                <span
                  className={`font-mono text-[10px] font-black uppercase tabular-nums ${
                    isGold ? 'text-[#e5b842]' : 'text-slate-300'
                  }`}
                >
                  #{entry.rank} {entry.identity.team.code}
                </span>
              </div>
              <div className="mt-1 max-w-full truncate text-xs font-extrabold text-white">
                {entry.identity.displayName}
              </div>
              <div className="font-mono text-xs font-black text-emerald-300 tabular-nums">
                {formatTime(entry.finishTimeMs)}
              </div>
            </div>
          );
        })}
      </div>

      {/* 4-Lane Timing Results */}
      <div className="mt-3 space-y-1">
        {result.standings.map((entry) => {
          const isPlayer = entry.identity.controller === 'human';
          const isWinner = entry.rank === 1;
          const winnerMs = first?.finishTimeMs ?? null;
          const deltaLabel =
            isWinner
              ? 'WIN'
              : winnerMs !== null
                ? `+${((entry.finishTimeMs - winnerMs) / 1000).toFixed(2)}s`
                : null;
          return (
            <div
              key={entry.racerId}
              className={`flex items-center justify-between border px-2.5 py-1.5 text-xs ${
                isPlayer
                  ? 'border-orange-400/65 bg-[#1b1920] font-bold text-white'
                  : 'border-white/10 bg-[#0b0f17]/80 text-slate-300'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`w-5 font-mono font-black tabular-nums ${
                    isWinner ? 'text-[#e5b842]' : 'text-slate-400'
                  }`}
                >
                  #{entry.rank}
                </span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.identity.jersey.primary }}
                />
                <span className="truncate">{entry.identity.displayName}</span>
                <span className="hidden text-[10px] text-slate-400 sm:inline">
                  ({entry.identity.team.code})
                </span>
                <span className="bg-[#151c28] px-1.5 py-0.5 font-mono text-[9px] text-slate-400 tabular-nums">
                  L{entry.lane}
                </span>
              </div>

              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                {deltaLabel && (
                  <span
                    className={`text-[10px] font-bold ${
                      isWinner ? 'text-[#e5b842]' : 'text-slate-400'
                    }`}
                  >
                    {deltaLabel}
                  </span>
                )}
                <span className="font-black text-white">
                  {formatTime(entry.finishTimeMs)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Split Telemetry Row */}
      <div className="mt-2.5 flex flex-wrap justify-between gap-1.5 border-t border-white/10 pt-2 text-[10px] uppercase tracking-wider text-slate-300">
        <span>
          Start:{' '}
          <strong className="text-sky-300">{playerStartGrade ?? 'n/a'}</strong>
          {playerStartReactionMs !== null && playerStartReactionMs > 0
            ? ` (${playerStartReactionMs}ms)`
            : ''}
        </span>
        <span>
          Burst:{' '}
          <strong className="text-cyan-300">
            {playerBurstGrade ?? 'unused'}
          </strong>
          {playerBurstGrade ? ` (${playerBurstChargeConsumed}%)` : ''}
        </span>
        <span>
          Peak Pace:{' '}
          <strong className="font-mono text-[#e5b842] tabular-nums">
            {playerPeakSpeedPercent}%
          </strong>
        </span>
      </div>

      {saveState && (
        <LeaderboardSaveBadge
          sport="sprint-100m"
          state={saveState}
          onRetry={onRetrySave}
          onOpenLeaderboard={onOpenLeaderboard}
        />
      )}

      {/* Primary Actions */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onRaceAgain}
          className="cursor-pointer bg-orange-500 px-4 py-2.5 text-xs font-black uppercase tracking-[0.16em] text-slate-950 transition hover:bg-orange-400 active:scale-[0.99] sm:text-sm"
        >
          Race Again
        </button>
        <button
          type="button"
          onClick={onChangeDifficulty}
          className="cursor-pointer border border-white/20 bg-[#151c28] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 transition hover:border-white/40 hover:text-white sm:text-sm"
        >
          Change Setup
        </button>
      </div>
    </section>
  );
};
