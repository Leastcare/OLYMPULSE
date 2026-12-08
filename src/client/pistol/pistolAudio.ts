import {
  effectiveChannelGain,
  loadSharedAudioVolumes,
  subscribeSharedAudioVolumes,
} from '../services/audioPreferences.ts';
import type { SharedAudioVolumes } from '../services/audioPreferences.ts';
import { CrowdAudioSynthesizer } from '../services/crowdAudioSynthesizer.ts';
import type { PistolZone } from './types.ts';

/**
 * Procedural Web Audio engine for 25m Rapid-Fire Pistol (zero external audio
 * dependencies, single shared AudioContext + compressor bus, dynamic hall crowd).
 */

let audioContext: AudioContext | null = null;
let masterBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let crowdBus: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let crowdSynth: CrowdAudioSynthesizer | null = null;

let sharedVolumes: SharedAudioVolumes = loadSharedAudioVolumes();
let overrideMuted: boolean | null = null;
let subscribedToShared = false;

const isEffectivelyMuted = (): boolean => overrideMuted ?? sharedVolumes.muted;

const applyPistolBusGains = (): void => {
  const ctx = audioContext;
  if (!ctx) return;
  const eff = isEffectivelyMuted()
    ? { ...sharedVolumes, muted: true }
    : sharedVolumes;
  const t = ctx.currentTime;
  masterBus?.gain.setTargetAtTime(eff.muted ? 0 : 1, t, 0.03);
  musicBus?.gain.setTargetAtTime(effectiveChannelGain(eff, 'music'), t, 0.03);
  sfxBus?.gain.setTargetAtTime(effectiveChannelGain(eff, 'sfx'), t, 0.03);
  crowdBus?.gain.setTargetAtTime(effectiveChannelGain(eff, 'crowd'), t, 0.03);
};

const ensureSubscribed = (): void => {
  if (subscribedToShared || typeof window === 'undefined') return;
  subscribedToShared = true;
  subscribeSharedAudioVolumes((next) => {
    sharedVolumes = next;
    overrideMuted = null;
    applyPistolBusGains();
  });
};

const getContext = (): AudioContext | null => {
  ensureSubscribed();
  if (
    typeof window === 'undefined' ||
    typeof window.AudioContext !== 'function'
  ) {
    return null;
  }
  if (!audioContext) {
    try {
      const ctx = new window.AudioContext();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      const gain = ctx.createGain();
      gain.connect(comp);
      comp.connect(ctx.destination);

      const mBus = ctx.createGain();
      mBus.connect(gain);
      const sBus = ctx.createGain();
      sBus.connect(gain);
      const cBus = ctx.createGain();
      cBus.connect(gain);

      audioContext = ctx;
      masterBus = gain;
      musicBus = mBus;
      sfxBus = sBus;
      crowdBus = cBus;
      crowdSynth = new CrowdAudioSynthesizer(ctx, cBus, 'indoor-range');
      applyPistolBusGains();
    } catch {
      return null;
    }
  }
  return audioContext;
};

const getDestination = (ctx: AudioContext, bus: 'music' | 'sfx' | 'crowd' = 'sfx'): AudioNode => {
  if (bus === 'music') return musicBus ?? masterBus ?? ctx.destination;
  if (bus === 'crowd') return crowdBus ?? masterBus ?? ctx.destination;
  return sfxBus ?? masterBus ?? ctx.destination;
};

export const setPistolAudioMuted = (muted: boolean): void => {
  overrideMuted = muted;
  applyPistolBusGains();
};

/** Call from a user gesture (e.g. Start Series) so browsers allow playback. */
export const unlockPistolAudio = (): void => {
  const ctx = getContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
};

export const playPistolTone = (
  frequency: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainValue = 0.07,
  delaySec = 0,
  bus: 'music' | 'sfx' = 'sfx'
): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running' || isEffectivelyMuted()) {
    return;
  }
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(Math.max(0.0005, gainValue), start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain);
  gain.connect(getDestination(ctx, bus));
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
};

const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (noiseBuffer) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.28);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.16));
  }
  noiseBuffer = buffer;
  return buffer;
};

/** Subtle tactile UI click for menu selections and actions. */
export const playPistolUiCue = (
  kind: 'select' | 'confirm' | 'back' = 'select'
): void => {
  if (isEffectivelyMuted()) return;
  if (kind === 'confirm') {
    playPistolTone(660, 0.055, 'triangle', 0.045);
    playPistolTone(880, 0.07, 'sine', 0.035, 0.045);
  } else if (kind === 'back') {
    playPistolTone(420, 0.06, 'sine', 0.04);
  } else {
    playPistolTone(560, 0.045, 'triangle', 0.035);
  }
};

/** Round preparation cue when shooters step up to LOAD / READY. */
export const playPreparationCue = (): void => {
  if (isEffectivelyMuted()) return;
  playPistolTone(392, 0.08, 'triangle', 0.045);
  playPistolTone(523.25, 0.12, 'sine', 0.04, 0.075);
};

/** Pitch-graded 3-2-1 countdown tone. */
export const playCountdownBeep = (step: 3 | 2 | 1): void => {
  if (isEffectivelyMuted()) return;
  const freq = step === 3 ? 466.16 : step === 2 ? 523.25 : 622.25;
  playPistolTone(freq, 0.1, 'triangle', 0.055);
};

/** Crisp two-stage indoor range start horn + signal ping. */
export const playRangeStartSignal = (): void => {
  if (isEffectivelyMuted()) return;
  playPistolTone(880, 0.18, 'triangle', 0.065);
  playPistolTone(1174.66, 0.24, 'sine', 0.055, 0.04);
};

/** Pneumatic actuator whir + clack as targets face or step right-to-left. */
export const playTargetMoveCue = (
  reason: 'turn-open' | 'advance' | 'turn-away'
): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running' || isEffectivelyMuted()) {
    return;
  }
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  if (reason === 'turn-open') {
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.09);
  } else if (reason === 'advance') {
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
  } else {
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
  }
  const dur = reason === 'advance' ? 0.055 : 0.11;
  gain.gain.setValueAtTime(0.032, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain);
  gain.connect(getDestination(ctx, 'sfx'));
  osc.start(now);
  osc.stop(now + dur + 0.02);
};

/** Chronometer warning tick in the final 2 seconds of a round. */
export const playTimerWarningCue = (urgent: boolean): void => {
  if (isEffectivelyMuted()) return;
  playPistolTone(urgent ? 1046 : 820, 0.055, 'triangle', urgent ? 0.05 : 0.035);
};

/** Buzzer when round timer expires with unresolved targets. */
export const playTimeExpiredBuzz = (): void => {
  if (isEffectivelyMuted()) return;
  playPistolTone(246.94, 0.22, 'sawtooth', 0.045);
  playPistolTone(196, 0.28, 'triangle', 0.045, 0.11);
};

/**
 * Synthesised .22 rapid-fire shot: crisp gunshot crack + hall slapback,
 * bolt cycle click, 25m target membrane/backstop impact, and zone feedback.
 */
export const playPistolShot = (zone: PistolZone, points = 0): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running' || isEffectivelyMuted()) {
    return;
  }
  const dest = getDestination(ctx, 'sfx');
  const now = ctx.currentTime;
  const buf = getNoiseBuffer(ctx);

  for (const [delay, freq, amp, dur] of [
    [0, 1950, 0.3, 0.16],
    [0.065, 1100, 0.075, 0.14],
  ] as const) {
    const source = ctx.createBufferSource();
    source.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(amp, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    source.start(now + delay, 0, dur + 0.02);
  }

  const thump = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thump.frequency.setValueAtTime(160, now);
  thump.frequency.exponentialRampToValueAtTime(48, now + 0.11);
  thumpGain.gain.setValueAtTime(0.24, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
  thump.connect(thumpGain);
  thumpGain.connect(dest);
  thump.start(now);
  thump.stop(now + 0.14);

  playPistolTone(2250, 0.028, 'square', 0.02, 0.038);

  if (zone === 'miss') {
    const backstop = ctx.createOscillator();
    const bg = ctx.createGain();
    backstop.type = 'sine';
    backstop.frequency.setValueAtTime(112, now + 0.068);
    backstop.frequency.exponentialRampToValueAtTime(44, now + 0.15);
    bg.gain.setValueAtTime(0.08, now + 0.068);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    backstop.connect(bg);
    bg.connect(dest);
    backstop.start(now + 0.068);
    backstop.stop(now + 0.17);
  } else {
    const impact = ctx.createOscillator();
    const ig = ctx.createGain();
    impact.type = 'triangle';
    impact.frequency.setValueAtTime(270, now + 0.068);
    impact.frequency.exponentialRampToValueAtTime(92, now + 0.125);
    ig.gain.setValueAtTime(0.065, now + 0.068);
    ig.gain.exponentialRampToValueAtTime(0.0001, now + 0.135);
    impact.connect(ig);
    ig.connect(dest);
    impact.start(now + 0.068);
    impact.stop(now + 0.145);
  }

  if (zone === 'inner') {
    playPistolTone(points >= 10 ? 1174.66 : 1046.5, 0.14, 'triangle', 0.05, 0.096);
    if (points >= 10) {
      playPistolTone(1567.98, 0.16, 'sine', 0.035, 0.13);
    }
  } else if (zone === 'outer') {
    playPistolTone(698.46, 0.13, 'triangle', 0.042, 0.096);
  } else {
    playPistolTone(196, 0.11, 'triangle', 0.04, 0.096);
    playPistolTone(146.83, 0.14, 'sine', 0.035, 0.15);
  }
};

// ---------------------------------------------------------------- arena sounds
// Synthesized indoor hall bed + HVAC + natural audience clapping & reactions.

let hvacBed: { hvacSource: AudioBufferSourceNode; gain: GainNode } | null = null;
let hvacBuffer: AudioBuffer | null = null;

const getHvacBuffer = (ctx: AudioContext): AudioBuffer => {
  if (hvacBuffer) return hvacBuffer;
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < length; i += 1) {
    lp += (Math.random() * 2 - 1 - lp) * 0.055;
    const swell = 0.78 + 0.22 * Math.sin((i / length) * Math.PI * 2 * 3);
    data[i] = lp * swell * 2.1;
  }
  hvacBuffer = buffer;
  return buffer;
};

/** Starts the indoor shooting hall ambience (idempotent; call after a user gesture). */
export const startCrowdAmbience = (): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running' || isEffectivelyMuted()) {
    return;
  }
  crowdSynth?.startBed(0.28);
  if (!hvacBed) {
    const hvacSource = ctx.createBufferSource();
    hvacSource.buffer = getHvacBuffer(ctx);
    hvacSource.loop = true;
    const hvacFilter = ctx.createBiquadFilter();
    hvacFilter.type = 'lowpass';
    hvacFilter.frequency.value = 165;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.015, ctx.currentTime + 0.9);
    hvacSource.connect(hvacFilter).connect(gain).connect(getDestination(ctx, 'crowd'));
    hvacSource.start();
    hvacBed = { hvacSource, gain };
  }
};

/** Ambience level: 0 = quiet (during a series), 1 = lively (results). */
export const setCrowdLevel = (level: number): void => {
  const ctx = getContext();
  if (!ctx) return;
  const clamped = Math.min(1, Math.max(0, level));
  crowdSynth?.setBedExcitement(0.06 + clamped * 0.68, ctx.currentTime);
  if (hvacBed) {
    const hvacTarget = 0.008 + clamped * 0.012;
    hvacBed.gain.gain.setTargetAtTime(hvacTarget, ctx.currentTime, 0.35);
  }
};

export const stopCrowdAmbience = (): void => {
  const ctx = getContext();
  crowdSynth?.stopBed();
  if (!hvacBed) return;
  const current = hvacBed;
  hvacBed = null;
  if (ctx) {
    current.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
    try {
      current.hvacSource.stop(ctx.currentTime + 0.45);
    } catch {
      // Ignore already stopped
    }
  } else {
    try {
      current.hvacSource.stop();
    } catch {
      // Ignore already stopped
    }
  }
};

/** Varied indoor applause burst (staggered claps + optional crowd cheer), intensity 0..1. */
export const playApplause = (intensity: number, _durationSec = 2.2): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running' || isEffectivelyMuted()) {
    return;
  }
  const clamped = Math.min(1, Math.max(0.2, intensity));
  crowdSynth?.playBurst('applause', clamped);
  if (clamped >= 0.72) {
    crowdSynth?.playBurst('cheer', clamped * 0.78);
  }
};

/** Mechanical clicks for pistol prep & equipment handling (rack / magazine out / set down). */
export const playHandlingClick = (
  kind: 'magazine' | 'set-down' | 'ready'
): void => {
  if (isEffectivelyMuted()) return;
  if (kind === 'ready') {
    playPistolTone(1650, 0.032, 'square', 0.025);
    playPistolTone(980, 0.045, 'triangle', 0.03, 0.04);
  } else if (kind === 'magazine') {
    playPistolTone(2350, 0.035, 'square', 0.038);
    playPistolTone(1280, 0.05, 'square', 0.028, 0.042);
    playPistolTone(1760, 0.035, 'triangle', 0.025, 0.095);
  } else {
    playPistolTone(220, 0.07, 'triangle', 0.055);
    playPistolTone(140, 0.09, 'sine', 0.045, 0.02);
  }
};

/** Round-end chime (two notes). */
export const playRoundEndChime = (): void => {
  if (isEffectivelyMuted()) return;
  playPistolTone(784, 0.18, 'sine', 0.048);
  playPistolTone(1046, 0.28, 'sine', 0.048, 0.16);
};

/** Results fanfare: rising major arpeggio for a win, a softer phrase otherwise. */
export const playResultsFanfare = (victory: boolean): void => {
  if (isEffectivelyMuted()) return;
  const notes = victory ? [523, 659, 784, 1046] : [440, 523, 587];
  notes.forEach((f, i) =>
    playPistolTone(f, 0.32, 'triangle', 0.055, i * 0.16, 'music')
  );
  if (victory) {
    playPistolTone(1046, 0.7, 'sine', 0.042, notes.length * 0.16, 'music');
    crowdSynth?.playBurst('cheer', 0.85);
    crowdSynth?.playBurst('applause', 0.9);
  } else {
    crowdSynth?.playBurst('applause', 0.65);
  }
};
