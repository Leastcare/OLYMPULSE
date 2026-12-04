import { CPU_ROSTER, HUMAN_DEFAULT_LANE, HUMAN_PLAYER_IDENTITY } from '../config/athletes';
import { getDifficultyList } from '../config/difficulty';
import type { DifficultyId } from '../types/sprint';

type DifficultySelectCardProps = {
  selectedDifficultyId: DifficultyId;
  onSelectDifficulty: (id: DifficultyId) => void;
  onStartRace: () => void;
};

const TIER_STYLES: Record<
  DifficultyId,
  { active: string; badge: string; accent: string }
> = {
  beginner: {
    active: 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_18px_rgba(16,185,129,0.25)]',
    badge: 'bg-emerald-500/20 text-emerald-300',
    accent: 'text-emerald-300',
  },
  intermediate: {
    active: 'border-orange-400 bg-orange-500/15 shadow-[0_0_18px_rgba(249,115,22,0.25)]',
    badge: 'bg-orange-500/20 text-orange-300',
    accent: 'text-orange-300',
  },
  advanced: {
    active: 'border-rose-400 bg-rose-500/15 shadow-[0_0_18px_rgba(244,63,94,0.25)]',
    badge: 'bg-rose-500/20 text-rose-300',
    accent: 'text-rose-300',
  },
};

export const DifficultySelectCard = ({
  selectedDifficultyId,
  onSelectDifficulty,
  onStartRace,
}: DifficultySelectCardProps) => {
  const difficulties = getDifficultyList();

  const lineup = [
    {
      lane: HUMAN_DEFAULT_LANE,
      identity: HUMAN_PLAYER_IDENTITY,
      role: 'Player',
    },
    ...CPU_ROSTER.map((cpu) => ({
      lane: cpu.preferredLane,
      identity: cpu.identity,
      role: cpu.archetypeLabel,
    })),
  ].sort((a, b) => a.lane - b.lane);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-3.5 shadow-xl sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-white sm:text-base">
            Select Race Difficulty
          </h2>
          <p className="text-[11px] text-slate-400">
            React at GO! • Hold/release stamina in Drive • Time your 75m Burst
          </p>
        </div>
      </div>

      {/* 3 Difficulty Cards */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {difficulties.map((diff) => {
          const isSelected = diff.id === selectedDifficultyId;
          const style = TIER_STYLES[diff.id];
          return (
            <button
              key={diff.id}
              type="button"
              onClick={() => onSelectDifficulty(diff.id)}
              className={`cursor-pointer rounded-xl border-2 p-2.5 text-left transition ${
                isSelected
                  ? style.active
                  : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${style.badge}`}
                >
                  {diff.subtitle}
                </span>
                {isSelected && (
                  <span className={`text-[10px] font-extrabold ${style.accent}`}>
                    SELECTED
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-sm font-extrabold leading-tight text-white">
                {diff.displayName}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">
                {diff.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* 4-Lane Heat Lineup Preview */}
      <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          4-Lane Heat Lineup
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {lineup.map((entry) => (
            <div
              key={entry.identity.id}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${
                entry.identity.controller === 'human'
                  ? 'border-orange-400/50 bg-orange-500/10'
                  : 'border-slate-800 bg-slate-900/80'
              }`}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[10px] font-black"
                style={{
                  backgroundColor: entry.identity.jersey.primary,
                  borderColor: entry.identity.jersey.secondary,
                  color: '#0f172a',
                }}
              >
                L{entry.lane}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold text-white">
                  {entry.identity.displayName}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {entry.identity.team.code} • {entry.role}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex justify-center">
        <button
          type="button"
          onClick={onStartRace}
          className="w-full cursor-pointer rounded-xl bg-orange-500 px-6 py-3 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg transition hover:bg-orange-400 sm:w-auto"
        >
          Take Your Marks
        </button>
      </div>
    </section>
  );
};
