// An item's source line: "Drops from" belongs to boss loot only; every other source already says how you get the item.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { D } = require('./world');

test('only boss loot reads "Drops from"; crafted, Trials, rank, vendor and quest items keep their own words', () => {
  const mobs = Object.values(D.MOBS).map((m) => m.name + ', ');
  let drops = 0, others = 0;
  for (const it of Object.values(D.ITEMS)) {
    if (!it.source) continue;
    const loot = mobs.some((n) => it.source.startsWith(n));
    assert.strictEqual(D.sourceText(it.source), (loot ? 'Drops from ' : '') + it.source, it.name);
    if (loot) drops++; else others++;
  }
  assert.ok(drops > 300 && others > 50, `${drops} drops, ${others} others`);
  assert.strictEqual(D.sourceText('Grows with you to level 60'), 'Grows with you to level 60');
});

test('every screen uses that one rule', () => {
  const ui = fs.readFileSync(path.join(__dirname, '../src/ui.js'), 'utf8');
  assert.ok(!ui.includes("'Drops from '"), 'no screen adds the words itself');
  assert.strictEqual(ui.split('D.sourceText(').length - 1, 2, 'the item pop-up and the wardrobe');
});
