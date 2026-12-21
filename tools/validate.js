// Checks the game data before every build. Exits 1 on any broken reference, so a typo fails the
// build instead of the game. Run: node tools/validate.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
globalThis.localStorage = { getItem() { return null; }, setItem() {} };
require(path.join(ROOT, 'src/data.js'));
const BUSTER = (require(path.join(ROOT, 'src/engine.js')), globalThis.E.BUSTER); // the slam styles (#179)
const D = globalThis.D;
const errors = [], warn = [];
const err = (m) => errors.push(m);
// every song plays a part the song music has (#257)
for (const k in D.ABILITIES) { const S = D.ABILITIES[k].song; if (S && S.part && !(D.SONG_PARTS || []).includes(S.part)) err(`ability ${k}: song part '${S.part}' is not one of ${(D.SONG_PARTS || []).join(', ')}`); }

// art: every scene, mob and ability icon the data asks for must exist
const w = {}; vm.createContext(w); w.window = w;
for (const f of fs.readdirSync(path.join(ROOT, 'src')).filter((f) => /^art.*\.js$/.test(f) && f !== 'art_story.js').sort((a, b) => (a === 'art.js' ? -1 : b === 'art.js' ? 1 : 0)))
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), w);
const K = (w.ART && w.ART.keys) || {};
const scenes = new Set(K.scenes || []), mobArt = new Set(K.mobs || []), icons = new Set(K.icons || []);

const has = (tbl, k) => Object.prototype.hasOwnProperty.call(D[tbl], k);
for (const [k, p] of Object.entries(D.PLACES)) {
  if (!D.REGIONS[p.region]) err(`place ${k}: unknown region '${p.region}'`);
  if (p.gather && !has('ITEMS', p.gather.item)) err(`place ${k}: gathers unknown item '${p.gather.item}'`);
  if (scenes.size && !scenes.has(p.scene)) err(`place ${k}: no art for scene '${p.scene}'`);
  for (const [to, secs] of Object.entries(p.links || {})) {
    if (!has('PLACES', to)) err(`place ${k}: link to unknown place '${to}'`);
    else if (!(D.PLACES[to].links || {})[k]) warn.push(`place ${k} -> ${to} is one-way`);
    if (!(secs > 0)) err(`place ${k}: link to ${to} has no travel time`);
  }
  for (const [m] of p.mobs || []) if (!has('MOBS', m)) err(`place ${k}: unknown mob '${m}'`);
  for (const m in p.named || {}) if (!has('MOBS', m)) err(`place ${k}: unknown named mob '${m}'`);
  // a starting place has no rare: a new player taps the first card (v10.9, issue #10)
  if (Object.keys(p.named || {}).length && Object.values(D.RACES).some((R) => R.start === k)) err(`place ${k}: a starting place has a named mob (${Object.keys(p.named).join(', ')})`);
  for (const n of p.npcs || []) if (!has('NPCS', n)) err(`place ${k}: unknown npc '${n}'`);
  for (const r of ['vendor', 'gearVendor']) if (p[r] && !(p.npcs || []).includes(p[r])) err(`place ${k}: ${r} '${p[r]}' is not in its npcs`);
}
for (const [k, m] of Object.entries(D.MOBS)) {
  if (m.buster) { // a boss's slam (#179): a known style, numbers that make sense, on a boss that slams
    if (!(m.special === 'slam' || m.special === 'hogger')) err(`mob ${k}: buster on a mob whose special is not slam or hogger`);
    if (m.buster.style && !BUSTER[m.buster.style]) err(`mob ${k}: buster style '${m.buster.style}' is not one of ${Object.keys(BUSTER).join(', ')}`);
    for (const f of ['size', 'mend', 'kick', 'kickCap', 'floor', 'cast', 'brace']) if (m.buster[f] != null && !(m.buster[f] >= 0)) err(`mob ${k}: buster ${f} must be a number`);
    if (m.buster.hard) for (const f of Object.keys(m.buster.hard)) if (!['size', 'mend', 'kick', 'kickCap', 'floor', 'cast', 'brace'].includes(f) || !(m.buster.hard[f] >= 0)) err(`mob ${k}: buster hard.${f} must be one of the slam numbers`);
    if (m.buster.kickCap != null && !(Number.isInteger(m.buster.kickCap) && m.buster.kickCap <= 3)) err(`mob ${k}: buster kickCap must be 0-3 (the bar shows 3 diamonds)`);
  }
  for (const [id] of (m.drops || []).concat(m.qdrops || [])) if (!has('ITEMS', id)) err(`mob ${k}: drops unknown item '${id}'`);
  for (const id of m.loot || []) if (!has('ITEMS', id)) err(`mob ${k}: loot unknown item '${id}'`);
  if (mobArt.size && !mobArt.has(m.sprite || k)) err(`mob ${k}: no art for '${m.sprite || k}'`);
  if (!Array.isArray(m.lvl) || m.lvl[0] > m.lvl[1]) err(`mob ${k}: bad level range`);
}
const giverAt = {}; for (const [pk, p] of Object.entries(D.PLACES)) for (const n of p.npcs || []) giverAt[n] = pk;
for (const [k, q] of Object.entries(D.QUESTS)) {
  for (const who of ['giver', 'turnin']) { if (!has('NPCS', q[who])) err(`quest ${k}: unknown ${who} '${q[who]}'`); else if (!giverAt[q[who]]) err(`quest ${k}: ${who} '${q[who]}' stands nowhere`); }
  for (const p of q.pre || []) if (!has('QUESTS', p)) err(`quest ${k}: needs unknown quest '${p}'`);
  if (!q.objs || !q.objs.length) err(`quest ${k}: no objectives`);
  for (const o of q.objs || []) {
    if (o.type === 'kill' && !has('MOBS', o.mob)) err(`quest ${k}: kill unknown mob '${o.mob}'`);
    if (o.type === 'visit' && !has('PLACES', o.place)) err(`quest ${k}: visit unknown place '${o.place}'`);
    if (o.type === 'collect') {
      if (!has('ITEMS', o.item)) err(`quest ${k}: collect unknown item '${o.item}'`);
      else if (!Object.values(D.MOBS).some((m) => (m.qdrops || []).concat(m.drops || []).some((d) => d[0] === o.item)) && !Object.values(D.PLACES).some((p) => p.gather && p.gather.item === o.item)) err(`quest ${k}: nothing drops or grows '${o.item}'`);
    }
  }
  for (const f of (q.reward && q.reward.choice) || []) if (!has('REWARD_FAMILIES', f)) err(`quest ${k}: unknown reward family '${f}'`);
  if (q.lvl > D.LEVEL_CAP + 2) warn.push(`quest ${k}: level ${q.lvl} is above the cap`);
}
for (const [c, C] of Object.entries(D.CLASSES)) for (const a of C.abilities) {
  if (!has('ABILITIES', a)) { err(`class ${c}: unknown ability '${a}'`); continue; }
  // abilities above the level cap are data for the next update; nobody can learn them yet
  const ic = D.ABILITIES[a].icon || a; if (icons.size && !icons.has(ic) && (D.ABILITIES[a].lvl || 1) <= D.LEVEL_CAP) err(`ability ${a}: no icon '${ic}'`);
}
for (const [k, A] of Object.entries(D.ACTIVITIES)) {
  if (A.where && !has('PLACES', A.where)) err(`activity ${k}: unknown place '${A.where}'`);
  if (!A.where && !A.bg) err(`activity ${k}: needs where (the place you queue from)`); // battlegrounds queue from anywhere
  if (A.bg && !(D.BG && D.BG[A.bg] && D.BG[A.bg].banners && D.PLACES && Object.values(D.PLACES).some((p) => p.scene === D.BG[A.bg].scene))) err(`activity ${k}: battleground '${A.bg}' needs banners and a scene`);
  if (!(A.maxLvl >= A.minLvl)) err(`activity ${k}: needs maxLvl >= minLvl (the level everyone is synced to)`);
  if (A.dungeon && !has('DUNGEONS', A.dungeon)) err(`activity ${k}: unknown dungeon '${A.dungeon}'`);
  for (const pl of A.pulls || []) for (const m of pl.mobs) if (!has('MOBS', m)) err(`activity ${k}: unknown mob '${m}'`);
}
for (const [k, Dg] of Object.entries(D.DUNGEONS)) if (!(Dg.par > 0)) err(`dungeon ${k}: needs a par time in seconds`);
// Trials (v10.4): a dungeon added after Trials began needs the date it joins the game, so seasons pick it up next month
// (src/trials.js). These 20 were there at launch and count from 2026-10-01.
const LAUNCH_DUNGEONS = new Set(['ragefire', 'deadmines', 'wailing_caverns', 'stockade', 'shadowfang', 'blackfathom', 'gnomeregan', 'razorfen_kraul', 'sm_library', 'sm_cathedral', 'zul_farrak', 'maraudon', 'blackrock_depths', 'scholomance', 'stratholme', 'onyxias_lair', 'molten_core', 'sunken_archive', 'shalzua_temple', 'tidecrown_citadel']);
for (const [k, Dg] of Object.entries(D.DUNGEONS)) { if (Dg.since == null ? !LAUNCH_DUNGEONS.has(k) : !/^\d{4}-\d\d-\d\d$/.test(Dg.since)) err(`dungeon ${k}: needs since: 'YYYY-MM-DD', the day it joins the game (Trials seasons use it)`); }
for (const [k, Dg] of Object.entries(D.DUNGEONS)) for (const pl of Dg.pulls) for (const m of pl.mobs) if (!has('MOBS', m)) err(`dungeon ${k}: unknown mob '${m}'`);
for (const [cls, trees] of Object.entries(D.TALENTS || {})) {
  if (!D.CLASSES[cls]) err(`talents: unknown class ${cls}`);
  if (trees.length !== 3) err(`talents ${cls}: needs 3 trees`);
  const seen = new Set();
  for (const tree of trees) {
    let t1 = 0;
    if (icons.size && !icons.has(tree.icon)) err(`talent tree ${cls}/${tree.id}: no icon '${tree.icon}'`);
    for (const t of tree.talents) {
      if (seen.has(t.id)) err(`talent ${cls}/${t.id}: duplicate id`); seen.add(t.id);
      if (![1, 2, 3].includes(t.tier) || !(t.ranks >= 1)) err(`talent ${cls}/${t.id}: bad tier or ranks`);
      if (t.tier === 1) t1 += t.ranks;
      if (icons.size && !icons.has(t.icon)) err(`talent ${cls}/${t.id}: no icon '${t.icon}'`);
      for (const fx of t.fx) for (const a of fx.ab || []) if (a !== '*' && !has('ABILITIES', a)) err(`talent ${cls}/${t.id}: unknown ability '${a}'`);
    }
    if (t1 < D.TALENT_TIER_POINTS[2]) err(`talent tree ${cls}/${tree.id}: tier 1 has only ${t1} ranks, tier 2 needs ${D.TALENT_TIER_POINTS[2]}`);
  }
  // every point a character earns can be spent (#191): the ranks across all trees cover the points at the level cap
  const ranks = trees.reduce((a, tr) => a + tr.talents.reduce((b, t) => b + t.ranks, 0), 0), pts = D.LEVEL_CAP - D.TALENT_START + 1;
  if (ranks < pts) err(`talents ${cls}: ${ranks} ranks across the trees, but a level-${D.LEVEL_CAP} character has ${pts} points (${pts - ranks} could never be spent)`);
}
for (const [role, m] of Object.entries(D.TALENT_BOT || {})) for (const [cls, ids] of Object.entries(m)) for (const id of ids) if (!(D.TALENTS[cls] || []).some((t) => t.id === id)) err(`bot talents ${role}/${cls}: unknown tree '${id}'`);
if (D.XP_TO_LEVEL.length <= D.LEVEL_CAP) err(`XP_TO_LEVEL stops before the level cap (${D.LEVEL_CAP})`);

// no data file may redefine a key an earlier file added (a quest, item or mob with the same id silently replaces the first one)
{
  const ctx = { localStorage: globalThis.localStorage }; ctx.globalThis = ctx; ctx.window = undefined; vm.createContext(ctx);
  const TABLES = ['MOBS', 'PLACES', 'NPCS', 'QUESTS', 'ITEMS', 'ACTIVITIES', 'DUNGEONS', 'RECIPES', 'LORE'];
  for (const f of require(path.join(ROOT, 'src/data/files.json'))) {
    const before = {}; for (const t of TABLES) before[t] = Object.assign({}, (ctx.D || {})[t] || {});
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/data', f), 'utf8'), ctx);
    for (const t of TABLES) for (const k in ((ctx.D || {})[t] || {})) if (before[t][k] && before[t][k] !== ctx.D[t][k]) err(`${f}: redefines ${t}.${k}, which an earlier file defines`);
  }
}

// Lore Journal pages: each needs text and exactly one unlock that points at something real
const zonesSeen = new Set(Object.values(D.PLACES).map((p) => p.zone));
for (const [k, E] of Object.entries(D.LORE || {})) {
  if (!E.title || !Array.isArray(E.text) || !E.text.length) err(`lore ${k}: needs a title and text`);
  if (!['story', 'legend', 'dungeon', 'zone', 'book'].includes(E.section)) err(`lore ${k}: unknown section '${E.section}'`);
  if (E.dungeon && !D.DUNGEONS[E.dungeon]) err(`lore ${k}: unknown dungeon '${E.dungeon}'`);
  if (E.zone && !zonesSeen.has(E.zone)) err(`lore ${k}: no place is in zone '${E.zone}'`);
  if (E.quest && !D.QUESTS[E.quest]) err(`lore ${k}: unknown quest '${E.quest}'`);
  for (const b in E.bosses || {}) {
    const inDg = E.dungeon && D.DUNGEONS[E.dungeon] && D.DUNGEONS[E.dungeon].pulls.some((pl) => pl.boss && pl.mobs.includes(b));
    if (!inDg) err(`lore ${k}: boss '${b}' is not a boss of ${E.dungeon}`);
  }
  for (const [m, c] of Object.entries(E.from || {})) { if (!D.MOBS[m]) err(`lore ${k}: drops from unknown mob '${m}'`); if (!(c > 0 && c <= 1)) err(`lore ${k}: drop chance for ${m} must be between 0 and 1`); }
  if (E.book && !Object.keys(E.from || {}).length) err(`lore ${k}: a book needs at least one source in 'from'`);
  if (E.dungeon) { const miss = D.DUNGEONS[E.dungeon] ? D.DUNGEONS[E.dungeon].pulls.filter((pl) => pl.boss).map((pl) => pl.mobs[0]).filter((b) => !(E.bosses || {})[b]) : []; if (miss.length) warn.push(`lore ${k}: no note for boss ${miss.join(', ')}`); }
}

for (const q in D.QUEST_STORY || {}) if (!D.QUESTS[q]) err(`quest story for unknown quest '${q}'`);
// the monthly Trialsworn cloaks are planned ahead (D.TRIALSWORN_MONTHS, from October 2026): warn with fewer than 3
// months left, stop the build when next month has none (a month without one pays Marks instead, but plan it)
if (D.TRIALSWORN_MONTHS) {
  const d = new Date(), season = (d.getFullYear() - 2026) * 12 + d.getMonth() - 9, left = D.TRIALSWORN_MONTHS.length - 1 - season;
  if (left < 1) err(`Trialsworn: no monthly cloak planned for next month: add a palette in art.js and a name in D.TRIALSWORN_MONTHS`);
  else if (left < 3) { warn.push(`Trialsworn: monthly cloaks planned for only ${left} more month(s)`); console.log(`  NOTE: Trialsworn monthly cloaks are planned for only ${left} more month(s); add the next ones (art.js palette + D.TRIALSWORN_MONTHS)`); }
}
// main-story marks (v10.8): every quest that plays a main-story scene (not a Legend's) carries main: true
{
  let CSX = null; try { globalThis.window = globalThis.window || globalThis; require('../src/cutscene.js'); CSX = globalThis.CS; } catch (e) { warn.push('cutscenes not loaded for the main-story check: ' + e.message); }
  if (CSX) for (const c of CSX.CHAPTERS) {
    if (!c.quest || c.legend) continue;
    for (const q of [].concat(c.quest)) if (D.QUESTS[q] && !D.QUESTS[q].main) err(`main-story scene '${c.id}' plays after '${q}', which is not marked main: true (src/data/main_story.js)`);
  }
}
// music (v10.8): every track a zone, place or activity names must be composed (audio/out/music.json)
{
  const mj = require('path').join(__dirname, '..', 'audio', 'out', 'music.json'), tracks = require('fs').existsSync(mj) ? JSON.parse(require('fs').readFileSync(mj, 'utf8')) : null;
  if (tracks) for (const [kind, tab] of [['zone', D.REGIONS], ['place', D.PLACES], ['activity', D.ACTIVITIES], ['dungeon', D.DUNGEONS]]) for (const k in tab) {
    for (const f of ['music', 'town']) { const m = tab[k] && tab[k][f]; if (m && !tracks[m]) err(`${kind} '${k}' plays ${f} '${m}', which is not composed (audio/compose_zones.py, compose_themes.py)`); }
  }
}
// item effects (#22): every effect item points at a known effect and keeps at least 40% of its stat budget, so no drop
// reads as broken (an epic with +2 stats); an effect whose numbers need more is made weaker instead
if (D.EFFECTS) {
  const cap = D.EFFECT_COST_MAX || 0.6;
  for (const k in D.EFFECTS) if (!D.EFFECTS[k].fires || !D.EFFECTS[k].role) err(`effect '${k}' needs 'role' and 'fires' (when it acts, a plain fact for the Effects codex, #55)`);
  for (const k in D.EFFECTS) if (D.effectCost(k) > cap + 1e-9) err(`effect '${k}' costs ${Math.round(D.effectCost(k) * 100)}% of an item's stats; at most ${Math.round(cap * 100)}% (make its numbers weaker instead)`);
  for (const id in D.ITEMS) { const it = D.ITEMS[id]; if (!it.effect) continue;
    if (!D.EFFECTS[it.effect]) { err(`item '${id}' has an unknown effect '${it.effect}'`); continue; }
    const pts = Object.values(it.stats || {}).reduce((a, b) => a + b, 0);
    if (it.fxBudget && pts < Math.floor(it.fxBudget * (1 - cap))) err(`item '${id}' keeps ${pts} of ${it.fxBudget} stat points; an effect item keeps at least ${Math.round((1 - cap) * 100)}%`); }
}
// a solo quest sits in its zone's levels (#188): at most 2 over the zone's top (a quest 10+ levels over its zone levels
// whoever does it there far ahead); its zone is where it is handed in, else where it is given. Dungeon and group quests
// follow their instance, and a Legend's questline (lg_) follows its Legend across zones, offered only at its level
{
  const at = {}; for (const k in D.PLACES) for (const nk of (D.PLACES[k].npcs || [])) if (!at[nk]) at[nk] = k;
  const regionOf = (nk) => (D.PLACES[at[nk]] || {}).region, zl = D.zoneLevels();
  for (const q in D.QUESTS) { const Q = D.QUESTS[q]; if (Q.dungeon || Q.group || q.startsWith('lg_') || Q.prepatch) continue; // the pre-patch sends level-60s back to the capitals on purpose (#509, #510)
    const r = regionOf(Q.turnin) || regionOf(Q.giver), z = r && zl[r];
    if (z && Q.lvl > z[1] + 2) err(`quest '${q}' is level ${Q.lvl}, but its zone (${r}) is ${z[0]}-${z[1]}: at most ${z[1] + 2} (move it, or set its level)`); }
}
const n = (t) => Object.keys(D[t]).length;
console.log(`data: ${n('REGIONS')} zones, ${n('PLACES')} places, ${n('MOBS')} mobs, ${n('QUESTS')} quests, ${n('ITEMS')} items` + (warn.length ? ` · ${warn.length} warnings` : ''));
if (process.argv.includes('-v')) warn.forEach((w) => console.log('  warn:', w));
// a fixed blue below 57 is never weaker than a random blue of its level (#141: src/data/finalize.js lifts them; this
// stops the build if one slips under, e.g. a new item added after the lift)
for (const [id, it] of Object.entries(D.ITEMS)) {
  if (it.q !== 3 || !(it.lvl < D.BLUE_FLOOR_BELOW) || !it.stats) continue;
  const have = Object.values(it.stats).reduce((a, v) => a + v, 0), need = Math.round(D.gearBudget(it.lvl, 3));
  if (have > 0 && have < need) err(`${id}: a level-${it.lvl} blue with ${have} stat points, under the generated blue budget (${need})`);
}
// generated gear never gets worse as you level (#141: the 59 -> 60 cliff): for each quality, the budget at L+1 is at
// least the budget at L, for every level to the cap
for (const q of [2, 3, 4]) for (let L = 1; L < D.LEVEL_CAP; L++)
  if (D.gearBudget(L + 1, q) < D.gearBudget(L, q) - 1e-9) err(`gear budget falls from level ${L} to ${L + 1} for quality ${q}: ${D.gearBudget(L, q).toFixed(2)} -> ${D.gearBudget(L + 1, q).toFixed(2)}`);
// This week (#541): each banner's dates, art, checks and Go screens point at something real
{
  const src = (f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  const keysOf = (text, name) => { const m = text.match(new RegExp(name + ' = \\{([\\s\\S]*?)\\n  \\};')); return new Set(m ? [...m[1].matchAll(/^\s+'?([a-z][a-z_:]*)'?:/gm)].map((x) => x[1]) : []); };
  const checks = keysOf(src('game.js'), 'G.WEEK_CHECKS'), screens = keysOf(src('ui.js'), 'const WEEK_GO');
  const story = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => /^art_story.*\.js$/.test(f)).map(src).join('\n');
  const bsrc = src('art_banners.js'), banners = new Set(Object.keys(JSON.parse(bsrc.slice(bsrc.indexOf('const B = ') + 10, bsrc.indexOf(';\n', bsrc.indexOf('const B = ')))))), used = new Set();
  const day = /^\d{4}-\d{2}-\d{2}$/, ids = new Set();
  for (const b of D.WEEK || []) {
    const w = `this week ${b.id}`;
    if (ids.has(b.id)) err(`${w}: id used twice`); ids.add(b.id);
    if (!['now', 'new', 'soon'].includes(b.kind)) err(`${w}: unknown kind '${b.kind}'`);
    if (!day.test(b.from) || !day.test(b.to) || b.from > b.to) err(`${w}: from/to must be YYYY-MM-DD, from first`);
    if (b.at && (!day.test(b.at) || b.kind !== 'soon')) err(`${w}: at is a YYYY-MM-DD date, only for a 'soon' banner`);
    if (!b.title || !Array.isArray(b.text) || !b.text.length) err(`${w}: needs a title and text`);
    for (const a of [b.art, b.artHorde].filter(Boolean)) {
      if (a[0] !== 'banner' || !banners.has(a[1])) err(`${w}: no banner art '${a[1]}' (art/banners/banners.py)`); else used.add(a[1]);
    }
    const end = new Date(b.to + 'T23:59:59'); if (Date.now() - end > 7 * 86400000) err(`${w}: ended ${b.to}; delete it from src/data/thisweek.js and its art from art/banners/banners.py`);
    if (!b.art) err(`${w}: needs art`);
    if ((b.steps || []).length > 5) err(`${w}: at most 5 steps`);
    for (const st of b.steps || []) {
      if (!st.text) err(`${w}: a step needs text`);
      if (st.check && !checks.has(st.check[0])) err(`${w}: unknown check '${st.check[0]}' (G.WEEK_CHECKS)`);
      if (st.check && st.check[0] === 'quest' && !D.QUESTS[st.check[1]]) err(`${w}: unknown quest '${st.check[1]}'`);
      if (st.go && !screens.has(st.go)) err(`${w}: unknown screen '${st.go}' (WEEK_GO in ui.js)`);
    }
  }
  // the featured raid shows its banner by itself: every raid that can be featured needs one, for both factions
  for (const k of Object.keys(D.ACTIVITIES).filter((k) => { const A = D.ACTIVITIES[k], Dg = A.dungeon && D.DUNGEONS[A.dungeon]; return Dg && Dg.raid && !A.needQuest; }))
    for (const x of ['raid_' + k, 'raid_' + k + '_h']) { if (!banners.has(x)) err(`raid ${k}: no banner '${x}' (art/banners/banners.py RAIDS)`); used.add(x); }
  if ((D.WEEK || []).some((b) => b.bonus && !['featured_dungeons'].includes(b.bonus))) err('this week: unknown bonus (known: featured_dungeons)');
  for (const x of ['weekly_board', 'weekly_board_h', 'daily_board', 'daily_board_h']) { if (!banners.has(x)) err(`the boards: no banner '${x}' (art/banners/banners.py)`); used.add(x); } /* G.weekBanners adds the boards every week (#541) */
  for (const k of Object.keys(D.EVENTS || {})) for (const x of ['ev_' + k, 'ev_' + k + '_h']) { if (!banners.has(x)) err(`festival ${k}: no banner '${x}' (art/banners/banners.py)`); used.add(x); } /* each festival's card, on now and coming */
  for (const x of ['featured_dungeons', 'featured_dungeons_h']) { if (!banners.has(x)) err(`featured dungeons: no banner '${x}' (art/banners/banners.py)`); used.add(x); } /* and Featured Dungeons, from G.FD_WEEKLY */
  for (const k of banners) if (!used.has(k)) err(`banner art '${k}' is used by no banner in src/data/thisweek.js: delete it from art/banners/banners.py`);
}
// Season's Finest (#593): every pick exists, sits in its slot, the class can use it and it drops somewhere; best and
// until never share an item for a role and slot; the season's title exists
{
  const drops = new Set();
  for (const dk in D.DUNGEONS) for (const p of D.DUNGEONS[dk].pulls) for (const m of p.mobs) { const M = D.MOBS[m]; if (!M) continue; for (const id of (M.loot || []).concat(M.finest || [])) drops.add(id); for (const [id] of M.drops || []) drops.add(id); }
  // the factions that can enter a dungeon dropping each item, by its entrance (G.placeFaction's rule; null: any faction)
  const placeFac = (pk) => { const p = D.PLACES[pk]; if (!p) return null; if (p.faction) return p.faction; const f = (D.REGIONS[p.region] || {}).faction; return (p.safe || p.city) && f && f !== 'contested' ? f : null; }, dropFac = {};
  for (const act in D.ACTIVITIES) { const A = D.ACTIVITIES[act], Dg = A.dungeon && D.DUNGEONS[A.dungeon]; if (!Dg || A.worldBoss || A.event) continue;
    const f = A.where ? placeFac(A.where) : null;
    for (const p of Dg.pulls) for (const m of p.mobs) { const M = D.MOBS[m]; if (!M) continue; for (const id of (M.loot || []).concat(M.finest || [], (M.drops || []).map((d) => d[0]))) (dropFac[id] = dropFac[id] || []).push(f); } }
  const sids = new Set(), AR = { cloth: 0, leather: 1, mail: 2 };
  // G.canUseItem's rules (game.js is not loaded here)
  const canUse = (it, C) => it.slot === 'weapon' ? C.weapons.includes(it.wtype) : it.slot === 'ranged' ? (it.wtype === 'instrument' ? !!C.instrument : !!C.ranged) : it.atype ? (AR[it.atype] || 0) <= (AR[C.armorType] || 0) : true;
  for (const s of D.FINEST_SEASONS || []) {
    const w = `finest season ${s.id}`;
    if (sids.has(s.id)) err(`${w}: id used twice`); sids.add(s.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.from) || (s.to != null && (!/^\d{4}-\d{2}-\d{2}$/.test(s.to) || s.to < s.from))) err(`${w}: from/to must be YYYY-MM-DD (to may be null), from first`);
    if (!s.name) err(`${w}: needs a name`);
    for (const r of ['tank', 'healer', 'dps']) if (!D.TITLES.some((t) => t.id === (s.titles || {})[r])) err(`${w}: no ${r} title in D.TITLES (#593)`);
    // a tier is one list per faction ({ alliance, horde }) or one shared list; each faction's picks must drop in a
    // dungeon that faction can enter (#593: Temple of Shal'zua is the Krugar's, The Sunken Archive the Accord's)
    const split = (t) => Object.keys(t || {}).some((k) => k.indexOf(':') < 0);
    const lists = (tier) => split(s[tier]) ? Object.keys(s[tier]).map((f) => [f, s[tier][f]]) : [[null, s[tier] || {}]];
    for (const tier of ['best', 'until']) for (const [fac, L] of lists(tier)) {
      if (fac && !['alliance', 'horde'].includes(fac)) { err(`${w} ${tier}: '${fac}' is not a faction`); continue; }
      const bestL = fac ? ((s.best || {})[fac] || {}) : (s.best || {});
      for (const key in L) {
      const [cls, role] = key.split(':'), C = D.CLASSES[cls];
      if (!C || !(C.roles || [C.role]).includes(role)) { err(`${w} ${tier}: '${key}' is not a class and one of its roles`); continue; }
      for (const slot in L[key]) {
        const id = L[key][slot], it = D.ITEMS[id], at = `${w} ${tier}${fac ? ' ' + fac : ''} ${key} ${slot}`;
        if (!D.GEAR_SLOTS.includes(slot)) err(`${at}: unknown slot`);
        if (!it) { err(`${at}: unknown item '${id}'`); continue; }
        if (it.slot !== slot) err(`${at}: ${id} is a ${it.slot} item`);
        if (!canUse(it, C)) err(`${at}: a ${cls} can't use ${id}`);
        if (!drops.has(id)) err(`${at}: ${id} drops nowhere`);
        else if (fac && !(dropFac[id] || []).some((f) => !f || f === fac)) err(`${at}: ${id} drops only where ${fac} can't go`);
        if (tier === 'until' && (bestL[key] || {})[slot] === id) err(`${at}: ${id} is also its Best`);
      }
      }
    }
    // full lists (#593): for each faction, every class role has a Best and a Next best piece in every slot its class uses
    // (ranged only with a bow or an instrument), so both tiers hold the same number of pieces
    for (const fac of split(s.best) ? ['alliance', 'horde'] : [null]) for (const cls in D.CLASSES) { const C = D.CLASSES[cls];
      const need = D.GEAR_SLOTS.filter((sl) => sl !== 'ranged' || C.ranged || C.instrument);
      for (const role of C.roles || [C.role]) for (const tier of ['best', 'until']) {
        const L = ((fac ? (s[tier] || {})[fac] : s[tier]) || {})[cls + ':' + role] || {}, miss = need.filter((sl) => !L[sl]);
        if (miss.length) err(`${w} ${tier}${fac ? ' ' + fac : ''} ${cls}:${role}: not full, missing ${miss.join(', ')} (#593)`); } }
  }
  // the season roll's pieces (#593): a boss's `finest` list is gear for the season roll only, so never in its own table
  // (the table's chances stay), and every item made for a season (it.finest) drops from one
  const finAt = new Set();
  for (const dk in D.DUNGEONS) for (const p of D.DUNGEONS[dk].pulls) p.mobs.forEach((m, i) => { const M = D.MOBS[m]; if (!M || !M.finest) return;
    if (!p.boss || i) err(`mob ${m}: a 'finest' list belongs on a boss pull's first mob, whose loot drops (#593)`);
    for (const id of M.finest) { const it = D.ITEMS[id]; finAt.add(id);
      if (!it) { err(`mob ${m} finest: unknown item '${id}'`); continue; }
      if (!D.GEAR_SLOTS.includes(it.slot) || !(it.q >= 3)) err(`mob ${m} finest: ${id} is not a blue or purple gear piece`);
      if ((M.loot || []).includes(id)) err(`mob ${m} finest: ${id} is in its loot table too; season pieces drop only through the season roll`);
      if (it.effect) err(`mob ${m} finest: ${id} has an effect; season pieces are stats only (#593)`); } });
  for (const id in D.ITEMS) { const it = D.ITEMS[id]; if (!it.finest) continue;
    if (!D.FINEST_SEASONS.some((s) => s.id === it.finest)) err(`item ${id}: finest season ${it.finest} does not exist`);
    if (!['best', 'until'].includes(it.tier)) err(`item ${id}: a season piece needs tier 'best' or 'until'`);
    if (!finAt.has(id)) err(`item ${id}: made for Season's Finest but no boss's 'finest' list drops it`); }
  const R = D.FINEST_ROLL || {};
  for (const k of ['dungeon', 'raid', 'retired']) if (!(R[k] >= 0 && R[k] <= 1)) err(`D.FINEST_ROLL.${k} must be a chance from 0 to 1 (#593)`);
}

if (errors.length) { errors.forEach((e) => console.error('  ERROR:', e)); console.error(`${errors.length} data error(s); build stopped.`); process.exit(1); }
console.log('data OK');
