# OLYMPULSE Master Roadmap

**Version:** 1.0  
**Last Updated:** 2026-12-05  
**Status:** Foundation established; Phases A–B active; Phases C–G pending user approval  
**Repository:** `https://github.com/Leastcare/OLYMPULSE.git`  
**Playtest:** `https://www.reddit.com/r/olympulse_dev/?playtest=olympulse`

---

## Table of Contents

1. [Executive Project Vision](#1-executive-project-vision)
2. [Product Goals & Design Philosophy](#2-product-goals--design-philosophy)
3. [Official Sports Lineup](#3-official-sports-lineup)
4. [Current Implementation Status](#4-current-implementation-status)
5. [Technical Architecture](#5-technical-architecture)
6. [Development Phases & Roadmap](#6-development-phases--roadmap)
7. [Mandatory Multiplayer Milestone](#7-mandatory-multiplayer-milestone)
8. [Shared Platform Systems](#8-shared-platform-systems)
9. [Feature Proposals & Enhancements](#9-feature-proposals--enhancements)
10. [Development Dependencies & Risks](#10-development-dependencies--risks)
11. [Testing & Release Strategy](#11-testing--release-strategy)
12. [Pending Decisions](#12-pending-decisions)
13. [Long-Term Vision](#13-long-term-vision)

---

## 1. Executive Project Vision

**OLYMPULSE** is an original arcade-sports web game built exclusively for **Reddit Devvit Web**. It delivers polished competitive multi-sport gameplay with broadcast-quality 3D presentation, deterministic physics, selectable athlete personalities, tactical AI opponents, and authentic sports mechanics.

### Core Values
- **100% Original IP:** Custom athlete models, fictional teams, bespoke physics and animation systems.
- **Commercial Broadcast Aesthetic:** Inspired by *London 2012: The Official Video Game* without replicating or extracting third-party assets.
- **Responsive Design:** Works seamlessly on desktop, mobile portrait, and mobile landscape Reddit WebViews.
- **Zero-Budget Discipline:** Free tools (Blender, MPFB2, Node, Three.js, Vite, Tailwind), CC0 assets, and open-source libraries only.
- **Deterministic & Fair:** Seeded AI, balanced difficulty curves, verifiable results, and eventual anti-cheat infrastructure for multiplayer.

### Success Criteria
- ✅ Playable, polished single-player experience across four distinct sports
- ✅ Responsive mobile and desktop controls with low latency
- ✅ Smooth 60fps gameplay on mid-tier Reddit WebView environments
- ✅ AI opponents that provide varying challenge across difficulty tiers
- ✅ Multiplayer-ready architecture enabling real-time player-versus-player competition
- ✅ Sustainable development pipeline for asset creation and sport additions

---

## 2. Product Goals & Design Philosophy

### Gameplay Philosophy
- **Tactical Depth Over Twitch Reflexes:** Timing, rhythm, and decision-making matter more than pure reaction speed.
- **Approachable Difficulty Spectrum:** Casual players enjoy "Just Here for the Medal" difficulty; competitive players tackle "Who Hurt You?" (Hard).
- **Authentic Sports Mechanics:** Each sport follows real rules, physics, and scoring (100m sprint reaction timing, Keirin velodrome banking, pistol precision, boxing rounds).
- **Replayability Through Variation:** Player athlete choice, opponent selection, difficulty tier, and randomised-but-fair AI create different race outcomes.

### Visual & Audio Design
- **Broadcast Presentation:** Stadium/venue camera work, athlete bios, team identity, podium breakdowns.
- **Minimal UI Clutter:** Timing data, stamina/effort indicators, and controls integrate into the environment rather than layering over it.
- **Responsive Audio:** Sound design reinforces player actions (countdown beeps, finish-line bells, impact feedback).

### Mobile-First, Desktop-Supported
- Primary input device: Touch (swipe, tap, hold) on phones and tablets.
- Secondary input device: Keyboard + mouse on desktop Reddit.
- Never compromise mobile responsiveness for desktop features; both must work smoothly.

---

## 3. Official Sports Lineup

### Authoritative Four-Event Lineup

| Event | Type | Status | Notes |
|-------|------|--------|-------|
| **Event 1: 100m Dash** | Track & Field (Sprint) | ✅ Implemented | 4-lane competitive sprint; 100m straightaway stadium; reaction timing + stamina + burst mechanics; 3 difficulty tiers; 4 selectable athletes |
| **Event 2: Keirin Cycling** | Track Cycling (6-rider) | ✅ Implemented | 3-lap velodrome race; Derny pacer; drafting + collision physics; 8-stage broadcast camera; 6 selectable riders; 3 difficulty tiers |
| **Event 3: 25m Rapid-Fire Pistol** | Precision Shooting | ⏳ Phase 1 + Batch A done (B–F pending) | Olympic-style precision shooting; timing + accuracy + rhythm; standing position; rapid target acquisition; 3 difficulty tiers |
| **Event 4: Boxing** | Combat Sport | 📋 Planned | Head-to-head match; stance + punch combos + blocking; round structure; real-time opponent AI; 3 difficulty tiers |

**Rule:** Events 3 and 4 must NOT be implemented without explicit user approval.

### Deferred Sports (NOT in Official Lineup)
The following sports have been evaluated and are **NOT** part of the current four-event plan:
- **Weightlifting:** Would duplicate upper-body animations; limited asset reuse.
- **Swimming:** High art cost (custom swimwear, water shaders, underwater animations); low asset reuse.
- **Long Jump:** Deferred in favour of Boxing and Rapid-Fire Pistol for better gameplay variety and animation library leverage.

---

## 4. Current Implementation Status

### Phase A Status: Foundation Complete ✅

#### 4.1 Project Infrastructure
- ✅ **Build System:** Vite `8.3.7` with React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `4.3.5`
- ✅ **Backend:** Hono `4.13.17` serverless framework; Redis starter template (`src/server/routes/api.ts`)
- ✅ **Platform:** Devvit Web `0.15.6` (NOT legacy Blocks API)
- ✅ **Deployment:** Devvit CLI authenticated (`u/Background_Whole5928`); ready for playtest/upload commands
- ✅ **Version Control:** Git repository at `https://github.com/Leastcare/OLYMPULSE.git`; latest commit `2cd53ed` (Keirin finalized)

#### 4.2 Event Hub & Multi-Sport Foundation
- ✅ **Event ID System:** `EventId = 'sprint-100m' | 'keirin'` defined in `src/shared/olympulse.ts`
- ✅ **Event Selection Hub:** `src/client/game.tsx` lazy-loads 100m Dash or Keirin cleanly
- ✅ **Shared Types:** Difficulty configs, athlete identities, race results, timing grades defined
- ✅ **React Integration:** Vite bundle splitting, lazy code loading, persistent WebGL across orientation changes

#### 4.3 100m Dash (Event 1) — Implementation Complete
- ✅ **Gameplay Mechanics:** 4-phase race (countdown → start reaction → drive → final burst); 3 difficulty tiers (Easy/Intermediate/Hard)
- ✅ **Physics Engine:** Pure functional deterministic `sprintPhysics.ts` with stamina drain/recovery, false-start penalties, burst timing grades
- ✅ **AI System:** Seeded `cpuDriver.ts` for 3 CPU opponents; mistake rates per difficulty
- ✅ **3D Rendering:** `StadiumSceneController.ts` with procedural 100m track, 4-lane layout, broadcast camera, breakable finish ribbon
- ✅ **Athletes:** 4 realistic MPFB2 GLBs (`volt_athlete.glb`, `nova_concept_a.glb`, `terra_athlete.glb`, `aether_athlete.glb`)
- ✅ **Animations:** 16-clip shared library (`nova-poc-v3-anims.glb`) retargeted for all athletes; post-race podium animations
- ✅ **Controls:** Desktop (Space/Enter keyboard), Mobile (dual touch pads for Sprint/Burst + START)
- ✅ **UI/HUD:** Athlete selection card, difficulty selector, broadcast timing display, podium results, mobile overlay bars
- ✅ **Testing:** 34 unit tests covering physics, AI, difficulty, animations, camera; all pass
- ⏳ **Verification Status:** Desktop Reddit playtest approved by user; mobile WebView verification pending

#### 4.4 Keirin Cycling (Event 2) — Implementation Complete (Phases 1–10)
- ✅ **Gameplay Mechanics:** 3-lap (`750m`) closed-loop velodrome race; 6 selectable riders; Derny pacer entrance/exit; cadence-based input (taps/hold/rapid-tap)
- ✅ **Physics Engine:** `physics.ts` with parametric 250m banked track, behind-rider drafting, collision detection (rear-wheel, side-rub, apron-edge), stamina depletion
- ✅ **AI System:** 6-state tactical AI (`aiDriver.ts`) — following Derny, pack positioning, sprint prep, attacking, final sprint, finished
- ✅ **3D Rendering:** `KeirinSceneController.ts` with procedural banked velodrome, cyclists/bikes via GLB models, Derny pacer, continuous position interpolation
- ✅ **Athletes/Vehicles:** 6 cyclist GLBs (4 existing MPFB2 athletes + 2 new Keirin-specific: `apex_athlete.glb`, `solar_athlete.glb`); bike/Derny/helmet GLBs
- ✅ **Camera System:** 8-stage London 2012 broadcast camera (`keirinCameraRig.ts`) — intro, paced pack, main chase, final sprint, finish line, winner celebration with infield orbit
- ✅ **Animations:** 16-clip Mixamo library shared with 100m Dash; masked upper-body clips over bike-locked leg IK
- ✅ **Controls:** Desktop (Space/A/D/Left/Right), Mobile (left-edge steer slider + right single Ride pad; tap = accelerate, hold = cruise/recovery, rapid-tap = sprint)
- ✅ **UI/HUD:** Setup card, rider selection, difficulty, broadcast bug (LAP/KM/H/SLIPSTREAM), Pause modal, results card
- ✅ **Testing:** 9 Keirin + 34 regression = 43 unit tests all passing
- ⏳ **Verification Status:** Desktop Reddit playtest approved by user; mobile WebView verification pending

#### 4.5 Shared Athlete & Asset Systems
- ✅ **Roster:** 4 primary athletes (VOLT, NOVA, TERRA, AETHER) + 2 Keirin-exclusive riders (APEX, SOLAR)
- ✅ **Animation Pipeline:** Blender 5.3 + MPFB2 + custom Python retargeting scripts; 16 Mixamo-compatible clips
- ✅ **Asset Storage:** `src/client/assets/models/` with production GLBs; fallback X Bot models preserved; 2D sprite fallback
- ✅ **Material & Rendering:** Per-athlete team colors, skin PBR, cutout hair/brows/lashes, translucent helmets/visors
- ✅ **Performance:** DPR capped (desktop `1.75`, mobile `1.5`); WebGL context-loss fallback to 2D

#### 4.6 Development Tooling
- ✅ **TypeScript:** `tsc --build` strict mode; zero type casts (`as` forbidden)
- ✅ **Linting:** ESLint `10.14.0` with `typescript-eslint`; `npm run lint` clean
- ✅ **Testing:** Node `--test` runner; 43 unit tests passing; no test framework dependencies
- ✅ **Build:** Vite production build (`npm run build`); chunk-size warnings non-blocking
- ✅ **Code Style:** Tailwind CSS, named exports, `type` over `interface`

### Phase B Status: Existing Games Verification — In Progress ⏳

#### 4.7 Desktop Reddit Playtest
- ✅ **Status:** 100m Dash and Keirin Cycling both playable on desktop Reddit
- ✅ **User Feedback:** Desktop playtest approved for both sports
- ⏳ **Remaining:** Detailed performance profiling on actual Reddit desktop iframe

#### 4.8 Mobile WebView Testing — Pending Manual Verification
- ✅ **Code Verification:** Touch controls, portrait/landscape layout detection, orientation persistence unit tests all passing
- ✅ **Fallback Logic:** WebGL loss handlers + 2D rendering path implemented and tested
- ⏳ **Device Verification:** Actual mobile device Reddit WebView testing NOT YET COMPLETED
  - Specific gaps: Real-world touch responsiveness, GLB load latency (`11.44 MiB`), mid-tier phone framerate, gesture feel

#### 4.9 Responsive Design
- ✅ **Layout System:** `responsiveLayout.ts` classifying viewport as `mobile-portrait`, `mobile-landscape`, or `desktop`
- ✅ **State Preservation:** 100m Dash and Keirin maintain race state across orientation changes
- ✅ **HUD Adaptation:** 100m Dash desktop horizontal HUD vs. mobile vertical overlay bars; Keirin dual thumb controls adapt to portrait/landscape
- ⏳ **Full-Device Testing:** Needs real mobile Reddit WebView verification

#### 4.10 Audio & Feedback
- ✅ **Implementation:** Web Audio API optional beeps (countdown), bells (Keirin), finish tones
- ⏳ **Verification:** Audio play through Reddit iframe sandbox needs device testing

### Verification Summary

| Category | Implementation | Local Testing | Desktop Playtest | Mobile Device |
|----------|-----------------|---------------|--------------------|---------------|
| 100m Dash physics | ✅ | ✅ (34 tests) | ✅ Approved | ⏳ Pending |
| Keirin physics | ✅ | ✅ (9 tests) | ✅ Approved | ⏳ Pending |
| 3D rendering | ✅ | ✅ (Vite build) | ✅ | ⏳ Pending |
| Mobile controls | ✅ | ✅ (unit tests) | N/A | ⏳ Pending |
| Responsive layout | ✅ | ✅ (unit tests) | ✅ | ⏳ Pending |
| Audio feedback | ✅ | ✅ (manual) | ✅ | ⏳ Pending |
| GLB asset load | ✅ | ✅ (11.44 MiB) | ⏳ Spot-check | ⏳ Full profile |
| Performance (60fps) | ✅ | ✅ (desktop) | ✅ | ⏳ Pending |

---

## 5. Technical Architecture

### 5.1 Frontend Stack

#### React + Vite + TypeScript
- **Build Tool:** Vite `8.3.7` with React plugin; fast HMR; production minification
- **State Management:** React hooks (`useSprintEngine.ts`, `useKeirinEngine.ts`) managing game loop, input, physics updates
- **Code Splitting:** Lazy-loaded sport views; splash.html (`~10.5 KB`) ultra-lightweight; game.html loads full 100m/Keirin on demand
- **Tailwind CSS:** Responsive utility-first styling; broadcast design tokens (`--op-bg`, `--op-surface`, `--op-accent`, `--op-gold`)

#### Devvit Web Integration
- **Client API:** `navigateTo` for navigation; `showToast`/`showForm` for alerts
- **Sandbox Constraints:** No inline `<script>` tags; no geolocation/camera/microphone; no `window.location` direct navigation
- **iFrame Rendering:** Inline post card (splash) + expanded view (game) entry points in `devvit.json`

#### Three.js 3D Rendering
- **Lazy Loading:** Three.js bundled only in `game.html`, not `splash.html`
- **Asset Loading:** GLTFLoader for `.glb` files; SkeletonUtils for animation retargeting
- **Fallback Path:** WebGL context loss → 2D canvas fallback; missing GLBs → procedural geometry fallback
- **Performance:** Capped DPR (desktop `1.75`, mobile `1.5`); efficient material cloning; texture atlasing

### 5.2 Backend Stack

#### Hono Serverless Framework
- **Routing:** `/api/*` for public endpoints; `/internal/*` for Devvit menu/triggers
- **Redis Integration:** Key-value store via `@devvit/web/server` context
- **Authentication:** Reddit user context automatically injected by Devvit runtime

#### Current Backend (Template Stage)
- `/api/init`, `/api/increment`, `/api/decrement`: Starter template endpoints
- **Planned Additions:** Race result submission, personal best tracking, community leaderboards, multiplayer session management (Phase F)

### 5.3 Shared Types & Constants

#### `src/shared/olympulse.ts`
- **EventId:** `'sprint-100m' | 'keirin'` (expandable to `'pistol-25m' | 'boxing'`)
- **DifficultyId:** `'beginner' | 'intermediate' | 'advanced'`
- **Athlete Selection:** `AthleteId` (VOLT, NOVA, TERRA, AETHER, APEX, SOLAR); `AthleteIdentity`, `AthleteAttributes`, `AthletePhysicsModifiers`
- **Race Results:** `RaceResult`, `RacerResult`, `LeaderboardEntry`, `TimingGrade`
- **Input Events:** `RaceInputEvent` with phase-specific action types

### 5.4 Physics & AI Architecture

#### Deterministic Simulation
- **Seeded PRNG:** `prng.ts` with `createSeededRng` and `deriveSubSeed` for reproducible AI behaviour
- **Pure Functions:** Physics engines (`sprintPhysics.ts`, `physics.ts`) accept state input and return new state (no side effects)
- **Immutable Snapshots:** Each frame produces a frozen `HudSnapshot` for UI rendering

#### Sport-Specific Physics
- **100m Dash:** Linear track; speed/acceleration/stamina curves; reaction timing grades; false-start detection; burst mechanics
- **Keirin:** Closed parametric track (250m velodrome); behind-rider drafting; banking elevation exchange; collision severity scaling

#### AI Decision Systems
- **100m Dash:** `cpuDriver.ts` with configurable pace ranges and mistake rates per difficulty
- **Keirin:** `aiDriver.ts` with 6 tactical states (following Derny → pack positioning → sprint prep → attacking → final sprint → finished); echelon formation; inner-line defense

### 5.5 Animation Pipeline

#### Mixamo Retargeting Workflow
1. **Source:** Mixamo FBX motion capture clips (freely available)
2. **Processing:** Blender 5.3 script (`build_shared_anims_v4.py`) retargets to `52`-bone MPFB2 skeleton
3. **Validation:** `validateAthleteCompatibility` checks all 4 (and later 6) athletes have all required bones
4. **Storage:** `nova-poc-v3-anims.glb` (`1.8 MiB`) contains 16 clips usable by all athletes
5. **Fallback:** X Bot legacy animations (`animations.glb`) + procedural geometry if GLB fails

#### Current Animation Library
- **8 Original Clips:** standing_idle, breathing_idle, crouch_to_sprinting, slow_run, standard_run, fast_run, sprint, victory
- **8 Retargeted Clips:** walking, jogging, happy_idle, falling, sad_idle, sad_idle_kick, defeated, salsa_dancing (trimmed)
- **Post-Race Logic:** Dynamic state machine mapping race outcome (1st/2nd/3rd/4th) to celebration/defeat animations

### 5.6 Event Registration & Routing

#### Adding a New Sport (Events 3 & 4 Template)
1. Add `EventId` variant in `src/shared/olympulse.ts`
2. Create sport-specific files: `src/client/[sport]/` with types, physics, AI, assets, camera, HUD
3. Add React hook: `src/client/hooks/use[Sport]Engine.ts` managing game loop
4. Add React component: `src/client/components/[Sport]RaceView.tsx` handling UI/overlay
5. Add game.tsx case clause lazy-loading the sport component
6. Add backend routes in `src/server/routes/` if needed (leaderboards, matchmaking, etc.)
7. Register any new menu items in `devvit.json`

#### Asset Registration
- GLBs placed in `src/client/assets/models/`
- TypeScript `module.d.ts` declares `*.glb` import support
- Vite `vite.config.ts` includes `assetsInclude: ['**/*.glb']`

### 5.7 State Management Architecture

#### Single-Sport State Pattern
Each sport (`useSprintEngine.ts`, `useKeirinEngine.ts`) maintains:
- **Physics State:** Immutable; updated by pure physics functions
- **Input History:** Array of timestamped `RaceInputEvent` entries
- **Render Snapshots:** `HudSnapshot` frozen for each frame (passed to UI)
- **WebGL Render Ref:** `renderSnapshotRef` decoupling game loop from DOM reconciliation

#### Multi-Sport Event Hub
- `game.tsx` state machine: `idle` → athlete/difficulty selection → `running` → `results` → `idle`
- Sport selection persists across races; athlete selection retained until changed

### 5.8 Build & Deployment Workflow

#### Development (`npm run dev`)
- Devvit CLI playtest server; live WebView sandbox
- Cannot directly edit HTML/CSS; must rebuild Vite after changes

#### Production Build (`npm run build`)
```
vite build
├─ src/client/splash.tsx → dist/client/splash.html (~10.5 KB)
├─ src/client/game.tsx → dist/client/game.html (~500 KB shared assets)
└─ src/server/index.ts → dist/server/index.cjs (Hono app)
```

#### Deployment (`npm run deploy`, `npm run launch`)
- `deploy`: `tsc --build && eslint && devvit upload` → updates playtest
- `launch`: `npm run deploy && devvit publish` → publishes to subreddit
- **Rule:** Never deploy without user explicit approval

---

## 6. Development Phases & Roadmap

### Phase A: Foundation & Multi-Sport Infrastructure ✅ COMPLETE

**Objectives:**
- ✅ Establish Devvit Web build pipeline and development tools
- ✅ Create shared type system for multi-sport event framework
- ✅ Build 100m Dash as first sport with complete gameplay loop
- ✅ Build Keirin Cycling as second sport with advanced physics
- ✅ Establish asset and animation pipeline with Blender/MPFB2
- ✅ Implement responsive layout and mobile controls framework
- ✅ Verify local TypeScript, linting, and unit test infrastructure

**Entry Criteria:**
- Initial Devvit project scaffolding

**Exit Criteria:**
- ✅ 100m Dash playable with all 3 difficulties, 4 selectable athletes, 3D rendering, desktop & mobile controls
- ✅ Keirin Cycling playable with 6 riders, cadence-based controls, tactical AI, 8-stage broadcast camera
- ✅ Both sports integrated into event hub with clean lazy-loading
- ✅ 43 unit tests passing; TypeScript strict mode clean; ESLint clean
- ✅ Local Vite build produces optimized bundles

**Deliverables:**
- ✅ `src/client/engine/sprintPhysics.ts` + `cpuDriver.ts` with deterministic replay
- ✅ `src/client/keirin/physics.ts` + `aiDriver.ts` with 6-rider dynamics
- ✅ `src/client/three/StadiumSceneController.ts` + `KeirinSceneController.ts` with 3D rendering
- ✅ 4 MPFB2 athlete GLBs + 16-clip animation library + 2 Keirin-exclusive riders
- ✅ Responsive layout detection and control routing framework
- ✅ Full test suite with physics, AI, animation, camera, layout tests

**Testing Requirements:**
- ✅ Local Node unit tests (43 passing)
- ✅ Local Vite build validation
- ✅ Desktop Reddit playtest approval from user
- ⏳ Mobile WebView device testing (pending)

**Timeline:** Completed (Milestones 1–4, Phases 1–10 Keirin)

---

### Phase B: Existing Games Verification & Polish ⏳ IN PROGRESS

**Objectives:**
- Complete mobile WebView verification for 100m Dash and Keirin Cycling
- Profile and optimise performance on mid-tier mobile Reddit WebViews
- Validate responsive layout and control responsiveness under real conditions
- Fix any bugs or visual inconsistencies discovered
- Verify audio playback inside Reddit iframe sandbox
- Test orientation changes mid-race (state preservation, WebGL persistence)

**Entry Criteria:**
- Phase A complete with desktop playtest approval

**Exit Criteria:**
- Mobile WebView playtest pass (portrait, landscape, orientation switching)
- 60fps sustained on target devices (mid-tier Android, mid-tier iOS)
- Asset load latency measured and acceptable (GLB `11.44 MiB` threshold)
- Zero critical bugs; regression suite passes
- Audio feedback verified in mobile Reddit WebView

**Deliverables:**
- Performance profiling report (frame time, GLB load time, memory)
- Mobile device testing checklist (portrait, landscape, orientation change, touch latency)
- Bug fixes and polish patches as needed
- Optional: Screenshot/video evidence of mobile verification

**Testing Requirements:**
- Real mobile device Reddit WebView testing (not emulated)
- Touch gesture validation (swipe, tap, hold, rapid-tap)
- Orientation change without race state loss
- WebGL fallback trigger and 2D rendering
- Audio output verification

**Timeline:** 2–4 weeks (1–2 day per sport per device tier)

**Decision Points:**
- Approve mobile verification or request changes
- Performance acceptable, or optimisation needed?

---

### Phase C: 25m Rapid-Fire Pistol (Event 3) ⏳ IN PROGRESS (Phase 1 done; London 2012 recreation Batch A done, B–F pending)

**Status 2026-12-05 (implemented vs planned):**
- ✅ Phase 1 playable foundation (single series), hub integration.
- ✅ **Batch A:** six-round competition (8/6/6/4/4/4 s, 5 targets/round, 30 shots), cumulative provisional scoring, between-round scoreboard, final results after Round 6, pause/resume/restart. 100/100 unit tests, types/lint/build clean, desktop headless smoke 11/11. Mobile and real-device checks pending.
- 📋 (Original batch list, status corrected 2026-12-06.) Batch B Round-6 decimal scoring: **NOT started and deferred** (the user locked the 0–10 ring scoring). C AI competitors + leaderboard: **done** (Phase 4/4.5). D production assets: **done for the shooter kit, pistol and targets; arena/crowd not started**. E cinematics/victory/podium: **done** (opening cinematic, round handling, final celebration, 2D podium; 3D podium not started). F sound/polish: **not started** beyond the existing synthesized shot and countdown tones.
- ✅ **Stadium & Presentation Overhaul (2026-12-06), automated browser-verified:** procedural Olympic shooting hall (roof trusses, emissive light rigs, tiered stands with ~600 instanced spectators, lane separators, videoboard, lit floor/walls; the black room is gone), hand-driven pistol/magazine handling (two-bone IK, also after Round 6), physical 3D gold/silver/bronze podium with the real top 3 (player or AI win), synthesized arena audio (crowd, applause, chime, handling clicks, fanfare), result-tinted impact flashes, shadow and crowd perf tuning (desktop aim view 398 → 253 draw calls). Regression 7/8 (small geometry growth across restarts flagged). **Next:** real-device FPS and audio check (`npm run dev`), investigate geometry growth, remaining visual polish.
- ✅ **Phase 5 + 6 (2026-12-06):** phone safeguard (2 visible AI lanes on touch/narrow screens), final card fits 1280×720 without scrolling, regression checks of hub/100m/Keirin/pistol (desktop, portrait, landscape), multiplayer handoff doc `MULTIPLAYER_HANDOFF.md`. **Next:** real-device and Reddit playtest (`npm run dev` by the user), hand placement clip/IK, Round-6 decimal scoring only if the user re-approves it, multiplayer by the friend (start at `MULTIPLAYER_HANDOFF.md`).
- ⚠️ Open: earlier pistol viewmodel/HUD overlap fixes are not present on disk; re-apply only on request.

**Graphics & Presentation milestone (started 2026-12-05, priority over remaining gameplay batches):** shooter athlete kit, sport pistol, 5 electronic targets, indoor arena + crowd, victory/defeat animation pools, cinematic flow (arena intro, athlete intro, take position, results, podium). Asset audit done; no downloads required (details in OLYMPULSE_PROJECT_CONTEXT.md). Work packages WP1–WP8 tracked there. **Checkpoint 1 (2026-12-05) done:** production sport pistol + gloved hand viewmodel in-game, Phase 1 pistol obstruction and HUD/banner overlap fixed and verified on desktop + mobile emulation. **Athlete checkpoint (2026-12-05) done:** six script-built competition shooting kits (separate reusable jacket/trousers/glove/shoes, glasses, ear defenders, per-athlete palettes, body cut-out against poke-through), pistol pose clips, and a victory/defeat selector (approved pools, no repeats, provisional 80% threshold). The player athlete (NOVA) appears in game at intro, between rounds and at the final. **Presentation Phase 1 (2026-12-06) done and browser-verified:** skippable opening cinematic; each round starts behind the shooter with the pistol lowered, then zooms into the unchanged aim camera; the shooter stays visible at the left edge during a series via a separate athlete render layer (aiming maths untouched); electronic targets with ring faces, green/red result lamps and visible shot markers; centred clock with a synced yellow bar; compact bottom score strip; round end lowers the pistol, places it on a bench, plays a reaction (50/50 → arms raised) and docks the scoreboard beside the athlete. **Scoring fix (2026-12-06) done:** every shot now scores 0–10 from 10 equal rings on the 0.45 m face (line hits count the higher ring; off-target and no-shot score 0; max 50 per round, 300 overall), replacing the provisional 10/5/0 zones; the target face draws the exact ring boundaries; 108/108 unit tests, build and 6-round browser smoke pass. Still to playtest manually: varied real shots and ring readability on phones. **Phase 3 (2026-12-06) done, browser-verified (automated):** visible magazine removal between rounds (trimmed retargeted Mixamo "Reloading", frames 4–46, plus a detachable magazine that moves into the left hand and then onto the bench with the pistol); a dedicated athlete-centred final celebration camera for 5.5 s (skippable) before a docked results panel; victory only from the competition result (provisional 80% total), defeat otherwise; plays once per finish. "Aiming Gun" was inspected and not used (floor pick-up then aim). **Phase 4.5 (2026-12-06) done, automated browser-verified:** instant athlete switching (session cache + background preload + shared clip GLBs); relaxed-pose equipment handling with no raised pose and no toss (bench placed beside the lowered hand, magazine slides out, pistol and magazine laid down; also after Round 6); five AI athletes visible in neighbouring lanes, with the AI winner celebrating in its lane and framed by the final camera; 2D gold/silver/bronze podium from the real standings; mobile intro controls reachable. Limitations: no hand-driven placement; 6-athlete performance not measured on a phone. **Next:** hand placement clip/IK, phone performance check, 3D podium. Earlier: **Magazine fix + Phase 4 (2026-12-06) done, automated browser-verified:** the magazine now slides out of the grip and seats in the left palm (Mixamo "Reloading" is drop-and-fetch, so it never grips the magazine; a better clip is to be supplied by the user from Mixamo, licence: royalty-free in games, no raw-file redistribution); calm between-round reactions (no arms-raised); 5 AI opponents (the other athletes) scored per shot with the same 0–10 ring rule from difficulty-scaled aim error (Easy/Medium/Hard, seeded, a new seed per competition); athlete selection reflected in 3D; live and final standings with countback; **victory = rank 1 (80% threshold removed)**; brighter range and more readable score strip. 115/115 unit tests. **Next:** user-supplied reload clip, 3D podium (top 3), AI on neighbouring lanes, mobile layout re-check, magazine sequence after Round 6, real-device and Reddit playtest. Earlier plan items: magazine sequence after Round 6 too, a hand-placement pose for the bench, podium and standings (needs AI competitors to replace the provisional threshold), arena lighting and crowd, real-device and Reddit playtest. Remaining from earlier: final victory/defeat cinematics and podium, competitor standings, arena lighting/crowd and cinematic polish, magazine-removal animation (needs a separate magazine part), real-device/Reddit playtest. AI competitors, decimal scoring and multiplayer are explicitly OUT of this milestone.

**Recorded requirement for the NEXT scoring milestone (NOT implemented):**
- Rounds 1–5 keep whole-number scoring (now 0–10 ring scoring, implemented 2026-12-06).
- Round 6 uses decimal precision based on distance from the target centre: a closer shot scores higher, a shot near a scoring boundary scores lower (reference footage example: 10.5, 10.5, 10.6, 9.5, 9.4 = 50.5).
- Exact decimal bands are UNVERIFIED and must be derived/confirmed; the scoring maximum and final results UI must be updated accordingly.

(The sections below are the original Phase C plan, kept for reference; the Batch A–F plan supersedes them for Event 3.)

#### C1. Research & Game Design
**Objectives:**
- Define Olympic rapid-fire pistol rules, scoring, and mechanics
- Design control schemes for desktop keyboard and mobile touch
- Research animation requirements and existing Mixamo compatibility
- Prototype difficulty tuning (3 tiers)

**Deliverables:**
- Game design document (rules, physics, difficulty, win conditions)
- Control layout mockup (desktop & mobile)
- Animation requirements list (aiming, firing, reload, reaction)
- Difficulty tuning parameters (target speed, accuracy window, reaction time)

**Timeline:** 1–2 weeks

#### C2. Environment & Asset Pipeline
**Objectives:**
- Design target range environment (standing position, paper targets, scoring display)
- Create or source 3D range geometry (backstop, target holders, scoring board)
- Adapt athlete models to standing precision shooting stance
- Prepare pistol and target pop-up geometry

**Deliverables:**
- Procedural or modelled target range scene in Three.js
- Animated paper target pop-ups (rise, fall, appear/disappear)
- Athlete standing aim pose and upper-body animations
- Pistol model (simple geometric or GLB)

**Timeline:** 2–3 weeks

#### C3. Gameplay Mechanics & Scoring
**Objectives:**
- Implement deterministic shooting simulation (hit/miss detection)
- Design rapid-fire round structure (10 shots in 4 seconds, etc.)
- Build difficulty-aware opponent AI
- Implement scoring and result tracking

**Deliverables:**
- `src/client/pistol/physics.ts` with shot accuracy, timing grades
- `src/client/pistol/aiDriver.ts` with 3 difficulty levels
- Hit detection vs. paper target zones (scoring 1–10 points per zone)
- Results card with score breakdown

**Timeline:** 2–3 weeks

#### C4. Controls & HUD
**Objectives:**
- Desktop controls: Keyboard input (Space = aim/hold, Enter = fire)
- Mobile touch: Hold to aim, tap to fire (or single-trigger pad)
- HUD: Real-time score, shot count, accuracy percentage, difficulty indicator
- Broadcast style UI consistent with 100m/Keirin

**Deliverables:**
- Input handlers in `useRapidFirePistolEngine.ts`
- HUD components (`PistolHudOverlay.tsx`, `PistolResultsCard.tsx`)
- Control legend and tutorial overlay
- Responsive mobile layout

**Timeline:** 1–2 weeks

#### C5. Camera & Presentation
**Objectives:**
- Design broadcast camera angles (target-line view, athlete profile, results framing)
- Implement smooth transitions between intro, shooting, and results
- Add visual feedback for hits/misses (impact effects, score pop-ups)

**Deliverables:**
- `src/client/pistol/cameraRig.ts` with multi-stage broadcast framing
- Hit/miss particle effects and audio cues
- Winner celebration and results animation

**Timeline:** 1–2 weeks

#### C6. Testing & Optimisation
**Objectives:**
- Unit tests for rapid-fire mechanics, difficulty, AI
- Regression testing (100m Dash & Keirin still work)
- Performance profiling (asset load, frame time)
- Mobile device testing

**Deliverables:**
- 10–15 unit tests for physics, AI, scoring
- Performance report
- Mobile playtest pass

**Timeline:** 1–2 weeks

**Total Phase C Estimate:** 10–15 weeks

**Dependencies:**
- Phase B complete (mobile verification)
- Blender/MPFB2 standing pose + aiming animations available

**Risk:** New animation authoring (aiming hold, trigger pull, reload) may require custom retargeting if Mixamo coverage is limited

---

### Phase D: Boxing (Event 4) 📋 PLANNED

#### D1. Research & Game Design
**Objectives:**
- Define Olympic boxing rules (3-round matches, scoring by judges/impact)
- Design stance switching and punch combinations (jab, cross, hook, uppercut)
- Research movement mechanics and AI tactics
- Design difficulty tiers (footwork speed, reaction time, hit avoidance)

**Deliverables:**
- Game design document (round structure, scoring, win conditions, tactical AI)
- Punch types and combo definitions
- Difficulty-based opponent behaviour (defensive, aggressive, counter-punching)

**Timeline:** 1–2 weeks

#### D2. Fighter Models & Animation Pipeline
**Objectives:**
- Adapt existing 4 MPFB2 athletes to boxing stance (southpaw vs. orthodox)
- Research boxing animation requirements (footwork, punches, blocks, knockdown)
- Determine if Mixamo has sufficient boxing content or if custom authoring needed
- Build 3D boxing ring geometry

**Deliverables:**
- Procedural or modelled boxing ring (canvas, ropes, corner posts)
- Animated fighters in boxing stance
- Punch animations (jab, cross, hook, uppercut) for both stances
- Block, dodge, and knockdown animations

**Timeline:** 3–4 weeks (animation authoring may dominate)

#### D3. Combat Mechanics & Collision
**Objectives:**
- Implement hit detection (punch-to-opponent collision, accuracy scoring)
- Build stamina system (fatigue from throwing/defending)
- Implement round management (3 rounds × timing)
- Build AI opponent decision tree (offensive, defensive, tactical)

**Deliverables:**
- `src/client/boxing/physics.ts` with hit detection, stamina, rounds
- `src/client/boxing/aiDriver.ts` with multi-round tactical behaviour
- Scoring system (judges' impact tallying)
- Round timer and results tracking

**Timeline:** 2–3 weeks

#### D4. Controls & HUD
**Objectives:**
- Desktop controls: Directional keys (WASD) + punch buttons (Q/E/R/F for jab/cross/hook/upper)
- Mobile touch: Left directional pad + right punch buttons (swipe/tap combo input)
- HUD: Stamina bars (both fighters), round number, score, judge feedback

**Deliverables:**
- Input handlers in `useBoxingEngine.ts`
- Real-time stamina/health display
- HUD components (`BoxingHudOverlay.tsx`, `BoxingResultsCard.tsx`)
- Mobile controls with combo input feedback

**Timeline:** 1–2 weeks

#### D5. Camera & Broadcast Presentation
**Objectives:**
- Multi-angle broadcast camera (corner view, behind-fighter, wide ring)
- Knockout effects and celebration animations
- Results presentation (judges' cards, winner decision)

**Deliverables:**
- `src/client/boxing/cameraRig.ts` with multi-round framing
- Impact effects (knockdown, corner recovery)
- Winner celebration and podium results

**Timeline:** 1–2 weeks

#### D6. Testing & Optimisation
**Objectives:**
- Unit tests for boxing mechanics, rounds, scoring, AI
- Regression testing (100m, Keirin, Pistol still work)
- Mobile device testing

**Deliverables:**
- 15–20 unit tests
- Performance profiling
- Mobile playtest pass

**Timeline:** 1–2 weeks

**Total Phase D Estimate:** 12–18 weeks

**Dependencies:**
- Phase C complete (Rapid-Fire Pistol integrated)
- Blender boxing animation suite available or custom-authored
- Hit detection framework established in Phase C

**Risk:** Boxing animation authoring (footwork + all 4 punch types + blocks + knockdown) is significantly more complex than precision shooting; may require Blender rigging expertise or Mixamo commissioning (cost decision)

---

### Phase E: Shared Platform Refinement 📋 PLANNED

**Objectives:**
- Unify athlete selection and progression across all 4 sports
- Establish consistent UI/HUD design language
- Build community leaderboards and personal best tracking
- Optimise shared asset pipeline and performance
- Implement event hub improvements and sport selection flow

**Entry Criteria:**
- Phase D (Boxing) complete

**Deliverables:**
- Unified athlete profile system (career stats, personal bests across sports)
- Consistent broadcast design system applied to all 4 sports
- Shared results and leaderboard backend (`src/server/routes/leaderboard.ts`)
- Performance optimisation report (asset bundle splitting, caching)
- Event hub visual refresh and improved sport selection

**Testing Requirements:**
- Regression suite for all 4 sports
- Load testing for leaderboard queries
- Mobile performance re-validation

**Timeline:** 3–4 weeks

---

### Phase F: Mandatory Multiplayer Architecture & Implementation 🔄 PLANNED

**Status:** DEFINITE AND GUARANTEED. Not optional or speculative.

**Detailed coverage in Section 7 below.**

**Timeline:** 8–12 weeks (design), 12–16 weeks (implementation), 2–4 weeks (testing)

**Dependencies:**
- Phase E complete (platform unified)
- Backend infrastructure scaled (Redis sessions, matchmaking DB)
- Network latency testing for Reddit sandbox

---

### Phase G: Final Platform Readiness & Release 📋 PLANNED

**Objectives:**
- Full regression testing across 4 sports + multiplayer
- Security hardening (input validation, anti-cheat)
- Performance validation (60fps on target devices, asset load latency)
- Reliability testing (disconnection recovery, state persistence)
- Final Devvit integration and deployment checklist

**Deliverables:**
- Master regression test suite (50+ tests across 4 sports + multiplayer)
- Security audit report and anti-cheat framework
- Performance benchmarks and optimization
- Release checklist and launch preparation

**Timeline:** 2–3 weeks

---

## 7. Mandatory Multiplayer Milestone

### 7.1 Strategic Importance

Multiplayer is a **DEFINITE and GUARANTEED long-term feature** of OLYMPULSE. It is not optional, speculative, or merely suggested. The final version of the game will support competitive multiplayer gameplay.

### 7.2 Multiplayer Vision

**Players will eventually be able to:**
- Compete against real human opponents (instead of only AI)
- Challenge friends or matchmake with strangers
- Play across all four sports (100m Dash, Keirin, Rapid-Fire Pistol, Boxing)
- Participate in tournaments and ranked competitions
- Track multiplayer records and statistics

### 7.3 Scope & Design Principles

#### Multi-Sport Support
Multiplayer must work for each sport with appropriate mechanics:
- **100m Dash:** Simultaneous 2–4 player heats; identical physics; real-time synchronisation
- **Keirin:** 2–6 multiplayer rider pack; collision physics preserved; pacing dynamic
- **Rapid-Fire Pistol:** 2–4 simultaneous shooters; independent input; score-based winner
- **Boxing:** 1v1 head-to-head; real-time hit detection and stamina synchronisation

#### Design Requirements (Do NOT Prematurely Finalise)
These areas require dedicated design during Phase F:

1. **Networking & Synchronisation Protocol**
   - Decision: P2P (direct browser connection), WebSocket relay (server-mediated), or Devvit backend integration?
   - Frame synchronisation strategy (fixed timestep, lockstep, client-side prediction + server reconciliation?)
   - Message frequency and bandwidth constraints for Reddit WebView environment
   - Deterministic replay for replays and dispute resolution

2. **Player Identity & Session Management**
   - Reddit user identity binding (OAuth via Devvit)
   - Session tokens and anti-spoofing measures
   - Player profiles (name, avatar, statistics, multiplayer rating)
   - Persistent session handling across browser reloads

3. **Synchronised Game State & Input**
   - Input buffering and replay (phase-locked input validation)
   - State snapshots and checkpointing for latency compensation
   - Conflict resolution (simultaneous actions, network jitter)
   - Deterministic simulation with optional client-side prediction

4. **Latency Management & Interpolation**
   - Acceptable latency thresholds per sport (100m Dash critical; Keirin less critical)
   - Client-side extrapolation and jitter buffers
   - Server-side authority for final arbiter (hit detection, finish times)
   - Latency compensation strategy (frame delay, rollback, rubberbanding)

5. **Disconnection & Reconnection Handling**
   - Graceful degradation if one player disconnects
   - Reconnection window (30–60 seconds) before auto-forfeit
   - State recovery and replay reconstruction
   - Leaderboard handling (official vs. incomplete races)

6. **Race & Match Result Synchronisation**
   - Result submission to backend after both players confirm finish
   - Replay data storage (optional, for spectators or dispute resolution)
   - Leaderboard update atomicity and consistency
   - Tie-break and photo-finish handling

7. **Multiplayer-Compatible Scoring & Leaderboards**
   - Per-sport multiplayer rankings (ELO/skill rating)
   - Matchmaking based on skill (division/tier system)
   - Head-to-head record (W/L vs. specific opponents)
   - Seasonal/ranked play structure

8. **Server Authority & Anti-Cheat**
   - Server-side simulation running in parallel (authoritative arbiter)
   - Input validation (is this input physically possible? reaction time within bounds?)
   - Anomaly detection (suspicious win streaks, impossible physics)
   - Cheat mitigation (input rate limiting, replay analysis, temporary bans)

9. **Scalability & Infrastructure**
   - Concurrent player capacity (target: hundreds of simultaneous matches)
   - Database design (match history, leaderboards, player profiles)
   - Caching strategy (leaderboard snapshots, player stats)
   - Cost implications for Devvit backend resources

10. **Cross-Device Reliability**
    - Desktop & mobile player interoperability
    - Reddit WebView sandbox constraints (no WebRTC, limited file I/O)
    - Browser compatibility and fallback strategies
    - Testing on actual Reddit multiplayer matches

### 7.4 Technical Architecture (Outline, TBD in Phase F)

**Potential Architecture A: Devvit Backend Relay**
- Clients connect via Devvit secure WebSocket
- Hono backend orchestrates match sessions
- Redis stores player state and leaderboards
- Deterministic replay validation on server

**Potential Architecture B: P2P with Devvit Signalling**
- Clients negotiate directly via Devvit discovery service
- P2P WebRTC or custom protocol (if WebRTC unavailable in Reddit sandbox)
- Each client runs physics simulation and validates opponent inputs
- Leaderboard and replay storage via Devvit backend

**Potential Architecture C: Hybrid (Most Likely)**
- Devvit backend for session management, matchmaking, leaderboards
- P2P or WebSocket for real-time gameplay synchronisation
- Server-side replay validation and authoritative scoring
- Deterministic physics ensures client simulations match

### 7.5 Multiplayer Roadmap Summary

| Phase | Task | Timeline | Owner |
|-------|------|----------|-------|
| **F.1** | Multiplayer Design & Architecture | 8–12 weeks | User approval required |
| **F.2** | Networking & Sync Implementation | 8–10 weeks | Development |
| **F.3** | Per-Sport Multiplayer Integration | 6–8 weeks | Development + Testing |
| **F.4** | Matchmaking & Leaderboard Backend | 4–6 weeks | Backend development |
| **F.5** | Anti-Cheat & Security | 2–4 weeks | Security review |
| **F.6** | Multiplayer Testing & Optimization | 4–6 weeks | QA + Device testing |

**Total Multiplayer Estimate:** 32–50 weeks

### 7.6 Multiplayer Decisions Requiring User Approval

Before Phase F begins:
1. Acceptable latency thresholds per sport?
2. Preferred networking architecture (P2P, WebSocket relay, or hybrid)?
3. Skill-based matchmaking desired, or casual play only?
4. Seasonal ranked play structure needed?
5. Spectator/replay viewing feature priority?
6. Anti-cheat budget and strategy?

---

## 8. Shared Platform Systems

### 8.1 Athlete Roster & Identity

#### Current Athlete Portfolio
| Athlete | Team | Sport(s) | Attributes | GLB |
|---------|------|----------|------------|-----|
| VOLT (Kira Vance) | VOLT Velocity | 100m, Keirin | Fast starter, cyan/silver | `volt_athlete.glb` |
| NOVA (Devon Mercer) | NOVA Athletics | 100m, Keirin | All-rounder, orange/gold | `nova_concept_a.glb` |
| TERRA (Mateo Solis) | TERRA Track Club | 100m, Keirin | Power endurance, emerald/gold | `terra_athlete.glb` |
| AETHER (Sora Takahashi) | AETHER Striders | 100m, Keirin | Late closer, violet/silver | `aether_athlete.glb` |
| APEX | (Keirin exclusive) | Keirin | Speedster | `apex_athlete.glb` |
| SOLAR | (Keirin exclusive) | Keirin | Tactician | `solar_athlete.glb` |

#### Future Athlete Expansion
- **Events 3 & 4:** Reuse the same 4 primary athletes (VOLT, NOVA, TERRA, AETHER) with sport-specific stance/animation
- **Potential Expansion:** Add new athletes if needed for Pistol/Boxing (footprint: `~2.5 MiB` per new athlete GLB)

### 8.2 Unified Difficulty System

**Current Implementation:** 3-tier difficulty applied per sport
- **Tier 1:** Just Here for the Medal (Easy) — beginner-friendly, forgiving windows, low AI mistake rate
- **Tier 2:** Weekend Warrior (Intermediate) — balanced, default difficulty, moderate AI pace
- **Tier 3:** Who Hurt You? (Hard) — challenging, tight reaction windows, aggressive AI

**Future Expansion:** Difficulty-aware matchmaking and skill-based progression (Phase E+F)

### 8.3 Event Hub & Sport Selection

#### Current Implementation (`src/client/game.tsx`)
- Event selection menu with 100m Dash and Keirin Cycling cards
- Lazy-loaded sport components
- Persistent athlete/difficulty selection across races

#### Future Enhancements
- Sport-specific icons and descriptions
- Quick-play vs. ranked mode selection
- Tournament bracket or championship mode
- Personal best / career stats display

### 8.4 Shared Audio Design

#### Current Implementation
- Optional Web Audio API beeps (countdown, finish)
- Sport-specific bells/tones (Keirin finish bell)

#### Future Expansion
- Unified audio theme (broadcast ambient, crowd, effects)
- Volume/mute controls
- Accessibility (optional audio off, visual cues only)

### 8.5 Results & Leaderboard Framework

#### Current Implementation
- Local race results display (podium, timing, stats)
- No backend persistence

#### Future Implementation (Phase E+F)
- Personal best tracking per athlete per sport per difficulty
- Community leaderboards (global, weekly, seasonal)
- Multiplayer statistics and rating (Phase F)
- Replay storage and viewing (optional)

### 8.6 Responsive Design Foundation

#### Current Implementation
- Layout detection: `mobile-portrait`, `mobile-landscape`, `desktop`
- State preservation across orientation changes
- Mobile-first touch controls; desktop keyboard support

#### Future Enhancements
- Accessibility features (ARIA labels, keyboard navigation)
- High-contrast mode for visibility
- Customizable control mappings

---

## 9. Feature Proposals & Enhancements

This section outlines suggestions for feature additions and improvements. **None of these are approved requirements without explicit user permission.** Each proposal includes rationale, phase suggestion, and priority.

### 9.1 Player Profiles & Persistence

**Feature:** Player profile system with account creation, athlete customization, and career statistics.

**What It Adds:**
- Persistent identity across matches (not ephemeral matches)
- Career statistics (total races, win %, personal bests, achievements)
- Athlete roster customization (favorite athletes, preferred teams)
- Profile avatar and display name

**Why It Benefits OLYMPULSE:**
- Increases engagement and long-term retention
- Enables ranked progression and competitive play
- Foundation for multiplayer matchmaking and leaderboards

**Phase:** E (after 4 sports complete)

**Dependencies:**
- Backend player account system (Redis or database)
- Reddit OAuth integration via Devvit
- Frontend profile UI component

**Priority:** High (enabler for multiplayer)

**Status:** Proposal (requires user approval)

---

### 9.2 Tournament & Championship Modes

**Feature:** Structured competition modes (single-elimination, round-robin, seasonal championships).

**What It Adds:**
- Multi-race tournament brackets
- Cumulative scoring across multiple events
- Seasonal rankings and rewards
- Spectator leaderboard viewing

**Why It Benefits OLYMPULSE:**
- Creates emergent gameplay and narrative progression
- Extends single-session playtime into multi-week engagement
- Natural hook for social sharing and competition

**Phase:** E or F (after multiplayer basic infrastructure)

**Dependencies:**
- Backend tournament management system
- Bracket rendering UI component
- Leaderboard aggregation logic

**Priority:** High (long-term engagement)

**Status:** Proposal (requires user approval)

---

### 9.3 Replay & Highlight System

**Feature:** Store and replay race recordings; extract highlight clips (finish-line photo, comeback moment).

**What It Adds:**
- Replayable races (deterministic from input history)
- Shareable highlights on Reddit/social media
- Spectator viewing of live matches or archived replays
- Controversy analysis (photo finishes, disputed collisions)

**Why It Benefits OLYMPULSE:**
- Increases replayability and social sharing
- Builds community around interesting finishes
- Foundation for esports-style broadcast coverage

**Phase:** F or G (after multiplayer core)

**Dependencies:**
- Input history recording and replay playback
- Highlight extraction heuristics (finish margin < 50ms, comeback >= 1 position, etc.)
- Video export (canvas recording or server-side rendering)

**Priority:** Medium (nice-to-have; non-critical)

**Status:** Proposal (requires user approval)

---

### 9.4 Achievements & Progression System

**Feature:** Badge/achievement rewards for specific accomplishments (sub-30s 100m, undefeated Keirin streak, etc.).

**What It Adds:**
- Gameplay objectives beyond "win the race"
- Visual badges and unlock progression
- Completion percentage and 100% challenge

**Why It Benefits OLYMPULSE:**
- Encourages diverse playstyle exploration
- Casual players enjoy "collecting" achievements
- Natural progression hooks for returning play

**Phase:** E (after 4 sports complete)

**Dependencies:**
- Achievement definition and tracking system
- Backend persistence and unlock unlocking
- Frontend badge display and notification UI

**Priority:** Medium (engagement driver)

**Status:** Proposal (requires user approval)

---

### 9.5 Custom Athlete Customization

**Feature:** Allow players to customise athlete appearance (team uniform colors, bib numbers, athlete names).

**What It Adds:**
- Personal connection to athletes
- Team creation and rivalry
- Replayable narrative (my athletes vs. opponents)

**Why It Benefits OLYMPULSE:**
- Increases emotional investment
- Supports custom tournament narratives
- Enables player-created content

**Phase:** F or G (after multiplayer core)

**Dependencies:**
- Material overrides for uniform colors
- Save/load custom athlete profiles
- UI customization editor

**Priority:** Low to Medium (quality-of-life)

**Status:** Proposal (requires user approval)

---

### 9.6 Sound Design Enhancement

**Feature:** Comprehensive audio suite (ambient stadium sound, crowd reactions, impactful feedback, music themes).

**What It Adds:**
- Immersive broadcast atmosphere
- Emotional reinforcement of outcomes
- Accessibility via audio cues (no visual dependency)

**Why It Benefits OLYMPULSE:**
- Elevates immersion without graphics cost
- Improves accessibility
- Reddit post audio (embedded sound, muted by default on some platforms) increases virality

**Phase:** E (refinement phase)

**Dependencies:**
- Audio asset creation (original compositions, Foley effects)
- Web Audio API integration with Reddit sandbox constraints
- Mute/volume controls

**Priority:** Medium (atmosphere)

**Status:** Proposal (requires user approval)

---

### 9.7 Spectator Mode

**Feature:** Allow players to watch live multiplayer matches or view recorded replays without competing.

**What It Adds:**
- Passive participation and community engagement
- Shared viewing experiences (watch friends race)
- Tournament spectating

**Why It Benefits OLYMPULSE:**
- Builds community and social features
- Increases session engagement (spectators become players)
- Foundation for esports coverage

**Phase:** F or G (after multiplayer core)

**Dependencies:**
- Real-time stream of opponent positions
- Spectator camera preset
- Live leaderboard display

**Priority:** Medium (social feature)

**Status:** Proposal (requires user approval)

---

### 9.8 Matchmaking & Skill-Based Pairing

**Feature:** Automated opponent selection based on player skill rating (ELO/TrueSkill).

**What It Adds:**
- Competitive balance (matches are close, not stomp wins)
- Skill progression path (rank up by beating higher-rated opponents)
- Division/tier structure (Bronze, Silver, Gold, Platinum, etc.)

**Why It Benefits OLYMPULSE:**
- Increases long-term competitive engagement
- Fairness perception (new players don't face veterans)
- Natural ladder for esports integration

**Phase:** F (multiplayer core)

**Dependencies:**
- Skill rating algorithm and tracking
- Matchmaking queue logic
- Backend ranking system

**Priority:** Critical (for competitive multiplayer)

**Status:** Proposal (requires user approval)

---

### 9.9 Anti-Cheat & Fairness Systems

**Feature:** Server-side input validation, replay analysis, and abuse prevention.

**What It Adds:**
- Trust in multiplayer results
- Prevention of input spoofing (impossible reaction times)
- Detection of suspicious patterns

**Why It Benefits OLYMPULSE:**
- Leaderboard integrity
- Competitive credibility
- Long-term player trust

**Phase:** F (multiplayer core)

**Dependencies:**
- Physics replay validation
- Input audit trail
- Anomaly detection heuristics

**Priority:** Critical (for competitive multiplayer)

**Status:** Proposal (requires user approval)

---

### 9.10 Mobile Performance Optimisation

**Feature:** Further optimisation of asset load times, frame rate, and battery consumption on mobile.

**What It Adds:**
- Faster startup (< 2s GLB load)
- Sustained 60fps on lower-tier phones
- Reduced battery drain during long sessions

**Why It Benefits OLYMPULSE:**
- Removes friction from mobile adoption
- Reddit mobile app users (majority) have better experience
- Competitive multiplayer requires smooth performance

**Phase:** E or G (ongoing as-needed)

**Dependencies:**
- Asset compression (texture atlasing, LOD meshes)
- Render optimisation (draw call reduction, shader simplification)
- Memory profiling and leaks

**Priority:** High (platform requirement)

**Status:** Proposal (requires user approval)

---

### 9.11 Accessibility Features

**Feature:** Keyboard navigation, ARIA labels, colorblind modes, visual/audio alternatives.

**What It Adds:**
- Inclusive gameplay for players with disabilities
- Compliance with web accessibility standards (WCAG)
- Wider audience reach

**Why It Benefits OLYMPULSE:**
- Ethical and legal obligation
- Expands potential player base
- Reddit community values inclusivity

**Phase:** E or G (ongoing)

**Dependencies:**
- Keyboard-only control paths
- Color-independent HUD readability (icons, shapes, text)
- Alternative audio cues for visual events

**Priority:** Medium (ethical, then high for scale)

**Status:** Proposal (requires user approval)

---

## 10. Development Dependencies & Risks

### 10.1 Technical Dependencies

#### Critical Path
1. **Phases A–B** must complete before Phases C–G
2. **Phase C** (Pistol) must complete before Phase D (Boxing) due to shared input/animation framework
3. **Phase E** (Platform Unification) should precede Phase F (Multiplayer) for consistent interfaces
4. **Phase F** requires Phase E complete for unified player/session management

#### External Dependencies
- **Devvit Platform Stability:** Beta/evolving; may introduce breaking changes
- **Reddit Sandbox Constraints:** WebRTC unavailable; file I/O limited; network latency variable
- **Browser Compatibility:** Reddit WebView versions vary; feature detection required (WebGL, Web Audio)
- **Asset Budget:** Current pipeline is free; additional Mixamo FBX costs if custom animations needed (Phase D boxing may require this)

### 10.2 Risk Register

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|-----------|
| **WebGL unavailable on target mobile device** | High (3D unusable) | Medium | 2D fallback implemented; test on actual target devices |
| **GLB asset load > 5s on 4G network** | High (player abandonment) | Medium | Asset compression, CDN, lazy loading, progress bar |
| **Multiplayer latency > 100ms unreliable for 100m Dash** | High (unfair finishes) | Medium | Research P2P feasibility; consider server-side arbiter; test in Phase F.1 |
| **Mixamo boxing animations insufficient for Phase D** | Medium (scope expansion) | Medium | Custom animation authoring or commission (cost); evaluate in D2 research phase |
| **Reddit sandbox forbids essential multiplayer feature (e.g., WebRTC)** | Medium (architecture redesign) | Low | Early design review with Devvit team; plan fallback relayed architecture |
| **Performance regression from 4-sport integration** | Medium (60fps drops on mobile) | Medium | Continuous profiling; asset splitting; LOD systems |
| **Difficulty balancing breaks in multiplayer (unfair advantage)** | Medium (competitive integrity) | Medium | Dedicated tuning phase; playtesting; dynamic adjustment |
| **Player churn due to lack of progression** | Low-Medium (long-term) | High | Early leaderboards/achievements (Phase E) to retain players |
| **Develop budget exhaustion mid-phase (time/resources)** | Variable | Variable | Regular checkpoints; scope negotiation; prioritise critical over nice-to-have |

### 10.3 Testing Requirements Per Phase

#### Phase A (Foundation): ✅ Complete
- ✅ 43 unit tests (TypeScript strict mode, deterministic physics, AI, animations)
- ✅ Local Vite build validation
- ✅ Desktop playtest approval

#### Phase B (Verification): ⏳ In Progress
- ⏳ Mobile WebView device testing (portrait, landscape, orientation change)
- ⏳ Performance profiling (frame time, asset load, memory)
- ⏳ Audio validation in Reddit sandbox
- ⏳ Fallback testing (WebGL loss, missing GLBs)

#### Phase C (Pistol): 📋 Planned
- 10–15 unit tests (physics, AI, difficulty, scoring)
- Regression suite (100m/Keirin still work)
- Mobile device testing
- Playtest approval

#### Phase D (Boxing): 📋 Planned
- 15–20 unit tests (combat, rounds, AI)
- Regression suite (100m/Keirin/Pistol still work)
- Mobile device testing
- Playtest approval

#### Phase E (Unification): 📋 Planned
- Regression suite across 4 sports
- Load testing (leaderboard queries, concurrent players)
- Mobile performance re-validation

#### Phase F (Multiplayer): 📋 Planned
- 20–30 unit tests (networking, sync, matchmaking, anti-cheat)
- Integration tests (2–4 player matches end-to-end)
- Latency/jitter testing (simulate realistic network conditions)
- Mobile device multiplayer testing
- Stress testing (concurrent sessions)

#### Phase G (Release): 📋 Planned
- 50+ regression suite (all 4 sports + multiplayer)
- Security audit
- Performance benchmarking (60fps, asset load, memory)
- Final mobile device validation

---

## 11. Testing & Release Strategy

### 11.1 Testing Pyramid

```
       ┌─────────────────┐
       │  E2E Playtest   │  < 5% of tests
       │  (Mobile Device)│
       ├─────────────────┤
       │ Integration &   │  ~15% of tests
       │ Performance     │
       ├─────────────────┤
       │  Unit Tests     │  ~80% of tests
       │ (Physics, AI,   │
       │  Animation, etc)│
       └─────────────────┘
```

### 11.2 Continuous Integration Checklist

After every code commit (Phase B+):
- [ ] `npm run test:types` (TypeScript strict mode)
- [ ] `npm run lint` (ESLint)
- [ ] `npm run test:unit` (Node unit suite)
- [ ] `npm run build` (Vite production build)
- [ ] Manual smoke test on desktop Reddit (if feasible)

### 11.3 Playtest Schedule

| Phase | Playtest Type | Frequency | Devices |
|-------|---------------|-----------|---------|
| **B** | Mobile device | Weekly | Mid-tier Android + iOS |
| **C** | Pistol feature playtest | On completion | Desktop + mobile |
| **D** | Boxing feature playtest | On completion | Desktop + mobile |
| **E** | Unified platform test | On completion | All devices |
| **F** | Multiplayer stress test | Weekly | 4–10 concurrent matches |
| **G** | Final pre-release | Weekly | Full regression across all sports |

### 11.4 Release Criteria (Phase G)

**Minimum Viable Release:**
- ✅ All 4 sports playable with 3 difficulty tiers
- ✅ Single-player AI fully functional
- ✅ 60fps sustained on target mobile devices
- ✅ Zero critical bugs (crashes, data loss, physics exploits)
- ✅ Responsive layout (portrait, landscape, desktop)
- ✅ Multiplayer infrastructure operational (matches completable, results recorded)

**Production Release:**
- ✅ All above, PLUS:
- ✅ Community leaderboards accessible
- ✅ Anti-cheat system active and validated
- ✅ Security audit cleared
- ✅ Performance benchmarks met
- ✅ Accessibility compliance (WCAG AA minimum)

### 11.5 Deployment & Launch Plan

#### Phase B+C+D+E: Pre-Release Development
- Continuous playtest deployment to `r/olympulse_dev` subreddit
- User feedback collection and bug tracking
- Iteration and polish cycles

#### Phase F: Multiplayer Beta
- Closed multiplayer beta (invited players only)
- Stress testing and latency profiling
- Data integrity and anti-cheat validation

#### Phase G: Release Preparation
- Final regression testing across all systems
- Marketing materials and announcement
- Launch checklist review
- Deployment to production via `devvit publish`

---

## 12. Pending Decisions

The following decisions require explicit user approval before proceeding:

### 12.1 Phase B: Mobile Verification
**Decision:** Schedule and approve mobile device playtest for 100m Dash and Keirin Cycling.

**What's Needed:**
- Target devices (device list, OS versions)
- Playtest schedule (1–2 weeks per sport)
- Success criteria (60fps sustained? Asset load < 3s? Acceptable touch latency?)
- Bug fix prioritisation (blockers vs. nice-to-have polish)

**Decision Owner:** User

---

### 12.2 Phase C: 25m Rapid-Fire Pistol Implementation
**Decision:** Approve development of Rapid-Fire Pistol as Event 3.

**What's Needed:**
- Gameplay design approval (rules, difficulty, scoring)
- Animation requirements (aiming hold, trigger pull, reload — custom authoring or Mixamo?)
- Asset budget (new pistol/target geometry or reuse placeholders?)
- Timeline approval (10–15 weeks)

**Decision Owner:** User

---

### 12.3 Phase D: Boxing Implementation
**Decision:** Approve development of Boxing as Event 4.

**What's Needed:**
- Gameplay design approval (round structure, stance system, punch types, AI tactics)
- Animation scope (custom authoring vs. Mixamo — boxing animations extensive and costly)
- Budget allocation (time/resources for animation rigging and authoring)
- Timeline approval (12–18 weeks; may dominate schedule)

**Decision Owner:** User

---

### 12.4 Phase F: Multiplayer Architecture Selection
**Decision:** Choose preferred networking and synchronisation architecture for multiplayer.

**Options:**
- **A. Devvit Backend Relay:** Server orchestrates match, clients connect via WebSocket
  - Pros: Server authority for anti-cheat, centralised leaderboards
  - Cons: Higher backend load, single point of failure
- **B. P2P Direct:** Clients negotiate directly (if WebRTC available in Reddit sandbox)
  - Pros: Lower server cost, low latency
  - Cons: Difficult to prevent cheating, requires firewall traversal
- **C. Hybrid (Recommended):** Devvit for session management + P2P or WebSocket for gameplay
  - Pros: Best of both; server authority for critical decisions, P2P for performance
  - Cons: More complex implementation

**Decision Owner:** User (after Phase F.1 research & feasibility study)

---

### 12.5 Competitive Features Scope
**Decision:** Which competitive/progression features are desired?

**Proposed Scope:**
- [ ] Player profiles & persistent identity
- [ ] Leaderboards (global, per-sport, per-difficulty)
- [ ] Skill-based matchmaking (ELO rating)
- [ ] Seasonal ranked play
- [ ] Achievements & badges
- [ ] Tournament brackets
- [ ] Replay/spectator system
- [ ] Anti-cheat & security systems

**Decision Owner:** User (phase-by-phase as development progresses)

---

### 12.6 Mobile Performance Optimisation Investment
**Decision:** How much effort should be invested in mobile performance vs. feature development?

**Options:**
- **Fast Track:** Accept current performance; prioritise feature completion
- **Balanced:** Incremental optimisation during each phase
- **Deep Optimisation:** Dedicated optimisation pass before multiplayer (risk: timeline slippage)

**Decision Owner:** User (depends on actual mobile device testing results in Phase B)

---

## 13. Long-Term Vision

### 13.1 Five-Year OLYMPULSE Roadmap

**Year 1 (Current):**
- ✅ 100m Dash (Phase A)
- ✅ Keirin Cycling (Phase A)
- ⏳ Mobile verification (Phase B)
- 📋 Rapid-Fire Pistol (Phase C)
- 📋 Boxing (Phase D)

**Year 2:**
- ✅ 4-sport unified platform (Phase E)
- 🔄 Multiplayer architecture & implementation (Phase F)
- 🔄 Leaderboards & matchmaking
- 🔄 Anti-cheat systems

**Year 3+:**
- 📋 Tournament & championship modes
- 📋 Replay & spectator systems
- 📋 Seasonal ranked play
- 📋 Community events & challenges
- 📋 Potential additional sports (Weightlifting, Swimming, Long Jump, etc.) if business case warrants

### 13.2 Community & Competitive Vision

**Casual Play:**
- Accessible difficulty tiers (Just Here for the Medal)
- Quick single-race sessions (5–10 minutes per sport)
- Personal achievement tracking
- Relaxed leaderboard viewing

**Competitive Play:**
- Ranked multiplayer leagues (Bronze → Platinum tiers)
- Seasonal tournaments and championships
- Livestream & replay spectating
- Professional esports potential (Reddit Gaming Cup, etc.)

**Content Creation:**
- Highlight reel sharing on Reddit/social media
- Streamer support (OBS integration, spectator camera)
- Community-organised tournaments

### 13.3 Monetisation & Sustainability

**Current Model:** Free, open-source, zero monetisation
- Funded by user's passion project and development time
- Zero paid ads, battle pass, or premium features

**Future Model (If Needed):**
- Entirely free-to-play core experience
- Optional cosmetics (athlete outfits, team uniforms) if community demand
- Sponsorship/branding (carefully curated to avoid copyright/IP issues)
- Zero gameplay-advantage paid features (no pay-to-win)

**Sustainability:** Depends on Devvit platform longevity and Reddit's hosting of custom apps

### 13.4 Accessibility & Inclusivity

**Committed Accessibility Features:**
- Colorblind-friendly UI (shape + text differentiation)
- Keyboard-only control paths
- High-contrast mode option
- Audio descriptions for key events
- Mobile-first responsive design

**Community Goals:**
- Welcoming to all skill levels
- Inclusive athlete representation (diverse ethnicities, body types, identities)
- Anti-harassment policies in multiplayer
- Accessible tournament structures for new players

---

## Appendix A: File Structure Reference

```
c:\OLYMPULSE\
├── src/
│   ├── client/
│   │   ├── splash.tsx                (Inline Reddit card entry)
│   │   ├── game.tsx                  (Expanded game entry + event hub)
│   │   ├── index.css                 (Shared broadcast design system)
│   │   ├── module.d.ts               (TypeScript GLB/asset declarations)
│   │   ├── config/
│   │   │   ├── athletes.ts           (Athlete roster + profiles)
│   │   │   ├── difficulty.ts         (3-tier difficulty configs)
│   │   │   └── responsiveLayout.ts   (Viewport classification)
│   │   ├── engine/
│   │   │   ├── sprintPhysics.ts      (100m race physics)
│   │   │   ├── cpuDriver.ts          (100m AI opponents)
│   │   │   └── prng.ts               (Seeded random number generator)
│   │   ├── three/
│   │   │   ├── StadiumSceneController.ts     (100m 3D rendering)
│   │   │   ├── buildStadium.ts               (Procedural stadium)
│   │   │   ├── cameraRig.ts                  (100m broadcast camera)
│   │   │   ├── MixamoAthleteActor.ts         (Animated athletes)
│   │   │   ├── mixamoAssetLoader.ts          (GLB loading)
│   │   │   └── mixamoAnimationMap.ts         (Animation state machine)
│   │   ├── keirin/
│   │   │   ├── types.ts              (Keirin type definitions)
│   │   │   ├── config.ts             (Keirin difficulty & tuning)
│   │   │   ├── physics.ts            (6-rider race physics)
│   │   │   ├── aiDriver.ts           (Tactical AI for 6 riders)
│   │   │   ├── velodromeMath.ts      (250m parametric track)
│   │   │   ├── controlsParser.ts     (Cadence input → effort)
│   │   │   ├── KeirinSceneController.ts  (Velodrome 3D rendering)
│   │   │   ├── keirinCameraRig.ts    (8-stage broadcast camera)
│   │   │   ├── KeirinCyclistActor.ts (Animated cyclists + IK)
│   │   │   └── keirinAssetLoader.ts  (Cyclist GLB loading)
│   │   ├── hooks/
│   │   │   ├── useSprintEngine.ts    (100m game loop & input)
│   │   │   ├── useKeirinEngine.ts    (Keirin game loop & input)
│   │   │   └── viewportLayout.ts     (Responsive layout listener)
│   │   ├── components/
│   │   │   ├── SprintRaceView.tsx    (100m UI shell)
│   │   │   ├── AthleteSelectCard.tsx (Athlete picker)
│   │   │   ├── DifficultySelectCard.tsx
│   │   │   ├── BurstMeter.tsx        (100m final burst gauge)
│   │   │   ├── MobileOverlayHudBars.tsx
│   │   │   ├── PodiumResultsCard.tsx (100m results)
│   │   │   ├── ThreeSprintViewport.tsx (3D stadium renderer)
│   │   │   └── keirin/
│   │   │       ├── KeirinRaceView.tsx
│   │   │       ├── KeirinSetupCard.tsx
│   │   │       ├── KeirinHudOverlay.tsx
│   │   │       └── KeirinResultsCard.tsx
│   │   └── assets/models/
│   │       ├── volt_athlete.glb
│   │       ├── nova_concept_a.glb
│   │       ├── terra_athlete.glb
│   │       ├── aether_athlete.glb
│   │       ├── nova-poc-v3-anims.glb
│   │       ├── apex_athlete.glb
│   │       ├── solar_athlete.glb
│   │       ├── keirin_track_bike.glb
│   │       ├── keirin_derny.glb
│   │       ├── keirin_aero_helmet.glb
│   │       └── [X Bot fallback GLBs]
│   ├── server/
│   │   ├── index.ts                  (Hono app entry)
│   │   └── routes/
│   │       ├── api.ts                (Template starter endpoints)
│   │       ├── menu.ts               (Devvit menu items)
│   │       ├── forms.ts              (Devvit forms)
│   │       └── triggers.ts           (Devvit triggers)
│   └── shared/
│       ├── olympulse.ts              (Shared types & constants)
│       └── api.ts                    (Starter API types)
├── AGENTS.md                         (Agent & code style guide)
├── OLYMPULSE_PROJECT_CONTEXT.md      (Project history & implementation details)
├── OLYMPULSE_MASTER_ROADMAP.md       (This document)
├── README.md                         (Quick start guide)
├── package.json                      (Dependencies & build scripts)
├── tsconfig.json                     (TypeScript config)
├── vite.config.ts                    (Vite build config)
├── devvit.json                       (Devvit app config)
└── art-source/                       (Blender + asset pipeline, .gitignored)
    ├── mpfb2-poc/                    (MPFB2 athlete generation)
    ├── m3b-backup/                   (Pre-3C animation backups)
    └── m2-backup/                    (Pre-integration Milestone 2 backups)
```

---

## Appendix B: Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2026-12-05 | Initial master roadmap; phases A–G defined; multiplayer commitment documented |

---

**Document Status:** Foundation established. Ready for development phase scheduling and decision-making.

**Next Steps:** User approval for Phase B completion and Phase C/D/F scope decisions.
