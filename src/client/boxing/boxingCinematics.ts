import * as THREE from 'three';
import { ARENA, CANVAS_Y, NEUTRAL_CORNERS, announceSpot, pathLength, pointAt } from './arenaLayout.ts';
import type { P3 } from './arenaLayout.ts';
import type { BoxingArena, LightingState } from './buildBoxingArena.ts';
import type { CameraDirector } from './boxingCameraDirector.ts';
import type { WalkoutStyle } from './boxingRoster.ts';
import { Timeline } from './boxingTimeline.ts';
import type { GestureKind } from './boxerProcedural.ts';

/**
 * M7 cinematics: pre-match (stadium shot, two distinct walkouts with physical ring entry, referee
 * instructions), and the helpers the endings / podium reuse. Fighters always travel along real paths
 * (tunnel -> aisle -> steps -> apron -> through the held-open ropes -> corner); nothing teleports.
 * Every sequence is a Timeline, so skipping lands on exactly the same end state.
 */
type Corner = 'red' | 'blue';

export type StageActor = {
  readonly corner: Corner | 'ref';
  readonly name: string;
  readonly walkout: WalkoutStyle;
  /** Entrance theme id (boxingMusic.ts), '' for none. */
  readonly theme: string;
  /** Uniform model scale (walk clip stride scales with it). */
  readonly scale: number;
  setPose: (x: number, y: number, z: number, yaw: number) => void;
  pose: () => { x: number; y: number; z: number; yaw: number };
  play: (clip: string, speed?: number, fade?: number) => void;
  setVisible: (v: boolean) => void;
  /** M7 refinement: toddler hop gait (phase 0..1, null = stop), arm gesture layer, own victory / defeat. */
  hop?: (phase: number | null) => void;
  gesture?: (kind: GestureKind) => void;
  /** Character-specific celebration (clip + gesture, toddler hops in place). */
  celebrate?: () => void;
  /** Defeated reaction (head down, disappointed). */
  defeat?: () => void;
  /** Stop any gesture / in-place hop (back to plain clips). */
  calm?: () => void;
  /** Head height above its feet (m), for camera framing. */
  readonly height: number;
};

import type { StageAudio } from './boxingEvents.ts';
export type { StageAudio } from './boxingEvents.ts';

export type StageApi = {
  red: StageActor;
  blue: StageActor;
  referee: StageActor | null;
  director: CameraDirector;
  arena: BoxingArena;
  /** Rope opening on a side (0..3 = +X, -X, +Z, -Z). */
  spreadRopes: (side: number, along: number, amount: number) => void;
  audio: StageAudio;
  caption: (text: string) => void;
};

/** Walk clip stride at scale 1 (m/s, measured offline from the stance foot: boxer-anims-walk.meta.json). */
export const WALK_STRIDE_MPS = 1.4672;
export const WALK_SPEED = 1.25;
/** Toddler hop: distance covered per hop (m). */
export const HOP_LENGTH_M = 0.62;

const v3 = (p: P3, dy = 0): THREE.Vector3 => new THREE.Vector3(p.x, p.y + dy, p.z);

const smoothYaw = (from: number, to: number, k: number): number => {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + d * k;
};

/**
 * Walk an actor along a polyline at `speed`, starting at t0. Returns the arrival time. `from` = true starts
 * the path wherever the actor actually is when the walk begins (paths built ahead of time stay continuous).
 */
export const walkPath = (tl: Timeline, a: StageActor, pts: readonly P3[], t0: number, speed = WALK_SPEED, from = false, gait: 'walk' | 'hop' = 'walk'): number => {
  const planned = from ? [a.pose(), ...pts] : [...pts];
  const dur = Math.max(0.2, pathLength(planned) / speed);
  let path: P3[] = planned;
  let len = pathLength(path);
  let yaw = 0;
  tl.at(t0, () => {
    if (from) {
      path = [a.pose(), ...pts];
      len = pathLength(path);
    }
    yaw = a.pose().yaw;
    if (gait === 'hop' && a.hop) {
      // toddler: excited bunny hops along the route (crouch / spring / land, arms up)
      a.play('idle', 1, 0.2);
      a.gesture?.('cheer');
    } else a.play('walk', speed / (WALK_STRIDE_MPS * a.scale), 0.25);
  });
  tl.during(t0, t0 + dur, (u, dt) => {
    const { p, yaw: heading } = pointAt(path, u * len);
    if (gait === 'hop' && a.hop) a.hop(u >= 1 ? null : (u * len) / HOP_LENGTH_M);
    yaw = dt > 0 ? smoothYaw(yaw, heading, 1 - Math.exp(-8 * dt)) : heading;
    a.setPose(p.x, p.y, p.z, yaw);
  });
  return t0 + dur;
};

/** Turn in place to face a point over `dur` seconds. */
export const faceTowards = (tl: Timeline, a: StageActor, x: number, z: number, t0: number, dur = 0.5): number => {
  let from = 0;
  tl.at(t0, () => {
    from = a.pose().yaw;
  });
  tl.during(t0, t0 + dur, (u) => {
    const p = a.pose();
    const want = Math.atan2(x - p.x, z - p.z);
    a.setPose(p.x, p.y, p.z, smoothYaw(from, want, u));
  });
  return t0 + dur;
};

/**
 * Ring entry: from the apron, crouch and duck between the 2nd and 3rd rope (held open), straighten up inside.
 * Mirrors for the exit with `out = true`.
 */
export const throughRopes = (tl: Timeline, api: StageApi, a: StageActor, corner: Corner, t0: number, out = false): number => {
  const L = ARENA[corner];
  const sideIndex = L.side > 0 ? 2 : 3;
  const outside = { x: L.aisleX, y: CANVAS_Y, z: L.side * 3.45 };
  const inside = { x: L.aisleX, y: CANVAS_Y, z: L.side * 2.72 };
  const from = out ? inside : outside;
  const to = out ? outside : inside;
  const dur = 1.5;
  tl.at(t0, () => {
    a.play('crouch', 1.1, 0.25);
    api.audio.sfx('rope');
  });
  tl.during(t0, t0 + dur, (u) => {
    // ropes open while the boxer is low, close behind
    api.spreadRopes(sideIndex, L.aisleX, Math.sin(Math.PI * Math.min(1, u * 1.1)));
    const k = Math.min(1, Math.max(0, (u - 0.15) / 0.7));
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    a.setPose(from.x + (to.x - from.x) * k, CANVAS_Y, from.z + (to.z - from.z) * k, yaw);
  });
  tl.at(t0 + dur, () => {
    api.spreadRopes(sideIndex, L.aisleX, 0);
    a.play('idle', 1, 0.3);
  });
  return t0 + dur;
};

/** Personality gesture at the crowd stop (and how long it lasts). */
const GESTURE: Record<WalkoutStyle, { clip: string; speed: number; dur: number; caption: string }> = {
  pro: { clip: 'warmup', speed: 1.2, dur: 2.6, caption: 'shadow-boxes for the crowd' },
  showman: { clip: 'taunt', speed: 1, dur: 2.6, caption: 'taunts the crowd' },
  festive: { clip: 'celebrate', speed: 1, dur: 2.4, caption: 'waves a festive greeting' },
  warrior: { clip: 'taunt', speed: 0.8, dur: 2.8, caption: 'lets out a battle roar' },
  regal: { clip: 'idle', speed: 0.6, dur: 2.4, caption: 'acknowledges her subjects' },
  toddler: { clip: 'idle', speed: 1, dur: 2.4, caption: 'bounces with excitement' },
};

const walkoutOf = (tl: Timeline, api: StageApi, corner: Corner, t0: number): number => {
  const L = ARENA[corner];
  const a = api[corner];
  const g = GESTURE[a.walkout];
  const lighting: LightingState = corner === 'red' ? 'walkout-red' : 'walkout-blue';
  const head = () => {
    const p = a.pose();
    return new THREE.Vector3(p.x, p.y + a.height * 0.85, p.z);
  };
  const start = L.walkout[0] ?? L.tunnel;
  let t = t0;
  tl.mark(t, `${corner}-walkout`);
  tl.at(t, () => {
    a.setVisible(true);
    a.setPose(start.x, start.y, start.z + L.side * 1.2, L.side > 0 ? Math.PI : 0);
    a.play('idle', 1, 0);
    api.arena.setLighting(lighting);
    api.arena.aimSpots(v3(L.tunnel, 1), v3(L.tunnel, 1));
    api.audio.music(a.theme || null);
    api.audio.announce(`${corner === 'red' ? 'In the red corner' : 'And in the blue corner'}... ${a.name}!`);
    api.caption(`${corner === 'red' ? 'Red corner' : 'Blue corner'}: ${a.name}`);
    api.director.set('tunnel', {
      kind: 'static',
      pos: new THREE.Vector3(L.aisleX - 3.2 * L.side, 2.1, L.tunnel.z - L.side * 5.5),
      target: new THREE.Vector3(L.aisleX, 1.5, L.tunnel.z),
      fov: 42,
    }, 0.9);
    api.arena.cheer(0.6);
  });
  // out of the tunnel to the crowd stop (front tracking shot)
  const toStop = [{ x: start.x, y: 0, z: start.z + L.side * 1.2 }, L.crowdStop];
  t = walkPath(tl, a, toStop, t + 1.6, WALK_SPEED, false, a.walkout === 'toddler' ? 'hop' : 'walk');
  tl.at(t - pathLength(toStop) / WALK_SPEED + 0.8, () =>
    api.director.set('track-front', { kind: 'track', follow: head, offset: new THREE.Vector3(1.1 * L.side, 0.25, -3.4 * L.side), lookOffset: new THREE.Vector3(0, -0.15, 0), fov: 40, rate: 3 }, 1.2)
  );
  // crowd interaction: face the stands, personality gesture
  t = faceTowards(tl, a, L.aisleX + 8 * L.side, L.crowdStop.z, t, 0.6);
  tl.at(t, () => {
    if (a.walkout === 'toddler' && a.celebrate) a.celebrate();
    else a.play(g.clip, g.speed, 0.3);
    api.caption(`${a.name} ${g.caption}`);
    api.arena.cheer(0.8);
    api.audio.crowd(1);
  });
  t += g.dur;
  const gait = a.walkout === 'toddler' ? 'hop' : 'walk';
  if (gait === 'hop') tl.at(t, () => a.calm?.());
  // down the aisle, up the steps (side tracking shot)
  const rest = [L.crowdStop, ...L.walkout.slice(2)];
  tl.at(t, () => api.director.set('track-side', { kind: 'track', follow: head, offset: new THREE.Vector3(3.6 * L.side, 0.5, -0.8 * L.side), fov: 38, rate: 3 }, 1));
  t = walkPath(tl, a, rest, t, WALK_SPEED * 0.95, false, gait);
  if (gait === 'hop') tl.at(t, () => a.calm?.());
  tl.at(t, () =>
    api.director.set('ring-approach', {
      kind: 'static',
      // from inside the ring, looking out at the entry point (clear of the corner posts)
      pos: new THREE.Vector3(L.aisleX - 1.9 * L.side, CANVAS_Y + 1.35, L.side * 0.7),
      target: new THREE.Vector3(L.aisleX, CANVAS_Y + 0.9, L.side * 3.2),
      fov: 44,
    }, 0.8)
  );
  t = throughRopes(tl, api, a, corner, t + 0.1);
  // to the own corner, acknowledge the crowd (low-angle shot)
  const inside = { x: L.aisleX, y: CANVAS_Y, z: L.side * 2.72 };
  t = walkPath(tl, a, [inside, L.corner], t, 0.9, false, gait);
  t = faceTowards(tl, a, 0, 0, t, 0.5);
  tl.at(t, () => {
    if (gait === 'hop' && a.celebrate) a.celebrate();
    else a.play('celebrate', 1, 0.3);
    api.arena.cheer(1);
    api.audio.crowd(1);
    api.director.set('low-angle', {
      kind: 'static',
      pos: new THREE.Vector3(L.corner.x * 0.35, CANVAS_Y + 0.35, L.corner.z * 0.35),
      target: new THREE.Vector3(L.corner.x, CANVAS_Y + a.height * 0.95, L.corner.z),
      fov: 46,
    }, 0.7);
  });
  t += 2.6;
  tl.at(t, () => {
    a.calm?.();
    a.play('idle', 1, 0.4);
    api.audio.music(null);
    api.arena.aimSpots(null, null);
  });
  // follow spots stay on the walking boxer for the whole walkout
  tl.during(t0 + 0.2, t, () => {
    const h = head();
    api.arena.aimSpots(h, h);
  });
  return t;
};

export type PreMatchInfo = { title: string; subtitle: string };

/** Full pre-match presentation. Ends with both boxers at their opening marks and the referee clear. */
export const buildPreMatch = (api: StageApi, info: PreMatchInfo): Timeline => {
  const tl = new Timeline();
  const { red, blue, referee } = api;
  // hidden until they walk out; referee waits in the ring centre
  tl.mark(0, 'stadium');
  tl.at(0, () => {
    red.setVisible(false);
    blue.setVisible(false);
    if (referee) {
      referee.setVisible(true);
      referee.setPose(0, CANVAS_Y, 0, Math.PI / 2);
      referee.play('idle', 0.7, 0);
    }
    api.arena.setLighting('stadium');
    api.arena.setBoard(info.title, info.subtitle);
    api.arena.aimSpots(null, null);
    api.audio.crowd(0.7);
    api.audio.sfx('fanfare');
    api.caption(info.subtitle);
    api.director.set('stadium', {
      kind: 'dolly',
      from: { pos: new THREE.Vector3(-14, 15, 24), target: new THREE.Vector3(0, 2, 0), fov: 50 },
      to: { pos: new THREE.Vector3(12, 7.5, 13), target: new THREE.Vector3(0, 1.6, 0), fov: 42 },
      duration: 5.2,
    }, 0);
  });
  let t = 5.4;
  t = walkoutOf(tl, api, 'red', t);
  t = walkoutOf(tl, api, 'blue', t + 0.4);
  // referee instructions: both to the centre, glove touch, back to the marks
  tl.mark(t, 'instructions');
  tl.at(t, () => {
    api.arena.setLighting('fight');
    api.caption('The referee gives the final instructions');
    api.audio.announce('Protect yourselves at all times. Touch gloves.');
    api.director.set('ring-wide', { kind: 'static', pos: new THREE.Vector3(0.4, CANVAS_Y + 2.6, 6.2), target: new THREE.Vector3(0, CANVAS_Y + 1.2, 0), fov: 42 }, 1);
  });
  const rc = ARENA.red.corner;
  const bc = ARENA.blue.corner;
  const tr = walkPath(tl, red, [rc, { x: 0.42, y: CANVAS_Y, z: 0.05 }], t + 0.2, 0.9);
  const tb = walkPath(tl, blue, [bc, { x: -0.42, y: CANVAS_Y, z: -0.05 }], t + 0.2, 0.9);
  if (referee) {
    const tRef = walkPath(tl, referee, [{ x: 0, y: CANVAS_Y, z: 0 }, { x: 0, y: CANVAS_Y, z: 0.85 }], t + 0.1, 0.8);
    faceTowards(tl, referee, 0, 0, tRef, 0.4);
  }
  t = Math.max(tr, tb);
  t = faceTowards(tl, red, -0.42, 0, t, 0.3);
  faceTowards(tl, blue, 0.42, 0, t - 0.3, 0.3);
  tl.at(t, () => {
    red.play('jab', 0.45, 0.2);
    blue.play('jab', 0.45, 0.2);
    api.audio.sfx('glove-touch');
    api.caption('Glove touch');
  });
  t += 1.2;
  // back to the opening marks (+-1.2 m), referee steps out to a neutral corner
  const tr2 = walkPath(tl, red, [{ x: 0.42, y: CANVAS_Y, z: 0.05 }, { x: 1.2, y: CANVAS_Y, z: 0 }], t, 0.8);
  const tb2 = walkPath(tl, blue, [{ x: -0.42, y: CANVAS_Y, z: -0.05 }, { x: -1.2, y: CANVAS_Y, z: 0 }], t, 0.8);
  const nc = NEUTRAL_CORNERS[0] ?? { x: 2.5, y: CANVAS_Y, z: -2.5 };
  const tref = referee ? walkPath(tl, referee, [{ x: 0, y: CANVAS_Y, z: 0.85 }, { x: nc.x * 0.75, y: CANVAS_Y, z: 1.1 }], t, 1.1) : t;
  t = Math.max(tr2, tb2, tref);
  faceTowards(tl, red, -1.2, 0, t, 0.3);
  faceTowards(tl, blue, 1.2, 0, t, 0.3);
  tl.at(t + 0.3, () => {
    red.play('idle', 1, 0.3);
    blue.play('idle', 1, 0.3);
    referee?.play('idle', 0.7, 0.3);
    api.caption('');
  });
  tl.during(t + 0.3, t + 0.31, () => undefined);
  return tl;
};

// ---------------------------------------------------------------------------------------------------------
// Endings

export type EndingInfo = {
  /** Corner announced as the winner (draws: the boxer who advances on countback, or null in free play). */
  winner: Corner | null;
  method: 'KO' | 'decision' | 'draw';
  /** Announcer wording, e.g. 'by knockout', 'by unanimous decision'. */
  wording: string;
  /** Countback advance line for draws ('' if none). */
  countback: string;
};

/** Ring exit for the loser: corner -> through the ropes -> steps -> aisle -> into the tunnel (then hidden). */
export const exitRing = (tl: Timeline, api: StageApi, a: StageActor, corner: Corner, t0: number): number => {
  const L = ARENA[corner];
  const inside = { x: L.aisleX, y: CANVAS_Y, z: L.side * 2.72 };
  let t = walkPath(tl, a, [inside], t0, 0.8, true);
  t = faceTowards(tl, a, L.aisleX, L.side * 4, t, 0.4);
  t = throughRopes(tl, api, a, corner, t, true);
  const back = [...L.walkout].reverse();
  t = walkPath(tl, a, back, t, 1.0);
  t = walkPath(tl, a, [L.walkout[0] ?? L.tunnel, { x: L.aisleX, y: 0, z: L.tunnel.z + L.side * 0.6 }], t, 1.0);
  tl.at(t, () => a.setVisible(false));
  return t;
};

export const buildEnding = (api: StageApi, info: EndingInfo): Timeline => {
  const tl = new Timeline();
  const { referee } = api;
  const winner = info.winner ? api[info.winner] : null;
  const loserCorner: Corner | null = info.winner ? (info.winner === 'red' ? 'blue' : 'red') : null;
  const loser = loserCorner ? api[loserCorner] : null;
  const centre = announceSpot(info.method === 'KO' && loser ? loser.pose() : null);
  let t: number;
  tl.mark(0, info.method === 'KO' ? 'knockout' : 'final-bell');
  if (info.method === 'KO' && loser) {
    // camera on the downed boxer, referee waves it off
    tl.at(0, () => {
      api.arena.setLighting('ko');
      api.audio.sfx('ko-sting');
      api.caption('Knockout!');
      const p = loser.pose();
      api.director.set('knockdown', { kind: 'static', pos: new THREE.Vector3(p.x + 1.6, p.y + 0.9, p.z + 1.9), target: new THREE.Vector3(p.x, p.y + 0.3, p.z), fov: 40 }, 0.6);
      // the loser stays on the canvas in the KO pose already playing
    });
    if (referee) {
      tl.at(0.3, () => referee.play('ref_separate', 1.2, 0.2));
    }
    t = 2.4;
    if (winner) {
      tl.at(0.8, () => {
        // first reaction: arms up in disbelief (the full celebration waits for the official decision)
        winner.play('idle', 1, 0.3);
        winner.gesture?.('arms-up');
        api.arena.cheer(1);
        api.audio.crowd(1);
      });
      tl.at(2.2, () => winner.gesture?.('none'));
    }
  } else {
    // final bell: stop, referee separates, both to their corners, wait for the cards
    tl.at(0, () => {
      api.audio.sfx('bell');
      api.caption('Final bell');
      api.arena.setLighting('ceremony');
      api.director.set('ring-wide', { kind: 'static', pos: new THREE.Vector3(0.5, CANVAS_Y + 2.8, 6.4), target: new THREE.Vector3(0, CANVAS_Y + 1.1, 0), fov: 44 }, 0.8);
      referee?.play('ref_separate', 1.2, 0.2);
      api.red.play('exhausted', 1, 0.4);
      api.blue.play('exhausted', 1, 0.4);
    });
    const tr = walkPath(tl, api.red, [ARENA.red.corner], 1.0, 0.8, true);
    const tb = walkPath(tl, api.blue, [ARENA.blue.corner], 1.0, 0.8, true);
    t = Math.max(tr, tb);
    faceTowards(tl, api.red, 0, 0, t, 0.4);
    faceTowards(tl, api.blue, 0, 0, t, 0.4);
    tl.mark(t, 'scorecards');
    tl.at(t, () => {
      api.red.play('idle', 0.8, 0.4);
      api.blue.play('idle', 0.8, 0.4);
      api.caption("The judges' scorecards");
      api.audio.announce("Ladies and gentlemen, we go to the judges' scorecards.");
    });
    t += 4.5;
  }
  // winner to the centre with the referee: arm raised, announcement
  tl.mark(t, 'announcement');
  const tw = winner ? walkPath(tl, winner, [centre], t, 0.9, true) : t;
  const tref = referee ? walkPath(tl, referee, [{ x: centre.x + 0.55, y: CANVAS_Y, z: centre.z }], t, 1.0, true) : t;
  t = Math.max(tw, tref, t + 0.5);
  if (winner) faceTowards(tl, winner, 0, 6, t, 0.4);
  if (referee) faceTowards(tl, referee, 0, 6, t, 0.4);
  tl.at(t + 0.4, () => {
    const line = info.method === 'draw'
      ? `This bout is scored a draw.${info.countback ? ` ${info.countback}` : ''}`
      : `The winner ${info.wording}... ${winner?.name ?? ''}!`;
    api.caption(line);
    api.audio.announce(line);
    // the player is always the red corner: victory / defeat call (Kenney announcer)
    if (info.winner) api.audio.sfx(info.winner === 'red' ? 'win' : 'lose');
    if (winner && info.method !== 'draw') {
      // the official decision: the referee raises the winner's arm (winner's left, referee's right)
      winner.play('idle', 0.8, 0.3);
      winner.gesture?.('raise-left');
      referee?.play('idle', 0.7, 0.3);
      referee?.gesture?.('raise-right');
      api.arena.cheer(1);
      api.audio.crowd(1);
    } else if (winner && info.countback) {
      // drawn bout, countback decides who advances: a modest acknowledgement, no celebration
      winner.play('idle', 0.8, 0.3);
    }
    const p = winner ? winner.pose() : centre;
    api.director.set('winner', { kind: 'orbit', centre: new THREE.Vector3(p.x, p.y + 1.25, p.z), radius: 3.4, height: 0.2, speed: 0.18, angle: 0.2, fov: 40 }, 1);
  });
  // after the official moment: the winner's own celebration + victory theme (decisions and KOs, never draws)
  tl.mark(t + 3.4, 'celebration');
  tl.at(t + 3.4, () => {
    if (!winner || info.method === 'draw') return;
    referee?.gesture?.('none');
    referee?.play('happy_idle', 0.35, 0.4);
    winner.gesture?.('none');
    if (winner.celebrate) winner.celebrate();
    else winner.play('celebrate', 1, 0.3);
    api.audio.music(winner.theme || null);
  });
  // the referee steps back out of the winner's shot (walks, then a calm neutral stance)
  if (referee) {
    const tr2 = walkPath(tl, referee, [{ x: 1.75, y: CANVAS_Y, z: -0.9 }], t + 3.5, 0.9, true);
    faceTowards(tl, referee, 0, 0.6, tr2, 0.4);
    tl.at(tr2 + 0.4, () => referee.play('happy_idle', 0.35, 0.4));
  }
  // loser: disappointment, then leaves the ring physically
  if (loser && loserCorner && info.method !== 'draw') {
    if (info.method === 'KO') {
      tl.at(t - 0.5, () => loser.play('get_up', 0.9, 0.3));
      tl.at(t + 2.2, () => (loser.defeat ? loser.defeat() : loser.play('unsteady', 0.8, 0.4)));
    } else {
      tl.at(t + 0.4, () => (loser.defeat ? loser.defeat() : loser.play('exhausted', 0.8, 0.5)));
    }
    exitRing(tl, api, loser, loserCorner, t + 5.5);
  }
  tl.at(t + 12.5, () => api.audio.music(null));
  tl.during(t + 6.5, t + 13, () => undefined);
  return tl;
};

// ---------------------------------------------------------------------------------------------------------
// Medal ceremony

export type PodiumActors = { gold: StageActor; silver: StageActor; bronzeA: StageActor; bronzeB: StageActor };
export type PodiumHooks = {
  /** Hang a medal on an actor (gold/silver/bronze). */
  medal: (who: StageActor, kind: 'gold' | 'silver' | 'bronze') => void;
  /** Podium top heights (m above the canvas): gold, silver, bronze. */
  heights: { gold: number; silver: number; bronze: number };
};

/** Podium spots on the canvas (x positions), facing the main camera side (+Z). */
export const PODIUM_SPOTS = { gold: 0, silver: -1.15, bronzeA: 1.05, bronzeB: 1.75 };

export const buildPodium = (api: StageApi, who: PodiumActors, hooks: PodiumHooks): Timeline => {
  const tl = new Timeline();
  const place = (a: StageActor, x: number, h: number) => a.setPose(x, CANVAS_Y + h, 0, 0);
  tl.mark(0, 'ceremony');
  tl.at(0, () => {
    api.arena.setLighting('ceremony');
    api.arena.aimSpots(new THREE.Vector3(0, CANVAS_Y + 1.6, 0), new THREE.Vector3(0, CANVAS_Y + 1.6, 0));
    api.audio.sfx('medal');
    api.audio.crowd(0.9);
    api.caption('Medal ceremony');
    if (api.referee) api.referee.setVisible(false);
    for (const [a, x, h] of [
      [who.gold, PODIUM_SPOTS.gold, hooks.heights.gold],
      [who.silver, PODIUM_SPOTS.silver, hooks.heights.silver],
      [who.bronzeA, PODIUM_SPOTS.bronzeA, hooks.heights.bronze],
      [who.bronzeB, PODIUM_SPOTS.bronzeB, hooks.heights.bronze],
    ] satisfies [StageActor, number, number][]) {
      a.setVisible(true);
      place(a, x, h);
      a.play('idle', 0.8, 0);
    }
    api.director.set('podium', {
      kind: 'dolly',
      from: { pos: new THREE.Vector3(0, CANVAS_Y + 7, 14), target: new THREE.Vector3(0, CANVAS_Y + 1.2, 0), fov: 48 },
      to: { pos: new THREE.Vector3(0.3, CANVAS_Y + 2.1, 5.6), target: new THREE.Vector3(0.2, CANVAS_Y + 1.5, 0), fov: 42 },
      duration: 4,
    }, 0);
  });
  // bronze, silver, then gold
  const steps: [StageActor, 'gold' | 'silver' | 'bronze', string][] = [
    [who.bronzeA, 'bronze', 'Bronze'],
    [who.bronzeB, 'bronze', 'Bronze'],
    [who.silver, 'silver', 'Silver'],
    [who.gold, 'gold', 'Gold'],
  ];
  let t = 4.2;
  for (const [a, kind, label] of steps) {
    tl.at(t, () => {
      hooks.medal(a, kind);
      api.caption(`${label} medal: ${a.name}`);
      api.audio.announce(`${label} medal... ${a.name}!`);
      api.audio.sfx('unlock');
      api.arena.cheer(kind === 'gold' ? 1 : 0.5);
      if (kind === 'gold' && a.celebrate) a.celebrate();
      else a.play(kind === 'gold' ? 'celebrate' : 'idle', kind === 'gold' ? 1 : 0.8, 0.3);
      if (kind === 'gold') api.audio.music(a.theme || null);
      const p = a.pose();
      api.director.set('podium', { kind: 'static', pos: new THREE.Vector3(p.x * 0.6, p.y + 1.4, 3.2), target: new THREE.Vector3(p.x, p.y + 1.3, 0), fov: 36 }, 0.8);
    });
    t += kind === 'gold' ? 4 : 2.6;
  }
  tl.mark(t, 'champion');
  tl.at(t, () => {
    api.caption(`${who.gold.name}: champion of the Reddit Boxing Championship`);
    api.audio.crowd(1);
    api.director.set('podium', { kind: 'orbit', centre: new THREE.Vector3(0, CANVAS_Y + 1.6, 0), radius: 5.2, height: 0.8, speed: 0.12, angle: -0.3, fov: 42 }, 1.2);
    who.silver.play('celebrate', 0.6, 0.4);
  });
  tl.during(t, t + 6, () => undefined);
  return tl;
};

