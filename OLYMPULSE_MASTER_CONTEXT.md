# OLYMPULSE — Master Context and Technical Handoff

**Written:** 2026-12-08, at the handoff from Kiro to Antigravity.
**Repository:** `https://github.com/Leastcare/OLYMPULSE.git`, branch `main`. Local working copy: `C:\OLYMPULSE` (Windows).
**Purpose:** the primary source of truth for any AI coding agent continuing OLYMPULSE. It is self-contained: you should not need the earlier Kiro conversations.

> **How to read the labels in this document**
> - **Verified**: observed in tool output (tests, builds, browser checks, file listings) during development or during this handoff.
> - **Documented**: stated in a historical report in the repository but not re-checked during the handoff.
> - **Inferred from code**: read from the source, not from a report.
> - Nothing here claims a Reddit playtest, a physical phone or a real gamepad result unless it says so explicitly. For boxing, none of those have happened.

---

## Contents

1. Project identity and purpose
2. Complete project history
3. Technical architecture
4. Boxing Championship: feature history and implementation
5. Bugs, failed approaches and lessons learned
6. Current Boxing Championship status
7. Known outstanding issues
8. Asset inventory and licensing
9. Development environment and commands
10. INSTRUCTIONS FOR ANTIGRAVITY — READ BEFORE MODIFYING ANYTHING
11. Document index

---

## 1. Project identity and purpose

**What OLYMPULSE is.** An original multi-sport arcade game built for **Reddit Devvit Web**. It runs inside Reddit posts on desktop and in the Reddit mobile WebView. The player opens a post, taps through a lightweight inline card, and lands on an **Event Selection Hub** that lazy-loads one of four events.

**Original vision** (from `OLYMPULSE_PROJECT_CONTEXT.md` §1 and `OLYMPULSE_MASTER_ROADMAP.md`):
- presentation in the style of a sports TV broadcast, with *London 2012: The Official Video Game* as the stated reference, while remaining 100% original (no copied assets, logos or trademarks)
- fictional teams and athletes, 3D human characters, broadcast camera work, quick responsive controls
- a strict **₹0 / $0 budget**: free and open-source tools only (Blender, MPFB2, Node, Three.js), with CC0, public-domain, original or free-licence assets
- **multiplayer is a committed future requirement** (roadmap §7a, `MULTIPLAYER_HANDOFF.md`), not started

**Reddit Devvit architecture.**
- `devvit.json`: app `olympulse`, dev subreddit `r/olympulse_dev`.
- Client output goes to `dist/client`, with two entry points:
  - `splash.html` (inline post card; must stay tiny, no Three.js)
  - `game.html` (expanded view)
- Server output is `dist/server/index.cjs` (Hono, serverless Node).
- The project uses Devvit Web only (`@devvit/web`). Legacy `@devvit/public-api` Blocks code must never be used (`AGENTS.md`).

**The four events and their status**

| Event | Code | Status |
|---|---|---|
| Opening Splash & Leaderboards | `splash.tsx`, `game.tsx`, `ChampionshipLeaderboardPanel.tsx`, `leaderboardService.ts`, `SoundControlModal.tsx` | Polished (2026-12-09): fullscreen `olympulse-splash-arena.png` + central `olympulse-logo-master.png`, `FOUR SPORTS. ONE CHAMPION.` & pulsing `TAP TO START`; Top-3 Podium + scrollable Top-10 leaderboard list; cross-event unified Sound/Audio Mixer persisted via `olympulse.audio.v1`. Headless Chrome QA verified; live Devvit Redis playtest pending. |
| 100m Dash | `src/client/engine`, `src/client/three`, `src/client/config`, `components/SprintRaceView.tsx` and friends | Complete + polished (2026-12-08/09: surrounding stands/crowd, RED ribbon, `Falling Down` false-start clip, mobile celebration delay/camera lock, procedural Web Audio + `"Three, Two, One, Set, Go!"` voice countdown, dynamic procedural crowd swells/cheers/whistles, unified sound mixer, rapid-tap fatigue threshold, shared loading overlay). Desktop Reddit playtested in M2 (documented); physical mobile WebView test pending. |
| Keirin Cycling | `src/client/keirin`, `components/keirin` | Complete, phases 1–10 + polish (2026-12-08/09: track-curve portrait/turn camera fix, portrait HUD fit, oval stands/crowd, velodrome Web Audio + varied bell/sprint crowd reactions, unified sound mixer, shared loading overlay). Desktop Reddit playtest approved in M4 (documented); physical mobile WebView test pending. |
| 25m Rapid-Fire Pistol | `src/client/pistol`, `components/pistol`, `hooks/usePistolEngine.ts` | Six-round competition with AI, 0–10 ring scoring, athletes, arena, podium + final polish (2026-12-08/09: full event Web Audio suite + hall applause/cheers, unified sound mixer, enlarged visual mobile thumbpad & trigger Fire button, exact centered `(0,0)` / `50%/50%` default aim across rounds/restarts, indoor range polish, live accuracy/ammo HUD, event loading overlay). `256/256` unit + headless QA verified; no Reddit or phone playtest. |
| Boxing Championship | `src/client/boxing`, `components/boxing` | M0–M7 plus final polish & official branding/leaderboard integration (2026-12-08/09: camera-relative adaptive WASD/joystick movement, red boxing-glove joystick + non-overlapping `390x844`/`360x740` portrait combat buttons, portrait ring camera framing, smooth `1.45s` entry camera blend, reduced GC/HUD polling overhead, event loading overlay, `PREVIEW` badge removed from Hub, shared audio mixer + varied pitched crowd bursts). `256/256` unit + `m7r_regress_check` 23/23 verified; **no Reddit, phone or gamepad test**. |

**Purpose of the Boxing Championship.** The fourth and most complex event: a head-to-head fighting game with real collision combat, a six-character roster, an AI opponent, a referee, walkouts, a stadium, a tournament with medals and a 1v1 exhibition mode. It is also the template for future combat sports and for eventual multiplayer.

**Long-term direction** (roadmap):
- real-device and Reddit playtests of every event
- end-to-end verification of the newly implemented Devvit Redis championship leaderboard backend in live Reddit WebView runtime
- multiplayer across events, in a dedicated planning phase, only after explicit user approval
- no new sports without explicit approval

---

## 2. Complete project history

Sources: Git history (3 commits before the handoff), `OLYMPULSE_PROJECT_CONTEXT.md` §5, §12 and §13, the boxing reports `BOXING_*.md`, the pistol entries in the project context, and the code. Dates are as written in those documents (the machine clock reads 2026-12).

### 2.1 Git history before the handoff (verified)

| Commit | Date | Content |
|---|---|---|
| `c385981` | 2026-12-02 | Initial Devvit project setup (React starter template) |
| `ba3ac77` | 2026-12-04 | Milestone 3B: 100m Dash Three.js integration, 4 realistic athlete GLBs, project context |
| `2cd53ed` | 2026-12-05 | Finalize Keirin cycling game (Milestones 3C–4 committed) |

Everything after `2cd53ed` (all pistol and boxing work and later docs) had never been committed until the handoff commit. Remote `main` was equal to local `main` at the start of the handoff (`git rev-list --left-right --count` = 0/0). The remote also has Dependabot branches; they are not merged and were not touched.

### 2.2 Events 1 and 2 (documented in `OLYMPULSE_PROJECT_CONTEXT.md` §5)

1. **M1:** original playable 100m Dash. Pure physics in `sprintPhysics.ts`, seeded AI (`cpuDriver.ts`), 3 difficulties, a burst timing gauge, a 2D lane view and 24 unit tests.
2. **M2:**
   - Three.js broadcast stadium and animated Mixamo X Bot runners (`xbot-character.glb`, `animations.glb`).
   - Played inside a Reddit WebView playtest. That run found that the expanded view needs a real user gesture (**Tap to Start** → `requestExpandedMode`).
3. **M3A:** Blender 5.3 + MPFB2 pipeline (`art-source/mpfb2-poc/`) producing four realistic athletes (VOLT, NOVA, TERRA, AETHER).
   - Fixes: eye shaders, alpha-cutout hair, bib numbers, collar and armhole seams.
4. **M3B** (`ba3ac77`):
   - The roster GLBs and a shared 16-clip Mixamo-derived animation library (`nova-poc-v3-anims.glb`, 52-bone `mixamorig` skeleton) were integrated.
   - The X Bot remains as a dynamic fallback, plus a 2D fallback on WebGL failure.
5. **M3C / M3D:**
   - selectable athletes with equal 420-point stat budgets
   - a breakable finish ribbon and post-race walk-offs into a rank lineup
   - burst balancing
   - a responsive full-screen layout (desktop, mobile portrait, mobile landscape) and a broadcast design system
6. **M4: Keirin Cycling, phases 1–10:**
   - Gameplay:
     - a cadence parser on a single "Ride" input
     - a 250 m banked velodrome
     - a Derny pacer and slipstream drafting
     - directional collisions and tactical pack AI
   - Presentation:
     - an 8-stage broadcast camera kept inside the velodrome
     - MPFB2 cyclists with aero helmets, bikes and the Derny
     - two-bone IK on pedals and handlebars
     - masked upper-body celebration clips and an athlete intro
   - Mobile touch steering.
   - Final: 43/43 unit tests. Desktop Reddit playtest approved by the user.

### 2.3 Event 3: 25m Rapid-Fire Pistol (documented in `OLYMPULSE_PROJECT_CONTEXT.md` §12, 2026-12-05/06)

- **Phase 1:**
  - a deterministic series state machine (`pistol/physics.ts`)
  - aim-ray maths (`pistolCamera.ts`) and mouse/touch aiming
  - synthesised audio and a procedural range
  - 28 tests
- **Batch A:** six-round competition (`competition.ts`), rounds of 8/6/6/4/4/4 s, 30 shots.
- **Graphics milestone:**
  - Blender-built pistol set and shooter kits (`art-source/pistol-gfx/*.py`, runtime files in `src/client/assets/models/pistol-kit/`)
  - pose and dance animation GLBs derived from Mixamo clips
- **Presentation Phase 1:** opening cinematic, round cameras, an electronic target face, timer and HUD.
  - The live-round camera must equal the fixed aim camera, because hit registration is a closed-form ray from that camera.
- **Scoring fix:** proper 0–10 ring scoring (`scoreForDistance`), replacing a provisional 10/5/0. The user said not to change scoring again (also recorded in `MULTIPLAYER_HANDOFF.md`).
- **Phase 3:** magazine removal and equipment handling, plus the final victory camera.
- **Phase 4 / 4.5:** AI competitors (`pistolAI.ts`), difficulty, athlete selection, standings, a 2D podium, and visible AI lanes.
- **Phases 5 / 6:**
  - a phone performance cap (only 2 AI lanes drawn on touch or narrow screens)
  - `MULTIPLAYER_HANDOFF.md`
  - 115/115 tests
- **Stadium and presentation overhaul:** arm IK handling (`armIK.ts`), a 3D podium, the arena, synthesised crowd and audio.
  - Final regression 7/8. The failure was a small geometry/texture growth after one restart (210 → 217 geometries), not investigated.
- **Pistol open items** (documented):
  - no Reddit or device playtest
  - audio not heard by a person
  - the restart growth above
  - Batch B decimal scoring deferred because it conflicts with "do not change scoring"

### 2.4 Event 4: Boxing Championship (documented in `BOXING_*.md` and project context §13)

| Stage | Report | What was done and why |
|---|---|---|
| Planning | `OLYMPULSE_Boxing_Championship_GDD.md`, `BOXING_TECHNICAL_AUDIT_AND_STAGE_1_PLAN.md`, `BOXING_ASSET_INVENTORY.md` | Design document; audit of 143 user-supplied source files (characters, KinemIQ boxing FBX animations, ring, arena kit, referee, audio) |
| **M0** asset prep | `BOXING_ASSET_PREP_RESULTS.md`, `art-source/boxing/README.md` | Originals moved from `public/assets/boxing/` to `art-source/boxing/source/` (hash-verified). Two boxers (`boxer-red`, `boxer-blue`) decimated to about 32k triangles. 18 clips retargeted offline from the T-pose KinemIQ rig to the A-pose boxer (world deltas, direction-aligned rest) into `boxer-anims-stage1.glb`. Glove paths generated (`boxer-glove-paths.json`). 28 audio files copied. The approved hook and uppercut sources turned out unusable, and were replaced by `Punch_-_hook_left` (turned −67°) and `Punch_-_uppercut_right` |
| **M1** scene | `BOXING_M1_IMPLEMENTATION_REPORT.md` | Three.js ring scene, `BoxerActor`, camera, lights, hub card (client-only `'boxing'` screen; the shared `EventId` was deliberately not extended) |
| **M2** movement | `BOXING_M2_IMPLEMENTATION_REPORT.md` | Pure `boxerMovement.ts` (opponent-relative, always facing), `boxingInput.ts` (keys and touch), dodge and weave, pause, touch joystick |
| **M3** punches | `BOXING_M3_IMPLEMENTATION_REPORT.md` | `boxerAttack.ts` state machine (ready → startup → active → recovery) driven by the M0 glove-path windows. Jab, cross, lead hook, right uppercut; hold for heavy |
| **M4** combat | `BOXING_M4_CHECKPOINT.md`, `BOXING_M4_IMPLEMENTATION_REPORT.md` | `boxingCombat.ts`: swept glove sphere against a head sphere and a body capsule; damage, reactions, knockdowns. Fixed the WebGL context-loss bug (§5). M4.1: body capsule moved to torso-mesh centroids, so the hook connects; the uppercut was declared unfixable without a new clip |
| **M5** AI | `BOXING_M5_IMPLEMENTATION_REPORT.md` | `boxingAI.ts` reads only what a player can see. Shared stamina, fatigue and exhaustion. Easy, normal and hard |
| **M6** match flow | `BOXING_M6_IMPLEMENTATION_REPORT.md` | `boxingMatch.ts` state machine, arcade 10-point-must scoring with 3 judges (`boxingScoring.ts`), an 8-boxer tournament with medals (`boxingTournament.ts`), panels |
| **M7** production | `BOXING_M7_IMPLEMENTATION_REPORT.md` §1–11, `BOXING_M7_ASSET_MANIFEST.md` §1–4 | Milestones A–G: foot-planting IK, ropes, AI state machine, six-character roster with runtime retarget, code-built stadium, camera director, walkouts with physical ring entry, rigged referee, audio mixer and procedural themes, endings, results dashboard, podium |
| **M7 final refinement** | `BOXING_M7_IMPLEMENTATION_REPORT.md` §12, manifest §5–6 | 14 stages: toddler hop, special-character balance, audio, energy-based recovery, timed recovery challenge, new uppercut and hook clips, procedural animation layers, celebrations, exhibition, stadium, regression audit, tests, docs (§6 below) |
| **Handoff** (this document) | — | Documentation consolidation, repository and asset audit, `.gitignore` re-scoped, first commit of the pistol and boxing work |

---

## 3. Technical architecture

### 3.1 Stack (verified in `package.json`)

| Area | Versions |
|---|---|
| UI | React 19.3.1, Tailwind CSS 4.3.5 |
| Build | Vite 8.3.7 with `@devvit/start/vite` and `assetsInclude: ['**/*.glb']`; TypeScript 6.0.3 |
| 3D | Three.js 0.187 |
| Server | Hono 4.13.17, `@devvit/web` 0.15.6 |
| Lint and tests | ESLint 10 with `typescript-eslint`; Node's built-in `node --test` with `--experimental-strip-types` (no Jest or Vitest) |

**Code rules** (`AGENTS.md`):
- type aliases, not interfaces
- named exports only
- **no type casts**
- `navigateTo` instead of `window.location`
- `showToast` instead of `alert`
- no inline scripts
- menu endpoints must be registered in `devvit.json`

### 3.2 Frontend

- `src/client/splash.tsx` → `splash.html`: the inline card. Tap to Start calls `requestExpandedMode(e.nativeEvent, 'game')`.
- `src/client/game.tsx` → `game.html`: the hub. It lazy-loads `SprintRaceView`, `KeirinRaceView`, `PistolRaceView` and `BoxingSceneView`.
  - `'boxing'` is a client-only screen id.
  - The shared `EventId` is `'sprint-100m' | 'keirin' | 'pistol-25m'`.
- Each event owns its own renderer and scene controller, and disposes it on exit. There is one canvas per event (the boxing check verifies this).

### 3.3 Backend

- `src/server/index.ts` is Hono. `routes/api.ts` mounts the starter routes plus `routes/leaderboard.ts` delegating to `src/server/leaderboardService.ts` (`GET /api/leaderboard`, `GET /api/leaderboard/records`, `POST /api/leaderboard/submit` using `@devvit/web/server` `context.userId`/`reddit.getCurrentUser()` and Redis Sorted Sets + Hashes with `watch`/`multi`/`exec` transactions across difficulty-separated Daily, Weekly, and All-Time boards plus permanent per-account Personal Bests and attempt history).
- `routes/menu.ts`, `forms.ts` and `triggers.ts` hold the starter Devvit hooks.
- **Session vs. Persistent Storage:** Boxing multi-bout tournament brackets remain in memory for the session; every valid completed performance across all four events (regardless of win/loss) submits to `/api/leaderboard/submit` when hosted in Devvit runtime.

### 3.4 Boxing architecture (`src/client/boxing/`, `src/client/components/boxing/`; inferred from code and reports)

Pure logic modules have no Three.js and are unit-tested. Scene modules use Three.js.

| File | Role |
|---|---|
| `BoxingSceneController.ts` (about 1,840 lines) | Owns the renderer, scene, single render loop (`liveLoops` counter), fighters, referee, camera director, stage mode (cinematics), match, recovery, scene event bus (`onEvent`), test hooks (`window.__boxingTest`, only with `?boxingTest=1`) and `data-boxing-stats` for tests |
| `BoxerActor.ts` | One character: `AnimationMixer`, clip playback rules (one-shots, cross-fades), movement, attack and reaction clip choice, glove and head world positions, standardised hit targets (`STANDARD_TARGET`), foot planting, procedural layers (impact, gesture, hop), struggle and get-up |
| `boxingAssets.ts` | `CharacterLibrary`: one download per model, skeleton clones, retarget cache, head-height scaling; referee; the `?v=BOXING_ASSET_VERSION` cache-busting query |
| `boxerRetarget.ts`, `boxerRestRef.ts` | Runtime world-delta retarget of every clip onto each character's rest pose (bone rolls differ by up to 20°; the Viking's axes are flipped 180°) |
| `boxerMovement.ts` | Movement: opponent-relative input, lateral step vs circling, direction speeds, soft ropes (`ropeX/ropeZ`), dodge and weave modes, punch lunge, restrictions API |
| `footPlanting.ts` | Two-bone leg IK; feet lock to the canvas and step on an arc when they drift more than 8.5 cm |
| `ringRopes.ts` | 16 deformable rope spans with spring recoil; rope opening for ring entry |
| `boxerAttack.ts` | Punch state machine with per-punch specs (clip, start frame, active frames, lunge); heavy punches |
| `boxingCombat.ts` | Contact geometry (swept glove sphere vs head sphere and body capsule, `approachesZone`), damage, guard, reactions (`none / block / hit / stagger / down`), knockdowns, referee count, `manualRise`, `beginRise`, count-out, `finishReason` |
| `boxingRecovery.ts` | Timed recovery challenge (`RecoveryChallenge`), energy tiers (`recoveryParams`, `tierOf`), AI player (`AIRecoveryPlayer`), fixed-step driver `stepAIRecovery` (1/120 s) |
| `boxerProcedural.ts` | Bone layers applied after the mixer: `ImpactLayer` (head snap, body fold, guard recoil; cancelled when the boxer starts a punch), `GestureLayer` (arms-up, flex, royal-wave, cheer, raise-left/right), `hopShape` |
| `boxingAI.ts` | Explicit state machine (approach, hold, circle, step-in, attack, step-out, retreat, corner-escape, recover, wait-opponent-down, reacting, down). Defence reacts after a per-difficulty reaction delay. Per-character `AIStyle` (rangeBias, aggression, footwork, guard). Escape punches off the ropes and fight-back under pressure (refinement) |
| `boxingRoster.ts` | Six characters, stats, `traitsFor` (stat → trait), `stanceShift`, victory spec, tournament field and rivals |
| `boxingBalance.ts` | A transparent damage model, **used only by tests** |
| `boxingMatch.ts` | Match states PRE_MATCH → … → RESULT, an `ALLOWED` transition table, the round clock (runs only when ACTIVE and nobody is down), stats |
| `boxingScoring.ts` | 3 deterministic judges, 10-point must, from observed evidence only |
| `boxingTournament.ts` | 8 boxers, QF/SF/F, gold, silver and 2 bronze, countback on draws |
| `boxingReferee.ts` | Referee brain: observe (≥ 1.05 m from fighters, ≥ 0.9 m off their line), count, separate clinches; neutral-corner rule. Never in hit detection |
| `boxingCinematics.ts`, `boxingTimeline.ts`, `arenaLayout.ts` | Timeline cues and spans with skip-to-end-state; walkouts (tunnel → aisle → steps → ropes → corner; toddler hop gait); endings (KO, decision, draw; arm raise, then celebration; loser exit); podium ceremony; `announceSpot` (winner ≥ 1.5 m from a knocked-out loser) |
| `boxingCameraDirector.ts`, `boxingCamera.ts` | One camera; shot types gameplay, static, dolly, orbit and track, with blends; `shake()` |
| `buildBoxingArena.ts` | Code-built stadium: tiered stands, 1,586 instanced spectators (shader bounce and arms), tunnels, LED ribbon, banners, jumbotron, truss, moving spots, lighting states, camera flashes, `setLowEffects` |
| `boxingAudio.ts`, `boxingAudioRouter.ts`, `boxingMusic.ts`, `boxingAudioFiles.ts`, `boxingAudioNames.ts` | Web Audio mixer (master/music/sfx/crowd, limiter, 14-voice cap, `localStorage` volumes); event-to-sound router; six procedural entrance themes; generated file lists |
| `boxingInput.ts` | Keyboard (by `KeyboardEvent.code`), double-tap circling, touch input, gamepad polling (`GAMEPAD` mapping), recovery input (`setRecoveryArmed`, `pressRecovery`, `takeRecovery`); releases everything on blur or tab hide |
| `boxingEvents.ts`, `boxingFormat.ts`, `disposeObject.ts` | Shared event types, display helpers, GPU disposal |
| `components/boxing/BoxingSceneView.tsx` | Phase flow: select → (opponent → matchup) → intro → match → ending → result; bracket, podium, summary; sparring. 5 Hz HUD poll; exactly-once tournament recording; auto-pause on tab hide; settings panel (volumes, mute, effects) |
| `BoxingCharacterSelect.tsx`, `BoxingMatchupPanel.tsx`, `BoxingMatchPanels.tsx`, `BoxingRecoveryMeter.tsx`, `BoxingTouchControls.tsx` | Select and opponent screens; exhibition preview; bracket, between-rounds, results, standings; recovery bar and touch GET UP button; touch fight controls (hidden while the player is down) |

**Controls** (inferred from code):
- **Keyboard:**
  - W/S in and out; A/D lateral steps (double-tap and hold to circle)
  - Q/E dodge, Space weave, Shift guard
  - J jab, K cross, L hook, I uppercut (hold for heavy)
  - Esc or P pause
  - knocked down: Space or Enter in the green zone
- **Gamepad:** buttons mapped in `boxingInput.ts`; A presses in the recovery challenge.
- **Touch:** joystick (pushed fully sideways to circle), 4 punch buttons, Guard, Dodge, Weave, Pause, and a GET UP button when down.

**Asset loading and caching.**
- Models are imported as URLs (Vite) and loaded with `GLTFLoader` through `CharacterLibrary`, one fetch per model.
- The build does **not** content-hash these assets. So every load appends `?v=` (models `m7r3`; audio fetch `m7r1`, in `boxingAssets.ts` / `boxingAudio.ts`). **Bump the version whenever you replace a GLB or audio file.**

### 3.5 Testing architecture

- **Unit tests:** `src/**/*.test.ts`, run by `npm run test:unit`.
  - `tools/tsconfig.test.json` lists the pure modules the tests may import. Add new pure modules there.
- **Static checks:** `npm run test:types` (`tsc --build`), `npm run lint`, `npm run build`.
- **CI:** `.github/workflows/ci.yaml` runs install, types, lint, unit tests and build on Ubuntu with Node 24.18.0 for pushes and PRs to `main`.
- **Browser harnesses** (boxing): `art-source/boxing/scripts/*.mjs`.
  - Each one serves `dist/client` on a local port and starts headless Chrome through CDP, using SwiftShader or, for performance, `--use-angle=d3d11`.
  - It drives the game through DOM clicks, keys and `window.__boxingTest`, reads `data-boxing-stats` and `data-phase`, takes screenshots, and writes them to `art-source/boxing/qa/<name>/` (ignored by Git).
  - Test-only URL parameters: `?boxingTest=1`, plus `timeScale=N` (≤ 4), `lowfx`, `roundSeconds`, `breakSeconds`. They do nothing without `boxingTest`.

---

## 4. Boxing Championship: feature history and implementation

Each entry gives the current implementation, the files, the earlier problems and the fixes.

**Movement.**
- **Now:** opponent-relative WASD with a lateral step on a single A/D press and circling on a held double-tap (280 ms). Speeds depend on direction; walking is 1.3 m/s. IK foot planting removes foot slide (planted feet slip 0.05–0.15 cm on average, measured).
- **Files:** `boxerMovement.ts`, `footPlanting.ts`, `BoxerActor.ts`.
- **History:**
  - M2 played the in-place idle clip while the root moved, so the feet glided.
  - Plain A/D orbited the opponent.
  - M7A added foot planting and split stepping from circling.
  - The M0 `advance` and `retreat` clips slide in the source and were never used.
- **Open:** forward and back steps still use idle plus planting.

**Punches.**
- **Now:** jab (lead), cross (rear), lead hook (`hook_v2`), right uppercut (`uppercut_v2`). There is no right hook.
  - Holding the button for 350 ms throws a heavy punch: slower, longer recovery, more stamina.
  - Each punch has its own lunge (jab 0.16 m, cross 0.20 m, hook 0.06 m, uppercut 0.08 m), stopping at 0.66 m.
- **Files:** `boxerAttack.ts`, `boxingInput.ts`, `BoxerActor.applyAttack`.
- **History:** M3 timing fix: the mixer was one frame ahead of the attack clock.

**Collision and hit detection.**
- **Now:**
  - a swept glove sphere against the live head sphere (0.11 m) and body capsule (0.14 m)
  - only the deepest zone counts, and there is one hit per punch
  - a contact is valid only if the glove moves towards the zone (`approachesZone`)
  - hit targets are standardised to the base boxer's anatomy relative to each character's Head and Spine joints (`STANDARD_TARGET`)
  - the toddler model is shifted sideways 0.11 m (`stanceShift`)
- **History:**
  - M4 used a validity check on the attacker's facing direction. It rejected rising and sweeping punches and was replaced by `approachesZone` in the refinement.
  - M4.1 moved the body capsule to torso-mesh centroids, about 3 cm forward. The zone was not enlarged.
  - Targets were first placed at mesh centroids. That gave the specials an invisible defensive advantage (heads up to 0.26 m higher), which the refinement standardised.
- **Rule:** reach and contact are never faked.

**AI.**
- **Now:** `boxingAI.ts` (states listed in §3.4).
  - Defence rolls guard, dodge or weave after a reaction delay.
  - Combos, counters after a successful defence, and a heavy punch on an opening.
  - Per-character styles.
  - Easy, normal and hard profiles (think rate, reaction, chances, cooldown, combo length, range error, mistakes).
  - The AI throws the uppercut when within `uppercutMax` 0.68 m.
- **History:**
  - M5 had a simple AI.
  - M7A rewrote it as a state machine because it was glued face to face.
  - Refinement: the AI threw no punches while trapped on the ropes (corner-escape only), so a pressured out-boxer such as Liam was helpless. Fix: escape jab or jab-hook from the ropes, and a 30% fight-back instead of retreating.

**Ropes.**
- **Now:** soft boundary. Contact starts at 2.72 m; the ropes stretch to 2.92 m, bulge where pressed and spring back (`ringRopes.ts`, `boxerMovement`).
- **History:** M2 used a hard square clamp at 2.6 m.

**Roster and stats.**
- **Now:** budgets of 35 for the primaries and 37 for the specials.
  - Stats: strength, speed, stamina, defence, footwork, accuracy, chin.
  - Traits are linear around 5. Accuracy only changes contact quality and never creates a contact.

  | Character | Stats (str, spd, sta, def, foot, acc, chin) | Model | AI style |
  |---|---|---|---|
  | Marcus Cole (power) | 8,4,5,5,4,5,4 | `boxer-blue.glb` | aggressive, pressure |
  | Liam Hart (speed) | 5,8,4,5,5,4,4 | `boxer-red.glb` | rangeBias 0.04, footwork 1.3 |
  | Santa Claus (balanced) | 6,5,6,5,5,4,6 | `boxer-santa.glb` | guard 1.05 |
  | Bjorn Ironhide / Viking (brawler) | 8,4,6,4,4,4,7 | `boxer-viking.glb` | pressure, slow feet |
  | Queen Nefera (counter-puncher) | 4,6,5,6,6,6,4 | `boxer-queen.glb` | guard 1.2, footwork 1.2 |
  | Baby Bash (toddler) | 3,6,7,5,6,4,6 | `boxer-toddler.glb` (scaled about ×2.41) | aggression 1, footwork 1.1, stanceShift 0.11 |

  Two tinted rivals fill the 8-boxer tournament: Diego Ruiz and Sam Okafor.
- **Files:** `boxingRoster.ts` (+ test).

**Character animation.**
- **Clip sets:**
  - M0 `boxer-anims-stage1.glb`: 18 clips (idle, steps, punches, guard, dodge, weave, hit_head, exhausted)
  - M7 `boxer-anims-m7.glb`: taunt, celebrate, knockdown, ko_fall, get_up, unsteady, warmup, jog, crouch, ref_separate
  - `boxer-anims-walk.glb`: walk and run
  - refinement `boxer-anims-m7b.glb`: uppercut_v2, hook_v2, victory_marcus, victory_santa, happy_idle, defeated, sad_idle
- **Retarget:** all clips are retargeted at runtime per character.
- **Procedural layers:** impact, gesture and hop.

**Walkouts and ring entry.**
- **Now:**
  1. Stadium shot, then red walks out: tunnel, theme, gesture.
  2. He walks down the aisle and up three steps, ducks through the opened ropes and goes to his corner.
  3. Blue repeats this from the north tunnel.
  4. Referee instructions, glove touch, marks.
- Skip lands exactly on the end state. Character select and walkouts must be preserved.
- **Files:** `boxingCinematics.ts`, `arenaLayout.ts`.

**Toddler jumping entrance.**
- **Now:** the toddler hops (crouch clip blend plus a root lift from `hopShape`, about 0.32 m) with a cheer gesture. He never uses the adult walk or jog (0 samples measured).
- **Rejected:** the jog clip.

**Stadium and crowd.**
- See §3.4 `buildBoxingArena.ts`.
- The refinement added seating sections, crowd arms and hype, flashes, and an apron LED line.
- Fixed: banners mirrored on the back face; the ribbon text cut to "ROUN".
- Low-effects mode: on by default on touch devices, saved under `localStorage` key `olympulse.boxing.fx`.

**Referee and count.**
- **Now:** a rigged referee (`referee.glb`, from a static mesh by `m7_rig_referee.py`).
  - Counts 1–10 with Kenney count audio while the clock stops.
  - Sends the standing boxer to the far neutral corner.
  - Separates clinches (within 0.6 m for 2.6 s).
  - Raises the winner's arm, then steps out of the celebration shot.

**Energy-dependent recovery.**
- **Now:** every knockdown needs a manual rise (`condition.manualRise = true`). The energy at the moment of the knockdown (`downStamina`) sets four tiers: high ≥ 60, medium ≥ 30, low ≥ 12, critical.
  - Lower energy gives a smaller green zone (0.30 → 0.07), a faster marker, more lifts (1, 2, 2 or 3), a longer minimum time down, a longer lockout and a slower get-up.
  - Each extra knockdown shrinks the zone by ×0.88.
  - After rising, a wobble restricts movement (longer when exhausted).

**Interactive recovery timing challenge.**
- **Now:** a marker sweeps back and forth; press inside the green zone.
  - Inputs: Space/Enter, gamepad A, or the touch GET UP button.
  - A miss locks input (lockout), so mashing does worse than timing.
  - The count continues; still down at 10 is a count-out.
  - The AI uses the same challenge with Gaussian timing error (sigma 0.11 / 0.06 / 0.035 for easy / normal / hard), stepped at 1/120 s.
  - In free sparring a count-out restarts the exchange after 3 s.
- **Files:** `boxingRecovery.ts`, `BoxingRecoveryMeter.tsx`, `BoxingSceneController.beginRecovery/stepRecovery`.
- **Measured AI success rates** (easy / normal / hard):

  | Stamina | Easy | Normal | Hard |
  |---|---|---|---|
  | 85 | 100% | 100% | 100% |
  | 45 | 95% | 99% | 100% |
  | 20 | 93% | 96% | 99% |
  | 6 | 21% | 30% | 37% |

**Uppercut and hook.**
- **Uppercut:** the KinemIQ `Punch_-_uppercut_right.fbx` was rebuilt offline with a time-varying torso twist (42°, pitch 6°, ramp over frames 7/17/25/42) into `uppercut_v2`, so the glove rises through the opponent's centre line.
  - Spec: start frame 5, active 13–21, strike 17, end 34, lunge 0.08.
  - Lands at 0.58–0.72 m, misses from 0.85 m.
- **Hook:** `hook_v2` uses the same lead hook (yaw −67°, aim −11°, twist 25°, pitch 6°).
  - Lands at 0.56–0.70 m, misses at 0.9 m.
  - Clean, blocked and missed are told apart in the combat log (`data-log`).
  - A clean body hook folds the torso, shakes the camera and plays a stumble and grunt.

**Character celebrations.**
- **Now:** the referee raises the arm first, then the winner's own celebration plays and the winner's theme comes in.
  - Marcus `victory_marcus` (Mixamo Victory)
  - Liam `celebrate`
  - Santa `victory_santa` (Swing Dancing)
  - Viking `taunt` + flex
  - Queen `happy_idle` + royal wave
  - Toddler idle + cheer + hop
- Exactly one boxer celebrates; the loser plays `defeated` and walks out.

**Audio.**
- 67 files ship: CC0 Kenney packs and public-domain Wikimedia recordings (licences in §8).
- Router highlights:
  - impacts play only on registered contacts, with variations by punch and zone
  - a block sound pool
  - a body-shot stumble and grunt
  - a ten-second warning
  - the knockdown fall and thud with a cue
  - recovery breathing, lift, miss and success sounds
  - a flawless-win call
- Swing sounds start at the punch's active phase. Entrance themes are procedural (`boxingMusic.ts`). The announcer is browser speech synthesis with captions.

**Exhibition mode.**
- Player fighter → opponent → matchup preview (both fighters in the ring, difficulty choice) → bout.
- Mirror matches get a tint. Rematch is available and no tournament medals are awarded.
- **Files:** `BoxingMatchupPanel.tsx`, `BoxingCharacterSelect.tsx` (`'opponent'` mode), `BoxingSceneView.tsx`.

**Tournament flow.**
- Confirm a fighter to see the bracket; QF → SF → F.
- AI-vs-AI bouts are simulated and marked "(sim)".
- The result is recorded exactly once from MATCH_END on. This fixed a race where skipping the ending let Continue run first.
- A loss ends on the bracket; winning the final leads to the medal ceremony.

**Results dashboard and medals.**
- **Results:** outcome, method, rounds, time fought, condition bars, punch stats, knockdowns, damage, stamina, all three scorecards, tournament progression.
- **Podium:** gold centre, silver left, two bronze. Medals go on chest bones with a fanfare, then the champion orbit and the final standings.

---

## 5. Bugs, failed approaches and lessons learned

### 5.1 Major bugs and their fixes

| # | Bug | Cause | Diagnosis | Failed or rejected attempts | Final fix | Remaining |
|---|---|---|---|---|---|---|
| 1 | Boxing M4: **0 hits at every distance** | `isWebGLAvailable()` ran inside a `useState()` argument, so on every render. Each call created a WebGL context; the 5 Hz HUD re-render exhausted Chrome's context limit about 3 s in, and the game's context was lost, freezing the scene before any punch | Partial browser run; checkpoint `BOXING_M4_CHECKPOINT.md`; the geometry was unit-tested, so the fault had to be in scene wiring | Suspected volume and bone-name bugs first | Lazy, once-only check; frame-loop exceptions are logged once instead of killing the loop | — |
| 2 | **Hook never connected** (M4) | The glove swept across about 1 cm outside the body capsule, which sat on the bone axis | Per-frame trace at 0.6 m (`qa/m41-trace*`) | — | Capsule at torso-mesh centroids, not enlarged (M4.1); later `hook_v2` with aim correction | Can miss a defender who is still mid-reaction |
| 3 | **Uppercut never connected** (M0–M7) | The source clip's glove rises along the attacker's own side, about 0.45 m lateral from the opponent's head | Frame trace; contact sheets | `Punch_-_uppercut.fbx` (a crouching jump); enlarging hitboxes (rejected); widening timing windows (rejected) | `uppercut_v2`: same clip with a baked time-varying torso twist; validity via `approachesZone` | Usually registers on the chest target |
| 4 | Attacker-direction validity check rejected genuine rising and sweeping contacts | The check compared glove velocity with the attacker's facing | Combat harness | — | `approachesZone`: glove velocity towards the touched zone | — |
| 5 | Specials invisibly hard to hit | Head and body targets at mesh centroids (hats, headdress, toddler head up to 0.26 m higher; Viking fur 0.18 m behind) | Real AI-vs-AI balance probe plus geometry probe | Stat tweaks alone | `STANDARD_TARGET` from the base boxer's anatomy | — |
| 6 | Toddler too strong (damage ratio 1.5–2.0 over 3 seeds) | His head sat 0.11 m further off the fighting line in the guard stance | `m7_geom_probe.mjs` `headLat` | Earlier stat nerf only partly helped | `stanceShift` 0.11 m (model and targets move together) | — |
| 7 | Liam helpless against Marcus (ratios 0.00–0.14) | AI in `corner-escape` never punched; pressure → retreat → ropes → hit spiral | Probe diagnostics: punch starts 2–11 vs 22–26, rope time, AI state histogram | Disabling the new guard recoil (no effect); cancelling the impact layer on punch start (kept as a correctness fix, no balance effect) | Escape punches from the ropes plus a 30% fight-back | Liam is still the weakest AI fighter (0.73 vs Marcus) |
| 8 | Referee blocked the winner in celebration shots | Arm raise at the ring centre, then idle in the shot | Screenshots | — | Referee walks to (1.75, 1, −0.9) after the arm raise; `announceSpot` keeps the winner ≥ 1.5 m from a KO'd loser | — |
| 9 | Legacy browser suites failed after the refinement | Exhibition gained opponent and matchup steps; a fresh boxer now rises before count 3 | Reran `m7_full`, `m7a`, `m7c` | — | Harnesses updated (opponent and matchup steps; knockdown at low energy) | — |
| 10 | AI recovery depended on frame rate | Marker crossing detection at large dt | Unit test at 10 vs 60 fps | — | `stepAIRecovery` with fixed 1/120 s sub-steps | — |
| 11 | Sparring count-out left the boxer down forever | One failed recovery finishes the boxer, and sparring has no match to end | New regression harness | — | Sparring restarts after 3 s (not in stage mode or menus) | — |
| 12 | Touch fight buttons overlapped the recovery meter in landscape; held input could stick | The buttons stayed while down; hidden buttons never get a pointer-up | Landscape screenshot | — | Controls hide while the player is down and release stick and guard on hiding | — |
| 13 | Banner text mirrored; ribbon cut to "ROUN" | `DoubleSide` plane; items wider than the wrapped texture | Stadium screenshots | — | Two single-sided faces; ribbon text sized to fit exactly | — |
| 14 | Stale assets in a test browser | GLB and audio not content-hashed; Chrome profile cache | A test profile served an old GLB | — | `?v=` cache-busting query; delete harness profiles after asset changes | Real browsers can still cache old files until the version is bumped |
| 15 | M0: approved hook was a floor-level lunge; approved uppercut a jumping left; hands on the face in guard | Source-clip content | Contact sheets | — | Different source clips; guard arm correction up to 18° | — |
| 16 | M3 glove offset wrong; one-frame mixer/attack offset | Mesh node vs bind space; mixer advanced before the attack clock | Glove-path comparison | — | Bind-space offset; the clock advances on the start frame | — |
| 17 | Pistol: hub and range visual fixes recorded as done were not on disk | Documentation drifted from the code | Code inspection | — | Treated as open, then later reworked | Lesson: verify claims against code |
| 18 | Pistol final regression leak check | +7 geometries / +3 textures after one restart | Automated regression | — | Not investigated | Open |

### 5.2 Lessons (verified during the project)

- **Do not fake collision** to make a punch register. Do not enlarge hitboxes without measured justification. Reach must come from the animation.
- **The animation trajectory must pass through the target during the active window.** Check per-frame glove-to-target traces before changing anything else.
- **Mesh-centroid targets can hide balance bugs.** Use a standard anatomy relative to joints.
- **A passing unit test does not prove visual quality.** Inspect screenshots, and better, have a human look.
- **Local headless-browser success does not prove Reddit compatibility.** SwiftShader frame rates are meaningless; real WebView, phone, gamepad and audio have not been tested.
- **Do not replace working systems unnecessarily.** The refinement adapted existing clips and systems instead of rewriting them.
- **Do not modify the other games** (100m Dash, Keirin, pistol, hub, `src/shared`) unless asked.
- **After replacing a GLB or audio file:** bump the `?v=` version, rebuild, and delete the harness Chrome profiles (`art-source/boxing/qa/<dir>/profile`).
- **Never trust a run against a stale build.** Rebuild (`npm run build`) before every browser harness run, and do not run a harness while a build is writing `dist`. A background `vite build --watch` from `npm run dev` may also be rewriting `dist`.
- **Windows PowerShell pitfalls:**
  - The source files are CRLF. A `.Replace()` with `\n` silently does nothing, so edit with the editor tool or match `\r\n`.
  - `$var:` inside strings is parsed as a drive (`${var}:`).
  - `python -c` with nested quotes is rejected by the command checker; write a script file instead.
  - Writing non-ASCII text through `Set-Content` without `-Encoding utf8` mangles characters such as "—".
  - Output redirection can collide with a still-open file.
  - Stray headless Chrome (`--remote-debugging-port=93xx`) and node processes hold ports; kill them before reruns.
- **AI balance results vary a lot by random seed** (±0.3–0.5 on a single matchup). Use several seeds, both corners and 60 s or longer, and compare means.
- **Test touch controls separately.** The game detects touch once at mount (`pointer: coarse`), so a harness must reload under touch emulation. Keyboard and simulated gamepad passing says nothing about touch layout.
- **Verify documentation claims against code.** One pistol entry recorded fixes that were not on disk.
- **The live pistol camera must equal the aim camera**, because hits are a closed-form ray from that camera.
- **`localStorage` may be unavailable in the Reddit iframe.** Code guards it; M6 deliberately avoided it.
- Do not create WebGL contexts inside React render paths.

---

## 6. Current Boxing Championship status

From `BOXING_M7_IMPLEMENTATION_REPORT.md` §12, the final refinement report. **Boxing is not finished**: it has not been played by a human on Reddit, a phone or a gamepad.

| # | Stage | % | State |
|---|---|---|---|
| 1 | Toddler entrance | 100 | Verified (0.32 m hop lift, 0 walk/jog samples) |
| 2 | Special-character balance | 85 | Specials slightly ahead in AI-vs-AI. Player-vs-AI not tested |
| 3 | Audio | 95 | 9 new files; 2 unused files removed. Not heard by a person |
| 4 | Energy-based recovery | 100 | Verified |
| 5 | Timed recovery challenge | 95 | Keyboard, emulated touch and the shared gamepad code path verified; no real gamepad |
| 6 | Uppercut | 90 | Lands at 0.58–0.72 m, misses from 0.85 m; usually on the chest target |
| 7 | Hook | 90 | Clean, blocked and missed distinct; can miss a defender still reacting |
| 8 | Fighting animations | 75 | Procedural layers added; no new forward/back step or clinch clips |
| 9 | Victory celebrations | 100 | 6 distinct, one per ending, 1.52–1.54 m winner–loser gap |
| 10 | Exhibition mode | 100 | Verified |
| 11 | Stadium | 85 | Fixes in; 60 fps median in both effects modes on the integrated GPU |
| 12 | Regression audit | 95 | All suites rerun; regressions fixed |
| 13 | Testing and performance | 95 | See below |
| 14 | Documentation | 100 | Reports, manifest, project context, this file |

Overall about 93% (estimated in the refinement report).

**Last verified results** (refinement session, 2026-12-08; unit and static checks rerun during the handoff, see the handoff entry at the end of `OLYMPULSE_PROJECT_CONTEXT.md`):
- unit tests 244/244 (whole project); types, lint and build exit 0
- browser checks (SwiftShader):
  - `m7r_combat_check` 35/35
  - `m7r_regress_check` 23/23
  - `m7_full_check` 40/40
  - `m7a_browser_check` 18/18
  - `m7c_browser_check` 23/23
- `m7_perf_check`, hardware GPU (integrated AMD Radeon, ANGLE D3D11, 1280×720): 60 fps median in select, fight, stadium and walkout scenes, normal and low effects

**AI-vs-AI balance** (3 seeds × 60 s × both corners; mean damage ratio):

| Special | vs Liam | vs Marcus |
|---|---|---|
| Santa | 1.64 | 1.17 |
| Viking | 1.26 | 1.26 |
| Queen | 1.24 | 0.94 |
| Toddler | 1.06 | 1.37 |

Liam vs Marcus is 0.73. These are AI-vs-AI only, with about ±0.25 noise on the means.

---

## 7. Known outstanding issues

### 7.1 Genuine bugs and limitations (boxing)

- **Balance:** tested AI vs AI only; player-vs-AI balance has not been validated. Liam is the weakest AI fighter, and Santa vs Liam (1.64) is the widest gap.
- **Uppercut:** usually registers on the chest (body) target rather than the head.
- **Hook:** can miss a defender who is still reacting to a previous hit.
- **Hub labels & Championship Leaderboards (updated 2026-12-08):** Stale `PREVIEW` / `3 Playable Events` labels in `src/client/game.tsx` have been resolved (`4 Playable Events`, `TOURNAMENT • 1V1`), official OLYMPULSE branding assets are integrated (`public/branding/`), and difficulty-separated Personal Bests + Daily/Weekly/All-Time leaderboards + My Records (`GET /api/leaderboard`, `GET /api/leaderboard/records`, `POST /api/leaderboard/submit`) are implemented and verified with `255/255` unit tests and E2E headless Chromium (live Reddit Devvit Redis verification still pending).
- **Cache-busting** relies on manual `?v=` bumps.
- **Download size:** about 52 MB of GLBs ship across all events (boxing about 21 MB). The select screen preloads all six boxers. No KTX2 texture compression is used.
- **Draw calls:** the ring's 166 meshes are not merged (about 164 draw calls in a fight).
- **Tournament resume:** Boxing multi-bout tournament brackets remain session-only (in-memory), while completed matches submit to the championship leaderboard backend.
- **Referee model:** a red card fragment remains in his hand, and his shirt is football-style. The Viking's axe is fused to his back.

### 7.2 Not yet verified (needs the user or real hardware)

- real Reddit/Devvit playtest of boxing and pistol
- physical phone and real touch input
- a real physical gamepad
- audio heard by a person, including in the Reddit WebView; speech synthesis inside the WebView
- performance on the GTX 1650 or a mid-range phone

### 7.3 Licensing to resolve (see §8)

- Confirm that the Mixamo source files came from the user's own Adobe account.
- Establish the licence of the KinemIQ boxing FBX animations. They are baked into `boxer-anims-stage1/m7/m7b.glb`, and their licence is **not recorded** anywhere in the repository.
- Establish rights to the user-supplied boxer and referee models and the ring (made by an auto-rig generator; ownership unconfirmed).

### 7.4 Optional future enhancements (not bugs)

- clinch mechanics
- character voice taunts (no licensed recordings exist)
- dedicated forward/back step clips, weave counters, stagger clips
- KTX2 textures and a ring mesh merge
- mid-tournament save/resume persistence (leaderboards already added in `routes/leaderboard.ts`)
- multiplayer (committed, but not before approval)

### 7.5 Other events

- **Pistol:** no Reddit or device playtest; +7 geometries after a restart; `magazine_out` clip loaded but unused; audio not heard by a person.
- **100m Dash and Keirin:** physical mobile WebView test and audible check of the new Web Audio engines pending (2026-12-08 polish verified by 245/245 unit tests, static checks, build, and local hardware-GPU headless Chrome).

---

## 8. Asset inventory and licensing

Full per-file detail: `BOXING_M7_ASSET_MANIFEST.md` (boxing), `BOXING_ASSET_PREP_RESULTS.md` (M0), `art-source/boxing/source/06_AUDIO_ASSETS/AUDIO_ASSET_MANIFEST.md` (every audio file's origin and licence, tracked in Git as evidence), and `OLYMPULSE_PROJECT_CONTEXT.md` §2–4 (100m, Keirin, pistol).

**Repository visibility.** The GitHub API returns 404 for the repository without authentication, so it is **private** (or not public). Keep it private until the open licensing items below are resolved: runtime files in a public repository would be redistributable by anyone.

### 8.1 Runtime assets (in `src/client/assets/`, all shipped in the build, all tracked in Git)

124 files, 65.8 MB: 34 GLB, 18 PNG, 65 OGG, 1 WAV, 1 MP3, 5 JSON. The largest file is 3.6 MB, so Git LFS is not needed (GitHub's per-file limit is 100 MB and its warning threshold 50 MB).

| Asset(s) | Path | Purpose | Source | Licence / redistribution | Attribution |
|---|---|---|---|---|---|
| `volt_athlete`, `nova_concept_a`, `terra_athlete`, `aether_athlete`, `apex_athlete`, `solar_athlete` `.glb` | `src/client/assets/models/` | Athletes (100m, Keirin, pistol) | Made in Blender + MPFB2 with CC0 MakeHuman packs (project pipeline) | MPFB2 output with CC0 assets: original, redistributable | None |
| `keirin_track_bike`, `keirin_derny`, `keirin_aero_helmet`, `pistol_set` `.glb` | same | Keirin and pistol props | Built by project Blender scripts | Original | None |
| `pistol-kit/*_shooting_kit.glb` and 18 map PNGs | `models/pistol-kit/` | Shooting kits | `art-source/pistol-gfx/build_shooter_kit.py` | Original | None |
| `nova-poc-v3-anims.glb` (16 clips; `falling` updated from `Falling Down.fbx`), `pistol-kit/pistol-anims-{pose,dance,magazine}.glb` | `models/`, `models/pistol-kit/` | Shared athlete and pistol animation | **Mixamo** clips retargeted and baked onto the MPFB2 skeleton | Mixamo terms allow use in games; raw files may not be redistributed standalone. These are baked derivatives that ship inside the game | None required |
| `xbot-character.glb`, `animations.glb` | `models/` | 100m Dash fallback runners | **Mixamo X Bot** character and clips converted to GLB (committed since `ba3ac77`) | Ship in the game as a fallback; acceptable inside a game build. **Flag:** they are close to the raw Mixamo files, so do not publish them as a standalone download, and consider removing them from a *public* repository | None |
| `boxer-red`, `boxer-blue`, `boxer-santa`, `boxer-queen`, `boxer-viking`, `boxer-toddler`, `referee`, `ring` `.glb` | `models/boxing/` | Boxing characters, referee, ring | **User-supplied** auto-rig-generator models (`art-source/boxing/source/`), processed by `prep_boxers.py` / `m7_rig_referee.py` | **Ownership and licence unconfirmed.** The user must confirm the rights before any public release | Unknown |
| `boxer-anims-stage1.glb`, `boxer-anims-m7.glb` (+ `.meta.json`), `uppercut_v2` and `hook_v2` inside `boxer-anims-m7b.glb` | `models/boxing/` | Boxing clips | **KinemIQ** boxing FBX library (user-supplied), retargeted and baked | **Licence not recorded in the repository.** Must be confirmed | Unknown |
| Celebration clips inside `boxer-anims-m7b.glb` (`victory_marcus`, `victory_santa`, `happy_idle`, `defeated`, `sad_idle`) | same | Celebrations and defeat | **Mixamo** (`Victory`, `Swing Dancing`, `Happy Idle`, `Defeated`, `Sad Idle`), baked | Allowed as baked game content | None |
| `boxer-anims-walk.glb` | same | Walk and run | Actions embedded in the user-supplied `boxer-rigged.glb` | Same status as the boxer models | Unknown |
| `boxer-glove-paths.json`, `*.meta.json` | same | Glove strike windows; clip build records | Generated by project scripts | Original | — |
| 67 audio files | `src/client/assets/audio/boxing/` | Boxing sound | Kenney packs (CC0 1.0) and Wikimedia Commons recordings (public domain), copied unchanged | Redistributable | Not required |
| `public/snoo.png` | `public/` | Unused starter image (Reddit's Snoo) | Devvit template | Reddit trademark; not used by the game | — |
| Fonts | — | None shipped; the UI uses `system-ui` | — | — | — |

Generated in code (no files, no licence needed): the boxing stadium, crowd, banners, jumbotron, ropes, podium and medals; the six entrance themes; the pistol arena and synthesised audio; the 100m stadium and the velodrome.

### 8.2 Source assets (in `art-source/`, about 4.3 GB, **not** in Git)

| Folder | Content | In Git? | Why |
|---|---|---|---|
| `art-source/mixamo/animations/` | 25 raw Mixamo FBX (51.6 MB) | **No** | Mixamo prohibits redistributing raw files. Re-download from mixamo.com with your own Adobe ID (same names; the scripts read this folder) |
| `art-source/boxing/source/` | 143 user-supplied originals (554 MB): characters, KinemIQ FBX, ring, arena kit, referee, branding, audio collection | **No**, except `06_AUDIO_ASSETS/AUDIO_ASSET_MANIFEST.md` | Unknown ownership of models and animations; size. The audio files themselves ship in `src/client/assets/audio/boxing/`. **Back up this folder separately**: it exists only on the user's machine |
| `art-source/boxing/qa/` | About 30,000 files (3.1 GB): screenshots, logs, headless-Chrome profiles | No | Generated test output |
| `art-source/boxing/scripts/` (61 files) | Blender, Python and Node pipeline plus browser harnesses | **Yes** | Needed to rebuild and test |
| `art-source/boxing/README.md` | Rebuild order for the boxing pipeline | **Yes** | |
| `art-source/boxing/work/*.py` | Backup of `retarget_clips.py` before the M7B change | **Yes** | |
| `art-source/boxing/work/boxer-anims-alternates.glb` | Unused alternate clips | No | Not needed |
| `art-source/mpfb2-poc/` | MPFB2 pipeline, CC0 MakeHuman ZIPs (312 MB), backups, renders, master GLBs | Only `scripts/` | Size; the runtime copies are in `src/client/assets/models/` |
| `art-source/pistol-gfx/` | Pistol and kit Blender scripts, previews, evidence | Only `*.py` | Evidence PNGs are generated output |
| `art-source/m2-backup/`, `m3b-backup/` | Historical backups | No | Superseded |

**How to rebuild an excluded asset lawfully.** Re-download Mixamo clips with your own Adobe account into `art-source/mixamo/animations/` using the same file names. Obtain the boxing originals and KinemIQ library from the user's backup. Then run the scripts as described in §9.4.

---

## 9. Development environment and commands

### 9.1 Environment (verified on the development machine)

- Windows 11, PowerShell 5, repository at `C:\OLYMPULSE`
- Node v24.22.3 (`engines` ≥ 24; `.nvmrc` 24.18.0; CI uses 24.18.0), npm 11.19.1
- Git 2.51.2.windows.1, Git LFS 3.7.1 (installed, not used by the repository)
- Devvit CLI `@devvit/cli/0.15.6` (from `npx devvit --version`)
- Blender 5.3 at `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`, with the MPFB2 extension for athlete work
- Google Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe` (path hard-coded in the harnesses)
- CPU AMD Ryzen 5 5600H with integrated Radeon; 7.35 GB RAM (documented)
- Test subreddit `r/olympulse_dev`; playtest URL `https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`

### 9.2 Commands (verified)

```powershell
npm install            # or: npm ci (package-lock.json is committed)
npm run test:unit      # Node test runner, all src/**/*.test.ts
npm run test:types     # tsc --build
npm run lint           # eslint src/**/*.{ts,tsx}
npm run build          # vite build -> dist/client, dist/server
```

These need the user and publish to Reddit. **Do not run them without explicit permission:**

```powershell
npm run login          # devvit login (Reddit account)
npm run dev            # devvit playtest: uploads to r/olympulse_dev and watches
npm run deploy         # types + lint + devvit upload
npm run launch         # deploy + devvit publish
```

### 9.3 Browser harnesses (boxing; run after `npm run build`)

```powershell
cd C:\OLYMPULSE\art-source\boxing\scripts
node m7r_combat_check.mjs    # contact, recovery, celebrations, toddler hop, exhibition (~25 min)
node m7r_regress_check.mjs   # pause, tab hide, touch layouts, sparring restart, re-entry, effects persistence
node m7_full_check.mjs       # full flow: select, exhibition, KO, decision, tournament, podium, settings
node m7a_browser_check.mjs   # footwork, circling, ropes, AI spacing
node m7c_browser_check.mjs   # stadium, walkouts, referee, count
node m7_perf_check.mjs       # hardware GPU fps; set $env:LOWFX="1" for low effects
$env:PAIRS="liam:marcus"; $env:SEED="0"; $env:SCENE="60"; $env:LANE="0"; node m7_balance_probe.mjs   # AI vs AI
node m7_geom_probe.mjs       # head and body target positions, reach
```

Harness notes:
- Each harness has its own ports. `LANE` offsets the balance probe, so three lanes can run in parallel.
- Before rerunning:
  - Kill stray Chrome processes (`--remote-debugging-port=93xx`).
  - After changing an asset, delete `art-source/boxing/qa/<dir>/profile`.
- The M1–M6 harnesses target the old UI and are superseded.
- Paths `C:/OLYMPULSE` and the Chrome path are hard-coded. Adjust them on another machine.

### 9.4 Asset pipeline (boxing)

These need the excluded source files (§8.2). Order: `art-source/boxing/README.md`.

```powershell
$blender = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
# M7B clips (uppercut_v2, hook_v2, Mixamo celebrations) -> src/client/assets/models/boxing/boxer-anims-m7b.glb
$env:RT_M7=""; $env:RT_M7B="1"; & $blender --background --factory-startup --python art-source\boxing\scripts\retarget_clips.py
# optional overrides: UC_DEG, HK_DEG, HK_AIM, HK_PITCH
```

- `prep_boxers.py` processes the character models (`BOXER_JOBS`, `NO_PROTECT` for the Queen).
- `m7_rig_referee.py` rigs the referee.
- `m7_walk_clip.py` extracts walk and run.
- `m7_rest_ref.mjs` regenerates `boxerRestRef.ts`.
- `copy_runtime_assets.ps1` and `hash_manifest.ps1` copy and hash the outputs.
- After rebuilding clips, bump `BOXING_ASSET_VERSION` in `boxingAssets.ts`.

### 9.5 Common setup failures

- **`npm run test:unit` fails on Node < 22.6:** `--experimental-strip-types` needs Node 22.6 or later; use Node 24.
- **A module is missing in the tests:** add the pure module to `tools/tsconfig.test.json`.
- **Browser harness hangs:** a stale Chrome or node process holds the port. Kill it and delete the profile folder.
- **Old models appear after replacing a GLB:** bump `?v=` and clear the cache or profile.
- **`devvit playtest` asks for login:** run `npm run login` (the user's Reddit account). An agent cannot do this.
- **PowerShell edits silently fail:** CRLF files (see §5.2).

---

## 10. INSTRUCTIONS FOR ANTIGRAVITY — READ BEFORE MODIFYING ANYTHING

1. **Read this entire document first**, then `AGENTS.md`, then the report for the area you will touch:
   - boxing: `BOXING_M7_IMPLEMENTATION_REPORT.md` §12 (latest) and §1–11, earlier `BOXING_M*_*.md`
   - pistol: `OLYMPULSE_PROJECT_CONTEXT.md` §12 and `MULTIPLAYER_HANDOFF.md`
   - roadmap: `OLYMPULSE_MASTER_ROADMAP.md`
2. **Inspect the actual repository** (`git status`, `git log`, the files) before trusting any status here. **Do not assume historical status is still current.**
3. **Run a fresh baseline** before changing anything: `npm ci`, `npm run test:unit`, `npm run test:types`, `npm run lint`, `npm run build`. Record the results.
4. **Do not recreate completed features** (§4, §6). **Do not repeat failed approaches** (§5): no faked contacts, no enlarged hitboxes, no mesh-centroid targets, no jog clip for the toddler, no `Punch_-_uppercut.fbx`.
5. **Preserve the architecture:** pure logic modules with unit tests, one scene controller per event, one render loop, test hooks only behind `?boxingTest=1`.
6. **Preserve unrelated games.** Do not change 100m Dash, Keirin, pistol scoring, the hub or `src/shared` unless the user asks. `MULTIPLAYER_HANDOFF.md` stays as it is; pistol scoring is locked.
7. **Never invent test results.** Say exactly what was run, at what scope, on what renderer, and what was not verified.
8. **Keep the documentation updated:**
   - Append changes, bugs and fixes to `OLYMPULSE_PROJECT_CONTEXT.md` (end of §13; history is append-only).
   - Update this master context when the architecture or status changes.
   - End replies with the `**Project context updated:** Yes/No` line (`AGENTS.md`).
9. **Git:** never force-push and never rewrite remote history. Do not commit `art-source/` bulk, raw Mixamo files, QA output, browser profiles, `node_modules`, `dist` or secrets (`.gitignore` enforces most of this; check `git status` before staging).
10. **Ask before deploying to Reddit** (`npm run dev`, `deploy`, `launch` all upload). Never use the Gnani API key or any credential.
11. Treat this document as the handoff reference, **but verify the implementation against the code.**

### IMMEDIATE NEXT STEPS AFTER HANDOFF

1. **Resolve asset ownership and licensing** (user):
   - Mixamo source account
   - KinemIQ licence
   - boxer, referee and ring model rights
   - whether the repository stays private
2. **Verify the repository and build:** fresh clone, `npm ci`, all four checks; confirm the GitHub CI run on `main` is green.
3. **Real Reddit playtest** (with user permission): `npm run dev` on desktop, then all four events, boxing first.
4. **Physical phone and real gamepad tests:** touch layouts, the GET UP button, gamepad A in recovery, performance, audio.
5. **If noticeable in play,** address the uppercut target zone and hook-during-reaction limitations, with per-frame traces, not hitbox changes.
6. **Improve animation gaps:** forward and back steps, stagger, clinch (optional).
7. Fix the stale hub labels (§7.1) once approved.
8. Continue development without breaking the other games. Rerun the boxing harnesses after every boxing change.

---

## 11. Document index

| Document | Content |
|---|---|
| `OLYMPULSE_MASTER_CONTEXT.md` | This file (start here) |
| `AGENTS.md` | Coding-agent rules (Devvit, TypeScript, documentation) |
| `OLYMPULSE_PROJECT_CONTEXT.md` | Running project log, sections 1–13; append-only history; 100m, Keirin and pistol detail |
| `OLYMPULSE_MASTER_ROADMAP.md` | Phases, four events, multiplayer commitment |
| `MULTIPLAYER_HANDOFF.md` | Multiplayer integration seams (pistol); do not modify |
| `OLYMPULSE_Boxing_Championship_GDD.md` | Boxing design document |
| `BOXING_TECHNICAL_AUDIT_AND_STAGE_1_PLAN.md`, `BOXING_ASSET_INVENTORY.md` | Pre-M0 audit and source inventory |
| `BOXING_ASSET_PREP_RESULTS.md` | M0 asset preparation and test results |
| `BOXING_M1…M6_IMPLEMENTATION_REPORT.md`, `BOXING_M4_CHECKPOINT.md` | Milestone reports with debugging history |
| `BOXING_M7_IMPLEMENTATION_REPORT.md` | M7 (§1–11) and the final refinement (§12, latest) |
| `BOXING_M7_ASSET_MANIFEST.md` | Boxing asset and licence inventory |
| `art-source/boxing/README.md` | Boxing asset pipeline rebuild order |
| `art-source/boxing/source/06_AUDIO_ASSETS/AUDIO_ASSET_MANIFEST.md` | Origin and licence of every audio file |
