import {
  PISTOL_ROUND_COUNT,
  PISTOL_ROUND_DURATIONS_MS,
  PISTOL_SCORING,
  PISTOL_TARGET_COUNT,
} from '../../pistol/config';
import type { PistolSensitivityLevel } from '../../hooks/usePistolEngine';
import { PISTOL_DIFFICULTIES, PISTOL_SHOOTERS } from '../../pistol/pistolAI';
import type { PistolDifficulty, PistolShooterId } from '../../pistol/pistolAI';
import { SHOOTER_UNIFORMS } from '../../pistol/shooterUniforms';
import { OlympulseLogo } from '../OlympulseLogo';
import { UnifiedSoundControl } from '../SoundControlModal';

type PistolIntroCardProps = {
  sensitivityLevel: PistolSensitivityLevel;
  onSensitivityChange: (level: PistolSensitivityLevel) => void;
  difficulty: PistolDifficulty;
  onDifficultyChange: (difficulty: PistolDifficulty) => void;
  shooterId: PistolShooterId;
  onShooterChange: (shooterId: PistolShooterId) => void;
  onStart: () => void;
  onOpenLeaderboard?: (() => void) | undefined;
  onReturnToHub: () => void;
};

const LEVELS: readonly PistolSensitivityLevel[] = ['low', 'normal', 'high'];
const DIFFICULTIES: readonly PistolDifficulty[] = ['easy', 'medium', 'hard'];

const toggleClass = (active: boolean): string =>
  `cursor-pointer border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
    active
      ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950'
      : 'border-white/20 text-slate-300 hover:border-orange-400'
  }`;

export const PistolIntroCard = ({
  sensitivityLevel,
  onSensitivityChange,
  difficulty,
  onDifficultyChange,
  shooterId,
  onShooterChange,
  onStart,
  onOpenLeaderboard,
  onReturnToHub,
}: PistolIntroCardProps) => (
  // Docked right (landscape) / bottom (portrait) so the selected athlete stays visible.
  <div className="pointer-events-none absolute inset-0 z-30 flex items-end justify-center p-2 [@media(orientation:landscape)]:items-center [@media(orientation:landscape)]:justify-end sm:p-4">
    <div className="animate-broadcast-in pointer-events-auto max-h-full w-full max-w-sm overflow-y-auto border border-white/15 bg-[#10151e]/92 p-4 [@media(orientation:landscape)]:w-[min(400px,48vw)]">
      <div className="mb-3 h-1 w-full bg-gradient-to-r from-[#d4a72c] via-orange-500 to-[#d4a72c]" />
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-orange-400">
            Shooting • Event 03
          </p>
          <h2 className="mt-0.5 text-2xl font-black uppercase tracking-tight text-white">
            25m Rapid-Fire Pistol
          </h2>
        </div>
        <OlympulseLogo variant="emblem" className="h-10 w-10" />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Six rounds of five targets, one shot each, right to left. The clock
        shrinks as the rounds go on, so settle your aim and fire before each
        round ends.
      </p>

      <ul className="mt-3 space-y-1 border-t border-white/10 pt-3 text-[11px] font-semibold text-slate-300">
        <li>
          Scoring: 10 rings, centre {PISTOL_SCORING.max} to outer ring 1 • off
          the target or no shot {PISTOL_SCORING.miss}
        </li>
        <li>
          {PISTOL_ROUND_COUNT} rounds × {PISTOL_TARGET_COUNT} targets ={' '}
          {PISTOL_ROUND_COUNT * PISTOL_TARGET_COUNT} shots • 3-2-1 countdown
          each round
        </li>
        <li>
          Round clocks:{' '}
          {PISTOL_ROUND_DURATIONS_MS.map((ms) => `${ms / 1000}s`).join(' • ')}
        </li>
      </ul>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-300 [@media(max-height:820px)]:hidden">
        <div className="border border-white/10 bg-[#171e2b] p-2">
          <p className="text-[#d4a72c]">PC</p>
          <p className="mt-1 normal-case tracking-normal text-slate-300">
            Mouse aims • Left click fires • Esc pauses • Enter starts
          </p>
        </div>
        <div className="border border-white/10 bg-[#171e2b] p-2">
          <p className="text-[#d4a72c]">Mobile</p>
          <p className="mt-1 normal-case tracking-normal text-slate-300">
            Drag to aim • FIRE button shoots
          </p>
        </div>
      </div>

      <div className="mt-3 border-t border-white/10 pt-3">
        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          Your athlete
        </p>
        <div className="mt-1 grid grid-cols-3 gap-1">
          {PISTOL_SHOOTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onShooterChange(s.id)}
              aria-pressed={shooterId === s.id}
              className={`flex items-center gap-1.5 ${toggleClass(shooterId === s.id)}`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/40"
                style={{ background: SHOOTER_UNIFORMS[s.id].jacket.main }}
              />
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          Opponents (5 AI)
        </span>
        <div className="flex gap-1">
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onDifficultyChange(d)}
              aria-pressed={difficulty === d}
              className={toggleClass(difficulty === d)}
            >
              {PISTOL_DIFFICULTIES[d].label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          Touch aim sensitivity
        </span>
        <div className="flex gap-1">
          {LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => onSensitivityChange(level)}
              aria-pressed={sensitivityLevel === level}
              className={`cursor-pointer border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
                sensitivityLevel === level
                  ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950'
                  : 'border-white/20 text-slate-300 hover:border-orange-400'
              }`}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onStart}
        className="mt-4 w-full cursor-pointer bg-orange-500 px-4 py-3 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-orange-400"
      >
        Start Competition
      </button>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={onReturnToHub}
          className="flex-1 cursor-pointer border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:border-orange-400"
        >
          ← Event Selection
        </button>
        {onOpenLeaderboard && (
          <button
            type="button"
            data-control="pistol-leaderboard"
            onClick={onOpenLeaderboard}
            className="cursor-pointer border border-[#d4a72c]/60 bg-[#151c28] px-3.5 py-2 text-xs font-black uppercase tracking-wider text-[#e5b842] hover:border-[#d4a72c]"
          >
            Records
          </button>
        )}
        <UnifiedSoundControl
          title="25m Pistol • Sound Controls"
          className="rounded-none px-3 py-2"
        />
      </div>
    </div>
  </div>
);
