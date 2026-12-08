# OLYMPULSE Boxing: M2 Implementation Report (movement system)

**Date:** 2026-12-07
**Status:** **COMPLETE.** All requested M2 mechanics are implemented and checked in headless Chrome. No real-phone or Reddit playtest.
**Time spent:** about 14 minutes (17:13 to 17:27), within the 40-minute limit.
**Six-hour M1–M7 budget:** M1 about 16 min + M2 about 14 min = about 30 min used, about **5 h 30 min remaining**.

## Files
**Created:**
- `src/client/boxing/boxerMovement.ts`: pure movement logic with no three.js dependency. Used for both boxers.
- `src/client/boxing/boxingInput.ts`: configurable key bindings plus `PlayerInputSource` (keyboard and touch, merged into one input per frame).
- `src/client/boxing/boxerMovement.test.ts`: 6 unit tests.
- `src/client/components/boxing/BoxingTouchControls.tsx`: joystick, Dodge, Guard and Pause buttons.
- `art-source/boxing/scripts/m2_browser_check.mjs`: browser test (not shipped). Evidence is in `art-source/boxing/qa/m2/`.

**Modified (all M1 boxing files, extended in place; still one renderer, loop, loader and controller):**
- `src/client/boxing/BoxerActor.ts`:
  - `applyMovement()` chooses the clip from the movement state.
  - Generic `play()` cross-fades only when the clip changes.
  - One-shot clips (guard enter/exit, dodges, weaves) play once.
  - The M1 `setStance` was replaced.
- `src/client/boxing/BoxingSceneController.ts`:
  - movement for both fighters, player input, opponent input, pause, follow camera
  - stats every 250 ms, now including position, speed, facing error, mode and guard
  - the input source is disposed with the scene
- `src/client/boxing/boxingCamera.ts`: the gameplay camera follows the fighters' midpoint and widens with their separation (smoothed).
- `src/client/components/boxing/BoxingSceneView.tsx`:
  - pause overlay
  - desktop key hint
  - touch controls on coarse pointers
  - the preview toggle is now **"Dummy: idle/guard"**, which sets only the stationary blue boxer's guard, never player input
- `tools/tsconfig.test.json`: one added include line, `../src/client/boxing/boxerMovement.ts`, so the new test type-checks. Nothing else in the file changed.

**Not modified:** pistol, 100m Dash and Keirin code; `src/shared/olympulse.ts`; `devvit.json`; `package.json`; the M0 assets.

## Architecture
- **Frame order** (one `requestAnimationFrame` loop in `BoxingSceneController`):
  1. `input.sample()`
  2. `movement.update(dt, input, opponentX, opponentZ)` for both boxers (the same call for player and opponent)
  3. copy position and yaw to the actor roots
  4. `actor.applyMovement(movement)` chooses the clip
  5. mixer update
  6. camera follow
  7. render
- **Movement and animation are separate.** `BoxerMovement` owns position, velocity, yaw, mode, guard and restrictions. `BoxerActor` only reads it.
- **Player** = red corner (`PLAYER_CORNER`). **Opponent** = blue, driven by `controller.opponentInput`, a plain `BoxerInput`. In M2 it is a stationary dummy whose guard is set by the preview toggle.
- **No per-frame allocations** in the movement or input paths: input is sampled into a reused object, and the movement logic uses scalars. No raycasting, no physics.

## Desktop controls (`DEFAULT_KEY_BINDINGS`, configurable)

| Key | Action |
|---|---|
| W / ↑ | towards the opponent |
| S / ↓ | away |
| A / ← | circle left |
| D / → | circle right |
| Q | dodge left |
| E | dodge right |
| Space | weave (alternates sides; A or D held picks the side) |
| Shift | guard (hold) |
| Esc / P | pause / resume |

How input is handled:
- Bindings use `KeyboardEvent.code`. Events with Ctrl, Meta or Alt are ignored, and there are no Ctrl bindings.
- Bound keys call `preventDefault`, so Space and the arrows don't scroll the page.
- Auto-repeat is ignored. Dodge and weave are edge-triggered.
- Opposite keys cancel each other (W+S = 0) rather than one winning.
- Every held key is released on window `blur`, when the tab is hidden, and on pause.

## Mobile controls (shown when `(pointer: coarse)` matches; hidden on desktop)
- **Left joystick** (128 px): up/down moves in and out, left/right circles. Dead zone 0.15. Uses pointer capture and `touch-action: none`.
- **DODGE** (80 px): dodges towards the side the stick points (|x| > 0.35), or weaves when the stick is centred. This is the single approved dodge/weave button.
- **GUARD** (64 px, hold).
- **Pause** (44 px, top right).
- The controls sit below the fighters in portrait.

## Movement and animation behaviour (`DEFAULT_MOVEMENT`)
- **Walking:**
  - 1.6 m/s, opponent-relative. Input is normalised, so diagonals are no faster.
  - Exponential acceleration (rate 10/s) and deceleration (12/s), scaled by dt.
  - While guarding, speed drops to 0.6×.
- **Circling** keeps the distance to the opponent (the outward drift of moving along a tangent is removed).
- **Facing:** yaw turns towards the opponent at a rate of 14/s, so it is always facing them.
- **Bounds:**
  - Roots are clamped to |x|, |z| ≤ 2.6 m (ropes at 3.09 m, minus the body).
  - Minimum separation between the fighters is 0.95 m.
  - The arena geometry lies outside the ropes, so it can't be reached.
- **Dodge:**
  - 0.35 m sideways, eased over 0.36 s; walking is locked during the 0.6 s dodge.
  - Then 0.2 s recovery before the next dodge or weave.
  - The `dodge_left` / `dodge_right` clip is time-scaled to 0.8 s.
- **Weave:** 0.75 s, in place. `weave_left` / `weave_right` are time-scaled to fit.
- **Guard:** `guard_enter` (1.4×), then `guard_hold` (loop); on release, `guard_exit` (1.4×), then the locomotion clip.
- **Locomotion clips:**
  - Sideways movement above 0.25 of full speed plays `step_left` / `step_right` (looped, time-scaled 0.8–1.4× by speed).
  - Otherwise `idle`, sped up to 1.5× when moving forward or back.
  - `advance` and `retreat` are **not** used.
- **Cross-fades** take 0.2 s. A clip only changes when the chosen clip changes. Faded actions are stopped, so each boxer has at most 2 actions in use.
- **Restrictions:** `movement.restrict({ moveScale, allowDefence, duration })` scales walking and can block dodge and weave, either timed or until `clearRestriction()`.

## Tests actually performed
- **Unit tests:** `npm run test:unit` passes **121/121** (115 existing + 6 new). The new tests cover:
  - W/S direction
  - diagonals no faster than straight
  - circling keeps the radius and facing
  - ring bounds and minimum separation
  - dodge offset, movement lock and recovery
  - weave alternation, guard slowdown, restriction blocking and expiry
- `npm run test:types`, `npm run lint` and `npm run build`: clean.
- **Browser** (headless Chrome, SwiftShader, production build, 800×450 desktop and 390×844 emulated touch). **33 of 34 checks passed:**
  - W closes the distance (2.40 → 2.11 m); releasing it stops (speed 0.04); S opens it.
  - A circles while keeping the distance (2.477 → 2.477 m), facing error −1.7°, playing `step_left`. D plays `step_right`.
  - The ring boundary holds at (2.6, 2.6).
  - Q dodge left, E dodge right, and the Space weave all show the right mode and clip, then recover to free.
  - Shift: `guard_enter` → `guard_hold`; on release `guard_exit` → `idle`. At most 2 active actions.
  - A window blur while W is held stops the movement.
  - Esc shows the pause overlay, no movement happens while paused, and Esc resumes.
  - The dummy toggle guards blue only.
  - **Touch:** joystick shown and the desktop hint hidden; joystick up closes in (2.40 → 2.13 m); releasing stops; joystick right plays a step clip; DODGE with the stick centred weaves; GUARD hold and release work; no page scroll.
  - 0 console errors or warnings, 0 failed requests.
  - **The 1 failed check was a wrong assumption in my test, not a code bug.**
    - Each re-entry gives 1 loop, 1 canvas, and exactly 139 geometries and 9 textures (3 cycles).
    - The first session, after the follow camera had swept the ring during the test, showed 154 geometries, because three.js only uploads a geometry once it is first drawn.
    - Because every re-entry returns to 139, nothing leaks. The check now compares re-entries with each other.
- Screenshots: `d1-moved.png`, `d2-boundary.png`, `d3-dodge-left.png`, `d4-weave.png`, `d5-guard.png`, `m1-joystick.png`, `m2-guard.png`.

## Known bugs and limitations
- **Forward and back movement** uses the `idle` clip, so the feet glide; there is no forward step clip. Sideways movement uses the step clips, which are one-shot sidesteps looped, so there's a small hitch at the loop point. This is acceptable for a prototype and can be polished later.
- Guard while walking keeps `guard_hold`, so the feet glide.
- Dodge travel is code-driven (0.35 m), while the clip shows the upper-body lean. There's no foot step.
- The camera can get close to the corner posts when the player backs into a corner. It still frames both fighters.
- SwiftShader FPS (about 3 at 800×450) is not representative. The movement logic is dt-scaled with dt capped at 0.05 s, so on very slow devices game time runs slower than real time.
- Not tested on a real phone, a real GPU or a Reddit playtest. Uploading needs your approval.

## Interfaces for M3–M5
- `controller.getMovement(corner: 'red' | 'blue'): BoxerMovement | null`
- On `BoxerMovement`:
  - **position, yaw and speed:** `x`, `z`, `yaw`, `speed`, `localForward`, `localStrafe`
  - **defensive state:** `mode: 'free' | 'dodge' | 'weave' | 'recover'`, `isDodging`, `isWeaving`, `guarding`, `defenceSide`, `modeElapsed`
  - **restrictions:** `restrict({ moveScale, allowDefence, duration })`, `clearRestriction()`, `activeRestriction`. M3 uses these to lock or slow movement during punch wind-up and recovery; M4 uses them for hit stun.
  - `config: MovementConfig`
- **Input:** `BoxerInput` = `{ forward, strafe, guard, dodge: 'left' | 'right' | null, weave }`.
  - The player's comes from `controller.input` (`PlayerInputSource`: `sample()`, `touch`, `requestTouchDefence()`, `releaseAll()`, `enabled`).
  - The opponent's is `controller.opponentInput`, which M5 AI writes each frame.
  - M3 can add punch fields to `BoxerInput` and the bindings. For heavy punches: J/K/L or the mouse, hold to charge, never Ctrl.
- **Animation:** `BoxerActor.play(name, timeScale, restart)` for punch clips, and `applyMovement` for locomotion. M3 must take priority over `applyMovement` while a punch plays.
- **Pause:** `controller.setPaused()`, `controller.isPaused`.
