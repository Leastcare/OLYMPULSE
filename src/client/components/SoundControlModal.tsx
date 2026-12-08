import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  loadSharedAudioVolumes,
  resetSharedAudioVolumes,
  subscribeSharedAudioVolumes,
  updateSharedAudioVolumes,
} from '../services/audioPreferences';
import type { SharedAudioVolumes } from '../services/audioPreferences';

const useSharedAudioVolumes = (): SharedAudioVolumes => {
  const [volumes, setVolumes] = useState<SharedAudioVolumes>(() =>
    loadSharedAudioVolumes()
  );

  useEffect(() => {
    return subscribeSharedAudioVolumes((next) => {
      setVolumes(next);
    });
  }, []);

  return volumes;
};

export type SoundControlButtonProps = {
  open: boolean;
  onToggleOpen: () => void;
  compact?: boolean | undefined;
  className?: string | undefined;
};

export const VolumeIcon = ({ muted }: { muted: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    className="h-3.5 w-3.5 shrink-0"
    aria-hidden="true"
  >
    <path d="M11 5 6 9H2v6h4l5 4V5Z" />
    {muted ? (
      <>
        <line x1="22" y1="9" x2="16" y2="15" />
        <line x1="16" y1="9" x2="22" y2="15" />
      </>
    ) : (
      <>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </>
    )}
  </svg>
);

/**
 * Compact header/HUD button opening the unified OLYMPULSE sound controls.
 */
export const SoundControlButton = ({
  open,
  onToggleOpen,
  compact = false,
  className = '',
}: SoundControlButtonProps) => {
  const volumes = useSharedAudioVolumes();
  return (
    <button
      type="button"
      data-control="sound-menu"
      aria-expanded={open}
      aria-label={volumes.muted ? 'Sound settings (muted)' : 'Sound settings'}
      title={volumes.muted ? 'Sound muted — open mixer' : 'Open sound mixer'}
      onClick={onToggleOpen}
      className={`pointer-events-auto inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider transition ${
        open
          ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950'
          : volumes.muted
            ? 'border-rose-400/50 bg-[#0b0f17]/92 text-rose-200 hover:border-rose-300'
            : 'border-white/20 bg-[#0b0f17]/92 text-slate-100 hover:border-[#d4a72c]/70'
      } ${className}`}
    >
      <VolumeIcon muted={volumes.muted} />
      {!compact && <span>{volumes.muted ? 'Muted' : 'Sound'}</span>}
    </button>
  );
};

type SliderKey = 'master' | 'music' | 'sfx' | 'crowd';

const SLIDER_ROWS: readonly { key: SliderKey; label: string }[] = [
  { key: 'master', label: 'Master' },
  { key: 'music', label: 'Music' },
  { key: 'sfx', label: 'Effects' },
  { key: 'crowd', label: 'Crowd' },
];

export type SoundMixerPanelProps = {
  volumes?: SharedAudioVolumes | undefined;
  onChangeVolumes?: ((patch: Partial<SharedAudioVolumes>) => void) | undefined;
  extraContent?: ReactNode | undefined;
};

/**
 * Shared mixer card usable standalone or inside an event pause/settings modal.
 */
export const SoundMixerPanel = ({
  volumes: controlledVolumes,
  onChangeVolumes,
  extraContent,
}: SoundMixerPanelProps) => {
  const shared = useSharedAudioVolumes();
  const volumes = controlledVolumes ?? shared;
  const applyPatch = (patch: Partial<SharedAudioVolumes>) => {
    if (onChangeVolumes) {
      onChangeVolumes(patch);
    } else {
      updateSharedAudioVolumes(patch);
    }
  };

  return (
    <div
      className="w-full max-w-xs border border-white/15 bg-[#0b0f17]/96 p-3.5 text-[10px] text-slate-200 shadow-2xl"
      data-panel="audio"
    >
      <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
        <p className="font-black uppercase tracking-[0.22em] text-[#d4a72c]">
          Audio Mixer
        </p>
        <button
          type="button"
          onClick={() => {
            const reset = resetSharedAudioVolumes();
            if (onChangeVolumes) onChangeVolumes(reset);
          }}
          className="cursor-pointer border border-white/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-300 hover:border-white/35 hover:text-white"
        >
          Reset
        </button>
      </div>

      <div className="space-y-1.5">
        {SLIDER_ROWS.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-2 py-0.5">
            <span className="w-14 font-bold uppercase tracking-wider text-slate-200">
              {label}
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volumes[key]}
              data-volume={key}
              onChange={(e) =>
                applyPatch({ [key]: Number(e.currentTarget.value) })
              }
              className="flex-1 accent-[#d4a72c]"
            />
            <span className="w-8 text-right font-mono text-[10px] tabular-nums text-slate-400">
              {Math.round(volumes[key] * 100)}%
            </span>
          </label>
        ))}
      </div>

      <label className="mt-2.5 flex cursor-pointer items-center justify-between border border-white/10 bg-[#121824] px-2.5 py-1.5">
        <span className="font-bold uppercase tracking-wider text-slate-100">
          Mute all audio
        </span>
        <input
          type="checkbox"
          checked={volumes.muted}
          data-control="mute"
          onChange={(e) => applyPatch({ muted: e.currentTarget.checked })}
          className="h-3.5 w-3.5 accent-[#d4a72c]"
        />
      </label>

      {extraContent}
    </div>
  );
};

export type SoundControlModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string | undefined;
};

/**
 * Overlay sound popover shared cleanly across Sprint, Keirin, Pistol, and Boxing.
 */
export const SoundControlModal = ({
  open,
  onClose,
  title = 'Sound & Crowd Controls',
}: SoundControlModalProps) => {
  if (!open) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#05070b]/75 p-4 backdrop-blur-[2px]"
      data-overlay="sound-settings"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-xs flex-col items-center gap-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-center text-xs font-black uppercase tracking-[0.24em] text-white">
          {title}
        </p>
        <SoundMixerPanel />
        <button
          type="button"
          data-control="sound-done"
          onClick={onClose}
          className="w-full max-w-xs cursor-pointer border border-[#d4a72c] bg-[#d4a72c] py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-[#e5b842]"
        >
          Done
        </button>
      </div>
    </div>
  );
};

export type UnifiedSoundControlProps = {
  compact?: boolean | undefined;
  title?: string | undefined;
  className?: string | undefined;
  onOpen?: (() => void) | undefined;
};

/**
 * Self-contained sound trigger button + shared audio mixer overlay.
 */
export const UnifiedSoundControl = ({
  compact = false,
  title,
  className,
  onOpen,
}: UnifiedSoundControlProps) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <SoundControlButton
        open={open}
        compact={compact}
        className={className}
        onToggleOpen={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) onOpen?.();
            return next;
          });
        }}
      />
      <SoundControlModal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
      />
    </>
  );
};
