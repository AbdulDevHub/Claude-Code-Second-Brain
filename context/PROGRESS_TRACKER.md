# Progress Tracker

Where the project stands and what was decided, so a new session can pick up without rediscovering it.
Keep it short: change these lines when they stop being true. What was done and when is in `git log`.

## Current state
- v2 look (warm orange on black): 3D orbs (Orb, Neural), 2D map (Force, Circle, Hex, Rings), Timeline, and the Skills, Applications and Health decks. The old HUD panels live in the Menu drawer.
- The build scans CLAUDE.md, memories, notes, skills, mods, plugins, agents, MCP servers, hooks, reference files and models into `data.js`, with redaction and a leak check that fails the build.
- Health finds problems and copies a prompt for Claude Code; the site itself never changes a file.

## In progress
- Nothing active.

## Next steps
- Let the audio agent improve the UI sounds. Why: the cues in `js/sfx.js` (hover, open, close, view switch, buttons) are simple synthesized tones it has never worked on. Trigger: when the owner says so. First step: ask `audio-agent` to review them and offer a few options to listen to, before changing the code.
- Update the explainer video. Why: it was made on 2026-12-26, before the latest scanner fixes, and its last scene should suit any GitHub user. Trigger: when the owner has time. First step: change the film with `sensei-agent`, then replace the file with `gh release upload explainer-video <file> --clobber`, keeping the file name so the links still work.
- Show which memories Claude actually opens, by counting reads in the session logs (`projects/**/*.jsonl`). Why: a memory nobody reads is one to fix or drop. First step: check on the PC how a recalled memory appears in a log. Skills are already covered by Claude Code's own `/skill-doctor`.
- Skills inside plugins aren't scanned yet (their agents and hooks are).
- Decide whether the Skills and Applications decks should respect the Menu channel filters (right now they ignore them).
- Panning a 2D view while a node is selected snaps back to the node on release; consider clearing the follow on pan.
- By hand: upload `docs/og-image.png` as the repo's social preview (GitHub, Settings, General).

## Decisions
- **Read-only and static, no server, and the name stays "Second Brain"** (2026-11-17). It only views `~/.claude`, so "Agentic OS" would promise too much.
- **No framework or bundler** (2026-11-06). The canvas core wouldn't gain from one, and the page has to open from `file://`.
- **Dust is decoration only.** It never stands for data, and real items replace it as they arrive.
- **Orb and Rings treat every category alike:** items are plain dots on one lattice, hubs are hex badges on a ring. Active items take the bright rows of the Rings map, parked and unused ones the faint rim.
- **The model catalog shows every entry,** and one is active only when something names it.
- **Not scanned on purpose:** `dev-mods/` (per-session copies), `jobs/`, `plans/` and `sessions/` (runtime data), and scheduled tasks (nothing stored locally).
- **Unlinked notes and lessons kept in one project don't lower the Health score.** They are common and often fine.
