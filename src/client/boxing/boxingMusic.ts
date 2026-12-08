/**
 * M7 entrance music: original, procedurally synthesised themes (Web Audio oscillators and noise, no samples,
 * no copyrighted melodies). Each character gets its own tempo, scale, drum groove, bass line, lead
 * instrument and melody, so walkouts sound distinct and the same theme returns every time.
 * One scheduler per playing theme (lookahead timer), stopped and released on `stop`.
 */
export type ThemeId = 'marcus' | 'liam' | 'santa' | 'viking' | 'queen' | 'toddler';

type Lead = { wave: OscillatorType; cutoff: number; attack: number; release: number; octave: number; detune?: number; gain: number };

export type Theme = {
  bpm: number;
  /** MIDI root note and scale intervals. */
  root: number;
  scale: number[];
  /** 16-step patterns: 1 = hit. */
  kick: number[];
  snare: number[];
  hat: number[];
  /** Bass: scale degree per 8th note (-1 = rest), 16 entries (2 bars). */
  bass: number[];
  /** Melody: scale degree per 8th note (-1 = rest), 32 entries (4 bars). */
  melody: number[];
  lead: Lead;
  /** Sustained pad chord degrees (optional). */
  pad?: number[];
  /** Low drone on the root (Nordic / regal colour). */
  drone?: boolean;
  /** Sleigh-bell style jingle on the hats. */
  bells?: boolean;
  /** Snare replaced by a deep tom. */
  toms?: boolean;
};

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PENTA = [0, 2, 4, 7, 9];

export const THEMES: Record<ThemeId, Theme> = {
  // heavy, half-time anthem
  marcus: {
    bpm: 92, root: 45, scale: MINOR,
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1], hat: [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    bass: [0, -1, 0, -1, 0, 0, -1, 3, 5, -1, 5, -1, 4, -1, 3, -1],
    melody: [7, -1, 7, 9, 10, -1, 9, 7, 5, -1, -1, 3, 4, -1, 5, -1, 7, -1, 7, 9, 10, -1, 12, 10, 9, -1, 7, -1, 7, -1, -1, -1],
    lead: { wave: 'sawtooth', cutoff: 1800, attack: 0.01, release: 0.25, octave: 1, detune: 8, gain: 0.12 },
    pad: [0, 2, 4],
  },
  // fast, bright arpeggios
  liam: {
    bpm: 132, root: 50, scale: MINOR,
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    bass: [0, 0, 7, 0, 5, 5, 7, 5, 3, 3, 7, 3, 4, 4, 6, 4],
    melody: [0, 2, 4, 7, 9, 7, 4, 2, 0, 2, 4, 7, 11, 9, 7, 4, 3, 5, 7, 10, 12, 10, 7, 5, 4, 6, 8, 11, 13, 11, 8, 6],
    lead: { wave: 'square', cutoff: 3200, attack: 0.005, release: 0.12, octave: 1, gain: 0.07 },
  },
  // festive, bells, swing feel
  santa: {
    bpm: 118, root: 55, scale: MAJOR,
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    bass: [0, -1, 4, -1, 3, -1, 4, -1, 5, -1, 4, -1, 1, -1, 4, -1],
    melody: [4, 4, 5, -1, 4, 2, 0, -1, 1, 2, 3, 4, 2, -1, -1, -1, 4, 4, 5, -1, 7, 5, 4, -1, 3, 2, 1, 2, 0, -1, -1, -1],
    lead: { wave: 'triangle', cutoff: 6000, attack: 0.003, release: 0.4, octave: 2, gain: 0.16 },
    bells: true,
  },
  // Nordic: deep toms, drone, dorian horn line
  viking: {
    bpm: 80, root: 38, scale: DORIAN,
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0], hat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [0, -1, -1, -1, 0, -1, -1, -1, 3, -1, -1, -1, 4, -1, 3, -1],
    melody: [7, -1, -1, 8, 9, -1, 7, -1, 5, -1, 4, -1, 2, -1, -1, -1, 7, -1, -1, 9, 11, -1, 9, -1, 8, -1, 7, -1, 7, -1, -1, -1],
    lead: { wave: 'sawtooth', cutoff: 900, attack: 0.08, release: 0.6, octave: 1, detune: 12, gain: 0.14 },
    drone: true,
    toms: true,
  },
  // regal: slow timpani, string pad, stately melody
  queen: {
    bpm: 72, root: 48, scale: MAJOR,
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [0, -1, -1, -1, 4, -1, -1, -1, 5, -1, -1, -1, 3, -1, 4, -1],
    melody: [7, -1, 9, 11, 12, -1, -1, -1, 11, -1, 9, -1, 7, -1, -1, -1, 9, -1, 11, 12, 14, -1, 12, -1, 11, -1, 9, 11, 7, -1, -1, -1],
    lead: { wave: 'triangle', cutoff: 4000, attack: 0.04, release: 0.8, octave: 1, gain: 0.15 },
    pad: [0, 2, 4, 7],
    drone: true,
    toms: true,
  },
  // toy piano and xylophone, bouncy
  toddler: {
    bpm: 140, root: 60, scale: PENTA,
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0], hat: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    bass: [0, -1, 2, -1, 3, -1, 2, -1, 0, -1, 4, -1, 3, -1, 1, -1],
    melody: [0, 1, 2, 4, 3, 2, 1, -1, 2, 3, 4, 6, 5, 4, 3, -1, 4, 4, 3, 3, 2, 2, 1, 1, 0, 2, 4, 7, 5, -1, 0, -1],
    lead: { wave: 'sine', cutoff: 8000, attack: 0.002, release: 0.18, octave: 1, gain: 0.2 },
  },
};

const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Note frequency for a scale degree (degrees beyond the scale wrap into higher octaves). */
export const degreeHz = (t: Theme, degree: number, octave = 0): number => {
  const n = t.scale.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return midiHz(t.root + (t.scale[idx] ?? 0) + 12 * (oct + octave));
};

/** Plays one theme into `out` until stopped. */
export class ThemePlayer {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly theme: Theme;
  private readonly noise: AudioBuffer;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private readonly voices = new Set<AudioScheduledSourceNode>();
  private padNodes: OscillatorNode[] = [];
  /** Steps scheduled so far (tests / stats). */
  scheduled = 0;

  constructor(ctx: AudioContext, destination: AudioNode, theme: Theme, noise: AudioBuffer) {
    this.ctx = ctx;
    this.theme = theme;
    this.noise = noise;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(destination);
  }

  start(fadeIn = 1.2): void {
    if (this.timer !== null) return;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(0, now);
    this.out.gain.linearRampToValueAtTime(1, now + fadeIn);
    this.nextTime = now + 0.06;
    this.startPad();
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  /** Fade out and release everything after the fade. */
  stop(fadeOut = 1.5): void {
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fadeOut);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    window.setTimeout(() => {
      for (const v of this.voices) {
        try {
          v.stop();
        } catch {
          // already stopped
        }
      }
      for (const p of this.padNodes) {
        try {
          p.stop();
        } catch {
          // already stopped
        }
      }
      this.padNodes = [];
      this.voices.clear();
      this.out.disconnect();
    }, (fadeOut + 0.2) * 1000);
  }

  get playing(): boolean {
    return this.timer !== null;
  }

  private startPad(): void {
    const t = this.theme;
    const now = this.ctx.currentTime;
    const notes: number[] = [];
    if (t.drone) notes.push(degreeHz(t, 0, -1), degreeHz(t, 4, -1));
    if (t.pad) for (const d of t.pad) notes.push(degreeHz(t, d, 0));
    for (const [i, f] of notes.entries()) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (i % 2 ? 6 : -6);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = t.drone && i < 2 ? 400 : 1100;
      const g = this.ctx.createGain();
      g.gain.value = (t.drone && i < 2 ? 0.05 : 0.025);
      o.connect(flt).connect(g).connect(this.out);
      o.start(now);
      this.padNodes.push(o);
    }
  }

  private schedule(): void {
    const sixteenth = 60 / this.theme.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += sixteenth;
      this.step++;
      this.scheduled++;
    }
  }

  private track(n: AudioScheduledSourceNode): void {
    this.voices.add(n);
    n.onended = () => this.voices.delete(n);
  }

  private tone(freq: number, at: number, dur: number, lead: Lead): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = lead.wave;
    o.frequency.value = freq;
    if (lead.detune) o.detune.value = lead.detune;
    const flt = c.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = lead.cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(lead.gain, at + lead.attack);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur + lead.release);
    o.connect(flt).connect(g).connect(this.out);
    o.start(at);
    o.stop(at + dur + lead.release + 0.05);
    this.track(o);
  }

  private noiseHit(at: number, dur: number, type: BiquadFilterType, freq: number, gain: number): void {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const flt = c.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    src.connect(flt).connect(g).connect(this.out);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.02);
    this.track(src);
  }

  private drum(at: number, from: number, to: number, dur: number, gain: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur * 0.6);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g).connect(this.out);
    o.start(at);
    o.stop(at + dur + 0.02);
    this.track(o);
  }

  private playStep(step: number, at: number): void {
    const t = this.theme;
    const s16 = step % 16;
    const eighth = step % 2 === 0;
    const sixteenth = 60 / t.bpm / 4;
    if (t.kick[s16]) this.drum(at, 140, 45, 0.32, 0.55);
    if (t.snare[s16]) {
      if (t.toms) this.drum(at, 120, 70, 0.4, 0.35);
      else this.noiseHit(at, 0.18, 'bandpass', 1800, 0.35);
    }
    if (t.hat[s16]) {
      if (t.bells) {
        this.noiseHit(at, 0.12, 'highpass', 7500, 0.12);
        this.tone(degreeHz(t, 9, 2), at, 0.04, { wave: 'sine', cutoff: 12000, attack: 0.001, release: 0.12, octave: 0, gain: 0.03 });
      } else this.noiseHit(at, 0.05, 'highpass', 8000, 0.09);
    }
    if (eighth) {
      const i8 = Math.floor(step / 2);
      const b = t.bass[i8 % t.bass.length] ?? -1;
      if (b >= 0) this.tone(degreeHz(t, b, -1), at, sixteenth * 1.7, { wave: 'sawtooth', cutoff: 380, attack: 0.005, release: 0.08, octave: -1, gain: 0.16 });
      const m = t.melody[i8 % t.melody.length] ?? -1;
      if (m >= 0) this.tone(degreeHz(t, m, t.lead.octave), at, sixteenth * 1.6, t.lead);
    }
  }
}
