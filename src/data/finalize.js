// Runs after every zone has loaded: derived fields that need the whole world.
(function (root) {
  const D = root.D;
  // Stamp "Drops from <boss>, <dungeon>" onto boss loot, using the dungeon each boss belongs to (its table, and its
  // Season's Finest pieces, which drop through the season roll: #593).
  for (const dk in D.DUNGEONS) for (const pl of D.DUNGEONS[dk].pulls) for (const mk of pl.mobs)
    for (const id of (D.MOBS[mk].loot || []).concat(D.MOBS[mk].finest || [])) if (D.ITEMS[id] && !D.ITEMS[id].source) D.ITEMS[id].source = `${D.MOBS[mk].name}, ${D.DUNGEONS[dk].name}`;
  // an item's source as a line of text: only boss loot ("<boss>, <dungeon>") drops; every other source ("Trials: ...",
  // "Crafted: ...", "Honor rank 3") already says how you get it
  D.sourceText = (s) => (/^[^:]+, /.test(s) ? 'Drops from ' : '') + s;
  for (const k in D.ABILITIES) D.ABILITIES[k].id = k; // engine looks up talent effects by ability id
  // a zone's level span by region (#188): the lowest and highest level of its places, leaving out capitals (they span
  // 1-60) and dungeon entrances (gate: the dungeon's levels, not the zone's)
  D.zoneLevels = () => {
    const z = {};
    for (const k in D.PLACES) { const p = D.PLACES[k]; if (!p.lvl || !p.region || p.gate || p.lvl[1] - p.lvl[0] >= 50) continue; const r = z[p.region] = z[p.region] || [99, 0]; r[0] = Math.min(r[0], p.lvl[0]); r[1] = Math.max(r[1], p.lvl[1]); }
    return z;
  };
  // a fixed blue below 57 is never weaker than a random one (#141): one under the generated blue budget of its level
  // gets the missing points in its own stats, spread by their shares (tools/validate.js holds the line). Saves keep the
  // copies they hold. The level 57-59 blues are the Mentor Mark upgrade base, so they stay as made (lifting them broke
  // the upgrade ceiling and the Marks-per-step rule).
  for (const id in D.ITEMS) {
    const it = D.ITEMS[id], keys = Object.keys(it.stats || {}).filter((k) => it.stats[k] > 0);
    if (it.q !== 3 || !(it.lvl < D.BLUE_FLOOR_BELOW) || !keys.length) continue;
    const have = keys.reduce((a, k) => a + it.stats[k], 0), need = Math.round(D.gearBudget(it.lvl, 3));
    if (have >= need) continue;
    const add = need - have, share = keys.map((k) => ({ k, x: (add * it.stats[k]) / have }));
    let given = 0; for (const s of share) { const v = Math.floor(s.x); it.stats[s.k] += v; given += v; }
    share.sort((a, b) => (b.x % 1) - (a.x % 1)); for (let i = 0; given < add; i++, given++) it.stats[share[i % share.length].k]++;
  }
  // A Wanted elite's group run (#586): the elite and its camp hit harder in a group of 3 than alone in the open world, by a
  // step that follows its level, straight lines between the points and flat past the ends. At x1 no group ever lost
  // (sim/difficulty.js); one flat step was too hard at level 8 (a short kit) and too easy from 40 up (a full one). A run
  // that sets its own numbers keeps them; the open-world mob is unchanged.
  D.WANTED_STEP = [[8, 2.2], [25, 3], [40, 3.6]];
  D.wantedStep = (lvl) => { const p = D.WANTED_STEP; if (lvl <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (lvl <= p[i][0]) return Math.round((p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (lvl - p[i - 1][0]) / (p[i][0] - p[i - 1][0])) * 100) / 100; return p[p.length - 1][1]; };
  for (const k in D.ACTIVITIES) {
    const A = D.ACTIVITIES[k]; if (A.dungeon || A.event || A.needQuest || A.worldBoss || !A.boss || !(A.pulls || []).length || A.trashMult || A.bossMult) continue;
    const x = D.wantedStep(A.minLvl || 1); A.trashMult = { hp: 1, dmg: x }; A.bossMult = { hp: 1, dmg: x };
  }
  delete D.item; delete D.zone; // authoring helpers only
})(typeof window !== 'undefined' ? window : globalThis);
