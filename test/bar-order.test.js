// The action bar shows two rows in a fight and one outside it. The default order (src/data/bars.js) must put what a role
// needs in those two rows, lose no ability, and keep Eat and Drink in reach while the bar is folded.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { D } = require('./world');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const cut = (from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return src.slice(i, j); };
const barShown = new Function('G', 'D', cut('  function barShown(', "  // the player's own bar layout") + '; return barShown;')({ fight: null }, { ABILITIES: { buff: { target: 'party' }, hit: { target: 'enemy' } } });
const poolAt = (cls, lvl) => D.CLASSES[cls].abilities.filter((a) => D.ABILITIES[a].lvl <= lvl && (!D.ABILITIES[a].instrument || a === 'play_lute'))
  .concat(['step_back', 'eat'], D.CLASSES[cls].resource === 'mana' ? ['drink'] : [], ['potion']);

test('every class and role has an order, made of its own abilities', () => {
  for (const cls of Object.keys(D.CLASSES)) for (const role of D.CLASSES[cls].roles || [D.CLASSES[cls].role]) {
    const L = (D.BARS[cls] || {})[role]; assert.ok(L, cls + ' ' + role);
    for (const id of L.hit.concat(L.keep)) assert.ok(id === 'step_back' || (D.ABILITIES[id] && D.ABILITIES[id].cls === cls), `${cls} ${role}: ${id}`);
  }
});

test('at every level the order holds each ability once, with Step Back, the interrupt and the Potion in the first two rows', () => {
  for (const cls of Object.keys(D.BARS)) for (const role of Object.keys(D.BARS[cls])) for (let lvl = 1; lvl <= 60; lvl++) {
    const pool = poolAt(cls, lvl), o = D.barOrder(pool, cls, role), top = o.slice(0, 14), at = `${cls} ${role} ${lvl}`;
    assert.deepStrictEqual(o.slice().sort(), pool.slice().sort(), at);
    assert.ok(top.includes('step_back') && top.includes('potion'), at);
    const kick = pool.find((id) => D.ABILITIES[id].interrupt); if (kick) assert.ok(top.includes(kick), at + ': ' + kick);
  }
});

test('an ability in no list still gets a button, after the listed ones', () => {
  const o = D.barOrder(['zz_new', 'heroic_strike', 'step_back', 'potion'], 'warrior', 'dps');
  assert.deepStrictEqual(o, ['heroic_strike', 'step_back', 'zz_new', 'potion']);
});

test('folded outside a fight, Eat and Drink are always shown and each button keeps its own slot number (its key)', () => {
  const slots = ['a', 'b', 'c', null, 'd', 'e', 'f', 'g', 'eat', 'drink', 'h'];
  const s = barShown(slots, 7, false);
  assert.strictEqual(s.length, 7);
  for (const id of ['eat', 'drink']) assert.ok(s.some((x) => x[0] === id), id);
  for (const [id, i] of s) if (id) assert.strictEqual(slots[i], id);
  assert.strictEqual(new Set(s.map((x) => x[0])).size, 7, 'nothing twice');
  assert.deepStrictEqual(barShown(slots, 7, true).map((x) => x[0]), slots.slice(0, 7), 'a fight changes nothing');
  assert.deepStrictEqual(barShown(['eat', 'b', 'c', 'drink'], 3, false).map((x) => x[0]), ['eat', 'b', 'drink']);
});

test('between fights an empty place goes to a folded buff, never to an attack', () => {
  const s = barShown(['a', null, null, 'eat', 'hit', 'buff'], 4, false);
  assert.deepStrictEqual(s, [['a', 0], ['buff', 5], [null, 2], ['eat', 3]]);
});
