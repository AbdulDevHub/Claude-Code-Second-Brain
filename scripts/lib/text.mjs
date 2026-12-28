// Small file and text helpers shared by the scanners.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Reads a text file as UTF-8 with LF line endings and no BOM. */
export const read = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

/** Reads JSON, returning `fallback` when the file is missing or malformed. */
export function readJson(path, fallback = {}) {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(read(path)); } catch { return fallback; }
}

/** A JSON object, or {} for null, arrays and other values that valid-but-odd files can hold. */
export const objectOr = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** Lists a directory, or returns [] when it does not exist or is a file. */
export const ls = (path) => (isDir(path) ? readdirSync(path) : []);

/** The markdown files directly in a folder. A folder or dead link that ends in ".md" is not one. */
export const lsMarkdown = (path) => ls(path).filter((f) => f.endsWith('.md') && isFile(join(path, f)));

export const isFile = (path) => existsSync(path) && statSync(path).isFile();
export const isDir = (path) => existsSync(path) && statSync(path).isDirectory();
const ZIP_EPOCH_END = Date.UTC(1981, 0, 1); // files unpacked from a zip without dates say 1 January 1980
/** A file's date, or 0 (undated) for that placeholder, which would stretch the timeline back to 1980. */
export const mtime = (path) => { const t = statSync(path).mtimeMs; return t < ZIP_EPOCH_END ? 0 : t; };
/** When a memory was last written: the `modified` date Claude Code keeps in its frontmatter, or the file's own date. */
export const modifiedAt = (meta, path) => Date.parse(meta.metadata?.modified || meta.modified || '') || mtime(path);
export const titleCase = (s) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
/** Claude model families, newest naming first. */
export const MODEL_FAMILIES = ['fable', 'opus', 'sonnet', 'haiku'];
/**
 * Family of a `model:` value ("opus", "claude-sonnet-4-5", "opusplan", "sonnet[1m]").
 * null when it defers to the session ("inherit", "default", empty); undefined when it names no known family.
 */
export function modelFamily(value) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v || v === 'inherit' || v === 'default') return null;
  return MODEL_FAMILIES.find((f) => v.includes(f));
}
/**
 * Every model the Models hub knows. Claude families come first and match a capitalised name or `claude-<family>`;
 * the rest match their usual spellings. Models nothing names still appear, as inactive.
 */
export const MODEL_CATALOG = [
  ...MODEL_FAMILIES.map((id) => ({ id, label: titleCase(id), maker: 'Anthropic', match: new RegExp(`(^|[^\\w-])(${titleCase(id)}|claude-${id})(?![\\w-])`) })),
  { id: 'gemini-flash', label: 'Gemini Flash', maker: 'Google', match: /\bgemini[- ](?:[\d.]+[- ])?flash\b|\bgemini-flash\b/i },
  { id: 'gemini-pro', label: 'Gemini Pro', maker: 'Google', match: /\bgemini[- ](?:[\d.]+[- ])?pro\b/i },
  { id: 'gemini-helium', label: 'Gemini Helium', maker: 'Google', match: /\bgemini[- ](?:[\d.]+[- ])?helium\b/i },
  { id: 'gemini-hydrogen', label: 'Gemini Hydrogen', maker: 'Google', match: /\bgemini[- ](?:[\d.]+[- ])?hydrogen\b/i },
  { id: 'nano-banana', label: 'Nano Banana', maker: 'Google', match: /\bnano[- ]banana\b/i },
  { id: 'gemma', label: 'Gemma', maker: 'Google', match: /\bgemma[\d.]*\b/i },
  { id: 'gpt-luna', label: 'ChatGPT Luna', maker: 'OpenAI', match: /\b(?:chat)?gpt[- ](?:[\d.]+[- ])?luna\b/i },
  { id: 'gpt', label: 'GPT', maker: 'OpenAI', match: /\bgpt-\d(?![\d.]*[- ]luna)|\bo[34]-mini\b/i },
  { id: 'grok', label: 'Grok', maker: 'xAI', match: /\bgrok(?:[- ]\d[\w.]*)?\b/i },
  { id: 'llama', label: 'Llama', maker: 'Meta', match: /\bllama[- ]?\d/i },
  { id: 'deepseek', label: 'DeepSeek', maker: 'DeepSeek', match: /\bdeepseek\b/i },
  { id: 'qwen', label: 'Qwen', maker: 'Alibaba', match: /\bqwen[\d.]*/i },
  { id: 'mistral', label: 'Mistral', maker: 'Mistral AI', match: /\bmistral\b|\bcodestral\b/i },
  { id: 'kimi', label: 'Kimi', maker: 'Moonshot', match: /\bkimi\b/i },
  { id: 'glm', label: 'GLM', maker: 'Zhipu', match: /\bglm-\d/i },
  { id: 'nemotron', label: 'Nemotron', maker: 'NVIDIA', match: /\bnemotron\b/i },
  { id: 'laguna', label: 'Laguna', maker: 'Poolside', match: /\b(?:poolside-)?laguna\b/i },
];
/** Catalog entry a model id or name belongs to ("qwen3.8-27b" → Qwen), or undefined. */
export const catalogModel = (value) => MODEL_CATALOG.find((m) => m.match.test(String(value ?? '')) || String(value ?? '').toLowerCase().includes(m.id));
/** How Claude Code turns a folder path into a name under ~/.claude/projects: every other character becomes "-". */
export const encodePath = (path) => path.replace(/[^A-Za-z0-9]/g, '-');
export const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** First `# Heading` of a markdown document, without a trailing "(...)" aside. */
export const firstHeading = (text) => text.match(/^# (.+)/m)?.[1].replace(/\s*\(.*\)$/, '').trim();

/** The `- item` lines under a bare `key:`, from line `from`. A `- name:` item (an inline MCP server) gives its name. */
function listItems(lines, from) {
  const items = [];
  let depth = null;
  for (let i = from; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)- +(.*)$/);
    if (m && (depth === null || m[1].length === depth)) { depth = m[1].length; items.push(m[2].replace(/:(\s.*)?$/, '').replace(/^(["'])(.*)\1$/, '$2').trim()); }
    else if (/^\S/.test(lines[i])) break;
  }
  return items.filter(Boolean);
}

/**
 * Minimal YAML frontmatter parser: top-level `key: value`, one level of nesting (`metadata:` + indented keys),
 * block lists (`tools:` + `- item` lines, joined with ", "), `[a, b]` lists over several lines and folded/literal block scalars (`>` / `|`).
 * Deeper nesting is skipped, so a key inside an inline MCP server can't pass for one of the file's own.
 */
export function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  let parent = null, depth = 0;
  const joined = m[1].replace(/^[\w-]+:[ \t]*\[[^\]\n]*(?:\n(?:[ \t]+|(?=\]))[^\]\n]*)+\]/gm, (list) => list.replace(/\s*\n\s*/g, ' '));
  const lines = joined.split('\n');
  for (const [i, line] of lines.entries()) {
    const kv = line.match(/^(\s*)([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    const [, indent, key, raw] = kv;
    const val = raw.replace(/^(["'])(.*)\1$/, '$2');
    if (indent) { if (parent && indent.length === depth) meta[parent][key] = val; continue; }
    // A bare `key:` is a parent only when indented keys follow; otherwise it is an empty value.
    else if (!raw && /^\s+[\w-]+:/.test(lines[i + 1] ?? '')) { parent = key; depth = lines[i + 1].match(/^\s+/)[0].length; meta[key] = {}; }
    else { parent = null; meta[key] = raw ? val : listItems(lines, i + 1).join(', '); }
  }
  for (const [key, val] of Object.entries(meta)) {
    if (!['>', '|', '>-', '|-'].includes(val)) continue;
    const block = m[1].match(new RegExp(`^${escapeRegExp(key)}:.*\\n((?:[ \\t]+.*(?:\\n|$))+)`, 'm'));
    meta[key] = block ? block[1].split('\n').map((l) => l.trim()).filter(Boolean).join(' ') : '';
  }
  return { meta, body: text.slice(m[0].length) };
}
