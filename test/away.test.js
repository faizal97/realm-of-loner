// #248: while the tab is hidden or the app is in the background no frame runs. On return the missed time is played
// forward: health and mana, a meal, every stop of a route, a batch of crafting. A fight or a run waits.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { G, D, B, character, advance, now, setNow } = require('./world');

const away = (sec) => { setNow(now() + sec * 1000); return G.playAway(sec * 1000); };
const mage = (L = 20) => { const { S, P } = character(L, 'mage', 'human'); G.setInvites(false); P.place = 'goldshire'; advance(1); return { S, P }; };
const longRoute = (P) => { const T = G.travelTimes(P.place); return Object.keys(T).filter((k) => T[k] > 40 && T[k] < 120 && !G.enemyTown(k)).map((k) => ({ k, secs: T[k], n: G.route(P.place, k).path.length })).sort((a, b) => b.n - a.n)[0]; };

test('health and mana come back as if you had watched', () => {
  const rest = (fn) => { const { P } = mage(); P.hp = 20; P.res = 10; fn(); return [Math.round(P.hp), Math.round(P.res)]; };
  const seen = rest(() => advance(60)), hidden = rest(() => away(60));
  assert.ok(seen[0] > 100, String(seen));
  assert.ok(Math.abs(seen[0] - hidden[0]) <= seen[0] * 0.03 + 2 && Math.abs(seen[1] - hidden[1]) <= seen[1] * 0.03 + 12, `${seen} / ${hidden}`);
});

test('a meal feeds for its own time, not for as long as you were away', () => {
  const eat = (fn) => { const { P } = mage(); P.hp = 1; P.eating = { until: now() + 18000, per: 5, name: 'Bread' }; fn(); assert.strictEqual(P.eating, null); return P.hp; };
  const seen = eat(() => advance(40)), hidden = eat(() => away(40));
  assert.ok(Math.abs(seen - hidden) < 12, `${seen} / ${hidden}`);
});

test('a route rides on through every stop, and no further than the time allows', () => {
  const { P } = mage(), R = longRoute(P); assert.ok(R.n > 3);
  G.travelRoute(R.k); away(Math.round(R.secs * 0.6));
  assert.ok(P.travel && P.place !== 'goldshire' && P.place !== R.k, `part of the way: ${P.place}`);
  assert.ok(P.travel.end > now() && P.travel.start <= now(), 'the stop under way ends in the future');
  away(Math.round(R.secs * 0.4) + R.n + 2);
  assert.strictEqual(P.place, R.k); assert.ok(!P.travel && !(P.route || []).length);
});

test('party members who came along ride on with you', () => {
  const { S, P } = mage(), to = Object.keys(D.PLACES.goldshire.links).find((k) => D.PLACES[k].zone === D.PLACES.goldshire.zone && D.PLACES[k].lvl);
  let b = null;
  for (const x of S.bots.filter((y) => B.factionOf(y) === 'alliance')) { x.level = D.PLACES[to].lvl[0] + 1; S.wparty = null; P.travel = null; G.addToParty(x); S.wparty.until = now() + 6e5; G.travelTo(to); if (!S.wparty.trip.stay.length) { b = x; break; } }
  assert.ok(b); away(90);
  assert.strictEqual(P.place, to); assert.strictEqual(S.wparty.members[0].bot.id, b.id);
  advance(2); assert.ok(S.wparty);
});

test('a fight, a run and a moment away change nothing', () => {
  const { S, P } = mage(); P.hp = 20;
  assert.strictEqual(away(0.5), 0);
  G.fight = { kind: 'solo' }; assert.strictEqual(away(60), 0); G.fight = null;
  S.run = { phase: 'rest' }; assert.strictEqual(away(60), 0); S.run = null;
  assert.strictEqual(P.hp, 20);
});

test('the clock is right again afterwards, and a week away costs no time', () => {
  const { P } = mage(); P.hp = 20; const t0 = process.hrtime.bigint(); const n = away(7 * 86400);
  assert.ok(n <= 1800 && Number(process.hrtime.bigint() - t0) / 1e6 < 1500, `${n} steps`);
  assert.strictEqual(P.hp, G.vitals().maxHp);
  G.travelTo(Object.keys(D.PLACES.goldshire.links)[0]); assert.strictEqual(P.travel.start, now());
});
test('closing the app on the road: the trip has gone on when you log in again', () => {
  const { S, P } = mage(), R = longRoute(P), id = S.id; G.travelRoute(R.k); G.save(); G.S = null;
  setNow(now() + (R.secs + R.n + 5) * 1000); (G.loadCharacter || G.load)(id);
  assert.strictEqual(G.S.player.place, R.k);
});
