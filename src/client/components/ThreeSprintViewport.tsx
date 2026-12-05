import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { RosterTeamId } from '../three/rosterModelSpec';
import { StadiumSceneController } from '../three/StadiumSceneController';
import type { RaceRenderSnapshot } from '../types/sprint';

type ThreeSprintViewportProps = {
  renderSnapshotRef: RefObject<RaceRenderSnapshot>;
  className?: string;
  onPortraitsReady?: (portraits: Partial<Record<RosterTeamId, string>>) => void;
  onFallbackTo2D: (reason: string) => void;
};

export const ThreeSprintViewport = ({
  renderSnapshotRef,
  className = 'h-56 sm:h-72',
  onPortraitsReady,
  onFallbackTo2D,
}: ThreeSprintViewportProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [assetsReady, setAssetsReady] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    let controller: StadiumSceneController | null = null;
    try {
      controller = new StadiumSceneController({
        container,
        getSnapshot: () => renderSnapshotRef.current,
        onAssetsReady: () => {
          if (active) {
            setAssetsReady(true);
          }
        },
        onPortraitsReady: (portraits) => {
          if (active && onPortraitsReady) {
            onPortraitsReady(portraits);
          }
        },
        onFallbackTo2D,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'WebGL initialization failed';
      onFallbackTo2D(message);
      return;
    }

    return () => {
      active = false;
      controller?.dispose();
    };
  }, [onFallbackTo2D, onPortraitsReady, renderSnapshotRef]);

  return (
    <div className={`relative w-full touch-none bg-slate-950 ${className}`}>
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="OLYMPULSE 3D Athletics Stadium"
      />
      {!assetsReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/55">
          <div className="rounded-lg border border-cyan-400/40 bg-slate-900/90 px-3 py-1.5 text-xs font-bold tracking-wide text-cyan-200 shadow-lg">
            Loading 3D Athletes...
          </div>
        </div>
      )}
    </div>
  );
};
