// The Lore Journal's lists: the pages you have, a screen at a time, and one line for the locked ones.
// ui.js does not load in Node, so the screen is cut out of its source and run against small stand-ins.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const cut = (from, to) => { const i = src.indexOf(from); assert.ok(i >= 0, 'found ' + from); const j = src.indexOf(to, i); assert.ok(j > i, 'found ' + to); return src.slice(i, j); };
const text = (n) => (n.text || '') + n.kids.map(text).join('');
const all = (n) => [n, ...n.kids.flatMap(all)];
const byCls = (n, c) => all(n).filter((x) => (x.a.class || '').split(' ').includes(c));

function world(LORE, open, read = [], level = 20) {
  const node = (x) => (x.tag ? x : { tag: '#', a: {}, kids: [], text: String(x) }), ok = (x) => x != null && x !== false;
  const h = (tag, a, ...k) => ({ tag, a: a || {}, kids: k.flat().filter(ok).map(node), append(...x) { this.kids.push(...x.filter(ok).map(node)); } });
  const ui = { sheetBody: {} }; let body = null;
  const openSheet = (id, t, s, f) => { ui.sheetFn = () => { body = h('div'); f(body); }; ui.sheetFn(); };
  const pageOf = (key, list, per) => ({ items: list.slice(0, per), bar: list.length > per ? h('div', { class: 'pager' }) : null });
  const G = { S: { player: { level } } }, D = { LORE, MOBS: {} };
  const openLore = new Function('ui', 'B', 'openSheet', 'h', 'G', 'D', 'window', 'CS', 'pageOf', 'loreKeys', 'loreOpen', 'loreRead', 'loreVisible', 'loreLvl', 'loreHint', 'firstSentence', 'markLoreRead', 'renderNavDots', 'img', 'art', 'mobArt',
    cut('  const LORE_TABS = [', '  const chapterReady = (c) =>') + '; return openLore;')(ui, { midName: (n) => n.replace(/^The /, 'the ') }, openSheet, h, G, D, { CS: 1 }, { byId: (id) => ({ level: +id }) }, pageOf, () => Object.keys(LORE), (k) => open.includes(k), () => new Set(read), () => true, (E) => E.lvl, () => 'HINT', (t) => t, (k) => read.push(k), () => {}, () => h('i'), () => '', () => '');
  openLore();
  return { body: () => body, titles: () => byCls(body, 'row').filter((r) => !/lore-more/.test(r.a.class)).map((r) => text(byCls(r, 't')[0].kids[0])), more: () => byCls(body, 'lore-more')[0], tab: (l) => all(body).find((n) => n.tag === 'button' && text(n) === l).a.onclick() };
}
const page = (section, title, more) => Object.assign({ section, title, lvl: 1, text: ['Once.'] }, more);

test('the locked pages are one line that says what opens next; no ??? rows until you ask', () => {
  const w = world({ a: page('story', 'A', { chapter: '1' }), b: page('story', 'B', { chapter: '30' }), c: page('story', 'C', { chapter: '40' }) }, ['a']);
  assert.deepStrictEqual(w.titles(), ['A']); assert.strictEqual(text(w.more()), '2 lockedNext: level 30›'); assert.doesNotMatch(text(w.body()), /\?\?\?/);
  w.more().a.onclick(); assert.deepStrictEqual(w.titles(), ['???', '???']); assert.match(text(w.body()), /Locked2 pages/);
  all(w.body()).find((n) => text(n) === '‹ Story' && n.tag === 'button').a.onclick(); assert.deepStrictEqual(w.titles(), ['A']);
});
test('a near dungeon or zone is named as the next one, a far one gives only its level', () => {
  const near = world({ d: page('dungeon', 'The Pit', { dungeon: 'd', lvl: 24 }) }, []); near.tab('Dungeons'); assert.match(text(near.more()), /Next: clear the Pit/);
  const far = world({ z: page('zone', 'Far Sands', { zone: 'z', lvl: 50 }) }, []); far.tab('Zones'); assert.match(text(far.more()), /Next: level 50/); assert.doesNotMatch(text(far.body()), /Far Sands/);
});
test('unread pages come first, but the story keeps its order; a full tab has no locked line', () => {
  const w = world({ s1: page('story', 'S1'), s2: page('story', 'S2'), z1: page('zone', 'Z1', { zone: 'a' }), z2: page('zone', 'Z2', { zone: 'b' }) }, ['s1', 's2', 'z1', 'z2'], ['s1', 'z1']);
  assert.deepStrictEqual(w.titles(), ['S1', 'S2']); assert.ok(!w.more()); w.tab('Zones'); assert.deepStrictEqual(w.titles(), ['Z2', 'Z1']);
});
test('many pages come a screen at a time', () => {
  const L = {}; for (let i = 0; i < 40; i++) L['z' + i] = page('zone', 'Z' + i, { zone: 'z' + i });
  const w = world(L, Object.keys(L)); w.tab('Zones'); assert.strictEqual(w.titles().length, 7); assert.strictEqual(byCls(w.body(), 'pager').length, 1);
});
