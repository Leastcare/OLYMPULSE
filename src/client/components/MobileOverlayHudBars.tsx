import type { SprintHudSnapshot } from '../types/sprint';

type MobileOverlayHudBarsProps = {
  hud: SprintHudSnapshot;
  canHoldSprint: boolean;
  isPortrait: boolean;
};

/**
 * Slim vertical broadcast gauges overlaid directly on the 3D viewport edges.
 * Uses pointer-events-none and absolute positioning so canvas dimensions never change.
 */
export const MobileOverlayHudBars = ({
  hud,
  canHoldSprint,
  isPortrait,
}: MobileOverlayHudBarsProps) => {
  const staminaRatio = Math.max(0, Math.min(1, hud.stamina / 100));
  const paceRatio = Math.max(0, Math.min(1, hud.speedPercent / 100));
  const burstRatio = hud.burstActive
    ? 1
    : Math.max(0, Math.min(1, hud.burstCharge / 100));

  const staminaFillClass = hud.isExhausted
    ? 'bg-rose-500'
    : hud.stamina < 25
      ? 'bg-amber-400'
      : hud.stamina >= 50
        ? 'bg-emerald-400'
        : 'bg-lime-400';

  const staminaStatusLabel = hud.isExhausted
    ? 'TIRED'
    : hud.isSprinting && canHoldSprint
      ? 'PUSH'
      : `${Math.round(hud.stamina)}%`;

  const burstReadout = hud.burstUsed
    ? hud.burstActive
      ? 'ON'
      : 'USED'
    : `${Math.round(hud.burstCharge)}%`;

  const barTrackSize = isPortrait ? 'h-24 w-2' : 'h-28 w-2.5';
  const sideInset = isPortrait ? 'px-2' : 'px-3';

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-10 flex items-center justify-between ${sideInset}`}
      aria-label="Vertical race telemetry overlay"
    >
      {/* Left edge: Vertical Stamina gauge */}
      <div className="flex flex-col items-center gap-1">
        <span className="text-[9px] font-black uppercase tracking-[0.14em] text-slate-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          STM
        </span>
        <div
          className={`relative overflow-hidden rounded-xs border border-white/20 bg-[#0b0f17]/75 backdrop-blur-[2px] ${barTrackSize}`}
        >
          <div
            className={`absolute inset-0 origin-bottom transition-transform duration-75 will-change-transform ${staminaFillClass}`}
            style={{ transform: `scaleY(${staminaRatio})` }}
          />
          <div className="absolute inset-x-0 bottom-1/2 h-px bg-white/45" />
        </div>
        <span
          className={`font-mono text-[9px] font-bold tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
            hud.isExhausted
              ? 'text-rose-300'
              : hud.isSprinting && canHoldSprint
                ? 'text-orange-300'
                : 'text-slate-100'
          }`}
        >
          {staminaStatusLabel}
        </span>
      </div>

      {/* Right edge: Vertical Burst (inner) + Vertical Pace (outer) */}
      <div className={`flex items-end ${isPortrait ? 'gap-1.5' : 'gap-2.5'}`}>
        <div className="flex flex-col items-center gap-1">
          <span className="text-[9px] font-black uppercase tracking-[0.14em] text-cyan-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            BST
          </span>
          <div
            className={`relative overflow-hidden rounded-xs border border-white/20 bg-[#0b0f17]/75 backdrop-blur-[2px] ${barTrackSize}`}
          >
            <div
              className={`absolute inset-0 origin-bottom transition-transform duration-75 will-change-transform ${
                hud.canActivateBurst
                  ? 'bg-cyan-300'
                  : 'bg-gradient-to-t from-sky-500 to-cyan-300'
              }`}
              style={{ transform: `scaleY(${burstRatio})` }}
            />
          </div>
          <span className="font-mono text-[9px] font-bold text-cyan-200 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {burstReadout}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1">
          <span className="text-[9px] font-black uppercase tracking-[0.14em] text-[#e5b842] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            PCE
          </span>
          <div
            className={`relative overflow-hidden rounded-xs border border-white/20 bg-[#0b0f17]/75 backdrop-blur-[2px] ${barTrackSize}`}
          >
            <div
              className={`absolute inset-0 origin-bottom transition-transform duration-75 will-change-transform ${
                hud.burstActive
                  ? 'bg-cyan-300'
                  : 'bg-gradient-to-t from-orange-500 to-[#e5b842]'
              }`}
              style={{ transform: `scaleY(${paceRatio})` }}
            />
          </div>
          <span className="font-mono text-[9px] font-bold text-[#e5b842] tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {hud.speedPercent}%
          </span>
        </div>
      </div>
    </div>
  );
};
