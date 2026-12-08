import { useEffect, useRef } from 'react';
import type { BoxingSceneController, RecoverySnapshot } from '../../boxing/BoxingSceneController';
import type { BoxerCorner } from '../../boxing/BoxerActor';

type Props = {
  getController: () => BoxingSceneController | null;
  corner: BoxerCorner;
  touch: boolean;
  gamepad: boolean;
  name: string;
};

const TIER_TEXT: Record<RecoverySnapshot['tier'], string> = {
  high: 'Fresh legs',
  medium: 'Tired',
  low: 'Exhausted',
  critical: 'Almost out',
};

/**
 * M7 refinement: knockdown recovery timing bar. Marker and zone are drawn straight from the controller every
 * animation frame (no React re-render), so the timing the player sees is the timing that is judged.
 */
export const BoxingRecoveryMeter = ({ getController, corner, touch, gamepad, name }: Props) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<HTMLDivElement | null>(null);
  const liftsRef = useRef<HTMLParagraphElement | null>(null);
  const stateRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const r = getController()?.getRecovery(corner) ?? null;
      const root = rootRef.current;
      if (root) {
        root.style.display = r && !r.rising ? 'block' : 'none';
        if (r) {
          root.dataset.ready = String(r.ready);
          root.dataset.tier = r.tier;
          if (zoneRef.current) {
            zoneRef.current.style.left = `${r.zoneStart * 100}%`;
            zoneRef.current.style.width = `${(r.zoneEnd - r.zoneStart) * 100}%`;
          }
          if (markerRef.current) {
            markerRef.current.style.left = `${r.marker * 100}%`;
            markerRef.current.style.background = r.marker >= r.zoneStart && r.marker <= r.zoneEnd ? '#4ade80' : '#ffffff';
          }
          if (liftsRef.current) liftsRef.current.textContent = `${'●'.repeat(r.lifts)}${'○'.repeat(Math.max(0, r.required - r.lifts))}`;
          if (stateRef.current) {
            stateRef.current.textContent = r.waiting ? 'Down on the canvas…' : r.locked ? 'Missed: wait…' : r.human ? 'Press in the green!' : `${name} tries to get up`;
            stateRef.current.style.color = r.locked ? '#fca5a5' : '#e2e8f0';
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [getController, corner, name]);

  const human = corner === 'red';
  const press = () => getController()?.input.pressRecovery();
  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-x-0 bottom-[18%] z-40 mx-auto w-[min(26rem,90%)] text-center" style={{ display: 'none' }} data-hud="recovery" data-corner={corner}>
      <p ref={stateRef} className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-200 drop-shadow" />
      <div className="relative mt-1 h-5 w-full overflow-hidden border-2 border-white/40 bg-[#0b0f17]/85">
        <div ref={zoneRef} className="absolute inset-y-0 bg-emerald-500/70" data-recovery="zone" />
        <div ref={markerRef} className="absolute inset-y-[-2px] w-1.5 -translate-x-1/2 bg-white shadow-[0_0_6px_white]" data-recovery="marker" />
      </div>
      <div className="mt-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-300">
        <p ref={liftsRef} className="text-emerald-300" data-recovery="lifts" />
        {human && <p>{touch ? 'Tap GET UP' : gamepad ? 'Press A' : 'Press SPACE / ENTER'}</p>}
      </div>
      {human && <TierLine getController={getController} corner={corner} />}
      {human && touch && (
        <button
          type="button"
          data-control="get-up"
          onPointerDown={press}
          className="pointer-events-auto mt-2 h-16 w-40 touch-none rounded-full border-2 border-emerald-300/80 bg-emerald-500/35 text-sm font-black uppercase tracking-wider text-white active:bg-emerald-500/70"
        >
          Get up
        </button>
      )}
    </div>
  );
};

const TierLine = ({ getController, corner }: { getController: () => BoxingSceneController | null; corner: BoxerCorner }) => {
  const ref = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      const r = getController()?.getRecovery(corner);
      if (ref.current && r) ref.current.textContent = `${TIER_TEXT[r.tier]} · ${r.required} lift${r.required > 1 ? 's' : ''} needed`;
    }, 250);
    return () => window.clearInterval(id);
  }, [getController, corner]);
  return <p ref={ref} className="text-[9px] font-bold uppercase tracking-wider text-slate-400" data-recovery="tier" />;
};
