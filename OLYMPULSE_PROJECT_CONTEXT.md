# OLYMPULSE — Permanent Project Context & Technical Handoff

**Last updated:** 2026-12-04  
**Repository root:** `C:\OLYMPULSE`  
**Current milestone checkpoint:** **Milestone 3B (Build Verified — Awaiting Live Reddit WebView Playtest)**  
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
  - `olympulse.ts`: Shared pure types for difficulties (`DifficultyId`, `DifficultyConfig`), sprint phases/countdown steps/poses (`RacePhase`, `CountdownStep`, `AthletePose`, `TimingGrade`), identities (`TeamInfo`, `AthleteIdentity`), input events (`RaceInputEvent`), and results (`RacerResult`, `RaceResult`, `LeaderboardEntry`).
  - `api.ts`: Starter template types (`InitResponse`, `IncrementResponse`, `DecrementResponse`).
- **`src/client/`**
  - `splash.tsx` / `splash.html`: Inline Reddit feed card with **Tap to Start** button (`requestExpandedMode`). Currently still displays starter Snoo greeting + button (`<11 KB` JS).
  - `game.tsx` / `game.html`: Expanded View React root mounting `<SprintRaceView />`.
  - `module.d.ts`: Declares `*.png`, `*.jpg`, `*.glb`, `*.glb?url` for TypeScript/Vite.
  - **`src/client/config/`**
    - `athletes.ts`: Defines `CLUB_TEAMS` (`nova`, `volt`, `terra`, `aether`), `HUMAN_PLAYER_IDENTITY`, `CPU_ROSTER`, and `HUMAN_DEFAULT_LANE = 2`.
    - `difficulty.ts` & `difficulty.test.ts`: Defines 3 balanced difficulty presets (`beginner`, `intermediate`, `advanced`).
  - **`src/client/engine/`**
    - `sprintPhysics.ts` & `sprintPhysics.test.ts`: Pure functional deterministic physics engine governing countdown, reaction grading, false-start penalties, stamina drain/recovery, speed tiers, Phase 3 burst gauge, and finish/podium ranking.
    - `cpuDriver.ts` & `cpuDriver.test.ts`: Seeded deterministic AI decision driver managing CPU reaction time, archetypes (`fast-starter`, `steady-pacemaker`, `late-closer`), stamina discipline, recovery coasts, and burst timing.
    - `prng.ts` & `prng.test.ts`: Seeded PRNG (`createSeededRng`, `deriveSubSeed`).
  - **`src/client/hooks/`**
    - `useSprintEngine.ts`: React game loop (`requestAnimationFrame`), Web Audio optional arcade beeps, keyboard (`Space` hold/release, `Enter` start/burst) + pointer capture handlers, and decoupled DOM/3D `renderSnapshotRef` (`60Hz+` simulation vs `~30Hz` React HUD throttled updates).
  - **`src/client/three/`**
    - `StadiumSceneController.ts`: Owns `THREE.WebGLRenderer` (`ACESFilmicToneMapping`, `PCFSoftShadowMap`, DPR cap `1.75` desktop / `1.5` mobile `<640px`), `Scene`, `PerspectiveCamera`, `BroadcastCameraRig`, stadium environment, athlete actor lifecycle, WebGL context-loss handler, and `dispose()`.
    - `buildStadium.ts`: Procedural 100m 4-lane terracotta track (`LANE_WIDTH = 1.6m`, `getLaneCenterX(1..4) = -2.4, -0.8, +0.8, +2.4`, running from `Z = 0` start line toward `Z = -100` finish arch, track mesh `y = 0.005`), stands, floodlights, start/15m/75m/100m markers, and pack-tracking `DirectionalLight` shadow frustum.
    - `cameraRig.ts`: `BroadcastCameraRig` with 4 smooth phases: Starting Blocks (Camera A), Acceleration/Drive tracking rail alongside runners with pack-spread zoom (Camera B), Finish Approach (Camera C), and Finish Celebration past `Z = -100` (Camera D), plus responsive mobile FOV/offset adaptation (`viewportWidth < 640 || aspect < 1.15`).
    - `mixamoAssetLoader.ts`: Singleton cached `GLTFLoader` pipeline loading the 4 realistic athlete GLBs + 1 shared `nova-poc-v3-anims.glb` in parallel, validating skeleton & animation compatibility, and falling back to dynamic-imported X Bot assets only if primary roster loading or validation fails.
    - `rosterModelSpec.ts`: Pure TS helpers (safe for Node `node --test` without `.glb` bundler loaders) for team resolution (`resolveRosterTeamId`), bone verification (`collectSkeletonBoneNames`, `findMissingClipBones`, `validateAthleteCompatibility`), and mesh material role classification (`classifyRosterMaterialRole`).
    - `MixamoAthleteActor.ts`: Instantiates per-lane athletes via `SkeletonUtils.clone`, preserves realistic PBR textures on cloned per-actor `MeshStandardMaterial`s, enforces alpha-cutout depth testing on hair/brows/lashes (`transparent = false, alphaTest = 0.3, depthWrite = true`), runs ONE `THREE.AnimationMixer` per actor, phase-syncs locomotion clips, renders contact shadow disc + lane ring, keeps `-Z` track alignment (`rotation.y = Math.PI`), and cleanly disposes per-actor materials without corrupting cached template assets.
    - `mixamoAnimationMap.ts` & `mixamoAnimationMap.test.ts`: Maps gameplay `AthletePose` / `RaceStatus` / `CountdownStep` / `speedRatio` to animation commands (`REQUIRED_ROSTER_CLIPS` = 8 clips, `REQUIRED_MIXAMO_CLIPS` = 11 clips) and resolves fallback animations cleanly (`resolveAvailableAnimationCommand`).
    - `buildAthleteRig.ts`: Procedural athlete geometry module from early prototyping (retained/referenced by `threeIntegration.test.ts`; live 3D rendering uses `MixamoAthleteActor.ts` + GLBs).
    - `palette.ts` & `webglSupport.ts`: Broadcast stadium color palette & `isWebGLAvailable()` detector.
    - `threeIntegration.test.ts`: Tests athlete lane alignment, biomechanics math, camera tracking, roster lane/bib mapping, material classification, and skeleton validation.
  - **`src/client/components/`**
    - `SprintRaceView.tsx`: Main race shell: header (2D/3D toggle, audio toggle), HUD cards (Phase badge, live timer, distance, Stamina/Pace/Burst meters), lazy `<ThreeSprintViewport />`, `<AthleteSprite />` 2D fallback lanes, `<BurstMeter />`, `<DifficultySelectCard />`, `<PodiumResultsCard />`, and mobile/desktop Sprint + Start/Burst action buttons.
    - `ThreeSprintViewport.tsx`: Mounts `StadiumSceneController`, displays `Loading 3D Athletes...` overlay until assets resolve, triggers `onFallbackTo2D` on error/WebGL loss.
  - **`src/client/assets/models/`**
    - Approved realistic GLBs: `volt_athlete.glb`, `nova_concept_a.glb`, `terra_athlete.glb`, `aether_athlete.glb`, `nova-poc-v3-anims.glb`.
    - Preserved X Bot fallback GLBs: `xbot-character.glb`, `animations.glb`.
- **`src/server/`** *(Currently starter template)*
  - `index.ts`: Hono server entrypoint wiring `/api/*` and `/internal/*`.
  - `routes/api.ts`: Template endpoints `/api/init`, `/api/increment`, `/api/decrement` reading/writing Redis `'count'`. **Planned, NOT yet implemented:** Race result submission, personal best storage, and community Redis leaderboards.
  - `routes/menu.ts`, `forms.ts`, `triggers.ts`: Starter Devvit menu/install hooks.

#### Experimental Art Pipeline (`C:\OLYMPULSE\art-source\`, Gitignored)
- `art-source/mpfb2-poc/`: All Blender 5.3 + MPFB2 generation, uniform texturing, polishing, verification scripts, backups, and renders:
  - Approved master GLBs matching `src/client/assets/models/`: `nova_concept_a.glb`, `volt_athlete.glb`, `terra_athlete.glb`, `aether_athlete.glb`, `nova-poc-v3-anims.glb`.
  - Earlier backups preserved safely inside `art-source/mpfb2-poc/backups/pre-polish/` and `art-source/mpfb2-poc/backups/pre-correction/`.
  - Key Blender/Node scripts in `art-source/mpfb2-poc/scripts/`: `build_nova_poc.py`, `build_nova_v2.py`, `build_nova_v3.py`, `finalise_nova_concept_a.py`, `roster_pipeline.py`, `polish_roster_glbs.py`, `fix_final_roster_issues.py`, `verify_roster_athlete.mjs`.
  - CC0 MakeHuman asset ZIPs in `art-source/mpfb2-poc/asset-packs/`: `makehuman_system_assets_cc0.zip`, `shirts01_cc0.zip`, `pants01_cc0.zip`.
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
| Lane | Team (`code`) | Athlete (`controller`) | Bib | Colors | Production GLB (`bytes`) | Tris / Height |
| --- | --- | --- | --- | --- | --- | --- |
| **1** (`X = -2.4m`) | VOLT Velocity (`VOLT`) | Kira Vance (`cpu-volt`, Fast Starter) | `01` | Cyan `#06b6d4` / Graphite / Silver | `volt_athlete.glb` (`2,703,220`) | `46,876` / `1.753 m` |
| **2** (`X = -0.8m`) | NOVA Athletics (`NOVA`) | Player / You (`player-1`, Human) | `02` | Vivid Orange `#f97316` / Graphite / Gold | `nova_concept_a.glb` (`2,505,472`) | `42,550` / `1.831 m` |
| **3** (`X = +0.8m`) | TERRA Track Club (`TERRA`) | Mateo Solis (`cpu-terra`, Steady Pacemaker) | `03` | Emerald `#10b981` / Graphite / Gold | `terra_athlete.glb` (`2,573,408`) | `45,278` / `1.878 m` |
| **4** (`X = +2.4m`) | AETHER Striders (`AETHER`) | Sora Takahashi (`cpu-aether`, Late Closer) | `04` | Violet `#a855f7` / Graphite / Silver | `aether_athlete.glb` (`2,389,420`) | `43,944` / `1.694 m` |

### Skeletons, Animations & Fallback Assets
- **Primary Shared Animation Library:** `src/client/assets/models/nova-poc-v3-anims.glb` (`958,848` B) — loaded **once** via `mixamoAssetLoader.ts` and shared by all 4 actors (`156` tracks per clip).
  - Contains `8` Mixamo-compatible animations retargeted for MPFB2 `52`-bone skeletons (`mixamorigHips`, etc.): `standing_idle` (`6.03s`), `breathing_idle` (`9.97s`), `crouched_to_sprinting` (`0.53s`), `slow_run` (`0.77s`), `standard_run` (`0.77s`), `fast_run` (`0.57s`), `sprint` (`0.57s`), `victory` (`8.57s`).
  - Compatibility confirmed (`0` missing bones across all 4 athletes).
- **Clip Fallback Mapping (`resolveAvailableAnimationCommand`):** Because `nova-poc-v3-anims.glb` holds those 8 core clips (instead of all 15 X Bot clips), secondary states map cleanly without incompatible skeleton retargeting:
  - `'falling'` (false-start stumble) -> `'slow_run'` (`timeScale = 1.35`, `stumbleTilt = true` forward lean `-0.26 rad`)
  - `'jogging'` (cooldown/recover) -> `'slow_run'` (`0.85x` speed, phase-synced)
  - `'happy_idle'` (post-victory >8.6s) -> `'standing_idle'`
- **X Bot Fallback (`xbot-character.glb` `1,794,604` B, `65` bones + `animations.glb` `2,076,888` B, `15` clips):** Dynamically `import()`ed **only** if primary roster loading or skeleton validation throws. Normal 3D runs download only `11,130,368` bytes (`10.61 MiB`) of GLBs instead of loading X Bot alongside the realistic roster. If WebGL is unavailable or fails (`webglcontextlost`), `SprintRaceView` gracefully drops to the 2D `<AthleteSprite />` track.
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
4. **Milestone 3B — Production Roster Integration & Verification Build (Current Checkpoint):**
   - Staged approved GLBs + shared animation library into `src/client/assets/models/` while preserving `m2-backup/` and dynamic X Bot fallback + 2D WebGL fallback.
   - Updated `athletes.ts`, `mixamoAssetLoader.ts`, `rosterModelSpec.ts`, `mixamoAnimationMap.ts`, `MixamoAthleteActor.ts`, and unit tests.
   - **Verified locally (Node + Three.js + Vite):** All checks pass (`tsc`, `eslint`, `26/26` unit tests, `vite build`, `dist/client` GLB compatibility & multi-actor phase simulation).
   - **Limitation:** Live browser / Reddit WebView visual & performance verification of the integrated Milestone 3B athletes has **not** been executed yet.

---

## 6. Current Verified Status

### Playtest & Environment URLs
- **Reddit playtest URL:** `https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`
- **Devvit scripts (`package.json`):** `npm run dev` (`devvit playtest`), `npm run build` (`vite build`), `npm run test:types` (`tsc --build`), `npm run lint` (`eslint "src/**/*.{ts,tsx}"`), `npm run test:unit` (`node --experimental-strip-types --test "src/**/*.test.ts"`). *(Do NOT run `npm run deploy` / `npm run launch` without explicit user permission.)*

### Latest Verified Command Results (All Passed After Final Edit)
- `npm run test:types` (`tsc --build`): **Passed** (`0` errors).
- `npm run lint` (`eslint "src/**/*.{ts,tsx}"`): **Passed** (`0` errors).
- `npm run test:unit`: **Passed** (`26/26` tests across `6` suites; `0` failures, `0` skipped).
- `npm run build` (`vite build`): **Passed** (`943ms`).
  - Emitted key outputs in `dist/`:
    - `dist/server/index.cjs`: `1,522,695` B
    - `dist/client/splash.html`: `531` B, `dist/client/default.js`: `10,783` B (`~10.5 KB`)
    - `dist/client/game.html`: `528` B, `dist/client/game.js`: `53,742` B (`~52.5 KB`)
    - `dist/client/ThreeSprintViewport.js`: `660,075` B (lazy-loaded chunk)
    - `dist/client/*.glb`: 5 roster GLBs (`11,130,368` B total / `10.61 MiB`) + 2 dynamic X Bot fallback GLBs (`3,871,492` B, not fetched unless primary roster fails).
- **Verified GLB Header / Draw Call Audit (`dist/client/*.glb`):**
  - `10` primitives (`10` materials, `8` meshes, `11` embedded images, `52` bones) per realistic athlete (`40` athlete draw calls total + `8` ring/shadow meshes).
  - Total compressed embedded image bytes across all 4 athletes: `~3.56 MB` (`44` textures total).

### Git Repository & Milestone 3B Checkpoint
- **Remote `origin`:** `https://github.com/Leastcare/OLYMPULSE.git` (`main` branch).
- **Commit history:** `c385981 Initial OLYMPULSE Devvit project setup` -> Milestone 3B checkpoint commit (includes `AGENTS.md`, `OLYMPULSE_PROJECT_CONTEXT.md`, full Stage 1–3 gameplay engine, Devvit Web setup, Three.js broadcast stadium, 4 realistic roster GLBs + shared animation library, and preserved dynamic X Bot fallback GLBs).
- **Excluded via `.gitignore`:** `node_modules`, `dist`, `.env`, `.DS_Store`, `art-source/` (local Blender/MPFB2 work files, renders, and backups remain preserved locally in `C:\OLYMPULSE\art-source\`).

### What Requires Live Verification Next
1. Real browser / Reddit WebView rendering on desktop & mobile (`r/olympulse_dev` playtest).
2. Visual verification of WebGL lighting (`ACESFilmicToneMapping`), hair cutout `alphaTest = 0.3` look, contact shadows, false-start stumble lean, burst emissive subtlety, and TERRA neckline cleanliness in motion.
3. Initial 3D load latency (`10.61 MiB` GLB payload / `44` decoded textures) and 60fps framerate on mid/low-tier mobile Reddit WebViews.
4. End-to-end 2D WebGL fallback and X Bot fallback verification in browser DevTools (blocking GLBs or simulating context loss).

---

## 7. Future Sports Roadmap *(Planned — Do NOT Start Before User Approval)*

1. **Event 1 — 100m Dash** *(Implemented — Milestone 3B verification pending)*: Track sprint flagship reusing the 4-athlete MPFB2 roster, stadium straightaway, and core locomotion/reaction loop.
2. **Event 2 — Keirin Cycling** *(Planned)*:
   - **Asset reuse:** Can reuse all 4 MPFB2 character rigs/heads/uniform palettes + stadium broadcast framework, swapping footwear/lower posture onto track bikes with cycling helmets/jerseys and pacer Derny bike.
   - **Technical needs:** Velodrome banked curve geometry, bicycle mesh + wheel rotation rigs, drafting/slipstream + cadence/gearing physics engine, and seated/standing pedal animation clips retargeted onto the 52-bone `mixamorig` rig.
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
- **BRAND SLOT & IP Rule:** Chest patches must retain the clean **BRAND SLOT** placeholder unless replaced with explicitly licensed original artwork. **Never use official Reddit trademarks, Snoo likenesses, or copyrighted logos** without written permission (note: starter `splash.tsx` still has the template Snoo image/greeting from initial scaffolding and should eventually be replaced with original OLYMPULSE pre-game branding when planned).
- **Responsive Design:** Must operate cleanly on both desktop widescreen (`> 640px`) and portrait mobile Reddit WebViews (`< 640px`, large thumb-friendly `touch-none` controls, mobile FOV adjustments in `cameraRig.ts`, capped DPR).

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
2. **Inspect `git status` and actual files** before assuming their state (all Sprint 1–3B code is currently uncommitted over `c385981` — consider creating a clean git commit checkpoint with the user's approval once live playtest passes!).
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

1. **Maintain Milestone 3B (`main`) as a verified Git checkpoint:** All Stage 1–3B code, configuration, approved production GLBs, `AGENTS.md`, and `OLYMPULSE_PROJECT_CONTEXT.md` are checkpointed cleanly on `main` (`origin`: `https://github.com/Leastcare/OLYMPULSE.git`). Keep experimental renders/scripts inside gitignored `art-source/`.
2. **Run a live Reddit Devvit Web playtest (`npm run login` -> `npm run dev` -> `https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`):**
   - Manually click **Tap to Start** and inspect all 4 athletes in `r/olympulse_dev` across desktop and mobile WebView widths:
     - Lane alignment (`VOLT 01` L1, `NOVA 02` L2, `TERRA 03` L3, `AETHER 04` L4).
     - Grounding, contact shadows, hair cutout shading, uniform crispness, and start/sprint/burst/stumble/victory animations.
     - Browser console errors, initial 3D load timing (`10.61 MiB` GLB payload / `44` textures), and steady framerate.
3. **Optimize ONLY if live playtest reveals a concrete bottleneck** (e.g., if mobile WebView stutters on initial texture decode or shader compilation, selectively downscale secondary normal/ORM maps in GLBs — do not prematurely degrade visuals without measurement).
4. **Update Splash Card & Backend Persistence (after 3D live sign-off):** Replace template Snoo splash screen (`src/client/splash.tsx`) with original OLYMPULSE splash UI, and plan Redis leaderboard/personal-best `/api/*` endpoints when approved.
5. **Plan Event 2 (Keirin Cycling / next sport) ONLY after 100m Dash Milestone 3B passes live Reddit verification.**
