// The finished-run card lists what the run gave you: items, Mentor Marks and coin are noted on the run as they come.
const test = require('node:test'), assert = require('node:assert');
const { D, G } = require('./world');
test('items and Marks given in a run are noted on it, and nothing is noted outside one', () => {
  G.newGame({ name: 'Rewa', cls: 'warrior', race: 'human' });
  const it = G.copyItem(Object.keys(D.ITEMS).find((k) => D.GEAR_SLOTS.includes(D.ITEMS[k].slot)));
  G.S.run = null; G.giveReward(it, 'Test'); G.addMarks(3, 'test'); // no run: must not throw
  G.S.run = { act: 'deadmines', rolls: [] };
  G.giveReward(it, 'Test'); G.addMarks(5, 'test'); G.addMarks(2, 'test');
  assert.strictEqual(G.S.run.got.length, 1); assert.strictEqual(G.S.run.got[0].name, it.name);
  assert.strictEqual(G.S.run.gotMarks, 7);
  G.S.run = null;
});
