/**
 * M7: connects scene events (real hits, knockdowns, counts, match flow, footsteps, recovery) and cinematic cues
 * to the audio system. Impact sounds are only played for registered contacts; swings play when the glove
 * accelerates (start of the active window). Structural types keep it unit-testable without three.js / WebAudio.
 */
import type { LightingState, SceneEvent, StageAudio } from './boxingEvents.ts';
import { THEMES } from './boxingMusic.ts';
import type { ThemeId } from './boxingMusic.ts';

export type AudioOut = {
  play: (name: string, opts?: { bus?: 'music' | 'sfx' | 'crowd'; gain?: number; rate?: number; offset?: number; duration?: number }) => void;
  cheer: (kind: 'cheer' | 'gasp' | 'applause') => void;
  crowd: (level: number) => void;
  announce: (text: string) => void;
  music: (id: ThemeId | null) => void;
  beep: (kind: 'error' | 'tick') => void;
};

export type AudioScene = {
  onEvent: (fn: (e: SceneEvent) => void) => () => void;
  arena: { cheer: (amount: number) => void; setLighting: (s: LightingState) => void };
  stageAudio: StageAudio;
};

const isTheme = (v: string): v is ThemeId => v in THEMES;

/** Sample for a punch contact (only real hits produce impact sounds). `n` rotates variants. */
export const impactSample = (punch: string, zone: string, guarded: boolean, heavy: boolean, knockdown: boolean, n = 0): string => {
  if (knockdown) return 'punch_knockout_heavy';
  if (guarded) {
    if (heavy) return 'block_heavy_punch';
    if (zone === 'body') return 'block_body';
    return ['punch_on_glove_guard', 'block_parry_deflect', 'block_high_guard'][n % 3] ?? 'punch_on_glove_guard';
  }
  if (zone === 'body') return heavy || punch === 'hook' ? 'punch_body' : n % 2 ? 'punch_combo_variant' : 'punch_body';
  if (punch === 'hook') return 'punch_hook_left';
  if (punch === 'uppercut') return 'punch_uppercut';
  if (punch === 'cross') return heavy ? 'punch_jab_heavy' : n % 3 === 2 ? 'punch_combo_variant' : 'punch_straight_cross';
  return heavy ? 'punch_jab_heavy' : 'punch_jab_light';
};

export const connectBoxingAudio = (c: AudioScene, audio: AudioOut): (() => void) => {
  let stepAlt = 0;
  let variant = 0;
  // combination detection: 3+ landed (unguarded) punches by the same boxer within 1.6 s
  const combo: Record<'red' | 'blue', number[]> = { red: [], blue: [] };
  /** near-knockout crowd reaction: once per boxer per round */
  const nearKO = new Set<string>();
  let round = 0;
  c.stageAudio = {
    music: (theme) => audio.music(theme && isTheme(theme) ? theme : null),
    sfx: (name) => {
      if (name === 'fanfare') audio.play('sting_victory', { gain: 0.9 });
      else if (name === 'rope') audio.play('swing_fast_cloth', { gain: 0.35, rate: 0.7 });
      else if (name === 'glove-touch') audio.play('block_glove_to_glove', { gain: 0.8 });
      else if (name === 'medal') audio.play('fanfare_medal_ceremony', { bus: 'music', gain: 0.9, offset: 2.8, duration: 26 });
      else if (name === 'bell') audio.play('bell_strike_single_a', { gain: 0.9 });
      else if (name === 'ko-sting') audio.play('sting_knockout', { gain: 0.9 });
      else if (name === 'win') audio.play('announcer_you_win', { gain: 1 });
      else if (name === 'lose') audio.play('announcer_you_lose', { gain: 1 });
      else if (name === 'unlock') audio.play('ui_achievement_unlock', { gain: 0.8 });
      else if (name === 'scores') audio.play('ui_score_update', { gain: 0.8 });
      else audio.play(name);
    },
    announce: (text) => audio.announce(text),
    crowd: (level) => {
      audio.crowd(level);
      if (level >= 0.95) audio.cheer('cheer');
    },
  };
  const off = c.onEvent((e: SceneEvent) => {
    switch (e.type) {
      case 'swing':
        audio.play(e.heavy ? 'swing_heavy_cloth' : 'swing_jab_cloth', { gain: 0.45, rate: 0.93 + ((variant++ * 37) % 14) / 100 });
        break;
      case 'hit': {
        const h = e.hit;
        variant++;
        audio.play(impactSample(h.punch, h.zone, h.guarded, h.heavy, h.reaction === 'down', variant), { gain: h.guarded ? 0.7 : 0.6 + h.quality * 0.4, rate: 0.95 + ((variant * 53) % 11) / 100 });
        if (!h.guarded) {
          const list = combo[h.attacker];
          list.push(h.time);
          while (list.length && h.time - (list[0] ?? 0) > 1.6) list.shift();
          if (list.length >= 3) {
            list.length = 0;
            c.arena.cheer(0.7);
            audio.cheer('cheer');
          }
        }
        if (!h.guarded && h.zone === 'body' && (h.reaction === 'stagger' || h.punch === 'hook')) {
          // body shot that folds the opponent: stumble thud + pain grunt (a different cut each time)
          audio.play('knockdown_stumble', { gain: 0.7 });
          audio.play('vocal_pain_grunts_male', { gain: 0.5, offset: ((variant * 3.7) % 24) + 0.5, duration: 0.7 });
        } else if (!h.guarded && (h.reaction === 'stagger' || h.heavy)) {
          c.arena.cheer(0.45);
          audio.play('vocal_grunt_pain_short', { gain: 0.6 });
        }
        if (!h.guarded && h.reaction !== 'down') {
          // near knockout: the crowd senses it (health is visible on the HUD)
          const key = `${round}-${h.defender}`;
          if (h.damage > 0 && !nearKO.has(key) && e.defenderHealth < 25) {
            nearKO.add(key);
            audio.cheer('gasp');
            c.arena.cheer(0.9);
          }
        }
        break;
      }
      case 'miss':
        break;
      case 'evade':
        audio.play(e.kind === 'dodge' ? 'swing_fast_cloth' : 'footwork_step_b', { gain: e.kind === 'dodge' ? 0.3 : 0.45, rate: e.kind === 'dodge' ? 1.25 : 0.85 });
        break;
      case 'rope':
        audio.play('block_body', { gain: Math.min(0.8, 0.35 + e.depth * 3), rate: 0.55 });
        audio.play('swing_heavy_cloth', { gain: 0.22, rate: 0.6 });
        break;
      case 'knockdown':
        audio.play('knockdown_body_fall', { gain: 1 });
        audio.play('knockdown_heavy_thud', { gain: 0.9 });
        audio.play('ui_knockdown_indicator', { gain: 0.6 });
        audio.cheer('gasp');
        c.arena.cheer(1);
        c.arena.setLighting('knockdown');
        break;
      case 'recovery':
        if (e.event === 'start') audio.play('vocal_recovery_breathing', { gain: 6, offset: 5.3, duration: 4.5 });
        else if (e.event === 'lift') audio.play('ui_score_update', { gain: 0.8, rate: 1.2 });
        else if (e.event === 'miss') audio.beep('error');
        else if (e.event === 'success') {
          audio.play('ui_fighter_ready', { gain: 0.7 });
          audio.cheer('cheer');
        }
        break;
      case 'getup':
        audio.cheer('applause');
        c.arena.setLighting('fight');
        break;
      case 'count':
        audio.play(`count_${String(e.n).padStart(2, '0')}`, { gain: 1 });
        break;
      case 'break':
        audio.play('block_glove_to_glove', { gain: 0.7 });
        audio.announce('Break!');
        break;
      case 'step':
        stepAlt = (stepAlt + 1) % 3;
        audio.play(['footwork_step_a', 'footwork_step_b', 'footwork_step_c'][stepAlt] ?? 'footwork_step_a', { gain: e.corner === 'ref' ? 0.2 : 0.3 });
        break;
      case 'match':
        if (e.event === 'roundStarted') {
          round = e.round;
          audio.play('ui_round_transition', { gain: 0.7 });
          if (e.round === e.rounds && e.rounds > 1) audio.play('announcer_final_round');
          else audio.announce(`Round ${e.round}`);
          c.arena.setLighting('fight');
          audio.crowd(0.45);
        } else if (e.event === 'fightStarted') {
          audio.play('bell_strike_single_a', { gain: 1 });
          audio.play('announcer_fight', { gain: 1 });
        } else if (e.event === 'tenSeconds') {
          audio.play('round_warning_signal', { gain: 0.9 });
        } else if (e.event === 'roundEnded') {
          audio.play('bell_strike_single_b', { gain: 1 });
          audio.cheer('applause');
        } else if (e.event === 'breakStarted') {
          c.arena.setLighting('break');
          audio.crowd(0.3);
        } else if (e.event === 'matchEnded') {
          audio.play('bell_strike_single_a', { gain: 1 });
          if (e.result?.method === 'KO') audio.play('sting_knockout', { gain: 0.9 });
          audio.cheer('cheer');
          c.arena.setLighting(e.result?.method === 'KO' ? 'ko' : 'ceremony');
          // a winner who took no damage at all: the arcade "flawless" call
          const w = e.result?.winner;
          if (w && e.result && e.result.stats[w].reduce((s, r) => s + r.damageTaken, 0) === 0) audio.play('announcer_flawless_victory', { gain: 1 });
        } else if (e.event === 'resultShown') {
          audio.play('ui_match_result', { gain: 0.7 });
        }
        break;
      default:
        break;
    }
  });
  return off;
};
