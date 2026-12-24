// Theater: which scenes are open. ui.js does not load in Node, so the rule is cut out of its source and run on stand-ins.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const cut = (from, to) => { const i = src.indexOf(from); assert.ok(i >= 0, 'found ' + from); const j = src.indexOf(to, i); assert.ok(j > i, 'found ' + to); return src.slice(i, j); };
const block = cut('  const chapterReady = ', '  // the scenes this character can have') + cut('  function chapterOpen(', '  // Theater: a wall of posters');
const open = (ch, o = {}) => {
  const G = { S: { player: { level: o.level || 1, done: o.done || {}, quests: o.quests || {} } }, prepatchOpen: () => !!o.prepatch };
  return new Function('G', 'D', block + '; return chapterOpen;')(G, { PREPATCH: { live: true } })(Object.assign({ id: 'x', shots: [1] }, ch), new Set(o.seen || []));
};

test('a chapter opens at its level, seen or not, and one behind a quest waits for the quest', () => {
  assert.strictEqual(open({ level: 20 }, { level: 19 }), false);
  assert.strictEqual(open({ level: 20 }, { level: 20 }), true);
  assert.strictEqual(open({ level: 60, after: ['q_a', 'q_h'] }, { level: 60 }), false);
  assert.strictEqual(open({ level: 60, after: ['q_a', 'q_h'] }, { level: 60, done: { q_h: 1 } }), true);
  assert.strictEqual(open({ level: 60, movie: true }, { level: 60 }), false);
  assert.strictEqual(open({ level: 60, movie: true }, { level: 60, prepatch: true }), true);
});
test('a quest scene needs its quest, a dungeon intro needs a visit, and lore of a Legend is open', () => {
  assert.strictEqual(open({ scene: true, level: 22, quest: 'q', on: 'accept' }, { level: 60 }), false);
  assert.strictEqual(open({ scene: true, level: 22, quest: 'q', on: 'accept' }, { level: 60, quests: { q: {} } }), true);
  assert.strictEqual(open({ instance: 'deadmines' }, { level: 60 }), false);
  assert.strictEqual(open({ instance: 'deadmines' }, { level: 60, seen: ['x'] }), true);
  assert.strictEqual(open({ legend: 'l' }), true);
  assert.strictEqual(open({ level: 1, shots: null }, { level: 60, seen: ['x'] }), false);
});
