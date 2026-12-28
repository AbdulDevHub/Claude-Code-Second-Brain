// Read-only health checks over the built graph: things worth tidying in ~/.claude.
// Pure function of the graph and `now`, so tests can pin the clock.
import { modelFamily } from './text.mjs';

export const STALE_DAYS = 120;
/** Claude Code loads this much of a MEMORY.md and drops the rest. */
export const INDEX_LIMIT = { lines: 200, bytes: 25_000 };
/** Anthropic's advice for a CLAUDE.md: longer files cost context and are followed less well. */
export const RULES_LINES = 200;
const DAY = 86_400_000;
const DOCS = new Set(['memory', 'note']);
const DESCRIBED = new Set(['memory', 'skill', 'agent', 'mod']);
const PARKABLE = new Set(['skill', 'mod', 'mcp', 'hook']);
const isIndex = (n) => n.id === 'note:index';
// Links from an index (MEMORY.md, notes/INDEX.md) don't count as a real connection for the orphan check.
const isIndexId = (id) => id === 'note:index' || id.startsWith('project:');

/**
 * Kinds in display order. `warn` kinds lower the score; `info` kinds are just listed. The page gets this list with the
 * data, so it lives only here. `fix` is the line under the heading; `ask` is what the copied prompt tells Claude to do.
 */
export const HEALTH_KINDS = [
  { kind: 'missing-script', level: 'warn', title: 'Hook script missing', fix: 'Restore the script or remove the hook from settings.json.',
    ask: 'These hooks point at a script that is gone, so they fail every time they fire. Find out whether each script moved. If it did, correct the path; if not, remove the hook.' },
  { kind: 'unknown-model', level: 'warn', title: 'Unknown model', fix: 'Set model: to fable, opus, sonnet, haiku or inherit.',
    ask: 'These files name a model that Claude Code does not know. Suggest the right `model:` value for each one.' },
  { kind: 'index-too-long', level: 'warn', title: 'Memory index too long', fix: 'Only the first 200 lines or 25 KB load. Keep one line per memory and move detail into the memory files.',
    ask: 'These MEMORY.md files are over the limit of 200 lines or 25 KB, and Claude Code drops everything past it. Shorten each to one line per memory, and move the detail into the memory files it lists.' },
  { kind: 'unindexed', level: 'warn', title: 'Not in the memory index', fix: 'Add a line for it to that project\'s MEMORY.md, or delete the file.',
    ask: 'These memories are missing from the MEMORY.md beside them, so Claude does not know they exist. Read each one. If it is still true, add one line for it to that MEMORY.md; if it is out of date, suggest deleting it.' },
  { kind: 'duplicate', level: 'warn', title: 'Saved twice', fix: 'Keep one copy. This often happens when a project folder is renamed or moved.',
    ask: 'These memories have the same text as another one, usually because a project folder was renamed or moved. Work out which project folder is still in use, keep that copy, and suggest deleting the other one along with its line in MEMORY.md.' },
  { kind: 'missing-link', level: 'warn', title: 'Links to nothing', fix: 'Write the missing memory or note, or fix the link.',
    ask: 'These files link to something that does not exist. Look for a file with a similar name. If there is one, fix the link; if not, remove it.' },
  { kind: 'no-description', level: 'warn', title: 'No description', fix: 'Add a description: line so Claude knows when it applies.',
    ask: 'These files have no `description:` in their frontmatter. Read each one and write a single line that says when it applies.' },
  { kind: 'long-rules', level: 'info', title: 'Long instructions', fix: 'Claude follows a CLAUDE.md under 200 lines better. Move parts that only matter sometimes into a skill.',
    ask: 'My CLAUDE.md is over 200 lines, and all of it loads in every session. Suggest what to cut, merge, or move into a skill or a rules file.' },
  { kind: 'one-project', level: 'info', title: 'Only known in one project', fix: 'These are about you or how you like to work, but only that project loads them. Move the ones that hold everywhere into CLAUDE.md.',
    ask: 'These memories are about me or how I like to work, but Claude only sees them inside one project. Read each one along with my ~/.claude/CLAUDE.md. List the ones that hold in every project and are not in CLAUDE.md yet, and suggest one short line for each. Leave out any that only make sense in their own project.' },
  { kind: 'orphan', level: 'info', title: 'Not linked', fix: 'Link it to related memories or notes with [[name]].', // common and harmless, so it doesn't lower the score
    ask: 'These files are not linked to anything. Where one is clearly related to another memory or note, suggest a [[name]] link. Skip the rest.' },
  { kind: 'stale', level: 'warn', title: 'Not touched lately', fix: 'Check it is still true, then update or delete it.',
    ask: `These files have not changed in over ${STALE_DAYS} days. Read each one, check what you can, and tell me which are still true, which need an update and which could go.` },
  { kind: 'parked', level: 'info', title: 'Parked', fix: 'Installed but switched off. Fine if that was on purpose.', ask: '' },
];

/** A prompt to paste into Claude Code that asks it to sort out one kind of problem, or '' when there is nothing to do. */
export function fixPrompt({ ask }, items, nodes) {
  if (!ask || !items.length) return '';
  const files = items.map((i) => { const n = nodes.get(i.id); return `- ${n?.file || i.label}: ${i.detail}${i.other ? ` (${i.other})` : ''}`; });
  const star = files.some((f) => f.includes('/projects/*')) ? ' (a * stands for the start of the folder name)' : '';
  return `${ask}\n\nShow me the changes you suggest, and wait for my OK before you edit or delete anything.\n\nFiles${star}:\n${files.join('\n')}\n`;
}

/** Groups documents whose text is the same once spacing and case are ignored. */
function sameText(docs, textOf) {
  const byText = new Map();
  for (const n of docs) {
    const key = textOf(n).toLowerCase().replace(/\s+/g, ' ').trim();
    if (key.length < 40) continue; // too short to call a copy
    if (!byText.has(key)) byText.set(key, []);
    byText.get(key).push(n);
  }
  return [...byText.values()].filter((g) => g.length > 1);
}

/**
 * @param {{ nodes: Map<string, object>, links: object[], refs: object[], unresolved: {source:string,target:string}[], documents?: Map<string, {text: string}> }} graph
 * @returns {{ items: {kind:string,id:string,label:string,detail:string,other?:string}[], kinds: object[], summary: object }}
 */
export function checkHealth(graph, now = Date.now()) {
  const nodes = [...graph.nodes.values()];
  const items = [];
  const add = (kind, n, detail, other) => items.push({ kind, id: n.id, label: n.label || n.id, detail, other }); // `other`: a second file the prompt names

  for (const { source, target } of graph.unresolved) {
    const n = graph.nodes.get(source);
    if (n) add('missing-link', n, `points to "${target}", which doesn't exist yet`);
  }

  const linked = new Set(), indexed = new Set();
  const refs = graph.refs || [];
  for (const r of refs) if (r.source.startsWith('project:')) indexed.add(r.target);
  for (const l of [...refs, ...graph.links.filter((l) => l.kind === 'mention')]) {
    if (l.source === l.target || isIndexId(l.source) || isIndexId(l.target)) continue;
    linked.add(l.source); linked.add(l.target);
  }
  // Memories whose own project has a non-empty MEMORY.md (matched by the project->memory structure link, not the lossy label).
  const underIndex = new Set();
  for (const l of graph.links) {
    const p = graph.nodes.get(l.source);
    if (l.kind === 'structure' && p?.type === 'project' && p.size > 0) underIndex.add(l.target);
  }

  // The newest copy stays; every other one is listed. (Public builds drop bodies, so the full text comes from `documents`.)
  const copies = new Set();
  for (const group of sameText(nodes.filter((n) => DOCS.has(n.type) && !isIndex(n)), (n) => graph.documents?.get(n.id)?.text ?? n.body ?? '')) {
    const [keep, ...rest] = group.sort((a, b) => (b.mtime || 0) - (a.mtime || 0) || a.id.localeCompare(b.id));
    for (const n of rest) { copies.add(n.id); add('duplicate', n, `same text as the one in ${keep.project || 'your notes'}`, keep.file); }
  }

  for (const n of nodes) {
    // A plugin's agent (`from`) isn't yours to describe.
    if (DESCRIBED.has(n.type) && !n.desc && !isIndex(n) && !(n.type === 'agent' && n.from)) add('no-description', n, 'no description in its frontmatter');
    if (n.type === 'project' && (n.lines > INDEX_LIMIT.lines || n.size > INDEX_LIMIT.bytes)) add('index-too-long', n, `${n.lines} lines, ${(n.size / 1000).toFixed(1)} KB`);
    if (n.type === 'core' && n.lines > RULES_LINES) add('long-rules', n, `${n.lines} lines, about ${Math.round(n.size / 4)} tokens in every session`);
    if (n.type === 'memory' && underIndex.has(n.id) && !indexed.has(n.id)) add('unindexed', n, 'not listed in MEMORY.md, so Claude doesn\'t know it is there');
    if (n.type === 'memory' && (n.sub === 'feedback' || n.sub === 'user') && !copies.has(n.id)) {
      add('one-project', n, n.sub === 'user' ? 'about you' : 'how you like to work');
    }
    if (DOCS.has(n.type) && !isIndex(n)) {
      if (!linked.has(n.id)) add('orphan', n, 'no links to other memories, notes or tools');
      const days = n.mtime ? Math.floor((now - n.mtime) / DAY) : 0;
      if (days > STALE_DAYS) add('stale', n, `last edited ${days} days ago`);
    }
    if ((n.type === 'agent' || n.type === 'skill') && n.model && !n.defaultModel && modelFamily(n.model) === undefined) add('unknown-model', n, `asks for model "${n.model}", which isn't Fable, Opus, Sonnet or Haiku`);
    if (n.type === 'hook' && n.missing === true) add('missing-script', n, 'its script file is gone, so this hook fails every time it fires');
    // A parked mod is already listed; its hooks being off follows from that, so they aren't listed again.
    if (PARKABLE.has(n.type) && n.active === false && !(n.type === 'hook' && n.from)) add('parked', n, n.type === 'hook' ? 'all hooks are off (disableAllHooks)' : 'switched off');
  }

  const warnKinds = new Set(HEALTH_KINDS.filter((k) => k.level === 'warn').map((k) => k.kind));
  const flagged = new Set(items.filter((i) => warnKinds.has(i.kind)).map((i) => i.id));
  const checked = nodes.filter((n) => ((DESCRIBED.has(n.type) || DOCS.has(n.type) || n.type === 'hook' || (n.type === 'project' && n.size > 0)) && !isIndex(n)) || flagged.has(n.id)).length;
  const ofKind = (kind) => items.filter((i) => i.kind === kind);
  const counts = Object.fromEntries(HEALTH_KINDS.map(({ kind }) => [kind, ofKind(kind).length]));
  const kinds = HEALTH_KINDS.map((k) => ({ kind: k.kind, level: k.level, title: k.title, fix: k.fix, prompt: fixPrompt(k, ofKind(k.kind), graph.nodes) }));
  return { items, kinds, summary: { checked, clean: checked - flagged.size, flagged: flagged.size, counts } };
}
