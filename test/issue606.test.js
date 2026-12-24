// Crafting from the Professions screen (#606): pick how many, and the screen stays open while they are made.
// ui.js does not load in Node, so the recipe card is cut out of its source and run against small stand-ins.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const cut = (from, to) => { const i = src.indexOf(from); assert.ok(i >= 0, 'found ' + from); const j = src.indexOf(to, i); assert.ok(j > i, 'found ' + to); return src.slice(i, j); };

function world(o) {
  const calls = [], kids = (n) => (n && n.kids ? [n, ...n.kids.flatMap(kids)] : []);
  let shown = null;
  const h = (tag, a, ...k) => ({ tag, a: a || {}, kids: k.flat().filter((x) => x != null).map((x) => (x.tag ? x : { tag: '#', a: {}, kids: [], text: String(x) })) });
  const text = (n) => (n.text || '') + n.kids.map(text).join('');
  const G = { craftable: () => o.can, craftFit: () => o.fit, matCount: () => 9, copyItem: (x) => x, craft: (id, n) => { calls.push(['craft', id, n]); return true; } };
  const D = { ITEMS: { bar: { name: 'Bar' }, ore: { name: 'Ore' } } };
  const card = new Function('k', 'colOf', 'G', 'D', 'Pd', 'h', 'closeDialog', 'closeSheet', 'openCookBar', 'paintCraft', 'showDialog', 'itemTip', 'aiFact',
    cut('      const recipeCard = (r, want) => {', '      // four short lists (v10.21)') + '; return recipeCard;')(
    o.k || 'smithing', () => o.col || 0, G, D, { name: 'Smithing' }, h, () => calls.push(['closeDialog']), () => calls.push(['closeSheet']), (id, n) => calls.push(['cook', id, n]), () => {}, (c) => { shown = h('div', null, ...c); }, () => h('i'), (l, v) => h('div', null, l, v));
  const btns = () => kids(shown).filter((n) => n.tag === 'button');
  const find = (l) => btns().find((n) => text(n) === l);
  card({ id: 'r', makes: 'bar', n: 1, mats: { ore: 1 }, sk: [1] });
  return { calls, find, labels: () => btns().map(text), tap: (l) => { const b = find(l); assert.ok(b, `a "${l}" button in ${btns().map(text)}`); assert.ok(!b.a.disabled, l + ' is enabled'); b.a.onclick(); } };
}

test('+ picks how many, Create makes that many and the Professions screen stays open', () => {
  const w = world({ can: 5, fit: 5 });
  w.tap('+'); w.tap('+'); w.tap('Create 3');
  assert.deepStrictEqual(w.calls, [['craft', 'r', 3], ['closeDialog']]);
});
test('the number stays between 1 and what fits in the bags', () => {
  const w = world({ can: 5, fit: 2 });
  assert.ok(w.find('−').a.disabled); w.tap('Max'); assert.ok(w.find('+').a.disabled); w.tap('Create 2');
  assert.deepStrictEqual(w.calls[0], ['craft', 'r', 2]);
});
test('with no room or no materials Create is off and there is nothing to pick', () => {
  for (const o of [{ can: 5, fit: 0 }, { can: 0, fit: 0 }]) { const w = world(o); assert.ok(w.find('Create').a.disabled); assert.ok(!w.find('+')); }
});
test('cooking takes the picked number to the heat bar, and neither closes the screen', () => {
  const w = world({ k: 'cooking', can: 4, fit: 0 }); w.tap('+'); w.tap('Cook 2');
  assert.deepStrictEqual(w.calls, [['closeDialog'], ['cook', 'r', 2]]);
  assert.ok(!/closeSheet\(/.test(cut('  function openCookBar(', '  // ---------- professions (v3)')));
});
