// The Handbook (src/data/handbook.js): a lesson ends when the player does the thing, pays once, and is done for every character.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { G, D, character, advance } = require('./world');
const fresh = (lvl) => { const c = character(lvl); const a = G.account(); delete a.handbook; G.saveAccount(a); c.P.hb = {}; return c; };
const junk = () => G.addItem(G.copyItem(Object.keys(D.ITEMS).find((k) => D.ITEMS[k].slot === 'mat' && D.ITEMS[k].sell)), 1);

test('a lesson pays once, on the action, and is done for the next character too', () => {
  const { P } = fresh(10); junk();
  let said = 0; G.on('lesson', (d) => { if (d.id === 'bank') said++; });
  const m = P.money, i = P.bags.length - 1;
  G.bankDeposit(i);
  assert.strictEqual(P.money, m + D.LESSON.bank.pay); assert.ok(G.lessonDone('bank'));
  junk(); G.bankDeposit(P.bags.length - 1);
  assert.strictEqual(P.money, m + D.LESSON.bank.pay, 'no second reward'); assert.strictEqual(said, 1);
  const { P: Q } = character(10); const q = Q.money; junk(); G.bankDeposit(Q.bags.length - 1);
  assert.strictEqual(Q.money, q, 'another character is not paid again');
});
test('a failed action teaches nothing', () => {
  const { P } = fresh(10); P.bank = Array.from({ length: G.bankSlots() }, () => ({ item: { id: 'x', name: 'x', slot: 'head' }, n: 1 })); junk();
  G.bankDeposit(P.bags.length - 1); assert.ok(!G.lessonDone('bank'));
  P.money = 0; G.buy({ id: 'y', name: 'Y', cost: 50, slot: 'mat' }); assert.ok(!G.lessonDone('buy'));
});
test('selling, buying and the Auction House count', () => {
  const { P } = fresh(12); junk(); G.sell(P.bags.length - 1); assert.ok(G.lessonDone('sell'));
  const it = Object.values(D.ITEMS).find((x) => x.slot === 'food' && x.cost) || Object.assign({}, Object.values(D.ITEMS).find((x) => x.slot === 'mat'), { cost: 5 });
  G.buy(it); assert.ok(G.lessonDone('buy'));
  G.ahListings(); junk(); const i = P.bags.findIndex((b) => G.ahTrade(b.item)); G.ahPost(i, 100); assert.ok(G.lessonDone('auction'));
});
test('a lesson with a count needs all of them', () => {
  fresh(1); G.lessonDo('ability'); G.lessonDo('ability'); assert.strictEqual(G.lessonHave('ability'), 2); assert.ok(!G.lessonDone('ability'));
  G.lessonDo('ability'); assert.ok(G.lessonDone('ability')); assert.strictEqual(G.lessonHave('ability'), 3);
});
test('the next lesson follows the order and your level', () => {
  const { P } = fresh(1); assert.strictEqual(G.lessonNext().id, 'fight');
  for (const l of D.HANDBOOK[0].lessons) for (let i = 0; i < (l.n || 1); i++) G.lessonDo(l.id);
  assert.strictEqual(G.lessonNext(), null, 'nothing opens at level 1 after the first steps'); P.level = 2; assert.strictEqual(G.lessonNext().id, 'sell');
});
test('a save that already did it is marked without pay', () => {
  const { P } = fresh(60); const m = P.money; P.bank = [{ item: { id: 'x' }, n: 1 }]; G.lessonProve();
  assert.ok(G.lessonDone('bank') && G.lessonDone('fight') && G.lessonDone('sell')); assert.strictEqual(P.money, m);
});
test('devices combine their lessons', () => {
  globalThis.CLOUD || require('../src/cloud.js');
  assert.deepStrictEqual(globalThis.CLOUD.mergeAccount({ handbook: { bank: 1 } }, { handbook: { sell: 1 } }).handbook, { bank: 1, sell: 1 });
});
test('every lesson has a Show me, short text and a real check', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8'), gm = fs.readFileSync(path.join(__dirname, '..', 'src', 'game.js'), 'utf8');
  const show = ui.slice(ui.indexOf('function lessonShow'), ui.indexOf('function handbookTab'));
  for (const l of Object.values(D.LESSON)) {
    assert.match(show, new RegExp(`\\b${l.id}\\b`), l.id + ' has a Show me'); assert.ok(gm.includes(`G.lessonDo('${l.id}')`), l.id + ' is counted');
    assert.ok(l.text.length <= 130 && l.task.length <= 40, l.id + ' is short'); assert.strictEqual(typeof l.had, 'function');
  }
});
