import { formatDifficultyForSport } from '../../shared/leaderboard';
import type { LeaderboardSportId } from '../../shared/leaderboard';
import type { LeaderboardSaveState } from '../hooks/useLeaderboardSubmit';

type LeaderboardSaveBadgeProps = {
  sport: LeaderboardSportId;
  state: LeaderboardSaveState;
  onRetry?: (() => void) | undefined;
  onOpenLeaderboard?: (() => void) | undefined;
};

export const LeaderboardSaveBadge = ({
  sport,
  state,
  onRetry,
  onOpenLeaderboard,
}: LeaderboardSaveBadgeProps) => {
  if (state.kind === 'idle') {
    return null;
  }

  if (state.kind === 'submitting') {
    return (
      <div
        data-pb-status="submitting"
        className="mt-2.5 flex items-center justify-between gap-2 border border-white/15 bg-[#121824] px-3 py-2 text-[11px] font-bold text-slate-300"
      >
        <span>Recording official mark &amp; Personal Best...</span>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <div
        data-pb-status="error"
        className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-amber-400/45 bg-amber-950/35 px-3 py-2 text-[11px]"
      >
        <span className="font-semibold text-amber-200">
          Record not saved: {state.message}
        </span>
        <div className="flex items-center gap-1.5">
          {state.retryable && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="cursor-pointer border border-amber-400/70 bg-amber-500/20 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-200 hover:bg-amber-500/35"
            >
              Retry Save
            </button>
          )}
          {onOpenLeaderboard && (
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="cursor-pointer border border-white/20 bg-[#151c29] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-200 hover:border-white/40"
            >
              Records
            </button>
          )}
        </div>
      </div>
    );
  }

  const { data } = state;
  const diffLabel = formatDifficultyForSport(sport, data.difficulty);

  if (data.personalBestUpdated) {
    return (
      <div
        data-pb-status="new-pb"
        className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#d4a72c]/80 bg-[#241e0d] px-3 py-2 text-[11px]"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-[#d4a72c] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950">
              {data.isFirstPersonalBest
                ? 'First Personal Best!'
                : 'New Personal Best!'}
            </span>
            <span className="font-bold text-white">u/{data.username}</span>
            <span className="text-[10px] font-bold uppercase text-amber-200/90">
              {diffLabel}
            </span>
          </div>
          <p className="mt-1 font-mono text-[11px] font-bold text-[#f5c518]">
            {data.previousPbLabel ? (
              <>
                <span className="text-slate-400">{data.previousPbLabel}</span>
                {' → '}
                <span>{data.newPbLabel}</span>
                {data.improvementLabel ? ` (${data.improvementLabel})` : ''}
              </>
            ) : (
              <>Official PB set: {data.newPbLabel}</>
            )}
          </p>
        </div>
        {onOpenLeaderboard && (
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="cursor-pointer border border-[#d4a72c]/70 bg-[#d4a72c]/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#f5c518] hover:bg-[#d4a72c]/25"
          >
            Standings →
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-pb-status="saved"
      className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-emerald-400/35 bg-emerald-950/25 px-3 py-1.5 text-[11px]"
    >
      <span className="text-emerald-200">
        Attempt saved (<strong className="text-white">u/{data.username}</strong>{' '}
        • {diffLabel}) • Current PB:{' '}
        <strong className="font-mono text-[#f5c518]">{data.newPbLabel}</strong>
      </span>
      {onOpenLeaderboard && (
        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="cursor-pointer border border-white/20 bg-[#151c29] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-200 hover:border-orange-400"
        >
          Records →
        </button>
      )}
    </div>
  );
};
