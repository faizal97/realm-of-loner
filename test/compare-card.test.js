// The side-by-side card for a loot roll and Bags → Inspect: the new item's numbers, the difference, and yours.
// ui.js does not load in Node, so the card is cut out of its source and run against small stand-ins.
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

function world(cur, o = {}) {
  const shown = [];
  const h = (tag, a, ...k) => ({ tag, a: a || {}, kids: k.flat().filter((x) => x != null && x !== false).map((x) => (x.tag ? x : { tag: '#', a: {}, kids: [], text: String(x) })), append(x) { this.kids.push(x); } });
  const score = (x) => Object.values(x.stats || {}).reduce((a, b) => a + b, 0);
  const G = { S: { player: { cls: 'warrior', level: 60, equip: { chest: cur, finger: o.finger } } }, HARD_STEPS: 2, role: () => 'dps', itemPower: (x) => x.ip, itemScore: score, canUseItem: () => !o.cant,
    effectOf: (x) => (x.effect ? { name: x.effect, desc: () => 'Does a thing.' } : null), hasDur: () => true, durOf: () => (o.broken ? 0 : 80) };
  const D = { GEAR_SLOTS: ['chest', 'finger'], QUALITY: { 1: { color: '#fff' } }, ITEMS: {}, SETS: {}, fxGrow: () => 1 };
  const api = new Function('h', 'G', 'D', 'showDialog', 'itemTip', 'itemIcon', 'blockReason', 'finMark', 'FIN_TIER', 'fxPct', 'lastRunText', cut('  const GEAR_ROWS = [', "  // Stat-by-stat difference against") + '; return { compareCard, canCompare };')(
    h, G, D, (c, dismiss) => shown.push({ c, dismiss }), (x, e, w, opt) => h('i', { opt }, x.name), () => h('i'), () => null, () => null, {}, () => '100%', () => '');
  return { api, shown };
}
const item = (name, stats, more) => Object.assign({ name, slot: 'chest', q: 1, lvl: 60, armor: 100, ip: 90, stats }, more);
const rows = (c) => byCls(c, 'cmp-r').map((r) => r.kids.map(text));

test('each stat of either item is one row: difference and new number, name, yours', () => {
  const c = world(item('Old', { str: 10, sta: 7 })).api.compareCard(item('New', { str: 14, agi: 3 }, { armor: 80, ip: 95 }), 'New', () => {});
  assert.deepStrictEqual(rows(c), [['+595', 'Item Power', '90'], ['−2080', 'Armor', '100'], ['+414', 'Strength', '10'], ['+33', 'Agility', '0'], ['−70', 'Stamina', '7']]);
  assert.deepStrictEqual(byCls(c, 'down').map(text).slice(0, 2), ['−20', '−7']);
});
test('it says upgrade or downgrade, but never judges an Effect', () => {
  const v = (a, b) => byCls(world(b).api.compareCard(a, 'New', () => {}), 'cmp-v').map(text)[0];
  assert.match(v(item('A', { str: 9 }), item('B', { str: 5 })), /Upgrade for you/);
  assert.match(v(item('A', { str: 2 }), item('B', { str: 5 })), /Downgrade for you/);
  assert.match(v(item('A', { str: 9 }), item('B', { str: 5 }, { effect: 'Ember' })), /depends on the Effect/);
});
test('Effects: both are described, a shared one once, and one worn in another slot counts once', () => {
  const E = (o, a, b) => byCls(world(b, o).api.compareCard(a, 'New', () => {}), 'cmp-e').map(text);
  assert.strictEqual(E({}, item('A', {}, { effect: 'Ember' }), item('B', {}, { effect: 'Frost' })).length, 2);
  const one = E({}, item('A', {}, { effect: 'Ember' }), item('B', {}, { effect: 'Ember' }));
  assert.strictEqual(one.length, 1); assert.match(one[0], /On both/); assert.doesNotMatch(one[0], /counts once/); // the worn one is the one it replaces
  assert.match(E({ finger: item('R', {}, { slot: 'finger', effect: 'Ember' }) }, item('A', {}, { effect: 'Ember' }), item('B', {}))[0], /counts once/);
});
test('worn gear that is broken says so', () => assert.match(text(world(item('B', {}), { broken: true }).api.compareCard(item('A', {}), 'New', () => {})), /Yours is broken/));
test('a tap on an item opens its own details, and Back returns to the card', () => {
  const back = () => {}, w = world(item('Old', {})), c = w.api.compareCard(item('New', {}), 'New', back);
  byCls(c, 'cmp-it')[1].a.onclick();
  assert.strictEqual(text(w.shown[0].c[0]), 'Old'); assert.ok(w.shown[0].c[0].a.opt.noCmp); assert.strictEqual(w.shown[0].c[1].a.onclick, back); assert.strictEqual(w.shown[0].dismiss, back);
});
test('only usable gear with something else worn in its slot is compared', () => {
  const it = item('A', {}), old = item('B', {});
  assert.ok(world(old).api.canCompare(it)); assert.ok(!world(null).api.canCompare(it)); assert.ok(!world(it).api.canCompare(it));
  assert.ok(!world(old, { cant: true }).api.canCompare(it)); assert.ok(!world(old).api.canCompare(item('P', {}, { slot: 'mat' })));
});
test('a roll waits while its item, or the details behind it, is open', () => {
  const f = cut('  function inspectRoll(i) {', '  function renderRolls() {');
  assert.match(f, /G\.pauseRolls\(true\)/); assert.match(f, /compareCard\(it, 'New', \(\) => inspectRoll\(i\)\)/); assert.match(f, /stick-foot/);
});
