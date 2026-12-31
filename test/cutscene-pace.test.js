// Cutscene lines stay long enough to read (#605); a place's name inside a sentence (#579); the mail a page at a time;
// bar keys while the snowball arena is open (#578).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
globalThis.window = globalThis;
require('../src/cutscene.js');
const CS = globalThis.CS, src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const cut = (from, to) => { const i = src.indexOf(from); assert.ok(i >= 0, 'found ' + from); const j = src.indexOf(to, i); assert.ok(j > i, 'found ' + to); return src.slice(i, j); };

test('every line of every story cutscene has time to be read, and none starts or ends sooner than it was drawn', () => {
  let n = 0;
  for (const c of CS.CHAPTERS) if (!c.movie && !c.trailer) for (const s of c.shots || []) {
    const p = CS.pace(s, (t) => t.replace('{name}', 'Abcdefghijkl'));
    p.lines.forEach((l, i) => { n++; const on = (i + 1 < p.lines.length ? p.lines[i + 1].t : p.dur) - l.t; assert.ok(on + 1e-6 >= CS.LOOK + l.text.replace('{name}', 'Abcdefghijkl').length / CS.READ, `${c.id}: ${l.text}`); assert.ok(l.t >= s.lines[i].t); });
    assert.ok(p.dur >= s.dur);
  }
  assert.ok(n > 300);
});
test('a short line keeps its cut; a long one pushes only what comes after it', () => {
  assert.deepStrictEqual([CS.pace({ dur: 9, lines: [{ t: 1, text: 'Hi.' }] }).dur, CS.pace({ dur: 4 }).dur], [9, 4]);
  const p = CS.pace({ dur: 6, lines: [{ t: 1, text: 'x'.repeat(63) }, { t: 3, text: 'Hi.' }] }); // 63 / 15 + 0.8 = 5 s, had 2
  assert.deepStrictEqual([p.lines[0].t, p.lines[1].t, p.dur, p.at(2), p.at(4)].map((x) => +x.toFixed(3)), [1, 6, 9, 2, 7]);
});
test('a tap finishes the line, then shows the next one, before it leaves the shot', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'src', 'cutscene.js'), 'utf8');
  assert.match(s, /skipShot = \(\) => \{ if \(!finishLine\(\)\) go\(at \+ 1\); \}/);
});
test('a name inside a sentence loses its capital The, and only that', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'src', 'bots.js'), 'utf8'), f = new Function('B', s.match(/B\.midName = .*;/)[0] + ' return B.midName;')({});
  assert.deepStrictEqual(['The Tidecrown Citadel', "Veshmira's Lair", 'Theater', undefined].map(f), ['the Tidecrown Citadel', "Veshmira's Lair", 'Theater', '']);
});
test('no bar key fires while the snowball arena is open', () => assert.match(cut('  function onKey(e) {', "  document.addEventListener('keydown', onKey);"), /querySelector\('\.snow-arena'\)\) return;/));
test('mail: eight letters a page, newest first, one with an item to take before the rest', () => {
  const mail = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, kind: 'letter', title: 'L' + i, from: 'X', read: true, wait: i === 0 })), out = [];
  const h = (t, a, ...k) => ({ t, a, k: k.flat(), append(...x) { this.k.push(...x); }, classList: { add() { } } }), text = (n) => (n == null ? '' : n.k ? n.k.map(text).join('') : String(n));
  const ui = {}, pageOf = (key, l, per) => { out.push(per); return { items: l.slice(0, per), bar: h('i') }; };
  let body; const openSheet = (a, b, c, f) => { body = h('div'); f(body, { querySelector: () => ({}) }); };
  new Function('G', 'ui', 'openSheet', 'h', 'pageOf', 'put', 'openLetter', 'img', 'abIcon', 'agoText', 'itemRow', cut('  function openMail() {', '  function openLetter(m) {') + '; openMail();')(
    { mail: () => mail, mailReadAll() { }, mailboxHere: () => true, mailWaiting: (m) => m.wait, MAIL_KEEP: 50 }, ui, openSheet, h, pageOf, (b, ...x) => b.append(...x.filter(Boolean)), () => { }, () => null, () => '', () => 'now', () => null);
  const all = (n) => (n && n.k ? [n, ...n.k.flatMap(all)] : []), titles = all(body).filter((n) => n.t === 'b').map(text);
  assert.deepStrictEqual(titles, ['L0', 'L11', 'L10', 'L9', 'L8', 'L7', 'L6', 'L5']); assert.deepStrictEqual(out, [8]); assert.match(text(body), /To take: 1/);
});
