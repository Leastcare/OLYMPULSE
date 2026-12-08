import {
  effectiveChannelGain,
  loadSharedAudioVolumes,
  subscribeSharedAudioVolumes,
} from '../services/audioPreferences';
import type { SharedAudioVolumes } from '../services/audioPreferences';
import { CrowdAudioSynthesizer } from '../services/crowdAudioSynthesizer';
import type { KeirinContactReason, KeirinEffortMode } from './types';

/**
 * Procedural Web Audio engine for Keirin Cycling (zero external audio dependencies,
 * single shared AudioContext, voice/rate guards, layered dynamic velodrome crowd).
 */
export class KeirinAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private crowdBus: GainNode | null = null;

  private crowdSynth: CrowdAudioSynthesizer | null = null;
  private lastSurgeMs = 0;

  private dernyOsc: OscillatorNode | null = null;
  private dernyGain: GainNode | null = null;

  private freewheelAccumSec = 0;
  private lastCollisionMs = 0;
  private volumes: SharedAudioVolumes = loadSharedAudioVolumes();
  private overrideMuted: boolean | null = null;
  private unsubscribeVolumes: (() => void) | null = null;
  private disposed = false;

  constructor() {
    this.unsubscribeVolumes = subscribeSharedAudioVolumes((next) => {
      this.volumes = next;
      this.overrideMuted = null;
      this.applyBusGains();
      if (this.isEffectivelyMuted()) {
        this.silenceContinuous();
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

        this.ctx = ctx;
        this.master = master;
        this.musicBus = musicBus;
        this.sfxBus = sfxBus;
        this.crowdBus = crowdBus;
        this.ensureBedsStarted();
        this.applyBusGains();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore if AudioContext is blocked by browser autoplay/WebView rules
    }
  }

  private ensureBedsStarted(): void {
    const ctx = this.ctx;
    const sfxBus = this.sfxBus;
    const crowdBus = this.crowdBus;
    if (!ctx || !sfxBus || !crowdBus) return;

    if (!this.crowdSynth) {
      this.crowdSynth = new CrowdAudioSynthesizer(ctx, crowdBus, 'velodrome');
      this.crowdSynth.startBed(0.24);
    }

    if (!this.dernyOsc) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 62;

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 210;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      osc.connect(lpf);
      lpf.connect(gain);
      gain.connect(sfxBus);
      osc.start();

      this.dernyOsc = osc;
      this.dernyGain = gain;
    }
  }

  public silenceContinuous(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.crowdSynth?.setBedExcitement(0, t);
    this.dernyGain?.gain.setTargetAtTime(0, t, 0.08);
  }

  public updateAmbience(params: {
    active: boolean;
    excitement: number;
    dernyActive: boolean;
    dernySpeedMps: number;
    effortMode: KeirinEffortMode;
    playerSpeedMps: number;
    dtSec: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || this.disposed || this.isEffectivelyMuted() || ctx.state !== 'running') {
      return;
    }
    const t = ctx.currentTime;

    if (!params.active) {
      this.silenceContinuous();
      return;
    }

    const level = Math.min(1, Math.max(0, params.excitement));
    this.crowdSynth?.setBedExcitement(0.22 + level * 0.72, t);

    const nowMs = performance.now();
    if (level > 0.62 && nowMs - this.lastSurgeMs > 2800) {
      this.lastSurgeMs = nowMs;
      const roll = Math.random();
      this.crowdSynth?.playBurst(
        roll < 0.3 ? 'whistle' : roll < 0.75 ? 'cheer' : 'applause',
        0.48 + level * 0.35
      );
    }

    if (this.dernyGain && this.dernyOsc) {
      const targetDerny = params.dernyActive ? 0.032 : 0;
      const targetFreq = 54 + Math.min(18, Math.max(0, params.dernySpeedMps)) * 1.9;
      this.dernyGain.gain.setTargetAtTime(targetDerny, t, 0.16);
      this.dernyOsc.frequency.setTargetAtTime(targetFreq, t, 0.16);
    }

    if (params.playerSpeedMps > 4.5) {
      if (params.effortMode === 'coast') {
        const clickHz = Math.min(18, Math.max(6, params.playerSpeedMps * 0.95));
        this.freewheelAccumSec += params.dtSec;
        if (this.freewheelAccumSec >= 1 / clickHz) {
          this.freewheelAccumSec = 0;
          this.playTinyTick(2400 + params.playerSpeedMps * 45, 0.014, 0.028);
        }
      } else if (params.effortMode === 'accelerate' || params.effortMode === 'sprint') {
        const tickHz = params.effortMode === 'sprint' ? 11 : 7.5;
        this.freewheelAccumSec += params.dtSec;
        if (this.freewheelAccumSec >= 1 / tickHz) {
          this.freewheelAccumSec = 0;
          this.playTinyTick(
            params.effortMode === 'sprint' ? 920 : 720,
            0.018,
            params.effortMode === 'sprint' ? 0.032 : 0.022
          );
        }
      }
    }
  }

  private playTinyTick(freq: number, durSec: number, level: number): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.isEffectivelyMuted() || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + durSec);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + durSec + 0.005);
  }

  public playUiCue(freq = 540): void {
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
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playCountdownStep(stepValue: number): void {
    this.unlock();
    const freq = stepValue <= 1 ? 660 : 520;
    this.playUiCue(freq);
  }

  public playStartSignal(): void {
    this.unlock();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;

    for (const f of [587.33, 880]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.3);
    }
    this.crowdSynth?.playBurst('cheer', 0.52);
  }

  public playLapBell(): void {
    this.unlock();
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;

    for (const strikeOffset of [0, 0.16]) {
      for (const [freq, amp] of [
        [1320, 0.11],
        [2645, 0.06],
        [3980, 0.035],
      ] as const) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + strikeOffset);
        g.gain.setValueAtTime(amp, t + strikeOffset);
        g.gain.exponentialRampToValueAtTime(0.0008, t + strikeOffset + 0.55);
        osc.connect(g);
        g.connect(bus);
        osc.start(t + strikeOffset);
        osc.stop(t + strikeOffset + 0.58);
      }
    }
    this.crowdSynth?.playBurst('roar', 0.85);
  }

  public playDernyExitCue(): void {
    this.playUiCue(620);
    this.crowdSynth?.playBurst('applause', 0.62);
  }

  public playCollision(reason: KeirinContactReason, severity: number): void {
    const now = performance.now();
    if (now - this.lastCollisionMs < 240) return;
    this.lastCollisionMs = now;
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.isEffectivelyMuted() || ctx.state !== 'running') return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = reason === 'rear-wheel' ? 145 : 195;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(65, t + 0.11);
    const vol = Math.min(0.14, 0.05 + severity * 0.08);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + 0.13);

    if (severity > 0.45) {
      this.crowdSynth?.playBurst('react', 0.55);
    }
  }

  public playFinish(playerRank: number): void {
    this.unlock();
    const ctx = this.ctx;
    const musicBus = this.musicBus;
    if (!ctx || !musicBus || this.isEffectivelyMuted()) return;
    const t = ctx.currentTime;

    if (playerRank === 1) {
      this.crowdSynth?.playBurst('roar', 0.96);
    } else if (playerRank <= 3) {
      this.crowdSynth?.playBurst('cheer', 0.84);
      this.crowdSynth?.playBurst('applause', 0.78);
    } else {
      this.crowdSynth?.playBurst('applause', 0.65);
    }

    const notes =
      playerRank === 1 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const startAt = t + idx * 0.09;
      osc.frequency.setValueAtTime(freq, startAt);
      g.gain.setValueAtTime(0.085, startAt);
      g.gain.exponentialRampToValueAtTime(0.0008, startAt + 0.38);
      osc.connect(g);
      g.connect(musicBus);
      osc.start(startAt);
      osc.stop(startAt + 0.4);
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeVolumes?.();
    this.unsubscribeVolumes = null;
    this.crowdSynth?.dispose();
    this.crowdSynth = null;
    try {
      this.dernyOsc?.stop();
    } catch {
      // Ignore if already stopped
    }
    this.dernyOsc = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
