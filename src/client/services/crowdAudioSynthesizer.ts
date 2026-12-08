export type CrowdVenuePreset = 'stadium' | 'velodrome' | 'indoor-range' | 'arena';

export type CrowdBurstKind = 'applause' | 'cheer' | 'roar' | 'whistle' | 'react';

type BurstCooldownMap = Record<CrowdBurstKind, number>;

const MAX_ACTIVE_VOICES = 8;

const MIN_BURST_INTERVAL_MS: Record<CrowdBurstKind, number> = {
  applause: 480,
  cheer: 520,
  roar: 1100,
  whistle: 650,
  react: 420,
};

const randRange = (min: number, max: number): number =>
  min + Math.random() * (max - min);

const createSoftNoiseBuffer = (ctx: AudioContext, seconds = 3.2): AudioBuffer => {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Pink-leaning pseudo-crowd spectrum with smooth wraparound fade for loop beds.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.996 * b0 + white * 0.055;
    b1 = 0.96 * b1 + white * 0.095;
    b2 = 0.72 * b2 + white * 0.16;
    const sample = (b0 + b1 + b2 + white * 0.14) * 0.42;
    data[i] = Math.max(-1, Math.min(1, sample));
  }
  const seamSamples = Math.min(2048, Math.floor(length * 0.08));
  for (let i = 0; i < seamSamples; i++) {
    const t = i / seamSamples;
    const endIdx = length - seamSamples + i;
    data[i] = (data[i] ?? 0) * t + (data[endIdx] ?? 0) * (1 - t);
  }
  return buffer;
};

export type CrowdBedHandle = {
  setExcitement: (level: number, now?: number) => void;
  stop: () => void;
};

/**
 * Lightweight, zero-asset Web Audio crowd synthesizer providing organic ambient
 * murmurs, varied spectator claps, rising cheers, stadium whistles, and brief
 * crowd reactions without loops sounding flat or repetitive.
 */
export class CrowdAudioSynthesizer {
  private readonly ctx: AudioContext;
  private readonly output: AudioNode;
  private readonly preset: CrowdVenuePreset;
  private readonly noiseBuffer: AudioBuffer;
  private activeVoices = 0;
  private disposed = false;
  private readonly pendingTimers = new Set<number>();
  private readonly lastBurstAt: BurstCooldownMap = {
    applause: 0,
    cheer: 0,
    roar: 0,
    whistle: 0,
    react: 0,
  };
  private bed: {
    lowSrc: AudioBufferSourceNode;
    highSrc: AudioBufferSourceNode;
    lfoLow: OscillatorNode;
    lfoHigh: OscillatorNode;
    bedGain: GainNode;
    highGain: GainNode;
    highFilter: BiquadFilterNode;
  } | null = null;

  constructor(
    ctx: AudioContext,
    output: AudioNode,
    preset: CrowdVenuePreset = 'stadium'
  ) {
    this.ctx = ctx;
    this.output = output;
    this.preset = preset;
    this.noiseBuffer = createSoftNoiseBuffer(ctx, 3.4);
  }

  private scheduleTimer(fn: () => void, delayMs: number): void {
    if (this.disposed) return;
    const id = window.setTimeout(() => {
      this.pendingTimers.delete(id);
      if (!this.disposed) fn();
    }, delayMs);
    this.pendingTimers.add(id);
  }

  private tryReserveVoice(): boolean {
    if (this.disposed || this.activeVoices >= MAX_ACTIVE_VOICES) {
      return false;
    }
    this.activeVoices += 1;
    return true;
  }

  private releaseVoice(): void {
    this.activeVoices = Math.max(0, this.activeVoices - 1);
  }

  startBed(initialExcitement = 0.28): CrowdBedHandle {
    if (this.bed) {
      this.setBedExcitement(initialExcitement);
      return {
        setExcitement: (lvl, now) => this.setBedExcitement(lvl, now),
        stop: () => this.stopBed(),
      };
    }

    const now = this.ctx.currentTime;
    const bedGain = this.ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, now);
    bedGain.connect(this.output);

    const lowFilter = this.ctx.createBiquadFilter();
    lowFilter.type = 'bandpass';
    lowFilter.frequency.value =
      this.preset === 'indoor-range'
        ? 290
        : this.preset === 'velodrome'
          ? 360
          : 340;
    lowFilter.Q.value = 0.8;

    const highFilter = this.ctx.createBiquadFilter();
    highFilter.type = 'bandpass';
    highFilter.frequency.value =
      this.preset === 'indoor-range'
        ? 840
        : this.preset === 'velodrome'
          ? 1120
          : 1020;
    highFilter.Q.value = 1.05;

    const lowGain = this.ctx.createGain();
    lowGain.gain.value = 0.72;
    const highGain = this.ctx.createGain();
    highGain.gain.value = 0.34;

    const lowSrc = this.ctx.createBufferSource();
    lowSrc.buffer = this.noiseBuffer;
    lowSrc.loop = true;
    lowSrc.playbackRate.value = randRange(0.94, 1.04);

    const highSrc = this.ctx.createBufferSource();
    highSrc.buffer = this.noiseBuffer;
    highSrc.loop = true;
    highSrc.playbackRate.value = randRange(0.98, 1.09);

    // Dual asynchronous LFOs breathe subtle swell & tone shifts so the bed never sounds static.
    const lfoLow = this.ctx.createOscillator();
    lfoLow.type = 'sine';
    lfoLow.frequency.value = 0.17;
    const lfoLowDepth = this.ctx.createGain();
    lfoLowDepth.gain.value = 0.1;

    const lfoHigh = this.ctx.createOscillator();
    lfoHigh.type = 'sine';
    lfoHigh.frequency.value = 0.27;
    const lfoHighFreqDepth = this.ctx.createGain();
    lfoHighFreqDepth.gain.value = 140;

    lowSrc.connect(lowFilter).connect(lowGain).connect(bedGain);
    highSrc.connect(highFilter).connect(highGain).connect(bedGain);
    lfoLow.connect(lfoLowDepth).connect(lowGain.gain);
    lfoHigh.connect(lfoHighFreqDepth).connect(highFilter.frequency);

    lowSrc.start(now, randRange(0, 1.6));
    highSrc.start(now, randRange(1.2, 2.8));
    lfoLow.start(now);
    lfoHigh.start(now);

    this.bed = {
      lowSrc,
      highSrc,
      lfoLow,
      lfoHigh,
      bedGain,
      highGain,
      highFilter,
    };
    this.setBedExcitement(initialExcitement, now);

    return {
      setExcitement: (lvl, t) => this.setBedExcitement(lvl, t),
      stop: () => this.stopBed(),
    };
  }

  setBedExcitement(level: number, now = this.ctx.currentTime): void {
    if (!this.bed || this.disposed) return;
    const clamped = Math.max(0, Math.min(1, level));
    const baseMax =
      this.preset === 'indoor-range'
        ? 0.08
        : this.preset === 'velodrome'
          ? 0.22
          : this.preset === 'arena'
            ? 0.2
            : 0.24;
    const target = Math.max(0.0001, clamped * baseMax);
    this.bed.bedGain.gain.setTargetAtTime(target, now, 0.22);
    this.bed.highGain.gain.setTargetAtTime(0.24 + clamped * 0.48, now, 0.24);
    const freqBase =
      this.preset === 'indoor-range'
        ? 760
        : this.preset === 'velodrome'
          ? 960
          : 900;
    this.bed.highFilter.frequency.setTargetAtTime(
      freqBase + clamped * 520,
      now,
      0.26
    );
  }

  stopBed(): void {
    const b = this.bed;
    this.bed = null;
    if (!b) return;
    const now = this.ctx.currentTime;
    try {
      b.bedGain.gain.setTargetAtTime(0.0001, now, 0.08);
      b.lowSrc.stop(now + 0.18);
      b.highSrc.stop(now + 0.18);
      b.lfoLow.stop(now + 0.18);
      b.lfoHigh.stop(now + 0.18);
    } catch {
      // Ignore already-stopped nodes during unmount.
    }
  }

  playBurst(kind: CrowdBurstKind, intensity = 0.7): void {
    if (this.disposed) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBurstAt[kind] < MIN_BURST_INTERVAL_MS[kind]) {
      return;
    }
    this.lastBurstAt[kind] = nowMs;
    const scaled = Math.max(0.15, Math.min(1, intensity));

    if (kind === 'applause') {
      this.spawnApplauseCluster(scaled);
      return;
    }
    if (kind === 'cheer') {
      this.spawnCheerSwell(scaled);
      if (Math.random() < 0.48) {
        this.scheduleTimer(
          () => this.spawnApplauseCluster(scaled * 0.75),
          Math.round(randRange(110, 260))
        );
      }
      return;
    }
    if (kind === 'roar') {
      this.spawnCheerSwell(Math.min(1, scaled * 1.15), 2.1);
      this.scheduleTimer(() => this.spawnApplauseCluster(scaled), 140);
      this.scheduleTimer(
        () => this.spawnWhistleAccent(scaled * 0.65),
        Math.round(randRange(160, 420))
      );
      if (Math.random() < 0.75) {
        this.scheduleTimer(
          () => this.spawnShoutAccent(scaled * 0.8),
          Math.round(randRange(220, 620))
        );
      }
      return;
    }
    if (kind === 'whistle') {
      this.spawnWhistleAccent(scaled);
      return;
    }
    this.spawnShoutAccent(scaled);
  }

  private spawnApplauseCluster(intensity: number): void {
    if (!this.tryReserveVoice()) return;
    const now = this.ctx.currentTime;
    const duration = randRange(1.05, 1.85);
    const tapCount = this.preset === 'indoor-range' ? 6 : 9;

    const clusterGain = this.ctx.createGain();
    clusterGain.gain.setValueAtTime(0.0001, now);
    clusterGain.gain.linearRampToValueAtTime(0.12 * intensity, now + 0.1);
    clusterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.001, 0.055 * intensity),
      now + duration * 0.55
    );
    clusterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    clusterGain.connect(this.output);

    // Base textured clap body.
    const body = this.ctx.createBufferSource();
    body.buffer = this.noiseBuffer;
    body.playbackRate.value = randRange(0.92, 1.14);
    const bodyBp = this.ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.value = randRange(1150, 1750);
    bodyBp.Q.value = 0.85;
    body.connect(bodyBp).connect(clusterGain);
    body.start(now, randRange(0, 1.5));
    body.stop(now + duration + 0.04);

    // Individual irregular hand-clap transients for natural texture.
    for (let i = 0; i < tapCount; i++) {
      const offset = randRange(0.02, duration * 0.78);
      const tapGain = this.ctx.createGain();
      tapGain.gain.setValueAtTime(0.0001, now + offset);
      tapGain.gain.linearRampToValueAtTime(
        randRange(0.16, 0.34) * intensity,
        now + offset + 0.006
      );
      tapGain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.055);

      const tapBp = this.ctx.createBiquadFilter();
      tapBp.type = 'bandpass';
      tapBp.frequency.value = randRange(1250, 2650);
      tapBp.Q.value = randRange(1.4, 2.6);

      const tapSrc = this.ctx.createBufferSource();
      tapSrc.buffer = this.noiseBuffer;
      tapSrc.playbackRate.value = randRange(1.05, 1.45);
      tapSrc.connect(tapBp).connect(tapGain).connect(this.output);
      tapSrc.start(now + offset, randRange(0, 2.4));
      tapSrc.stop(now + offset + 0.07);
    }

    body.onended = () => {
      try {
        body.disconnect();
        bodyBp.disconnect();
        clusterGain.disconnect();
      } catch {
        // Already disconnected.
      }
      this.releaseVoice();
    };
  }

  private spawnCheerSwell(intensity: number, durationOverride?: number): void {
    if (!this.tryReserveVoice()) return;
    const now = this.ctx.currentTime;
    const duration = durationOverride ?? randRange(1.15, 1.8);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.24 * intensity, now + duration * 0.22);
    env.gain.linearRampToValueAtTime(0.17 * intensity, now + duration * 0.56);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    env.connect(this.output);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    const fStart = randRange(520, 740);
    const fPeak = randRange(1080, 1480);
    formant.frequency.setValueAtTime(fStart, now);
    formant.frequency.exponentialRampToValueAtTime(fPeak, now + duration * 0.35);
    formant.frequency.exponentialRampToValueAtTime(
      fStart * 0.9,
      now + duration * 0.95
    );
    formant.Q.value = randRange(0.9, 1.35);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = randRange(0.95, 1.12);
    src.connect(formant).connect(env);
    src.start(now, randRange(0, 1.4));
    src.stop(now + duration + 0.05);

    src.onended = () => {
      try {
        src.disconnect();
        formant.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      this.releaseVoice();
    };
  }

  private spawnWhistleAccent(intensity: number): void {
    if (this.preset === 'indoor-range') return;
    if (!this.tryReserveVoice()) return;
    const now = this.ctx.currentTime;
    const duration = randRange(0.18, 0.36);
    const pitch = randRange(1920, 2520);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.048 * intensity, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    env.connect(this.output);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.12, now + duration * 0.45);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.96, now + duration);

    const vibrato = this.ctx.createOscillator();
    vibrato.frequency.value = randRange(22, 31);
    const vibratoDepth = this.ctx.createGain();
    vibratoDepth.gain.value = 55;
    vibrato.connect(vibratoDepth).connect(osc.frequency);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = pitch;
    bp.Q.value = 3.2;

    osc.connect(bp).connect(env);
    osc.start(now);
    vibrato.start(now);
    osc.stop(now + duration + 0.02);
    vibrato.stop(now + duration + 0.02);

    osc.onended = () => {
      try {
        osc.disconnect();
        vibrato.disconnect();
        bp.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      this.releaseVoice();
    };
  }

  private spawnShoutAccent(intensity: number): void {
    if (!this.tryReserveVoice()) return;
    const now = this.ctx.currentTime;
    const duration = randRange(0.26, 0.46);
    const isDrop = Math.random() < 0.45;
    const fStart = isDrop ? randRange(1020, 1340) : randRange(540, 740);
    const fEnd = isDrop ? randRange(440, 620) : randRange(960, 1280);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11 * intensity, now + 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    env.connect(this.output);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(fStart, now);
    bp.frequency.exponentialRampToValueAtTime(fEnd, now + duration * 0.9);
    bp.Q.value = 2.4;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = randRange(0.95, 1.25);
    src.connect(bp).connect(env);
    src.start(now, randRange(0, 2.2));
    src.stop(now + duration + 0.03);

    src.onended = () => {
      try {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      this.releaseVoice();
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const id of this.pendingTimers) {
      window.clearTimeout(id);
    }
    this.pendingTimers.clear();
    this.stopBed();
  }
}
