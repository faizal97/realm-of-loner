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
test('every lesson has a Show me, short text and a count', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8'), gm = fs.readFileSync(path.join(__dirname, '..', 'src', 'game.js'), 'utf8');
  const show = ui.slice(ui.indexOf('function lessonShow'), ui.indexOf('function handbookTab'));
  for (const l of Object.values(D.LESSON)) {
    assert.match(show, new RegExp(`\\b${l.id}\\b`), l.id + ' has a Show me'); assert.ok((gm + ui).includes(`G.lessonDo('${l.id}')`), l.id + ' is counted');
    assert.ok(l.text.length <= 130 && l.task.length <= 40, l.id + ' is short'); assert.strictEqual(typeof l.had, 'function');
  }
});

// ---- every lesson can be finished: each is done here the way a player does it, at the level it is offered
const W = require('./world');
const at = (test) => Object.keys(D.PLACES).find((k) => test(D.PLACES[k], k));
const wild = (P) => { P.place = at((p) => p.lvl && p.lvl[0] <= P.level && p.lvl[1] >= P.level && !p.safe && (p.mobs || []).length); return G.placeMobs().filter((m) => m.state === 'alive'); };
const until = (ok, sec, step) => { for (let i = 0; i < sec / 0.25 && !ok(); i++) { if (step) step(); advance(0.25); } return ok(); };
const weak = () => { if (G.fight) for (const e of G.fight.enemies) e.hp = Math.min(e.hp, 1); };
const strong = () => { if (G.pUnit) { G.pUnit.hp = G.pUnit.maxHp; G.pUnit.res = G.pUnit.maxRes; } };
const swing = () => { strong(); for (const a of D.CLASSES[G.S.player.cls].abilities) if (G.fight) G.useAbility(a); };
const enter = (act, opts) => { G.S.player.place = D.ACTIVITIES[act].where; if (opts && opts.trial) G.queueTrial(act, 1); else G.queueFor(act, opts); assert.ok(G.S.queue, 'queued for ' + act); G.S.queue.popAt = Date.now() - 1; advance(1); G.acceptPop(); assert.ok(G.S.run, 'in ' + act); };
const clear = () => { assert.ok(until(() => !G.S.run || G.S.run.phase === 'done', 6000, () => { const R = G.S.run; if (R.phase === 'rest') { R.restUntil = 0; G.runPull(); } weak(); }) && G.S.run, 'the run was cleared'); };
const dungeonFor = (lvl) => Object.keys(D.ACTIVITIES).find((k) => { const A = D.ACTIVITIES[k], P = G.S.player, from = P.place; if (!A.dungeon || (A.size || 5) !== 5 || A.event || !A.where || A.minLvl > lvl || !G.canReach(from, A.where)) return false; P.place = A.where; const why = G.activityBlock(k); P.place = from; return !why; }); // a player walks to its gate first
const raidAct = () => Object.keys(D.ACTIVITIES).find((k) => { const A = D.ACTIVITIES[k]; return A.dungeon && A.size === 10 && !A.event && !G.activityBlock(k); });
const doProf = (id) => { const t = G.nearestTrainer(); assert.ok(t, 'a trainer can be reached'); G.S.player.place = t.place; G.trainProf(id); assert.ok(G.profs()[id], id + ' learned'); };
const make = (prof) => { doProf(prof); const rid = Object.keys(D.RECIPES).find((r) => D.RECIPES[r].prof === prof && D.RECIPES[r].sk[0] <= 1 && (!G.profs()[prof].known || true)); for (const m in D.RECIPES[rid].mats) G.addItem(G.copyItem(m), D.RECIPES[rid].mats[m]); return rid; };
const marks = (n) => { const a = G.account(); a.marks = n; G.saveAccount(a); };
const redbar = () => { // a telegraphed cast on you, answered by its own answer (as test/telegraph.test.js casts it)
  wild(G.S.player); const m0 = G.placeMobs().find((x) => x.state === 'alive'); G.engage(m0.id); const m = G.fight.enemies[0], key = 'x:' + m.key;
  m.maxHp = m.hp = 1e7; m.special = null; m.hardX = [{ every: 4, hard: false, kind: 'hit', who: 'all', mult: 1, name: 'Test Breath', school: 'fire' }]; const { E } = W; E.TELE.on.add(key);
  assert.ok(until(() => m.tele, 20, strong), 'a red bar came'); G.useAbility('step_back'); until(() => G.lessonDone('redbar'), 6, strong); E.TELE.on.delete(key);
};
const DO = {
  fight: () => { const m = wild(G.S.player)[0]; G.engage(m.id); until(() => !G.fight, 30, weak); },
  ability: () => { const m = wild(G.S.player)[0]; G.engage(m.id); until(() => G.lessonDone('ability') || !G.fight, 40, () => { G.fight.enemies[0].hp = G.fight.enemies[0].maxHp; swing(); }); },
  quest_take: () => takeOne(), quest_done: () => { const q = takeOne(), P = G.S.player, Q = D.QUESTS[q]; P.quests[q] = Object.assign({}, P.quests[q]); finish(q); P.place = at((p) => p.npcs.includes(Q.turnin)); G.turnIn(q); },
  equip: () => { G.addItem(G.fittedGear(G.S.player.level, 2, G.S.player.cls), 1); G.equip(G.S.player.bags.length - 1); },
  sell: () => { junk(); G.sell(G.S.player.bags.length - 1); }, buy: () => { const P = G.S.player; P.place = at((p) => p.vendor); G.buy(G.vendorStock(D.PLACES[P.place].vendor).find((x) => x.cost), 1); },
  travel: () => { const P = G.S.player; P.visited = { [P.place]: 1 }; const to = Object.keys(D.PLACES[P.place].links).find((k) => !G.enemyTown(k)); G.travelTo(to); until(() => !P.travel, 600); },
  waystone: () => { G.S.player.hearthAt = 0; G.hearth(); until(() => !G.S.player.casting, 30); },
  repair: () => { G.wear(); assert.ok(D.LESSON.repair.can(), 'offered once something is worn'); G.repairAll(false); },
  bank: () => { junk(); G.bankDeposit(G.S.player.bags.length - 1); }, abank: () => { junk(); assert.ok(G.abankDeposit(G.S.player.bags.length - 1)); },
  auction: () => { G.ahListings(); junk(); G.ahPost(G.S.player.bags.findIndex((b) => G.ahTrade(b.item)), 100); },
  mail: () => { G.mailSend({ kind: 'sold', item: G.genGear('chest', 10, 2), n: 1, buyer: 'x', got: 1 }); assert.ok(D.LESSON.mail.can()); G.mailRead(G.mail()[0].id); },
  lock: () => { G.setLock('equip', Object.keys(G.S.player.equip)[0], true); },
  pull: () => { const by = {}; for (const m of wild(G.S.player)) (by[m.key] = by[m.key] || []).push(m); const g = Object.values(by).find((l) => l.length > 1); assert.ok(g, 'two of a kind stand somewhere'); G.engage(g[0].id, null, true); },
  potion: () => { const id = Object.keys(D.ITEMS).find((k) => D.ITEMS[k].slot === 'potion' && D.ITEMS[k].heal && (D.ITEMS[k].lvl || 1) <= G.S.player.level); G.addItem(G.copyItem(id), 1); assert.ok(D.LESSON.potion.can()); G.pressPotion(); },
  pet: () => { if (G.S.player.cls === 'warlock') { G.S.player.res = G.vitals().maxRes; G.summon('imp'); } else { const P = G.S.player; P.place = at((p, k) => { if (p.safe || !(p.mobs || []).length || p.lvl[0] > P.level) return false; P.place = k; return G.placeMobs().some((m) => m.state === 'alive' && G.tamable(m)); }); G.tame(G.placeMobs().find((m) => m.state === 'alive' && G.tamable(m)).id); } until(() => !G.S.player.casting, 30); },
  talent: () => { G.S.player.talents = {}; for (const id of talentIds()) if (!G.lessonDone('talent')) G.learnTalent(id); },
  rehearse: () => { assert.strictEqual(G.rehearse(), null); const { E } = W, id = D.CLASSES.bard.abilities.find((a) => D.ABILITIES[a].song && D.ABILITIES[a].lvl <= G.S.player.level && D.ABILITIES[a].song.pulse === 'heal');
    const tap = () => { strong(); G.useAbility(id); }, run = (s) => { for (let i = 0; i < s * 10 && G.fight; i++) G.update(0.1); }, st = () => E.songState(G.fight, G.pUnit, id), beat = () => { while (G.fight && !st().inWindow) run(0.1); };
    tap(); run(0.2); beat(); tap(); run(1.2); tap(); run(0.2); for (let n = 0; n < 40 && G.fight && !st().finale; n++) { beat(); tap(); run(0.3); } run(1); tap(); run(0.5); },
  glow: () => { wild(G.S.player); G.engage(G.placeMobs().find((m) => m.state === 'alive').id); until(() => G.lessonDone('glow'), 600, () => { if (!G.fight) { const m = G.placeMobs().find((x) => x.state === 'alive'); if (m) G.engage(m.id); return; } for (const e of G.fight.enemies) e.hp = e.maxHp; swing(); }); },
  party: () => { const P = G.S.player; let ok = false; for (let i = 0; i < 30 && !ok; i++) { const b = W.B.onlineIn(G.S, P.place, new Date()).find((x) => Math.abs(x.level - P.level) <= 3); if (b) { G.S.flags.invitedAt = {}; G.invite(b.id); } advance(5); ok = !!G.S.wparty; if (!b) P.place = Object.keys(D.PLACES)[(i * 7) % Object.keys(D.PLACES).length]; } },
  route: () => { const P = G.S.player, to = Object.keys(D.PLACES).find((k) => { const r = G.route(P.place, k); return r && r.path.length >= 3; }); G.travelRoute(to); },
  bounty: () => { const h = G.nearestBoard(); assert.ok(h, 'a board can be reached'); G.S.player.place = h.place; G.acceptBounty(G.bounties(h.place)[0]); },
  bounty_done: () => { DO.bounty(); const P = G.S.player, h = P.place, b = G.bounties(h).find((x) => P.bounty[x.id]); P.bounty[b.id].prog = b.n - 1;
    P.place = at((p) => (p.mobs || []).some((m) => m[0] === b.mob)); assert.ok(P.place, 'its creature lives somewhere'); until(() => P.bounty[b.id].prog >= b.n, 400, () => { if (!G.fight) { const m = G.placeMobs().find((x) => x.key === b.mob && x.state === 'alive'); if (m) G.engage(m.id); } weak(); strong(); }); until(() => !G.fight, 20, weak); P.place = h; G.turnInBounty(b); },
  guild: () => { G.S.player.guild = -1; G.joinGuild(0); },
  mount: () => { G.learnRiding(); const k = Object.keys(D.MOUNTS).find((m) => !D.MOUNTS[m].swift && !D.MOUNTS[m].marks && D.MOUNTS[m].cost); G.buyMount(k); },
  prof: () => doProf('mining'),
  gather: () => { doProf('mining'); doProf('herbalism'); const P = G.S.player; for (const k of Object.keys(D.PLACES)) { if (G.lessonDone('gather')) break; if (D.PLACES[k].safe) continue; P.place = k; const L = G.placeNodes(); advance(0.25); const list = ((G.S.world[k] || {}).pnodes || {}).list || [], i = list.findIndex((n) => D.NODES[n].skill <= 1 && G.profs()[D.NODES[n].prof]); if (i >= 0) { G.gatherNode(i); until(() => !P.casting, 20); } } },
  craft: () => { const r = make('blacksmithing'); G.craft(r, 1); until(() => !G.S.player.casting, 20); }, cook: () => { const r = make('cooking'); assert.ok(G.cook(r, 1, 'normal')); until(() => !G.S.player.casting, 20); },
  fish: () => { doProf('fishing'); const P = G.S.player; P.place = at((p, k) => D.waterTier(k) === 1); for (let i = 0; i < 40 && !G.lessonDone('fish'); i++) { P.fishing = null; assert.ok(G.fishStart(false)); until(() => P.fishing.phase !== 'wait', 20); G.fishTap(); for (let j = 0; j < 400 && P.fishing.phase === 'reel'; j++) G.fishReel(P.fishing.reel.fish > P.fishing.reel.zone, 0.05); } },
  dungeon: () => { enter(dungeonFor(G.S.player.level)); clear(); }, redbar,
  heal: () => { enter(dungeonFor(G.S.player.level)); G.pickHeal(G.S.group.members.find((m) => !m.you && m.bot)); },
  roll: () => { enter(dungeonFor(G.S.player.level)); until(() => !G.S.run || G.lessonDone('roll') || G.S.run.phase === 'done', 6000, () => { const R = G.S.run, i = (R.rolls || []).findIndex((x) => !x.done && !x.player); if (i >= 0) return G.roll(i, 'greed'); if (R.phase === 'rest') { R.restUntil = 0; G.runPull(); } weak(); }); },
  pace: () => { enter(dungeonFor(G.S.player.level)); G.setPace('careful'); }, roulette: () => { G.startRoulette(); assert.ok(G.S.run); },
  help: () => { const S = G.S; for (let i = 0; i < 40 && !(S.helpWanted || []).length; i++) { S.flags.nextHelpWanted = 0; advance(5); } G.joinHelpWanted(S.helpWanted[0].id); },
  duel: () => { const P = G.S.player; let b; for (const k of Object.keys(D.PLACES)) { P.place = k; b = !G.duelWhy() && W.B.onlineIn(G.S, k, new Date())[0]; if (b) break; } assert.ok(G.startDuel(b.id, 0)); until(() => !G.fight, 120, weak); }, war: () => G.setWarMode(true),
  bg: () => { G.queueFor('bg_highmoor'); until(() => G.S.queue.popped, 900); G.acceptPop(); const bn = D.BG[G.S.bg.key].banners.map((x) => x[0]); until(() => !G.S.bg || G.S.bg.phase === 'done', 3000, () => { if (G.S.bg.phase === 'choose' && !G.fight) G.bgGo(bn[0], bn[1]); weak(); }); },
  brawl: () => { G.S.player.place = G.BRAWL.place; for (let i = 0; i < 48 && G.brawlBlock(); i++) W.setNow(W.now() + 1800000); assert.ok(G.brawlJoin(), 'joined'); G.brawlFight(); until(() => !G.fight, 120, weak); },
  look: () => { G.addItem(G.copyItem('militia_shortsword'), 1); G.equip(G.S.player.bags.length - 1); advance(1); const pl = G.WARDROBE_PLACES.find((p) => G.wardrobeAll(p).some((o) => o.have)), o = pl && G.wardrobeAll(pl).find((x) => x.have); assert.ok(o, 'a look to wear'); G.setWardrobe(pl, o.key); },
  companion: () => { const k = Object.keys(D.COMPANIONS)[0]; if (!G.companions().includes(k)) G.companions = () => [k]; G.setCompanion(k); },
  title: () => { G.S.player.codex = { deadmines: { clears: 1 } }; const t = G.titlesForMe().find(G.titleUnlocked); assert.ok(t && D.LESSON.title.can(), 'one dungeon is enough for a title'); G.setTitle(t.id); },
  legend: () => { const k = Object.keys(D.LEGENDS)[0], q = D.LEGENDS[k].unlock, P = G.S.player; P.level = Math.max(P.level, D.QUESTS[q].lvl); P.quests[q] = { prog: [] }; finish(q); P.place = at((p) => p.npcs.includes(D.QUESTS[q].turnin)); G.turnIn(q); },
  trophy: () => { const k = G.trophyList()[0].key; assert.ok(G.takeTrophy(k)); }, finest: () => { W.setNow(new Date(2026, 11, 24, 19).getTime()); const F = G.finest(G.S.player.cls, 'dps'); const id = finestId(F); assert.ok(id, 'a piece is listed'); G.finestGot(id, 'loot'); },
  trial: () => { enter(G.trialPicks()[0], { trial: 1 }); clear(); }, raid: () => { enter(raidAct()); clear(); },
  hard: () => { const act = raidAct(); G.S.player.codex = {}; enter(act); clear(); until(() => false, 60); G.leaveGroup(); assert.ok(G.hardOpen(act), 'one clear opens Hard'); enter(act, { hard: true }); clear(); },
  upgrade: () => { marks(5000); const P = G.S.player; P.equip.chest = G.fittedGear(60, 3, P.cls); const s = Object.keys(P.equip).find((k) => G.upgradeInfo(P.equip[k]).room); assert.ok(s); G.upgradeItem({ slot: s }); },
  reforge: () => { marks(5000); const P = G.S.player; const s = Object.keys(P.equip).find((k) => G.canReforge(P.equip[k], 'stats')) || (P.equip.chest = G.fittedGear(60, 3, P.cls), 'chest'); G.reforge({ slot: s }, 'stats'); },
  marks: () => { marks(5000); G.buyHeirloom(Object.keys(D.HEIRLOOMS)[0]); }, renown: () => { marks(5000); G.S.player.money = 1e9; G.buyRenown(); },
};
// these end on a tap inside a screen, so the browser run does them (counted in ui.js)
const IN_UI = ['bar', 'request', 'lore', 'week'];
const talentIds = () => { const out = []; const T = D.TALENTS[G.S.player.cls]; JSON.stringify(T, (k, v) => { if (v && typeof v === 'object' && v.id) out.push(v.id); return v; }); return out.concat(Object.keys(T || {})); };
const finestId = (F) => { let id = null; JSON.stringify(F, (k, v) => { const x = typeof v === 'string' ? v : v && v.id; if (!id && x && D.ITEMS[x]) id = x; return v; }); return id; };
function takeOne() { const P = G.S.player; for (const k of Object.keys(D.PLACES)) { if (G.enemyTown(k)) continue; P.place = k; for (const n of D.PLACES[k].npcs) { const q = G.npcQuests(n).find((x) => x.st === 'available'); if (q) { G.accept(q.qid); if (P.quests[q.qid]) return q.qid; } } } throw new Error('no quest to take'); }
function finish(q) { const P = G.S.player, Q = D.QUESTS[q], st = P.quests[q]; for (const o of Q.objs) if (o.item) G.addItem(G.copyItem(o.item), o.n); st.prog = Q.objs.map((o) => o.n || 1); /* the kills themselves: test/quests-complete.test.js */ }
test('no lesson is missing from the list of things to do', () => { assert.deepStrictEqual(Object.keys(D.LESSON).filter((id) => !DO[id] && !IN_UI.includes(id)), []); });
for (const l of Object.values(D.LESSON).filter((x) => DO[x.id])) for (const cls of l.id === 'pet' ? l.cls : [l.id === 'rehearse' ? 'bard' : l.id === 'heal' ? 'priest' : 'warrior']) test(`${l.id}${l.id === 'pet' ? ' (' + cls + ')' : ''}: done for real at level ${l.lvl}`, () => {
  const keep = G.companions; G.fight = null; G.pUnit = null; character(l.lvl, cls); const a = G.account(); delete a.handbook; G.saveAccount(a); G.S.player.hb = {}; G.S.player.quests = {}; G.S.player.done = {};
  assert.ok(!G.lessonDone(l.id)); try { DO[l.id](); } finally { G.companions = keep; } assert.ok(G.lessonDone(l.id), `${l.id} completes`);
});
test('the title comes with the last lesson that is not optional', () => {
  fresh(60); const T = D.TITLES.find((t) => t.id === 'handbook'), need = Object.values(D.LESSON).filter((l) => !l.quiet && !l.cls);
  need.forEach((l, i) => { assert.ok(!G.titleUnlocked(T)); for (let k = 0; k < (l.n || 1); k++) G.lessonDo(l.id); }); assert.ok(G.titleUnlocked(T));
});
test('a skipped lesson leaves the strip but can still be done', () => { fresh(1); G.lessonSkip('fight'); assert.notStrictEqual(G.lessonNext().id, 'fight'); G.lessonDo('fight'); assert.ok(G.lessonDone('fight')); });
test('every chapter has a real picture, never the grey dot of a missing icon', () => {
  const src = path.join(__dirname, '..', 'src'), art = fs.readFileSync(path.join(__dirname, '..', 'build.py'), 'utf8').match(/\bart[a-z_0-9]*\.js/g);
  globalThis.window = globalThis; // the art packs hang on window, as in the browser
  for (const f of new Set(art)) if (fs.existsSync(path.join(src, f))) require(path.join(src, f));
  delete globalThis.window;
  // gradient ids differ from one drawing to the next, so compare the shapes without them
  const shape = (k) => globalThis.ART.icon(k).replace(/id="[^"]*"/g, '').replace(/url\(#[^)]*\)/g, ''), none = shape('no_such_icon');
  assert.strictEqual(shape('another_missing_icon'), none, 'two missing icons look the same, so the check can see one');
  for (const c of D.HANDBOOK) assert.notStrictEqual(shape(c.icon), none, c.id + ': ' + c.icon);
});

// ---- growing: what keeps the Handbook complete as the game gets new features
const FIRST = 'fight ability quest_take quest_done equip sell buy travel waystone repair bank abank auction mail lock potion pet talent bar rehearse glow party route bounty bounty_done guild request mount prof gather craft cook fish dungeon redbar heal roll pace roulette help duel war bg brawl lore look companion legend title week trial upgrade marks raid hard reforge renown trophy finest'.split(' ');
test('a lesson added after the first Handbook says which version brought it (since), so players see it as New', () => {
  for (const l of Object.values(D.LESSON)) if (!FIRST.includes(l.id)) assert.match(l.since || '', /^\d+\.\d+$/, `${l.id}: add since: 'X.Y'`);
});
// every screen in the game: the lesson that teaches it, or why it needs none
const SCREENS = { auction: 'auction', bags: 'equip', bank: 'bank', bareditor: 'bar', bounty: 'bounty', brief: 'dungeon', companions: 'companion', finest: 'finest', guildmates: 'guild',
  hero: 'upgrade', legends: 'legend', lore: 'lore', mail: 'mail', map: 'route', npc: 'quest_take', profs: 'prof', quest: 'quest_take', quests: 'quest_done', rehearsal: 'rehearse', social: 'dungeon',
  talents: 'talent', titles: 'title', trialboard: 'trial', trialhistory: 'trial', trophies: 'trophy', vendor: 'buy', wardrobe: 'look', wardrobe_: 'look', warmode: 'war', week: 'week', week_: 'week',
  bardhow: '- a help page', bosscard: '- a help page', opennow: '- a list of links', effects: '- a list to read', worneffects: '- a list to read', events: '- a list to read', ranking: '- a list to read',
  friend: '- needs a real person', friendchar: '- needs a real person', theater: '- replays only', longnight: '- a festival, on for weeks', lanternwake: '- a festival, on for weeks' };
test('every screen has a lesson, or a reason it needs none', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8'), all = [...new Set([...ui.matchAll(/openSheet\('([a-z_]+)'/g)].map((m) => m[1]))];
  assert.deepStrictEqual(all.filter((k) => !SCREENS[k]), [], 'a new screen: add its lesson to src/data/handbook.js, then name it in SCREENS');
  for (const k in SCREENS) assert.ok(SCREENS[k].startsWith('- ') || D.LESSON[SCREENS[k]], `${k}: no lesson "${SCREENS[k]}"`);
});
test('a lesson added later never takes the title back, and a new one comes first', () => {
  fresh(60); const T = D.TITLES.find((t) => t.id === 'handbook');
  for (const l of Object.values(D.LESSON)) for (let k = 0; k < (l.n || 1); k++) G.lessonDo(l.id);
  D.LESSON.zz = { id: 'zz', name: 'New thing', lvl: 60, pay: 1, since: '99.1', had: () => false };
  try { assert.ok(G.titleUnlocked(T), 'the title stays'); assert.strictEqual(G.lessonNext().id, 'zz');
    fresh(60); assert.notStrictEqual(G.lessonNext().id, 'zz'); assert.strictEqual(G.lessonNext((l) => !!l.since && l.id === 'zz').id, 'zz');
  } finally { delete D.LESSON.zz; }
});
