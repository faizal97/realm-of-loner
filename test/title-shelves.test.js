// The Titles screen's shelves and progress bars: every title sits on a shelf, read from what it needs.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { G, D, character } = require('./world');
const T = (id) => D.TITLES.find((t) => t.id === id);

test('every title sits on a known shelf, by what it needs', () => {
  character(60, 'mage');
  const known = G.TITLE_GROUPS.map(([k]) => k);
  for (const t of D.TITLES) assert.ok(known.includes(G.titleGroup(t)), t.id);
  for (const [id, g] of [['deadmines', 'dungeon'], ['swift', 'dungeon'], ['tidecrown', 'raid'], ['hard_mc', 'raid'], ['crestbearer', 'raid'], ['realm_first', 'trial'], ['pvp3', 'pvp'], ['bloodsand', 'pvp'], ['prof_cooking', 'prof'], ['artisan', 'prof'], ['oathkeeper', 'deed'], ['finest_1_tank', 'season']]) assert.strictEqual(G.titleGroup(T(id)), g, id);
});
test('a counted title says how far along it is and stops at the goal; a single deed or a realm rank has no bar', () => {
  character(60, 'mage'); const P = G.S.player;
  P.mentorRuns = 3; assert.deepStrictEqual(G.titleProgress(T('mentor')), [3, 5]);
  P.mentorRuns = 9; assert.deepStrictEqual(G.titleProgress(T('mentor')), [5, 5]);
  assert.strictEqual(G.titleUnlocked(T('mentor')), true);
  P.prof = { cooking: { skill: 120, max: 300 } }; assert.deepStrictEqual(G.titleProgress(T('prof_cooking')), [120, 300]);
  for (const id of ['deadmines', 'hard_mc', 'realm_ten', 'founder', 'finest_1_dps', 'rider', 'bloodsand']) assert.strictEqual(G.titleProgress(T(id)), null, id);
});
test('a full bar always means the title is earned', () => {
  character(60, 'mage'); const P = G.S.player;
  P.mentorRuns = 25; P.trials = { bestEver: 20 }; P.prof = {}; for (const k in D.PROFESSIONS) P.prof[k] = { skill: 300, max: 300 };
  for (const t of D.TITLES) { const p = G.titleProgress(t); if (p) assert.strictEqual(p[0] >= p[1], G.titleUnlocked(t), t.id); }
});
