import type { ReactNode } from 'react';
import type { ConditionSnapshot } from '../../boxing/BoxingSceneController';
import type { MatchResult } from '../../boxing/boxingMatch';
import type { RoundCard, RoundStats } from '../../boxing/boxingScoring';
import { JUDGES } from '../../boxing/boxingScoring';
import { MEDAL_LABEL } from '../../boxing/boxingTournament';
import type { BoxingTournament, Medal, TournamentMatch } from '../../boxing/boxingTournament';
import { character } from '../../boxing/boxingRoster';
import { formatClock, methodText, totalsOf } from '../../boxing/boxingFormat';
import type { LeaderboardSaveState } from '../../hooks/useLeaderboardSubmit';
import { LeaderboardSaveBadge } from '../LeaderboardSaveBadge';
import { OlympulseLogo } from '../OlympulseLogo';

/** Plain snapshot of the match polled by the view (5 Hz). */
export type MatchView = {
  state: string;
  round: number;
  rounds: number;
  clock: number;
  stateLeft: number;
  roundSeconds: number;
  fightSeconds: number;
  cards: RoundCard[][];
  stats: { red: RoundStats[]; blue: RoundStats[] };
  result: MatchResult | null;
};

export const btn = 'cursor-pointer border px-4 py-2 text-[11px] font-black uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-40';
export const goldBtn = `${btn} border-[#d4a72c] bg-[#d4a72c] text-slate-950 hover:brightness-110`;
export const ghostBtn = `${btn} border-white/25 bg-[#0b0f17]/90 text-slate-200 hover:border-white/60`;

const Panel = ({ children, label, wide = false }: { children: ReactNode; label: string; wide?: boolean }) => (
  <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#05070b]/70 p-2 sm:p-3" data-panel={label}>
    <div className={`max-h-full w-full overflow-y-auto border border-white/15 bg-[#0b0f17]/95 p-3 text-slate-200 shadow-2xl sm:p-4 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>{children}</div>
  </div>
);

const sum = (cards: RoundCard[]): [number, number] => cards.reduce<[number, number]>((a, c) => [a[0] + c.red, a[1] + c.blue], [0, 0]);

const Scorecards = ({ cards, redName, blueName }: { cards: RoundCard[][]; redName: string; blueName: string }) => (
  <table className="w-full text-[10px]" data-scorecards="">
    <thead>
      <tr className="text-slate-400">
        <th className="text-left font-bold">Judge</th>
        {(cards[0] ?? []).map((_, i) => (
          <th key={i} className="font-bold">R{i + 1}</th>
        ))}
        <th className="font-bold">Total</th>
      </tr>
    </thead>
    <tbody>
      {cards.map((rounds, j) => {
        const [r, b] = sum(rounds);
        return (
          <tr key={j} data-judge={j}>
            <td className="font-bold">{JUDGES[j]?.name}</td>
            {rounds.map((c, i) => (
              <td key={i} className="text-center tabular-nums">
                <span className="text-red-300">{c.red}</span>-<span className="text-blue-300">{c.blue}</span>
              </td>
            ))}
            <td className="text-center font-black tabular-nums">
              <span className="text-red-300">{r}</span>-<span className="text-blue-300">{b}</span>
            </td>
          </tr>
        );
      })}
    </tbody>
    <tfoot>
      <tr>
        <td colSpan={99} className="pt-1 text-[9px] text-slate-500">
          Red {redName} · Blue {blueName}. 10-point-must, arcade adaptation (not official Olympic rules).
        </td>
      </tr>
    </tfoot>
  </table>
);

const Condition = ({ name, c, color }: { name: string; c: ConditionSnapshot | null; color: string }) => (
  <div className="min-w-0 flex-1">
    <p className={`truncate text-[11px] font-black uppercase ${color}`}>{name}</p>
    <div className="mt-0.5 h-1.5 w-full bg-white/10">
      <div className={`h-full ${color === 'text-red-400' ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${c?.health ?? 0}%` }} />
    </div>
    <div className="mt-0.5 h-1 w-full bg-white/10">
      <div className="h-full bg-amber-300/80" style={{ width: `${c?.stamina ?? 0}%` }} />
    </div>
    <p className="text-[9px] text-slate-400">
      Health {Math.round(c?.health ?? 0)} · Stamina {Math.round(c?.stamina ?? 0)} · KD {c?.knockdowns ?? 0} ·{' '}
      {(c?.stamina ?? 100) < 15 ? 'Exhausted' : (c?.stamina ?? 100) < 35 ? 'Tired' : (c?.health ?? 100) < 35 ? 'Hurt' : 'Good'}
    </p>
  </div>
);

const ROUND_NAME: Record<string, string> = { QF: 'Quarter-final', SF: 'Semi-final', F: 'Final' };

const nameOf = (t: BoxingTournament, id: string | null) => {
  const e = t.entrant(id);
  return e ? `${e.name}${e.isPlayer ? ' (You)' : ''}` : 'TBD';
};

const MatchRow = ({ t, m, next }: { t: BoxingTournament; m: TournamentMatch; next: boolean }) => (
  <div data-match={m.id} data-winner={m.winner ?? ''} className={`border px-2 py-1 text-[10px] ${next ? 'border-[#d4a72c] bg-[#d4a72c]/10' : 'border-white/10'}`}>
    <p className="text-[8px] font-black uppercase tracking-wider text-slate-500">{ROUND_NAME[m.round]} · {m.id}</p>
    {[m.a, m.b].map((id, i) => (
      <p key={i} className={`flex justify-between gap-2 ${m.winner && m.winner === id ? 'font-black text-white' : m.winner ? 'text-slate-500 line-through decoration-white/30' : ''}`}>
        <span className="truncate">{nameOf(t, id)}</span>
        {id && t.entrant(id) && <span className="hidden shrink-0 text-[8px] uppercase text-slate-500 sm:inline">{character(t.entrant(id)?.characterId ?? 'liam').archetype}</span>}
      </p>
    ))}
    {m.winner && <p className="text-[8px] text-slate-400">{m.method}{m.simulated ? ' · simulated' : ''}</p>}
  </div>
);

export const Bracket = ({ t, onFight, onNewTournament, onMenu, onLeaderboard, extra }: { t: BoxingTournament; onFight: () => void; onNewTournament: () => void; onMenu: () => void; onLeaderboard?: (() => void) | undefined; extra?: ReactNode }) => {
  const next = t.playerMatch();
  const medal = t.medal(t.playerId);
  const col = (r: string) => t.matches.filter((m) => m.round === r);
  return (
    <Panel label="bracket" wide>
      <div className="flex items-center gap-2">
        <OlympulseLogo variant="emblem" className="h-6 w-6" />
        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]">OLYMPULSE Boxing Championship · bracket</p>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {['QF', 'SF', 'F'].map((r) => (
          <div key={r} className="flex flex-col justify-around gap-1.5">
            {col(r).map((m) => (
              <MatchRow key={m.id} t={t} m={m} next={m === next} />
            ))}
          </div>
        ))}
      </div>
      {next ? (
        <button type="button" data-control="fight" className={`${goldBtn} mt-3 w-full`} onClick={onFight}>
          Fight the {ROUND_NAME[next.round]} vs {nameOf(t, next.a === t.playerId ? next.b : next.a)}
        </button>
      ) : (
        <div className="mt-3 text-center" data-tournament-over="">
          <p className="text-sm font-black uppercase" data-medal={medal ?? 'none'}>
            {medal ? `${MEDAL_LABEL[medal]} medal` : 'Eliminated in the quarter-final'}
          </p>
          {t.finished && <p className="text-[10px] text-slate-400">Champion: {nameOf(t, t.match('F')?.winner ?? null)}</p>}
          <button type="button" data-control="new-tournament" className={`${goldBtn} mt-2`} onClick={onNewTournament}>
            New tournament
          </button>
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          {extra}
          <p className="text-[9px] text-slate-500">AI-vs-AI bouts are simulated. Progress lasts for this session only.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onLeaderboard && (
            <button type="button" data-control="boxing-leaderboard" className="cursor-pointer border border-[#d4a72c]/55 bg-[#151c28] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-[#e5b842] hover:border-[#d4a72c]" onClick={onLeaderboard}>
              Records
            </button>
          )}
          <button type="button" data-control="bracket-menu" className={ghostBtn} onClick={onMenu}>
            Boxing menu
          </button>
        </div>
      </div>
    </Panel>
  );
};

export const BetweenRounds = ({ m, red, blue, redName, blueName, onContinue }: {
  m: MatchView; red: ConditionSnapshot | null; blue: ConditionSnapshot | null; redName: string; blueName: string; onContinue: () => void;
}) => (
  <Panel label="between-rounds">
    <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]">
      Corner break · end of round {m.round} · {m.rounds - m.round} round{m.rounds - m.round === 1 ? '' : 's'} left
    </p>
    <div className="mt-2 flex gap-3">
      <Condition name={redName} c={red} color="text-red-400" />
      <Condition name={blueName} c={blue} color="text-blue-400" />
    </div>
    <div className="mt-2">
      <Scorecards cards={m.cards} redName={redName} blueName={blueName} />
    </div>
    <button type="button" data-control="continue" className={`${goldBtn} mt-3 w-full`} onClick={onContinue}>
      Next round ({Math.ceil(Math.max(0, m.stateLeft))}s)
    </button>
  </Panel>
);

const StatRow = ({ label, a, b }: { label: string; a: string | number; b: string | number }) => (
  <tr>
    <td className="text-right tabular-nums text-red-300">{a}</td>
    <td className="px-2 text-center text-[9px] uppercase tracking-wide text-slate-400">{label}</td>
    <td className="tabular-nums text-blue-300">{b}</td>
  </tr>
);

export const ResultScreen = ({ m, red, blue, redName, blueName, stage, progression, medal, canRematch, saveState, onRetrySave, onOpenLeaderboard, onRematch, onContinue, onMenu }: {
  m: MatchView; red: ConditionSnapshot | null; blue: ConditionSnapshot | null; redName: string; blueName: string;
  /** Tournament stage label ('' for exhibition). */
  stage: string;
  /** e.g. 'Advances to the final', 'Eliminated', or a countback note. */
  progression: string;
  medal: Medal | null;
  canRematch: boolean;
  saveState?: LeaderboardSaveState | undefined;
  onRetrySave?: (() => void) | undefined;
  onOpenLeaderboard?: (() => void) | undefined;
  onRematch: () => void;
  onContinue: (() => void) | null;
  onMenu: () => void;
}) => {
  const r = m.result;
  if (!r) return null;
  const won = r.winner === 'red';
  const rt = totalsOf(m.stats.red);
  const bt = totalsOf(m.stats.blue);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <Panel label="result" wide>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <OlympulseLogo variant="emblem" className="mt-0.5 h-8 w-8" />
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]">{stage || 'Exhibition bout'} · {m.cards[0]?.length ?? 0} round(s) · {formatClock(m.fightSeconds)} fought</p>
            <p className={`text-2xl font-black uppercase leading-tight ${r.winner ? (won ? 'text-emerald-300' : 'text-red-300') : 'text-white'}`} data-result={r.winner ? (won ? 'victory' : 'defeat') : 'draw'}>
              {r.winner ? (won ? 'Victory' : 'Defeat') : 'Draw'}
            </p>
            <p className="text-xs font-bold" data-method={r.method}>
              {r.winner ? `${r.winner === 'red' ? redName : blueName} defeats ${r.winner === 'red' ? blueName : redName}` : 'No winner on the cards'} · {methodText(r)}
            </p>
          </div>
        </div>
        <div className="text-right">
          {progression && <p className="text-[11px] font-black uppercase text-white" data-progression="">{progression}</p>}
          {medal && <p className="text-[11px] font-black uppercase text-[#d4a72c]" data-result-medal={medal}>{MEDAL_LABEL[medal]} medal</p>}
        </div>
      </div>
      <div className="mt-2 grid gap-3 landscape:grid-cols-2">
        <div>
          <div className="flex gap-3">
            <Condition name={redName} c={red} color="text-red-400" />
            <Condition name={blueName} c={blue} color="text-blue-400" />
          </div>
          <table className="mx-auto mt-2 text-[10px]" data-stats="">
            <tbody>
              <StatRow label="Punches thrown" a={rt.thrown} b={bt.thrown} />
              <StatRow label="Landed" a={rt.landed} b={bt.landed} />
              <StatRow label="Accuracy" a={pct(rt.accuracy)} b={pct(bt.accuracy)} />
              <StatRow label="Clean (full contact)" a={rt.solid} b={bt.solid} />
              <StatRow label="Head / body" a={`${rt.head} / ${rt.body}`} b={`${bt.head} / ${bt.body}`} />
              <StatRow label="Blocked by opponent" a={rt.blocked} b={bt.blocked} />
              <StatRow label="Missed" a={rt.missed} b={bt.missed} />
              <StatRow label="Knockdowns scored" a={rt.kd} b={bt.kd} />
              <StatRow label="Damage taken" a={Math.round(rt.dmgTaken)} b={Math.round(bt.dmgTaken)} />
              <StatRow label="Stamina used" a={Math.round(rt.stamina)} b={Math.round(bt.stamina)} />
            </tbody>
          </table>
        </div>
        <div>
          <Scorecards cards={m.cards} redName={redName} blueName={blueName} />
        </div>
      </div>
      {saveState && (
        <LeaderboardSaveBadge
          sport="boxing"
          state={saveState}
          onRetry={onRetrySave}
          onOpenLeaderboard={onOpenLeaderboard}
        />
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {onContinue && (
          <button type="button" data-control="next-match" className={goldBtn} onClick={onContinue}>
            Continue tournament
          </button>
        )}
        <button type="button" data-control="rematch" className={ghostBtn} disabled={!canRematch} onClick={onRematch} title={canRematch ? 'Fight the same bout again' : 'Tournament bouts cannot be replayed'}>
          Rematch
        </button>
        {onOpenLeaderboard && (
          <button type="button" data-control="boxing-leaderboard" className="cursor-pointer border border-[#d4a72c]/55 bg-[#151c28] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-[#e5b842] hover:border-[#d4a72c]" onClick={onOpenLeaderboard}>
            Records
          </button>
        )}
        <button type="button" data-control="to-menu" className={ghostBtn} onClick={onMenu}>
          Boxing hub
        </button>
      </div>
    </Panel>
  );
};

export const TournamentSummary = ({ t, onNew, onMenu, onLeaderboard }: { t: BoxingTournament; onNew: () => void; onMenu: () => void; onLeaderboard?: (() => void) | undefined }) => {
  const champion = t.entrant(t.match('F')?.winner ?? null);
  const medalists = t.entrants
    .map((e) => ({ e, m: t.medal(e.id) }))
    .filter((x): x is { e: (typeof t.entrants)[number]; m: Medal } => x.m !== null)
    .sort((a, b) => ['gold', 'silver', 'bronze'].indexOf(a.m) - ['gold', 'silver', 'bronze'].indexOf(b.m));
  return (
    <Panel label="tournament-summary">
      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]">Final standings</p>
      <p className="mt-1 text-xl font-black uppercase" data-champion={champion?.id ?? ''}>Champion: {champion?.name ?? '—'}</p>
      <div className="mt-2 grid gap-1 text-[11px]">
        {medalists.map(({ e, m }) => (
          <p key={e.id} className="flex justify-between border border-white/10 px-2 py-1" data-final-medal={m}>
            <span className={e.isPlayer ? 'font-black text-white' : ''}>{e.name}{e.isPlayer ? ' (You)' : ''}</span>
            <span className={m === 'gold' ? 'text-[#d4a72c]' : m === 'silver' ? 'text-slate-200' : 'text-orange-300'}>{MEDAL_LABEL[m]}</span>
          </p>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-control="new-tournament" className={goldBtn} onClick={onNew}>
          New tournament
        </button>
        {onLeaderboard && (
          <button type="button" data-control="boxing-leaderboard" className="cursor-pointer border border-[#d4a72c]/55 bg-[#151c28] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-[#e5b842] hover:border-[#d4a72c]" onClick={onLeaderboard}>
            Records
          </button>
        )}
        <button type="button" data-control="to-menu" className={ghostBtn} onClick={onMenu}>
          Boxing hub
        </button>
      </div>
    </Panel>
  );
};
