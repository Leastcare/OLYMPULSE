import { getKeirinDifficultyList, KEIRIN_ROSTER } from '../../keirin/config';
import type { DifficultyId } from '../../../shared/olympulse';
import { OlympulseLogo } from '../OlympulseLogo';
import { UnifiedSoundControl } from '../SoundControlModal';

type KeirinSetupCardProps = {
  selectedRiderId: string;
  selectedDifficultyId: DifficultyId;
  onSelectRider: (id: string) => void;
  onSelectDifficulty: (id: DifficultyId) => void;
  onStartRace: () => void;
  onOpenLeaderboard?: (() => void) | undefined;
  onReturnToHub: () => void;
};

export const KeirinSetupCard = ({
  selectedRiderId,
  selectedDifficultyId,
  onSelectRider,
  onSelectDifficulty,
  onStartRace,
  onOpenLeaderboard,
  onReturnToHub,
}: KeirinSetupCardProps) => {
  const difficulties = getKeirinDifficultyList();
  const activeRider =
    KEIRIN_ROSTER.find((r) => r.id === selectedRiderId) ?? KEIRIN_ROSTER[0];

  return (
    <section className="animate-broadcast-in border border-white/12 bg-[#10151e]/95 p-3.5 shadow-2xl sm:rounded-md sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2.5">
          <OlympulseLogo variant="emblem" className="h-8 w-8" />
          <div>
            <p className="text-[9px] font-black uppercase tracking-[0.22em] text-[#d4a72c]">
              Event 2 • 750m Velodrome Final (3 Laps)
            </p>
            <h2 className="text-sm font-black uppercase tracking-wide text-white sm:text-base">
              Keirin • 6-Rider Derny Competition
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <UnifiedSoundControl
            title="Keirin • Sound Controls"
            className="px-2.5 py-1.5"
          />
          {onOpenLeaderboard && (
            <button
              type="button"
              data-control="keirin-leaderboard"
              onClick={onOpenLeaderboard}
              className="cursor-pointer border border-[#d4a72c]/50 bg-[#151c28] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#e5b842] transition hover:border-[#d4a72c]"
            >
              Records
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToHub}
            className="cursor-pointer border border-white/20 bg-[#151c28] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-200 transition hover:border-white/40 hover:text-white"
          >
            ← Game Selection
          </button>
        </div>
      </div>

      {/* Controls & Pacer Summary */}
      <div className="mb-3 grid grid-cols-1 gap-2 border border-white/10 bg-[#0b0f17]/90 p-2.5 text-[11px] sm:grid-cols-2">
        <div>
          <span className="text-[9px] font-black uppercase tracking-widest text-orange-400">
            Single-Action Cycling Control
          </span>
          <p className="mt-0.5 leading-snug text-slate-300">
            <strong>Tap</strong> SPACE / RIDE to build speed •{' '}
            <strong>Hold</strong> to cruise &amp; recover •{' '}
            <strong>Rapid-tap</strong> to sprint.
          </p>
        </div>
        <div>
          <span className="text-[9px] font-black uppercase tracking-widest text-cyan-300">
            Draft &amp; Derny Strategy
          </span>
          <p className="mt-0.5 leading-snug text-slate-300">
            <strong>A / D</strong> (or Left Pad) steers lines. Draft behind riders
            for slipstream before the Derny leaves on Lap 2!
          </p>
        </div>
      </div>

      {/* 6 Selectable Track Cyclists */}
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-400 sm:tracking-[0.18em]">
        <span className="min-w-0 truncate">Select Rider (5 AI Rivals)</span>
        {activeRider && (
          <span className="shrink-0 whitespace-nowrap font-mono text-[#e5b842]">
            Slot {activeRider.startSlot} • #{activeRider.bibNumber}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {KEIRIN_ROSTER.map((rider) => {
          const isSelected = rider.id === selectedRiderId;
          return (
            <button
              key={rider.id}
              type="button"
              onClick={() => onSelectRider(rider.id)}
              className={`cursor-pointer border p-2 text-left transition ${
                isSelected
                  ? 'border-orange-400 bg-[#171e2b]'
                  : 'border-white/10 bg-[#0b0f17]/85 hover:border-white/30'
              }`}
            >
              <div
                className="mb-1.5 h-0.5 w-full"
                style={{ backgroundColor: rider.primaryColor }}
              />
              <div className="flex items-center justify-between gap-1">
                <span
                  className="px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950 tabular-nums"
                  style={{ backgroundColor: rider.primaryColor }}
                >
                  #{rider.bibNumber} • {rider.teamCode}
                </span>
                {isSelected && (
                  <span className="text-[8px] font-black uppercase text-orange-400">
                    PLAYER
                  </span>
                )}
              </div>
              <div className="mt-1 truncate text-xs font-extrabold text-white">
                {rider.displayName}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-400 tabular-nums">
                <span>SPD {Math.round(rider.maxSpeed * 3.6)}</span>
                <span>STM {rider.staminaCapacity}</span>
                <span>SPR {Math.round(rider.sprintPower * 100)}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Difficulty Tier */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {difficulties.map((diff) => {
          const isSel = diff.id === selectedDifficultyId;
          return (
            <button
              key={diff.id}
              type="button"
              onClick={() => onSelectDifficulty(diff.id)}
              className={`cursor-pointer border p-2 text-left transition ${
                isSel
                  ? 'border-orange-400 bg-[#1b1920]'
                  : 'border-white/10 bg-[#0b0f17]/80 hover:border-white/25'
              }`}
            >
              <div className="text-[9px] font-black uppercase tracking-wider text-orange-300">
                {diff.subtitle}
              </div>
              <div className="mt-0.5 truncate text-xs font-black text-white">
                {diff.displayName}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 flex justify-end">
        <button
          type="button"
          onClick={onStartRace}
          className="w-full cursor-pointer bg-orange-500 px-7 py-3 text-xs font-black uppercase tracking-[0.18em] text-slate-950 transition hover:bg-orange-400 active:scale-[0.99] sm:w-auto sm:text-sm"
        >
          Start Keirin Heat
        </button>
      </div>
    </section>
  );
};
