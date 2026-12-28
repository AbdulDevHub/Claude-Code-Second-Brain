import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// search.js is a classic browser script; run it and the demo brain in a sandbox with a stub `window`.
const sandbox = { window: {} };
for (const file of ['../demo/data.js', '../js/search.js']) vm.runInNewContext(readFileSync(new URL(file, import.meta.url), 'utf8'), sandbox);
const { NeuralSearch: Search, BRAIN } = sandbox.window;
const ids = (q, nodes = BRAIN.nodes) => [...Search.search(nodes, q)].map((h) => h.n.id);

test('search finds words in any order, and every word has to be there', () => {
  assert.equal(ids('rate api')[0], 'memory:Code-weather-app/api-rate-limits');
  assert.equal(ids('LIMITS   rate')[0], 'memory:Code-weather-app/api-rate-limits');
  assert.deepEqual(ids('rate zebra'), []);
  assert.deepEqual(ids('  '), []);
});

test('search ranks titles over descriptions over text, then newest first', () => {
  const n = (id, label, desc = '', body = '', mtime = 0) => ({ id, label, desc, body, mtime });
  const nodes = [n('body', 'One', '', 'about cats'), n('desc', 'Two', 'cats here'), n('old', 'Cats and dogs', '', '', 1), n('new', 'Big cats', '', '', 2), n('exact', 'Cats'), n('no', 'Concatsenate me', '', 'xcats')];
  assert.deepEqual(ids('cats', nodes), ['exact', 'new', 'old', 'no', 'desc', 'body']);
});

test('search ignores accents and odd characters never break it', () => {
  const nodes = [{ id: 'a', label: 'Café notes' }];
  assert.deepEqual(ids('cafe', nodes), ['a']);
  for (const q of ['"cafe notes"', 'notes, café', 'cafe?']) assert.deepEqual(ids(q, nodes), ['a'], q);
  for (const q of ['(', '[a', 'c++', '\\', '*']) assert.doesNotThrow(() => ids(q));
});

test('the matching line is shown, cut around the match, with the words marked', () => {
  const node = { desc: 'Something else', body: `# Title\n\n${'filler words '.repeat(20)}then the **edge cache** rule\nlast` };
  const line = Search.matchLine(node, 'cache edge');
  assert.ok(line.length < 125 && line.startsWith('…') && line.includes('edge cache'), line);
  assert.deepEqual([...Search.highlight('Edge cache, always', 'cache edge')].filter((p) => p.hit).map((p) => p.text), ['Edge', 'cache']);
  assert.equal([...Search.highlight('a <b> ui-checker', 'ui-checker')].map((p) => p.text).join(''), 'a <b> ui-checker', 'nothing is lost');
  assert.deepEqual([...Search.highlight('한 한국 사람', '한')].map((p) => p.text), ['한', ' ', '한', '국 사람'], 'marking never repeats text');
  assert.equal(Search.matchLine({ desc: 'Only this', body: '' }, 'nothing'), 'Only this');
});
