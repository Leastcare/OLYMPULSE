import { getAthleteProfilesList } from '../config/athletes';
import type { AthleteProfile } from '../config/athletes';
import type { RosterTeamId } from '../three/rosterModelSpec';
import type { AthleteId } from '../../shared/olympulse';

type AthleteSelectCardProps = {
  selectedAthleteId: AthleteId;
  portraitsByTeam: Partial<Record<RosterTeamId, string>>;
  onSelectAthlete: (id: AthleteId) => void;
  onContinueToDifficulty: () => void;
};

type AttributeRowSpec = {
  key: keyof AthleteProfile['attributes'];
  label: string;
};

const ATTRIBUTE_ROWS: readonly AttributeRowSpec[] = [
  { key: 'reaction', label: 'Reaction' },
  { key: 'acceleration', label: 'Accel' },
  { key: 'topSpeed', label: 'Top Speed' },
  { key: 'stamina', label: 'Stamina' },
  { key: 'burst', label: 'Burst' },
];

const getBarToneClass = (value: number): string => {
  if (value >= 90) return 'bg-emerald-400';
  if (value >= 84) return 'bg-[#d4a72c]';
  if (value >= 78) return 'bg-sky-400';
  return 'bg-slate-500';
};

export const AthleteSelectCard = ({
  selectedAthleteId,
  portraitsByTeam,
  onSelectAthlete,
  onContinueToDifficulty,
}: AthleteSelectCardProps) => {
  const profiles = getAthleteProfilesList();
  const activeProfile =
    profiles.find((p) => p.id === selectedAthleteId) ?? profiles[0];

  return (
    <section className="animate-broadcast-in border border-white/12 bg-[#10151e]/95 p-3.5 shadow-2xl sm:rounded-md sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div>
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white sm:text-sm">
            Step 1 • Select Your Sprinter
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Remaining three contenders race under CPU control in their assigned lanes
          </p>
        </div>
        {activeProfile && (
          <div className="flex items-center gap-2 border border-[#d4a72c]/45 bg-[#151c28] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#e5b842]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeProfile.jersey.primary }}
            />
            <span>
              Lane {activeProfile.lane} • Bib #{activeProfile.jersey.number}
            </span>
          </div>
        )}
      </div>

      {/* 4 Selectable Broadcast Contender Tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {profiles.map((profile) => {
          const isSelected = profile.id === selectedAthleteId;
          const portraitUrl = portraitsByTeam[profile.id];
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => onSelectAthlete(profile.id)}
              className={`group relative flex cursor-pointer flex-col border p-2.5 text-left transition ${
                isSelected
                  ? 'border-orange-400 bg-[#171e2b]'
                  : 'border-white/10 bg-[#0b0f17]/85 hover:border-white/30'
              }`}
            >
              {/* Top club identity color bar */}
              <div
                className="mb-2 h-0.5 w-full"
                style={{ backgroundColor: profile.jersey.primary }}
              />

              <div className="flex items-center gap-2">
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-[#080b10] sm:h-16 sm:w-16 sm:bg-[#141c29] sm:ring-1 sm:ring-white/10">
                  {portraitUrl ? (
                    <img
                      src={portraitUrl}
                      alt={`${profile.displayName} 3D athlete`}
                      className="h-full w-full object-cover object-top sm:brightness-110 sm:contrast-105"
                    />
                  ) : (
                    <div
                      className="flex h-full w-full flex-col items-center justify-center font-black leading-none text-slate-950"
                      style={{
                        background: `linear-gradient(155deg, ${profile.jersey.primary}, ${profile.jersey.accent})`,
                      }}
                    >
                      <span className="font-mono text-xs tabular-nums">
                        #{profile.jersey.number}
                      </span>
                      <span className="mt-0.5 text-[8px] tracking-wider">
                        {profile.team.code}
                      </span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="px-1 py-0.5 font-mono text-[8px] font-black uppercase text-slate-950 tabular-nums sm:text-[9px]"
                      style={{ backgroundColor: profile.jersey.primary }}
                    >
                      L{profile.lane} • #{profile.jersey.number}
                    </span>
                    {isSelected && (
                      <span className="text-[8px] font-black uppercase tracking-wide text-orange-400 sm:text-[9px]">
                        SELECTED
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-xs font-extrabold tracking-tight text-white">
                    {profile.displayName}
                  </div>
                  <div className="truncate text-[10px] font-medium text-slate-400">
                    {profile.team.code} • {profile.archetypeLabel}
                  </div>
                </div>
              </div>

              {/* 5 Real Attribute Bars */}
              <div className="mt-2.5 space-y-1">
                {ATTRIBUTE_ROWS.map((row) => {
                  const val = profile.attributes[row.key];
                  return (
                    <div key={row.key} className="flex items-center gap-1.5">
                      <span className="w-13 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                        {row.label}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden bg-slate-800">
                        <div
                          className={`h-full ${getBarToneClass(val)}`}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                      <span className="w-5 shrink-0 text-right font-mono text-[9px] font-bold text-slate-200 tabular-nums">
                        {val}
                      </span>
                    </div>
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Athlete Scouting Breakdown */}
      {activeProfile && (
        <div className="mt-3 border border-white/10 bg-[#0b0f17]/85 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black uppercase tracking-wide text-white">
                {activeProfile.displayName}
              </span>
              <span className="border border-white/15 bg-[#151c28] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {activeProfile.team.name} • Bib #{activeProfile.jersey.number}
              </span>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#d4a72c]">
              {activeProfile.archetypeLabel}
            </span>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            {activeProfile.bio}
          </p>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="border-l-2 border-emerald-400 bg-[#131b26] px-2.5 py-1.5">
              <div className="text-[9px] font-black uppercase tracking-[0.16em] text-emerald-300">
                Strengths
              </div>
              <ul className="mt-0.5 space-y-0.5 text-[11px] text-slate-200">
                {activeProfile.strengths.map((item) => (
                  <li key={item}>+ {item}</li>
                ))}
              </ul>
            </div>

            <div className="border-l-2 border-rose-400/80 bg-[#131b26] px-2.5 py-1.5">
              <div className="text-[9px] font-black uppercase tracking-[0.16em] text-rose-300">
                Trade-offs
              </div>
              <ul className="mt-0.5 space-y-0.5 text-[11px] text-slate-300">
                {activeProfile.weaknesses.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="mt-3.5 flex justify-end">
        <button
          type="button"
          onClick={onContinueToDifficulty}
          className="w-full cursor-pointer bg-orange-500 px-6 py-2.5 text-xs font-black uppercase tracking-[0.16em] text-slate-950 transition hover:bg-orange-400 active:scale-[0.99] sm:w-auto sm:text-sm"
        >
          Confirm Sprinter &amp; Set Difficulty
        </button>
      </div>
    </section>
  );
};
