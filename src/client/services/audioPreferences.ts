export type SharedAudioVolumes = {
  master: number;
  music: number;
  sfx: number;
  crowd: number;
  muted: boolean;
};

export const DEFAULT_SHARED_AUDIO_VOLUMES: SharedAudioVolumes = {
  master: 0.85,
  music: 0.65,
  sfx: 0.9,
  crowd: 0.65,
  muted: false,
};

const SHARED_AUDIO_STORAGE_KEY = 'olympulse.audio.v1';
const BOXING_LEGACY_STORAGE_KEY = 'olympulse.boxing.volume';

let memoryVolumes: SharedAudioVolumes | null = null;
const listeners = new Set<(volumes: SharedAudioVolumes) => void>();

const clamp01 = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;

const parseJsonRecord = (raw: string | null): Record<string, unknown> | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed)) {
      out[k] = v;
    }
    return out;
  } catch {
    return null;
  }
};

const normalizeVolumes = (
  record: Record<string, unknown> | null,
  fallback: SharedAudioVolumes = DEFAULT_SHARED_AUDIO_VOLUMES
): SharedAudioVolumes => ({
  master:
    typeof record?.['master'] === 'number'
      ? clamp01(record['master'])
      : fallback.master,
  music:
    typeof record?.['music'] === 'number'
      ? clamp01(record['music'])
      : fallback.music,
  sfx:
    typeof record?.['sfx'] === 'number'
      ? clamp01(record['sfx'])
      : fallback.sfx,
  crowd:
    typeof record?.['crowd'] === 'number'
      ? clamp01(record['crowd'])
      : fallback.crowd,
  muted:
    typeof record?.['muted'] === 'boolean' ? record['muted'] : fallback.muted,
});

export const loadSharedAudioVolumes = (): SharedAudioVolumes => {
  if (memoryVolumes) {
    return { ...memoryVolumes };
  }
  try {
    const primary = parseJsonRecord(
      window.localStorage.getItem(SHARED_AUDIO_STORAGE_KEY)
    );
    if (primary) {
      memoryVolumes = normalizeVolumes(primary);
      return { ...memoryVolumes };
    }
    const legacyBoxing = parseJsonRecord(
      window.localStorage.getItem(BOXING_LEGACY_STORAGE_KEY)
    );
    if (legacyBoxing) {
      memoryVolumes = normalizeVolumes(legacyBoxing);
      persistToStorage(memoryVolumes);
      return { ...memoryVolumes };
    }
  } catch {
    // Restricted storage inside iframe/private context: keep memory state cleanly.
  }
  memoryVolumes = { ...DEFAULT_SHARED_AUDIO_VOLUMES };
  return { ...memoryVolumes };
};

const persistToStorage = (volumes: SharedAudioVolumes): void => {
  const serialized = JSON.stringify(volumes);
  try {
    window.localStorage.setItem(SHARED_AUDIO_STORAGE_KEY, serialized);
    window.localStorage.setItem(BOXING_LEGACY_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota/security errors inside sandboxed WebViews.
  }
};

const notifyListeners = (volumes: SharedAudioVolumes): void => {
  const snapshot = { ...volumes };
  for (const listener of listeners) {
    listener(snapshot);
  }
};

export const saveSharedAudioVolumes = (
  next: SharedAudioVolumes
): SharedAudioVolumes => {
  const normalized = normalizeVolumes(next, DEFAULT_SHARED_AUDIO_VOLUMES);
  memoryVolumes = normalized;
  persistToStorage(normalized);
  notifyListeners(normalized);
  return { ...normalized };
};

export const updateSharedAudioVolumes = (
  patch: Partial<SharedAudioVolumes>
): SharedAudioVolumes => {
  const current = loadSharedAudioVolumes();
  return saveSharedAudioVolumes({
    master: patch.master !== undefined ? clamp01(patch.master) : current.master,
    music: patch.music !== undefined ? clamp01(patch.music) : current.music,
    sfx: patch.sfx !== undefined ? clamp01(patch.sfx) : current.sfx,
    crowd: patch.crowd !== undefined ? clamp01(patch.crowd) : current.crowd,
    muted: patch.muted !== undefined ? patch.muted : current.muted,
  });
};

export const toggleSharedAudioMute = (): SharedAudioVolumes => {
  const current = loadSharedAudioVolumes();
  return updateSharedAudioVolumes({ muted: !current.muted });
};

export const resetSharedAudioVolumes = (): SharedAudioVolumes =>
  saveSharedAudioVolumes({ ...DEFAULT_SHARED_AUDIO_VOLUMES });

export const subscribeSharedAudioVolumes = (
  listener: (volumes: SharedAudioVolumes) => void
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const effectiveChannelGain = (
  volumes: SharedAudioVolumes,
  channel: 'music' | 'sfx' | 'crowd'
): number => {
  if (volumes.muted) return 0;
  return clamp01(volumes.master) * clamp01(volumes[channel]);
};
