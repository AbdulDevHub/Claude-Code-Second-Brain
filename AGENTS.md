# Second Brain — agent guide

Read by AI coding agents before working here. Terse, project-specific rules only; the plain-language tour lives in README.md.
After a meaningful change, correct whatever it made wrong here, in `context/` or in `README.md`, without being asked. Don't log what you did: git has the history, and test counts go stale.

Verify: npm test

## Overview
A static, read-only site that draws Claude Code's memory (`~/.claude`) as a dotted 3D orb, 2D maps and a timeline, plus a Health deck of things to tidy. It stays read-only on purpose (decided 2026-11-17: keep the "Second Brain" name, no server, no rename to "Agentic OS"). A Node build step scans `~/.claude` into `data.js`; the page renders it with hand-written layouts, physics and a Canvas 2D renderer.

## Stack
Vanilla JS (ES2022), Canvas 2D, Node 18.3+ (no npm dependencies). Browser loads only marked + DOMPurify from cdnjs (pinned, SRI). Fonts: Outfit, JetBrains Mono.

## Commands
- `npm run build` — scan your `~/.claude` into `data.js` · `npm run build:demo` — rebuild `demo/data.js`
- `npm run open` — build, then open `index.html` · `npm test` — node:test suites
- Playwright can't open `file://`; serve the folder over http (e.g. `npm run serve`, port 4173) to screenshot. Add `?demo` to the URL to show the demo brain instead of your `data.js` (use it for README images).

## Code map
- `scripts/build.mjs` uses `scripts/lib/`: `sources.mjs` (one scanner per source, incl. parked tools and hooks from settings.json, mods and projects; agents are scanned recursively like Claude Code does, plus the ones in each plugin's `agents/`; subfolders of `notes/` and `reference/` become groups, and a `reference/` one past `PACK_SIZE` files becomes one node; `scanModels` adds a Models hub with one node per `MODEL_CATALOG` entry in `text.mjs` (Claude families plus Gemini, GPT, Qwen and other popular models), active only when something names it or `helpers/config.json` (FreeLLMAPI aliases; never its key) lists it), `graph.mjs` (nodes, links, cross-links; `[[links]]` look in their own project first; keeps `unresolved` and `refs` for health), `health.mjs` (build-time checks → `BRAIN.health` + `stats.health`; its `HEALTH_KINDS` holds every title, fix line and prompt, sent to the page as `BRAIN.healthKinds`), `redact.mjs` (scrub + leak check), `text.mjs` (incl. `modelFamily`). Writes `data.js` (`window.BRAIN`).
- Browser scripts are classic (no modules) so the page opens from `file://`: `engine.js` (physics + camera, `flat` mode), `layouts.js` (targets + dust per layout), `glyphs.js` (badge icons), `renderer.js`, `sfx.js` (Web Audio sound effects, `window.NeuralSfx`; optional), `search.js` (word search, pure functions), `app.js` (HUD, views, decks, drawer). `window.__brain` is a devtools handle.
- Details: `context/ARCHITECTURE.md`; look and UI rules: `context/UI_RULES.md`, `context/UI_TOKENS.md`.

## Conventions
- Keep node/link objects to one fixed shape: every field is set in the initializer in `app.js` (adding fields later made physics ~7x slower).
- Every layout must write exactly `count` dust points so the renderer can morph between them; layouts are seeded, never `Math.random`.
- No per-frame gradients (pre-render sprites instead) and no `backdrop-filter` over the canvas.
- Plain JavaScript, no TypeScript. UI: click-first, pill/tab toggles, no keyboard-shortcut labels.
- Escape every node-derived string with `esc()` before it goes into HTML.

## Boundaries
- Never emit MCP headers, env or args, or hook commands. `mcpEndpoint()` returns only a host or package name, and `scanHooks` only a script name, events and timeouts; tests check the demo's fake secrets never reach the output.
- `data.js` and `redact.local.txt` are the user's private data (git-ignored). Don't commit or publish them.
- `V2 Upgrade/` (git-ignored, may be absent) was third-party design reference. Never ship it or copy its "RUBRIC" branding.
- Public repo: `AbdulDevHub/Claude-Code-Second-Brain`, demo on GitHub Pages (serves `demo/data.js` since `data.js` is absent). Keep the canonical/OG URLs in `index.html` and `package.json` in sync if the repo is renamed. CI runs `npm test` (`.github/workflows/test.yml`).

## More
`README.md` (overview, views, how it works) and `context/` (where it stands, architecture, UI rules and tokens).
