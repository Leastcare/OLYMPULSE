import { useEffect, useState } from 'react';
import {
  formatDifficultyForSport,
  getDailyChallengeSpecForSport,
  getSportCopy,
  LEADERBOARD_DIFFICULTIES,
  LEADERBOARD_SPORTS,
} from '../../shared/leaderboard';
import type {
  LeaderboardBoardResponse,
  LeaderboardDifficulty,
  LeaderboardEntry,
  LeaderboardPeriod,
  LeaderboardSportId,
  PersonalRecordSlot,
  PersonalRecordsSummary,
} from '../../shared/leaderboard';
import {
  fetchLeaderboard,
  fetchPersonalRecords,
} from '../services/leaderboardClient';
import { OlympulseLogo } from './OlympulseLogo';

type ChampionshipLeaderboardPanelProps = {
  initialSport?: LeaderboardSportId;
  initialDifficulty?: LeaderboardDifficulty;
  initialView?: 'standings' | 'records';
  backLabel?: string;
  onPlaySport: (sport: LeaderboardSportId) => void;
  onClose: () => void;
};

const PERIOD_TABS: readonly { id: LeaderboardPeriod; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'all-time', label: 'All-Time' },
];

const MEDAL_STYLES: Record<
  number,
  { badge: string; border: string; title: string }
> = {
  1: {
    badge: 'bg-[#d4a72c] text-slate-950',
    border: 'border-[#d4a72c]/70 bg-[#1e1a0d]',
    title: 'GOLD',
  },
  2: {
    badge: 'bg-slate-300 text-slate-950',
    border: 'border-slate-400/55 bg-[#161c26]',
    title: 'SILVER',
  },
  3: {
    badge: 'bg-orange-400 text-slate-950',
    border: 'border-orange-500/60 bg-[#1f1610]',
    title: 'BRONZE',
  },
};

const PodiumSlot = ({
  entry,
  rank,
  tall = false,
}: {
  entry: LeaderboardEntry | undefined;
  rank: 1 | 2 | 3;
  tall?: boolean;
}) => {
  const style = MEDAL_STYLES[rank] ?? {
    badge: 'bg-slate-600 text-white',
    border: 'border-white/10 bg-[#10151e]',
    title: `#${rank}`,
  };
  return (
    <div
      className={`flex flex-col justify-between border p-2.5 text-center ${style.border} ${
        tall ? 'min-h-[118px] sm:min-h-[128px]' : 'min-h-[100px]'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className={`px-1.5 py-0.5 font-mono text-[9px] font-black ${style.badge}`}
        >
          #{rank} {style.title}
        </span>
        {entry?.improvementLabel && (
          <span className="text-[9px] font-black text-emerald-300">
            {entry.improvementLabel}
          </span>
        )}
      </div>

      {entry ? (
        <div className="my-1.5">
          <p className="truncate text-xs font-black text-white">
            u/{entry.username}
          </p>
          <p className="mt-0.5 font-mono text-base font-black text-[#f5c518] tabular-nums">
            {entry.primaryLabel}
          </p>
          <p className="mt-0.5 truncate text-[9px] text-slate-400">
            {entry.secondaryLabel}
          </p>
        </div>
      ) : (
        <div className="my-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Vacant Podium
          </p>
          <p className="mt-0.5 text-[9px] text-slate-600">Set an official mark</p>
        </div>
      )}

      <div className="border-t border-white/10 pt-1 text-[9px] font-bold text-slate-400">
        {entry ? entry.personalBestLabel : '--'}
      </div>
    </div>
  );
};

export const ChampionshipLeaderboardPanel = ({
  initialSport = 'sprint-100m',
  initialDifficulty = 'medium',
  initialView = 'standings',
  backLabel = '← Back to Events',
  onPlaySport,
  onClose,
}: ChampionshipLeaderboardPanelProps) => {
  const [viewMode, setViewMode] = useState<'standings' | 'records'>(
    initialView
  );
  const [sport, setSport] = useState<LeaderboardSportId>(initialSport);
  const [difficulty, setDifficulty] =
    useState<LeaderboardDifficulty>(initialDifficulty);
  const [period, setPeriod] = useState<LeaderboardPeriod>('daily');
  const [loadedState, setLoadedState] = useState<{
    key: string;
    board: LeaderboardBoardResponse | null;
    unavailableMsg: string | null;
  } | null>(null);
  const [recordsState, setRecordsState] = useState<{
    loaded: boolean;
    summary: PersonalRecordsSummary | null;
    unavailableMsg: string | null;
  }>({ loaded: false, summary: null, unavailableMsg: null });

  const activeKey = `${sport}:${difficulty}:${period}`;
  const loading = viewMode === 'standings' && loadedState?.key !== activeKey;
  const board = loadedState?.key === activeKey ? loadedState.board : null;
  const unavailableMsg =
    loadedState?.key === activeKey ? loadedState.unavailableMsg : null;

  const dailyChallenge =
    board?.dailyChallenge ?? getDailyChallengeSpecForSport(sport);
  const sportCopy = getSportCopy(sport);

  useEffect(() => {
    if (viewMode !== 'standings') return;
    let active = true;
    void fetchLeaderboard(sport, difficulty, period).then((result) => {
      if (!active) return;
      if (result.kind === 'ok') {
        setLoadedState({
          key: `${sport}:${difficulty}:${period}`,
          board: result.data,
          unavailableMsg: null,
        });
      } else {
        setLoadedState({
          key: `${sport}:${difficulty}:${period}`,
          board: null,
          unavailableMsg: result.message,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [viewMode, sport, difficulty, period]);

  useEffect(() => {
    if (viewMode !== 'records') return;
    let active = true;
    void fetchPersonalRecords().then((result) => {
      if (!active) return;
      if (result.kind === 'ok') {
        setRecordsState({
          loaded: true,
          summary: result.data,
          unavailableMsg: null,
        });
      } else {
        setRecordsState({
          loaded: true,
          summary: null,
          unavailableMsg: result.message,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [viewMode]);

  const entries = board?.entries ?? [];
  const top1 = entries[0];
  const top2 = entries[1];
  const top3 = entries[2];
  const top10 = entries.slice(0, 10);

  const recordsBySport = (id: LeaderboardSportId): PersonalRecordSlot[] =>
    (recordsState.summary?.records ?? []).filter((r) => r.sport === id);

  return (
    <div
      data-panel="championship-leaderboard"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/92 p-3 backdrop-blur-xs sm:p-6"
    >
      <div className="animate-broadcast-in flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden border border-white/15 bg-[#0e131d] shadow-2xl">
        <div
          className="h-1 w-full shrink-0"
          style={{ backgroundColor: sportCopy?.accentColor ?? '#f97316' }}
        />

        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <OlympulseLogo variant="full" className="h-10 w-auto sm:h-11" />
            <div className="border-l border-white/15 pl-3">
              <p className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
                Official Standings &amp; Personal Bests
              </p>
              <h2 className="text-base font-black uppercase tracking-wide text-white sm:text-lg">
                {viewMode === 'records'
                  ? 'My Personal Records'
                  : 'Championship Leaderboards'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-tab="standings"
              onClick={() => setViewMode('standings')}
              className={`cursor-pointer border px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider transition ${
                viewMode === 'standings'
                  ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950'
                  : 'border-white/20 bg-[#151c29] text-slate-300 hover:border-white/40'
              }`}
            >
              Standings
            </button>
            <button
              type="button"
              data-tab="my-records"
              onClick={() => setViewMode('records')}
              className={`cursor-pointer border px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider transition ${
                viewMode === 'records'
                  ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950'
                  : 'border-white/20 bg-[#151c29] text-slate-300 hover:border-white/40'
              }`}
            >
              My Records
            </button>
            <button
              type="button"
              data-control="leaderboard-back"
              onClick={onClose}
              className="cursor-pointer border border-white/20 bg-[#151c29] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-200 transition hover:border-orange-400 hover:text-white sm:text-xs"
            >
              {backLabel}
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4">
          {viewMode === 'records' ? (
            <div data-view="my-records" className="space-y-3">
              {!recordsState.loaded ? (
                <div className="py-10 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                  Loading Personal Records...
                </div>
              ) : recordsState.unavailableMsg ? (
                <div className="border border-amber-400/35 bg-amber-950/25 p-5 text-center">
                  <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                    Personal Records Offline in Local Static Preview
                  </p>
                  <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-300">
                    {recordsState.unavailableMsg} Your Personal Bests are stored
                    in Reddit Devvit Redis under your Reddit account.
                  </p>
                </div>
              ) : !recordsState.summary?.authenticated ? (
                <div className="border border-white/15 bg-[#10151e] p-5 text-center">
                  <p className="text-xs font-black uppercase tracking-wider text-white">
                    Sign In With Reddit to Track Personal Bests
                  </p>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Official Personal Bests are tied permanently to your Reddit
                    account across every difficulty and visit.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border border-[#d4a72c]/45 bg-[#171612] px-3.5 py-2.5">
                    <div>
                      <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#d4a72c]">
                        Athlete Profile
                      </span>
                      <p className="text-sm font-black text-white">
                        u/{recordsState.summary.username}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      {recordsState.summary.records.length} Personal{' '}
                      {recordsState.summary.records.length === 1
                        ? 'Record'
                        : 'Records'}{' '}
                      Recorded
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {LEADERBOARD_SPORTS.map((s) => {
                      const slots = recordsBySport(s.id);
                      return (
                        <div
                          key={s.id}
                          className="flex flex-col justify-between border border-white/15 bg-[#0b0f17] p-3"
                        >
                          <div>
                            <div
                              className="mb-2 h-0.5 w-full"
                              style={{ backgroundColor: s.accentColor }}
                            />
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                                {s.label}
                              </h3>
                              <button
                                type="button"
                                onClick={() => onPlaySport(s.id)}
                                className="cursor-pointer bg-orange-500 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
                              >
                                {s.ctaLabel} →
                              </button>
                            </div>

                            {slots.length === 0 ? (
                              <p className="mt-3 text-[11px] text-slate-400">
                                {s.emptyPrompt}
                              </p>
                            ) : (
                              <div className="mt-2.5 space-y-1.5">
                                {slots.map((slot) => (
                                  <div
                                    key={`${slot.sport}:${slot.difficulty}`}
                                    className="border border-white/10 bg-[#121824] px-2.5 py-2 text-xs"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[9px] font-black uppercase tracking-wider text-[#d4a72c]">
                                        {slot.difficultyLabel}
                                      </span>
                                      <span className="font-mono text-sm font-black text-[#f5c518]">
                                        {slot.primaryLabel}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-[10px] text-slate-300">
                                      {slot.secondaryLabel}
                                    </p>
                                    <div className="mt-1 flex items-center justify-between text-[9px] text-slate-500">
                                      <span>
                                        {slot.sport === 'boxing'
                                          ? `${slot.wins}W / ${slot.bouts ?? slot.attempts} Bouts (${slot.winPct ?? 0}%)`
                                          : slot.sport === 'pistol-25m'
                                            ? `${slot.attempts} Completed Series`
                                            : `${slot.attempts} Runs • ${slot.wins} Wins`}
                                      </span>
                                      <span>
                                        {slot.achievedAtIso.slice(0, 10)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Context-Matched Event Banner (always reflects currently selected sport) */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#d4a72c]/45 bg-[#171612] px-3.5 py-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="bg-[#d4a72c] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950">
                      {dailyChallenge.sportLabel} •{' '}
                      {formatDifficultyForSport(sport, difficulty)}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-orange-300">
                      {dailyChallenge.utcDateKey} UTC
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-extrabold text-white">
                    {dailyChallenge.title} —{' '}
                    <span className="font-normal text-slate-300">
                      {dailyChallenge.goalSummary}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  data-control="leaderboard-play-sport"
                  onClick={() => onPlaySport(sport)}
                  className="cursor-pointer bg-orange-500 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400"
                >
                  {sportCopy?.ctaLabel ?? 'Play Event'} →
                </button>
              </div>

              {/* Sport Selector Tabs */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {LEADERBOARD_SPORTS.map((s) => {
                  const active = s.id === sport;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      data-sport-tab={s.id}
                      onClick={() => setSport(s.id)}
                      className={`cursor-pointer border px-2.5 py-2 text-left transition ${
                        active
                          ? 'border-white/50 bg-[#1a2232] text-white'
                          : 'border-white/10 bg-[#0b0f17] text-slate-400 hover:border-white/25 hover:text-slate-200'
                      }`}
                    >
                      <div
                        className="mb-1 h-0.5 w-full"
                        style={{
                          backgroundColor: s.accentColor,
                          opacity: active ? 1 : 0.45,
                        }}
                      />
                      <span className="block truncate text-[10px] font-black uppercase tracking-wider">
                        {s.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Difficulty Tabs + Period Tabs */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex gap-1" data-filter="difficulty">
                    {LEADERBOARD_DIFFICULTIES.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        data-diff-tab={d.id}
                        onClick={() => setDifficulty(d.id)}
                        className={`cursor-pointer border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                          difficulty === d.id
                            ? 'border-orange-400 bg-orange-500 text-slate-950'
                            : 'border-white/15 bg-[#0b0f17] text-slate-300 hover:border-white/35'
                        }`}
                      >
                        {formatDifficultyForSport(sport, d.id)}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-1" data-filter="period">
                    {PERIOD_TABS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        data-period-tab={t.id}
                        onClick={() => setPeriod(t.id)}
                        className={`cursor-pointer border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                          period === t.id
                            ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950'
                            : 'border-white/15 bg-[#0b0f17] text-slate-300 hover:border-white/35'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                  {board
                    ? `${board.periodKey} • ${board.totalPlayers} Ranked • UTC`
                    : 'Daily resets 00:00 UTC • Weekly resets Mon 00:00 UTC'}
                </span>
              </div>

              {/* Board Body */}
              {loading ? (
                <div className="py-10 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                  Loading {sportCopy?.label} ({formatDifficultyForSport(sport, difficulty)}){' '}
                  {period} standings...
                </div>
              ) : unavailableMsg ? (
                <div className="mt-4 border border-amber-400/35 bg-amber-950/25 p-5 text-center">
                  <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                    Redis Leaderboard Offline in Local Static Preview
                  </p>
                  <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-300">
                    {unavailableMsg} Official scores and personal bests are validated
                    on the server and persisted in Reddit Devvit Redis without any
                    fabricated offline data.
                  </p>
                  <button
                    type="button"
                    data-control="empty-play-cta"
                    onClick={() => onPlaySport(sport)}
                    className="mt-4 cursor-pointer bg-orange-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
                  >
                    {sportCopy?.ctaLabel ?? 'Play Event'} →
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {/* Top-3 Podium */}
                  <div className="grid grid-cols-3 items-end gap-2">
                    <PodiumSlot entry={top2} rank={2} />
                    <PodiumSlot entry={top1} rank={1} tall />
                    <PodiumSlot entry={top3} rank={3} />
                  </div>

                  {/* Player Standing Highlight */}
                  {board?.playerEntry && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border border-orange-400/60 bg-[#1b1712] px-3 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="bg-orange-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950">
                          YOU #{board.playerEntry.rank}
                        </span>
                        <span className="font-bold text-white">
                          u/{board.playerEntry.username}
                        </span>
                        <span className="text-[11px] text-slate-300">
                          {board.playerEntry.secondaryLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-[10px] text-slate-300">
                          {board.playerEntry.personalBestLabel}
                        </span>
                        <span className="font-black text-[#f5c518]">
                          {board.playerEntry.primaryLabel}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Scrollable Top-10 Leaderboard (Positions 1–10) / Empty State */}
                  {entries.length === 0 ? (
                    <div
                      data-empty-state={sport}
                      className="border border-white/10 bg-[#0b0f17] p-5 text-center"
                    >
                      <p className="text-xs font-black uppercase tracking-wider text-slate-300">
                        No Official Records Yet ({formatDifficultyForSport(sport, difficulty)})
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {sportCopy?.emptyPrompt}
                      </p>
                      <button
                        type="button"
                        data-control="empty-play-cta"
                        onClick={() => onPlaySport(sport)}
                        className="mt-3 cursor-pointer bg-orange-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
                      >
                        {sportCopy?.ctaLabel ?? 'Play Event'} →
                      </button>
                    </div>
                  ) : (
                    <div className="border border-white/10 bg-[#0b0f17]">
                      <div className="flex items-center justify-between border-b border-white/10 bg-[#121824] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.18em] text-[#d4a72c]">
                        <span>
                          Top 10 Leaderboard • {formatDifficultyForSport(sport, difficulty)}
                        </span>
                        <span className="font-mono text-slate-400">
                          {top10.length} {top10.length === 1 ? 'Player' : 'Players'}
                        </span>
                      </div>
                      <div
                        data-list="leaderboard-top10"
                        className="max-h-[240px] divide-y divide-white/10 overflow-y-auto overflow-x-hidden sm:max-h-[268px]"
                      >
                        {top10.map((entry, idx) => {
                          const rankTone =
                            entry.rank === 1
                              ? 'text-[#f5c518]'
                              : entry.rank === 2
                                ? 'text-slate-200'
                                : entry.rank === 3
                                  ? 'text-orange-300'
                                  : 'text-slate-400';
                          return (
                            <div
                              key={`${entry.rank}-${entry.username}-${idx}`}
                              data-leaderboard-rank={entry.rank}
                              className={`flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
                                entry.isCurrentUser ? 'bg-[#19150d]' : ''
                              }`}
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <span
                                  className={`w-7 shrink-0 font-mono font-black tabular-nums ${rankTone}`}
                                >
                                  #{entry.rank}
                                </span>
                                <span className="min-w-0 truncate font-bold text-white">
                                  u/{entry.username}
                                </span>
                                <span className="hidden shrink-0 border border-white/10 bg-[#141b28] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-slate-300 sm:inline">
                                  {formatDifficultyForSport(sport, difficulty)}
                                </span>
                                <span className="min-w-0 truncate text-[10px] text-slate-400">
                                  {entry.secondaryLabel}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2 font-mono">
                                {entry.improvementLabel && (
                                  <span className="text-[10px] font-bold text-emerald-300">
                                    {entry.improvementLabel}
                                  </span>
                                )}
                                <span className="text-[10px] text-slate-400">
                                  {entry.personalBestLabel}
                                </span>
                                <span className="font-black text-[#f5c518] tabular-nums">
                                  {entry.primaryLabel}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
