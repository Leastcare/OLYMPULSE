# OLYMPULSE — Permanent Project Context & Technical Handoff

**Last updated:** 2026-12-05  
**Repository root:** `C:\OLYMPULSE`  
**Current milestone checkpoint:** **Milestone 4 — Keirin Cycling: IMPLEMENTATION COMPLETE — FINAL VERIFICATION PASSED** *(Phases 1–10 complete; Desktop Reddit playtest approved by user; live Mobile Reddit WebView manual test pending)*  
**Budget constraint:** Strict ₹0 / $0 (free & open-source tools and CC0/original assets only)

> [!IMPORTANT]
> This document is the authoritative onboarding and continuity guide for **Kiro** or any future AI coding agent working on OLYMPULSE. Read this file and `C:\OLYMPULSE\AGENTS.md` completely before editing any file. Every metric, file path, symbol name, and verification status below distinguishes **Verified Facts** (directly observed in the current repository and tool output) from **Planned Features** and **Unverified / Pending Live Tests**.

---

## 1. Project Overview

### Concept & Intended Experience
**OLYMPULSE** is an original arcade-sports game built specifically for **Reddit Devvit Web** (`reddit.com` desktop and mobile WebView iframes). The visual standard aims for polished commercial sports broadcast presentation (comparable in presentation quality to *London 2012: The Official Video Game*) while remaining 100% original: custom 3D human athletes, broadcast camera tracking, distinct fictional athletics clubs, authentic tactical pacing mechanics, and sub-second interactive responsiveness inside Reddit posts.

- **Currently playable sport:** **100m Sprint Heat (100m Dash)** — complete 4-lane competitive sprint with starting reaction timing, tactical stamina management, final kick burst timing, deterministic seeded AI opponents, 3 difficulty presets, broadcast 3D stadium + 2D fallback view, and podium breakdown.
- **Target platform & UX constraints:** Runs inside sandboxed Reddit Devvit Web iframes.
  - Inline post card (`src/client/splash.tsx` -> `dist/client/splash.html`) must remain ultra-lightweight (`~10.5 KB` entry JS) and wait for a real user gesture (**Tap to Start** -> `requestExpandedMode(e.nativeEvent, 'game')`) to enter the expanded game view.
  - Expanded view (`src/client/game.tsx` -> `dist/client/game.html`) lazy-loads Three.js and the 3D athlete GLBs on demand (`ThreeSprintViewport.tsx`).

### Reddit Devvit Web Architecture
- Configured in `C:\OLYMPULSE\devvit.json`:
  - App name: `olympulse`
  - Playtest subreddit: `r/olympulse_dev`
  - Client output dir: `dist/client` (`default` inline entry `splash.html`, `game` expanded entry `game.html`)
  - Server output dir: `dist/server` (`index.cjs`)
  - Bundling rule: Uses **Devvit Web only** (`@devvit/web/client`, `@devvit/web/server`, `@devvit/start/vite`). Legacy `@devvit/public-api` Blocks code must NEVER be used.

---

## 2. Technology Architecture

### Core Stack (`package.json`)
| Layer | Technology & Version (`package.json`) | Notes |
| --- | --- | --- |
| UI | React `19.3.1`, `react-dom` `19.3.1`, Tailwind CSS `4.3.5` (`@tailwindcss/vite`) | Mobile + desktop responsive layout (`min-h-screen`, `touch-none` buttons) |
| Language & Build | TypeScript `6.0.3`, Vite `8.3.7`, `@vitejs/plugin-react` `6.3.0` | `assetsInclude: ['**/*.glb']` in `vite.config.ts`; `rewriteRelativeImportExtensions: true` |
| 3D Engine | Three.js `0.187.0` (`three`, `@types/three`) | Lazy-loaded via React `lazy()` inside `SprintRaceView.tsx`; `GLTFLoader` + `SkeletonUtils` |
| Backend Runtime | Hono `4.13.17`, `@hono/node-server` `2.1.6`, `@devvit/web` `0.15.6` | Serverless Node.js (`>=24.0.0`, `.nvmrc`) serving `/api/*` and `/internal/*` |
| Linting / Test | ESLint `10.14.0` + `typescript-eslint`, `node --test` + `--experimental-strip-types` | Zero third-party unit test runner needed |

### Code Style & Devvit Constraints (`C:\OLYMPULSE\AGENTS.md`)
Always obey `AGENTS.md`:
1. Prefer `type` aliases over `interface`.
2. Prefer named exports over default exports.
3. **Never cast TypeScript types** (`as Type` is forbidden; `as const` is fine only where idiomatic).
4. Client browser API restrictions inside Reddit iframe:
   - Use `navigateTo` from `@devvit/web/client` instead of `window.location` / `window.assign`.
   - Use `showToast` / `showForm` instead of `window.alert`.
   - No inline `<script>` inside HTML files.
   - Any new menu item endpoint in `src/server/routes/` must be registered in `devvit.json`.

### Key Repository Folders & Responsibilities

#### Production Code (`src/`)
- **`src/shared/`**
  - `olympulse.ts`: Shared pure types for difficulties (`DifficultyId`, `DifficultyConfig`), multi-event ID (`EventId = 'sprint-100m' | 'keirin'`), sprint phases/countdown steps/poses (`RacePhase`, `CountdownStep`, `AthletePose`, `TimingGrade`), selectable athlete identities & profiles (`AthleteId`, `AthleteAttributes`, `AthletePhysicsModifiers`, `TeamInfo`, `AthleteIdentity`), input events (`RaceInputEvent`), and results (`RacerResult`, `RaceResult`, `LeaderboardEntry`).
  - `api.ts`: Starter template types (`InitResponse`, `IncrementResponse`, `DecrementResponse`).
- **`src/client/`**
  - `splash.tsx` / `splash.html`: Original OLYMPULSE 100m Sprint Heat inline Reddit card aligned with the broadcast design system (`#080b10` / `#10151e` / `#d4a72c` / orange `#f97316`, 4-lane club strip, zero Three.js/Snoo imagery, `11,696` B `default.js` entry) with **Tap to Start** triggering `requestExpandedMode(e.nativeEvent, 'game')`.
  - `game.tsx` / `game.html`: Expanded View React root rendering the OLYMPULSE **Event Selection Hub** (`100m Dash` + `Keirin Cycling`) lazy-loading `<SprintRaceView />` or `<KeirinRaceView />` with `viewport-fit=cover` safe-area support.
  - `index.css`: Shared broadcast CSS design tokens (`--op-bg`, `--op-surface`, `--op-accent`, `--op-gold`) plus restrained entrance transitions (`broadcastSlide`, `pop`) and 2D stride animations.
  - `module.d.ts`: Declares `*.png`, `*.jpg`, `*.glb`, `*.glb?url` for TypeScript/Vite.
  - **`src/client/config/`**
    - `athletes.ts`: Defines `ATHLETE_PROFILES` (`volt`, `nova`, `terra`, `aether`) with equal-budget `420` point 5-stat profiles (`reaction`, `acceleration`, `topSpeed`, `stamina`, `burst`), bounded `modifiers`, `buildHeatRoster(selectedPlayerId)`, and compatibility exports (`HUMAN_PLAYER_IDENTITY`, `CPU_ROSTER`, `HUMAN_DEFAULT_LANE`).
    - `difficulty.ts` & `difficulty.test.ts`: Defines 3 balanced difficulty presets (`beginner`, `intermediate`, `advanced`).
    - `responsiveLayout.ts` & `responsiveLayout.test.ts`: Pure height/width/pointer classification (`classifyRaceViewportLayout` returning `'mobile-portrait' | 'mobile-landscape' | 'desktop'`) plus deterministic mobile Sprint/Burst control state guards (`shouldSprintButtonTriggerStartAction`, `canDedicatedBurstButtonActivate`).
  - **`src/client/engine/`**
    - `sprintPhysics.ts` & `sprintPhysics.test.ts`: Pure functional deterministic physics engine applying bounded `AthletePhysicsModifiers` across start/accel/topSpeed/staminaDrain/burstPower, tuned `'perfect'` final burst impulse/top-end/duration (`MAX_REFERENCE_SPEED = 5.1`), countdown, false-start penalties, and finish/podium ranking.
    - `cpuDriver.ts` & `cpuDriver.test.ts`: Seeded deterministic AI decision driver skipping `primaryRacerId` + non-CPU racers, controlling whichever 3 athletes were not selected by the human player.
    - `prng.ts` & `prng.test.ts`: Seeded PRNG (`createSeededRng`, `deriveSubSeed`).
  - **`src/client/hooks/`**
    - `useSprintEngine.ts`: React game loop (`requestAnimationFrame`), `selectedAthleteId` + `selectAthlete`, desktop controls (`onSprintPointerDown`, `onActionPointerDown`, `Space`, `Enter`) + mobile separate touch handlers (`onMobileSprintPointerDown` handling Start Reaction + False Starts + seamless Sprint hold/release, `onSprintPointerEnd`, `onMobileBurstPointerDown` strictly locked until Phase 3), Web Audio optional beeps, and decoupled DOM/3D `renderSnapshotRef`.
    - `useKeirinEngine.ts`: React fixed-step (`1/60s` accumulator) Keirin loop driving `stepRideParser`, PC keyboard (`Space`, `A`/`D`, `Left`/`Right`, `Esc`, `Enter`), mobile touch controls (`onRidePointerDown`/`End`, `onSteerPointerDown`/`Move`/`End`), Web Audio bell/countdown/finish tones, rider selection, and difficulty switching.
    - `viewportLayout.ts`: `useViewportLayout` listener syncing orientation/resize layout mode smoothly without interrupting active race state or unmounting WebGL.
  - **`src/client/keirin/`** *(Game 2: Keirin Cycling — London 2012-inspired 6-rider indoor velodrome race)*
    - `types.ts`: Keirin race/phase/effort/AI/Derny/contact-reason/drivetrain-pose/HUD types (`KeirinRaceState`, `KeirinRiderState`, `DernyState`, `RideEffortMode`, `KeirinContactReason`, `KeirinAiState`, `VelodromeTrackPose`, `KeirinHudSnapshot`).
    - `config.ts`: Tunable `KEIRIN_CONFIG`, `RIDE_PARSER_TUNING`, `KEIRIN_PHYSICS_TUNING` (including fixie `wheelRadiusMeters = 0.34`, `gearRolloutMetersPerCrank = 6.98`, `bankElevationExchangeFactor`, soft Derny buffer, directional rear/side collision thresholds & cooldown), `KEIRIN_DIFFICULTIES`, and 6-rider `KEIRIN_ROSTER`.
    - `velodromeMath.ts`: Closed parametric 250m banked oval (`sampleVelodromeTrack`, `computeTrackBankAndTurnSign`) with continuous `250m` lap seam and eased banking roll.
    - `controlsParser.ts`: Single `Ride` input parser (`stepRideParser`) with smoothed cadence EMA distinguishing deliberate taps -> `accelerate`, sustained hold (`>= 0.24s`) -> `cruise` + stamina recovery, rapid tapping (`>= 3.3 Hz`) -> `sprint` + stamina drain, and idle -> `coast`.
    - `physics.ts`: `createInitialKeirinRace`, `startKeirinIntro`, `skipKeirinIntro`, `startKeirinCountdown`, `toggleKeirinPause`, distance-locked fixed-gear wheel & crank rotation (`advanceDrivetrainAngles`), banking elevation kinetic exchange, punchy tap `accelerate` torque (`accelMps2`), soft Derny buffer & clean inner-apron pull-off, directional & severity-proportional `resolveRiderCollisions` (`rear-wheel`, `side-rub`, `apron-edge` reasons + cooldown), continuous post-finish lane rollouts & celebration clock (`finishWinnerElapsedSec`), and `toKeirinHudSnapshot`.
    - `aiDriver.ts`: `computeAiControlsForRace` implementing 6 tactical AI states (`following-derny`, `pack-positioning`, `sprint-prep`, `attacking`, `final-sprint`, `finished`), Derny echelon paceline formation, `isSideCorridorOccupied` anti-overlap checks, inner-line defense, and banked outside sling-shot overtaking.
    - `buildVelodrome.ts`: Preserved procedural indoor banked velodrome (`sampleVelodromeTrack` spline mesh, blue *Cote d'Azur* apron, black/red/blue track lines, checkered finish line, gantry, infield, roof trusses, pack-tracking shadow frustum, `dispose()`).
    - `buildCyclistRig.ts`: Procedural fallback cyclist/bike/Derny builder used transiently during initial scene load and on asset-load failure fallback (`CyclistRig` / `DernyRig` types).
    - `keirinAssetLoader.ts`: Singleton cached loader reusing the 4 existing MPFB2 athletes + `clipsByName` (`loadMixamoAssets()`) without duplication and fetching the 5 Keirin GLBs (`apex_athlete.glb`, `solar_athlete.glb`, `keirin_track_bike.glb`, `keirin_derny.glb`, `keirin_aero_helmet.glb`).
    - `KeirinCyclistActor.ts`: Instantiates realistic GLB cyclists (`createGlbCyclistRig`) with per-team bike recoloring, matte non-plastic skin overrides (`roughness >= 0.66`), compact skull-hugging `keirin_aero_helmet.glb` + translucent tinted visor (`opacity = 0.42`, `depthWrite = false`), fitted short-sleeve skinsuit arm bands, aero crouch posture (`torsoPitch`), synchronized wheels/crank/pedals, standing accel/sprint sway, lightweight per-chain matrix updates (avoiding recursive whole-rig traversals), closed-form 2-bone leg & arm IK (`solveTwoBoneChainWorld`), palm-oriented curled finger grip around drop bars / tops, and smooth bike-mounted V-salute winner celebration without binary clip snaps, plus MPFB2 human-pacer `createGlbDernyRig`.
    - `keirinCameraRig.ts`: `KeirinBroadcastCameraRig`, `constrainCameraToVelodrome` (enforcing indoor bowl bounds above timber deck/infield, inside outer wall, below `13.2m` ceiling), and `computeKeirinCameraTargets` implementing 8 smooth broadcast stages (`intro-establishing`, `intro-athlete-focus`, `intro-hero`, `paced-pack`, `main-chase`, `final-sprint`, `finish-line`, `winner-celebration`) with continuous open-infield polar winner orbit (`winnerRiderId`), gentle transition pan for non-winning finishers, narrow-portrait (`aspect < 0.85`) FOV compensation, and severity-scaled collision shake.
    - `KeirinSceneController.ts`: Three.js velodrome renderer (`ResizeObserver`, DPR cap `1.75` desktop / `1.5` mobile, continuous render-frame position/lane interpolation smoothing discrete `1/60s` physics steps, asynchronous GLB upgrade over instant fallback rigs, `webglcontextlost` 2D fallback, `dispose()`).
    - `keirinEngine.test.ts`: `9` Node unit tests covering ride input parsing, `250m` oval seam/banking continuity, directional slipstream drafting, full 6-rider race + Derny exit + pause + immutable `1..6` standings, stamina depletion sprint penalty, track-edge scrub, distance-locked wheel/crank sync, directional rear-wheel collisions, multi-stage camera targets, post-race infield camera bounds across ranks `1..6` in landscape & portrait plus authoritative winner targeting, intro/skip flow, tap acceleration, continuous finish rollout, and multi-difficulty (`beginner`/`intermediate`/`advanced`) Phase 8 heat balance simulation.
  - **`src/client/three/`**
    - `StadiumSceneController.ts`: Owns `THREE.WebGLRenderer` (`ACESFilmicToneMapping`, `PCFSoftShadowMap`, DPR cap `1.75` desktop / `1.5` mobile `<640px`), `Scene`, `PerspectiveCamera`, `BroadcastCameraRig`, stadium environment, breakable finish ribbon stepping, one-shot offscreen `WebGLRenderTarget` GLB portrait capture (`onPortraitsReady`), athlete actor lifecycle, live `visualDistances` map, WebGL context-loss handler, and `dispose()`.
    - `buildStadium.ts`: Procedural 100m 4-lane terracotta track (`LANE_WIDTH = 1.6m`, `getLaneCenterX(1..4) = -2.4, -0.8, +0.8, +2.4`), stands, floodlights, start/15m/75m/100m markers, split two-half breakable finish ribbon + deterministic `stepFinishTapeState` (breaks once on first finisher cross), and pack-tracking `DirectionalLight` shadow frustum.
    - `cameraRig.ts`: `BroadcastCameraRig` + `resolveAuthoritativeWinner` with 3 broadcast stages + lineup presentation: (A) `idle` low-blocks -> wide stadium sweep -> blocks settle behind selected player (`playerLane`), (B) genuine third-person chase camera directly behind whichever athlete is selected (`X = playerX`) looking forward down `-Z` with burst FOV punch, and (C) finish camera tracking the authoritative winner (`getAuthoritativeFinishRank`) from a lower front-3/4 angle before framing the centered 4-athlete rank lineup (`allFinishedElapsedSec >= 6.8s`).
    - `mixamoAssetLoader.ts`: Singleton cached `GLTFLoader` pipeline loading the 4 realistic athlete GLBs + 1 shared `nova-poc-v3-anims.glb` in parallel, validating skeleton & animation compatibility (`isMixamoClipName`), and falling back to dynamic-imported X Bot assets only if primary roster loading or validation fails.
    - `rosterModelSpec.ts`: Pure TS helpers (safe for Node `node --test` without `.glb` bundler loaders) for team resolution (`resolveRosterTeamId`), bone verification (`collectSkeletonBoneNames`, `findMissingClipBones`, `validateAthleteCompatibility`), and mesh material role classification (`classifyRosterMaterialRole`).
    - `MixamoAthleteActor.ts`: Instantiates per-lane athletes via `SkeletonUtils.clone`, preserves realistic PBR textures on cloned per-actor `MeshStandardMaterial`s, enforces alpha-cutout depth testing on hair/brows/lashes (`transparent = false, alphaTest = 0.3, depthWrite = true`), runs ONE `THREE.AnimationMixer` per actor, phase-syncs locomotion clips, drives visual-only post-finish deceleration runoff (`<= 4.5m`), staggered losing walk-offs, and smooth rank lineup positioning + camera facing (`stepPostFinishTransform` + `resolvePostFinishCommandWithMovement`), and cleanly disposes per-actor materials.
    - `mixamoAnimationMap.ts` & `mixamoAnimationMap.test.ts`: Maps gameplay states and authoritative finish ranks to 16-clip animation commands (`REQUIRED_ROSTER_CLIPS` = 16 clips), pure post-finish walk-off & side-by-side rank lineup math (`getPostFinishLineupSlot`, `stepPostFinishTransform`, `resolvePostFinishCommandWithMovement`), and fallback resolution (`resolveAvailableAnimationCommand`).
    - `buildAthleteRig.ts`: Procedural athlete geometry module from early prototyping (updated `resolveLegacyAthleteKey` for `player-*`/`cpu-*` IDs; live 3D rendering uses `MixamoAthleteActor.ts` + GLBs).
    - `palette.ts` & `webglSupport.ts`: Broadcast stadium color palette & `isWebGLAvailable()` detector.
    - `threeIntegration.test.ts`: Tests athlete lane alignment, biomechanics math, camera tracking across any selected lane/winner/lineup, breakable finish ribbon state, roster lane/bib mapping, material classification, and skeleton validation.
  - **`src/client/components/`**
    - `SprintRaceView.tsx`: Full-screen state-aware shell (`h-[100dvh]` persistent `<LazyThreeSprintViewport />` never unmounted across setup, active race, results, or orientation changes): translucent setup overlay (`<AthleteSelectCard />` <-> `<DifficultySelectCard />` over live stadium), unobstructed full-screen 3D racing with compact broadcast timing bug/SVG audio-view-exit controls, upper-center countdown/GO signal, Phase 3 `<BurstMeter />`, desktop bottom horizontal broadcast HUD + `SPACE`/`ENTER` triggers, mobile edge `<MobileOverlayHudBars />` + Sprint/Burst thumb pads, and post-race `<PodiumResultsCard />` with **View Track Lineup** peek toggle.
    - `MobileOverlayHudBars.tsx`: Zero-layout-impact vertical overlay bars (`pointer-events-none absolute inset-0 z-10`) over the 3D viewport — left-edge vertical Stamina (`STM`) and right-edge vertical Burst (`BST`) + Pace (`PCE`) driven via compositor `scaleY` transforms with `tabular-nums`.
    - `AthleteSelectCard.tsx`: Broadcast contender selection panel with club color stripes, bib/lane badges, one-shot rendered GLB portraits (crest fallback), custom athlete bios, strengths/weaknesses, and 5 real gameplay attribute bars.
    - `DifficultySelectCard.tsx`: Broadcast competition-tier selector preserving `selectedAthleteId`, official 4-lane starting list highlighting `PLAYER (YOU)` vs CPU rivals, and **← Change Sprinter** return button.
    - `PodiumResultsCard.tsx`: Broadcast winner summary header (`WINNER` + muted gold `#d4a72c` clock + finish rank badge), elevated Silver/Gold/Bronze podium, 4-lane split table, telemetry split row, and prominent **Race Again** / **Change Setup** controls.
    - `BurstMeter.tsx`: Broadcast Final Burst timing rail (`FINAL BURST` chyron, `tabular-nums` charge readout, clean green/amber zones & high-contrast needle) supporting both desktop and compact mobile overlays.
    - `ThreeSprintViewport.tsx`: Mounts `StadiumSceneController` filling container (`h-full w-full`), relays `onPortraitsReady`, displays loading state, and triggers `onFallbackTo2D` on error/WebGL loss.
    - **`src/client/components/keirin/`**
      - `KeirinRaceView.tsx`: Full-screen `100dvh` WebGL velodrome container (never unmounted on orientation changes) + 2D oval fallback view on WebGL loss.
      - `KeirinSetupCard.tsx`: Broadcast setup overlay with 6 selectable riders, 3 competition tiers, control legend, **Start Keirin Heat**, and **← Game Selection**.
      - `KeirinHudOverlay.tsx`: Top broadcast bug (`KEIRIN • LAP X/3 • XM LEFT`), `POS/6`, `KM/H`, Pause/SFX controls, left-edge vertical Stamina (`STM`) bar, `SLIPSTREAM DRAFT` cue, countdown/Derny banners, Pause modal, desktop key legend, and mobile dual thumb controls (Left Touch Steer slider + Right single `RIDE` pad).
      - `KeirinResultsCard.tsx`: Post-race winner hero banner + `1st..6th` standings table + **Race Again**, **Change Rider**, and **Game Selection**.
  - **`src/client/assets/models/`**
    - Approved 100m Dash & shared human GLBs: `volt_athlete.glb`, `nova_concept_a.glb`, `terra_athlete.glb`, `aether_athlete.glb`, `nova-poc-v3-anims.glb`.
    - Keirin Phase 4 Blender 5.3 + MPFB2 GLBs: `apex_athlete.glb` (`1,955,752` B), `solar_athlete.glb` (`1,740,324` B), `keirin_track_bike.glb` (`263,492` B), `keirin_derny.glb` (`785,856` B), `keirin_aero_helmet.glb` (`29,140` B).
    - Preserved X Bot fallback GLBs: `xbot-character.glb`, `animations.glb`.
- **`src/server/`** *(Currently starter template)*
  - `index.ts`: Hono server entrypoint wiring `/api/*` and `/internal/*`.
  - `routes/api.ts`: Template endpoints `/api/init`, `/api/increment`, `/api/decrement` reading/writing Redis `'count'`. **Planned, NOT yet implemented:** Race result submission, personal best storage, and community Redis leaderboards.
  - `routes/menu.ts`, `forms.ts`, `triggers.ts`: Starter Devvit menu/install hooks.

#### Experimental Art Pipeline (`C:\OLYMPULSE\art-source\`, Gitignored)
- `art-source/mpfb2-poc/`: All Blender 5.3 + MPFB2 generation, uniform texturing, polishing, verification scripts, backups, and renders:
  - Approved master GLBs matching `src/client/assets/models/`: `nova_concept_a.glb`, `volt_athlete.glb`, `terra_athlete.glb`, `aether_athlete.glb`, `nova-poc-v3-anims.glb`.
  - Earlier backups preserved safely inside `art-source/mpfb2-poc/backups/pre-polish/` and `art-source/mpfb2-poc/backups/pre-correction/`.
  - Key Blender/Node scripts in `art-source/mpfb2-poc/scripts/`: `build_nova_poc.py`, `build_nova_v2.py`, `build_nova_v3.py`, `finalise_nova_concept_a.py`, `roster_pipeline.py`, `polish_roster_glbs.py`, `fix_final_roster_issues.py`, `build_shared_anims_v4.py`, `verify_roster_athlete.mjs`.
  - CC0 MakeHuman asset ZIPs in `art-source/mpfb2-poc/asset-packs/`: `makehuman_system_assets_cc0.zip`, `shirts01_cc0.zip`, `pants01_cc0.zip`.
- `art-source/mixamo/animations/`: Preserved unmodified Mixamo FBX source clips (`Walking.fbx`, `Jogging.fbx`, `Happy Idle.fbx`, `Falling.fbx`, `Sad Idle.fbx`, `Sad Idle (1).fbx`, `Salsa Dancing.fbx`, `Defeated.fbx`).
- `art-source/m3b-backup/`: Pre-3C backups of the original 8-clip `nova-poc-v3-anims.glb` (`nova-poc-v3-anims-poc.glb`, `nova-poc-v3-anims-prod.glb`).
- `art-source/m2-backup/`: Milestone 2 pre-integration backup of X Bot GLBs and original TypeScript integration modules (`athletes.ts`, `mixamoAssetLoader.ts`, `mixamoAnimationMap.ts`, `MixamoAthleteActor.ts`, `StadiumSceneController.ts`).

---

## 3. Current Game: 100m Dash

All 100m Dash simulation mechanics live in pure functions (`src/client/engine/sprintPhysics.ts`, `cpuDriver.ts`, `difficulty.ts`) and are thoroughly covered by regression unit tests. **Do not modify these rules unless explicitly asked by the user.**

### Gameplay Flow & 3 Phases
1. **Race Setup & Countdown (`idle` -> `countdown`)**:
   - Countdown sequence: `READY` (`750ms`) -> `3` (`700ms`) -> `2` (`700ms`) -> `1` (`700ms`) -> variable `SET...` (`750–2250ms` seeded unpredictability) -> `GO!`.
   - Waiting in blocks for **Start Reaction**: Pressing `Enter` or tapping **START NOW!** (`ACTION_PRESS`) once `GO!` fires grades reaction into:
     - **Perfect Start**: Launch `3.85 m/s`, `+35%` Burst Charge, `4.0s` start speed bonus.
     - **Good Start**: Launch `3.10 m/s`, `+20%` Burst Charge, `2.8s` start speed bonus.
     - **Late / Timeout (`autoLateMs`)**: Launch `2.05 m/s`, `+5%` Burst Charge, no bonus.
   - **False Start**: Triggering `ACTION_PRESS` during active false-start steps (`ready..set` on Intermediate/Hard; `set` only on Easy) incurs `0 m/s` stumble delay (`650ms` Easy / `950ms` Intermediate / `1350ms` Hard), resets `burstCharge = 0`, starts rivals immediately, and triggers the `stumble` pose.
2. **Phase 1 — Start (`0–15m`) & Phase 2 — Drive (`15–75m`)**:
   - Hold `Space` or hold **Hold to Sprint** (`SPRINT_HOLD`) to accelerate and earn **Burst Charge**; release (`SPRINT_RELEASE`) to coast (`1.5 m/s` target) and recover stamina.
   - Speed curves by stamina (`getDriveSprintTargetAndRate` + per-athlete `paceMultiplier`):
     - High stamina (`>= 50` sweet spot): target `3.25` (max rate `2.8`)
     - Mid stamina (`20–49`): target `2.95` (rate `2.0`)
     - Low stamina (`< 20`): target `2.35` (rate `1.1`)
     - Exhausted (`stamina <= 0` until recovery past `15 / 20 / 25`): speed capped at `1.92`, slow rate `0.75`.
3. **Phase 3 — Final Burst (`75–100m`)**:
   - Unlocks at `distance >= 75m` if `!burstUsed` and `burstCharge > 0`.
   - Visual `<BurstMeter />` oscillates (`gaugeCycleMs`: `1550ms` Easy, `1300ms` Intermediate, `1050ms` Hard; target center `0.65`).
   - Pressing `Enter` / tapping **BURST!** triggers a zero-stamina-drain velocity surge (`sprint` animation + team highlight) scaled by accuracy (`perfect`, `good`, `early`/`late`) and accumulated `burstCharge` (`MAX_REFERENCE_SPEED = 4.7`).
4. **Controls**:
   - Desktop: `Space` (hold/release sprint effort), `Enter` / `NumpadEnter` (start reaction & final burst).
   - Mobile / Pointer: Dual `touch-none` buttons with pointer capture (`Hold to Sprint` / `BURST!` + `START NOW!`).
5. **Difficulty Levels (`src/client/config/difficulty.ts`)**:
   - **Just Here for the Medal (`beginner` / Easy)**: Gentle drain (`8.0/s`), fast recovery (`30.0/s`), false start active only on `set` (`650ms`), generous windows (`360ms` / `700ms` / `1400ms`), CPU pace `[0.84, 0.90]`, `30%` CPU mistake chance.
   - **Weekend Warrior (`intermediate` / Intermediate, Default)**: Drain `11.0/s`, recover `24.0/s`, false start active from `ready` (`950ms`), windows `280ms` / `550ms` / `1200ms`, CPU pace `[0.93, 0.97]`, `14%` mistake chance. Regression benchmarks locked in `sprintPhysics.test.ts` (Optimal `~30.94s`, Average `~33.73s`, ContinuousHold `~41.59s`, Struggling `~44.44s`).
   - **Who Hurt You? (`advanced` / Hard)**: Drain `14.0/s`, recover `18.5/s`, false start active from `ready` (`1350ms`), tight windows `200ms` / `400ms` / `1000ms`, CPU pace `[0.98, 1.00]`, `3%` mistake chance.
6. **Results & Podium**:
   - Sorted by `finishTimeMs`, displays 1st/2nd/3rd podium cards, full 4-lane standings (`Lane` + `Team` + `Time`), plus Start grade/ms, Burst grade/charge %, Peak Pace %, and **Race Again** / **Change Difficulty** actions.

---

## 4. Athlete Roster & 3D Model Architecture

### Official 4-Lane Roster (`athletes.ts` + `src/client/assets/models/`)
| Lane | Team (`code`) | Athlete (Selectable `human` / `cpu`) | Bib | Colors | Production GLB (`bytes`) | Tris / Height |
| --- | --- | --- | --- | --- | --- | --- |
| **1** (`X = -2.4m`) | VOLT Velocity (`VOLT`) | Kira Vance (`player-volt` / `cpu-volt`, Fast Starter) | `01` | Cyan `#06b6d4` / Graphite / Silver | `volt_athlete.glb` (`2,703,220`) | `46,876` / `1.753 m` |
| **2** (`X = -0.8m`) | NOVA Athletics (`NOVA`) | Devon Mercer (`player-nova` / `cpu-nova`, All-Rounder, default) | `02` | Vivid Orange `#f97316` / Graphite / Gold | `nova_concept_a.glb` (`2,505,472`) | `42,550` / `1.831 m` |
| **3** (`X = +0.8m`) | TERRA Track Club (`TERRA`) | Mateo Solis (`player-terra` / `cpu-terra`, Power Endurance) | `03` | Emerald `#10b981` / Graphite / Gold | `terra_athlete.glb` (`2,573,408`) | `45,278` / `1.878 m` |
| **4** (`X = +2.4m`) | AETHER Striders (`AETHER`) | Sora Takahashi (`player-aether` / `cpu-aether`, Late Closer) | `04` | Violet `#a855f7` / Graphite / Silver | `aether_athlete.glb` (`2,389,420`) | `43,944` / `1.694 m` |

### Skeletons, Animations & Fallback Assets
- **Primary Shared Animation Library:** `src/client/assets/models/nova-poc-v3-anims.glb` (`1,826,620` B) — loaded **once** via `mixamoAssetLoader.ts` and shared by all 4 actors (`156` tracks per clip across the `52`-bone `mixamorig` skeleton, retargeted via `build_shared_anims_v4.py`).
  - Contains `16` Mixamo-compatible animations retargeted for MPFB2 `52`-bone skeletons:
    - Original `8` clips preserved: `standing_idle` (`6.03s`), `breathing_idle` (`9.97s`), `crouched_to_sprinting` (`0.53s`), `slow_run` (`0.77s`), `standard_run` (`0.77s`), `fast_run` (`0.57s`), `sprint` (`0.57s`), `victory` (`8.57s`).
    - Added `8` retargeted clips with stripped/contained root motion: `walking` (`1.03s`, stripped forward displacement, `0.0 rad` loop seam), `jogging` (`2.57s`, stripped forward displacement, `0.0 rad` loop seam), `happy_idle` (`2.93s`), `falling` (`4.50s`, stripped horizontal drift), `sad_idle` (`2.67s`, head-down slump), `sad_idle_kick` (`2.80s` from `Sad Idle (1).fbx`, frustrated right-foot ground kick), `defeated` (`6.73s`), and `salsa_dancing` (trimmed `3.60s` bounded dance with lateral envelope clamped/windowed smoothly back to lane center).
  - Compatibility confirmed (`0` missing bones across all `16` clips × `4` athletes via `validateAthleteCompatibility`).
- **Post-Race Behaviour & Fallback Mapping (`mixamoAnimationMap.ts` & `MixamoAthleteActor.ts`):**
  - After crossing `100m`, each runner performs visual-only exponential deceleration runoff (`<= 4.5m` past tape, resetting to `0` on restart; authoritative `sprintPhysics.ts` scores remain untouched), transitioning cleanly `jogging` (`0.72s`) -> `walking` (`1.85s` winner / staggered `2.00..2.72s` others) -> rank-based reactions:
    - **1st Place (Winner):** `victory` -> `salsa_dancing` (`LoopOnce`, bounded) -> `happy_idle`.
    - **2nd Place:** `sad_idle_kick` (`LoopOnce`) -> `breathing_idle` -> `sad_idle`.
    - **3rd Place:** `defeated` (`LoopOnce`) -> `breathing_idle`.
    - **4th Place:** `sad_idle` -> `breathing_idle` -> `standing_idle`.
  - `resolveAvailableAnimationCommand` preserves backward compatibility if fewer clips are present (e.g., X Bot `15`-clip `animations.glb` or minimal `8`-clip bundles).
- **X Bot Fallback (`xbot-character.glb` `1,794,604` B, `65` bones + `animations.glb` `2,076,888` B, `15` clips):** Dynamically `import()`ed **only** if primary roster loading or skeleton validation throws. Normal 3D runs download `11,998,140` bytes (`11.44 MiB`) across the 5 roster GLBs (`volt_athlete.glb`, `nova_concept_a.glb`, `terra_athlete.glb`, `aether_athlete.glb`, `nova-poc-v3-anims.glb`) instead of loading X Bot alongside the realistic roster. If WebGL is unavailable or fails (`webglcontextlost`), `SprintRaceView` gracefully drops to the 2D `<AthleteSprite />` track.
- **Cutout Hair/Brow/Lash Enforcement:** `MixamoAthleteActor.ts` clones materials per athlete (`Material.clone()` keeping GPU textures shared) and overrides hair/eyebrow/eyelash materials to `transparent: false, alphaTest: 0.3, depthWrite: true, side: THREE.DoubleSide` so Three.js WebGL does not Z-sort translucent hair cards.

---

## 5. Milestone History

1. **Milestone 1 — Original Playable 100m Dash (`c385981` + uncommitted Stage 1–3 work):**
   - Built React + Devvit Web UI, `sprintPhysics.ts`, seeded `cpuDriver.ts`, 3 difficulties, burst timing gauge, 2D lane view, and regression test suite (`24` baseline unit tests).
2. **Milestone 2 — Three.js Broadcast Stadium & Animated X Bot Athletes:**
   - Added lazy-loaded `<ThreeSprintViewport />`, `StadiumSceneController`, 100m stadium (`buildStadium.ts`), 4-phase broadcast camera (`cameraRig.ts`), Mixamo animation state machine (`mixamoAnimationMap.ts`), and 4 team-tinted X Bot runners (`xbot-character.glb` + `animations.glb`).
   - Verified playable inside Reddit WebView playtest (manual **Tap to Start** past Reddit's trusted-event iframe gate); identified that X Bot mannequin visuals needed realistic human athlete replacements.
3. **Milestone 3A — MPFB2 + Blender 5.3 Athlete Research, Look-Dev & Polish:**
   - Adopted strict ₹0 MPFB2 + Blender 5.3 + CC0 asset packs pipeline under `art-source/mpfb2-poc/`.
   - Created and iterated NOVA (`v1 -> v2 -> v3 -> Concept A finalised`), then batch-produced all 4 distinct athletes (`VOLT`, `NOVA`, `TERRA`, `AETHER`), fixed eye iris textures/shaders (`OPAQUE`), switched hair/brows/lashes to cutout alpha (`MASK`/`CLIP`), synced chest/back bib numbers (`01 VOLT`, `02 NOVA`, `03 TERRA`, `04 AETHER`), and repaired TERRA's collar/armhole seams (`collar` pose penetrations reduced from `266` to `0`, worst penetration `-18.82mm` -> `-4.86mm` in Blender posed checks; *minor close-up note*: 2 tiny ~2px shoulder-crest horizon specks behind TERRA's trapezius ridge and mild left armpit fold remain only at extreme chest close-up).
4. **Milestone 3B — Production Roster Integration & Verification Build (`ba3ac77`):**
   - Staged approved GLBs + shared animation library into `src/client/assets/models/` while preserving `m2-backup/` and dynamic X Bot fallback + 2D WebGL fallback.
   - Updated `athletes.ts`, `mixamoAssetLoader.ts`, `rosterModelSpec.ts`, `mixamoAnimationMap.ts`, `MixamoAthleteActor.ts`, and unit tests.
   - **Verified locally (Node + Three.js + Vite):** Checks passed (`tsc`, `eslint`, `26/26` unit tests, `vite build`, `dist/client` GLB compatibility & multi-actor phase simulation).
   - **Limitation:** Live browser / Reddit WebView visual & performance verification has **not** been executed yet.
5. **Milestone 3C — 100m Dash Polish, Selectable Athletes & Presentation (Complete Locally, Uncommitted over `ba3ac77`):**
   - **Task 1 (Splash & Finish Time Freeze):**
     - Replaced starter Snoo template in `src/client/splash.tsx` with original OLYMPULSE 100m Sprint Heat card (`dist/client/default.js` `12,135` B).
     - Exposed explicit `playerFinishTimeMs: number | null` on `SprintHudSnapshot` (`src/client/types/sprint.ts`, `src/client/engine/sprintPhysics.ts`) and rendered that frozen time in `src/client/components/SprintRaceView.tsx` finish waiting banner.
   - **Camera & 16-Clip Post-Race Animation Library Upgrade:**
     - Retargeted `5` new Mixamo FBX clips (`Walking.fbx`, `Sad Idle.fbx`, `Sad Idle (1).fbx`, `Salsa Dancing.fbx` trimmed bounded `3.60s`, `Defeated.fbx`) plus `Jogging.fbx`, `Happy Idle.fbx`, `Falling.fbx` alongside all `8` original clips into `16`-clip `nova-poc-v3-anims.glb` (`1,826,620` B; pre-edit backups preserved in `art-source/m3b-backup/`).
     - Upgraded `BroadcastCameraRig` (`cameraRig.ts`) and `StadiumSceneController.ts` with intro sweep, direct behind-player third-person chase camera (`X = playerX`), authoritative winner tracking (`resolveAuthoritativeWinner`), and final results lineup framing.
   - **Athlete Selection, Balanced Profiles, Finish Ribbon, Walk-Offs & Lineup, Perfect Burst Balance:**
     - Generalized `athletes.ts`, `shared/olympulse.ts`, `useSprintEngine.ts`, `cpuDriver.ts`, `sprintPhysics.ts`, `MixamoAthleteActor.ts`, and `SprintRaceView.tsx` so ANY of VOLT, NOVA, TERRA, or AETHER can be selected by the player while preserving official lanes/bibs and assigning the remaining 3 to CPU AI.
     - Added `<AthleteSelectCard />` + updated `<DifficultySelectCard />` with equal-budget `420`-point 5-stat profiles (`Reaction`, `Acceleration`, `Top Speed`, `Stamina`, `Burst`), bounded gameplay modifiers in `sprintPhysics.ts`, and one-shot `WebGLRenderTarget` portrait capture in `StadiumSceneController.ts` reusing cached GLB rigs.
     - Implemented split two-half breakable finish ribbon (`buildStadium.ts` `stepFinishTapeState`), breaking once on the first finisher crossing without touching official race finish times.
     - Added staggered losing walk-offs (`3rd`/`4th` depart safely behind celebration line while `1st` celebrates and `2nd` recovers) followed by smooth walk into a centered side-by-side rank lineup (`[2nd, 1st (central/forward), 3rd, 4th]`, `1.4m` spacing) facing the finish presentation camera.
     - Balanced `'perfect'` final burst impulse/top-end/duration in `sprintPhysics.ts` (`Optimal` Weekend Warrior benchmark updated intentionally `30.94s -> 30.53s`; `Average`, `ContinuousHold`, and `Struggling` unchanged).
   - **Verified locally (Node + TypeScript + ESLint + Vite):** `tsc --build`, `eslint`, full `32/32` unit tests across `6` suites, and `vite build` passed with zero errors. *(Live browser / Reddit WebView visual verification still pending.)*

6. **Milestone 3D & Final Polish — Responsive Full-Screen Race Experience & Broadcast UI Redesign (Complete Locally, Uncommitted over `ba3ac77`):**
   - Added height/width/pointer-aware viewport layout detection (`responsiveLayout.ts`, `viewportLayout.ts`) covering `mobile-portrait`, `mobile-landscape`, and `desktop` without resetting race state or unmounting `<LazyThreeSprintViewport />` across orientation or state transitions.
   - Upgraded `SprintRaceView.tsx` to a **state-aware full-screen race layout (`h-[100dvh]`)** across Desktop, Mobile Portrait, and Mobile Landscape: live dimmed stadium backdrop behind setup cards (`idle`), full-viewport unobstructed 3D stadium during `countdown` / `running` (hiding setup/footer/webpage chrome, keeping compact top broadcast bug, inline SVG audio/2D/exit buttons, upper-center countdown/GO banner, desktop horizontal broadcast HUD + `SPACE`/`ENTER` dock, and mobile vertical overlay bars `STM`/`BST`/`PCE` + separate Sprint/Burst pads), and post-race results overlay with **View Track Lineup** peek toggle.
   - Established one cohesive **Premium Sports Broadcast Design System** (`index.css` CSS tokens `--op-bg`, `--op-surface`, `--op-accent`, `--op-gold`, charcoal `#080b10`–`#171e2b` surfaces, hairline `white/12` rules, tabular numerals, `#d4a72c` muted gold achievements, zero heavy neon glows/emojis) applied across `AthleteSelectCard.tsx`, `DifficultySelectCard.tsx`, `BurstMeter.tsx`, `MobileOverlayHudBars.tsx`, `PodiumResultsCard.tsx`, `SprintRaceView.tsx`, and `splash.tsx`.
   - **Verified locally:** `npm run test:types`, `npm run lint`, full `34/34` unit tests across `7` suites, and `npm run build` (`995ms`) passed (`0` errors). *(Live desktop & mobile Reddit WebView visual verification still pending.)*
7. **Milestone 4 — Game 2: Keirin Cycling Playable Gameplay Prototype (Complete Locally, Uncommitted over `ba3ac77`):**
   - Added a multi-sport **OLYMPULSE Event Selection Hub** in `src/client/game.tsx` (`EventId = 'sprint-100m' | 'keirin'` in `src/shared/olympulse.ts`) lazy-loading 100m Dash and Keirin Cycling cleanly without altering any 100m Dash physics, AI, camera, GLB, or HUD files (`tools/tsconfig.test.json` updated to include `src/client/keirin/**/*.ts`).
   - Implemented complete London 2012-inspired 3-lap (`750m`) Keirin simulation in `src/client/keirin/`:
     - Single `Ride` input cadence/hold parser (`controlsParser.ts`): deliberate taps -> `accelerate`, sustained hold -> `cruise` + stamina recovery, rapid tapping (`>= 3.3 Hz`) -> `sprint` + stamina drain, idle -> `coast`.
     - Closed parametric `250m` banked velodrome (`velodromeMath.ts`, `40°` turns / `12°` straights), behind-rider slipstream drafting, motorised Derny pacer ramping `11.0 -> 16.4 m/s` before pulling cleanly onto the blue apron (`375m..430m`), pairwise rider lateral push + speed rub collisions, track-edge scrub penalty, and natural post-finish decelerating coast.
     - Six selectable riders (`VOLT`, `NOVA`, `TERRA`, `AETHER`, `APEX`, `SOLAR`) and tactical 6-state AI across `Club Heat`, `Continental Keirin`, and `World Final`.
   - Built Three.js banked velodrome visuals, dynamic banked chase/hero camera (`keirinCameraRig.ts`), WebGL context-loss 2D oval fallback (`KeirinSceneController.ts`), and responsive desktop/mobile portrait & landscape broadcast HUD (`src/client/components/keirin/*`, `src/client/hooks/useKeirinEngine.ts`).
   - **Important Asset Disclosure:** `buildVelodrome.ts` and `buildCyclistRig.ts` currently use **temporary procedural Three.js geometry** (cyclists, racing bikes, Derny pacer, indoor timber bowl/trusses) rather than production Blender/Mixamo cycling GLBs.
   - **Verified locally (Node + TypeScript + ESLint + Vite):** `npm run test:types`, `npm run lint`, `39/39` unit tests across `8` suites (`5/5` Keirin + `34/34` 100m Dash regression), and `vite build` (`859ms`) passed. *(Live browser / Reddit WebView Keirin visual & feel playtest still pending.)*
8. **Milestone 4 — Keirin Upgrade Phases 2 & 3: Drivetrain Sync, Collisions, Pack AI & London 2012 Camera (Complete Locally, Uncommitted over `ba3ac77`):**
   - **Phase 2 (Physics, Sync, Collisions & Pack Behaviour):** Coupled `wheelAngleRad` and `pedalPhaseRad` directly to traveled displacement (`gearRolloutMetersPerCrank = 6.98m`), added analytical 2-link closed-loop leg IK (`solvePedalLegIk` in `buildCyclistRig.ts`) locking shoes onto spinning pedals, added banking elevation kinetic exchange + soft Derny corridor pacing + smooth finish lean damping, upgraded `resolveRiderCollisions` to directional (`rear-wheel` vs `side-rub`) severity-proportional speed scrubs with HUD feedback (`WHEEL CLIP -SPD` / `PACK CONTACT` / `APRON DRAG`), and added echelon pack formation + side-clearance overtake checks + inner-line defense to `aiDriver.ts`.
   - **Phase 3 (London 2012-Inspired Camera):** Replaced single-rate follow logic in `keirinCameraRig.ts` with 7 smoothly damped broadcast stages (`intro-establishing`, `intro-hero`, `paced-pack`, `main-chase`, `final-sprint`, `finish-line`, `winner-celebration`) framing the Derny pack, departing Derny, bell-lap sprint, trackside finish line, and celebrating winner. *(Phases 4–10: Blender human cyclist/bike/Derny GLBs, pre-race multi-rider intros, celebration polish, and live WebView testing remain pending.)*
   - **Verified locally:** `npm run test:types`, `npm run lint`, and targeted `keirinEngine.test.ts` (`7/7` tests passed, `0` skipped) passed after final code edits. *(Live browser/mobile verification still pending.)*
9. **Milestone 4 — Keirin Upgrade Phase 4: Realistic Cyclists, Track Bike & Derny GLBs + Skeletal IK (Complete Locally, Uncommitted over `ba3ac77`):**
   - Added headless Blender 5.3 + MPFB2 script `art-source/mpfb2-poc/scripts/build_keirin_assets.py` (with visual verification render `art-source/mpfb2-poc/renders/keirin/keirin_assets_overview.png`) generating 5 production GLBs into `src/client/assets/models/`: `apex_athlete.glb` (`1,955,752` B), `solar_athlete.glb` (`1,740,324` B), `keirin_track_bike.glb` (`263,492` B), `keirin_derny.glb` (`785,856` B with real posed MPFB2 human pacer), and `keirin_aero_helmet.glb` (`29,140` B).
   - Added `keirinAssetLoader.ts` (reusing the 4 existing MPFB2 athletes via `loadMixamoAssets()` without duplicating models) and `KeirinCyclistActor.ts` (`createGlbCyclistRig` + `createGlbDernyRig`) driving per-team bike recoloring, attached aero helmet & curved visor, skinsuit short sleeves, hidden spike pins/hair, synchronized wheel/crank/pedal rotation, and 3D 2-bone analytical leg & arm IK (`solveTwoBoneChainWorld`) wired asynchronously inside `KeirinSceneController.ts` over instant procedural fallbacks.
   - **Verified locally:** `npm run test:types`, `npm run lint`, full `41/41` `npm run test:unit` across `8` suites (`7/7` Keirin + `34/34` 100m Dash regression), `npm run build` (`1070ms`), and GLB JSON node/material check passed. *(Phases 5–10 & live WebView Three.js playtest of skeletal IK pose in motion remain pending.)*
10. **Milestone 4 — Keirin Visual Fixes & Phases 5, 6, 7 (Complete Locally, Uncommitted over `ba3ac77`):**
    - **Part 0 (Mixamo Checkpoint):** Verified all 16 retargeted clips in `nova-poc-v3-anims.glb` bind cleanly onto all 6 cyclist GLBs (`0` missing bones on `apex_athlete.glb`, `solar_athlete.glb`, and existing 4 rigs); no additional Mixamo downloads needed.
    - **Additional Visual & Gameplay Fixes:**
      - Fixed the **post-race camera clipping under track/roof** bug by adding `constrainCameraToVelodrome` (bounding camera strictly above track deck/infield floor, inside outer barrier wall, and below `13.2m` roof clearance) and moving `finish-line` & `winner-celebration` framing to the open **infield side (`-outward`)** across all finish ranks (`1st..6th`).
      - Added lightweight peripheral **collision motion-blur ring & directional vignette** (`rear-wheel` crimson jolt vs `side-rub` lateral flash) + subtle viewport shake scaled by impact severity.
      - Upgraded **`accelerate` responsiveness**, standing crank-rock & FOV surge on repeated taps, plus lightweight peripheral **high-speed / acceleration speed streaks**.
    - **Phases 5, 6 & 7:** Integrated masked upper-body Mixamo clips (`happy_idle`, `standing_idle`, `breathing_idle`, `victory`, `defeated`, `sad_idle`) safely over bike-locked 2-bone pedal IK (`KeirinCyclistActor.ts`); added broadcast pre-race **Athlete Intro sequence** (establishing shot -> 5-rival roll-call -> player spotlight + 6-rider strip + `Skip Intro` + auto-skip on `Race Again`); added continuous post-finish cool-down rollouts + `3.0s` winner celebration beat before results reveal with **View Track Celebration** / **View Results** toggle (`KeirinRaceView.tsx`).
    - **Verified locally:** `npm run test:types`, `npm run lint`, full `42/42` `npm run test:unit` across `8` suites (`8/8` Keirin + `34/34` 100m Dash regression), and `npm run build` (`1046ms`) passed. *(Phase 8 HUD/balance polish, Phase 9 mobile refinement, and live browser/mobile WebView playtesting still pending.)*

11. **Milestone 4 — Keirin Visual Quality Correction + Phases 8 & 9 (Complete Locally, Uncommitted over `ba3ac77`, Stopping Before Phase 10):**
    - **Part A — Critical Visual, Grip, Camera & Smoothness Fixes:**
      - **Faces, Skin & Helmet Proportions:** Updated Blender pipeline `art-source/mpfb2-poc/scripts/build_keirin_assets.py` (rebuilding `keirin_aero_helmet.glb` `34,620` B to skull-fitting `0.116m` radius with translucent tinted wraparound visor `alpha = 0.42`, and regenerating `apex_athlete.glb` `2,136,416` B & `solar_athlete.glb` `1,918,304` B at `1024px` skin / `256px` eye textures; inspected rendered `keirin_assets_overview.png` cleanly), and updated `KeirinCyclistActor.ts` to apply non-plastic matte skin (`roughness >= 0.66`, `envMapIntensity = 0.52`) across all 6 riders plus translucent `depthWrite = false` Three.js visor shader & tighter centered head offset `(0, 0.002, 0.004)`.
      - **Handlebar Grip & Finger Curl:** Fixed aero `torsoPitch` (`1.15 rad` crouch, `1.08 rad` standing sprint, `0.95 rad` pre-race/cool-down tops) bringing shoulders comfortably inside `0.532m` arm reach (`~0.46–0.51m`), prevented Mixamo upper clips from tugging the torso back off the bars, oriented `LeftHand`/`RightHand` onto drop curves / top hoods, and computed exact rest-pose palm curl axes wrapping all fingers around the handlebar.
      - **Celebration Smoothness, Performance & Winner Camera:** Eliminated ~72 recursive `updateWorldMatrix(true, true)` tree traversals/frame inside IK helpers, removed the binary `activeUpperWeight > 0.3` winner arm snap in favor of smooth bike-mounted V-salute interpolation with fixed-gear pedal IK locked, added continuous open-infield polar orbit (`winnerRiderId`) & smooth non-winner pan transitions in `keirinCameraRig.ts`, smoothed discrete `1/60s` rider/Derny positions per render frame in `KeirinSceneController.ts`, and stopped 25Hz `setHud(...)` React polling during `finished` rollout (`KeirinRaceView.tsx` now uses a single `3000ms` timeout).
    - **Phase 8 — Gameplay Balance & Broadcast HUD Polish:**
      - Tuned `sprint` stamina drain (`12.2/s` for ~8.2s bell-lap kick), added manual rapid-tap `cadenceHz` velocity scaling in `physics.ts`, activated real difficulty cadence scaling + `aiMistakeRate` hesitation in `aiDriver.ts` (`Club Heat`, `Continental Keirin`, `World Final`), added winner split deltas (`WIN` / `+0.XXs`) to `KeirinResultsCard.tsx`, and added `BELL LAP • SPRINT` / `SPRINT OPEN` broadcast badge clarity in `KeirinHudOverlay.tsx`.
    - **Phase 9 — Mobile Controls & Reddit WebView Compatibility:**
      - Eliminated GPU-heavy `backdropFilter: blur(...)` / `backdrop-blur-*` across active race/results overlays (`KeirinHudOverlay.tsx`, `KeirinRaceView.tsx`), hid bottom controls upon `hud.playerFinished` for unobstructed finish celebration, added slim mobile progress strip, ergonomic pointer capture release & deadband steering curve (`useKeirinEngine.ts`), and narrow-portrait camera FOV compensation (`aspect < 0.85`).
    - **Verified locally (TypeScript, ESLint, Node Unit Suite, Vite):** `npm run test:types` (`0` errors), `npm run lint` (`0` errors), `npm run test:unit` (`43/43` tests across `8/8` suites — including new Phase 8 multi-difficulty balance & authoritative portrait/landscape winner camera tests, `0` failures), `npm run build` (`1203ms`), and `git status -s` confirming `0` 100m Dash files altered. *(Phase 10 live Reddit desktop & mobile WebView visual/playtest verification still pending.)*

12. **Milestone 4 — Phase 10 Final Verification & Keirin Finalisation (IMPLEMENTATION COMPLETE — FINAL VERIFICATION PASSED, 2026-12-05):**
    - All ten Keirin development phases (1–10) are complete with no critical defects and no scope expansion.
    - Ran full final verification pass (`npm run test:types`, `npm run lint`, `npm run test:unit` `43/43` across `8/8` suites, `npm run build` `1038ms` — all passed with `0` errors/failures).
    - **Desktop Reddit Playtest:** Completed and verified acceptable by user (6 cyclists/bicycles visible, recognisable victory animation, acceptable winner celebration framing).
    - **Mobile Reddit WebView Verification:** Implementation, viewport classification/touch unit tests, pointer-capture guards, and portrait FOV adaptation verified in code/tests; live physical mobile Reddit WebView playtest has **not** yet been executed and remains manual verification.
    - No Git commit/push, no Devvit upload/publish, and no 100m Dash or future-sport changes performed.

---

## 6. Current Verified Status

### Playtest & Environment URLs
- **Reddit playtest URL:** `https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`
- **Devvit scripts (`package.json`):** `npm run dev` (`devvit playtest`), `npm run build` (`vite build`), `npm run test:types` (`tsc --build`), `npm run lint` (`eslint "src/**/*.{ts,tsx}"`), `npm run test:unit` (`node --experimental-strip-types --test "src/**/*.test.ts"`). *(Do NOT run `npm run deploy` / `npm run launch` without explicit user permission.)*

### Latest Verified Command Results
- **Keirin Phase 10 Final Verification Pass (2026-12-05):**
  - `npm run test:types` (`tsc --build`): **Passed** (`0` errors).
  - `npm run lint` (`eslint "src/**/*.{ts,tsx}"`): **Passed** (`0` errors).
  - `npm run test:unit` (`node --experimental-strip-types --no-warnings=ExperimentalWarning --test "src/**/*.test.ts"`): **Passed** (`43/43` tests across `8/8` suites — `9/9` Keirin + `34/34` 100m Dash & UI regression; `0` failures, `0` skipped).
  - `npm run build` (`vite build`): **Passed** (`1038ms`; non-blocking Vite chunk size warning for >500 kB Three.js bundle remains).
  - **Playtest & Known Limitations Status:** Desktop Reddit playtest approved by user; live mobile physical device / Reddit mobile WebView playtest remains pending manual verification; working tree remains intentionally uncommitted over `ba3ac77` (no Git commit/push or Devvit upload performed).
- **Earlier Milestone 3C GLB & Three.js Simulation Checks (2026-12-05):**
  - Headless Three.js validation against built `dist/client` GLBs confirmed `validateAthleteCompatibility` (`0` missing bones across 4 athletes × 16 clips) and `build_shared_anims_v4.py` / `anims_v4_preview.png` grounded retargeting.

### Git Repository & Milestone Checkpoint
- **Remote `origin`:** `https://github.com/Leastcare/OLYMPULSE.git` (`main` branch).
- **Commit history:** `c385981 Initial OLYMPULSE Devvit project setup` -> `ba3ac77 Milestone 3B: 100m Dash Three.js integration, 4 realistic athlete GLBs, and project context`.
- **Current local modifications (uncommitted over `ba3ac77` — preserved M3C/M3D/Final Polish entries + Milestone 4 Keirin Phases 1–4 additions):** Plus all 32 pre-existing modified/new entries, updated `src/client/game.tsx`, `src/shared/olympulse.ts`, `tools/tsconfig.test.json`, newly added `src/client/assets/models/` (`apex_athlete.glb`, `solar_athlete.glb`, `keirin_track_bike.glb`, `keirin_derny.glb`, `keirin_aero_helmet.glb`), `src/client/keirin/` (now including `keirinAssetLoader.ts` and `KeirinCyclistActor.ts`), `src/client/hooks/useKeirinEngine.ts`, and `src/client/components/keirin/`.
- **Excluded via `.gitignore`:** `node_modules`, `dist`, `.env`, `.DS_Store`, `art-source/` (local Blender/MPFB2 work files, Mixamo FBXs, renders, and `m3b-backup` / `m2-backup` backups remain preserved locally in `C:\OLYMPULSE\art-source\`).

### What Requires Live Verification Next
1. Real phone / Reddit WebView testing in **desktop**, **mobile portrait**, and **mobile landscape** orientations (`r/olympulse_dev` playtest) across **both** **100m Dash** and **Keirin Cycling** (verifying mid-race orientation switching retains WebGL + race state cleanly, Event Hub switching, PC Space cadence vs hold vs A/D steering, and Mobile Left Touch Steer + Right single `RIDE` pad).
2. Visual verification of 100m Dash (`<MobileOverlayHudBars />`, `<AthleteSelectCard />` GLB portraits, breakable ribbon, lineup) AND Keirin Cycling (banked velodrome geometry, Derny pacer ramp/exit onto blue apron, curve camera roll, temporary procedural cyclist pedalling/leaning, `SLIPSTREAM DRAFT` feel, and results table).
3. Initial 3D load latency (`11.44 MiB` GLB payload / `44` decoded textures for 100m Dash) and 60fps framerate on mid/low-tier mobile Reddit WebViews.
4. End-to-end 2D WebGL fallback and X Bot fallback verification in browser DevTools (blocking GLBs or simulating context loss in either sport).

---

## 7. Future Sports Roadmap *(Planned — Do NOT Start Before User Approval)*

1. **Event 1 — 100m Dash** *(Implemented — Live Reddit WebView verification pending)*: Track sprint flagship reusing the 4-athlete MPFB2 roster, stadium straightaway, and core locomotion/reaction loop.
2. **Event 2 — Keirin Cycling** *(IMPLEMENTATION COMPLETE — FINAL VERIFICATION PASSED)*:
   - **Completed (Phases 1–10):** Full 3-lap (`750m`) cadence/stamina/drafting/collision simulation with difficulty-graded tactical AI (`Club Heat`, `Continental Keirin`, `World Final`), 8-stage London 2012 broadcast camera (`winnerRiderId` infield polar orbit + portrait compensation), matte-skin Blender/MPFB2 athletes with compact aero helmets & translucent tinted visors, hand-to-handlebar + curled-finger grip IK, smooth bike-mounted winner salute, lightweight mobile overlays, and touch steer + single `RIDE` pad. Desktop Reddit playtest approved by user; live physical mobile Reddit WebView playtest pending manual check.
3. **Event 3 — Weightlifting** *(Planned)*:
   - **Asset reuse:** Direct reuse of the 4 MPFB2 athlete bodies (especially TERRA's muscular silhouette, NOVA, VOLT, AETHER), singlet color schemes, and Mixamo 52-bone skeletons (upper-body/knee-hinge lifting animations).
   - **Technical needs:** Indoor stage lighting/lifting platform, barbell + calibrated weight-plate props attached dynamically to hand bones, timing/balance + hip-drive/lockout mechanics, and clean grip/wrist IK/animation authoring.
4. **Event 4 — Swimming vs. Long Jump (Decision NOT Final)**:
   - Swimming was in early concept notes, **but Long Jump (or another track/field event) is actively under consideration as a replacement due to vastly higher asset reuse**.
   - **Why Long Jump reuses far more existing work:** Directly reuses the existing outdoor stadium (`buildStadium.ts`), runway + sand pit extension, sprint running physics & stride animations (`slow_run`, `standard_run`, `fast_run`, `sprint`), exact same 4 competition singlets/spikes/hairstyles, and camera framework — requiring only runway board timing/takeoff angle mechanics, parabolic flight + landing sand particles, and jump/flight/landing Mixamo clips.
   - **Why Swimming is costlier:** Requires water shader/caustics, pool lane geometry, custom swimwear/caps/goggles, prone underwater/surface swimming stroke animations, and different splash/buoyancy visuals.
   - *Rule:* Treat Event 4's final selection as **open**; ask the user before scoping or prototyping either Swimming or Long Jump.

---

## 8. Visual & Design Standards

- **Commercial Broadcast Target:** Aim for clean, readable sports-TV framing inspired by *London 2012: The Official Video Game* (camera rail tracking, lane contrast, realistic human proportions, authentic track markings, clear podium breakdown) without copying or extracting any third-party copyrighted assets.
- **Original Team Identities & Branding:** Keep team colors saturated and readable from gameplay camera distance: **VOLT** cyan (`01`), **NOVA** vivid orange (`02`), **TERRA** emerald (`03`), **AETHER** violet (`04`), paired with graphite flanks, metallic gold/silver piping, and original **OLYMPULSE** headers.
- **BRAND SLOT & IP Rule:** Chest patches must retain the clean **BRAND SLOT** placeholder unless replaced with explicitly licensed original artwork. **Never use official Reddit trademarks, Snoo likenesses, or copyrighted logos** without written permission (`src/client/splash.tsx` now uses original OLYMPULSE branding; unused starter `public/snoo.png` remains on disk untouched for now).
- **Responsive Design:** Supports desktop widescreen (preserved horizontal HUD + keyboard controls), mobile portrait (vertical overlay `STM`/`BST`/`PCE` telemetry + dual bottom touch pads), and fullscreen mobile landscape (`100dvh` stadium + corner thumb controls + `viewport-fit=cover` safe-area insets + narrow-portrait FOV adaptation in `cameraRig.ts`, capped DPR).

---

## 9. Technical Constraints & Environment

- **Development Machine (Observed):** Windows 11 (`Windows_NT 10.0.26200` `x64`), Workspace `C:\OLYMPULSE`, CPU `AMD Ryzen 5 5600H with Radeon Graphics` (`12` logical cores), `7.35 GB` RAM. *(Exact discrete GPU model could not be queried inside the restricted terminal environment via CIM.)*
- **Installed Toolchain (Observed):**
  - Node.js `v24.22.3` (`>=24.0.0` required)
  - npm `11.19.1`
  - Blender `5.3.0` (`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`) + MPFB2 extension (`bl_ext.blender_org.mpfb`)
- **Zero-Budget Rule (₹0):** Only free/open-source tools (Blender, MPFB2, Node, Three.js, Vite, Tailwind, Hono) and CC0 / original assets. Never purchase models, plugins, textures, or paid AI assets.
- **Performance & Fallback Discipline:**
  - Keep Three.js + GLBs out of `splash.html`.
  - Keep GLB weights, texture resolutions, draw calls, and DPR capped responsibly for Reddit's WebView container (`<8 GB` system RAM laptop and mid-range phones alike).
  - Never delete working fallbacks (`xbot-character.glb` + `animations.glb` dynamic fallback + 2D `<AthleteSprite />` track + `isWebGLAvailable()` guard).

---

## 10. Rules for the Next AI Coding Agent (Kiro)

1. **Read this file (`OLYMPULSE_PROJECT_CONTEXT.md`) and `C:\OLYMPULSE\AGENTS.md` first** before touching any code.
2. **Inspect `git status` and actual files** before assuming their state (Milestone 3B is committed at `ba3ac77`; check whether newer Task 1 edits are still uncommitted before branching or committing).
3. **Never overwrite working GLBs, animations, textures, or TypeScript modules without backing up first** (follow the `art-source/m2-backup/` and `art-source/mpfb2-poc/backups/` discipline).
4. **Preserve working gameplay mechanics:** Do NOT alter `sprintPhysics.ts`, `cpuDriver.ts`, `difficulty.ts`, controls, or podium logic without explicit instruction.
5. **Work in small, verifiable steps**, running `npm run test:types`, `npm run lint`, `npm run test:unit`, and `npm run build` after any production change.
6. **Never claim verification or live playtest success unless you actually observed it pass** (especially distinguish Node headless checks from live Reddit iframe WebGL checks, where automated tools may hit Reddit's trusted-event gate).
7. **Always adhere to `AGENTS.md` TypeScript rules:** `type` over `interface`, named exports over default exports, zero `as` type casts.
8. **Ask the user before:** major refactors, architecture shifts, uploading/publishing via Devvit, changing difficulty curves, or starting a new sport.
9. **Keep explanations beginner-friendly and transparent:** State exact commands, files touched, test scope, and any honest limitations or visual caveats.
10. **Mandatory Maintenance of `OLYMPULSE_PROJECT_CONTEXT.md` (Permanent Rule — Enforced Also in `AGENTS.md`):**
    - Read relevant sections before changing anything; update relevant sections cleanly after ANY task affecting source files, architecture, features, physics/AI/controls, 3D assets, config/dependencies/scripts, milestones/tests, bugs/limitations, or roadmap decisions.
    - Preserve history (never blindly overwrite), never claim unverified results, never auto-commit/push or include secrets, never modify unrelated production files just to update docs, and always end task replies with `**Project context updated:** Yes/No` (listing updated sections or reason).

---

## 11. Immediate Next Actions

1. **Keirin Cycling Finalised — Stop All New Sport Development Pending User Direction:**
   - Optional user manual verification on physical mobile Reddit WebView (`https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`): launch Keirin, test portrait & landscape touch `STEER` + `RIDE` (tap/hold/rapid-tap), pause/resume, `Race Again`, `Change Rider`, and `Game Selection`.
   - Await explicit user instruction before committing/pushing, publishing via Devvit, or beginning any future sport.
