import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { frontmatter, firstHeading, mtime, modelFamily, catalogModel, MODEL_CATALOG } from '../scripts/lib/text.mjs';
import { createRedactor } from '../scripts/lib/redact.mjs';
import { BrainGraph, mentionPattern } from '../scripts/lib/graph.mjs';
import { mcpEndpoint, projectLabel, splitPluginDirs, hookScript, agentTools } from '../scripts/lib/sources.mjs';
import { build } from '../scripts/build.mjs';

const DEMO_HOME = fileURLToPath(new URL('../demo/ada', import.meta.url));

test('frontmatter: flat keys, one level of nesting and folded block scalars', () => {
  const { meta, body } = frontmatter('---\nname: toolbox\nmetadata:\n  type: project\ndescription: >\n  first line\n  second line\n---\nBody');
  assert.equal(meta.name, 'toolbox');
  assert.equal(meta.metadata.type, 'project');
  assert.equal(meta.description, 'first line second line');
  assert.equal(body, 'Body');
  assert.deepEqual(frontmatter('no frontmatter').meta, {});
});

test('frontmatter: a blank value is an empty string, not a parent object', () => {
  const { meta } = frontmatter('---\nname:\ndescription: hi\n---\n');
  assert.equal(meta.name, '');
  assert.equal(meta.description, 'hi');
});

test('plugin dirs split on ":" for POSIX and ";" for Windows', () => {
  assert.deepEqual(splitPluginDirs('/Users/me/a:/Users/me/b'), ['/Users/me/a', '/Users/me/b']);
  assert.deepEqual(splitPluginDirs('C:\\a;D:/b'), ['C:\\a', 'D:/b']);
  assert.deepEqual(splitPluginDirs('C:\\only'), ['C:\\only']);
  assert.deepEqual(splitPluginDirs(undefined), []);
});

test('firstHeading drops a trailing aside', () => {
  assert.equal(firstHeading('intro\n# Claude Code cheat sheet (Pro plan)\n'), 'Claude Code cheat sheet');
});

test('redaction scrubs emails, home paths and usernames, and keeps package specs', () => {
  const { redact, findLeak } = createRedactor('ada', ['s1234567']);
  const cases = [
    ['mail ada@example.com', 'mail ‹redacted›'],
    ['C:\\Users\\ada\\x', '~\\x'],
    ['C:\\\\Users\\\\ada\\\\x', '~\\\\x'],
    ['/c/Users/ada/y', '~/y'],
    ['/home/ada/z', '~/z'],
    ['C--Users-ada-Code-app', 'Code-app'],
    ['student s1234567', 'student ‹user›'],
    ['adapter for ada', 'adapter for ‹user›'],
    ['npm i react@18.2.0', 'npm i react@18.2.0'],
  ];
  for (const [input, expected] of cases) assert.equal(redact(input), expected, input);
  assert.equal(findLeak('safe adapter text'), null);
  assert.equal(findLeak('oops ada was here'), 'ada');
});

test('redaction catches a user name with punctuation in the forms folder names and labels give it', () => {
  const { redact, findLeak } = createRedactor('ada.l');
  for (const s of ['~/.claude/projects/-Users-ada-l/memory', '-mnt-c-Users-ada-l-Code-shop', 'mnt c Users ada l Code shop']) {
    assert.ok(findLeak(s), s);
    assert.doesNotMatch(redact(s), /ada.l/);
  }
});

test('graph de-duplicates links and ignores missing endpoints', () => {
  const g = new BrainGraph({ redact: (s) => s });
  g.addNode('a', { label: 'A', type: 'hub' });
  g.addNode('b', { label: 'B', type: 'hub' });
  g.link('a', 'b'); g.link('b', 'a'); g.link('a', 'missing'); g.link('a', 'a');
  assert.equal(g.links.length, 1);
  assert.equal(g.addNode('a', { label: 'A again', type: 'hub' }), 'a~2', 'collisions get a suffix');
});

test('mentions: distinctive names match anywhere, plain words need context', () => {
  const review = mentionPattern({ id: 'skill:review', label: 'review', type: 'skill' });
  assert.equal(review.test('please review this'), false);
  assert.equal(review.test('run the `review` skill'), true);
  assert.equal(review.test('use /review first'), true);
  const hyphen = mentionPattern({ id: 'agent:ui-checker', label: 'ui-checker', type: 'agent' });
  assert.equal(hyphen.test('then ui-checker screenshots it'), true);
  const mod = mentionPattern({ id: 'mod:toolbox', label: 'Toolbox', type: 'mod' });
  assert.equal(mod.test('Toolbox parks it'), true);
  assert.equal(mod.test('a toolbox of ideas'), false);
});

test('MCP endpoints never expose arguments, headers or URLs beyond the host', () => {
  assert.deepEqual(mcpEndpoint({ type: 'http', url: 'https://mcp.example.com/v1?token=abc' }), { transport: 'http', endpoint: 'mcp.example.com' });
  assert.equal(mcpEndpoint({ command: 'npx', args: ['-y', '@scope/server-pg', 'postgresql://u:p@db/app'] }).endpoint, '@scope/server-pg');
  assert.equal(mcpEndpoint({ command: 'node', args: ['C:\\npm\\node_modules\\@playwright\\mcp\\cli.js'] }).endpoint, '@playwright/mcp');
});

test('project labels drop container folders', () => {
  assert.equal(projectLabel('OneDrive-Documents-CSC384-A2'), 'CSC384 A2');
  assert.equal(projectLabel('Downloads-Coding-Projects-Filmverse'), 'Filmverse');
  assert.equal(projectLabel('AppData-Roaming-Claude-scratch-x'), 'Scratch Session');
  assert.equal(projectLabel('-claude-tools'), 'claude tools', 'a dot folder leaves no leading space');
  assert.deepEqual(['Downloads-Code-Work', 'Downloads-Code-Work-Shop'].map((k) => projectLabel(k, ['Downloads-Code-Work'])), ['Code Work', 'Shop'], 'a folder of projects keeps its own name and leaves theirs');
  assert.deepEqual(['Shop', 'Shop-web', 'Shop-old'].map((k) => projectLabel(k)), ['Shop', 'Shop web', 'Shop old'], 'names that only look nested stay whole');
});

test('demo build: counts active and parked tools, links documents, leaks nothing', () => {
  const { json, stats } = build({ home: DEMO_HOME });
  const { nodes, links } = JSON.parse(json);
  assert.deepEqual(stats.skills, { total: 11, active: 7 });
  assert.deepEqual(stats.mods, { total: 4, active: 2 });
  assert.deepEqual(stats.mcp, { total: 5, active: 3 });
  assert.equal(nodes.find((n) => n.id === 'skill:sql-tuner').active, false);
  assert.ok(links.some((l) => l.kind === 'wikilink'), 'wikilinks resolve');
  assert.ok(links.some((l) => l.kind === 'mention' && l.target === 'skill:code-review'), 'mentions resolve');
  for (const secret of ['demo-secret-token-123', 'hunter2', 'Authorization']) assert.ok(!json.includes(secret), `leaked ${secret}`);
  const ids = new Set(nodes.map((n) => n.id));
  assert.ok(links.every((l) => ids.has(l.source) && ids.has(l.target)), 'no dangling links');
});

test('public build keeps structure but drops document contents', () => {
  const { json, stats } = build({ home: DEMO_HOME, omitBodies: true });
  const { nodes } = JSON.parse(json);
  assert.equal(stats.public, true);
  assert.ok(nodes.every((n) => n.body === ''));
  assert.ok(nodes.some((n) => n.size > 0 && n.desc), 'sizes and descriptions survive');
});

test('MCP endpoint skips values of unknown flags', () => {
  assert.equal(mcpEndpoint({ command: 'npx', args: ['--api-key', 'abc123', '@scope/mcp-server'] }).endpoint, '@scope/mcp-server');
  assert.equal(mcpEndpoint({ command: 'npx.cmd', args: ['-y', 'shadcn@latest', 'mcp'] }).endpoint, 'shadcn@latest');
});

test('demo build: plugin dirs, marketplace plugins, synced skills and parked MCP precedence', () => {
  const { nodes } = JSON.parse(build({ home: DEMO_HOME }).json);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  assert.equal(byId.get('mod:focus-mode').active, true, 'listed in CLAUDE_CODE_PLUGIN_DIRS');
  assert.equal(byId.get('mod:cost-meter').active, false, 'not listed');
  assert.equal(byId.get('mod:jira-sync').active, false, 'enabledPlugins: false');
  assert.equal(byId.get('skill:deep-research').sub, 'claude.ai');
  assert.equal(byId.get('mcp:figma').active, false);
  assert.equal(byId.get('mcp:github').active, true);
});

test('hooks: one node per script, merged across events, commands never emitted', () => {
  const { json, stats, health } = (() => { const r = build({ home: DEMO_HOME }); return { ...r, health: JSON.parse(r.json).health }; })();
  const hooks = new Map(JSON.parse(json).nodes.filter((n) => n.type === 'hook').map((n) => [n.id, n]));
  assert.deepEqual(stats.hooks, { total: 5, active: 5 }); // 4 of yours + 1 from the Focus Mode mod
  assert.equal(hooks.get('hook:format-on-save').sub, 'PostToolUse · Stop');
  assert.equal(hooks.get('hook:block-force-push').file, '~/.claude/hooks/block-force-push.mjs');
  assert.match(hooks.get('hook:block-force-push').desc, /^PreToolUse guard/);
  assert.equal(hooks.get('hook:notify-done').missing, true);
  assert.ok(hooks.has('hook:Notification inline'));
  assert.deepEqual(health.filter((h) => h.kind === 'missing-script').map((h) => h.id), ['hook:notify-done']);
  for (const s of ['demo-secret-token-123', 'hunter2', 'say-it', '--final']) assert.ok(!json.includes(s), `leaked ${s}`);
});

test('hooks from mods and projects are found, grouped by owner and linked to their mod', () => {
  const { json } = build({ home: DEMO_HOME });
  const { nodes, links } = JSON.parse(json);
  const modHook = nodes.find((n) => n.id === 'hook:focus-mode/collapse-output');
  assert.equal(modHook?.from, 'Focus Mode mod');
  assert.equal(modHook.missing, false, '${CLAUDE_PLUGIN_ROOT} resolves to the mod folder');
  assert.match(modHook.desc, /^Collapses long read/);
  assert.ok(links.some((l) => l.source === 'mod:focus-mode' && l.target === modHook.id));
  assert.ok(links.some((l) => l.source === 'group:hooks-mods' && l.target === modHook.id && l.kind === 'structure'));
  assert.ok(!json.includes('demo-secret-token-123'));

  // A project folder found through its session log, with hooks in .claude/settings.json.
  const home = mkdtempSync(join(tmpdir(), 'brain-hooks-'));
  const proj = join(home, 'Code', 'Shop');
  const put = (p, text) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
  put(join(home, '.claude', 'CLAUDE.md'), '# Me');
  put(join(home, '.claude', 'projects', 'C--x-Code-Shop', 'abc.jsonl'), JSON.stringify({ type: 'user', cwd: proj }) + '\n');
  put(join(proj, '.claude', 'settings.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'bash "$CLAUDE_PROJECT_DIR"/.claude/hooks/ship.sh --token hunter2' }] }] } }));
  put(join(proj, '.claude', 'hooks', 'ship.sh'), '# Ships it\n');
  try {
    const out = build({ home }).json;
    const hook = JSON.parse(out).nodes.find((n) => n.type === 'hook');
    assert.equal(hook.label, 'ship');
    assert.match(hook.from, /project$/);
    assert.equal(hook.missing, false, '$CLAUDE_PROJECT_DIR resolves to the project folder');
    assert.equal(hook.file, undefined, 'paths outside ~/.claude are never emitted');
    assert.ok(!out.includes('hunter2') && !out.includes('Shop/.claude'));
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('hook script detection', () => {
  const home = '/home/ada';
  assert.deepEqual(hookScript('node ~/.claude/hooks/guard.mjs', home), { name: 'guard', path: '/home/ada/.claude/hooks/guard.mjs' });
  assert.equal(hookScript('powershell -File "C:\\Users\\ada\\.claude\\hooks\\sync skills.ps1" -x', home).name, 'sync skills');
  assert.equal(hookScript('node ~/.claude/skills/free-helpers/helper.mjs models', home).name, 'free-helpers');
  assert.equal(hookScript('echo done', home), null);
  // Env-var and relative paths can't be checked, so they must never be reported as missing.
  assert.deepEqual(hookScript('bash "$CLAUDE_PROJECT_DIR"/.claude/hooks/x.sh', home), { name: 'x', path: null });
  assert.equal(hookScript('node ${CLAUDE_PLUGIN_ROOT}/hooks/y.mjs', home).path, null);
  assert.equal(hookScript('bash ./hooks/z.sh', home).path, null);
  assert.equal(hookScript('node $HOME/.claude/hooks/ok.mjs', home).path, '/home/ada/.claude/hooks/ok.mjs');
  // The folder-name fallback only applies inside ~/.claude, where a parent folder can't be a username.
  assert.equal(hookScript('node /home/ada/index.js', home).name, 'index');
});

test('agents in subfolders load like Claude Code loads them; kit files without frontmatter do not', () => {
  const { nodes } = JSON.parse(build({ home: DEMO_HOME }).json);
  const agents = nodes.filter((n) => n.type === 'agent');
  const designer = agents.find((n) => n.id === 'agent:designer');
  assert.equal(designer?.sub, 'design');
  assert.equal(designer.file, '~/.claude/agents/design/designer.md');
  assert.ok(!agents.some((n) => /README/i.test(n.id)), 'kit README is not an agent');
  assert.equal(agents.length, 4, '3 of yours + 1 from the Focus Mode mod');
});

test('model families: aliases, full ids and inherit', () => {
  assert.equal(modelFamily('opus'), 'opus');
  assert.equal(modelFamily('claude-sonnet-4-5'), 'sonnet');
  assert.equal(modelFamily('Haiku'), 'haiku');
  assert.equal(modelFamily('sonnet[1m]'), 'sonnet');
  assert.equal(modelFamily('inherit'), null);
  assert.equal(modelFamily(''), null);
  assert.equal(modelFamily('gpt-4o'), undefined);
});

test('model catalog: ids and names map to their entry', () => {
  assert.equal(catalogModel('qwen3.8-27b').id, 'qwen');
  assert.equal(catalogModel('gemini-flash').id, 'gemini-flash');
  assert.equal(catalogModel('poolside-laguna-s-2.1').id, 'laguna');
  assert.equal(catalogModel('nemotron-3-ultra-550b').id, 'nemotron');
  assert.equal(catalogModel('auto:smart'), undefined);
  assert.ok(MODEL_CATALOG.find((m) => m.id === 'gpt-luna').match.test('I use ChatGPT Luna'));
  assert.equal(catalogModel('gpt-6-luna').id, 'gpt-luna');
  assert.equal(catalogModel('gemini-helium-high').id, 'gemini-helium');
  assert.equal(catalogModel('gemini-4-hydrogen').id, 'gemini-hydrogen');
  const gpt = MODEL_CATALOG.find((m) => m.id === 'gpt').match;
  assert.ok(!gpt.test('GPT-6 Luna') && !gpt.test('gpt-5.6-luna') && gpt.test('gpt-oss-20b, GPT-6.3 Astra'), 'Luna has its own entry');
  assert.ok(!MODEL_CATALOG.find((m) => m.id === 'llama').match.test('Ollama 0.3'), 'Ollama is not Llama');
});

test('models: the whole catalog appears, active only when something names it', () => {
  const { json } = build({ home: DEMO_HOME });
  assert.ok(!json.includes('freellmapi-demo-hub-key-456'), 'the hub key never reaches the output');
  const { nodes, links, stats } = JSON.parse(json);
  const models = nodes.filter((n) => n.type === 'model');
  assert.equal(models.length, MODEL_CATALOG.length);
  const active = models.filter((n) => n.active).map((n) => n.id).sort();
  assert.deepEqual(active, ['model:gemini-flash', 'model:haiku', 'model:opus', 'model:qwen', 'model:sonnet']);
  assert.deepEqual(stats.models, { total: MODEL_CATALOG.length, active: 5 });
  assert.equal(nodes.find((n) => n.id === 'model:qwen').from, 'FreeLLMAPI');
  assert.equal(nodes.find((n) => n.id === 'model:grok').sub, 'xAI');
  const has = (a, b, kind) => links.some((l) => ((l.source === a && l.target === b) || (l.source === b && l.target === a)) && (!kind || l.kind === kind));
  assert.ok(has('hub:model', 'model:sonnet', 'structure'));
  assert.ok(has('agent:reviewer', 'model:sonnet', 'link'));
  assert.ok(has('agent:test-runner', 'model:haiku', 'link'));
  assert.ok(has('core', 'model:opus', 'link'), 'the default model links to the core');
  assert.equal(nodes.find((n) => n.id === 'model:opus').sub, 'default');
  assert.ok(links.some((l) => l.target === 'model:haiku' && l.kind === 'mention'), 'WORKFLOW.md names Haiku');
});

test('odd but valid files never crash the build', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-'));
  const claude = join(home, '.claude');
  const put = (rel, text) => { mkdirSync(dirname(join(claude, rel)), { recursive: true }); writeFileSync(join(claude, rel), text); };
  put('CLAUDE.md', '## First section on line one\nbody\n## Second\nmore');
  put('settings.json', 'null');
  put('toolbox/parked-mcp.json', '[]');
  put('skills/synced/b/manifest.json', '{"skills":[{"description":"no name"},null,{"name":"ok"}]}');
  put('plugins/installed_plugins.json', '{"plugins":null}');
  writeFileSync(join(home, '.claude.json'), '{"mcpServers":null}');
  try {
    const { nodes } = JSON.parse(build({ home }).json);
    assert.equal(nodes.filter((n) => n.type === 'section').length, 2, 'a section on line one is kept');
    assert.ok(nodes.some((n) => n.id === 'skill:ok'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

/** Builds a throwaway home folder from { "path under it": text } and returns the parsed brain. */
function buildHome(files, prefix = 'brain-') {
  const home = mkdtempSync(join(tmpdir(), prefix));
  try {
    for (const [rel, text] of Object.entries({ '.claude/CLAUDE.md': '# Me', ...files })) {
      mkdirSync(dirname(join(home, rel)), { recursive: true });
      writeFileSync(join(home, rel), typeof text === 'function' ? text(home) : text);
    }
    return JSON.parse(build({ home }).json);
  } finally { rmSync(home, { recursive: true, force: true }); }
}
const memory = (name, body, extra = '') => `---\nname: ${name}\ndescription: d\nmetadata:\n  type: project\n${extra}---\n\n${body}`;

test('frontmatter: lists are joined, and keys nested deeper never replace the file\'s own', () => {
  const { meta } = frontmatter('---\nname: painter\ntools:\n  - Read\n  - "Bash"\nmetadata:\n  kind: tool\n  extra:\n    kind: deep\nmcpServers:\n  - studio:\n      type: stdio\n      name: other\n      model: gpt\nmodel: opus\ndescription: Says "go"\n---\n');
  assert.equal(meta.name, 'painter');
  assert.equal(meta.model, 'opus');
  assert.equal(meta.tools, 'Read, Bash');
  assert.equal(meta.mcpServers, 'studio');
  assert.equal(meta.type, undefined);
  assert.equal(meta.metadata.kind, 'tool');
  assert.equal(meta.description, 'Says "go"', 'only a matching pair of quotes is dropped');
});

test('[[links]] stay inside their own project when two projects have a memory with the same name', () => {
  const p = (key) => `.claude/projects/C--x-${key}/memory`;
  const { links } = buildHome({
    [`${p('one')}/plan.md`]: memory('plan', 'See [[rules]].'), [`${p('one')}/rules.md`]: memory('rules', 'one'),
    [`${p('two')}/plan.md`]: memory('plan', 'See [[rules]].'), [`${p('two')}/rules.md`]: memory('rules', 'two'),
  });
  const wiki = links.filter((l) => l.kind === 'wikilink').map((l) => `${l.source} ${l.target}`).sort();
  assert.deepEqual(wiki, ['memory:C--x-one/plan memory:C--x-one/rules', 'memory:C--x-two/plan memory:C--x-two/rules']);
});

test('memories are dated by the time Claude wrote them, when their frontmatter says so', () => {
  const { nodes } = buildHome({
    '.claude/projects/p/memory/a.md': memory('a', 'x', '  modified: 2026-01-02T03:04:05.000Z\n'),
    '.claude/projects/p/memory/b.md': memory('b', 'x', '  modified: soon\n'),
  });
  const at = (id) => nodes.find((n) => n.id === id).mtime;
  assert.equal(at('memory:p/a'), Date.UTC(2026, 0, 2, 3, 4, 5));
  assert.ok(Date.now() - at('memory:p/b') < 60_000, 'a date that makes no sense falls back to the file');
});

test('the 1980 placeholder date of unpacked files counts as no date', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brain-'));
  try {
    const path = join(dir, 'a.md');
    writeFileSync(path, 'x');
    assert.ok(mtime(path) > 0);
    utimesSync(path, new Date(1980, 0, 1), new Date(1980, 0, 1));
    assert.equal(mtime(path), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('project names come from the session folder when there is one', () => {
  const { nodes } = buildHome({
    '.claude/projects/D--Work-Code-Photo-Wall/memory/a.md': memory('a', 'x'),
    '.claude/projects/D--Work-Code-Photo-Wall/s.jsonl': JSON.stringify({ cwd: 'D:\\Work\\Code\\Photo-Wall\\src' }),
    '.claude/projects/D--Work-Code/memory/a.md': memory('a', 'x'),
    '.claude/projects/D--Work-Code-Old-Shop/memory/a.md': memory('a', 'x'), // its logs are gone, but Photo-Wall shows D:/Work/Code holds projects
  });
  assert.deepEqual(nodes.filter((n) => n.type === 'project').map((n) => n.label).sort(), ['D Work Code', 'Old Shop', 'Photo Wall']);
});

test('subfolders of notes and reference: small ones become a group, a big pack becomes one node', () => {
  const pack = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`.claude/reference/pack/rule-${i}.md`, `# Rule ${i}`]));
  const { nodes, links, health } = buildHome({
    '.claude/notes/videos/one.md': '# One\nSee [[rule]] and [[rule-7]].', '.claude/notes/videos/deep/two.md': '# Two', '.claude/notes/solo/three.md': '# Three',
    '.claude/reference/rule.md': '# Rule\n[first](pack/rule-0.md)', ...pack,
  });
  const has = (a, b) => links.some((l) => l.source === a && l.target === b);
  assert.ok(has('hub:notes', 'group:notes-videos') && has('group:notes-videos', 'note:videos/one') && has('group:notes-videos', 'note:videos/deep/two'));
  assert.ok(has('hub:notes', 'note:solo/three'), 'a single file needs no group');
  assert.deepEqual(nodes.filter((n) => n.id.startsWith('ref:')).map((n) => n.id).sort(), ['ref:pack/', 'ref:rule']);
  assert.ok(has('ref:rule', 'ref:pack/'), 'a link to a file in the pack leads to the pack');
  assert.ok(!health.some((h) => h.kind === 'missing-link'));
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`.claude/notes/study/n-${i}.md`, `# Note ${i}\nNext: [[n-${(i + 1) % 30}]]`]));
  const own = buildHome(many);
  assert.equal(own.stats.notes, 30, 'your own notes are never folded into one');
  assert.ok(!own.health.some((h) => h.kind === 'missing-link'));
});

test('[[links]] pick your own file over one in a pack, and the neighbour over a file elsewhere', () => {
  const pack = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`.claude/reference/pack/${i ? `rule-${i}` : 'caching'}.md`, '# Rule']));
  const { links } = buildHome({
    '.claude/notes/caching.md': '# Caching', '.claude/notes/start.md': '# Start\n[[caching]] and [[rule-3]]',
    '.claude/notes/x/README.md': '# X\n[[plan]]', '.claude/notes/x/plan.md': '# Plan X', '.claude/notes/y/plan.md': '# Plan Y', '.claude/notes/y/more.md': '# More', ...pack,
  });
  const from = (id) => links.filter((l) => l.source === id && l.kind === 'wikilink').map((l) => l.target);
  assert.deepEqual(from('note:start'), ['note:caching', 'ref:pack/']);
  assert.deepEqual(from('note:x/README'), ['note:x/plan']);
});

test('a [[folder/note]] link finds the note in that folder', () => {
  const { links } = buildHome({ '.claude/notes/a.md': '# A\n[[x/plan]]', '.claude/notes/x/plan.md': '# X', '.claude/notes/x/b.md': '# B', '.claude/notes/y/plan.md': '# Y' });
  assert.deepEqual(links.filter((l) => l.kind === 'wikilink').map((l) => l.target), ['note:x/plan']);
});

test('stray files where folders are expected never stop the build', () => {
  const { nodes } = buildHome({
    '.claude/notes/folder.md/inner.txt': 'x', '.claude/projects/-Users-me-Code-app/memory/folder.md/inner.txt': 'x',
    '.claude/plugins/synced/desktop.ini': 'x', '.claude/plugins/kit/.claude-plugin/plugin.json': '{"name":"kit"}', '.claude/plugins/kit/agents': 'not a folder', '.claude/projects/notes.txt': 'x',
  });
  assert.ok(nodes.some((n) => n.id === 'mod:kit'));
});

test('agents from plugins appear under the plugin\'s name, on or off with it', () => {
  const plugin = (root, name) => ({
    [`${root}/.claude-plugin/plugin.json`]: JSON.stringify({ name }),
    [`${root}/agents/scout.md`]: '---\nname: scout\ndescription: d\ntools: Read, mcp__web__get, mcp__web__find\neffort: low\n---\nLook.',
  });
  const { nodes, links, stats } = buildHome({
    '.claude/agents/scout.md': '---\nname: scout\ndescription: mine\nmodel: opus\n---\nMine.',
    '.claude/settings.json': JSON.stringify({ env: { CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet' }, enabledPlugins: { 'kit@synced': false } }),
    '.claude/plugins/synced/bucket/live/agents/review/sec.md': '---\nname: sec\ndescription: d\nmodel: haiku\n---\nCheck.',
    ...plugin('.claude/plugins/synced/bucket/kit', 'kit'), ...plugin('.claude/plugins/synced/bucket/live', 'live'),
  });
  const agent = (id) => nodes.find((n) => n.id === `agent:${id}`);
  assert.deepEqual(stats.agents, { total: 4, active: 3 });
  assert.equal(agent('live:review:sec').label, 'live:review:sec', 'a subfolder is part of a plugin agent\'s name');
  assert.equal(agent('scout').desc, 'mine');
  assert.equal(agent('kit:scout').active, false, 'switched off in enabledPlugins');
  assert.equal(agent('live:scout').active, true, 'a synced plugin is on unless settings say otherwise');
  assert.equal(agent('live:scout').model, 'sonnet', 'no model of its own, so the sub-agent default runs it');
  assert.equal(agent('live:scout').effort, 'low');
  assert.equal(agent('live:scout').tools, 'Read, web (2)');
  assert.ok(links.some((l) => l.source === 'mod:live' && l.target === 'agent:live:scout'));
  assert.match(nodes.find((n) => n.id === 'model:sonnet').desc, /^Sub-agent default · runs 2 agents/);
});

test('synced plugins: a ~g<number> folder is the plugin itself, newest folder only', () => {
  const plugin = (folder, version) => ({
    [`.claude/plugins/synced/bucket/${folder}/.claude-plugin/plugin.json`]: JSON.stringify({ name: 'kit', version }),
    [`.claude/plugins/synced/bucket/${folder}/agents/scout.md`]: '---\nname: scout\ndescription: d\n---\nLook.',
  });
  const files = { ...plugin('kit', '1'), ...plugin('kit~g9', '9'), ...plugin('kit~g10', '10') };
  const off = buildHome({ ...files, '.claude/settings.json': JSON.stringify({ enabledPlugins: { 'kit@synced': false } }) });
  const mods = off.nodes.filter((n) => n.type === 'mod');
  assert.deepEqual(mods.map((n) => [n.id, n.version, n.active]), [['mod:kit', '10', false]]);
  assert.deepEqual(off.nodes.filter((n) => n.type === 'agent').map((n) => [n.id, n.active]), [['agent:kit:scout', false]]);
  assert.equal(buildHome(files).nodes.find((n) => n.id === 'mod:kit').active, true, 'on without a settings entry');
});

test('models named in your own skills count, and the sub-agent effort default is used', () => {
  const { nodes, links } = buildHome({
    '.claude/settings.json': JSON.stringify({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'medium' } }),
    '.claude/agents/a.md': '---\nname: a\ndescription: d\n---\nA.',
    '.claude/skills/helpers/SKILL.md': '---\nname: helpers\ndescription: d\n---\nAsk Grok.', '.claude/skills/helpers/MODELS.md': 'Pictures: Nano Banana',
    '.claude/skills-disabled/old/SKILL.md': '---\nname: old\ndescription: d\n---\nAsk Kimi.',
  });
  const active = nodes.filter((n) => n.type === 'model' && n.active).map((n) => n.id).sort();
  assert.deepEqual(active, ['model:grok', 'model:nano-banana'], 'a parked skill does not switch a model on');
  assert.ok(links.some((l) => l.source === 'skill:helpers' && l.target === 'model:grok'));
  assert.equal(nodes.find((n) => n.id === 'agent:a').effort, 'medium');
});

test('agent tools: no list means every tool', () => {
  assert.equal(agentTools({}), 'All tools');
  assert.equal(agentTools({ tools: 'Read,  Bash' }), 'Read, Bash');
  assert.equal(agentTools({ tools: '[Read, "mcp__web__get", Bash]' }), 'Read, Bash, web (1)');
  assert.equal(agentTools({ disallowedTools: 'Write, Edit' }), 'All tools except Write, Edit');
  assert.equal(agentTools({ tools: 'Read, mcp__github__*, mcp__web, mcp__web__get' }), 'Read, github (all), web (all)');
  assert.equal(agentTools({ disallowedTools: 'mcp__*' }), 'All tools except every MCP tool');
  assert.equal(agentTools(frontmatter('---\ntools: [\n  Read,\n  Grep\n]\nmodel: opus\n---\n').meta), 'Read, Grep');
});

test('skillOverrides: "off" parks a skill, and a skill only you can start is marked', () => {
  const skill = (extra = '') => `---\ndescription: d\n${extra}---\nBody`;
  const { nodes } = buildHome({
    '.claude/settings.json': JSON.stringify({ skillOverrides: { a: 'off', b: 'user-invocable-only' } }),
    '.claude/skills/a/SKILL.md': skill(), '.claude/skills/b/SKILL.md': skill(), '.claude/skills/c/SKILL.md': skill('disable-model-invocation: true\n'), '.claude/skills/d/SKILL.md': skill(),
  });
  const s = (id) => nodes.find((n) => n.id === `skill:${id}`);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => [s(id).active, s(id).manual]), [[false, undefined], [true, true], [true, true], [true, undefined]]);
});

test('project folder names lose the home part on Windows, macOS and Linux', () => {
  const { redact } = createRedactor('ada.l');
  assert.equal(redact('C--Users-ada-l-Code-shop'), 'Code-shop');
  assert.equal(redact('-Users-ada-l-Code-shop'), 'Code-shop');
  assert.equal(redact('-home-ada-l-shop'), 'shop');
});
