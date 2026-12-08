# OLYMPULSE — Permanent Project Context & Technical Handoff

> [!IMPORTANT]
> **Current state (2026-12-08, handoff from Kiro to Antigravity):** start with **`OLYMPULSE_MASTER_CONTEXT.md`**: the complete, self-contained handoff (history, architecture, bugs and lessons, asset licensing, commands, next steps).
> - Four events exist: 100m Dash and Keirin (complete, committed earlier), 25m Rapid-Fire Pistol and the Boxing Championship (both committed for the first time in the handoff commit).
> - Boxing is at the M7 final refinement and is verified only in local headless-browser emulation: no Reddit, phone or gamepad test.
> - This file is the running log. The header lines and sections 1–12 below are historical snapshots (for example "Last updated: 2026-12-05"). The latest entries are at the end of section 13.

**Last updated:** 2026-12-05  
**Repository root:** `C:\OLYMPULSE`  
**Current milestone checkpoint:** **Milestone 5 — 25m Rapid-Fire Pistol Phase 1 (playable foundation): implemented, verified, and hub-integrated (2026-12-05). Phase 2+ architecture & batch plan complete (see artifact: "OLYMPULSE Pistol Event — Revised Architecture & Phase 2+ Batch Plan").** **Batch A (six-round competition state machine) implemented 2026-12-05; Batches B–F NOT started.** Real-device mobile playtest still pending. Keirin (Milestone 4) remains complete *(desktop Reddit playtest approved; mobile WebView manual test pending)*.  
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
  - `game.tsx` / `game.html`: Expanded View React root rendering the OLYMPULSE **Event Selection Hub** (`100m Dash` + `Keirin Cycling` + `25m Rapid-Fire Pistol`) lazy-loading `<SprintRaceView />`, `<KeirinRaceView />` or `<PistolRaceView />` with `viewport-fit=cover` safe-area support.
  - **`src/client/pistol/`** *(Event 3 — 25m Rapid-Fire Pistol, Phase 1; see Milestone 5 in Section 5)*: `types.ts`, `config.ts` (all tunables), `pistolCamera.ts` (pure aim→ray maths), `controlsParser.ts` (mouse/touch → aim), `physics.ts` (deterministic series state machine, shots, scoring), `pistolAudio.ts` (synthesised Web Audio), `buildRange.ts` + `buildPistolViewmodel.ts` (temporary procedural 3D), `PistolSceneController.ts` (Three.js renderer), `pistolEngine.test.ts` (28 tests). **Batch A additions:** `competition.ts` (pure six-round state machine wrapping one Phase 1 `PistolSessionState` per round: `startCompetition`, `restartCompetition`, `advanceToNextRound`, `stepCompetition`, `fireCompetition`, `toggleCompetitionPause`, `returnToCompetitionIntro`, `toCompetitionHudSnapshot`, `buildCompetitionResult`; phases `idle | round | round-results | finished`; `competitors[]` list holds only the player today), `competition.test.ts` (29 tests), config `PISTOL_ROUND_DURATIONS_MS = [8000,6000,6000,4000,4000,4000]`, `PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs = 6000` (provisional), `getPistolRoundConfig`. `usePistolEngine.ts` now drives `PistolCompetitionState` (`competitionRef`, `restartCompetition`, `skipRoundResults`). New `PistolRoundResultsCard.tsx`; `PistolResultsCard.tsx` is now the FINAL results card (mounted only in phase `finished`); `PistolHudOverlay` shows Round N/6, round pips, cumulative total /300, shots /30, and a Restart option in the pause menu. React: `src/client/hooks/usePistolEngine.ts`, `src/client/components/pistol/` (`PistolRaceView`, `PistolIntroCard`, `PistolHudOverlay`, `PistolReticle`, `PistolResultsCard`, `PistolFallbackRange`).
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
- **Pistol Phase 1 Verification (2026-12-05, all actually executed and inspected):**
  - `node --test src/client/pistol/pistolEngine.test.ts`: **28/28 passed** (3 suites).
  - `npm run test:types`: **Passed** (`0` errors). `npm run lint`: **Passed** after fixing one `react-hooks/refs` error in `usePistolEngine.ts`.
  - `npm run test:unit`: **71/71 passed** across `11` suites (`28` Pistol + `9` Keirin + `34` 100m Dash/UI regression; `0` failures, `0` skipped).
  - `npm run build`: **Passed** (`918ms`; `PistolRaceView.js` lazy chunk `39,177` B; same pre-existing >500 kB Three.js chunk warning).
  - **Headless Chrome smoke test** (temporary script in `%TEMP%\pistol-smoke\`, outside the repo; built `dist/client` served locally; SwiftShader WebGL): hub → pistol → Start Series → countdown → 5 mouse shots right-to-left scored `50/50` → results → Enter restart → Esc pause froze the timer (`7.2`→`7.2`) and Resume restarted it (`7.2`→`6.2`). Mobile portrait 390×844 emulated touch: drag-aim + FIRE registered `INNER +10`, page scroll stayed `0,0`. `0` console errors/exceptions. Screenshots show the range, 5 targets, reticle, HUD and FIRE button rendering.
  - **Visual issues seen in the screenshots (not fixed):** (1) the pistol viewmodel covers the lower edge of the target being aimed at on desktop and takes up most of the lower half of the screen in narrow portrait; (2) on desktop the target-status pills and shot line overlap the OLYMPULSE banner.
  - **Still NOT done:** real-device, real-browser feel and Reddit WebView playtest.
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
- **Commit history:** `c385981 Initial OLYMPULSE Devvit project setup` -> `ba3ac77 Milestone 3B: 100m Dash Three.js integration, 4 realistic athlete GLBs, and project context` -> `2cd53ed Finalize Keirin cycling game` (HEAD, `main`, matches `origin/main`; all Milestone 3C–4 work below is now committed).
- **Uncommitted as of 2026-12-05 (Pistol Phase 1):** modified `src/shared/olympulse.ts`, `src/client/game.tsx`, `tools/tsconfig.test.json`, `OLYMPULSE_PROJECT_CONTEXT.md`; new `OLYMPULSE_MASTER_ROADMAP.md`, `src/client/pistol/`, `src/client/hooks/usePistolEngine.ts`, `src/client/components/pistol/`. No commit/push/upload performed.
- *(Historical note, superseded by the line above:)*
- **Current local modifications (uncommitted over `ba3ac77` — preserved M3C/M3D/Final Polish entries + Milestone 4 Keirin Phases 1–4 additions):** Plus all 32 pre-existing modified/new entries, updated `src/client/game.tsx`, `src/shared/olympulse.ts`, `tools/tsconfig.test.json`, newly added `src/client/assets/models/` (`apex_athlete.glb`, `solar_athlete.glb`, `keirin_track_bike.glb`, `keirin_derny.glb`, `keirin_aero_helmet.glb`), `src/client/keirin/` (now including `keirinAssetLoader.ts` and `KeirinCyclistActor.ts`), `src/client/hooks/useKeirinEngine.ts`, and `src/client/components/keirin/`.
- **Excluded via `.gitignore`:** `node_modules`, `dist`, `.env`, `.DS_Store`, `art-source/` (local Blender/MPFB2 work files, Mixamo FBXs, renders, and `m3b-backup` / `m2-backup` backups remain preserved locally in `C:\OLYMPULSE\art-source\`).

### What Requires Live Verification Next
1. Real phone / Reddit WebView testing in **desktop**, **mobile portrait**, and **mobile landscape** orientations (`r/olympulse_dev` playtest) across **both** **100m Dash** and **Keirin Cycling** (verifying mid-race orientation switching retains WebGL + race state cleanly, Event Hub switching, PC Space cadence vs hold vs A/D steering, and Mobile Left Touch Steer + Right single `RIDE` pad).
2. Visual verification of 100m Dash (`<MobileOverlayHudBars />`, `<AthleteSelectCard />` GLB portraits, breakable ribbon, lineup) AND Keirin Cycling (banked velodrome geometry, Derny pacer ramp/exit onto blue apron, curve camera roll, temporary procedural cyclist pedalling/leaning, `SLIPSTREAM DRAFT` feel, and results table).
3. Initial 3D load latency (`11.44 MiB` GLB payload / `44` decoded textures for 100m Dash) and 60fps framerate on mid/low-tier mobile Reddit WebViews.
4. End-to-end 2D WebGL fallback and X Bot fallback verification in browser DevTools (blocking GLBs or simulating context loss in either sport).

---

## 7. Future Sports Roadmap *(Planned — Do NOT Start Before User Approval)*

**⚠️ IMPORTANT:** See `OLYMPULSE_MASTER_ROADMAP.md` for the comprehensive development roadmap covering Phases A–G, all four sports, mandatory multiplayer implementation, feature proposals, risks, and timeline estimates.

This section summarises the official four-event lineup; full details are in the master roadmap.

**Committed Four-Event Lineup:**

1. **Event 1 — 100m Dash** *(Implemented — Live Reddit WebView verification pending)*: Track sprint flagship reusing the 4-athlete MPFB2 roster, stadium straightaway, and core locomotion/reaction loop.
2. **Event 2 — Keirin Cycling** *(IMPLEMENTATION COMPLETE — FINAL VERIFICATION PASSED)*:
   - **Completed (Phases 1–10):** Full 3-lap (`750m`) cadence/stamina/drafting/collision simulation with difficulty-graded tactical AI (`Club Heat`, `Continental Keirin`, `World Final`), 8-stage London 2012 broadcast camera (`winnerRiderId` infield polar orbit + portrait compensation), matte-skin Blender/MPFB2 athletes with compact aero helmets & translucent tinted visors, hand-to-handlebar + curled-finger grip IK, smooth bike-mounted winner salute, lightweight mobile overlays, and touch steer + single `RIDE` pad. Desktop Reddit playtest approved by user; live physical mobile Reddit WebView playtest pending manual check.
3. **Event 3 — 25m Rapid-Fire Pistol** *(Phase 1 playable foundation implemented 2026-12-05 — see Milestone 5; Phase 2+ NOT started and needs user approval. Original planning notes below are preserved)*:
   - Precision shooting sport with timing, rhythm, and target-acquisition mechanics.
   - Asset reuse: Standing posture, aiming upper-body animations from existing Mixamo library.
   - Technical needs: Target range environment, animated pistol & paper target pop-ups, hit/miss feedback, and scoring display.
   - *Do NOT start before user approval.*
4. **Event 4 — Boxing** *(Planned)*:
   - Head-to-head combat sport with stance switching, punch combos, stamina/rhythm mechanics.
   - Asset reuse: Footwork animations from sprint/Keirin libraries, upper-body boxing punch combos (new Mixamo or custom retargeting).
   - Technical needs: Ring geometry, real-time opponent AI, dodge/block logic, scoring by round.
   - *Do NOT start before user approval.*

---

## 7a. Future Mandatory Milestone: Multiplayer Implementation

**DEFINITE COMMITMENT — NOT OPTIONAL OR SPECULATIVE**

Multiplayer support is a committed long-term project requirement for OLYMPULSE. The final version of the game will support competitive multiplayer gameplay.

### Multiplayer Design Principles
- **Scope:** Players will eventually be able to compete against real human opponents in addition to (or instead of) AI opponents.
- **Multi-Sport Support:** Multiplayer will be integrated across the OLYMPULSE sports platform, with appropriate support and balancing for each individual sport (100m Dash, Keirin Cycling, Rapid-Fire Pistol, Boxing).
- **Architecture TBD:** Exact technical details remain undecided and will be designed in a dedicated multiplayer planning phase before implementation begins.

### Key Multiplayer Considerations (To Be Detailed Later)
- Networking & synchronisation protocol (P2P, WebSocket relay, Devvit backend integration, or hybrid)
- Matchmaking system (ranked/casual, skill-based pairing, lobby/room management)
- Latency management & jitter buffers (crucial for fast-paced reaction sports like 100m Dash and Boxing)
- Disconnection handling & rematch recovery
- Result validation, anti-cheat safeguards, and leaderboard integration
- Cross-device reliability (desktop & mobile Reddit WebView compatibility)

### Current Status
- ✅ **Decision:** Multiplayer is mandatory and will be implemented.
- ⛔ **Status:** Do NOT implement multiplayer now. It will be developed in a later, explicitly scheduled phase with dedicated design & architecture review.
- **Trigger:** Multiplayer work begins only after user issues explicit approval and scheduling.

---

## 9. Visual & Design Standards

- **Commercial Broadcast Target:** Aim for clean, readable sports-TV framing inspired by *London 2012: The Official Video Game* (camera rail tracking, lane contrast, realistic human proportions, authentic track markings, clear podium breakdown) without copying or extracting any third-party copyrighted assets.
- **Original Team Identities & Branding:** Keep team colors saturated and readable from gameplay camera distance: **VOLT** cyan (`01`), **NOVA** vivid orange (`02`), **TERRA** emerald (`03`), **AETHER** violet (`04`), paired with graphite flanks, metallic gold/silver piping, and original **OLYMPULSE** headers.
- **BRAND SLOT & IP Rule:** Chest patches must retain the clean **BRAND SLOT** placeholder unless replaced with explicitly licensed original artwork. **Never use official Reddit trademarks, Snoo likenesses, or copyrighted logos** without written permission (`src/client/splash.tsx` now uses original OLYMPULSE branding; unused starter `public/snoo.png` remains on disk untouched for now).
- **Responsive Design:** Supports desktop widescreen (preserved horizontal HUD + keyboard controls), mobile portrait (vertical overlay `STM`/`BST`/`PCE` telemetry + dual bottom touch pads), and fullscreen mobile landscape (`100dvh` stadium + corner thumb controls + `viewport-fit=cover` safe-area insets + narrow-portrait FOV adaptation in `cameraRig.ts`, capped DPR).

---

## 10. Technical Constraints & Environment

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

## 11. Rules for the Next AI Coding Agent (Kiro)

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

## 12. Immediate Next Actions

000. **Pistol Graphics & Presentation milestone — IN PROGRESS (started 2026-12-05); asset audit + WP1 partial:**
   - **Audit (verified by headless Blender 5.3):** all 7 requested Mixamo FBX exist in `art-source/mixamo/animations/` and use the same 65-bone `mixamorig` skeleton (with fingers) as the clips already retargeted for the 52-bone MPFB2 production rig. Durations @30fps: Swing Dancing 5.20 s (travels ~1.2 m along facing axis), Wave Hip Hop Dance 16.83 s (hips ±0.3–0.5 m), Salsa Dancing 21.57 s (already in shared library, trimmed 3.6 s), Defeated 6.73 s, Sad Idle 2.67 s, Sad Idle (1) 2.80 s (already in shared library as `defeated`, `sad_idle`, `sad_idle_kick`, `salsa_dancing`).
   - **Shooting Arrow.fbx (5.0 s) is UNSUITABLE** for a sport pistol: archery stance (feet 0.45 m apart side-on, draw hand at chin height, bow arm straight). Decision: author a one-handed pistol ready/raise/aim-hold/recoil set procedurally on the 52-bone rig with a Blender script (no download). Optional Mixamo pistol clips were NOT verified to exist by name and are not required.
   - **Existing assets sufficient; no downloads required.** Reused: 6 MPFB2 athletes (~43–47k tris, 52 joints, 10 materials; sprint kit incl. spiked shoes), `nova-poc-v3-anims.glb` (16 clips incl. walking, standing_idle, victory, defeated, sad_idle, sad_idle_kick, salsa_dancing), CC0 MakeHuman packs in `art-source/mpfb2-poc/asset-packs/` (shirts01, pants01, system assets), `retarget_fbx_onto_gltf_rig()` in `build_shared_anims_v4.py`.
   - **Done (WP1 part 1):** `art-source/mpfb2-poc/scripts/build_pistol_dance_anims.py` → `art-source/mpfb2-poc/pistol-anims-dance.glb` (344,640 B): clips `swing_dancing` (5.23 s) and `wave_hip_hop_dance` (6.00 s, trimmed from 16.8 s), root travel clamped to ±0.30 m with end taper. Verified: 52 joints, identical names/order to the shared library. NOT yet copied into `src/client/assets/models/`, NOT yet visually checked on a rig, NOT yet wired into the game. Shared `nova-poc-v3-anims.glb` untouched.
   - **Licence record:** Mixamo animations (Adobe ID, free; royalty-free for commercial/personal projects; raw Mixamo files must not be redistributed, only derived in-game clips). MakeHuman/MPFB2 assets: CC0. No paid assets.
   - **Checkpoint 1 DONE (pistol viewmodel + HUD fix), verified in-game:** `art-source/pistol-gfx/build_pistol_set.py` (Blender 5.3 headless, primitives only, no external assets) → `pistol_set.glb` 271,864 B, 6,872 tris, nodes `Pistol` (slide, top rib, serrations, compensator ports, tunnel front sight, adjustable rear sight, trigger guard, procedural walnut orthopedic grip with palm shelf/thumb rest), `Glove` (black shooting glove + cuff strap), `Sleeve` (jacket sleeve, recoloured at runtime), empty `MuzzleTip`. Copied to `src/client/assets/models/pistol_set.glb`. `buildPistolViewmodel.ts` lazy-loads it via `GLTFLoader` (procedural fallback kept and shown until load/if load fails; full disposal), hand moved further out/down (`VIEW_DISTANCE_M` 0.62, X ≤ 0.2, Y −0.255), barrel aims 0.16 NDC below the reticle so the weapon never covers the aim point, 0.72 scale when aspect < 1. HUD: round pips + target pills merged into one row at `top-[74px]`, compact no-wrap top bar on narrow screens; `buildRange.ts` banner raised to y = 6.1 m (outside the gameplay frame on desktop/landscape; no HUD overlap in portrait).
   - **Checkpoint 1 evidence:** headless Chrome screenshots of live Round 1 in `art-source/pistol-gfx/evidence/` (`wp3-desktop-center/right`, `wp3-mobile-portrait/landscape`); DOM measurement at 1280×720, 844×390, 390×844, 360×740, 320×568: 0 HUD element overlaps, no label wrapping, no horizontal scroll; 0 console errors/warnings. `npm run test:types`/`lint` clean, `test:unit` 100/100, build OK (792 ms).
   - **Checkpoint 1 limitations:** glove fingers are simple ellipsoids (fine at viewmodel scale, too crude for close-up cinematics; to be reworked with the full-body athlete kit); grip/hand fit not yet checked on the full-body rig; no real-device test.
   - **Athlete checkpoint DONE (2026-12-05), integrated in-game:**
     - **Pipeline (headless Blender 5.3, `art-source/pistol-gfx/`):** `build_shooter_kit.py [ids] [--no-preview] [--sheets]` uses `kit_geometry.py` (garment geometry), `kit_maps.py` (Cycles bakes + packed maps) and `shooter_pose.py` (procedural pistol stance/grip IK). `build_pistol_pose_anims.py` → `pistol-anims-pose.glb` (`pistol_ready` 4 s loop, `pistol_raise` 1 s, `pistol_aim` 3 s loop, `pistol_lower` 1 s; 30 fps). Shooting Arrow was rejected (archery stance).
     - **Kit per athlete (`kits/<id>_shooting_kit.glb`, ~1.85–1.93 MB, ~48k tris):** separate reusable skinned meshes `KitJacket` (structured stand collar, panels, seams/stitching, rib cuffs, hem band), `KitTrousers` (straight leg, hem folds, side stripe), `KitGlove` (right hand, cut from the body hand so all fingers are modelled), `KitShoes` (flat-soled shooting shoe from the sprint shoe), `KitBody`. Rigid parts on bones: glasses, ear-cups/pads/headband → Head; `KitPistol` → RightHand. Jacket and trousers are cut from a watertight voxel hull (body + sprint kit, 8 mm), with weights transferred back from the athlete.
     - **Fixes in this pass:** `KitBody` is the athlete body with the skin hidden under the cloth removed (outward-ray coverage test, eroded 2 rings at the openings; about 21k → 12k faces). This stops skin poking through in dances and extreme poses. Small stray jacket holes are now patched (Terra had 2 at the collar). Each garment has the expected openings: jacket 4, trousers 3.
     - **Maps (`maps/<id>_shooting_{jacket,trousers,glove}_maps.png`, 1024/1024/512):** R = detail/AO/seams (÷0.85), G = accent mask, B = trim mask. Colours come from `src/client/pistol/shooterUniforms.ts` `SHOOTER_UNIFORMS` (kept in sync with `PALETTES` in `build_shooter_kit.py`): nova orange, volt cyan, terra green/gold, aether purple, apex pink, solar yellow/black.
     - **Game assets:** `src/client/assets/models/pistol-kit/` holds the 6 kits, 18 maps, `pistol-anims-pose.glb` and `pistol-anims-dance.glb`.
     - **Runtime:**
       - `src/client/pistol/PistolAthlete.ts` lazy-loads athlete + kit + shared/pose/dance clips. It hides the original body and sprint kit and rebinds the kit meshes to the athlete skeleton. `KitBody` reuses the athlete skin material, and garment textures are composited from map + palette on a canvas. One `AnimationMixer` with 0.3 s cross-fades drives everything, the pistol is visible only in `pistol_*` clips, and all resources are disposed. If loading fails, the range simply has no athlete (warning only).
       - `src/client/pistol/athletePresentation.ts` has the victory pool (`swing_dancing`, `wave_hip_hop_dance`, `salsa_dancing`), the defeat pool (`defeated`, `sad_idle`, `sad_idle_kick`) and random selection with no consecutive repeat. **Provisional threshold `PISTOL_VICTORY_THRESHOLD_RATIO = 0.8`** (240/300) until AI rankings exist; no rankings are invented. Phase→pose mapping: intro `pistol_ready`; between rounds `pistol_lower` then `pistol_ready`; final = celebration clip.
       - `PistolSceneController.ts` optionally takes `getCompetition`. Outside live rounds a showcase camera frames the player athlete (NOVA) at the neighbouring firing point with its own key/fill light. During rounds the first-person camera, viewmodel, controls and gameplay are unchanged and the athlete is hidden.
     - **Verified:** types/lint clean; `test:unit` 103/103 (3 new presentation tests); build OK. Headless Chrome (SwiftShader) full 6-round run at 1280×720 plus mobile portrait/landscape intro: athlete visible in kit at intro, `pistol_lower` at the round scoreboard, a defeat clip at the final (0-point run); 0 console errors. Evidence: `art-source/pistol-gfx/evidence/athlete2-*.png`; Blender sheets `v5_sheet_*.png` (front/side/back/aim/closeups/deform for all 6, rendered before the cut-out fix).
     - **Limitations:** only NOVA appears in game (the other 5 kits are built and loadable but need AI/podium to be shown). The victory dance path is unit-tested but has not been seen in a browser (it needs ≥240 points). The swing/wave dance clips were seen on the rig in Blender only. Blender previews were not re-rendered after the body cut-out fix. The showcase scene is dim (range lighting is downrange, arena work pending), and the modal cards partly overlap the athlete on desktop and fully cover them in portrait. Lens shading is basic, the collar trim looks slightly ruffled, and Terra's jacket is bulky at the shoulders. Kit GLBs are ~1.9 MB each; only the player's is loaded. No real-device test.
   - **Presentation Phase 1 (London 2012 reference: core gameplay camera, UI and cutscenes) — implemented and browser-verified 2026-12-06:**
     - **Camera architecture (key decision):** hit registration is a closed-form ray from the FIXED aim camera (`pistolCamera.ts`, (0, 1.55, 1.0), telephoto FOV), so the live-round world camera must not move. The athlete, bench and kit pistol are on **render layer 1** and drawn in a second pass by their own camera over the range (layer 0). That lets the shooter sit at the screen edge during a series without changing aiming. `src/client/pistol/pistolDirector.ts` (new, pure) returns `{ main, athlete }` camera poses per frame from the competition state and cinematic time. Every blend starts with both cameras in the same pose, so there are no visible cuts. Gotcha: three.js force-clears for a colour `scene.background` on every `render()`, so the controller sets `scene.background = null` during the athlete pass.
     - **Opening cinematic (A):** `Start Competition` on the intro starts a 6.5 s Catmull-Rom camera move (`OPENING_CINEMATIC_MS`). It goes from the intro view up to a high wide view of the range and targets, round behind the shooter, and ends on Round 1's establishing shot. Letterbox bars, a lower-third title and a `Skip ▸` button are shown. Enter, Space, Esc or Skip skip it, and it auto-advances. It runs in `usePistolEngine` (`cinematicActive`, `skipCinematic`, `getCinematicElapsedMs`) while the competition stays `idle`, so `firePistol` ignores all input. Only the intro start plays it; Play Again and Restart start directly.
     - **Round start (B):** `ready` (1.2 s) uses the establishing shot: shooter from behind, full body, pistol lowered (`pistol_ready`), looking past them to the 5 targets. The first 1.6 s of the existing 3-2-1 countdown (`COUNTDOWN_ZOOM_MS`) ease-zoom the world camera into the exact aim camera while the athlete camera moves over the shoulder. `pistol_raise` then `pistol_aim` play. The reticle appears at countdown "1". Round timings are unchanged.
     - **During a series (E):** the shooter is at the left edge (landscape: body partly off-screen, arm clear of the leftmost target; portrait: below the target band). The body turns ±0.12 rad with the reticle. The first-person viewmodel (`buildPistolViewmodel.ts`) is now used only as the fallback when the athlete fails to load.
     - **Targets (C):** `buildRange.ts` adds a canvas-drawn electronic target face (white card, 4 outer rings, dark centre = exactly the inner 10-point zone with 3 white rings, black outer edge), a bezel housing and a round result lamp with an additive glow under each target. Lamps stay unlit until a result: green = any hit (inner or outer), red = miss or no shot (time expired). They reset with the next round's fresh targets. The pulsing ring still marks the active target. Impact markers are larger, with an orange rim on a dark hole. Scoring and interaction are unchanged.
     - **Timer (D):** centred top clock plus a wide yellow (`#f5c518`) bar. Both read the live round timer: the bar via `timerBarRef` every frame, the text from the 50 ms HUD snapshot. Verified in sync within 0.15 s.
     - **HUD (E):** `PistolHudOverlay.tsx` now has buttons top-left, the clock top-centre, and a compact score strip (round pips, target pills, round and total score, shots, last shot) at the bottom centre on desktop and above the FIRE button on touch. The old top-right score box and the large top rows were removed.
     - **Round end (F):** shots stop being accepted (existing `finished` status). `pistol_lower` plays during the 1.1 s reveal. In round-results the camera blends (0.7 s) to a front three-quarter view with the athlete left (landscape) or top (portrait). The pistol is procedurally moved from the hand onto a new simple bench box (`PistolAthlete.setPistolRest`, 0.25–0.9 s), then a reaction plays: 50/50 → `victory` (arms raised), ≥60% → `happy_idle`, otherwise `sad_idle` (`reactionForRound` in `athletePresentation.ts`). `PistolRoundResultsCard.tsx` is docked right (landscape) or bottom (portrait) with no full-screen backdrop; the per-round table is hidden on small or short screens. The final results use the reaction view and the existing random celebration/defeat selector, with the pistol on the bench.
     - **Files:** new `pistol/pistolDirector.ts`, `pistol/pistolDirector.test.ts`. Modified `pistol/PistolSceneController.ts`, `pistol/PistolAthlete.ts` (reaction clips, `setLayer`, bench, pistol hand-off; the pistol is no longer hidden in non-pistol clips), `pistol/athletePresentation.ts` (+test; `poseForPhase` replaced by `reactionForRound`), `pistol/buildRange.ts`, `hooks/usePistolEngine.ts`, `components/pistol/PistolRaceView.tsx`, `PistolHudOverlay.tsx`, `PistolRoundResultsCard.tsx`. No changes to physics, competition, scoring, config, timings or controls. No Blender, no new packages. A stray root `PistolAthlete.ts` (an outdated copy of `kit_geometry.py` written by a failed PowerShell edit) was deleted; the real script is intact.
     - **Verified:** `test:types` and `lint` clean; `test:unit` 106/106 (3 new director tests: the live-series camera exactly equals the aim camera at 3 aspects, the round starts behind the shooter, the landscape shooter stays left of the leftmost target); build OK. Headless Chrome (SwiftShader) run of the real build `%TEMP%\pistol-smoke\phase1-smoke.mjs`, 12/12 PASS, 0 console errors/warnings:
       - cinematic shows Skip with no gameplay HUD, and a click during it does nothing
       - cinematic auto-advances into Round 1
       - the series goes live after the countdown
       - timer text and bar stay in sync
       - 5 aimed shots give 50/50 with green lamps and markers
       - Round 2 time-out gives "time expired" with 5 red lamps and the previous markers cleared
       - all 6 rounds complete with a final total of 50 and shots 5/30
       - portrait 390×844 and landscape 844×390: Skip works, the series goes live, round results show
       - Screenshots: `art-source/pistol-gfx/evidence/phase1/p1-*.png`.
     - **Visually approximate / limitations:** the cinematic's wide shots are dark (range lighting is still basic) and the path was not tuned shot by shot. During the zoom the athlete layer and the range use different cameras, so the feet briefly float over the floor (shadowless). There is no magazine removal: the kit pistol is a single mesh with no magazine part or clip. The equipment order is lower → bench → reaction, because a celebration with a pistol in hand looks unsafe. The bench is a plain box. The countdown "3" briefly overlaps the range banner in the behind view. Nothing was tested on a real device or in a Reddit playtest. The 2D fallback view is unchanged.
   - **Scoring fix — 0–10 ring scoring (implemented and verified 2026-12-06; supersedes the provisional inner 10 / outer 5 / miss 0):**
     - **What was wrong:** every hit scored only 10 (≤ 0.20 m), 5 (≤ 0.45 m) or 0, so a playtest total like 235/300 reflected three coarse zones rather than rings. The target face showed 9 drawn bands that matched neither the scoring nor 10 rings. The maximum (5 × 10 × 6 = 300) and no-shot handling (`expired`, 0 points) were already correct.
     - **New rule (`physics.ts` `scoreForDistance` / `scoreImpact`):** the existing 0.45 m face is split into 10 equal rings, `PISTOL_RANGE.ringWidthM = 0.045` m. Ring n (n = 1 at the centre) covers ((n−1)·w, n·w] and scores 11 − n, so the centre scores 10 and the outermost band 1. A hit exactly on a ring line scores the higher ring (ISSF "touching the line" convention, 1e-9 m epsilon). Anything beyond 0.45 m, a ray that never reaches the target plane, or a no-shot scores 0. Points come only from the impact point that is also used for the marker, so the shot score, marker, lamp, round score and final total all derive from one value.
     - **Display categories kept but derived from the score (`zoneForScore`):** `inner` = dark aiming area = rings 7–10 (`innerRadiusM` changed 0.20 → 0.18 = 4 ring widths), `outer` = white rings 1–6, `miss` = 0. `PISTOL_SCORING` is now `{ max: 10, miss: 0, ringCount: 10 }`.
     - **Target face (`buildRange.ts`):** ring lines are drawn at every ring width (the exact scoring boundaries), with the dark centre at rings 7–10 and a black outer edge = ring 1's outer edge. Geometry, lamps and markers are unchanged.
     - **UI text:** HUD last-shot tag shows `HIT n` / `MISS 0`. Round chips show `Centre`/`Ring`/`Miss`/`Time` plus points. Final card shows `Centre 7–10` / `Ring 1–6` / `Miss` / `No shot` with an explanatory legend. The intro card explains the 10-ring rule.
     - **Files:** `pistol/config.ts`, `pistol/physics.ts`, `pistol/buildRange.ts`, `pistol/pistolEngine.test.ts`, `pistol/competition.test.ts` (expectations: the 0.30 m test hit now scores 4, not 5), `components/pistol/PistolHudOverlay.tsx`, `PistolIntroCard.tsx`, `PistolResultsCard.tsx`, `PistolRoundResultsCard.tsx`. Controls, timer, camera, cinematic, round progression and the competition state machine are unchanged.
     - **Verified:**
       - `test:types` and `lint` clean; build OK.
       - `test:unit` 108/108. New tests cover the centre (10); the middle, line and just-past-line of every ring 10..1; the outer edge (1); just outside (0); a diagonal hit; NaN; the categories at the 7/6 boundary; and a time-expired round (3 no-shots score 0, total 9 = sum of target points, max 50).
       - Headless-Chrome smoke `phase1-smoke.mjs` 12/12 PASS with 0 console errors: centred shots 50/50, HUD `HIT 10`, Round 2 time-out, all 6 rounds complete with final 50 (5/30 shots), mobile portrait and landscape.
       - Evidence: `art-source/pistol-gfx/evidence/scoring/`.
     - **Needs manual playtest:** real mouse/touch shots at varied ring scores (the browser smoke only fired centred shots). Readability of 10 ring lines at 25 m on small phones. Whether the 0.045 m ring width feels too hard at 4 s rounds. Round 6 decimal scoring is still a later milestone (all rounds currently whole numbers).
   - **Phase 3 — magazine removal, equipment handling, final victory camera (implemented and browser-verified 2026-12-06):**
     - **Assets:** the user added Mixamo `Reloading.fbx` and `Aiming Gun.fbx` in `art-source/mixamo/animations/`. New `art-source/mpfb2-poc/scripts/build_pistol_magazine_anims.py` is a copy of the dance pipeline that reuses `retarget_fbx_onto_gltf_rig` unchanged (one headless Blender run: retargeting and the licence rule that raw Mixamo files are not shipped both require it). It outputs `art-source/mpfb2-poc/pistol-anims-magazine.glb` (210,976 B), copied to `src/client/assets/models/pistol-kit/`, with clips `reloading` (3.67 s) and `aiming_gun` (2.40 s), root motion stripped. The script prints a left/right hand distance curve:
       - `Reloading`: frames 1–13 two-hand grip at chest height; 16–46 the left hand pulls away from the grip (up to 0.68 m); 64+ the left hand returns to insert a new magazine.
       - `Aiming Gun`: crouches to the floor (right hand at 0.17 m) and then aims upward, so it is **not used**.
     - **Magazine (`PistolAthlete.ts`):** the kit pistol is a single mesh with no magazine part, so `buildMagazine()` adds a light box (24×110×36 mm, steel, gold base plate) as a child of the pistol in the grip, protruding below it. `takeMagazineInLeftHand()` re-parents it to `mixamorigLeftHand` keeping its world pose, so it then follows the hand. `setMagazineRest(alpha)` moves it onto the bench beside the pistol. `resetMagazine()` puts it back in the grip at every round start and on the intro.
     - **Clip:** `magazine_out` = `AnimationUtils.subclip(reloading, 4, 46, 30 fps)` (1.4 s), built at runtime; only the removal part plays.
     - **Between-round timeline (`PistolSceneController.ts`, ms into round-results; auto-advance stays 6 s):**
       - 0–300: `pistol_lower`
       - 300–1700: `magazine_out`
       - 700: magazine leaves the grip into the left hand (clip frame 16)
       - 1850–2500: pistol to the bench
       - 1950–2600: magazine to the bench
       - 2700+: the round reaction (unchanged: 50/50 → arms-raised `victory`, ≥60% → `happy_idle`, else `sad_idle`)
     - **Final camera (`pistolDirector.ts`):** new `celebrationPose` is a dedicated front shot with the athlete centred and full body, a slow 0.4 m push-in, and no offsets. It plays for `FINAL_CELEBRATION_MS = 5500`, then blends (`FINAL_RESULTS_BLEND_MS = 800`) to `reactionPose` (athlete left on landscape, top on portrait). `directShot(…, finalMs)` takes the time since finish.
     - **Final timing (`usePistolEngine.ts`):** `finalStartRef` starts once per finish (`trackFinal` in commit and tick) and resets when the phase leaves `finished`. `finalRevealed` becomes true after 5.5 s or on `skipFinalCelebration` (button `Results ▸`, or Enter during the celebration). `getFinalElapsedMs` feeds the controller.
     - **Final UI (`PistolRaceView.tsx`):** during the celebration only a small lower-third (score) and the `Results ▸` button are shown. `PistolResultsCard.tsx` is then docked right (landscape) or bottom (portrait) with no backdrop, and the per-round table is hidden on small or short screens.
     - **Victory vs defeat:** the final clip still comes from `pickCelebrationClip(isVictory(total, 300))`: the provisional 80% competition threshold (no AI field yet), chosen once per attempt, with no consecutive repeats. A single perfect round (50/300) is a defeat (new unit test). The per-round 50/50 arms-raised reaction (a Phase 1 request) is a round reaction only, never the final victory sequence.
     - **Also fixed:** the round card's stale "Provisional arcade scoring" text now reads "Each shot scores 0–10 by ring (no shot = 0)".
     - **Files:** new `art-source/mpfb2-poc/scripts/build_pistol_magazine_anims.py`, `pistol-anims-magazine.glb` (art-source and `src/client/assets/models/pistol-kit/`). Modified `pistol/PistolAthlete.ts`, `pistol/PistolSceneController.ts`, `pistol/pistolDirector.ts` (+test), `pistol/athletePresentation.test.ts`, `hooks/usePistolEngine.ts`, `components/pistol/PistolRaceView.tsx`, `PistolResultsCard.tsx`, `PistolRoundResultsCard.tsx`. Scoring, rings, timer, controls, hit detection, opening cinematic, aim camera and round progression are unchanged.
     - **Verified:**
       - `test:types` and `lint` clean; build OK.
       - `test:unit` 109/109 (new: final camera centred with no offset during the celebration, then the athlete moved left after the reveal; `isVictory(50, 300)` false).
       - Headless-Chrome (SwiftShader) scripted runs of the real build, 0 console errors:
         - `%TEMP%\pistol-smoke\phase3-smoke.mjs`, 8/8 PASS: victory run with all 30 centred shots gives 300/300, the celebration shows before the results panel, the panel appears after 5.5 s, the celebration does not replay. Defeat run with no shots gives 0/300 and the celebration phase with a defeat clip; `Results ▸` skip works. Portrait 390×844 and landscape 844×390 reach the final results.
         - `phase3-mag.mjs`, 3/3: the magazine is in the left hand and separated from the pistol during the pull (captured with Pause, which freezes the timeline while the clip finishes); pistol and magazine on the bench; the reaction plays.
       - Screenshots: `art-source/pistol-gfx/evidence/phase3/` (`p3-mag-1-pulled-in-hand.png`, `p3-mag-2-to-bench.png`, `p3-final-b-celebration.png` swing dance, `p3-final-c-results.png`, `p3-final-defeat.png`, `p3-m-portrait-*`, `p3-m-landscape-*`).
       - These are automated browser runs only. No manual hands-on playtest, real device or Reddit playtest yet.
     - **Limitations:**
       - The magazine is a simple box, small at the reaction-camera distance, and is held at a fixed offset from the left hand (no finger grip). The Mixamo reload raises the pistol upright and briefly lifts a leg.
       - The pistol and magazine move to the bench by scripted lerp (no hand placement animation).
       - At the final (after Round 6, which has no round-results phase) the pistol is placed on the bench instantly, without the magazine sequence.
       - The scene is still dark around the athlete and the bench is a plain box. In portrait results the feet sit behind the card top.
   - **Magazine fix + Phase 4 — AI competitors, difficulty, athlete selection, standings (implemented and browser-verified, automated, 2026-12-06):**
     - **Recording:** the user's recording and reference images were NOT received in the session (no attachments came through). Analysis used the written description plus Phase 3 data and captures.
     - **Magazine root cause:**
       - Mixamo "Reloading" is a drop-and-fetch reload: the hands are together at frames 1–13, then the LEFT HAND GOES TO THE BELT (frames 16–46) and never grips the magazine at the grip. Phase 3 attached the magazine at its in-grip pose, so it rode on the hand at a large fixed offset (floating).
       - The sequence ran while the camera was still blending (0–0.7 s), so it was partly off-screen.
       - The 50/50 round reaction was the arms-raised `victory` clip.
     - **Magazine fix (no new assets):**
       - The subclip now starts at frame 1 (`magazine_out` = frames 1–46).
       - `setMagazineSlide` slides the magazine 0.13 m straight down out of the grip while both hands are on the gun (visible separation).
       - `takeMagazineInLeftHand` then `setMagazineGrip` (0.25 s) move it into the left palm: the midpoint of the `mixamorigLeftHand` → `LeftHandMiddle1` bones, computed in world space so it is unit-agnostic. It then travels with the hand.
       - New timeline (ms into round-results): clip 600–2130; slide 850–1150; take 1150; palm 1150–1400; magazine to bench 2200–3050; pistol to bench 2300–3150; reaction from 3400. This runs after the 0.7 s camera blend.
       - Round reactions: `happy_idle` for ≥60% (including 50/50), else `sad_idle`. No arms-raised clip between rounds; wins are celebrated only at the end.
       - Evidence: `art-source/pistol-gfx/evidence/phase4/p4-02-mag-sliding-out.png` (magazine below the grip), `p4-03-mag-in-left-hand.png` (in palm, separate from the upright pistol).
       - Still approximate: the left hand does not travel to the grip (the source clip has no such motion; frames 1–13 only bring the hands together at chest height), there are no finger grips, the pistol is held upright during the pull, and the bench placement is a scripted lerp.
     - **Free asset research (recommendation; not downloaded):**
       - **Best fit:** Mixamo (https://www.mixamo.com, free with an Adobe ID). It is the same `mixamorig` rig family as the existing pipeline, so `build_pistol_magazine_anims.py` retargets it unchanged. In the Mixamo search, look for pistol reload clips; the exact current clip names could NOT be verified because mixamo.com requires sign-in. Pick one where the support hand strips the magazine at the grip rather than the drop-and-fetch "Reloading". Licence per the Mixamo FAQ: royalty-free for personal and commercial projects, including games; the raw animation files must not be redistributed (ship only derived in-game clips, as now). Format: FBX (choose "Without Skin", 30 fps).
       - **CC0 alternative:** Quaternius Universal Animation Library (https://quaternius.itch.io/universal-animation-library, CC0 1.0: commercial use and redistribution allowed, no attribution), FBX/glTF/GLB, "combat/gun" clips. It is UNVERIFIED that a pistol magazine-removal clip exists. It uses a different (universal) rig, so it would need a bone-name map for the retarget.
     - **Phase 4 AI (`pistol/pistolAI.ts`, new, pure):**
       - The field is the player plus the 5 other existing athletes (NOVA, VOLT, TERRA, AETHER, APEX, SOLAR; the player's pick is removed from the AI list).
       - Each AI shot draws a Rayleigh radial aim error, scaled by `spreadM` (difficulty) × per-athlete skill factor (0.88–1.12) × time pressure (8 s ×1.0, 6 s ×1.1, 4 s ×1.25), plus a no-shot chance. It is then scored with the SAME `scoreForDistance` ring rule (0–10).
       - Difficulty settings: Easy spread 0.17 m, 8% no-shot; Medium 0.105 m, 3%; Hard 0.06 m, 1%. Unit test: field averages easy < medium < hard by more than 3 points per round.
       - Seeded mulberry32 PRNG: deterministic per `state.seed`. The hook passes a new random seed per competition, so there is no fixed winner. AI round scores are computed in `completeRound` and never touch the player's shots or score.
     - **Competition (`competition.ts`, `types.ts`):**
       - `PistolCompetitorScore` gains `name` and `shooterId`; the state gains `difficulty`, `playerShooterId` and `seed`.
       - `startCompetition`/`restartCompetition(state, seed?)` and new `setCompetitionSetup` (intro or final only).
       - `getStandings`: total descending, ties by countback from the last round, fully equal = shared rank.
       - `PistolCompetitionResult` gains `standings`, `playerRank` and `difficulty`; the HUD snapshot gains `standings`, `difficulty` and `playerShooterId`.
     - **Victory:** `isVictory(playerRank)` = rank 1. **The 80% / 240-point threshold was removed.** The controller uses the final standings to pick the victory or defeat pool.
     - **UI:**
       - The intro card is docked beside the athlete, with an athlete picker (6 buttons with jacket colours) and Easy/Medium/Hard. The selection reloads the 3D athlete; `PistolSceneController.requestAthlete` supersedes older loads and disposes the previous athlete.
       - New `PistolStandings.tsx` (position with gold/silver/bronze, name, YOU marker, optional R1–R6, total). The round card shows live standings (replacing its round table). The final card shows a "Gold — you win!" or "You finish Nth" headline, the difficulty, and the standings with R1–R6.
     - **Visual quick fixes:**
       - Range hemisphere light 0.9 → 1.7, plus a firing-line point light; floor, walls and back wall lighter.
       - Athlete layer: brighter hemisphere and key light plus a front fill light.
       - Bottom score strip: more opaque background, border and shadow, larger total, readable second row.
       - Results/intro panels stay docked (athlete remains the focus).
       - Not changed: wide-view athlete and target scale (the aim camera and FOV are tied to hit registration).
     - **Files:**
       - New: `pistol/pistolAI.ts`, `pistol/pistolAI.test.ts`, `components/pistol/PistolStandings.tsx`.
       - Modified: `pistol/PistolAthlete.ts`, `pistol/PistolSceneController.ts`, `pistol/athletePresentation.ts` (+test), `pistol/competition.ts` (+test expectation: 6 competitors), `pistol/types.ts`, `pistol/buildRange.ts`, `hooks/usePistolEngine.ts`, `components/pistol/PistolRaceView.tsx`, `PistolIntroCard.tsx`, `PistolRoundResultsCard.tsx`, `PistolResultsCard.tsx`, `PistolHudOverlay.tsx`.
       - Player scoring, rings, timer, controls, hit detection, cameras and the opening cinematic are unchanged.
     - **Verified:**
       - `test:types` and `lint` clean; build OK.
       - `test:unit` 115/115. New: AI determinism and 0–10 scale; the difficulty ordering; 6-athlete field with independent accumulated totals; a 0-point player ranks 6th; a player above every AI ranks 1st; different seeds give different fields.
       - Headless-Chrome `%TEMP%\pistol-smoke\phase4-smoke.mjs`, 6/6 PASS, 0 console errors:
         - VOLT on Hard is selected and rendered in VOLT's kit
         - the magazine slide-out and the in-hand capture
         - the round card lists all 6 with independent AI round-1 scores
         - player 50 leads after Round 1
         - the final shows "You finish 6th" with R1–R6 standings, and the player total of 50 is unchanged by the AI
       - These are automated runs only: no manual hands-on playtest, real device or Reddit playtest. Portrait and landscape layouts of the new intro and standings were not re-captured this pass.
     - **Next steps:**
       - Integrate a better reload clip once the user supplies it (rerun `build_pistol_magazine_anims.py` with the new FBX and re-pick the subclip frames).
       - A procedural left-hand reach to the grip if no clip is found.
       - Podium scene with the top-3 athletes.
       - Mobile layout check of the longer intro card.
       - AI shown on neighbouring lanes (currently score-only).
   - **Phase 4.5 — presentation and animation fixes (implemented and automated-browser-verified, 2026-12-06):**
     - **Selection latency:**
       - Cause: each click disposed the athlete and ran a full `PistolAthlete.load`: 6 GLBs (athlete, kit, 4 clip libraries) plus 3 canvas garment composites.
       - Fix: `PistolSceneController` keeps a session cache of built athletes (`loaded`/`loading` maps keyed by shooter id). After the first athlete is ready it preloads the other five one by one (`preloadOthers`). Re-selecting is an instant instance swap, and a newer selection always wins (`requestedShooter` check).
       - `PistolAthlete.ts` caches the 4 animation-only GLBs per URL (`loadClipLibrary`), so they are fetched and parsed once.
       - The selected id is the player in gameplay, since `competition.playerShooterId` drives `requestAthlete` every frame.
     - **Magazine and bench:**
       - The Mixamo "Reloading" clip was the source of the raised "shooting pose" (it lifts the gun to chest height), so it is **no longer played**. The `magazine_out` clip is still loaded but unused.
       - The athlete holds the relaxed `pistol_lower` pose throughout.
       - At load, `placeBenchAtLoweredHand()` samples the end of `pistol_lower` and builds the bench right beside that hand (top 10 cm below it, inner edge 6 cm outside it). The set-down is therefore a short move.
       - New shared `handleEquipment(t)` timeline (round-results, and now also after Round 6 via the final clock):
         - 300–800 ms: magazine slides half out of the grip
         - 800–1500 ms: pistol set down flat on the bench
         - 1500–1900 ms: magazine drawn fully out along the bench
         - 1900–2500 ms: magazine laid beside the pistol
         - 2700+ ms: calm reaction (`happy_idle`/`sad_idle`); at the final, the celebration or defeat clip
       - All moves are smoothstep lerps with **no arcs** (the old sin-arc "toss" was removed).
       - **Limitation:** no hand animation reaches for the magazine or follows the pistol down. The objects move from the stationary lowered hand onto the adjacent bench (short and grounded, but not hand-driven). The left-hand attach methods remain but are unused.
     - **Visible AI:**
       - The five AI athletes (cached instances) stand in neighbouring lanes at world x = 1.75, −1.75, 3.5, −3.5, −5.0, each with its own bench.
       - They render in the range pass (layer 0), and are switched back to layer 1 if they become the player.
       - Pose: `pistol_ready`, then `pistol_aim` during the late countdown and series.
       - Aiming and hit registration are unaffected: they are outside the fixed aim camera's frustum, and hits are computed by maths only.
       - At the final, an AI winner plays a victory dance in its lane, and the celebration camera (`celebrationPose(…, focus)`, `directShot(…, finalFocus)`) frames the actual rank-1 athlete.
       - Performance: six skinned athletes (~48k tris each) render; not measured on a phone.
     - **Podium:** new `components/pistol/PistolPodium.tsx`, a 2D 2nd–1st–3rd podium (gold, silver, bronze, name, total, "(you)") from `result.standings`. It sits on the final card above the full standings with R1–R6. On small or short screens the category boxes and legend are hidden.
     - **Files:** new `components/pistol/PistolPodium.tsx`. Modified `pistol/PistolAthlete.ts`, `pistol/PistolSceneController.ts`, `pistol/pistolDirector.ts`, `components/pistol/PistolResultsCard.tsx`. Scoring, AI scoring and difficulty, ranking, timer, controls, hit detection and cameras are unchanged.
     - **Verified:**
       - `test:types`/`lint` clean; `test:unit` 115/115; build OK.
       - Headless Chrome `%TEMP%\pistol-smoke\phase45-smoke.mjs` + `phase45-podium.mjs`, 0 console errors:
         - after preload, rapid APEX → TERRA → SOLAR clicks: the last pick (SOLAR) is the athlete in gameplay
         - behind-player view shows the AI lanes
         - paused captures of the release, set-down and both-on-bench frames
         - the final shows "Gold — you win!" (Easy, 300/300) with the podium and R1–R6 standings, and both objects on the bench after Round 6
         - portrait 390×844 and landscape 844×390 intro: athlete buttons, difficulty and Start are reachable
       - One scripted run lost a round through script timing (not a game bug); the podium was re-verified in a dedicated run.
       - Screenshots: `art-source/pistol-gfx/evidence/phase45/`. Automated only; no manual playtest.
     - **Next:** hand-driven placement (user-supplied reload or place clip, or a small IK); measure 6-athlete performance on a phone (fallback: only show the nearest 2 AI on mobile); a 3D podium.
   - **Combined Phase 5 + Phase 6 (2026-12-06) — final implementation, regression, multiplayer handoff:**
     - **Scope discrepancy:** the roadmap defines no "Phase 5"/"Phase 6" (it uses Batches A–F plus the Graphics milestone). Scope was taken from the latest documented "Next" items and the remaining batch list.
       - Deferred: Batch B Round-6 decimal scoring, which conflicts with the user's instruction not to change the 0–10 scoring and is recorded in the roadmap.
       - Deferred: hand-placement IK (needs a clip), 3D podium, arena/crowd, Batch F sound/polish.
       - Deferred: Reddit/device playtest, which requires `devvit playtest` (an upload); not run per instruction.
     - **Phase 5 (implemented):**
       - Phone performance safeguard in `PistolSceneController.layoutAthletes`: on `(pointer: coarse)` or width < 900 px only the two nearest AI lanes render. All five still compete, appear in the standings, and the cached instances are reused.
       - The final results card fits 1280×720 without scrolling: the category boxes are hidden below 780 px height and the legend below 820 px (the standings, podium and R1–R6 remain).
       - Corrected the stale "Batch B–F not started" status in the roadmap.
       - New `MULTIPLAYER_HANDOFF.md` (repository root): files, the integration seam (`completeRound` in `competition.ts`, where AI round scores are produced; a remote competitor's score would come from the network there), the roster mapping (`createCompetitors` → Reddit user ids), server location (`src/server/routes/api.ts`, `src/shared/api.ts`, Devvit `redis`), a suggested API, server-side score validation via `scoreForDistance`, and the rules to keep. No multiplayer code or stubs were added.
     - **Phase 6 (verification):**
       - `test:unit` 115/115, `test:types` clean, `lint` clean, `build` OK.
       - Headless Chrome `%TEMP%\pistol-smoke\phase6-regression.mjs`, evidence in `art-source/pistol-gfx/evidence/phase6/`:
         - hub shows 3 events (PASS)
         - 100m Dash loads a canvas with no errors (PASS)
         - Keirin loads a canvas with no errors (PASS)
         - full pistol competition on Medium at 1280×720 completed with 300/300, "Gold — you win!", SHOTS 30/30, podium APEX 229 / VOLT 228 and R1–R6 (screenshot `p6-desktop-results.png`). Its text check failed only because the script file's "—" was mangled by PowerShell encoding; the game output is correct.
         - final card fits without scrolling (PASS)
         - portrait 390×844 and landscape 844×390 full competitions reach the podium and standings ("You finish 6th" with no shots), with Play Again reachable (PASS ×4)
       - The only console message was a pre-existing three.js warning from the other events ("PCFSoftShadowMap has been removed"). Not changed (unrelated event code).
       - Automated runs only: no manual playtest, real device or Reddit playtest.
     - **Files:** new `MULTIPLAYER_HANDOFF.md`. Modified `src/client/pistol/PistolSceneController.ts`, `src/client/components/pistol/PistolResultsCard.tsx`, `OLYMPULSE_MASTER_ROADMAP.md`. No changes to scoring, AI, ranking, controls or the other events.
     - **Known limitations:**
       - no hand-driven equipment placement
       - six-athlete memory/performance not measured on a real phone (mitigated by the 2-lane cap)
       - the arena is still the procedural Phase 1 range
       - the "Reloading"/`magazine_out` clip is still loaded but unused
       - the 2D fallback view is unchanged
   - **Stadium & Presentation Overhaul — RESUMED and closed (2026-12-06):**
     - Final regression `%TEMP%\pistol-smoke\final-regression.mjs`: 7/8 PASS, 0 console errors.
       - PASS: hub shows 3 events; 100m Dash loads; Keirin loads; desktop full competition is a player win on Easy (30/30); a second competition with no shots is an AI win (player 6th); portrait and landscape full competitions reach the podium and standings.
       - FAIL: the leak check: after one restart geometries went 210 → 217 and textures 104 → 107. A small one-off increase; not investigated whether it plateaus.
     - Perf fix: only the player and podium athletes cast shadows (lane AI no longer drawn in the shadow pass). Desktop aiming view: draw calls 398 → 253, triangles 703k → 442k (`data-pistol-stats`, headless SwiftShader). Mobile (no shadows): ~142 calls, ~238k triangles.
     - Frame times from the headless run (115–250 ms) are SwiftShader CPU rendering and NOT representative; no real-device FPS was measured.
     - Sound: wired and no audio errors in the console, but not audibly verified (headless).
     - Task 5 polish: only result-tinted impact flashes; the rest is deferred.
     - Evidence: `art-source/pistol-gfx/evidence/stadium/` (`p7-h-*` handling, `st-*` arena/podium, `fin-*` regression).
     - Files (this milestone): new `pistol/armIK.ts`, `pistol/buildPodium3d.ts`, `pistol/buildArena.ts`. Modified `pistol/PistolAthlete.ts`, `pistol/PistolSceneController.ts`, `pistol/pistolDirector.ts`, `pistol/buildRange.ts`, `pistol/pistolAudio.ts`, `hooks/usePistolEngine.ts`. `MULTIPLAYER_HANDOFF.md` unchanged. Scoring, AI, ranking, controls, hit detection and the other events are unchanged.
     - **Next step:** real-device test via `npm run dev` (user) to measure phone FPS and hear the audio; investigate the +7 geometry growth across restarts; Task 5 polish items.
   - *(Paused-checkpoint record, kept for history:)* **Stadium & Presentation Overhaul — PAUSED by the user (2026-12-06) at a safe spot.** Code state: `test:types`/`lint` clean, `test:unit` 115/115, build OK. Nothing committed.
     - **Done and browser-checked (automated):**
       - Task 1: hand-driven handling via new `pistol/armIK.ts` (two-bone IK) and `PistolAthlete.runHandling`/`resetHandling`. The right hand brings the pistol forward, the left hand takes the magazine, the pistol is set on the bench, the magazine passes to the right hand and is set down. Also after Round 6.
       - Task 2: new `pistol/buildPodium3d.ts` (gold/silver/bronze blocks with name and score labels at z = −6). `podiumPose` camera; the top 3 stand on the podium (props hidden), rank 1 plays the victory clip, 2–3 `happy_idle`. `FINAL_CELEBRATION_MS` is now 6500. Both a player win and an AI win were captured.
       - Task 3: new `pistol/buildArena.ts`: lit hall, concrete walls with bands, roof trusses, emissive light rigs, tiered stands with ~600 instanced spectators, lane separators, low side baffles, videoboard. `buildRange` uses it; the old ceiling, walls and banner were removed. Background and fog are lighter. Desktop-only key-light shadow, with the player casting.
     - **Done, not yet browser-verified:**
       - Task 4: synthesized sounds in `pistolAudio.ts` (crowd ambience loop, applause, chime, handling clicks, fanfare), wired in `usePistolEngine.ts`.
       - Task 5 (partial): result-tinted impact flashes.
       - Task 6 (partial): crowd updates throttled; render stats exposed on the canvas container `data-pistol-stats`.
     - **Interrupted:** the final regression script `%TEMP%\pistol-smoke\final-regression.mjs` (hub/100m/Keirin, desktop win + leak check, portrait/landscape, stats) did not report. Rerun it on a fresh port; a stray node/Chrome process may still hold port 5215.
     - **Remaining:** that regression run and its stats; Task 5 polish; documenting the measured draw calls; the roadmap entry for this milestone.
   - **Not started:** full cinematic polish, multiplayer leaderboard presentation.
00. **Pistol Batch A — six-round competition (implemented 2026-12-05, awaiting user approval; do NOT start Batch B without instruction):**
   - **Implemented:** 6 rounds at 8/6/6/4/4/4 s, 5 fresh targets per round (right-to-left), 30 shot opportunities, cumulative player score (provisional 10/5/0 scoring unchanged, max 300), between-round scoreboard (auto-advance 6 s or "Start Round N"), final results only after Round 6, pause/resume (freezes round AND scoreboard timers), restart from any phase, timeouts/misses/incomplete rounds recorded (`expired` = no shot).
   - **Verified:** `npm run test:unit` 100/100 (28 Phase 1 pistol + 29 new competition + 43 regression); `npm run test:types` 0 errors; `npm run lint` 0 errors; `npm run build` OK (839 ms); headless-Chrome smoke (desktop 1280x720): intro, Round 1 live, timeout to scoreboard, Round 2 (6 s), pause freezes timer, restart to Round 1, 11/11 checks, 0 console errors.
   - **NOT verified:** mobile/touch behaviour of the new screens, a full 6-round browser playthrough with real shots, real-device and Reddit playtest. Reddit playtest still shows the old build until `npm run dev` is run by the user.
   - **Not implemented (planned):** decimal scoring (B), AI competitors/leaderboard (C), production assets (D), cinematics (E), sound/polish (F), multiplayer.
   - **Finding:** the earlier "pistol viewmodel / HUD overlap" visual fixes recorded as applied are NOT on disk (`buildPistolViewmodel.ts` still has handX 0.14 / handY -0.17 / handZ -VIEW_DISTANCE_M; HUD block still `top-[74px]`). The roadmap Phase C/Event 3 status edits were also missing. Treat both visual issues as still open.
0. **25m Rapid-Fire Pistol Phase 1 — awaiting user playtest and approval (do NOT start Phase 2 without instruction):**
   - Manual check in a browser (`npm run dev` playtest or local build) on desktop and a phone: open **25m Rapid-Fire Pistol** from the hub, confirm the five targets and pistol render, mouse aim + left-click, touch drag + FIRE, right-to-left order, timer expiry, pause/resume (Esc / Pause button / tab switch), results and **Shoot Again**.
   - Phase 2 candidates (not started): 8/6/4 s series progression, official hit/miss scoring mode alongside arcade scoring, athlete selection + MPFB2 shooter on the firing line, electronic target displays/officials/crowd, AI competitors, controller input.

1. **Keirin Cycling Finalised — Stop All New Sport Development Pending User Direction:**
   - Optional user manual verification on physical mobile Reddit WebView (`https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`): launch Keirin, test portrait & landscape touch `STEER` + `RIDE` (tap/hold/rapid-tap), pause/resume, `Race Again`, `Change Rider`, and `Game Selection`.
   - Await explicit user instruction before committing/pushing, publishing via Devvit, or beginning any future sport.

## 13. Boxing Stage 1: M0 Asset Preparation (2026-12-07; appended, awaiting user review)

- **Scope:** asset preparation only. No gameplay code. No changes to existing game systems, `package.json`, Devvit config, dependencies, pistol files or `MULTIPLAYER_HANDOFF.md`. Nothing committed. Full report: `BOXING_ASSET_PREP_RESULTS.md`. Earlier reports: `BOXING_TECHNICAL_AUDIT_AND_STAGE_1_PLAN.md`, `BOXING_ASSET_INVENTORY.md`.
- **Source move (implemented and verified):** the 143 originals moved from `public/assets/boxing/` to `art-source/boxing/source/`. SHA-256 manifests match 143/143 after the move and again after processing.
  - `art-source/` is gitignored, so the originals exist only locally and need a separate backup.
  - The empty `public/assets/boxing` folder is still locked by another process; delete it later. It holds no files.
- **Runtime assets (implemented; not imported by any code yet):** in `src/client/assets/models/boxing/`:
  - `boxer-red.glb` (2.62 MB) and `boxer-blue.glb` (2.61 MB): 31,983 triangles each, 24 bones with original names, 1024² JPEG base colour, 1024² baked PNG normal, 512² PNG metallic-roughness, no glTF extensions.
  - `boxer-anims-stage1.glb` (658 KB) with 18 clips, plus `.meta.json`.
  - `ring.glb`: unchanged copy.
  - `src/client/assets/audio/boxing/`: 28 unchanged audio files (2.97 MB).
- **Pipeline:** `art-source/boxing/scripts/` (Blender 5.3 headless, Python, Node); rebuild order in `art-source/boxing/README.md`. The retarget is offline: world-space deltas with a direction-aligned rest, because the boxer is A-pose and the KinemIQ source is T-pose. Head and hands have their own alignment.
- **Tested (automated):**
  - T1 hashes PASS; T3 track binding PASS (red and blue); T6 loop gap PASS; T10 hook join PASS.
  - T11 three.js r187 load and bind in Node PASS (textures stripped; browser rendering not run).
  - T2 size FAIL by 0.11–0.12 MB vs 2.5 MB.
  - T5 foot slide FAIL: the source itself slides; the retarget adds slide to retreat, advance, weave_right, step_left and dodge_left.
  - T7 strike height FAIL: jab and cross land at 1.35–1.37 m vs a 1.54 m opponent head centre.
  - T8 hands within 6–9 cm of own head in guard poses: FAIL.
  - T9 mirror 1.76 cm vs 1 cm: FAIL (rest skeleton is 3.95 cm asymmetric).
- **Visual review (contact sheets in `art-source/boxing/qa/contact/`, checked by the agent; the user's review is pending):**
  - the approved `hook` (`Punch_-_hook_right_2`) is a floor-level lunge
  - the approved `uppercut` (`Punch_-_uppercut`) is a left-handed jumping overhead uppercut; neither is usable
  - hands rest on the face in guard poses
  - guard clips are a crossed-forearm block
  - `Punch_-_hook_right.fbx` and `Punch_-_uppercut_left.fbx` contain identical motion
- **Not done:** glove paths (blocked until the compatibility tests pass, per instruction); browser T11.
- **Proposed next step (awaiting approval):** an offline arm-IK and foot-lock correction pass in `retarget_clips.py`, covering:
  - hand offsets relative to the chest
  - strike aim height
  - planted-foot lock
  - a choice of replacement hook and uppercut (`alt_uppercut_right` passes T7)
  Then re-run T5, T7, T8 and the contact sheets, generate glove paths, and run the browser T11. Stage 1 gameplay code waits for separate approval.

- **M0 revision (2026-12-07, time-boxed at the user's request):**
  - `uppercut` now from `Punch_-_uppercut_right.fbx`; `hook` now from `Punch_-_hook_left.fbx` turned -67 deg (lead hook; no right hook).
  - Guard arm correction of up to 18 deg pitches the hands in front of the face.
  - Jab and cross raised to the 1.42 m chin target (measured 1.422 m and 1.407 m).
  - Glove paths generated: `src/client/assets/models/boxing/boxer-glove-paths.json`, 8 clips with strike and active frames; gloves stay outside the torso capsule.
  - Automated checks PASS: both boxers, the ring and all 18 clips load and bind in three.js (Node); all 28 audio headers valid.
  - Visual check by the agent: idle, guard, jab, cross, hook and uppercut acceptable.
  - `retreat` and `advance`: use with caution (foot slide).
  - Not done: browser render test; listening to the audio.
  - M0 is complete. Stage 1 gameplay code awaits separate user approval.

- **M1: 3D boxing scene (2026-12-07, implemented and browser-checked; awaiting user review, M2 not started):**
  - **New code:** `src/client/boxing/` (`boxingAssets.ts`, `BoxerActor.ts`, `boxingCamera.ts`, `buildBoxingArena.ts`, `BoxingSceneController.ts`, `disposeObject.ts`) and `src/client/components/boxing/BoxingSceneView.tsx`.
  - **game.tsx (additive):** lazy view, client-only `'boxing'` screen, 4th hub card "Boxing Championship · PREVIEW". The shared `EventId` is unchanged.
  - **Scene:**
    - Ring canvas top at y = 1.0. Red stands at +X (the ring's red post) facing -X; blue at -X facing +X; 2.4 m apart.
    - Three-quarter gameplay camera (the mode type is the extension point for later cameras).
    - Light rig: 1 shadowed spot (desktop only) + hemisphere + fill + red and blue rims.
    - Minimal arena: stands, truss, light bars.
    - Per-boxer `AnimationMixer` with shared clips; idle and guard_enter -> guard_hold cross-fades.
  - **Tested** (headless Chrome, SwiftShader, production build, `art-source/boxing/scripts/m1_browser_check.mjs`; evidence in `art-source/boxing/qa/m1/`):
    - scene ready in 0.7-1.2 s
    - 72/72 tracks bound on both boxers
    - idle, guard and idle again on both
    - 0 console errors, 0 failed requests
    - one render loop; 3 leave/re-enter cycles with stable counts (139 geometries, 11 textures), canvas removed on exit
    - desktop, 390x844 and 844x390 emulated
    - unit tests 115/115, types and lint clean, build OK
  - **Not tested:** Devvit playtest on reddit.com, real GPU or phone FPS (SwiftShader FPS is not representative).
  - **Perf:** about 150 draw calls on desktop (the ring's 166 meshes dominate; a merge-by-material is a candidate optimisation).
  - Report: `BOXING_M1_IMPLEMENTATION_REPORT.md`.

- **M2: movement system (2026-12-07, implemented and browser-checked; M3 not started):**
  - **New:** `src/client/boxing/boxerMovement.ts` (pure, both boxers), `boxingInput.ts` (configurable keys + touch), `boxerMovement.test.ts` (6 tests), `components/boxing/BoxingTouchControls.tsx`.
  - **Extended:** M1 `BoxerActor` (`applyMovement`/`play`), `BoxingSceneController` (movement, player input, `opponentInput`, pause, follow camera), `boxingCamera.ts`, `BoxingSceneView.tsx`. `tools/tsconfig.test.json` got one include line.
  - **Controls:** W/S in-out, A/D circle, Q/E dodge, Space weave, Shift guard, Esc/P pause; no Ctrl. Mobile: joystick + DODGE (follows the stick; weave when centred) + GUARD + pause.
  - **Behaviour:**
    - opponent-relative, normalised diagonals, dt-scaled acceleration, always facing the opponent
    - ring clamp 2.6 m, minimum separation 0.95 m
    - dodge 0.35 m / 0.6 s, weave 0.75 s, recovery 0.2 s
    - restrictions API for M3/M4
    - clips: idle, step_left/right, dodge_*, weave_*, guard_enter/hold/exit (advance/retreat unused)
  - **Tested:**
    - unit 121/121; types, lint and build clean
    - headless Chrome (SwiftShader) 33/34 checks: the one failure was the test's own assumption about first-session geometry counts; re-entries are stable at 139/9 with 1 loop and 1 canvas
    - 0 console errors
  - **Not tested:** real phone, Reddit playtest.
  - **Limitations:** forward/back glides on idle; step clips loop with a small hitch.
  - **Budget:** about 30 of 360 minutes used (M1 + M2).
  - Report: `BOXING_M2_IMPLEMENTATION_REPORT.md`.

- **M3: punching and attack system (2026-12-07, implemented and browser-checked; M4 not started):**
  - **New:** `src/client/boxing/boxerAttack.ts` (pure state machine ready/startup/active/recovery; specs from the M0 glove-path windows) and `boxerAttack.test.ts` (8 tests).
  - **Extended:** `boxingInput.ts` (J/K/L/I, tap fires on release, 350 ms hold = heavy at 0.8x speed +0.25 s recovery, x1.8 stamina), `BoxerActor.ts` (`applyAttack` priority, `gloveWorld` from the hand bone x bind-space centroid offset), `BoxingSceneController.ts` (`getAttack` / `consumeHit` / `cancelAttack`, scene clock, dummy punch preview), touch 2x2 punch grid. `tools/tsconfig.test.json` got one more include line.
  - **Punches:**
    - jab L (active 4-9), cross R (5-11), lead hook L (12-16, from frame 5), right uppercut (13-18, from frame 5)
    - no right hook
    - movement restricted during attacks; no input buffering
  - **Tested:**
    - unit 129/129; types, lint and build clean
    - headless Chrome 70/70, 0 console errors
    - live glove matches `boxer-glove-paths.json` in the active window within 0.5 cm (red) and 0.1 cm (blue, x1.02)
    - auto-repeat, spam, heavy, guard return, pause and blur, re-entry, touch buttons
  - **Bugs fixed during testing:** glove offset (mesh node vs bind space) and a one-frame mixer/attack clock offset.
  - **Not done:** hit detection, damage (M4).
  - **Note:** at the 2.4 m opening distance punches don't reach; engagement distance needs tuning in M4.
  - **Budget:** about 56 of 360 min used.
  - Report: `BOXING_M3_IMPLEMENTATION_REPORT.md`.

- **M4: hit detection, defence and damage (PAUSED by the user, 2026-12-07 18:39; about 60% done):**
  - **Implemented** (unit 137/137; types, lint and build clean): `boxingCombat.ts` (swept glove sphere vs head sphere and body capsule, damage formula, condition, reactions, knockdown), reactions in BoxerActor, controller hit detection, `getCondition`, `hitLog` / `onHit`, HUD bars, `?boxingTest=1` test hook. `minSeparation` is now 0.75 m.
  - **Blocking bug** found by the partial browser run: jab and cross register no hits at any distance. Not fixed yet.
  - **Details and next steps:** `BOXING_M4_CHECKPOINT.md`.
  - **Budget:** about 89 of 360 min used.

- **M4: result (2026-12-07 19:13, supersedes the paused checkpoint; PARTIALLY COMPLETE, M5 not started):**
  - **Working** (headless Chrome 25/28; unit tests 137/137):
    - swept glove sphere vs live head sphere (0.11 m) and body capsule (Spine02-Spine, 0.14 m); deepest zone only
    - jab and cross connect only at real range (cross: head at 0.8/0.7 m, body at 0.6 m; jab: body at 0.6 m); nothing connects at 1.6 m or more
    - one hit per punch; heavy and guard multipliers
    - dodge (0.28 m) and weave (head -0.22 m) avoid hits spatially
    - interruption; knockdown with a 4 s down and get-up; no hits or attacks while down
    - hit log and condition API
  - **Open bug:** hook and uppercut never connect.
  - **Spacing:** minSeparation is now 0.55 m.
  - **Real bug fixed:** `isWebGLAvailable()` ran on every render and exhausted Chrome's WebGL contexts, so the game's context was lost about 3 s after the HUD started polling.
  - **Budget:** about 121 of 360 min used.
  - Report: `BOXING_M4_IMPLEMENTATION_REPORT.md`.

- **M4.1 + M5 (2026-12-07 19:21-19:58, about 37 min; M6 not started):**
  - **M4.1:** body capsule now uses torso-mesh centroids; the hook connects at 0.55 m (body). The uppercut can't connect: its clip rises about 0.45 m to the side of the opponent's centreline, which needs a new source clip.
  - **M5:**
    - new `boxingAI.ts` (blue, through `opponentInput` and the shared rules; easy/normal/hard)
    - shared stamina for both fighters (punch, walk, guard, dodge and weave costs; resting vs active regen; minimum-stamina gates; fatigue scales speed to 0.7x below 35; exhausted clip below 15)
    - UI: AI toggle and difficulty buttons
  - **Tested:** unit 144/144; types, lint and build clean; headless Chrome 16/16 (approach, range 0.55-0.8 m, real-contact hits, defence, stamina, exhaustion, no attacks on a downed opponent, resumes); 0 console errors.
  - **Open:** uppercut; AI defence may be strong; no human full-match playtest.
  - **Budget:** about 158 of 360 min used.
  - Reports: `BOXING_M4_IMPLEMENTATION_REPORT.md` (M4.1 section), `BOXING_M5_IMPLEMENTATION_REPORT.md`.


### Boxing M6: Complete Match Flow (appended; COMPLETE, about 45 of 90 min, about 203 of 360 total)
- **Implemented and verified (unit tests plus local headless-Chrome emulation):**
  - **Match state machine** (`boxingMatch.ts`): PRE_MATCH → INTRODUCTION → ROUND_START → ACTIVE → ROUND_END → BETWEEN_ROUNDS → NEXT_ROUND, then MATCH_END → RESULT. Invalid transitions are blocked by an `ALLOWED` table. The match has no timers of its own and is driven by the single scene loop's dt (0 while paused). The clock runs only while ACTIVE and no one is down.
  - **Format:** 3 × 90 s rounds, 10 s break with +20 stamina and no healing. A KO comes from the M4 `finished` signal (3rd knockdown, counted per match).
  - **Scoring** (`boxingScoring.ts`): arcade 10-point-must with 3 deterministic judges, using only observed evidence. Clean punches come from real unguarded M4 contacts; blocked punches credit the defender; misses are credited as "avoided"; ring control and pressure only count with clean work; volume is never scored. A knockdown difference decides the round. Decisions: unanimous, split, majority, draw, majority-draw, split-draw.
  - **Tournament** (`boxingTournament.ts`): 8 boxers (player's pick plus 7 AI), QF → SF → F. Medals: gold, silver, 2 bronze, no third-place bout. Completion is idempotent and safe against eliminated or non-participant winners. AI-vs-AI bouts are seeded simulations marked "(sim)". Draws advance by countback (`advancingCorner`).
  - **UI:** `BoxingMatchPanels.tsx` (select, bracket, between-rounds, result) and a match HUD (round and clock) in `BoxingSceneView.tsx`. Free sparring (M5) is still available from the select screen.
  - **Controller** (`BoxingSceneController`): `startMatch`, `getMatch`, `endMatch`, `setFrozen`; input and AI are gated outside ACTIVE; corners reset each round. Test hooks: `match()`, `continueBreak()`, `finish(corner)` (test only).
  - **Results:** unit tests 170/170 (26 new); types, lint and build exit 0; `m6_browser_check.mjs` 29/29 at 480×270 with 0 console errors and one render loop.
- **Not verified:** a real-knockdown KO in the browser (the test hook was used); mobile, portrait and touch layout; a real Reddit or device run.
- **Not implemented:** persistence. The tournament is session-only in memory; no Devvit storage and no localStorage.
- **Behaviour change:** the boxing screen now opens on the boxer select screen. The M5 browser script must click "Free sparring" first.
- **Deferred to M7:** polish, audio cues, a mobile panel layout pass, and a persistence decision.
- **Report:** `BOXING_M6_IMPLEMENTATION_REPORT.md`. Other games and configuration are untouched. No commit, push or deploy.


### Boxing M7: Production, Cinematics, Gameplay and Polish (appended 2026-12-08; substantially complete in local emulation)
- **Implemented and verified by automated checks:**
  - **Footwork:** IK foot planting (mean planted-foot slip about 0.15 cm). WASD is movement only, and a held double-tap on A/D circles. The jab and cross step into the punch, and ropes stretch, bulge and spring back.
  - **AI:** an explicit state machine (approach, hold, circle, step in and out, retreat, corner escape, recover); not glued to the player.
  - **Roster:** Marcus Cole, Liam Hart, Santa, Bjorn Ironhide (Viking), Queen Nefera and Baby Bash. Each has an equal 35-point budget across 7 stats, and the stats drive real combat traits. Every clip is retargeted at runtime onto each character's rest pose.
  - **Presentation:** a fighting-game select screen with a 3D preview in the same renderer, and a code-built stadium (instanced crowd of 1,586, tunnels, jumbotron, moving spots, lighting states). A camera director handles all shots.
  - **Walkouts:** physical tunnel → aisle → steps → rope gap → corner, with the stadium shot, crowd gesture, instructions and glove touch. Cinematics are skippable to the exact end state.
  - **Referee:** rigged offline; never hit; keeps clear of both fighters and off the line between them. Counts 1–10 with count-outs, sends the standing boxer to a neutral corner, breaks up clinches and raises the winner's arm.
  - **Audio:** Web Audio mixer with four volumes and mute, six original procedural entrance themes, CC0 / public-domain samples, and speech-synthesis announcer lines.
  - **Endings and tournament:** KO and decision endings; the loser walks out of the ring; a full results dashboard with rematch for exhibitions; tournament results recorded exactly once from MATCH_END on; a medal ceremony after the final.
  - **Results:** unit tests 213/213; types, lint (0 warnings) and build exit 0. Browser checks (SwiftShader): `m7a` 18/18, `m7c` 23/23, `m7_full` 38/38. `m7_perf` on the hardware GPU (integrated Radeon, 1280×720): 60 fps median.
- **Not verified:** a physical phone, real touch, the real Reddit / Devvit playtest, audio heard by a person, speech synthesis in the Reddit webview, balance across all matchups, and the GTX 1650.
- **Known limitations:**
  - The uppercut still never connects.
  - Some gestures reuse clips: the referee counts with a slow jab and raises the arm with the celebration clip.
  - A red card fragment remains on the referee; the Viking's axe stays on his back.
  - Asset files are unhashed (browser-cache staleness).
  - About 12.4 MB of new models.
  - Persistence is still session-only.
- **Docs:** `BOXING_M7_IMPLEMENTATION_REPORT.md` and `BOXING_M7_ASSET_MANIFEST.md`.
- **Unchanged:** pistol, 100m Dash, Keirin, the hub, `src/shared`, Devvit config, `package.json` and the M0 runtime assets. No commit, push, deploy or playtest upload.


### Boxing M7 Final Refinement (appended 2026-12-08; implemented and verified in local emulation; not playtested on Reddit)
- **Implemented and verified by automated checks:**
  - **Toddler walkout hop:** procedural hop plus a cheer gesture; never the adult jog.
  - **Energy-based knockdown recovery:** the timed challenge (`boxingRecovery.ts`, `BoxingRecoveryMeter.tsx`) covers every knockdown, with four energy tiers and a lockout against mashing. The count continues during attempts. Controls are Space/Enter, gamepad A and the touch GET UP button. The AI uses the same challenge, in fixed 1/120 s sub-steps.
  - **New punch clips** in `boxer-anims-m7b.glb`: `uppercut_v2` lands at 0.58–0.72 m and the AI throws it. `hook_v2` gives clean, blocked and missed results plus a body fold. Contacts are valid when the glove moves towards the zone (`approachesZone`).
  - **Procedural layers** (`boxerProcedural.ts`): impact (head, body, guard recoil, cancelled when that boxer starts a punch), gestures and the hop.
  - **Celebrations:** six character-specific ones (Mixamo clips plus gestures). Exactly one winner celebrates and the loser plays `defeated`. The referee leaves the shot, and the winner stands at least 1.5 m from the loser (`announceSpot` in `arenaLayout.ts`).
  - **1v1 exhibition:** opponent and matchup preview (`BoxingMatchupPanel.tsx`), difficulty, rematch, no medals.
  - **Stadium:** seating sections, crowd arms and hype, flashes, an apron LED line, banners fixed (mirrored back face), ribbon text fixed. Low-effects mode is saved in `olympulse.boxing.fx`.
  - **Audio:** nine new CC0 / public-domain files (67 ship) and a rewritten router. `ui_notification` and `ui_timer_warning_tick` were removed again because nothing used them.
  - **Balance:** specials have 37 stat points and primaries 35. Hit targets are standardised to the base anatomy, and the toddler has `stanceShift` 0.11 m. The AI now punches off the ropes and sometimes fights back under pressure, which fixed a trap where Liam threw 2–11 punches against 22–26. Stats are listed in `BOXING_M7_IMPLEMENTATION_REPORT.md` §12.1.
  - **Regressions fixed:** sparring restarts 3 s after a count-out; touch fight buttons hide while the player is down (and release held input); AI recovery no longer depends on the frame rate.
- **Tests run in this session:**
  - Unit 244/244; types, lint and build exit 0.
  - Browser (SwiftShader): `m7r_combat_check` 35/35, new `m7r_regress_check` 23/23, `m7_full_check` 40/40 (updated for the exhibition steps), `m7a` 18/18, `m7c` 23/23 (knockdown at low energy).
  - `m7_perf_check` on the integrated Radeon GPU: 60 fps median in normal and low-effects modes.
  - AI-vs-AI balance probe (3 seeds × 60 s × both corners): specials average about 1.24 against primaries, range 0.94–1.64. Liam is the weakest (0.73 vs Marcus). Seed noise is about ±0.3.
- **Not verified:** Reddit playtest, physical phone or touch, a real gamepad, audio heard by a person, the GTX 1650, how balance feels to a human player.
- **Known limitations:**
  - The uppercut usually registers on the body target.
  - A hook can miss a defender who is still mid-reaction.
  - Forward and back steps use idle plus foot planting.
  - No clinch and no voice taunts.
  - The Mixamo source rights need your confirmation.
- **Docs:** `BOXING_M7_IMPLEMENTATION_REPORT.md` §12 and `BOXING_M7_ASSET_MANIFEST.md` §5–6.
- **Unchanged:** pistol, 100m Dash, Keirin, the hub and Devvit config.
- No commit, push, deploy or upload.


### Repository Handoff: Kiro → Antigravity (appended 2026-12-08)
- **New master document:** `OLYMPULSE_MASTER_CONTEXT.md` covers:
  - full history (Git, all events, boxing M0–M7 and the refinement)
  - architecture and a boxing file map
  - feature history; bugs, failed approaches and lessons
  - current status; open issues; asset and licence inventory
  - environment and commands; instructions and next steps for Antigravity
- **Updated docs:** `AGENTS.md` (handoff and repository rules), this file (current-state banner at the top plus this entry), `BOXING_M7_IMPLEMENTATION_REPORT.md` §12.4, `BOXING_M7_ASSET_MANIFEST.md` §7.
- **`.gitignore` re-scoped:**
  - `art-source/` stays ignored as a whole: raw Mixamo FBX, user-supplied sources, QA output and browser profiles.
  - Re-included: `art-source/boxing/scripts/`, `art-source/boxing/README.md`, `art-source/boxing/work/*.py`, the audio licence manifest, `art-source/pistol-gfx/*.py`, `art-source/mpfb2-poc/scripts/`.
  - Also ignored: `.env.*` and Python caches.
- **Audit results:**
  - remote `origin` = `https://github.com/Leastcare/OLYMPULSE.git`, `main`, 0 commits ahead or behind before the commit
  - the repository is private (unauthenticated API returns 404)
  - no secrets found in the staged files (pattern scan; `.env` is empty and ignored)
  - all relative imports resolve with exact case (matters on Linux CI)
  - runtime assets 124 files / 65.8 MB, largest 3.6 MB, so no Git LFS is needed
- **Verified before the commit:** unit 244/244; types, lint and build exit 0. The browser harness results are those of the refinement session (no game code changed since).
- **Committed in the handoff commit:** all pistol and boxing work since `2cd53ed`, the documentation and the scripts. No Reddit upload or playtest was made.
- **Open for the user:**
  - KinemIQ licence; ownership of the boxer, referee and ring models; Mixamo source account
  - Reddit, phone and gamepad tests
  - stale hub labels for boxing ("PREVIEW", "3 Playable Events")

### 100m Dash & Keirin Cycling Polish Pass (appended 2026-12-08)
- **Scope:** Polish 100m Dash, Keirin Cycling, and shared broadcast loading UX without altering race physics, scoring, collisions, AI, controls, Pistol, or Boxing.
- **100m Dash:**
  - **False-start animation:** Retargeted `Falling Down.fbx` (frames 8–55, lane-clamped, multi-bone floor clamp `>= 0.04m`) as `'falling'` in `src/client/assets/models/nova-poc-v3-anims.glb` via `art-source/mpfb2-poc/scripts/build_shared_anims_v4.py` (original backed up to `art-source/m3b-backup/nova-poc-v3-anims.pre-fallfix.glb`), with `?v=fall1` cache-busting in `mixamoAssetLoader.ts` and `loopMode: 'once'` (`timeScale: 1.65`) in `mixamoAnimationMap.ts`.
  - **Mobile victory celebration:** `cameraRig.ts` keeps Stage C finish framing locked on the player-controlled athlete on compact mobile viewports (`isCompactMobile`), and `SprintRaceView.tsx` holds a `3600ms` post-finish celebration window with a lower-third `Official Result • Celebration` chyron + `Results ▶` skip button before mounting `PodiumResultsCard`.
  - **Stadium, crowd & RED finish ribbon:** `buildStadium.ts` + `StadiumSceneController.ts` set `finishTapeMaterial` to red (`0xdc2626` intact / `0xef4444` broken) and add mirrored right-side stands, start/finish endzone stands, roof canopies, finish jumbotron, near-side hoarding, and 3 animated human-silhouette `InstancedMesh` spectator batches.
  - **Audio & HUD:** Added `src/client/engine/sprintAudio.ts` (single `AudioContext`: UI cues, countdown tones, layered starting pistol crack, false-start recall, velocity-synced footsteps, crowd murmur bed, burst & finish reactions) wired in `useSprintEngine.ts`. Polished `SprintRaceView.tsx`, `MobileOverlayHudBars.tsx`, `PodiumResultsCard.tsx` (split deltas, red `100M` badge, non-blur mobile controls), and `game.tsx` (`← Events` repositioned on `<sm` so it never overlaps the mobile `SPRINT` button).
- **Keirin Cycling:**
  - **Camera tracking & portrait framing:** Updated `keirinCameraRig.ts` to sample `backPose`/`aheadPose` along the curved track (`sampleVelodromeTrack`), remove `dernyLookBias` pull during Derny exit, use an infield-safe bias instead of pushing into the outer barrier wall on banked turns, boost portrait (`aspect < 0.85`) FOV (`63.5–64.5°+`), and increase running follow rates (`13.5` pos / `15.5` look) so turns and post-Derny transitions track the player smoothly.
  - **Portrait HUD & controls:** Updated `KeirinHudOverlay.tsx` (compact non-wrapping portrait header showing phase badge, `z-10` `STEER` label over slider thumb, concise `RIDE` subtitle) and `KeirinSetupCard.tsx` (`whitespace-nowrap` slot badge).
  - **Velodrome stadium & crowd:** Updated `buildVelodrome.ts` + `KeirinSceneController.ts` with a 6-tier continuous oval grandstand, inward-facing competition perimeter ribbon, finish gantry bridge, infield presentation carpet, and 3 animated human-silhouette `InstancedMesh` spectator batches.
  - **Audio:** Added `src/client/keirin/keirinAudio.ts` (single `AudioContext`: UI/countdown/start cues, Derny motor hum fading on exit, freewheel pawl clicks when coasting, pedaling cadence ticks, Olympic lap bell, collision rub cue, crowd ambience & finish cheer) wired in `useKeirinEngine.ts`.
- **Shared Broadcast Loading Screen:** Added `src/client/components/EventLoadingOverlay.tsx` with real byte-progress tracking in `mixamoAssetLoader.ts` and `keirinAssetLoader.ts` wired into `StadiumSceneController.ts`, `ThreeSprintViewport.tsx`, `KeirinSceneController.ts`, `KeirinRaceView.tsx`, and `game.tsx` Suspense fallbacks for `'sprint-100m'` and `'keirin'`.
- **Verified:**
  - `npm run test:types` exit `0`, `npm run lint` exit `0`, `npm run test:unit` `245/245` across `43` suites (including new portrait/landscape full-race Keirin camera NDC test in `keirinEngine.test.ts` and mobile player-focus finish camera test in `threeIntegration.test.ts`), `npm run build` exit `0` (`1420ms`).
  - Hardware-GPU headless Chrome (`ANGLE D3D11`) verification prior to the final `21px` Keirin banner font adjustment: `13/13` checks passed (`0` console errors, `0` failed requests, 100m false start, `390x844` portrait celebration delay + results, Keirin `390x844` portrait setup/HUD with zero horizontal overflow).
- **Still unverified:** Physical phone touch/performance, Reddit WebView playtest (`npm run dev` not run), and human audible review of the synthesized audio. No commit, push, or Reddit deploy performed.

### Final Polish & Stability Pass: 100m Dash, Pistol, Boxing & Loading Screens (appended 2026-12-08)
- **Scope:** Completed final polish & stability pass across 100m Dash, 25m Rapid-Fire Pistol, Boxing Championship, and shared event loading overlays. Preserved all Keirin Cycling files untouched, preserved core scoring/physics/AI/combat rules, and made zero commits, pushes, or Reddit deploys.
- **Priority 1 — 100m Dash (ONLY the two requested changes):**
  - **Energy management & rapid-tap fatigue:** Updated `src/client/types/sprint.ts` (optional `lastSprintHoldAtMs`, `tapFatigue` on `RacerState`) and `src/client/engine/sprintPhysics.ts` (`TAP_CADENCE_THRESHOLD_MS = 620`, `TAP_FATIGUE_RECOVER_COAST_PER_SEC = 0.42`, `TAP_FATIGUE_RECOVER_STEADY_PER_SEC = 0.16`). Rapidly toggling `SPRINT_HOLD` faster than the cadence threshold progressively builds `tapFatigue` (`0..1`), increases stamina burn, and smoothly scales down sprint acceleration (`down to 0.4x`) and top target speed (`down to 0.74x`) without abrupt velocity drops, while recovering smoothly on steady hold/coast so deliberate pacing maintains full sprint capability and AI stays fair. Added regression test in `src/client/engine/sprintPhysics.test.ts`.
  - **Broadcast voice countdown:** Updated `src/client/engine/sprintAudio.ts` and `src/client/hooks/useSprintEngine.ts` with step-deduped `window.speechSynthesis` announcements (`"Three"`, `"Two"`, `"One"`, `"Set"`, `"Go!"`) unlocked on race start, cancelled on mute/reset/false start/dispose to avoid overlaps, and retaining the existing countdown tones and pistol SFX.
- **Priority 2 — 25m Rapid-Fire Pistol:**
  - **Event audio:** Rebuilt `src/client/pistol/pistolAudio.ts` around a compressed shared `AudioContext` master bus with mute state and wired discrete transitions/events in `src/client/hooks/usePistolEngine.ts` (indoor hall murmur + HVAC bed, prep cue, pitch-graded 3-2-1 countdown, range start horn, multi-layered `.22` shot + bolt cycle + target/backstop impact + ring hit/miss confirmation, pneumatic target actuator cues, 2s/1s timer warnings, time-expired buzz, round end chime, results fanfare, applause, and UI clicks) guarded against React re-render duplicates.
  - **Mobile controls visuals & HUD polish:** Updated `src/client/components/pistol/PistolHudOverlay.tsx`, `src/client/hooks/usePistolEngine.ts`, and `src/client/components/pistol/PistolResultsCard.tsx` with a larger (`112px`) bottom-left tactile visual aim thumbpad driven via DOM ref (`0` drag re-renders, preserving exact `applyAimDelta` touch aim math & sensitivity presets), a larger (`108px`) trigger-styled `FIRE` button, bottom-center non-overlapping portrait score strip showing live ammo remaining (`Ammo X/5`), live accuracy (`Acc %`), and active target badge (`T1..T5`).
  - **Indoor hall environment:** Updated `src/client/pistol/buildArena.ts` and `src/client/pistol/buildRange.ts` with lower dark acoustic wall wainscots, instanced structural pilasters, custom 25m Finals Hall side banners, shooters rubber apron, floor target plinths, and an overhead target-bay LED light gantry (all outside aiming frustum, zero Olympic branding).
- **Priority 3 — Boxing Championship:**
  - **Adaptive camera-relative movement (`3A`):** Updated `src/client/boxing/boxerMovement.ts` (`CameraMoveBasis` optional 5th param on `BoxerMovement.update`), `src/client/boxing/boxerMovement.test.ts`, and `src/client/boxing/BoxingSceneController.ts` so human `WASD`/joystick movement derives horizontal `forwardXZ`/`rightXZ` from the live camera with smooth opponent-relative speed scaling (`backScale`/`lateralScale`), screen-aligned dodge sides, preserved opponent facing yaw, normalized diagonals, and ring rope bounds — while keeping AI movement and existing movement unit tests intact.
  - **Mobile joystick, combat buttons & portrait framing (`3B`–`3D`):** Updated `src/client/components/boxing/BoxingTouchControls.tsx` (red boxing-glove-inspired thumbstick updated via `knobRef` DOM transform with zero React re-renders per drag move; non-overlapping right-side 2x2 punch cluster + Guard/Dodge/Weave vertical stack; bottom utility strip keeping `II` pause and `🔊` audio out of the top health bars), `src/client/boxing/boxingCamera.ts` (tighter portrait span margin & target height adjustment so both fighters remain large and centered between portrait HUD and touch controls), and `src/client/components/boxing/BoxingSceneView.tsx`.
  - **Entry transition & performance polish (`3C`, `3E`):** Extended entry camera blend (`1.45s` `leaveStage()` transition into gameplay), eliminated per-frame `frame()` input/rope allocations in `BoxingSceneController.ts`, and key-deduped the 5Hz HUD poll (`structuredClone`) in `BoxingSceneView.tsx`.
- **Priority 4 — Pistol & Boxing Event Loading Screens:**
  - Extended `src/client/components/EventLoadingOverlay.tsx` cleanly for `'pistol-25m'` and `'boxing'` (without altering `'sprint-100m'` or `'keirin'`), wired real GLB/scene initialization progress in `src/client/boxing/boxingAssets.ts`, `src/client/boxing/BoxingSceneController.ts`, `src/client/components/boxing/BoxingSceneView.tsx`, `src/client/pistol/PistolSceneController.ts`, and `src/client/components/pistol/PistolRaceView.tsx` (including optional-load/2D fallback guards).
- **Verified (this session):**
  - `npm run test:types` exit `0`, `npm run lint` exit `0` (`0` errors, `0` warnings), `npm run test:unit` **247/247** across `43` suites (includes new Sprint rapid-tap fatigue test & Boxing camera-relative movement test), `npm run build` exit `0`.
  - Headless Chrome (`ANGLE D3D11`, `verify_final_polish.mjs` in scratch): `0` runtime/console errors; verified Pistol & Boxing real-progress loading screens; verified Boxing adaptive desktop `WASD` movement (`W`: `z: 0 -> -0.554`, `D`: `x: 1.05 -> 1.292`); verified zero UI overlaps/clipping across `390x844` and `360x740` portrait touch viewports for both Pistol (`count: 5`, `overlaps: []`) and Boxing (`count: 12`, `overlaps: []`, with red glove joystick + 7 combat buttons + utility controls); visually inspected screenshots.
  - Boxing harness `node art-source/boxing/scripts/m7r_regress_check.mjs` (SwiftShader): **23/23 passed**, `failed requests []`, `no console errors`.
- **Not verified:** Physical phone touch/performance, real gamepad, Reddit Devvit WebView playtest (`npm run dev` / `deploy` / `launch` not run), human listening check of synthesized audio & browser `speechSynthesis` voices, and long-running Boxing harnesses beyond `m7r_regress_check.mjs` (`m7r_combat_check`, `m7_full_check`, `m7a`, `m7c`, `m7_perf_check`). No commit or push performed.

### Final Branding, Game Polish & Championship Update (appended 2026-12-08)
- **Scope:** Integrated the official OLYMPULSE branding cleanly across UI & 3D signage, fixed the Hub event count (`4 Playable Events`) and removed the Boxing `PREVIEW` badge, brightened desktop 100m Sprint portraits, delayed the desktop 100m Sprint results card for victory celebration visibility while preserving mobile layouts, enlarged/centered the 25m Pistol mobile aiming joystick, and added sport-specific Daily / Weekly / All-Time Championship Leaderboards backed by Devvit Redis. Zero modifications to gameplay physics, scoring rules, AI, or boxing combat; no commits, pushes, or Reddit deploys performed.
- **Official Branding & Assets (master untouched):**
  - Preserved `public/branding/olympulse-logo-master.png` (`1536x1024`) unmodified; generated derived transparent RGBA variants `public/branding/olympulse-logo-full.png` (`768x564`) and `public/branding/olympulse-emblem.png` (`384x384`).
  - Created `src/client/components/OlympulseLogo.tsx` (`variant="full" | "emblem"`) and `src/client/three/brandCanvas.ts` (cached asynchronous canvas texture stamper).
  - Replaced `"OP"` placeholders and generic header text in `src/client/game.tsx`, `src/client/splash.tsx`, `src/client/components/EventLoadingOverlay.tsx`, `src/client/components/PodiumResultsCard.tsx`, `src/client/components/keirin/{KeirinSetupCard,KeirinResultsCard}.tsx`, `src/client/components/pistol/{PistolIntroCard,PistolResultsCard}.tsx`, and `src/client/components/boxing/BoxingMatchPanels.tsx`.
  - Branded safe 3D perimeter/jumbotron signage in `src/client/three/buildStadium.ts` (`OLYMPULSE STADIUM • WORLD SERIES`, centered `finishBannerTex` & `jumbotronTex` emblems with non-overlapping padding), `src/client/keirin/buildVelodrome.ts`, `src/client/pistol/buildArena.ts`, and `src/client/boxing/buildBoxingArena.ts`.
- **Hub, Portraits, Celebration & Pistol Joystick:**
  - `src/client/game.tsx`: updated header badge to `4 Playable Events`, replaced Boxing `PREVIEW` label with `TOURNAMENT • 1V1` and playable description, upgraded Pistol/Boxing Suspense fallbacks to `<EventLoadingOverlay />`, and added the Championship Leaderboards & Daily Challenge modal (`ChampionshipLeaderboardPanel.tsx`).
  - `src/client/three/StadiumSceneController.ts` & `src/client/components/AthleteSelectCard.tsx`: added dedicated 3-point portrait fill lighting (`portraitHemi`, `portraitKey`, `portraitRim`) + temporary capture exposure (`1.24`, restored in `finally`) during `captureRosterPortraits`, plus `sm:` desktop frame brightness/sizing while leaving mobile portrait cards unchanged.
  - `src/client/components/SprintRaceView.tsx`: updated post-finish results delay (`isMobileLayout ? 3600 : 2800`) so desktop also shows the celebrating athlete + unobtrusive lower-corner `Official Finish • Victory Celebration` / `Results ▶` skip chyron before presenting `PodiumResultsCard`.
  - `src/client/components/pistol/PistolHudOverlay.tsx`: enlarged mobile aiming thumbpad (`h-[124px] w-[124px]`) and shifted toward center (`bottom-3 left-8`), leaving `Fire`, `applyAimDelta`, sensitivity, and non-Pistol mobile layouts untouched.
- **Championship Leaderboards & Devvit Redis Backend:**
  - `src/shared/leaderboard.ts` & `src/client/engine/leaderboard.test.ts`: pure UTC daily (`YYYY-MM-DD`) and ISO week (`YYYY-Www`) key helpers, deterministic Featured Daily Challenge selector (`getDailyChallengeSpec`), strict server validation (`validateLeaderboardSubmission`), and deterministic composite Redis sort-score encoders for all 4 sports (`sprint-100m`, `keirin`, `pistol-25m`, `boxing`).
  - `src/server/routes/leaderboard.ts` & `src/server/routes/api.ts`: registered `GET /api/leaderboard` and `POST /api/leaderboard/submit` using `@devvit/web/server` (`context`, `redis`, `reddit.getCurrentUsername()`), Sorted Sets + Hash metadata, per-submission idempotency, 2s cooldown, UTC Daily (48h TTL) / Weekly (10d TTL) / All-Time keys, and honest `503` when `context.postId` is absent outside Devvit.
  - `src/client/services/leaderboardClient.ts` & `src/client/components/ChampionshipLeaderboardPanel.tsx`: interactive leaderboard modal with Top-3 podium, Daily Challenge spotlight, sport & period filters, player rank card, and honest offline notice (`available: false` outside Reddit runtime; no `localStorage` or fake competitors). Wired non-blocking submissions in `SprintRaceView.tsx`, `KeirinRaceView.tsx`, `PistolRaceView.tsx`, and `BoxingSceneView.tsx`.
- **Verified (this session):**
  - `npm run test:types` exit `0`, `npm run lint` exit `0`, `npm run test:unit` **250/250** across `44` suites (includes new `leaderboard.test.ts`), `npm run build` exit `0` (`1437ms`).
  - Hardware-GPU headless Chrome (`ANGLE D3D11`, scratch `verify_branding_update.mjs`): `0` JS errors, `0` console errors; verified `<OlympulseLogo />` `complete: true` (`768x564`, `384x384`), `has4Playable: true`, `hasPreviewBadge: false`, Keirin & Boxing launch cleanly, `4` lit Sprint portraits, desktop celebration visibility before `2800ms` results popup, crisp non-overlapping stadium jumbotron & perimeter branding (verified visually in `sprint_desktop_celebrating.png` and `sprint_desktop_results.png`), and enlarged Pistol joystick (`32, 708, 124x124` at `390x844`; `32, 604, 124x124` at `360x740`; `overlaps: []`).
  - Boxing regression harness `node art-source/boxing/scripts/m7r_regress_check.mjs`: **23/23 PASS**, `no console errors`, `failed requests []`.
- **Still unverified:** Live Reddit Devvit runtime persistence (`POST /api/leaderboard/submit` & `GET /api/leaderboard` against live Devvit Redis / `r/olympulse_dev`), physical mobile device touch/layout, real gamepad, and human audible verification of Web Audio + `speechSynthesis`. No commit, push, or deploy performed.

### Leaderboard, Personal Best & Results System Repair (appended 2026-12-08)
- **Root causes fixed:**
  - **Keirin & Boxing win gating:** Prior `src/server/routes/leaderboard.ts` + `src/shared/leaderboard.ts` penalized non-winning Keirin times by `+1,000,000` (with `pbUpdated: isWin && ...`), ranked Boxing strictly by `wins` first (`wins * 100_000_000`) instead of Personal Best bout performance, and rejected valid Sprint runs above `45000ms` (including slow finished heats like `45.37s`).
  - **Silent client submission failures & premature dedup:** `src/client/services/leaderboardClient.ts` marked `submissionId` as submitted before `fetch` succeeded and silently returned `null` on errors (`400`/`500`/`503`) with zero user feedback.
  - **Identity & difficulty:** Previously keyed Redis by mutable `username` with no difficulty separation (`easy` / `medium` / `hard`).
  - **Navigation & copy bugs:** Hub opened the leaderboard defaulted to `dailyChallenge.sport` (Boxing on `2026-12-08`), top Challenge banner in `ChampionshipLeaderboardPanel.tsx` stayed fixed on Boxing CTA regardless of selected sport, and game screens lacked context-aware `Records` entry points.
- **Changes implemented:**
  - `src/shared/leaderboard.ts` & `src/server/leaderboardService.ts` + `src/server/routes/leaderboard.ts`:
    - Every valid completed performance (any finish rank `1..4` Sprint, `1..6` Keirin, completed Pistol series including missed targets, completed Boxing bout win/loss/draw) is saved with server validation (`finishTimeMs` Sprint `8000..120000`, Keirin `15000..240000`, Pistol `0..maxScore`, Boxing verified bout metrics).
    - Uses immutable Reddit account ID (`context.userId` / `reddit.getCurrentUser().id`) internally in Redis (`olympulse:lb:v2:users`, `olympulse:lb:v2:pb:{accountId}`, `olympulse:lb:v2:z|m:{sport}:{difficulty}:{periodKey}`), syncing username changes cleanly without exposing raw `t2_` IDs to the client; rejects unauthenticated POSTs with `401`.
    - Atomic `watch`/`multi`/`exec` Redis updates preserve permanent Personal Bests and career/attempt history across UTC Daily (`48h` TTL) and Weekly (`10d` TTL) rollovers, separated strictly by canonical difficulty (`easy`, `medium`, `hard`) across all four sports.
    - Sport-specific tie-breakers: Sprint (`time ASC -> reaction ASC -> achievedAt ASC`), Keirin (`time ASC -> rank ASC -> achievedAt ASC`), Pistol (`score DESC -> hits DESC -> accuracy DESC -> completionMs ASC -> achievedAt ASC`), Boxing (`performancePoints DESC -> wins DESC -> cleanHitAccuracy DESC -> achievedAt ASC`), keeping Boxing Championship Wins/Bouts/KOs separate from Personal Best performance points.
  - `src/client/services/leaderboardClient.ts`, `src/client/hooks/useLeaderboardSubmit.ts`, `src/client/components/LeaderboardSaveBadge.tsx`, `src/client/components/ChampionshipLeaderboardPanel.tsx`:
    - Added retry-safe submission tracking (`dedup` cached only after HTTP `200`), `fetchPersonalRecords` (`GET /api/leaderboard/records`), a dedicated **My Personal Records** view across all 4 sports & difficulties, difficulty filter tabs, dynamic per-sport CTAs & empty states, and inline PB / error feedback (`First Personal Best!`, `New Personal Best! prev → new`, `Attempt saved`, or clear error + `Retry Save`).
  - `src/client/game.tsx`, `SprintRaceView.tsx` + `PodiumResultsCard.tsx`, `KeirinRaceView.tsx` + `KeirinSetupCard.tsx` + `KeirinResultsCard.tsx`, `PistolRaceView.tsx` + `PistolIntroCard.tsx` + `PistolResultsCard.tsx`, and `BoxingSceneView.tsx` + `BoxingCharacterSelect.tsx` + `BoxingMatchPanels.tsx`:
    - Added non-intrusive `Records` buttons outside active gameplay/touch HUDs that open the Leaderboard overlay pre-selected to the current sport & difficulty and return cleanly (`← Return to ...`) without resetting 3D scenes or tournament brackets.
- **Verified (this session):**
  - `npm run test:types` exit `0`, `npm run lint` exit `0`, `npm run test:unit` **255/255** across `43` suites (including 20-case leaderboard/PB/difficulty/identity/rollover tests in `src/client/engine/leaderboard.test.ts` with in-memory `RedisStoreAdapter`), `npm run build` exit `0` (`1465ms`).
  - Boxing regression harness `node art-source/boxing/scripts/m7r_regress_check.mjs`: **23/23 PASS**, `no console errors`, `failed requests []`.
  - Branding/UI check `verify_branding_update.mjs` (`ANGLE D3D11`): passed (`errors: []`, `consoleErrors: []`).
  - End-to-end Chrome CDP check `verify_leaderboards_e2e.mjs` (`ANGLE D3D11` against real `leaderboardService.ts` + in-memory Redis): verified per-sport CTAs & empty prompts on all 4 tabs, context-aware return navigation from Keirin/Pistol/Boxing/Sprint, completing 100m Dash behind AI (`48.63s`, 4th place) recording `First Personal Best!`, appearing in Sprint Standings, persisting across full `Page.reload` in `My Records`, and `390x844` mobile layout (`overflowX: false`, `errors: []`, `consoleErrors: []`).
- **Still unverified:** Live Reddit Devvit runtime against hosted Devvit Redis / `context.userId` (`npm run dev` / `deploy` / `launch` not run without permission) and physical mobile device playtest. No commit, push, or deploy performed.

### Official Promotional Video Production Blueprint (appended 2026-12-09)
- **Scope:** Authored a 12-document `03:20` (`200s`, `1920x1080` `30fps`) promotional trailer production package in `OLYMPULSE_VIDEO_BLUEPRINT/` grounded strictly in verified OLYMPULSE features and assets (`public/branding/olympulse-logo-master.png`). Zero game source files or runtime assets modified.
- **Deliverables created (`OLYMPULSE_VIDEO_BLUEPRINT/`):** `MASTER_VIDEO_CONCEPT.md`, `COMPLETE_TIMELINE.md` (23 shots spanning `00:00–03:20`), `VOICEOVER_SCRIPT.md` (17 copy-ready TTS segments), `GEMINI_VIDEO_PROMPTS.md` (10 zero-text/zero-logo scene/transition prompts), `IMAGE_GENERATION_PROMPTS.md` (7 backdrop plates), `VIDEO_THUMBNAIL_PROMPT.md` (`THUMB_01`), `TRANSITIONS_AND_MOTION_GRAPHICS.md` (15 sport-native transitions & phone bezel specs), `AUDIO_AND_SOUND_DESIGN.md` (score, ducking & real-game SFX cues), `GAMEPLAY_CAPTURE_GUIDE.md` (18 PC + 6 Portrait Mobile captures), `CAPCUT_EDITING_GUIDE.md` (`V1–V5` / `A1–A4` assembly & export), `ASSET_CHECKLIST.md`, and `FINAL_QA_CHECKLIST.md`.

### Final Polish & Premium Splash Screen (appended 2026-12-09)
- **Premium Opening Splash Screen (`src/client/splash.tsx`, `src/client/index.css`):**
  - Integrated exact untouched assets `public/branding/olympulse-splash-arena.png` (fullscreen 4-arena background preserving surrounding sports views) and `public/branding/olympulse-logo-master.png` (undistorted `1536x1024` ratio inside the central circular plaza hub), paired with tagline `FOUR SPORTS. ONE CHAMPION.`, pulsing orange-gold pill `TAP TO START` (`requestExpandedMode(e.nativeEvent, 'game')`), and safe `@devvit/web/client` `context.username` access for standalone/Devvit previews.
- **Unified Sound Controls & Varied Crowd Audio Across All 4 Games:**
  - `src/client/services/audioPreferences.ts` + `src/client/components/SoundControlModal.tsx` (`SoundControlButton`, `SoundMixerPanel`, `SoundControlModal`, `UnifiedSoundControl`): cross-event persisted audio preferences (`olympulse.audio.v1`, synced with `olympulse.boxing.volume`) with Master Mute, Master, Music, Effects, and Crowd volume controls wired into Sprint (`SprintRaceView.tsx`), Keirin (`KeirinSetupCard.tsx`, `KeirinHudOverlay.tsx`), Pistol (`PistolIntroCard.tsx`, `PistolHudOverlay.tsx`), and Boxing (`BoxingSceneView.tsx` keeping all existing `data-control="settings"` / `data-volume` / `data-control="effects"` attributes).
  - `src/client/services/crowdAudioSynthesizer.ts` + updated `src/client/engine/sprintAudio.ts`, `src/client/keirin/keirinAudio.ts`, `src/client/pistol/pistolAudio.ts`, `src/client/boxing/boxingAudio.ts`: zero-asset procedural crowd bed with breathing dual-LFO filter modulation plus voice-capped, rate-guarded varied applause clusters, cheer swells, stadium whistles, and spectator reactions routed to dedicated `music`, `sfx`, and `crowd` Web Audio buses (and pitched sample variations in Boxing).
- **Leaderboard Top-3 Podium + Scrollable Top-10 List (`src/server/leaderboardService.ts`, `src/client/components/ChampionshipLeaderboardPanel.tsx`):**
  - Updated `getLeaderboardBoard` ZSET range to `0..9` (`Top 10` actual server rows) and updated `ChampionshipLeaderboardPanel.tsx` so positions 1–3 appear both on the Top-3 Podium and in the vertically scrollable `Top 10 Leaderboard` list (`max-h-[240px] sm:max-h-[268px] overflow-y-auto overflow-x-hidden`) handling `<10` entries cleanly with rank colors, difficulty badge, and PB indicator.
- **25m Pistol Centered Default Aim Cursor (`src/client/pistol/competition.ts`, `src/client/hooks/usePistolEngine.ts`, `src/client/pistol/competition.test.ts`):**
  - Removed stale `aim: previous.aim` inheritance in `createRound` so Round 1, Round 2–6 transitions, and `restartCompetition` always initialize to `{ x: 0, y: 0, targetX: 0, targetY: 0 }` (`50% / 50%` visual reticle) while `returnToCompetitionIntro` preserves aim for existing intro-return contract tests; gated pointer/mouse hover movement in `usePistolEngine.ts` to live reticle windows (`series` or `countdownStep === 1` while unpaused) so hover/clicks during menus/ready countdown never drag aim off center. Added regression test in `competition.test.ts`.
- **Verified (this session):**
  - `npm run test:types` exit `0`, `npm run lint` exit `0`, `npm run test:unit` **256/256** across `43` suites, `npm run build` exit `0` (`1474ms` + rebuild `1677ms` after `splash.tsx` guard).
  - `node art-source/boxing/scripts/m7r_regress_check.mjs`: **23/23 PASS**, `no console errors`, `failed requests []`.
  - Headless Chrome QA (`final_polish_qa.mjs`): verified splash (`desktop 1280x720`, `tablet 768x1024`, `mobile 390x844`, `compact 360x640` — images loaded, logo ratio `1.5`, CTA visible, `noOverflowX: true`), mocked `/api/leaderboard` Top-3 Podium + Top-10 scroll list & `<10` (`4` players) mobile view (`overflowX: false`), unified sound mixer modal persistence (`crowd=0.45` across Sprint -> Keirin -> Pistol), Pistol dead-center `50%/50%` reticle init & first mobile `FIRE` shot executing without touching joystick (`AMMO 4/5`), `0` console errors.
- **Still unverified:** Live Reddit Devvit runtime post (`npm run dev` / `deploy` / `launch`), physical phone playtest, and subjective listening check of crowd variations. No git commit, push, or Reddit deployment performed.

### Premium README Showcase & Selected Gameplay Screenshots (appended 2026-12-09)
- **Visual Media Selection:** Inspected all `25` captures in local `docs/Raw_ss/`, selected the cleanest `10` screenshots covering live Reddit Splash, Event Selection, 100m Dash, Keirin Cycling, 25m Rapid-Fire Pistol, and Boxing Championship, trimmed outer black phone letterboxing and saved optimized JPEGs under `docs/images/gameplay/` without modifying originals. Noted missing desktop 16:9 captures, Leaderboard captures, and Pistol scoreboard captures honestly in session report.
- **README Overhaul (`README.md`):** Replaced the Devvit React Starter boilerplate with a showcase GitHub presentation featuring centered official branding (`public/branding/olympulse-logo-master.png`), approved hero arena artwork (`public/branding/olympulse-splash-arena.png`), tech badges, equal four-sport breakdowns, embedded relative screenshot galleries, controls table, verified daily leaderboard & sound architecture, and setup/test commands (`0` leaked private guides or `Raw_ss/` references).
- **Local Hygiene & Build Checks:** Configured `.git/info/exclude` for local private guides (`HACKATHON_SUBMISSION_GUIDE.md`, `OLYMPULSE_VIDEO_BLUEPRINT/`, `docs/Raw_ss/`). Re-verified `npm run test:types` exit `0`, `npm run lint` exit `0`, `npm run test:unit` **256/256**, and `npm run build` exit `0`.
