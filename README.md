<div align="center">

<img src="public/branding/olympulse-logo-master.png" alt="OLYMPULSE Official Logo" width="380" />

# OLYMPULSE

### **FOUR SPORTS. ONE CHAMPION.**

*A competitive four-sport 3D arcade championship built natively for **Reddit Devvit Web** — launch right from a Reddit post on desktop or mobile, compete across four distinct arenas, and chase Personal Bests on daily resetting leaderboards.*

<p>
  <img src="https://img.shields.io/badge/Platform-Reddit%20Devvit%20Web-FF4500?style=for-the-badge&logo=reddit&logoColor=white" alt="Reddit Devvit Web" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B0F17" alt="React 19" />
  <img src="https://img.shields.io/badge/Three.js-0.187-000000?style=for-the-badge&logo=three.js&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Hono-4-E36002?style=for-the-badge&logo=hono&logoColor=white" alt="Hono" />
  <img src="https://img.shields.io/badge/License-BSD--3--Clause-D4A72C?style=for-the-badge" alt="BSD-3-Clause" />
</p>

<p>
  <a href="#the-four-events">Four Events</a> •
  <a href="#gameplay-gallery">Gameplay Gallery</a> •
  <a href="#daily-challenges--leaderboards">Leaderboards</a> •
  <a href="#controls--how-to-play">Controls</a> •
  <a href="#technical-architecture">Architecture</a> •
  <a href="#local-development">Local Setup</a>
</p>

<br />

<img src="public/branding/olympulse-splash-arena.png" alt="OLYMPULSE Four-Arena Championship Stadium" width="100%" />

</div>

---

## Overview

**OLYMPULSE** transforms a standard Reddit Interactive Post into a full 3D multi-sport championship experience inspired by classic international broadcast sports games while remaining 100% original.

Players tap **`TAP TO START`** on the lightweight inline Reddit launch card (`splash.html`), expand seamlessly into the four-event Championship Hub (`game.html`), pick their event and difficulty tier, and compete across **Desktop** and **Mobile WebView** with dedicated responsive HUDs, unified cross-event audio mixing, and server-validated **Devvit Redis** standings.

### Core Highlights
- **Lightweight Inline Launch (`splash.html`) → Lazy-Loaded 3D Arenas (`game.html`):** Keeps Reddit feed cards fast while streaming heavy Three.js arena assets cleanly on demand.
- **Four Complete Playable Sports:** 100m Dash, Keirin Cycling, 25m Rapid-Fire Pistol, and Boxing Championship — each with its own pure deterministic physics/scoring module, 3D scene controller, broadcast camera rig, and mobile portrait touch UI.
- **Every Valid Finish Counts:** Finishing `1st`, `2nd`, `3rd`, `4th`, or completing a tough bout records directly to **Daily (UTC)**, **Weekly (ISO UTC)**, and **All-Time** leaderboards plus permanent **My Personal Records**.
- **Unified Sound & Dynamic Crowd Synthesis:** Shared `Master`, `Music`, `Effects`, `Crowd`, and `Mute All` controls persisted across all four events alongside procedural multi-layered crowd cheers, applause clusters, stadium whistles, and arena murmur.

---

## The Four Events

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>1. 100m Dash</h3>
      <p><strong>Track &amp; Field • 4 Lanes • Broadcast Finish</strong></p>
      <ul>
        <li>Four selectable athletes: <code>VOLT</code> (Kira Vance #01), <code>NOVA</code> (Devon Mercer #02), <code>TERRA</code> (Mateo Solis #03), and <code>AETHER</code> (Sora Takahashi #04).</li>
        <li>Three difficulty tiers: <em>Just Here for the Medal</em> (Easy), <em>Weekend Warrior</em> (Intermediate), and <em>Who Hurt You?</em> (Hard).</li>
        <li>Voice countdown (<code>"Three, Two, One, Set, Go!"</code>), block reaction window, false-start stumble penalty, cadence/stamina balance, and 75m final Burst gauge.</li>
        <li>Animated finish-line tape break, delayed victory celebration camera, and official podium results.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>2. Keirin Cycling</h3>
      <p><strong>750m Velodrome • 6 Riders • Derny Strategy</strong></p>
      <ul>
        <li>Three-lap tactical race on a banked 250m wooden velodrome with 6 club cyclists (<code>VOLT</code>, <code>NOVA</code>, <code>TERRA</code>, <code>AETHER</code>, <code>APEX</code>, <code>SOLAR</code>).</li>
        <li>Follow the pacing Derny motorcycle until it pulls off mid-Lap 2, then unleash your sprint on the Bell Lap.</li>
        <li>Four effort states (<code>Coast</code>, <code>Cruise</code>, <code>Accelerate</code>, <code>Sprint</code>), aerodynamic slipstream drafting to save stamina, and wheel-clip / pack contact physics.</li>
        <li>Adaptive bank-aware camera rig tuned cleanly for both wide desktop and portrait mobile screens.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>3. 25m Rapid-Fire Pistol</h3>
      <p><strong>Indoor Range • 6 Timed Series • 300 Max Score</strong></p>
      <ul>
        <li>Six progressive rounds (<code>8s</code>, <code>6s</code>, <code>6s</code>, <code>4s</code>, <code>4s</code>, <code>4s</code>) firing five shots strictly right-to-left across descending precision targets.</li>
        <li>0–10 arcade ring scoring per target with live ammo count, round accuracy, and hit/miss indicators.</li>
        <li>Exact centered default cursor <code>(0, 0)</code> on competition start, round transitions, and restarts so your opening shot works immediately with or without joystick movement.</li>
        <li>Selectable shooter avatars, desktop mouse aim, and enlarged mobile circular aiming thumbpad + trigger <code>FIRE</code> button.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>4. Boxing Championship</h3>
      <p><strong>Tournament Bracket • 1v1 Exhibition • Free Sparring</strong></p>
      <ul>
        <li>Six playable fighters with distinct stats &amp; walkout themes: <code>Marcus Cole</code>, <code>Liam Hart</code>, <code>Santa Claus</code>, <code>Bjorn Ironhide</code>, <code>Queen Nefera</code>, and <code>Baby Bash</code>.</li>
        <li>Camera-relative footwork, light/heavy Jab, Cross, Hook, and Uppercut combos, plus active Guard, Dodge, and Weave defence.</li>
        <li>Real hit detection, referee count &amp; animated knockdown recovery mini-game (<code>GET UP</code> / <code>Space</code>), 3-judge 10-point-must scorecards, and championship medal ceremonies.</li>
        <li>Low/High visual effects quality toggle persisted locally alongside mobile portrait boxing-glove touch controls.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Gameplay Gallery

All screenshots below are real mobile captures from live playtesting (`reddit-splash`, `event-selection`, all four sports, and active HUDs).

### Launch Card & Event Hub

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/gameplay/reddit-splash.jpg" alt="OLYMPULSE Live Reddit Interactive Post Splash Card" height="420" /><br />
      <sub><strong>Live Reddit Interactive Post Card</strong> — Inline launch view inside the Reddit feed with <code>TAP TO START</code></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/gameplay/event-selection.jpg" alt="OLYMPULSE Event Selection Hub" height="420" /><br />
      <sub><strong>Championship Event Hub</strong> — Direct entry to all four playable 3D venues</sub>
    </td>
  </tr>
</table>
</div>

### 100m Dash & Keirin Cycling

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/sprint-mobile.jpg" alt="100m Dash Mobile Gameplay" height="360" /><br />
      <sub><strong>100m Dash</strong> — Block reaction, stamina/burst gauges &amp; dual sprint controls</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/sprint-results.jpg" alt="100m Dash Official Podium Results" height="360" /><br />
      <sub><strong>Sprint Results &amp; PB Save</strong> — Podium standings &amp; Devvit Redis confirmation</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/keirin-mobile.jpg" alt="Keirin 6-Rider Velodrome Pack Racing" height="360" /><br />
      <sub><strong>Keirin Velodrome</strong> — 6-rider pack racing behind the Derny pacer</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/keirin-bell-lap.jpg" alt="Keirin Bell Lap Final Sprint" height="360" /><br />
      <sub><strong>Keirin Bell Lap</strong> — 66 km/h final sprint chase under venue gantry</sub>
    </td>
  </tr>
</table>
</div>

### 25m Rapid-Fire Pistol & Boxing Championship

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/pistol-mobile.jpg" alt="25m Rapid-Fire Pistol Mobile Gameplay" height="360" /><br />
      <sub><strong>25m Pistol</strong> — Right-to-left target series, ring reticle, thumbpad &amp; FIRE</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/boxing-fighter-select.jpg" alt="Boxing Championship Fighter Roster Select" height="360" /><br />
      <sub><strong>Boxing Roster</strong> — 6 fighters, stat bars &amp; difficulty tiers</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/boxing-mobile.jpg" alt="Boxing Championship Clean Cross Strike" height="360" /><br />
      <sub><strong>Boxing Ring Combat</strong> — Clean cross landed with portrait glove HUD</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/images/gameplay/boxing-knockdown.jpg" alt="Boxing Referee Count and Knockdown Recovery" height="360" /><br />
      <sub><strong>Knockdown Recovery</strong> — Referee count &amp; timed get-up meter</sub>
    </td>
  </tr>
</table>
</div>

---

## Daily Challenges & Leaderboards

- **Featured Daily Challenge (UTC):** Rotates daily spotlights on the Hub (`src/shared/leaderboard.ts`) paired with sport-specific objectives across all four venues.
- **Top-3 Podium + Scrollable Top-10 Standings:** Server-sorted **Daily (`48h` TTL)**, **Weekly (`10d` TTL)**, and **All-Time** boards separated cleanly by **Sport** (`sprint-100m`, `keirin`, `pistol-25m`, `boxing`) and **Difficulty** (`Easy`, `Medium/Normal/Intermediate`, `Hard`). Positions `#1–#3` appear on both the Gold/Silver/Bronze Podium and inside the scrollable Top-10 list.
- **Account-Tied Personal Bests & Valid Finish Recording:** Every valid finished run or bout is validated on the server (`/api/leaderboard/submit`) using atomic Devvit Redis transactions (`watch`/`multi`/`exec`) tied to each player's immutable Reddit account ID (`context.userId`), keeping permanent **My Personal Records** even when finishing behind AI rivals.
- **Unified Sound Controls:** Every setup screen and race HUD exposes the same Sound Mixer (`Master`, `Music`, `Effects`, `Crowd`, `Mute All`) persisted via `olympulse.audio.v1`, backed by `CrowdAudioSynthesizer` and zero external copyrighted audio.

---

## Controls & How to Play

| Event | Desktop Controls | Mobile Touch Controls |
|---|---|---|
| **100m Dash** | `Enter` to start heat • Tap `Space` to sprint & manage stamina • `Space` / `Enter` in the 75m green Burst zone | Tap lower-left `SPRINT` pad • Tap lower-right `BURST` pad at 75m |
| **Keirin Cycling** | Tap `Space` to accelerate, hold to cruise & recover, rapid-tap to sprint • `A` / `D` to steer inside/outside | Tap/hold `RIDE` button • Slide `◀ IN / STEER / OUT ▶` pad to draft & overtake |
| **25m Pistol** | Move Mouse to aim reticle • `Left Click` to fire (`Esc` to pause, `Enter` to start/advance) | Drag lower-left `AIM` circular thumbpad • Tap lower-right `FIRE` button |
| **Boxing Championship** | `W/A/S/D` move (double-tap `A/D` circle) • `Q/E` dodge • `Space` weave • `Shift` guard • `J/K/L/I` punch combos (hold = heavy) • `Space`/`Enter` get up | Left red-glove joystick move • Right `JAB`, `CROSS`, `HOOK`, `UPPER`, `GUARD`, `DODGE`, `WEAVE` buttons • `GET UP` bar on knockdown |

---

## Technical Architecture

```text
C:\OLYMPULSE
├── devvit.json                  # App "olympulse", inline splash.html + game.html, server entry
├── package.json                 # Build, tsc, eslint, unit tests, and Devvit CLI scripts
├── public/
│   ├── branding/                # Official OLYMPULSE splash arena artwork, master logo & emblem
│   └── ...                      # Shared GLBs, textures, and CC0/public-domain audio manifests
├── docs/images/gameplay/        # Selected GitHub showcase screenshots
├── tools/                       # TypeScript project configs for client, server, and unit tests
└── src/
    ├── shared/                  # Shared constants, sport normalization & leaderboard validators
    ├── server/
    │   ├── index.ts             # Hono app entrypoint bundled to dist/server/index.cjs
    │   ├── leaderboardService.ts# Atomic Redis PBs, UTC Daily/Weekly/All-Time Top-10 standings
    │   └── routes/              # /api/leaderboard/*, /internal/menu/*, /internal/triggers/*
    └── client/
        ├── splash.tsx           # Inline Reddit feed card (TAP TO START -> requestExpandedMode)
        ├── game.tsx             # Expanded 4-sport Event Hub & Championship Leaderboard launcher
        ├── engine/              # 100m Dash pure physics, seeded CPU driver & procedural audio
        ├── keirin/              # Keirin physics, pack/draft AI, 3D velodrome & procedural audio
        ├── pistol/              # 6-round Pistol physics, target progression, range & audio
        ├── boxing/              # Boxing combat, movement, AI, tournament, audio & procedural rigs
        ├── three/               # Shared 3D stadium, camera rigs, Mixamo loader & WebGL fallback
        ├── services/            # Leaderboard API client, shared audio prefs & CrowdAudioSynthesizer
        ├── hooks/               # Game loops, viewport responsive layout & leaderboard submit hooks
        └── components/          # Hub cards, EventLoadingOverlay, SoundControlModal, HUDs & Podiums
```

---

## Local Development & Verification

### Prerequisites
- **Node.js `>= 24.0.0`** (`.nvmrc` uses `24.18.0`; verified on `v24.22.3`)
- **npm** (`npm install`)
- **Reddit Developer CLI** (`@devvit/cli` included in dependencies) for Reddit playtesting/uploading

### Commands

```bash
# 1. Install dependencies
npm install

# 2. TypeScript type-check (strict build across client, server, and test projects)
npm run test:types

# 3. ESLint across src/**/*.{ts,tsx}
npm run lint

# 4. Run full deterministic unit-test suite (256 tests across 43 suites)
npm run test:unit

# 5. Build client (dist/client) and server (dist/server) bundles
npm run build
```

### Reddit Devvit CLI Workflows
```bash
# Authenticate Devvit CLI with your Reddit developer account
npm run login

# Live playtest in configured dev subreddit (devvit.json -> r/olympulse_dev)
npm run dev

# Typecheck, lint, and upload a private version to Reddit Developer Platform
npm run deploy
```

> **Note:** Live Devvit Redis leaderboard endpoints (`/api/leaderboard/*`) automatically connect inside a Reddit Interactive Post runtime and display a clear offline notice when inspecting `dist/client` in static local preview.

---

## Credits & Asset Attribution

- **Original Concept, Gameplay Engineering, Physics, Shaders & UI:** Built for **OLYMPULSE** with React 19, Three.js, Hono, and Reddit Devvit Web under the [BSD-3-Clause License](LICENSE).
- **Audio Synthesis & Licensed Assets:**
  - 100m Dash, Keirin Cycling, 25m Rapid-Fire Pistol, and shared venue crowd reactions use original zero-asset Web Audio synthesis ([`crowdAudioSynthesizer.ts`](src/client/services/crowdAudioSynthesizer.ts)).
  - Boxing sound effects, announcer samples, 3D animations, and licensing details are documented in [`BOXING_M7_ASSET_MANIFEST.md`](BOXING_M7_ASSET_MANIFEST.md) and [`AUDIO_ASSET_MANIFEST.md`](art-source/boxing/source/06_AUDIO_ASSETS/AUDIO_ASSET_MANIFEST.md).
  - Bulk raw source assets (`art-source/`), QA browser profiles, and local build artifacts stay excluded from source control via [`.gitignore`](.gitignore).
