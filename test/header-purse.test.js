// The header's purse: gold alone once you have any, the two largest coins before that; a tap says it all. ui.js does not
// load in Node, so the two functions are cut out of its source and run on stand-ins.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const i = src.indexOf('  function purseHtml('), j = src.indexOf('  // folding sections:', i);
assert.ok(i >= 0 && j > i, 'found the purse in ui.js');
const money = (c) => ({ g: Math.floor(c / 10000), s: Math.floor(c / 100) % 100, c: c % 100 });
const { purseHtml, moneyWords } = new Function('G', src.slice(i, j) + '; return { purseHtml, moneyWords };')({ money });
const text = (html) => html.replace(/<[^>]+>/g, '');

test('the purse shows gold alone, with a comma, and never hides money a new character has', () => {
  assert.strictEqual(text(purseHtml(12345678)), '1,234g');
  assert.strictEqual(text(purseHtml(10000)), '1g');
  assert.strictEqual(text(purseHtml(2550)), '25s 50c');
  assert.strictEqual(text(purseHtml(7)), '7c');
  assert.strictEqual(text(purseHtml(0)), '0c');
});
test('a tap says every coin', () => {
  assert.strictEqual(moneyWords(12345678), '1,234 gold 56 silver 78 copper');
  assert.strictEqual(moneyWords(10000), '1 gold');
  assert.strictEqual(moneyWords(0), '0 copper');
});
