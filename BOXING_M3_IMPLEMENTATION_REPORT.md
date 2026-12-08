# OLYMPULSE Boxing: M3 Implementation Report (punching and attack system)

**Date:** 2026-12-07
**Status:** **COMPLETE.** Four punches, an attack state machine, hold-to-charge heavy variants, desktop and touch input, and an attack interface for M4, all checked in headless Chrome. No hit detection or damage (that is M4).
**Time spent:** about 26 minutes (17:29 to 17:55), within the 65-minute limit.
**Six-hour M1–M7 budget:** M1 16 + M2 14 + M3 26 = about 56 min used, about **5 h 04 min remaining**.

## Files
**Created:**
- `src/client/boxing/boxerAttack.ts`: pure attack state machine, punch specs and heavy spec.
- `src/client/boxing/boxerAttack.test.ts`: 8 unit tests.
- `art-source/boxing/scripts/m3_browser_check.mjs`: browser test (not shipped). Evidence is in `art-source/boxing/qa/m3/`.

**Modified (M1/M2 boxing files, extended in place; still one renderer, loop, loader and controller):**
- `boxerMovement.ts`: `BoxerInput.punch: PunchRequest | null` added; movement ignores it.
- `boxingInput.ts`:
  - J/K/L/I bindings
  - `pressPunch` / `releasePunch`, shared by keyboard and touch
  - hold-to-charge
  - blur and pause cancel a charge
- `BoxerActor.ts`:
  - punch clips play once
  - `applyAttack()` takes priority over movement
  - `play()` gained a start time and fade time
  - `gloveWorld(hand, out)`: live glove centre from the hand bone
- `BoxingSceneController.ts`:
  - one `BoxerAttack` per fighter
  - `getAttack` / `consumeHit` / `cancelAttack`
  - scene clock
  - dummy punch preview
  - attack stats
- `boxerMovement.test.ts`: the test helper gained `punch: null`.
- `components/boxing/BoxingTouchControls.tsx`: 2×2 punch buttons.
- `components/boxing/BoxingSceneView.tsx`: key hint and the "Dummy punch" preview button.
- `tools/tsconfig.test.json`: one more include line (`boxing/boxerAttack.ts`).

**Not modified:** pistol, 100m Dash and Keirin; the shared `EventId`; Devvit config; `package.json`; the M0 assets.

## The four punches
The runtime clips are named `jab`, `cross`, `hook` and `uppercut` in `boxer-anims-stage1.glb`. Their sources are `Punch_-_jab_left_2`, `Punch_-_cross_right_2`, `Punch_-_hook_left` and `Punch_-_uppercut_right`. Frames are clip frames at 30 fps. The windows come from `boxer-glove-paths.json`.

| Key | Punch | Hand | Start | Active | Strike | Hands back to movement | Move scale | Stamina cost* |
|---|---|---|---|---|---|---|---|---|
| J | jab | left | 0 | 4–9 | 5 | 20 (0.67 s) | 0.35 | 4 |
| K | cross | right | 0 | 5–11 | 7 | 25 (0.83 s) | 0.20 | 7 |
| L | hook (lead, left) | left | 5 | 12–16 | 15 | 30 (0.83 s) | 0.15 | 9 |
| I | uppercut (right) | right | 5 | 13–18 | 16 | 32 (0.90 s) | 0.15 | 10 |

\*The stamina cost is exposed only. There is no stamina system yet (M4/M5).

Notes:
- Hook and uppercut start at frame 5 to skip the source's idle lead-in, and hand back long before their 68- and 72-frame source tails.
- No right hook exists. The left hook isn't mirrored, and no clip is distorted.
- **Heavy:** holding a punch input for 350 ms fires the heavy variant automatically. It plays at 0.8× speed, adds 0.25 s of recovery and costs 1.8× stamina. A tap fires on release, so a tap's latency is its own hold time.

## Attack state machine (`BoxerAttack`)
- **Phases:** `ready → startup → active → recovery → ready`, driven by clip frame (`startFrame + elapsed × speed × 30`).
- **One attack at a time.** A `request()` during an attack returns false. There's no buffering, so presses during recovery are ignored.
- **Starting conditions:** a punch starts only when movement is `free` (not mid dodge or weave). On start the controller sets `movement.restrict({ moveScale, allowDefence: false, duration: 0 })` and clears it when the attack ends. Guard drops while attacking and returns afterwards if Shift is still held.
- **Animation priority:** `actor.applyAttack()` plays the punch clip once per attack (0.08 s fade-in, keyed by start time, so it never restarts every frame). While it plays, `applyMovement` is skipped. After the attack, `applyMovement` cross-fades back to idle, steps or guard.
- **Timing fix found in testing:** on the start frame the mixer had already advanced the clip by `dt` while the attack clock was still 0, so the animation ran one frame ahead of the state machine. The attack clock now advances by the same `dt` on the start frame.
- **Damage:** the state machine has no damage code. `canHit` only means "active window open and no hit consumed".

## Glove alignment
- **Live glove centre:**
  - It is the hand bone's world matrix applied to an offset in hand-bone space: `boneInverse × bindMatrix × mean(hand-weighted vertices)`.
  - This is the same hand-mesh-centroid definition as the M0 glove paths, measured on each boxer's own skeleton. Blue's 2% larger scale and the boxers' orientations are therefore handled automatically.
  - First attempt (bug, fixed): using the mesh node transform instead of the bind matrices gave a glove offset about 10× too long, because the vertices are in armature centimetres.
- **Browser check against `boxer-glove-paths.json`:**
  - The glove is converted to boxer-local space and compared with the path at the same clip frame (×1.00 red, ×1.02 blue).
  - **Active-window max error:**

    | Punch | Red | Blue |
    |---|---|---|
    | jab | 0.2 cm | 0.1 cm |
    | cross | 0.5 cm | 0.1 cm |
    | hook | 0.0 cm | 0.0 cm |
    | uppercut | 0.1 cm | 0.0 cm |

  - The best frame offset is 0 for all of them.
  - Startup samples differ by up to 30 cm because of the 0.08 s fade-in from idle and guard, which the M0 paths don't include. This is expected and outside the hit window.
- **Trajectory checks:**
  - Jab and cross extend forward, towards the opponent: boxer-local z goes from 0.24 to 0.66 m and from 0.19 to 0.66 m.
  - The hook arcs sideways (lateral range 0.57 m).
  - The uppercut rises (y 1.31 → 1.63 m).
  - M0 already showed the gloves stay outside the torso capsule along these paths, so matching the paths keeps that.
  - The screenshots (`d-*-strike.png`, `d-jab.png`) show the extended arm aimed at blue, with no odd body rotation.

## Controls
- **Desktop:** J jab, K cross, L hook, I uppercut. Tap = normal, hold 350 ms = heavy. No Ctrl. `e.repeat` is ignored, so one punch per press. Blur, a hidden tab or pause cancels a charging punch.
- **Mobile:** a 2×2 punch grid (Jab, Cross / Hook, Upper; 56 px buttons) sits left of the Guard and Dodge column. Press and hold act like the keys. Joystick, Dodge, Guard and Pause are unchanged.
- **Preview:** "Dummy punch" makes the stationary blue boxer throw jab, cross, hook and uppercut in turn, through the same `opponentInput.punch` path the AI will use.

## Attack interface for M4 / M5
- `controller.getAttack(corner): AttackSnapshot | null`, where `AttackSnapshot` has:
  - `attacker`, `punch`, `hand`, `phase`, `heavy`
  - `startedAt`, `activeStart`, `activeEnd` (scene time in seconds; pause excluded)
  - `canHit`, `clipFrame`
  - `glove`: live world-space `Vector3` of the striking glove
  - `direction`: unit vector towards the opponent
  - `staminaCost`
  - The vectors are reused every frame, so copy them if you keep them.
- `controller.consumeHit(corner)`: one hit per attack.
- `controller.cancelAttack(corner)`: hit stun or knockdown; also lifts the movement restriction.
- Also available: `BoxerActor.gloveWorld(hand, out)` for either hand (blocking checks), `controller.getMovement(corner)` for guard, dodge and weave state, and `controller.opponentInput.punch` for the AI.
- M4 should test glove-sphere contact against the defender's head and body shapes during `canHit`. Nothing registers a hit yet.

## Tests actually performed
- **Unit tests:** 129/129 pass (121 + 8 new). The new tests cover:
  - the phase sequence for all four punches
  - the strike frame inside the active window
  - punches ignored during an attack
  - active-window timing, `canHit` and `consumeHit`
  - heavy is slower, recovers longer and costs more
  - cancel returns to ready
- Types, lint and production build: clean.
- **Headless Chrome** (SwiftShader, production build, 800×450 desktop and 390×844 touch): **70/70 PASS**, 0 console errors or warnings, 0 failed requests.
  - **Each punch on red** (keys) and **on blue** (dummy button):
    - startup → active → recovery seen
    - punch clip plays for the whole attack (priority over movement)
    - movement restricted (0.35, 0.2, 0.15 and 0.15)
    - glove matches the path in the active window
    - extends, arcs or rises as expected
    - returns to idle with the restriction cleared
    - exactly one attack per tap
  - **Input:**
    - Auto-repeat keydowns give one punch.
    - K and L pressed during a jab are ignored, with nothing queued.
    - Holding J gives a heavy jab.
  - **During attacks:**
    - W during a cross is limited to 0.41 m/s.
    - Punching from guard drops the guard, which returns afterwards.
    - The attack is frozen while paused and completes after resume.
    - Blur during a held K cancels it: no punch and no stuck charge.
  - **Re-entry ×2:** 1 loop, 1 canvas, stable at 139 geometries and 9 textures.
  - **Touch:** all 4 punch buttons throw the right punch, and the M2 touch controls are still present.

## Known bugs and limitations
- **No hit detection or damage** (M4). Gloves can pass through the opponent visually because there's no collision response yet.
- **No right hook.** The hook is the lead left hook and strikes at about 1.24 m, below the chin. The uppercut is modest.
- **Fixed opening distance:** at 2.4 m the punches don't reach the opponent (reach about 0.66 m from the boxer's centre). The player has to close in with W to about 1.2–1.4 m. M4 should tune the engagement distance.
- **Taps fire on release** (needed to tell them apart from a heavy hold). A long press shows no wind-up animation; heavy just plays slower.
- **Fade-in:** startup frames blend from idle or guard for 0.08 s, so the very first glove frames don't match the M0 paths. That's outside the hit window.
- **Restriction ownership:** the attack's restriction uses the single restriction slot on `BoxerMovement`. If M4 applies a hit-stun restriction during an attack, it should cancel the attack first (`cancelAttack`), which is the natural order anyway.
- The browser runs were SwiftShader at about 3 fps. Real-GPU timing, a real phone and a Reddit playtest haven't been checked.
