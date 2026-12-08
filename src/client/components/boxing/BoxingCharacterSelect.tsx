import { useState } from 'react';
import { ROSTER, STAT_LABELS, character } from '../../boxing/boxingRoster';
import type { CharacterId, CharacterStats } from '../../boxing/boxingRoster';

type Props = {
  selected: CharacterId;
  onHighlight: (id: CharacterId) => void;
  onConfirm: (id: CharacterId) => void;
  onSparring: (id: CharacterId) => void;
  onExhibition: (id: CharacterId) => void;
  onBack: () => void;
  onLeaderboard?: (() => void) | undefined;
  onResume: (() => void) | null;
  /** M7 refinement: 'opponent' = the exhibition opponent step (same screen, different title / buttons). */
  mode?: 'player' | 'opponent';
};

/** Full-screen fade (Web Animations API; no global CSS needed). */
export const FadeToBlack = ({ ms, reverse = false }: { ms: number; reverse?: boolean }) => (
  <div
    className="pointer-events-none absolute inset-0 z-40 bg-black"
    data-transition={reverse ? 'fade-in' : 'fade-out'}
    style={{ opacity: reverse ? 1 : 0 }}
    ref={(el) => {
      el?.animate([{ opacity: reverse ? 1 : 0 }, { opacity: reverse ? 0 : 1 }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
    }}
  />
);

const statKeys: (keyof CharacterStats)[] = ['strength', 'speed', 'stamina', 'defence', 'footwork', 'accuracy', 'chin'];

/**
 * M7 fighting-game style select: the 3D character (scene behind, orbit camera) fills the left / top of the
 * screen; this panel shows the roster, archetype, stats and strengths / weaknesses on the right / bottom.
 */
export const BoxingCharacterSelect = ({ selected, onHighlight, onConfirm, onSparring, onExhibition, onBack, onLeaderboard, onResume, mode = 'player' }: Props) => {
  const opponent = mode === 'opponent';
  const c = character(selected);
  const [confirming, setConfirming] = useState(false);
  const pickRandom = () => {
    const others = ROSTER.filter((r) => r.id !== selected);
    const r = others[Math.floor(Math.random() * others.length)];
    if (r) onHighlight(r.id);
  };
  const confirm = () => {
    if (opponent) {
      onConfirm(selected);
      return;
    }
    if (confirming) return;
    setConfirming(true);
    // short flash + fade, then hand over (the parent switches to the bracket)
    window.setTimeout(() => onConfirm(selected), 650);
  };
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex portrait:flex-col landscape:flex-row" data-panel="select">
      {/* character side: name plate over the 3D preview */}
      <div className="relative flex-1 portrait:min-h-[38%]">
        <div className="absolute bottom-3 left-3 max-w-[90%]">
          <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]">{c.special ? 'Special character' : 'Primary boxer'} · {c.country}</p>
          <p className="text-3xl font-black uppercase leading-none text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] sm:text-4xl" data-selected-name={c.id}>
            {c.name}
          </p>
          <p className="text-sm font-extrabold uppercase italic tracking-wider text-red-300">“{c.nickname}” · {c.archetype}</p>
        </div>
      </div>
      <div className="pointer-events-auto flex max-h-full flex-col gap-2 overflow-y-auto border-white/10 bg-[#070a10]/90 p-3 text-slate-200 backdrop-blur-sm portrait:max-h-[62%] portrait:border-t landscape:w-[min(25rem,48%)] landscape:border-l">
        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]" data-select-mode={mode}>{opponent ? 'Exhibition · choose your opponent' : 'Choose your fighter'}</p>
        <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-3" role="listbox" aria-label="Roster">
          {ROSTER.map((r) => (
            <button
              key={r.id}
              type="button"
              role="option"
              aria-selected={r.id === selected}
              data-boxer={r.id}
              onClick={() => onHighlight(r.id)}
              className={`cursor-pointer border px-1.5 py-1.5 text-left transition ${
                r.id === selected ? 'border-[#d4a72c] bg-[#d4a72c]/20 shadow-[0_0_12px_rgba(212,167,44,0.45)]' : 'border-white/15 bg-white/5 hover:border-white/50'
              }`}
            >
              <span className="block truncate text-[10px] font-black uppercase leading-tight text-white">{r.name}</span>
              <span className="block truncate text-[8px] font-bold uppercase tracking-wide text-slate-400">{r.archetype}</span>
              {r.special && <span className="mt-0.5 inline-block bg-red-500/30 px-1 text-[7px] font-black uppercase tracking-wider text-red-200">Special</span>}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-snug text-slate-300">{c.bio}</p>
        <div className="grid grid-cols-1 gap-0.5" data-stats-panel="">
          {statKeys.map((k) => (
            <div key={k} className="flex items-center gap-2 text-[10px]" data-stat={k} data-value={c.stats[k]}>
              <span className="w-20 shrink-0 font-bold uppercase tracking-wide text-slate-400">{STAT_LABELS[k]}</span>
              <span className="relative h-2 flex-1 bg-white/10">
                <span
                  className={`absolute inset-y-0 left-0 transition-[width] duration-300 ${c.stats[k] >= 7 ? 'bg-emerald-400' : c.stats[k] <= 3 ? 'bg-red-400' : 'bg-[#d4a72c]'}`}
                  style={{ width: `${c.stats[k] * 10}%` }}
                />
              </span>
              <span className="w-4 text-right font-black tabular-nums text-white">{c.stats[k]}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <p className="font-black uppercase tracking-wider text-emerald-300">Strengths</p>
            {c.strengths.map((s) => (
              <p key={s}>+ {s}</p>
            ))}
          </div>
          <div>
            <p className="font-black uppercase tracking-wider text-red-300">Weaknesses</p>
            {c.weaknesses.map((s) => (
              <p key={s}>− {s}</p>
            ))}
          </div>
        </div>
        <div className="sticky bottom-0 -mx-3 mt-1 flex flex-wrap gap-1.5 border-t border-white/10 bg-[#070a10] px-3 pt-2 pb-1">
          <button type="button" data-control="back" onClick={onBack} className="cursor-pointer border border-white/25 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-200 hover:border-white/60">
            ← Back
          </button>
          <button type="button" data-control="random" onClick={pickRandom} className="cursor-pointer border border-white/25 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-200 hover:border-white/60">
            Random
          </button>
          <button
            type="button"
            data-control="confirm"
            onClick={confirm}
            className="flex-1 cursor-pointer border border-[#d4a72c] bg-[#d4a72c] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-slate-950 hover:brightness-110"
          >
            {opponent ? 'Choose opponent' : 'Enter championship'}
          </button>
        </div>
        {!opponent && <div className="flex flex-wrap gap-1.5">
          {onResume && (
            <button type="button" data-control="resume-tournament" onClick={onResume} className="flex-1 cursor-pointer border border-[#d4a72c]/60 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#d4a72c]">
              Resume tournament
            </button>
          )}
          <button type="button" data-control="exhibition" onClick={() => onExhibition(selected)} className="flex-1 cursor-pointer border border-white/20 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-300">
            1v1 Exhibition
          </button>
          <button type="button" data-control="sparring" onClick={() => onSparring(selected)} className="flex-1 cursor-pointer border border-white/20 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-300">
            Free sparring
          </button>
          {onLeaderboard && (
            <button type="button" data-control="boxing-leaderboard" onClick={onLeaderboard} className="cursor-pointer border border-[#d4a72c]/55 bg-[#151c28] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#e5b842] hover:border-[#d4a72c]">
              Records
            </button>
          )}
        </div>}
      </div>
      {confirming && <FadeToBlack ms={650} />}
    </div>
  );
};
