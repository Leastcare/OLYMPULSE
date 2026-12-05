import { buildHeatRoster } from '../config/athletes';
import { getDifficultyList } from '../config/difficulty';
import type { AthleteId, DifficultyId } from '../types/sprint';

type DifficultySelectCardProps = {
  selectedAthleteId: AthleteId;
  selectedDifficultyId: DifficultyId;
  onSelectDifficulty: (id: DifficultyId) => void;
  onBackToAthleteSelect: () => void;
  onStartRace: () => void;
};

const TIER_STYLES: Record<
  DifficultyId,
  { active: string; badge: string; accent: string }
> = {
  beginner: {
    active: 'border-emerald-400 bg-[#142026]',
    badge: 'bg-emerald-500/20 text-emerald-300',
    accent: 'text-emerald-300',
  },
  intermediate: {
    active: 'border-orange-400 bg-[#1b1920]',
    badge: 'bg-orange-500/20 text-orange-300',
    accent: 'text-orange-300',
  },
  advanced: {
    active: 'border-rose-400 bg-[#1d1520]',
    badge: 'bg-rose-500/20 text-rose-300',
    accent: 'text-rose-300',
  },
};

export const DifficultySelectCard = ({
  selectedAthleteId,
  selectedDifficultyId,
  onSelectDifficulty,
  onBackToAthleteSelect,
  onStartRace,
}: DifficultySelectCardProps) => {
  const difficulties = getDifficultyList();
  const heat = buildHeatRoster(selectedAthleteId);

  const lineup = [
    {
      lane: heat.playerLane,
      identity: heat.playerIdentity,
      role: 'PLAYER (YOU)',
    },
    ...heat.cpuConfigs.map((cpu) => ({
      lane: cpu.preferredLane,
      identity: cpu.identity,
      role: cpu.archetypeLabel,
    })),
  ].sort((a, b) => a.lane - b.lane);

  return (
    <section className="animate-broadcast-in border border-white/12 bg-[#10151e]/95 p-3.5 shadow-2xl sm:rounded-md sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div>
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white sm:text-sm">
            Step 2 • Competition Tier
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Sprinter:{' '}
            <strong className="text-orange-300">
              {heat.playerIdentity.displayName} ({heat.playerIdentity.team.code}
              )
            </strong>{' '}
            • Lane {heat.playerLane} • Bib #{heat.playerIdentity.jersey.number}
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToAthleteSelect}
          className="cursor-pointer border border-white/20 bg-[#151c28] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-200 transition hover:border-white/40 hover:text-white"
        >
          ← Change Sprinter
        </button>
      </div>

      {/* 3 Broadcast Difficulty Cards */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {difficulties.map((diff) => {
          const isSelected = diff.id === selectedDifficultyId;
          const style = TIER_STYLES[diff.id];
          return (
            <button
              key={diff.id}
              type="button"
              onClick={() => onSelectDifficulty(diff.id)}
              className={`cursor-pointer border p-3 text-left transition ${
                isSelected
                  ? style.active
                  : 'border-white/10 bg-[#0b0f17]/85 hover:border-white/30'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${style.badge}`}
                >
                  {diff.subtitle}
                </span>
                {isSelected && (
                  <span
                    className={`text-[9px] font-black uppercase tracking-widest ${style.accent}`}
                  >
                    SELECTED
                  </span>
                )}
              </div>
              <div className="mt-2 text-sm font-black uppercase tracking-tight text-white">
                {diff.displayName}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">
                {diff.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* 4-Lane Starting List */}
      <div className="mt-3 border border-white/10 bg-[#0b0f17]/85 p-2.5">
        <div className="mb-1.5 text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">
          Official Starting List
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {lineup.map((entry) => (
            <div
              key={entry.identity.id}
              className={`flex items-center gap-2 border px-2 py-1.5 ${
                entry.identity.controller === 'human'
                  ? 'border-orange-400/65 bg-[#1b1920]'
                  : 'border-white/10 bg-[#10151e]'
              }`}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center font-mono text-[10px] font-black text-slate-950 tabular-nums"
                style={{
                  backgroundColor: entry.identity.jersey.primary,
                }}
              >
                L{entry.lane}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[11px] font-extrabold text-white">
                  {entry.identity.displayName}
                </div>
                <div className="truncate text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                  {entry.identity.team.code} • {entry.role}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3.5 flex justify-end">
        <button
          type="button"
          onClick={onStartRace}
          className="w-full cursor-pointer bg-orange-500 px-7 py-3 text-xs font-black uppercase tracking-[0.18em] text-slate-950 transition hover:bg-orange-400 active:scale-[0.99] sm:w-auto sm:text-sm"
        >
          Take Your Marks
        </button>
      </div>
    </section>
  );
};
