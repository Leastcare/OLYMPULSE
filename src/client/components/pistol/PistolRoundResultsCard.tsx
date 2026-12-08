import { PistolStandings } from './PistolStandings';
import type {
  PistolCompetitionHudSnapshot,
  PistolTargetStatus,
  PistolZone,
} from '../../pistol/types';

type PistolRoundResultsCardProps = {
  hud: PistolCompetitionHudSnapshot;
  onNextRound: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onReturnToHub: () => void;
};

const ZONE_LABEL: Record<PistolZone, string> = {
  inner: 'Centre',
  outer: 'Ring',
  miss: 'Miss',
};

const chipLabel = (
  status: PistolTargetStatus,
  zone: PistolZone | null
): string => {
  if (zone) {
    return ZONE_LABEL[zone];
  }
  return status === 'expired' ? 'Time' : '-';
};

const chipClass = (
  zone: PistolZone | null,
  status: PistolTargetStatus
): string => {
  if (zone === 'inner') {
    return 'border-emerald-400 bg-emerald-500/25 text-emerald-100';
  }
  if (zone === 'outer') {
    return 'border-lime-400 bg-lime-400/20 text-lime-100';
  }
  if (zone === 'miss') {
    return 'border-red-500 bg-red-500/20 text-red-200';
  }
  return status === 'expired'
    ? 'border-slate-600 bg-slate-700/40 text-slate-400'
    : 'border-white/15 text-slate-500';
};

/** Between-round scoreboard. Auto-advances; the countdown freezes while paused. */
export const PistolRoundResultsCard = ({
  hud,
  onNextRound,
  onTogglePause,
  onRestart,
  onReturnToHub,
}: PistolRoundResultsCardProps) => {
  const latest = hud.completedRounds[hud.completedRounds.length - 1] ?? null;
  if (!latest) {
    return null;
  }
  const nextRoundNumber = hud.roundNumber + 1;

  return (
    // Docked away from the athlete (left on landscape, top on portrait) so the
    // reaction and equipment handling stay visible; no full-screen backdrop.
    <div className="pointer-events-none absolute inset-0 z-30 flex items-end justify-center p-2 [@media(orientation:landscape)]:items-center [@media(orientation:landscape)]:justify-end sm:p-4">
      <div className="animate-broadcast-in pointer-events-auto max-h-full w-full max-w-sm overflow-y-auto border border-white/15 bg-[#10151e]/90 p-4 backdrop-blur-sm [@media(orientation:landscape)]:w-[min(380px,46vw)]">
        <div className="mb-3 h-1 w-full bg-gradient-to-r from-[#d4a72c] via-orange-500 to-[#d4a72c]" />
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-orange-400">
          Round {latest.roundNumber} of {hud.totalRounds} complete
          {latest.endReason === 'time-expired' ? ' • time expired' : ''}
        </p>
        <p className="mt-1 text-xs font-bold uppercase tracking-wider text-slate-400">
          25m Rapid-Fire Pistol
        </p>

        <div className="mt-3 flex items-end justify-between border-y border-white/10 py-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
              Round score
            </p>
            <p className="font-mono text-4xl font-black tabular-nums leading-none text-[#d4a72c]">
              {latest.totalScore}
              <span className="text-base text-slate-500">
                {' '}
                /{latest.maxScore}
              </span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
              Total
            </p>
            <p className="font-mono text-4xl font-black tabular-nums leading-none text-white">
              {hud.cumulativeScore}
              <span className="text-base text-slate-500">
                {' '}
                /{hud.maxCumulativeScore}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
          {latest.targets.map((target) => (
            <div
              key={target.index}
              className={`border py-1.5 ${chipClass(target.zone, target.status)}`}
            >
              <p className="text-[9px] font-black uppercase tracking-wider">
                {chipLabel(target.status, target.zone)}
              </p>
              <p className="font-mono text-sm font-black tabular-nums">
                {target.points}
              </p>
            </div>
          ))}
        </div>

        <PistolStandings
          standings={hud.standings}
          totalRounds={hud.totalRounds}
        />
        <p className="mt-2 text-[10px] text-slate-500">
          Each shot scores 0–10 by ring (no shot = 0).
        </p>

        <div className="mt-3 border-t border-white/10 pt-3">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
            <span className="text-[#d4a72c]">
              Next: Round {nextRoundNumber} • {hud.nextRoundDurationSec}s clock
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {hud.paused
                ? 'Paused'
                : `Starts in ${(hud.transitionRemainingMs / 1000).toFixed(1)}s`}
            </span>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden bg-white/10">
            <div
              className="h-full origin-left bg-[#d4a72c]"
              style={{ transform: `scaleX(${hud.transitionFraction})` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onNextRound}
          className="mt-3 w-full cursor-pointer bg-orange-500 px-4 py-3 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
        >
          Start Round {nextRoundNumber}
        </button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onTogglePause}
            className="cursor-pointer border border-white/20 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:border-orange-400"
          >
            {hud.paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="cursor-pointer border border-white/20 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:border-orange-400"
          >
            Restart
          </button>
        </div>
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
};
