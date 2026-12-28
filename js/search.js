// Search: finds nodes by any words, in any order, and picks the line to show under each result.
// Pure functions with no DOM, so the tests can run them. Exposes window.NeuralSearch = { search, highlight, matchLine }.
(() => {
  const WORD = /[\p{L}\p{N}]+/gu;
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Quotes, commas and other marks around a word don't count; a word that is only marks stays as it is.
  const wordsOf = (q) => [...new Set(fold(q).split(/\s+/).filter(Boolean).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || w))];
  const plainWords = (q) => [...new Set(fold(q).match(WORD) || [])]; // for marking text: "ui-checker" is two words there
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const cache = new WeakMap(); // node -> its searchable text, folded once
  function textOf(n) {
    if (!cache.has(n)) cache.set(n, { label: fold(n.label), where: fold(`${n.project || ''} ${n.sub || ''} ${n.file || ''}`), desc: fold(n.desc), body: fold(n.body) });
    return cache.get(n);
  }

  // How well one word fits a node: its title counts most, then its description, then its project or path, then its text.
  // Inside longer text a word has to start a word, so "art" doesn't find "start".
  function wordScore(t, w, re) {
    if (re.test(t.label)) return 8;
    if (w.length > 1 && t.label.includes(w)) return 5;
    if (re.test(t.desc)) return 3;
    if (re.test(t.where)) return 2;
    return re.test(t.body) ? 1 : 0;
  }

  /** Every node that holds all the words of `query`, best first: [{ n, score }]. */
  function search(nodes, query) {
    const words = wordsOf(query);
    if (!words.length) return [];
    const res = words.map((w) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc(w)}`, 'u'));
    const phrase = words.join(' '), hits = [];
    for (const n of nodes) {
      const t = textOf(n);
      let score = 0;
      for (let i = 0; i < words.length; i++) {
        const s = wordScore(t, words[i], res[i]);
        if (!s) { score = 0; break; }
        score += s;
      }
      if (!score) continue;
      if (t.label === phrase) score += 20;
      else if (words.length > 1 && t.label.includes(phrase)) score += 6;
      else if (words.length > 1 && (t.desc.includes(phrase) || t.body.includes(phrase))) score += 2;
      hits.push({ n, score });
    }
    return hits.sort((a, b) => b.score - a.score || (b.n.mtime || 0) - (a.n.mtime || 0) || a.n.label.localeCompare(b.n.label));
  }

  /** How many characters at the start of `raw` make up the folded word `w`: accents and some scripts change length when folded. */
  function markedLength(raw, w) {
    let folded = 0, at = 0;
    for (const c of raw) { if (folded >= w.length) break; folded += fold(c).length; at += c.length; }
    return at;
  }

  /** The words of `query` marked inside `text`: [{ text, hit }], in order. */
  function highlight(text, query) {
    const words = plainWords(query).sort((a, b) => b.length - a.length);
    const parts = [];
    let last = 0;
    for (const m of String(text).matchAll(WORD)) {
      const w = words.find((x) => fold(m[0]).startsWith(x));
      if (!w) continue;
      if (m.index > last) parts.push({ text: text.slice(last, m.index), hit: false });
      last = m.index + markedLength(m[0], w);
      parts.push({ text: text.slice(m.index, last), hit: true });
    }
    if (last < text.length) parts.push({ text: text.slice(last), hit: false });
    return parts;
  }

  /** The line of a node's description or text that holds the most words of `query`, cut to about `max` characters. */
  function matchLine(n, query, max = 110) {
    const words = plainWords(query);
    let best = '', bestCount = 0;
    for (const raw of [n.desc, ...String(n.body || '').split('\n')]) {
      const line = String(raw || '').replace(/^[\s>#*-]+/, '').replace(/\[\[([^\]]+)\]\]|\[([^\]]+)\]\([^)]*\)/g, '$1$2').replace(/[*`_|]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const starts = fold(line).split(/[^\p{L}\p{N}]+/u);
      const count = words.filter((w) => starts.some((s) => s.startsWith(w))).length;
      if (count > bestCount) { best = line; bestCount = count; }
    }
    if (!best) return n.desc || '';
    if (best.length <= max) return best;
    const first = highlight(best, query)[0];
    const at = first && !first.hit ? first.text.length : 0; // keep the first match in view
    const from = at > max * 0.6 ? best.lastIndexOf(' ', at - Math.round(max * 0.3)) + 1 : 0;
    return `${from ? '…' : ''}${best.slice(from, from + max).trimEnd()}${from + max < best.length ? '…' : ''}`;
  }

  window.NeuralSearch = { search, highlight, matchLine };
})();
