import { PISTOL_DIFFICULTIES } from '../../pistol/pistolAI';
import type { PistolCompetitionResult } from '../../pistol/types';
import type { LeaderboardSaveState } from '../../hooks/useLeaderboardSubmit';
import { LeaderboardSaveBadge } from '../LeaderboardSaveBadge';
import { PistolPodium } from './PistolPodium';
import { PistolStandings } from './PistolStandings';
import { OlympulseLogo } from '../OlympulseLogo';

const ordinal = (n: number): string =>
  `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;

type PistolResultsCardProps = {
  result: PistolCompetitionResult;
  saveState?: LeaderboardSaveState | undefined;
  onRetrySave?: (() => void) | undefined;
  onOpenLeaderboard?: (() => void) | undefined;
  onPlayAgain: () => void;
  onReturnToHub: () => void;
};

/** Final competition results. Only mounted after Round 6 has been completed. */
export const PistolResultsCard = ({
  result,
  saveState,
  onRetrySave,
  onOpenLeaderboard,
  onPlayAgain,
  onReturnToHub,
}: PistolResultsCardProps) => (
  // Docked beside the athlete (right on landscape, bottom on portrait); no
  // full-screen backdrop, so the celebrating athlete stays visible.
  <div className="pointer-events-none absolute inset-0 z-30 flex items-end justify-center p-2 [@media(orientation:landscape)]:items-center [@media(orientation:landscape)]:justify-end sm:p-4">
    <div className="animate-broadcast-in pointer-events-auto max-h-full w-full max-w-sm overflow-y-auto border border-white/15 bg-[#10151e]/90 p-4 backdrop-blur-sm [@media(orientation:landscape)]:w-[min(380px,46vw)]">
      <div className="mb-3 h-1 w-full bg-gradient-to-r from-[#d4a72c] via-orange-500 to-[#d4a72c]" />
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-orange-400">
            Competition complete
          </p>
          <p className="mt-1 text-xs font-bold uppercase tracking-wider text-slate-400">
            25m Rapid-Fire Pistol • {result.rounds.length} rounds •{' '}
            {PISTOL_DIFFICULTIES[result.difficulty].label} field
          </p>
        </div>
        <OlympulseLogo variant="emblem" className="h-9 w-9" />
      </div>
      <p
        className={`mt-2 text-2xl font-black uppercase tracking-wide ${
          result.playerRank === 1 ? 'text-[#d4a72c]' : 'text-white'
        }`}
      >
        {result.playerRank === 1
          ? 'Gold — you win!'
          : `You finish ${ordinal(result.playerRank)}`}
      </p>

      <div className="mt-3 flex items-end justify-between border-y border-white/10 py-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
            Final score
          </p>
          <p className="font-mono text-5xl font-black tabular-nums leading-none text-[#d4a72c]">
            {result.totalScore}
            <span className="text-lg text-slate-500"> /{result.maxScore}</span>
          </p>
        </div>
        <div className="text-right text-[11px] font-bold uppercase tracking-wider text-slate-300">
          <p>
            Shots {result.shotsFired}/{result.shotOpportunities}
          </p>
          <p className="text-[#f5c518]">
            Accuracy{' '}
            {result.shotsFired > 0
              ? Math.round(
                  ((result.innerHits + result.outerHits) / result.shotsFired) *
                    100
                )
              : 0}
            %
          </p>
        </div>
      </div>

      <div className="mt-3 hidden grid-cols-4 gap-2 text-center sm:grid [@media(max-height:780px)]:hidden">
        {[
          ['Centre 7–10', result.innerHits],
          ['Ring 1–6', result.outerHits],
          ['Miss', result.misses],
          ['No shot', result.expired],
        ].map(([label, value]) => (
          <div key={label} className="border border-white/10 bg-[#171e2b] py-2">
            <p className="font-mono text-xl font-black tabular-nums text-white">
              {value}
            </p>
            <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              {label}
            </p>
          </div>
        ))}
      </div>

      <PistolPodium standings={result.standings} />
      <PistolStandings
        standings={result.standings}
        totalRounds={result.rounds.length}
        showRounds
      />
      <p className="mt-2 hidden text-[10px] text-slate-500 sm:block [@media(max-height:820px)]:hidden">
        Each shot scores 0–10 by ring. I / O / M / T = hits in the dark centre
        (7–10), hits in the white rings (1–6), misses (0), no shot (time, 0).
        Arcade-sized target, not official ISSF dimensions.
      </p>

      {saveState && (
        <LeaderboardSaveBadge
          sport="pistol-25m"
          state={saveState}
          onRetry={onRetrySave}
          onOpenLeaderboard={onOpenLeaderboard}
        />
      )}

      <button
        type="button"
        onClick={onPlayAgain}
        className="mt-4 w-full cursor-pointer bg-orange-500 px-4 py-3 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
      >
        Play Again
      </button>
      <button
        type="button"
        onClick={onReturnToHub}
        className="mt-2 w-full cursor-pointer border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:border-orange-400"
      >
        ← Event Selection
      </button>
    </div>
  </div>
);
