import { STAT_LABELS, character } from '../../boxing/boxingRoster';
import type { CharacterId, CharacterStats } from '../../boxing/boxingRoster';
import type { AIDifficulty } from '../../boxing/boxingAI';

type Props = {
  player: CharacterId;
  opponent: CharacterId;
  difficulty: AIDifficulty;
  onDifficulty: (d: AIDifficulty) => void;
  onStart: () => void;
  onChangeOpponent: () => void;
  onBack: () => void;
};

const KEYS: (keyof CharacterStats)[] = ['strength', 'speed', 'stamina', 'defence', 'footwork', 'accuracy', 'chin'];

const DIFF_TEXT: Record<AIDifficulty, string> = {
  easy: 'Slower reactions, more mistakes, single punches.',
  normal: 'Balanced attack and defence, 2-punch combinations.',
  hard: 'Fast reactions, tight distance control, 3-punch combinations, counters.',
};

/** M7 refinement: 1v1 exhibition matchup preview (both fighters face off in the ring behind this panel). */
export const BoxingMatchupPanel = ({ player, opponent, difficulty, onDifficulty, onStart, onChangeOpponent, onBack }: Props) => {
  const a = character(player);
  const b = character(opponent);
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end p-2 sm:p-3" data-panel="matchup">
      <div className="pointer-events-auto mx-auto w-full max-w-xl border border-white/15 bg-[#070a10]/92 p-3 text-slate-200 backdrop-blur-sm">
        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#d4a72c]">1v1 Exhibition · matchup</p>
        <div className="mt-1 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-lg font-black uppercase leading-tight text-red-300" data-matchup-red={a.id}>{a.name}</p>
            <p className="text-[9px] font-bold uppercase text-slate-400">{a.archetype} · You</p>
          </div>
          <p className="text-sm font-black text-white">VS</p>
          <div className="min-w-0 text-right">
            <p className="truncate text-lg font-black uppercase leading-tight text-blue-300" data-matchup-blue={b.id}>{b.name}</p>
            <p className="text-[9px] font-bold uppercase text-slate-400">{b.archetype} · AI</p>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-0.5 text-[9px]">
          {KEYS.map((k) => (
            <div key={k} className="flex items-center gap-1.5" data-compare={k}>
              <span className="flex h-1.5 flex-1 justify-end bg-white/5"><span className="h-full bg-red-400/80" style={{ width: `${a.stats[k] * 10}%` }} /></span>
              <span className="w-[4.5rem] text-center font-bold uppercase tracking-wide text-slate-400">
                {a.stats[k]} {STAT_LABELS[k]} {b.stats[k]}
              </span>
              <span className="flex h-1.5 flex-1 bg-white/5"><span className="h-full bg-blue-400/80" style={{ width: `${b.stats[k] * 10}%` }} /></span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1" data-control="exhibition-difficulty">
          <span className="mr-1 text-[9px] font-black uppercase tracking-wider text-slate-400">AI</span>
          {(['easy', 'normal', 'hard'] satisfies AIDifficulty[]).map((d) => (
            <button key={d} type="button" data-difficulty={d} onClick={() => onDifficulty(d)} className={`cursor-pointer border px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider ${difficulty === d ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950' : 'border-white/20 bg-[#0b0f17]/90 text-slate-300'}`}>
              {d}
            </button>
          ))}
          <span className="ml-1 text-[9px] text-slate-400" data-difficulty-text="">{DIFF_TEXT[difficulty]}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" data-control="matchup-back" onClick={onBack} className="cursor-pointer border border-white/25 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-200">← Fighter</button>
          <button type="button" data-control="change-opponent" onClick={onChangeOpponent} className="cursor-pointer border border-white/25 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-200">Opponent</button>
          <button type="button" data-control="start-exhibition" onClick={onStart} className="flex-1 cursor-pointer border border-[#d4a72c] bg-[#d4a72c] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-slate-950">Start the bout</button>
        </div>
        <p className="mt-1 text-[8px] text-slate-500">Exhibition results never count towards tournament medals.</p>
      </div>
    </div>
  );
};
