// An enemy a boss calls in mid-fight is told to the screen ('join' redraws the scene and the target list). Without it the
// add fought unseen until something else, usually a death, redrew them: a Son of Flame stood invisible for 18 s.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { E, D, G, character } = require('./world');

// drop the boss through its thresholds and count who came in and who was announced
function joins(key, hardX) {
  const { S } = character(60, 'warrior');
  const allies = ['priest', 'warrior', 'mage', 'rogue'].map((c, i) => { const u = E.charUnit(G.botChar({ name: 'B' + i, cls: c, race: 'human', level: 60, skill: 0.6 }), 'ally', 'bot', Date.now()); u.bot = { skill: 0.6, react: 0.54 }; u.role = i ? i === 1 ? 'tank' : 'dps' : 'healer'; return u; });
  const boss = E.mobUnit(key, 60, { hp: 500, dmg: 0.1 }); if (hardX) boss.hardX = hardX.map((x) => Object.assign({}, x));
  const C = E.fight(allies, [boss], {}), told = [];
  C.events.length = 0;
  for (let i = 0; i < 400 && !C.over; i++) {
    if (i % 60 === 59) boss.hp = Math.min(boss.hp, boss.maxHp * (0.9 - Math.floor(i / 60) * 0.15));
    E.tick(C, 0.1);
    for (const e of C.events) if (e.type === 'join') told.push(e.uid);
    C.events.length = 0;
  }
  return { came: C.enemies.slice(1).map((u) => u.uid), told };
}

test('every enemy a boss summons by its own special is announced once', () => {
  let n = 0;
  for (const key of ['ragnaros', 'sulfuron_harbinger', 'vancleef', 'thermaplugg'].filter((k) => D.MOBS[k])) {
    const r = joins(key); if (!r.came.length) continue;
    n++; assert.deepEqual(r.told.slice().sort(), r.came.slice().sort(), D.MOBS[key].name);
  }
  assert.ok(n >= 2, `only ${n} bosses summoned anyone`);
});

test("a Hard raid boss's extra adds are announced once", () => {
  const r = joins('garr', D.DUNGEONS.molten_core.hard.extra.garr);
  assert.ok(r.came.length >= 2); assert.deepEqual(r.told.slice().sort(), r.came.slice().sort());
});
