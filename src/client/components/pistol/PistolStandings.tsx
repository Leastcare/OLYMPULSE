import type { PistolStanding } from '../../pistol/types';

type PistolStandingsProps = {
  standings: readonly PistolStanding[];
  /** Show the per-round score columns (final results). */
  showRounds?: boolean;
  totalRounds: number;
};

const MEDAL: Record<number, string> = {
  1: 'bg-[#d4a72c] text-slate-950',
  2: 'bg-slate-300 text-slate-950',
  3: 'bg-[#b87333] text-slate-950',
};

/** Competition standings from actual accumulated scores (rank, name, rounds, total). */
export const PistolStandings = ({
  standings,
  showRounds = false,
  totalRounds,
}: PistolStandingsProps) => (
  <table className="mt-3 w-full text-left text-[11px] font-semibold text-slate-300">
    <thead>
      <tr className="border-b border-white/10 text-[9px] uppercase tracking-wider text-slate-500">
        <th className="py-1">Pos</th>
        <th className="py-1">Athlete</th>
        {showRounds &&
          Array.from({ length: totalRounds }, (_, i) => (
            <th key={i} className="hidden py-1 text-right sm:table-cell">
              R{i + 1}
            </th>
          ))}
        <th className="py-1 text-right">Total</th>
      </tr>
    </thead>
    <tbody>
      {standings.map((s) => (
        <tr
          key={s.competitorId}
          className={`border-b border-white/5 ${
            s.isPlayer ? 'bg-orange-500/15 text-white' : ''
          }`}
        >
          <td className="py-1">
            <span
              className={`inline-flex h-4 min-w-4 items-center justify-center px-1 font-mono text-[10px] font-black ${
                MEDAL[s.rank] ?? 'text-slate-400'
              }`}
            >
              {s.rank}
            </span>
          </td>
          <td className="py-1 font-black tracking-wide">
            {s.name}
            {s.isPlayer && (
              <span className="ml-1 text-[9px] text-orange-400">YOU</span>
            )}
          </td>
          {showRounds &&
            Array.from({ length: totalRounds }, (_, i) => (
              <td
                key={i}
                className="hidden py-1 text-right font-mono tabular-nums text-slate-400 sm:table-cell"
              >
                {s.roundScores[i] ?? '-'}
              </td>
            ))}
          <td className="py-1 text-right font-mono font-black tabular-nums">
            {s.totalScore}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
