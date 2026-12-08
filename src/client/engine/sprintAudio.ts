import {
  effectiveChannelGain,
  loadSharedAudioVolumes,
  subscribeSharedAudioVolumes,
} from '../services/audioPreferences';
import type { SharedAudioVolumes } from '../services/audioPreferences';
import { CrowdAudioSynthesizer } from '../services/crowdAudioSynthesizer';
import type { CountdownStep, RacePhase, TimingGrade } from '../types/sprint';

const ANNOUNCER_PHRASES: Partial<Record<CountdownStep, string>> = {
  '3': 'Three',
  '2': 'Two',
  '1': 'One',
  set: 'Set',
};

const pickBroadcastVoice = (
  voices: readonly SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null => {
  if (voices.length === 0) return null;
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : voices;
  const preferred =
    pool.find((v) =>
      /natural|neural|google|microsoft|daniel|guy|ryan|aria|samantha/i.test(
        v.name
      )
    ) ?? pool[0];
  return preferred ?? null;
};

/**
 * Procedural Web Audio engine for 100m Dash (zero external audio dependencies,
 * single shared AudioContext, rate-guarded footsteps & dynamic crowd audio).
 */
export class SprintAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private crowdBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private crowdSynth: CrowdAudioSynthesizer | null = null;
  private lastCheerBurstMs = 0;

  private footstepAccumSec = 0;
  private volumes: SharedAudioVolumes = loadSharedAudioVolumes();
  private overrideMuted: boolean | null = null;
  private unsubscribeVolumes: (() => void) | null = null;
  private disposed = false;
  private lastSpokenKey = '';
  private cachedVoice: SpeechSynthesisVoice | null = null;

  constructor() {
    this.unsubscribeVolumes = subscribeSharedAudioVolumes((next) => {
      this.volumes = next;
      this.overrideMuted = null;
      this.applyBusGains();
      if (this.isEffectivelyMuted()) {
        this.silenceContinuous();
        this.cancelSpeech();
      }
    });
  }

  private isEffectivelyMuted(): boolean {
    return this.overrideMuted ?? this.volumes.muted;
  }

  private applyBusGains(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const eff = this.isEffectivelyMuted()
      ? { ...this.volumes, muted: true }
      : this.volumes;
    this.master?.gain.setTargetAtTime(eff.muted ? 0 : 1, t, 0.04);
    this.musicBus?.gain.setTargetAtTime(effectiveChannelGain(eff, 'music'), t, 0.04);
    this.sfxBus?.gain.setTargetAtTime(effectiveChannelGain(eff, 'sfx'), t, 0.04);
    this.crowdBus?.gain.setTargetAtTime(effectiveChannelGain(eff, 'crowd'), t, 0.04);
  }

  public setMuted(muted: boolean): void {
    this.overrideMuted = muted;
    this.applyBusGains();
    if (muted) {
      this.silenceContinuous();
      this.cancelSpeech();
    }
  }

  public unlock(): void {
    if (this.disposed || typeof window === 'undefined' || !('AudioContext' in window)) {
      return;
    }
    try {
      if (!this.ctx) {
        const ctx = new window.AudioContext();
        const master = ctx.createGain();
        master.connect(ctx.destination);

        const musicBus = ctx.createGain();
        musicBus.connect(master);
        const sfxBus = ctx.createGain();
        sfxBus.connect(master);
        const crowdBus = ctx.createGain();
        crowdBus.connect(master);

        const len = Math.floor(ctx.sampleRate * 2.0);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        this.ctx = ctx;
        this.master = master;
        this.musicBus = musicBus;
        this.sfxBus = sfxBus;
        this.crowdBus = crowdBus;
        this.noiseBuffer = buf;
        this.crowdSynth = new CrowdAudioSynthesizer(ctx, crowdBus, 'stadium');
        this.crowdSynth.startBed(0.18);
        this.applyBusGains();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Audio optional in sandboxed WebViews
    }
  }

  public silenceContinuous(): void {
    if (!this.ctx || !this.crowdSynth) return;
    this.crowdSynth.setBedExcitement(0);
  }

  public updateAmbience(params: {
    active: boolean;
    phase: RacePhase;
    velocityMps: number;
    stumbling: boolean;
    playerFinished: boolean;
    dtSec: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || this.disposed || this.isEffectivelyMuted() || ctx.state !== 'running') {
      return;
    }
    if (!params.active) {
      this.silenceContinuous();
      return;
    }

    const excitement = params.playerFinished
      ? 0.92
      : params.phase === 'finish'
        ? 0.82
        : params.phase === 'drive'
          ? 0.48
          : 0.28;

    this.crowdSynth?.setBedExcitement(excitement);

    // Dynamic spectator encouragement swells during late drive / home straight.
    const nowMs = performance.now();
    if (
      !params.playerFinished &&
      (params.phase === 'finish' || (params.phase === 'drive' && params.velocityMps > 7.5)) &&
      nowMs - this.lastCheerBurstMs > (params.phase === 'finish' ? 2400 : 4200)
    ) {
      this.lastCheerBurstMs = nowMs;
      const roll = Math.random();
      if (params.phase === 'finish') {
        this.crowdSynth?.playBurst(roll < 0.35 ? 'whistle' : 'cheer', 0.65);
      } else {
        this.crowdSynth?.playBurst(roll < 0.5 ? 'applause' : 'react', 0.42);
      }
    }

    if (!params.playerFinished && !params.stumbling && params.velocityMps > 0.9) {
      const stepHz = Math.min(5.2, Math.max(2.1, 1.6 + params.velocityMps * 0.72));
      this.footstepAccumSec += params.dtSec;
      if (this.footstepAccumSec >= 1 / stepHz) {
        this.footstepAccumSec = 0;
        this.playFootstep(params.velocityMps);
      }
    }
  }

  private playFootstep(velocityMps: number): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    const buf = this.noiseBuffer;
    if (!ctx || !bus || !buf || this.isEffectivelyMuted() || ctx.state !== 'running') return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340 + Math.min(4, velocityMps) * 45;
    filter.Q.value = 1.6;

    const g = ctx.createGain();
    const level = Math.min(0.055, 0.022 + velocityMps * 0.006);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);

    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    src.start(t, Math.random() * 0.6, 0.06);
  }

  public playUiCue(freq = 480): void {
    this.unlock();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public cancelSpeech(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore WebView speech errors
    }
  }

  public resetSpeechState(): void {
    this.lastSpokenKey = '';
    this.cancelSpeech();
  }

  private speakBroadcast(
    phrase: string,
    dedupKey: string,
    rate: number,
    pitch: number
  ): void {
    if (
      this.isEffectivelyMuted() ||
      this.disposed ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }
    if (this.lastSpokenKey === dedupKey) {
      return;
    }
    this.lastSpokenKey = dedupKey;
    try {
      const synth = window.speechSynthesis;
      if (!this.cachedVoice) {
        this.cachedVoice = pickBroadcastVoice(synth.getVoices());
      }
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(phrase);
      if (this.cachedVoice) {
        utterance.voice = this.cachedVoice;
        utterance.lang = this.cachedVoice.lang;
      } else {
        utterance.lang = 'en-US';
      }
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.volume = Math.min(1, this.volumes.master * this.volumes.sfx);
      synth.speak(utterance);
    } catch {
      // Speech synthesis optional in headless/sandboxed WebViews
    }
  }

  public playCountdownStep(isSet: boolean): void {
    this.unlock();
    this.playUiCue(isSet ? 640 : 500);
    if (isSet) {
      this.crowdSynth?.setBedExcitement(0.14);
    }
  }

  public playCountdownVoice(raceId: string, step: CountdownStep): void {
    const phrase = ANNOUNCER_PHRASES[step];
    if (!phrase) return;
    this.speakBroadcast(
      phrase,
      `${raceId}:${step}`,
      step === 'set' ? 1.04 : 1.08,
      step === 'set' ? 1.02 : 0.96
    );
  }

  public playGoVoice(raceId: string): void {
    this.speakBroadcast('Go!', `${raceId}:go`, 1.18, 1.12);
  }

  public playStartingPistol(): void {
    this.unlock();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    const buf = this.noiseBuffer;
    if (!ctx || !bus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;

    for (const [delay, amp] of [
      [0, 0.26],
      [0.09, 0.08],
    ] as const) {
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const hpf = ctx.createBiquadFilter();
        hpf.type = 'bandpass';
        hpf.frequency.value = delay === 0 ? 1550 : 950;
        hpf.Q.value = 0.65;

        const g = ctx.createGain();
        g.gain.setValueAtTime(amp, t + delay);
        g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.16);
        src.connect(hpf);
        hpf.connect(g);
        g.connect(bus);
        src.start(t + delay, 0, 0.18);
      }
    }

    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(190, t);
    thump.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    tg.gain.setValueAtTime(0.19, t);
    tg.gain.exponentialRampToValueAtTime(0.0008, t + 0.13);
    thump.connect(tg);
    tg.connect(bus);
    thump.start(t);
    thump.stop(t + 0.14);

    // Stadium start roar
    this.crowdSynth?.playBurst('cheer', 0.55);
  }

  public playFalseStartRecall(): void {
    this.unlock();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;

    for (const offset of [0, 0.14]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(175, t + offset);
      g.gain.setValueAtTime(0.09, t + offset);
      g.gain.exponentialRampToValueAtTime(0.0008, t + offset + 0.11);
      osc.connect(g);
      g.connect(bus);
      osc.start(t + offset);
      osc.stop(t + offset + 0.12);
    }
    this.crowdSynth?.playBurst('react', 0.65);
  }

  public playReactionFeedback(grade: TimingGrade | null): void {
    const freq = grade === 'perfect' ? 740 : grade === 'good' ? 560 : 320;
    this.playUiCue(freq);
  }

  public playBurstCue(grade: TimingGrade | null): void {
    const freq = grade === 'perfect' ? 880 : grade === 'good' ? 660 : 360;
    this.playUiCue(freq);
  }

  public playFinishReaction(rank: number): void {
    this.unlock();
    const ctx = this.ctx;
    const musicBus = this.musicBus;
    if (!ctx || !musicBus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;

    if (rank === 1) {
      this.crowdSynth?.playBurst('roar', 0.98);
    } else if (rank <= 3) {
      this.crowdSynth?.playBurst('cheer', 0.85);
      this.crowdSynth?.playBurst('applause', 0.78);
    } else {
      this.crowdSynth?.playBurst('applause', 0.65);
    }

    const chord =
      rank === 1 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const at = t + idx * 0.08;
      osc.frequency.setValueAtTime(freq, at);
      g.gain.setValueAtTime(0.085, at);
      g.gain.exponentialRampToValueAtTime(0.0008, at + 0.36);
      osc.connect(g);
      g.connect(musicBus);
      osc.start(at);
      osc.stop(at + 0.38);
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeVolumes?.();
    this.unsubscribeVolumes = null;
    this.cancelSpeech();
    this.crowdSynth?.dispose();
    this.crowdSynth = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
