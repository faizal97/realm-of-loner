// Every quest in the game can be finished (Refs the Handbook work): each is taken from its giver at the lowest level that
// is offered it, each objective gets a real kill, drop, gather or visit (the rest of the count is then filled in), a
// dungeon or group one is cleared in its group, and it is handed in. A quest opens only once the ones before it are
// finished here, so a chain that breaks anywhere shows up as every quest behind it.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const W = require('./world');
const { G, D, character, advance } = W;
const PL = Object.keys(D.PLACES);
const until = (ok, sec, step) => { for (let i = 0; i < sec * 4 && !ok(); i++) { if (step) step(); advance(0.25); } return ok(); };
const ease = () => { if (G.fight) for (const e of G.fight.enemies) e.hp = Math.min(e.hp, 1); if (G.pUnit) { G.pUnit.hp = G.pUnit.maxHp; } };
const standsAt = (npc, from) => PL.filter((k) => (D.PLACES[k].npcs || []).includes(npc) && G.canReach(from, k));
const have = (q, i) => G.questProgress(q)[i].have;

function inGroup(q, i) { // the group activity the game itself points this objective to
  const P = G.S.player, acts = Object.keys(G.questActs()).filter((a) => D.ACTIVITIES[a]), h0 = have(q, i);
  for (const act of acts.flatMap((a) => Array(6).fill(a))) { // a chance drop can take a few runs
    const A = D.ACTIVITIES[act]; P.level = Math.max(P.level, A.minLvl); if (A.where) P.place = A.where;
    if (G.activityBlock(act)) continue;
    G.queueFor(act); if (!G.S.queue) continue; G.S.queue.popAt = Date.now() - 1; advance(1); G.acceptPop(); if (!G.S.run) continue;
    until(() => !G.S.run || G.S.run.phase === 'done', 6000, () => { const R = G.S.run; if (R.phase === 'rest') { R.restUntil = 0; G.runPull(); } ease(); });
    until(() => !G.fight, 60, ease); const ok = have(q, i) > h0; if (G.S.run) G.leaveGroup(); if (ok) return true;
  }
  return false;
}
function hunt(q, i, mobs, from) { // the world: fight them where they stand
  const P = G.S.player, h0 = have(q, i);
  const lives = (k) => { const p = D.PLACES[k]; if ((p.mobs || []).some((m) => mobs.includes(m[0])) || Object.keys(p.named || {}).some((m) => mobs.includes(m))) return true; if (!mobs.some((m) => /_collector$/.test(m))) return false; P.place = k; return G.placeMobs().some((m) => mobs.includes(m.key)); }; // the pre-patch's collectors stand in many places
  for (const k of PL.filter((k) => G.canReach(from, k) && lives(k)).slice(0, 4)) {
    P.place = k; let kills = 0;
    const hunt = mobs.find((m) => G.isHunt(m)); if (hunt) { let h = G.huntNow(hunt, W.now()); if (h.end <= W.now() + 60000) h = G.huntNow(hunt, W.now() + G.HUNT_WINDOW); if (h.start > W.now()) W.setNow(h.start + 1000); advance(1); } // a rare hunt is up 30 minutes in every 6 hours: wait for it
    if (until(() => have(q, i) > h0 || kills > 60, 1500, () => { if (G.fight) return ease(); if (P.ghostUntil) P.ghostUntil = 0; const m = G.placeMobs().find((x) => x.state === 'alive' && mobs.includes(x.key)); if (m) { G.engage(m.id); kills++; } }) && have(q, i) > h0) { until(() => !G.fight, 60, ease); return true; }
    until(() => !G.fight, 60, ease);
  }
  return false;
}
function play(q, cls, race, done) {
  const Q = D.QUESTS[q], { P } = character(Math.max(1, Math.min(60, Q.lvl - 2)), cls, race); P.done = Object.assign({}, done); P.quests = {}; P.bags = []; P.pvp = false;
  const home = P.place = race === 'orc' ? 'orgrimmar' : 'stormwind', st = G.questState(q); if (st !== 'available') return 'not offered: ' + st;
  const giver = standsAt(Q.giver, home); if (!giver.length) return 'giver out of reach';
  P.place = giver[0]; if (!G.npcQuests(Q.giver).some((x) => x.qid === q)) return 'giver does not offer it'; G.accept(q); if (!P.quests[q]) return 'not taken';
  for (let i = 0; i < Q.objs.length; i++) {
    const o = Q.objs[i];
    if (o.type === 'visit') { if (!G.canReach(home, o.place)) return 'cannot reach ' + o.place; P.place = o.place; G.questCheck(); /* what arriving there does */ if (!have(q, i)) return 'visit does not count: ' + o.place; continue; }
    if (have(q, i) >= o.n) continue;
    const mobs = o.type === 'kill' ? [o.mob] : Object.keys(D.MOBS).filter((m) => (D.MOBS[m].qdrops || []).concat(D.MOBS[m].drops || []).some((d) => d[0] === o.item));
    let ok = false;
    if (o.type === 'collect') for (const k of PL.filter((k) => D.PLACES[k].gather && D.PLACES[k].gather.item === o.item && G.canReach(home, k))) { P.place = k; until(() => have(q, i), 60, () => { if (G.fight) return ease(); if (!P.casting) G.gather(); }); if ((ok = have(q, i) > 0)) break; }
    ok = ok || hunt(q, i, mobs, home) || inGroup(q, i);
    if (!ok) { const at = PL.filter((k) => (D.PLACES[k].mobs || []).some((m) => mobs.includes(m[0])) || Object.keys(D.PLACES[k].named || {}).some((m) => mobs.includes(m))); return `${o.type} ${o.mob || o.item}: ` + (at.length && !at.some((k) => G.canReach(home, k)) ? 'no road to ' + at.join(', ') : 'nothing counts at ' + (at.join(', ') || 'any place')); }
    if (o.type === 'kill') P.quests[q].prog[i] = o.n; else G.addItem(G.copyItem(o.item), o.n - have(q, i));
  }
  const end = standsAt(Q.turnin, home); if (!end.length) return 'turn-in out of reach';
  P.place = end[0]; if (!G.questComplete(q)) return 'not complete'; if (!G.npcQuests(Q.turnin).some((x) => x.qid === q && x.st === 'complete')) return 'turn-in does not take it';
  P.bags = P.bags.filter((b) => Q.objs.some((o) => o.item === b.item.id)); G.turnIn(q); return P.done[q] ? null : 'hand-in refused';
}
module.exports = { play };
const finished = new Set(), why = {};
for (const [race, faction] of [['human', 'alliance'], ['orc', 'horde']]) test(`every ${faction} quest can be taken, done and handed in`, () => {
  const storm = G.stormBroken, pre = G.prepatchOpen; G.stormBroken = () => true; G.prepatchOpen = () => true; // both open later in the story
  const done = {}; let left = Object.keys(D.QUESTS).filter((q) => !D.QUESTS[q].faction || D.QUESTS[q].faction === faction);
  try { for (let more = true; more;) { more = false; for (const q of left.slice()) { if ((D.QUESTS[q].pre || []).some((p) => !done[p])) continue; const e = play(q, D.QUESTS[q].cls || 'warrior', race, done); if (e) { (why[q] = why[q] || {})[faction] = e; } else { done[q] = true; finished.add(q); more = true; } left = left.filter((x) => x !== q); } } }
  finally { G.stormBroken = storm; G.prepatchOpen = pre; }
  if (process.env.QLOG) console.log(faction, 'finished', Object.keys(done).length, 'locked behind another', left.length);
  const own = Object.keys(D.QUESTS).filter((q) => D.QUESTS[q].faction === faction && !done[q]); assert.deepStrictEqual(own.map((q) => q + ': ' + ((why[q] || {})[faction] || 'locked')), []);
});
test('no quest is left that neither side can finish', () => { assert.deepStrictEqual(Object.keys(D.QUESTS).filter((q) => !finished.has(q)).map((q) => q + ': ' + JSON.stringify(why[q] || 'locked')), []); });
