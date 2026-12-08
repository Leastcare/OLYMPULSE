/**
 * Scene event and lighting types shared by the controller, the arena, the audio router and their tests
 * (pure: no three.js import, so the router can be unit-tested in Node).
 */
import type { HitEvent } from './boxingCombat.ts';
import type { MatchEvent, MatchResult } from './boxingMatch.ts';
import type { PunchType } from './boxerAttack.ts';

type BoxerCorner = 'red' | 'blue';

export type LightingState = 'select' | 'stadium' | 'walkout-red' | 'walkout-blue' | 'fight' | 'break' | 'knockdown' | 'ko' | 'ceremony';

/** M7 scene events for audio / HUD. */
export type SceneEvent =
  | { type: 'hit'; hit: HitEvent; /** defender health after the hit */ defenderHealth: number }
  | { type: 'knockdown'; corner: BoxerCorner }
  | { type: 'getup'; corner: BoxerCorner }
  | { type: 'count'; n: number }
  | { type: 'break' }
  | { type: 'swing'; corner: BoxerCorner; heavy: boolean }
  | { type: 'step'; corner: BoxerCorner | 'ref' }
  | { type: 'match'; event: MatchEvent; round: number; rounds: number; result: MatchResult | null }
  | { type: 'miss'; corner: BoxerCorner; punch: PunchType; inRange: boolean }
  | { type: 'evade'; corner: BoxerCorner; kind: 'dodge' | 'weave' }
  | { type: 'rope'; corner: BoxerCorner; depth: number }
  | { type: 'recovery'; corner: BoxerCorner; event: 'start' | 'lift' | 'miss' | 'locked' | 'success' };

/** Audio hooks the cinematics call. */
export type StageAudio = {
  music: (theme: string | null) => void;
  sfx: (name: string) => void;
  announce: (text: string) => void;
  crowd: (level: number) => void;
};
