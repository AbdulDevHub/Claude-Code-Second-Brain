# 🧠 Second Brain: A 3D Memory Visualizer for Claude Code

[<img src=".github/readme-header.webp" alt="Second Brain overview: a dotted orange orb of memories with skills and apps orbiting it on rings" width="100%">](https://abduldevhub.github.io/Claude-Code-Second-Brain/)

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/live-demo.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuGlobe"><img src="https://shieldcn.dev/badge/live-demo.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuGlobe" alt="Live Site"></picture>](https://abduldevhub.github.io/Claude-Code-Second-Brain/)
[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/AbdulDevHub/Claude-Code-Second-Brain/ci.svg?workflow=test.yml&amp;label=tests&amp;variant=secondary&amp;split=true&amp;mode=dark&amp;logo=githubactions"><img src="https://shieldcn.dev/github/AbdulDevHub/Claude-Code-Second-Brain/ci.svg?workflow=test.yml&amp;label=tests&amp;variant=secondary&amp;split=true&amp;mode=light&amp;logo=githubactions" alt="Tests"></picture>](https://github.com/AbdulDevHub/Claude-Code-Second-Brain/actions/workflows/test.yml)
<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/node-%E2%89%A518.3.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=nodedotjs"><img src="https://shieldcn.dev/badge/node-%E2%89%A518.3.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=nodedotjs" alt="Node 18.3+"></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/dependencies-0.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuPackage"><img src="https://shieldcn.dev/badge/dependencies-0.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuPackage" alt="Zero Dependencies"></picture>
[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/license-MIT.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuScale"><img src="https://shieldcn.dev/badge/license-MIT.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuScale" alt="License: MIT"></picture>](LICENSE)

---

## 🧭 Project Overview

Claude Code remembers you through plain files in `~/.claude`: your `CLAUDE.md`, per-project memories, notes, skills, plugins, MCP servers, sub-agents and hooks. They're scattered across folders and hard to see as a whole. Second Brain turns them into something you can explore.

- **Every node is a real file**, and every line is a real link between files (`[[wikilinks]]`, references, tool mentions). Click one to read it.
- **Seven views of one brain:** a dotted 3D orb, a 3D force graph, 2D rings, hex, circle and force maps, and a timeline, with thousands of particles morphing between them.
- **A health check for your setup:** it flags memories saved twice, memories missing from `MEMORY.md`, lessons Claude only knows in one project, broken `[[links]]`, hooks whose script is gone and more, and copies a prompt that asks Claude Code to fix them.
- **Search that finds things:** type any words in any order, see the line that matched, and press Enter to open the top result.
- **Private by default:** a local build script scans and scrubs your files, and refuses to write output if anything personal survives.
- **Built from scratch:** hand-written layouts, 3D physics, camera and Canvas 2D renderer. No graph library, no WebGL, no npm dependencies. It opens straight from disk.

🎬 **Prefer a video?** [Second Brain, Explained](https://github.com/AbdulDevHub/Claude-Code-Second-Brain/releases/tag/explainer-video) covers the features, the code and the main decisions in four and a half minutes.

**Contents** | <a href="#-features"><kbd>✨ Features</kbd></a> <a href="#-installation"><kbd>📦 Install</kbd></a> <a href="#-what-you-are-looking-at"><kbd>🔭 Node Guide</kbd></a> <a href="#-views"><kbd>🪐 Views</kbd></a> <a href="#️-how-it-works"><kbd>⚙️ How It Works</kbd></a> <a href="#-faq"><kbd>❓ FAQ</kbd></a> <a href="#-project-structure"><kbd>📁 Structure</kbd></a>

---

## ✨ Features

- **Seven layouts, one cloud.** Every layout writes the same number of seeded dust particles, so switching views morphs one cloud into the next. Drag to orbit (pan in 2D), scroll or pinch to zoom, and drag nodes in the force layouts. Auto-orbit drifts when idle.
- **Data sheets.** Every node opens its real contents (sanitized markdown), metadata and clickable connections. Links between brain files jump to that node. Copy buttons grab a skill's `/command`, a tool's name or the file path.
- **Search.** Every word has to match, in any order. Titles count most, then descriptions, project names and text, and the matching line shows under each result. Arrow keys move, Enter opens.
- **Health check.** Computed at build time, so public builds get it too: memories saved twice (common after a project folder is renamed), memories missing from their `MEMORY.md` index, an index past the 200 lines or 25 KB that Claude Code loads, `[[links]]` to files that don't exist (examples inside code are ignored), missing descriptions, notes with no links, files untouched for 120+ days, and parked tools. It also lists memories about you or how you like to work that only one project loads. **Copy fix prompt** gives you a request to paste into Claude Code, which asks before it changes anything.
- **Parked tools.** Skills, mods and MCP servers switched off in Toolbox still appear with dashed rims, so the brain shows everything installed.
- **Menu drawer.** Telemetry with active/total counts, channel filters, a 30-day activity chart (click a day to light up what changed), an event log and a runtime readout.
- **Sound effects.** Soft synthesized cues for hovering, opening and closing nodes, switching views and pressing buttons (Web Audio, no audio files). The speaker pill next to Motion mutes them.
- **Remembers your view.** The last tab, layout and sound setting come back on the next visit.
- **Boot sequence.** A terminal-style cold start that reports what the scanner found, then the camera dives in.
- **System screen.** An in-app architecture overview for anyone curious how it works.
- **Privacy by construction.** Ordered redaction rules scrub emails, usernames and home paths. The build **fails** if anything personal survives, and MCP headers, env vars and arguments are never read into the output.

![The System screen: a five-stage pipeline, key numbers and engineering notes](docs/screenshots/system.png)

---

## 📦 Installation

Requires Node 18.3+. There are no dependencies to install.

```bash
npm run build:demo   # optional: rebuild the bundled demo brain
npm run build        # scan your own ~/.claude into data.js
npm run open         # build, then open index.html in your browser
npm test             # parser, redaction, MCP and hook secrets, odd config files, graph, health, search, camera, physics, layouts
```

`index.html` opens straight from disk. With no `data.js`, it falls back to the fictional demo brain in [`demo/`](demo/), so a fresh clone works right away.

### Build Options

| Command | Result |
| --- | --- |
| `npm run build` | Your full brain, contents included. `data.js` is git-ignored. |
| `npm run build:public -- --out public/data.js` | Structure, titles and descriptions only, with document contents withheld. Memory titles and descriptions still ship, so read them before you publish. |
| `node scripts/build.mjs --redact my-handle` | Scrub extra words. You can also list them in `redact.local.txt` (git-ignored). |
| `node scripts/build.mjs --home path/to/home --out file.js` | Build from any folder that contains a `.claude` directory. |

### Parked Tools

"Parked" means installed but switched off. I toggle tools with **Toolbox**, my own Claude Code mod that moves skills, mods and MCP servers between on and off locations without uninstalling them. The scanner reads the same state as the Toolbox mod: `~/.claude/skills-disabled/`, `CLAUDE_CODE_PLUGIN_DIRS` and `enabledPlugins` in `settings.json`, `mcpServers` in `~/.claude.json`, and `~/.claude/toolbox/parked-mcp.json`.

---

## 🔭 What You Are Looking At

| | |
| --- | --- |
| **Core** (white sparkle, center) | `~/.claude/CLAUDE.md`, the global instructions loaded into every session. The white cluster around it holds its `##` sections. |
| **Hubs** (labelled; hex badges on the ring in the Orb and Rings views) | One per category: Memory, Notes, Skills, Mods, MCP Servers, Agents, Models, Hooks, Reference. Each takes its category's color and icon. |
| **Memories and notes** (orange, red) | `projects/*/memory/*.md`, the facts Claude saved per project, and `notes/` with its subfolders, as bright points on the orb. |
| **Skills** (amber beads) | Local skills, claude.ai-synced skills and **parked** skills switched off in [Toolbox](#parked-tools), as dots on the orb's sphere and in the Rings map. |
| **Hooks** (teal beads) | Scripts registered under `hooks` in your `settings.json`, in each mod's `hooks/hooks.json` and in each project's `.claude/settings.json`, one per script and grouped by owner, with their events, matchers and timeouts. The commands themselves are never read into the output. Like skills, they are dots on the orb's sphere and in the Rings map. |
| **Models** (pink) | Claude (Fable, Opus, Sonnet, Haiku) plus other popular models (Gemini, Gemma, ChatGPT, Grok, Llama, DeepSeek, Qwen, Mistral and more). A model is **active** when something names it: the default `model` in `settings.json` (linked to the core), the sub-agent default (`CLAUDE_CODE_SUBAGENT_MODEL`), an agent's or skill's `model:` (linked to it), a mention in your instructions, memories, notes, reference or own switched-on skills, or an alias in the free-helpers `helpers/config.json` (FreeLLMAPI hub; only model names are read). The rest show as inactive. Health flags a `model:` that names no known model. |
| **Apps** (blue hex badges) | Mods, marketplace and claude.ai plugins, MCP servers and agents: dots on the orb's sphere and in the Rings map. MCP servers show only a secret-free host or package name. Agents show their model, effort and tools, and the ones a plugin brings carry its name (`plugin:agent`). |
| **Dashed rims** | Parked tools: installed but switched off. They carry no signal pulses. |
| **Solid / dashed lines** | Structure and `[[wikilinks]]` / mentions of a tool inside a document. Faint in the structured layouts, lit when you hover or select. |
| **Dust** | Decorative particles shaped by the layout and colored by the category whose sector they sit in. They aren't clickable. |

<table>
  <tr>
    <td width="62%"><img src="docs/screenshots/data-sheet.png" alt="A selected node with its data sheet: type, status, source file, connections and rendered contents"></td>
    <td width="38%"><img src="docs/screenshots/mobile-sheet.png" alt="The data sheet on a phone as a bottom sheet"></td>
  </tr>
  <tr>
    <td><b>Click any node</b> and the camera flies to it and locks on. A data sheet shows its type, status, source file, connections and rendered contents.</td>
    <td><b>Works on phones</b>, with touch orbit, pinch zoom and a bottom sheet.</td>
  </tr>
</table>

![Skills deck: active local and claude.ai skills next to dashed, parked ones](docs/screenshots/skills.png)

---

## 🪐 Views

| Tab | What it shows |
| --- | --- |
| **3D orbs** | **Orb**: the dotted sphere, made of every item (knowledge, skills, hooks, mods, MCP servers, agents) as evenly spread dots (named on hover) topped up with decorative dust, with the category hubs as hex badges on one orbit ring. **Neural**: the original force-directed 3D graph. |
| **2D map** | **Force**, **Circle**, **Hex** (honeycomb tiles) and **Rings** (the flat twin of the orb: every item takes a dot of the dotted rows in its colored wedge, slowly replacing the filler dots as you add more; parked or unused items sit in the faint outer rim, category hubs as hex badges on the outer ring, names on hover). Drag pans. |
| **Timeline** | One lane per category, placed by last-modified date. Recent weeks get more room than old months. |
| **Skills** | A deck of every skill ranked by size, with its rough token cost when used, its active/parked state, and what all their names and descriptions cost in every session. |
| **Applications** | MCP servers, mods, agents and hooks as hex tiles. Agents show which model runs them, and their folder or plugin. |
| **Health** | What to tidy in `~/.claude`, grouped by problem, with a one-line fix and a prompt to copy for each group. Click a card to open the file. |

The chrome stays minimal: tab pills, search, a Motion toggle with a speed slider, and zoom controls. **Menu** opens a drawer with telemetry, channels, the activity chart, the event log and the runtime readout.

![Rings view: every item as a dot in colored wedges, with the category hubs on the outer ring](docs/screenshots/rings.png)

![Timeline view: one lane per category, nodes placed by last-modified date](docs/screenshots/timeline.png)

![Health tab: a clean score, then groups of things to tidy, each with a one-line fix, a copy button and cards that open the file](docs/screenshots/health.png)

---

## ⚙️ How It Works

```
~/.claude ──► scripts/build.mjs ──► redaction guard ──► data.js ──► js/layouts.js ──► js/renderer.js
  files        scan + link graph     scrub, then         window.     orb, rings, hex,  Canvas 2D:
               (frontmatter,         refuse to write     BRAIN       timeline + dust   morphing dust,
               wikilinks, mentions)  on any leak                     js/engine.js      glow sprites,
                                                                     physics, camera   hex badges
```

| Piece | What it does |
| --- | --- |
| [`scripts/lib/sources.mjs`](scripts/lib/sources.mjs) | One scanner per source (CLAUDE.md, memory, notes, skills, mods, plugins, agents, MCP, reference). It reads on/off state from the same places as the Toolbox mod. |
| [`scripts/lib/graph.mjs`](scripts/lib/graph.mjs) | Node/link registry with de-duplication and cross-link resolution: `[[wikilinks]]`, relative `.md` links, and name mentions with context rules so plain words like "review" don't create false links. |
| [`scripts/lib/health.mjs`](scripts/lib/health.mjs) | Read-only health checks over the finished graph (copies, unindexed memories, broken links, missing descriptions, stale files and more), plus the prompt that asks Claude Code to fix each kind. |
| [`scripts/lib/redact.mjs`](scripts/lib/redact.mjs) | Ordered scrub rules (emails, then home paths in Windows/Git Bash/POSIX forms, then encoded project folders, then whole-word usernames) plus the final leak check. |
| [`js/layouts.js`](js/layouts.js) | Target positions for each structured layout (orb, circle, hex, rings, timeline), plus the seeded dust cloud and captions that go with it. Pure math, so the tests run it. |
| [`js/glyphs.js`](js/glyphs.js) | Line icons for tool badges, picked from a tool's name with a per-type fallback. |
| [`js/engine.js`](js/engine.js) | The d3-force model rebuilt for 3D (with a flat mode for the 2D force map): many-body repulsion, Hooke springs with degree bias, gravity, soft collisions and alpha cooling. Also an orbit camera where every property eases toward a goal. |
| [`js/renderer.js`](js/renderer.js) | Starfield, the dust cloud (morphed point by point and batched by color and brightness), synapses with travelling pulses, glowing knowledge nodes, hex and bead badges, and the sparkle core. Glows, badges and icons are pre-rendered once and stamped with additive blending. Labels are placed greedily with overlap culling. |
| [`js/sfx.js`](js/sfx.js) | Sound effects synthesized with Web Audio: enveloped tones (a note per node type) and a filtered-noise whoosh for view changes. Silent until the first click, as browsers require. |
| [`js/search.js`](js/search.js) | Word search over titles, descriptions, projects and text, with the line to show for each result. Pure functions, so the tests run it. |
| [`js/app.js`](js/app.js) | HUD wiring: views and layouts, pointer and touch input, data sheet with copy buttons, skills, apps and health decks, menu drawer, filters, search, activity chart, boot sequence. |

**Performance notes.** Nodes and links are created with one fixed shape so V8 keeps property access monomorphic, which made the physics loop about 7x faster. Sprites replace per-frame gradients, stars and dust are batched by color and brightness into a few dozen fills per frame, and the HUD skips `backdrop-filter`, since a blur over a live canvas halves the frame rate.

---

## ❓ FAQ

**Does it upload my Claude Code memory anywhere?** No. The build runs locally and writes `data.js` next to `index.html`, and `data.js` is git-ignored. The page makes no network requests besides fonts and the two pinned markdown libraries.

**What does it read from `~/.claude`?** `CLAUDE.md`, `projects/*/memory/*.md`, notes, reference files, skills (local, claude.ai-synced and parked), plugins and mods, sub-agents, and the MCP server list from `~/.claude.json`. MCP headers, env vars and arguments are never read into the output.

**Can I share my brain publicly?** Use `npm run build:public`, which keeps structure, titles and descriptions but withholds document contents. Read the output first; memory titles still ship.

**Does it need a GPU or WebGL?** No. It renders with Canvas 2D and works on phones.

---

## 🚀 Development

Run the tests with `npm test`, and rebuild the bundled demo brain with `npm run build:demo`.

### Tech Stack

Vanilla JavaScript (ES2022), Canvas 2D, Node.js. The browser loads only [marked](https://marked.js.org/) and [DOMPurify](https://github.com/cure53/DOMPurify) (pinned versions from cdnjs, with Subresource Integrity hashes) to render markdown safely. There's no framework, bundler or build step for the page itself. Built with Claude Code.

---

## 📁 Project Structure

```
index.html            HUD markup and the System screen
css/style.css         HUD styling (desktop, tablet, phone)
js/layouts.js         orb, circle, hex, rings and timeline layouts + dust
js/glyphs.js          badge icons
js/engine.js          3D physics + orbit camera (no dependencies)
js/renderer.js        Canvas 2D renderer
js/sfx.js             synthesized sound effects
js/search.js          word search and matching lines
js/app.js             HUD wiring and interaction
scripts/build.mjs     CLI entry: scan, redact, leak-check, write data.js
scripts/lib/          text helpers, redaction, graph, scanners
demo/ada/.claude      a fictional Claude home used by the demo and the tests
demo/data.js          the demo brain, built from it
test/                 node:test suites
docs/screenshots/     the images in this README
```

---

## 📄 License

[MIT](LICENSE) © Abdul Hadi Khan · [GitHub](https://github.com/AbdulDevHub) · [LinkedIn](https://www.linkedin.com/in/abdul-hadi-khan)
