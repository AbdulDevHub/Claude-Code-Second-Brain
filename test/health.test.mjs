import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build.mjs';
import { checkHealth, HEALTH_KINDS, STALE_DAYS } from '../scripts/lib/health.mjs';
import { BrainGraph, stripCode } from '../scripts/lib/graph.mjs';

const DEMO_HOME = fileURLToPath(new URL('../demo/ada', import.meta.url));
const kinds = (health, id) => health.filter((h) => h.id === id).map((h) => h.kind).sort();

test('demo build flags the untidy memory and lists parked tools', () => {
  const { health, stats } = JSON.parse(build({ home: DEMO_HOME }).json);
  assert.deepEqual(kinds(health, 'memory:Code-weather-app/offline-mode'), ['missing-link', 'no-description', 'orphan', 'unindexed']);
  assert.deepEqual(kinds(health, 'memory:Code-weather-app/units-preference'), ['one-project'], 'indexed, described and linked; about how you like to work');
  assert.deepEqual(kinds(health, 'memory:Code-weather-site/units-preference').includes('duplicate'), true, 'left behind when the project folder was renamed');
  assert.equal(health.filter((h) => h.kind === 'parked').length, stats.skills.total - stats.skills.active + stats.mods.total - stats.mods.active + stats.mcp.total - stats.mcp.active);
  assert.equal(stats.health.flagged, 3, 'offline-mode memory, the leftover copy and the hook whose script is missing');
  assert.equal(stats.health.clean, stats.health.checked - 3);
});

test('an agent or skill asking for an unknown model is flagged', () => {
  const g = new BrainGraph({ redact: (s) => s });
  g.addNode('agent:a', { label: 'a', type: 'agent', desc: 'd', model: 'gpt-4o' });
  g.addNode('agent:b', { label: 'b', type: 'agent', desc: 'd', model: 'inherit' });
  g.addNode('skill:c', { label: 'c', type: 'skill', desc: 'd', model: 'claude-haiku-4-5' });
  g.addNode('agent:d', { label: 'd', type: 'agent', desc: 'd', model: 'arn:aws:profile/x', defaultModel: true }); // from settings, not its file
  const items = checkHealth(g).items.filter((i) => i.kind === 'unknown-model');
  assert.deepEqual(items.map((i) => i.id), ['agent:a']);
});

test('unindexed only applies inside a project that has its own MEMORY.md; real files are not broken links', () => {
  const g = new BrainGraph({ redact: (s) => s });
  // Two projects with the same label: only the first has an index.
  const p1 = g.addNode('project:a', { label: 'Same', type: 'project', body: '- [x](x.md)' });
  const p2 = g.addNode('project:b', { label: 'Same', type: 'project', body: '' });
  const m1 = g.addNode('memory:a/y', { label: 'Y', type: 'memory', project: 'Same', desc: 'd' });
  const m2 = g.addNode('memory:b/z', { label: 'Z', type: 'memory', project: 'Same', desc: 'd' });
  g.link(p1, m1); g.link(p2, m2);
  g.register(m2, { text: 'See [readme](../../package.json.md) and [real](../README.md).', dir: fileURLToPath(new URL('.', import.meta.url)) });
  g.resolveCrossLinks();
  const items = checkHealth(g).items;
  assert.deepEqual(items.filter((h) => h.kind === 'unindexed').map((h) => h.id), ['memory:a/y']);
  assert.deepEqual(items.filter((h) => h.kind === 'missing-link').map((h) => h.detail), ['points to "../../package.json.md", which doesn\'t exist yet']);
});

test('stale uses the build clock', () => {
  const later = Date.now() + (STALE_DAYS + 5) * 86_400_000;
  const { health } = JSON.parse(build({ home: DEMO_HOME, now: later }).json);
  assert.ok(health.some((h) => h.kind === 'stale' && h.id.startsWith('memory:')));
  const { health: fresh } = JSON.parse(build({ home: DEMO_HOME }).json);
  assert.ok(!fresh.some((h) => h.kind === 'stale'));
});

test('public builds keep health and leak nothing', () => {
  const { json } = build({ home: DEMO_HOME, omitBodies: true });
  const { health } = JSON.parse(json);
  assert.ok(health.some((h) => h.kind === 'missing-link'), 'checks run before bodies are dropped');
  for (const secret of ['demo-secret-token-123', 'hunter2', 'Authorization']) assert.ok(!json.includes(secret));
});

test('links inside code are documentation, not broken links', () => {
  assert.equal(stripCode('see `[[example]]` and\n```\n[[also]]\n```\n~~~sh\n[[ -f x ]]\n~~~\n    [[indented]]\n[[real]]').match(/\[\[(\w+)/g).join(), '[[real');
  const g = new BrainGraph({ redact: (s) => s });
  const id = g.addNode('memory:a', { label: 'A', type: 'memory', desc: 'x' });
  g.register(id, { slugs: ['a'], text: 'Template: `[[name]]`. Real: [[ghost]].' });
  g.resolveCrossLinks();
  assert.deepEqual(checkHealth(g).items.filter((h) => h.kind === 'missing-link').map((h) => h.detail), ['points to "ghost", which doesn\'t exist yet']);
});

test('copies are found by text, and only the older one is listed', () => {
  const g = new BrainGraph({ redact: (s) => s });
  const text = 'Show metric units unless the user flips the toggle in settings.';
  g.addNode('memory:a/x', { label: 'X', type: 'memory', desc: 'd', project: 'New', body: text, mtime: 2000 });
  g.addNode('memory:b/x', { label: 'X', type: 'memory', desc: 'd', project: 'Old', body: `${text.toUpperCase()}\n\n`, mtime: 1000 });
  g.addNode('memory:c/y', { label: 'Y', type: 'memory', desc: 'd', body: 'short', mtime: 1 });
  g.addNode('memory:c/z', { label: 'Z', type: 'memory', desc: 'd', body: 'short', mtime: 2 });
  const items = checkHealth(g, 3000).items.filter((i) => i.kind === 'duplicate');
  assert.deepEqual(items.map((i) => i.id), ['memory:b/x']);
  assert.match(items[0].detail, /the one in New$/);
});

test('public builds still find copies, although bodies are dropped', () => {
  const { health } = JSON.parse(build({ home: DEMO_HOME, omitBodies: true }).json);
  assert.equal(health.filter((h) => h.kind === 'duplicate').length, 1);
});

test('an index or CLAUDE.md past its limit is flagged', () => {
  const g = new BrainGraph({ redact: (s) => s });
  g.addNode('core', { label: 'Claude', type: 'core', body: 'x', lines: 201 });
  g.addNode('project:long', { label: 'Long', type: 'project', body: 'x', lines: 201 });
  g.addNode('project:big', { label: 'Big', type: 'project', body: 'x'.repeat(25_001), lines: 3 });
  g.addNode('project:fine', { label: 'Fine', type: 'project', body: 'x', lines: 200 });
  const { items, summary } = checkHealth(g);
  assert.deepEqual(items.filter((i) => i.kind === 'index-too-long').map((i) => i.id), ['project:long', 'project:big']);
  assert.deepEqual(items.filter((i) => i.kind === 'long-rules').map((i) => i.id), ['core']);
  assert.deepEqual([summary.checked, summary.clean], [3, 1], 'long instructions are advice and do not lower the score');
});

test('the page gets every kind with a prompt that names the files and asks before changing them', () => {
  const { healthKinds, health } = JSON.parse(build({ home: DEMO_HOME }).json);
  assert.deepEqual(healthKinds.map((k) => k.kind), HEALTH_KINDS.map((k) => k.kind));
  assert.ok(health.every((h) => healthKinds.some((k) => k.kind === h.kind)));
  const prompt = (kind) => healthKinds.find((k) => k.kind === kind).prompt;
  assert.match(prompt('duplicate'), /projects\/\*Code-weather-site\/memory\/units-preference\.md: same text.*\(~\/\.claude\/projects\/\*Code-weather-app\//);
  assert.match(prompt('duplicate'), /wait for my OK/);
  assert.equal(prompt('parked'), '', 'parked tools need no fixing');
  assert.equal(prompt('unknown-model'), '', 'no items, no prompt');
});
