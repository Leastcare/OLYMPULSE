/**
 * M7 boxing audio: Web Audio mixer (master / music / sfx / crowd buses into a limiter), lazily decoded CC0 /
 * public-domain samples (Kenney, Wikimedia Commons; see BOXING_M7_ASSET_MANIFEST.md), procedural entrance
 * themes, crowd ambience and the announcer (browser speech synthesis, free, no recordings).
 * The AudioContext is created on the first user gesture (browser autoplay rules). Voices are capped;
 * the same sample cannot retrigger within 30 ms. Everything is released on `dispose`.
 */
import { THEMES, ThemePlayer } from './boxingMusic.ts';
import type { ThemeId } from './boxingMusic.ts';

import { SAMPLE_URLS } from './boxingAudioFiles.ts';
import {
  DEFAULT_SHARED_AUDIO_VOLUMES,
  loadSharedAudioVolumes,
  saveSharedAudioVolumes,
  subscribeSharedAudioVolumes,
} from '../services/audioPreferences.ts';
import type { SharedAudioVolumes } from '../services/audioPreferences.ts';
import { CrowdAudioSynthesizer } from '../services/crowdAudioSynthesizer.ts';

export type Bus = 'music' | 'sfx' | 'crowd';
export type VolumeSettings = SharedAudioVolumes;
export const DEFAULT_VOLUMES: VolumeSettings = DEFAULT_SHARED_AUDIO_VOLUMES;

const MAX_VOICES = 14;

export const loadVolumes = (): VolumeSettings => loadSharedAudioVolumes();

export class BoxingAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buses: Partial<Record<Bus, GainNode>> = {};
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly lastPlayed = new Map<string, number>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private noise: AudioBuffer | null = null;
  private theme: { id: ThemeId; player: ThemePlayer } | null = null;
  private ambience: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private crowdSynth: CrowdAudioSynthesizer | null = null;
  private crowdVariantIdx = 0;
  private ambienceLevel = 0;
  private disposed = false;
  private unsubscribeVolumes: (() => void) | null = null;
  volumes: VolumeSettings = loadVolumes();
  /** Counters for tests / stats. */
  readonly played: Record<string, number> = {};
  announced: string[] = [];

  constructor() {
    this.unsubscribeVolumes = subscribeSharedAudioVolumes((next) => {
      this.volumes = { ...next };
      this.applyVolumes();
    });
  }

  /** Create / resume the AudioContext. Call from a user gesture (click, key, touch). */
  unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 8;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      limiter.connect(ctx.destination);
      const master = ctx.createGain();
      master.connect(limiter);
      for (const b of ['music', 'sfx', 'crowd'] satisfies Bus[]) {
        const g = ctx.createGain();
        g.connect(master);
        this.buses[b] = g;
      }
      // shared white-noise buffer for drums and crowd murmur
      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const ch = noise.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      this.noise = noise;
      this.ctx = ctx;
      this.master = master;
      const crowdBus = this.buses.crowd;
      if (crowdBus) {
        this.crowdSynth = new CrowdAudioSynthesizer(ctx, crowdBus, 'arena');
      }
      this.applyVolumes();
      // warm the most used samples
      for (const n of ['punch_jab_light', 'punch_straight_cross', 'punch_body', 'punch_on_glove_guard', 'swing_jab_cloth', 'bell_strike_single_a', 'crowd_applause_hall']) void this.buffer(n);
      if (this.ambienceLevel > 0) this.crowd(this.ambienceLevel);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  setVolumes(v: Partial<VolumeSettings>): void {
    this.volumes = saveSharedAudioVolumes({ ...this.volumes, ...v });
    this.applyVolumes();
    if (this.volumes.muted) window.speechSynthesis?.cancel();
  }

  private applyVolumes(): void {
    const c = this.ctx;
    if (!c || !this.master) return;
    const v = this.volumes;
    const t = c.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : v.master, t, 0.05);
    this.buses.music?.gain.setTargetAtTime(v.music, t, 0.05);
    this.buses.sfx?.gain.setTargetAtTime(v.sfx, t, 0.05);
    this.buses.crowd?.gain.setTargetAtTime(v.crowd, t, 0.05);
  }

  private buffer(name: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(name);
    if (!p) {
      const url = SAMPLE_URLS[name];
      const ctx = this.ctx;
      p = url && ctx
        ? fetch(url.startsWith('data:') ? url : `${url}${url.includes('?') ? '&' : '?'}v=m7r1`)
            .then((r) => r.arrayBuffer())
            .then((b) => ctx.decodeAudioData(b))
            .catch(() => null)
        : Promise.resolve(null);
      if (ctx) this.buffers.set(name, p);
    }
    return p;
  }

  /** Play a sample on a bus. Voice-limited; ignored until unlocked. */
  play(name: string, opts: { bus?: Bus; gain?: number; rate?: number; offset?: number; duration?: number } = {}): void {
    const c = this.ctx;
    if (!c || this.disposed) return;
    const now = c.currentTime;
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < 0.03) return;
    if (this.voices.size >= MAX_VOICES) return;
    this.lastPlayed.set(name, now);
    this.played[name] = (this.played[name] ?? 0) + 1;
    void this.buffer(name).then((buf) => {
      if (!buf || !this.ctx || this.disposed) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opts.rate ?? 1;
      const g = this.ctx.createGain();
      g.gain.value = opts.gain ?? 1;
      const bus = this.buses[opts.bus ?? 'sfx'];
      if (!bus) return;
      src.connect(g).connect(bus);
      this.voices.add(src);
      src.onended = () => this.voices.delete(src);
      if (opts.duration) src.start(0, opts.offset ?? 0, opts.duration);
      else src.start(0, opts.offset ?? 0);
    });
  }

  /** Short synthesised UI tone (original): 'error' = low buzz, 'tick' = click. */
  beep(kind: 'error' | 'tick'): void {
    const c = this.ctx;
    const bus = this.buses.sfx;
    if (!c || !bus || this.disposed) return;
    const now = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = kind === 'error' ? 'square' : 'triangle';
    o.frequency.setValueAtTime(kind === 'error' ? 150 : 1200, now);
    if (kind === 'error') o.frequency.linearRampToValueAtTime(110, now + 0.18);
    g.gain.setValueAtTime(kind === 'error' ? 0.18 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + (kind === 'error' ? 0.22 : 0.05));
    o.connect(g).connect(bus);
    o.start(now);
    o.stop(now + 0.25);
    this.played[`beep:${kind}`] = (this.played[`beep:${kind}`] ?? 0) + 1;
  }

  /** Walkout theme by character (null = fade out). Only one theme plays at a time. */
  music(id: ThemeId | null): void {
    if (this.theme && this.theme.id === id) return;
    this.theme?.player.stop(1.6);
    this.theme = null;
    const c = this.ctx;
    const bus = this.buses.music;
    if (!id || !c || !bus || !this.noise) return;
    const player = new ThemePlayer(c, bus, THEMES[id], this.noise);
    player.start(1.0);
    this.theme = { id, player };
    this.played[`theme:${id}`] = (this.played[`theme:${id}`] ?? 0) + 1;
  }

  get currentTheme(): ThemeId | null {
    return this.theme?.id ?? null;
  }

  /** Crowd ambience level 0..1 (looping applause hall + breathing arena bed). */
  crowd(level: number): void {
    this.ambienceLevel = Math.max(0, Math.min(1, level));
    const c = this.ctx;
    const bus = this.buses.crowd;
    if (!c || !bus) return;
    this.crowdSynth?.startBed(this.ambienceLevel);
    this.crowdSynth?.setBedExcitement(this.ambienceLevel, c.currentTime);
    if (!this.ambience) {
      void this.buffer('crowd_applause_hall').then((buf) => {
        if (!buf || !this.ctx || this.ambience || this.disposed) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = this.ctx.createGain();
        g.gain.value = 0;
        src.connect(g).connect(bus);
        src.start();
        this.ambience = { src, gain: g };
        g.gain.setTargetAtTime(0.15 + this.ambienceLevel * 0.55, this.ctx.currentTime, 0.6);
      });
      return;
    }
    this.ambience.gain.gain.setTargetAtTime(0.15 + this.ambienceLevel * 0.55, c.currentTime, 0.6);
  }

  /** Varied crowd reaction layered over the arena ambience. */
  cheer(kind: 'cheer' | 'gasp' | 'applause'): void {
    this.crowdVariantIdx = (this.crowdVariantIdx + 1) % 6;
    const rateJitter = 0.94 + ((this.crowdVariantIdx * 3) % 13) * 0.01;
    if (kind === 'gasp') {
      this.play('crowd_gasp_ohh', { bus: 'crowd', gain: 2.2, rate: rateJitter, duration: 2.5 });
      this.crowdSynth?.playBurst('react', 0.72);
    } else if (kind === 'cheer') {
      this.play('crowd_cheer_hurray', { bus: 'crowd', gain: 0.72, rate: rateJitter, duration: 4 });
      this.crowdSynth?.playBurst(this.crowdVariantIdx % 3 === 0 ? 'whistle' : 'cheer', 0.75);
    } else {
      const sample = this.crowdVariantIdx % 2 === 0 ? 'crowd_applause_burst_b' : 'crowd_applause_burst_a';
      this.play(sample, { bus: 'crowd', gain: 0.8, rate: rateJitter, duration: 5 });
      this.crowdSynth?.playBurst('applause', 0.7);
    }
  }

  /** Announcer line via the browser's speech synthesis (if available); respects mute / volume. */
  announce(text: string): void {
    this.announced.push(text);
    if (this.announced.length > 40) this.announced.shift();
    const synth = window.speechSynthesis;
    if (!synth || this.volumes.muted || !text) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.92;
      u.pitch = 0.75;
      u.volume = Math.min(1, this.volumes.master * this.volumes.sfx);
      synth.cancel();
      synth.speak(u);
    } catch {
      // speech unavailable: the caption still shows the line
    }
  }

  /** Pause / resume (game pause, tab hidden). */
  suspend(on: boolean): void {
    const c = this.ctx;
    if (!c) return;
    if (on) void c.suspend();
    else void c.resume();
    if (on) window.speechSynthesis?.pause();
    else window.speechSynthesis?.resume();
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribeVolumes?.();
    this.unsubscribeVolumes = null;
    this.crowdSynth?.dispose();
    this.crowdSynth = null;
    this.theme?.player.stop(0.05);
    this.theme = null;
    try {
      this.ambience?.src.stop();
    } catch {
      // not started
    }
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {
        // already ended
      }
    }
    this.voices.clear();
    window.speechSynthesis?.cancel();
    void this.ctx?.close();
    this.ctx = null;
  }
}

