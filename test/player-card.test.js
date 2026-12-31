// Another player's card: gear as ten slots, counts on one line, the last three things they did, the buttons in view.
// ui.js does not load in Node, so the card is cut out of its source and run against small stand-ins.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const i = src.indexOf('  function playerCard(who, back) {'), fn = src.slice(i, src.indexOf('  function confirmAttack(', i));
const text = (n) => (n.text || '') + n.kids.map(text).join('');
const all = (n) => [n, ...n.kids.flatMap(all)];
const byCls = (n, c) => all(n).filter((x) => (x.a.class || '').split(' ').includes(c));

function world(o = {}) {
  const shown = [], node = (x) => (x.tag ? x : { tag: '#', a: {}, kids: [], text: String(x) }), ok = (x) => x != null && x !== false;
  const h = (tag, a, ...k) => ({ tag, a: a || {}, kids: k.flat().filter(ok).map(node), append(...x) { this.kids.push(...x.filter(ok).map(node)); }, remove() { this.gone = true; } });
  const bot = { id: 7, name: 'Morara', cls: 'mage', level: 60, guild: 0, hist: o.hist || [], pals: [] };
  const G = { looking: false, S: { bots: [bot], run: null, flags: {}, player: { level: 60, place: 'here' } }, nameable: () => true, metWith: () => o.met, mainRole: () => 'dps', botChar: (b) => Object.assign({}, b, { equip: o.equip || {} }), avgItemPower: () => 88, itemPower: (x) => x.ip, myFaction: () => 'a', partySize: () => 1 };
  const D = { GEAR_SLOTS: ['weapon', 'chest'], SLOT_LABEL: { weapon: 'Main Hand', chest: 'Chest' }, LEVEL_CAP: 60, ACTIVITIES: { a: { name: 'The Smoke Pit' } } };
  const B = { GUILDS: ['Dawnwardens', 'Old Guild'], isOnline: () => true, histText: (e) => e.t2, circle: () => ({ pals: [], rival: null }), bio: () => 'Bio.', factionOf: () => 'a', placeFor: () => 'here' };
  const card = new Function('h', 'G', 'D', 'B', 'window', 'showDialog', 'closeDialog', 'itemTip', 'img', 'art', 'looks', 'rankBadge', 'raceClass', 'whereText', 'finCrest', 'finMark', 'toast', 'SOC', fn + '; return playerCard;')(
    h, G, D, B, {}, (c, d) => { G.looking = false; shown.push({ c: h('div', null, ...c), d }); }, () => { G.looking = false; }, (it) => h('i', null, 'TIP ' + it.name), () => h('i'), () => '', () => ({}), () => null, () => 'Elf Mage', () => 'Here', () => null, () => null, () => {}, null);
  card(bot);
  return { G, shown, last: () => shown[shown.length - 1].c };
}
test('every slot shows, an empty one named; a tap opens the piece, Back returns, and the run waits all along', () => {
  const w = world({ equip: { chest: { id: 'r', name: 'Robe', q: 3, icon: 'x', ip: 70 } } }), slots = byCls(w.last(), 'doll-slot');
  assert.deepStrictEqual(slots.map((s) => [s.tag, s.a['aria-label'], text(s)]), [['div', 'Main Hand: empty', 'Main'], ['button', 'Chest: Robe', '70']]);
  slots[1].a.onclick(); assert.match(text(w.last()), /TIP Robe/); assert.ok(w.G.looking);
  all(w.last()).find((n) => n.tag === 'button' && text(n) === 'Back').a.onclick(); assert.strictEqual(byCls(w.last(), 'pc-gear').length, 1); assert.ok(w.G.looking);
});
test('what you did together: the counts on one line, only the ones there are', () => {
  assert.deepStrictEqual(byCls(world({ met: { n: 5, wipes: 2, ninja: 1, where: 'a', last: Date.now() } }).last(), 'pc-n').map((n) => n.kids.map(text)), [['Runs 5', 'Wipes 2', 'Took your loot 1 ⓘ']]);
  assert.deepStrictEqual(byCls(world({ met: { n: 5, last: Date.now() } }).last(), 'pc-n').map((n) => n.kids.map(text)), [['Runs 5']]);
  assert.strictEqual(byCls(world().last(), 'pc-n').length, 0);
});
test('Lately: the last three, newest first, the rest one tap away; their own guild is not named again', () => {
  const t = Date.now(), w = world({ hist: [{ t, t2: 'One' }, { t, t2: 'Two' }, { t, t2: 'Cleared X with <Old Guild>' }, { t, t2: 'Cleared Y with <Dawnwardens>' }] });
  const lines = () => byCls(w.last(), 'ai-row').map((r) => text(r.kids[0])).filter((x) => !/^(Guild|Where)$/.test(x)), more = byCls(w.last(), 'pc-more')[0];
  assert.deepStrictEqual(lines(), ['Cleared Y', 'Cleared X with <Old Guild>', 'Two']); assert.strictEqual(text(more), '1 more');
  more.a.onclick({ currentTarget: more }); assert.ok(more.gone); assert.strictEqual(lines()[3], 'One');
});
test('Invite and Close stay in view', () => assert.match(text(byCls(world().last(), 'stick-foot')[0]), /Invite.*Close/));
