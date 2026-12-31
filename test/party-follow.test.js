// #108: when you travel with a world party each member decides whether to come along: a friend more readily than a
// stranger, near more than far, never far above its level or away from its own task. One that stays says why, and is
// only left behind when you arrive.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { G, D, B, character, advance, now } = require('./world');

const world = () => { const { S, P } = character(12, 'warrior', 'human'); G.setInvites(false); P.place = 'sentinel_hill'; advance(1); S.soc.friends = {}; return { S, P }; };
const bots = (S, n = 400) => S.bots.filter((b) => B.factionOf(b) === 'alliance').slice(0, n).map((b) => { b.level = 12; return b; });
const near = () => Object.keys(D.PLACES.sentinel_hill.links).find((k) => D.PLACES[k].zone === D.PLACES.sentinel_hill.zone && D.PLACES[k].lvl && D.PLACES[k].lvl[0] <= 14 && D.PLACES[k].lvl[1] >= 9);
const party = (S, ...list) => { S.wparty = null; for (const b of list) G.addToParty(b); S.wparty.until = now() + 6e5; return S.wparty; };
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const odds = (list, path) => mean(list.map((b) => G.followOdds({ bot: b }, path).odds));
// set off until the member's answer is the one wanted (the answer is fixed for a party, so each try is a new party)
function until(S, list, to, wanted) {
  for (const b of list) { S.player.place = 'sentinel_hill'; S.player.travel = null; const W = party(S, b); G.travelTo(to); if (W.trip.stay.includes(b.id) === !wanted) return b; }
  assert.fail('no such answer in ' + list.length + ' parties');
}

test('a friend follows more readily than a stranger, and near more than far', () => {
  const { S } = world(), L = bots(S), to = near(), here = ['sentinel_hill', to];
  assert.ok(L.length > 50 && to);
  const far = G.route('sentinel_hill', 'goldshire').path;
  const s1 = odds(L, here), s2 = odds(L, far);
  for (const b of L) { b.guild = -1; S.player.guild = -1; }
  assert.strictEqual(odds(L, here), s1, 'two players without a guild are not guildmates');
  for (const b of L) { b.guild = 3; S.player.guild = 3; }
  assert.ok(odds(L, here) > s1 + 0.15, 'a guildmate follows more readily'); S.player.guild = -1;
  for (const b of L) S.soc.friends[b.id] = { name: b.name };
  const f1 = odds(L, here), f2 = odds(L, far);
  assert.ok(s1 > 0.6 && s1 < 0.8, `stranger, same zone: ${s1}`); assert.ok(f1 > 0.9, `friend, same zone: ${f1}`);
  assert.ok(s2 < 0.35, `stranger, far: ${s2}`); assert.ok(f2 > s2 + 0.2 && f2 < f1, `friend, far: ${f2}`);
});

test('never far above its level, never overseas for a stranger, never away from the task it asked you for', () => {
  const { S } = world(), b = bots(S)[0], m = { bot: b }, high = Object.keys(D.PLACES).find((k) => (D.PLACES[k].lvl || [0])[0] >= 30);
  S.soc.friends[b.id] = { name: b.name };
  assert.deepStrictEqual(G.followOdds(m, ['sentinel_hill', high]), { odds: 0, why: 'stayHigh' });
  const [from, to] = Object.entries(D.PLACES).flatMap(([k, p]) => Object.entries(p.via || {}).filter(([d, v]) => /ship|boat/i.test(v) && !G.placeFaction(d)).map(([d]) => [k, d]))[0] || ['menethil_harbor', 'theramore'];
  b.level = 60;
  assert.ok(G.followOdds(m, [from, to]).odds > 0, 'a friend may cross'); delete S.soc.friends[b.id];
  assert.deepStrictEqual(G.followOdds(m, [from, to]), { odds: 0, why: 'stayBoat' });
  b.level = 12;
  S.chat.push({ id: 'tk', ch: 'whisper', act: { kind: 'help_kill', state: 'open', accepted: true, bot: b.id, place: 'sentinel_hill', until: now() + 6e5 } });
  assert.deepStrictEqual(G.followOdds(m, ['sentinel_hill', near()]), { odds: 0, why: 'stayTask' });
});

test('one that stays says so as you set off and is left behind only when you arrive', () => {
  const { S, P } = world(), to = near(), b = until(S, bots(S), to, false), W = S.wparty;
  const said = () => S.chat.filter((x) => x.ch === 'party' && x.from === b.name || x.ch === 'party' && x.name === b.name).length;
  const n = S.chat.filter((x) => x.ch === 'party').length;
  assert.ok(n > 0, 'a line in party chat'); assert.strictEqual(W.members.length, 1, 'still with you on the road');
  G.cancelTravel(); advance(2);
  assert.ok(S.wparty && S.wparty.members.length === 1, 'a cancelled trip costs nobody');
  const lines = said(); G.travelTo(to); assert.deepStrictEqual(W.trip.stay, [b.id], 'the same answer'); assert.strictEqual(said(), lines, 'not said twice');
  for (let i = 0; i < 90 && P.travel; i++) advance(1);
  assert.strictEqual(P.place, to); assert.strictEqual(S.wparty, null);
  assert.ok(S.chat.some((x) => x.ch === 'system' && x.text.includes(`${b.name} stayed in`)));
});

test('one that follows is there when you arrive, for the time the party had left, and a Waystone still ends the party', () => {
  const { S, P } = world(), to = near(), b = until(S, bots(S), to, true), end = S.wparty.until;
  for (let i = 0; i < 90 && P.travel; i++) advance(1);
  advance(2);
  assert.strictEqual(P.place, to); assert.ok(S.wparty && S.wparty.members[0].bot.id === b.id);
  assert.strictEqual(S.wparty.until, end, 'no extra time');
  P.place = 'goldshire'; advance(2);
  assert.strictEqual(S.wparty, null);
});

test('a route asks once, for where it ends', () => {
  const { S, P } = world(), L = bots(S);
  for (const b of L) S.soc.friends[b.id] = { name: b.name };
  const path = G.route('sentinel_hill', 'goldshire').path; assert.ok(path.length > 2, path.join());
  let ok = false;
  for (const b of L) {
    P.place = 'sentinel_hill'; P.travel = null; P.route = null; party(S, b); G.travelRoute('goldshire');
    assert.strictEqual(S.wparty.trip.dest, 'goldshire');
    if (S.wparty.trip.stay.length) continue;
    for (let i = 0; i < 400 && P.travel; i++) advance(1);
    if (P.place !== 'goldshire') continue; // stopped on the road
    assert.ok(S.wparty && S.wparty.members[0].bot.id === b.id, 'came the whole way'); ok = true; break;
  }
  assert.ok(ok);
});
