import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { RosterTeamId } from '../three/rosterModelSpec';
import { StadiumSceneController } from '../three/StadiumSceneController';
import type { RaceRenderSnapshot } from '../types/sprint';
import { EventLoadingOverlay } from './EventLoadingOverlay';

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
  const [hideLoader, setHideLoader] = useState(false);
  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [loadLabel, setLoadLabel] = useState<string>('Initializing Stadium...');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    let fadeTimer = 0;
    let controller: StadiumSceneController | null = null;
    try {
      controller = new StadiumSceneController({
        container,
        getSnapshot: () => renderSnapshotRef.current,
        onLoadProgress: (fraction, label) => {
          if (active) {
            setLoadProgress(fraction);
            setLoadLabel(label);
          }
        },
        onAssetsReady: () => {
          if (active) {
            setLoadProgress(1);
            setLoadLabel('Stadium Ready');
            setAssetsReady(true);
            fadeTimer = window.setTimeout(() => {
              if (active) setHideLoader(true);
            }, 320);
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
      window.clearTimeout(fadeTimer);
      controller?.dispose();
    };
  }, [onFallbackTo2D, onPortraitsReady, renderSnapshotRef]);

  return (
    <div className={`relative w-full touch-none bg-[#080b10] ${className}`}>
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="OLYMPULSE 3D Athletics Stadium"
      />
      {!hideLoader && (
        <EventLoadingOverlay
          eventKind="sprint-100m"
          progress={loadProgress}
          stageLabel={loadLabel}
          visible={!assetsReady}
        />
      )}
    </div>
  );
};
