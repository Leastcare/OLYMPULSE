You are writing a Devvit web application that will be executed on Reddit.com.

## Tech Stack

- **Frontend**: React 19, Tailwind CSS 4, Vite
- **Backend**: Node.js (`>=24.0.0`, `.nvmrc` `24.18.0`) serverless environment (Devvit), Hono
- **Communication**: HTTP/JSON routes (`/api/*`, `/internal/*`) with shared TypeScript types in `/src/shared`

## Layout & Architecture

- `/src/server`: **Backend Code**. This runs in a secure, serverless environment.
  - `routes/`: Defines Hono route handlers (`api.ts`, `forms.ts`, `menu.ts`, `triggers.ts`).
  - `index.ts`: Main server entry point (Hono app).
  - Access `redis`, `reddit`, and `context` here via `@devvit/web/server`.
- `/src/client`: **Frontend Code**. This is executed inside of an iFrame on reddit.com
  - To add an entrypoint, create a HTML file and add to the mapping inside of `devvit.json`
  - Entrypoints:
    - `game.html`: The main React entry point (Expanded View).
    - `splash.html`: The initial React entry point (Inline View). This will be shown in the reddit.com feed. Please keep it fast and keep heavy dependencies inside of `game.html`
- `/src/shared`: **Shared Code**. Code to share between the client and server

## Frontend

### Rules

- Instead of `window.location` or `window.assign`, use `navigateTo` from `@devvit/web/client`

### Limitations

- `window.alert`: Use `showToast` or `showForm` from `@devvit/web/client`
- File downloads: Use clipboard API with `showToast` to confirm
- Geolocation, camera, microphone, and notifications web APIs: No alternatives
- Inline script tags inside of `html` files: Use a script tag and separate js/ts file

## Commands

- `npm run test:types`: Check TypeScript types (`tsc --build`)
- `npm run lint`: Check the linter
- `npm run test:unit`: Run unit tests (`src/**/*.test.ts`)
- `npm run build`: Build client and server bundles (`vite build`)

## Code Style

- Prefer type aliases over interfaces when writing typescript
- Prefer named exports over default exports
- Never cast typescript types

## Global Rules

- You may find code that references blocks or `@devvit/public-api` while building a feature. Do NOT use this code as this project is configured to use Devvit web only.
- Whenever you add an endpoint for a new menu item action, ensure that you've added the corresponding mapping to `devvit.json` so that it is properly registered

## Permanent Project Context Rule (`OLYMPULSE_PROJECT_CONTEXT.md`)

- **Before every task:** Read relevant sections of `C:\OLYMPULSE\OLYMPULSE_PROJECT_CONTEXT.md`, inspect `git status` and the current repository state, and check for conflicts with existing architecture or decisions.
- **After every task that changes project state** (source files, frontend/backend/shared architecture, features, gameplay/physics/AI/controls, 3D assets/textures, configuration/dependencies/scripts, milestones/tests, bugs/limitations, or roadmap/priorities): Update `C:\OLYMPULSE\OLYMPULSE_PROJECT_CONTEXT.md` concisely and accurately across the relevant sections (preserving history, never overwriting with a generic summary, distinguishing implemented vs. tested vs. manually verified vs. planned, never claiming unverified results, never committing/pushing without instruction, never adding secrets, and never touching unrelated production files just for docs).
- **Mandatory final response line:** End every future response with:
  - `**Project context updated:** Yes/No` (listing which sections were updated if Yes, or why if No).

Docs: https://developers.reddit.com/docs/llms.txt.

## Handoff and Repository Rules (added 2026-12-08)

- **Read `OLYMPULSE_MASTER_CONTEXT.md` first.** It is the complete handoff: history, architecture, bugs and lessons, asset licensing, commands. Then read this file and the report for the area you will change. Verify every status against the code; documents can be out of date.
- **Keep both documents current:** append task records to `OLYMPULSE_PROJECT_CONTEXT.md` (end of section 13, append-only history) and update `OLYMPULSE_MASTER_CONTEXT.md` when architecture, status, known issues or assets change.
- **Do not modify other games** (100m Dash, Keirin, pistol scoring, the hub, `src/shared`) unless asked. `MULTIPLAYER_HANDOFF.md` stays unchanged.
- **Git:** never force-push or rewrite remote history. Never commit secrets, raw Mixamo files, `art-source/` bulk assets, QA output, browser profiles, `node_modules` or `dist`. Only the paths re-included in `.gitignore` belong in Git.
- **Assets:** after replacing a GLB or audio file, bump the `?v=` version in `src/client/boxing/boxingAssets.ts` / `boxingAudio.ts` and record the licence in `BOXING_M7_ASSET_MANIFEST.md`.
- **Never deploy or playtest on Reddit** (`npm run dev`, `deploy`, `launch`) without explicit user permission.
- **Tests:** run `npm run test:unit`, `npm run test:types`, `npm run lint` and `npm run build` after every production change; for boxing also the browser harnesses in `art-source/boxing/scripts/` (see the master context, section 9.3). Never report results you did not observe.
