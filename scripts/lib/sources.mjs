// Scanners: each one reads one part of ~/.claude and adds it to the graph.
// Active and parked (switched-off) tools are both included; `active: false` marks the parked ones.
// The on/off sources match the Toolbox mod: skills-disabled/, CLAUDE_CODE_PLUGIN_DIRS,
// settings.enabledPlugins, ~/.claude.json mcpServers and toolbox/parked-mcp.json.
import { join, basename, dirname } from 'node:path';
import { existsSync, openSync, readSync, closeSync } from 'node:fs';
import { read, readJson, objectOr, ls, lsMarkdown, isDir, mtime, modifiedAt, titleCase, firstHeading, frontmatter, escapeRegExp, encodePath, modelFamily, MODEL_CATALOG, catalogModel } from './text.mjs';
import { MENTION_SOURCES } from './graph.mjs';

const NOT_MODS = new Set(['cache', 'data', 'marketplaces', 'store', 'synced']);
const HUBS = { memory: 'Memory', notes: 'Notes', skill: 'Skills', mod: 'Mods', agent: 'Agents', model: 'Models', mcp: 'MCP Servers', hook: 'Hooks', reference: 'Reference' };

/** `~/.claude/...` display path for a file under the Claude folder. */
const tilde = (ctx, path) => `~/.claude/${path.slice(ctx.claude.length + 1).replace(/\\/g, '/')}`;
const lineCount = (text) => (text ? text.trimEnd().split('\n').length : 0);
const normalizePath = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

export function scanAll(g, ctx) {
  ctx.projects = projectList(ctx);
  scanCore(g, ctx);
  for (const [key, label] of Object.entries(HUBS)) {
    g.addNode(`hub:${key}`, { label, type: 'hub', desc: `Every ${label.toLowerCase().replace(/s$/, '')} in the brain` });
    g.link('core', `hub:${key}`);
  }
  scanMemory(g, ctx);
  scanNotes(g, ctx);
  scanSkills(g, ctx);
  scanMods(g, ctx);
  scanAgents(g, ctx);
  scanMcp(g, ctx);
  scanHooks(g, ctx);
  scanReference(g, ctx);
  scanModels(g, ctx);
  pruneEmptyHubs(g);
  g.resolveCrossLinks();
}

// ---------- CLAUDE.md: the core and one node per "## " section ----------
function scanCore(g, ctx) {
  const path = join(ctx.claude, 'CLAUDE.md');
  const text = existsSync(path) ? read(path) : '';
  const when = text ? mtime(path) : 0;
  g.addNode('core', { label: 'Claude', type: 'core', file: '~/.claude/CLAUDE.md', body: text, lines: lineCount(text), mtime: when, desc: 'Global instructions loaded into every session' });
  for (const part of text.split(/(?:^|\n)(?=## )/).filter((p) => p.startsWith('## '))) {
    const heading = part.match(/^## (.+)/)[1].trim();
    const id = g.addNode(`section:${heading}`, {
      label: heading.replace(/\s*\(.*\)$/, ''), type: 'section', file: '~/.claude/CLAUDE.md', body: part, mtime: when,
      desc: 'Section of the global instructions',
    });
    g.link('core', id);
    g.register(id, { text: part });
  }
}

// ---------- projects/*/memory: one hub per project, one node per memory file ----------
const LOCATION_DIRS = /^((?:Documents|Downloads|OneDrive|Desktop)-)+/i;
const CONTAINER_DIRS = /^((?:Coding-Projects|Code|Projects|Documents|Downloads|OneDrive|Desktop|repos|src|dev)-)+/i;
/**
 * A readable name from an encoded folder key: "OneDrive-Documents-CSC384-A2" -> "CSC384 A2" drops the folders that
 * only hold projects. The encoding turns both "/" and "-" into "-", so "Shop-web" could be Shop/web or a project of its
 * own; only keys in `parents`, known to be folders that hold other projects, are dropped from the front.
 */
export function projectLabel(key, parents = []) {
  if (/scratch/i.test(key)) return 'Scratch Session';
  const parent = parents.filter((k) => key.startsWith(`${k}-`)).sort((a, b) => b.length - a.length)[0];
  const rest = parent ? key.slice(parent.length + 1) : key.replace(parents.includes(key) ? LOCATION_DIRS : CONTAINER_DIRS, '');
  return rest.replace(/-+/g, ' ').trim() || 'Home';
}

/** The working folder a project's newest session log names, or null. Only the first 64 KB of that log are read. */
function sessionFolder(projectDir) {
  const logs = ls(projectDir).filter((f) => f.endsWith('.jsonl')).map((f) => join(projectDir, f));
  if (!logs.length) return null;
  const newest = logs.reduce((a, b) => (mtime(a) >= mtime(b) ? a : b));
  try {
    const fd = openSync(newest, 'r'), buf = Buffer.alloc(65536);
    const head = buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString('utf8');
    closeSync(fd);
    const m = head.match(/"cwd":"((?:[^"\\]|\\.)*)"/);
    return m ? JSON.parse(`"${m[1]}"`) : null;
  } catch { return null; }
}

const up = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
/** Every folder under ~/.claude/projects as { dir, key, label, cwd }. `key` is the folder name without the home part. */
function projectList(ctx) {
  const root = join(ctx.claude, 'projects');
  const homePart = new RegExp(`^(?:[a-z]-)?-(?:Users|home)-${escapeRegExp(encodePath(ctx.userName))}(-|$)`, 'i');
  const list = ls(root).filter((d) => isDir(join(root, d))).map((dir) => ({ dir, key: dir.replace(homePart, ''), cwd: sessionFolder(join(root, dir)) }));
  for (const p of list) {
    // The session's own folder gives the exact name. It can be a subfolder, so walk up to the one this project is named after.
    let at = p.cwd ? p.cwd.replace(/\\/g, '/').replace(/\/+$/, '') : '';
    while (at.includes('/') && encodePath(at).toLowerCase() !== p.dir.toLowerCase()) at = up(at);
    p.folder = at.includes('/') ? at : '';
  }
  // Folders that really hold another project, going by those paths. They name the projects whose logs are gone.
  const holders = new Set();
  for (const p of list) for (let at = up(p.folder); at.includes('/'); at = up(at)) holders.add(encodePath(at).toLowerCase());
  const parents = list.filter((p) => p.key && holders.has(p.dir.toLowerCase())).map((p) => p.key);
  for (const p of list) {
    const name = p.key && !/scratch/i.test(p.key) ? p.folder.slice(p.folder.lastIndexOf('/') + 1).replace(/[-_]+/g, ' ').trim() : '';
    p.label = name || projectLabel(p.key, parents);
  }
  return list;
}

function scanMemory(g, ctx) {
  for (const { dir, key, label } of ctx.projects) {
    const memDir = join(ctx.claude, 'projects', dir, 'memory');
    const files = lsMarkdown(memDir);
    if (!files.length) continue;
    // "*" stands for the home part of the folder name, which is never shown, so the path still works as a pattern.
    const shown = `~/.claude/projects/${key === dir ? '' : '*'}${key}/memory`;
    const indexPath = join(memDir, 'MEMORY.md');
    const indexText = existsSync(indexPath) ? read(indexPath) : '';
    const titles = new Map([...indexText.matchAll(/\[([^\]]+)\]\(([^)]+\.md)\)/g)].map((m) => [m[2], m[1]]));
    const projId = g.addNode(`project:${key}`, {
      label, type: 'project', file: `${shown}/MEMORY.md`, body: indexText, lines: lineCount(indexText),
      mtime: indexText ? mtime(indexPath) : 0, desc: `Memory index for ${label}`,
    });
    g.link('hub:memory', projId);
    if (indexText) g.register(projId, { path: indexPath, text: indexText, dir: memDir, scope: dir });

    for (const f of files.filter((f) => f !== 'MEMORY.md')) {
      const path = join(memDir, f);
      const { meta, body } = frontmatter(read(path));
      const slug = meta.name || f.replace(/\.md$/, '');
      const id = g.addNode(`memory:${key}/${slug}`, {
        label: titles.get(f) || titleCase(slug), type: 'memory', sub: meta.metadata?.type || meta.type || undefined,
        project: label, file: `${shown}/${f}`, body, mtime: modifiedAt(meta, path), desc: meta.description,
      });
      g.link(projId, id);
      g.register(id, { path, slugs: [slug, f.replace(/\.md$/, '')], text: body, dir: memDir, scope: dir });
    }
  }
}

// ---------- notes/: cross-project notes hanging off INDEX.md ----------
function scanNotes(g, ctx) {
  const dir = join(ctx.claude, 'notes');
  const files = lsMarkdown(dir);
  const hasIndex = files.includes('INDEX.md');
  for (const f of files) {
    const path = join(dir, f);
    const text = read(path);
    const isIndex = f === 'INDEX.md';
    const id = g.addNode(isIndex ? 'note:index' : `note:${f.replace(/\.md$/, '')}`, {
      label: isIndex ? 'Notes Index' : firstHeading(text) || titleCase(f.replace(/\.md$/, '')), type: 'note',
      file: `~/.claude/notes/${f}`, body: text, mtime: mtime(path), desc: isIndex ? 'Index of cross-project notes' : undefined,
    });
    g.register(id, { path, slugs: [f.replace(/\.md$/, '')], text, dir });
  }
  for (const n of [...g.nodes.values()]) if (n.type === 'note' && n.id !== 'note:index') g.link(hasIndex ? 'note:index' : 'hub:notes', n.id);
  g.link('hub:notes', 'note:index');
  scanDocFolders(g, ctx, dir, { hub: 'hub:notes', type: 'note', prefix: 'note', group: 'notes' });
}

// Subfolders of notes/ and reference/ become a group with a node per file. A big reference folder (an installed pack
// of rules, say) becomes a single node listing its files, so it doesn't drown out what you wrote yourself.
const PACK_SIZE = 25;
function scanDocFolders(g, ctx, root, { hub, type, prefix, group }) {
  for (const folder of ls(root).filter((d) => !d.startsWith('.') && isDir(join(root, d)))) {
    const files = markdownFiles(join(root, folder), `${folder}/`);
    if (!files.length) continue;
    const label = titleCase(folder);
    if (type === 'reference' && files.length > PACK_SIZE) {
      const path = join(root, folder);
      const newest = Math.max(...files.map((f) => mtime(f.path)));
      const shown = files.slice(0, 200).map((f) => `- ${f.rel.slice(folder.length + 1)}`).join('\n');
      const id = g.addNode(`${prefix}:${folder}/`, {
        label, type, sub: `pack of ${files.length}`, file: tilde(ctx, path), mtime: newest,
        desc: `A folder of ${files.length} documents, shown as one`, body: `# ${label}\n\n${shown}\n`,
      });
      g.link(hub, id);
      g.register(id, { slugs: [folder], weak: true });
      for (const f of files) g.register(id, { path: f.path, slugs: [basename(f.path, '.md'), f.rel.replace(/\.md$/, '')], weak: true }); // links to a file in it lead here
      continue;
    }
    const parent = files.length === 1 ? hub : addGroup(g, hub.slice(4), `${group}-${folder}`, label, `Documents in ${type === 'note' ? 'notes' : 'reference'}/${folder}`);
    for (const { path, rel } of files) {
      const text = read(path);
      const { meta, body } = frontmatter(text);
      const slug = basename(path, '.md');
      const id = g.addNode(`${prefix}:${rel.replace(/\.md$/, '')}`, {
        label: firstHeading(body) || titleCase(slug), type, sub: folder, file: tilde(ctx, path), body, mtime: modifiedAt(meta, path), desc: meta.description,
      });
      g.link(parent, id);
      g.register(id, { path, slugs: [slug, rel.replace(/\.md$/, '')], text: body, dir: dirname(path) }); // [[plan]] or [[folder/plan]]
    }
  }
}

// ---------- skills: local (on), skills-disabled (parked) and claude.ai-synced ----------
function addGroup(g, hub, key, label, desc) {
  const id = g.addNode(`group:${key}`, { label, type: 'group', desc });
  g.link(`hub:${hub}`, id);
  return id;
}

function addSkill(g, ctx, group, { name, path, active, sub, desc }) {
  const exists = Boolean(path) && existsSync(path);
  const { meta, body } = frontmatter(exists ? read(path) : '');
  // `skillOverrides` in settings.json (the /skills menu) can switch a skill off or hide it from Claude.
  const override = objectOr(ctx.settings.skillOverrides)[meta.name || name] ?? objectOr(ctx.settings.skillOverrides)[name];
  if (override === 'off') active = false;
  const id = g.addNode(`skill:${meta.name || name}`, {
    label: meta.name || name, type: 'skill', sub, active, model: meta.model,
    manual: meta['disable-model-invocation'] === 'true' || override === 'user-invocable-only' || undefined, // you can run it, Claude isn't told about it
    file: exists ? tilde(ctx, path) : undefined, body: body || desc || '', mtime: exists ? mtime(path) : undefined,
    desc: meta.description || desc,
  });
  g.link(group, id);
  g.register(id, { slugs: [name] });
  return id;
}

function scanSkills(g, ctx) {
  ctx.skillDocs = []; // { id, text } of your own switched-on skills, for scanModels
  const sets = [
    { dir: join(ctx.claude, 'skills'), key: 'skills-local', label: 'Local skills', active: true, desc: 'Skills loaded into every session' },
    { dir: join(ctx.claude, 'skills-disabled'), key: 'skills-parked', label: 'Parked skills', active: false, desc: 'Installed but switched off in Toolbox' },
  ];
  for (const set of sets) {
    const names = ls(set.dir).filter((d) => d !== 'synced' && !d.startsWith('.') && existsSync(join(set.dir, d, 'SKILL.md')));
    if (!names.length) continue;
    const group = addGroup(g, 'skill', set.key, set.label, set.desc);
    for (const d of names) {
      const id = addSkill(g, ctx, group, { name: d, path: join(set.dir, d, 'SKILL.md'), active: set.active, sub: set.active ? 'local' : 'parked' });
      if (g.nodes.get(id).active !== false) ctx.skillDocs.push({ id, text: lsMarkdown(join(set.dir, d)).map((f) => read(join(set.dir, d, f))).join('\n') });
    }
  }

  // claude.ai skills synced down by the desktop app: skills/synced/<bucket>/manifest.json
  const syncedRoot = join(ctx.claude, 'skills', 'synced');
  const synced = ls(syncedRoot).filter((b) => !b.startsWith('.')).flatMap((bucket) => {
    const skills = objectOr(readJson(join(syncedRoot, bucket, 'manifest.json'))).skills;
    return (Array.isArray(skills) ? skills : []).filter((s) => typeof s?.name === 'string' && s.name).map((s) => ({ ...s, bucket }));
  });
  if (synced.length) {
    const group = addGroup(g, 'skill', 'skills-cloud', 'claude.ai skills', 'Synced from the claude.ai account');
    for (const s of synced) {
      addSkill(g, ctx, group, { name: s.name, path: join(syncedRoot, s.bucket, s.name, 'SKILL.md'), active: true, sub: 'claude.ai', desc: s.description });
    }
  }
}

/** Splits a CLAUDE_CODE_PLUGIN_DIRS value: ';' on Windows (or when a drive letter appears), ':' otherwise. */
export function splitPluginDirs(raw) {
  if (typeof raw !== 'string') return [];
  const sep = raw.includes(';') || /(^|;)[A-Za-z]:[\\/]/.test(raw) ? ';' : ':';
  return raw.split(sep).map((p) => p.trim()).filter(Boolean);
}

/**
 * Synced plugin folders as Map(name -> path). An updated plugin lands in `<name>~g<number>` and the old folder can
 * stay behind, so that ending is dropped and the highest number wins (no ending counts as 0).
 */
function syncedPlugins(root) {
  const newest = new Map();
  for (const bucket of ls(root).filter((b) => !b.startsWith('.'))) {
    for (const folder of ls(join(root, bucket))) {
      const path = join(root, bucket, folder);
      if (!existsSync(join(path, '.claude-plugin', 'plugin.json'))) continue;
      const [, name, number = 0] = folder.match(/^(.+?)(?:~g(\d+))?$/);
      if (!newest.has(name) || Number(number) > newest.get(name).number) newest.set(name, { path, number: Number(number) });
    }
  }
  return new Map([...newest].map(([name, { path }]) => [name, path]));
}

// ---------- mods: local plugin folders + marketplace plugins ----------
function scanMods(g, ctx) {
  const pluginsDir = join(ctx.claude, 'plugins');
  const raw = objectOr(ctx.settings.env).CLAUDE_CODE_PLUGIN_DIRS;
  const onDirs = splitPluginDirs(raw).map(normalizePath);
  // A full-path match (what Claude Code uses), or a `/plugins/<name>` suffix so a copied or relocated
  // home folder (like the demo) still resolves. Trade-off: two plugin folders with the same name both count as on.
  const isOn = (dir, d) => onDirs.some((p) => p === normalizePath(dir) || p.endsWith(`/plugins/${d.toLowerCase()}`));

  ctx.modRoots = []; // { id, root, label, slug, active } for scanHooks
  const local = ls(pluginsDir).filter((d) => !NOT_MODS.has(d) && existsSync(join(pluginsDir, d, '.claude-plugin', 'plugin.json')));
  if (local.length) {
    const group = addGroup(g, 'mod', 'mods-local', 'Local mods', 'Hand-built Claude Code mods');
    for (const d of local) {
      const dir = join(pluginsDir, d);
      const manifestPath = join(dir, '.claude-plugin', 'plugin.json');
      const manifest = readJson(manifestPath, null);
      if (!manifest) { console.warn(`  skipped mod ${d}: unreadable plugin.json`); continue; }
      const name = manifest.name || d;
      const readme = join(dir, 'README.md');
      const id = g.addNode(`mod:${name}`, {
        label: titleCase(name), type: 'mod', sub: 'local', version: manifest.version,
        active: name === 'toolbox' || isOn(dir, d), // Toolbox is the switch itself, so it is always on
        file: `~/.claude/plugins/${d}`, desc: manifest.description,
        body: existsSync(readme) ? read(readme) : `# ${titleCase(name)}\n\n${manifest.description || ''}`,
        mtime: mtime(existsSync(readme) ? readme : manifestPath),
      });
      g.link(group, id);
      g.register(id, { path: manifestPath, slugs: [name] });
      ctx.modRoots.push({ id, root: dir, label: titleCase(name), slug: name, active: g.nodes.get(id).active });
    }
  }

  // Plugins synced from the claude.ai account (`name@synced`) have no install record: plugins/synced/<bucket>/<name>/.
  // They are on unless settings say false, so ones without an entry are added here.
  const syncedRoots = syncedPlugins(join(pluginsDir, 'synced'));
  const enabled = new Map(Object.entries(objectOr(ctx.settings.enabledPlugins)));
  for (const [name, root] of syncedRoots) {
    if (!enabled.has(`${name}@synced`)) enabled.set(`${name}@synced`, objectOr(readJson(join(root, '.claude-plugin', 'plugin.json'))).defaultEnabled !== false);
  }
  if (enabled.size) {
    const installed = objectOr(objectOr(readJson(join(pluginsDir, 'installed_plugins.json'))).plugins);
    const isSynced = (key) => key.endsWith('@synced');
    const keys = [...enabled.keys()];
    const market = keys.some((k) => !isSynced(k)) && addGroup(g, 'mod', 'mods-plugins', 'Marketplace plugins', 'Installed from plugin marketplaces');
    const cloud = keys.some(isSynced) && addGroup(g, 'mod', 'mods-cloud', 'claude.ai plugins', 'Synced from the claude.ai account');
    for (const [key, isOn] of enabled) {
      const [name, marketplace = 'a marketplace'] = key.split('@');
      const synced = isSynced(key), group = synced ? cloud : market;
      const origin = synced ? 'From your claude.ai account.' : `From the \`${marketplace}\` marketplace.`;
      const root = synced ? syncedRoots.get(name) : installed[key]?.[0]?.installPath;
      const manifest = root ? readJson(join(root, '.claude-plugin', 'plugin.json')) : {};
      const readme = root ? join(root, 'README.md') : '';
      const id = g.addNode(`mod:${name}`, {
        label: titleCase(name), type: 'mod', sub: synced ? 'claude.ai' : 'plugin', active: isOn === true, version: manifest.version || installed[key]?.[0]?.version,
        desc: manifest.description || (synced ? 'Plugin from your claude.ai account' : `Plugin from ${marketplace}`),
        body: readme && existsSync(readme) ? read(readme) : `# ${titleCase(name)}\n\n${origin}\n\n${manifest.description || ''}`,
        mtime: Date.parse(installed[key]?.[0]?.lastUpdated || '') || undefined,
      });
      g.link(group, id);
      g.register(id, { slugs: [name] });
      if (root && isDir(root)) ctx.modRoots.push({ id, root, label: titleCase(name), slug: name, active: isOn === true });
    }
  }
}

// ---------- agents/**/*.md: sub-agents ----------
/** Every .md under a folder and its subfolders, as { path, rel, folder }. */
function markdownFiles(dir, rel = '', depth = 0) {
  const out = [];
  for (const f of ls(dir)) {
    if (f.startsWith('.') || f === 'node_modules') continue;
    const path = join(dir, f);
    if (isDir(path)) { if (depth < 6) out.push(...markdownFiles(path, `${rel}${f}/`, depth + 1)); }
    else if (f.endsWith('.md') && existsSync(path)) out.push({ path, rel: rel + f, folder: rel.replace(/\/$/, '') });
  }
  return out;
}

/** A short tools line: "Read, playwright (3), github (all)" or "All tools except Write". MCP tools are counted per server. */
export function agentTools(meta) {
  const denied = toolList(meta.disallowedTools);
  return (toolList(meta.tools) || 'All tools') + (denied ? ` except ${denied}` : '');
}
function toolList(value) {
  const names = (typeof value === 'string' ? value : '').replace(/^\[|\]$/g, '').split(',').map((t) => t.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
  const servers = new Map(), out = [];
  for (const t of names) {
    const [, server, tool] = t.match(/^mcp__(.+?)(?:__(.+))?$/) || [];
    if (!server) out.push(t);
    else if (server === '*') out.push('every MCP tool');
    else if (!tool || tool === '*') servers.set(server, 'all'); // the whole server
    else if (servers.get(server) !== 'all') servers.set(server, (servers.get(server) || 0) + 1);
  }
  for (const [server, n] of servers) out.push(`${server} (${n})`);
  return out.join(', ');
}

// Your own agents plus the ones plugins bring. Claude Code loads agents from every subfolder, and any .md there that
// starts with `---` frontmatter counts as one; kit files (READMEs, templates) without it are skipped, like Claude Code does.
function scanAgents(g, ctx) {
  const subDefault = objectOr(ctx.settings.env).CLAUDE_CODE_SUBAGENT_MODEL; // used by agents that name no model
  const subEffort = objectOr(ctx.settings.env).CLAUDE_CODE_SUBAGENT_EFFORT; // and by agents that name no effort
  const sources = [{ root: join(ctx.claude, 'agents') }, ...ctx.modRoots.map((mod) => ({ root: join(mod.root, 'agents'), mod }))]
    .map((s) => ({ ...s, files: markdownFiles(s.root).map((f) => ({ ...f, text: read(f.path) })).filter((f) => f.text.startsWith('---')) }))
    .filter((s) => s.files.length);
  const groups = {};
  if (sources.some((s) => s.mod)) {
    if (sources.some((s) => !s.mod)) groups.you = addGroup(g, 'agent', 'agents-yours', 'Your agents', 'Agents in ~/.claude/agents');
    groups.mod = addGroup(g, 'agent', 'agents-plugins', 'Plugin agents', 'Agents that installed mods and plugins bring');
  }
  for (const { mod, files } of sources) {
    for (const { path, rel, folder, text } of files) {
      const { meta, body } = frontmatter(text);
      const own = meta.name || basename(path, '.md');
      const name = mod ? [mod.slug, ...folder.split('/').filter(Boolean), own].join(':') : own; // the name Claude Code calls a plugin's agent by
      const inClaude = normalizePath(path).startsWith(`${normalizePath(ctx.claude)}/`);
      const id = g.addNode(`agent:${name}`, {
        label: name, type: 'agent', sub: folder || undefined, from: mod ? `${mod.label} mod` : undefined, file: inClaude ? tilde(ctx, path) : undefined,
        body, mtime: mtime(path), desc: meta.description, model: meta.model || subDefault, defaultModel: !meta.model && subDefault ? true : undefined, effort: meta.effort || subEffort, tools: agentTools(meta),
        active: mod ? mod.active : true,
      });
      g.link(groups[mod ? 'mod' : 'you'] || 'hub:agent', id);
      if (mod) g.link(mod.id, id, 'link');
      g.register(id, { path, slugs: [name, ...(mod ? [] : [own])] });
    }
  }
}

// ---------- MCP servers: live (~/.claude.json) and parked (toolbox/parked-mcp.json) ----------
/** A short, secret-free summary of where a server lives. Headers, env and tokens are never read. */
export function mcpEndpoint(config) {
  if (config.url) {
    try { return { transport: config.type || 'http', endpoint: new URL(config.url).host }; } catch { return { transport: config.type || 'http', endpoint: 'remote' }; }
  }
  const args = (config.args || []).map(String);
  const runner = basename(String(config.command || '')).replace(/\.(cmd|exe)$/i, '').toLowerCase();
  const isPackage = (a) => /^(@[\w.-]+\/)?[\w.-]+(@[\w.^~-]+)?$/.test(a);
  const fromModules = args.map((a) => a.replace(/\\/g, '/').match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]).find(Boolean);
  // npx/uvx/bunx: the package is the first plain argument that is not the value of an unknown flag
  // (so `npx --api-key abc pkg` never shows "abc"). Later args such as connection strings are never shown.
  const BOOLEAN_FLAGS = new Set(['-y', '--yes', '-q', '--quiet']);
  const fromRunner = ['npx', 'bunx', 'uvx', 'pnpx'].includes(runner)
    ? args.find((a, i) => !a.startsWith('-') && isPackage(a) && (i === 0 || !args[i - 1].startsWith('-') || BOOLEAN_FLAGS.has(args[i - 1])))
    : undefined;
  return { transport: 'stdio', endpoint: fromModules || fromRunner || runner || 'local' };
}

function scanMcp(g, ctx) {
  const live = objectOr(objectOr(readJson(join(ctx.home, '.claude.json'))).mcpServers);
  const parked = objectOr(readJson(join(ctx.claude, 'toolbox', 'parked-mcp.json')));
  const servers = [
    ...Object.entries(live).map(([name, config]) => ({ name, config, active: true })),
    ...Object.entries(parked).filter(([name]) => !(name in live)).map(([name, config]) => ({ name, config, active: false })),
  ];
  for (const { name, config, active } of servers) {
    const { transport, endpoint } = mcpEndpoint(config || {});
    const id = g.addNode(`mcp:${name}`, {
      label: name, type: 'mcp', sub: transport, active, desc: `${transport.toUpperCase()} server · ${endpoint}`,
      body: `# ${name}\n\n| | |\n|---|---|\n| Transport | ${transport} |\n| Endpoint | \`${endpoint}\` |\n| Status | ${active ? 'Live' : 'Parked by Toolbox'} |\n`,
    });
    g.link('hub:mcp', id);
    g.register(id, { slugs: [name] });
  }
  const env = objectOr(ctx.settings.env);
  if (servers.length || Object.keys(env).length) {
    g.link('hub:mcp', g.addNode('mcp:claude.ai-connectors', {
      label: 'claude.ai connectors', type: 'mcp', sub: 'connectors', active: env.ENABLE_CLAUDEAI_MCP_SERVERS !== 'false',
      desc: 'Every connector on the claude.ai account (Gmail, Calendar, Drive, Docs…)',
      body: '# claude.ai connectors\n\nRemote MCP servers attached to the claude.ai account and shared with Claude Code.',
    }));
  }
}

// ---------- hooks: settings.json "hooks", one node per script ----------
// Commands can carry tokens and flags, so they are never emitted: only the script's name, its events,
// matchers, timeout and async flag, and the script's own leading comment as a description.
const SCRIPT_RE = /(?:"([^"]+\.(?:mjs|cjs|js|ts|ps1|py|sh|bat|cmd|exe))"|'([^']+\.(?:mjs|cjs|js|ts|ps1|py|sh|bat|cmd|exe))'|([^\s"']+\.(?:mjs|cjs|js|ts|ps1|py|sh|bat|cmd|exe)))(?=$|[\s"'])/i;

/**
 * The script a hook command runs, as { name, path }, or null for inline commands.
 * `path` is absolute (it may not exist), or null when it depends on an env var or the working
 * directory ($CLAUDE_PROJECT_DIR, ${CLAUDE_PLUGIN_ROOT}, ./x.sh), so it can't be checked from here.
 */
export function hookScript(command, home, vars = {}) {
  // Known roots (a mod's ${CLAUDE_PLUGIN_ROOT}, a project's $CLAUDE_PROJECT_DIR) are filled in first so their scripts can be checked.
  let cmd = String(command || '');
  for (const [k, v] of Object.entries(vars)) {
    if (!v) continue;
    const val = v.replace(/\\/g, '/'), ref = `(?:\\$\\{${k}\\}|\\$${k}\\b|%${k}%)`;
    // "$VAR"/rest (the documented form) becomes one quoted path, so a value with spaces stays in one piece.
    cmd = cmd.replace(new RegExp(`"${ref}"(/[^\\s"']*)`, 'g'), (_, rest) => `"${val}${rest}"`).replace(new RegExp(ref, 'g'), val);
  }
  const m = cmd.match(SCRIPT_RE);
  if (!m) return null;
  const token = cmd.slice(0, m.index).split(/\s/).pop() + m[0]; // the whole word, including any $VAR prefix glued to it
  const homeFwd = home.replace(/\\/g, '/');
  let p = (m[1] || m[2] || m[3]).replace(/\\/g, '/');
  p = p.replace(/^(~|\$HOME|\$\{HOME\}|%USERPROFILE%)(?=\/)/i, homeFwd);
  const resolvable = !/[$%]/.test(p) && !/[$%]/.test(token.replace(/^["']?(~|\$HOME|\$\{HOME\}|%USERPROFILE%)/i, '')) && /^([a-z]:)?\//i.test(p);
  let name = basename(p).replace(/\.[^.]+$/, '');
  // Generic entry points (helper.mjs, index.js) inside ~/.claude are named after their folder instead.
  // Only there: outside it, a parent folder can be a username.
  const inClaude = p.toLowerCase().startsWith(`${homeFwd}/.claude/`.toLowerCase());
  if (inClaude && /^(helper|helpers|index|main|run|cli|hook|script)$/i.test(name) && basename(dirname(p))) name = basename(dirname(p));
  return { name, path: resolvable ? p : null };
}

/** First comment sentence of a script (after a shebang), for its description. */
function scriptSummary(text) {
  const lines = text.split('\n').filter((l) => !l.startsWith('#!')).slice(0, 12);
  const comment = [];
  for (const l of lines) {
    const m = l.match(/^\s*(?:\/\/|#|<#|\*|\/\*\*?)\s?(.*?)\s*(?:#>|\*\/)?$/);
    if (!m) break;
    if (m[1]) comment.push(m[1]);
    else if (comment.length) break;
  }
  const text1 = comment.join(' ').replace(/^\.SYNOPSIS\s*/i, '');
  return text1.split(/(?<=\.)\s/)[0].slice(0, 200) || undefined;
}

/** Project folders Claude Code has worked in that still exist. */
function projectFolders(ctx) {
  const out = new Map();
  for (const { cwd, key, label } of ctx.projects) {
    if (!cwd || normalizePath(cwd) === normalizePath(ctx.home) || !isDir(cwd) || out.has(normalizePath(cwd))) continue;
    out.set(normalizePath(cwd), { dir: cwd, label, slug: key });
  }
  return [...out.values()];
}

/** Every place hooks are registered: your settings.json, each mod's hooks/hooks.json, and each project's .claude/settings*.json. */
function hookSources(ctx) {
  const sources = [{ hooks: ctx.settings.hooks, origin: null, vars: {} }];
  for (const mod of ctx.modRoots || []) {
    const file = join(mod.root, 'hooks', 'hooks.json');
    const hooks = existsSync(file) ? objectOr(readJson(file, null)).hooks : null; // local mods use { modules: [...] }, not command hooks
    if (hooks) sources.push({ hooks, origin: { kind: 'mod', ...mod }, vars: { CLAUDE_PLUGIN_ROOT: mod.root } });
  }
  for (const p of projectFolders(ctx)) {
    for (const f of ['settings.json', 'settings.local.json']) {
      const hooks = objectOr(readJson(join(p.dir, '.claude', f), null)).hooks;
      if (hooks) sources.push({ hooks, origin: { kind: 'project', id: null, label: p.label, slug: p.slug, active: true }, vars: { CLAUDE_PROJECT_DIR: p.dir } });
    }
  }
  return sources;
}

function scanHooks(g, ctx) {
  const byName = new Map();
  for (const { hooks, origin, vars } of hookSources(ctx)) {
    for (const [event, groups] of Object.entries(objectOr(hooks))) {
      if (!Array.isArray(groups)) continue;
      for (const group of groups) {
        for (const h of Array.isArray(group?.hooks) ? group.hooks : []) {
          const script = h?.type === 'command' ? hookScript(h.command, ctx.home, vars) : null;
          const name = script ? script.name : `${event} ${h?.type === 'prompt' || h?.type === 'agent' ? h.type : 'inline'}`;
          // Same script on several events = one node. Inline hooks group per owner and event.
          const key = `${origin ? `${origin.kind}:${origin.slug}` : 'you'}|${script?.path ? script.path.toLowerCase() : name}`;
          if (!byName.has(key)) byName.set(key, { name, script, origin, regs: [] });
          byName.get(key).regs.push({ event, matcher: typeof group.matcher === 'string' && group.matcher ? group.matcher : '', timeout: h?.timeout, async: !!h?.async, type: h?.type || 'command' });
        }
      }
    }
  }
  const off = ctx.settings.disableAllHooks === true;
  const cell = (s) => String(s).replace(/\|/g, '\\|');
  // With hooks from more than one place, group them by owner so the layouts keep them apart.
  const kinds = new Set([...byName.values()].map((h) => h.origin?.kind || 'you'));
  const groups = {};
  if (kinds.size > 1) {
    const spec = { you: ['hooks-yours', 'Your hooks', 'Registered in ~/.claude/settings.json'], mod: ['hooks-mods', 'Mod hooks', 'Shipped inside installed mods and plugins'], project: ['hooks-projects', 'Project hooks', 'Registered in a project\'s .claude/settings.json'] };
    for (const k of kinds) groups[k] = addGroup(g, 'hook', ...spec[k]);
  }
  for (const { name, script, origin, regs } of byName.values()) {
    const path = script?.path;
    const exists = !!path && existsSync(path) && !isDir(path);
    const inClaude = exists && normalizePath(path).startsWith(normalizePath(ctx.claude) + '/');
    const events = [...new Set(regs.map((r) => r.event))];
    const table = ['| Event | Matcher | Timeout | Async |', '| --- | --- | --- | --- |',
      ...regs.map((r) => `| ${r.event} | ${r.matcher ? `\`${cell(r.matcher)}\`` : 'all'} | ${r.timeout ? `${r.timeout}s` : 'default'} | ${r.async ? 'yes' : 'no'} |`)].join('\n');
    const summary = inClaude && /\.(mjs|cjs|js|ts|ps1|py|sh)$/i.test(path) ? scriptSummary(read(path)) : undefined;
    const from = origin ? (origin.kind === 'mod' ? `${origin.label} mod` : `${origin.label} project`) : undefined;
    const where = script ? (exists ? '' : path ? '**Script not found.** ' : 'Its location depends on an environment variable or the working folder. ') + (inClaude || !path ? '' : 'Lives outside `~/.claude`. ') : 'An inline command, not a script file. ';
    const id = g.addNode(`hook:${origin ? `${origin.slug}/` : ''}${name}`, {
      label: name, type: 'hook', sub: events.join(' · '), from,
      project: origin?.kind === 'project' ? origin.label : undefined,
      file: inClaude ? tilde(ctx, path) : undefined,
      desc: summary || (script ? `Runs ${script.name} on ${events.join(', ')}` : `Inline ${regs[0].type} on ${events.join(', ')}`),
      body: `${table}\n\n${from ? `From the ${from}. ` : ''}${where}The command itself is never shown.`.trim(),
      mtime: exists ? mtime(path) : undefined, active: !off && (origin ? origin.active !== false : true), missing: script && path ? !exists : undefined,
    });
    g.link(groups[origin?.kind || 'you'] || 'hub:hook', id);
    if (origin?.id) g.link(origin.id, id, 'link'); // a mod's hooks connect to the mod
    g.register(id, { slugs: [name] });
  }
}

function scanReference(g, ctx) {
  const files = [
    ...lsMarkdown(join(ctx.claude, 'reference')).map((f) => join(ctx.claude, 'reference', f)),
    join(ctx.claude, 'WORKFLOW.md'),
  ].filter((p) => existsSync(p) && !isDir(p));
  for (const path of files) {
    const text = read(path);
    const slug = basename(path, '.md');
    const id = g.addNode(`ref:${slug}`, {
      label: firstHeading(text) || titleCase(slug), type: 'reference', file: tilde(ctx, path), body: text, mtime: mtime(path),
    });
    g.link('hub:reference', id);
    g.register(id, { path, slugs: [slug], text, dir: dirname(path) });
  }
  scanDocFolders(g, ctx, join(ctx.claude, 'reference'), { hub: 'hub:reference', type: 'reference', prefix: 'ref', group: 'reference' });
}

// ---------- models: Claude families plus other popular models ----------
// Every model in MODEL_CATALOG gets a node. It is active when something names it: the default `model` in
// settings.json, an agent's or skill's `model:` frontmatter, a mention in instructions, memories, notes or reference
// ("Opus", "claude-haiku-4-5", "Gemini Flash") or in the documents of a skill of your own that is on, or an alias in the free-helpers config (`helpers/config.json`, the
// FreeLLMAPI hub; only its model names are read, never its key). Models nothing names stay inactive.
function scanModels(g, ctx) {
  const uses = new Map(MODEL_CATALOG.map((m) => [m.id, { users: [], mentions: [], hub: [] }]));
  const def = modelFamily(ctx.settings.model);
  const subDef = modelFamily(objectOr(ctx.settings.env).CLAUDE_CODE_SUBAGENT_MODEL); // for sub-agents that name no model
  for (const n of g.nodes.values()) {
    if ((n.type === 'agent' || n.type === 'skill') && n.model) {
      const fam = modelFamily(n.model);
      if (fam) uses.get(fam).users.push(n);
    }
  }
  for (const [id, { text }] of g.documents) {
    if (!MENTION_SOURCES.has(g.nodes.get(id)?.type)) continue;
    for (const m of MODEL_CATALOG) if (m.match.test(text)) uses.get(m.id).mentions.push(id);
  }
  for (const { id, text } of ctx.skillDocs) for (const m of MODEL_CATALOG) if (m.match.test(text)) uses.get(m.id).mentions.push(id);
  const aliases = objectOr(objectOr(readJson(join(ctx.claude, 'helpers', 'config.json'))).aliases);
  for (const [alias, model] of Object.entries(aliases)) {
    const m = typeof model === 'string' && catalogModel(model);
    if (m) uses.get(m.id).hub.push(`${alias}: ${model}`.replace(/[^\w.:\- ]/g, ''));
  }
  const count = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  for (const { id: key, label, maker } of MODEL_CATALOG) {
    const { users, mentions, hub } = uses.get(key);
    const isDefault = def === key, isSubDefault = subDef === key;
    const active = isDefault || isSubDefault || users.length > 0 || mentions.length > 0 || hub.length > 0;
    const agents = users.filter((n) => n.type === 'agent').length, skills = users.filter((n) => n.type === 'skill').length;
    const parts = [isDefault ? 'Default model' : '', isSubDefault ? 'sub-agent default' : '', agents ? `runs ${count(agents, 'agent')}` : '', skills ? `runs ${count(skills, 'skill')}` : '',
      hub.length ? 'on the FreeLLMAPI hub' : ''].filter(Boolean);
    const desc = parts.length ? parts.join(' · ').replace(/^[a-z]/, (c) => c.toUpperCase())
      : mentions.length ? `Named in ${count(mentions.length, 'document')}` : `${maker} model · not used yet`;
    const body = [`# ${label}`, '', `Made by ${maker}.\n`,
      isDefault ? 'The default model for every session (`model` in settings.json).\n' : '',
      isSubDefault ? 'The model for sub-agents that name none (`CLAUDE_CODE_SUBAGENT_MODEL` in settings.json).\n' : '',
      users.length ? `## Used by\n\n${users.map((n) => `- ${n.label} (${n.type})`).join('\n')}\n` : '',
      hub.length ? `## FreeLLMAPI hub\n\n${hub.map((h) => `- ${h}`).join('\n')}\n` : '',
      mentions.length ? `Named in ${count(mentions.length, 'document')} (instructions, memories, notes, reference or your skills).` : '',
      active ? '' : 'Nothing in `~/.claude` names this model yet.',
    ].filter(Boolean).join('\n');
    const id = g.addNode(`model:${key}`, { label, type: 'model', sub: isDefault ? 'default' : maker, from: hub.length ? 'FreeLLMAPI' : undefined, active, desc, body });
    g.link('hub:model', id);
    if (isDefault) g.link('core', id, 'link');
    for (const n of users) g.link(n.id, id, 'link');
    for (const m of mentions) g.link(m, id, 'mention');
  }
}

function pruneEmptyHubs(g) {
  for (const key of Object.keys(HUBS)) {
    const id = `hub:${key}`;
    if (g.links.some((l) => l.source === id && l.target !== 'core')) continue;
    g.nodes.delete(id);
    g.links = g.links.filter((l) => l.source !== id && l.target !== id);
  }
}
