import type { PistolZone } from './types.ts';

/**
 * Minimal synthesised Web Audio feedback for Phase 1 (no audio files, no
 * licences). Full competition sound design is a later phase. All functions are
 * safe no-ops when Web Audio is unavailable or the context is still locked.
 */

let audioContext: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

const getContext = (): AudioContext | null => {
  if (
    typeof window === 'undefined' ||
    typeof window.AudioContext !== 'function'
  ) {
    return null;
  }
  if (!audioContext) {
    try {
      audioContext = new window.AudioContext();
    } catch {
      return null;
    }
  }
  return audioContext;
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
  delaySec = 0
): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') {
    return;
  }
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(gainValue, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
};

const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (noiseBuffer) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.22);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.16));
  }
  noiseBuffer = buffer;
  return buffer;
};

/** Synthesised pistol crack plus a zone-dependent confirmation ping. */
export const playPistolShot = (zone: PistolZone): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') {
    return;
  }
  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.32, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(now);

  const thump = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thump.frequency.setValueAtTime(150, now);
  thump.frequency.exponentialRampToValueAtTime(48, now + 0.12);
  thumpGain.gain.setValueAtTime(0.28, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
  thump.connect(thumpGain);
  thumpGain.connect(ctx.destination);
  thump.start(now);
  thump.stop(now + 0.16);

  if (zone === 'inner') {
    playPistolTone(1040, 0.16, 'triangle', 0.05, 0.07);
  } else if (zone === 'outer') {
    playPistolTone(660, 0.14, 'triangle', 0.045, 0.07);
  } else {
    playPistolTone(180, 0.2, 'sawtooth', 0.04, 0.07);
  }
};

// ---------------------------------------------------------------- arena sounds
// All synthesised (no audio files, no licences). One ambience loop at most.

let ambience: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
let crowdBuffer: AudioBuffer | null = null;

/** 2 s seamless crowd murmur: low-passed noise with slow random swells. */
const getCrowdBuffer = (ctx: AudioContext): AudioBuffer => {
  if (crowdBuffer) {
    return crowdBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < length; i += 1) {
    lp += (Math.random() * 2 - 1 - lp) * 0.06;
    const swell = 0.75 + 0.25 * Math.sin((i / length) * Math.PI * 2 * 3);
    data[i] = lp * swell * 2.2;
  }
  crowdBuffer = buffer;
  return buffer;
};

/** Starts the arena murmur (idempotent; call after a user gesture). */
export const startCrowdAmbience = (): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running' || ambience) {
    return;
  }
  const source = ctx.createBufferSource();
  source.buffer = getCrowdBuffer(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.035, ctx.currentTime + 1.2);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
  ambience = { source, gain };
};

/** Ambience level: 0 = quiet (during a series), 1 = lively (results). */
export const setCrowdLevel = (level: number): void => {
  const ctx = getContext();
  if (!ctx || !ambience) {
    return;
  }
  const target = 0.012 + 0.05 * Math.min(1, Math.max(0, level));
  ambience.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
};

export const stopCrowdAmbience = (): void => {
  const ctx = getContext();
  if (!ambience) {
    return;
  }
  const current = ambience;
  ambience = null;
  if (ctx) {
    current.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
    current.source.stop(ctx.currentTime + 0.8);
  } else {
    current.source.stop();
  }
};

/** Applause burst (band-passed noise clapping texture), intensity 0..1. */
export const playApplause = (intensity: number, durationSec = 2.2): void => {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') {
    return;
  }
  const now = ctx.currentTime;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const clap = Math.random() < 0.012 ? 1 : 0.25;
    data[i] = (Math.random() * 2 - 1) * clap;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1500;
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  const peak = 0.05 + 0.12 * Math.min(1, Math.max(0, intensity));
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.25);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(now);
};

/** Short mechanical click for equipment handling (magazine out / set down). */
export const playHandlingClick = (kind: 'magazine' | 'set-down'): void => {
  if (kind === 'magazine') {
    playPistolTone(2400, 0.035, 'square', 0.04);
    playPistolTone(1300, 0.05, 'square', 0.03, 0.04);
  } else {
    playPistolTone(220, 0.07, 'triangle', 0.06);
    playPistolTone(140, 0.09, 'sine', 0.05, 0.02);
  }
};

/** Round-end chime (two notes). */
export const playRoundEndChime = (): void => {
  playPistolTone(784, 0.18, 'sine', 0.05);
  playPistolTone(1046, 0.28, 'sine', 0.05, 0.16);
};

/** Results fanfare: rising major arpeggio for a win, a softer phrase otherwise. */
export const playResultsFanfare = (victory: boolean): void => {
  const notes = victory ? [523, 659, 784, 1046] : [440, 523, 587];
  notes.forEach((f, i) => playPistolTone(f, 0.32, 'triangle', 0.06, i * 0.16));
  if (victory) {
    playPistolTone(1046, 0.7, 'sine', 0.045, notes.length * 0.16);
  }
};
