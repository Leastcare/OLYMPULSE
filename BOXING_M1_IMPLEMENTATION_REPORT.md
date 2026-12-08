# OLYMPULSE Boxing: M1 Implementation Report (3D scene setup and browser validation)

**Date:** 2026-12-07
**Status:** **COMPLETE.** All 10 completion criteria passed, with the browser limitation noted in section 6.
**Elapsed implementation time:** about 15 minutes (16:50 to 17:05), within the 45-minute limit.

## 1. Files created
- `src/client/boxing/boxingAssets.ts`: parallel GLTFLoader loading of the ring, both boxers and the animation GLB.
- `src/client/boxing/BoxerActor.ts`: one boxer, holding the model, its own `AnimationMixer`, idle/guard stance cross-fades, binding report and disposal.
- `src/client/boxing/boxingCamera.ts`: `BoxingCameraRig`. Only the `gameplay` mode exists; the mode type is the extension point for follow, intro, knockdown and victory cameras.
- `src/client/boxing/buildBoxingArena.ts`: code-built hall floor, four stand blocks with light strips, overhead truss with light bars, and the light rig.
- `src/client/boxing/BoxingSceneController.ts`: renderer, scene, placement, render loop, resize, context loss, diagnostics and disposal.
- `src/client/boxing/disposeObject.ts`: frees the geometry, materials and textures under an object.
- `src/client/components/boxing/BoxingSceneView.tsx`: React shell with loading and error states, an Idle/Guard scene-check toggle and the Events button.
- `art-source/boxing/scripts/m1_browser_check.mjs`: headless Chrome check (not shipped).
- `art-source/boxing/scripts/ring_probe.mjs`: ring measurement (not shipped).
- `BOXING_M1_IMPLEMENTATION_REPORT.md`: this file.

## 2. Files modified
- `src/client/game.tsx`: additive only.
  - a lazy-loaded `BoxingSceneView`
  - a client-only `'boxing'` screen (`ActiveScreen = 'hub' | EventId | 'boxing'`)
  - a fourth hub card, "Boxing Championship · PREVIEW" (`data-event="boxing"`)
  - The existing uncommitted pistol lines in this file are unchanged.
  - The shared `EventId` (`src/shared/olympulse.ts`, used by the server) was deliberately **not** changed.
- `OLYMPULSE_PROJECT_CONTEXT.md`: appended entry only.
- **Not modified:** any pistol, 100m Dash or Keirin code; `package.json`; `devvit.json`; dependencies; the M0 sources.

## 3. Asset paths used (imported through Vite, which hashes and bundles them)
- `src/client/assets/models/boxing/ring.glb` (395 KB)
- `src/client/assets/models/boxing/boxer-red.glb` (2.62 MB)
- `src/client/assets/models/boxing/boxer-blue.glb` (2.61 MB)
- `src/client/assets/models/boxing/boxer-anims-stage1.glb` (683 KB, 18 clips; loaded once per scene and shared by both mixers)
- **Audio:** not used in M1. Not required for scene validation; the files were verified in M0.
- **Glove paths:** not used in M1; they belong to M3.

## 4. Scene architecture
- **Pattern:** the same as Keirin and pistol. A class controller (`BoxingSceneController`) owns the renderer and the `requestAnimationFrame` loop. A React view creates it in `useEffect` and disposes it on unmount, and the hub lazy-loads the view.
- **Ring measurements:**
  - canvas top at y = 1.00 m
  - canvas 7.3 m square, ropes at ±3.09 m
  - bounds 7.34 × 2.54 × 9.12 m (the steps extend z)
  - 166 meshes, 7,408 triangles
- **Placement:**
  - Boxer GLBs face +Z.
  - Red stands at (+1.2, 1.0, 0) with rotation −90°, facing −X. Blue stands at (−1.2, 1.0, 0) with +90°, facing +X.
  - The opening separation is 2.4 m.
  - Each boxer is on its own corner's side: the ring's red post is on +X, blue on −X.
- **Camera:**
  - 40° vertical FOV, target (0, 1.95, 0), three-quarter elevated view from the apron side.
  - The distance is 7.8 m, increased automatically on narrow screens so both fighters fit horizontally.
- **Lights:**
  - hemisphere light
  - one spot key light, the only shadow caster, 1024² map, desktop only
  - one cool fill light
  - two corner rim lights, red from +X and blue from −X
  - ACES tone mapping
  - Total: 5 real-time lights, 1 shadow map, no post-processing, no particles.
- **Shadows** are off on coarse-pointer devices and below 900 px width.
- **Diagnostics:** `data-boxing-state` and `data-boxing-stats` attributes on the canvas container report FPS, draw calls, triangles, geometry and texture counts, live loops, and per boxer the clip, active actions and track bindings.

## 5. Animation integration
- Each boxer has its own `AnimationMixer` rooted at its model, and both use the same `AnimationClip` objects. No retargeting at runtime.
- **Track binding (browser):** 72/72 tracks bound on red and on blue, and 18 clips are available to each.
- **Idle:** loops on both. **Guard:** `guard_enter` plays once, then cross-fades into the looping `guard_hold` when it finishes. **Guard → idle:** 0.25 s cross-fade. All three checked in the browser on both boxers.
- **Active actions:** faded-out actions are stopped each frame, so each boxer keeps at most 2 actions in use (the live clip plus one during a cross-fade).
  - Bug found and fixed: a finished, clamped `guard_enter` stayed scheduled, giving 3 active actions. The fix uses `isScheduled()` instead of `isRunning()`.
- **Visual:** no skeleton breakage and no missing textures in the screenshots. Hands sit in front of the face in idle (the M0 correction).

## 6. Browser testing
**Environment:**
- Real Chrome (headless, SwiftShader software WebGL) serving the production build (`npm run build` → `dist/client/game.html`). The script is `art-source/boxing/scripts/m1_browser_check.mjs`.
- Evidence is in `art-source/boxing/qa/m1/`: `d1-idle.png`, `d2-guard.png`, `m1-portrait-idle.png`, `m2-portrait-guard.png`, `m3-landscape-idle.png`, `m1-browser-check.json`.

**Limitations:**
- **Not tested** in the Devvit playtest environment on reddit.com. That needs `devvit playtest`, which uploads a build, and I was told not to deploy.
- No real GPU or physical phone. Mobile was emulated: 390×844 and 844×390 with touch.

| Check | Result |
|---|---|
| Hub → boxing card opens the scene | PASS on desktop, portrait and landscape |
| Assets load (ring, red, blue, animations) | PASS: ready in 0.7–1.2 s on localhost |
| Both visible, facing each other, standing on the canvas, no ring intersection | PASS (screenshots) |
| Camera frames both fighters and the ring | PASS on desktop and landscape. Portrait shows both, but they are small. |
| Idle, then guard, then idle on both | PASS |
| Console errors or warnings | 0 |
| Failed network requests | 0 (only `favicon.ico`, from the test server, is excluded) |
| One render loop (`liveLoops`) | 1 on first entry and after every re-entry |
| Leave and re-enter ×3: canvas removed on exit, counts stable | PASS: 139 geometries and 11 textures on every entry; 1 canvas |
| Existing unit tests, types, lint, build | 115/115, clean, clean, OK |

## 7. Performance observations
- **Desktop 1280×720 (with shadows):** 150 draw calls, about 135k triangles per frame (the shadow pass included).
- **Emulated mobile (no shadows):** 131 draw calls, about 69k triangles.
- FPS in this run (2–6) is CPU software rendering in SwiftShader and **not representative**. No real-device FPS was measured.
- About 120 of the draw calls come from the ring's 166 separate meshes. Merging them by material (11 materials) is the obvious later optimisation if phones struggle.

## 8. Cleanup
`dispose()` does the following:
- cancels the animation frame and decrements `liveLoops`
- disconnects the ResizeObserver and removes the context-loss listener
- per boxer: stops every action, uncaches the clips and root, and disposes the geometry, materials and textures
- disposes the ring and the arena (including the shadow map)
- disposes the render lists and the renderer, and removes the canvas

If the scene is closed during loading, the assets that arrive afterwards are disposed straight away. The browser check confirms stable resource counts and a single loop across 3 re-entries.

## 9. Known limitations
- The browser check ran in headless SwiftShader only. Devvit/reddit.com, real GPUs and real phones are untested.
- Portrait framing is correct, but the fighters are small (the ring is wide). A tighter portrait camera can come with the M2 camera work.
- The crossed-forearm guard comes from the source clip (known since M0).
- The ring has 166 meshes, which drives the draw-call count.
- The arena is deliberately minimal: dark stands, truss and light bars. No crowd, referee or walkouts (deferred).
- Rendering doesn't pause while the scene is visible but inactive. The browser already pauses `requestAnimationFrame` for hidden tabs.
- The hub badge still says "3 Playable Events", because boxing is a preview.
- The Idle/Guard toggle is a scene-check control, not gameplay input.

## 10. Remaining tasks (for later stages, not started)
- **M2:** player movement and footwork, opponent-relative controls, pause, and the follow camera.
- **M3:** punches, hit detection using `boxer-glove-paths.json`, blocking.
- Later: AI, stamina and damage, round timer and scoring, audio hookup, cinematic cameras, ring mesh merge, and Devvit and real-device playtests.

## 11. Completion criteria
1. The scene opens in the actual project: PASS (hub card → boxing scene, production build in Chrome).
2. The ring loads correctly: PASS.
3. Both boxers load correctly: PASS.
4. They face each other: PASS.
5. Both stand on the floor: PASS (roots at y = 1.00 on the canvas; contact shadows visible).
6. Idle and guard play on both: PASS.
7. The camera gives a usable gameplay view: PASS.
8. Lighting makes both fighters clearly visible: PASS.
9. No critical console errors: PASS (0 errors or warnings).
10. Cleanup works without duplicate loops or obvious leaks: PASS.

**Status: COMPLETE**, with the limitation that browser validation ran in headless Chrome against the production build, not in the Devvit playtest on reddit.com or on real devices.
