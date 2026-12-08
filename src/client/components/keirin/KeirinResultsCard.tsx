import type { KeirinHudSnapshot } from '../../keirin/types';
import type { LeaderboardSaveState } from '../../hooks/useLeaderboardSubmit';
import { LeaderboardSaveBadge } from '../LeaderboardSaveBadge';
import { OlympulseLogo } from '../OlympulseLogo';

type KeirinResultsCardProps = {
  hud: KeirinHudSnapshot;
  saveState?: LeaderboardSaveState | undefined;
  onRetrySave?: (() => void) | undefined;
  onOpenLeaderboard?: (() => void) | undefined;
  onRaceAgain: () => void;
  onChangeSetup: () => void;
  onReturnToHub: () => void;
};

const formatTime = (ms: number | null): string =>
  ms !== null ? `${(ms / 1000).toFixed(2)}s` : '--';

export const KeirinResultsCard = ({
  hud,
  saveState,
  onRetrySave,
  onOpenLeaderboard,
  onRaceAgain,
  onChangeSetup,
  onReturnToHub,
}: KeirinResultsCardProps) => {
  const winner = hud.standings[0];

  return (
    <section className="animate-broadcast-in border border-white/15 bg-[#0e131c]/96 p-3.5 shadow-2xl sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2.5">
          <OlympulseLogo variant="emblem" className="h-8 w-8" />
          <div>
            <div className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
              Official 6-Rider Keirin Results • {hud.difficultyName}
            </div>
            {winner && (
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-sm font-black uppercase tracking-wide text-white sm:text-base">
                  {winner.displayName} ({winner.teamCode})
                </span>
                <span className="font-mono text-base font-black text-[#e5b842] tabular-nums">
                  {formatTime(winner.finishTimeMs)}
                </span>
              </div>
            )}
          </div>
        </div>

        <span className="border border-[#d4a72c]/60 bg-[#251f10] px-2.5 py-1 font-mono text-xs font-black text-[#e5b842] tabular-nums">
          YOU: #{hud.playerPosition} / 6
        </span>
      </div>

      {/* Full 6-Rider Locked Standings */}
      <div className="mt-2.5 space-y-1">
        {hud.standings.map((entry) => {
          const rankNum = entry.finishRank ?? entry.liveRank;
          const winnerMs = winner?.finishTimeMs ?? null;
          const deltaLabel =
            rankNum === 1
              ? 'WIN'
              : entry.finishTimeMs !== null && winnerMs !== null
                ? `+${((entry.finishTimeMs - winnerMs) / 1000).toFixed(2)}s`
                : null;
          return (
            <div
              key={entry.riderId}
              className={`flex items-center justify-between border px-2.5 py-1.5 text-xs ${
                entry.isPlayer
                  ? 'border-orange-400/65 bg-[#1b1920] font-bold text-white'
                  : 'border-white/10 bg-[#0b0f17]/85 text-slate-300'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`w-5 font-mono font-black tabular-nums ${
                    rankNum === 1 ? 'text-[#e5b842]' : 'text-slate-400'
                  }`}
                >
                  #{rankNum}
                </span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.primaryColor }}
                />
                <span className="truncate">{entry.displayName}</span>
                <span className="bg-[#151c28] px-1.5 py-0.5 font-mono text-[9px] text-slate-400 tabular-nums">
                  {entry.teamCode} #{entry.bibNumber}
                </span>
              </div>

              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                {deltaLabel && (
                  <span
                    className={`text-[10px] font-bold ${
                      rankNum === 1 ? 'text-[#e5b842]' : 'text-slate-400'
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

      {saveState && (
        <LeaderboardSaveBadge
          sport="keirin"
          state={saveState}
          onRetry={onRetrySave}
          onOpenLeaderboard={onOpenLeaderboard}
        />
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={onRaceAgain}
          className="cursor-pointer bg-orange-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400"
        >
          Race Again
        </button>
        <button
          type="button"
          onClick={onChangeSetup}
          className="cursor-pointer border border-white/20 bg-[#151c28] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:border-white/40"
        >
          Change Rider
        </button>
        <button
          type="button"
          onClick={onReturnToHub}
          className="cursor-pointer border border-white/15 bg-[#0b0f17] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-300 hover:text-white"
        >
          Game Selection
        </button>
      </div>
    </section>
  );
};
