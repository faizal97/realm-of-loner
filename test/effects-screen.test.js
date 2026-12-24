// The Effects screen: every effect has a kind to show, and an item that carries it. ui.js does not load in Node, so the
// kinds are read out of its source.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { D } = require('./world');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const KIND = new Function('return ' + /const FX_GROUP = (\{[^}]*\})/.exec(src)[1])();

test('every item effect has a named kind and at least one item with it', () => {
  for (const [k, F] of Object.entries(D.EFFECTS)) {
    assert.ok(KIND[F.role], `${k}: no kind for the role ${F.role}`);
    assert.ok(Object.values(D.ITEMS).some((it) => it.effect === k), `${k}: no item carries it`);
  }
});
