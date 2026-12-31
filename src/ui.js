// Realm of Loner — phone UI. Vanilla DOM; the game state lives in G.S.
(function () {
  const { D, E, B, G } = window;
  const app = document.getElementById('app');
  const ui = { sheet: null, sheetFn: null, bagSel: null, chatCh: 'say', spriteEls: {}, dialog: null, lastQuestDot: false, rollEl: null };
  // Scenes waiting to play (v10.2): a queue, so a chapter and a quest scene that come due together both play, in turn.
  // ui.pendingChapter reads the next one; setting it adds one (once); setting null takes the next one off.
  const sceneQueue = [];
  Object.defineProperty(ui, 'pendingChapter', {
    get: () => sceneQueue[0] || null,
    set: (id) => { if (id == null) sceneQueue.shift(); else if (!sceneQueue.includes(id)) sceneQueue.push(id); },
  });
  // map labels (#461): each pin's two-line label (a name, then a level line) goes under the pin, slid sideways or put
  // above it so no two overlap, and kept inside the map. pins: [{ x, y, name, sub }]; returns [{ x, y }] for the name line
  // (the sub line sits `gap` below it). size is the name's font size; widths are estimated from it
  function placeLabels(pins, W, Hh, size, gap, keep) {
    const fixed = keep || [], at = []; // keep: boxes already taken (the map's own name)
    const area = (b, o) => Math.max(0, Math.min(b.r, o.r) - Math.max(b.l, o.l)) * Math.max(0, Math.min(b.b, o.b) - Math.max(b.t, o.t));
    const hit = (b, me) => fixed.reduce((n, o) => n + area(b, o), 0) + at.reduce((n, o, j) => n + (o && j !== me ? area(b, o.b) : 0), 0)
      + pins.reduce((n, p, j) => { const r = p.r || 12; return n + (j !== me && p.x > b.l - r && p.x < b.r + r && p.y > b.t - r && p.y < b.b + r ? 5000 : 0); }, 0) // never over another pin (r: its size, ring included)
      + (pins.some((p, j) => j !== me && gap2(b, p) < gap2(b, pins[me])) ? 3000 : 0); // and nearer its own pin than any other, so it reads as that pin's
    const gap2 = (b, p) => Math.max(0, b.l - p.x, p.x - b.r) ** 2 + Math.max(0, b.t - p.y, p.y - b.b) ** 2;
    const spots = (p) => {
      const w = Math.max(String(p.name).length, String(p.sub || '').length) * size * 0.5 + 6, hh = size + gap + 4;
      return [[size * 2, 0], [size * 2, -w / 3], [size * 2, w / 3], [-gap - 16, 0], [4, -w / 2 - 18], [4, w / 2 + 18], [size * 2, -w / 2], [size * 2, w / 2], [-gap - 16, -w / 3], [-gap - 16, w / 3], [size * 2 + 26, 0], [size * 2 + 26, -w / 3], [size * 2 + 26, w / 3], [size * 2 + 44, 0], [size * 2 + 44, -w / 3], [size * 2 + 44, w / 3]]
        .map(([dy, dx], k) => { const cx = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, p.x + dx)), ty = Math.max(size + 2, Math.min(Hh - gap - 4, p.y + dy)); return { k: k + (Math.abs(ty - p.y - dy) > 2 || (dy === 4 && Math.abs(cx - p.x - dx) > 2) ? 4000 : 0), cx, ty, b: { l: cx - w / 2, r: cx + w / 2, t: ty - size, b: ty - size + hh } }; }); // a spot pushed back in from an edge (a side spot sideways) lands on its own pin
    };
    const order = pins.map((p, i) => i).sort((a, b) => pins[a].y - pins[b].y || pins[a].x - pins[b].x);
    // a first pass in order, then each label moves again with all the others in place, so an early one can make room
    for (let pass = 0; pass < 4; pass++) for (const i of order) {
      let best = null;
      for (const c of spots(pins[i])) { const n = hit(c.b, i) + c.k; if (!best || n < best.n) best = Object.assign(c, { n }); if (n === c.k && !c.k) break; } // nearer spots win ties
      at[i] = best;
    }
    return at.map((c) => ({ x: Math.round(c.cx), y: Math.round(c.ty) }));
  }
  // a reaction's teaching line without its own name in front, for text that already names it (#462)
  const teachBody = (pr) => { const n = pr.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return pr.teach.replace(new RegExp('^' + n + '( \\([^)]*\\))?: '), ''); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const now = () => Date.now();

  // ------------------------------------------------------------ tiny DOM helper
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) { if (kid.nodeType) el.append(kid); else if (SYM_RE && SYM_RE.test(kid)) el.append(...symNodes(String(kid))); else el.append(document.createTextNode(kid)); }
    return el;
  }
  // drawn symbols (src/sym.js, v10.8): a character the fonts cannot draw becomes an inline SVG in the text's colour.
  // h() does it for every string it is given, richText and symHtml for HTML strings, setSym for a node updated in place.
  const SYM_RE = window.SYM ? SYM.re : null, SYM_G = window.SYM ? new RegExp(SYM.re.source, 'gu') : null, symCache = {};
  function symEl(ch) {
    if (!symCache[ch]) { const t = document.createElement('template'); t.innerHTML = SYM.svg(ch); symCache[ch] = t.content.firstChild; }
    return symCache[ch].cloneNode(true);
  }
  function symNodes(s) {
    const out = []; let last = 0;
    for (const m of s.matchAll(SYM_G)) { if (m.index > last) out.push(document.createTextNode(s.slice(last, m.index))); out.push(symEl(m[0])); last = m.index + m[0].length; }
    if (last < s.length) out.push(document.createTextNode(s.slice(last)));
    return out;
  }
  const symHtml = (s) => (SYM_G ? s.replace(SYM_G, (c) => SYM.svg(c)) : s);
  const setSym = (el, s) => { if (el.dataset.sym === s) return; el.dataset.sym = s; el.replaceChildren(...(SYM_RE && SYM_RE.test(s) ? symNodes(s) : [document.createTextNode(s)])); };

  // ------------------------------------------------------------ art
  const cache = {};
  function placeholder(kind) {
    const s = kind === 'scene' ? '0 0 400 240' : kind === 'icon' || kind === 'portrait' ? '0 0 64 64' : '0 0 128 128';
    const fill = kind === 'scene' ? '<rect width="400" height="240" fill="#2b3a1f"/><rect y="150" width="400" height="90" fill="#3d5a26"/>' : kind === 'icon' ? '<rect width="64" height="64" fill="#2a2016"/><rect x="4" y="4" width="56" height="56" fill="#4a3a22"/>' : '<ellipse cx="64" cy="120" rx="30" ry="6" fill="#000" opacity=".3"/><rect x="44" y="40" width="40" height="80" rx="18" fill="#6b5a44"/>';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${s}">${fill}</svg>`;
  }
  function art(kind, arg) {
    const k = kind + ':' + (typeof arg === 'string' ? arg : JSON.stringify(arg));
    if (cache[k]) return cache[k];
    let svg = '';
    try {
      if (kind === 'story') svg = window.ART && ART.story ? (((ART.story.keys || {}).scenes || []).includes(arg) ? ART.story.scene(arg) : ART.story.actor(arg)) : '';
      else if (kind === 'mount' && D.MOUNTS[arg] && D.MOUNTS[arg].art && window.ART_RECOLOR) svg = ART_RECOLOR(ART.mount(D.MOUNTS[arg].art), D.MOUNTS[arg].tint); // a re-tinted mount (#506)
      else if (kind === 'icon' && /^mount_/.test(arg) && D.MOUNTS[arg.slice(6)] && D.MOUNTS[arg.slice(6)].art && window.ART_RECOLOR) svg = ART_RECOLOR(ART.icon('mount_' + D.MOUNTS[arg.slice(6)].art), D.MOUNTS[arg.slice(6)].tint);
      else if (window.ART && ART[kind]) svg = ART[kind](arg);
    } catch (e) { svg = ''; }
    if (!svg) svg = placeholder(kind);
    return (cache[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  // quest marks are drawn, not typed: the display font's ? and ! are hairlines at small sizes. 'new' is a gold !
  // (quest to take), 'ready' a gold ? (hand in), 'active' a grey ? (in progress). G.npcMarker gives '!', '?', '…'.
  const MK_KIND = { '!': 'new', '?': 'ready', '…': 'active' };
  const QHOOK = 'M4.8 9.2C4.8 5 7.6 2.8 10.4 2.8c3.4 0 5.6 2.3 5.6 5.4 0 3.3-2.6 4.4-4 5.6-1.1.9-1.4 2-1.4 4.6';
  // main (v10.8): a main-story quest's mark sits on a dark-red crest with a gold rim, so the shape changes, not only the colour
  function qmarkSrc(kind, main) {
    const k = 'qmark:' + kind + (main ? ':main' : ''); if (cache[k]) return cache[k];
    const [a, m, z] = kind === 'active' ? ['#f4f4f4', '#b4b4b4', '#686868'] : ['#fff6b8', '#ffd100', '#c47e00'];
    const ink = '#1a0e00', g = 'url(#g)';
    const body = kind === 'new'
      ? `<path d="M5.5 2.5h9l-1.8 19.5h-5.4z" fill="${ink}" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"/><circle cx="10" cy="27.4" r="3.6" fill="${ink}" stroke="${ink}" stroke-width="3.6"/>` +
        `<path d="M5.5 2.5h9l-1.8 19.5h-5.4z" fill="${g}" stroke="${g}" stroke-width="1" stroke-linejoin="round"/><circle cx="10" cy="27.4" r="3.6" fill="${g}"/>` +
        '<path d="M7.7 4.6l.9 14.4" stroke="#fffbe0" stroke-width="1.3" stroke-linecap="round" opacity=".75"/>'
      : `<path d="${QHOOK}" fill="none" stroke="${ink}" stroke-width="8.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.6" cy="26.8" r="3.5" fill="${ink}" stroke="${ink}" stroke-width="3.4"/>` +
        `<path d="${QHOOK}" fill="none" stroke="${g}" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.6" cy="26.8" r="3.5" fill="${g}"/>` +
        '<path d="M6.9 8.6C7.1 6.2 8.7 4.8 10.4 4.8" fill="none" stroke="#fffbe0" stroke-width="1.3" stroke-linecap="round" opacity=".75"/>';
    const defs = `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="31"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${m}"/><stop offset="1" stop-color="${z}"/></linearGradient>`;
    const CREST = 'M3 2h24v16c0 9.5-12 17-12 17S3 27.5 3 18z';
    const svg = main
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 32 38"><defs>${defs}<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9c2222"/><stop offset="1" stop-color="#4a0b0b"/></linearGradient></defs>` +
        `<path d="${CREST}" fill="${ink}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/><path d="${CREST}" fill="url(#c)" stroke="#ffd100" stroke-width="1.8" stroke-linejoin="round"/>` +
        `<g transform="translate(7.6 3.4) scale(0.74)">${body}</g></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -2 22 36"><defs>${defs}</defs>${body}</svg>`;
    return (cache[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  const qmark = (kind, cls, main) => {
    return h('img', { src: qmarkSrc(kind, main), class: 'qm ' + kind + (main ? ' main' : '') + (cls ? ' ' + cls : ''), alt: (main ? 'Main story ' : '') + (kind === 'new' ? '!' : '?'), draggable: 'false' });
  };
  const petArt = (u) => (u.key === 'beast' || u.type === 'beast') ? mobArt(u.mob) : art('pet', u.key || u.type);
  const mobArt = (key) => art('mob', (D.MOBS[key] && D.MOBS[key].sprite) || key);
  const looks = (c) => { const s = c.bot || c; const o = { cls: c.cls, race: s.race || c.race || 'human', skin: s.skin || 0, hair: s.hair || 0, gender: s.gender || 'm' }; const g = G.gearLooks(c); if (g) o.gear = g; return o; };
  // 'Dwarf Warlock': race and class of any character (player, bot, group member)
  const raceClass = (c) => { const r = D.RACES[(c && (c.race || (c.bot && c.bot.race))) || 'human']; return `${r ? r.name : ''} ${D.CLASSES[c.cls].name}`.trim(); };
  // a bard's instrument is one button (play_lute's place on the bar) that shows and explains the instrument now played
  const barAb = (id) => (D.ABILITIES[id] && D.ABILITIES[id].instrument && G.instrumentAb ? G.instrumentAb() : id);
  const abIcon = (id) => art('icon', (D.ABILITIES[id] && D.ABILITIES[id].icon) || id);
  const potionIcon = () => { const b = G.potionNext(); return (b && b.item.icon) || 'potion_red'; }; // the potion a tap drinks (#279)
  // how many of what a tap drinks (#597): the picked potion, or on Auto health or mana potions, never the two summed
  const potionCount = () => { const b = G.potionNext(); if (!b) return 0; const pick = G.potionChoice(), k = b.item.heal ? 'heal' : 'mana';
    return G.S.player.bags.filter((x) => (pick ? x.item.id === b.item.id : x.item.slot === 'potion' && !!x.item[k] && (x.item.lvl || 1) <= G.S.player.level)).reduce((a, x) => a + x.n, 0); };
  const potionName = () => { const b = G.potionNext(); return b ? (b.item.heal ? 'Health potion' : 'Mana potion') : 'Potion'; };
  const barIcon = (id) => abIcon(barAb(id)); // on the action bar only: elsewhere each instrument shows its own
  // ---------- buffs and debuffs with time left, for any unit (or the player out of combat)
  const AURA_ALIAS = { momentum: 'rapid_fire', weakened_soul: 'pw_shield', seal: 'seal_righteousness', stoneskin: 'stoneskin_totem', rockbiter: 'rockbiter_weapon', chilled: 'frost_armor', bear: 'bear_form', fireball_burn: 'fireball', stun: 'hammer_justice', searing_totem: 'searing_totem' };
  const AURA_NAME = { momentum: 'Momentum', weakened_soul: 'Weakened Soul', chilled: 'Chilled', stun: 'Stunned', fireball_burn: 'Burning', seal: 'Seal' };
  const DEBUFF_IDS = new Set(['weakened_soul', 'hunters_mark', 'chilled', 'stun']);
  function auraInfo(a, u) {
    if (a.proc) return { id: a.id, icon: (a.lit || a.proc.lights)[0], name: a.proc.name, debuff: false }; // a reaction's light (v10.4)
    if (a.song && D.ABILITIES[a.ab]) { const ab = D.ABILITIES[a.ab]; return { id: a.id, icon: ab.icon, name: ab.name + (a.verses ? ` (${a.verses} verse${a.verses > 1 ? 's' : ''})` : ''), debuff: false }; } // a Bard's song, by its name (it read "song:dirge")
    let base = a.id.replace(/_slow$/, '');
    if (a.id === 'rockbiter' && a.sealSchool === 'fire') base = 'flametongue_weapon';
    const ab = D.ABILITIES[AURA_ALIAS[base] || base];
    const hostile = a.src != null && G.fight && G.fight.units[a.src] && u && G.fight.units[a.src].side !== u.side;
    const debuff = DEBUFF_IDS.has(a.id) || !!a.slow || (a.dot != null && (hostile || (u && u.side === 'enemy'))) || (hostile && !a.hot && !a.stats);
    return { id: a.id, icon: a.icon || AURA_ALIAS[base] || base, name: a.name || AURA_NAME[a.id] || (ab ? ab.name : a.id.replace(/_/g, ' ')), debuff };
  }
  // in a fight 'until' is fight seconds; out of combat the player's buffs use wall-clock ms
  // the order in every frame (#79, the game designer's rule), read from each aura's own properties: 0 debuffs, always (on the
  // target, the ones you put there first), soonest to expire first; 1 short or fight-relevant buffs (under 5 min left, a
  // shield, a proc light, an item effect, anything on an enemy: enrage, Omens); 2 long harmless buffs (food, an elixir or
  // flask, long class buffs: 5 min and more), which fold first into "+N"
  const LONG_BUFF = 300;
  function auraRank(a, mine) {
    if (a.debuff) return mine && a.raw && a.raw.src != null && G.pUnit && a.raw.src === G.pUnit.uid ? -1 : 0;
    const r = a.raw || {};
    if (r.proc || r.absorb || r.effect || (a.unit && a.unit.side === 'enemy') || a.left < LONG_BUFF) return 1;
    return 2;
  }
  function auraList(u, mine) {
    const C = G.fight, out = [];
    if (u && C) {
      for (const a of u.auras) { const left = a.until - C.t; if (left > 0) out.push(Object.assign(auraInfo(a, u), { left, raw: a, unit: u })); }
      if (u.stunUntil > C.t) out.push({ id: 'stun', icon: 'hammer_justice', name: 'Stunned', debuff: true, left: u.stunUntil - C.t, raw: { id: 'stun' }, unit: u });
      // Trials Omens (v10.4): every enemy shows the run's Omens, and what they did to it (a frenzy, a rally)
      if (u.side === 'enemy' && C.opts.omens && window.TRIALS) for (const k of C.opts.omens) { const O = TRIALS.OMENS[k]; if (O) out.push({ id: 'omen_' + k, icon: O.icon, name: 'Omen: ' + O.name, debuff: false, left: Infinity, raw: { id: 'omen', omen: k }, unit: u }); }
      if (u.focus && C.opts.omens) { const k = C.opts.omens.find((x) => x === 'warded' || x === 'vengeful' || x === 'sheltered'); if (k) out.push({ id: 'focus_' + k, icon: TRIALS.OMENS[k].icon, name: k === 'warded' ? 'The warden' : k === 'sheltered' ? 'Sheltered' : 'Vengeance', debuff: false, left: Infinity, raw: { id: 'focus', omen: k }, unit: u }); }
      if (u.frenzy) out.push({ id: 'frenzy', icon: 'berserker_rage', name: 'Frenzied', debuff: false, left: Infinity, raw: { id: 'frenzy' }, unit: u });
      if (u.vengeance) out.push({ id: 'vengeance', icon: 'berserker_rage', name: 'Vengeance', debuff: false, left: Infinity, raw: { id: 'vengeance' }, unit: u });
      if (u.rally) out.push({ id: 'rally', icon: 'rallying_cry', name: 'Rallied', debuff: false, left: Infinity, raw: { id: 'rally', n: u.rally }, unit: u });
    } else if (!C && G.S) {
      for (const a of (G.S.player.auras || [])) { const left = (a.until - Date.now()) / 1000; if (left > 0) out.push(Object.assign(auraInfo(a, null), { left, raw: a })); }
      // a song still in its round between fights: it plays on into the next one, verses and all (#266)
      for (const sg of (G.S.player.songs || [])) { const left = (sg.until - Date.now()) / 1000, raw = { id: 'song:' + sg.ab, song: true, ab: sg.ab, verses: sg.verses }; if (left > 0 && D.ABILITIES[sg.ab]) out.push(Object.assign(auraInfo(raw, null), { left, raw })); }
    }
    for (const a of out) a.rank = auraRank(a, mine);
    return out.sort((x, y) => (x.rank - y.rank) || (x.left - y.left));
  }
  // a debuff someone in your group can remove carries a mark in its dispel type's colour (#79): the debuff's own dispel
  // type and the abilities' own dispels lists, so it lights up as soon as the data has them
  function canDispel(type) {
    if (!type) return false;
    const P = G.S && G.S.player, who = [P].concat(G.S && G.S.group ? G.S.group.members : []).filter(Boolean);
    return who.some((m) => Object.values(D.ABILITIES).some((ab) => ab.dispels && ab.dispels.includes(type) && (!ab.cls || ab.cls === m.cls)));
  }
  const STAT_WORD = { wdmg: 'weapon damage', ap: 'attack power', sp: 'spell power', armor: 'armor', str: 'Strength', agi: 'Agility', sta: 'Stamina', int: 'Intellect', spi: 'Spirit', dodge: '% dodge', haste: '% attack and cast speed', rap: 'ranged attack power' };
  const SCHOOL = (x) => (x && x !== 'physical' ? x[0].toUpperCase() + x.slice(1) + ' ' : '');
  function auraEffects(a) {
    const r = a.raw || {}, out = [];
    if (r.id === 'stun') out.push("Can't move, attack or cast.");
    if (r.stats) for (const k in r.stats) if (r.stats[k]) out.push(`${r.stats[k] > 0 ? '+' : ''}${Math.round(r.stats[k])}${STAT_WORD[k] && STAT_WORD[k][0] === '%' ? '' : ' '}${STAT_WORD[k] || k}`);
    if (r.dot) out.push(`Takes ${Math.round(r.dot)} ${SCHOOL(r.school)}damage every ${r.every} sec.`);
    if (r.hot) out.push(`Heals ${Math.round(r.hot)} every ${r.every} sec.`);
    if (r.slow) out.push(`Attacks ${r.slow}% slower.`);
    if (r.absorb) out.push(`Absorbs ${Math.round(r.absorb)} more damage.`);
    if (r.thorns) out.push(`Deals ${r.thorns.dmg} damage to each melee attacker${r.thorns.charges ? ` (${r.thorns.charges} left)` : ''}.`);
    if (r.seal) out.push(`Each weapon hit deals ${Math.round(r.seal)} extra ${SCHOOL(r.sealSchool || 'holy')}damage.`);
    if (r.immune) out.push('Immune to all damage.');
    if (r.id === 'weakened_soul') out.push("Can't receive Word of Warding yet.");
    if (r.id === 'hunters_mark') out.push('Takes 10% more damage from the hunter and their pet.');
    if (r.bear || r.id === 'bear') out.push('Bear Form: much more armor and health, attacks use rage.');
    if (r.id === 'momentum') out.push('Built by pulling again quickly. Resting resets it.');
    if (r.proc) out.push(r.proc.teach);
    if (r.id === 'omen' && window.TRIALS) out.push(TRIALS.OMENS[r.omen].rule); // the rule, never how to beat it: players work that out
    if (r.id === 'focus') out.push(r.omen === 'warded' ? 'While it lives, the rest of its pull take half damage (Omen: Warded).' : r.omen === 'sheltered' ? 'Cannot be hurt while any other enemy in its pull lives (Omen: Sheltered).' : `When it dies, the rest of its pull deal ${TRIALS.OMENS.vengeful.dmg}× damage (Omen: Vengeful).`);
    if (r.id === 'vengeance') out.push(`Deals ${TRIALS.OMENS.vengeful.dmg}× damage: the one it was sworn to fell (Omen: Vengeful).`);
    if (r.id === 'frenzy') out.push('Deals 50% more damage now that it is under 30% health (Omen: Frenzied).');
    if (r.id === 'rally') out.push(`Hits ${10 * r.n}% harder: ${r.n} of its allies fell (Omen: Rallying).`);
    if (!out.length) { const ab = D.ABILITIES[a.icon]; if (ab && ab.desc) out.push(ab.desc.replace(/\{[a-z]+\}/g, '').replace(/\s+([.,])/g, '$1')); }
    return out;
  }
  function showAura(a, box) {
    const cur = (box && box._list && box._list.find((x) => x.id === a.id)) || a;
    const src = cur.raw && cur.raw.src != null && G.fight && G.fight.units[cur.raw.src];
    const rid = cur.raw && cur.raw.id, left = rid === 'omen' ? 'For the whole Trial.' : rid === 'frenzy' || rid === 'rally' || rid === 'focus' || rid === 'vengeance' ? 'For the rest of the fight.' : cur.left > 86400 ? 'Lasts until you cancel it.' : `${fmtLeft(cur.left)}${cur.left >= 60 ? '' : ' sec'} left.`;
    showDialog(h('div', { class: 'tooltip' },
      h('div', { class: 'nm', style: { color: a.debuff ? '#ff6a5a' : '#5fd46a' } }, img(abIcon(a.icon)), ' ', a.name, h('small', { class: 'dim' }, a.debuff ? '  debuff' : '  buff')),
      ...auraEffects(cur).map((t) => h('div', { style: { color: '#ffd100' } }, t)),
      cur.raw && cur.raw.effect ? h('div', { class: 'eff' }, `${cur.raw.desc || ''}${cur.raw.item ? ` From your ${cur.raw.item}.` : ''}`) : null, // an item effect's aura (v10.10)
      h('div', { class: 'dim' }, left + (src ? ` From ${src.kind === 'player' ? 'you' : src.name}.` : ''))), true);
  }
  const fmtLeft = (s) => (s > 86400 ? '' : s >= 3600 ? Math.floor(s / 3600) + 'h' : s >= 60 ? Math.floor(s / 60) + 'm' : Math.ceil(s) + '');
  // (re)build a strip only when the set of auras changes; otherwise just tick the timers
  // one fixed line of buffs (v10.9): the row never wraps, so the frames never grow and push the screen down; what does not
  // fit folds into a "+N" chip that lists them all
  // list comes in the frame order (auraList), so what folds is the long harmless buffs first; "+N" counts every aura it
  // hides, turns red if a debuff had to fold, and opens the full list (#79)
  function paintAuras(box, list, max) {
    if (!box) return;
    // runs every frame: an empty row that is still empty does nothing, and sizes are read once, not per frame (a size read
    // after a DOM write forces a layout; this was 10% of the CPU standing idle in town)
    if (!list.length && !box.firstChild) { box._list = list; box._all = list; if (box.dataset.k) box.dataset.k = ''; return; }
    // a chip's width where it sits (14 px in the header, 13 in party rows, 20 elsewhere): an empty row measures a probe chip
    let cw = box._cw;
    if (!cw) { cw = box.firstElementChild && box.firstElementChild.offsetWidth; if (!cw) { const p = h('span', { class: 'au' }, h('img')); box.append(p); cw = p.offsetWidth; p.remove(); } if (cw) box._cw = cw; else cw = 20; }
    const now = performance.now(); if (box._w == null || now - box._wt > 1000) { box._w = box.clientWidth; box._wt = now; } /* rows are rebuilt by renderAll, so no observer that would outlive them */
    const bw = box._w;
    const all = list, fit = Math.min(max || 10, bw ? Math.max(1, Math.floor((bw + 3) / (cw + 3))) : all.length);
    const more = all.length > fit ? all.length - (fit - 1) : 0;
    list = more ? all.slice(0, fit - 1) : all;
    const lostDebuff = more > 0 && all.slice(fit - 1).some((a) => a.debuff);
    const key = list.map((a) => a.id).join(',') + (more ? '+' + more + (lostDebuff ? '!' : '') : '');
    if (box.dataset.k !== key) {
      box.dataset.k = key; box.innerHTML = '';
      for (const a of list) {
        const dt = a.debuff && a.raw && a.raw.dispel && canDispel(a.raw.dispel) ? a.raw.dispel : null;
        const chip = h('span', { class: 'au ' + (a.debuff ? 'de' : 'bu') + (dt ? ' dm dm-' + dt : ''), onclick: (e) => { e.stopPropagation(); showAura(a, box); } }, img(abIcon(a.icon)), h('b', { class: 'tnum' }));
        box.append(chip);
      }
      if (more) box.append(h('span', { class: 'au more' + (lostDebuff ? ' lost' : ''), 'aria-label': `${more} more${lostDebuff ? ', a debuff among them' : ''}: tap for the full list`, onclick: (e) => { e.stopPropagation(); auraListDialog(box); } }, h('i', null, '+' + more), h('b', null, '')));
    }
    box._list = list; box._all = all;
    list.forEach((a, i) => { const c = box.children[i]; if (!c) return; const t = fmtLeft(a.left); if (c.lastChild.textContent !== t) c.lastChild.textContent = t; if (c.classList.contains('soon') !== a.left < 3) c.classList.toggle('soon', a.left < 3); });
  }
  const auraFrom = (a) => { const src = a.raw && a.raw.src != null && G.fight && G.fight.units[a.raw.src]; return src ? `from ${src.kind === 'player' ? 'you' : src.name}` : ''; };
  function auraListDialog(box) {
    const all = box._all || [];
    // the full list (#79): a close at the top too (the list can be taller than the screen), every line wraps, debuffs boxed in red
    showDialog([h('div', { class: 'dlg-h' }, h('h3', null, 'Buffs and debuffs'), h('button', { class: 'x', 'aria-label': 'Close', onclick: closeDialog }, '×')), h('div', { class: 'list aura-list' }, ...all.map((a) => h('button', { class: 'row', onclick: () => { closeDialog(); showAura(a, box); } },
      h('div', { class: 'ic' + (a.debuff ? ' de' : '') }, img(abIcon(a.icon))), h('div', { class: 't' }, h('b', { style: { color: a.debuff ? '#ff6a5a' : '#5fd46a' } }, a.name),
        h('small', null, [(a.debuff ? 'Debuff' : 'Buff'), auraEffects(a).join(' '), auraFrom(a), a.left > 86400 || !isFinite(a.left) ? '' : `${fmtLeft(a.left)}${a.left >= 60 ? '' : ' sec'} left`].filter(Boolean).join(' · ')))))),
      h('button', { class: 'btn wide', style: { marginTop: '8px' }, onclick: closeDialog }, 'Close')], true);
  }
  const img = (src, cls) => h('img', { src, class: cls, alt: '', draggable: 'false' });
  // a class's crest (art_classes.js) pinned to the corner of a picture of that character, like a seal on a letter
  const sealed = (pic, cls) => (D.CLASSES[cls] ? h('span', { class: 'seal-at' }, pic, img(art('icon', 'class_' + cls), 'seal')) : pic);

  // ------------------------------------------------------------ formatting
  // money as coins, like the original: "12 (gold) 4 (silver) 30 (copper)"; the words stay for screen readers.
  // compact (the player frame): only the two largest coins, so it fits beside the name
  // the group finder's other rows while you're queued (#169): the queue is the reason, not a queue for each of them (#427)
  const queuedChip = () => h('button', { class: 'chip why gf-busy', disabled: true }, 'In another queue');
  // the header's purse: gold alone once you have any (a tap says the rest), else the two largest coins
  function purseHtml(c) { const g = G.money(c).g; return g ? `<span class="money tnum"><span class="g">${g.toLocaleString()}g<i class="coin g"></i></span></span>` : moneyHtml(c, true); }
  function moneyWords(c) { const m = G.money(c), w = [[m.g, 'gold'], [m.s, 'silver'], [m.c, 'copper']].filter(([v]) => v).map(([v, k]) => `${v.toLocaleString()} ${k}`); return w.length ? w.join(' ') : '0 copper'; }
  function moneyHtml(c, compact, noZero) {
    const m = G.money(c);
    let parts = [];
    if (m.g) parts.push(['g', m.g]);
    if (m.s || m.g) parts.push(['s', m.s]);
    parts.push(['c', m.c]);
    if (noZero || c > 0) parts = parts.filter(([, v]) => v); // no "0c" after other coins (#463)
    if (compact) parts = parts.slice(0, 2);
    const word = { g: 'gold', s: 'silver', c: 'copper' };
    return `<span class="money tnum" aria-label="${parts.map(([k, v]) => v + ' ' + word[k]).join(' ')}">${parts.map(([k, v]) => `<span class="${k}">${v}${k}<i class="coin ${k}"></i></span>`).join(' ')}</span>`; /* #598: the letter too (25s, 25c), as in the log, so silver and copper differ by more than the coin's colour */
  }
  // folding sections: the header is a button with a one-line summary; open or closed is remembered on this device
  function foldOpen(key, def) { try { const m = JSON.parse(localStorage.getItem('azsolo.folds') || '{}'); return key in m ? !!m[key] : def; } catch (e) { return def; } }
  function setFold(key, open) { try { const m = JSON.parse(localStorage.getItem('azsolo.folds') || '{}'); m[key] = open; localStorage.setItem('azsolo.folds', JSON.stringify(m)); } catch (e) { } }
  function foldSec(key, title, summary, kids, def) {
    let open = foldOpen(key, !!def);
    const body = h('div', { class: 'fold-body' }, kids);
    const arr = h('span', { class: 'fold-arr' });
    const head = h('button', { class: 'sec-h fold', onclick: () => { open = !open; setFold(key, open); paint(); if (open && body.scrollIntoView) requestAnimationFrame(() => body.scrollIntoView({ block: 'nearest' })); } }, h('span', null, title), h('small', null, summary || ''), arr);
    const paint = () => { body.hidden = !open; setSym(arr, open ? '▾' : '▸'); head.setAttribute('aria-expanded', String(open)); };
    paint();
    return [head, body];
  }
  function conColor(lvl) {
    const d = lvl - G.S.player.level;
    if (d >= 5) return '#ff2020';
    if (d >= 3) return '#ff8040';
    if (d >= -2) return '#ffff00';
    if (d >= -5 + (G.S.player.level < 6 ? 1 : 0)) return '#40c040';
    return '#9d9d9d';
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm ' + (s % 60 ? (s % 60) + 's' : '');
    const hh = Math.floor(m / 60);
    if (hh < 48) return hh + 'h ' + (m % 60) + 'm';
    return Math.floor(hh / 24) + ' days';
  }
  const richText = (t) => symHtml(esc(t).replace(/\[\[(\d)\|([^\]]+)\]\]/g, '<span class="q$1">[$2]</span>'));

  // toasts stack (#102): a new one goes under those still showing, in one column at the same spot, so two at once never
  // sit on top of each other; the same text already showing is shown afresh instead of twice; at most TOAST_MAX at once
  const TOAST_MAX = 3;
  function toast(text, info) {
    const secs = Math.min(4.5, 1.8 + Math.max(0, String(text).length - 50) * 0.04); // a long toast stays long enough to read (#41)
    let box = app.querySelector(':scope > .toasts'); if (!box) { box = h('div', { class: 'toasts' }); app.append(box); }
    const drop = (el) => { clearTimeout(el._t); el.remove(); };
    for (const old of [...box.children]) if (old.textContent === String(text)) drop(old);
    while (box.children.length >= TOAST_MAX) drop(box.firstElementChild);
    const t = h('div', { class: 'toast' + (info ? ' info' : ''), style: { animationDuration: secs + 's' } }, text);
    box.append(t); t._t = setTimeout(() => t.remove(), secs * 1000 + 100);
  }

  // ============================================================ layout
  let els = {};
  function buildLayout() {
    app.innerHTML = '';
    els.frames = h('div', { class: 'frames' });
    els.scene = h('div', { class: 'scene' });
    // the strip: tap a request line to act on it; the Chat button (or any other line) opens the full chat
    els.chatLines = h('div', { class: 'chat-lines' });
    els.chatOpen = h('button', { class: 'chat-open', 'aria-label': 'Open chat', onclick: (e) => { e.stopPropagation(); openSocial('chat'); } });
    els.chat = h('div', { class: 'chat', onclick: (e) => { const ln = e.target.closest('.ln.tap'); const m = ln && G.S.chat.find((x) => String(x.id) === ln.dataset.mid); if (m) { e.stopPropagation(); msgDialog(m); } else openSocial('chat'); } }, els.chatLines, els.chatOpen);
    // the strip is one line, the newest message (#65: 34 px); a tap anywhere opens the full chat, a request line acts
    els.chat.classList.add('folded');
    els.panel = h('div', { class: 'panel' });
    els.bar = h('div', { class: 'actionbar' });
    els.bottom = h('div', { class: 'bottom-wrap' }, els.bar);
    els.nav = h('nav', { class: 'nav' });
    app.append(els.frames, els.scene, els.chat, els.panel, els.bottom, els.nav);
    renderNav();
    // sheets end above the bottom tabs (#67), so Bags -> Hero is one tap: the tabs' height, kept as they resize
    const navH = () => app.style.setProperty('--nav-h', els.nav.offsetHeight + 'px');
    requestAnimationFrame(navH); if (!ui.navRO && window.ResizeObserver) { ui.navRO = new ResizeObserver(navH); } if (ui.navRO) { ui.navRO.disconnect(); ui.navRO.observe(els.nav); }
  }

  // Full-screen run modes (#67, the game designer and QA's final call): in a dungeon or raid run, a Trial, a battleground or
  // the Bloodsand Brawl the bottom tabs hide for the whole run (they change only on entering or leaving it, never in a
  // fight); a menu button in the scene's corner opens Bags, Hero, Quests and Social, with a dot when one of them has one.
  // Open-world fights keep the tabs.
  const runMode = () => !!(G.S && (G.S.run || G.S.bg || G.S.brawl));
  function applyRunMode() {
    const rm = runMode();
    // the fight view (v10.21): in a fight the world takes the panel's space; runfight: in a dungeon or raid, where the
    // party boxes under the world name everyone; raidfight: too many fighters for a health bar each in the world too
    const rn = !!(G.S && G.S.run), fv = !!(G.S && G.fight) || rn, rf = rn; /* a run keeps one layout, in a fight and between pulls */
    app.classList.toggle('runfight', rf); app.classList.toggle('raidfight', rf && !!G.fight && G.fight.allies.length > 7);
    if (app.classList.contains('fightview') !== fv) { app.classList.toggle('fightview', fv); if (els.scene) els.scene._sz = null; sheetTop(); }
    // the exploring view: out of a fight and a run the world grows and the bar folds to its first row (a fight opens it)
    const ex = !!(G.S && !G.fight && !G.S.run && !G.S.bg && !G.S.brawl);
    if (app.classList.contains('explore') !== ex) { app.classList.toggle('explore', ex); ui.barOpen = false; if (els.scene) els.scene._sz = null; if (els.bar) els.bar._k = null; }
    // a tip card sits over the top of the panel while exploring, never over the world
    if (ex && els.panel) requestAnimationFrame(() => app.style.setProperty('--ptop', els.panel.offsetTop + 'px'));
    if (app.classList.contains('runmode') !== rm) {
      app.classList.toggle('runmode', rm); sheetTop();
      if (rm) { let told = true; try { told = localStorage.getItem('azsolo.tabsHidTold') === '1'; localStorage.setItem('azsolo.tabsHidTold', '1'); } catch (e) { } if (!told) toast('Bags, Hero, Quests and Social are in the menu, top left, during runs.', true); }
    }
    const m = els.scene && els.scene.querySelector('.run-menu'); if (m) m.hidden = !rm;
  }
  function runMenuBtn() { return h('button', { class: 'run-menu', 'aria-label': 'Menu: Bags, Hero, Quests and Social', hidden: !runMode(), onclick: (e) => { e.stopPropagation(); openRunMenu(); } }, h('i'), h('i'), h('i')); }
  function openRunMenu() {
    const go = (fn) => () => { closeDialog(); fn(); };
    const dot = (k) => !!(els.nav.querySelector(`[data-nav="${k}"]`) || { classList: { contains: () => false } }).classList.contains('dot');
    const item = (k, label, icon, fn) => h('button', { class: 'row nav' + (dot(k) ? ' dotted' : ''), onclick: go(fn) }, h('div', { class: 't' }, h('b', null, label)), h('div', { class: 'r' }, k === 'bags' ? bagBadgeEl(true) : null, dot(k) ? h('span', { class: 'tab-dot' }) : null, h('span', { class: 'nav-arr' }, '›')));
    showDialog([h('h3', null, 'Menu'), h('div', { class: 'list' }, item('bags', 'Bags', 'coin', openBags), item('hero', 'Hero', 'sword', () => openHero()), item('quests', 'Quests', 'chest_box', openQuests), item('social', 'Social', 'bread', () => openSocial('group')))], true);
  }
  // Game events (change, runUpdate, a fight starting or ending…) ask for renderSoon: one draw on the next animation frame
  // however many events came first (a pull's end fires several, and each draw costs ~10 ms on a phone). A tap still
  // calls renderAll and draws at once, which also drops a draw already queued. A hidden tab draws nothing until it shows.
  let renderQueued = 0;
  function renderSoon() { if (!renderQueued) renderQueued = requestAnimationFrame(() => { renderQueued = 0; renderAll(); }); }
  function renderAll() {
    if (renderQueued) { cancelAnimationFrame(renderQueued); renderQueued = 0; }
    if (!G.S) return;
    applyRunMode();
    renderFrames(); mailDot(); renderScene(); renderPanel(); renderBar(); renderChat(); renderNavDots(); renderRolls();
    if (ui.sheet && ui.sheetFn) ui.sheetFn();
    evLantern(); // the festival lantern (v10.13)
  }

  // ============================================================ unit frames
  function barEl(cls, extra) { return h('div', { class: 'bar ' + cls }, extra || null, h('i'), h('b', { class: 'tnum' })); }
  function renderFrames() {
    const P = G.S.player;
    const f = els.frames; f.innerHTML = '';
    const pf = h('div', { class: 'uf' },
      h('div', { class: 'portrait tap', role: 'button', 'aria-label': 'Open Hero', onclick: () => openHero() }, h('div', { class: 'pclip' }, img(art('portrait', looks(P)))), h('span', { class: 'lvl tnum', id: 'pf-lvl' }, P.level)),
      h('div', { class: 'uf-body' },
        // your name alone (the title is on the Hero sheet, and a tap says it); gold and mail keep the right edge whatever the name's length
        h('div', { class: 'uf-namerow' }, h('div', { class: 'uf-name cls-' + P.cls, role: 'button', onclick: (e) => { e.stopPropagation(); toast(G.displayName(), true); } }, P.name),
          (els.pMoney = h('button', { class: 'pmoney', onclick: (e) => { e.stopPropagation(); toast(moneyWords(G.S.player.money), true); } })),
          (els.pMail = h('button', { class: 'pmail', 'aria-label': 'Mail', onclick: (e) => { e.stopPropagation(); openMail(); }, html: MAIL_SVG }))), /* the inbox (#258) */
        (els.pHp = barEl('hp')), (els.pRes = barEl(D.CLASSES[P.cls].resource))));
    // experience: a line along the header's foot, gone at the level cap; a tap opens the details
    els.pXp = P.level >= D.LEVEL_CAP ? null : h('button', { class: 'bar xp xpmain', 'aria-label': 'Experience', onclick: xpDetail }, h('i', { class: 'rest' }), h('i', { class: 'fill' }), h('b', { class: 'tnum' }));
    // buffs and debuffs hang under the place line, over the world: yours left, your target's right, so no name or chip
    // can squeeze them out. A tap on any opens the full list (#272).
    const strip = (cls) => { const b = h('div', { class: 'buffs ' + cls, role: 'button', 'aria-label': 'Buffs and debuffs' }); b.addEventListener('click', (e) => { if ((b._all || []).length) { e.stopPropagation(); auraListDialog(b); } }, true); return b; };
    const hud = h('div', { class: 'hud-au' }, (els.pBuffs = strip('mine')), (els.tBuffs = strip('theirs')));
    els.tf = h('div', { class: 'uf target' });
    f.append(pf, els.tf, hud); if (els.pXp) f.append(els.pXp);
    const v = G.vitals(); setBar(els.pHp, v.hp, v.maxHp); setBar(els.pRes, v.res, v.maxRes, v.resType === 'mana' ? null : `${Math.round(v.res)}`); /* filled as they are built: a new bar would grow from empty on every redraw */
    renderTarget();
  }
  // the target frame's distance (v10.9): green when your main attacks reach, amber when only some of your abilities do
  // (Charge, a shot), red when nothing does. Your own frame shows nothing.
  function paintDist(el, me, t) {
    const show = !!(t && me && t !== me && t.pos && me.pos && !t.dead);
    el.hidden = !show; if (!show) return;
    const d = E.dist(me, t);
    let main, most;
    if (t.side === me.side) { main = most = E.DIST.ally; }
    else {
      main = E.reachOf(me) + (E.reachOf(me) > E.DIST.melee ? 2 : 1); most = main;
      for (const id of barSlots()) { const A = D.ABILITIES[id]; if (A && (A.target === 'enemy' || A.target === 'aoe')) { const r = E.rangeOf(A); if (r != null) most = Math.max(most, r); } }
    }
    const txt = Math.round(d) + ' m', c = d <= main + 0.01 ? 'near' : d <= most + 0.01 ? 'mid' : 'far';
    if (el.textContent !== txt) el.textContent = txt;
    if (el.dataset.c !== c) { el.dataset.c = c; el.className = 'dst tnum ' + c; }
  }
  function renderTarget() {
    const tf = els.tf; if (!tf) return;
    tf.innerHTML = ''; tf.className = 'uf target';
    const C = G.fight;
    let u = null;
    if (C && G.pUnit) {
      u = C.units[G.frameTarget()]; // a healer's picked ally, else the enemy (#155)
    }
    // no target: your frame spans the header (#65)
    els.frames.classList.toggle('solo', !u);
    if (els.tBuffs) { els.tBuffs.innerHTML = ''; els.tBuffs.dataset.k = ''; els.tBuffs._all = null; }
    if (!u) return;
    els.tUid = u.uid;
    const isMob = u.kind === 'mob';
    if (u.side === 'enemy') tf.classList.add('foe'); /* red health: theirs, never yours */
    const port = h('div', { class: 'portrait' + (isMob ? ' mob' : '') + (u.elite ? ' elite' : '') },
      h('div', { class: 'pclip' }, img(isMob ? mobArt(u.key) : u.kind === 'pet' ? petArt(u) : art('portrait', looks(u.char || u)))),
      h('span', { class: 'lvl tnum', style: { color: isMob ? conColor(u.level) : '#fff' } }, u.boss ? '??' : u.level),
      (els.tDist = h('span', { class: 'dst tnum', hidden: true })));
    tf.append(h('div', { class: 'uf-body' },
      h('div', { class: 'uf-name', style: { textAlign: 'right', color: isMob ? '#ff5b4b' : u.kind === 'pet' ? '#9fd6ff' : 'var(--c-' + u.cls + ')' } }, u.name, !isMob && u.kind !== 'pet' && u.char ? h('small', { class: 'rc' }, raceClass(u.char)) : null),
      h('div', { class: 'fxline' }, ...botFxLine(u)),
      (els.tHp = barEl('hp')),
      isMob ? (els.tTele = teleBar('small')) : (els.tTele = null),
      (els.tCp = h('div', { class: 'cps' }))), port);
    setBar(els.tHp, u.hp, u.maxHp, Math.round((u.hp / u.maxHp) * 100) + '%');
  }

  // a group member's effect item (#56): tap their frame and the target shows it, and tapping that opens the item
  function botFxLine(u) {
    if (!u || u.kind === 'mob' || !u.char || !u.char.bot) return [];
    return Object.values(u.char.equip || {}).filter((it) => G.effectOf(it)).map((it) => h('button', { class: 'eff botfx', style: { padding: 0, background: 'none', border: 0, font: '700 11px var(--body)' }, onclick: (e) => { e.stopPropagation(); showDialog(itemTip(it, null, u.char), true); } }, `◆ ${G.effectOf(it).name}`)); // inline in the one-line header (#65); the item opens on tap
  }
  // ============================================================ scene
  const POS_ALLY = [{ l: 28, b: 4, w: 25 }, { l: 12, b: 13, w: 19 }, { l: 1, b: 29, w: 17 }, { l: 22, b: 33, w: 15 }, { l: 10, b: 43, w: 13 }]; // slot 0 (the tank) stands nearest the enemies (#567)
  // raids (10 players plus pets): a denser formation, front line first, the first tank nearest the enemies (#567)
  const POS_SOLO = { l: 3, b: 4, w: 25 }; // alone you keep the spot you stand on out of a fight (#567)
  const POS_RAID = [{ l: 30, b: 4, w: 18 }, { l: 17, b: 10, w: 17 }, { l: 2, b: 3, w: 16 }, { l: 0, b: 22, w: 15 }, { l: 13, b: 25, w: 14 }, { l: 26, b: 20, w: 14 }, { l: 37, b: 27, w: 12 }, { l: 4, b: 38, w: 12 }, { l: 16, b: 40, w: 11 }, { l: 27, b: 37, w: 11 }, { l: 37, b: 44, w: 10 }, { l: 8, b: 50, w: 10 }, { l: 20, b: 52, w: 9 }, { l: 31, b: 52, w: 9 }];
  const POS_NODE = [{ l: 31, b: 3, w: 11 }, { l: 49, b: 1, w: 10 }, { l: 40, b: 12, w: 9 }, { l: 58, b: 10, w: 9 }]; // gathering nodes: a place holds 2 ore and 2 herb (G.NODES_PER_KIND); a third had no spot and broke the scene
  const POS_EN = [{ r: 3, b: 4, w: 30 }, { r: 26, b: 15, w: 23 }, { r: 6, b: 28, w: 20 }, { r: 28, b: 34, w: 17 }, { r: 15, b: 44, w: 14 }];
  // between pulls the group stands in the fight's formation: tank, melee, then casters and healers; a little further in
  function runSpots() {
    const P = G.S.player, back = (cls, role) => role === 'healer' || ['mage', 'warlock', 'priest', 'hunter'].includes(cls), rank = (cls, role) => role === 'tank' ? 0 : back(cls, role) ? 2 : 1;
    const all = [[P, rank(P.cls, G.role())]].concat(G.S.group.members.filter((m) => !m.gone).map((m) => [m, rank(m.cls, m.role)]));
    const slots = all.length > 7 ? POS_RAID : POS_ALLY;
    return new Map(all.map((x, i) => [x, i]).sort((a, b) => a[0][1] - b[0][1] || a[1] - b[1]).map(([x], i) => { const s = slots[Math.min(i, slots.length - 1)]; return [x[0], Object.assign({}, s, { l: s.l + 14 })]; }));
  }
  function sceneKey() {
    const S = G.S;
    if (S.run) return S.run.pulls[Math.min(S.run.idx, S.run.pulls.length - 1)].scene;
    if (S.bg) return D.BG[S.bg.key].scene;
    const P = S.player;
    if (P.travel) return D.PLACES[P.travel.to].scene;
    return D.PLACES[P.place].scene;
  }
  // ---------- NPCs in the scene (v9.4): drawn with the hero rig, dressed by town and title; legends use their own art
  const hashStr = (t) => { let x = 2166136261; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
  const REGION_RACES = { elwynn: ['human'], westfall: ['human'], redridge: ['human'], duskwood: ['human'], dunmorogh: ['dwarf', 'gnome'], wetlands: ['dwarf', 'human'], teldrassil: ['nightelf'], ashenvale: null, durotar: ['orc', 'troll'], barrens: ['orc', 'tauren'], mulgore: ['tauren'], tirisfal: ['undead'], hillsbrad: ['undead', 'orc'], stonetalon: ['tauren', 'orc'], feralas: null, plaguelands: null, tidewatch: ['human'], skullreef: ['troll', 'undead'] };
  const GOBLIN_TOWNS = new Set(['gadgetzan', 'everlook', 'marshals_refuge', 'nesingwary_camp']);
  function npcLooks(npc, place) {
    const N = D.NPCS[npc], x = hashStr(npc), t = (N.title || '') + ' ' + N.name;
    const fac = place.faction || (D.REGIONS[place.region] || {}).faction;
    let races = /Kessari|Witch Doctor|Hexx|Shadow Hunter/i.test(t) ? ['troll'] : /Reclaimed|Gravestalker|Executor|Apothecary|Royal Apothecary/i.test(t) ? ['undead'] : /Grove|Warden|Keeper of Lore|Moon|Starfeather/i.test(t) ? ['nightelf'] : /Ossa|Ruga|Hornwind Mesa/i.test(t) ? ['tauren'] : GOBLIN_TOWNS.has(P0(place)) ? ['gnome'] : REGION_RACES[place.region];
    if (!races) races = fac === 'horde' ? ['orc', 'troll', 'tauren', 'undead'] : ['human', 'dwarf', 'nightelf', 'gnome'];
    const cls = /Weapon|Smith|Armorer|Guard|Grunt|Marshal|Commander|Captain|Sergeant|Watch|Soldier|Warrior/i.test(t) ? 'warrior' : /Paladin|Lantern|Knight/i.test(t) ? 'paladin' : /Druid|Grove|Herbal/i.test(t) ? 'druid' : /Witch|Shaman|Earthen/i.test(t) ? 'shaman' : /Apothecary|Alchemist|Warlock|Demon/i.test(t) ? 'warlock' : /Priest|Healer|Innkeeper|Cleric/i.test(t) ? 'priest' : /Hunter|Stable|Scout|Tracker|Ranger/i.test(t) ? 'hunter' : /Mage|Arcan|Trainer|Lore|Scholar|Surveyor|Engineer/i.test(t) ? 'mage' : ['rogue', 'warrior', 'priest', 'mage'][x % 4];
    const first = N.name.replace(/^(Innkeeper|Quartermaster|Marshal|Commander|Captain|Sergeant|Scout|Artisan|Stablemaster|Admiral|Scholar|Gravestalker|Hexxer|Witch Doctor|Shadow Hunter|Trader|Armorer|High Executor|Apothecary|Alchemist|Chief Engineer|Senior Surveyor|Lantern Officer|Lord|Lady|Baron)\s+/i, '').split(/\s+/)[0];
    const gender = /(a|ie|elle|ine|ette|ssa|ra|na|lyn|ith|beth)$/i.test(first) && !/^(Grunna|Ogunaro|Grask|Aru)$/i.test(first) ? 'f' : 'm';
    return { cls, race: races[(x >> 3) % races.length], skin: (x >> 7) % 4, hair: (x >> 11) % 5, gender };
  }
  const P0 = (place) => Object.keys(D.PLACES).find((k) => D.PLACES[k] === place);
  const npcOn = (n) => !D.NPCS[n] || (!D.NPCS[n].event || G.eventLive(D.NPCS[n].event)) && (!D.NPCS[n].prepatch || D.PREPATCH.live) && (!D.NPCS[n].prepatchGate || G.prepatchOpen()); // festival people only while it is on; the pre-patch's until v11
  function npcSprites(sc, place) {
    if (!place || !(place.npcs || []).length) return;
    const marks = new Map(), mkOf = (n) => { if (!marks.has(n)) marks.set(n, G.npcMarker(n)); return marks.get(n); }; /* once per NPC, not per comparison in the sort */
    const rank = (n) => { const mk = mkOf(n); if (D.NPCS[n].legend || n === 'hooded_stranger') return -1; return mk === '?' ? 0 : mk === '!' ? 1 : /^(mentor|banker|auctioneer|crafts|stable)_/.test(n) ? 3 : 2; };
    const list = place.npcs.filter((n) => D.NPCS[n] && npcOn(n)).slice().sort((a, b) => rank(a) - rank(b)).slice(0, place.safe ? 3 : 1);
    const slots = place.safe ? [{ r: 4, b: 6, w: 19 }, { r: 23, b: 13, w: 16 }, { r: 11, b: 27, w: 13 }] : [{ l: 46, b: 26, w: 14 }];
    // the tag over a townsperson: a long name shows its last word ("Shadow Hunter Zul'kesh" is Zul'kesh), and a quoted
    // nickname shows the name before it (Pell "Twice Over" is Pell, not Over")
    const sceneName = (nm) => { if (/ "/.test(nm)) return nm.split(' "')[0]; const w = nm.split(' '); return w.length > 2 ? w[w.length - 1] : nm; };
    list.forEach((n, i) => {
      const N = D.NPCS[n], mk = mkOf(n);
      const src = n === 'hooded_stranger' && window.ART && ART.legend ? art('legend', 'lyveus_hooded') : (N.legend || N.art) && window.ART && ART.legend ? art('legend', N.legend || N.art) : art('hero', npcLooks(n, place));
      const tag = h('div', { class: 'np', style: { fontSize: '10px' } }, mk ? qmark(MK_KIND[mk], mk === '…' ? '' : 'qmk', G.npcMarkMain(n)) : null, h('span', { style: { color: '#ffd100' } }, sceneName(N.name)));
      // someone waiting for a quest you finished gets a gold outline and a glow at their feet
      const el = spriteEl(src, slots[i], 'idle flip npc tappable' + (mk === '?' ? ' turnin' : ''), tag);
      el.addEventListener('click', () => openNpc(n));
      sc.append(el);
    });
  }
  // ---------- distance on screen (v10.9): a sprite stands moved by how far its fighter is from where the fight began: x
  // across, y into the scene (higher up and a little smaller), z up with a shadow left on the ground. Fighters in
  // contact keep today's formation. If they spread wider than the scene shows, the scale eases out so nobody walks off.
  const M_MAX = 0.025; // at most 2.5% of the scene's width a metre (40 m across)
  // a camera for the scene. First the two sides close in on screen until their formations nearly touch (a lone fighter
  // against one foe stands near the middle, so a gap has room to open; a full group already fills the scene and stays as
  // it is). Fighters on opposite sides never cross: a charge that lands closer than where the fight began still shows
  // them face to face. Then the largest scale (up to M_MAX) at which everyone fits, and a shift that centres them. The
  // camera eases toward that (a hop or a dash is the fighter moving, not the whole scene jumping).
  const CONTACT = 0.03; // the gap left between the sides in contact, a share of the scene's width
  // a sprite's layout box (absolute, left/right % and a CSS width; it moves only by translate) changes only with the
  // scene's size, so it is measured once per sprite and size: reading it every frame forced a layout every frame
  const sceneSize = () => { const sc = els.scene, t = performance.now(); if (!sc) return [360, 220]; if (!sc._sz || t - sc._szt > 1000) { sc._sz = [sc.clientWidth || 360, sc.clientHeight || 220]; sc._szt = t; } return sc._sz; };
  const spriteBox = (el, W) => { const k = els.scene._sz ? els.scene._sz.join('x') : W; if (el._bw !== k) { el._bl = el.offsetLeft; el._bwd = el.offsetWidth; el._bw = k; } /* width and height: a sprite's width follows the scene's height (cqh) */ return el; };
  function sceneScale(C) {
    const [W, H0] = sceneSize(), pad = 4, gap = CONTACT * W, list = [];
    let alR = -Infinity, enL = Infinity;
    for (const u of C.allies.concat(C.enemies)) {
      const el = ui.spriteEls[u.uid]; if (!el) continue; spriteBox(el, W);
      if (u.side === 'ally') alR = Math.max(alR, el._bl + el._bwd); else enL = Math.min(enL, el._bl);
    }
    const pull = isFinite(alR) && isFinite(enL) ? Math.max(0, (enL - alR - gap) / 2) : 0;
    for (const u of C.allies.concat(C.enemies)) {
      const el = ui.spriteEls[u.uid]; if (!el || !u.pos || !u.pos0) continue; spriteBox(el, W);
      list.push({ uid: u.uid, ally: u.side === 'ally', ex: u.pos.x, dead: u.dead, o: el._bl, b: el._bl + (u.side === 'ally' ? pull : -pull), w: el._bwd, d: (u.pos.x - u.pos0.x) * W });
    }
    const lay = (k) => {
      const xs = list.map((x) => x.b + x.d * k);
      for (let it = 0; it < 3; it++) for (let i = 0; i < list.length; i++) for (let j = 0; j < list.length; j++) {
        const A = list[i], N = list[j]; if (!A.ally || N.ally || A.dead || N.dead) continue;
        const ov = xs[i] + A.w + gap - xs[j]; if (ov > 0) { xs[i] -= ov / 2; xs[j] += ov / 2; }
      }
      // allies are drawn in the engine's front-to-back order (#567): a caster stepping in from a back slot never passes
      // the tank holding the front, and a tank pushed back off the enemy keeps its group behind it
      let lim = Infinity;
      list.map((x, i) => i).filter((i) => list[i].ally && !list[i].dead).sort((a, b) => list[b].ex - list[a].ex).forEach((i) => {
        const c = xs[i] + list[i].w / 2; if (c > lim) xs[i] = lim - list[i].w / 2;
        lim = Math.min(lim, xs[i] + list[i].w / 2) - 0.06 * W * (k / M_MAX); /* each one behind stands a step further back; the step shrinks with the camera, so a full raid that stepped back still fits */
      });
      return xs;
    };
    const span = (k) => { const xs = lay(k); let lo = Infinity, hi = -Infinity; list.forEach((x, i) => { if (x.dead) return; lo = Math.min(lo, xs[i]); hi = Math.max(hi, xs[i] + x.w); }); return { lo, hi }; };
    let k = M_MAX, sp = span(k);
    if (sp.hi - sp.lo > W - 2 * pad) { let a = 0, z = M_MAX; for (let i = 0; i < 12; i++) { const m = (a + z) / 2, q = span(m); if (q.hi - q.lo <= W - 2 * pad) a = m; else z = m; } k = a; sp = span(k); }
    const shift = !isFinite(sp.lo) ? 0 : (W - sp.lo - sp.hi) / 2; // the camera follows the fighters, centred
    // ease toward it; snap only if someone would be well off the screen
    let cam = ui.cam;
    if (!cam || cam.C !== C) cam = ui.cam = { C, k, shift, t: C.t };
    const e = 1 - Math.exp(-Math.max(0, C.t - cam.t) / 0.4); cam.t = C.t;
    cam.k += (k - cam.k) * e; cam.shift += (shift - cam.shift) * e;
    const now = span(cam.k); if (now.lo + cam.shift < -0.15 * W || now.hi + cam.shift > 1.15 * W) { cam.k = k; cam.shift = shift; }
    const xs = lay(cam.k), dx = {};
    list.forEach((x, i) => { dx[x.uid] = xs[i] - x.o + cam.shift; });
    // the background pans a little with the camera (a far wall moves less), so a camera move reads as one
    const bg = els.scene && els.scene.querySelector('img.bg');
    if (bg) { const m = 0.05 * W; if (!bg.classList.contains('cam')) bg.classList.add('cam'); bg.style.translate = `${Math.max(-m, Math.min(m, cam.shift * 0.5)).toFixed(1)}px 0`; }
    return { dx, pull, W, H: H0 }; /* the scene's size, read here once: placeSprite runs between writes */
  }
  function placeSprite(C, u, el, cam) {
    if (!u.pos || !u.pos0) return;
    const W = cam.W || els.scene.clientWidth || 360, H = cam.H || els.scene.clientHeight || 220, t = C.t;
    const dx = cam.dx[u.uid] != null ? cam.dx[u.uid] : (u.side === 'ally' ? cam.pull : -cam.pull), dy = u.pos.y - u.pos0.y, lift = (u.pos.z || 0) * M_MAX * W * 0.7, depth = dy * H * 0.035;
    const up = el._head != null ? Math.min(depth + lift, el._head) : depth + lift; // never up into the strip (#83)
    el.style.translate = `${dx.toFixed(1)}px ${(-up).toFixed(1)}px`;
    el.style.scale = (1 - dy * 0.04).toFixed(3);
    const running = !u.dead && u.movedAt != null && t - u.movedAt < 0.25, fleeing = !u.dead && u.fleeUntil > t;
    el.classList.toggle('run', running);
    el.classList.toggle('turn', fleeing || (running && (u.side === 'ally' ? u.moveX < 0 : u.moveX > 0))); // running away faces away
    el.classList.toggle('slowed', !u.dead && u.auras.some((a) => a.slow));
    const root = !u.dead && u.auras.find((a) => a.root);
    syncFx(el, 'rootfx', root ? (/entangling/.test(root.id) ? 'vines' : 'ice') : null);
    syncFx(el, 'fearfx', fleeing ? 'fear' : null);
    const sh = syncFx(el, 'shadowfx', (u.pos.z || 0) > 0.5 && !u.dead ? 'shadow' : null); if (sh) sh.style.translate = `0 ${lift.toFixed(1)}px`; // the shadow stays on the ground
    el.style.setProperty('--lift', `${lift.toFixed(1)}px`); // and so does the target ring
  }
  // a small effect that belongs to a sprite while a state lasts (a root, a fear, a flyer's shadow): kept in step each frame
  function syncFx(el, cls, kind) {
    let n = el.querySelector(':scope > .' + cls);
    if (!kind) { if (n) n.remove(); return null; }
    if (!n) { n = h('div', { class: cls }); el.append(n); }
    if (n.dataset.k !== kind) { n.dataset.k = kind; n.innerHTML = MOTION_ART[kind] || ''; }
    return n;
  }
  // the art for those states, drawn here (house style: dark outline, two tones)
  const MOTION_ART = {
    ice: '<svg viewBox="0 0 100 40"><g stroke="#1a1009" stroke-width="2.4" stroke-linejoin="round"><path d="M8 38 L16 12 L24 38Z" fill="#9fe3ff"/><path d="M22 38 L32 4 L42 38Z" fill="#c9f2ff"/><path d="M40 38 L50 16 L60 38Z" fill="#9fe3ff"/><path d="M56 38 L68 6 L78 38Z" fill="#c9f2ff"/><path d="M74 38 L84 14 L94 38Z" fill="#9fe3ff"/></g><g fill="#fff" opacity=".8"><path d="M30 12 L32 6 L33 14Z"/><path d="M66 14 L68 8 L69 16Z"/></g></svg>',
    vines: '<svg viewBox="0 0 100 40"><g fill="none" stroke-linecap="round"><path d="M6 38 C 14 14, 30 14, 34 30 S 52 10, 60 26 S 82 8, 94 36" stroke="#1a1009" stroke-width="7"/><path d="M6 38 C 14 14, 30 14, 34 30 S 52 10, 60 26 S 82 8, 94 36" stroke="#4f9a2f" stroke-width="4"/></g><g fill="#7fcf45" stroke="#1a1009" stroke-width="1.6"><path d="M22 16 q6 -6 10 0 q-4 5 -10 0Z"/><path d="M56 12 q6 -6 10 0 q-4 5 -10 0Z"/><path d="M80 14 q6 -6 10 0 q-4 5 -10 0Z"/></g></svg>',
    fear: '<svg viewBox="0 0 40 40"><g fill="none" stroke-linecap="round"><path d="M20 20 m-12 0 a12 12 0 1 1 12 12 a7 7 0 1 1 -7 -7" stroke="#1a1009" stroke-width="6"/><path d="M20 20 m-12 0 a12 12 0 1 1 12 12 a7 7 0 1 1 -7 -7" stroke="#b18cff" stroke-width="3"/></g></svg>',
    shadow: '',
  };
  const STRIP = 32; // #83: the scene's top strip, for controls only (style.css .scene .strip)
  // after a scene is drawn: a sprite whose nameplate would still reach into the strip is lowered by that much, and each
  // keeps its headroom, the most a fight may lift it (placeSprite), so no unit is ever drawn into the strip (#83)
  function fitBelowStrip(sc) {
    // every read first, then every write: sprites are absolute, so moving one never moves another, and a read after a
    // write would force a new layout for each sprite
    const top = sc.getBoundingClientRect().top + STRIP;
    const reads = [...sc.querySelectorAll('.sprite')].map((el) => [el, [el, ...el.querySelectorAll('.np')].map((e) => e.getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)]);
    for (const [el, tops] of reads) {
      if (!tops.length) continue;
      let t = Math.min(...tops);
      if (t < top) { el.style.bottom = `calc(${el.style.bottom || '0px'} - ${Math.ceil(top - t)}px)`; t = top; }
      el._head = Math.max(0, t - top);
    }
  }
  function spriteEl(src, pos, cls, np) {
    // w% of a 5:3 stage, from the stage's height (#65): the scene below its 32 px strip (#83), so no unit is drawn into it
    const st = { width: `calc(${pos.w} * 1.6667 * var(--u))`, bottom: `calc(${pos.b} * var(--u) + var(--feet))` }; // --u: 1% of the stage's height (style.css)
    if (pos.l != null) st.left = pos.l + '%'; else st.right = pos.r + '%';
    st.zIndex = String(100 - Math.round(pos.b));
    return h('div', { class: 'sprite ' + (cls || ''), style: st }, np || null, img(src));
  }
  function renderScene() {
    const S = G.S, P = S.player;
    const sc = els.scene;
    const place = D.PLACES[P.place];
    // a zone inside a bigger region says both, the region the Map and Journey name (Halden Vale · Ambermoor, #433)
    const zoneLine = (pl) => { const r = (D.REGIONS[pl.region] || {}).name; return r && r !== pl.zone ? `${pl.zone} · ${r}` : pl.zone; };
    const title = S.brawl ? 'The Bloodsand Brawl' : S.bg ? D.BG[S.bg.key].name : S.run ? S.run.name : P.travel ? 'On the road' : place.name;
    const sub = S.brawl ? (S.brawl.phase === 'done' ? (S.brawl.champion ? 'Champion' : 'Finished') : `Round: ${S.brawl.round}/${G.BRAWL.rounds}`) : S.bg ? `Round: ${S.bg.round}/${D.BG[S.bg.key].rounds} · you ${S.bg.score.us}, them ${S.bg.score.them}` : S.run ? S.run.pulls[Math.min(S.run.idx, S.run.pulls.length - 1)].label : P.travel ? 'to ' + D.PLACES[P.travel.to].name + (P.route && P.route.length ? ` · then ${D.PLACES[P.route[P.route.length - 1]].name}` : '') : zoneLine(place);
    // in a fight the scene only changes when the fight, its fighters, the backdrop or the strip's text does: a change event
    // (loot, xp, a kill) keeps the sprites, so they don't flash, restart their animations or force a new layout
    const C0 = G.fight;
    const fk = C0 ? [sceneKey(), P.ghostUntil ? 1 : 0, S.run ? S.run.phase : '', S.bg ? 1 : 0, S.brawl ? 1 : 0, P.travel ? 1 : 0, P.fishing ? 1 : 0, S.run ? S.run.wipes || 0 : 0, title, sub, C0.allies.concat(C0.enemies).map((u) => u.uid + (u.form || '')).join(',')].join('|') /* a death, a rez or a form redraws */ : null;
    if (fk && sc._fight === C0 && sc._fk === fk && sc.isConnected && Object.keys(ui.spriteEls).length) return;
    sc._fight = C0; sc._fk = fk;
    ui.spriteEls = {};
    sc.className = 'scene' + (P.ghostUntil ? ' ghost' : '');
    const key = sceneKey();
    const bg = sc.querySelector('img.bg');
    if (!bg || sc.dataset.k !== key) { sc.innerHTML = ''; sc.append(img(art('scene', key), 'bg'), h('div', { class: 'shade' })); sc.dataset.k = key; }
    else for (const c of [...sc.children]) if (c !== bg && !c.classList.contains('shade')) c.remove();
    if (G.lnOn && G.lnOn() && !S.run && !S.bg && !S.brawl && G.lnTown(P.place) && window.ART && ART.lnTown) sc.append(img(art('lnTown', G.lnStage()), 'ln-town')); // Longnight: the town's garlands, snow, fireworks
    if (!G.fight) { const b = sc.querySelector('img.bg'); if (b && b.classList.contains('cam')) { b.classList.remove('cam'); b.style.translate = ''; } ui.cam = null; } // out of a fight the view is still
    // the place name, and under it the run menu and the battle speed (#67, the game designer's call): top-left, where the
    // party stands, so they never sit on an enemy's or a boss's nameplate (enemies stand right)
    // the strip along the scene's top (#83, the game designer's call): the place name, "N online", the battle speed and the
    // run menu, in every state; no unit is drawn into it (spriteEl, fitBelowStrip)
    const zoneEl = h('div', { class: 'zone', onclick: () => { if (zoneEl.scrollHeight > zoneEl.clientHeight + 1) toast(sub ? `${title} · ${sub}` : title); } }, title, S.run ? null : h('small', null, sub)); // a run: the pull's name is in the panel and behind the progress button
    sc.append(h('div', { class: 'strip' }, zoneEl, S.run && S.run.phase !== 'done' ? runProgBtn() : h('button', { class: 'online', id: 'online', onclick: (e) => { if (!G.S.queue) return; e.stopPropagation(); openSocial('group'); } }), h('div', { class: 'scene-ctl' }, travelBtn(), speedChip(), runMenuBtn())));
    // a name too long for one line wraps to two at a smaller size (#86); past two it ends in … and a tap shows it whole
    requestAnimationFrame(() => { if (zoneEl.isConnected && zoneEl.scrollWidth > zoneEl.clientWidth + 1) zoneEl.classList.add('wrap'); });
    const C = G.fight;
    if (C) {
      // slots by where each stands (stage 4): the tank and melee at the front, a group's back line in the back slots
      const slotOf = new Map(C.allies.map((u, i) => [u, i]).sort((a, b) => ((a[0].role === 'tank' ? 0 : a[0].backLine ? 2 : 1) - (b[0].role === 'tank' ? 0 : b[0].backLine ? 2 : 1)) || a[1] - b[1]).map(([u], k) => [u, k]));
      C.allies.forEach((u) => {
        const i = slotOf.get(u);
        const pos = C.allies.length === 1 ? POS_SOLO : C.allies.length > 7 ? (POS_RAID[i] || POS_RAID[POS_RAID.length - 1]) : (POS_ALLY[i] || POS_ALLY[4]);
        const np = C.allies.length > 1 ? h('div', { class: 'np' }, h('span', { class: 'cls-' + u.cls }, u.kind === 'player' ? '' : u.name.split('-')[0]), h('div', { class: 'hpb' }, h('i'))) : null;
        const cos = u.kind === 'player' && !u.form && G.costumeOf(G.S.player);
        const src = cos ? mobArt(cos) : u.kind === 'pet' ? petArt(u) : u.form === 'bear' ? art('pet', 'bear_form') : u.char && u.char.legend ? art('legend', u.char.legendArt || u.char.legend) : art('hero', looks(u.char));
        const el = spriteEl(src, u.kind === 'pet' && u.key === 'imp' ? Object.assign({}, pos, { w: pos.w * 0.7 }) : pos, 'friend idle' + (u.dead ? ' dead' : '') + (u.kind === 'pet' && u.key === 'beast' || cos ? ' flip' : ''), np);
        el.addEventListener('click', () => { G.setTarget(u.uid); renderTarget(); markTargets(); renderPanel(); });
        ui.spriteEls[u.uid] = el; sc.append(el);
      });
      C.enemies.forEach((u, i) => {
        const pos = Object.assign({}, POS_EN[i] || POS_EN[4]);
        if (u.boss && i === 0) pos.w = S.run && (D.ACTIVITIES[S.run.act] || {}).worldBoss ? 46 : 36; // a world boss towers over the raid
        const np = h('div', { class: 'np' }, teleBar(), h('span', { class: 'mk' }, ''), h('span', { style: { color: conColor(u.level) } }, u.boss ? '' : u.level + ' '), h('span', { style: { color: '#ff6a5a' } }, u.name), h('div', { class: 'hpb' }, h('i')));
        const isChar = u.kind !== 'mob';
        const el = spriteEl(isChar ? art('hero', looks(u.char)) : mobArt(u.key), isChar ? Object.assign(pos, { w: Math.min(pos.w, 26) }) : pos, 'idle' + (isChar ? ' flip' : '') + (u.boss ? ' boss' : '') + (u.dead ? ' dead' : ''), np);
        el.addEventListener('click', () => { G.setTarget(u.uid); renderTarget(); markTargets(); });
        ui.spriteEls[u.uid] = el; sc.append(el);
      });
      markTargets();
    } else if (!P.travel) {
      const inRun = S.run && S.group, spot = inRun ? runSpots() : null;
      if (inRun) S.group.members.forEach((m) => { const pos = spot.get(m); /* the whole group, standing as it fights (#574) */
        if (pos) sc.append(spriteEl(m.legend && window.ART && ART.legend ? art('legend', m.legendArt || m.legend) : art('hero', looks(m)), pos, 'idle friend')); });
      const cos = G.costumeOf(P), me = spriteEl(cos ? mobArt(cos) : art('hero', looks(P)), inRun ? spot.get(P) : { l: 4, b: 5, w: 26 }, 'idle' + (cos ? ' flip' : '')); // a Lanternwake costume shows a creature
      ui.spriteEls.me = me; sc.append(me);
      if (P.companion && D.COMPANIONS && D.COMPANIONS[P.companion]) sc.append(spriteEl(art('mob', P.companion), { l: 16, b: 34, w: 12 }, 'idle companion'));
      if (S.bg) { // the battleground: your team stands with you, nobody else from the place you queued in
        G.S.bg.team.forEach((m, i) => { const pos = [{ l: 20, b: 14, w: 21 }, { l: 33, b: 22, w: 18 }, { l: 44, b: 10, w: 20 }, { l: 55, b: 20, w: 17 }][i];
          if (pos) sc.append(spriteEl(art('hero', looks(m)), pos, 'idle friend', h('div', { class: 'np' }, h('span', { class: 'cls-' + m.cls }, m.name.split('-')[0])))); });
      }
      if (P.pet && P.pet.hp !== 0 && !S.run && !S.bg) sc.append(spriteEl(petArt(P.pet), P.pet.type === 'imp' ? { l: 24, b: 8, w: 13 } : { l: 22, b: 10, w: 20 }, 'idle' + (P.pet.type === 'beast' ? ' flip' : ''), h('div', { class: 'np', style: { fontSize: '10px' } }, h('span', { style: { color: '#9fd6ff' } }, P.pet.name))));
      if (!S.run && !S.bg) {
        // other players wandering about
        const inParty = new Set(((S.wparty && S.wparty.members) || []).map((m) => m.bot.id));
        ((S.wparty && S.wparty.members) || []).forEach((m, i) => {
          const pos = [{ l: 20, b: 14, w: 21 }, { l: 33, b: 22, w: 18 }][i] || { l: 40, b: 26, w: 16 };
          const el = spriteEl(art('hero', looks(m)), pos, 'idle friend', h('div', { class: 'np' }, h('span', { style: { color: '#aaaaff' } }, m.name.split('-')[0]), h('div', { class: 'hpb' }, h('i', { style: { width: Math.round(((m.hp == null ? E.statsFor(m).maxHp : m.hp) / E.statsFor(m).maxHp) * 100) + '%' } }))));
          sc.append(el);
        });
        const near = B.onlineIn(S, P.place, new Date()).filter((b) => !inParty.has(b.id) && B.factionOf(b) === G.myFaction()).slice(0, S.wparty ? 2 : 3);
        const SLOTS = [{ l: 27, b: 36, w: 11 }, { l: 45, b: 40, w: 10 }, { l: 62, b: 35, w: 11 }];
        near.forEach((b, i) => {
          const el = spriteEl(art('hero', looks(b)), SLOTS[i], 'walker small', h('div', { class: 'np', style: { fontSize: '10px' } }, h('span', { class: 'cls-' + b.cls }, b.name)));
          el.querySelector('img').style.animationDelay = (-i * 0.37) + 's';
          el.classList.add('tappable');
          el.addEventListener('click', () => playerCard(b));
          sc.append(el);
        });
        // an enemy player nearby (War Mode)
        const foe = G.intruderHere();
        if (foe) {
          const el = spriteEl(art('hero', looks(foe)), { l: 36, b: 12, w: 17 }, 'idle flip foe', h('div', { class: 'np', style: { fontSize: '10px' } }, h('span', { style: { color: '#ff5b4b' } }, '⚔ ' + foe.name)));
          el.classList.add('tappable');
          el.addEventListener('click', () => confirmAttack(foe));
          sc.append(el);
        }
        // gathering nodes you can see
        G.placeNodes(true).forEach((nd, i) => { // every node, known profession or not (#76): the world points at the skill
          const el = spriteEl(art('node', nd.key), POS_NODE[i] || POS_NODE[POS_NODE.length - 1], 'node tappable', h('div', { class: 'np', style: { fontSize: '10px' } }, h('span', { style: { color: G.hasProf(nd.N.prof) && G.profs()[nd.N.prof].skill >= nd.N.skill ? '#ffd84a' : '#9d9d9d' } }, nd.N.name)));
          el.addEventListener('click', () => G.gatherNode(nd.i));
          sc.append(el);
        });
        // the people of this place (v9.4): quest givers first, tap to talk
        npcSprites(sc, place);
        // a few creatures in view
        const mobs = G.placeMobs().filter((m) => m.state === 'alive').slice(0, 2);
        mobs.forEach((m, i) => {
          const pos = [{ r: 4, b: 5, w: 24 }, { r: 30, b: 17, w: 15 }][i];
          const el = spriteEl(mobArt(m.key), pos, 'idle', h('div', { class: 'np' }, h('span', { style: { color: conColor(m.level) } }, m.level + ' '), h('span', { style: { color: '#ffd84a' } }, D.MOBS[m.key].name)));
          el.addEventListener('click', () => G.engage(m.id));
          sc.append(el);
        });
      }
    }
    // riding: the hero sits on the mount while travelling by road (offsets from art/mounts/render.js: the hero box is 0.56 of the
    // mount's width, 17% in from its left and 3.6% down from its top; races sit higher or lower by their hip height)
    if (P.travel && G.mounted() && !((D.PLACES[P.travel.from] || {}).via || {})[P.travel.to]) {
      const RACE_Y = { human: 0, dwarf: -6.6, gnome: -12.3, nightelf: 6.3, orc: -0.7, troll: 7, tauren: 1.4, undead: 0 };
      const mw = 36, ml = 18, mb = 4, mh = mw * 400 / 240 * 128 / 160; // mount height in % of scene height
      const hw = mw * 0.56, hb = mb + mh * (1 - 4.6 / 128) - hw * 400 / 240 - mh * (RACE_Y[P.race] || 0) / 128;
      sc.append(spriteEl(art('hero', looks(P)), { l: ml + mw * 0.17, b: hb, w: hw }, 'walker'));
      const mEl = spriteEl(art('mount', P.mount), { l: ml, b: mb, w: mw }, 'walker'); if (P.mountTint) mEl.style.filter = G.mountFilter(P); sc.append(mEl); // a Renown mount tint (#504)
    }
    if (P.travel) sc.append(h('div', { class: 'castbar', id: 'travelbar', style: { bottom: G.mounted() ? '74%' : '40%' } }, h('i'), h('b', null, 'Traveling to ' + D.PLACES[P.travel.to].name)));
    if (P.ghostUntil) sc.append(h('div', { class: 'overlay-msg' }, h('div', null, h('h3', null, 'You are dead'), h('p', { id: 'ghost-t' }, 'Running back to your body...'))));
    if (S.run && S.run.phase === 'wipe') sc.append(h('div', { class: 'overlay-msg' }, h('div', null, h('h3', null, 'Party defeated'), h('p', null, 'Running back from the graveyard...'))));
    els.cast = h('div', { class: 'castbar', hidden: true }, h('i'), h('b'));
    sc.append(els.cast);
    fitBelowStrip(sc);
    if (G.S.player.fishing && ui.fishEl) sc.append(ui.fishEl); // fishing (v10.9) survives a scene rebuild
  }
  function markTargets() {
    const C = G.fight; if (!C || !G.pUnit) return;
    for (const uid in ui.spriteEls) {
      const el = ui.spriteEls[uid];
      el.classList.toggle('targeted', +uid === G.pUnit.target);
      el.classList.toggle('ally-sel', +uid === C.allyTarget && C.allies.length > 1);
    }
    els.panel.querySelectorAll('[data-foe]').forEach((b) => b.classList.toggle('sel', +b.dataset.foe === G.pUnit.target));
  }

  // floating combat text
  function fct(uid, text, cls) {
    const el = ui.spriteEls[uid];
    const sc = els.scene;
    if (!sc) return;
    const f = h('div', { class: 'fct ' + (cls || '') }, text);
    if (el) {
      const r = el.getBoundingClientRect(), s = sc.getBoundingClientRect();
      f.style.left = (r.left - s.left + r.width / 2 + (Math.random() * 30 - 15)) + 'px';
      f.style.top = (r.top - s.top + r.height * 0.25) + 'px';
    } else { f.style.left = '50%'; f.style.top = '30%'; }
    sc.append(f);
    setTimeout(() => f.remove(), 1300);
  }
  // speech bubbles (#179): what a unit says or does in a fight also shows over it, since the chat strip is easy to miss.
  // A friend's above its nameplate when there is room; a foe's (or with no room) under it, over the sprite, so it never covers a red bar. One per unit.
  const bubbles = {};
  function bubble(uid, text, kind) {
    const el = ui.spriteEls[uid], sc = els.scene; if (!el || !sc || !text) return false;
    if (bubbles[uid]) bubbles[uid].remove();
    const b = h('div', { class: 'bubble ' + kind }, text); sc.append(b);
    const s = sc.getBoundingClientRect(), r = el.getBoundingClientRect(), np = el.querySelector('.np'), n = np ? np.getBoundingClientRect() : r;
    const bars = [...el.querySelectorAll('.tbar:not([hidden])')].map((x) => x.getBoundingClientRect()); // a red bar sits above the nameplate, outside its box
    const roof = Math.min(n.top, ...bars.map((x) => x.top)), floor = Math.max(n.bottom, ...bars.map((x) => x.bottom));
    const w = b.offsetWidth, hgt = b.offsetHeight, cx = r.left - s.left + r.width / 2;
    const left = Math.max(4, Math.min(s.width - w - 4, cx - w / 2));
    const foe = G.fight && G.fight.units[uid] && G.fight.units[uid].side === 'enemy'; // a foe's red bar can appear above its nameplate at any moment: its bubbles go under
    let top = foe ? -1 : roof - s.top - hgt - 7;
    const hits = (y) => [...sc.querySelectorAll('.tbar:not([hidden])')].some((x) => { const q = x.getBoundingClientRect(); return q.left - s.left < left + w && q.right - s.left > left && q.top - s.top < y + hgt && q.bottom - s.top > y; }); // never over any red bar in the scene
    if (top < 2 || hits(top)) { top = Math.min(s.height - hgt - 2, floor - s.top + 7); b.classList.add('below'); }
    b.style.left = left + 'px'; b.style.top = top + 'px'; b.style.setProperty('--tail', Math.max(10, Math.min(w - 10, cx - left)) + 'px');
    bubbles[uid] = b;
    setTimeout(() => { b.remove(); if (bubbles[uid] === b) delete bubbles[uid]; }, Math.min(5000, 2200 + text.length * 45));
    return true;
  }
  ui.bubbleFor = (member, text) => { const C = G.fight, u = C && C.allies.find((a) => a.memberRef === member); if (u) setTimeout(() => bubble(u.uid, text, 'party'), 60); };
  function flash(uid, cls, ms) {
    const el = ui.spriteEls[uid]; if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms || 160);
  }
  // ---------- combat effects (v10.7): drawn over the sprites, never inside them (sprites are single pictures).
  // Melee hits slash, spells and shots fly, area spells ring, heals sparkle, boss specials each have their own.
  // At most FX_MAX at once; Settings → Combat effects turns them off.
  const FX_MAX = 14, FX_COLOR = { fire: '#ff8a2a', frost: '#8fd8ff', shadow: '#b06cff', holy: '#ffe27a', nature: '#7dff5a', arcane: '#ff8ce6', physical: '#f2f2f2' };
  const fxOn = () => { try { return localStorage.getItem('azsolo.fx') !== 'off'; } catch (e) { return true; } };
  // a phone's buzz (#562): ability presses, red bars and dragging on the bar; Settings → Buzz turns it off on this device
  const buzzOn = () => { try { return localStorage.getItem('azsolo.buzz') !== 'off'; } catch (e) { return true; } };
  // in the Android app the WebView's navigator.vibrate returns true and does nothing, so the app buzzes for it (MainActivity
  // "buzz"); a browser uses navigator.vibrate. p: one length in ms, or on/off/on… as navigator.vibrate takes it
  const buzz = (p) => { if (!buzzOn()) return; try { if (window.AzView && window.AzView.postMessage) viewCall('buzz', { p: [].concat(p) }); else if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } };
  const BOSS_FX = { slam: 'crack', hogger: 'crack', whirl: 'sweep', molten: 'splash', shadow_bolt: 'splash', firebolt: 'bolt' };
  function fxAt(uid, yf) {
    const el = ui.spriteEls[uid], sc = els.scene; if (!el || !sc) return null;
    const r = el.getBoundingClientRect(), s0 = sc.getBoundingClientRect();
    return { x: r.left - s0.left + r.width / 2, y: r.top - s0.top + r.height * (yf == null ? 0.55 : yf), w: r.width };
  }
  function fxAdd(node, ms, important) {
    const sc = els.scene; if (!sc) return null;
    if (!important && sc.querySelectorAll('.fx').length >= FX_MAX) return null;
    node.classList.add('fx'); sc.append(node); setTimeout(() => node.remove(), ms || 600); return node;
  }
  const fxDiv = (cls, x, y, w, extra) => h('div', { class: cls, style: Object.assign({ left: x + 'px', top: y + 'px', width: w + 'px', height: w + 'px' }, extra || {}) });
  function fxSlash(src, tgt, crit) {
    const t = fxAt(tgt), s0 = fxAt(src); if (!t) return;
    const w = t.w * (crit ? 0.95 : 0.75), flip = s0 && s0.x > t.x;
    const n = fxDiv('fx-slash' + (crit ? ' crit' : ''), t.x - w / 2, t.y - w / 2, w, { transform: flip ? 'scaleX(-1)' : '' });
    n.innerHTML = '<svg viewBox="0 0 100 100"><path d="M18 14 C 52 26, 74 52, 84 88" /><path class="in" d="M18 14 C 52 26, 74 52, 84 88" /></svg>';
    fxAdd(n, 360);
  }
  function fxFly(src, tgt, kind, school, crit, then) {
    const a = fxAt(src, 0.45), b = fxAt(tgt); if (!a || !b) { if (then) then(); return; }
    const col = FX_COLOR[school] || FX_COLOR.physical, ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const n = kind === 'arrow' ? h('div', { class: 'fx-arrow', style: { left: '0px', top: '0px' } }) : h('div', { class: 'fx-bolt' + (crit ? ' crit' : ''), style: { left: '0px', top: '0px', background: `radial-gradient(circle, #fff 0 22%, ${col} 45%, transparent 72%)`, boxShadow: `0 0 12px 4px ${col}` } });
    if (!fxAdd(n, 400)) return;
    const d = Math.min(320, 140 + Math.hypot(b.x - a.x, b.y - a.y) * 0.45), rot = kind === 'arrow' ? ` rotate(${ang}deg)` : '';
    try { n.animate([{ transform: `translate(${a.x}px, ${a.y}px)${rot}` }, { transform: `translate(${b.x}px, ${b.y}px)${rot}` }], { duration: d, easing: 'ease-in', fill: 'forwards' }); } catch (e) { }
    setTimeout(() => { if (kind !== 'arrow') fxBurst(tgt, school, crit); if (then) then(); }, d);
  }
  function fxBurst(tgt, school, big) {
    const t = fxAt(tgt); if (!t) return; const w = t.w * (big ? 0.8 : 0.55), col = FX_COLOR[school] || FX_COLOR.physical;
    fxAdd(fxDiv('fx-burst', t.x - w / 2, t.y - w / 2, w, { background: `radial-gradient(circle, #fff 0 12%, ${col} 35%, transparent 70%)` }), 380);
  }
  function fxRing(tgt, school) {
    const t = fxAt(tgt, 0.85); if (!t) return; const w = t.w * 1.1, col = FX_COLOR[school] || FX_COLOR.physical;
    fxAdd(fxDiv('fx-ring', t.x - w / 2, t.y - w * 0.2, w, { height: w * 0.4 + 'px', borderColor: col, boxShadow: `0 0 10px ${col}, inset 0 0 8px ${col}` }), 520);
  }
  function fxSparkle(tgt) {
    const t = fxAt(tgt, 0.5); if (!t) return;
    for (let i = 0; i < 3; i++) fxAdd(h('div', { class: 'fx-spark', style: { left: (t.x + (i - 1) * t.w * 0.22) + 'px', top: (t.y + (i % 2) * 10) + 'px', animationDelay: (i * 90) + 'ms' } }, '✦'), 900);
  }
  function fxCrack(tgt) {
    const t = fxAt(tgt, 0.95); if (!t) return; const w = t.w * 1.4;
    const n = fxDiv('fx-crack', t.x - w / 2, t.y - w * 0.15, w, { height: w * 0.3 + 'px' });
    n.innerHTML = '<svg viewBox="0 0 140 40"><path d="M70 20 L50 10 L34 18 L14 8 M70 20 L92 6 L108 16 L130 10 M70 20 L60 34 M70 20 L84 36 L100 30" /></svg>';
    fxAdd(n, 700, true); fxShake();
  }
  function fxSweep(boss) {
    const C = G.fight; if (!C) return; const pts = C.allies.filter((u) => !u.dead).map((u) => fxAt(u.uid)).filter(Boolean); if (!pts.length) return;
    const x0 = Math.min(...pts.map((p) => p.x)) - 30, x1 = Math.max(...pts.map((p) => p.x)) + 30, y = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const n = h('div', { class: 'fx-sweep', style: { left: x0 + 'px', top: (y - 30) + 'px', width: (x1 - x0) + 'px', height: '60px' } });
    fxAdd(n, 480, true);
  }
  function fxDust(uid, how, dirX) {
    const t = fxAt(uid, 0.97); if (!t) return;
    if (how === 'dash') { const w = t.w * 1.6; fxAdd(fxDiv('fx-dash', dirX > 0 ? t.x - w : t.x, t.y - t.w * 0.12, w, { height: t.w * 0.22 + 'px', transform: dirX > 0 ? '' : 'scaleX(-1)' }), 420); fxShake(); }
    else { const w = t.w * 0.7; fxAdd(fxDiv('fx-puff', t.x - w / 2, t.y - w * 0.45, w, { height: w * 0.6 + 'px' }), 420); }
    if (ui.spriteEls[uid]) fxGlow(uid, how === 'dash' ? 'dashing' : 'hopping', how === 'dash' ? 260 : 360);
  }
  function fxShake() { const sc = els.scene; if (!sc) return; sc.classList.remove('fx-shake'); void sc.offsetWidth; sc.classList.add('fx-shake'); setTimeout(() => sc.classList.remove('fx-shake'), 360); }
  function fxGlow(uid, cls, ms) { const el = ui.spriteEls[uid]; if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }
  function combatFx(evs, C) {
    if (!fxOn()) return;
    const seen = new Set();
    for (const e of evs) {
      if (e.type === 'dmg') {
        const src = C.units[e.src], tgt = C.units[e.tgt]; if (!tgt) continue;
        const key = e.src + ':' + (e.ab || 'auto'), A = e.ab && D.ABILITIES[e.ab], boss = BOSS_FX[e.ab] || (e.ab && /^hard_/.test(e.ab) ? 'hard' : null);
        if (e.fx === 'blast') { if (!seen.has('blast')) { seen.add('blast'); fxShake(); } fxBurst(e.tgt, 'fire', true); continue; }
        if (boss) {
          const many = evs.filter((x) => x.type === 'dmg' && x.src === e.src && x.ab === e.ab).length > 1;
          if (seen.has(key)) continue; seen.add(key);
          if (boss === 'crack') fxCrack(e.tgt);
          else if (boss === 'sweep' || (boss === 'hard' && many)) { fxSweep(e.src); fxShake(); }
          else if (boss === 'bolt') fxFly(e.src, e.tgt, 'bolt', e.school);
          else fxFly(e.src, e.tgt, 'bolt', e.school, true);
          continue;
        }
        if (e.tick) { fxBurst(e.tgt, e.school, false); continue; }
        if (A && A.target === 'aoe') { fxRing(e.tgt, e.school); if (!seen.has(key)) { seen.add(key); fxShake(); } continue; }
        if (e.melee || (src && src.kind === 'mob' && e.school === 'physical' && !e.ab)) { fxSlash(e.src, e.tgt, e.crit); continue; }
        if (e.ab === 'wand') { fxFly(e.src, e.tgt, 'bolt', 'arcane', e.crit); continue; } // a caster's wand shot (stage 4)
        if (e.school === 'physical') { fxFly(e.src, e.tgt, 'arrow', 'physical', e.crit, () => fxSlash(e.src, e.tgt, false)); continue; }
        fxFly(e.src, e.tgt, 'bolt', e.school, e.crit);
      } else if (e.type === 'heal' && e.amount > 0 && C.units[e.tgt]) {
        if (!seen.has('heal:' + e.tgt)) { seen.add('heal:' + e.tgt); fxSparkle(e.tgt); }
      } else if (e.type === 'fx' && e.kind === 'enrage') {
        fxGlow(e.uid, 'fx-enrage', 2400); fxShake();
      } else if (e.type === 'move') { // distance: a dash leaves a dust streak, a hop a puff
        const u = C.units[e.src]; if (u) fxDust(e.src, e.how, u.moveX || 0);
      }
    }
  }
  function onCombat(evs) {
    const C = G.fight; if (!C) return;
    let redraw = false;
    try { combatFx(evs, C); } catch (e) { /* effects never break a fight */ }
    const S_ = window.SND;
    for (const e of evs) {
      const tgt = C.units[e.tgt], src = C.units[e.src];
      const onAlly = tgt && tgt.side === 'ally';
      if (e.type === 'song' && src && src.kind === 'player') { songSound(e, C, src); if (e.what === 'end' && !e.replaced && !C.over) bardCard('lapse'); }
      const meInvolved = (src && src.kind === 'player') || (tgt && tgt.kind === 'player');
      if (S_ && meInvolved) {
        if (e.type === 'dmg') S_.play(e.school === 'nature' ? 'arcane' : e.school && e.school !== 'physical' ? e.school : e.crit ? 'crit' : 'hit', { vol: tgt && tgt.kind === 'player' ? 0.75 : 1 });
        else if (e.type === 'avoid') S_.play('miss', { vol: 0.7 });
        else if (e.type === 'proc' && src && src.kind === 'player') S_.play('reaction', { vol: 0.75 });
        else if (e.type === 'heal' && e.amount > 0) S_.play('heal', { gap: 0.3, vol: 0.8 });
        else if (e.type === 'castStart' && src && src.kind === 'player') S_.play('cast', { vol: 0.5 });
        else if (e.type === 'die' && C.units[e.uid] && C.units[e.uid].kind === 'player' && C.over !== 'win') S_.play('death'); // a kill in the same moment wins the fight and you live (#121): no death sound
      }
      if (e.type === 'queueFail' && src && src.kind === 'player' && e.why !== E.GCD_WHY) { toast(e.why); if (S_) S_.play('error', { gap: 0.4, vol: 0.6 }); } // a queued spell that can't go when its turn comes (#249)
      if (e.type === 'join') redraw = true; // a social add arrived: it takes the place of its "joins in" row (#122)
      // bosses (v10.8): a low gong before a special or a call for help, a roar when they frenzy
      if (S_ && e.type === 'emote' && C.units[e.uid] && C.units[e.uid].boss && C.units[e.uid].side === 'enemy') S_.play('warn', { gap: 1.2, vol: 0.7 });
      if (S_ && e.type === 'fx' && e.kind === 'enrage') S_.play('enrage', { gap: 1, vol: 0.8 });
      if (e.type === 'tele' && e.what === 'start' && G.pUnit && E.teleFor(C, G.pUnit).some((x) => x.m.uid === e.src)) { const mine = E.teleFor(C, G.pUnit).find((x) => x.m.uid === e.src); if (S_) S_.play('warn', { gap: 0.5, vol: 1 }); buzz([35, 70, 35]); teleCard(mine.ans); } // a red bar you can answer (#179); a double buzz (#562)
      if (e.type === 'tele' && e.what === 'dodge' && tgt && tgt.kind === 'player') fct(e.tgt, 'Avoided', 'small');
      if (e.type === 'tele' && e.what === 'cut') fct(e.src, 'Interrupted', 'small');
      if (e.type === 'countdown') toast(`${e.name}: ${Math.round(e.until - C.t)} sec to kill her`); // Longnight's midnight
      // a slam on the tank (#179): each answer says what it did, where it happened; no number once the slam is at its smallest (#602)
      const less = (x) => (x.off > 0 ? ` −${x.off}x` : '');
      if (e.type === 'tele' && e.what === 'kick') fct(e.by, `Kicked${less(e)}`, 'small');
      if (e.type === 'tele' && e.what === 'mend') fct(e.tgt, `Guarded${less(e)}`, 'heal small');
      if (e.type === 'tele' && e.what === 'block') fct(e.tgt, 'Blocked', 'small');
      if (e.type === 'tele' && e.what === 'brace') fct(e.tgt, `Braced${less(e)}`, 'small');
      if (e.type === 'tele' && e.what === 'kickfull' && C.units[e.by] && C.units[e.by].kind === 'player') fct(e.by, 'Kicks full', 'small');
      if (e.type === 'dmg') {
        const school = e.school && e.school !== 'physical' ? e.school : '';
        const mine = src && src.kind === 'player';
        if (onAlly || mine || C.allies.length === 1) fct(e.tgt, (e.crit ? '' : '') + e.amount + (e.absorbed ? ` (${e.absorbed} absorbed)` : ''), (e.effect ? 'eff ' : '') + (e.crit ? 'crit ' : '') + (onAlly ? 'me ' : '') + school + (!mine && !onAlly ? ' small' : ''));
        flash(e.tgt, 'hit');
        if (src) flash(e.src, src.side === 'ally' ? 'lunge-r' : 'lunge-l', 280);
        // your critical hit on your target shakes its frame
        if (e.crit && mine && els.tf && els.tUid === e.tgt) { els.tf.classList.remove('shake'); void els.tf.offsetWidth; els.tf.classList.add('shake'); }
      } else if (e.type === 'heal' && e.amount > 0) {
        fct(e.tgt, '+' + e.amount, 'heal' + (e.crit ? ' crit' : '') + (e.fx === 'effect' ? ' eff' : '')); // an effect's heal in the effect colour (#23)
      } else if (e.type === 'proc' && e.effect) { // an item effect fired (#23): a callout for one with a long cooldown, on you or your group
        const F = D.EFFECTS && D.EFFECTS[e.key]; if (F && src && src.side === 'ally' && D.effectCd(e.key) >= 8) fct(e.src, F.name + '!', 'proc eff');
      } else if (e.type === 'proc' && src && src.kind === 'player') {
        const pr = ((D.PROCS || {})[src.cls] || []).find((x) => (x.aura || x.on[0]) === e.key);
        if (pr) { fct(e.src, pr.tell, 'proc'); reactionCard(pr); }
      } else if (e.type === 'avoid') {
        fct(e.tgt, e.what === 'dodge' ? 'Dodge' : e.what === 'resist' ? 'Resist' : 'Miss', 'small');
        if (src) flash(e.src, src.side === 'ally' ? 'lunge-r' : 'lunge-l', 280);
      } else if (e.type === 'die') {
        const del = ui.spriteEls[e.uid], du = C.units[e.uid];
        if (del && du && du.side !== 'ally') { const r = del.getBoundingClientRect(); ui.lastKill = { x: r.left + r.width / 2, y: r.top + r.height * 0.45, at: Date.now() }; }
        redraw = true;
      } else if (e.type === 'say') {
        B.post(G.S, 'monster', { name: e.name }, e.text);
        bubble(e.uid, e.text, src && src.side === 'ally' ? 'party' : 'foe');
      } else if (e.type === 'emote') {
        if (!bubble(e.uid, e.text, 'emote')) fct(null, e.text, 'small');
        B.post(G.S, 'monster', null, e.text);
      } else if (e.type === 'shift') {
        redraw = true; renderBar();
      } else if (e.type === 'lifetap') {
        fct(e.src, '-' + e.amount + ' hp  +' + e.amount + ' mana', 'small');
      } else if (e.type === 'aggro' && tgt && tgt.kind === 'player' && C.allies.length > 1) {
        fct(e.tgt, 'Aggro!', 'small');
      }
    }
    try { songSync(C); } catch (e) { /* music never breaks a fight */ }
    if (redraw) { renderScene(); renderTarget(); renderPanel(); }
    renderChat();
  }

  // ============================================================ chat strip
  function chatLineHtml(m) {
    const ch = D.CHANNELS[m.ch] || D.CHANNELS.system;
    const color = ch.color;
    const name = m.from ? `<span class="who ${m.legend ? 'legend' : m.cls ? 'cls-' + m.cls : ''}">[${esc(m.from)}]</span>` : '';
    let pre = '';
    if (m.ch === 'whisper') pre = m.me ? `To ${m.to ? `<span class="who">[${esc(m.to)}]</span>` : ''}: ` : `${name} whispers: `;
    else if (m.ch === 'say') pre = `${name} says: `;
    else if (m.ch === 'monster') pre = m.from ? `${esc(m.from)} says: ` : '';
    else if (m.from) pre = `${ch.label ? '[' + ch.label + '] ' : ''}${name}: `;
    const open = m.act && m.act.state === 'open';
    const tap = open || !!m.act || !!m.go || (m.from && !m.me && m.ch !== 'combat') || /\[\[\d\|/.test(m.text);
    // a request shows its time left at the right end, where the one-line strip clips the text first, never the time;
    // an expired one stays, in the muted colour, with "expired" there (#166)
    const left = window.SOC && SOC.timeLeft ? SOC.timeLeft(m.act) : null;
    const body = `${open ? `<span class="act-mark">${symHtml('▸')}</span>` : ''}${pre}${richText(m.text)}`;
    if (left) return `<div class="ln req${tap ? ' tap' : ''}${open ? ' act' : ' expired'}" data-mid="${m.id || ''}" style="color:${color}"><span class="ln-x">${body}</span><span class="ln-left tnum">${left}</span></div>`;
    return `<div class="ln${tap ? ' tap' : ''}${open ? ' act' : ''}" data-mid="${m.id || ''}" style="color:${color}">${body}</div>`;
  }
  // ---------- chat tabs: your own named filters over the channels, kept on this phone for every character
  const CHAT_KEY = 'azsolo.chattabs';
  // channel groups you can pick for a tab ('say' also shows yells and creature speech; 'loot' also shows combat)
  const CHAT_GROUPS = [['general', 'General', ['general', 'defense']], ['lfg', 'LFG', ['lfg']], ['guild', 'Guild', ['guild']], ['whisper', 'Whispers', ['whisper']],
    ['party', 'Party', ['party']], ['say', 'Say', ['say', 'yell', 'monster']], ['system', 'System', ['system']], ['loot', 'Loot', ['loot', 'combat']]];
  const CHAT_DEFAULT = () => ({ tabs: [{ name: 'General', chs: ['general', 'say', 'whisper', 'party', 'system'] }, { name: 'LFG', chs: ['lfg'] }, { name: 'Guild', chs: ['guild'] }], active: 0 });
  const CHAT_MAX_TABS = 6;
  function chatPrefs() {
    if (ui.chatPrefs) return ui.chatPrefs;
    let p = null; try { p = JSON.parse(localStorage.getItem(CHAT_KEY) || 'null'); } catch (e) { p = null; }
    if (!p || !Array.isArray(p.tabs) || !p.tabs.length) p = CHAT_DEFAULT();
    if (p.active !== 'requests' && !(p.active >= 0 && p.active < p.tabs.length)) p.active = 0;
    return (ui.chatPrefs = p);
  }
  function saveChatPrefs() { try { localStorage.setItem(CHAT_KEY, JSON.stringify(ui.chatPrefs)); } catch (e) { } }
  const isOpenReq = (m) => SOC.isOpenRequest(m);
  function chatFilter(active) {
    if (active === 'requests') return isOpenReq;
    const tab = chatPrefs().tabs[active]; if (!tab) return () => true;
    const chs = new Set(); for (const [k, , list] of CHAT_GROUPS) if (tab.chs.includes(k)) list.forEach((c) => chs.add(c));
    // combat spam stays out of the strip unless it's XP; a full "Loot" tab shows it all
    return (m) => chs.has(m.ch) && (m.ch !== 'combat' || tab.chs.length === 1 || m.text.startsWith('You gain'));
  }
  const chatTabName = (active) => active === 'requests' ? 'Requests' : ((chatPrefs().tabs[active] || {}).name || 'Chat');
  function setChatTab(active) { chatPrefs().active = active; saveChatPrefs(); renderChat(); if (ui.sheet === 'social' && ui.sheetFn) ui.sheetFn(); }
  function editChatTabs(scroll) {
    const p = chatPrefs();
    // redraw after each change, keeping the list where it was ('end' after adding a tab)
    const done = (to) => { const at = list.scrollTop; saveChatPrefs(); renderChat(); if (ui.sheet === 'social' && ui.sheetFn) ui.sheetFn(); editChatTabs(to || at); };
    const list = h('div', { class: 'ctab-list' });
    p.tabs.forEach((tab, i) => {
      const name = h('input', { type: 'text', value: tab.name, maxlength: '14', 'aria-label': 'Tab name', class: 'ctab-name' });
      name.addEventListener('change', () => { tab.name = name.value.trim() || 'Tab'; saveChatPrefs(); renderChat(); if (ui.sheet === 'social' && ui.sheetFn) ui.sheetFn(); });
      const chips = h('div', { class: 'chips' });
      for (const [k, label] of CHAT_GROUPS) chips.append(h('button', { class: 'chip' + (tab.chs.includes(k) ? ' gold' : ''), onclick: () => {
        if (tab.chs.includes(k)) { if (tab.chs.length === 1) return toast('A tab needs at least one channel.'); tab.chs = tab.chs.filter((x) => x !== k); } else tab.chs.push(k);
        done();
      } }, label));
      const btns = h('div', { class: 'ctab-btns' },
        i > 0 ? h('button', { class: 'chip', 'aria-label': 'Move left', onclick: () => { p.tabs.splice(i - 1, 0, p.tabs.splice(i, 1)[0]); if (p.active === i) p.active = i - 1; else if (p.active === i - 1) p.active = i; done(); } }, '←') : null,
        h('button', { class: 'chip', disabled: p.tabs.length <= 1, onclick: () => { p.tabs.splice(i, 1); if (p.active !== 'requests' && p.active >= p.tabs.length) p.active = p.tabs.length - 1; else if (p.active !== 'requests' && p.active > i) p.active--; done(); } }, 'Remove'));
      list.append(h('div', { class: 'ctab' }, h('div', { class: 'ctab-top' }, name, btns), chips));
    });
    showDialog([h('h3', null, 'Chat tabs'), h('p', { class: 'ai-note', style: { margin: '0 0 8px' } }, 'Pick the channels for each tab. The main screen shows the open tab.'), list,
      h('div', { class: 'btn-row', style: { marginTop: '10px' } },
        h('button', { class: 'btn alt', disabled: p.tabs.length >= CHAT_MAX_TABS, onclick: () => { p.tabs.push({ name: 'New tab', chs: CHAT_GROUPS.map((g) => g[0]).filter((k) => k !== 'loot') }); p.active = p.tabs.length - 1; done('end'); } }, '+ Add tab'),
        h('button', { class: 'btn alt', onclick: () => { ui.chatPrefs = CHAT_DEFAULT(); done(); } }, 'Reset')),
      h('button', { class: 'btn wide', style: { marginTop: '8px' }, onclick: closeDialog }, 'Done')], true);
    if (scroll) list.scrollTop = scroll === 'end' ? list.scrollHeight : scroll;
  }
  function renderChat() {
    if (!els.chat) return;
    const lines = G.S.chat.filter(chatFilter(chatPrefs().active)).slice(-5);
    els.chatLines.innerHTML = lines.map(chatLineHtml).join('');
    const nReq = G.S.chat.filter(isOpenReq).length;
    els.chatOpen.innerHTML = `<span>Chat</span><small>${esc(chatTabName(chatPrefs().active))}</small>${nReq ? `<b class="tnum">${nReq}</b>` : ''}`;
    if (ui.sheet === 'social' && ui.socialTab === 'chat') { refreshChatLog(); const rt = app.querySelector('.tabs .req-tab'); if (rt) rt.textContent = nReq ? `Requests (${nReq})` : 'Requests'; } // the count keeps up while the tab is open (#394)
  }

  // ============================================================ panel
  // the battleground panel (v10.7): the banners, what the scouts saw, where your group and the pair go (facts only)
  function bgPanel(p) {
    const S = G.S, bg = S.bg, C = D.BG[bg.key], sp = G.bgSplit(), nm = (m) => m.name.split('-')[0];
    p.append(h('div', { class: 'sec-h' }, C.name, h('small', null, bg.phase === 'done' ? 'finished' : `Round: ${bg.round}/${C.rounds} · first to ${C.win}`)));
    p.append(h('div', { class: 'bg-score' }, h('div', { class: 'us' }, h('small', null, 'You'), h('b', { class: 'tnum' }, String(bg.score.us))), h('div', { class: 'them' }, h('small', null, 'Them'), h('b', { class: 'tnum' }, String(bg.score.them)))));
    if (bg.phase === 'done') {
      p.append(h('div', { class: 'ai-box' }, h('div', { class: 'ai-row' }, h('span', null, 'Result'), h('b', null, bg.result === 'win' ? 'Victory' : bg.result === 'draw' ? 'A draw' : 'Defeat')),
        h('div', { class: 'ai-row' }, h('span', null, 'Honor'), h('b', { class: 'tnum' }, '+' + bg.reward.honor)), h('div', { class: 'ai-row' }, h('span', null, 'Money'), h('b', { html: moneyHtml(bg.reward.money) }))),
        h('button', { class: 'btn wide', onclick: () => { G.leaveBg(); renderAll(); } }, 'Leave the battleground'));
      return;
    }
    ui.bgPick = ui.bgPick && ui.bgPick.round === bg.round ? ui.bgPick : { round: bg.round, group: null, pair: null };
    const pk = ui.bgPick, own = (b) => (bg.owner[b] === 'us' ? 'Yours' : bg.owner[b] === 'them' ? 'Theirs' : 'Open');
    const scoutText = ([lo, hi]) => (hi === 0 ? 'Scouts: none of them heading there' : lo === hi ? `Scouts: ${lo} of them heading there` : `Scouts: ${lo}–${hi} of them heading there`);
    const list = h('div', { class: 'list' });
    for (const [b, name] of C.banners) list.append(h('div', { class: 'row nav bg-banner ' + (bg.owner[b] || 'open') },
      h('div', { class: 't' }, h('b', null, name.replace(/^the /, 'The '), h('span', { class: 'bg-own' }, own(b))), h('small', null, scoutText(G.bgScoutRange(bg, b))))));
    p.append(list);
    const pickRow = (label, who, key) => h('div', { class: 'bg-pick' }, h('small', null, `${label} (${who})`), h('div', { class: 'chips' }, ...C.banners.map(([b, name]) => h('button', { class: 'chip' + (pk[key] === b ? ' gold' : ''), onclick: () => { pk[key] = b; renderPanel(); } }, name.replace(/^the /, '')))));
    // the choices and Go stay in view, pinned like a run's Ready (#460)
    p.append(h('div', { class: 'run-actions' }, pickRow('Your group', ['you'].concat(sp.group.map(nm)).join(', '), 'group'), pickRow('The pair', sp.pair.map(nm).join(', '), 'pair'),
      h('button', { class: 'btn wide', disabled: !pk.group || !pk.pair, onclick: () => { G.bgGo(pk.group, pk.pair); renderAll(); } }, pk.group && pk.pair ? 'Go' : 'Choose where both go')));
    // your team with their Honor ranks (#57), after the decision (#66: the three banners and where you send them first)
    p.append(h('div', { class: 'bg-team' }, h('small', null, 'Your team: '), h('span', null, rankBadge(G.S.player, true), 'You'), ...(bg.team || []).map((m) => h('span', null, rankBadge(m), nm(m)))));

    p.append(h('p', { class: 'ai-note' }, 'Each banner you hold scores every round. Teams that meet fight; an empty banner is taken. Scout counts are a range. Enemies may move when they see you.'));
    if (bg.log.length) p.append(h('div', { class: 'ai-box' }, ...bg.log.slice(0, 3).map((l) => h('div', { class: 'ai-row' }, h('span', null, l)))));
  }
  // ---------- the Bloodsand Brawl (v10.9): the arena card where you join, the bracket between rounds, then the result and
  // the chest. Facts only: when it opens, who you fight next, what each round pays.
  // a mode's mark at the top of its screen (#525); nothing when the art pack is missing
  const modeMark = (key, label) => ART.marks && ART.marks['mode_' + key] ? h('div', { class: 'mode-mark', role: 'img', 'aria-label': label, html: ART.marks['mode_' + key] }) : null;
  const brawlClock = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const payText = (r) => { const y = G.brawlRoundPay(r); return moneyHtml(y.money) + (y.xp ? ` + ${y.xp.toLocaleString()} XP` : '') + (y.marks ? ` + ${y.marks} Marks` : ''); };
  function brawlCard(p) {
    const P = G.S.player, B = G.BRAWL, w = G.brawlWindow(), why = G.brawlBlock(), rec = P.brawl || {};
    if (G.S.brawl) return; // the bracket panel takes over
    const mm = modeMark('brawl', 'The Bloodsand Brawl'); if (mm) p.append(mm);
    p.append(h('div', { class: 'sec-h' }, mm ? 'Next brawl' : 'The Bloodsand Brawl', h('small', null, w.open ? `open until ${brawlClock(w.closesAt)}` : `opens at ${brawlClock(w.opensAt)}`)));
    p.append(h('button', { class: 'btn wide', disabled: !!why, onclick: () => { if (G.brawlJoin()) renderAll(); } }, why || 'Join the brawl'));
    const row = (k, v, html) => h('div', { class: 'ai-row' }, h('span', null, k), html ? h('b', { html: v }) : h('b', null, v));
    p.append(h('div', { class: 'ai-box' },
      row('Fighters', `${B.size} at your level · ${B.rounds} rounds, one on one`),
      ...[1, 2, 3].map((r) => row(`Win round ${r}`, payText(r), true)),
      row('Champion', G.brawlChestOpen() ? 'The Bloodsand chest: one of three blue items' : 'Chest taken today · open again tomorrow'),
      rec.fought ? row('Your record', `${rec.fought} brawl${rec.fought === 1 ? '' : 's'} · ${rec.champs || 0} won`) : null));
    p.append(h('p', { class: 'ai-note' }, `Opens every ${B.every}h for ${B.openMin} min. Full health each round; losing costs nothing. No pets.`));
  }
  function brawlPanel(p) {
    const S = G.S, P = S.player, br = S.brawl, B = G.BRAWL, nm = (x) => (x.you ? 'You' : x.name.split('-')[0]);
    const who = (x) => (x.you ? h('b', { style: { color: 'var(--gold)' } }, 'You') : h('b', { class: 'cls-' + x.cls }, nm(x)));
    p.append(h('div', { class: 'sec-h' }, 'The Bloodsand Brawl', h('small', null, br.phase === 'done' ? (br.champion ? 'champion' : 'finished') : `Round: ${br.round}/${B.rounds}`)));
    const row = (k, v, html) => h('div', { class: 'ai-row' }, h('span', null, k), html ? h('b', { html: v }) : h('b', null, v));
    if (br.phase === 'done') {
      const out = br.results.length;
      p.append(h('div', { class: 'ai-box' },
        row('Result', br.champion ? 'Bloodsand Champion' : `Out in round ${out}`),
        row('Rounds won', `${br.wins}/${B.rounds}`),
        br.reward.money ? row('Money', moneyHtml(br.reward.money), true) : null,
        br.reward.xp ? row('Experience', br.reward.xp.toLocaleString() + ' XP') : null,
        br.reward.marks ? row('Mentor Marks', '+' + br.reward.marks) : null));
      if (br.chest) {
        p.append(h('div', { class: 'sec-h' }, 'The Bloodsand chest', h('small', null, 'take one')));
        const list = h('div', { class: 'list' });
        br.chest.forEach((it, i) => list.append(h('button', { class: 'row', onclick: () => showDialog([itemTip(it), h('button', { class: 'btn wide', style: { marginTop: '8px' }, onclick: () => { closeDialog(); G.brawlTakeChest(i); renderAll(); } }, 'Take this one')], true) },
          h('div', { class: 'ic' }, itemIcon(it)), h('div', { class: 't' }, h('b', { class: 'q' + it.q }, it.name), h('small', null, gearTag(it))))));
        p.append(list, h('p', { class: 'ai-note' }, 'Tap one to see it. The other two stay in the chest.'));
      } else if (br.champion && !G.brawlChestOpen()) p.append(h('p', { class: 'ai-note' }, 'The chest pays once a day: it opens for you again tomorrow.'));
      p.append(h('button', { class: 'btn wide', disabled: !!br.chest, onclick: () => { G.leaveBrawl(); renderAll(); } }, br.chest ? 'Take something from the chest first' : 'Leave the pit'));
    } else {
      const foe = G.brawlOpponent();
      if (foe) {
        p.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('portrait', looks(foe)))),
          h('div', { class: 't' }, h('b', null, 'Next: ', who(foe)), h('small', null, `${foe.level} ${D.RACES[foe.race] ? D.RACES[foe.race].name + ' ' : ''}${D.CLASSES[foe.cls].name}`))));
        p.append(h('button', { class: 'btn wide', onclick: () => { G.brawlFight(); renderAll(); } }, `Fight round ${br.round}`));
        p.append(h('div', { class: 'ai-box' }, row(`Win round ${br.round}`, payText(br.round), true)));
      }
      // this round's pairs, then what earlier rounds settled
      const pairs = h('div', { class: 'brawl-pairs' });
      const side = (x, cls) => h('div', { class: 'side' + (cls || '') }, who(x), h('small', null, `${x.you ? P.level : x.level} ${D.CLASSES[x.you ? P.cls : x.cls].name}`));
      for (let i = 0; i < br.slots.length; i += 2) { const a = br.slots[i], b = br.slots[i + 1]; pairs.append(h('div', { class: 'brawl-pair' + (a.you || b.you ? ' you' : '') }, side(a), h('span', { class: 'vs' }, 'vs'), side(b, ' r'))); }
      p.append(h('div', { class: 'sec-h' }, `Round ${br.round}`, h('small', null, `${br.slots.length} fighters left`)), pairs);
      br.results.forEach((res, r) => p.append(h('div', { class: 'sec-h' }, `Round ${r + 1}`, h('small', null, 'settled')), h('div', { class: 'ai-box' }, ...res.map((x) => h('div', { class: 'ai-row' }, h('span', null, `${x.a === P.name ? 'You' : x.a.split('-')[0]} vs ${x.b === P.name ? 'You' : x.b.split('-')[0]}`), h('b', null, (x.w === P.name ? 'You' : x.w.split('-')[0]) + ' won'))))));
      p.append(h('p', { class: 'ai-note' }, 'Other pairs fight at the same time. Full health each round.'));
    }
  }
  function renderPanel() {
    const S = G.S, P = S.player, p = els.panel;
    // a fight: built aside and kept when it draws the same as last time (the units are the same objects all
    // fight, so the old rows' taps still act on the right enemy). frame() paints health and buffs into the live rows, so
    // the comparison is with the last build, and the party bars' health (also painted by frame()) is left out of it
    if (G.fight) {
      const tmp = document.createElement('div'); if (S.run) runFightPanel(tmp); else fightPanel(tmp);
      const key = tmp.innerHTML.replace(/(data-pf="[^"]*">)[\s\S]*?(<\/div>)/g, '$1$2');
      if (p._fight === G.fight && p._fk === key && p.firstChild) return;
      p._fight = G.fight; p._fk = key; p.replaceChildren(...tmp.childNodes); markTargets(); return;
    }
    p._fk = null;
    const scroll = p.scrollTop;
    p.innerHTML = '';
    if (S.run) { runPanel(p); p.scrollTop = scroll; return; }
    if (S.bg && !G.fight) { bgPanel(p); p.scrollTop = scroll; return; }
    if (S.brawl && !G.fight) { brawlPanel(p); p.scrollTop = scroll; return; }
    if (P.ghostUntil) { p.append(h('div', { class: 'sec-h' }, 'Spirit')); p.append(h('p', null, 'Your spirit is returning to your body. You will come back with half health.')); return; }
    if (P.travel) {
      p.append(h('div', { class: 'sec-h' }, 'On the road'), ...[tripParty()].filter(Boolean),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => openProfessions() }, 'Craft'), h('button', { class: 'btn', onclick: () => { openSocial('chat'); setChatTab('requests'); } }, 'Chat')), // the trip's time is yours to use (#117)
        h('button', { class: 'btn alt wide', onclick: () => G.cancelTravel() }, `Cancel travel · stay in ${D.PLACES[P.place].name}`));
      tip('travel'); taskCards(p); tracker(p); return;
    }
    if (S.queue) {
      p.append(h('div', { class: 'row', style: { gridTemplateColumns: '34px 1fr auto' } },
        h('div', { class: 'ic' }, img(art('icon', 'hearthstone'))),
        h('div', { class: 't' }, h('b', null, 'In queue: ' + D.ACTIVITIES[S.queue.act].name), h('small', { id: 'q-time' }, 'Waiting...')),
        S.queue.popped ? h('button', { class: 'chip gold', onclick: () => showPop(S.queue) }, 'Open') : h('button', { class: 'chip', onclick: () => G.leaveQueue() }, 'Leave'))); // a closed pop comes back here (#325)
    }
    const place = D.PLACES[P.place];
    const mobs = G.placeMobs();
    taskCards(p);
    if (P.place === G.BRAWL.place) brawlCard(p);
    if (S.wparty) p.append(partyStrip());
    // one list, no tabs (v10.21): what you can do here, in order: your quests, then enemies or people
    // first (people first in a town)
    const body = h('div', { class: 'pbody here-list' });
    p.append(body);
    hereList(body, place, mobs);
    fitPeople(p);
    p.scrollTop = scroll;
    // the bar folding or a phone turning changes the room there is: fit again
    if (!p._ro && window.ResizeObserver) { p._ro = new ResizeObserver(() => { if (p._fitH && Math.abs(p.clientHeight - p._fitH) > 2 && p.querySelector('.here-list')) renderPanel(); }); p._ro.observe(p); }
  }
  // a request you accepted stays in view: who, what, where, and a way to get there
  function taskCards(p) {
    if (!window.SOC) return;
    const P = G.S.player;
    for (const m of SOC.activeTasks().slice(0, 2)) {
      const a = m.act, b = G.S.bots.find((x) => x.id === a.bot), who = b ? b.name : m.from;
      const here = P.place === a.place || (P.travel && P.travel.to === a.place);
      const Pl = D.PLACES[a.place];
      let title, what;
      if (a.kind === 'help_kill') { title = `Helping ${who}`; what = `Kill ${D.MOBS[a.mob].name}: ${Math.min(a.got, a.n)}/${a.n}`; }
      else { const Q = D.QUESTS[a.qid]; title = `Teaming up with ${who}`; what = Q ? `"${Q.name}"` : 'your quest'; }
      const where = P.place === a.place ? 'here' : `at ${Pl.name}${Pl.zone && Pl.zone !== (D.PLACES[P.place] || {}).zone ? ', ' + Pl.zone : ''}`;
      const mins = Math.max(1, Math.floor((a.until - Date.now()) / 60000)); // rounded as the chat line's "19m" (#341)
      p.append(h('div', { class: 'task' },
        h('button', { class: 'task-b', onclick: () => msgDialog(m) },
          h('div', { class: 'ic mob' }, img(a.mob ? mobArt(a.mob) : art('icon', 'chest_box'))),
          h('div', { class: 't' }, h('b', null, title), h('span', null, what), h('small', null, `${where} · ${mins} min left`))),
        here ? null : h('button', { class: 'chip gold', onclick: () => routeDialog(a.place) }, 'Go')));
    }
  }
  function partyStrip() {
    const S = G.S;
    const strip = h('div', { class: 'pstrip' }, h('span', { class: 'pstrip-l' }, 'Party'));
    for (const m of S.wparty.members) {
      const st = E.statsFor(m); const hp = m.hp == null ? st.maxHp : m.hp;
      strip.append(holdCard(h('button', { class: 'pmini', onclick: () => { const d = h('div'); partyBlock(d); showDialog([d], true); } },
        h('b', { class: 'cls-' + m.cls }, m.name.split('-')[0]), h('div', { class: 'bar thin' }, h('i', { style: { width: Math.max(0, hp / st.maxHp * 100) + '%', background: 'var(--hp)' } }))), m)); // held: their card (#310)
    }
    return strip;
  }
  // only what you can act on here, so it fits the screen without scrolling: the roads are behind Travel on the world, the ore
  // and herbs are in the world itself, and the rest of your quests are in the log
  function hereList(b, place, mobs) {
    const P = G.S.player;
    questStrip(b, mobs);
    lessonStrip(b);
    const ready = G.myBounties().filter((x) => x.complete && x.hub === P.place);
    if (ready.length) b.append(h('div', { class: 'btn-row' }, ...ready.map((x) => h('button', { class: 'btn', onclick: () => { G.turnInBounty({ id: x.id }); renderPanel(); } }, `Hand in: ${D.MOBS[x.mob].name}`))));
    lwLightCard(b); // Lanternwake's Light the Way
    lnCard(b); // Longnight's daily, where you are
    const foe = G.intruderHere(); // an enemy player: above everything else to fight, in a town too
    if (foe) b.append(h('button', { class: 'erow foe', onclick: () => confirmAttack(foe) }, h('div', { class: 'erow-main' },
      h('div', { class: 'ic mob' }, img(art('portrait', looks(foe)))),
      h('div', { class: 't' }, h('b', null, h('span', { style: { color: conColor(foe.level) } }, foe.level + ' '), foe.name), h('small', { style: { color: '#ff6a5a' } }, `Enemy ${D.CLASSES[foe.cls].name}`))),
      h('span', { class: 'erow-act' }, 'Attack')));
    const people = () => peopleTab(b, place), fights = () => fightTab(b, place, mobs);
    // a request you accepted, here: the enemies come first even in a town
    const task = window.SOC && SOC.activeTasks().some((m) => m.act.place === P.place);
    if (place.safe && !task) { people(); fights(); } else { fights(); people(); }
  }
  // the list never needs a scroll for its people: whoever doesn't fit goes behind "+N more" in the People heading. The
  // townspeople go first, then the quest givers from the end, so a hand-in is the last thing to leave the screen
  function fitPeople(p) {
    p._fitH = p.clientHeight; if (!p._fitH) return;
    const over = () => p.scrollHeight > p.clientHeight + 1, head = p.querySelector('.ppl-h'); if (!head || !over()) return;
    const grids = [p.querySelector('.here-list > .pgrid'), p.querySelector('.here-list > .mgrid')].filter(Boolean), out = [];
    for (const g of grids) { while (over() && g.lastElementChild) { const el = g.lastElementChild; el.remove(); out.unshift(el); if (!g.children.length) g.remove(); } }
    if (!out.length) return;
    head.insertBefore(h('button', { class: 'near more', onclick: () => {
      const all = h('div', { class: 'pgrid two' }, ...out);
      all.addEventListener('click', (e) => { if (e.target.closest('button')) closeDialog(); }, true); // before the tile opens its own screen
      showDialog([h('h3', null, 'People'), all], true);
    } }, `+${out.length} more ›`), head.children[0] || null);
  }
  // your quests in two lines at most: the one that just moved, then ready to hand in, then what you can do here
  function questStrip(b, mobs) {
    const P = G.S.player, keys = new Set(mobs.map((m) => m.key)), L = [];
    for (const qid of Object.keys(P.quests)) {
      const Q = D.QUESTS[qid], fresh = !!(ui.flashQ && ui.flashQ.qid === qid && Date.now() - ui.flashQ.at < 2500);
      if (G.questState(qid) === 'complete') { const at = npcPlace(Q.turnin); L.push({ fresh, done: true, rank: at === P.place ? 0 : 2, name: Q.name, val: at === P.place ? `See ${D.NPCS[Q.turnin].name}` : at ? `Return to ${D.PLACES[at].name}` : 'Complete' }); continue; }
      const open = G.questProgress(qid).filter((x) => x.have < x.n); if (!open.length) continue;
      const isHere = (x) => (x.o.type === 'kill' && keys.has(x.o.mob)) || (x.o.type === 'collect' && ([...keys].some((k) => (D.MOBS[k].qdrops || []).some((d) => d[0] === x.o.item)) || G.objHint(x.o) === 'Collect them here'));
      const pr = open.find(isHere) || open[0];
      L.push({ fresh, rank: open.some(isHere) ? 1 : 3, name: pr.label, val: `${pr.have}/${pr.n}` });
    }
    for (const x of G.myBounties()) if (!(x.complete && x.hub === P.place)) L.push({ rank: x.complete ? 2 : keys.has(x.mob) ? 1 : 3, done: x.complete, name: `Bounty: ${D.MOBS[x.mob].name}`, val: x.complete ? `Return to ${x.hubName}` : `${x.prog}/${x.n}` });
    if (!L.length) { // no quests and nobody here to give one: one line that opens the log, which lists where they are
      if (!Object.keys(P.quests).length && !D.PLACES[P.place].npcs.some((n) => npcOn(n) && G.npcMarker(n) === '!')) b.append(h('button', { class: 'qstrip', onclick: () => openQuests() }, h('div', { class: 'qs' }, h('span', null, 'No quests'), h('b', null, 'Find quests ›'))));
      return;
    }
    L.sort((x, y) => (y.fresh - x.fresh || 0) || x.rank - y.rank);
    b.append(h('button', { class: 'qstrip', 'aria-label': 'Open the Quest Log', onclick: () => openQuests() },
      h('div', { class: 'qs-l' }, ...L.slice(0, 2).map((x) => h('div', { class: 'qs' + (x.done ? ' done' : '') + (x.fresh ? ' flash' : '') }, h('span', null, x.name), h('b', { class: 'tnum' }, x.val)))),
      L.length > 2 ? h('small', { class: 'tnum' }, `+${L.length - 2}`) : null));
  }
  // ---------- the Handbook (src/data/handbook.js): one lesson at a time under your quests, all of them in Quests → Handbook
  const lessonsOn = () => !tipState().off;
  // New: brought by a version later than the first one with a Handbook on this device, until it is opened or done. So a
  // player who skips updates still sees it, and a new player isn't shown sixty "New" lessons.
  const verNum = (v) => { const [a, b] = String(v).split('.').map((x) => parseInt(x, 10) || 0); return a * 1000 + b; };
  function lessonsFrom() { const s = tipState(); if (!s.hbFrom && window.UPD) { s.hbFrom = UPD.current(); saveTips(s); } return s; }
  const newLesson = (l) => { if (!l.since) return false; const s = lessonsFrom(); return !!s.hbFrom && verNum(l.since) > verNum(s.hbFrom) && !(s.hbSeen || []).includes(l.id) && !G.lessonDone(l.id); };
  const nextLesson = () => G.lessonNext(newLesson);
  const myLessons = () => Object.values(D.LESSON).filter(G.lessonMine);
  const doneLessons = () => { const d = G.account().handbook || {}; return myLessons().filter((l) => d[l.id]).length; };
  function lessonStrip(b) {
    lessonsFrom(); const L = lessonsOn() && nextLesson(); if (!L) return;
    b.append(h('button', { class: 'qstrip hb', 'aria-label': `Lesson: ${L.name}`, onclick: () => openLesson(L.id) },
      h('div', { class: 'qs-l' }, h('div', { class: 'qs' }, h('span', null, newLesson(L) ? 'New: ' + L.name : L.name), h('b', { class: 'tnum' }, L.n ? `${G.lessonHave(L.id)}/${L.n}` : 'Lesson ›')))));
  }
  function openLesson(id) {
    const L = D.LESSON[id], n = L.n || 1, have = G.lessonHave(id), done = G.lessonDone(id);
    if (newLesson(L)) { const s = tipState(); s.hbSeen = (s.hbSeen || []).concat([id]); saveTips(s); if (ui.sheet === 'quests') ui.sheetFn(); }
    showDialog([h('h3', null, L.name), h('p', null, L.text),
      h('div', { class: 'ai-box' }, h('div', { class: 'ai-row' }, h('span', null, L.task), h('b', { class: 'tnum' + (done ? ' gold' : '') }, done ? 'Done' : `${have}/${n}`)),
        h('div', { class: 'ai-row' }, h('span', null, 'Reward'), h('b', { html: moneyHtml(L.pay, false, true) })),
        L.lvl > G.S.player.level && !done ? h('div', { class: 'ai-row' }, h('span', null, 'From'), h('b', null, `Level ${L.lvl}`)) : null),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); lessonShow(id); } }, 'Show me'),
        !done && !L.quiet && !(G.S.player.hbSkip || {})[id] ? h('button', { class: 'btn alt', onclick: () => { G.lessonSkip(id); closeDialog(); renderSoon(); } }, 'Skip') : null, h('button', { class: 'btn alt', onclick: closeDialog }, 'Close'))], true);
  }
  // "Show me" opens the screen the lesson is about, or the way to the nearest place that has it
  function lessonShow(id) {
    const P = G.S.player, here = D.PLACES[P.place];
    if (G.fight) return toast('Finish the fight first.');
    if (G.S.run) return toast('Finish the run first.');
    if (P.travel) return toast('You are already on the road.');
    const near = (test, npc) => { const t = G.nearestWhere(test); if (t) routeDialog(t.place, npc && D.PLACES[t.place].npcs.find((k) => npc.test(k))); else toast('No way there from here.'); };
    const person = (re, open) => (here.npcs.some((k) => re.test(k)) ? open() : near((p) => (p.npcs || []).some((k) => re.test(k)), re));
    const npc = (re) => person(re, () => openNpc(here.npcs.find((k) => re.test(k))));
    const players = () => { const near = B.onlineIn(G.S, P.place, new Date()); if (near.length) playersHere(near); else toast('Nobody is here now. Try a town.'); };
    const shop = () => (here.vendor ? openVendor(here.vendor) : near((p) => p.vendor));
    const log = (tab) => { ui.questTab = tab; openQuests(); };
    const fight = () => { if (!G.placeMobs().length) return near((p) => (p.mobs || []).length && !p.safe && p.lvl[0] <= P.level); closeSheet(); renderPanel(); const e = document.querySelector('.panel .erow, .panel .etile'); if (e) { e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 2400); } };
    const go = {
      fight, ability: fight,
      quest_take: () => { const k = here.npcs.find((x) => npcOn(x) && G.npcMarker(x) === '!'); if (k) openNpc(k); else log('new'); },
      quest_done: () => { const q = Object.keys(P.quests).find((x) => G.questState(x) === 'complete'), at = q && npcPlace(D.QUESTS[q].turnin); if (at === P.place) openNpc(D.QUESTS[q].turnin); else if (at) routeDialog(at, D.QUESTS[q].turnin); else log(Object.keys(P.quests).length ? 'quests' : 'new'); },
      equip: openBags, sell: () => { shop(); if (here.vendor) { ui.vendTab = 'sell'; ui.sheetFn(); } }, buy: shop, travel: openTravel, waystone: openTravel,
      bank: () => { ui.bankTab = 'char'; person(/^banker_/, openBank); }, auction: () => person(/^auctioneer_/, openAuction),
      repair: () => shop(), abank: () => { ui.bankTab = 'acct'; person(/^banker_/, openBank); }, mail: openMail, lock: openBags,
      pull: fight, glow: fight, pet: fight, potion: () => (G.potionNext() ? fight() : person(/^auctioneer_/, openAuction)), talent: openTalents, bar: openBarEditor, rehearse: openRehearsal,
      party: () => players(), duel: () => players(), route: () => openMap(), bounty: WEEK_GO.bounty, bounty_done: WEEK_GO.bounty, guild: () => openSocial('guild'), request: () => { openSocial('chat'); setChatTab('requests'); }, mount: () => npc(/^stable_/),
      prof: () => { const t = G.nearestTrainer(); if (!t) toast('No way there from here.'); else if (t.place === P.place) openNpc(t.npc); else routeDialog(t.place, t.npc); },
      gather: () => (G.placeNodes().length ? closeSheet() : near((p) => p.lvl && p.lvl[0] <= P.level && p.lvl[1] >= P.level - 6 && !p.safe)),
      craft: openProfessions, cook: () => { ui.profTab = 'cooking'; openProfessions(); }, fish: () => (D.waterTier(P.place) ? closeSheet() : near((p, k) => D.waterTier(k))),
      dungeon: WEEK_GO['lfg:dungeon'], redbar: WEEK_GO['lfg:dungeon'], heal: WEEK_GO['lfg:dungeon'], roll: WEEK_GO['lfg:dungeon'], pace: WEEK_GO['lfg:dungeon'], roulette: WEEK_GO['lfg:you'], help: WEEK_GO['lfg:you'],
      war: openWarMode, bg: () => { ui.gfTab = 'pvp'; openSocial('group'); }, brawl: WEEK_GO.brawl, lore: () => openLore(), look: openWardrobe, companion: openCompanions, legend: openLegends, title: openTitles, trophy: openTrophies, finest: openFinest,
      week: openThisWeek, trial: WEEK_GO['lfg:trials'], raid: WEEK_GO['lfg:raid'], hard: WEEK_GO['lfg:raid'], upgrade: () => openHero('char'), reforge: () => openHero('char'), marks: () => npc(/^mentor_/), renown: () => npc(/^mentor_/),
    }[id];
    if (go) go();
  }
  // the chapters as tiles, each opening its own lessons: more chapters never make either page scroll
  function handbookTab(b) {
    const d = G.account().handbook || {}, lvl = G.S.player.level, c = D.HANDBOOK.find((x) => x.id === ui.bookCh);
    const mine = (x) => x.lessons.filter(G.lessonMine), did = (x) => mine(x).filter((l) => d[l.id]).length;
    if (!c) {
      const grid = h('div', { class: 'jr-tiles hb-tiles' }), next = nextLesson(), pg = pageOf('hb', D.HANDBOOK, 12);
      for (const x of pg.items) {
        const n = mine(x).length, got = did(x), from = Math.min(...mine(x).map((l) => l.lvl));
        grid.append(h('button', { class: 'jr-tile' + (got === n ? ' done' : '') + (next && x.lessons.includes(next) ? ' next' : ''), onclick: () => { ui.bookCh = x.id; ui.sheetFn(); }, 'aria-label': `${x.name}, ${got}/${n}` },
          h('span', { class: 'jr-ic' }, img(art('icon', x.icon))), h('b', null, x.name), h('span', { class: 'jr-n tnum' }, mine(x).some(newLesson) ? 'New' : got === n ? 'Done' : !got && from > lvl ? `Level ${from}` : `${got}/${n}`)));
      }
      put(b, grid, pg.bar);
    } else {
      const list = h('div', { class: 'list' }), pg = pageOf('hb_' + c.id, mine(c).sort((x, y) => newLesson(y) - newLesson(x)), 7); // new ones first, seven to a page
      b.append(h('div', { class: 'sec-h' }, h('button', { class: 'chip', onclick: () => { ui.bookCh = null; ui.sheetFn(); } }, '‹ Chapters'), c.name, h('small', { class: 'tnum' }, `${did(c)}/${mine(c).length}`)), list);
      if (pg.bar) b.append(pg.bar);
      for (const l of pg.items) {
        const done = !!d[l.id], low = !done && l.lvl > lvl;
        list.append(h('button', { class: 'row so-row hb-row' + (done ? ' done' : ''), onclick: () => openLesson(l.id) },
          h('div', { class: 'ic' }, h('span', { class: 'hb-box' }, done ? '✓' : '')),
          h('div', { class: 't' }, h('b', null, l.name), h('small', null, low ? `From level ${l.lvl}` : l.task + (l.n && !done ? `: ${G.lessonHave(l.id)}/${l.n}` : ''))),
          h('div', { class: 'r' }, done ? 'Done' : newLesson(l) ? 'New ›' : l.quiet ? 'Optional ›' : '›')));
      }
      return;
    }
    const on = lessonsOn();
    b.append(h('button', { class: 'btn alt wide', onclick: () => { const s = tipState(); s.off = on; saveTips(s); ui.sheetFn(); renderSoon(); } }, on ? 'Hide lessons and tips' : 'Show lessons and tips'));
  }
  // what a road leads to for you: a quest to hand in, something your quests need, or new quests
  function roadMark(to) {
    const pl = D.PLACES[to], P = G.S.player, need = questMobKeys();
    if (Object.keys(P.quests).some((q) => G.questState(q) === 'complete' && npcPlace(D.QUESTS[q].turnin) === to) || G.myBounties().some((x) => x.complete && x.hub === to)) return 'Hand in';
    if ((pl.mobs || []).some((m) => need.has(m[0])) || (pl.gather && P.quests[pl.gather.quest] && G.questState(pl.gather.quest) !== 'complete')) return 'Your quest';
    if (pl.npcs.some((n) => npcOn(n) && G.npcMarker(n) === '!')) return 'New quests';
    return null;
  }
  // Travel, from the button on the world: the roads out, the Waystone and the map
  function openTravel() {
    const P = G.S.player, place = D.PLACES[P.place];
    if (G.fight) return toast('Finish the fight first.');
    if (P.travel) return toast('You are already on the road.');
    const go = (fn) => () => { closeDialog(); fn(); };
    const roads = Object.keys(place.links).map((to) => ({ to, foe: G.enemyTown(to), mark: roadMark(to), secs: G.travelSecs(P.place, to) })).sort((x, y) => x.foe - y.foe || !x.mark - !y.mark || x.secs - y.secs);
    const grid = h('div', { class: 'tgrid' });
    for (const { to, foe, mark, secs } of roads) {
      const pl = D.PLACES[to], via = place.via && place.via[to];
      grid.append(h('button', { class: 'troad' + (mark && !foe ? ' mark' : ''), disabled: foe, onclick: go(() => G.travelTo(to)) }, h('b', null, pl.name), h('span', { class: 'tnum' }, secs + 's'),
        h('small', { class: foe ? 'bad' : '' }, foe ? 'Enemy town' : [mark, via || (pl.zone !== place.zone ? pl.zone : null)].filter(Boolean).join(' · ') || `Level ${pl.lvl[0]}–${pl.lvl[1]}`)));
    }
    const hs = (P.hearthAt || 0) - now(), home = P.place === P.bind; // a disabled button says why (#169)
    showDialog([h('h3', null, 'Travel'), grid, h('div', { class: 'btn-row' },
      h('button', { class: 'btn alt', disabled: hs > 0 || home, onclick: go(() => G.hearth()) }, 'Waystone', h('small', null, hs > 0 ? Math.ceil(hs / 60000) + 'm' : home ? "You're home" : D.PLACES[P.bind].name)),
      h('button', { class: 'btn alt', onclick: go(() => openMap()) }, 'Map', h('small', null, 'Everywhere')))], true);
  }
  const travelBtn = () => { const S = G.S; return h('button', { class: 'travel-btn', hidden: !!(G.fight || S.run || S.bg || S.brawl || S.player.travel || S.player.ghostUntil), onclick: (e) => { e.stopPropagation(); openTravel(); } }, 'Travel'); };
  function fightTab(b, place, mobs) {
    const P = G.S.player, Cl = D.CLASSES[P.cls];
    // pets and demons, compact
    if (P.cls === 'hunter' || Cl.pets) {
      const row = h('div', { class: 'chips' });
      if (P.cls === 'hunter') {
        if (P.pet) row.append(h('button', { class: 'chip' + (P.pet.hp === 0 ? ' gold' : ''), onclick: () => { if (P.pet.hp === 0) G.summon('beast'); } }, h('span', { style: { color: '#9fd6ff' } }, P.pet.name), h('small', null, P.pet.hp === 0 ? 'Dead · tap to revive' : 'Pet')));
        const tames = P.level >= D.PETS.beast.lvl ? mobs.filter((x) => G.tamable(x)).slice(0, 3) : [];
        // one button, so the pets never take a second row: which beast, in a dialog
        if (tames.length) row.append(h('button', { class: 'chip', onclick: () => showDialog([h('h3', null, 'Tame a beast'), P.pet ? h('p', null, `Taming another replaces ${P.pet.name}.`) : null, // #38
          h('div', { class: 'chips' }, ...tames.map((m) => h('button', { class: 'chip', onclick: () => { closeDialog(); G.tame(m.id); } }, D.MOBS[m.key].name, h('small', null, 'Level ' + m.level))))], true) }, 'Tame a beast', h('small', null, `${tames.length} here`)));
        if (P.level < D.PETS.beast.lvl && !P.pet) row.append(h('div', { class: 'people' }, 'At level 10 you can tame a beast.'));
      } else for (const type of Cl.pets) {
        const Pd = D.PETS[type]; const have = P.pet && P.pet.type === type && P.pet.hp !== 0; const can = G.canSummon(type);
        row.append(h('button', { class: 'chip' + (have ? ' gold' : ''), disabled: !can && !have, onclick: () => { if (!have) G.summon(type); } }, have ? `${P.pet.name}` : 'Summon ' + Pd.name, h('small', null, have ? Pd.name : can ? Math.round(Pd.cost * 100) + '% mana' : 'Level ' + Pd.lvl)));
      }
      b.append(row);
    }
    if (place.gather && P.quests[place.gather.quest] && G.questState(place.gather.quest) !== 'complete') {
      const W = G.S.world[P.place]; const n = W ? W.nodes.n : 4;
      b.append(h('button', { class: 'chip gold', 'data-collect': '', disabled: !n, onclick: () => G.gather() }, 'Collect ' + place.gather.label, h('small', null, n ? n + ' nearby' : 'More soon')));
    }
    if (!mobs.length) { fishChip(b); if (!place.safe) b.append(h('div', { class: 'people' }, 'Nothing to fight here right now.')); return; }
    const needKeys = questMobKeys();
    // one row per kind of enemy, all the same width (v10.21): its levels, how many, what they are doing, Attack and Pull
    const kinds = new Map();
    for (const m of mobs.slice().sort((a, c) => rankMob(a) - rankMob(c))) { if (!kinds.has(m.key)) kinds.set(m.key, []); kinds.get(m.key).push(m); }
    const list = h('div', { class: 'elist' + (kinds.size > 2 ? ' two' : ''), id: 'mob-list' }); // three kinds or more: two equal columns, so six still fit
    for (const [key, ms] of [...kinds].slice(0, 8)) {
      const M = D.MOBS[key];
      const alive = ms.filter((m) => m.state === 'alive'), first = alive[0];
      const lv = ms.map((m) => m.level), lo = Math.min(...lv), hi = Math.max(...lv);
      const lvT = (lo === hi ? String(lo) : `${lo}–${hi}`) + (M.elite ? '+' : '');
      const busy = ms.filter((m) => m.state === 'tapped' || m.state === 'fight').length, dead = ms.filter((m) => m.state === 'dead').length;
      const tapped = ms.find((m) => m.state === 'tapped');
      const bits = [];
      if (needKeys.has(key)) bits.push('◆ Quest');
      if (M.elite) bits.push('Elite'); else if (M.named) bits.push('Rare');
      if (!alive.length) bits.push(busy ? (tapped ? `Fighting ${tapped.by}` : 'In combat') : 'Respawning'); /* how many are ready: the ×N on the name */
      if (alive.length && busy) bits.push(`${busy} fighting`);
      if (!alive.length && dead && busy) bits.push(`${dead} respawning`);
      const pack = first ? G.packFor(first.id) : null;
      const row = h('div', { class: 'erow' + (first ? '' : ' off') + (needKeys.has(key) ? ' quest-mob' : '') },
        h('button', { class: 'erow-main', 'data-mob': first ? first.id : ms[0].id, disabled: !first, onclick: () => first && G.engage(first.id) },
          h('div', { class: 'ic mob' }, img(mobArt(key))),
          h('div', { class: 't' }, h('b', null, h('span', { style: { color: conColor(hi) } }, lvT + ' '), M.name, alive.length > 1 ? h('span', { class: 'cnt tnum' }, ' ×' + alive.length) : null),
            h('small', { class: tapped && !alive.length ? 'cls-' + tapped.byCls : '' }, bits.join(' · ') || (kinds.size > 2 ? '' : 'Tap to attack')))),
        pack ? h('button', { class: 'erow-act pack', 'data-pack': first.id, 'aria-label': `Pull the group: ${pack.length} ${M.name}`, onclick: () => G.engage(first.id, null, true) }, h('small', null, 'Pull'), h('b', { class: 'tnum' }, pack.length)) : null);
      list.append(row);
    }
    if (kinds.size > 8) list.append(h('div', { class: 'people' }, `${kinds.size - 8} more kinds of enemy further off.`));
    b.append(list);
    fishChip(b);
  }
  function peopleTab(b, place) {
    const S = G.S, P = S.player;
    const here = h('div', { class: 'mgrid' }), rest = h('div', { class: 'pgrid' }); // something for you: a card; everyone else: a small tile
    // v10.1.1: the hub's bounty board comes first, marked like a quest giver (! to take, ? to hand in)
    const boardHere = G.isHub(P.place) && G.bounties(P.place).length;
    if (boardHere) {
      const mk = G.bountyMarker(P.place), open = G.bounties(P.place).filter((x) => G.bountyState(x) === 'available').length;
      const ready = G.bounties(P.place).filter((x) => G.bountyState(x) === 'complete').length;
      here.append(h('button', { class: 'mcard board-card' + (mk === '?' ? ' turnin' : ''), onclick: () => openBountyBoard() },
        h('div', { class: 'ic' }, mk ? qmark(MK_KIND[mk]) : img(art('icon', 'claw'))),
        h('div', { class: 't' }, h('b', { style: { color: '#ffd100' } }, 'Bounty Board'), h('small', null, ready ? `${ready} ready to hand in` : open ? `${open} bount${open === 1 ? 'y' : 'ies'} to take` : 'all taken today'))));
    }
    // someone with a ! or ? first: the people with something for you
    const rankNpc = (n) => { const mk = G.npcMarker(n); return mk === '?' ? 0 : mk === '!' ? 1 : 2; };
    for (const npc of place.npcs.slice().sort((x, y) => rankNpc(x) - rankNpc(y))) {
      if (!npcOn(npc)) continue; // a festival's keeper, outside it
      const N = D.NPCS[npc]; const mk = G.npcMarker(npc);
      const ready = mk === '?' ? G.npcQuests(npc).filter((q) => q.st === 'complete').length : 0;
      if (!mk) { rest.append(h('button', { class: 'ptile', onclick: () => openNpc(npc) }, h('b', null, N.name), h('small', null, N.title))); continue; }
      here.append(h('button', { class: 'mcard' + (ready ? ' turnin' : ''), onclick: () => openNpc(npc) },
        h('div', { class: 'ic' }, mk ? qmark(MK_KIND[mk], null, G.npcMarkMain(npc)) : img(art('icon', N.legend ? 'legend_' + N.legend : npc === place.vendor || npc === place.gearVendor ? 'coin' : 'hearthstone'))),
        h('div', { class: 't' }, h('b', { style: { color: '#ffd100' } }, N.name), h('small', null, ready ? (ready === 1 ? 'Quest ready to hand in' : `${ready} quests ready to hand in`) : [N.title, mk === '!' ? offerLevels(npc) : null]))));
    }
    const partyIds = new Set(((S.wparty && S.wparty.members) || []).map((m) => m.bot.id));
    const near = B.onlineIn(S, P.place, new Date()).filter((x) => !partyIds.has(x.id) && B.factionOf(x) === G.myFaction());
    const any = here.children.length || rest.children.length;
    if (!any && !near.length) return;
    b.append(h('div', { class: 'sec-h ppl-h' }, 'People', near.length ? h('button', { class: 'near', onclick: () => playersHere(near) }, `${near.length} player${near.length > 1 ? 's' : ''} here ›`) : null));
    if (here.children.length) b.append(here);
    if (rest.children.length) b.append(rest);
  }
  // when a clock next changes, as a phrase (#183): 'at midnight', 'at 13:00', 'on Mon 9 Nov' (G.nextChange, G.whenText)
  const clockAt = (kind) => { const w = G.whenText(G.nextChange(kind)); return (w === 'midnight' || w.includes(':') ? 'at ' : 'on ') + w; };
  const untilAt = (kind) => G.whenText(G.nextChange(kind)); // 'until midnight', 'until Mon 9 Nov'
  // a rare hunt that isn't up: still due in this window, or back in the next one
  const huntNext = (key) => { const t = Date.now(), hn = G.huntNow(key, t), P = G.S.player, gone = t >= hn.end || (P.huntKilled && P.huntKilled[key] === hn.w); return gone ? `next window ${G.whenText(G.nextChange('hunt', t), t)}` : `due by ${G.whenText(G.nextChange('hunt', t), t)}`; };
  // a bounty's pay as one line (#184): XP below 60, an extra Mentor Mark at 60
  const bountyPaidText = (rw, money, weekly) => { const pay = G.bountyPay(rw, weekly); return [pay.xp ? `${pay.xp} XP` : null, G.moneyText(money), pay.marks ? `${pay.marks} Mentor Mark${pay.marks === 1 ? '' : 's'}` : null, weekly ? 'bonus gear' : null].filter(Boolean).join(' · '); };
  // the hub's board: 3 daily bounties and 1 weekly, rotating with the real date
  function openBountyBoard() {
    openSheet('bounty', 'Bounty Board', `${D.PLACES[G.S.player.place].name} · new ${clockAt('day')} · weekly ${clockAt('week')} · hold up to 6`, (b) => {
      const P = G.S.player, list = h('div', { class: 'list' });
      for (const bb of G.bounties(P.place)) {
        const st = G.bountyState(bb), rec = (P.bounty || {})[bb.id];
        const label = st === 'available' ? 'Take' : st === 'complete' ? 'Hand in' : st === 'done' ? 'Done' : `${rec.prog}/${bb.n}`;
        list.append(h('button', { class: 'row' + (st === 'done' ? ' off' : ''), onclick: () => {
          // a taken bounty opens its detail, a handed-in one says when the next come (#167)
          if (st === 'done') return toast(bb.weekly ? `Handed in this week. A new weekly bounty ${clockAt('week')}.` : `Handed in today. New bounties ${clockAt('day')}.`, true);
          if (st !== 'available' && st !== 'complete') { const x = G.myBounties().find((m) => m.id === bb.id); if (x) return openSheet('quest', `${x.weekly ? 'Weekly bounty' : 'Bounty'}: ${D.MOBS[x.mob].name}`, x.hubName, (bd) => bd.append(...bountyDetail(x))); }
          if (st === 'available') G.acceptBounty(bb); else if (st === 'complete') G.turnInBounty(bb); ui.sheetFn(); renderPanel(); } },
          h('div', { class: 'ic mob' }, img(mobArt(bb.mob))),
          h('div', { class: 't' }, h('b', null, `${bb.weekly ? 'Weekly: ' : ''}${bb.n} ${D.MOBS[bb.mob].name}`), h('small', { style: { whiteSpace: 'normal' } }, bountyPaidText(bb, bb.money, bb.weekly))),
          h('div', { class: 'r' }, h('span', { class: st === 'complete' ? 'pill ready' : 'pill' }, label))));
      }
      b.append(list, h('p', { class: 'ai-note' }, 'Taken bounties track in your Quest Log. Hunt anywhere in this zone, then hand in here.'));
    });
  }
  function playersHere(near) {
    const chips = h('div', { class: 'chips' });
    for (const x of near.slice(0, 40)) chips.append(h('button', { class: 'chip', onclick: () => { closeDialog(); playerCard(x); } }, h('span', { class: 'cls-' + x.cls }, x.name), h('small', null, `${x.level} ${raceClass(x)}`)));
    showDialog([h('h3', null, 'Players here'), h('p', { class: 'dim' }, near.length > 40 ? `40/${near.length} · tap for their card` : `${near.length} · tap for their card`), chips, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Close')]);
  }
  // the level of the quests someone offers, each end in its difficulty colour: ' · Lv 5' or ' · Lv 4-8'
  function offerLevels(npc) {
    const lv = G.npcQuests(npc).filter((q) => q.st === 'available').map((q) => D.QUESTS[q.qid].lvl);
    if (!lv.length) return null;
    const lo = Math.min(...lv), hi = Math.max(...lv), num = (l) => h('span', { style: { color: conColor(l) } }, String(l));
    return h('span', null, ' · Lv ', num(lo), lo === hi ? null : '–', lo === hi ? null : num(hi));
  }
  // ---------- where quest things happen: the map, the quest page, the tracker and the leads all ask here
  // for a quest, only the places in its own region (its giver's or its hand-in's) when it has any there (#598: a dwarf's
  // Tough Wolf Meat listed Halden Abbey, the human start, because wolves drop it there too)
  function objPlaces(o, qid) {
    const all = objPlacesAll(o), Q = qid && D.QUESTS[qid]; if (!Q || all.length < 2) return all;
    const regs = new Set([Q.giver, Q.turnin].map((n) => n && npcPlace(n)).filter(Boolean).map((p) => D.PLACES[p].region));
    const near = all.filter((p) => regs.has(D.PLACES[p].region));
    return near.length ? near : all;
  }
  // the places an objective is done in: a visit's place, where its mob lives or its item drops, where it is gathered
  function objPlacesAll(o) {
    if (o.type === 'visit') return [o.place];
    const col = (k) => (D.MOBS[k] || {}).collector, L = G.S.player.level, tt = G.travelTimes(G.S.player.place); // collectors are spawned, not listed: every place that has them, not grey to you
    if (col(o.mob) || (o.item && Object.keys(D.MOBS).some((k) => col(k) && (D.MOBS[k].qdrops || []).some((d) => d[0] === o.item)))) return Object.keys(D.PLACES).filter((p) => { const pl = D.PLACES[p]; return G.collectorsHere(pl) && pl.lvl[0] >= 30 && L - pl.lvl[0] < 6 && tt[p] != null; }); /* only where every collector pays a note, and only where you can go now (not behind the storm) */
    const drops = (k) => (D.MOBS[k].qdrops || []).some((d) => d[0] === o.item);
    return Object.keys(D.PLACES).filter((p) => { const pl = D.PLACES[p]; return (pl.mobs || []).some((m) => m[0] === o.mob || drops(m[0])) || (pl.named && Object.keys(pl.named).some((k) => k === o.mob || drops(k))) || (pl.gather && pl.gather.item === o.item); });
  }
  const npcPlace = (npc) => Object.keys(D.PLACES).find((p) => D.PLACES[p].npcs.includes(npc));
  // a quest far below you is grey, the same line conColor draws
  const trivialLvl = (lvl) => conColor(lvl) === '#9d9d9d';
  // nearest first: where you stand (or are heading), then by travel time, places you can't reach last
  function byNearness(places) {
    const P = G.S.player, from = P.travel ? P.travel.to : P.place, t = G.travelTimes(from);
    return places.slice().sort((a, b) => (t[a] ?? 1e9) - (t[b] ?? 1e9));
  }
  // 'Tinder Hollow', 'Tinder Hollow or Deepcut Mine', 'Tinder Hollow and 3 more'
  function placeNames(places) {
    const n = places.map((p) => D.PLACES[p].name);
    return n.length <= 2 ? n.join(' or ') : `${n[0]} and ${n.length - 1} more`;
  }
  // Where the next quests are, so running out here never means running out. Grey quests (far below you) don't count;
  // when this region has nothing for your level, the nearest places elsewhere that do.
  function questLeads(b) {
    const P = G.S.player, here = D.PLACES[P.place], region = here.region || 'elwynn';
    const at = {};
    for (const k in D.PLACES) for (const n of (D.PLACES[k].npcs || [])) at[n] = k;
    const places = {}, far = {};
    let nextLvl = 0;
    for (const qid in D.QUESTS) {
      const Q = D.QUESTS[qid], pk = at[Q.giver]; if (!pk) continue;
      const near = (D.PLACES[pk].region || 'elwynn') === region;
      const st = G.questState(qid);
      if (st === 'available' && !trivialLvl(Q.lvl)) { const m = near ? places : far; m[pk] = (m[pk] || 0) + 1; }
      else if (near && st === 'low' && (!nextLvl || Q.lvl - 2 < nextLvl)) nextLvl = Q.lvl - 2;
    }
    const count = (n) => `${n} quest${n > 1 ? 's' : ''}`;
    const others = Object.keys(places).filter((k) => k !== P.place);
    if (!others.length && !places[P.place]) {
      const t = G.travelTimes(P.place);
      const next = Object.keys(far).filter((k) => t[k] != null).sort((x, y) => t[x] - t[y]).slice(0, 3);
      b.append(h('div', { class: 'people' }, (nextLvl ? `No new quests for your level in ${here.zone} until level ${nextLvl}.` : `No quests for your level left in ${here.zone}.`) + (next.length ? ' Try somewhere new:' : ' Hunt, or try the group finder.')));
      if (!next.length) return;
      const chips = h('div', { class: 'chips' });
      for (const k of next) chips.append(h('button', { class: 'chip gold', onclick: () => routeDialog(k) }, D.PLACES[k].name, h('small', null, `${D.PLACES[k].zone} · ${count(far[k])}`)));
      b.append(h('div', { class: 'sec-h' }, 'Quests for your level', h('small', null, 'nearest first')), chips);
      return;
    }
    if (!others.length) return;
    const chips = h('div', { class: 'chips' });
    for (const k of others.sort((x, y) => places[y] - places[x])) {
      const t = here.links && here.links[k];
      chips.append(h('button', { class: 'chip gold', onclick: () => { if (t) { closeSheet(); G.travelTo(k); } else routeDialog(k); } }, D.PLACES[k].name, h('small', null, `${count(places[k])}${t ? ' · ' + t + 's' : ''}`)));
    }
    b.append(h('div', { class: 'sec-h' }, places[P.place] ? 'More quests nearby' : 'Quests for your level', h('small', null, places[P.place] ? '' : 'none left here')), chips);
  }
  const titlesForMe = () => G.titlesForMe(); // its own faction's (a faction's dungeon included), an event's while it runs or once earned
  function rankMob(m) {
    const r = { alive: 0, fight: 1, tapped: 2, dead: 3 }[m.state] || 4;
    return r * 10 + (questMobKeys().has(m.key) ? 0 : (D.MOBS[m.key] || {}).collector ? 1 : 2); // a collector before the normal creatures, so the 12 cards always show it (pre-patch)
  }
  // the monsters your quests still need (an objective you have finished no longer marks its monster) and your accepted tasks
  function questMobKeys() { const out = G.questMobs(); for (const k of (window.SOC ? SOC.taskMobs() : [])) out.add(k); return out; }
  // finished quests first (the ones to hand in), the rest in the order you took them
  const readyFirst = (qs) => qs.filter((q) => G.questState(q) === 'complete').concat(qs.filter((q) => G.questState(q) !== 'complete'));
  const queuedShort = () => { const m = Math.floor((now() - G.S.queue.since) / 60000); return `Queued ${m >= 1 ? m + 'm' : '<1m'}`; };
  // the tracker's "Collect them here": the list, scrolled to the Collect button (#173)
  function goCollect() {
    if (G.fight) return toast('Finish the fight first.');
    renderPanel();
    const b = document.querySelector('[data-collect]'); if (b) { b.scrollIntoView({ block: 'center' }); b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 1200); }
  }
  function tracker(p, all) {
    const P = G.S.player;
    const qs = readyFirst(Object.keys(P.quests)), bs = G.myBounties();
    if (!qs.length && !bs.length) return;
    const t = h('div', { class: 'tracker' });
    for (const qid of qs.slice(0, all ? 20 : 4)) {
      const st = G.questState(qid), Q = D.QUESTS[qid];
      const fresh = ui.flashQ && ui.flashQ.qid === qid && Date.now() - ui.flashQ.at < 2500;
      t.append(h('div', { class: 'q' + (fresh ? ' flash' : '') }, Q.main ? qmark(st === 'complete' ? 'ready' : 'active', 'tq', true) : null, Q.name + (st === 'complete' ? ' (Complete)' : '')));
      if (st === 'complete') { const at = npcPlace(Q.turnin); t.append(h('div', { class: 'o done' }, `- Return to ${D.NPCS[Q.turnin].name}${at ? ', ' + D.PLACES[at].name : ''}`)); }
      else for (const pr of G.questProgress(qid)) {
        t.append(h('div', { class: 'o tnum' + (pr.have >= pr.n ? ' done' : '') }, `- ${pr.label}: ${pr.have}/${pr.n}`));
        // where it comes from (#173); at the place, gold, and a tap goes to the Collect button
        const hint = pr.have < pr.n && G.objHint(pr.o), here = hint === 'Collect them here';
        if (hint) t.append(h('div', { class: 'o-src' + (here ? ' here' : ''), onclick: here ? (e) => { e.stopPropagation(); goCollect(); } : null }, hint));
      }
    }
    for (const x of bs.slice(0, all ? 6 : Math.max(0, 4 - qs.length))) {
      t.append(h('div', { class: 'q' }, `${x.weekly ? 'Weekly bounty' : 'Bounty'}: ${D.MOBS[x.mob].name}` + (x.complete ? ' (Complete)' : '')));
      t.append(h('div', { class: 'o tnum' + (x.complete ? ' done' : '') }, x.complete ? `- Hand in at ${x.hubName}` : `- ${D.MOBS[x.mob].name}: ${x.prog}/${x.n}`));
    }
    p.append(h('button', { style: { textAlign: 'left' }, onclick: () => openQuests() }, t));
  }
  // the status line between pulls (#159, #178): the waited-for member's name in their class colour, green once everyone
  // is ready; rebuilt only when the text changes, since it is refreshed every frame
  function fillRestLine(el) {
    const x = G.restLineInfo(), text = x ? x.text : '';
    if (el.dataset.text === text) return el;
    el.dataset.text = text; el.classList.toggle('ok', !!(x && x.ok)); el.textContent = '';
    const i = x && x.who ? text.indexOf(x.who.name) : -1;
    if (i < 0) el.textContent = text;
    else el.append(text.slice(0, i), h('span', { class: 'cls-' + x.who.cls }, x.who.name), text.slice(i + x.who.name.length));
    return el;
  }
  // "Healing: you" with the hint under it, or "Healing: Corrime" with the name in their class colour (#156, #178)
  function healLine() {
    const m = G.healPick();
    return m ? ['Healing: ', h('span', { class: 'cls-' + m.cls }, m.name)] : ['Healing: ', h('span', { class: 'heal-you' }, 'you'), h('span', { class: 'heal-hint' }, 'tap a member to heal them')];
  }
  // on the road (#108): who of your party comes along and who stays behind, a line each; null without a party
  function tripParty() {
    const W = G.S.wparty; if (!W) return null;
    const stay = (W.trip && W.trip.stay) || [], names = (l) => l.flatMap((m, i) => [i ? ', ' : '', h('b', { class: 'cls-' + m.cls }, m.name.split('-')[0])]);
    const line = (label, l) => l.length ? h('div', { class: 'ai-row' }, h('span', null, label), h('span', null, ...names(l))) : null;
    return h('div', { class: 'ai-box' }, ...[line('Coming along', W.members.filter((m) => !stay.includes(m.bot.id))), line('Staying here', W.members.filter((m) => stay.includes(m.bot.id)))].filter(Boolean));
  }
  function partyBlock(p) {
    const S = G.S, C = G.fight;
    const pf = h('div', { class: 'pf' + (C ? ' compact' : '') }); // the fight view: two to a row (v10.21)
    for (const m of S.wparty.members) {
      const u = C ? C.allies.find((x) => x.memberRef === m) : null;
      const st = E.statsFor(m); const hp = u ? u.hp : (m.hp == null ? st.maxHp : m.hp);
      const bar = h('div', { class: 'bar hp', 'data-pf': u ? u.uid : '' }, h('i', { style: { width: Math.max(0, hp / st.maxHp * 100) + '%' } }), h('b', { class: 'tnum' }, Math.round(hp)));
      // a tap picks (or, on the picked row, clears) whom heals go to, in a fight or not; redrawing the panel shows .sel at once (#155, #156)
      pf.append(holdCard(h('button', { class: 'pfr' + (u && u.dead ? ' dead' : '') + (G.isHealPick(m) ? ' sel' : ''), onclick: () => { G.pickHeal(m); renderTarget(); markTargets(); renderPanel(); } },
        h('div', { class: 'portrait' }, h('div', { class: 'pclip' }, img(art('portrait', looks(m))))),
        h('div', { class: 'uf-body' }, h('div', { class: 'uf-name cls-' + m.cls }, rankBadge(m), m.name, h('small', { class: 'rc' }, `${m.level} ${raceClass(m)}`)), bar, u ? h('div', { class: 'buffs rowbuffs', 'data-au': u.uid }) : null),
        h('div', { class: 'role' }, m.role === 'tank' ? 'TANK' : m.role === 'healer' ? 'HEAL' : 'DPS')), m));
    }
    const left = Math.max(0, S.wparty.until - Date.now());
    // a player who can heal an ally always sees where heals go, in place of "XP is shared" (#156)
    const heals = G.healsAllies() && !(S.wparty.meet && !C);
    if (C && !heals) p.append(pf);
    else p.append(h('div', { class: 'sec-h' }, 'Party', h('small', { class: heals ? 'heal-to' : null }, heals ? healLine() : S.wparty.meet ? `meeting at ${D.PLACES[S.wparty.place].name}` : `about ${Math.ceil(left / 60000)} min left`)), pf);
    if (!C) p.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => G.leaveParty() }, 'Leave party')));
  }
  // a party frame keeps its tap (who your heals go to); holding it for half a second opens the player card (#84)
  function holdCard(el, who) {
    let t = 0; const stop = () => clearTimeout(t);
    el.addEventListener('pointerdown', () => { stop(); t = setTimeout(() => { el.held = true; playerCard(who); }, 550); });
    for (const e of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(e, stop);
    el.addEventListener('click', (e) => { if (el.held) { el.held = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return el;
  }
  // The player card (#84): who someone on the realm is, from any place you see them. It reads who bots are (#72: stored
  // gear, runs with you, their own story, friends and a rival); it changes nothing about how they play. Every place and
  // item name passes G.nameable at your level. b: a roster bot, or a party/group member (its gear is then the one worn).
  // back: what Close returns to (the group pop, #323); while the card shows, the run waits to pull (G.looking)
  // where someone is, as the card and the friends list say it: here, a place you may be told of, on a break (#321)
  function whereText(live, withMe) {
    const P = G.S.player, d = new Date();
    if (withMe) return G.S.run && D.ACTIVITIES[G.S.run.act] ? D.ACTIVITIES[G.S.run.act].name : 'In your party'; // in a run: the run, not your town (#366)
    if (!G.S.bots.some((x) => x.id === live.id)) return 'Another realm'; // a group-finder player from another realm is never Offline (#366)
    if (live.away > d.getTime()) return `On a break · back in ${Math.max(1, Math.ceil((live.away - d.getTime()) / 86400000))}d`;
    if (!B.isOnline(live, d)) return 'Offline';
    const pl = D.PLACES[B.placeFor(live, d)];
    return pl && G.nameable(pl.name, P.level) ? pl.name : 'Far away';
  }
  function playerCard(who, back) {
    const S = G.S, P = S.player, b = (who && who.bot) || who; if (!b || b.legend || who.legend) return; // a Legend has their own story
    const live = S.bots.find((x) => x.id === b.id) || b, lv = P.level, ok = (t) => G.nameable(t, lv);
    const row = (k, v) => h('div', { class: 'ai-row' }, h('span', null, k), h('b', null, v));
    const ago = (t) => { const m = (Date.now() - t) / 60000; return m < 2 ? 'just now' : m < 60 ? `${Math.floor(m)}m ago` : m < 48 * 60 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; }; // as "back in 3d" reads (#339)
    const role = who.role || b.role;
    // gear: the set they wear in your group, or the one they always wear at their level (#72)
    const ch = who.equip ? who : G.botChar(Object.assign({}, live, { role: role || G.mainRole(live) })); // their main role's gear, as the group finder brings them (#388)
    const withMe = (S.run && S.group && S.group.members.includes(who)) || (S.wparty && S.wparty.members.some((m) => m.bot.id === b.id)); // in your party or group: where you are
    const on = withMe || B.isOnline(live, new Date());
    const parts = [h('div', { class: 'pc-h' }, h('div', { class: 'portrait' }, h('div', { class: 'pclip' }, img(art('portrait', looks(ch))))), h('div', null,
      h('h3', null, rankBadge(b), h('span', { class: 'cls-' + b.cls }, who.name || b.name)), // the name as the party frame shows it, realm and all (#322)
      h('p', null, `Level ${(who.level || b.level)} ${raceClass(b)}${role ? ' · ' + (role === 'tank' ? 'Tank' : role === 'healer' ? 'Healer' : 'Damage') : ''}`))),
      h('div', { class: 'ai-box' }, row('Guild', live.guild >= 0 ? `<${B.GUILDS[live.guild]}>` : 'None'), row('Where', whereText(live, withMe)))];
    // with you: what this character did with them (#72)
    const met = G.metWith(b.id, b), friend = window.SOC && SOC.isFriend(b.id);
    if (met || friend) {
      const A = met && met.where && D.ACTIVITIES[met.where], last = met && met.last ? ago(met.last) : null;
      const rows = [
          met && met.n ? row('Last run', (A && ok(A.name) ? A.name + ', ' : '') + last) : null].filter(Boolean);
      // the counts share one line; whose loot, with the why a tap away (#322)
      const n = (k, v) => h('span', null, k + ' ', h('b', { class: 'tnum' }, String(v)));
      const counts = met ? [met.n ? n('Runs', met.n) : null, met.wipes ? n('Wipes', met.wipes) : null,
        met.ninja ? h('button', { class: 'pc-ninja', onclick: () => toast('They rolled Need on gear for another class and won it.') }, 'Took your loot ', h('b', { class: 'tnum' }, String(met.ninja)), ' ⓘ') : null].filter(Boolean) : [];
      if (counts.length) rows.unshift(h('div', { class: 'pc-n' }, ...counts));
      parts.push(h('div', { class: 'sec-h' }, 'With you', friend ? h('small', { class: 'gold' }, 'Friend') : null), rows.length ? h('div', { class: 'ai-box' }, ...rows) : null); // no empty box (#370)
    }
    // ten slots as Hero shows yours; a tap opens the piece, Back returns. Someone else's gear: no can't-use badge (#322)
    const cap = (ch.level || 0) >= D.LEVEL_CAP, theirIP = cap ? G.avgItemPower(ch.equip) : null, self = () => playerCard(who, back);
    const piece = (it) => { showDialog([itemTip(it, null, ch), h('button', { class: 'btn alt wide', onclick: self }, 'Back')], self); G.looking = true; }; // the run still waits (#330)
    parts.push(h('div', { class: 'sec-h' }, 'Gear', theirIP != null ? h('small', null, `Item Power ${theirIP}`) : null), h('div', { class: 'pc-gear' }, ...D.GEAR_SLOTS.map((slot) => {
      const it = ch.equip[slot], short = D.SLOT_LABEL[slot].replace('Main Hand', 'Main'), ip = it && cap ? G.itemPower(it) : null;
      return it ? h('button', { class: 'doll-slot q' + it.q, 'aria-label': `${D.SLOT_LABEL[slot]}: ${it.name}`, onclick: () => piece(it) }, img(art('icon', it.icon)), ip != null ? h('span', { class: 'doll-ip tnum' }, ip) : null, finCrest(finMark(it.id), 'fin-b'))
        : h('div', { class: 'doll-slot empty', role: 'img', 'aria-label': `${D.SLOT_LABEL[slot]}: empty` }, h('span', { class: 'doll-empty' }, short));
    })));
    // their own story, newest first: the last three, the rest a tap away. A clear with the guild named above doesn't name it again
    const theirs = live.guild >= 0 ? ` with <${B.GUILDS[live.guild]}>` : null;
    const story = (live.hist || []).slice().reverse().map((e) => ({ e, t: B.histText(e, lv) })).filter((x) => x.t && ok(x.t)).map((x) => (theirs && x.t.endsWith(theirs) ? { e: x.e, t: x.t.slice(0, -theirs.length) } : x));
    if (story.length) {
      const line = (x) => h('div', { class: 'ai-row' }, h('span', null, x.t), h('b', null, ago(x.e.t))), box = h('div', { class: 'ai-box' }, ...story.slice(0, 3).map(line));
      parts.push(h('div', { class: 'sec-h' }, 'Lately', story.length > 3 ? h('button', { class: 'linkbtn pc-more', onclick: (e) => { e.currentTarget.remove(); box.append(...story.slice(3).map(line)); } }, `${story.length - 3} more`) : null), box);
    }
    // their friends and rival: each opens their own card
    const circle = B.circle(S, live), nm = (x) => h('button', { class: 'chip', onclick: () => playerCard(x, () => playerCard(who, back)) }, h('span', { class: 'cls-' + x.cls }, x.name));
    if (circle.pals.length || circle.rival) parts.push(h('div', { class: 'sec-h' }, 'Their people'), h('div', { class: 'chips' },
      ...circle.pals.filter(Boolean).map((x, i) => (i ? nm(x) : h('span', { class: 'pc-who' }, h('small', null, 'Friends:'), nm(x)))), circle.rival ? h('span', { class: 'pc-who' }, h('small', null, 'Rival:'), nm(circle.rival)) : null));
    parts.push(h('p', { class: 'bio' }, B.bio(live)));
    const btns = h('div', { class: 'btn-row' });
    const mine = B.factionOf(live) === G.myFaction(), inParty = S.wparty && S.wparty.members.some((m) => m.bot.id === b.id);
    const here = on && !withMe && B.placeFor(live, new Date()) === P.place; // only someone where you are (#304)
    // Invite, or why not (#322): greyed with the reason, so a missing button never reads as a bug
    if (mine && !inParty && !withMe && !who.equip) {
      const why = !on ? (live.away > Date.now() ? 'On a break' : 'Offline') : !here ? 'Not here' : S.run ? 'In a run' : S.queue ? 'In queue' : G.partySize() >= 3 ? 'Party full' : Math.abs(live.level - P.level) > 5 ? 'Level gap' : (S.flags.invitedAt || {})[b.id] > Date.now() - 20000 ? 'Invited' : ''; // more than 5 levels apart, they all but always say no (#369)
      btns.append(why ? h('button', { class: 'btn', disabled: true }, `Invite · ${why}`) : h('button', { class: 'btn', onclick: () => { closeDialog(); if (!G.invite(b.id)) toast(`Invited ${b.name}.`); } }, 'Invite')); // a refusal says its own reason, never next to a success (#387)
    }
    // the cost said in full (#322): only a friend no other character has can then quit the realm
    if (friend) btns.append(h('button', { class: 'btn alt', onclick: () => { showDialog([h('h3', null, `Remove ${b.name} as a friend?`), h('p', null, G.friendElsewhere(b.id) ? 'They stop counting as your friend on this character. Help them again to be friends.' : 'They stop counting as your friend, and may quit the realm. Help them again to be friends.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { G.unfriend(b.id); toast(`Removed ${b.name} as a friend.`); playerCard(who, back); } }, 'Remove'), h('button', { class: 'btn alt', onclick: () => playerCard(who, back) }, 'Cancel'))], () => playerCard(who, back)); G.looking = true; } }, 'Remove friend')); // the run still waits (#330)
    btns.append(h('button', { class: 'btn alt', onclick: () => (back ? back() : closeDialog()) }, back ? 'Back' : 'Close'));
    parts.push(h('div', { class: 'stick-foot' }, btns)); // Invite and Close stay in view
    showDialog(parts, back || true);
    G.looking = true; // the run waits to pull while you read (#323)
  }
  function confirmAttack(foe) {
    const R = D.RACES[foe.race] || {}, place = D.PLACES[G.S.player.place];
    showDialog([h('h3', null, `Attack ${foe.name}?`), h('p', null, `Level ${foe.level} ${R.name || ''} ${D.CLASSES[foe.cls].name}, an enemy player.`),
      h('p', { style: { color: 'var(--muted)', fontSize: '13px' } }, (place.safe ? 'The town guards will fight on your side. ' : '') + 'Win to earn Honor. You get the first strike.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); G.attackIntruder(); } }, 'Attack'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Leave them'))], true);
  }
  function showWarModeIntro() {
    showDialog([h('h3', null, 'War Mode'), h('p', null, 'Enemy players appear in the world. Some will attack you; you can attack them.'),
      h('p', null, '+10% experience and gold, and Honor for each enemy player defeated.'),
      h('p', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'Capitals and starting valleys are safe; guards help in towns. Change it any time in Hero.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); G.setWarMode(true); } }, 'Turn on'), h('button', { class: 'btn alt', onclick: () => { closeDialog(); G.setWarMode(false); } }, 'Not now'))]);
  }
  function showPartyInvite(d) {
    const b = d.bot;
    showDialog([h('h3', null, `${b.name} invites you to a party`), h('p', null, `Level ${b.level} ${(D.RACES[b.race] || D.RACES.human).name} ${D.CLASSES[b.cls].name}, ${d.why}.`),
      h('p', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'XP is shared with a party bonus, pulls get bigger, and gear drops are rolled.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); G.acceptPartyInvite(b.id); } }, 'Accept'), h('button', { class: 'btn alt', onclick: () => { closeDialog(); G.declinePartyInvite(b.id); } }, 'Decline'))]);
    ui.dialogLost = () => { if (G.S && G.S.flags.pendingInvite === b.id) G.S.flags.pendingInvite = null; };
  }
  // battle speed (v10.3): a chip on the battle scene, 1x → 2x → 3x, remembered on this device; shown in PvE fights only
  const speedFight = () => !!(G.fight && !G.isPvp(G.fight)); // no chip in a PvP fight: it always runs at 1× (#193)
  const speedChip = () => h('button', { class: 'speed-chip', id: 'speed', 'aria-label': 'Battle speed', hidden: !speedFight(), onclick: (e) => { e.stopPropagation(); const i = G.SPEEDS.indexOf(G.speed); G.setSpeed(G.SPEEDS[(i + 1) % G.SPEEDS.length]); try { localStorage.setItem('azsolo.speed', String(G.speed)); } catch (er) { } e.currentTarget.textContent = `${G.speed}×`; } }, `${G.speed}×`);
  // a card per living enemy: health, whom it attacks, its effects, and in a run its mark; three or more: picture over
  // health, so five fit without scrolling
  function foeChips(C, live) {
    const add = C.addAt && C.addAt.inst;
    const box = h('div', { class: 'fv-foes' + (live.length + (add ? 1 : 0) > 2 ? ' tight' : '') });
    for (const u of live) {
      const tgt = C.units[u.target], on = u.key === 'practice_target' ? 'Never strikes back' : tgt ? (tgt.kind === 'player' ? 'on you' : 'on ' + tgt.name.split('-')[0]) : '';
      box.append(h('button', { class: 'fv-foe', 'data-foe': u.uid, 'aria-label': `Target ${u.name}, level ${u.level}`, onclick: () => { G.setTarget(u.uid); renderTarget(); markTargets(); } },
        h('div', { class: 'ic mob' }, img(u.kind === 'mob' ? mobArt(u.key) : art('portrait', looks(u.char)))),
        h('div', { class: 't' }, h('b', { class: 'tnum', 'data-hp': u.uid }, ''), h('small', null, on)), h('div', { class: 'buffs rowbuffs', 'data-au': u.uid }),
        G.S.run ? h('span', { class: 'fv-mk', 'data-mk': u.uid }) : null));
    }
    if (add) box.append(h('div', { class: 'fv-foe joining' }, h('div', { class: 'ic mob' }, img(mobArt(add.key))),
      h('div', { class: 't' }, h('small', { 'data-joins': '1' }, `joins in ${Math.max(1, Math.ceil(C.addAt.t - C.t))} s`))));
    return box;
  }
  // the fight view's one row (v10.21): with several enemies, a chip each (health, whom it attacks, its effects); with
  // one, the quest it counts for, as its name and health are in the target frame and the world. Then the way out
  function fightPanel(p) {
    const C = G.fight, live = C.enemies.filter((u) => !u.dead), many = live.length > 1 || !!(C.addAt && C.addAt.inst);
    if (G.S.wparty) partyBlock(p);
    const left = foeChips(C, live);
    if (!many) {
      left.replaceChildren();
      const u = live[0], key = u && u.kind === 'mob' ? u.key : null;
      const pr = key && Object.keys(G.S.player.quests).flatMap((q) => G.questProgress(q)).find((x) => x.have < x.n && x.o && Object.values(x.o).includes(key));
      const text = key === 'practice_target' ? 'Never strikes back' : pr ? `${pr.label}: ${pr.have}/${pr.n}` : '';
      if (text) left.append(h('span', { class: 'fv-quest tnum' }, text));
    }
    const more = G.addable().length; // one more of the kind you pulled, while any stand there
    p.append(h('div', { class: 'fv-row' }, left, more ? h('button', { class: 'btn alt fv-add', 'aria-label': `Pull one more, ${more} left`, onclick: () => G.addPull() }, '+1', h('small', { class: 'tnum' }, `${more} left`)) : null, h('button', { class: 'btn alt', onclick: () => G.flee() }, C.kind === 'duel' || C.kind === 'brawl' ? 'Yield' : C.kind === 'rehearsal' ? 'Stop' : 'Run away')));
  }
  const MARK_SYM = { skull: '☠', cross: '✖' };
  // the boss plan and the pace, in the run progress window
  function tacticsBlock(p, R, part) {
    const pace = R.pace || 'normal';
    const chip = (label, on, fn, sub) => h('button', { class: 'chip' + (on ? ' gold' : ''), onclick: () => { fn(); renderPanel(); } }, label, sub ? h('small', null, sub) : null);
    // set once, read often: Tactics and Boss plan fold to one line (closed by default) so the pull and the party stay on screen
    // the three paces side by side as facts, read from G.PACE (#38, design mindset §1: every fact, never the answer)
    const PN = { careful: 'Careful', normal: 'Normal', fast: 'Fast' }, pct = (x) => Math.round(x * 100) + '%';
    const paceCol = (k) => { const Q = G.PACE[k]; return [`${+(6.5 * Q.rest).toFixed(1)} sec`, pct(Q.hp), pct(Q.mana), pct(Math.max(Q.hp, Q.bossHp)), Q.chain != null ? `1 in ${Math.round(1 / Q.chain)}` : Q.extra ? 'Some' : 'None']; };
    // the boss plan first (#597): the pace's three fact rows pushed its buttons below the fold of a phone's run panel
    const pull = R.pulls[R.idx];
    if (part === 'plan' && pull) {
      const bp = R.bossPlan;
      if (pull.boss) p.append(h('div', { class: 'sec-h' }, 'Boss plan', h('small', null, bp === 'boss' ? 'Burn the boss' : bp === 'adds' ? 'Adds first' : 'Not set: the group improvises')),
        h('div', { class: 'chips' }, chip('Burn the boss', bp === 'boss', () => G.setBossPlan('boss')), chip('Adds first', bp === 'adds', () => G.setBossPlan('adds'))));
    }
    if (part === 'plan') p.append(h('div', { class: 'sec-h' }, 'Pace', h('small', null, 'the group pulls when everyone has')),
      h('div', { class: 'pace-t' }, h('div', { class: 'pace-l' }, ...['', 'Rest, at least', 'Health', 'Mana', 'Both, for a boss', 'Extra pulls'].map((x) => h('span', null, x))),
        ...['careful', 'normal', 'fast'].map((k) => h('button', { class: 'pace-c' + (k === pace ? ' on' : ''), 'aria-pressed': String(k === pace), onclick: () => { G.setPace(k); renderPanel(); } }, h('b', null, PN[k]), ...paceCol(k).map((x) => h('span', null, x))))));
    const ko = R.killOrder || 'focus';
    if (false) p.append(...foldSec('run.killorder', 'Kill order', // hidden (v10.4): in the sims it changed almost nothing, and a choice that does not matter is not a choice ko === 'spread' ? 'Spread · each on a different enemy, more area attacks' : 'One at a time · everyone on the marked target',
      [h('div', { class: 'chips' }, chip('One at a time', ko === 'focus', () => G.setKillOrder('focus')), chip('Spread', ko === 'spread', () => G.setKillOrder('spread')))]));
  }
  // Leaving before the last boss costs the group and gives Deserter, so ask first; once the run is done, just go.
  function confirmLeaveGroup(after) {
    const R = G.S.run;
    const go = () => { closeDialog(); G.leaveGroup(); renderAll(); if (typeof after === 'function') after(); };
    if (!R || R.phase === 'done') return go();
    const left = R.pulls.length - R.idx;
    showDialog([h('h3', null, `Leave ${B.midName(R.name)}?`), h('p', null, `${left} pull${left === 1 ? '' : 's'} left. ${G.deserterFor(R) ? `Leaving now gives Deserter: no groups for ${G.deserterFor(R) / 60000} min.` : 'No Deserter: the group has wiped.'}`),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: go }, 'Leave'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Stay'))], true);
  }
  // a finished run says what it was (#597): a raid is not a dungeon
  function doneText(A) {
    if (!A) return 'Complete.';
    return A.worldBoss ? 'World boss defeated.' : A.event ? 'Run complete.' : { raid: 'Raid complete.', wanted: 'Wanted target defeated.' }[actKind(A)] || 'Dungeon complete.';
  }
  const runMembers = () => [{ me: true, name: G.S.player.name, cls: G.S.player.cls, role: G.role(), char: G.S.player }].concat(G.S.group.members.map((m) => ({ name: m.name, cls: m.cls, role: m.role, char: m, gone: m.gone })));
  // a run's progress in the strip: the pull, the clock against par, and a red clock once a wipe lost Flawless; the rest a tap away
  const runPar = (R) => { const A = D.ACTIVITIES[R.act], Dg = A.dungeon && D.DUNGEONS[A.dungeon]; return Dg && G.par(Dg) ? (R.trial ? window.TRIALS.par(Dg, R.omens) : G.par(Dg)) : 0; };
  function runProgBtn() {
    const R = G.S.run, par = runPar(R);
    return h('button', { class: 'run-prog tnum' + (R.wipes ? ' no' : ''), 'aria-label': 'Run progress', onclick: (e) => { e.stopPropagation(); runInfo(); } }, `Pull ${Math.min(R.idx + 1, R.pulls.length)}/${R.pulls.length}`,
      par ? h('small', null, h('span', { 'data-clock': '1' }, G.fmtClock(G.runClock())), ` / ${G.fmtClock(par)}`) : null);
  }
  function runInfo() {
    const R = G.S.run; if (!R) return;
    const body = h('div', { class: 'run-info' });
    const fill = () => {
      body.replaceChildren();
      const n = R.pulls.length, par = runPar(R), bosses = R.pulls.map((x, k) => x.boss ? k : -1).filter((k) => k >= 0), nb = bosses.find((k) => k >= R.idx);
      const fact = (l, v, cls) => h('div', null, h('small', null, l), h('b', { class: 'tnum ' + (cls || '') }, v));
      body.append(h('div', { class: 'ri-facts' }, fact('Pull', `${Math.min(R.idx + 1, n)}/${n}`),
        fact(par ? 'Time / par' : 'Time', [h('span', { 'data-clock': '1' }, G.fmtClock(G.runClock())), par ? ` / ${G.fmtClock(par)}` : '']),
        bosses.length ? fact('Bosses killed', `${bosses.filter((k) => k < R.idx).length}/${bosses.length}`) : null,
        fact('Flawless', R.wipes ? `Lost, ${R.wipes} wipe${R.wipes === 1 ? '' : 's'}` : 'Yes, no wipes', R.wipes ? 'no' : 'ok'),
        R.momentum ? fact('Momentum', `×${R.momentum}`) : null));
      if (nb != null) body.append(h('p', { class: 'ri-next' }, nb === R.idx && G.fight ? 'Boss now: ' : 'Next boss: ', h('b', null, R.pulls[nb].label), nb === R.idx && G.fight ? '' : ` · pull ${nb + 1}`));
      if ((R.omens || []).length) body.append(h('div', { class: 'chips' }, h('small', { class: 'dim', style: { alignSelf: 'center' } }, 'Omens:'), ...R.omens.map((k) => omenChip(k))));
      tacticsBlock(body, R, 'plan');
    };
    fill(); body.addEventListener('click', (e) => { if (e.target.closest('.chip, .pace-c')) setTimeout(() => { if (body.isConnected && G.S.run === R) fill(); }, 0); });
    showDialog([h('h3', null, R.name), body, h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Back'), h('button', { class: 'btn alt', onclick: () => { closeDialog(); confirmLeaveGroup(); } }, 'Leave'))], true);
  }
  // a fight in a dungeon or raid (v10.21): no tabs. The enemies' cards with Mark, then a box per member, always in view:
  // name, health, effects. A healer's tap picks who heals go to (green edge); for others it opens the player's card
  // a box per member, the same in a fight (C) and between pulls, so nothing moves when a pull ends. Between pulls it has
  // mana and a ✓ once they are ready to pull (#159, #577); after the run only the names, a tap away from their card
  function runBoxes(C) {
    const heals = G.healsAllies(), R = G.S.run, rest = !C && R.phase === 'rest', over = !C && !rest, box = h('div', { class: 'rgrid' + (over ? ' names' : '') });
    runMembers().forEach((m, i) => {
      if (R.phase === 'done' && (m.me || m.gone)) return;
      const u = C && C.allies.find((x) => (m.me ? x.kind === 'player' : x.memberRef === m.char)), pick = heals && !over;
      const b = h('button', { class: 'pbox role-' + m.role + (m.gone || (u && u.dead) ? ' dead' : '') + (pick && (m.me ? !G.healPick() : G.isHealPick(m.char)) ? ' sel' : ''), 'aria-label': `${m.name}, ${ROLE_NAME[m.role] || 'Damage'}`, 'data-rest': rest ? i : null,
        onclick: () => { if (!pick) return m.me ? null : playerCard(m.char); G.pickHeal(m.me ? null : m.char); renderTarget(); markTargets(); renderPanel(); } },
        h('span', { class: 'pb-n cls-' + m.cls }, rest ? h('i', { class: 'pb-ok', 'data-rest-mark': i }) : null, m.me ? 'You' : m.name.split('-')[0]),
        over ? null : h('div', { class: 'bar hp', 'data-pf': u ? u.uid : '' }, h('i'), h('b', { class: 'tnum' })),
        over ? null : C ? h('div', { class: 'buffs rowbuffs', 'data-au': u ? u.uid : '' }) : m.gone ? h('small', null, 'Left') : D.CLASSES[m.cls].resource === 'mana' ? h('div', { class: 'bar mana thin', 'data-rest-mana': i }, h('i')) : null);
      if (!m.me) holdCard(b, m.char);
      box.append(b);
    });
    return box;
  }
  function runFightPanel(p) {
    const C = G.fight, live = C.enemies.filter((u) => !u.dead), add = C.addAt && C.addAt.inst, dead = !!(G.pUnit && G.pUnit.dead);
    if (dead) p.append(h('div', { class: 'fv-row' }, h('span', { class: 'fv-quest' }, 'You are dead. The group fights on.'), C.recap && C.recap.deaths.length ? h('button', { class: 'chip recap-chip', onclick: () => recapDialog({ deaths: C.recap.deaths }) }, `Deaths: ${C.recap.deaths.length}`) : null));
    else if (live.length > 1 || add) p.append(h('div', { class: 'fv-row' }, foeChips(C, live),
      h('button', { class: 'btn alt fv-add', 'aria-label': 'Mark your target: ☠ first, ✖ second', onclick: () => { if (G.pUnit) G.cycleUnitMark(G.pUnit.target); } }, h('span', { 'data-mkt': '1' }, '◎'), h('small', null, 'Mark'))));
    p.append(runBoxes(C));
  }
  function runPanel(p) {
    const S = G.S, R = S.run, pull = R.pulls[R.idx];
    if (R.phase === 'done') return runDone(p);
    if (R.phase !== 'rest' || !pull) return p.append(runBoxes()); // the world says you are running back
    // the next pull, where the enemy cards will be: tap one to mark it before the fight
    const names = {}; pull.mobs.forEach((k) => { const n = D.MOBS[k].name; names[n] = (names[n] || 0) + 1; });
    const list = Object.entries(names).filter(([n]) => n !== pull.label).map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ');
    const deaths = G.recap && !G.recap.self ? h('button', { class: 'chip recap-chip', onclick: () => recapDialog() }, `Deaths: ${G.recap.deaths.length}`) : null; // after a wipe (#192)
    p.append(h('div', { class: 'rr-next' }, h('div', null, h('b', null, (pull.boss ? 'Next boss: ' : 'Next: ') + pull.label), list ? h('small', null, list) : null), deaths));
    const marks = (R.marks && R.marks[R.idx]) || {}, fk = (R.omens || []).find((x) => x === 'warded' || x === 'vengeful' || x === 'sheltered'), fi = fk && pull.mobs.length >= 2 ? pull.mobs.length - 1 : -1; // Tier 3 Omen focus
    const foes = h('div', { class: 'fv-foes' + (pull.mobs.length > 2 ? ' tight' : '') });
    if (pull.mobs.length === 1) foes.append(h('div', { class: 'fv-foe' }, h('div', { class: 'ic mob' }, img(mobArt(pull.mobs[0]))), h('div', { class: 't' }, h('b', null, pull.boss ? 'Boss' : '1 enemy')))); // nothing to mark
    else pull.mobs.forEach((k, i) => foes.append(h('button', { class: 'fv-foe mark-' + (marks[i] || 'none'), 'aria-label': `Mark ${D.MOBS[k].name}: ${marks[i] === 'skull' ? 'first' : marks[i] === 'cross' ? 'second' : 'none'}`, onclick: () => { G.cycleMark(i); renderPanel(); } },
      h('div', { class: 'ic mob' }, img(mobArt(k))), h('div', { class: 't' }, h('b', null, marks[i] ? `${MARK_SYM[marks[i]]} ${marks[i] === 'skull' ? 'First' : 'Second'}` : 'Mark'), i === fi ? h('small', null, fk === 'warded' ? 'Warden' : fk === 'sheltered' ? 'Sheltered' : 'Vengeance') : null))));
    const bp = R.bossPlan;
    p.append(h('div', { class: 'fv-row' }, foes, h('button', { class: 'btn alt rr-plan' + (pull.boss && !bp ? ' dot' : ''), onclick: runInfo }, h('small', null, pull.boss ? 'Boss plan' : 'Pace'),
      pull.boss ? (bp === 'boss' ? 'Burn' : bp === 'adds' ? 'Adds first' : 'Not set') : { careful: 'Careful', normal: 'Normal', fast: 'Fast' }[R.pace || 'normal'])), runBoxes());
    p.append(fillRestLine(h('div', { class: 'rest-line', 'data-rest-line': '' }))); // what the pull waits for, right above the button (#159)
    // Ready says it counted: a green "Ready ✓" (#178); the tank's Pull stays a real action
    const st = G.restState(), tank = G.role() === 'tank', ready = !tank && st && st.rested, row = h('div', { class: 'btn-row' });
    row.append(h('button', { class: 'btn' + (ready ? ' done' : ''), 'data-ready': tank ? null : '', 'aria-disabled': ready ? 'true' : null, onclick: (e) => { if (e.currentTarget.classList.contains('done')) return; G.runReady(); renderPanel(); } }, tank ? 'Pull' : ready ? 'Ready ✓' : 'Ready'));
    if (Object.values(S.player.equip || {}).some((it) => G.hasDur(it) && G.durOf(it) <= 20)) { const kc = G.repairAllCost(true); row.append(h('button', { class: 'btn alt', onclick: () => G.repairAll(true) }, h('span', { html: 'Repair kit · ' + moneyHtml(kc, false, true) }))); } // #502: damaged gear, mid-run
    p.append(row);
  }
  // a finished run: one card with how it went and what you got, and one way out
  function runDone(p) {
    const S = G.S, R = S.run, b = R.bonus, cx = (S.player.codex || {})[R.act], got = R.got || [], open = R.rolls.filter((r) => !r.done).length;
    const fact = (l, v, cls) => h('div', null, h('small', null, l), h('b', { class: 'tnum ' + (cls || '') }, v));
    p.append(h('h3', { class: 'rd-t' }, doneText(D.ACTIVITIES[R.act]).replace(/\.$/, '')));
    if (b) p.append(h('div', { class: 'ri-facts three' }, fact(b.par ? 'Time / par' : 'Time', G.fmtClock(b.secs) + (b.par ? ` / ${G.fmtClock(b.par)}` : '')),
      fact('Speed bonus', b.speed ? 'Earned' : 'Missed', b.speed ? 'ok' : 'no'), fact('Flawless', b.flawless ? 'Yes' : `${R.wipes || 1} wipe${(R.wipes || 1) === 1 ? '' : 's'}`, b.flawless ? 'ok' : 'no')));
    if (b && cx && cx.best != null) p.append(h('p', { class: 'rd-best' }, `Best: ${G.fmtClock(cx.best)} · Clears: ${cx.clears}`));
    const pay = [R.gotCoin ? h('span', { html: moneyHtml(R.gotCoin, false, true) }) : null, R.gotMarks ? h('span', null, `${R.gotMarks} Mentor Marks`) : null].filter(Boolean);
    p.append(h('div', { class: 'sec-h' }, 'Your loot', open ? h('small', null, `Rolls open: ${open}`) : null));
    if (got.length) p.append(h('div', { class: 'rd-loot' }, ...got.map((it) => itemCell(it, 1, { onTap: () => showItem(it) }))));
    if (pay.length) p.append(h('div', { class: 'rd-pay' }, ...pay)); else if (!got.length) p.append(h('p', { class: 'rd-best' }, 'None this run'));
    if (R.act === 'deadmines' && S.player.quests.defias_brotherhood === undefined && !S.player.done.defias_brotherhood) p.append(h('p', { class: 'rd-best' }, 'Tip: Marshal Brede in Brackenford has a quest for Blackwell.'));
    if (S.group && S.group.members.some((m) => !m.gone)) p.append(h('div', { class: 'sec-h' }, 'Your group'), runBoxes());
    p.append(h('button', { class: 'btn wide', onclick: confirmLeaveGroup }, 'Leave group'));
  }

  // ============================================================ action bar
  // The bar never changes size in a fight (#66): its layout is the fight's (every ability, Step Back, the racial, a potion,
  // in the player's order), the same as before. Out of a fight, Eat and Drink take the first fight-only slots (Step Back,
  // Taunt, the racial, combat-only abilities) and the other fight-only slots stay empty, so every other button keeps its
  // place and the bar keeps its rows. null is an empty slot.
  function barSlots(inFight = !!G.fight) { // inFight: the bar as it is in a fight or out of one (keys, #561)
    const r = G.racial();
    const base = barArrange(barPool()); /* the Potion keeps its slot at 0 potions, last on the bar too: dimmed with its 0 (#591) */
    const peaceOnly = (id) => id === 'eat' || id === 'drink' || !!(D.ABILITIES[id] && D.ABILITIES[id].instrument); // instruments change only outside a fight
    const fightOnly = (id) => id === 'step_back' || id === 'taunt' || id === r || !!(D.ABILITIES[id] && D.ABILITIES[id].combatOnly);
    const po = base.filter(peaceOnly), slots = [];
    let k = 0;
    for (const id of base) {
      if (peaceOnly(id)) continue;
      if (fightOnly(id)) slots.push(inFight ? (id === r && G.pUnit && G.pUnit.form ? null : id) : po[k] || null), k++; // the racial waits out a form
      else slots.push(id);
    }
    for (; k < po.length; k++) slots.push(inFight ? null : po[k]); // more of them than fight-only slots (one hid Step Back): at the end, either way (#261: k counts fight-only slots in a fight too, so a fight adds no empty ones)
    return slots;
  }
  // Folded, the bar shows its first n slots: [id, slot index] pairs, so a key's label stays right. Outside a fight Eat and
  // Drink are always among them: one that sits further down takes an empty place, or else the last ones shown. Empty places
  // left over (fight-only buttons) go to the folded abilities you use between fights: buffs, heals, not attacks.
  function barShown(slots, n, inFight = !!G.fight) {
    const out = slots.slice(0, n).map((id, i) => [id, i]);
    if (inFight) return out;
    const rest = ['eat', 'drink'], miss = rest.filter((id) => slots.indexOf(id) >= n);
    for (const id of miss.reverse()) {
      let at = out.findIndex((x) => !x[0]);
      if (at < 0) for (at = out.length - 1; at > 0 && rest.includes(out[at][0]);) at--;
      out[at] = [id, slots.indexOf(id)];
    }
    const spare = slots.map((id, i) => [id, i]).filter(([id, i]) => id && i >= n && !rest.includes(id) && /^(self|ally|party)$/.test((D.ABILITIES[id] || {}).target));
    for (let k = 0; k < out.length && spare.length; k++) if (!out[k][0]) out[k] = spare.shift();
    return out;
  }
  // the player's own bar layout, per character and saved with it: P.barOrder (ids in order) and P.barHide.
  // Anything not in the order yet (a newly learned ability) goes at the end, in the default order.
  function barPool() {
    const P = G.S.player, C = D.CLASSES[P.cls], r = G.racial();
    const ids = [...new Set(G.knownAbilities().filter((id) => !D.ABILITIES[id].instrument || id === 'play_lute').concat(['step_back'], r ? [r] : [], ['eat'], C.resource === 'mana' ? ['drink'] : [], ['potion']))];
    return D.barOrder(ids, P.cls, G.role()); /* the default order: attacks first, then defences and the Potion (src/data/bars.js) */
  }
  function barArrange(list) {
    const P = G.S.player, o = P.barOrder || [], hide = P.barHide || [];
    return list.map((id, i) => [id, o.includes(id) ? o.indexOf(id) : 1000 + i]).sort((a, b) => a[1] - b[1]).map((x) => x[0]).filter((id) => !hide.includes(id));
  }
  // Hero → Abilities → Arrange action bar: tap one button, then another, to swap them (no dragging on a phone)
  function openBarEditor() {
    let pick = null; keyCapture = null; // a wait left from an earlier visit never carries over (#571)
    openSheet('bareditor', 'Arrange action bar', 'drag a button to move it, or tap two to swap them', (b) => {
      const P = G.S.player, r = G.racial();
      const pool = barPool(), shown = barArrange(pool), hidden = pool.filter((id) => (P.barHide || []).includes(id));
      if (pick != null && pick >= shown.length) pick = null;
      const changed = () => { if (P.barOrder) G.lessonDo('bar'); pick = null; keyCapture = null; G.save(); renderBar(); ui.sheetFn(); };
      // keys (#561): shown, and settable, once a key was used or on a device with a mouse
      const fb = barSlots(true), pb = barSlots(false), slotOf = (id) => (fb.includes(id) ? fb.indexOf(id) : pb.indexOf(id)), keysOn = keysShown() || (window.matchMedia && matchMedia('(pointer: fine)').matches);
      const tile = (id, fn, cls) => h('button', { class: 'ab' + (cls || ''), 'aria-label': D.ABILITIES[barAb(id)].name, onclick: fn }, img(barIcon(id)),
        D.ABILITIES[id].combatOnly || id === 'taunt' || id === r ? h('span', { class: 'ab-tag' }, '⚔') : null,
        keysOn && slotKey(slotOf(id)) ? h('span', { class: 'ab-key' }, slotKey(slotOf(id))) : null);
      const grid = h('div', { class: 'actionbar bar-edit', style: { gridTemplateColumns: 'repeat(7, 1fr)' } });
      let dragged = false;
      shown.forEach((id, i) => {
        const t = tile(id, () => {
          if (dragged) { dragged = false; return; }
          if (pick == null || pick === i) { pick = pick === i ? null : i; keyCapture = null; return ui.sheetFn(); } /* a new pick drops the key wait (#571) */
          const n = shown.slice(); [n[pick], n[i]] = [n[i], n[pick]]; P.barOrder = n.concat(hidden); changed();
        }, pick === i ? ' sel' : '');
        t.dataset.i = i;
        // drag and drop: hold and move a button, drop it on another spot to move it there
        t.addEventListener('pointerdown', (e) => {
          const x0 = e.clientX, y0 = e.clientY; let ghost = null, over = null;
          const move = (ev) => {
            if (!ghost) {
              if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
              const r = t.getBoundingClientRect();
              ghost = t.cloneNode(true); ghost.className = 'ab ab-ghost'; ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
              document.body.append(ghost); t.classList.add('dragging'); grid.classList.add('drag-on');
              // feel it lift: a short buzz on phones that have one, and the click sound
              buzz(12);
              if (window.SND) window.SND.play('click', { vol: 0.5 });
            }
            ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
            const el = document.elementFromPoint(ev.clientX, ev.clientY);
            const tgt = el && el.closest('.bar-edit .ab[data-i]');
            if (over && over !== tgt) over.classList.remove('drop');
            const was = over;
            over = tgt && tgt !== t ? tgt : null; if (over) over.classList.add('drop');
            ghost.classList.toggle('over', !!over);
            if (over && over !== was) buzz(6);
          };
          const up = () => {
            window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
            if (!ghost) return;
            ghost.remove(); t.classList.remove('dragging'); grid.classList.remove('drag-on'); dragged = true; setTimeout(() => { dragged = false; }, 0);
            if (!over) return;
            buzz(20);
            if (window.SND) window.SND.play('click', { vol: 0.7 });
            const n = shown.slice(); n.splice(+over.dataset.i, 0, n.splice(i, 1)[0]); P.barOrder = n.concat(hidden); changed();
          };
          window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
        });
        grid.append(t);
      });
      b.append(grid);
      if (pick != null && keyCapture != null) {
        b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, `Press a key for ${D.ABILITIES[barAb(shown[pick])].name}.`), h('small', { class: 'muted' }, 'Esc: cancel · Backspace: no key'),
          h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => { keyCapture = null; ui.sheetFn(); } }, 'Cancel')));
      } else if (pick != null) {
        const slot = slotOf(shown[pick]);
        b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, `${D.ABILITIES[shown[pick]].name}: tap another button to swap places, or hide it.`),
          h('div', { class: 'btn-row' }, keysOn && slot >= 0 ? h('button', { class: 'btn alt', onclick: () => { keyCapture = { slot, name: D.ABILITIES[barAb(shown[pick])].name }; ui.sheetFn(); } }, 'Set key') : null,
            shown.length > 1 ? h('button', { class: 'btn alt', onclick: () => { P.barOrder = shown.concat(hidden); P.barHide = (P.barHide || []).concat(shown[pick]); changed(); } }, 'Hide it') : null,
            h('button', { class: 'btn alt', onclick: () => { pick = null; ui.sheetFn(); } }, 'Cancel')));
      } else b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, 'The first two rows show in a fight, the first one outside it. ⚔ shows in combat; Eat and Drink out of it.'));
      if (hidden.length) {
        const hg = h('div', { class: 'actionbar bar-edit', style: { gridTemplateColumns: 'repeat(7, 1fr)' } });
        for (const id of hidden) hg.append(tile(id, () => { P.barHide = P.barHide.filter((x) => x !== id); changed(); }, ' hid'));
        b.append(h('div', { class: 'sec-h' }, 'Hidden', h('small', null, 'tap to put it back')), hg);
      }
      if (P.barOrder || P.barHide) b.append(h('button', { class: 'btn alt wide', onclick: () => { delete P.barOrder; delete P.barHide; changed(); } }, 'Reset to default'));
      if (keysOn && keysCustom()) b.append(h('button', { class: 'btn alt wide', onclick: () => { try { localStorage.removeItem(KEYS_KEY); } catch (e) { } toast('Keys: 1–9.'); changed(); } }, 'Reset keys'));
    });
  }
  function renderBar() {
    const bar = els.bar;
    let slots = barSlots();
    // keep the usual button size: 7 per row (8 if it all fits on one), extra abilities wrap to a second row
    const cols = slots.length === 8 ? 8 : 7, later = G.fight ? [] : barSlots(true); // later: what a fight puts in each place
    // a fight shows two rows, exploring one; the handle on the bar's top edge opens the rest (kept open on this device in fights)
    const exploring = app.classList.contains('explore'), rows = exploring ? 1 : 2, multi = slots.length > cols * rows;
    let collapsed = false; try { collapsed = multi && (exploring ? !ui.barOpen : localStorage.getItem('azsolo.barAll') !== '1'); } catch (e) { collapsed = multi; }
    // everything the buttons draw: when none of it changed, the bar stays as it is. Rebuilt on every game event, a button
    // under a finger was replaced between its pointerdown and its click, and frame() repainted every button
    const bags = G.S.player.bags, cnt = (sl) => bags.filter((b) => b.item.slot === sl).reduce((a, b) => a + b.n, 0);
    const key = [collapsed, rows, !!G.fight, keysShown(), slots.map((id, i) => id ? id + ':' + barIcon(id) + ':' + D.ABILITIES[barAb(id)].name + ':' + slotKey(i) : '-' + (later[i] || '')).join(',') /* null: an empty slot */,
      slots.includes('eat') ? cnt('food') : '', slots.includes('drink') ? cnt('drink') : '', slots.includes('potion') ? potionCount() + potionName() : ''].join('|');
    if (bar._k === key && bar.firstChild && els.abs) return;
    bar._k = key;
    bar.innerHTML = '';
    els.abs = {};
    const show = collapsed ? barShown(slots, cols * rows) : slots.map((id, i) => [id, i]);
    const under = collapsed ? slots.map((id, i) => [id, i]).filter(([id, i]) => id && !show.some((x) => x[1] === i)) : [], hidden = under.length;
    if (els.abHandle) els.abHandle.remove();
    els.abHandle = multi ? h('button', { class: 'ab-handle', 'aria-label': collapsed ? `Show ${hidden} more abilities` : 'Fold the action bar', onclick: () => {
      if (exploring) { ui.barOpen = collapsed; return renderBar(); } /* exploring: open until the next fight, saved nowhere */
      try { localStorage.setItem('azsolo.barAll', collapsed ? '1' : '0'); } catch (e) { }
      renderBar();
    } }, h('span', { class: 'arr' }, collapsed ? '▴' : '▾'), collapsed ? h('small', { class: 'tnum' }, '+' + hidden) : null) : null;
    if (els.abHandle) els.bottom.append(els.abHandle);
    if (exploring && collapsed) { let told = true; try { told = localStorage.getItem('azsolo.exploreFoldTold') === '1'; localStorage.setItem('azsolo.exploreFoldTold', '1'); } catch (e) { } if (!told) toast(`Out of a fight the bar shows one row. Tap ▴ for the other ${hidden}.`, true); }
    if (!exploring && collapsed && G.fight) { let told = true; try { told = localStorage.getItem('azsolo.twoRowTold') === '1'; localStorage.setItem('azsolo.twoRowTold', '1'); } catch (e) { } if (!told) toast(`The bar shows two rows in a fight. Tap ▴ for the other ${hidden}.`, true); }
    const n = Math.max(cols, Math.ceil(show.length / cols) * cols);
    bar.dataset.res = D.CLASSES[G.S.player.cls].resource;
    bar.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    // the folded ones wait in a strip on the world picture's lower corner: one shows itself only while a reaction lights it, it answers a red bar
    // or a song's beat is on (CSS), so nothing you need is out of sight and no button moves
    els.abPop = els.abPop || h('div', { class: 'ab-pop' }); els.abPop.innerHTML = ''; els.abPop.dataset.res = bar.dataset.res;
    if (G.fight && under.length) { for (const [id, i] of under) els.abPop.append(barButton(id, i)); app.append(els.abPop); } else els.abPop.remove();
    for (let k = 0; k < n; k++) {
      const [id, i] = show[k] || [null, k];
      if (!id && show[k] && later[i]) { bar.append(h('button', { class: 'ab later', 'aria-label': `${D.ABILITIES[barAb(later[i])].name}: only in a fight`, onclick: () => toast('Only in a fight.') }, img(barIcon(later[i])))); continue; }
      if (!id) { const e = h('div', { class: 'ab empty' }); let t = null; e.addEventListener('pointerdown', () => { t = setTimeout(() => abilityTip(null), 450); }); e.addEventListener('pointerup', () => clearTimeout(t)); e.addEventListener('pointerleave', () => clearTimeout(t)); bar.append(e); continue; }
      bar.append(barButton(id, i));
    }
  }
  // one ability's button, in bar slot i (its key)
  function barButton(id, i) {
    const ab = D.ABILITIES[id];
    const btn = h('button', { class: 'ab', 'aria-label': D.ABILITIES[barAb(id)].name }, img(barIcon(id)), h('div', { class: 'cd' }), h('div', { class: 'cdt tnum' }));
    if (keysShown() && slotKey(i)) btn.append(h('span', { class: 'ab-key' }, slotKey(i))); // its key, once a key was used (#561)
    if (ab.song) btn.append(h('div', { class: 'song' }, h('i', { class: 'beatz' }), h('i', { class: 'str' })), h('div', { class: 'verses' })); // a bard's song (#252)
    if (id === 'eat' || id === 'drink' || id === 'potion') {
      const n = id === 'potion' ? potionCount() : G.S.player.bags.filter((b) => b.item.slot === (id === 'eat' ? 'food' : 'drink')).reduce((a, b) => a + b.n, 0);
      btn.append(h('span', { class: 'cnt tnum' }, n));
      if (id === 'potion') btn.setAttribute('aria-label', potionName());
    }
    let pressT = null, long = false;
    btn.addEventListener('pointerdown', () => { long = false; pressT = setTimeout(() => { long = true; if (id === 'potion') openPotionPicker(); else abilityTip(id); }, 450); }); // the Potion's long-press picks what it drinks (#296)
    btn.addEventListener('pointerup', () => clearTimeout(pressT));
    btn.addEventListener('pointerleave', () => clearTimeout(pressT));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('click', () => { if (long) return; pressAbility(id); btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 120); });
    els.abs[id] = btn;
    return btn;
  }
  // a bard's song on its button (#252): a teal ring while it plays; the string along the bottom drains toward the gold
  // beat zone at its left end, and the button rings gold while the beat is on; the diamonds are verses, all gold when the
  // Finale is ready (a tap off the beat plays it)
  function songButton(btn, st, C) {
    const on = !!st && st.playing;
    btn.classList.toggle('singing', on); btn.classList.toggle('beat', on && st.inWindow); btn.classList.toggle('loaded', on && st.finale);
    if (on && st.finale && st.verses >= st.max) bardCard('finale');
    btn.classList.toggle('teach', !!G.rehearsalNow()); // the Rehearsal points at the songs (#256)
    const sg = btn.querySelector('.song');
    if (sg && on) { const left = Math.max(0, st.left - (G.fightNow ? G.fightNow() - C.t : 0)); sg.style.setProperty('--left', Math.min(1, left / st.len)); sg.style.setProperty('--win', st.win / st.len); }
    const vs = btn.querySelector('.verses'), k = on ? st.max + ':' + st.verses : '';
    if (vs && vs._k !== k) { vs._k = k; vs.replaceChildren(...(on ? Array.from({ length: st.max }, (_, i) => h('i', { class: i < st.verses ? 'on' : '' })) : [])); }
  }
  // ---------- the Bard's song sounds and music (#257). Sounds: a note in your instrument's voice when a song starts, higher
  // for each verse on the beat (the last verse a fifth up), a chord for the Finale, a muted note when a verse is lost.
  // Music: every song you sing keeps one beat (src/engine.js songJoin), so the music is one round on that beat
  // (src/sound.js SND.songTo): one more layer per verse (the most verses of any song up), one part per song up.
  const songRate = (C) => (G.speed > 1 && !G.isPvp(C) ? G.speed : 1);
  const semis = (n) => Math.pow(2, n / 12);
  function songSound(e, C, u) {
    const S_ = window.SND; if (!S_) return;
    const inst = u.instrument || 'lute', R = E.rhythmOf(u), note = 'song_' + inst;
    if (e.what === 'start') S_.play(note, { gap: 0, vol: 0.8 });
    else if (e.what === 'beat') S_.play(note, { gap: 0, vol: 0.85, rate: semis(e.verses >= R.max ? 7 : [0, 2, 4][e.verses]) });
    else if (e.what === 'early' || (e.what === 'end' && !e.replaced)) S_.play('song_miss', { gap: 0.2, vol: 0.7 });
    else if (e.what === 'finale' || e.what === 'echo') for (const n of [0, 4, 7, 12]) S_.play(note, { gap: 0, vol: e.what === 'echo' ? 0.35 : 0.55, rate: semis(n) });
  }
  // where the songs are on their beat, every batch of fight events: the round playing ends on the nearest beat still to
  // come; once every song has landed it, the next round is lined up to start on it (a position below 0)
  function songSync(C) {
    const S_ = window.SND, u = G.pUnit; if (!S_ || !S_.songTo || !u) return;
    const on = u.auras.filter((a) => a.song);
    if (!on.length) { if (ui.singing) { ui.singing = false; S_.songOut(); } return; }
    const inst = u.instrument || 'lute', R = E.rhythmOf(u), t = G.fightNow ? G.fightNow() : C.t;
    const beat = Math.min(...on.map((a) => a.until));
    S_.songTo({ inst, layers: 1 + Math.max(...on.map((a) => a.verses)), parts: on.map((a) => D.songPart(a.ab)), pos: R.len - (beat - t), rate: songRate(C) });
    ui.singing = true;
  }
  // taps still landing from a combo when the last enemy dies must not pull the next one
  let fightEndAt = 0;
  const PULL_GRACE = 1200;
  function pressAbility(id) {
    const S = G.S, P = S.player;
    buzz(12); // feel the press without looking (#562)
    const blocked = G.barBlock(id); if (blocked) return toast(blocked); // on the road or dead: say why (#167)
    if (id === 'eat') return G.consume('food');
    if (id === 'drink') return G.consume('drink');
    if (D.ABILITIES[id] && D.ABILITIES[id].instrument) { const why = G.nextInstrument(); if (why) toast(why); return; } // the next instrument learned
    if (id === 'potion') return G.pressPotion();
    if (G.fight) {
      if (id === 'attack') { G.toggleAuto(); return; }
      const why = G.useAbility(id);
      if (why && why !== E.GCD_WHY) toast(why); // the global cooldown says nothing: the bar's sweep shows it (#173)
      return;
    }
    const ab = D.ABILITIES[id];
    if (ab.target === 'enemy') {
      if (S.run) return toast('Wait for the pull.');
      if (performance.now() - fightEndAt < PULL_GRACE) return toast('Fight over. Wait a moment to pull the next one.');
      const keys = questMobKeys();
      const mobs = G.placeMobs().filter((m) => m.state === 'alive').sort((a, b) => (keys.has(b.key) ? 1 : 0) - (keys.has(a.key) ? 1 : 0));
      if (!mobs.length) return toast('No target nearby.');
      G.engage(mobs[0].id, id);
      return;
    }
    const why = G.castOutOfCombat(id);
    if (why) toast(why); else toast(ab.name, true);
  }
  // ---------- keybinds (#561): keys fire action bar slots, on this device. A bind belongs to a slot, not an ability, so
  // Arrange moves abilities under fixed keys. Default 1-9 for the first nine slots; a player's own binds replace them.
  // A bind is a key's code ('Digit1', 'KeyQ'), with 'Shift+' in front for a shifted key; labels show once a key was used.
  const KEYS_KEY = 'azsolo.keybinds', KEYS_USED = 'azsolo.keysUsed', KEY_NO = new Set(['Escape', 'Enter', 'NumpadEnter', 'Tab', 'Backspace', 'Delete', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', 'ContextMenu']);
  const keyDefaults = () => Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i, { c: 'Digit' + (i + 1), l: String(i + 1) }]));
  function keyBinds() { try { const v = JSON.parse(localStorage.getItem(KEYS_KEY) || 'null'); if (v && typeof v === 'object') return v; } catch (e) { } return keyDefaults(); }
  function setKeyBinds(v) { try { localStorage.setItem(KEYS_KEY, JSON.stringify(v)); } catch (e) { } }
  const keysCustom = () => { try { return !!localStorage.getItem(KEYS_KEY); } catch (e) { return false; } };
  const keysShown = () => { try { return localStorage.getItem(KEYS_USED) === '1'; } catch (e) { return false; } };
  const keyCode = (e) => (e.shiftKey && !/^Shift/.test(e.code) ? 'Shift+' : '') + e.code;
  function keyLabel(e) {
    const c = e.code, base = c === 'Space' ? 'Spc' : /^Digit\d$/.test(c) ? c.slice(5) : /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Numpad\d$/.test(c) ? 'N' + c.slice(6) : /^F\d+$/.test(c) ? c
      : (e.key && e.key.trim().length === 1 ? e.key.toUpperCase() : c.replace(/^(Arrow|Numpad)/, '').slice(0, 3));
    return (e.shiftKey ? 'S' : '') + (base || '?'); /* never blank (#591) */
  }
  const slotKey = (i) => { const b = keyBinds()[i]; return b ? b.l : ''; };
  let keyCapture = null; // { slot, name }: the slot Arrange is waiting on a key for, and the ability it was set from
  function onKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (keyCapture != null && ui.sheet !== 'bareditor') keyCapture = null; // the sheet closed while it waited
    if (keyCapture != null) {
      e.preventDefault(); const { slot, name } = keyCapture;
      if (e.code === 'Escape') { keyCapture = null; return ui.sheetFn && ui.sheetFn(); }
      const binds = keyBinds();
      if (e.code === 'Backspace' || e.code === 'Delete') { delete binds[slot]; setKeyBinds(binds); keyCapture = null; toast(`${name}: no key.`); renderBar(); return ui.sheetFn && ui.sheetFn(); }
      if (KEY_NO.has(e.code)) return;
      if (!e.code) return toast("Can't use that key."); // a key the browser can't name: it would bind every such key (#591)
      const code = keyCode(e), label = keyLabel(e);
      const was = Object.keys(binds).find((k) => binds[k].c === code && +k !== slot);
      if (was != null) delete binds[was];
      binds[slot] = { c: code, l: label }; setKeyBinds(binds); keyCapture = null;
      try { localStorage.setItem(KEYS_USED, '1'); } catch (x) { }
      toast(was != null ? `Key ${label} moved to ${name}.` : `${name}: key ${label}.`); renderBar(); return ui.sheetFn && ui.sheetFn();
    }
    if (e.repeat || !G.S || !G.S.player || ui.dialog || ui.sheet || G.paused || (window.CS && CS.playing) || app.querySelector('.snow-arena')) return; // the brawl covers the bar (#578)
    if (!els.bar || !els.bar.isConnected || !e.code) return; /* a key with no code never fires a slot (#591) */
    const code = keyCode(e), binds = keyBinds(), slot = Object.keys(binds).find((k) => binds[k].c === code);
    if (slot == null) return;
    const id = barSlots()[+slot]; if (!id) return;
    e.preventDefault();
    let first = false; try { first = localStorage.getItem(KEYS_USED) !== '1'; localStorage.setItem(KEYS_USED, '1'); } catch (x) { }
    if (first) renderBar();
    pressAbility(id);
    const btn = els.abs[id]; if (btn) { btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 120); }
  }
  document.addEventListener('keydown', onKey);
  function abilityText(id) {
    const ab = D.ABILITIES[id], P = G.S.player, L = P.level;
    const st = G.stats();
    const f = (x) => Math.round(x);
    let d = ab.desc || '';
    if (ab.dmg) {
      const lo = ab.dmg.base ? ab.dmg.base[0] + (ab.dmg.perLvl || 0) * L + (ab.dmg.coef || 0) * st.sp : ab.dmg.bonus ? ab.dmg.bonus[0] + ab.dmg.perLvl * L : 0;
      const hi = ab.dmg.base ? ab.dmg.base[1] + (ab.dmg.perLvl || 0) * L + (ab.dmg.coef || 0) * st.sp : ab.dmg.bonus ? ab.dmg.bonus[1] + ab.dmg.perLvl * L : 0;
      d = d.replace('{b}', lo === hi ? f(lo) : `${f(lo)} to ${f(hi)}`);
    }
    if (ab.heal) {
      const hl = (i) => f(ab.heal.base[i] + (ab.heal.perLvl || 0) * L + (ab.heal.coef || 0) * st.sp);
      d = d.replace('{h}', hl(0) === hl(1) ? hl(0) : `${hl(0)} to ${hl(1)}`);
    }
    if (ab.dot) d = d.replace('{d}', f((ab.dot.dmg + ab.dot.perLvl * L) * ab.dot.ticks));
    if (ab.hot) d = d.replace('{hh}', f((ab.hot.heal + ab.hot.perLvl * L) * ab.hot.ticks));
    if (ab.song) { const R = E.rhythmOf(G.pUnit || P); d = d.replace('{p}', f(ab.song.amt + (ab.song.perLvl || 0) * L + (ab.song.coef || 0) * st.sp)).replace('{win}', R.win).replace('{max}', R.max); } // a song (#250): one pulse with no verses
    if (ab.shield) d = d.replace('{s}', f(ab.shield.base + ab.shield.perLvl * L));
    if (ab.lifetap) d = d.split('{lt}').join(f(ab.lifetap.base + ab.lifetap.perLvl * L));
    if (ab.buff && ab.buff.stats) for (const k in ab.buff.stats) d = d.replace('{' + k + '}', f(ab.buff.stats[k] + ((ab.buff.perLvl && ab.buff.perLvl[k]) || 0) * L));
    // reactions (v10.4): say plainly what this ability lights up, or what lights it
    for (const pr of (D.PROCS || {})[P.cls] || []) {
      if (pr.talent && !(P.talents || {})[pr.talent]) continue; // a talent reaction only once the talent is taken
      if (pr.lights.includes(id)) d += ` Reaction (${pr.name}): ${teachBody(pr)}`;
      else if ((pr.from || []).includes(id)) d += ` Can light up ${pr.lights.map((l) => D.ABILITIES[l].name).join(' or ')} (${pr.name}).`;
    }
    const cost = E.abCost(ab, P);
    const res = D.CLASSES[P.cls].resource;
    return { name: ab.name, cost: cost ? `${cost} ${res === 'mana' ? 'Mana' : res === 'rage' ? 'Rage' : 'Energy'}` : '', cast: ab.cast ? (ab.channel ? 'Channeled' : ab.cast + ' sec cast') : 'Instant', cd: ab.cd ? ab.cd + ' sec cooldown' : '', d };
  }
  // a long press on a bar button: what it does, and Arrange (#67: the bar's own menu, not only Hero → Abilities)
  const arrangeBtn = () => h('div', { class: 'btn-row', style: { marginTop: '8px' } }, h('button', { class: 'btn alt', onclick: () => { closeDialog(); openBarEditor(); } }, 'Arrange the action bar'));
  // the Potion button's picker (#296): Auto (health first; in a fight mana, unless under 60% health) or one potion from
  // the bags, which a tap then drinks until it runs out
  function openPotionPicker() {
    const P = G.S.player, pick = (G.potionChoice() || {}).item, help = h('p', { class: 'ai-note', style: { display: 'none', margin: '0 0 6px' } }, 'Auto: health first. In a fight, mana unless you are under 60% health.');
    const opt = (ic, name, n, on, id) => h('button', { class: 'row' + (on ? ' sel' : ''), style: { width: '100%' }, onclick: () => { G.setPotionPick(id); closeDialog(); renderAll(); } },
      h('div', { class: 'ic' }, img(art('icon', ic))), h('div', { class: 't' }, h('b', null, name), n != null ? h('small', { class: 'tnum' }, `In bags: ${n}`) : null), on ? h('span', { class: 'chip gold' }, 'Selected') : null);
    const opts = G.potionOptions();
    showDialog([h('h3', null, 'Potion button', h('button', { class: 'chip', 'aria-label': 'How Auto works', style: { marginLeft: '8px', verticalAlign: 'middle' }, onclick: () => { help.style.display = help.style.display === 'none' ? '' : 'none'; } }, '?')), help,
    h('div', { class: 'list' }, opt('potion_red', 'Auto', null, !pick, null), ...opts.map((o) => opt(o.item.icon || 'potion_red', o.item.name, o.n, pick && pick.id === o.item.id, o.item.id))),
    opts.length ? null : h('p', { class: 'ai-note' }, 'No potions in your bags.'), arrangeBtn()], true);
  }
  function abilityTip(id) {
    const simple = { attack: 'Attack: turns auto-attack on or off.', potion: 'Potion: drinks one potion, Auto or the one you pick (long-press it). Works in combat; 2 min cooldown.',
      eat: `Eat: restores health over ${G.EAT_SECS} sec.`, drink: `Drink: restores mana over ${G.DRINK_SECS} sec.` };
    if (!id || simple[id]) return showDialog([h('p', null, id ? simple[id] : 'An empty slot: a fight-only ability shows here in a fight, or nothing yet.'), arrangeBtn()], true);
    id = barAb(id);
    const t = abilityText(id);
    showDialog([h('div', { class: 'tooltip' },
      h('div', { class: 'nm', style: { color: '#fff' } }, t.name),
      h('div', { class: 'flex dim' }, h('span', null, t.cost), h('span', null, t.cd)),
      h('div', { class: 'dim' }, t.cast),
      h('div', { style: { color: '#ffd100' } }, t.d)), D.ABILITIES[id] && (D.ABILITIES[id].song || D.ABILITIES[id].instrument) ? h('button', { class: 'btn wide', onclick: () => { closeDialog(); openBardHow(); } }, 'How Bards play') : null, arrangeBtn()], true);
  }

  // "How Bards play" (#256): the song button's states drawn with the bar's own pieces (the .ab song string and verse
  // diamonds), one cycle playing on a loop, and the instruments read from E.RHYTHM, so a new instrument shows itself
  // the Rehearsal (#256): its page in the Quest Log, and the step callout over the bar while it runs
  function openRehearsal() {
    openSheet('rehearsal', 'The Rehearsal', 'Level ' + G.REHEARSAL_LVL + ' · Bard training', (b) => {
      b.append(h('p', null, 'A practice fight against a target that never strikes back. Each step is shown over your bar; go at your own pace. Stop any time and try again later.'),
        h('h3', null, 'Steps'), h('ol', { class: 'reh-steps' }, ...G.REHEARSAL_STEPS.map((x) => h('li', null, x.text))),
        h('h3', null, 'Reward'), h('p', { html: `${G.questXpFor({ lvl: G.REHEARSAL_LVL }).toLocaleString()} XP · ` + moneyHtml(G.questMoney(G.REHEARSAL_LVL), false, true) }));
      const why = G.rehearseWhy();
      b.append(h('div', { class: 'btn-row' }, h('button', Object.assign({ class: 'btn' + (why ? ' why' : '') }, why ? { 'aria-disabled': 'true' } : {}, { onclick: () => { const w = G.rehearse(); if (w) return toast(w); closeSheet(); } }), 'Rehearse'),
        h('button', { class: 'btn alt', onclick: () => { closeSheet(); openBardHow(); } }, 'How Bards play')));
      if (why) b.append(h('p', { class: 'ai-note' }, why));
    });
  }
  function rehearsalCallout(R) {
    if (ui.rehEl) { ui.rehEl.remove(); ui.rehEl = null; }
    if (!R || R.done) return;
    const st = G.REHEARSAL_STEPS[R.step];
    ui.rehEl = h('div', { class: 'tip-card banner reh-card' }, h('div', { class: 'tip-t' }, h('b', { style: { color: 'var(--gold)' } }, `Step ${R.step + 1}/${G.REHEARSAL_STEPS.length} `), st.text, R.note ? h('div', { class: 'dim' }, R.note) : null));
    (document.getElementById('app') || document.body).append(ui.rehEl);
  }
  function bardDemo(st) { // st: { left 0-1, win 0-1, verses, max, beat, finale }
    const b = h('div', { class: 'ab singing' + (st.beat ? ' beat' : '') + (st.finale ? ' loaded' : '') }, img(abIcon('song_of_rest')),
      h('div', { class: 'song' }, h('i', { class: 'beatz' }), h('i', { class: 'str' })),
      h('div', { class: 'verses' }, ...Array.from({ length: st.max }, (_, i) => h('i', { class: i < st.verses ? 'on' : '' }))));
    const sg = b.querySelector('.song'); sg.style.setProperty('--left', st.left); sg.style.setProperty('--win', st.win); // custom properties need setProperty
    return b;
  }
  function openBardHow() {
    openSheet('bardhow', 'How Bards play', 'Songs, beats and Finales', (body) => {
      const R = E.RHYTHM.lute, win = R.win / R.len, pct = Math.round(E.VERSE_BONUS * 100);
      const row = (demo, label, text) => h('div', { class: 'how-row' }, demo, h('div', null, h('b', null, label), h('p', null, text)));
      body.append(h('h3', null, 'The song button'),
        row(bardDemo({ left: 0.7, win, verses: 1, max: R.max }), 'Playing', 'The string along the bottom runs down as the song plays.'),
        row(bardDemo({ left: win * 0.6, win, verses: 1, max: R.max, beat: true }), 'Beat', 'Gold: the beat is on. Tap now for a verse, and the song plays another round.'),
        row(bardDemo({ left: 0.5, win, verses: 2, max: R.max }), 'Verses', `Each verse: +${pct}% to the song. Tap before the beat: −1 verse. The song runs out: all verses lost.`),
        row(bardDemo({ left: 0.6, win, verses: R.max, max: R.max, finale: true }), 'Finale ready', 'Every verse gold. Tap off the beat: all verses at once in a burst, and the song plays on from none.'),
        row(bardDemo({ left: 0.4, win, verses: 2, max: R.max }), 'Between fights', 'A song still in its round plays on into your next fight, verses and all. Pull the next one before it runs out.')); // (#266)
      // one good cycle, on a loop: start, land three beats, play the Finale
      const steps = [['Start the song', 0.95, 0, false, false], ['Wait for the gold', 0.35, 0, false, false], ['Tap on the beat: 1 verse', win * 0.5, 0, true, false],
        ['Tap on the beat: 2 verses', win * 0.5, 1, true, false], ['Tap on the beat: 3 verses', win * 0.5, 2, true, false], ['Finale ready', 0.7, 3, false, true], ['Tap off the beat: the Finale', 0.6, 0, false, false]];
      const cyc = h('div', { class: 'how-cycle' }), cap = h('b', null, ''), slot = h('div');
      cyc.append(slot, cap);
      let i = 0;
      const show = () => { const [txt, left, v, beat, fin] = steps[i]; slot.replaceChildren(bardDemo({ left, win, verses: v, max: R.max, beat, finale: fin })); cap.textContent = `${i + 1}/${steps.length} · ${txt}`; };
      show();
      const tm = setInterval(() => { if (!cyc.isConnected) return clearInterval(tm); i = (i + 1) % steps.length; show(); }, 1400);
      body.append(h('h3', null, 'One cycle'), cyc);
      body.append(h('h3', null, 'Two songs'), h('p', null, `Up to ${E.SONG_SLOTS} songs play at once on one shared beat; a new song takes the place of the one started first. A tap on a playing song costs a quarter of its mana.`));
      const inst = Object.values(D.ABILITIES).filter((a) => a.instrument && E.RHYTHM[a.instrument]).sort((a, b) => a.lvl - b.lvl);
      body.append(h('h3', null, 'Instruments'), h('table', { class: 'how-tab tnum' },
        h('tr', null, ...['', 'Round', 'Beat', 'Verses', 'Learned'].map((x) => h('th', null, x))),
        ...inst.map((a) => { const r = E.RHYTHM[a.instrument]; return h('tr', null, h('td', null, a.name.replace(/^Play the /, '')), h('td', null, r.len + ' sec'), h('td', null, r.win + ' sec'), h('td', null, String(r.max)), h('td', null, 'Level ' + a.lvl)); })),
        h('p', { class: 'dim' }, 'Long-press an instrument on your bar for its full rules.'));
    });
  }

  // ============================================================ per-frame updates
  const setTxt = (el, t) => { t = String(t); if (el && el.textContent !== t) el.textContent = t; }; /* write only a change: an equal write is still a DOM change */
  function setBar(bar, v, max, text) {
    if (!bar) return;
    const i = bar.querySelector('i:last-of-type');
    const pct = max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0;
    i.style.width = pct + '%';
    const b = bar.querySelector('b');
    if (b) { const t = text != null ? String(text) : `${Math.round(v)} / ${Math.round(max)}`; if (b.textContent !== t) b.textContent = t; } /* an unchanged write is still a DOM change, every frame */
  }
  // XP: a readable bar (xp / needed · percent), rested shown in blue, a tap for the details, and a floating +XP on gains
  const xpPct = (x, n) => { const p = x / n * 100; return p < 10 ? p.toFixed(1) : Math.floor(p); };
  function xpDetail() {
    const P = G.S.player;
    if (P.level >= D.LEVEL_CAP) return showDialog([h('h3', null, 'Experience'), h('p', null, `Level ${D.LEVEL_CAP}: max level. Grow through gear, raids and collections.`), h('button', { class: 'btn wide', onclick: closeDialog }, 'OK')], true);
    const need = D.XP_TO_LEVEL[P.level], left = need - P.xp, rest = Math.round(P.rested);
    showDialog([h('h3', null, `Level ${P.level} → ${P.level + 1}`),
      h('div', { class: 'bar xp xpmain', style: { height: '18px', margin: '4px 0 8px' } }, h('i', { class: 'rest', style: { width: Math.min(100, (P.xp + P.rested) / need * 100) + '%' } }), h('i', { class: 'fill', style: { width: (P.xp / need * 100) + '%' } }), h('b', { class: 'tnum' }, `${xpPct(P.xp, need)}%`)),
      h('p', null, h('b', null, `${Math.floor(P.xp).toLocaleString()} of ${need.toLocaleString()} XP`), ` (${xpPct(P.xp, need)}%). ${left.toLocaleString()} more to level ${P.level + 1}.`),
      h('p', { style: { color: rest > 0 ? '#8fb6ff' : 'var(--muted)' } }, rest > 0 ? `Rested: +${rest.toLocaleString()} XP (blue on the bar). Kills give double XP until it runs out. Log out in an inn or city to build more.` : 'Not rested. Log out in an inn or a city to build bonus XP for your next kills.'),
      h('button', { class: 'btn wide', onclick: closeDialog }, 'OK')], true);
  }
  function xpFloat(d) {
    if (!els.pXp || !els.pXp.isConnected || !d || !d.amount) return;
    const f = h('span', { class: 'xpfloat tnum' }, `+${d.amount.toLocaleString()} XP` + (d.bonus ? ` (${d.bonus.toLocaleString()} rested)` : ''));
    els.pXp.parentNode.append(f); setTimeout(() => f.remove(), 1500);
  }
  // money: kept current in the player frame; a change floats up beside it (+ gold in, − red out)
  function moneyTick(S) {
    const P = S.player, el = els.pMoney;
    if (!el || !el.isConnected) return;
    const same = ui.moneySeen && ui.moneySeen.id === S.id;
    if (same && ui.moneySeen.v === P.money && el.firstChild) return;
    const d = same ? P.money - ui.moneySeen.v : 0;
    ui.moneySeen = { id: S.id, v: P.money };
    el.innerHTML = purseHtml(P.money); el.setAttribute('aria-label', 'Money: ' + moneyWords(P.money));
    if (!d) return;
    if (ui.moneyFloat) ui.moneyFloat.remove();
    const f = ui.moneyFloat = h('span', { class: 'moneyfloat' + (d < 0 ? ' out' : ''), html: (d < 0 ? '−' : '+') + moneyHtml(Math.abs(d), false, true) });
    el.parentNode.parentNode.append(f); setTimeout(() => f.remove(), 1600);
  }
  function v0hp(P) { const v = G.vitals(); return v.hp > 0 && v.hp / v.maxHp < 0.25; }
  // loot flies from where the enemy fell into the Bags button, which bumps
  function lootFly(d) {
    const bag = els.nav && els.nav.querySelector('[data-nav="bags"]');
    if (!bag) return;
    const bump = () => { bag.classList.remove('bump'); void bag.offsetWidth; bag.classList.add('bump'); };
    const items = (d.got || []).filter((it) => it && it.icon).slice(0, 3);
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!items.length || still || !document.body.animate) return bump();
    const from = ui.lastKill && Date.now() - ui.lastKill.at < 6000 ? ui.lastKill : (() => { const r = els.scene.getBoundingClientRect(); return { x: r.left + r.width * 0.72, y: r.top + r.height * 0.6 }; })();
    const br = bag.getBoundingClientRect(), tx = br.left + br.width / 2, ty = br.top + 16;
    items.forEach((it, i) => {
      const f = h('div', { class: 'lootfly q' + (it.q || 1) }, img(art('icon', it.icon)));
      document.body.append(f);
      const sx = from.x + (i - (items.length - 1) / 2) * 26, sy = from.y;
      const a = f.animate([
        { transform: `translate(${sx}px, ${sy}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${sx}px, ${sy - 30}px) scale(1.15)`, opacity: 1, offset: 0.2 },
        { transform: `translate(${(sx + tx) / 2}px, ${Math.min(sy, ty) - 90}px) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${tx}px, ${ty}px) scale(.45)`, opacity: 0.7 }], { duration: 850, delay: i * 140, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'both' });
      a.onfinish = () => { f.remove(); bump(); };
    });
  }
  function frame() {
    const S = G.S; if (!S || !els.pHp) return;
    const P = S.player;
    // read the sprites' layout before this frame writes anything: a read after a write forces a second layout every frame
    const scale0 = G.fight && G.pUnit ? sceneScale(G.fight) : null;
    const sp = document.getElementById('speed'); if (sp && sp.hidden === speedFight()) sp.hidden = !speedFight();
    moneyTick(S);
    // Deserter counts down on an open sheet (#280): when its minute changes, or it ends, the sheet draws again, so the
    // text is right and Queue unlocks without a refresh
    const dm = (S.flags.deserterUntil || 0) > now() ? Math.ceil((S.flags.deserterUntil - now()) / 60000) : 0;
    if (dm !== ui.deserterMin) { const was = ui.deserterMin; ui.deserterMin = dm; if (was != null && ui.sheetFn && ui.sheetBody && /Deserter/.test(ui.sheetBody.textContent)) ui.sheetFn(); }
    // low health in a fight: the screen edges glow red
    app.classList.toggle('lowhp', !!G.fight && v0hp(P));
    if (window.SND) window.SND.music(musicNow(), false, ui.csMusic || G.musicFor((n) => SND.inlined(n))); // a track that will not load falls back to the inlined one
    const v = G.vitals();
    setBar(els.pHp, v.hp, v.maxHp);
    setBar(els.pRes, v.res, v.maxRes, v.resType === 'mana' ? null : `${Math.round(v.res)}`);
    const need = D.XP_TO_LEVEL[P.level] || 1;
    if (els.pXp) {
      const [rest, fill] = els.pXp.querySelectorAll('i');
      const cap = P.level >= D.LEVEL_CAP;
      fill.style.width = (cap ? 100 : (P.xp / need) * 100) + '%';
      rest.style.width = cap ? '0%' : Math.min(100, ((P.xp + P.rested) / need) * 100) + '%';
      const label = cap ? 'Max level' : `${Math.floor(P.xp).toLocaleString()} / ${need.toLocaleString()} XP · ${xpPct(P.xp, need)}%`;
      const b = els.pXp.querySelector('b'); if (b.textContent !== label) b.textContent = label;
      els.pXp.classList.toggle('rested', !cap && P.rested > 0);
    }
    const C = G.fight;
    if (S.run) document.querySelectorAll('[data-clock]').forEach((d) => setTxt(d, G.fmtClock(G.runClock()))); // between pulls too: it froze while the tank waited (#575)
    // buffs
    if (els.pBuffs) {
      paintAuras(els.pBuffs, auraList(C && G.pUnit ? G.pUnit : null), 10);
    }
    // target
    if (C && G.pUnit) {
      const tid = G.frameTarget();
      if (tid !== els.tUid) renderTarget();
      const t = C.units[tid];
      if (t && els.tHp) setBar(els.tHp, t.hp, t.maxHp, Math.round((t.hp / t.maxHp) * 100) + '%');
      if (els.tDist) paintDist(els.tDist, G.pUnit, t);
      if (els.tTele) paintTele(els.tTele, C, t);
      if (t && els.tBuffs) paintAuras(els.tBuffs, auraList(t, true), 8);
      document.querySelectorAll('[data-au]').forEach((d) => { const u = C.units[d.dataset.au]; if (u) paintAuras(d, u.dead ? [] : auraList(u), 6); });
      if (els.tCp) {
        const n = G.pUnit.cls === 'rogue' && G.pUnit.cpTarget === G.pUnit.target ? G.pUnit.cp : -1;
        if (els.tCp.dataset.n != n) { els.tCp.dataset.n = n; els.tCp.innerHTML = n < 0 ? '' : [0, 1, 2, 3, 4].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''); }
      }
      // nameplates & sprites (distance: one scale for the whole scene, eased out when fighters spread wide)
      const scale = scale0 != null ? scale0 : sceneScale(C);
      for (const uid in ui.spriteEls) {
        const u = C.units[uid]; if (!u) continue;
        const el = ui.spriteEls[uid];
        const hp = el.querySelector('.hpb i');
        if (hp) hp.style.width = Math.max(0, (u.hp / u.maxHp) * 100) + '%';
        el.classList.toggle('casting', !!u.cast);
        if (u.side === 'enemy') paintTele(el.querySelector('.tbar'), C, u);
        const mk = el.querySelector('.np .mk'); if (mk) { const sym = MARK_SYM[u.mark] || ''; setSym(mk, sym ? sym + ' ' : ''); }
        el.classList.toggle('dead', !!u.dead); /* both ways, so a rez lifts the grey: a death no longer redraws the scene */
        placeSprite(C, u, el, scale);
      }
      document.querySelectorAll('[data-mk]').forEach((d) => { const u = C.units[d.dataset.mk]; if (u) setSym(d, MARK_SYM[u.mark] || ''); });
      { const d = document.querySelector('[data-mkt]'), u = d && C.units[G.pUnit.target]; if (u) setSym(d, MARK_SYM[u.mark] || '◎'); } // the Mark button shows your target's
      document.querySelectorAll('[data-joins]').forEach((d) => { if (C.addAt) setTxt(d, `joins in ${Math.max(1, Math.ceil(C.addAt.t - C.t))} s`); });
      document.querySelectorAll('[data-hp]').forEach((d) => { const u = C.units[d.dataset.hp]; if (u) setTxt(d, u.dead ? '' : Math.round((u.hp / u.maxHp) * 100) + '%'); });
      document.querySelectorAll('[data-pf]').forEach((d) => { const u = C.units[d.dataset.pf]; if (u) setBar(d, u.hp, u.maxHp, Math.round(u.hp)); });
      // cast bar
      const cast = G.pUnit.cast;
      if (cast) {
        if (els.cast.hidden) els.cast.hidden = false;
        const ab = D.ABILITIES[cast.ab];
        const pct = Math.max(0, Math.min(1, (G.fightNow() - cast.start) / (cast.end - cast.start))); // every frame, not every 0.1 s step (#116)
        els.cast.classList.toggle('channel', !!cast.channel);
        els.cast.querySelector('i').style.width = (cast.channel ? (1 - pct) : pct) * 100 + '%';
        setTxt(els.cast.querySelector('b'), ab.name);
      } else if (!els.cast.hidden) els.cast.hidden = true;
    } else if (els.cast) {
      const c = P.casting; paintCraft();
      if (c) {
        if (els.cast.hidden) els.cast.hidden = false;
        els.cast.querySelector('i').style.width = Math.min(100, ((now() - c.start) / (c.end - c.start)) * 100) + '%';
        setTxt(els.cast.querySelector('b'), c.label);
      } else if (P.eating || P.drinking) {
        if (els.cast.hidden) els.cast.hidden = false;
        const e = P.eating || P.drinking;
        els.cast.classList.add('channel');
        els.cast.querySelector('i').style.width = Math.max(0, ((e.until - now()) / 18000) * 100) + '%';
        setTxt(els.cast.querySelector('b'), P.eating && P.drinking ? 'Eating and drinking' : P.eating ? 'Eating' : 'Drinking');
      } else if (!els.cast.hidden) els.cast.hidden = true;
      if (S.run) document.querySelectorAll('[data-pf]').forEach((d) => { d.style.opacity = '.9'; });
    }
    // party frames at rest
    // party frames at rest: health, mana, the ✓ marks, the status line and Ready, all from G.restState (#159)
    if (!C && S.run && S.group) {
      const st = G.restState();
      if (st) {
        document.querySelectorAll('.pbox[data-rest]').forEach((row) => {
          const r = st.rows[+row.dataset.rest]; if (!r) return;
          setBar(row.querySelector('.bar.hp'), r.hp, r.maxHp, Math.round(r.hp));
          const mb = row.querySelector('[data-rest-mana]'); if (mb && r.maxMana) setBar(mb, r.mana, r.maxMana);
          const mk = row.querySelector('[data-rest-mark]'); if (mk) setTxt(mk, r.ready ? '✓ ' : '');
        });
        const line = document.querySelector('[data-rest-line]'); if (line) fillRestLine(line);
        const rb = document.querySelector('[data-ready]');
        if (rb && st.rested && !rb.classList.contains('done')) { rb.classList.add('done'); rb.setAttribute('aria-disabled', 'true'); rb.textContent = 'Ready ✓'; }
      }
    }
    // action bar cooldowns
    if (els.abs) {
      const teleIds = new Set(); // the answers to a red bar now (#179): those buttons glow
      if (C && G.pUnit && !G.pUnit.dead) for (const x of E.teleFor(C, G.pUnit)) for (const id of E.answersOf(G.pUnit, x.ans)) if (E.formOk(G.pUnit, id)) teleIds.add(id); /* only buttons usable in the form glow */
      for (const id in els.abs) {
        const btn = els.abs[id];
        let p = 1, left = 0, nores = false, on = false, have = 0; // have: the share of its cost you hold, drawn along the button's foot
        if (id === 'potion') {
          const lp = ((P.potionAt || 0) - now()) / 1000; if (lp > 0) { p = 1 - lp / 120; left = lp; }
          const ic = potionIcon(); if (btn.dataset.ic !== ic) { btn.dataset.ic = ic; const im = btn.querySelector('img'); if (im) im.src = art('icon', ic); } // follows your health in a fight
          { const pc = String(potionCount()), ce = btn.querySelector('.cnt'); if (ce && ce.textContent !== pc) { ce.textContent = pc; btn.setAttribute('aria-label', potionName()); } } /* the count follows it too (#597) */
          btn.classList.toggle('off', !P.bags.some((b) => b.item.slot === 'potion')); // none left: dimmed, showing 0 (#591)
        }
        else if (C && G.pUnit && id !== 'eat' && id !== 'drink') {
          const u = G.pUnit, ab = D.ABILITIES[id];
          if (id === 'attack') on = u.auto;
          else {
            const cdEnd = u.cds[id] || 0;
            if (cdEnd > C.t) { p = 1 - (cdEnd - C.t) / ab.cd; left = cdEnd - C.t; }
            else { const b = E.busy(C, u, id); if (b) p = b.p; } // the cast and the global cooldown, whichever ends later (#249)
            const cost = E.abCost(ab, u); nores = cost > u.res + 0.01; if (nores) have = u.res / cost;
          }
        } else if (id !== 'eat' && id !== 'drink' && id !== 'attack' && id !== 'potion') {
          const cost = E.abCost(D.ABILITIES[id], P); nores = cost > v.res + 0.01 && D.ABILITIES[id].target !== 'enemy'; if (nores) have = v.res / cost;
          const lc = (((P.cds || {})[id] || 0) - now()) / 1000; // a cooldown keeps running between fights
          if (lc > 0) { p = 1 - lc / D.ABILITIES[id].cd; left = lc; }
        }
        // a shine sweeps the button the moment a real cooldown (not the global one) ends
        if (left > 0) btn._cd = true; else if (btn._cd) { btn._cd = false; btn.classList.remove('ready'); void btn.offsetWidth; btn.classList.add('ready'); setTimeout(() => btn.classList.remove('ready'), 700); }
        btn.querySelector('.cd').style.setProperty('--p', p);
        setTxt(btn.querySelector('.cdt'), left > 1.5 ? Math.ceil(left) : '');
        btn.classList.toggle('nores', nores); if (nores) btn.style.setProperty('--have', Math.round(have * 50) / 50);
        btn.classList.toggle('cool', left > 0);
        btn.classList.toggle('on', on);
        const u2 = C && G.pUnit, lit = !!u2 && (E.lit(u2, id) || (u2.cp >= 5 && ((D.PROCS || {})[u2.cls] || []).some((pr) => pr.on.includes('cp5') && pr.lights.includes(id))));
        btn.classList.toggle('lit', lit); // a reaction lit this ability (v10.4)
        btn.classList.toggle('tele', teleIds.has(id) && !(left > 0)); // it answers a red bar now and is ready (#179)
        btn.classList.toggle('queued', !!u2 && !!u2.queued && u2.queued.ab === id); // waiting to fire when the cast ends (#249)
        if ((D.ABILITIES[id] || {}).song) songButton(btn, C && u2 ? E.songState(C, u2, id) : null, C);
        btn.classList.toggle('unlit', (!lit && !!(D.ABILITIES[id] || {}).needAura) || (!C && G.fightBuff(id)) || !!G.barBlock(id)); // on the road or dead the bar dims as #165's buffs do, cooldowns still sweeping (#167); usable only while lit (Overpower): grey until then (v10.8); a short buff out of a fight (#165)
        // distance (v10.9): too far from its target, the button greys and says how close it needs to be
        let far = 0;
        if (u2 && D.ABILITIES[id] && id !== 'attack') { const A = D.ABILITIES[id], tid = A.target === 'ally' || (A.either && G.role() === 'healer') ? (C.allyTarget != null && C.units[C.allyTarget] && !C.units[C.allyTarget].dead ? C.allyTarget : u2.uid) : u2.target; far = E.outOfRange(C, u2, id, C.units[tid]); }
        btn.classList.toggle('far', !!far);
        let rg = btn.querySelector(':scope > .rng'); if (far && !rg) { rg = h('span', { class: 'rng tnum' }); btn.append(rg); }
        if (rg) { if (far) rg.textContent = far + ' m'; else rg.remove(); }
      }
    }
    // timers in panel & scene
    const tb = document.getElementById('travelbar');
    if (tb && P.travel) tb.querySelector('i').style.width = Math.min(100, ((now() - P.travel.start) / (P.travel.end - P.travel.start)) * 100) + '%';
    const gt = document.getElementById('ghost-t');
    if (gt && P.ghostUntil) setTxt(gt, `Running back to your body... ${Math.ceil((P.ghostUntil - now()) / 1000)}s`);
    const qt = document.getElementById('q-time');
    if (qt && S.queue) setTxt(qt, S.queue.popped ? 'Group ready' : `Waiting ${fmtTime(now() - S.queue.since)} · as ${G.role() === 'tank' ? 'Tank' : G.role() === 'healer' ? 'Healer' : 'Damage'}`);
    // the place line's right side: your queue while you wait in one (a tap opens it, mid-fight too, #173), else who is online
    const on = document.getElementById('online');
    if (on) {
      const q = !!S.queue; if (on.classList.contains('queued') !== q) { on.classList.toggle('queued', q); on.dataset.t = ''; }
      if (q) setTxt(on, S.queue.popped ? 'Group ready' : queuedShort());
      else if (!on.dataset.t || now() - on.dataset.t > 10000) { on.dataset.t = now(); on.textContent = `${B.onlineCount(S, new Date())} online`; }
    }
    // roll timers
    if (ui.rollEl) {
      ui.rollEl.querySelectorAll('[data-roll]').forEach((b) => { const r = S.run && S.run.rolls[b.dataset.roll]; if (r) b.style.width = Math.max(0, (r.until - now()) / 25000 * 100) + '%'; });
      // a stopped clock says so, on the bar (muted) and under it (#170)
      const why = G.rollPaused(), pl = ui.rollEl.querySelector('[data-roll-paused]'), txt = why === 'fight' ? 'Paused while you fight' : why === 'look' ? 'Paused while you look' : why === 'scene' ? 'Paused' : '';
      if (pl && pl.textContent !== txt) { pl.textContent = txt; ui.rollEl.classList.toggle('paused', !!why); }
    }
  }

  // ============================================================ nav
  function renderNav() {
    els.nav.innerHTML = '';
    const items = [['map', 'Map', 'hearthstone', openMap], ['quests', 'Quests', 'chest_box', openQuests], ['bags', 'Bags', 'coin', openBags], ['hero', 'Hero', 'sword', openHero], ['social', 'Social', 'bread', () => openSocial('group')]];
    for (const [k, label, icon, fn] of items) els.nav.append(h('button', { 'data-nav': k, onclick: fn }, img(art('icon', icon)), label));
  }
  // free bag slots, before they run out (#90): the count at G.BAG_WARN or fewer (amber), "Full" at none (red); a different
  // mark in a different corner from the Bags dot, which keeps meaning an upgrade or a new effect item
  function bagBadgeEl(inline) {
    const b = G.bagBadge(); if (!b) return null;
    return h('span', { class: 'bag-badge' + (b.full ? ' full' : '') + (inline ? ' inline' : ''), 'aria-label': b.full ? 'Bags full' : `${b.n} free bag ${b.n === 1 ? 'slot' : 'slots'}` }, b.text);
  }
  // worn gear at 50% or less (#551): its lowest durability on Hero, amber, and red at 0% once a piece gives no stats
  function gearBadgeEl() {
    const c = G.gearCondition(); if (c.low > 50) return null;
    return h('span', { class: 'bag-badge gear-badge' + (c.broken ? ' full' : ''), 'aria-label': c.broken ? `${c.broken} broken` : `Gear ${c.low}%` }, `${c.low}%`); /* red at 0%: a broken piece ("Broken" didn't fit the corner at 375 px) */
  }
  function renderNavDots() {
    const q = Object.keys(G.S.player.quests).some((id) => G.questState(id) === 'complete');
    const b = els.nav.querySelector('[data-nav="quests"]'); if (b) b.classList.toggle('dot', q);
    const s = els.nav.querySelector('[data-nav="social"]'); if (s) s.classList.toggle('dot', !!(G.S.queue && G.S.queue.popped) || friendsWaiting());
    const hb = els.nav.querySelector('[data-nav="hero"]'); if (hb) { hb.classList.toggle('dot', G.talentPoints(G.S.player).free > 0 || loreUnread() > 0); const old = hb.querySelector('.gear-badge'), gb = gearBadgeEl(); if (old) old.remove(); if (gb) hb.append(gb); }
    const bb = els.nav.querySelector('[data-nav="bags"]'); if (bb) { bb.classList.toggle('dot', G.bagDot()); const old = bb.querySelector('.bag-badge'), nb = bagBadgeEl(); if (old) old.remove(); if (nb) bb.append(nb); }
    const rmb = els.scene && els.scene.querySelector('.run-menu'); if (rmb) rmb.classList.toggle('dot', !!els.nav.querySelector('button.dot:not([data-nav="map"])')); // the hidden tabs' dots (#67)
    loreNotice();
  }

  // ============================================================ sheets / dialogs
  // A sheet opened from another sheet (Lore Journal or Talents from Hero, say) gets a Back button that reopens the one
  // before it, where it was. ui.sheetStack holds the way back; closing with × clears it.
  function openSheet(name, title, sub, fill, fromBack) {
    const prev = ui.sheet && ui.sheetDef && ui.sheet !== name ? Object.assign({}, ui.sheetDef, { scroll: ui.sheetBody ? ui.sheetBody.scrollTop : 0 }) : null;
    const stack = fromBack ? ui.sheetStack || [] : prev ? (ui.sheetStack || []).concat([prev]) : ui.sheet === name ? ui.sheetStack || [] : [];
    closeSheet();
    ui.sheetStack = stack;
    if (window.SND) window.SND.play('open', { vol: 0.5 });
    const body = h('div', { class: 'sheet-b' });
    const titleEl = h('h2', null, title, sub ? h('small', null, sub) : null);
    const backBtn = stack.length ? h('button', { class: 'sheet-backbtn', 'aria-label': 'Back', onclick: () => sheetBack() }, '‹ Back') : null;
    const sheet = h('div', { class: 'sheet sheet-' + name, onclick: (e) => e.stopPropagation() }, h('div', { class: 'sheet-h' }, backBtn, titleEl, h('button', { class: 'x', onclick: () => { if (window.SND) SND.play('close', { vol: 0.45 }); closeSheet(); }, 'aria-label': 'Close' }, '×')), body);
    const back = h('div', { class: 'sheet-back', onclick: closeSheet }, sheet);
    app.append(back);
    ui.sheet = name; ui.sheetEl = back; ui.sheetBody = body; ui.sheetTitle = titleEl; ui.sheetDef = { name, title, sub, fill }; sheetTop();
    ui.sheetFn = () => { const s = body.scrollTop; body.innerHTML = ''; fill(body, titleEl); body.scrollTop = s; placeEvLantern(); }; // a redraw can move the header (#287)
    sheet.addEventListener('animationend', placeEvLantern, { once: true });
    ui.sheetFn();
  }
  // in a run (#67) a sheet and its backdrop start below the scene, so the scene's menu stays one tap away: Bags -> Hero
  // is the menu, then Hero, as the tabs are outside a run
  function sheetTop() { if (ui.sheetEl) ui.sheetEl.style.top = app.classList.contains('runmode') && els.scene ? Math.min(app.classList.contains('fightview') ? 232 : 1e4, Math.round(els.scene.getBoundingClientRect().bottom - app.getBoundingClientRect().top)) + 'px' : ''; } // the fight view's tall world would leave a sheet no room
  // back to the sheet under this one, refreshed and where it was (the header's ‹ Back, and every Back on a sheet opened
  // from another, #113), or fallback() when there is none. Reopening the one before instead stacked a layer per tap.
  function sheetBack(fallback) {
    const d = (ui.sheetStack || []).pop(); if (!d) return fallback ? fallback() : closeSheet();
    openSheet(d.name, d.title, d.sub, d.fill, true); ui.sheetBody.scrollTop = d.scroll || 0;
  }
  function closeSheet() { if (ui.sheetEl) ui.sheetEl.remove(); ui.sheet = null; ui.sheetFn = null; ui.sheetEl = null; ui.sheetDef = null; ui.sheetStack = []; placeEvLantern(); }
  // the death recap (#192): one line per death in order, at most 5 then "+N more": name in class colour and the killing
  // blow, then the facts of the last 5 seconds in small muted text. Facts only.
  // the fight log (#295): the last lost fight as a text file, shared like a save file (the share sheet in the app, a
  // download in a browser); null when no lost fight is kept or files can't be saved here
  function fightLogButton(cls) {
    if (!window.FLOG || !FLOG.lost() || !window.SAVEFILE) return null;
    return h('button', { class: cls || 'btn alt', onclick: () => { const name = FLOG.fileName(); SAVEFILE.save(name, FLOG.text(), { title: 'Share fight log', mime: 'text/plain' }).then(() => { if (!SAVEFILE.inApp()) toast('Fight log saved', true); }, (e) => toast('Could not save the fight log: ' + ((e && e.message) || 'error'))); } },
      SAVEFILE.inApp() ? 'Share fight log' : 'Save fight log');
  }
  // after a death (#551): what it cost your gear, as label + value; nothing below level 10, where gear doesn't wear
  function gearLine() {
    const c = G.gearCondition(); if (G.S.player.level < 10 || c.low >= 100) return null;
    return h('p', { class: 'recap-gear' }, c.broken ? `Broken: ${c.broken} (no stats) · ` : `Gear: ${c.low}% · `, h('span', { html: 'Repair all: ' + moneyHtml(c.cost, false, true) }));
  }
  function recapDialog(of) { // of: a fight's deaths so far (you died while the group fights on, #597); else the last wipe's
    const R = of || G.recap; if (!R) return;
    document.querySelectorAll('.tip-card.fight-tip').forEach((e) => e.remove()); ui.cardQ = (ui.cardQ || []).filter((e) => !e.classList.contains('fight-tip')); // a fight's teaching card never covers the recap (#556)
    const shown = R.deaths.slice(0, 5), more = R.deaths.length - shown.length;
    showDialog([h('h3', null, R.self ? 'You died' : `Deaths (${R.deaths.length})`),
      h('div', { class: 'recap' }, ...shown.map((d) => { const x = G.recapText(d);
        return h('div', { class: 'recap-row' }, h('div', null, h('b', { class: 'cls-' + d.cls }, d.name), ' ' + x.head), h('small', null, x.facts)); }),
        more > 0 ? h('small', { class: 'recap-more' }, `+${more} more`) : null),
      R.self || R.deaths.some((d) => d.name === G.S.player.name) ? gearLine() : null, // you died: in a group too (#551)
      h('div', { class: 'btn-row' }, fightLogButton(), h('button', { class: 'btn', onclick: closeDialog }, 'Close'))], true);
  }
  // what Mentor Marks are (#598: first met as a loot line and a bare number in Journey); from the addMarks callers and
  // the account's spends in game.js and social.js
  function marksHelp() {
    const li = (t) => h('div', { class: 'obj' }, '· ' + t);
    showDialog([h('h3', null, 'Mentor Marks'), h('p', null, `Shared by all your characters. You have ${G.account().marks}.`),
      h('h4', null, 'Earned from'), li('Helping groups: Help Wanted and the daily Roulette'), li('Trials, raids, world bosses and featured dungeons'),
      li('Bounties, PvP at 60 and the Bloodsand Brawl'), li('Helping players in chat'), li('Torn debt notes, at a debt clerk'),
      h('h4', null, 'Spent on'), li('Heirlooms'), li('Upgrading and reforging endgame blue and purple gear'), li('Mounts, looks, Trialsworn cloaks and Renown'), li('Account bank tabs'),
      h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Close')], true);
  }
  // an item's tooltip with a Close button, as Bags → Inspect has (#598: quest rewards, vendors and lists had none)
  function showItem(it) { showDialog([itemTip(it), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Close')], true); }
  // dismissable: true closes on a tap outside; a function runs instead (a card opened from the group pop goes back to it, #325)
  // a dialog that asks something (an invite) says what happens if another dialog replaces it unanswered (#353)
  function showDialog(content, dismissable) {
    const lost = ui.dialog && ui.dialogLost; ui.dialogLost = null;
    closeDialog();
    if (lost) lost();
    const d = h('div', { class: 'dialog', onclick: () => { if (typeof dismissable === 'function') dismissable(); else if (dismissable) closeDialog(); } }, h('div', { class: 'card', onclick: (e) => e.stopPropagation() }, content));
    app.append(d); ui.dialog = d;
  }
  function closeDialog() { G.looking = false; ui.dialogLost = null; if (ui.dialog) ui.dialog.remove(); ui.dialog = null; if (ui.updPending) { const r = ui.updPending; setTimeout(() => { if (!ui.dialog && ui.updPending === r) offerUpdate(r); }, 600); } }

  // an effect item's strength from its upgrades, as a percentage (#42): the same for every effect, one decimal so every step moves it
  const fxPct = (it) => { const v = Math.round(D.fxGrow(it.fxScale, it.effect) * 1000) / 10; return (v % 1 ? v.toFixed(1) : String(v)) + '%'; };
  // a rare hunt's card (#43): the facts, as briefings give them, and when it was last seen
  function huntCard(r) {
    const M = D.MOBS[r.key], u = E.mobUnit(r.key, M.lvl[1]), t = Date.now(), seen = new Date(G.huntLastSeen(r.key, t)), k = (n) => (n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)));
    showDialog([h('h3', null, M.name), h('p', null, `Level ${M.lvl[1]}${M.elite ? ' elite' : ''} · ${k(u.maxHp)} health · hits for ${k(u.dmg[0])}–${k(u.dmg[1])}`),
      h('p', null, G.trophies()[r.key] ? `Trophy: taken by ${G.trophies()[r.key].by}` : 'Trophy: not yet'),
      h('p', null, `Rare at ${D.PLACES[r.place].name}. Spawns once every 6h, stays ~30 min. Last seen ${seen.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}. ${huntNext(r.key)[0].toUpperCase() + huntNext(r.key).slice(1)}.`),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Got it'))], true);
  }
  // Season's Finest (#593): the engine may be missing from a build, so every call checks for it first
  const finOn = () => typeof G.finestSeason === 'function' && typeof G.finest === 'function' && typeof G.finestRoles === 'function';
  const finMark = (id) => (id && typeof G.finestMark === 'function' ? G.finestMark(id) : null);
  const FIN_TIER = { best: 'Best', until: 'Next best' };
  // the crest on a Season's Finest piece: gold for Best, a quieter bronze for Next best (#593)
  const finName = (it) => { const f = finMark(it && it.id); return f ? h('span', { class: 'fin-nm' }, ' ', finCrest(f)) : null; };
  const finCrest = (tier, cls) => (FIN_TIER[tier] ? h('span', { class: 'fin-crest ' + tier + (cls ? ' ' + cls : ''), role: 'img', 'aria-label': `Season's Finest: ${FIN_TIER[tier]}` }, '⛉') : null);
  // ---------- item tooltip
  const statName = { str: 'Strength', agi: 'Agility', sta: 'Stamina', int: 'Intellect', spi: 'Spirit' };
  // who: another player's character ({ level, equip }), for a friend's gear: no "can you use it" or compare lines
  // o.noCmp: opened from the side-by-side card, which already compares
  // o.noSee: shown from the Season's Finest page itself, which never counts as seeing the piece (#593)
  function itemTip(it, extra, who, o) {
    const P = who || G.S.player;
    const t = h('div', { class: 'tooltip' });
    const fin = finMark(it.id);
    if (it.id && !(o && o.noSee) && typeof G.finestSee === 'function') G.finestSee(it.id);
    { const Q = D.QUALITY[it.q] || D.QUALITY[1], gear = D.GEAR_SLOTS.includes(it.slot); // v10.21: a header band in the item's colour
      t.style.setProperty('--qc', Q.color);
      t.append(h('div', { class: 'tip-h' }, h('span', { class: 'tip-ic' }, itemIcon(it)),
        h('div', null, h('div', { class: 'nm q' + it.q }, it.name, fin ? ' ' : null, finCrest(fin)), h('small', null, [Q.name, gear ? D.SLOT_LABEL[it.slot] : null, gear && it.lvl > 1 ? `Level ${it.lvl}` : null].filter(Boolean).join(' · '))))); }
    if (fin) t.append(h('div', { class: 'st fin-line ' + fin }, `Season's Finest: ${FIN_TIER[fin]}`));
    const upi = D.GEAR_SLOTS.includes(it.slot) ? G.upgradeInfo(it) : null;
    if (it.hard) t.append(h('div', { class: 'st', style: { color: '#ff8a5a' } }, `Dropped on Hard: ${G.HARD_STEPS} upgrade steps up`));
    if (it.trial60) t.append(h('div', { class: 'st', style: { color: 'var(--gold)' } }, 'Trial find: level 60'));
    if (upi && upi.ok) { // #284: says what 100% is, and how it rises
      t.append(h('div', { class: 'tip-ip', role: 'img', 'aria-label': `Item Power ${upi.pct}, max ${upi.capPct}` }, h('small', null, 'Item Power'), h('b', { class: 'tnum' }, upi.pct), h('span', { class: 'tip-ip-r' }, h('span', { class: 'tip-bar' }, h('i', { style: { width: Math.round(100 * upi.pct / upi.capPct) + '%' } })), h('small', null, upi.room ? `max ${upi.capPct}` : 'at its max'))));
      if (upi.room) t.append(h('div', { class: 'st', style: { color: '#7fd4ff', opacity: 0.75 } }, 'Mentor Marks raise it, up to the max.'));
    } else if (upi && (it.lvl || 0) >= D.UPGRADE.minLvl && G.itemPower(it) != null) t.append(h('div', { class: 'st', style: { color: '#7fd4ff' } }, `Item Power: ${G.itemPower(it)}`)); // level-57+ gear that can't be upgraded (greens, heirlooms) still says how strong it is
    const why = who ? null : blockReason(it);
    if (why) t.append(h('div', { class: 'red', style: { fontWeight: 800 } }, why.text));
    if (it.slot === 'quest') t.append(h('div', { class: 'st' }, 'Quest Item'));
    if (D.GEAR_SLOTS.includes(it.slot)) {
      const type = it.slot === 'weapon' ? { sword: 'Sword', axe: 'Axe', mace: 'Mace', dagger: 'Dagger', staff: 'Staff' }[it.wtype] : it.atype ? it.atype[0].toUpperCase() + it.atype.slice(1) : '';
      t.append(h('div', { class: 'flex st' }, h('span', null, D.SLOT_LABEL[it.slot]), h('span', { class: who || G.canUseItem(it) ? '' : 'red' }, type)));
      if (it.dmg) {
        t.append(h('div', { class: 'flex st' }, h('span', null, `${it.dmg[0]} - ${it.dmg[1]} Damage`), h('span', null, `Speed ${it.speed.toFixed(2)}`)));
        t.append(h('div', { class: 'st' }, `(${((it.dmg[0] + it.dmg[1]) / 2 / it.speed).toFixed(1)} damage per second)`));
      }
      if (it.armor) t.append(h('div', { class: 'st' }, `${it.armor} Armor`));
      if (!who && G.hasDur(it)) { const d = G.durOf(it); t.append(h('div', { class: d ? 'st' : 'red', style: d && d <= 20 ? { color: '#ff8a5a' } : null }, d ? `Durability: ${d}%` : 'Broken: no stats until repaired')); } // #502
      for (const k in (it.stats || {})) t.append(h('div', { class: 'st' }, `+${it.stats[k]} ${statName[k] || k}`));
      if (it.sp) t.append(h('div', { class: 'gr' }, `Equip: Increases damage and healing done by magical spells and effects by up to ${it.sp}.`));
      // an item effect (v10.10): its rule with real numbers at the item's level, "counts once", and what it did last run
      const F = G.effectOf(it);
      if (F) {
        t.append(h('div', { class: 'eff' }, h('b', null, `Effect: ${F.name}. `), F.desc(it.lvl || 1, D.fxGrow(it.fxScale, it.effect))));
        t.append(h('div', { class: 'eff dim', style: { fontSize: '12px' } }, `Effect strength ${fxPct(it)}`)); // 100% as dropped, up with each upgrade step (#42)
        if (!who && Object.values(G.S.player.equip || {}).some((x) => x && x !== it && x.effect === it.effect)) t.append(h('div', { class: 'eff dim' }, `You already have ${F.name}. It counts once.`));
        const L = !who && (G.S.player.fxLast || {})[it.effect];
        if (L) t.append(h('div', { class: 'dim' }, lastRunText(L)));
      }
      if (it.lvl > 1) t.append(h('div', { class: it.lvl > P.level ? 'red' : 'st' }, `Requires Level ${it.lvl}`));
    }
    if (it.slot === 'mat') t.append(h('div', { class: 'st' }, 'Trade Goods'));
    if (it.heal || it.mana) t.append(h('div', { class: 'gr' }, `Use: Restores ${it.heal ? it.heal[0] + ' to ' + it.heal[1] + ' health' : it.mana[0] + ' to ' + it.mana[1] + ' mana'}. Works in combat. 2 min cooldown shared by all potions.`));
    if (it.buff) t.append(h('div', { class: 'gr' }, `Use: ${Object.entries(it.buff).map(([k, v]) => `+${v} ${statName[k] || k}`).join(', ')} for ${it.flask ? '2 hours. A flask stays when you die. It replaces an elixir (one at a time).' : '1 hour. One elixir or flask at a time.'}`));
    if (it.wdmg) t.append(h('div', { class: 'gr' }, `Use: Your weapon deals +${it.wdmg} damage for 30 min.`));
    if (it.slot === 'kit') t.append(h('div', { class: 'gr' }, `Use: Permanently adds ${it.kit} armor to your chest, legs, feet or hands gear (the first one without a kit this good).`));
    if (it.bag) t.append(h('div', { class: 'gr' }, it.matBag ? `${it.bag} Slot Materials Bag. Use: equip it to carry ${it.bag} more trade goods (ore, herbs, cloth, leather, fish). Nothing else goes in it.` : `${it.bag} Slot Bag. Use: equip it to carry ${it.bag} more items (up to ${D.BAG_SLOTS} bags).`));
    if (it.teaches) { const r = D.RECIPES[it.teaches], mk = D.ITEMS[r.makes]; t.append(h('div', { class: 'gr' }, `Use: Teaches you how to make ${mk.name}. Requires ${D.PROFESSIONS[r.prof].name} (${r.sk[0]}).`)); }
    if (it.kit && D.GEAR_SLOTS.includes(it.slot)) t.append(h('div', { class: 'gr' }, `Armor kit: +${it.kit} armor`));
    if (it.crafter) t.append(h('div', { class: 'dim' }, `<Made by ${it.crafter}>`));
    if (it.restore) t.append(h('div', { class: 'gr' }, `Use: Restores ${it.restore} ${it.slot === 'food' ? 'health' : 'mana'} over ${it.slot === 'food' ? G.EAT_SECS : G.DRINK_SECS} sec. Must remain seated while ${it.slot === 'food' ? 'eating' : 'drinking'}.`));
    if (it.desc) t.append(h('div', { class: 'gr' }, it.desc));
    const base = D.ITEMS[it.id] || {};
    const setId = it.set || base.set;
    if (setId) {
      const SET = D.SETS[setId];
      const worn = Object.values(P.equip).filter((e) => e && (e.set || (D.ITEMS[e.id] || {}).set) === setId).length;
      t.append(h('div', { style: { color: '#ffd100' } }, `${SET.name} (${worn}/${SET.pieces})`), h('div', { class: worn >= SET.mask ? 'gr' : 'dim' }, `(${SET.mask}) Set: you wear the Grey Hood mask.`));
    }
    if (it.look || base.look) t.append(h('div', { style: { color: '#ff80ff' } }, 'Appearance: shows on your character'));
    if ((it.source || base.source) && (!who || B.itemTellable(it.id, G.S.player.level))) t.append(h('div', { class: 'dim' }, (/^(Quest|Grows with you)/.test(it.source || base.source) ? '' : 'Drops from ') + (it.source || base.source))); // someone else's gear: only a place you may be told of (#303)
    if (it.sell && !it.noSell && it.slot !== 'quest') t.append(h('div', { class: 'dim', html: 'Sell Price: ' + moneyHtml(it.sell) }));
    const cmp = who || (o && o.noCmp) ? null : compareBlock(it);
    if (cmp) t.append(cmp);
    if (extra) t.append(extra);
    return t;
  }
  // the one fact line under an item's name in Bags (#537): for gear, Upgrade or not and the biggest changes against what you
  // wear; for anything else, what it does. The whole tooltip is one tap away (Inspect).
  const SHORT = { str: 'Str', agi: 'Agi', sta: 'Sta', int: 'Int', spi: 'Spi', sp: 'SP', armor: 'Armor', dps: 'DPS' };
  function itemBrief(it) {
    const P = G.S.player, line = (cls, ...k) => h('div', { class: 'bag-fact ' + cls }, ...k);
    const why = blockReason(it);
    if (why) return line('red', why.text);
    if (D.GEAR_SLOTS.includes(it.slot)) {
      const F = G.effectOf(it); if (F) return line('eff', `◆ Effect: ${F.name}`);
      const cur = P.equip[it.slot]; if (cur === it) return line('dim', 'Equipped');
      const val = (x, k) => (!x ? 0 : k === 'dps' ? (x.dmg ? (x.dmg[0] + x.dmg[1]) / 2 / x.speed : 0) : k === 'armor' ? x.armor || 0 : k === 'sp' ? x.sp || 0 : (x.stats && x.stats[k]) || 0);
      const diffs = ['dps', 'str', 'agi', 'sta', 'int', 'spi', 'sp', 'armor'].map((k) => [k, val(it, k) - val(cur, k)]).filter(([, d]) => Math.abs(d) >= 0.5).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
      const up = G.isUpgrade(it);
      return line('', h('b', { class: up ? 'gr' : 'dim' }, up ? '▲ Upgrade' : cur ? 'No upgrade' : 'Slot empty'), ...diffs.map(([k, d]) => h('span', { class: d > 0 ? 'gr' : 'red' }, ` · ${d > 0 ? '+' : '−'}${Math.round(Math.abs(d))} ${SHORT[k]}`)));
    }
    if (it.heal || it.mana) return line('gr', `Restores ${it.heal ? it.heal[0] + '–' + it.heal[1] + ' health' : it.mana[0] + '–' + it.mana[1] + ' mana'}`);
    if (it.restore) return line('gr', `Restores ${it.restore} ${it.slot === 'food' ? 'health' : 'mana'} over ${it.slot === 'food' ? G.EAT_SECS : G.DRINK_SECS} sec`);
    if (it.buff) return line('gr', Object.entries(it.buff).map(([k, v]) => `+${v} ${statName[k] || k}`).join(', ') + (it.flask ? ' · 2 hours' : ' · 1 hour'));
    if (it.bag) return line('gr', `${it.bag} Slot ${it.matBag ? 'Materials ' : ''}Bag`);
    if (it.teaches && D.RECIPES[it.teaches]) return line('gr', `Teaches ${D.ITEMS[D.RECIPES[it.teaches].makes].name}`);
    if (it.slot === 'mat') return line('dim', 'Trade Goods');
    if (it.q === 0) return line('dim', 'Junk · sell it');
    return null;
  }
  const GEAR_ROWS = [['dps', 'Damage per second', 1], ['armor', 'Armor', 0], ['str', 'Strength', 0], ['agi', 'Agility', 0], ['sta', 'Stamina', 0], ['int', 'Intellect', 0], ['spi', 'Spirit', 0], ['sp', 'Spell power', 0]];
  const gearVal = (x, k) => (!x ? 0 : k === 'dps' ? (x.dmg ? (x.dmg[0] + x.dmg[1]) / 2 / x.speed : 0) : k === 'armor' ? x.armor || 0 : k === 'sp' ? x.sp || 0 : (x.stats && x.stats[k]) || 0);
  // Two items side by side: a drop (or a bag item) against the one you wear. Stat names run down the middle, the new
  // item's numbers under it with the difference, yours under yours; then what each Effect does. A tap on either item
  // opens its whole tooltip. Only for gear you can use with something worn in its slot; canCompare says so.
  const canCompare = (it) => { const cur = D.GEAR_SLOTS.includes(it.slot) && G.S.player.equip[it.slot]; return !!cur && cur !== it && G.canUseItem(it); };
  function compareCard(it, label, reopen) {
    const P = G.S.player, cur = P.equip[it.slot], mine = 'Equipped';
    if (it.id && typeof G.finestSee === 'function') G.finestSee(it.id);
    const head = (x, tag) => h('button', { class: 'cmp-it', style: `--qc:${(D.QUALITY[x.q] || D.QUALITY[1]).color}`, 'aria-label': `${tag}: ${x.name}. See its details`,
      onclick: () => showDialog([itemTip(x, null, null, { noCmp: true }), h('button', { class: 'btn alt wide', onclick: reopen }, 'Back')], reopen) },
    h('small', null, tag + ' ⓘ'), itemIcon(x, 'cmp-ic'), h('b', { class: 'q' + x.q }, x.name));
    const grid = h('div', { class: 'cmp-g' });
    // plain: a number that is neither better nor worse when higher (weapon speed)
    const row = (name, a, b, dp, plain) => {
      const d = a == null || b == null ? 0 : Number(a.toFixed(dp)) - Number(b.toFixed(dp)), n = (v) => (v == null ? '–' : v ? v.toFixed(dp) : '0');
      grid.append(h('div', { class: 'cmp-r' }, h('span', { class: 'cmp-a' }, d && !plain ? h('i', { class: d > 0 ? 'up' : 'down' }, `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(dp)}`) : null, h('b', null, n(a))), h('span', { class: 'cmp-n' }, name), h('span', { class: 'cmp-b' }, n(b))));
    };
    const pa = G.itemPower(it), pb = G.itemPower(cur);
    if (pa != null || pb != null) row('Item Power', pa, pb, 0);
    for (const [k, name, dp] of GEAR_ROWS) {
      const a = gearVal(it, k), b = gearVal(cur, k);
      if (a || b) row(name, a, b, dp);
      if (k === 'dps' && (it.speed || cur.speed)) row('Speed', it.speed, cur.speed, 2, true);
    }
    const fa = G.effectOf(it), fb = G.effectOf(cur), up = G.itemScore(it, P.cls, G.role()) - G.itemScore(cur, P.cls, G.role());
    // the game doesn't judge an effect by stats (v10.10)
    const verdict = fa || fb ? ['eff', '◆ Upgrade or not depends on the Effect'] : up > 0.01 ? ['up', '▲ Upgrade for you'] : up < -0.01 ? ['down', '▼ Downgrade for you'] : ['', 'About the same for you'];
    const eff = (x, F, tag, more) => { const L = (P.fxLast || {})[x.effect]; return h('div', { class: 'cmp-e' }, h('div', null, h('b', { class: 'eff' }, F.name), h('small', null, tag)), h('p', null, F.desc(x.lvl || 1, D.fxGrow(x.fxScale, x.effect))), more ? h('small', null, more) : null, L ? h('small', null, lastRunText(L)) : null); };
    const same = fa && fb && it.effect === cur.effect;
    const twice = fa && !same && Object.values(P.equip).some((x) => x && x !== cur && x !== it && x.effect === it.effect);
    const setOf = (x) => D.SETS[x.set || (D.ITEMS[x.id] || {}).set], why = blockReason(it), fin = finMark(it.id);
    const note = (cls, t) => h('div', { class: 'cmp-note ' + cls }, t);
    return h('div', { class: 'cmp' },
      h('div', { class: 'cmp-h' }, head(it, label), head(cur, mine)),
      why ? note('down', why.text) : null,
      fin ? note('fin', `Season's Finest: ${FIN_TIER[fin]}`) : null,
      it.hard ? note('', `Dropped on Hard: ${G.HARD_STEPS} upgrade steps up`) : null,
      grid,
      G.hasDur(cur) && !G.durOf(cur) ? note('down', 'Yours is broken: no stats until repaired') : null,
      setOf(it) !== setOf(cur) ? [[it, label], [cur, mine]].filter(([x]) => setOf(x)).map(([x, t]) => note('fin', `${t}: part of ${setOf(x).name}`)) : null,
      h('div', { class: 'cmp-v ' + verdict[0] }, verdict[1]),
      same ? eff(it, fa, 'On both', `Effect strength ${fxPct(it)}, yours ${fxPct(cur)}`) : [fa ? eff(it, fa, label, twice ? `You already have ${fa.name}. It counts once.` : null) : null, fb ? eff(cur, fb, mine) : null]);
  }
  // Stat-by-stat difference against what's in that slot now.
  function compareBlock(it) {
    const P = G.S.player;
    if (!D.GEAR_SLOTS.includes(it.slot)) return null;
    const cur = P.equip[it.slot];
    if (cur === it) return null;
    const box = h('div', { style: { marginTop: '8px', paddingTop: '6px', borderTop: '1px solid #3a3a50', display: 'grid', gap: '1px' } });
    if (!G.canUseItem(it)) { box.append(h('div', { class: 'red' }, `Your class can't use this.`)); return box; }
    box.append(h('div', { class: 'dim' }, cur ? `Compared to your ${cur.name}:` : `Your ${D.SLOT_LABEL[it.slot]} slot is empty.`));
    let any = false;
    for (const [k, label, dp] of GEAR_ROWS) {
      const d = gearVal(it, k) - gearVal(cur, k);
      if (Math.abs(d) < 0.05) continue;
      any = true;
      box.append(h('div', { class: d > 0 ? 'gr' : 'red' }, `${d > 0 ? '+' : ''}${d.toFixed(dp)} ${label}`));
    }
    if (!any && cur) box.append(h('div', { class: 'dim' }, 'Same stats.'));
    const up = G.itemScore(it, P.cls, G.role()) - G.itemScore(cur, P.cls, G.role()); // by role: a bear weighs tank stats (#533)
    if (G.effectOf(it) || G.effectOf(cur)) box.append(h('div', { class: 'eff', style: { fontWeight: 800 } }, '◆ Effect: whether it is better depends on the fight. Its Effect line says what it does, and what it did in your last run.')); // the game doesn't judge an effect by stats (v10.10)
    else box.append(h('div', { style: { fontWeight: 800, color: up > 0.01 ? '#2dff2d' : up < -0.01 ? '#ff5b4b' : '#b0b0b0' } }, up > 0.01 ? '▲ Upgrade for you' : up < -0.01 ? '▼ Downgrade for you' : 'About the same for you'));
    if ((it.lvl || 1) > P.level) box.append(h('div', { class: 'red' }, `You can equip it at level ${it.lvl}.`));
    return box;
  }
  function blockReason(it) {
    const P = G.S.player;
    if (!D.GEAR_SLOTS.includes(it.slot)) return null;
    if (!G.canUseItem(it)) {
      const what = it.slot === 'weapon' || it.slot === 'ranged' ? ({ sword: 'Swords', axe: 'Axes', mace: 'Maces', dagger: 'Daggers', staff: 'Staves', bow: 'Bows' }[it.wtype] || 'this') : it.atype ? it.atype[0].toUpperCase() + it.atype.slice(1) : 'this';
      return { kind: 'class', text: `${D.CLASSES[P.cls].name}s can't use ${what}` };
    }
    if ((it.lvl || 1) > P.level) return { kind: 'level', text: `Requires level ${it.lvl}`, lvl: it.lvl };
    return null;
  }
  // Icon wrapper that tints unusable gear red, with a level number or a cross.
  function itemIcon(it, cls) {
    const why = blockReason(it), fin = finMark(it.id);
    return h('div', { class: (cls || 'ic') + (why ? ' cant' : '') + (fin ? ' fin-ic' : '') }, img(art('icon', it.icon)), why ? h('span', { class: 'why' }, why.kind === 'level' ? String(why.lvl) : '✕') : null, finCrest(fin, 'fin-b'));
  }
  // "Last run: 1,240 damage, 6% of yours": the fact a player judges an effect by (there is no damage meter)
  function lastRunText(L) {
    const when = L.run ? 'Last run' : 'Last fight', n = (x) => Math.round(x).toLocaleString('en-US'), of = (a, b) => (b > 0 ? `, ${Math.max(0, Math.round((a / b) * 100))}% of yours` : '');
    if (!L.amount) return `${when}: it didn't trigger.`;
    if (L.kind === 'heal') return `${when}: ${n(L.amount)} healing${of(L.amount, L.heal)}.`;
    if (L.kind === 'shield') return `${when}: ${n(L.amount)} damage absorbed${L.taken > 0 ? `, ${Math.round((L.amount / L.taken) * 100)}% of what hit you` : ''}.`;
    if (L.kind === 'mana') return `${when}: ${n(L.amount)} mana back.`;
    if (L.kind === 'power') return `${when}: ${n(L.amount)} rage or energy back.`;
    if (L.kind === 'kills') return `${when}: haste after ${n(L.amount)} kill${L.amount === 1 ? '' : 's'}.`;
    if (L.kind === 'crits') return `${when}: ${n(L.amount)} sure critical hit${L.amount === 1 ? '' : 's'}.`;
    return `${when}: ${n(L.amount)} damage${of(L.amount, L.dmg)}.`;
  }
  // Short tag for lists: ▲ upgrade, or why you can't use it.
  // a roll's Need is the main button only for gear you can use, as the roll tip says "Need if you will use it"; Need stays
  // allowed on anything (bots play by the same rules), it is just shown plain (issue #14)
  const needFirst = (it) => !D.GEAR_SLOTS.includes(it.slot) || G.canUseItem(it);
  function gearTag(it) {
    const P = G.S.player;
    if (!D.GEAR_SLOTS.includes(it.slot)) return null;
    if (!G.canUseItem(it)) return h('span', { style: { color: '#ff5b4b', fontWeight: 700, marginLeft: '6px' } }, "Can't use");
    if ((it.lvl || 1) > P.level) return h('span', { style: { color: '#ff5b4b', fontWeight: 700, marginLeft: '6px' } }, `Level ${it.lvl}`);
    if (G.effectOf(it)) return h('span', { class: 'eff', style: { fontWeight: 900, marginLeft: '6px' } }, '◆ Effect'); // judged by the fight, not the stats (v10.10)
    if (G.isUpgrade(it)) return h('span', { style: { color: '#2dff2d', fontWeight: 900, marginLeft: '6px' } }, '▲ Upgrade');
    return null;
  }

  // ---------- map
  const MAPS = {
    elwynn: { stormwind_bank: [30, 60], stormwind: [92, 56], stormwind_gate: [135, 130], northshire_vineyards: [170, 62], northshire_abbey: [215, 88], echo_ridge: [300, 52], goldshire: [150, 228], fargodeep: [110, 330], brackwell: [215, 352], crystal_lake: [270, 250], forests_edge: [42, 300] },
    mulgore: { thunder_bluff: [110, 70], bloodhoof_village: [175, 205], camp_narache: [220, 340], brambleblade_ravine: [300, 300], palemane_rock: [70, 250], venture_mine: [290, 120], golden_plains: [180, 110] },
    tirisfal: { scarlet_monastery_gate: [310, 40], undercity: [285, 110], brill: [200, 180], deathknell: [60, 300], night_web_hollow: [40, 225], agamand_mills: [150, 90], garrens_haunt: [210, 60], scarlet_watch_post: [300, 250] },
    durotar: { orgrimmar: [150, 52], thunder_ridge: [80, 130], razor_hill: [200, 215], tiragarde_keep: [292, 185], echo_isles: [268, 325], valley_of_trials: [140, 300], burning_blade_coven: [62, 336] },
    teldrassil: { darnassus: [60, 110], dolanaar: [190, 200], shadowglen: [280, 90], shadowthread_cave: [312, 36], lake_alameth: [205, 318], banethil_barrow: [300, 250], fel_rock: [110, 290] },
    westfall: { furlbrow_farm: [250, 60], saldean_farm: [170, 110], sentinel_hill: [190, 225], jangolode_mine: [70, 150], molsen_farm: [260, 300], the_longshore: [50, 320], dagger_hills: [150, 355], gold_coast_quarry: [42, 92], moonbrook: [205, 285], the_dead_acre: [298, 362] },
    barrens: { far_watch: [290, 90], crossroads: [175, 175], forgotten_pools: [90, 150], stagnant_oasis: [230, 290], razormane_grounds: [270, 205], thorn_hill: [110, 330], sludge_fen: [215, 62], lushwater_oasis: [155, 262], baeldun_digsite: [52, 368], razorfen_gate: [60, 270] },
    redridge: { three_corners: [40, 300], lakeshire: [140, 205], lake_everstill: [195, 262], redridge_canyons: [70, 120], althers_mill: [160, 92], renders_valley: [262, 335], stonewatch_keep: [285, 205], galardell_valley: [272, 80] },
    tanaris: { gadgetzan: [170, 80], waterspring_field: [250, 150], thistleshrub_valley: [60, 200], lost_rigger_cove: [45, 360], noxious_lair: [285, 60], eastmoon_ruins: [260, 260], dunemaul_compound: [210, 340], zul_farrak_gate: [80, 90], coinworks_gate: [130, 60] },
    ungoro: { marshals_refuge: [240, 60], the_slithering_scar: [300, 150], golakka_hot_springs: [70, 150], fire_plume_ridge: [170, 190], terror_run: [270, 250], lakkari_tar_pits: [200, 320], the_marshlands: [70, 300] },
    steppes: { blackrock_mountain: [50, 170], terror_wing_path: [90, 60], flame_crest: [220, 60], blackrock_stronghold: [160, 150], dreadmaul_rock: [270, 190], ruins_of_thaurissan: [120, 280], morgans_vigil: [280, 310], molten_core_gate: [52, 248] },
    plaguelands: { hearthglen: [190, 60], stratholme_gate: [305, 45], the_bulwark: [40, 200], felstone_field: [110, 220], dalson_tears: [190, 170], andorhal: [180, 290], the_writhing_haunt: [270, 290], chillwind_camp: [100, 340], caer_darrow: [250, 360] },
    winterspring: { everlook: [230, 200], frostsaber_rock: [140, 150], ice_thistle_hills: [60, 90], lake_keltheril: [150, 250], winterfall_village: [280, 110], frostwhisper_gorge: [280, 300], mazthoril: [200, 340] },
    tidewatch: { brightwater_landing: [60, 330], saltmarsh_shallows: [60, 220], kelpwood: [120, 110], drowned_orchards: [180, 290], archive_steps: [290, 330], sael_anor_outskirts: [240, 170] },
    skullreef: { bloodtide_landing: [280, 330], coralbone_beach: [290, 220], screaming_grotto: [230, 110], sunken_pier: [160, 300], loas_rest: [110, 180], temple_steps: [50, 290] },
    stormveil: { drowned_causeway: [170, 260], tidecrown_gate: [170, 110] },
    feralas: { feathermoon_stronghold: [45, 170], camp_mojache: [270, 170], frayfeather_highlands: [150, 90], woodpaw_hills: [230, 80], gordunni_outpost: [180, 260], the_forgotten_coast: [60, 300], lower_wilds: [300, 290], maraudon_gate: [240, 20] },
    arathi: { silverleaf_lodge: [60, 250], refuge_pointe: [170, 180], hammerfall: [300, 150], highland_plains: [110, 200], drywhisker_gorge: [290, 250], witherbark_village: [70, 310], stromgarde_keep: [120, 300], boulderfist_hall: [285, 340], circle_of_west_binding: [160, 90] },
    stranglethorn: { rebel_camp: [170, 45], grom_gol: [40, 250], nesingwary_camp: [150, 150], lake_nazferiti: [235, 185], zuuldaia_ruins: [55, 150], kurzen_compound: [285, 90], venture_base_camp: [270, 285], balia_mah_ruins: [120, 330], zul_kunda: [205, 365] },
    wetlands: { menethil_harbor: [60, 250], bluegill_marsh: [70, 130], whelgars_excavation: [170, 300], saltspray_glen: [140, 60], dun_modr: [230, 160], angerfang_encampment: [295, 280] },
    ashenvale: { astranaar: [110, 190], splintertree_post: [290, 185], the_zoram_strand: [30, 150], mystral_lake: [180, 270], thistlefur_village: [120, 70], the_howling_vale: [205, 118], satyrnaar: [292, 70], felfire_hill: [305, 300] },
    duskwood: { darkshire: [170, 200], brightwood_grove: [90, 130], raven_hill_cemetery: [45, 245], the_hushed_bank: [250, 110], vulgol_ogre_mound: [285, 250], tranquil_gardens: [215, 300], the_rotting_orchard: [150, 365] },
    hillsbrad: { tarren_mill: [220, 110], hillsbrad_fields: [160, 220], azurelode_mine: [85, 300], durnholde_keep: [265, 290], alterac_foothills: [210, 40], growless_cave: [110, 60], pyrewood_village: [40, 150] },
    stonetalon: { malakajin: [250, 362], webwinder_path: [205, 285], grimtotem_post: [300, 290], sun_rock_retreat: [160, 200], charred_vale: [55, 235], windshear_crag: [265, 150], cragpool_lake: [215, 60], mirkfallon_lake: [110, 100] },
    dunmorogh: { ironforge: [170, 70], kharanos: [175, 210], grizzled_den: [190, 325], frostmane_hold: [62, 165], amberstill_ranch: [292, 205], anvilmar: [78, 330], coldridge_cave: [34, 262], gnomeregan_gate: [95, 100] }, // the gates were missing from their maps (#134)
    // #136: Saltmarsh's map, and Rumhook Bay's (a map of its own inside The Vinewild, opened from a marker on it)
    dustwallow: { brackenwall_village: [90, 80], the_quagmire: [160, 180], theramore_isle: [280, 210], scorched_fen: [110, 280], the_wyrmbog: [200, 300], onyxias_lair_gate: [262, 352] },
    rumhook: { thunderhowl_rise: [200, 70], bonegrin_warcamp: [262, 140], bloodsand_arena: [75, 110], rumhook_bay: [110, 190], bonded_yard: [250, 250], saltpenny_wharf: [80, 300], blackgull_cove: [175, 345] },
  };
  // a map inside a zone's map (#136): its name, the zone it sits in, where its marker sits on that zone's map, the place
  // there its road starts from, and where the way back sits on its own map
  const SUBMAPS = { rumhook: { name: 'Rumhook Bay', parent: 'stranglethorn', at: [282, 344], from: 'zul_kunda', back: [100, 20], backFrom: 'thunderhowl_rise' } };
  // the map a place is drawn on: a sub-map that holds it, or its zone's
  const mapOf = (place) => { for (const k in SUBMAPS) if (MAPS[k][place]) return k; return (D.PLACES[place] || {}).region || 'elwynn'; };
  const mapName = (k) => (SUBMAPS[k] ? SUBMAPS[k].name : (D.REGIONS[k] || {}).name || k);
  const MAP_BG = {
    tanaris: `<defs><radialGradient id="maptn" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#e0c070"/><stop offset="1" stop-color="#9a7a3a"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#maptn)"/>
        <path d="M0 330 C40 320 60 380 40 400 H0Z" fill="#3a7a9a" opacity=".8"/>
        <text x="170" y="390" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#4a3010" opacity=".85">Sirocco · contested</text>`,
    ungoro: `<defs><radialGradient id="mapug" cx="50%" cy="48%" r="72%"><stop offset="0" stop-color="#5a8a3a"/><stop offset="1" stop-color="#23401c"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapug)"/>
        <path d="M0 0 H340 V400 H0Z M170 30 C300 30 330 200 300 330 C250 400 90 400 40 330 C10 200 40 30 170 30Z" fill="#5a4a36" fill-rule="evenodd" opacity=".75"/>
        <path d="M150 170 L170 140 L190 170 Z" fill="#c0502a" opacity=".85"/>
        <text x="170" y="392" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#f0e8d0" opacity=".85">Greenmaw Crater · contested</text>`,
    steppes: `<defs><radialGradient id="mapbs" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#6a3a28"/><stop offset="1" stop-color="#2a1610"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapbs)"/>
        <path d="M0 110 L60 90 L100 140 L70 230 L0 240Z" fill="#1a1210" opacity=".8"/>
        <path d="M130 200 C170 220 200 240 250 230" stroke="#e06a20" stroke-width="3" fill="none" opacity=".6"/>
        <text x="170" y="392" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#f8d0a0" opacity=".85">The Cinderfields · contested</text>`,
    plaguelands: `<defs><radialGradient id="mapwp" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#7a7a4a"/><stop offset="1" stop-color="#3a3a24"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapwp)"/>
        <ellipse cx="250" cy="372" rx="70" ry="22" fill="#3a5a6a" opacity=".85"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e8e8c8" opacity=".85">Rotmoor · contested</text>`,
    winterspring: `<defs><radialGradient id="mapwsp" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#e8f0f8"/><stop offset="1" stop-color="#9aaec4"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapwsp)"/>
        <ellipse cx="150" cy="255" rx="50" ry="24" fill="#8ab4d0" opacity=".8"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#2a3a50" opacity=".85">Icewold · contested</text>`,
    tidewatch: `<defs><radialGradient id="maptw" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#5a9a7a"/><stop offset="1" stop-color="#244a40"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="#2a5a7a"/>
        <path d="M20 380 C0 250 30 90 110 60 C200 30 300 90 320 200 C330 300 300 370 240 390 Z" fill="url(#maptw)"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e8f4f0" opacity=".85">Tidewatch Coast · Accord</text>`,
    skullreef: `<defs><radialGradient id="mapsr" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#8a9a5a"/><stop offset="1" stop-color="#3a4a2a"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="#2a5a7a"/>
        <path d="M30 330 C20 240 60 150 120 140 C140 80 220 70 260 110 C320 150 330 260 310 340 C280 390 90 390 30 330 Z" fill="url(#mapsr)"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#f0f0d8" opacity=".85">Skullreef Isles · Krugar</text>`,
    stormveil: `<defs><radialGradient id="mapsv" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#3a6a8a"/><stop offset="1" stop-color="#10283a"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapsv)"/>
        <path d="M160 400 L160 130 L180 130 L180 400 Z" fill="#6a7a80" opacity=".8"/>
        <text x="170" y="390" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#d8ecf4" opacity=".85">The Stormveil Reach · contested</text>`,
    feralas: `<defs><radialGradient id="mapfr" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#3a6a3a"/><stop offset="1" stop-color="#1c341c"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapfr)"/>
        <path d="M0 0 H30 C20 150 40 260 20 400 H0Z" fill="#3d5f7a" opacity=".85"/>
        <text x="170" y="390" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e8f0e0" opacity=".85">Ferndeep · contested</text>`,
    arathi: `<defs><radialGradient id="mapah" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#8a9a52"/><stop offset="1" stop-color="#4a5a2c"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapah)"/>
        <path d="M0 0 H20 V400 H0Z" fill="#5a5a50" opacity=".6"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#f8f4e0" opacity=".85">Kinloch Highlands · contested</text>`,
    rumhook: `<defs><radialGradient id="maprh" cx="45%" cy="40%" r="75%"><stop offset="0" stop-color="#4a7a32"/><stop offset="1" stop-color="#1e3816"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#maprh)"/>
        <path d="M0 140 C30 170 40 230 30 300 C24 340 60 372 130 384 C200 396 270 380 340 392 V400 H0Z" fill="#2f6a8a" opacity=".85"/>
        <path d="M0 140 C20 120 10 60 0 40Z" fill="#2f6a8a" opacity=".6"/>
        <ellipse cx="250" cy="250" rx="34" ry="20" fill="#5a4a32" opacity=".45"/>
        <text x="330" y="392" text-anchor="end" font-family="Marcellus SC, serif" font-size="12" fill="#f0f8e0" opacity=".85">Rumhook Bay · The Vinewild</text>`,
    dustwallow: `<defs><radialGradient id="mapsm" cx="45%" cy="45%" r="75%"><stop offset="0" stop-color="#5c6a46"/><stop offset="1" stop-color="#262e1c"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapsm)"/>
        <path d="M340 0 H306 C320 120 300 260 318 400 H340Z" fill="#2f5a7a" opacity=".85"/>
        <ellipse cx="150" cy="200" rx="64" ry="36" fill="#3a5a4a" opacity=".5"/>
        <ellipse cx="110" cy="286" rx="34" ry="18" fill="#6a3a22" opacity=".45"/>
        <ellipse cx="205" cy="312" rx="40" ry="22" fill="#4a3a5a" opacity=".35"/>
        <text x="170" y="22" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#eef0e0" opacity=".85">Saltmarsh · contested</text>`,
    stranglethorn: `<defs><radialGradient id="mapv" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#3f6a2c"/><stop offset="1" stop-color="#1c3314"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapv)"/>
        <path d="M0 0 H24 C14 120 34 260 16 400 H0Z" fill="#2f6a8a" opacity=".85"/>
        <ellipse cx="235" cy="185" rx="36" ry="22" fill="#3d7a8a" opacity=".7"/>
        <text x="170" y="390" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#f0f8e0" opacity=".85">The Vinewild · contested</text>`,
    wetlands: `<defs><radialGradient id="mapl" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#5a6a4a"/><stop offset="1" stop-color="#2c3424"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapl)"/>
        <path d="M0 0 H30 C20 120 40 220 20 400 H0Z" fill="#3d5f7a" opacity=".85"/>
        <ellipse cx="80" cy="140" rx="40" ry="28" fill="#3a5a4a" opacity=".6"/>
        <path d="M340 180 C300 200 290 240 320 300 L340 300Z" fill="#23261f" opacity=".7"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#eef0e0" opacity=".85">Greenfen</text>`,
    ashenvale: `<defs><radialGradient id="mapa" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#3a4f5a"/><stop offset="1" stop-color="#1c2430"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapa)"/>
        <path d="M0 0 H22 C12 120 30 220 14 400 H0Z" fill="#2f5f7f" opacity=".85"/>
        <ellipse cx="110" cy="195" rx="34" ry="22" fill="#3d6f9a" opacity=".6"/><ellipse cx="180" cy="275" rx="30" ry="16" fill="#3d6f9a" opacity=".7"/>
        <ellipse cx="305" cy="300" rx="26" ry="20" fill="#3a6a2a" opacity=".5"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e8e0f8" opacity=".85">Elderglen · contested</text>`,
    duskwood: `<defs><radialGradient id="mapd" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#2e3a4a"/><stop offset="1" stop-color="#12161e"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapd)"/>
        <circle cx="300" cy="40" r="18" fill="#d8dde8" opacity=".5"/>
        <path d="M250 110 C230 160 250 200 285 250" stroke="#2a4a6a" stroke-width="10" fill="none" opacity=".7"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#dfe6f2" opacity=".85">Wraithwood</text>`,
    hillsbrad: `<defs><radialGradient id="maph" cx="50%" cy="50%" r="75%"><stop offset="0" stop-color="#5e8a4a"/><stop offset="1" stop-color="#2e4a26"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#maph)"/>
        <path d="M0 0 H340 V70 C260 50 180 80 100 50 C60 40 20 60 0 50Z" fill="#e8eef2" opacity=".55"/>
        <path d="M0 110 C20 140 30 160 40 150 L0 200Z" fill="#23301e" opacity=".8"/>
        <text x="170" y="390" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#f0f4e0" opacity=".85">Greymead Foothills</text>`,
    redridge: `<defs><radialGradient id="mapr" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#a0643a"/><stop offset="1" stop-color="#5a3420"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapr)"/>
        <path d="M120 230 C160 215 220 240 250 262 C230 292 175 300 140 280 C120 265 110 245 120 230Z" fill="#3d6fa0" opacity=".85"/>
        <path d="M0 330 C40 320 60 300 40 300 C80 270 110 230 140 205 C200 200 240 200 285 205" stroke="#7a4a2a" stroke-width="8" fill="none" opacity=".45"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#ffe8cc" opacity=".85">Stoneharrow Mountains</text>`,
    stonetalon: `<defs><radialGradient id="maps" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#6a6878"/><stop offset="1" stop-color="#34323e"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#maps)"/>
        <ellipse cx="110" cy="100" rx="30" ry="16" fill="#3d6f8a" opacity=".85"/><ellipse cx="215" cy="60" rx="26" ry="13" fill="#3d6f8a" opacity=".85"/>
        <ellipse cx="55" cy="235" rx="40" ry="30" fill="#1c1a1e" opacity=".55"/>
        <path d="M250 400 C250 370 230 320 205 285 C190 250 175 225 160 200" stroke="#8a7a6a" stroke-width="8" fill="none" opacity=".4"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e8e0f0" opacity=".85">Highcrag Mountains</text>`,
    westfall: `<defs><radialGradient id="mapw" cx="55%" cy="45%" r="75%"><stop offset="0" stop-color="#b89a52"/><stop offset="1" stop-color="#6a5528"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapw)"/>
        <path d="M0 0 H40 C30 100 60 180 30 260 C20 320 40 360 20 400 H0Z" fill="#4a7a9a" opacity=".85"/>
        <path d="M250 60 C220 90 190 100 170 110 C180 160 185 200 190 225 C220 260 240 280 260 300" stroke="#8a6a3a" stroke-width="8" fill="none" opacity=".45"/>
        <text x="190" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#fff0cc" opacity=".85">Longfield</text>`,
    barrens: `<defs><radialGradient id="mapb" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#c8b070"/><stop offset="1" stop-color="#7a6534"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapb)"/>
        <ellipse cx="90" cy="150" rx="26" ry="14" fill="#4f8a8a" opacity=".75"/><ellipse cx="230" cy="290" rx="28" ry="15" fill="#5f7a3a" opacity=".75"/>
        <path d="M290 90 C250 120 210 150 175 175 C150 230 160 300 170 400 M175 175 C120 170 60 180 0 190" stroke="#8a6a3a" stroke-width="8" fill="none" opacity=".45"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#fff0cc" opacity=".85">The Scrublands</text>`,
    elwynn: `<defs><radialGradient id="mapg" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#3f5a26"/><stop offset="1" stop-color="#1f2c13"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapg)"/>
        <path d="M0 0 H340 V30 C250 40 180 20 90 34 C50 40 20 30 0 38Z" fill="#6f7d86" opacity=".55"/>
        <ellipse cx="292" cy="266" rx="30" ry="18" fill="#3d7fa8" opacity=".85"/>
        <path d="M150 0 C140 60 170 90 158 150 C150 200 150 230 140 400" stroke="#8a7650" stroke-width="10" fill="none" opacity=".35"/>
        <text x="170" y="22" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e5d8b8" opacity=".8">Halden Vale</text>
        <text x="300" y="390" text-anchor="end" font-family="Marcellus SC, serif" font-size="12" fill="#e5d8b8" opacity=".8">Ambermoor</text>`,
    mulgore: `<defs><radialGradient id="mapm" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#b7b45a"/><stop offset="1" stop-color="#5c6b2c"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapm)"/>
        <path d="M0 0 H340 V30 C250 50 150 20 60 40 L0 50Z" fill="#8a6a45" opacity=".7"/>
        <ellipse cx="110" cy="70" rx="40" ry="22" fill="#9c7a4c" opacity=".7"/>
        <path d="M220 340 C200 290 185 250 175 205 C178 160 180 130 180 110" stroke="#e8d9a0" stroke-width="8" fill="none" opacity=".4"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#fff4d0" opacity=".85">Greensward</text>`,
    tirisfal: `<defs><radialGradient id="mapx" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#5d6a58"/><stop offset="1" stop-color="#262d26"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapx)"/>
        <path d="M0 0 H340 V26 C240 40 120 18 0 36Z" fill="#40576a" opacity=".8"/>
        <path d="M60 300 C110 250 160 210 200 180 C240 150 265 130 285 110" stroke="#b8c4a8" stroke-width="8" fill="none" opacity=".3"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e2ecd8" opacity=".85">Pallmoor</text>`,
    durotar: `<defs><radialGradient id="mapo" cx="45%" cy="45%" r="75%"><stop offset="0" stop-color="#b8653a"/><stop offset="1" stop-color="#5e2a14"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapo)"/>
        <path d="M300 0 C280 100 320 160 290 240 C270 300 300 350 280 400 H340 V0Z" fill="#3a78a8" opacity=".8"/>
        <ellipse cx="268" cy="330" rx="26" ry="16" fill="#c9a36a" opacity=".6"/>
        <path d="M150 52 C170 120 190 170 200 215 C180 250 160 280 140 300" stroke="#e0b07a" stroke-width="8" fill="none" opacity=".35"/>
        <text x="150" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#ffe6c8" opacity=".85">Dunescar</text>
        <text x="20" y="390" font-family="Marcellus SC, serif" font-size="12" fill="#ffe6c8" opacity=".85">The Blooding Grounds</text>`,
    teldrassil: `<defs><radialGradient id="mapt" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#3a3f6a"/><stop offset="1" stop-color="#161733"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapt)"/>
        <ellipse cx="205" cy="330" rx="46" ry="26" fill="#5d7fc4" opacity=".7"/>
        <circle cx="280" cy="90" r="34" fill="#5a4a7a" opacity=".6"/>
        <path d="M60 110 C120 150 150 190 190 200 C230 190 260 140 280 90" stroke="#b9a7e6" stroke-width="8" fill="none" opacity=".25"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#e6e0ff" opacity=".8">Greatbough</text>
        <text x="320" y="390" text-anchor="end" font-family="Marcellus SC, serif" font-size="12" fill="#e6e0ff" opacity=".8">Dewfern Glade</text>`,
    dunmorogh: `<defs><radialGradient id="mapd" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#cfd8df"/><stop offset="1" stop-color="#6f7c88"/></radialGradient></defs>
        <rect width="340" height="400" rx="6" fill="url(#mapd)"/>
        <path d="M0 0 H340 V40 C260 60 220 30 170 44 C110 60 60 30 0 50Z" fill="#8c97a2" opacity=".8"/>
        <path d="M0 360 C60 340 120 380 180 370 C240 360 300 390 340 372 V400 H0Z" fill="#8c97a2" opacity=".7"/>
        <path d="M78 330 C110 290 150 250 175 210 C178 160 172 110 170 70" stroke="#9a8a70" stroke-width="10" fill="none" opacity=".4"/>
        <text x="170" y="24" text-anchor="middle" font-family="Marcellus SC, serif" font-size="12" fill="#2b2f36" opacity=".8">Kaldvik</text>
        <text x="20" y="390" font-family="Marcellus SC, serif" font-size="12" fill="#2b2f36" opacity=".8">Rimefold Valley</text>`,
  };
  // The map (v9.4): a zone view you can browse to any zone, and a world view of how the zones connect.
  // Tapping a far place offers the whole route, travelled leg by leg (G.travelRoute).
  function openMap(view, regionPick) {
    ui.mapView = typeof view === 'string' ? view : 'zone'; // the nav bar passes its click event
    ui.mapRegion = typeof regionPick === 'string' ? regionPick : null;
    openSheet('map', 'Map', 'Tap a place to travel there', (b, title) => {
      const P = G.S.player;
      const herePlace = (P.travel && P.travel.to) || P.place;
      const hereRegion = (D.PLACES[herePlace] || {}).region || 'elwynn', hereMap = mapOf(herePlace); // a place in Rumhook Bay opens Rumhook Bay's map (#136)
      const region = ui.mapRegion && MAPS[ui.mapRegion] ? ui.mapRegion : hereMap;
      b.append(tabRow([['zone', 'Zone'], ['roads', 'Roads out'], ['world', 'World']], ui.mapView, (k) => { ui.mapView = k; }));
      if (ui.mapView === 'world') return worldMap(b, title, hereRegion);
      title.firstChild.textContent = mapName(region); { const sm = title.querySelector('small'); if (sm) sm.textContent = 'Tap a place to travel there'; }
      if (region !== hereMap) b.append(h('div', { class: 'chips' }, h('button', { class: 'chip', onclick: () => { ui.mapRegion = null; ui.sheetFn(); } }, '← Back to ' + mapName(hereMap))));
      const MAP = MAPS[region];
      const cur = P.travel ? null : P.place;
      if (ui.mapView === 'roads') { // the ways out of this zone, on their own tab so the map stays whole
        const out = []; for (const a in MAP) for (const c in D.PLACES[a].links) if (!MAP[c] && !G.enemyTown(a) && !G.enemyTown(c)) out.push([a, c]);
        const pg = pageOf('roads_' + region, out.sort((x, y) => (y[0] === cur) - (x[0] === cur)), 10);
        put(b, h('div', { class: 'list' }, ...pg.items.map(([a, c]) => h('button', { class: 'row nav so-row', onclick: () => { if (cur === a) { G.travelTo(c); closeSheet(); } else routeDialog(c); } }, h('div', { class: 't' }, h('b', cur === a ? { style: { color: 'var(--gold)' } } : null, `${D.PLACES[a].name} → ${D.PLACES[c].name}`), h('small', null, `${D.PLACES[c].zone} · ${(D.PLACES[a].via || {})[c] || 'Road'} · ${G.travelSecs(a, c)} s`)), h('span', { class: 'nav-arr' }, '›')))), pg.bar,
          out.length ? null : h('p', { class: 'so-note' }, 'No roads out of here.'));
        return;
      }
      const lines = [], nodes = [];
      const seen = new Set();
      for (const a in MAP) for (const c in D.PLACES[a].links) {
        if (!MAP[c]) continue;
        const k = [a, c].sort().join('|'); if (seen.has(k)) continue; seen.add(k);
        const [x1, y1] = MAP[a], [x2, y2] = MAP[c];
        lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8a6a3a" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>`);
      }
      const qPlaces = new Map(), qMain = new Set(); // qMain: places where the mark belongs to a main-story quest (v10.8)
      const mark = (p) => { if (!qPlaces.has(p)) qPlaces.set(p, 'new'); }; // a hand-in (?) outranks quest work (!)
      for (const qid in P.quests) {
        const st = G.questState(qid), main = D.QUESTS[qid].main;
        if (st === 'complete') { const npc = D.QUESTS[qid].turnin; for (const p in D.PLACES) if (D.PLACES[p].npcs.includes(npc)) { qPlaces.set(p, 'ready'); if (main) qMain.add(p); } continue; }
        for (const o of D.QUESTS[qid].objs) objPlaces(o, qid).forEach((p) => { mark(p); if (main && qPlaces.get(p) === 'new') qMain.add(p); });
      }
      const trainAt = new Set(D.PROF_TRAINERS['crafts_' + G.myFaction()] || []), trainIc = art('icon', 'prof_blacksmithing'); // your profession trainers (#76)
      const huntUpAt = new Map(); for (const r of (G.huntRares ? G.huntRares() : [])) if (MAP[r.place] && G.huntUp(r.key, Date.now())) huntUpAt.set(r.place, r.key); // a rare hunt that's up (#43)
      const lbl = placeLabels(Object.keys(MAP).map((k) => ({ x: MAP[k][0], y: MAP[k][1], r: k === cur ? 21 : 12, name: D.PLACES[k].name, sub: D.PLACES[k].safe ? 'Town' : `${D.PLACES[k].lvl[0]}–${D.PLACES[k].lvl[1]}` })), 340, 400, 13, 14, [{ l: 60, r: 280, t: 8, b: 30 }, { l: 60, r: 340, t: 376, b: 400 }]);
      Object.keys(MAP).forEach((p, pi) => {
        const [x, y] = MAP[p]; const pl = D.PLACES[p], L = lbl[pi];
        const here = p === cur;
        const adj = cur && D.PLACES[cur].links[p] && !G.enemyTown(p);
        const seenP = P.visited[p];
        nodes.push(`<g data-go="${p}" style="cursor:${adj ? 'pointer' : 'default'}">
          <circle cx="${x}" cy="${y}" r="${here ? 13 : 10}" fill="${here ? '#f0c75e' : G.enemyTown(p) ? '#8a2a22' : seenP ? '#6b8f3a' : '#3a4a2a'}" stroke="#1a1208" stroke-width="3"/>
          ${here ? `<circle cx="${x}" cy="${y}" r="19" fill="none" stroke="#f0c75e" stroke-width="2" opacity=".6"/>` : ''}
          ${trainAt.has(p) ? `<image href="${trainIc}" x="${x - 30}" y="${y - 9}" width="18" height="18"/>` : ''}
          ${huntUpAt.has(p) ? `<polygon points="${x - 15},${y - 22} ${x - 9},${y - 28} ${x - 3},${y - 22} ${x - 9},${y - 16}" fill="#ff8a3a" stroke="#1a1208" stroke-width="2"/>` : ''}
          ${qPlaces.has(p) ? (qMain.has(p) ? `<image href="${qmarkSrc(qPlaces.get(p), true)}" x="${x + 5}" y="${y - 30}" width="20" height="24.5"/>` : `<image href="${qmarkSrc(qPlaces.get(p))}" x="${x + 7}" y="${y - 30}" width="15" height="24.5"/>`) : ''}
          <text x="${L.x}" y="${L.y}" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="800" font-size="13" fill="${adj || here ? '#f3e6c6' : '#a89a7a'}" stroke="#120c05" stroke-width="3" paint-order="stroke">${esc(pl.name)}</text>
          <text x="${L.x}" y="${L.y + 14}" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="700" font-size="11" fill="${conColor(Math.round((pl.lvl[0] + pl.lvl[1]) / 2))}" stroke="#120c05" stroke-width="3" paint-order="stroke">${pl.safe ? 'Town' : pl.lvl[0] + '–' + pl.lvl[1]}</text>
        </g>`);
      });
      // a map inside this one (#136): a marker that opens it, joined to the place its road starts from, with a quest mark
      // when a quest needs a place in there; on such a map, the way back out
      const marker = (key, x, y, label, from, kind) => {
        if (from && MAP[from]) lines.push(`<line x1="${MAP[from][0]}" y1="${MAP[from][1]}" x2="${x}" y2="${y}" stroke="#8a6a3a" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>`);
        const w = Math.round(label.length * 6.6 + 22), q = kind && kind !== true ? kind : null;
        nodes.push(`<g data-map="${key}" style="cursor:pointer">
          <rect x="${x - w / 2}" y="${y - 12}" width="${w}" height="24" rx="12" fill="#2a1d0e" stroke="#c9a23a" stroke-width="2"/>
          <text x="${x}" y="${y + 5}" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="800" font-size="13" fill="#f3e6c6">${esc(label)}</text>
          ${q ? `<image href="${qmarkSrc(q)}" x="${x + w / 2 - 6}" y="${y - 30}" width="15" height="24.5"/>` : ''}</g>`);
      };
      for (const k in SUBMAPS) if (SUBMAPS[k].parent === region) {
        const S_ = SUBMAPS[k], inside = Object.keys(MAPS[k]).map((p) => qPlaces.get(p)).filter(Boolean);
        marker(k, S_.at[0], S_.at[1], S_.name, S_.from, inside.includes('ready') ? 'ready' : inside.length ? 'new' : true);
      }
      if (SUBMAPS[region]) { const S_ = SUBMAPS[region]; marker(S_.parent, S_.back[0], S_.back[1] + 12, mapName(S_.parent), S_.backFrom, true); }
      const svg = `<svg viewBox="0 0 340 400" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Map of ${esc(mapName(region))}">
        ${MAP_BG[region]}
        ${lines.join('')}${nodes.join('')}</svg>`;
      const m = h('div', { class: 'map', html: svg });
      m.addEventListener('click', (e) => {
        const sub = e.target.closest('[data-map]'); if (sub) { ui.mapRegion = sub.dataset.map; ui.sheetFn(); return; } // open the map inside, or go back out (#136)
        const g = e.target.closest('[data-go]'); if (!g) return;
        const to = g.dataset.go;
        if (to === cur) return;
        if (cur && D.PLACES[cur].links[to] && !G.enemyTown(to)) { G.travelTo(to); closeSheet(); return; }
        routeDialog(to);
      });
      b.append(m, h('div', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'Gold: you are here · !: quest · ?: hand-in · Anvil: trainer'),
        ...(G.huntRares ? G.huntRares() : []).filter((r) => MAP[r.place]).map((r) => { const up = huntUpAt.get(r.place) === r.key; // a tap: its facts, and when it was last seen
          return h('button', { class: 'map-hunt' + (up ? ' up' : ''), onclick: () => huntCard(r) }, `◆ ${D.MOBS[r.key].name}`, h('small', null, `${up ? 'Up now' : 'Not up'} · ${D.PLACES[r.place].name}`)); }));
    });
  }

  // no route (#138): name the enemy town on the road, and the Group Finder when it goes there
  function noRouteWhy(to) {
    const pl = D.PLACES[to], bl = G.routeBlock(G.S.player.place, to);
    if (!bl) return `There's no way to ${pl.name} from here.`;
    return `The road to ${pl.name} runs through ${D.PLACES[bl.town].name}, an enemy town.` + (bl.act ? ' Join it through the Group Finder.' : '');
  }
  function routeDialog(to, npc) { // npc: whom you go to see there, named on the route
    const P = G.S.player, pl = D.PLACES[to];
    if (P.travel) return toast('You are already on the road.');
    const r = G.route(P.place, to);
    if (!r) return showDialog([h('h3', null, pl.name), h('p', null, G.enemyTown(to) ? `${pl.name} is an enemy town. The guards would kill you on sight.` : noRouteWhy(to)), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: closeDialog }, 'OK'))], true);
    const steps = r.path.slice(1).map((p, i) => { const a = r.path[i]; const via = (D.PLACES[a].via || {})[p]; return h('div', { class: 'obj' }, `${i + 1}. ${D.PLACES[p].name}`, h('small', { style: { color: 'var(--muted)' } }, ` · ${D.PLACES[p].zone}${via ? ' · ' + via : ''} · ${G.travelSecs(a, p)} s`)); });
    showDialog([h('h3', null, 'Route to ' + pl.name), npc && D.NPCS[npc] ? h('p', null, `Find: ${D.NPCS[npc].name}`) : null, h('p', null, `${pl.zone} · levels ${pl.lvl[0]}–${pl.lvl[1]} · ${r.path.length - 1} stop${r.path.length > 2 ? 's' : ''}, about ${r.secs} s`), ...steps,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); closeSheet(); G.travelRoute(to); } }, 'Go'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
  }
  // the world: every zone, where it sits, and how the zones connect
  const WORLD = {
    tirisfal: [44, 44], plaguelands: [124, 44], hillsbrad: [58, 100], arathi: [132, 112], wetlands: [100, 158], dunmorogh: [52, 204], steppes: [134, 214],
    elwynn: [62, 264], redridge: [156, 262], westfall: [36, 320], duskwood: [110, 320], stranglethorn: [72, 384],
    teldrassil: [236, 40], winterspring: [306, 66], ashenvale: [246, 108], stonetalon: [204, 154], durotar: [308, 154], barrens: [270, 208], mulgore: [214, 250],
    feralas: [210, 310], tanaris: [298, 322], dustwallow: [312, 262], ungoro: [254, 380], tidewatch: [118, 458], stormveil: [196, 486], skullreef: [274, 458],
  };
  function worldMap(b, title, hereRegion) {
    title.firstChild.textContent = 'Caldreth'; { const sm = title.querySelector('small'); if (sm) sm.textContent = 'Tap a zone to open it'; } // #467
    const P = G.S.player, my = G.myFaction();
    const edges = {}, lines = [], nodes = [];
    for (const k in D.PLACES) { const p = D.PLACES[k]; for (const l in p.links) { const a = p.region, c = D.PLACES[l].region; if (a && c && a !== c && WORLD[a] && WORLD[c]) { const key = [a, c].sort().join('|'); const via = (p.via || {})[l]; if (!edges[key] || (via && edges[key] === 'road')) edges[key] = via || 'road'; } } }
    for (const key in edges) {
      const [a, c] = key.split('|'); const [x1, y1] = WORLD[a], [x2, y2] = WORLD[c];
      const road = /road|pass|wall|span/i.test(edges[key]);
      lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${road ? '#8a6a3a' : '#5a7a9a'}" stroke-width="${road ? 3 : 2}" stroke-dasharray="${road ? '6 5' : '2 5'}" stroke-linecap="round" opacity=".9"/>`);
    }
    const lv = (r) => { let a = 99, c = 0; for (const k in D.PLACES) { const p = D.PLACES[k]; if (p.region === r && p.lvl) { a = Math.min(a, p.lvl[0]); c = Math.max(c, p.lvl[1]); } } return a < c ? `${a}–${c}` : a === c ? `${a}` : ''; }; // one level reads 60, not 60–60 (#467)
    const wl = Object.keys(WORLD).filter((r) => D.REGIONS[r]), wlbl = placeLabels(wl.map((r) => ({ x: WORLD[r][0], y: WORLD[r][1], r: r === hereRegion ? 14 : 9, name: D.REGIONS[r].name, sub: lv(r) })), 340, 520, 11, 12, [{ l: 58, r: 118, t: 4, b: 20 }, { l: 232, r: 292, t: 4, b: 20 }, { l: 140, r: 252, t: 422, b: 436 }]); // the map's own headings
    for (const r in WORLD) {
      if (!D.REGIONS[r]) continue;
      const [x, y] = WORLD[r], R = D.REGIONS[r], here = r === hereRegion, L = wlbl[wl.indexOf(r)];
      const col = R.faction === 'contested' ? '#c9a23a' : R.faction === my ? '#4f8a3a' : R.faction ? '#9a3a2a' : '#6a6a5a';
      const been = Object.keys(D.PLACES).some((k) => D.PLACES[k].region === r && P.visited[k]);
      nodes.push(`<g data-region="${r}" style="cursor:pointer">
        <circle cx="${x}" cy="${y}" r="${here ? 12 : 9}" fill="${col}" stroke="${here ? '#f0c75e' : '#1a1208'}" stroke-width="${here ? 4 : 3}" opacity="${been || here ? 1 : 0.7}"/>
        <text x="${L.x}" y="${L.y}" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="800" font-size="11" fill="${here ? '#ffd100' : '#f3e6c6'}" stroke="#120c05" stroke-width="3" paint-order="stroke">${esc(R.name)}</text>
        <text x="${L.x}" y="${L.y + 12}" text-anchor="middle" font-family="Alegreya Sans, sans-serif" font-weight="700" font-size="10" fill="#bba" stroke="#120c05" stroke-width="3" paint-order="stroke">${lv(r)}</text></g>`);
    }
    const svg = `<svg viewBox="0 0 340 520" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="World map">
      <rect width="340" height="520" rx="6" fill="#1d3a4e"/>
      <path d="M12 26 C70 6 160 24 170 74 C182 150 158 250 164 330 C170 410 120 428 64 412 C4 392 0 250 12 150 Z" fill="#4a5a34" opacity=".85"/>
      <path d="M190 22 C260 6 332 24 334 96 C338 200 332 300 322 370 C302 412 226 414 196 370 C180 300 184 200 184 120 Z" fill="#6a5a34" opacity=".85"/>
      <ellipse cx="196" cy="468" rx="112" ry="32" fill="#3f6a58" opacity=".85"/>
      <text x="88" y="16" text-anchor="middle" font-family="Marcellus SC, serif" font-size="11" fill="#cfe0e8" opacity=".75">Ostmarch</text>
      <text x="262" y="16" text-anchor="middle" font-family="Marcellus SC, serif" font-size="11" fill="#cfe0e8" opacity=".75">Redmarch</text><text x="196" y="432" text-anchor="middle" font-family="Marcellus SC, serif" font-size="10" fill="#cfe0e8" opacity=".75">The Stormveil Isle</text>
      ${lines.join('')}${nodes.join('')}</svg>`;
    const m = h('div', { class: 'map', html: svg });
    m.addEventListener('click', (e) => { const g = e.target.closest('[data-region]'); if (!g) return; ui.mapView = 'zone'; ui.mapRegion = g.dataset.region; ui.sheetFn(); });
    b.append(m, h('div', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'Green: yours · Red: enemy · Gold: contested · Dashes: roads · Dots: ships and flights'));
  }

  // ---------- quests
  // a longer story for the first and last quest of a storyline (src/data/lore_quests.js), folded until you ask for it
  function questStory(qid) {
    const t = (D.QUEST_STORY || {})[qid]; if (!t) return null;
    const open = ui.storyOpen === qid;
    const wrap = h('div', { class: 'qstory' });
    if (open) wrap.append(h('p', null, t));
    wrap.append(h('button', { class: 'qstory-b', onclick: (e) => { e.stopPropagation(); ui.storyOpen = open ? null : qid; wrap.replaceWith(questStory(qid)); } }, open ? 'Less' : 'More…'));
    return wrap;
  }
  // the dungeon or raid a quest sends you to: its group-finder name (Q.dungeon is a dungeon key)
  function questDungeon(Q) {
    const A = Object.values(D.ACTIVITIES).find((a) => a.dungeon === Q.dungeon) || D.ACTIVITIES[Q.dungeon];
    return { name: A ? A.name : (D.DUNGEONS[Q.dungeon] || {}).name || 'the dungeon', raid: !!(A && A.size >= 10) };
  }
  // a finished quest says who takes it and where they stand ('Return to Marshal Brede in Brackenford, Ambermoor.')
  // where a quest is turned in: from the start (#144), "Turn in to …", and once done "Return to …"
  function turninLine(Q, done) {
    const N = D.NPCS[Q.turnin], P = G.S.player;
    const at = npcPlace(Q.turnin);
    const where = !at ? '' : at === P.place && !P.travel ? ` here in ${D.PLACES[at].name}` : ` in ${D.PLACES[at].name}${D.PLACES[at].zone && D.PLACES[at].zone !== D.PLACES[at].name ? ', ' + D.PLACES[at].zone : ''}`;
    // turned in somewhere else (#144: Thunderhowl Rise's quests go back to Rumhook Bay): the way there, one tap away
    const away = at && (at !== P.place || P.travel);
    return h('div', { class: 'obj turnin-to' }, qmark(done ? 'ready' : 'active', null, Q.main), done ? ' Return to ' : ' Turn in to ', h('b', null, N.name), where + '.',
      away ? h('button', { class: 'chip gold', style: { marginLeft: '6px' }, onclick: () => routeDialog(at) }, 'Show the way') : null);
  }
  // the XP a quest gives you now (#188): once you're more than 2 levels over it, less, drawn muted and saying why
  function questXpLine(Q, money) {
    const over = G.S.player.level - Q.lvl, cut = G.questXpShare(Q.lvl, G.S.player.level) < 1;
    if (G.S.player.level >= D.LEVEL_CAP) return h('div', { class: 'money xp-line', html: moneyHtml(money) }); /* #598: no experience at the cap, so none promised */
    return h('div', { class: 'money xp-line' }, h('span', { class: cut ? 'xp-cut' : null }, `${G.questXpFor(Q)} experience` + (cut ? ` (reduced: you're ${over} levels over)` : '')), h('span', { html: ' · ' + moneyHtml(money) }));
  }
  function questDetail(qid, npc) {
    const Q = D.QUESTS[qid];
    const st = G.questState(qid);
    const pr = G.questProgress(qid);
    const rewards = G.rewardItems(qid);
    let chosen = 0; // two versions (#141): the class's own mix is chosen until you tap the other
    const money = (Q.reward.money || 0) + G.questMoney(Q.lvl);
    const box = h('div', { class: 'parch' },
      h('h3', null, Q.name),
      Q.main ? h('div', { class: 'q-main' }, qmark('new', null, true), ' Main story · ', (() => { if (Q.arc) return Q.arc; /* an arc of its own (the pre-patch campaign) names itself */ const c = D.chapterOf(Q.lvl); return c ? `Chapter ${c}: ${D.CHAPTER_NAMES[c]}` : `Prologue: ${D.CHAPTER_NAMES[0]}`; })()) : null,
      h('p', null, Q.text),
      questStory(qid),
      h('h4', null, 'Objectives'),
      ...pr.map((p) => { const hint = p.have < p.n ? G.objHint(p.o) : null, pick = hint && /^Collect/.test(hint); // a pick-up names its place in the hint (#173)
        const where = p.have < p.n && p.o.type !== 'visit' && !pick ? byNearness(objPlaces(p.o, qid)) : [];
        return h('div', { class: 'obj tnum' + (p.have >= p.n ? ' done' : '') }, `${p.label}: ${p.have}/${p.n}`, where.length ? h('small', { class: 'obj-where' }, ' · ' + placeNames(where)) : null,
          hint ? h('small', { class: 'obj-src' }, hint) : null); }),
      turninLine(Q, st === 'complete'),
      Q.group ? h('div', { class: 'obj', style: { color: '#8a1a10' } }, `Group quest (${Q.group} players). Use the group finder.`) : null,
      Q.dungeon ? h('div', { class: 'obj', style: { color: '#8a1a10' } }, `${questDungeon(Q).raid ? 'Raid' : 'Dungeon'} quest. Queue for ${B.midName(questDungeon(Q).name)} in Social.`) : null,
      h('h4', null, 'Rewards'),
      questXpLine(Q, money),
      ...(() => { const ti = D.TITLES.find((t) => t.need && t.need.quest === qid), ta = Object.keys(D.ABILITIES).find((k) => D.ABILITIES[k].learn === qid); // a title or an ability is a reward too (#526)
        return [ti ? h('div', { class: 'obj' }, 'Title: ' + G.titleName(ti, G.S.player.name)) : null, ta ? h('div', { class: 'obj' }, 'Ability: ' + D.ABILITIES[ta].name) : null]; })());
    const rewardRow = (reward, i) => h('button', { class: 'row', style: { background: 'rgba(60,40,15,.15)', borderColor: '#b08a4a' }, onclick: () => showItem(reward) },
      itemIcon(reward), h('div', { class: 't' }, h('b', { class: 'q' + reward.q, style: { textShadow: '0 1px 0 #000' } }, reward.name), h('small', { style: { color: blockReason(reward) ? '#a01010' : '#5a3a0c' } }, blockReason(reward) ? blockReason(reward).text : 'Tap to inspect')),
      rewards.length > 1 ? h('span', { class: 'chip rw-pick' + (i === chosen ? ' gold' : ''), 'data-rw': i, onclick: (e) => { e.stopPropagation(); chosen = i; box.querySelectorAll('[data-rw]').forEach((c) => { const on = +c.dataset.rw === chosen; c.classList.toggle('gold', on); c.textContent = on ? 'Chosen ✓' : 'Choose'; }); } }, i === chosen ? 'Chosen ✓' : 'Choose') : h('div'));
    if (rewards.length > 1) box.append(h('small', { class: 'rw-note' }, 'Choose one of these:'));
    rewards.forEach((reward, i) => box.append(rewardRow(reward, i)));
    const btns = h('div', { class: 'btn-row' });
    if (st === 'available' && npc) btns.append(h('button', { class: 'btn', onclick: () => { G.accept(qid); sheetBack(() => openNpc(npc)); } }, 'Accept'));
    if (st === 'complete' && npc && D.QUESTS[qid].turnin === npc) btns.append(h('button', { class: 'btn', onclick: () => { G.turnIn(qid, chosen); sheetBack(() => openNpc(npc)); } }, 'Complete Quest'));
    if ((st === 'active' || st === 'complete') && !npc) btns.append(h('button', { class: 'btn alt', onclick: () => { G.abandon(qid); sheetBack(openQuests); } }, 'Abandon'));
    return [box, btns];
  }
  // a bounty you hold (#109): where its target lives (in the board's zone first, nearest first), where it is handed in,
  // and what it pays
  function bountyDetail(x) {
    const P = G.S.player, st = (P.bounty || {})[x.id] || {}, rw = st.reward || {}, hub = D.PLACES[x.hub], M = D.MOBS[x.mob];
    const all = objPlaces({ type: 'kill', mob: x.mob }), inZone = all.filter((p) => D.PLACES[p].region === (hub && hub.region));
    const where = byNearness(inZone.length ? inZone : all);
    const box = h('div', { class: 'quest-box' },
      h('p', null, `${x.weekly ? 'A weekly bounty' : 'A daily bounty'} from the ${x.hubName} board. Hunt ${M.name} anywhere in ${hub ? hub.zone : 'the zone'}, then hand it in at the board.`),
      h('h4', null, 'Progress'),
      h('div', { class: 'obj tnum' + (x.complete ? ' done' : '') }, `${M.name}: ${x.prog}/${x.n}`, !x.complete && where.length ? h('small', { class: 'obj-where' }, ' · ' + placeNames(where)) : null),
      x.complete ? h('div', { class: 'obj turnin-to' }, qmark('ready'), ' Hand in at the ', h('b', null, 'Bounty Board'), x.hub === P.place && !P.travel ? ` here in ${x.hubName}.` : ` in ${x.hubName}${hub ? ', ' + hub.zone : ''}.`,
        x.hub !== P.place || P.travel ? h('button', { class: 'chip gold', style: { marginLeft: '6px' }, onclick: () => routeDialog(x.hub) }, 'Show the way') : null) : null,
      h('p', { class: 'ai-note' }, x.weekly ? `Lapses ${clockAt('week')}.` : `Lapses ${clockAt('day')}.`),
      h('h4', null, 'Rewards'),
      h('div', { class: 'money', html: (() => { const pay = G.bountyPay(rw, x.weekly); return (pay.xp ? `${pay.xp} experience · ` : '') + moneyHtml(rw.money || 0) + (pay.marks ? ` · ${pay.marks} Mentor Mark${pay.marks === 1 ? '' : 's'}` : '') + (x.weekly ? ' · bonus gear' : ''); })() }));
    const back = () => sheetBack(openQuests);
    const btns = h('div', { class: 'btn-row' });
    if (x.complete && x.hub === P.place && !P.travel) btns.append(h('button', { class: 'btn', onclick: () => { G.turnInBounty({ id: x.id }); back(); renderPanel(); } }, 'Hand in'));
    btns.append(h('button', { class: 'btn alt', onclick: back }, 'Back'));
    return [box, btns];
  }
  function openQuests() {
    const counts = () => `${Object.keys(G.S.player.quests).length}/20 quests` + (G.myBounties().length ? ` · ${G.myBounties().length}/6 bounties` : '');
    openSheet('quests', 'Quest Log', counts(), (b, title) => {
      const P = G.S.player;
      const qs = readyFirst(Object.keys(P.quests)), bs = G.myBounties();
      const sub = title && title.querySelector('small'); if (sub) sub.textContent = counts(); // fresh after a hand-in or Back
      if (G.rehearsalOpen()) b.append(h('button', { class: 'row', onclick: openRehearsal }, h('div', { class: 'ic' }, qmark('active')),
        h('div', { class: 't' }, h('b', { style: { color: conColor(G.REHEARSAL_LVL) } }, `[${G.REHEARSAL_LVL}] The Rehearsal`), h('small', null, 'Bard training · a practice fight')), h('div', { class: 'r' }, '›'))); // #256
      // three short lists, ten to a page: your quests, your bounties, and where new quests are
      const tab = ui.questTab || 'quests', list = h('div', { class: 'list' }), pg = pageOf('quests', qs, 10);
      b.append(tabRow([['quests', 'Quests', `${qs.length}/20`], ['bounties', 'Bounties', `${bs.length}/6`], ['new', 'New', '!'], ['book', 'Handbook', myLessons().some(newLesson) ? 'New' : `${doneLessons()}/${myLessons().length}`]], tab, (k) => { ui.questTab = k; }));
      if (tab === 'new') { questLeads(b); return; }
      if (tab === 'book') { handbookTab(b); return; }
      b.append(list);
      if (tab === 'quests' && !qs.length) b.append(h('p', { class: 'so-note' }, 'No quests. Look for a yellow !'));
      if (tab === 'bounties' && !bs.length) b.append(h('p', { class: 'so-note' }, 'No bounties. Take one at a Bounty Board in town.'));
      if (tab === 'quests') for (const qid of pg.items) {
        const st = G.questState(qid);
        const Q = D.QUESTS[qid];
        list.append(h('button', { class: 'row so-row', onclick: () => openSheet('quest', Q.name, 'Level ' + Q.lvl, (bb) => { bb.append(...questDetail(qid)); bb.append(h('button', { class: 'btn alt', onclick: () => sheetBack(openQuests) }, 'Back')); }) },
          h('div', { class: 'ic' }, qmark(st === 'complete' ? 'ready' : 'active', null, Q.main)),
          h('div', { class: 't' }, h('b', { style: { color: conColor(Q.lvl) } }, `[${Q.lvl}] ${Q.name}`), h('small', null, st === 'complete' ? 'Complete. Return to ' + D.NPCS[Q.turnin].name : G.questProgress(qid).map((p) => `${p.have}/${p.n}`).join(' · '))),
          h('div', { class: 'r' }, '›')));
      }
      // bounties sit with your quests, each with its progress and where it is handed in (#109)
      if (tab === 'bounties') {
        for (const x of bs) list.append(h('button', { class: 'row so-row', onclick: () => openSheet('quest', `${x.weekly ? 'Weekly bounty' : 'Bounty'}: ${D.MOBS[x.mob].name}`, x.hubName, (bb) => bb.append(...bountyDetail(x))) },
          h('div', { class: 'ic mob' }, img(mobArt(x.mob))),
          h('div', { class: 't' }, h('b', null, `${x.weekly ? 'Weekly: ' : ''}${x.n} ${D.MOBS[x.mob].name}`), h('small', null, x.complete ? `Complete. Hand in at ${x.hubName}` : `${x.prog}/${x.n} · from ${x.hubName}`)),
          h('div', { class: 'r' }, x.complete ? h('span', { class: 'pill ready' }, 'Ready') : '›')));
      }
      if (tab === 'quests' && pg.bar) b.append(pg.bar);
    });
  }
  // the Mentor Quartermaster: five short tabs, goods in a grid, and nothing is bought before its card says what it is
  const QM_TABS = [['week', 'This week'], ['heir', 'Heirlooms'], ['looks', 'Looks'], ['mounts', 'Mounts'], ['renown', 'Renown']];
  function mentorBlock(b) {
    const acc = G.account(), P = G.S.player, tab = ui.qmTab || 'week', own = new Set(acc.looks || []), mine = new Set(P.mounts || []), T = window.TRIALS;
    b.append(h('div', { class: 'so-line' }, h('span', null, 'Mentor Marks: ', h('b', { class: 'tnum' }, `${acc.marks} ✦`)),
      h('button', { class: 'sec-i', 'aria-label': 'About Mentor Marks', onclick: () => showDialog([h('h3', null, 'Mentor Marks'), h('p', null, 'Shared by all your characters.'),
        h('p', null, `Earned from the daily Roulette, Help Wanted, featured dungeons and raids, world bosses, Trials, guild runs, the Brawl${D.PREPATCH && D.PREPATCH.live ? ', torn debt notes' : ''} and rares.`), // every source, not two (#182)
        h('p', null, 'They also upgrade level-60 blue and purple gear: tap the item, then Upgrade.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true) }, 'ⓘ')));
    b.append(h('div', { class: 'tabbar qm-tabs', role: 'tablist', style: { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' } }, ...QM_TABS.map(([k, l]) => h('button', { class: tab === k ? 'on' : '', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { ui.qmTab = k; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } }, l))));
    // one good, whatever it is: { name, color, icon, tint, type, cost, was, have, block, pic, tip, buy, verb }
    const price = (x) => x.have ? h('span', { class: 'qm-own' }, 'Owned') : h('span', { class: 'qm-price tnum' + (x.was ? ' off' : '') + (acc.marks < x.cost ? ' short' : '') }, `${x.cost} ✦`);
    const pic = (x) => { const im = img(art('icon', x.icon)); if (x.tint) im.style.filter = `hue-rotate(${x.tint.rot}deg) saturate(${x.tint.sat}) brightness(${1 + x.tint.lit * 1.5})`; return im; };
    const cell = (x) => h('button', { class: 'qm-cell', 'aria-label': `${x.name}, ${x.have ? 'owned' : x.cost + ' Mentor Marks'}`, onclick: () => card(x) }, h('span', { class: 'slot qb' + x.q }, pic(x), x.have ? h('span', { class: 'pick' }, '✓') : null), price(x));
    const grid = (list) => h('div', { class: 'qm-grid' }, ...list.map(cell));
    const row = (x) => h('button', { class: 'row so-row', onclick: () => card(x) }, h('div', { class: 'ic' }, pic(x)), h('div', { class: 't' }, h('b', { style: { color: D.QUALITY[x.q].color } }, x.name), h('small', null, x.type)), price(x));
    const card = (x) => { const fact = (l, v) => h('div', { class: 'ai-row' }, h('span', null, l), h('b', null, v)), need = x.cost - acc.marks, done = x.have && !x.again;
      showDialog([x.tip || h('h3', { style: { color: D.QUALITY[x.q].color } }, x.name), x.pic ? h('div', { class: 'qm-pic' }, h('img', { src: x.pic, alt: '', draggable: 'false' })) : null, x.note ? h('p', { class: 'ai-note' }, x.note) : null,
        h('div', { class: 'ai-box' }, x.tip ? null : fact('Type', x.type), x.have ? fact('Status', 'Owned') : fact('Price', x.was ? `${x.cost} ✦ (was ${x.was})` : `${x.cost} ✦`), x.have ? null : fact('You have', `${acc.marks} ✦`)),
        h('div', { class: 'btn-row' }, done ? null : h('button', { class: 'btn' + (x.block || (!x.have && need > 0) ? ' why' : ''), disabled: !!x.block || (!x.have && need > 0), onclick: () => { closeDialog(); x.buy(); if (ui.sheetFn) ui.sheetFn(); } }, x.block || (x.have ? 'Take a copy' : need > 0 ? `Need ${need} more ✦` : 'Buy')), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))].filter(Boolean), true); };
    const worn = (place, key) => art('hero', looks(Object.assign({}, P, { dyes: {}, wardrobe: Object.assign({}, P.wardrobe, { [place]: key }) })));
    const all = G.qmLooks();
    const lookGood = (L) => { const ref = 'look:' + L.place + ':' + L.key, have = own.has(L.place + ':' + L.key), c = G.qmPrice(L.cost, ref), lb = G.lookLabel(L.name, '', P.level, have), can = G.canUseItem(D.ITEMS[L.id], P.cls); // a name beyond your level stays hidden
      return { name: lb.name, q: L.q, icon: L.icon, tint: D.QM_COLOURS[L.key.split('_')[0]][/_qb$/.test(L.key) ? 1 : 0][1], type: `Look · ${WPLACE[L.place] || L.place}`, cost: c, was: c < L.cost ? L.cost : 0, have, pic: can && !lb.hidden ? worn(L.place, L.key) : null,
        note: can ? null : `A ${D.CLASSES[P.cls].name} can't wear this look. Your other characters may.`, buy: () => G.buyQmLook(L.place, L.key) }; };
    const mountGood = (k) => { const M = D.MOUNTS[k], c = G.qmPrice(M.marks, 'mount:' + k); return { name: M.name, q: 4, icon: 'mount_' + k, type: 'Mount · swift · every character', cost: c, was: c < M.marks ? M.marks : 0, have: mine.has(k), block: !P.riding && !mine.has(k) ? 'Learn Riding first' : null, pic: art('mount', k), buy: () => G.buyMount(k) }; };
    if (tab === 'week') {
      const goods = G.qmStock().map((ref) => { const [kind, a1, a2] = ref.split(':'); return kind === 'mount' ? mountGood(a1) : lookGood(all.find((x) => x.place === a1 && x.key === a2)); });
      b.append(h('div', { class: 'sec-h' }, `${Math.round(D.QM_STOCK_OFF * 100)}% off`, h('small', null, 'changes on Monday')), ...goods.map(row));
    } else if (tab === 'heir') {
      const goods = Object.keys(D.HEIRLOOMS).map((id) => { const H = D.HEIRLOOMS[id]; return { name: H.name, q: 5, icon: H.icon, type: 'Heirloom', cost: H.cost, have: acc.heirlooms.includes(id), again: true, get tip() { return itemTip(G.makeHeirloom(id, P.level), null, null, { noSee: true }); }, buy: () => G.buyHeirloom(id) }; });
      b.append(h('div', { class: 'sec-h' }, 'Heirlooms', h('small', null, `Owned: ${acc.heirlooms.length}/${goods.length}`)), grid(goods), h('p', { class: 'so-note' }, 'Grow with your level. +5% experience each. Every character can take a copy.'));
    } else if (tab === 'looks') {
      const past = G.pastMonthCloaks(), RAIDS = [['vesh', "Veshmira's Lair"], ['mc', 'The Magma Throne'], ['tc', 'The Tidecrown Citadel']].filter(([k]) => D.QM_COLOURS[k]).map(([k, n]) => [k, G.nameable(n, P.level) ? n : 'Beyond your level']);
      const opts = RAIDS.concat(past.length ? [['cloaks', 'Trials cloaks']] : []), cur = opts.some(([k]) => k === ui.qmLook) ? ui.qmLook : opts[0][0];
      b.append(h('div', { class: 'qm-pick' }, ...opts.map(([k, n]) => h('button', { class: 'chip' + (cur === k ? ' gold' : ''), 'aria-pressed': String(cur === k), onclick: () => { ui.qmLook = k; ui.sheetFn(); } }, n.replace(/^The /, '')))));
      if (cur === 'cloaks') { // past months' Trialsworn cloaks (v10.7)
        const goods = past.map((id) => { const it = D.ITEMS[id]; return { name: it.name, q: 4, icon: 'trialsworn_hourglass', type: `Look · Back · ${T.name(it.month)}`, cost: G.MONTH_CLOAK_COST, have: own.has(it.look.join(':')), pic: worn(it.look[0], it.look[1]), buy: () => G.buyMonthCloak(id) }; });
        b.append(h('div', { class: 'sec-h' }, 'Past Trialsworn cloaks', h('small', null, `Owned: ${goods.filter((x) => x.have).length}/${goods.length}`)), grid(goods));
      } else D.QM_COLOURS[cur].forEach((c, i) => { const goods = all.filter((x) => x.key.startsWith(cur + '_') && x.key.endsWith(i ? '_qb' : '_qa')).map(lookGood);
        b.append(h('div', { class: 'sec-h' }, c[0], h('small', null, `Owned: ${goods.filter((x) => x.have).length}/${goods.length}`)), grid(goods)); });
    } else if (tab === 'mounts') {
      const goods = Object.keys(D.MOUNTS).filter((k) => D.MOUNTS[k].marks).map(mountGood);
      b.append(h('div', { class: 'sec-h' }, 'Mounts', h('small', null, `Owned: ${goods.filter((x) => x.have).length}/${goods.length}`)), grid(goods), h('p', { class: 'so-note' }, P.riding ? 'Swift. Every character gets it.' : 'Learn Riding first.'));
    } else { // Renown (#504): the endless account rank
      const r = G.renown(), c = G.renownCost(r + 1), next = (n) => (Math.floor(r / n) + 1) * n, fact = (l, v) => h('div', { class: 'ai-row' }, h('span', null, l), h('b', null, v));
      b.append(h('div', { class: 'sec-h' }, 'Renown', h('small', null, `Renown: ${r}`)),
        h('div', { class: 'ai-box' }, fact('Next rank', `Dye: ${D.dye(r + 1).name}`), fact('Next title tier', `Renown ${next(5)}`), fact('Next mount tint', `Renown ${next(10)}`), fact('Price', h('span', { style: { color: 'inherit' }, html: `${c.marks} ✦ + ` + moneyHtml(c.gold, false, true) }))),
        h('p', { class: 'so-note' }, 'Shared by all your characters. Looks only, no stats.'),
        h('button', { class: 'btn wide', disabled: acc.marks < c.marks || P.money < c.gold, onclick: () => { G.buyRenown(); ui.sheetFn(); } }, acc.marks < c.marks ? `Need ${c.marks - acc.marks} more ✦` : P.money < c.gold ? 'Not enough gold' : `Reach Renown ${r + 1}`));
    }
  }
  function openNpc(npc) {
    const N = D.NPCS[npc];
    openSheet('npc', N.name, N.title, (b) => {
      const qs = G.npcQuests(npc);
      const P = G.S.player;
      const place = D.PLACES[P.place];
      const mentor = npc === 'mentor_alliance' || npc === 'mentor_horde';
      if (!mentor || (ui.qmTab || 'week') === 'week') b.append(h('p', { style: { margin: 0, color: 'var(--text)' } }, greeting(npc)));
      if (/^banker_/.test(npc)) b.append(h('button', { class: 'btn wide', onclick: () => openBank() }, 'Open your bank'));
      if (/^crafts_/.test(npc)) trainerBlock(b);
      if (/^stable_/.test(npc)) stableBlock(b);
      if (npc === 'lw_keeper') lwKeeperBlock(b);
      if (npc === 'ln_keeper') lnKeeperBlock(b);
      if (npc === 'note_clerk') noteClerkBlock(b);
      if (/^auctioneer_/.test(npc)) b.append(h('button', { class: 'btn wide', onclick: () => openAuction() }, 'Browse the auction house'));
      if (mentor) mentorBlock(b);
      for (const { qid, st } of qs) {
        const Q = D.QUESTS[qid];
        b.append(h('button', { class: 'row', onclick: () => openSheet('quest', Q.name, N.name, (bb) => { bb.append(...questDetail(qid, npc)); bb.append(h('button', { class: 'btn alt', onclick: () => sheetBack(() => openNpc(npc)) }, 'Back')); }) },
          h('div', { class: 'ic' }, qmark(st === 'available' ? 'new' : st === 'complete' ? 'ready' : 'active', null, Q.main)),
          h('div', { class: 't' }, h('b', { style: { color: conColor(Q.lvl) } }, Q.name), h('small', null, st === 'available' ? 'New quest' : st === 'complete' ? 'Ready to turn in' : 'In progress')),
          h('div', { class: 'r' }, '›')));
      }
      if (place.vendor === npc || place.gearVendor === npc) b.append(h('button', { class: 'btn wide', onclick: () => openVendor(npc) }, 'Browse goods'));
      if (npc === 'farley') b.append(h('button', { class: 'btn alt wide', disabled: P.bind === P.place, onclick: () => { G.bindHere(); ui.sheetFn(); } }, P.bind === P.place ? 'This inn is your home' : 'Make this inn your home'));
      if (!qs.length && place.vendor !== npc && npc !== 'farley' && place.gearVendor !== npc && !/^(mentor|banker|auctioneer|crafts|stable|lw|ln|note)_/.test(npc)) b.append(h('p', { style: { color: 'var(--muted)' } }, G.S.player.level >= D.LEVEL_CAP ? (Object.values(D.QUESTS).some((q) => q.prepatch && q.giver === npc && (!q.faction || q.faction === G.myFaction()) && !q.pre) && !G.prepatchOpen() ? 'Nothing for you yet. Finish The Drowned Crown or clear a raid first.' : 'Nothing for you right now.') : 'Nothing for you right now. Come back when you have grown stronger.'));
    });
  }
  window.UI_GREETING = (npc) => greeting(npc);
  function greeting(npc) {
    // the reveal: you met him on the road in a hood
    if (npc === 'lyveus' && G.S && !G.S.player.done.lg_lyv_ashes && (G.S.player.done.lg_hood_a || G.S.player.done.lg_hood_h || (G.S.player.wanderer || {}).n)) return "You. The one from the road. I wondered if we'd meet again. Yes, the hood was me. My name is Lyveus Cloveus, and this was my home.";
    if (npc === 'hooded_stranger') return 'Keep your voice down. Some of the people who would like me dead wear very fine clothes.';
    return ({
      mcbride: 'Greetings, citizen. The Halden Abbey could use your help.', willem: 'Stay alert, friend. The Grey Hood are bold these days.',
      eagan: 'Mind the wolves. They get hungrier every week.', danil: 'Care for some bread and water? Fresh from the abbey.',
      milly: 'Oh! Are you here to help with the harvest?', dughan: 'Brackenford is under my protection. What do you need?',
      remy: 'Pell, at your service. Twice, if you pay twice.', pestle: 'Candles, herbs, powders. I always need more.',
      farley: 'Welcome to the Bracken Arms Inn! Rest your feet a while.', corina: 'Blades, hammers, staves. All sharpened by my own hand.',
      thomas: 'The lake shore isn\'t safe. Keep your weapon ready.', ma_stonefield: 'You there! Can you help an old farmer?',
      sten: 'Welcome to Rimefold, lad. Keep yer axe close.', balir: 'Cavekins! Everywhere I look, cavekin!', talin: 'Good hunting out here, if the wolves don\'t hunt you first.',
      adlin: 'Bread, water, and a wee bit of ale for the road?', ragnar: 'Welcome to the Maltsson Distillery! Best ale in Khaz Modan!',
      belm: 'Pull up a stool by the fire and warm yer bones.', stonegear: 'Careful, that engine bites. What can I do for ya?',
      senir: 'The trolls grow bolder by the day.', grawn: 'Axes, hammers, and a blade or two. All dwarf-made.',
      rudra: 'Something is killing my rams, and I know its name.', firebrew: 'Welcome to the Stonefire Tavern!',
      overspark: 'Gearhollow will be ours again. We just need the right parts!', bruuk: 'Finest steel in Keldrun, if I say so meself.',
      grull: 'The longnecks are the first test of any hunter.', hawkwind: 'Walk with the Grass Mother, young one.', raincaller: 'The spinehide grow restless in the ravine.',
      moodan: 'Fresh bread from the plains of Greensward.', baine: 'Welcome to Ossa Village. My father would be glad to see new braves.', kauth: 'Rest, friend. The winds are calm tonight.',
      harken: 'The swoops circle high today.', mahnott: 'Weapons strong enough for a hornfolk.', morin: 'Keep your eyes on the horizon.', pala: 'Welcome to Hornwind Mesa.', etu: 'Hornfolk steel, blessed by the Grass Mother.',
      sarvis: 'You are free now. Free of the Hollow Host. Use that freedom well.', arren: 'The dead do not rest here. Not all of them, at least.', saltain: 'We need supplies. Everything is useful to the Reclaimed.',
      kien: 'Food? For you? Yes... I suppose you still eat.', sevren: 'Mossgate serves the Pale Queen. As will you.', renee: 'Welcome to the Gallows\' End Tavern.',
      dillinger: 'The Order of the Pyre grows bolder every day.', johaan: 'Ah, a test subject. I mean, a volunteer.', gerard: 'Blades for the Reclaimed.', norman: 'The Gravenhold welcomes you.', abigail: 'Sharp things. For sharp minds.',
      gornek: 'Blood and dust, young one. Prove your strength in the Blooding Grounds.', kaltunk: 'Watch for the scorpions, they sting hard.',
      galgar: 'Hungry? Bring me cactus apples and I\'ll cook you something.', zureetha: 'The Hollow Eye taints this valley. Help me cleanse it.',
      duokna: 'Food and water for the road, friend.', garthok: 'Bonewall stands ready. The humans at Saltwall are a thorn in our side.',
      grosk: 'Well met, blood-kin! Rest your bones by the fire.', orgnil: 'The spirits whisper of storms over Rumblestone Ridge.', kaplak: 'Axes, blades, hammers. Orc steel.',
      vikar: 'I keep my eyes on the coast.', vanira: 'Mokku the Hexer has turned our people against us. Help me.',
      gryshka: 'Welcome to Vazhrak. Grab a drink.', rahauro: 'Weapons for the Krugar, strong as the earth.', thrall_herald: 'The High Chief has need of heroes.',
      ilthalaine: 'Ishnu-alah. The balance of Dewfern Glade needs tending.', gilshalan: 'Something foul creeps into the glade. Can you feel it?',
      dirania: 'Stay sharp. The spiders of Webhollow grow bolder.', nyoma: 'Rest and eat, traveller. The night is long.',
      tallonkai: 'The Mossback were once our friends. Something has changed them.', zenn: 'Heh heh. Pym has a small job for you, friend. Nothing strange.',
      keldamyr: 'Welcome to Ithrenne. Rest by the moonwell.', kyra: 'May the moon guide your blade.', ilyenia: 'Glaives, blades and bows, blessed by the moon.',
      gryan: 'Welcome to Warrick\'s Rise. Longfield is ours again, one farm at a time.', danuvin: 'Keep your blade drawn. The Grey Hood are never far.',
      galiaan: 'The mirelings on the Saltstrand get bolder every tide.', heather: 'Sit down and eat, love. Stew is hot.', lewis: 'Militia steel. Plain, but it does not break.',
      furlbrow: 'We lost the farm to the Grey Hood. Lost everything.', verna: 'Poor Old Clover has not eaten in days.', saldean: 'We stayed when everyone else ran. Stubborn, I suppose.',
      salma: 'Mind the pie, it is hot!', thork: 'Blood and dust. Dustfort needs every blade it can get.', sergra: 'The Scrublands test every hunter. Most fail.',
      helbrim: 'Samples, samples. The Scrublands are full of interesting poisons.', zargh: 'Hungry? Everything here is edible if you cook it long enough.',
      boorand: 'Rest your feet, traveller. The Scrublands are wide.', nargal: 'Need a weapon? The centaurs will not ask before they charge.', kargal: 'Hollow Tower sees everything that comes out of the Scrublands.',
      allison: 'Welcome to the White Hart. Kingsmere\'s finest beds.', thurman: 'Kingsmere steel. The best the Accord can buy.',
      banker_alliance: 'Your valuables are safe with us.', banker_horde: 'Store what you cannot carry. Nothing leaves this vault without you.', auctioneer_alliance: 'Buying or selling? Every adventurer on the realm trades through this house.', auctioneer_horde: 'Buy low, sell high. The Krugar trades here.',
      xenzilla: 'The goblins cut down every tree. The spirits are angry.', mastok: 'Tallstone stands, for now. Every blade counts up here.', tsunaman: 'The earth weeps where the goblins cut. Listen, and you will hear it.',
      sahn: 'The wild things of these peaks are restless. Something has upset the balance.', jayka: 'Welcome to Tallstone. Warm yourself by the fire.', krond: 'Hornfolk steel and orc temper. Nothing better.',
      solomon: 'Longbridge has begged Kingsmere for help for months. You are the first to answer.', marris: 'The orcs hold Watcher\'s Keep and the gnolls hold the hills. Pick a fight, any fight.',
      oslow: 'This bridge will be finished one day. If the mirelings let me.', darcy: 'Sit, eat. Nothing fixes a bad day like a bowl of goulash.', brianna: 'Welcome to the Longbridge Inn. Mind the fish smell.',
      verner: 'Blades and mail, forged by the lake.', thelwater: 'Kingsmere Gaol is in chaos. Every prisoner we ever caught is loose in there.',
      ebonlocke: 'Lanternby stands, no thanks to Kingsmere. We watch the woods every night.', althea: 'The Lamplighters takes anyone who can hold a sword. Can you?', abercrombie: 'Heh heh. A visitor. Come in, come in. Mind the smell.',
      madame_eva: 'The cards told me you would come. They did not say whether you would leave.', sirra: 'The history of Wraithwood is written in blood and moonlight.', trelayne: 'Welcome to the Pyre Raven. Keep the door shut, the wolves are out.', gavin: 'Silver edges bite werewolves best. Take a look.',
      darthalia: 'The Pale Queen wants Greymead. We will give it to her, one farm at a time.', lydon: 'Every plague needs a test. And every test needs subjects.', krusk: 'Blood and dust. Mourncross needs blades, not talk.', dalar: 'Cairn made those werewolves. He must answer for it.',
      marla: 'Rest in Mourncross. The dead do not sleep, but you still may.', dogran: 'Orc steel, Reclaimed edge.',
      noggenfogger: 'Welcome to Coppergulch, where everything has a price and the water costs extra.', bilgewhizzle: 'Bandits, pirates, bugs. My water towers have more enemies than friends.', sprinkle: 'Water is life out here. Help me keep it flowing.', fizzledowser: 'Fascinating desert! Dangerous, but fascinating.', innkeeper_fizzgrimble: 'Rooms, drinks, sand in everything. Welcome.', blizrik: 'Guns, blades and bombs. No refunds.',
      shandris: 'Starfeather holds the coast. The moon gives us strength.', latronicus: 'The forest is vast and old. So are its dangers.', innkeeper_shyria: 'Rest under the moon, friend.', vivianna: 'Moonsteel blades, light and deadly.',
      hadoken: 'The hunt in Ferndeep is the greatest in Redmarch.', orwin: 'Ruga is a camp of hunters. Bring me proof of yours.', innkeeper_greul: 'Eat, drink, sleep. The forest will wait.', krueg: 'Heavy weapons for heavy work.',
      lyveus: 'They told the world I died. Some days I almost believed them.', vyn: 'Keep your voice down. The court has ears even in Coppergulch.',
      donova_snowden: 'The Icebrow were a peaceful tribe. Something poisoned them.', witch_doctor_mauari: 'Cold magic, strong magic. Mauari has work for you.', umi_rumplesnicker: 'Have you seen a yeti? Aren\'t they wonderful? Please kill some.', malyfous_darkhammer: 'Bring me good materials and I\'ll make you something worth wearing.', haleh: 'The blue brood watches Icewold. Not all of us stayed loyal.', innkeeper_everlook: 'Welcome to Coldcoin. Warm beds, hot food, cold prices.', xizzer_fizzbolt: 'Weapons for the cold. Guaranteed not to freeze. Mostly.',
      admiral_vane: 'Brineholt charts every sea. This island was never on any chart.', lyssa_moonquill: 'Starborn built this place. I want to know what they became.', sergeant_tamsin: 'Keep your blade dry and your back to the landing.', quartermaster_brenn: 'Supplies from Gullhaven. What\'s left of them.', armorer_hale: 'Brineholt steel. It holds an edge in salt water.',
      shadow_hunter_zulkesh: 'Our ancestors knew this reef. Now it knows us again.', deathstalker_voss: 'The drowned are not Hollow Host. That makes them interesting.', hexxer_mazu: 'The spirit is screaming. Mazu can hear it.', trader_gikkix: 'Everything\'s for sale on the reef. Even the reef.', armorer_krosh: 'Blades for the Krugar. Sharp, heavy, and cheap enough.',
      marshal_yeager: "Welcome to the Refuge. Watch the sky, the skyjaw take anyone who wanders.", williden: 'Greenmaw is older than any of us. Old and hungry.', spraggle: 'I lost my tools and my nerve out there. You can have the nerve.', larion: 'The crater is full of wonders. Most of them bite.', quixxil: 'Supplies! Priced for the end of the world, which this place looks like.',
      marshal_maxwell: 'Drummond\'s Vigil stands between the Cinderpeak orcs and Stoneharrow. We will not fall back.', oralius: 'The black brood hatches in these hills. Burn every egg you find.', helendis: 'My wife is at Drummond\'s Vigil. I fight so she never has to.', innkeeper_ashmorn: 'Food, drink, and a bed that isn\'t on fire. Mostly.',
      gorzeeki: 'Everything in the Steppes is hot, sharp or angry. Perfect for my work.', thal_kaur: 'The High Chief watches the mountain. So do I.', innkeeper_bruk: 'Rest. The ash gets in everything, even the ale.', shul_kar: 'Steel forged in the Steppes. Nothing else survives the heat.',
      commander_ashlam: 'The Hollow Host never sleeps, and neither does Greyfrost Camp.', argent_officer_a: 'The Lantern Watch counts every fallen undead. Help us raise the count.', alchemist_arbington: 'Bring me samples. The plague can be cured, I know it.', quartermaster_hudson: 'Supplies for the living. Take what you need.',
      high_executor_derrington: 'The Bulwark holds for the Pale Queen. The Hollow Host will not pass.', argent_officer_h: 'Krugar or Accord, the Lantern Watch stands against the dead.', apothecary_dithers: 'A new plague needs new ingredients. Fetch them.', quartermaster_lauren: 'Gear for the front. It\'s all the front out here.',
      captain_nials: 'Kinloch will rise again. Until then, we hold Holdfast Point.', sergeant_maclear: 'The highlands are full of things that want you dead. Pick one.', shards: 'I scout Highhold. The Black Ledger never sleeps.', innkeeper_taruga: 'Supplies for the road, soldier.',
      drum_fel: 'Chainbreak stands. Kinloch will be the Krugar\'s.', tor_gan: 'The hunt in these highlands is good.', gorn: 'The earth here is bound and angry. Help me free it.', innkeeper_adegwa: 'Rest in Chainbreak, the walls are thick.', urda: 'Orc steel. The best in the highlands.',
      barnil: 'Welcome to the Rebel Camp. We left Drayke when he lost his mind.', lieutenant_doren: 'Kingsmere forgot us out here. Drayke did not.', sergeant_yohwa: 'Watch the trees. Everything in this jungle bites.', corporal_bluth: 'Supplies are thin, but they are yours for a price.',
      nimboya: 'The Kessari have old enemies in this jungle.', commander_aggro: "Camp Skarn stands for the Krugar. Keep it standing.", kin_weelay: 'The spirits whisper in this jungle. Listen close.', innkeeper_thulbek: 'Rest. The jungle will still be here.', uthok: 'Blades for the jungle. Sharp and heavy.',
      nesingwary: 'Ah, a fellow hunter! The finest game in the world lives in this jungle.', ajeck: 'Tigers first. Prove your aim.', erlgadin: 'The raptors are cunning. Mind your flanks.',
      stoutfist: 'Gullhaven holds the only road north. Keep it open and I will keep you fed.', glorin: 'The Slagborn and the Wyrmchain both. Busy times for a mountaineer.', rethiel: 'The marsh is sick. The mirelings are only the symptom.',
      whelgar: 'History under every stone! And raptors on top of it.', helbrek: 'Rain again. Sit by the fire.', murndan: 'Dwarven steel and Gullhaven tar. Built to last.',
      raene: 'Elderglen bleeds. Demons, satyrs, and orcs with axes. We need every blade.', shindrell: 'The wolves of this forest are no ordinary wolves.', thenysil: 'May the moon watch over you. The Deeps are darker than the sea.',
      orendil: 'The bearkin were friends once. Something poisons their hearts.', kimlya: 'Rest, traveller. Ilvaris is safe while the lake guards us.', aeolynn: 'Sylari steel, sharp as moonlight.',
      senani: 'Stumpwatch holds, for now. The elves attack every night.', ertog: 'The Woodcleaver need wood, and the forest fights back. Pick up an axe.', mitsuwa: 'The spirits of this forest are angry. I do not blame them.',
      kaylisk: 'Sit. Eat. The next wood elf raid is not for an hour.', burkrum: 'Orc steel. Better than elf twigs.',
      stable_alliance: 'A good mount is worth every copper. Ready to learn?', stable_horde: 'Every warrior of the Krugar needs a mount. Show me your gold.',
      crafts_alliance: 'Every trade starts with a pick, a knife or a needle. Which will it be?', crafts_horde: 'Strong arms gather, clever hands craft. Choose your trade.',
      mentor_alliance: 'Helping the new ones through the dungeons is how heroes are made. Your marks are good here.', mentor_horde: 'The strong carry the weak through the fire. The Krugar remembers. Spend your marks well.',
      denalan: 'The rootlings have been acting so oddly...', saelienne: 'Welcome to Nyrwen, child of the stars.', mydrannul: 'Fine Sylari steel. Look, but do not touch.',
    })[npc] || 'Hello.';
  }
  // selling (#168): a green or better, or an upgrade, asks first; Keep carries the weight; only the last 12 sales can be bought back
  function sellAsk(idx, done) {
    const P = G.S.player, b = P.bags[idx]; if (!b) return;
    if (b.item.lock) return toast('Locked. Unlock it to sell.');
    if (!G.sellable(b.item)) return toast(h('span', null, "The vendor won't buy ", h('span', { class: 'q' + (b.item.q || 0) }, b.item.name), '.')); // (#167)
    const sell = () => { const i = P.bags.indexOf(b); if (i >= 0) G.sell(i); done(); };
    if (!G.sellNeedsConfirm(b.item)) return sell();
    const it = b.item, up = D.GEAR_SLOTS.includes(it.slot) && G.isUpgrade(it), cur = up ? P.equip[it.slot] : null;
    showDialog([h('h3', null, 'Sell ', h('span', { class: 'q' + it.q }, it.name + (b.n > 1 ? ' ×' + b.n : '')), '?'),
      h('p', { html: `Sells for ${moneyHtml((it.sell || 1) * b.n)}. Your last ${G.BUYBACK} sales can be bought back.` }),
      up ? h('p', null, cur ? ["It's an upgrade over your ", h('span', { class: 'q' + cur.q }, cur.name), '.'] : `It's an upgrade: nothing is in your ${D.SLOT_LABEL[it.slot]} slot.`) : null,
      it.pw ? h('p', null, 'Its upgrades are lost with it.') : null, // #444
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Keep'), h('button', { class: 'btn alt', onclick: () => { closeDialog(); sell(); } }, 'Sell'))], true);
  }
  // ---------- goods in a grid (vendors, the auction house, recipes): an icon with one line under it; a tap opens its card
  const goodCell = (it, o) => h('button', { class: 'qm-cell' + (o.cls ? ' ' + o.cls : ''), 'aria-label': o.label || it.name, onclick: o.onTap },
    h('span', { class: 'slot qb' + (it.q || 0) + (o.why ? ' cant' : '') }, img(art('icon', it.icon)), o.n > 1 ? h('span', { class: 'cnt tnum' }, o.n) : null, o.up ? h('span', { class: 'up' }, '▲') : null), o.under || null);
  const priceTag = (c, short) => h('span', { class: 'qm-price tnum' + (short ? ' short' : ''), html: moneyHtml(c, true, c > 0) });
  const aiFact = (l, v, bad) => h('div', { class: 'ai-row' + (bad ? ' bad' : '') }, h('span', null, l), h('b', { class: 'tnum' }, v));
  const moneyFact = (l, c) => aiFact(l, h('span', { style: { color: 'inherit' }, html: moneyHtml(c, false, c > 0) }));
  // a tab bar from [key, name, count]; the count sits under the name
  const tabRow = (tabs, cur, pick) => h('div', { class: 'tabbar flat' + (tabs.some((t) => t[2] != null) ? ' inv-tabs' : ''), role: 'tablist', style: { gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` } },
    ...tabs.map(([k, l, n]) => h('button', { class: k === cur ? 'on' : '', role: 'tab', 'aria-selected': String(k === cur), onclick: () => { pick(k); ui.sheetFn(); } }, l, n != null ? h('small', { class: 'tnum' }, n) : null)));
  // a long list in pages, so a screen never scrolls: this page's items, and ‹ Page 1/3 › when there is more than one
  function pageOf(key, list, per) {
    ui.pages = ui.pages || {};
    const n = Math.max(1, Math.ceil(list.length / per)), at = Math.min(ui.pages[key] || 0, n - 1), go = (d) => () => { ui.pages[key] = (at + d + n) % n; ui.sheetFn(); };
    return { items: list.slice(at * per, (at + 1) * per), bar: n < 2 ? null : h('div', { class: 'pager' }, h('button', { class: 'chip', 'aria-label': 'Previous page', onclick: go(-1) }, '‹'), h('b', { class: 'tnum' }, `Page ${at + 1}/${n}`), h('button', { class: 'chip', 'aria-label': 'Next page', onclick: go(1) }, '›')) };
  }
  const put = (b, ...xs) => b.append(...xs.filter(Boolean)); // append() prints a null as text
  function openVendor(npc) {
    ui.lastSale = null; ui.saleAt = 0; ui.vendTab = 'buy';
    if (G.S.flags.autoJunk) G.sellJunk(); // the setting (beta.3): greys sell as the vendor opens; they stay in Buy back
    openSheet('vendor', D.NPCS[npc].name, 'Money: ' + G.moneyText(G.S.player.money), (b, t) => {
      const P = G.S.player, sub = t.querySelector('small'); sub.textContent = 'Money: ';
      const cash = h('span', { class: 'vend-money' }, G.moneyText(P.money)); sub.append(cash);
      // the money answers the tap (#168): a gold flash once, where the eye checks
      // timed from the sale, so the re-renders a sale causes continue one flash instead of cutting it
      const since = Date.now() - (ui.saleAt || 0);
      if (since < 400) { cash.classList.add('money-flash'); cash.style.animationDelay = `-${since}ms`; }
      // the last sale, in one line that each sale replaces (#168), in the sheet's fixed header: never a stack of toasts over the slots being tapped
      t.querySelectorAll('.last-sale').forEach((x) => x.remove());
      t.append(saleLine(ui.lastSale));
      const bb = P.buyback || [], tab = ui.vendTab || 'buy';
      b.append(tabRow([['buy', 'Buy'], ['sell', 'Sell'], ['back', `Buy back (${bb.length})`]], tab, (k) => { ui.vendTab = k; }));
      if (tab === 'buy') {
        // the card says what it is and what you can afford (#598); it stays open for what comes in stacks
        const card = (it) => {
          const cost = it.cost || it.sell * 4, stack = G.stackable(it), money = G.S.player.money, own = G.S.player.bags.filter((x) => x.item.id === it.id).reduce((n, x) => n + x.n, 0);
          const buy = (n) => { G.buy(it, n); ui.sheetFn(); if (stack) card(it); else closeDialog(); };
          showDialog([itemTip(it), h('div', { class: 'ai-box' }, moneyFact(stack ? 'Price each' : 'Price', cost), moneyFact('You have', money), stack ? aiFact('In your bags', String(own)) : null),
            h('div', { class: 'btn-row' }, money < cost ? h('button', { class: 'btn why', disabled: true }, 'Need ', h('span', { html: moneyHtml(cost - money, false, true) }), ' more') : h('button', { class: 'btn', onclick: () => buy(1) }, 'Buy'),
              stack ? h('button', { class: 'btn', disabled: money < cost * 5, onclick: () => buy(5) }, 'Buy 5') : null, h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true);
        };
        const pg = pageOf('vend_' + npc, G.vendorStock(npc), 20), rep = G.repairAllCost(); // #502
        put(b, h('div', { class: 'qm-grid' }, ...pg.items.map((it) => { const cost = it.cost || it.sell * 4; return goodCell(it, { label: `${it.name}, ${G.moneyText(cost)}`, why: blockReason(it), up: !blockReason(it) && G.isUpgrade(it), cls: 'pf-cell', under: h('span', { class: 'vd-n' }, h('span', { class: 'pf-n' }, it.name), priceTag(cost, P.money < cost)), onTap: () => card(it) }); })), pg.bar,
          h('button', { class: 'btn wide', disabled: !rep, onclick: () => { G.repairAll(false); ui.sheetFn(); } }, rep ? h('span', { html: 'Repair all · ' + moneyHtml(rep, false, true) }) : 'Nothing to repair'));
      } else if (tab === 'sell') {
        const junk = P.bags.filter((x) => x.item.q === 0 && G.sellable(x.item)).length; // a locked grey stays (#557)
        b.append(h('button', { class: 'btn alt wide', disabled: !junk, onclick: () => { G.sellJunk(); ui.sheetFn(); } }, junk ? `Sell all grey items (${junk})` : 'No grey items to sell'),
          h('div', { class: 'sec-h' }, 'Your bags', h('small', null, 'tap an item to sell it')), bagGrid((idx) => sellAsk(idx, () => ui.sheetFn()), true));
      } else { // buyback (beta.3): tap to buy it back for what it sold for
        b.append(h('div', { class: 'sec-h' }, 'Your last sales', h('small', null, `${bb.length}/${G.BUYBACK}`)));
        if (!bb.length) b.append(h('p', { class: 'so-note' }, 'Nothing sold yet.'));
        else b.append(h('div', { class: 'qm-grid' }, ...bb.map((x, i) => goodCell(x.item, { n: x.n, label: `${x.item.name}, ${G.moneyText(x.price)}`, under: priceTag(x.price, P.money < x.price), onTap: () => showDialog([itemTip(x.item), h('div', { class: 'ai-box' }, moneyFact('Price', x.price), moneyFact('You have', G.S.player.money)),
          h('div', { class: 'btn-row' }, h('button', { class: 'btn', disabled: G.S.player.money < x.price, onclick: () => { closeDialog(); G.buyBack(i); ui.sheetFn(); } }, 'Buy back'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true) }))));
      }
    });
  }

  // ---------- bags
  // the filter tabs (#534) on Bags and the bank: gear, materials (grey junk too: it only sells) and what you use
  const INV_TABS = [['all', 'All'], ['gear', 'Gear'], ['mat', 'Materials'], ['use', 'Use']];
  const INV_NONE = { gear: 'No gear', mat: 'No materials', use: 'Nothing to use' }; // an empty tab says what it holds
  const invKind = (it) => (D.GEAR_SLOTS.includes(it.slot) ? 'gear' : it.slot === 'mat' || it.slot === 'junk' ? 'mat' : 'use');
  const invShows = (it) => { const f = ui.invTab || 'all'; return f === 'all' || invKind(it) === f; };
  function invTabs(items) {
    const n = (k) => (k === 'all' ? items.length : items.filter((it) => invKind(it) === k).length);
    // v10.21: the shared tab bar, each tab with its count under the name
    return h('div', { class: 'tabbar inv-tabs', role: 'tablist', style: { gridTemplateColumns: `repeat(${INV_TABS.length}, 1fr)` } }, ...INV_TABS.map(([k, l]) => h('button', { class: (ui.invTab || 'all') === k ? 'on' : '', role: 'tab', 'aria-selected': String((ui.invTab || 'all') === k), onclick: () => { ui.invTab = k; ui.bagSel = null; if (ui.sellPick) ui.sellPick = new Set(); ui.sheetFn(); } }, l, h('small', { class: 'tnum' }, n(k)))));
  }
  // a grid's heading with how full it is: the count and a thin bar that turns red when full
  function capHead(title, used, cap, hint, extra) {
    const pct = cap ? Math.min(100, Math.round(100 * used / cap)) : 0;
    return h('div', { class: 'sec-h cap-h' }, h('span', null, title, extra || null, h('small', { class: 'tnum' + (used >= cap ? ' full' : '') }, ` ${used}/${cap}`)), hint ? h('small', null, hint) : null,
      h('span', { class: 'cap-bar' + (used >= cap ? ' full' : ''), role: 'progressbar', 'aria-label': `${title}: ${used} of ${cap} slots used` }, h('i', { style: { width: pct + '%' } })));
  }
  // the small grid (#534): 10 to a row on a phone instead of 7, the whole bag on one screen; kept on this device
  const invCompact = () => { try { return localStorage.getItem('azsolo.bagsCompact') === '1'; } catch (e) { return false; } };
  const setCompact = (on) => { try { localStorage.setItem('azsolo.bagsCompact', on ? '1' : '0'); } catch (e) { } };
  const invGridClass = () => 'bags' + (invCompact() ? ' compact' : '');
  // one item in a grid: quality edge, count, upgrade or effect mark, why it can't be used, or dimmed with no marks
  function itemCell(it, n, o) {
    const why = o.why, plain = o.dim || o.keep;
    return h('button', { class: 'slot qb' + (it.q || 0) + (o.sel ? ' sel' : '') + (why ? ' cant' : '') + (plain ? ' nosell' : ''), 'aria-label': it.name + (n > 1 ? ' x' + n : ''), onclick: o.onTap },
      img(art('icon', it.icon)), o.pick ? h('span', { class: 'pick' }, '✓') : null, n > 1 ? h('span', { class: 'cnt tnum' }, n) : it.lock ? h('span', { class: 'lockm', 'aria-label': 'Locked' }, '🔒') : null,
      plain ? null : !why && G.isUpgrade(it) ? h('span', { class: 'up' }, '▲') : !why && G.effectOf(it) ? h('span', { class: 'up eff' }, '◆') : null,
      why ? h('span', { class: 'why' }, why.kind === 'level' ? String(why.lvl) : '✕') : null, finCrest(finMark(it.id), 'fin-b'));
  }
  // vendor: the grid at a vendor, where what it won't buy is dimmed and loses its marks before the tap (#167)
  // filtered: the Bags screen, where the tabs pick what shows; empty slots only on All, so a tab is just its items
  function bagGrid(onTap, vendor, filtered) {
    const P = G.S.player, all = !filtered || (ui.invTab || 'all') === 'all';
    const g = h('div', { class: vendor && P.bags.length > 56 ? 'bags compact' : invGridClass() });
    // a materials bag's free slots come last, marked, and a tap says what goes in them (beta.3)
    const matCap = G.bagCap() - G.gearCap(), matFree = matCap - Math.min(matCap, P.bags.filter((x) => G.isMatItem(x.item)).length), plainEnd = G.bagCap() - matFree;
    for (let i = 0; i < (all && !vendor ? G.bagCap() : P.bags.length); i++) {
      const b = P.bags[i];
      if (!b) { g.append(i >= plainEnd ? h('button', { class: 'slot matslot', 'aria-label': 'Materials bag slot', onclick: () => toast('Materials bag: only trade goods go here (ore, herbs, cloth, leather, fish).', true) }) : h('div', { class: 'slot' })); continue; }
      if (filtered && !invShows(b.item)) continue;
      g.append(itemCell(b.item, b.n, { sel: ui.bagSel === i || (ui.sellPick && ui.sellPick.has(i)), pick: ui.sellPick && ui.sellPick.has(i), why: blockReason(b.item), keep: vendor && !G.sellable(b.item), onTap: () => onTap(i) }));
    }
    if (!g.children.length) return h('p', { class: 'ai-note', style: { margin: '4px 0' } }, vendor ? 'Your bags are empty.' : `${INV_NONE[ui.invTab]} in your bags.`);
    return g;
  }
  // a bank's grid (#536): its items under the tab, then its free slots (on All); a tap moves the item
  // how big a bank's cells are: 7, 8 or 10 a row, the biggest that keeps both grids on screen
  const gridFit = (a, c) => { const rows = (n) => Math.floor(a / n) + Math.floor(c / n) + 2; return invCompact() ? 'compact' : rows(7) <= 5 ? '' : rows(8) <= 6 ? 'mid' : 'compact'; };
  // free slots stop at the end of a row (the heading has the count), and a full bank uses the small grid, so both grids stay on screen
  function invGrid(entries, cap, emptyText, size) {
    const all = (ui.invTab || 'all') === 'all', cols = size === 'compact' ? 10 : size === 'mid' ? 8 : 7, g = h('div', { class: 'bags ' + (size || '') });
    const shown = entries.filter((e) => invShows(e.item)), pg = pageOf('inv_' + emptyText, shown, cols * (size !== 'compact' ? 5 : shown.length > 40 ? 3 : 4));
    for (const e of pg.items) g.append(itemCell(e.item, e.n, Object.assign({ why: e.dim ? null : blockReason(e.item) }, e)));
    if (all && !pg.bar) for (let i = entries.length, end = Math.min(cap, i + cols - (i % cols)); i < end; i++) g.append(h('div', { class: 'slot' }));
    if (!g.children.length) return h('div', { class: 'people' }, entries.length ? `${INV_NONE[ui.invTab]} here.` : emptyText);
    return pg.bar ? h('div', null, g, pg.bar) : g;
  }
  // Throw away: grey junk goes at once; anything better asks first, since it is gone for good
  // gear upgrades (v10.3): show what the next step gives and what it costs, then buy it
  function upgradeDialog(where) {
    const P = G.S.player, it = where.slot ? P.equip[where.slot] : P.bags[where.bag].item, inf = G.upgradeInfo(it);
    const next = G.upgradedCopy(it, inf.next), marks = G.account().marks, diff = G.upgradeGains(it, next);
    // an effect item (#36): its rule before and after, every number that grows shown as "46 → 48"
    const F = G.effectOf(it), fxLine = F ? (() => { const a = F.desc(it.lvl || 1, D.fxGrow(it.fxScale, it.effect)), b = F.desc(next.lvl || 1, D.fxGrow(next.fxScale, next.effect)), re = /(\d+(?:\.\d+)?)/;
      const pa = a.split(re), pb = b.split(re); if (pa.length !== pb.length || pa.some((x, i) => i % 2 === 0 && x !== pb[i])) return `${a} After: ${b}`;
      return pa.map((x, i) => (i % 2 && x !== pb[i] ? `${x} → ${pb[i]}` : x)).join(''); })() : null;
    showDialog([h('h3', null, `Upgrade ${it.name}?`),
      h('p', null, `Item Power ${inf.pct} → ${inf.nextPct}: ${diff.join(', ') || (F ? 'the stats round to the same numbers' : 'a little stronger')}.`),
      fxLine ? h('p', { class: 'eff' }, `Effect: ${F.name}. ${fxLine}`) : null,
      F ? h('p', { class: 'eff', style: { margin: '-4px 0 0' } }, `Effect strength ${fxPct(it)} → ${fxPct(next)}`) : null, // one rule for every effect, so a growth the rounding hides still shows (#42)
      h('p', null, `Costs ${inf.cost} Mentor Marks. You have ${marks}. Its look stays the same.`),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', disabled: marks < inf.cost, onclick: () => { closeDialog(); G.upgradeItem(where); if (ui.sheetFn) ui.sheetFn(); } }, 'Upgrade'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
  }
  // Reforge (#503): reroll an item's effect or its stats for Mentor Marks, then Keep or Revert the result
  const canReforge = (it) => G.canReforge(it, 'effect') || G.canReforge(it, 'stats');
  function rfLine(it) {
    const NAME = { str: 'Strength', agi: 'Agility', sta: 'Stamina', int: 'Intellect', spi: 'Spirit' }, F = G.effectOf(it);
    return [h('div', null, Object.entries(it.stats || {}).map(([k, v]) => `+${v} ${NAME[k] || k}`).join(', ')), F ? h('div', { class: 'eff' }, `${F.name}: ${F.desc(it.lvl || 1, D.fxGrow(it.fxScale, it.effect))}`) : null];
  }
  function reforgeDialog(where) {
    const P = G.S.player, it = where.slot ? P.equip[where.slot] : P.bags[where.bag].item, cost = G.reforgeCost(it), marks = G.account().marks;
    const go = (kind) => { closeDialog(); const r = G.reforge(where, kind); if (!r) return; showDialog([h('h3', null, `Reforged ${r.old.name}`),
      h('div', { class: 'sec-h' }, 'Before'), ...rfLine(r.old), h('div', { class: 'sec-h' }, 'After'), ...rfLine(r.next),
      h('p', { class: 'ai-note' }, `Marks spent: ${r.cost}. Next reforge of this item: ${G.reforgeCost(r.next)}.`),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { G.reforgeKeep(); closeDialog(); if (ui.sheetFn) ui.sheetFn(); } }, 'Keep'), h('button', { class: 'btn alt', onclick: () => { G.reforgeRevert(); closeDialog(); if (ui.sheetFn) ui.sheetFn(); } }, 'Revert'))], true); };
    showDialog([h('h3', null, `Reforge ${it.name}?`), ...rfLine(it),
      h('p', null, `Costs ${cost} Mentor Marks. You have ${marks}. You see the result, then Keep it or Revert.`),
      h('p', { class: 'ai-note' }, 'Effect: another effect for your role. Stats: a new pair, same total.'),
      h('div', { class: 'btn-row' },
        G.canReforge(it, 'effect') ? h('button', { class: 'btn', disabled: marks < cost, onclick: () => go('effect') }, 'Reforge effect') : null,
        h('button', { class: 'btn', disabled: marks < cost, onclick: () => go('stats') }, 'Reforge stats'),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
  }
  const canUpgrade = (it) => G.upgradeInfo(it).room;
  function throwAway(idx) {
    const b = G.S.player.bags[idx]; if (!b) return;
    const go = () => { if (G.discard(idx)) { ui.bagSel = null; if (ui.sheetFn) ui.sheetFn(); } };
    if ((b.item.q || 0) === 0 && b.item.slot !== 'quest') return go();
    const what = b.item.name + (b.n > 1 ? ' x' + b.n : '');
    showDialog([h('h3', null, `Throw away ${what}?`),
      h('p', null, b.item.slot === 'quest' ? 'It is gone for good. If a quest still needs it, you will have to find another.' : 'It is gone for good.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); go(); } }, 'Throw away'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Keep'))], true);
  }
  // the last sale in one line (#168), in the header of the screen it was made on: the vendor's, or the Backpack's Sell all grey
  function saleLine(ls) { return h('div', { class: 'last-sale' }, !ls ? '' : ['Sold ', ls.item ? h('b', { class: 'q' + (ls.item.q || 0) }, ls.item.name) : `${ls.many} ${ls.grey ? 'grey ' : ''}item${ls.many > 1 ? 's' : ''}`, ls.item && ls.n > 1 ? ` ×${ls.n}` : '', h('span', { html: ' for ' + moneyHtml(ls.money) })]); }
  function openBags() {
    ui.bagSel = null; ui.sellPick = null; ui.invTab = 'all'; G.seenBags(); renderNavDots(); // seen: the dot clears (issues #11, #23)
    openSheet('bags', 'Backpack', null, (b, t) => {
      const P = G.S.player;
      const bd = G.bagBadge(); // "2 free" or "Full" beside the count, in the badge's colour, so the badge explains itself (#90)
      t.innerHTML = ''; t.append('Bags', h('small', { html: `${P.bags.length}/${G.bagCap()}${bd ? ` <span class="bag-free${bd.full ? ' full' : ''}">${bd.full ? 'Full' : bd.n + ' free'}</span>` : ''} · ` + moneyHtml(P.money) }));
      if (ui.lastSale && Date.now() - (ui.saleAt || 0) < 8000) t.append(saleLine(ui.lastSale)); /* a sale made here shows here, not only in the chat under the sheet (play-test) */
      // Sort (#133) in the header row before ×, styled as the header's Back; the header outlives a redraw, so the old one
      // goes first. Not while picking items to sell, where it would move the picks. The toast tells the order.
      const hd = t.parentNode, oldSort = hd && hd.querySelector('.bag-sort'); if (oldSort) oldSort.remove();
      { const old = hd && hd.querySelector('.bag-size'); if (old) old.remove(); }
      if (hd) hd.insertBefore(h('button', { class: 'sheet-backbtn bag-size' + (invCompact() ? ' on' : ''), 'aria-label': invCompact() ? 'Show big slots' : 'Show small slots, more to a row', 'aria-pressed': String(invCompact()), onclick: () => { setCompact(!invCompact()); toast(invCompact() ? 'Small slots: more to a row.' : 'Big slots.', true); ui.sheetFn(); } }, '▦'), hd.querySelector('.x'));
      if (hd && (P.bags.length > 1 || P.bags.some((x) => x.n > 20)) && !ui.sellPick) hd.insertBefore(h('button', { class: 'sheet-backbtn bag-sort', 'aria-label': 'Sort bags: upgrades and gear first, junk last', onclick: () => { const moved = G.sortBags(); ui.bagSel = null; toast(moved ? 'Bags sorted: gear first, junk last.' : 'Already sorted.'); ui.sheetFn(); } }, 'Sort'), hd.querySelector('.x'));
      // the bag bar (v10.9): your bags in one short row, empty slots shown; tap one to take it off
      if ((P.bagsEq || []).length) {
        const bar = h('div', { class: 'bagbar' });
        for (let i = 0; i < D.BAG_SLOTS; i++) { const bg = (P.bagsEq || [])[i];
          bar.append(bg ? h('button', { class: 'slot bagslot', 'aria-label': `${bg.name}, +${bg.bag} ${bg.matBag ? "trade goods " : ""}slots, tap to take off`, onclick: () => { G.unequipBag(i); ui.sheetFn(); } }, img(art('icon', bg.icon)), h('span', { class: 'cnt tnum' }, '+' + bg.bag)) : h('div', { class: 'slot bagslot empty' })); }
        b.append(h('div', { class: 'bagbar-row' }, bar, h('small', null, 'Bags · tap one to take it off')));
      }
      const vendorHereB = D.PLACES[P.place].vendor || D.PLACES[P.place].gearVendor;
      if (ui.sellPick && !vendorHereB) ui.sellPick = null;
      const sellable = (x) => x && G.sellable(x.item);
      b.append(invTabs(P.bags.map((x) => x.item)), capHead('In your bags', P.bags.length, G.bagCap()));
      b.append(bagGrid((i) => {
        if (ui.sellPick) { if (!sellable(P.bags[i])) return toast(P.bags[i] && P.bags[i].item.lock ? 'Locked. Unlock it to sell.' : 'That cannot be sold.'); if (ui.sellPick.has(i)) ui.sellPick.delete(i); else ui.sellPick.add(i); ui.sheetFn(); return; }
        ui.bagSel = ui.bagSel === i ? null : i; ui.sheetFn();
      }, false, true));
      // selling several at once (v10.3): tap items to pick them, then sell them together
      if (ui.sellPick) {
        const picked = [...ui.sellPick].filter((i) => sellable(P.bags[i])), total = picked.reduce((v, i) => v + (P.bags[i].item.sell || 1) * P.bags[i].n, 0);
        const precious = picked.filter((i) => G.sellNeedsConfirm(P.bags[i].item)).length; // the single sale's rule: green or better too (#558)
        const go = () => { const r = G.sellMany(picked); ui.sellPick = null; toast(`Sold ${r.n} item${r.n > 1 ? 's' : ''}.`, true); ui.sheetFn(); };
        b.append(h('div', { class: 'bag-acts' }, h('div', { class: 'bag-acts-t' }, h('b', null, picked.length ? `${picked.length} picked` : 'Tap items to pick them'), picked.length ? h('small', { html: ' · sells for ' + moneyHtml(total) }) : null),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn', disabled: !picked.length, onclick: () => precious ? showDialog([h('h3', null, `Sell ${picked.length} item${picked.length === 1 ? '' : 's'}?`), h('p', null, `${precious} of them ${precious > 1 ? 'are' : 'is'} green or better, upgraded or better than what you wear. Buy back keeps only your last ${G.BUYBACK} sales.`), h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); go(); } }, 'Sell'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Keep'))], true) : go() }, 'Sell'),
            h('button', { class: 'btn alt', onclick: () => { const grey = P.bags.map((x, i) => i).filter((i) => sellable(P.bags[i]) && P.bags[i].item.q === 0); if (!grey.length) return toast('No grey items to pick.'); ui.invTab = 'all'; ui.sellPick = new Set(grey); ui.sheetFn(); } }, 'Pick grey'),
            h('button', { class: 'btn alt', onclick: () => { ui.sellPick = null; ui.sheetFn(); } }, 'Cancel'))));
        return;
      }
      const sel = P.bags[ui.bagSel];
      if (sel) {
        const it = sel.item;
        const acts = h('div', { class: 'btn-row' });
        if (D.GEAR_SLOTS.includes(it.slot)) acts.append(h('button', { class: 'btn', disabled: !G.canUseItem(it) || it.lvl > P.level, onclick: () => { G.equip(ui.bagSel); ui.bagSel = null; ui.sheetFn(); } }, 'Equip'));
        if (canUpgrade(it)) acts.append(h('button', { class: 'btn alt', onclick: () => upgradeDialog({ bag: ui.bagSel }) }, 'Upgrade'));
        if (canReforge(it)) acts.append(h('button', { class: 'btn alt', onclick: () => reforgeDialog({ bag: ui.bagSel }) }, 'Reforge'));
        if (it.slot === 'food' || it.slot === 'drink') acts.append(h('button', { class: 'btn', onclick: () => { G.consume(it.slot); closeSheet(); } }, 'Use'));
        const learnWhy = G.learnBlock(it); /* #598: a recipe you can't learn yet says why under a disabled Learn */
        if (G.usable(it)) acts.append(h('button', { class: 'btn', disabled: !!learnWhy, onclick: () => { G.useItem(ui.bagSel); ui.bagSel = null; ui.sheetFn(); } }, it.slot === 'bag' ? 'Equip bag' : it.slot === 'recipe' ? 'Learn' : 'Use'));
        if (learnWhy) acts.append(h('div', { style: { color: 'var(--muted)', fontSize: '13px', alignSelf: 'center' } }, learnWhy));
        if (it.id === 'hearthstone') acts.append(h('button', { class: 'btn', onclick: () => { G.hearth(); closeSheet(); } }, 'Use'));
        const vendorHere = D.PLACES[P.place].vendor || D.PLACES[P.place].gearVendor;
        if (G.canLock(it)) acts.append(h('button', { class: 'btn alt', onclick: () => { const on = !it.lock; G.setLock('bag', ui.bagSel, on); toast(on ? 'Locked.' : 'Unlocked.'); ui.sheetFn(); } }, it.lock ? 'Unlock' : 'Lock'));
        if (vendorHere && G.sellable(it)) acts.append(h('button', { class: 'btn alt', onclick: () => sellAsk(ui.bagSel, () => { ui.bagSel = null; ui.sheetFn(); }) }, 'Sell'));
        if (G.sellable(it) && !vendorHere) acts.append(h('div', { style: { color: 'var(--muted)', fontSize: '13px', alignSelf: 'center' } }, 'Sell it at a vendor.'));
        if (G.canDiscard(it)) acts.append(h('button', { class: 'btn alt', style: { color: '#ff6a5a' }, onclick: () => throwAway(ui.bagSel) }, 'Throw away'));
        const cur = P.equip[it.slot];
        // the buttons stay pinned to the bottom of the sheet, so selling never needs a scroll (v9.4)
        const price = !it.noSell && it.slot !== 'quest' ? h('small', { html: ' · sells for ' + moneyHtml((it.sell || 1) * sel.n) }) : null;
        // v10.1.1: the description is pinned too, above the buttons, in its own capped scroll so the grid stays in view
        // #537: the panel is short (name, one fact line, the buttons) so the grid stays in view; Inspect opens the full
        // tooltip, or the item beside what you wear in that slot
        const inspect = () => showDialog([canCompare(it) ? compareCard(it, 'In bags', inspect) : itemTip(it), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Close')], true);
        b.append(h('div', { class: 'bag-acts' }, h('div', { class: 'bag-acts-t bag-brief' }, h('div', null, h('b', { class: 'q' + (it.q || 0) }, it.name + (sel.n > 1 ? ' x' + sel.n : ''), finName(it)), price), h('button', { class: 'btn alt bag-insp', onclick: inspect }, 'Inspect')), itemBrief(it), acts));
      } else b.append(h('p', { style: { color: 'var(--muted)', margin: 0 } }, `Tap an item to inspect it. A green arrow means an upgrade for your role: ${ROLE_NAME[G.role()] || G.role()} (Hero → Role).`));
      const vendorNow = D.PLACES[P.place].vendor || D.PLACES[P.place].gearVendor;
      const junk = P.bags.filter((x) => x.item.q === 0 && G.sellable(x.item)).length; // a locked grey stays (#557)
      if (vendorNow && junk) b.append(h('button', { class: 'btn alt wide', onclick: () => { G.sellJunk(); ui.bagSel = null; ui.sheetFn(); } }, `Sell all grey items (${junk})`));
      if (vendorNow && P.bags.some(sellable)) b.append(h('button', { class: 'btn alt wide', style: { marginTop: '6px' }, onclick: () => { ui.bagSel = null; ui.sellPick = new Set(); ui.sheetFn(); } }, 'Sell several'));
    });
  }

  // ---------- hero
  // the wardrobe (v10.3): one row per place; a place opens a grid of every look the class could show (a collection log:
  // uncollected ones greyed), where a tap tries it on the preview and "Show this" keeps it
  const WPLACE = { weapon: 'Weapon', ranged: 'Ranged', chest: 'Chest', legs: 'Legs', back: 'Back' };
  const heroPreview = (c) => h('div', { style: { display: 'flex', justifyContent: 'center', margin: '0 0 6px' } }, h('img', { src: art('hero', looks(c)), alt: '', draggable: 'false', style: { width: '112px', height: '112px' } }));
  function openWardrobe() {
    G.seedWardrobe();
    openSheet('wardrobe', 'Wardrobe', 'Looks are shared by all your characters. Stats never change.', (b) => {
      const P = G.S.player, W = P.wardrobe || {};
      b.append(heroPreview(P));
      const list = h('div', { class: 'list' });
      for (const pl of G.WARDROBE_PLACES) {
        const all = G.wardrobeAll(pl), got = all.filter((o) => o.have).length, cur = W[pl], o = cur && cur !== 'hidden' ? all.find((x) => x.key === cur) : null, worn = P.equip[pl];
        list.append(h('button', { class: 'row', onclick: () => { ui.wTry = W[pl] || null; openWardrobePlace(pl); } },
          h('div', { class: 'ic' }, o ? img(art('icon', o.icon)) : worn && !cur ? img(art('icon', worn.icon)) : ''),
          h('div', { class: 't' }, h('b', { class: o ? 'q' + o.q : '' }, o ? o.name : cur === 'hidden' ? 'Hidden' : 'Your gear'), h('small', null, WPLACE[pl])),
          h('div', { class: 'r' }, all.length ? `${got}/${all.length}` : '')));
      }
      b.append(list, h('p', { class: 'ai-note', style: { marginTop: '8px' } }, 'Every item with its own look joins the wardrobe when you loot, buy or wear it.'));
    });
  }
  function openWardrobePlace(pl) {
    // the cells in order: your own gear, Hidden where a place can be, the looks you have, then the ones you don't
    const keys = (all) => [null].concat(pl === 'back' || pl === 'ranged' ? ['hidden'] : [], all.filter((o) => o.have).map((o) => o.key), all.filter((o) => !o.have).map((o) => o.key)), PER = 20;
    ui.pages = Object.assign({}, ui.pages, { ['wd_' + pl]: Math.max(0, Math.floor(keys(G.wardrobeAll(pl)).indexOf(ui.wTry || null) / PER)) }); // opens on the page of the look you show
    openSheet('wardrobe_' + pl, WPLACE[pl], 'Tap a look to try it on', (b) => {
      const P = G.S.player, all = G.wardrobeAll(pl), t = ui.wTry, tried = t && t !== 'hidden' ? all.find((x) => x.key === t) : null;
      const W = Object.assign({}, P.wardrobe); if (t) W[pl] = t; else delete W[pl];
      const same = (P.wardrobe || {})[pl] === (t || undefined) || (!t && !(P.wardrobe || {})[pl]);
      // you wearing it, what it is and the button, together over the grid: a tap below changes what is right here
      b.append(h('div', { class: 'wd-try' }, h('img', { src: art('hero', looks(Object.assign({}, P, { wardrobe: W }))), alt: '', draggable: 'false' }), h('div', null,
        h('b', { class: tried ? (tried.have ? 'q' + tried.q : 'muted') : '' }, tried ? tried.name : t === 'hidden' ? 'Hidden' : 'Your gear'),
        h('small', null, tried ? (tried.have ? (tried.source || 'In your collection') : `Not collected. ${tried.source ? (/^[^:]+, /.test(tried.source) ? 'Drops from ' : '') + tried.source + '.' : tried.hidden ? 'Above your level.' : 'Found in the world.'}`) : t === 'hidden' ? 'Nothing shows here.' : 'What you wear, as it is.'),
        h('button', { class: 'btn', disabled: same || (tried && !tried.have), onclick: () => { G.setWardrobe(pl, t || null); toast(t === 'hidden' ? `${WPLACE[pl]} hidden.` : tried ? `Showing ${tried.name}.` : 'Showing your gear.', true); ui.sheetFn(); } }, same ? 'Showing' : tried && !tried.have ? 'Not collected' : 'Show this'))));
      const pg = pageOf('wd_' + pl, keys(all), PER);
      const shown = (G.gearLooks(Object.assign({}, P, { dyes: {} })) || {})[pl], dyed = G.renown() && G.dyeable(shown); // gearLooks is null when nothing is worn
      const cell = (key) => { const o = all.find((x) => x.key === key); return h('button', { class: 'slot ' + (o ? (o.have ? 'qb' + o.q : 'locked') : '') + ((t || null) === key ? ' sel' : ''), title: o && o.name, 'aria-label': o ? o.name + (o.have ? '' : ', not collected') : null, onclick: () => { ui.wTry = key; ui.sheetFn(); } }, o ? img(art('icon', o.icon)) : h('span', { class: 'lbl' }, key ? 'Hidden' : 'Your gear')); };
      put(b, h('div', { class: 'sec-h' }, 'Looks', h('small', { class: 'tnum' }, `Collected: ${all.filter((o) => o.have).length}/${all.length}`)), h('div', { class: 'bags looks' + (dyed ? ' tight' : '') }, ...pg.items.map(cell)), pg.bar);
      // Renown dyes (#504): a dye tints the look shown here, if it is one drawn from a palette (raid and festival sets)
      const dn = (P.dyes || {})[pl] || 0;
      if (dyed) {
        const dr = h('div', { class: 'chips' }, h('button', { class: 'chip' + (!dn ? ' gold' : ''), onclick: () => { G.setDye(pl, 0); ui.sheetFn(); } }, 'No dye'));
        const dyes = pageOf('dyes', Array.from({ length: G.renown() }, (_, i) => G.renown() - i), 4); // a dye a Renown rank, without end: four at a time
        for (const n of dyes.items) { const d = D.dye(n); dr.append(h('button', { class: 'chip' + (dn === n ? ' gold' : ''), onclick: () => { G.setDye(pl, n); ui.sheetFn(); } }, h('span', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', marginRight: '4px', background: `hsl(${d.hue},${Math.round(55 * d.sat)}%,${Math.round(45 + d.lit * 100)}%)` } }), d.name)); }
        put(b, h('div', { class: 'sec-h' }, 'Dye', h('small', null, `Dyes: ${G.renown()} · from Renown`)), dr, dyes.bar);
      } else if (G.renown()) b.append(h('p', { class: 'ai-note' }, 'Dyes from Renown work on raid and festival set looks.'));
    });
  }
  // Journey overview (v10.5): facts only, never advice (docs/design-mindset.md). "Open to you" lists what exists for you
  // right now; "Progress" shows how far you are, in bounded numbers. Each row opens the screen it is about.
  function journeyRows() {
    const S = G.S, P = S.player, region = (D.PLACES[P.place] || {}).region, cap = D.LEVEL_CAP;
    const rows = [], add = (ic, title, sub, fn) => rows.push(h(fn ? 'button' : 'div', { class: 'row', onclick: fn || null }, h('div', { class: 'ic' }, img(art('icon', ic))), h('div', { class: 't' }, h('b', null, title), sub ? h('small', { style: { whiteSpace: 'normal' } }, sub) : null)));
    // quests: here, in your log, ready to hand in
    const here = Object.keys(D.QUESTS).filter((q) => { const Q = D.QUESTS[q]; if (G.questState(q) !== 'available' || P.level - Q.lvl > 5) return false; const pl = Object.values(D.PLACES).find((x) => (x.npcs || []).includes(Q.giver)); return pl && pl.region === region; }).length;
    const log = Object.keys(P.quests).length, ready = Object.keys(P.quests).filter((q) => G.questState(q) === 'complete').length;
    add('journal', `${log} quest${log === 1 ? '' : 's'} in your log${ready ? `, ${ready} ready to hand in` : ''}`, `${here} more to pick up in ${D.REGIONS[region] ? D.REGIONS[region].name : 'this zone'} at your level`, () => { closeSheet(); openQuests(); });
    const tp = G.talentPoints(); if (tp.free) add('journal', `${tp.free} talent point${tp.free === 1 ? '' : 's'} to spend`, 'Hero → Abilities → Talents', () => openHero('abil'));
    const acts = Object.keys(D.ACTIVITIES).filter((k) => { const A = D.ACTIVITIES[k]; return !A.needQuest && P.level >= A.minLvl && P.level <= A.maxLvl && G.activityBlock(k) !== 'hidden'; });
    const dg = acts.filter((k) => D.ACTIVITIES[k].dungeon && (D.ACTIVITIES[k].size || 5) <= 5), rd = acts.filter((k) => (D.ACTIVITIES[k].size || 5) > 5), wa = acts.filter((k) => !D.ACTIVITIES[k].dungeon);
    if (dg.length || rd.length || wa.length) add('hearthstone', [dg.length ? `${dg.length} dungeon${dg.length > 1 ? 's' : ''}` : '', rd.length ? `${rd.length} raid${rd.length > 1 ? 's' : ''}` : '', wa.length ? `${wa.length} Wanted` : ''].filter(Boolean).join(', ') + ' at your level', dg.concat(rd, wa).slice(0, 3).map((k) => D.ACTIVITIES[k].name).join(', ') + (dg.length + rd.length + wa.length > 3 ? ', ...' : ''), () => { closeSheet(); openSocial('group'); });
    if (G.rouletteOptions().length) add('hearthstone', G.rouletteReady() ? 'Dungeon Roulette: Ready' : 'Dungeon Roulette: Done', G.rouletteReady() ? null : `again ${clockAt('day')}`, () => { closeSheet(); openSocial('group'); });
    const bh = G.bountiesHeld(); if (bh) add('journal', `${bh} bount${bh === 1 ? 'y' : 'ies'} in progress`, null, null);
    if (G.eventLive('lanternwake')) { const st = G.lw(), Ev = D.EVENTS.lanternwake; add('event_lanternwake', 'Lanternwake', `${lwEndsText()} · Wake Candles: ${st ? st.today : 0}/${Ev.cap}`, () => openLanternwake()); }
    if (G.lnOn()) { const st = G.ln(); add('event_longnight', 'Longnight', `${lwEndsText('longnight')} · ${st && st.done ? 'daily done' : G.LN_DAILY[G.lnToday()]}${st && st.ready ? ` · ${st.ready} door${st.ready > 1 ? 's' : ''} to open` : ''}`, () => openLongnight()); }
    { const wb = P.level >= cap && G.worldBoss(); if (wb) add('hearthstone', `World boss: ${D.MOBS[D.ACTIVITIES[wb].boss].name}`, `${D.PLACES[D.ACTIVITIES[wb].where].name}, ${D.PLACES[D.ACTIVITIES[wb].where].zone} · ${G.worldBossLooted(wb) ? `looted · a new one ${clockAt('week')}` : `loot open until ${untilAt('week')}`}`, () => { ui.gfTab = 'raid'; closeSheet(); openSocial('group'); }); }
    if (P.level >= G.BRAWL.minLvl) { const w = G.brawlWindow(), fought = (P.brawl || {}).last === w.id;
      add('sword', w.open && !fought ? `The Bloodsand Brawl: open until ${brawlClock(w.closesAt)}` : `The Bloodsand Brawl: opens at ${brawlClock(w.open ? new Date(w.opensAt.getTime() + G.BRAWL.every * 3600000) : w.opensAt)}`,
        `${D.PLACES[G.BRAWL.place].name}, ${D.PLACES[G.BRAWL.place].zone} · ${G.brawlChestOpen() ? 'chest open today' : 'chest taken today'}`, () => { closeSheet(); if (P.place !== G.BRAWL.place) routeDialog(G.BRAWL.place); }); }
    { const fd = G.featuredDungeonFor(P.level); if (fd) add('hearthstone', `Featured dungeon: ${D.ACTIVITIES[fd].name}`, G.featuredDungeonClaimed() ? 'Bonus taken this week' : `×${G.FD_MULT} speed and no-wipe rewards · first clear: a bonus`, () => openBriefing(fd, false)); } // #541
    { const fr = P.level >= cap && G.featuredRaid(); if (fr) add('hearthstone', `Featured raid: ${D.ACTIVITIES[fr].name}`, G.featuredClaimed() ? `Bonus taken · a new raid ${clockAt('week')}` : `First clear: +${G.FEATURED_MARKS} Mentor Marks · until ${untilAt('week')}`, () => { ui.gfTab = 'raid'; closeSheet(); openSocial('group'); }); }
    if (P.level >= cap && window.TRIALS && TRIALS.open(TRIALS.season(new Date()))) { add('journal', `${TRIALS.name(TRIALS.season(new Date()))} Trials: rating ${G.trialRating()}`, `Realm rank: #${G.trialBoard().rank}/${G.trialBoard().of}`, () => { ui.gfTab = 'trials'; closeSheet(); openSocial('group'); }); }
    // the next thing that opens with a level
    const nexts = [[D.TALENT_START, 'Talents'], [D.RIDING.lvl, 'Riding'], [cap, 'Trials, raids and gear upgrades']].filter(([l]) => P.level < l).sort((x, y) => x[0] - y[0]);
    if (nexts.length) add('journal', `Next at level ${nexts[0][0]}: ${nexts[0][1]}`, null, null);
    return rows;
  }
  const openNow = () => openSheet('opennow', 'Open to you now', 'Tap one to go there', (b) => b.append(h('div', { class: 'list' }, ...journeyRows())));
  function journeyOverview(b) {
    const P = G.S.player, cap = D.LEVEL_CAP, rows = journeyRows();
    b.append(h('button', { class: 'row nav', onclick: openNow }, h('div', { class: 'ic' }, img(art('icon', 'journal'))), h('div', { class: 't' }, h('b', null, 'Open to you now'), h('small', null, 'Quests, dungeons, raids and events')), h('div', { class: 'r' }, h('b', { class: 'tnum' }, rows.length), h('span', { class: 'nav-arr' }, '›'))));
    // progress: bounded numbers only, and only what no row below already shows (level is in the sheet's title)
    const prog = [], pr = (label, a, n) => prog.push([label, n != null ? `${a}/${n}` : a]);
    const cx = P.codex || {}, dAll = Object.keys(D.ACTIVITIES).filter((k) => D.ACTIVITIES[k].dungeon && (D.ACTIVITIES[k].size || 5) <= 5 && G.activityBlock(k) !== 'hidden'), rAll = Object.keys(D.ACTIVITIES).filter((k) => (D.ACTIVITIES[k].size || 5) > 5 && G.activityBlock(k) !== 'hidden');
    pr('Dungeons', dAll.filter((k) => cx[k] && cx[k].clears).length, dAll.length);
    if (rAll.length) pr('Raids', rAll.filter((k) => cx[k] && cx[k].clears).length, rAll.length);
    if (P.level >= cap) {
      if (P.trials) pr('Best Trial', P.trials.bestEver || 'None');
    }
    const facts = factLine(...prog); // cleared dungeons and raids, the best Trial beaten in time
    if (P.level >= cap || G.account().marks) facts.append(h('button', { class: 'jr-marks', onclick: marksHelp }, h('small', null, 'Marks ⓘ'), h('b', { class: 'tnum' }, String(G.account().marks)))); // #598: tap for what they are
    b.append(facts);
    // the story and collections: one row each, with its count; each opens its own screen, so this list stays short
    // however many Legends, titles, looks or scenes later updates add
    // v10.21: a tile each, three a row: its icon, name and count; what it is waits on its own screen
    const fac = G.myFaction() === 'horde' ? 'horde' : 'alliance', live = (G.liveEvents && G.liveEvents()[0]) || 'longnight';
    const ICON = { 'Lore Journal': 'journal', Theater: 'starfall', Legends: 'legend_bromli', 'This week': 'honor_banner_' + fac, Events: 'event_' + live, Companions: 'claw', Titles: 'seal_command', "Season's Finest": 'judgement', Trophies: 'trialsworn_hourglass', Effects: 'spellbreak', Looks: 'mirror_image', 'War Mode': 'honor_tabard_' + fac };
    const nav = (title, sub, right, fn, dot) => h('button', { class: 'jr-tile', onclick: fn, 'aria-label': `${title}${right ? ', ' + right : ''}${sub ? '. ' + sub : ''}` },
      h('span', { class: 'jr-ic' }, img(art('icon', ICON[title] || 'journal')), dot ? h('span', { class: 'tab-dot' }) : null),
      h('b', null, title), h('span', { class: 'jr-n tnum' }, right || 'Open'));
    const nNew = loreUnread(), list = h('div', { class: 'jr-tiles' });
    list.append(nav('Lore Journal', 'What you have learned about Caldreth', nNew ? `${nNew} new` : '', () => openLore(), nNew > 0));
    if (window.CS) { const un = CS.unlocked(), chs = myChapters(); list.append(nav('Theater', 'Replay the story chapters you have reached', `${chs.filter((c) => chapterOpen(c, un)).length}/${chs.length}`, () => openTheater())); }
    const LK = Object.keys(D.LEGENDS || {});
    if (LK.length) { const done = LK.filter((k) => G.legendUnlocked(k)).length, going = LK.filter((k) => !G.legendUnlocked(k) && legendStarted(k)).length; list.append(nav('Legends', going ? `${going} stor${going === 1 ? 'y' : 'ies'} in progress` : 'Characters with their own story, who then join your groups', `${done}/${LK.length}`, () => openLegends())); }
    const tOwn = D.TITLES.filter(G.titleUnlocked).length, tNow = P.title && D.TITLES.find((t) => t.id === P.title);
    { const wk = G.weekBanners(), seen = weekSeen(); list.append(nav('This week', wk.map((x) => x.title).join(', '), `${wk.length} on`, () => openThisWeek(), wk.some((x) => !seen.has(x.id)))); } // #541
    if (D.EVENTS) { const on = G.liveEvents(); list.append(nav('Events', on.length ? `${on.map((k) => D.EVENTS[k].name).join(', ')} is on: ${lwEndsText(on[0]).toLowerCase()}` : (() => { const k = Object.keys(D.EVENTS).sort((a, b) => G.eventNext(a) - G.eventNext(b))[0]; return `${D.EVENTS[k].name} returns ${dayName(G.eventNext(k))}`; })(), on.length ? 'On now' : '', () => openEvents(), on.length > 0)); }
    if (D.COMPANIONS) list.append(nav('Companions', G.S.player.companion ? 'With you: ' + D.COMPANIONS[G.S.player.companion].name : 'Small friends that follow you', `${G.companions().length}/${Object.keys(D.COMPANIONS).length}`, () => openCompanions()));
    list.append(nav('Titles', tNow ? 'Wearing: ' + G.titleName(tNow, P.name) : 'No title worn', `${tOwn}/${titlesForMe().length}`, () => openTitles()));
    if (finLive()) { const S = G.finestSeason(), role = finRole(null), F = G.finest(P.cls, role); list.append(nav("Season's Finest", `${S.name} · ${ROLE_NAME[role] || role}`, `Best ${F.found.best}/${F.total.best}`, () => openFinest())); } // #593
    list.append(nav('Trophies', 'Level-60 rares and world bosses, shared by all your characters', `${G.trophyCount()}/${G.trophyList().length}`, () => openTrophies()));
    { const own = effectsOwned(); list.append(nav('Effects', 'Every item effect: which you own, and where the rest drop', `${Object.keys(D.EFFECTS).filter((k) => own.has(k)).length}/${Object.keys(D.EFFECTS).length}`, () => openEffects())); }
    if (G.WARDROBE_PLACES) { let got = 0, all = 0; for (const pl of G.WARDROBE_PLACES) { const w = G.wardrobeAll(pl); all += w.length; got += w.filter((o) => o.have).length; } list.append(nav('Looks', 'The wardrobe, shared by all your characters', `${got}/${all}`, () => openWardrobe())); }
    list.append(nav('War Mode', P.level < 6 ? 'Enemy players show up from level 6' : `Honor ${G.pvpStats().honor.toLocaleString('en-US')}`, G.S.flags.warMode ? 'On' : 'Off', () => openWarMode()));
    b.append(list);
  }
  const legendStarted = (key) => { const P = G.S.player; return Object.keys(P.done).concat(Object.keys(P.quests)).some((q) => D.QUESTS[q] && D.QUESTS[q].legend === key); };
  // Legends (v10): a line each, so any number fits; a tap opens one with its story, credit, keepsake and cameos
  function openLegends() {
    ui.legendKey = null; ui.legendStory = false;
    const ORANGE = { style: { color: '#ff8000' } };
    openSheet('legends', 'Legends', 'Characters with their own story, who then join your groups', (b) => {
      const P = G.S.player, key = ui.legendKey, L = key && D.LEGENDS[key];
      const show = (k, story) => () => { ui.legendKey = k; ui.legendStory = !!story; ui.sheetFn(); ui.sheetBody.scrollTop = 0; };
      const state = (k) => G.legendUnlocked(k) ? 'Story done' : legendStarted(k) ? 'In progress' : 'Not met yet';
      if (!L) {
        const pg = pageOf('legends', Object.keys(D.LEGENDS || {}), 7);
        put(b, h('div', { class: 'list' }, ...pg.items.map((k) => h('button', { class: 'row', onclick: show(k) }, h('div', { class: 'ic' }, img(art('icon', 'legend_' + k))),
          h('div', { class: 't' }, h('b', ORANGE, D.LEGENDS[k].name), h('small', null, D.LEGENDS[k].title)), h('div', { class: 'r' }, state(k) + ' ›')))), pg.bar);
        return;
      }
      const on = G.legendUnlocked(key), who = L.pronoun || 'their';
      if (ui.legendStory) {
        b.append(h('div', { class: 'sec-h' }, h('button', { class: 'chip', onclick: show(key) }, `‹ ${L.short || L.name}`), 'Story'), ...L.story.map((t) => h('p', { style: { margin: '6px 0' } }, t)));
        return;
      }
      b.append(h('div', { class: 'sec-h' }, h('button', { class: 'chip', onclick: show(null) }, '‹ Legends'), h('small', null, state(key))),
        h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', 'legend_' + key))), h('div', { class: 't' }, h('b', ORANGE, L.name), h('small', null, L.title))));
      if (on || legendStarted(key)) b.append(h('button', { class: 'btn alt wide', onclick: show(key, true) }, `Read ${who} story`));
      else b.append(h('p', null, L.teaser || 'A wood elf knight, said to have died five years ago, has been seen among the ashes of Silverleaf Lodge in the Kinloch Highlands (level 37+).'));
      if (on) {
        const mem = G.legendMemory(key), ks = L.keepsake, wearing = ks && (P.wardrobe || {}).back === ks.look;
        b.append(h('p', { class: 'ai-note' }, `Now and then ${L.short} turns up in one of your group runs, with ${who} own abilities: ${L.abilities.map((a) => D.ABILITIES[a].name).join(' and ')}.`
          + (mem.n ? ` Fought beside you ${mem.n} time${mem.n > 1 ? 's' : ''} · last in ${mem.where}.` : '')));
        if (ks) b.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', ks.icon))), h('div', { class: 't' }, h('b', ORANGE, ks.name), h('small', { style: { whiteSpace: 'normal' } }, ks.desc)), h('div')));
        b.append(h('div', { class: 'btn-row' },
          ks ? h('button', { class: 'btn' + (wearing ? '' : ' alt'), onclick: () => { G.setKeepsake(wearing ? null : key); ui.sheetFn(); } }, wearing ? `Wearing the ${ks.name}` : `Wear the ${ks.name}`) : null,
          h('button', { class: 'btn alt', onclick: () => { G.setLegendOn(key, !G.legendOn(key)); ui.sheetFn(); } }, `Cameos: ${G.legendOn(key) ? 'On' : 'Off'}`)));
      }
      b.append(h('p', { class: 'ai-note' }, L.credit));
    });
  }
  // every title, earned ones first; the ones still to earn are greyed with how to earn them
  // ============================================================ festivals (v10.13): Lanternwake
  // One place for everything (Hero → Journey → Events → Lanternwake), a floating lantern that opens a tracker from any
  // screen while it is on, the Wakekeeper's stall, Light the Way out in the world. Facts only, never advice.
  const LW_KEY = 'azsolo.evLantern'; // this device: { off, side: 'l'|'r', y: 0..1 } for the event lantern
  const lwPrefs = () => { try { return JSON.parse(localStorage.getItem(LW_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const lwSavePrefs = (p) => { try { localStorage.setItem(LW_KEY, JSON.stringify(p)); } catch (e) { } };
  const nCandles = (n) => `${n} Wake Candle${n === 1 ? '' : 's'}`;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayName = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const evDates = (k) => { const Ev = D.EVENTS[k]; return `${Ev.from[1]} ${MONTHS[Ev.from[0] - 1]} – ${Ev.to[1]} ${MONTHS[Ev.to[0] - 1]}`; };
  const lwDates = () => evDates('lanternwake');
  // "Ends in 6d" / "Ends tonight"; a test build keeping it on says so
  function lwEndsText(k) {
    const end = G.eventEnds(k || 'lanternwake'); if (!end) return 'On (test build)';
    const days = Math.ceil((end.getTime() - Date.now()) / 86400000);
    return days <= 1 ? 'Ends tonight' : `Ends in ${days}d`;
  }
  const lwStatus = (k) => G.eventLive(k) ? lwEndsText(k) : `Returns ${dayName(G.eventNext(k))}`;
  // the Wickless Knight's mechanics at your level, as the group finder's briefing gives them
  function lwKnightRows(hard) {
    const A = D.ACTIVITIES[D.EVENTS.lanternwake.act], L = Math.max(A.minLvl, Math.min(G.S.player.level, A.maxLvl));
    const u = E.mobUnit(A.boss, L, hard ? A.hard.bossMult : A.bossMult); u.hardX = (hard ? A.hardExtra : A.extra)[A.boss];
    return E.specialRows(u);
  }
  // what to do now about the run: queue (Normal, Hard), or why not
  function lwQueueButtons(after) {
    const S = G.S, act = D.EVENTS.lanternwake.act, A = D.ACTIVITIES[act], why = G.activityBlock(act), out = [];
    if (S.run && S.run.act === act) return [h('p', { class: 'ai-note' }, `In ${A.name}`)];
    if (S.queue && S.queue.act === act) return [h('button', { class: 'btn alt wide', onclick: () => { G.leaveQueue(); after(); } }, `Leave queue${S.queue.hard ? ' (Hard)' : ''}`)];
    if (why) return [h('button', { class: 'btn wide', disabled: true }, why === 'hidden' ? 'Not on now' : why)];
    if (S.run || S.group || S.queue) return [h('button', { class: 'btn wide', disabled: true }, 'Leave your group first')];
    out.push(h('button', { class: 'btn wide', onclick: () => { G.queueFor(act); after(); } }, `Queue for ${B.midName(A.name)}`));
    out.push(G.lwHardOpen() ? h('button', { class: 'btn alt wide', onclick: () => { G.queueFor(act, { hard: true }); after(); } }, 'Queue on Hard') : h('button', { class: 'btn alt wide', disabled: true }, 'Hard: clear Normal first'));
    return out;
  }
  // the facts rows: label on the left, value on the right
  // help: a short note behind a tap (the row shows a small "i"), so the row stays label: value
  const factRow = (label, value, good, help) => h(help ? 'button' : 'div', { class: 'ev-fact' + (help ? ' has-help' : ''), onclick: help ? () => showDialog([h('h3', null, label), h('p', null, help), h('button', { class: 'btn wide', onclick: () => closeDialog() }, 'OK')], true) : null },
    h('span', null, label, help ? h('i', { class: 'hint', 'aria-hidden': 'true' }, 'i') : null), h('b', { class: good ? 'ok' : '' }, value));
  function lwTodayFacts() {
    const Ev = D.EVENTS.lanternwake, st = G.lw(), a = G.lwRec(), daily = G.lwDaily();
    if (!st) return [];
    return [
      factRow('Candles today', `${st.today}/${Ev.cap}`, st.today >= Ev.cap),
      factRow('Candles held', String(st.candles), false, 'Wake Candles vanish when Lanternwake ends.'),
      factRow('Light the Way', st.lit.length >= Ev.light ? 'Done' : `${st.lit.length}/${Ev.light}`, st.lit.length >= Ev.light, `Light a lantern at ${Ev.light} places out in the world. ${Ev.earn.light} Wake Candles, once a day.`),
      factRow('Daily loot', daily.normal ? 'Ready' : 'Taken', !daily.normal),
      factRow('Hard loot', !G.lwHardOpen() ? 'Locked' : daily.hard ? 'Ready' : 'Taken', G.lwHardOpen() && !daily.hard, !G.lwHardOpen() ? 'Clear The Snuffed Road once on Normal.' : null),
      factRow('Wickless Steed', a.steed ? 'Owned' : `${a.steedKills}/${Ev.steedAt}`, a.steed, a.steed ? null : `${Math.round(Ev.steedChance * 100)}% each daily kill. Kill ${Ev.steedAt} always drops it.`),
      factRow('Hard looks', `${Ev.set.length - G.lwHardLeft().length}/${Ev.set.length}`, !G.lwHardLeft().length),
    ];
  }
  // the keeper's wares: one row each with its price and whether you have it. buy: rows have a Buy button (at the keeper)
  function lwShopList(buy) {
    const Ev = D.EVENTS.lanternwake, st = G.lw();
    return h('div', { class: 'qm-grid pf-grid' }, ...Ev.shop.map((s) => {
      const it = D.ITEMS[s.id], own = s.kind !== 'use' && G.lwOwned(s.id), name = G.lwShopName(s), short = !!st && !own && st.candles < s.cost;
      const icon = s.kind === 'companion' ? 'companion_' + s.id : s.kind === 'title' ? 'journal' : it.icon;
      const sub = s.kind === 'look' ? `${it.slot === 'back' ? 'Back' : it.slot === 'chest' ? 'Chest' : 'Legs'} · cosmetic` : s.kind === 'companion' ? 'Companion · cosmetic' : s.kind === 'title' ? 'Title' : it.desc;
      const card = () => showDialog([h('div', { class: 'ab-head' }, img(art('icon', icon)), h('div', null, h('h3', null, name), h('small', null, sub))), h('div', { class: 'ai-box' }, aiFact('Price', nCandles(s.cost)), st ? aiFact('You have', nCandles(st.candles)) : null, own ? aiFact('Status', 'Owned') : null),
        h('div', { class: 'btn-row' }, buy && st && !own ? h('button', { class: 'btn' + (short ? ' why' : ''), disabled: short, onclick: () => { closeDialog(); G.lwBuy(s.id); ui.sheetFn && ui.sheetFn(); } }, short ? `Need ${s.cost - st.candles} more` : 'Buy') : null, h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true);
      return goodCell({ name, icon, q: s.kind === 'use' ? 1 : 4 }, { label: `${name}, ${own ? 'owned' : s.cost + ' candles'}`, onTap: card, under: h('span', { class: 'qm-price tnum' + (short ? ' short' : '') }, own ? '✓' : `${s.cost} candles`) });
    }));
  }
  // the Wakekeeper's stall (in the NPC sheet)
  // the pre-patch's trade-in (#523): torn debt notes for the title or Mentor Marks
  function noteClerkBlock(b) {
    const P = G.S.player, have = P.debtNotes || 0, list = h('div', { class: 'list' });
    for (const t of D.PREPATCH.trade) {
      const own = t.kind === 'title' && !!G.account().debtBreaker, low = t.minLevel && P.level < t.minLevel, short = have < t.cost;
      const right = own ? h('span', { class: 'ok' }, 'Owned') : low ? h('span', { class: 'muted' }, `Level ${t.minLevel}`) : h('button', { class: 'chip gold', disabled: short, onclick: (e) => { e.stopPropagation(); if (G.noteTrade(t.id)) toast(t.kind === 'title' ? 'Title earned: the Debt-Breaker' : `+${t.marks} Mentor Marks`); ui.sheetFn && ui.sheetFn(); } }, short ? `Need ${t.cost}` : `Trade · ${t.cost}`);
      list.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', t.kind === 'title' ? 'journal' : 'coin'))),
        h('div', { class: 't' }, h('b', null, t.kind === 'title' ? 'the Debt-Breaker' : `${t.marks} Mentor Marks`), h('small', null, t.kind === 'title' ? 'Title · account-wide' : t.minLevel ? `Level ${t.minLevel} · shared by all your characters` : 'Shared by all your characters')), h('div', { class: 'r' }, right)));
    }
    b.append(h('div', { class: 'sec-h' }, 'Trade', h('small', null, `Torn debt notes: ${G.debtNotesText()}`)), list,
      h('p', { class: 'ai-note' }, 'Every levelling zone has debt collectors at the zone\'s own level. Grey ones carry no notes. The trade lasts until Chapter 1 of The Ruinfall Saga.'));
  }
  function lwKeeperBlock(b) {
    const st = G.lw();
    if (!st) { b.append(h('p', { class: 'ai-note' }, `Lanternwake is over. ${lwStatus('lanternwake')}.`)); return; }
    b.append(h('div', { class: 'sec-h' }, 'Wares', h('small', null, nCandles(st.candles))), lwShopList(true),
      h('p', { class: 'ai-note' }, 'Looks, Flicker and the title are account-wide.'),
      h('button', { class: 'btn alt wide', onclick: () => openLanternwake() }, 'Event page'));
  }
  // Hero → Journey → Events: a row per festival, so the list grows by rows as more come
  function openEvents() {
    openSheet('events', 'Events', 'Yearly festivals', (b) => {
      const list = h('div', { class: 'list' });
      for (const k in D.EVENTS || {}) list.append(h('button', { class: 'row nav', onclick: () => (k === 'longnight' ? openLongnight() : openLanternwake()) }, h('div', { class: 'ic' }, img(art('icon', 'event_' + k))),
        h('div', { class: 't' }, h('b', null, D.EVENTS[k].name), h('small', null, `${evDates(k)} · ${lwStatus(k)}`)), h('div', { class: 'r' }, h('span', { class: 'nav-arr' }, '›'))));
      b.append(list);
    });
  }
  function openLanternwake() {
    openSheet('lanternwake', 'Lanternwake', lwStatus('lanternwake'), (b, title) => {
      const Ev = D.EVENTS.lanternwake, live = G.eventLive('lanternwake'), facts = live ? lwTodayFacts() : [], E1 = Ev.earn;
      title.querySelector('small').textContent = `${lwDates()} · ${lwStatus('lanternwake')}`;
      evPage(b, 'lanternwake', [live ? h('div', { class: 'ev-facts ev-top' }, facts[0], facts[2]) : h('div', { class: 'ev-story' }, ...Ev.story.map((t) => h('p', null, t)))], [
        ['today', 'Today', () => [live ? h('div', { class: 'ev-facts' }, ...facts.filter((x, i) => i !== 0 && i !== 2)) : null,
          h('div', { class: 'sec-h' }, 'Wake Candles', h('small', null, `max ${Ev.cap} a day`)), h('div', { class: 'ev-facts' },
            factRow('Kill', `${E1.kill} · elite ${E1.elite}`, false, 'Grey creatures (5+ levels below you) give none.'), factRow('Quest', String(E1.quest)), factRow('Dungeon boss', String(E1.boss)),
            factRow('Light the Way', String(E1.light), false, `Light a lantern at ${Ev.light} places out in the world. Once a day.`),
            factRow('Wickless Knight', String(E1.daily), false, 'Your first kill each day, on Normal and on Hard.')),
          live ? h('div', { class: 'ev-story' }, ...Ev.story.map((t) => h('p', null, t))) : null]],
        ['rewards', 'Wares', () => { return [h('div', { class: 'sec-h' }, 'Wares', h('small', null, live ? 'from Wakekeeper Ondine in towns' : 'back next Lanternwake')), lwShopList(false)]; }],
        ['collect', 'Collect', () => { const a = G.lwRec(), season = String(new Date().getFullYear());
          return [h('div', { class: 'sec-h' }, 'Collect', h('small', null, 'account-wide')), h('div', { class: 'list' },
              rewardRow('mount_wickless_steed', 'Wickless Steed', 'Mount · Wickless Knight, daily loot', a.steed || `${a.steedKills}/${Ev.steedAt}`, true),
              rewardRow('lw_robe', 'Hard set', 'Cosmetic · Wickless Knight on Hard', `${Ev.set.length - G.lwHardLeft().length}/${Ev.set.length}`, true),
              rewardRow('event_lanternwake', `Keepsake: Lanternwake ${season}`, 'Your first Wickless Knight kill this year', a.keepsakes.includes(season) || 'Not yet')),
            a.keepsakes.length ? h('p', { class: 'ai-note' }, `Keepsakes: ${a.keepsakes.map((y) => 'Lanternwake ' + y).join(', ')}`) : null]; }],
        ['run', 'Run', () => [evRunCard(Ev.act, 'Lantern-Wisps, then the Wickless Knight. No gear drops.', lwKnightRows(false), lwKnightRows(true).filter((r) => r.hard), live ? lwQueueButtons(() => ui.sheetFn()) : [])]],
      ]);
    });
  }

  // Hero → Journey → Companions: small friends that follow you, only a look
  function openCompanions() {
    openSheet('companions', 'Companions', 'Account-wide · cosmetic', (b) => {
      const P = G.S.player, own = G.companions(), list = h('div', { class: 'list' });
      list.append(h('button', { class: 'row nav' + (!P.companion ? ' sel-char' : ''), onclick: () => { G.setCompanion(null); ui.sheetFn(); } }, h('div', { class: 't' }, h('b', null, 'No companion'))));
      for (const k in D.COMPANIONS || {}) {
        const C = D.COMPANIONS[k], has = own.includes(k);
        list.append(h('button', { class: 'row nav' + (has ? '' : ' off') + (P.companion === k ? ' sel-char' : ''), onclick: has ? () => { G.setCompanion(k); ui.sheetFn(); } : null },
          h('div', { class: 'ic' }, img(art('icon', 'companion_' + k))), h('div', { class: 't' }, h('b', null, C.name), h('small', null, has ? C.desc : C.how)), h('div', { class: 'r' }, P.companion === k ? 'Active' : has ? 'Summon' : '')));
      }
      b.append(list);
    });
  }
  // Light the Way: the lantern to light, in the list of a place out in the world
  function lwLightCard(b) {
    const P = G.S.player, can = G.lwCanLight(P.place), st = G.lw(); if (!can || can === 'done') return;
    const Ev = D.EVENTS.lanternwake;
    b.append(h('div', { class: 'task ev-task' }, h('div', { class: 'task-b' }, h('div', { class: 'ic' }, img(art('icon', 'event_lanternwake'))),
      h('div', { class: 't' }, h('b', null, 'Light the Way'), h('span', null, can === 'lit' ? 'Lantern lit' : 'Unlit lantern'), h('small', null, `${st.lit.length}/${Ev.light} today · ${Ev.earn.light} Wake Candles at ${Ev.light}`))),
      can === 'ready' ? h('button', { class: 'chip gold', disabled: !!G.fight, onclick: () => { G.lwLight(); renderPanel(); } }, 'Light it') : null));
  }
  // the event lantern: floats over every screen while a festival is on (only cutscenes cover it); a ring fills with
  // today's candles, a dot shows while today's daily loot or Light the Way is still open. Drag it; it snaps to an edge
  function evLantern() {
    // not during a run or a battleground (#368): its text fills the screen at 375 px, and the lantern's buttons can't be used there
    // since #541 it is the This week button: on whenever This week has a banner; a festival keeps its icon and ring
    const wk = G.S ? G.weekBanners() : [];
    const live = G.S && wk.length && !lwPrefs().weekOff && !app.querySelector('.create') && !G.S.run && !G.bgBusy();
    if (!live) { if (ui.evBtn) { ui.evBtn.remove(); ui.evBtn = null; } return; }
    const fk = festNow(), isLn = fk === 'longnight';
    let frac, open;
    if (!fk) { const p = G.weekProgress(wk), seen = weekSeen(); frac = p.of ? p.n / p.of : 0; open = wk.some((b) => !seen.has(b.id)); }
    else if (isLn) { const st = G.ln(), p = st && G.lnProgress(); frac = !st ? 0 : st.done ? 1 : Math.min(1, p.n / p.of); open = !!st && (!st.done || st.ready > 0); }
    else { const Ev = D.EVENTS.lanternwake, st = G.lw(), daily = G.lwDaily(); frac = st ? Math.min(1, st.today / Ev.cap) : 0; open = st && (daily.normal || st.lit.length < Ev.light); }
    const R = 25, L = 2 * Math.PI * R;
    if (!ui.evBtn) {
      const btn = h('button', { class: 'ev-lantern', 'aria-label': 'This week' });
      let drag = null;
      btn.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; btn.setPointerCapture(e.pointerId); });
      btn.addEventListener('pointermove', (e) => {
        if (!drag) return; if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
        drag.moved = true; const r = app.getBoundingClientRect(); btn.style.left = (e.clientX - r.left - 28) + 'px'; btn.style.right = 'auto'; btn.style.top = (e.clientY - r.top - 28) + 'px';
      });
      btn.addEventListener('pointerup', (e) => {
        if (!drag) return; const moved = drag.moved; drag = null; btn.dragged = moved;
        if (!moved) return; /* a tap opens it on click (below): opened on pointerup, the page lands under the finger and the tap's click hits a banner (#595) */
        const r = app.getBoundingClientRect(), p = lwPrefs(); p.side = e.clientX - r.left < r.width / 2 ? 'l' : 'r'; p.y = (e.clientY - r.top) / r.height; lwSavePrefs(p); placeEvLantern();
      });
      btn.addEventListener('click', () => { if (btn.dragged) { btn.dragged = false; return; } openThisWeek(); }); /* a drag never opens it (#595) */
      ui.evBtn = btn; app.append(btn);
    }
    ui.evBtn.innerHTML = '';
    ui.evBtn.append(img(fk ? art('icon', 'event_' + fk) : WEEK_ICON)); ui.evBtn.setAttribute('aria-label', fk ? `This week: ${D.EVENTS[fk].name}, today's progress` : 'This week');
    ui.evBtn.insertAdjacentHTML('beforeend', `<svg class="ring" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="${R}" class="bg"/><circle cx="28" cy="28" r="${R}" class="fg" stroke-dasharray="${(L * frac).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 28 28)"/></svg>`);
    if (open) ui.evBtn.append(h('i', { class: 'dot' }));
    placeEvLantern();
  }
  // its place: the saved edge and height, kept between the top strip and the ability bar
  function placeEvLantern() {
    const btn = ui.evBtn; if (!btn) return;
    const p = lwPrefs(), r = app.getBoundingClientRect(), bar = els.bottom && els.bottom.getBoundingClientRect();
    const lo = 64, hi = Math.max(lo, (bar && bar.top > 0 ? bar.top - r.top : r.height * 0.7) - 64);
    const scR = app.classList.contains('explore') && els.scene && els.scene.getBoundingClientRect(); // exploring: in the sky of the world, never over the list you tap
    let y = p.y == null ? (scR && scR.height ? scR.top - r.top + 38 : hi) : Math.max(lo, Math.min(hi, p.y * r.height - 28)); // first place: just above the ability bar
    // never over an open sheet's header (Back, Sort, ×; #287): above it if there's room, else just below it
    const sh = ui.sheetEl && ui.sheetEl.querySelector('.sheet-h'), hr = sh && sh.getBoundingClientRect();
    if (hr && hr.height) { const hT = hr.top - r.top, hB = hr.bottom - r.top; if (y < hB + 4 && y + 56 > hT - 4) y = hT - 60 >= lo ? hT - 60 : hB + 8; }
    btn.style.top = Math.round(y) + 'px';
    if (p.side === 'l') { btn.style.left = '6px'; btn.style.right = 'auto'; } else { btn.style.right = '6px'; btn.style.left = 'auto'; }
  }
  // ---- This week (#541): a column of banners, one per thing that's on (D.WEEK, a live festival, else the next one);
  // a banner opens its page: what it is and the steps, which tick themselves, each with Go to its screen
  // Item Power (IP): a level-57+ piece's power, where the Tidecrown Citadel's epics are 100 (G.upgradeInfo(it).pct). The
  // scale stays tied to the Tidecrown when a newer raid becomes the upgrade ceiling, so old gear keeps its number
  const avgItemPower = (P) => (P.level >= D.LEVEL_CAP ? G.avgItemPower(P.equip) : null); // at the level cap: the average of everything worn
  // ' · IP 93' after a level-60 party member's class
  const ipTag = (c) => { if (!c || (c.level || 0) < D.LEVEL_CAP) return ''; const v = G.avgItemPower(c.equip); /* well under 1 ms a member */ return v != null ? ` · IP ${v}` : ''; };
  const ITEM_POWER_HELP = 'Item Power is a piece’s strength: Tidecrown Citadel epics are 100. Yours is the average of the gear you wear. Mentor Marks raise it.';
  const WEEK_GO = {
    'social:chat': () => openSocial('chat'),
    'social:guild': () => openSocial('guild'),
    'social:friends': () => openSocial('friends'),
    quests: () => openQuests(),
    map: () => openMap(),
    events: () => openEvents(),
    talents: () => openTalents(),
    bags: () => openBags(),
    'lfg:dungeon': () => { ui.gfTab = 'dungeon'; openSocial('group'); },
    'lfg:raid': () => { ui.gfTab = 'raid'; openSocial('group'); },
    'lfg:trials': () => { ui.gfTab = 'trials'; openSocial('group'); },
    'lfg:you': () => { ui.gfTab = 'you'; openSocial('group'); },
    bounty: () => { if (G.isHub(G.S.player.place)) return openBountyBoard(); const nb = G.nearestBoard(); if (!nb) return toast('Bounty Boards stand in towns with an inn.'); closeSheet(); routeDialog(nb.place); }, /* from a capital: the route to the nearest board (#596) */
    worldboss: () => { const wb = G.worldBoss(); if (wb) openBriefing(wb, false); },
    brawl: () => { closeSheet(); if (G.S.player.place !== G.BRAWL.place) routeDialog(G.BRAWL.place); },
    finest: () => openFinest(), // #593
    'prepatch:campaign': () => weekGoQuest((Q) => Q.arc === 'The Notes Come Due' && !Q.cls), // #598: the campaign's next step, not an empty log
    'prepatch:tutor': () => weekGoQuest((Q) => Q.prepatch && Q.cls === G.S.player.cls), // #598: the class quest that teaches the new ability
    debtclerk: () => goToNpc('note_clerk'), /* the nearest debt clerk, for the notes trade */
  };
  // a This week step that leads to quests: the Quest Log when one of them is taken, else a route to the giver of the
  // next one; before they open, why not
  function weekGoQuest(pick) {
    const P = G.S.player, ids = Object.keys(D.QUESTS).filter((q) => pick(D.QUESTS[q]) && (!D.QUESTS[q].faction || D.QUESTS[q].faction === G.myFaction()));
    if (ids.some((q) => P.quests[q])) return openQuests();
    const next = ids.find((q) => G.questState(q) === 'available');
    if (!next) return toast(G.prepatchLocked() || 'Nothing to take here right now.');
    const npc = D.QUESTS[next].giver;
    if (!G.nearestNpc(npc)) return openQuests();
    goToNpc(npc);
  }
  // to an NPC: here, a toast; else the route to the nearest place they stand, with their name on it
  function goToNpc(npc) {
    const n = G.nearestNpc(npc), name = D.NPCS[npc].name;
    if (!n) return toast(`No road to ${name}.`);
    if (n.place === G.S.player.place) { closeSheet(); return toast(`${name} is here.`); }
    routeDialog(n.place, npc);
  }
  const WEEK_KEY = 'azsolo.weekSeen'; // this device: the banner ids already shown (the button's dot, the once-a-week opening)
  const weekSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(WEEK_KEY) || '[]')); } catch (e) { return new Set(); } };
  const weekMarkSeen = (list) => { try { const s = weekSeen(); for (const b of list) s.add(b.id); localStorage.setItem(WEEK_KEY, JSON.stringify([...s].slice(-60))); } catch (e) { } };
  // the button's own mark: a gold pennant on a pole
  const WEEK_ICON = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2a1a0c"/><rect x="17" y="10" width="4" height="46" rx="2" fill="#c9a25a"/><circle cx="19" cy="9" r="4" fill="#ffd36a"/><path d="M21 14h27l-7 9 7 9H21z" fill="#c8312a" stroke="#ffd36a" stroke-width="2.5" stroke-linejoin="round"/><path d="M27 19l2.2 4.4 4.8.7-3.5 3.4.8 4.8-4.3-2.3-4.3 2.3.8-4.8-3.5-3.4 4.8-.7z" fill="#ffd36a" transform="translate(4 -1) scale(.82)"/></svg>');
  const weekArt = (b) => { const a = (G.myFaction() === 'horde' && b.artHorde) || b.art; return a ? { src: art(a[0], a[1]), pos: a[2] || 'center', logo: a[0] === 'banner' } : null; };
  const weekDays = (to) => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); const t = new Date(to); t.setHours(0, 0, 0, 0); return Math.round((t - d0) / 86400000); };
  const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
  // ---- the notice board (v10.21): a strip of the next 7 days, one big card for the week's headline (a festival, else
  // what's new), then a short row with a medallion for each of the rest. Reward, time left and progress are text, never art
  const wkEnds = (b) => (b.to ? (b.to instanceof Date ? b.to : G.weekDay(b.to)) : null);
  const wkWhen = (b) => { /* the time line: when it arrives, or when it ends */
    const at = b.atDate || (b.at && G.weekDay(b.at));
    if (b.kind === 'soon') return at ? `Arrives ${inDays(weekDays(at))}` : 'Coming soon';
    const e = wkEnds(b); if (!e) return b.kind === 'new' ? 'New' : 'On now';
    const n = weekDays(e); return n <= 0 ? 'Ends today' : n === 1 ? 'Ends tomorrow' : n < 7 ? `Ends ${dayName(e).split(',')[0]}` : `Ends in ${n} days`;
  };
  const wkLine = (b) => { /* what you get, in one line; a festival says today's daily instead */
    if (b.event === 'longnight' && b.kind === 'now' && G.ln && G.ln()) { const st = G.ln(); return `Today: ${G.LN_DAILY[G.lnToday()]}${st.done ? ' · done' : ' · ' + G.lnProgress().short}`; }
    return b.reward || String(b.text[0] || '').split(/(?<=\.)\s/)[0];
  };
  const wkPips = (b) => { const p = G.weekProgress([b]); if (!p.of) return null;
    return h('span', { class: 'wk-prog' + (p.n === p.of ? ' all' : ''), 'aria-label': `${p.n} of ${p.of} done` }, h('span', { class: 'wk-pips', 'aria-hidden': 'true' }, ...Array.from({ length: p.of }, (_, i) => h('i', { class: i < p.n ? 'on' : '' }))), `${p.n}/${p.of}`); };
  const wkOpen = (x) => (x.event ? (x.event === 'longnight' ? openLongnight() : openLanternwake()) : openWeekBanner(x)); /* a festival: straight to its page */
  // the headline: the banner big, then its words as text
  function weekFeature(b) {
    const a = weekArt(b), p = G.weekProgress([b]);
    return h('button', { class: 'wk-feature' + (b.kind === 'soon' ? ' soon' : '') + (p.of && p.n === p.of ? ' done' : ''), onclick: () => wkOpen(b), 'aria-label': `${b.title}: ${wkWhen(b)}` },
      a ? h('img', { class: 'wk-art', src: a.src, alt: '', draggable: 'false', style: { objectPosition: a.pos } }) : h('div', { class: 'wk-emb' }, img(art('icon', 'event_' + b.event))),
      h('div', { class: 'wk-body' },
        h('div', { class: 'wk-top' }, h('b', null, b.title), h('span', { class: 'wk-tag' + (b.kind === 'soon' ? ' soon' : '') }, b.kind === 'soon' ? 'Coming' : b.kind === 'new' ? 'New' : 'On now')),
        h('p', null, wkLine(b)),
        h('div', { class: 'wk-foot' }, h('span', null, wkWhen(b)), wkPips(b))));
  }
  // the rest: a round medallion cut from the banner's middle (its emblem), name, reward, progress and time left
  function weekRow(b) {
    const a = weekArt(b), p = G.weekProgress([b]);
    return h('button', { class: 'row nav wk-row' + (b.kind === 'soon' ? ' soon' : '') + (p.of && p.n === p.of ? ' done' : ''), onclick: () => wkOpen(b), 'aria-label': `${b.title}: ${wkWhen(b)}` },
      a ? h('img', { class: 'wk-medal', src: a.src, alt: '', draggable: 'false' }) : h('span', { class: 'wk-medal' }, img(art('icon', 'event_' + b.event))),
      h('div', { class: 't' }, h('b', null, b.title), h('small', null, wkLine(b))),
      h('div', { class: 'r' }, wkPips(b) || h('span', { class: 'wk-prog' }, ''), h('small', null, wkWhen(b))), h('span', { class: 'nav-arr' }, '›'));
  }
  // the next 7 days, today first; a gold mark on each day something ends. Tap a day for what ends then
  function weekStrip(list) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const strip = h('div', { class: 'wk-days', role: 'list' });
    for (let i = 0; i < 7; i++) {
      const d = new Date(d0); d.setDate(d0.getDate() + i);
      const ends = list.filter((b) => b.kind !== 'soon' && b.board !== 'day' && wkEnds(b) && weekDays(wkEnds(b)) === i);
      const name = d.toLocaleDateString('en-GB', { weekday: 'short' });
      strip.append(h('button', { class: 'wk-day' + (i === 0 ? ' today' : '') + (ends.length ? ' mark' : ''), role: 'listitem',
        'aria-label': `${i === 0 ? 'Today' : name} ${d.getDate()}${ends.length ? ': last day of ' + ends.map((b) => b.title).join(', ') : ''}`,
        onclick: () => toast(ends.length ? `${i === 0 ? 'Today' : name + ' ' + d.getDate()}: last day of ${ends.map((b) => b.title).join(', ')}` : `${i === 0 ? 'Today' : name + ' ' + d.getDate()}: nothing ends`) },
        h('small', null, i === 0 ? 'Today' : name), h('b', null, String(d.getDate())), h('i', { 'aria-hidden': 'true' })));
    }
    return strip;
  }
  // one page: the strip, the headline (the first that isn't a board), then a row for each of the rest
  function openThisWeek() {
    openSheet('week', 'This week', 'What’s on in the realm', (b) => {
      const list = G.weekBanners(); weekMarkSeen(list); evLantern();
      b.append(weekStrip(list));
      const head = list.find((x) => !x.board), rest = list.filter((x) => x !== head);
      if (head) b.append(weekFeature(head));
      if (rest.length) b.append(h('div', { class: 'list wk-rows' }, ...rest.map(weekRow)));
    });
  }
  // a banner's page, laid out like a quest sheet: the art, the facts (reward, time, progress), its story, then the steps
  function openWeekBanner(x) {
    openSheet('week_' + x.id, x.title, wkWhen(x), (b) => {
      const a = weekArt(x), p = G.weekProgress([x]);
      if (a) b.append(h('img', { class: 'wk-hero' + (a.logo ? ' wide' : '') + (x.kind === 'soon' ? ' soon' : ''), src: a.src, alt: '', draggable: 'false', style: { objectPosition: a.pos } }));
      b.append(h('div', { class: 'ev-facts wk-facts' },
        x.reward ? factRow('Reward', x.reward) : null,
        factRow(x.kind === 'soon' ? 'Arrives' : 'Time', wkWhen(x)),
        p.of ? factRow('Done', `${p.n}/${p.of}`, p.n === p.of) : null));
      if (x.bonus !== 'featured_dungeons') b.append(h('div', { class: 'ev-story' }, ...x.text.map((t) => h('p', null, t))));
      if (x.bonus === 'featured_dungeons') { // this week's, worked out from the date; tap one for its briefing
        const mine = G.featuredDungeonFor(G.S.player.level), list = h('div', { class: 'list' });
        for (const k of G.featuredDungeons()) { const A = D.ACTIVITIES[k];
          list.append(h('button', { class: 'row nav so-row wk-slim', onclick: () => openBriefing(k, false) }, actPic(A), h('div', { class: 't' }, h('b', null, A.name), h('small', null, `Level ${A.minLvl}–${A.maxLvl}${k === mine ? ' · for your level' : ''}`)), h('div', { class: 'r' }, h('span', { class: 'nav-arr' }, '›')))); }
        b.append(h('div', { class: 'sec-h' }, h('span', null, 'This week', h('button', { class: 'sec-i', 'aria-label': 'About Featured Dungeons', onclick: () => showDialog([h('h3', null, x.title), ...x.text.map((t) => h('p', null, t)), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true) }, 'ⓘ')), h('small', null, G.featuredDungeonClaimed() ? 'bonus taken' : 'first clear: bonus')), list);
      }
      if ((x.steps || []).length) {
        const rows = h('div', { class: 'list' });
        for (const st of x.steps) {
          const done = G.weekStepDone(st), go = st.go && done !== true && WEEK_GO[st.go] && (() => { G.lessonDo('week'); WEEK_GO[st.go](); });
          rows.append(h('div', { class: 'row wk-step' + (done ? ' done' : '') }, h('span', { class: 'wk-tick', 'aria-label': done === null ? 'Tip' : done ? 'Done' : 'Not done' }, done === null ? '•' : done ? '✓' : ''),
            h('div', { class: 't' }, h('span', null, st.text)), go ? h('div', { class: 'r' }, h('button', { class: 'chip gold', onclick: () => go() }, 'Go')) : null));
        }
        b.append(h('div', { class: 'sec-h' }, x.kind === 'soon' ? 'Get ready' : 'To do', p.of ? h('small', null, `${p.n}/${p.of} done`) : null), rows);
      }
    });
  }
  // once a week: the first time a character comes in with a banner this device hasn't shown, This week opens by itself
  // (never over a dialog, a cutscene or another sheet; never for a brand-new character, who gets the intro)
  function weekOnEnter(tries) {
    if (!G.S || G.S.player.level < 2 || G.S.run) return;
    if (ui.dialog || ui.sheet || (window.CS && CS.playing)) { if ((tries || 0) < 15) setTimeout(() => weekOnEnter((tries || 0) + 1), 2000); return; }
    const seen = weekSeen();
    if (G.weekBanners().some((b) => !b.quiet && !seen.has(b.id))) openThisWeek(); // the Daily Board alone never opens it
  }
  // the first time into a festival run on this device: its story, once (like a dungeon's first-entry intro)
  function lwIntro(act) {
    const key = 'azsolo.evIntro.' + act; try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    const Ev = D.EVENTS[D.ACTIVITIES[act].event];
    setTimeout(() => showDialog([h('h3', null, D.ACTIVITIES[act].name), ...Ev.story.map((t) => h('p', { style: { textAlign: 'left' } }, t)),
      h('p', { style: { textAlign: 'left', color: 'var(--muted)' } }, D.ACTIVITIES[act].intro || 'Tonight the road is dark. The Wickless Knight rides it, and the lanterns go out as he passes. Light them again.'),
      h('button', { class: 'btn wide', onclick: () => closeDialog() }, D.ACTIVITIES[act].introBtn || 'Walk the road')], true), 500);
  }

  // ============================================================ Longnight (v10.17): the winter festival
  // Hero → Journey → Events → Longnight: today's daily, the calendar (16 doors), the town hearth, the two runs. The
  // floating button opens a tracker; the Hearthwarden cooks the stew and starts snowball rounds; the list under the world offers
  // the day's task where you are. Facts only, never advice (docs/design-mindset.md)
  const LNE = () => D.EVENTS.longnight;
  const lnDate = (i) => { const st = G.ln(), start = G.eventStart('longnight'); const d = new Date((start ? start.getTime() : (st ? st.first : Date.now())) + i * 86400000); return dayName(d); };
  // the day's daily: its name, how far, and the help behind the tap
  const LN_HOW = {
    snow: (E0) => `Win ${E0.snow.wins} snowball rounds in a festival town (start one at the Hearthwarden or from the list there). Duck what comes at you, throw while they pack, and watch for the Snowboulder's red bar.`,
    knock: (E0) => `Answer the door at ${E0.knock} different places out in the world. Frost hounds and a frostling: interrupt the frostling's Hearthchill, or the home goes cold and you try again.`,
    stew: (E0) => `Gather firewood at ${E0.stew.wood} places out in the world, cook it at a great hearth (the Hearthwarden), then give a bowl to ${E0.stew.bowls} people who ask in chat.`,
  };

  // the calendar: 16 doors in date order; tap the glowing one to open it
  function lnDoorReward(d) {
    if (d.look) return { icon: d.look, name: D.ITEMS[d.look].name, q: 4 };
    if (d.companion) return { icon: 'companion_' + d.companion, name: D.COMPANIONS[d.companion].name, q: 4 };
    return { icon: D.ITEMS[d.item].icon, name: `${D.ITEMS[d.item].name}${d.n > 1 ? ' x' + d.n : ''}`, q: 1 };
  }
  function lnCalendar(after) {
    const E0 = LNE(), st = G.ln(), due = st ? G.lnDoorsDue() : 0, grid = h('div', { class: 'ln-cal', role: 'list' });
    E0.doors.forEach((d, i) => {
      const open = st && st.doors.includes(i), next = st && i === st.doors.length, ready = next && st.ready > 0, r = lnDoorReward(d);
      const big = !!(d.look || d.companion);
      const state = open ? 'open' : ready ? 'ready' : i < due ? 'shut' : 'later';
      const label = open ? `Door ${i + 1}: ${r.name}` : ready ? `Door ${i + 1}: ready to open` : i < due ? `Door ${i + 1}: shut` : `Door ${i + 1}: ${lnDate(i)}`;
      grid.append(h('button', { class: `ln-door ${state}${big ? ' big' : ''}`, role: 'listitem', 'aria-label': label,
        onclick: () => { if (ready) { const n = G.lnOpenDoor(); if (n != null) toast(`Door ${n + 1}: ${lnDoorReward(E0.doors[n]).name}`); after(); } else if (open) toast(`Door ${i + 1}: ${r.name}`); else toast(i < due ? 'Finish today\'s daily to open a door.' : `Door ${i + 1} opens on ${lnDate(i)}.`); } },
        open ? img(art('icon', r.icon)) : h('span', { class: 'n' }, String(i + 1)), state === 'later' ? h('small', null, lnDate(i)) : null));
    });
    return grid;
  }
  // the great hearth: the town's stage and its fill (the whole server's), your share
  function lnHearth() {
    const E0 = LNE(), st = G.ln(), sg = G.lnStage(), fill = G.lnHearthFill(), stage = sg ? E0.stages[sg - 1] : null, nextS = E0.stages[sg];
    return h('div', { class: 'ln-hearth' },
      h('div', { class: 'ln-fill', role: 'progressbar', 'aria-valuenow': Math.round(fill * 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'The great hearth' }, h('i', { style: { width: Math.round(fill * 100) + '%' } })),
      h('div', { class: 'ev-facts' },
        factRow('Town', stage ? `${stage.name} · ${sg}/${E0.stages.length}` : `0/${E0.stages.length}`, false, 'The great hearths fill with everyone\'s Kindling. The towns change on fixed days: 18 Dec garlands, 22 Dec music, 26 Dec snow, 31 Dec fireworks.'),
        nextS ? factRow('Next', `${nextS.name} on ${nextS.on[1]} ${MONTHS[nextS.on[0] - 1]}`) : null,
        st ? factRow('Your Kindling', String(st.kindling)) : null));
  }

  // ---- a festival's page (v10.21): its banner, the facts that matter today with the one thing to do, then tabs over
  // one panel (evPage). The tab stays where you left it while the page redraws
  const evTabBar = (key, tabs, cur, pick) => h('div', { class: 'tabbar', role: 'tablist', style: { gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` } },
    ...tabs.map(([k, name]) => h('button', { role: 'tab', 'aria-selected': String(k === cur), class: k === cur ? 'on' : '', onclick: () => pick(k) }, name)));
  function evPage(b, key, top, tabs) {
    ui.evTab = ui.evTab || {}; const cur = tabs.some((t) => t[0] === ui.evTab[key]) ? ui.evTab[key] : tabs[0][0];
    const side = G.myFaction() === 'horde' ? '_h' : '', src = art('banner', 'ev_' + key + side);
    if (src) b.append(h('img', { class: 'wk-hero wide ev-banner', src, alt: '', draggable: 'false' }));
    b.append(...top.filter(Boolean));
    const panel = h('div', { class: 'ev-panel', role: 'tabpanel' });
    const show = (k) => { ui.evTab[key] = k; panel.replaceChildren(...tabs.find((t) => t[0] === k)[2]().filter(Boolean)); bar.replaceWith(bar = evTabBar(key, tabs, k, show)); };
    let bar = evTabBar(key, tabs, cur, show);
    b.append(bar, panel); panel.append(...tabs.find((t) => t[0] === cur)[2]().filter(Boolean));
  }
  // a run as one card: who and what, the queue button, and its boss's abilities folded away until you want them
  function evRunCard(act, note, rows, hardRows, buttons) {
    const A = D.ACTIVITIES[act];
    return h('div', { class: 'ev-run' },
      h('div', { class: 'ev-run-h' }, actPic(A), h('div', { class: 't' }, h('b', null, A.name), h('small', null, `${A.size} players · level ${A.minLvl}–${A.maxLvl}, scaled to you`))),
      h('p', { class: 'ai-note' }, note), ...buttons,
      h('button', { class: 'chip', onclick: () => showDialog([h('h3', null, 'Boss abilities'), h('div', { class: 'ev-facts' }, ...rows.map((r) => factRow(r.name, `${r.when}: ${r.what}`))),
        hardRows.length ? h('div', { class: 'sec-h' }, 'Hard', h('small', null, 'after one Normal clear')) : null,
        hardRows.length ? h('div', { class: 'ev-facts' }, ...hardRows.map((r) => factRow(r.name, `${r.when}: ${r.what}`))) : null, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')].filter(Boolean), true) }, 'Boss abilities'));
  }
  const rewardRow = (icon, name, sub, right, epic) => h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', icon))), h('div', { class: 't' }, h('b', epic ? { style: { color: D.QUALITY[4].color } } : null, name), h('small', { style: { whiteSpace: 'normal' } }, sub)), h('div', { class: 'r' }, right === true ? h('span', { class: 'ok' }, 'Owned') : right));
  function lnRunButtons(act, after) {
    const A = D.ACTIVITIES[act], S = G.S, why = G.activityBlock(act);
    if (!G.lnOn()) return [];
    if (S.run && S.run.act === act) return [h('p', { class: 'ai-note' }, `In ${A.name}`)];
    if (S.queue && S.queue.act === act) return [h('button', { class: 'btn alt wide', onclick: () => { G.leaveQueue(); after(); } }, 'Leave queue')];
    if (why) return [h('button', { class: 'btn wide', disabled: true }, why === 'hidden' ? 'Not on now' : why)];
    if (S.run || S.group || S.queue) return [h('button', { class: 'btn wide', disabled: true }, 'Leave your group first')];
    return [h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { G.queueFor(act); after(); } }, 'Queue'),
      G.lnHardOpen(act) ? h('button', { class: 'btn alt', onclick: () => { G.queueFor(act, { hard: true }); after(); } }, 'Queue on Hard') : h('button', { class: 'btn alt', disabled: true }, 'Hard: clear Normal first'))];
  }
  function lnBossRows(act, hard) { const A = D.ACTIVITIES[act], L = Math.max(A.minLvl, Math.min(G.S.player.level, A.maxLvl)); const u = E.mobUnit(A.boss, L, hard ? A.hard.bossMult : A.bossMult); u.hardX = (hard ? A.hardExtra : A.extra)[A.boss]; return E.specialRows(u); }
  // tonight's daily as a quest card: what, how far, what it gives, and the one button that takes you there
  function lnGo() {
    const k = G.lnToday(), p = G.S.player.ln && G.S.player.ln.prog, keeper = LNE().keeper, toFight = () => { if (G.fight) return toast('Finish the fight first.'); closeSheet(); closeDialog(); renderPanel(); els.panel.scrollTop = 0; };
    if (k === 'snow') { closeDialog(); return G.lnTown(G.S.player.place) ? toFight() : goToNpc(keeper); }
    if (k === 'stew' && p && p.wood.length >= LNE().stew.wood) { closeDialog(); return p.cooked ? openSocial('chat') : goToNpc(keeper); }
    toFight();
  }
  function lnTonight() {
    const st = G.ln(); if (!st) return null;
    const k = G.lnToday(), p = G.lnProgress(), E0 = LNE(), where = k === 'snow' ? 'Festival towns' : k === 'stew' && p.of === 1 ? 'A great hearth' : k === 'stew' && st.prog.cooked ? 'Chat' : 'Out in the world';
    return h('div', { class: 'ln-tonight' + (st.done ? ' done' : '') },
      h('div', { class: 'ln-tonight-h' }, img(art('icon', k === 'snow' ? 'ln_snowball' : k === 'stew' ? 'ln_stew' : 'ln_door')), h('div', { class: 't' }, h('small', null, 'Tonight'), h('b', null, G.LN_DAILY[k])),
        h('button', { class: 'hint-btn', 'aria-label': 'How it works', onclick: () => showDialog([h('h3', null, G.LN_DAILY[k]), h('p', null, LN_HOW[k](E0)), h('p', null, `Where: ${where}`), h('button', { class: 'btn wide', onclick: () => closeDialog() }, 'OK')], true) }, 'i')),
      h('div', { class: 'ln-bar', role: 'progressbar', 'aria-valuenow': st.done ? p.of : p.n, 'aria-valuemax': p.of, 'aria-label': p.text }, h('i', { style: { width: Math.round(100 * (st.done ? 1 : p.n / p.of)) + '%' } })),
      h('div', { class: 'ev-facts' }, factRow('Progress', st.done ? 'Done' : p.text.replace(/^[^:]*: /, ''), st.done), factRow('Reward', `A door to open · ${E0.earn.daily} Kindling`)),
      st.done ? null : h('button', { class: 'btn wide', onclick: lnGo }, k === 'knock' ? 'Answer a door' : k === 'snow' ? 'Find a snowball round' : 'Go'));
  }
  // a vertical track: each step's mark on a line, the reward beside it, and a "You" marker where you stand
  function lnTrack(steps, have, youLabel) {
    const out = h('ol', { class: 'ln-track' }); let placed = false;
    steps.forEach((x, i) => {
      if (!placed && have < x.at) { placed = true; out.append(h('li', { class: 'you' }, h('span', { class: 'mk' }), h('b', null, youLabel))); }
      out.append(h('li', { class: have >= x.at ? 'got' : '' }, h('span', { class: 'mk' }), h('span', { class: 'at' }, x.label), h('div', { class: 'ic' }, img(art('icon', x.icon))), h('div', { class: 't' }, h('b', null, x.name), h('small', null, x.sub)), h('span', { class: 'r' }, have >= x.at && x.doneText !== ' ' ? h('span', { class: 'ok' }, x.doneText || 'Earned') : '')));
    });
    if (!placed) out.append(h('li', { class: 'you' }, h('span', { class: 'mk' }), h('b', null, youLabel)));
    return out;
  }
  function openLongnight() {
    openSheet('longnight', 'Longnight', lwStatus('longnight'), (b, title) => {
      const E0 = LNE(), live = G.lnOn(), st = G.ln(), after = () => ui.sheetFn();
      title.querySelector('small').textContent = `${evDates('longnight')} · ${lwStatus('longnight')}`;
      evPage(b, 'longnight', [
        !live ? h('div', { class: 'ev-story ln' }, ...E0.story.map((t) => h('p', null, t))) : null,
      ], [
        ['doors', live ? (st && st.ready ? 'Tonight !' : 'Tonight') : 'Doors', () => [live ? lnTonight() : null, h('div', { class: 'sec-h' }, h('span', null, 'The calendar', h('button', { class: 'sec-i', 'aria-label': 'About the calendar', onclick: () => showDialog([h('h3', null, 'The calendar'), h('p', null, 'Each night\u2019s daily readies one door; two when you are behind. A wreath marks a look or the snow fox.'), h('button', { class: 'btn wide', onclick: () => closeDialog() }, 'OK')], true) }, 'ⓘ')), live && st && st.ready ? h('button', { class: 'chip gold', onclick: () => { const n = G.lnOpenDoor(); if (n != null) toast(`Door ${n + 1}: ${lnDoorReward(E0.doors[n]).name}`); after(); } }, `Open door ${st.doors.length + 1}`)
            : h('small', null, st ? `${st.doors.length}/${E0.doors.length} open` : `${E0.doors.length} doors, 15–30 Dec`)),
          lnCalendar(after)]],
        ['hearth', 'Hearth', () => { const sg = G.lnStage(), kin = st ? st.kindling : 0, MON = (o) => `${o[1]} ${MONTHS[o[0] - 1]}`;
          return [h('div', { class: 'sec-h' }, 'Your hearth rank', h('small', null, `${kin} Kindling given`)),
            lnTrack(E0.ranks.map((r) => { const rw = r.reward.title ? { icon: 'journal', name: G.titleName(D.TITLES.find((t) => t.id === r.reward.title), G.S.player.name) } : { icon: D.ITEMS[r.reward.item].icon, name: `${D.ITEMS[r.reward.item].name} x${r.reward.n}` };
              return { at: r.at, label: String(r.at), icon: rw.icon, name: r.name, sub: rw.name }; }), kin, `You: ${kin}`),
            h('button', { class: 'row nav so-row', onclick: () => showDialog([h('h3', null, 'The town'), lnTrack(E0.stages.map((x, i) => ({ at: i + 1, label: MON(x.on), icon: 'ln_hearth', name: x.name, sub: x.text, doneText: ' ' })), sg, sg ? `Now: ${E0.stages[sg - 1].name}` : 'Now'), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true) },
              h('div', { class: 't' }, h('b', null, 'The town'), h('small', null, `${sg ? E0.stages[sg - 1].name : 'Not started'} · ${sg}/${E0.stages.length}`)), h('span', { class: 'nav-arr' }, '›')),
            h('div', { class: 'ev-facts' }, factRow('Kindling', 'From everything you do', false, 'Kills that still give XP, quests, dungeon bosses and the dailies all add Kindling to the town hearth. No daily cap.'))]; }],
        ['collect', 'Collect', () => { const a = G.lnRec(), season = st ? st.season.replace(/^test-/, '') : String(new Date().getFullYear()), bar = (n, of) => h('span', { class: 'ln-mini', 'aria-label': `${n}/${of}` }, h('i', { style: { width: Math.round(100 * Math.min(1, n / of)) + '%' } }), `${n}/${of}`);
          return [h('div', { class: 'sec-h' }, 'Collect', h('small', null, 'account-wide')), h('div', { class: 'list' },
            rewardRow('mount_frost_hound', 'Frost Hound', 'Mount · the Knocker, daily loot', a.hound || bar(a.houndKills, E0.houndAt), true),
            rewardRow('mount_pale_stag', 'Pale Stag', 'Mount · the Cold Guest, daily loot', a.stag || bar(a.stagKills, E0.stagAt), true),
            rewardRow('ln_coat', 'Dark outfit', 'Cosmetic · the Knocker on Hard', bar(E0.set.length - G.lnHardLeft('_hard').length, E0.set.length), true),
            rewardRow('ln_cloak', 'Pale outfit', 'Cosmetic · the Cold Guest on Hard', bar(E0.set.length - G.lnHardLeft('_pale').length, E0.set.length), true),
            rewardRow('journal', G.titleName(D.TITLES.find((t) => t.id === 'ln_door_title'), G.S.player.name), 'Title · defeat the Cold Guest', G.lnOwned('ln_door_title') || 'Not yet'),
            rewardRow('event_longnight', `Keepsake: Longnight ${season}`, 'Your first Knocker or Cold Guest kill this festival', a.keepsakes.includes(season) || 'Not yet'))]; }],
        ['runs', 'Runs', () => [
          evRunCard(E0.knocker, 'Frost hounds, then the Knocker and his hounds. No gear drops.', lnBossRows(E0.knocker, false), lnBossRows(E0.knocker, true).filter((r) => r.hard), lnRunButtons(E0.knocker, after)),
          evRunCard(E0.guest, 'The Uninvited, then the Cold Guest. Only from 31 December. No gear drops.', lnBossRows(E0.guest, false), lnBossRows(E0.guest, true).filter((r) => r.hard), lnRunButtons(E0.guest, after))]],
        ['story', 'Story', () => [h('div', { class: 'ev-story ln' }, ...E0.story.map((t) => h('p', null, t)))]],
      ]);
    });
  }


  // the Hearthwarden (in the NPC sheet): cook the stew, start a snowball round, a reward a full bag could not take
  function lnKeeperBlock(b) {
    const st = G.ln(), E0 = LNE();
    if (!st) { b.append(h('p', { class: 'ai-note' }, `Longnight is over. ${lwStatus('longnight')}.`)); return; }
    const k = G.lnToday(), p = st.prog, again = () => ui.sheetFn && ui.sheetFn();
    b.append(h('div', { class: 'ev-facts' }, factRow(G.LN_DAILY[k], st.done ? 'Done' : G.lnProgress().short, st.done, LN_HOW[k](E0))));
    if (!st.done && k === 'stew' && p.wood.length >= E0.stew.wood && !p.cooked) b.append(h('button', { class: 'btn wide', onclick: () => { G.lnCook(); again(); } }, 'Cook the stew'));
    if (!st.done && k === 'snow') b.append(h('button', { class: 'btn wide', disabled: !!G.lnSnowWhy(), onclick: () => { closeSheet(); G.lnSnowStart(); } }, 'Start a snowball round'));
    if (st.owed && st.owed.length) b.append(h('button', { class: 'btn alt wide', onclick: () => { G.lnClaimOwed(); again(); } }, `Take ${D.ITEMS[st.owed[0].item].name} x${st.owed[0].n}`));
    b.append(h('button', { class: 'btn alt wide', onclick: () => openLongnight() }, 'Event page'));
  }
  // the day's task where you are (in the list): answer the door, gather firewood, cook, start a round
  function lnCard(b) {
    const P = G.S.player, st = G.ln(); if (!st || st.done) return;
    const E0 = LNE(), k = G.lnToday(), card = (title, line, sub, btn) => b.append(h('div', { class: 'task ev-task ln-task' }, h('div', { class: 'task-b' }, h('div', { class: 'ic' }, img(art('icon', 'event_longnight'))),
      h('div', { class: 't' }, h('b', null, title), h('span', null, line), h('small', null, sub))), btn));
    const chip = (label, fn, off) => h('button', { class: 'chip gold', disabled: !!G.fight || !!off, onclick: () => { fn(); renderPanel(); } }, label);
    if (k === 'knock') { const can = G.lnCanKnock(P.place); if (can) card('A Knock at the Door', can === 'kept' ? 'This home is warm' : 'Something scratches at a door', `${st.prog.homes.length}/${E0.knock} homes today · interrupt Hearthchill`, can === 'ready' ? chip('Answer it', G.lnKnock) : null); }
    if (k === 'stew') {
      const can = G.lnCanGather(P.place);
      if (can && can !== 'done') card('Longnight Stew', can === 'taken' ? 'Firewood taken here' : 'Dry firewood under the trees', `${st.prog.wood.length}/${E0.stew.wood} firewood today`, can === 'ready' ? chip('Gather', G.lnGather) : null);
      if (G.lnTown() && st.prog.wood.length >= E0.stew.wood && !st.prog.cooked) card('Longnight Stew', 'The great hearth is lit', 'Cook the stew here', chip('Cook', G.lnCook));
      if (G.lnTown() && st.prog.cooked) card('Longnight Stew', 'Hand out bowls', `${st.prog.bowls}/${E0.stew.bowls} · people ask in chat`, null);
    }
    if (k === 'snow' && G.lnTown()) card('Snowball Brawl', 'People are packing snowballs', `${Math.min(st.prog.wins, E0.snow.wins)}/${E0.snow.wins} rounds won today`, chip('Start a round', G.lnSnowStart, !!G.lnSnowWhy()));
  }
  // the snowball arena: you and them, hits left as snowballs, your snow, their wind-up as a red bar, four buttons
  const SNOW_BTN = [['throw', 'Throw', 'ln_snow_throw', 'Throw a snowball (1 snow).'], ['pack', 'Pack Snow', 'ln_snow_pack', 'Pack a snowball (1 sec). You can be hit while packing: +1 damage.'], ['duck', 'Duck', 'ln_snow_duck', 'Duck for 0.9 sec: snowballs and Snowboulders miss.'], ['boulder', 'Snowboulder', 'ln_snow_boulder', 'Wind up a Snowboulder (3 snow, 2 sec): 3 damage unless they duck.']];
  function snowArena(Z) {
    let el = app.querySelector('.snow-arena');
    if (!Z) { if (el) el.remove(); return; }
    const N = G.SNOW;
    if (!el) {
      el = h('div', { class: 'snow-arena', role: 'dialog', 'aria-label': 'Snowball fight' },
        h('div', { class: 'sa-head' }, h('b', null, 'Snowball Brawl'), h('button', { class: 'x-close', 'aria-label': 'Walk away', onclick: () => G.lnSnowQuit() }, '×')),
        h('div', { class: 'sa-side foe' }, h('b', { class: 'sa-name' }), h('div', { class: 'sa-hp' }), h('div', { class: 'sa-wind' }, h('i')), h('small', { class: 'sa-state' })),
        h('div', { class: 'sa-mid' }, h('span', { class: 'sa-incoming' }), h('span', { class: 'sa-last' })),
        h('div', { class: 'sa-side me' }, h('b', null, 'You'), h('div', { class: 'sa-hp' }), h('div', { class: 'sa-wind' }, h('i')), h('small', { class: 'sa-state' })),
        h('div', { class: 'sa-snow' }),
        h('div', { class: 'sa-btns' }, ...SNOW_BTN.map(([k, label, icon, tip]) => h('button', { class: 'sa-btn', 'data-k': k, title: tip, 'aria-label': `${label}: ${tip}`, onclick: () => G.lnSnowDo(k) }, img(art('icon', icon)), h('span', null, label)))));
      app.append(el);
    }
    const pips = (n) => Array.from({ length: N.hp }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    const side = (sel, u) => {
      const s = el.querySelector(sel); s.querySelector('.sa-hp').innerHTML = pips(u.hp);
      const w = s.querySelector('.sa-wind'); w.classList.toggle('on', !!u.wind); if (u.wind) w.firstChild.style.width = Math.round(100 * (1 - (u.wind.until - Z.t) / N.wind)) + '%';
      s.querySelector('.sa-state').textContent = u.wind ? 'Snowboulder!' : Z.t < u.packUntil ? 'Packing snow' : Z.t <= u.duckUntil ? 'Ducking' : '';
    };
    el.querySelector('.sa-name').textContent = Z.name;
    side('.foe', Z.foe); side('.me', Z.me);
    const inc = Z.flying.find((f) => f.from === 'foe');
    el.querySelector('.sa-incoming').textContent = inc ? (inc.boulder ? 'Snowboulder incoming!' : 'Snowball incoming!') : '';
    el.querySelector('.sa-snow').textContent = `Your snow: ${Z.me.snow}/${N.maxSnow}`;
    for (const btn of el.querySelectorAll('.sa-btn')) {
      const k = btn.dataset.k, me = Z.me, busy = Z.t < me.packUntil || !!me.wind;
      btn.disabled = !!Z.over || busy || (k === 'throw' && me.snow < 1) || (k === 'boulder' && me.snow < N.boulder) || (k === 'pack' && me.snow >= N.maxSnow) || (k === 'duck' && Z.t < me.duckCd);
    }
  }
  function snowLog(log) {
    const el = app.querySelector('.snow-arena .sa-last'); if (!el) return;
    const e = log[log.length - 1], Z = G.S.snow, them = Z ? Z.name : 'They';
    el.textContent = e.what === 'duck' ? (e.who === 'me' ? 'You ducked it!' : `${them} ducked it!`) : e.who === 'me' ? `Hit! −${e.dmg}${e.caught ? ' (hands full)' : ''}` : `You hit ${them}! −${e.dmg}${e.caught ? ' (hands full)' : ''}`;
    if (e.what === 'hit' && e.who === 'me' && window.SND) SND.play && SND.play('hit');
  }
  // the tracker (from the floating button): today's facts, the door to open, the event page


  // fireworks over the screen (a toy, the finale's first kill): a few bursts, then gone (none with reduced motion)
  function fireworks(n) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = h('div', { class: 'ln-fireworks', 'aria-hidden': 'true' });
    for (let i = 0; i < (n || 5); i++) box.append(h('i', { style: { left: (10 + Math.random() * 80) + '%', top: (8 + Math.random() * 40) + '%', animationDelay: (i * 0.35).toFixed(2) + 's', '--c': ['#ffc24a', '#7ad8ff', '#ff6a8a', '#ffffff', '#9aff8a'][i % 5] } }));
    app.append(box); setTimeout(() => box.remove(), 4200);
  }
  // the Cold Guest's first defeat: midnight, the bells, the fireworks over your capital
  function lnMidnight() {
    fireworks(9);
    setTimeout(() => showDialog([h('h3', null, 'Midnight'),
      h('p', { style: { textAlign: 'left' } }, 'The bells ring out across Caldreth. In every town the fireworks go up, and the Cold Guest\'s veil tears in the light.'),
      h('p', { style: { textAlign: 'left', color: 'var(--muted)' } }, 'The house that let her in is only a house again. Its hearth catches. The year has turned.'),
      h('button', { class: 'btn wide', onclick: () => closeDialog() }, 'Happy Longnight')], true), 1200);
  }
  // Titles: the one you wear on top; Earned (tap to wear) or To earn, which is a shelf per kind with the closest ones below
  function openTitles() {
    ui.titleTab = null; ui.titleGroup = null; ui.pages = Object.assign(ui.pages || {}, { titles: 0 });
    openSheet('titles', 'Titles', 'Shown after your name', (b, title) => {
      const P = G.S.player, own = D.TITLES.filter(G.titleUnlocked), all = titlesForMe(), rest = all.filter((t) => !G.titleUnlocked(t)); // a pre-patch title can't be earned once v11 ships
      const worn = own.find((t) => t.id === P.title), tab = ui.titleTab || (own.length ? 'own' : 'rest'), wear = (id) => () => { G.setTitle(id); ui.sheetFn(); };
      title.querySelector('small').textContent = `Earned: ${own.length}/${own.length + rest.length}`;
      put(b, h('div', { class: 'fin-plate ti-plate' + (worn ? ' won' : '') }, img(art('icon', 'seal_command')), h('div', { class: 'fin-plate-t' }, h('small', null, worn ? 'Wearing' : 'No title worn'), h('b', null, worn ? G.titleName(worn, P.name) : P.name)), worn ? h('button', { class: 'chip', onclick: wear(null) }, 'Remove') : null),
        tabRow([['own', 'Earned', own.length], ['rest', 'To earn', rest.length]], tab, (k) => { ui.titleTab = k; ui.titleGroup = null; ui.pages.titles = 0; }));
      // a title to earn: what it takes, and a bar when it is counted
      const todo = (t) => {
        const lb = G.titleLabel(t, P.level, false, P.name), pr = lb.hidden ? null : G.titleProgress(t);
        return h('div', { class: 'ti-row' }, h('b', null, lb.name), pr ? h('span', { class: 'tnum' }, `${pr[0].toLocaleString('en-US')}/${pr[1].toLocaleString('en-US')}`) : null, lb.how ? h('small', null, lb.how) : null,
          pr ? h('div', { class: 'bar thin', 'aria-hidden': 'true' }, h('i', { style: { width: Math.floor((pr[0] / pr[1]) * 100) + '%' } })) : null);
      };
      if (tab === 'own') {
        if (!own.length) return b.append(h('p', { class: 'ai-note' }, 'No titles yet. See To earn.'));
        const pg = pageOf('titles', own, 6);
        return put(b, h('div', { class: 'ti-list' }, ...pg.items.map((t) => h('button', { class: 'ti-row' + (t === worn ? ' on' : ''), 'aria-pressed': String(t === worn), onclick: wear(t.id) }, h('b', null, G.titleName(t, P.name)), h('span', null, t === worn ? 'Wearing' : 'Wear'), t.how ? h('small', null, t.how) : null))), pg.bar);
      }
      const inG = (list, k) => list.filter((t) => G.titleGroup(t) === k), g = ui.titleGroup && G.TITLE_GROUPS.find(([k]) => k === ui.titleGroup), pick = (k) => () => { ui.titleGroup = k; ui.pages.titles = 0; ui.sheetFn(); };
      if (g) {
        const list = inG(rest, g[0]).sort((x, y) => !!G.titleLabel(x, P.level).hidden - !!G.titleLabel(y, P.level).hidden), pg = pageOf('titles', list, 5);
        return put(b, h('div', { class: 'so-line' }, h('button', { class: 'chip', onclick: pick(null) }, '‹ All kinds'), h('b', null, g[1]), h('span', { class: 'tnum' }, `To earn: ${list.length}`)), h('div', { class: 'ti-list' }, ...pg.items.map(todo)), pg.bar);
      }
      const ICON = { raid: 'judgement', trial: 'trialsworn_hourglass', pvp: 'honor_banner_' + G.myFaction(), prof: D.PROFESSIONS.blacksmithing.icon, deed: 'journal', season: 'event_lanternwake' };
      const tiles = G.TITLE_GROUPS.map(([k, name]) => { const mine = inG(own, k).length, left = inG(rest, k).length; return mine + left ? h('button', { class: 'jr-tile ti-tile', disabled: !left, 'aria-label': `${name}, ${mine}/${mine + left} earned`, onclick: pick(k) }, h('span', { class: 'jr-ic' }, img(k === 'dungeon' ? art('scene', 'deadmines_ship') : art('icon', ICON[k]))), h('b', null, name), h('span', { class: 'jr-n tnum' }, `${mine}/${mine + left}`)) : null; });
      b.append(h('div', { class: 'jr-tiles ti-tiles' }, ...tiles.filter(Boolean)));
      const near = rest.filter((t) => !G.titleLabel(t, P.level).hidden).map((t) => [t, G.titleProgress(t)]).filter(([, p]) => p && p[0]).sort((x, y) => y[1][0] / y[1][1] - x[1][0] / x[1][1]).slice(0, 2);
      if (near.length) b.append(h('div', { class: 'sec-h' }, 'Closest'), h('div', { class: 'ti-list' }, ...near.map(([t]) => todo(t))));
    });
  }
  function openTrophies() {
    openSheet('trophies', 'Trophies', 'Shared by all your characters', (b, title) => {
      const list = G.trophyList(), got = G.trophies(), T = D.TITLES.find((x) => x.id === 'biggame'), L = G.S.player.level, lab = (x) => G.trophyLabel(x, L, !!got[x.key]);
      title.querySelector('small').textContent = `Taken: ${G.trophyCount()}/${list.length} · shared by all your characters`;
      const zoneOf = (x) => lab(x).zone, zones = [...new Set(list.map(zoneOf))].sort((a, b) => (a === 'Beyond your level') - (b === 'Beyond your level')), box = h('div', { class: 'list' }); // hidden places last
      const plaque = (x) => { const t = got[x.key], l = lab(x);
        return h('div', { class: 'plaque' + (t ? '' : ' not') }, h('div', { class: 'pq-art' }, img(mobArt(x.key))), h('b', null, l.name), h('small', null, l.place + (x.boss ? ' · world boss' : '')),
          h('small', { class: t ? 'pq-by' : '' }, t ? `Taken by ${t.by}, ${new Date(t.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : 'Not yet')); };
      for (const z of zones) {
        const xs = list.filter((x) => zoneOf(x) === z), open = ui.trophyZone === z;
        box.append(h('button', { class: 'row nav', 'aria-expanded': String(open), onclick: () => { ui.trophyZone = open ? null : z; ui.sheetFn(); } },
          h('div', { class: 't' }, h('b', null, z), h('small', null, xs.map((x) => lab(x).name).join(' · '))),
          h('div', { class: 'r tnum' }, `${xs.filter((x) => got[x.key]).length}/${xs.length}`, h('span', { class: 'nav-arr' }, open ? '▾' : '›'))));
        if (open) box.append(h('div', { class: 'trophies' }, ...xs.map(plaque)));
      }
      b.append(box, h('p', { class: 'ai-note', style: { marginTop: '8px' } }, `First kill of a rare or world boss, by any of your characters. Level-60 rares spawn every 6h (marked on the map). ${G.TROPHY_TITLE} trophies: title "${T ? G.titleName(T, G.S.player.name) : ''}". Cosmetic.`));
    });
  }
  // ---- Season's Finest (#593): per class and role, a Best piece and a wider Next best piece for each slot, each Found,
  // Seen or Unknown. Hint names the place, Reveal the item, boss and drop chance. Facts only, never advice; the season,
  // its slots and its title all come from the engine, so a new season needs nothing here.
  const finLive = () => finOn() && G.S.player.level >= D.LEVEL_CAP && !!G.finestSeason();
  // the role shown: the one picked on the page, else the role you play, else the class's first (#593)
  const finRole = (pick) => { const rs = G.finestRoles(G.S.player.cls) || []; return rs.includes(pick) ? pick : rs.includes(G.role()) ? G.role() : rs[0]; };
  const finTitleName = (id) => { const t = (D.TITLES || []).find((x) => x.id === id); return t ? G.titleName(t, G.S.player.name) : ''; };
  const finEnds = (S) => { if (!S.to) return ''; const end = typeof S.to === 'string' && /^\d{4}-\d\d-\d\d$/.test(S.to) ? new Date(S.to + 'T23:59:59') : new Date(S.to), d = Math.ceil((end - Date.now()) / 86400000); return d > 0 ? ` · Ends in ${d}d` : ''; };
  const finState = (x) => x.state === 'found' ? (x.blind ? 'Found blind' : 'Found') : x.state === 'seen' ? 'Seen' : x.revealed ? 'Revealed' : x.hinted ? 'Hinted' : 'Unknown';
  function openFinest() {
    if (!finOn()) return;
    if (G.S.player.level < D.LEVEL_CAP) return toast(`Requires level ${D.LEVEL_CAP}.`);
    const S0 = G.finestSeason(); if (!S0) return toast("Season's Finest: no season on.");
    ui.finRole = null;
    openSheet('finest', "Season's Finest", S0.name + finEnds(S0), (b) => {
      const P = G.S.player, S = G.finestSeason();
      if (!S) return b.append(h('p', { class: 'ai-note' }, 'This season has ended.'));
      const roles = G.finestRoles(P.cls) || [], role = finRole(ui.finRole), F = G.finest(P.cls, role);
      if (!F) return;
      if (roles.length > 1) b.append(h('div', { class: 'chips fin-roles' }, ...roles.map((r) => h('button', { class: 'chip' + (r === role ? ' gold' : ''), 'aria-pressed': String(r === role), onclick: () => { ui.finRole = r; ui.sheetFn(); } }, ROLE_NAME[r] || r))));
      // the title plate: the season's one reward, with its rule a tap away
      const tName = finTitleName(F.title), tb = F.total.best || 0, T = F.tally || { done: [], of: 0 }, rn = (ROLE_NAME[role] || role).toLowerCase();
      b.append(h('div', { class: 'fin-plate' + (F.titleEarned ? ' won' : '') },
        h('span', { class: 'fin-plate-crest' }, finCrest('best')),
        h('div', { class: 'fin-plate-t' }, h('small', null, `${ROLE_NAME[role] || role} title`), h('b', null, tName), h('small', null, F.titleEarned ? 'Earned' : F.lost ? 'Missed on this character' : `Found blind: ${F.blind.best}/${tb} Best`)),
        h('button', { class: 'sec-i', 'aria-label': 'About the title', onclick: () => toast(F.lost && !F.titleEarned /* #593: say why it can't be earned here */
          ? `Missed: a Best piece of ${D.CLASSES[P.cls].name} ${rn} was hinted, revealed, held from before the season or taken from the Account bank. Another character or class can still earn ${tName}.`
          : `Found blind: got this season before any Hint or Reveal on that piece, on any role. Every Best piece of a ${rn} role found blind, on any class, earns ${tName}. Pieces from before the season or the Account bank are Found, not blind. Cosmetic.`, true) }, 'ⓘ')));
      // three counts, each explained by a tap; Pathfinder is every class role finished blind, on any character (#593)
      const fact = (label, val, fn) => h('button', { class: 'fin-fact', 'aria-label': `${typeof label === 'string' ? label : ''} ${val}. About it`, onclick: fn }, h('b', { class: 'tnum' }, val), h('small', null, label, ' ⓘ'));
      const tiers = () => toast('Best: this season\'s top piece for the slot. Next best: the strongest one from older raids and dungeons.', true);
      b.append(h('div', { class: 'fin-facts' }, fact('Best', `${F.found.best}/${tb}`, tiers), fact('Next best', `${F.found.until}/${F.total.until || 0}`, tiers),
        fact('Pathfinder', `${T.done.length}/${T.of}`, () => showDialog([h('h3', null, `Pathfinder ${T.done.length}/${T.of}`), h('p', null, 'Class roles with every Best piece found blind, on any of your characters.'),
          T.done.length ? h('div', { class: 'fin-tally-row' }, ...T.done.map((k) => { const [c, x] = k.split(':'); return h('span', { class: 'fin-crest best', role: 'img', style: `color:${(D.CLASSES[c] || {}).color || ''}`, 'aria-label': `${(D.CLASSES[c] || {}).name || c} ${ROLE_NAME[x] || x}` }, '⛉'); })) : null, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')].filter(Boolean), true))));
      // a piece's card: what is known, and one step further. A Hint is on the piece (#593): it ends Found blind for every
      // role of the class that lists it, so the card names each role it ends on this character before you tap Hint
      const card = (slot, tier) => {
        const x = G.finest(P.cls, role).rows.find((q) => q.slot === slot && q.tier === tier); if (!x) return;
        const it = x.id && D.ITEMS[x.id], back = h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'), more = (fn) => () => { fn(P.cls, role, slot, tier); ui.sheetFn(); card(slot, tier); };
        const where = x.where ? aiFact('From', x.where) : null, boss = x.boss ? aiFact('Boss', x.boss) : null, odds = x.boss && x.chance != null ? aiFact('Drops', `${Math.max(1, Math.round(x.chance * 100))}% per kill · group roll`) : null;
        const facts = where || boss ? h('div', { class: 'ai-box' }, where, boss, odds) : null;
        if (it) return showDialog([itemTip(G.copyItem ? G.copyItem(it.id) : it, null, null, { noSee: true }), h('div', { class: 'ai-box' }, aiFact('Status', finState(x)), ...(it.source ? [] : [where, boss]) /* the item names them itself */, odds), h('div', { class: 'btn-row' }, back)], true);
        const cost = x.hinted ? [] : G.finestHintCost(P.cls, role, slot, tier);
        showDialog([h('h3', null, `${D.SLOT_LABEL[slot] || slot}: ${FIN_TIER[tier]}`), facts || h('p', null, 'Unknown. A Hint names the place it drops.'),
          cost.length ? h('p', { class: 'red' }, `Ends Found blind on this character: ${cost.map((c) => `${ROLE_NAME[c.role] || c.role} (${finTitleName(c.title)})`).join(', ')}.`) : null,
          h('div', { class: 'btn-row' }, x.hinted ? h('button', { class: 'btn', onclick: more(G.finestReveal) }, 'Reveal') : h('button', { class: 'btn', onclick: more(G.finestHint) }, 'Hint'), back)].filter(Boolean), true);
      };
      // the board: a column per slot, Best over Next best, so every piece is on one screen
      const socket = (slot, tier) => {
        const x = F.rows.find((q) => q.slot === slot && q.tier === tier); if (!x) return h('span', { class: 'fin-sock none', 'aria-hidden': 'true' });
        const it = x.id && D.ITEMS[x.id], st = finState(x);
        return h('button', { class: `fin-sock ${tier}` + (it ? ' q' + it.q : '') + (x.state === 'found' ? ' found' : it ? ' known' : x.hinted ? ' hinted' : ''), 'aria-label': `${D.SLOT_LABEL[slot] || slot}, ${FIN_TIER[tier]}: ${it ? it.name + ', ' : ''}${st}`, onclick: () => card(slot, tier) },
          it ? img(art('icon', it.icon)) : h('b', null, '?'), x.state === 'found' ? h('span', { class: 'fin-ok', 'aria-hidden': 'true' }, x.blind ? '⛉' : '✓') : null);
      };
      const slots = [...new Set(F.rows.map((x) => x.slot))];
      if (!slots.length) return b.append(h('p', { class: 'ai-note' }, 'No pieces for this role this season.'));
      for (let i = 0; i < slots.length; i += 5) {
        const g = slots.slice(i, i + 5), pad = (a) => a.concat(Array.from({ length: 5 - a.length }, () => h('span'))), line = (tier) => [h('span', { class: 'fin-side ' + tier }, finCrest(tier), h('small', null, FIN_TIER[tier])), ...pad(g.map((sl) => socket(sl, tier)))];
        b.append(h('div', { class: 'fin-board' }, h('span'), ...pad(g.map((sl) => h('small', { class: 'fin-col' }, D.SLOT_LABEL[sl] || sl))), ...line('best'), ...line('until')));
      }
      const key = (cls, mark, label) => h('span', null, h('i', { class: 'fin-key ' + cls }, mark), label);
      b.append(h('div', { class: 'fin-keys' }, key('', '?', 'Unknown'), key('hinted', '?', 'Hinted'), key('found', '✓', 'Found'), key('blind', '⛉', 'Found blind'),
        h('button', { class: 'sec-i', 'aria-label': 'About the marks', onclick: () => toast('Found: you had it this season, on this character. A dimmed item was Seen in a tooltip or Revealed. Hint names the place; Reveal the item, boss and drop chance per kill, then the group rolls for it.', true) }, 'ⓘ')));
    });
  }
  // ---- the Effects codex (#55): every effect in D.EFFECTS (a new one adds a row), grouped by role, which ones any of your
  // characters owns, and every item that carries it with where it comes from. Facts only, never advice; sources follow
  // the lore bible's Reveals for your level (G.effectSources)
  const FX_GROUP = { damage: 'Damage', healing: 'Healing', tank: 'Survival', survival: 'Survival', resource: 'Resource' };
  const effectsOwned = () => { const o = G.ownedEffectItems(), set = new Set(); for (const id in o) set.add(D.ITEMS[id] ? D.ITEMS[id].effect : o[id][0].item.effect); return set; };
  function openEffects() {
    ui.pages = Object.assign(ui.pages || {}, { effects: 0 });
    openSheet('effects', 'Effects', 'Shared by all your characters', (b, title) => {
      const owned = G.ownedEffectItems(), have = effectsOwned(), kind = (k) => FX_GROUP[D.EFFECTS[k].role] || 'Other', keys = Object.keys(D.EFFECTS), kinds = [...new Set(keys.map(kind))];
      title.querySelector('small').textContent = `Owned: ${keys.filter((k) => have.has(k)).length}/${keys.length} · shared by all your characters`;
      const pg = pageOf('effects', keys.slice().sort((x, y) => kinds.indexOf(kind(x)) - kinds.indexOf(kind(y))), 12);
      put(b, h('div', { class: 'so-line' }, h('span', null, 'Tap one for its numbers and items.'), h('button', { class: 'sec-i', 'aria-label': 'About item effects', onclick: () => showDialog([h('h3', null, 'Item effects'), h('p', null, 'An item effect is a rule an item adds, paid for with some of the item\'s stats.'), h('p', null, 'In colour with a ✓: one of your characters owns an item with it. Dimmed: not owned yet.'), h('button', { class: 'btn', onclick: closeDialog }, 'Got it')], true) }, 'ⓘ')),
        h('div', { class: 'jr-tiles fx-tiles' }, ...pg.items.map((k) => { const F = D.EFFECTS[k], own = have.has(k);
          return h('button', { class: 'jr-tile fx-tile' + (own ? ' own' : ''), 'aria-label': `${F.name}, ${kind(k)}, ${own ? 'owned' : 'not owned'}`, onclick: () => openEffect(k, owned) }, h('span', { class: 'jr-ic' }, img(art('icon', F.icon)), own ? h('i', { 'aria-hidden': 'true' }, '✓') : null), h('b', { class: 'eff' }, F.name), h('small', null, kind(k))); })), pg.bar);
    });
  }
  function openEffect(k, owned, at = 0) {
    const F = D.EFFECTS[k], L = G.S.player.level, ids = Object.keys(D.ITEMS).filter((id) => D.ITEMS[id].effect === k);
    // its numbers: your best item with it, else a level-60 drop's
    const mine = Object.values(owned).flat().map((o) => o.item).filter((it) => it.effect === k), score = (it) => (it.lvl || 1) * D.fxGrow(it.fxScale, k);
    const best = mine.sort((a, c) => score(c) - score(a))[0], ref = best || G.copyItem(ids.filter((id) => (D.ITEMS[id].lvl || 1) >= D.LEVEL_CAP).sort()[0] || ids[0]);
    const facts = [`When: ${F.fires}.`, F.cost > 0 ? `Its item gives up ${Math.round(D.effectCost(k) * 100)}% of the stats a plain item like it would have.` : 'Its item keeps all its stats: the price is in the rule itself.'];
    const rows = ids.slice().sort((x, y) => !!owned[y] - !!owned[x]).map((id) => { const it = D.ITEMS[id], o = owned[id];
      return h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', it.icon))),
        h('div', { class: 't' }, h('b', { class: 'q' + it.q }, it.name), ...G.effectSources(id, L).map((t) => h('small', { style: { whiteSpace: 'normal' } }, t))),
        // the level keeps its place on the right; a long name wraps (#60)
        h('div', { class: 'r' }, h('div', { class: 'tnum' }, `level ${it.lvl || 1}`), o ? h('div', { style: { color: '#5fd46a' } }, '✓ ' + [...new Set(o.map((x) => x.who))].join(', ')) : h('div', null, 'Not owned'))); });
    // your own items first, three to a page, so the card never scrolls
    const PER = 3, pages = Math.ceil(rows.length / PER), go = (d) => () => openEffect(k, owned, (at + d + pages) % pages);
    showDialog([h('h3', { class: 'eff' }, F.name), h('p', null, F.desc(ref.lvl || 1, D.fxGrow(ref.fxScale, k))),
      h('p', { class: 'ai-note' }, best ? `At the numbers of your ${best.name}.` : 'At the numbers of a level-60 drop.'),
      h('div', { class: 'ai-box' }, ...facts.map((t) => h('div', null, t))),
      h('div', { class: 'sec-h' }, 'Items with it', h('small', null, `Owned: ${ids.filter((id) => owned[id]).length}/${ids.length}`)), h('div', { class: 'list' }, ...rows.slice(at * PER, (at + 1) * PER)),
      ...(pages > 1 ? [h('div', { class: 'pager' }, h('button', { class: 'chip', 'aria-label': 'Previous items', onclick: go(-1) }, '‹'), h('b', { class: 'tnum' }, `Page ${at + 1}/${pages}`), h('button', { class: 'chip', 'aria-label': 'Next items', onclick: go(1) }, '›'))] : []),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Got it'))], true);
  }
  // ---- Honor ranks (#57): where you are on the ladder and the next step, as bounded numbers; tap for the whole ladder
  // the insignia by a name: yours from your Honor, a bot's from its own (G.botHonor) and its race's faction; none below rank 1
  function rankBadge(who, me) {
    const f = me ? G.myFaction() : ((D.RACES[who && who.race] || {}).faction || 'alliance'), r = me ? G.myRank() : G.honorRank(G.botHonor(who && (who.bot || who))).rank;
    if (!r) return null;
    // a tap explains it (#61: a phone has no hover): the rank, its name, the Honor it takes, and the ladder; it never
    // also targets the frame it sits on
    return h('span', { class: 'rank-badge-hit', role: 'button', 'aria-label': `Honor rank ${r}: ${G.rankName(r, f)}`, onclick: (e) => { e.stopPropagation(); rankInfo(r, f, me ? 'You' : who && (who.name || '').split('-')[0]); } },
      h('img', { class: 'rank-badge', src: art('icon', `honor_${f}_${r}`), alt: `Honor rank ${r}` }));
  }
  function rankInfo(r, f, who) {
    const R = D.HONOR_RANKS[r - 1], fac = f === 'horde' ? 'the Krugar' : 'the Accord';
    showDialog([h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, h('img', { src: art('icon', `honor_${f}_${r}`), style: { width: '48px', height: '48px' } }),
      h('div', null, h('h3', { style: { margin: 0 } }, `Honor rank ${r}: ${G.rankName(r, f)}`), h('small', { class: 'dim' }, `${who ? who + ', ' : ''}${fac} · ${R.at.toLocaleString('en-US')}+ lifetime Honor`))),
      h('p', { class: 'ai-note' }, 'Ranks come from lifetime Honor (battlegrounds and War Mode) and never drop. Each gives a title and an insignia; ranks 3, 5 and 8 give looks. Cosmetic.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => { closeDialog(); openLadder(); } }, 'See the ladder'), h('button', { class: 'btn', onclick: closeDialog }, 'Got it'))], true);
  }
  const rankIcon = (rank, f) => img(art('icon', `honor_${f}_${Math.max(1, rank)}`));
  function honorRow() {
    const f = G.myFaction(), hon = G.pvpStats().honor, r = G.honorRank(hon), fmt = (n) => n.toLocaleString('en-US');
    const title = r.rank ? `Rank ${r.rank}/${r.of}: ${G.rankName(r.rank, f)}` : `No Honor rank yet (${r.of} ranks)`;
    const sub = r.next ? `Honor: ${fmt(hon)}/${fmt(r.nextAt)} to Rank ${r.next}: ${G.rankName(r.next, f)}` : `${fmt(hon)} Honor: the top of the ladder`;
    return h('button', { class: 'row nav', style: { gridTemplateColumns: '34px 1fr auto' }, onclick: () => openLadder() }, h('div', { class: 'ic', style: r.rank ? null : { opacity: 0.35 } }, rankIcon(r.rank, f)),
      h('div', { class: 't' }, h('b', null, title), h('small', { style: { whiteSpace: 'normal' } }, sub)), h('div', { class: 'r' }, h('span', { class: 'nav-arr' }, '›')));
  }
  function openLadder() {
    // a rank a line: its name, the Honor it takes, and its look if it has one; the rest is the same for every rank, so it is said once
    const f = G.myFaction(), hon = G.pvpStats().honor, r = G.honorRank(hon), fmt = (n) => n.toLocaleString('en-US');
    const rows = D.HONOR_RANKS.map((x, i) => { const n = i + 1, got = r.rank >= n, look = x.look && D.ITEMS[`honor_${f}_${x.look}`];
      return h('div', { class: 'row' + (got ? '' : n === r.next ? ' next' : ' off') }, h('div', { class: 'ic' }, rankIcon(n, f)),
        h('div', { class: 't' }, h('b', null, `${n}. ${G.rankName(n, f)}`), look ? h('small', null, `Look: ${look.name}`) : null),
        h('div', { class: 'r tnum' }, got ? h('span', { style: { color: '#5fd46a' } }, '✓') : fmt(x.at))); });
    showDialog([modeMark('honor', 'Honor') || h('h3', null, 'Honor ranks'), h('p', { class: 'tnum' }, r.next ? `Honor: ${fmt(hon)}/${fmt(r.nextAt)} to Rank ${r.next}` : `Honor: ${fmt(hon)} · Top rank`),
      h('div', { class: 'list honor-list' }, ...rows), h('p', { class: 'ai-note' }, 'From battlegrounds and War Mode. Never spent, never lost. Each rank gives a title and an insignia, no power.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Got it'))], true);
  }
  function openWarMode() {
    openSheet('warmode', 'War Mode', G.S.flags.warMode ? 'On · +10% experience and gold' : 'Off', (b, title) => {
      const P = G.S.player, pv = G.pvpStats();
      title.querySelector('small').textContent = G.S.flags.warMode ? 'On · +10% experience and gold' : 'Off';
      b.append(honorRow(), h('div', { class: 'ai-box' }, h('div', { class: 'ai-row' }, h('span', null, 'Honor'), h('b', { class: 'tnum' }, pv.honor.toLocaleString('en-US'))), // the same thousands separator as the rank line (#63)
          h('div', { class: 'ai-row' }, h('span', null, 'Enemy players defeated'), h('b', { class: 'tnum' }, String(pv.kills))),
          h('div', { class: 'ai-row' }, h('span', null, 'Died to enemy players'), h('b', { class: 'tnum' }, String(pv.deaths))),
          h('div', { class: 'ai-row' }, h('span', null, 'Escaped'), h('b', { class: 'tnum' }, String(pv.escapes)))),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => { G.setWarMode(!G.S.flags.warMode); ui.sheetFn(); } }, 'War Mode: ' + (G.S.flags.warMode ? 'On' : 'Off'))),
        h('p', { class: 'ai-note' }, P.level < 6 ? 'Enemy players start showing up from level 6.' : 'Enemy players appear now and then. Capitals and starting valleys are safe. Honor unlocks PvP titles.'));
    });
  }
  // ---- Hero → Abilities (v10.21): three buttons for what you build, then every ability as an icon; tap for the details
  function abilDialog(id, extra) {
    const ab = D.ABILITIES[id], t = abilityText(id);
    showDialog([h('button', { class: 'x-close', 'aria-label': 'Close', onclick: () => closeDialog() }, '×'),
      h('div', { class: 'ab-head' }, img(abIcon(id)), h('div', null, h('h3', null, ab.name), h('small', null, [ab.lvl ? `Level ${ab.lvl}` : null, t.cost || null].filter(Boolean).join(' · ')))),
      h('p', null, t.d), extra || null].filter(Boolean), true);
  }
  function heroAbilities(b, P, tp) {
    const profs = G.knownProfIds();
    const tile = (title, sub, fn, loud) => h('button', { class: 'ab-tile' + (loud ? ' loud' : ''), onclick: fn }, h('b', null, title), h('small', null, sub));
    b.append(h('div', { class: 'ab-tiles' },
      tile('Talents', P.level < D.TALENT_START ? `from level ${D.TALENT_START}` : tp.free ? `${tp.free} to spend` : `${tp.spent} spent`, () => openTalents(), tp.free > 0 && P.level >= D.TALENT_START),
      tile('Professions', profs.length ? profs.map((k) => `${D.PROFESSIONS[k].name} ${G.profs()[k].skill}`).join(', ') : 'learn in a city', () => openProfessions()),
      tile('Action bar', 'arrange', () => openBarEditor())));
    // one grid: what you know, your race's own ability, then what is still to come with its level
    const grid = h('div', { class: 'ab-grid' }), later = [];
    const cell = (id, cls, badge, fn) => h('button', { class: 'ab-cell' + (cls ? ' ' + cls : ''), onclick: fn }, h('span', { class: 'ab-ic' }, img(abIcon(id)), badge ? h('em', null, badge) : null), h('b', null, D.ABILITIES[id].name));
    const all = D.CLASSES[P.cls].abilities; let n = 0;
    for (const id of all) {
      const ab = D.ABILITIES[id];
      if (ab.lvl > P.level) { later.push(id); continue; }
      if (!G.learned(id)) { const lq = D.QUESTS[ab.learn], gv = lq && D.NPCS[lq.giver], at = gv && G.nearestNpc(lq.giver); // a tap says who teaches it, and goes there
        grid.append(cell(id, 'dim', 'Learn', () => abilDialog(id, h('div', null, h('p', { class: 'ai-note' }, gv ? `Learn it from ${gv.name}${at ? ', ' + D.PLACES[at.place].name : ''}.` : 'Learn it from a quest.'), at ? h('button', { class: 'btn wide', onclick: () => { closeDialog(); goToNpc(lq.giver); } }, 'Go there') : null)))); continue; }
      n++; grid.append(cell(id, '', null, () => abilDialog(id)));
    }
    const RC = D.RACIALS[P.race || 'human'], race = (D.RACES[P.race || 'human'] || {}).name;
    if (RC) grid.append(cell(RC.active, '', race, () => abilDialog(RC.active, h('div', { class: 'ai-box' }, ...RC.text.map((tx) => h('div', { class: 'ai-row' }, h('span', null, `${race} · passive`), h('b', null, tx)))))));
    for (const id of later) grid.append(cell(id, 'locked', `Lv ${D.ABILITIES[id].lvl}`, () => abilDialog(id)));
    b.append(h('div', { class: 'sec-h' }, 'Abilities', h('small', null, `Learned: ${n}/${all.length} · tap one for what it does`)), grid);
  }
  // ---- Hero → Character (v10.21): your gear around you, as worn, then what it adds up to
  const DOLL_L = ['chest', 'wrist', 'hands', 'waist'], DOLL_R = ['legs', 'feet', 'back', 'finger'], DOLL_B = ['weapon', 'ranged'];
  function gearTap(slot) {
    const P = G.S.player, it = P.equip[slot]; if (!it) return toast(`${D.SLOT_LABEL[slot]}: nothing worn. Better gear comes from quests, dungeons and vendors.`);
    showDialog(itemTip(it, h('div', { class: 'btn-row', style: { marginTop: '8px' } }, h('button', { class: 'btn alt', onclick: () => { G.unequip(slot); closeDialog(); ui.sheetFn(); } }, 'Unequip'), h('button', { class: 'btn alt', onclick: () => { const on = !it.lock; G.setLock('equip', slot, on); toast(on ? 'Locked.' : 'Unlocked.'); closeDialog(); ui.sheetFn(); } }, it.lock ? 'Unlock' : 'Lock'), canUpgrade(it) ? h('button', { class: 'btn', onclick: () => { closeDialog(); upgradeDialog({ slot }); } }, 'Upgrade') : null, canReforge(it) ? h('button', { class: 'btn alt', onclick: () => { closeDialog(); reforgeDialog({ slot }); } }, 'Reforge') : null)), true);
  }
  function dollSlot(slot, P, cap, better) {
    const it = P.equip[slot], ip = cap && it ? G.itemPower(it) : null;
    return h('button', { class: 'doll-slot' + (it ? ' q' + it.q : ' empty'), 'aria-label': `${D.SLOT_LABEL[slot]}: ${it ? it.name : 'empty'}${better ? ', a better item is in your bags' : ''}`, onclick: () => gearTap(slot) },
      it ? img(art('icon', it.icon)) : h('span', { class: 'doll-empty' }, D.SLOT_LABEL[slot].replace('Main Hand', 'Main')),
      ip != null ? h('span', { class: 'doll-ip tnum' }, ip) : null,
      it && it.lock ? h('span', { class: 'doll-lock', 'aria-hidden': 'true' }, '🔒') : null,
      better ? h('span', { class: 'doll-up', 'aria-hidden': 'true' }, '▲') : null);
  }
  function heroCharacter(b, P, st, v, need) {
    const cap = P.level >= D.LEVEL_CAP, avg = avgItemPower(P), better = new Set((P.bags || []).filter((it) => it && D.GEAR_SLOTS.includes(it.slot) && G.isUpgrade(it)).map((it) => it.slot));
    const col = (slots) => h('div', { class: 'doll-col' }, ...slots.map((s) => dollSlot(s, P, cap, better.has(s))));
    const pl = D.PLACES[P.place], res = D.CLASSES[P.cls].resource, resName = res === 'mana' ? 'Mana' : res === 'rage' ? 'Rage' : 'Energy';
    // the paper doll: four slots each side of you, standing where you are; the weapons at your feet with your Item Power between
    b.append(h('div', { class: 'doll' }, stageEl(pl, looks(P)), col(DOLL_L), col(DOLL_R),
      h('div', { class: 'doll-bottom' }, dollSlot(DOLL_B[0], P, cap, better.has(DOLL_B[0])), cap && avg != null
        ? h('button', { class: 'doll-power', 'aria-label': `Item Power ${avg}. About Item Power`, onclick: () => showDialog([h('h3', null, 'Item Power'), h('p', null, ITEM_POWER_HELP), h('p', null, 'The number on a slot is that item’s own. ▲ on a slot: a better item is in your bags.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true) }, h('small', null, 'Item Power ⓘ'), h('b', { class: 'tnum' }, avg))
        : h('div', { class: 'doll-power' }, h('small', null, `To level ${P.level + 1}`), h('b', { class: 'tnum' }, `${Math.floor(100 * P.xp / need)}%`), h('span', { class: 'doll-xp', role: 'progressbar', 'aria-label': `Experience ${P.xp}/${need}` }, h('i', { style: { width: Math.floor(100 * P.xp / need) + '%' } }))),
        dollSlot(DOLL_B[1], P, cap, better.has(DOLL_B[1])))));
    // role: what upgrade arrows judge by (#598)
    const w = G.statWeights(P.cls, G.role()), key = (k) => (w[k] || 0) >= 1.4, row = (label, val, k) => h('div', { class: k && key(k) ? 'key' : '' }, h('span', null, label), h('b', { class: 'tnum' }, val));
    const roles = G.roles(), busy = roles.length > 1 && (G.S.queue ? 'Leave the queue to change it' : G.S.run ? 'Change it after this run' : null), rr = h('div', { class: 'so-line hc-role' }, 'Role');
    for (const r of roles) rr.append(roles.length > 1 ? h('button', { class: 'chip' + (G.role() === r ? ' gold' : ''), onclick: () => { if (busy) return toast(busy + '.'); G.setRole(r); ui.sheetFn(); } }, ROLE_NAME[r] || r) : h('span', { class: 'chip gold' }, ROLE_NAME[r] || r));
    rr.append(h('button', { class: 'sec-i', 'aria-label': 'About your role', onclick: () => showDialog([h('h3', null, 'Role'), h('p', null, 'The green ▲ on an item means an upgrade for this role.'), h('p', null, '◆ marks the stats this role values most.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true) }, 'ⓘ'));
    b.append(rr);
    const caster = (w.sp || 0) > 0 && (w.sp || 0) >= (w.dps || 0) / 3;
    b.append(h('div', { class: 'stats hero-stats' }, row('Health', v.maxHp), row(resName, Math.round(v.maxRes)), row('Strength', st.str, 'str'), row('Agility', st.agi, 'agi'), row('Stamina', st.sta, 'sta'), row('Intellect', st.int, 'int'), row('Spirit', st.spi, 'spi'), row('Armor', st.armor),
        caster ? row('Spell Power', st.sp, 'sp') : row('Attack Power', Math.round(st.apTotal)), caster && st.apTotal > 0 && (w.dps || 0) >= 1 ? row('Attack Power', Math.round(st.apTotal)) : !caster && st.sp > 0 ? row('Spell Power', st.sp, 'sp') : null,
        row('Crit', st.crit.toFixed(1) + '%'), row('Dodge', st.dodgeTotal.toFixed(1) + '%')));
    // the rest is one tap away, a button each, so the page stays one screen
    const fx = Object.keys(E.itemEffects(P)).filter((k) => D.EFFECTS[k]), lockable = D.GEAR_SLOTS.some((sl) => P.equip[sl] && !P.equip[sl].lock); // one tap locks a whole set (#557)
    const act = (label, fn) => h('button', { class: 'btn alt', onclick: fn }, label);
    b.append(h('div', { class: 'hc-acts' }, act('Wardrobe', () => openWardrobe()), P.riding ? act('Mount', mountDialog) : null, fx.length ? act(`Effects ${fx.length}`, wornEffects) : null,
      lockable ? act('Lock gear', () => { const n = G.lockWorn(); toast(`Locked ${n} worn item${n === 1 ? '' : 's'}.`); ui.sheetFn(); }) : null, act('Record', () => heroRecord(need))));
  }
  // the Effects you wear (#23, design §3): each counts once, from its strongest copy
  function wornEffects() {
    openSheet('worneffects', 'Effects', 'From the gear you wear', (b) => {
      const P = G.S.player, fx = E.itemEffects(P), list = h('div', { class: 'list' }); // full-width rows: an effect's rule is a sentence, not a name
      for (const k of Object.keys(fx).filter((x) => D.EFFECTS[x])) {
        const F = D.EFFECTS[k], e = fx[k], on = D.GEAR_SLOTS.map((sl) => P.equip[sl]).filter((x) => x && x.effect === k), src = on.find((x) => x.name === e.item) || on[0];
        list.append(h('button', { class: 'row', onclick: () => src && showItem(src) },
          h('div', { class: 'ic' }, img(art('icon', F.icon))),
          h('div', { class: 't' }, h('b', { class: 'eff' }, F.name), h('small', { style: { whiteSpace: 'normal' } }, F.desc(e.lvl, e.f)), h('small', { style: { whiteSpace: 'normal' } }, on.length > 1 ? `From ${e.item} · on ${on.length} items, it counts once` : `From ${e.item}`)), h('div', { class: 'r' }, h('span', { class: 'nav-arr' }, '›'))));
      }
      b.append(list);
    });
  }
  // the record: progress and counters, apart from the stats
  function heroRecord(need) {
    const P = G.S.player, cap = P.level >= D.LEVEL_CAP, row = (l, val) => h('div', { class: 'ai-row' }, h('span', null, l), h('b', { class: 'tnum' }, val));
    showDialog([h('h3', null, 'Record'), h('div', { class: 'ai-box' }, cap ? null : row('Experience', `${P.xp}/${need}`), cap ? null : row('Rested', Math.round(P.rested)),
      h('div', { class: 'ai-row' }, h('span', null, 'Money'), h('b', { html: moneyHtml(P.money) })), D.PREPATCH && D.PREPATCH.live ? row('Torn debt notes', G.debtNotesText()) : null,
      row('Played', fmtTime(P.played * 1000)), row('Kills', P.kills), row('Deaths', P.deaths), G.renown() ? row('Renown', G.renown()) : null), // #504
      h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true);
  }
  // the mount and its tint, picked in a dialog so the sheet stays short however many mounts you own
  function mountDialog() {
    const P = G.S.player, pick = (fn) => () => { fn(); closeDialog(); ui.sheetFn(); };
    const row = h('div', { class: 'chips' }, h('button', { class: 'chip' + (!P.mount ? ' gold' : ''), onclick: pick(() => G.setMount(null)) }, 'On foot'));
    for (const k of (P.mounts || [])) row.append(h('button', { class: 'chip' + (P.mount === k ? ' gold' : ''), onclick: pick(() => G.setMount(k)) }, img(art('icon', 'mount_' + k)), ' ', D.MOUNTS[k].name));
    const kids = [h('button', { class: 'x-close', 'aria-label': 'Close', onclick: () => closeDialog() }, '×'), h('h3', null, 'Mount'), row];
    if (G.mountTints() || G.isFounder()) { const tr = h('div', { class: 'chips' }, h('button', { class: 'chip' + (!P.mountTint ? ' gold' : ''), onclick: pick(() => G.setMountTint(0)) }, 'Own colour')); if (G.isFounder()) tr.append(h('button', { class: 'chip' + (P.mountTint === 'founder' ? ' gold' : ''), onclick: pick(() => G.setMountTint('founder')) }, 'Founder gold')); for (let n = 1; n <= G.mountTints(); n++) tr.append(h('button', { class: 'chip' + (P.mountTint === n ? ' gold' : ''), onclick: pick(() => G.setMountTint(n)) }, `Tint ${n}`)); kids.push(h('div', { class: 'sec-h' }, 'Tint', h('small', null, G.mountTints() ? `from Renown: ${G.mountTints()}` : 'Founder')), tr); } // #504
    showDialog(kids, true);
  }
  function openHero(tab) {
    if (tab && typeof tab === 'string') ui.heroTab = tab;
    ui.heroTab = ui.heroTab || 'char';
    openSheet('hero', G.S.player.name, `Level ${G.S.player.level} ${(D.RACES[G.S.player.race] || D.RACES.human).name} ${D.CLASSES[G.S.player.cls].name} · ${D.REALM}`, (b) => {
      const P = G.S.player, st = G.stats(), v = G.vitals();
      const need = D.XP_TO_LEVEL[P.level];
      const tp = G.talentPoints(P);
      // four pinned tabs instead of one long page; a dot marks unspent talent points
      const TABS = [['char', 'Character'], ['abil', 'Abilities', tp.free > 0], ['journey', 'Journey', loreUnread() > 0], ['settings', 'Settings']];
      const tabs = h('div', { class: 'tabbar', role: 'tablist', style: { gridTemplateColumns: `repeat(${TABS.length}, 1fr)` } });
      for (const [k, label, dot] of TABS)
        tabs.append(h('button', { class: ui.heroTab === k ? 'on' : '', role: 'tab', 'aria-selected': String(ui.heroTab === k), onclick: () => { ui.heroTab = k; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } }, label, dot ? h('span', { class: 'tab-dot' }) : null));
      b.append(h('div', { class: 'sheet-stick' }, tabs));
      if (ui.heroTab === 'char') heroCharacter(b, P, st, v, need);
      else if (ui.heroTab === 'abil') heroAbilities(b, P, tp);
      else if (ui.heroTab === 'journey') {
        journeyOverview(b); // v10.5: what is open to you, how far you are, and one row per story or collection screen
      } else {
          b.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { if (G.fight) return toast('You are in combat.'); G.logout(); showSelect(); } }, 'Switch character')));
        // v10.21: each setting is one row with its switch on the right; one tap changes it
        const sw = (label, on, help, flip, extra) => h('div', { class: 'set-row' }, h('div', { class: 't' }, h('b', null, label), help ? h('small', null, help) : null, extra || null),
          h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onclick: () => { flip(); ui.sheetFn(); } }, h('i'), h('span', null, on ? 'On' : 'Off')));
        const group = (title, ...rows) => b.append(h('div', { class: 'sec-h' }, title), h('div', { class: 'set-group' }, ...rows.filter(Boolean)));
        { const ts = tipState(), lw = lwPrefs();
          group('Play',
            sw('Lessons and tips', !ts.off, 'The Handbook lesson under your quests, and short hints.', () => { ts.off = !ts.off; saveTips(ts); }, h('button', { class: 'chip', style: { marginTop: '4px', justifySelf: 'start' }, onclick: () => { saveTips({ seen: [], off: false }); toast('Tips will show again as you play.', true); ui.sheetFn(); } }, 'Show tips again')),
            sw('Party invites', !G.S.flags.noInvites, 'Invites from nearby players.', () => G.setInvites(!!G.S.flags.noInvites)),
            sw('Auto-sell grey items', !!G.S.flags.autoJunk, 'When a vendor opens. You can buy them back.', () => { G.S.flags.autoJunk = !G.S.flags.autoJunk; G.save(); }),
            sw('This week button', !lw.weekOff, 'Floats over every screen; drag it to move it. This week stays in Hero → Journey.', () => { const p = lwPrefs(); p.weekOff = !p.weekOff; lwSavePrefs(p); evLantern(); })); }
        { const fx = fxOn(), bz = buzzOn(), set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
          const kids = [sw('Combat effects', fx, 'Slashes, spells and boss attacks over the fight. Damage numbers always show.', () => set('azsolo.fx', fx ? 'off' : 'on')),
            sw('Buzz', bz, 'Phones only: a short buzz on each ability, a double buzz for a red bar.', () => { set('azsolo.buzz', bz ? 'off' : 'on'); if (!bz) buzz(30); })];
          if (window.SND) {
            // #120: a volume slider per channel (0-100%, steps of 5) under its switch, which mutes and keeps the value.
            // Dragging changes the sound at once and updates the label in place (a sheet redraw would end the drag).
            const pr = window.SND.prefs;
            const slider = (k, name) => { const lab = h('small', { class: 'tnum' }, `${pr[k + 'Vol']}%`);
              return h('label', { class: 'vol set-vol' + (pr[k] ? '' : ' off') }, h('input', { type: 'range', min: 0, max: 100, step: 5, value: pr[k + 'Vol'], 'aria-label': name + ' volume',
                oninput: (e) => { window.SND.setVol(k, e.target.value); lab.textContent = `${pr[k + 'Vol']}%`; }, onchange: () => { if (k === 'sfx') window.SND.play('click'); } }), lab); };
            kids.push(sw('Music', pr.music, null, () => window.SND.setPref('music', !pr.music), slider('music', 'Music')),
              sw('Sound effects', pr.sfx, null, () => window.SND.setPref('sfx', !pr.sfx), slider('sfx', 'Effects')));
          }
          group('Sound and effects', ...kids); }
        if (window.UPD) { const P = G.S.player, tab = { tank: 'tank', healer: 'healer', dps: 'damage' }[G.role()] || '';
          const link = (ic, title, sub, fn) => h('button', { class: 'row nav', onclick: fn }, h('div', { class: 'ic' }, img(art('icon', ic))), h('div', { class: 't' }, h('b', null, title), h('small', null, sub)), h('div', { class: 'r' }, h('span', { class: 'nav-arr' }, '›')));
          b.append(h('div', { class: 'sec-h' }, 'Help and community', h('small', null, 'opens in your browser')), h('div', { class: 'list' },
            link('class_' + P.cls, D.CLASSES[P.cls].name + ' guide', 'How to play your class', () => UPD.open(UPD.GUIDE + '#guide/' + P.cls + (tab ? '?tab=' + tab : ''))),
            link('journal', 'Database', 'Every item, creature and quest', () => UPD.open(UPD.GUIDE)),
            link('honor_banner_' + (G.myFaction() === 'horde' ? 'horde' : 'alliance'), 'Discord', 'Talk about the game, suggest ideas', () => UPD.open(UPD.DISCORD)),
            window.REPORT ? link('feather', 'Report a bug', 'Tell me what went wrong', () => reportDialog()) : null,
            link('chest_box', 'Support the game', 'Ko-fi or SociaBuzz (Indonesia). Free, nothing to buy.', () => showDialog([h('button', { class: 'x-close', 'aria-label': 'Close', onclick: () => closeDialog() }, '×'), h('h3', null, 'Support the game'), h('p', null, 'Realm of Loner is free, with nothing to buy. Tips help pay for the time it takes.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => UPD.open(UPD.KOFI) }, 'Ko-fi'), h('button', { class: 'btn alt', onclick: () => UPD.open(UPD.SOCIABUZZ) }, 'SociaBuzz'))], true))));
          b.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: manualUpdateCheck }, `Check for updates · v${UPD.current()}`)));
        }
        b.append(h('div', { class: 'sec-h' }, 'Account'));
        if (window.UPD && (UPD.inApp() || UPD.onSite())) {
          // beta: test versions before everyone else (GitHub pre-releases in the app, the /beta/ page in a browser)
          const on = UPD.beta();
          const kids = UPD.inApp()
            ? [h('p', { class: 'ai-note', style: { margin: 0 } }, 'Get test builds early. They may have bugs. Turning it off keeps your version until the next update.'),
              h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => { UPD.setBeta(!on); ui.sheetFn(); if (!on) manualUpdateCheck(); else toast('Beta updates off.'); } }, 'Beta updates: ' + (on ? 'On' : 'Off')))]
            : [h('p', { class: 'ai-note', style: { margin: 0 } }, on ? 'This is the beta page. Characters are shared with the main page.' : 'Test builds go to the beta page first. They may have bugs. Characters are shared.'),
              h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: async () => {
                if (on) { if (G.S) G.save(); location.href = UPD.WEB; return; }
                let ok = false; try { ok = (await fetch(UPD.WEB_BETA, { method: 'HEAD', cache: 'no-store' })).ok; } catch (e) { }
                if (!ok) return toast('There is no beta version right now.');
                if (G.S) G.save(); location.href = UPD.WEB_BETA;
              } }, on ? 'Back to the normal version' : 'Open the beta version'))];
          b.append(...foldSec('set.beta', 'Beta updates', on ? 'On' : 'Off', kids));
        }
        if (G.S) { // #507: codes (Founder) unlock on the whole account
          const inp = h('input', { type: 'text', placeholder: 'XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', style: { flex: '1', minWidth: '0' } });
          b.append(...foldSec('set.code', 'Codes', G.isFounder() ? 'Founder' : 'None', [
            h('p', { class: 'ai-note', style: { margin: 0 } }, G.isFounder() ? 'Founder is on this account: the title and the Founder gold mount tint.' : 'Have a code from the Discord? Type it here.'),
            h('div', { class: 'btn-row' }, inp, h('button', { class: 'btn alt', onclick: () => { if (G.claimCode(inp.value)) ui.sheetFn(); } }, 'Use code'))]));
        }
        b.append(...foldSec('set.about', 'About', 'Realm of Loner', [h('p', { class: 'ai-note', style: { margin: 0 } }, ABOUT_NOTE), privacyLink('Privacy: what the game does with data')]));
        if (window.CLOUD) b.append(...foldSec('set.cloud', 'Cloud save', cloudSummary(), cloudKids()));
        b.append(...foldSec('set.save', 'Save', 'save codes', [h('div', { class: 'btn-row' },
          h('button', { class: 'btn alt', onclick: exportSave }, 'Copy save code'),
          h('button', { class: 'btn alt', onclick: importSave }, 'Load save code'))]));

        b.append(h('button', { class: 'btn alt wide', style: { color: '#ff6a5a' }, onclick: () => { const S = G.S; confirmDeleteChar({ id: S.id, name: S.player.name, level: S.player.level, cls: S.player.cls }, () => showSelect()); } }, 'Delete character'));
      }
    });
  }
  // ---------- bank and auction house
  const TRADE_LABEL = { mat: 'Trade goods', potion: 'Potion', elixir: 'Elixir', stone: 'Sharpening stone', kit: 'Armor kit', bag: 'Bag', recipe: 'Recipe' };
  const itemRow = (it, n, right, onclick, sub) => h('button', { class: 'row', onclick },
    h('div', { class: 'ic' }, itemIcon(it)), h('div', { class: 't' }, h('b', { style: { color: (D.QUALITY[it.q || 1] || D.QUALITY[1]).color } }, it.name + (n > 1 ? ` ×${n}` : ''), finName(it)), h('small', null, sub || (it.lvl ? `Level ${it.lvl} ${D.SLOT_LABEL[it.slot] || it.slot}` : ''))), h('div', { class: 'r tnum' }, right || ''));
  function openBank() {
    ui.invTab = 'all';
    openSheet('bank', 'Bank', `${G.bankSlots()} slots · tap to move`, (b, title) => {
      const P = G.S.player; P.bank = P.bank || [];
      // two banks behind one counter (#286): this character's, and the account's that every character shares
      const tab = (id, label) => h('button', { class: (ui.bankTab || 'char') === id ? 'on' : '', role: 'tab', 'aria-selected': String((ui.bankTab || 'char') === id), onclick: () => { ui.bankTab = id; ui.sheetFn(); } }, label);
      b.append(h('div', { class: 'tabbar', role: 'tablist', style: { gridTemplateColumns: '1fr 1fr' } }, tab('char', 'This character'), tab('acct', 'Account')));
      b.append(bankTools(ui.bankTab === 'acct'));
      if (ui.bankTab === 'acct') return accountBank(b, title);
      const over = P.bank.length - G.bankSlots(); // rewards and expired auctions are never lost: they may overfill the bank (issue #25)
      title.querySelector('small').textContent = over > 0 ? `${P.bank.length} items in ${G.bankSlots()} slots · ${P.bags.length}/${G.bagCap()} in your bags · tap to move` : `${P.bank.length}/${G.bankSlots()} in the bank · ${P.bags.length}/${G.bagCap()} in your bags · tap to move`;
      if (over > 0) b.append(h('p', { class: 'ai-note', style: { margin: '0 0 6px' } }, `${P.bank.length} items in ${G.bankSlots()} slots: ${over} over from rewards. Take something out to deposit again.`));
      const small = gridFit(P.bank.length, P.bags.length);
      // a grid like the bags (#536), so a whole tab shows at once; the tabs filter both grids
      b.append(invTabs(P.bank.concat(P.bags).map((x) => x.item)), capHead('In the bank', P.bank.length, G.bankSlots(), 'tap to take'));
      b.append(invGrid(P.bank.map((x, i) => ({ item: x.item, n: x.n, onTap: () => { G.bankWithdraw(i); ui.sheetFn(); } })), G.bankSlots(), 'Empty. Keep gear sets, quest leftovers and heirlooms here.', small));
      b.append(capHead('Your bags', P.bags.length, G.bagCap(), 'tap to store'));
      b.append(invGrid(P.bags.map((x, i) => ({ item: x.item, n: x.n, onTap: () => { G.bankDeposit(i); ui.sheetFn(); } })), G.bagCap(), 'Your bags are empty.', small));
    });
  }
  // Store materials and Sort (beta.3): trade goods go onto their bank stacks in one tap; Sort merges and orders the bank
  function bankTools(acct) {
    const P = G.S.player, mats = P.bags.filter((x) => x.item.slot === 'mat' && G.stackable(x.item) && !G.isQuestItem(x.item.id) && (!acct || G.abankTakes(x.item))).length;
    const store = () => { const r = acct ? G.abankStoreMats() : G.bankStoreMats(); if (!r.moved) toast(acct ? 'The account bank is full.' : 'Your bank is full.'); else toast(r.left ? `Stored ${r.moved}. ${r.left} didn't fit.` : `Stored ${r.moved}.`, !r.left); ui.sheetFn(); };
    // the next tab (#506): its price on the button, and a card before you pay
    const bank = acct ? G.abank() : null, n = acct ? bank.tabs : P.bankTabs || 0, c = (acct ? G.ABANK_TAB_COST : G.BANK_TAB_COST)[n], more = acct ? G.ABANK_TAB : G.BANK_TAB, have = acct ? G.account().marks : P.money;
    const price = (v) => (acct ? `${v} ✦` : h('span', { style: { color: 'inherit' }, html: moneyHtml(v, false, v > 0) }));
    const buyTab = () => showDialog([h('h3', null, `Buy ${acct ? 'account' : 'bank'} tab ${n + 1}?`), h('div', { class: 'ai-box' }, aiFact('Slots', `+${more}`), aiFact('Price', price(c)), aiFact('You have', price(have))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', disabled: have < c, onclick: () => { closeDialog(); if (acct) G.abankBuyTab(); else G.buyBankTab(); ui.sheetFn(); } }, 'Buy'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true);
    return h('div', { class: 'btn-row tool-row' }, h('button', { class: 'btn alt', disabled: !mats, onclick: store }, `Store mats (${mats})`),
      c == null ? null : h('button', { class: 'btn alt', onclick: buyTab }, `+${more} slots`),
      acct ? null : h('button', { class: 'btn alt', disabled: (P.bank || []).length < 2, onclick: () => { toast(G.sortBank() ? 'Bank sorted.' : 'Already sorted.', true); ui.sheetFn(); } }, 'Sort'));
  }
  // the Account tab: what every character on the account shares (#286); only what you could sell goes in
  function accountBank(b, title) {
    const P = G.S.player, bank = G.abank(), view = ABANK.view(bank), cap = G.abankSlots(bank), used = ABANK.slots(bank);
    title.querySelector('small').textContent = `Account bank: ${used}/${cap} · Shared by every character`;
    const info = h('button', { class: 'sec-i', 'aria-label': 'About the account bank', onclick: () => toast('Every character on this account can take from it. With cloud save on, it follows you to your other devices.') }, 'ⓘ');
    const cells = [];
    for (const g of view) { // shown in stacks of 20, like the bags, so the cells add up to the slots used
      let left = g.n;
      do { const n = g.stack ? Math.min(ABANK.STACK, left) : g.n; cells.push({ item: g.item, n, onTap: () => { G.abankWithdraw(g.key, n); ui.sheetFn(); } }); left -= n; } while (g.stack && left > 0);
    }
    const small = gridFit(cells.length, P.bags.length);
    b.append(invTabs(cells.map((c) => c.item).concat(P.bags.map((x) => x.item))), capHead('In the account bank', used, cap, 'tap to take', info));
    b.append(invGrid(cells, cap, 'Empty. Anything you could sell can go here, for any of your characters to take.', small));
    b.append(capHead('Your bags', P.bags.length, G.bagCap(), 'tap to store'));
    // what can't be shared is dimmed, and a tap says why instead of moving it
    b.append(invGrid(P.bags.map((x, i) => { const ok = G.abankTakes(x.item); return { item: x.item, n: x.n, dim: !ok, onTap: () => { if (!ok) return toast(`${x.item.name} can't be shared. Only what you could sell on the auction house goes in.`); G.abankDeposit(i); ui.sheetFn(); } }; }), G.bagCap(), 'Your bags are empty.', small));
  }
  function openAuction() {
    ui.ahTab = ui.ahTab || 'browse';
    openSheet('auction', 'Auction House', ' ', (b, title) => {
      const P = G.S.player, S = G.S, mine = (S.ah && S.ah.mine) || [];
      title.querySelector('small').textContent = `Your money: ${G.moneyText(P.money)}`;
      b.append(tabRow([['browse', 'Browse'], ['sell', 'Sell'], ['mine', `My auctions ${mine.length}/8`]], ui.ahTab, (k) => { ui.ahTab = k; }));
      if (ui.ahTab === 'browse') {
        const all = G.ahListings(), KIND = [['all', 'All', () => true], ['up', 'Upgrades', (it) => G.isUpgrade(it)], ['gear', 'Gear', (it) => invKind(it) === 'gear'], ['mat', 'Materials', (it) => invKind(it) === 'mat'], ['use', 'Use', (it) => invKind(it) === 'use']];
        const cur = KIND.find(([k]) => k === ui.ahKind) || KIND[0], pg = pageOf('ah_' + cur[0], all.filter((l) => cur[2](l.item)), 20);
        const card = (l) => showDialog([itemTip(l.item), h('div', { class: 'ai-box' }, D.GEAR_SLOTS.includes(l.item.slot) ? null : aiFact('Type', TRADE_LABEL[l.item.slot] || 'Trade goods'), l.n > 1 ? aiFact('Amount', String(l.n)) : null, aiFact('Seller', l.seller), moneyFact('Price', l.price), moneyFact('You have', G.S.player.money)),
          h('div', { class: 'btn-row' }, G.S.player.money < l.price ? h('button', { class: 'btn why', disabled: true }, 'Need ', h('span', { html: moneyHtml(l.price - G.S.player.money, false, true) }), ' more') : h('button', { class: 'btn', onclick: () => { closeDialog(); G.ahBuy(l.id); ui.sheetFn(); } }, 'Buy'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true);
        put(b, tabRow(KIND.map(([k, l, f]) => [k, l, all.filter((x) => f(x.item)).length]), cur[0], (k) => { ui.ahKind = k; }),
          pg.items.length ? h('div', { class: 'qm-grid' }, ...pg.items.map((l) => goodCell(l.item, { n: l.n, label: `${l.item.name}, ${G.moneyText(l.price)}`, why: blockReason(l.item), up: !blockReason(l.item) && G.isUpgrade(l.item), under: priceTag(l.price, P.money < l.price), onTap: () => card(l) }))) : h('p', { class: 'so-note' }, cur[0] === 'up' ? 'No upgrades for you right now.' : 'None right now.'),
          pg.bar, h('p', { class: 'so-note' }, 'New listings: every half hour'));
      } else if (ui.ahTab === 'sell') {
        const goods = P.bags.map((x, i) => ({ x, i })).filter(({ x }) => G.ahTrade(x.item)), pg = pageOf('ah_sell', goods, 20);
        // each price shows its facts (issue #20): how likely it sells within a day, and the deposit; no button is picked for you
        const card = ({ x, i }) => { const v = G.ahValue(x.item) * x.n, dep = G.ahDeposit(x.item, x.n), odds = (f) => { const c = G.ahSellChance(f); return c >= 0.95 ? 'almost surely' : c <= 0.05 ? 'hardly ever' : `about ${Math.round(c * 10)} in 10`; };
          showDialog([h('h3', null, `Sell ${x.item.name}${x.n > 1 ? ' ×' + x.n : ''}`), x.item.pw ? h('p', null, 'Its upgrades are lost with it.') : null, h('div', { class: 'ai-box' }, ...[['Usual price', G.moneyText(v)], ['Vendor pays', G.moneyText((x.item.sell || 1) * x.n)], ['Deposit', `${G.moneyText(dep)} · back if it sells`], ['House cut', '5%']].map(([k, val]) => aiFact(k, val))), // label + value (#466)
            h('div', { class: 'list' }, ...[0.8, 1, 1.3, 1.6].map((f) => h('button', { class: 'row', style: { gridTemplateColumns: '1fr' }, onclick: () => { closeDialog(); G.ahPost(i, Math.round(v * f)); ui.sheetFn(); } }, h('div', { class: 't' }, h('b', null, G.moneyText(Math.round(v * f))), h('small', null, `Sells within a day: ${odds(f)}`))))),
            h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true); };
        if (!goods.length) b.append(h('p', { class: 'so-note' }, 'Nothing in your bags to sell. Gear, trade goods, potions and bags can go up for auction.'));
        else put(b, h('div', { class: 'sec-h' }, 'Your bags', h('small', null, 'usual price · tap to sell')), h('div', { class: 'qm-grid' }, ...pg.items.map((g) => { const v = G.ahValue(g.x.item) * g.x.n; return goodCell(g.x.item, { n: g.x.n, label: `${g.x.item.name}, usual price ${G.moneyText(v)}`, under: priceTag(v), onTap: () => card(g) }); })), pg.bar);
      } else {
        const list = h('div', { class: 'list' });
        mine.forEach((a, i) => list.append(itemRow(a.item, a.n || 1, G.moneyText(a.price), () => showDialog([h('h3', null, `Cancel your auction of ${a.item.name}?`), a.deposit ? h('p', null, `The house keeps the deposit: ${G.moneyText(a.deposit)}.`) : null, h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); G.ahCancel(i); ui.sheetFn(); } }, 'Cancel auction'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Keep'))], true), `Posted ${Math.max(1, Math.round((Date.now() - a.postedAt) / 60000))} min ago · ${Math.max(0, Math.round((a.expires - Date.now()) / 3600000))}h left`)));
        b.append(mine.length ? list : h('p', { class: 'so-note' }, 'No auctions. Post from the Sell tab; they sell while you are away too.'));
      }
    });
  }
  // ---------- Fishing and Cooking minigames (v10.9). Playing well gives a bonus; Auto always gives the normal result.
  const sfx = (n, v) => { if (window.SND) window.SND.play(n, { vol: v == null ? 0.8 : v }); };
  const fishAutoPref = () => { try { return localStorage.getItem('azsolo.fishAuto') === '1'; } catch (e) { return false; } };
  function fishChip(b) {
    const P = G.S.player, tier = D.waterTier(P.place); if (!tier || !G.hasProf('fishing')) return;
    const why = G.fishWhy(), p = G.profs().fishing, T = D.FISH[tier];
    b.append(h('div', { class: 'chips' }, h('button', { class: 'chip gold', disabled: !!why, onclick: () => startFishing(fishAutoPref()) }, img(art('icon', 'prof_fishing')), ' Fish here',
      h('small', null, why ? why.replace(/\.$/, '') : `skill ${p.skill} · ${T.common.map((c) => D.ITEMS[c[0]].name).join(', ')}`))));
  }
  function startFishing(auto) {
    if (!G.fishStart(auto)) return;
    sfx('splash');
    if (!ui.fishEl) {
      ui.fishEl = h('div', { class: 'fishfx' });
      const down = (e) => { e.preventDefault(); ui.fishHold = true; const F = G.S.player.fishing; if (F && (F.phase === 'wait' || F.phase === 'bite')) G.fishTap(); };
      const up = () => { ui.fishHold = false; };
      ui.fishEl.addEventListener('pointerdown', down); ui.fishEl.addEventListener('pointerup', up); ui.fishEl.addEventListener('pointercancel', up); ui.fishEl.addEventListener('pointerleave', up);
    }
    ui.fishAuto = !!auto; ui.fishHold = false; ui.fishLast = performance.now(); ui.fishShown = null;
    if (els.scene && !ui.fishEl.parentNode) els.scene.append(ui.fishEl);
    if (!ui.fishRaf) ui.fishRaf = requestAnimationFrame(fishFrame);
  }
  function stopFishing() { G.fishStop(); if (ui.fishEl) ui.fishEl.remove(); ui.fishRaf = null; renderPanel(); }
  function fishFrame(ts) {
    const P = G.S && G.S.player, F = P && P.fishing;
    if (!F || !ui.fishEl) { if (ui.fishEl) ui.fishEl.remove(); ui.fishRaf = null; return; }
    const dt = Math.min(0.1, (ts - (ui.fishLast || ts)) / 1000); ui.fishLast = ts;
    G.fishTick(); // every frame, so a bite is never missed between game ticks
    if (G.S.player.fishing && G.S.player.fishing.phase === 'reel') G.fishReel(ui.fishHold, dt);
    drawFish(P.fishing);
    ui.fishRaf = requestAnimationFrame(fishFrame);
  }
  function drawFish(F) {
    const el = ui.fishEl; if (!F) return;
    const put = (...xs) => el.append(...xs.filter(Boolean)); // append() would print a null as text
    const key = F.phase + (F.phase === 'done' ? F.result : '');
    if (ui.fishShown !== key) {
      ui.fishShown = key; el.innerHTML = ''; el.dataset.phase = F.phase;
      const kind = F.fish.kind, fishName = D.ITEMS[F.fish.id].name;
      if (F.phase === 'wait' || F.phase === 'bite') {
        put(h('div', { class: 'fish-water' }, h('div', { class: 'bobber' + (F.phase === 'bite' ? ' dip' : '') }, h('i')), F.phase === 'bite' ? h('div', { class: 'ripple' }) : null),
          h('div', { class: 'fish-msg' }, F.auto ? 'Auto: waiting for a bite' : F.phase === 'bite' ? 'Tap now!' : 'Tap when the bobber dips'));
        if (F.phase === 'bite') sfx('bite');
      } else if (F.phase === 'reel') {
        put(h('div', { class: 'fish-msg' }, `${kind === 'rare' ? 'A rare catch' : 'A big one'} is fighting! Hold to slide the gold zone right, let go to let it slide back. Keep the fish inside`),
          h('div', { class: 'reel' }, h('div', { class: 'reel-zone' }), h('div', { class: 'reel-fish' }, img(art('icon', F.fish.id)))), h('div', { class: 'reel-line' }, h('i')));
        sfx('fishreel');
      } else {
        const it = F.caught && D.ITEMS[F.caught], use = it && Object.values(D.RECIPES).find((r) => r.prof === 'cooking' && r.mats[it.id]);
        put(h('div', { class: 'fish-msg big' }, it ? h('span', null, 'You catch ', h('b', { class: 'q' + it.q }, it.name), kind !== 'common' ? h('small', null, kind === 'rare' ? ' · rare' : ' · big') : null) : F.result === 'early' ? 'Too soon: it swam off' : 'It got away'),
          use ? h('div', { class: 'fish-sub' }, `Cooks into ${D.ITEMS[use.makes].name}`) : null);
        if (it) sfx('catch');
        setTimeout(() => { const P = G.S.player; if (!P.fishing || P.fishing.phase !== 'done' || P.fishing.at !== F.at) return; if (ui.fishAuto && !G.fishWhy() && !G.bagsFull({ slot: 'mat', id: '' })) G.fishStart(true); }, 1400);
      }
      const bar = h('div', { class: 'fish-btns' },
        F.phase === 'done' && !ui.fishAuto ? h('button', { class: 'btn', onclick: (e) => { e.stopPropagation(); startFishing(false); } }, 'Cast again') : null,
        h('button', { class: 'chip' + (ui.fishAuto ? ' gold' : ''), onclick: (e) => { e.stopPropagation(); ui.fishAuto = !ui.fishAuto; try { localStorage.setItem('azsolo.fishAuto', ui.fishAuto ? '1' : '0'); } catch (x) {} ui.fishShown = null; if (ui.fishAuto && G.S.player.fishing && G.S.player.fishing.phase === 'done') G.fishStart(true); } }, ui.fishAuto ? 'Auto: on' : 'Auto: off'),
        h('button', { class: 'chip', onclick: (e) => { e.stopPropagation(); stopFishing(); } }, 'Reel in'));
      bar.addEventListener('pointerdown', (e) => e.stopPropagation());
      put(bar, h('div', { class: 'fish-note' }, 'Auto catches common fish only. Big and rare fish need you on the reel; rare ones, and fish in deeper water, fight harder.'));
    }
    if (F.phase === 'reel') {
      const r = F.reel, z = el.querySelector('.reel-zone'), f = el.querySelector('.reel-fish'), l = el.querySelector('.reel-line i');
      if (z) { z.style.left = ((r.zone - r.w / 2) * 100).toFixed(1) + '%'; z.style.width = (r.w * 100).toFixed(1) + '%'; z.classList.toggle('on', Math.abs(r.fish - r.zone) <= r.w / 2); }
      if (f) f.style.left = (r.fish * 100).toFixed(1) + '%';
      if (l) l.style.width = (r.line * 100).toFixed(1) + '%';
    }
  }
  G.on('fish', (e) => { if (e && e.phase === 'stop' && ui.fishEl) ui.fishEl.remove(); });
  // the heat bar: the needle sweeps once from cold to burnt; stop it in the gold for a Perfect batch
  function openCookBar(rid, count) {
    const r = D.RECIPES[rid], z = G.cookZone(rid), it = D.ITEMS[r.makes], sweep = G.COOK_BAR.sweep;
    const needle = h('div', { class: 'cook-needle' }), bar = h('div', { class: 'cook-bar' },
      h('div', { class: 'cook-gold', style: { left: (z.gold[0] * 100) + '%', width: ((z.gold[1] - z.gold[0]) * 100) + '%' } }),
      h('div', { class: 'cook-burnt', style: { left: (z.burnt * 100) + '%' } }), needle);
    let start = null, done = false, raf = null, shown = 0; // shown: where the needle is on screen; the result is judged there
    const finish = (q) => { if (done) return; done = true; cancelAnimationFrame(raf); sfx(q === 'burnt' ? 'burnt' : 'sizzle'); closeDialog(); if (!G.cook(rid, count, q)) return; paintCraft(); // a refusal shows only its own red toast (#170)
      toast(q === 'perfect' ? `Perfect! ${it.name}: one extra serving per five.` : q === 'burnt' ? `Burnt: one set of ingredients is lost.` : `${it.name}: a normal batch.`, true); };
    const stop = () => { if (start == null) return; finish(G.cookResult(rid, shown)); };
    const go = h('button', { class: 'btn wide', onclick: () => { if (start == null) { start = performance.now(); go.textContent = 'Take it off the heat!'; const step = () => { const pos = (performance.now() - start) / 1000 / sweep; shown = Math.min(1, pos); needle.style.left = (shown * 100).toFixed(1) + '%'; if (pos >= 1) return finish('burnt'); raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); } else stop(); } }, 'Start cooking');
    bar.addEventListener('pointerdown', () => { if (start != null) stop(); });
    showDialog([h('h3', null, `${it.name}${count > 1 ? ' ×' + count : ''}`),
      h('p', { class: 'ai-note' }, 'Stop the needle in the gold for a Perfect batch (+1 serving per 5). Past the red, the first set burns.' + (Object.keys(r.mats).some((m) => (D.ITEMS[m].q || 1) >= 2) ? ' A dish of a rare fish: the gold is narrow.' : it.wellFed ? ' A Well Fed meal: the gold is a little narrower.' : '') + ' The gold widens as your skill grows past the recipe.'),
      bar, h('div', { class: 'cook-labels' }, h('span', null, 'cold'), h('span', { class: 'gold' }, 'Perfect'), h('span', { class: 'red' }, 'burnt')),
      go, h('div', { class: 'btn-row', style: { marginTop: '8px' } }, h('button', { class: 'btn alt', onclick: () => finish('normal') }, 'Auto (Normal)'), h('button', { class: 'btn alt', onclick: () => { done = true; cancelAnimationFrame(raf); closeDialog(); } }, 'Close'))], true);
  }
  // ---------- professions (v3): trainer, then a sheet per profession with its recipes
  const SKILL_COL = ['#ff4040', '#ff8040', '#ffff00', '#40bf40', '#808080']; // too hard, orange, yellow, green, grey
  function profBar(p) { return h('div', { class: 'bar thin', style: { marginTop: '4px' } }, h('i', { style: { width: Math.round(p.skill / p.max * 100) + '%', background: '#4f9a4a' } })); }
  function trainerBlock(b) {
    const P = G.S.player, profs = G.profs(), n = G.primaryCount();
    const state = (id) => { const p = profs[id], R = G.nextRank(id), full = !p && !D.isSecondary(id) && n >= D.PROF_MAX; return { p, R, full, can: !!R && R.ok && !full }; };
    // a card first: what it is, where you stand, what the training costs
    const card = (id) => { const Pd = D.PROFESSIONS[id], { p, R, full, can } = state(id), rank = p && (D.PROF_RANKS.find((r) => r.max === p.max) || {}).name;
      showDialog([h('div', { class: 'ab-head' }, img(art('icon', Pd.icon)), h('div', null, h('h3', null, Pd.name), h('small', null, p ? `${rank || ''} · ${p.skill}/${p.max}` : 'Not learned'))), h('p', { style: { textAlign: 'left' } }, Pd.desc),
        h('div', { class: 'ai-box' }, R ? aiFact('Training', R.name) : aiFact('Training', 'Highest rank'), R ? aiFact('Needs', `level ${R.lvl}${R.skill ? ` · skill ${R.skill}` : ''}`, P.level < R.lvl || (p && p.skill < (R.skill || 0))) : null, R ? moneyFact('Price', R.cost) : null, R ? moneyFact('You have', P.money) : null),
        h('div', { class: 'btn-row' }, full ? h('button', { class: 'btn', onclick: () => { closeDialog(); openProfessions(); } }, 'Unlearn one first…') : R ? h('button', { class: 'btn' + (can ? '' : ' why'), disabled: !can, onclick: () => { closeDialog(); G.trainProf(id); ui.sheetFn(); } }, can ? 'Train' : P.level < R.lvl ? `Level ${R.lvl}` : `Skill ${R.skill}`) : null, h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true); };
    const tile = (id) => { const Pd = D.PROFESSIONS[id], { p, R, full, can } = state(id);
      return h('button', { class: 'ab-tile pf-tile' + (can ? ' loud' : '') + (!p && !can ? ' dim' : ''), onclick: () => card(id) }, img(art('icon', Pd.icon)), h('b', null, Pd.name), h('small', { class: 'tnum' }, p ? `${p.skill}/${p.max}${can ? ' · Train' : ''}` : full ? 'Two learned' : can ? h('span', { style: { color: 'inherit' }, html: moneyHtml(R.cost, true, true) }) : `Level ${R.lvl}`)); };
    const ids = Object.keys(D.PROFESSIONS), tiles = (l) => h('div', { class: 'ab-tiles' }, ...l.map(tile));
    b.append(h('div', { class: 'sec-h' }, h('span', null, 'Professions', h('button', { class: 'sec-i', 'aria-label': 'About professions', onclick: () => showDialog([h('h3', null, 'Professions'), h('p', null, 'Tap ore and herbs in the world to gather. Skin beasts as you loot. Craft in Hero → Professions.'), h('p', null, 'Pairs: Mining + Blacksmithing, Herbalism + Alchemy, Skinning + Leatherworking. Tailoring uses cloth from humanoids.'), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true) }, 'ⓘ')), h('small', null, `${n}/${D.PROF_MAX} learned`)),
      tiles(ids.filter((id) => !D.isSecondary(id))), h('div', { class: 'sec-h' }, 'Secondary skills', h('small', null, 'anyone can learn both')), tiles(ids.filter((id) => D.isSecondary(id))));
  }
  function stableBlock(b) {
    const P = G.S.player;
    b.append(h('div', { class: 'sec-h' }, 'Riding', h('small', null, P.riding ? 'you can ride' : `from level ${D.RIDING.lvl}`)));
    const rShort = D.RIDING.cost - P.money, rLow = P.level < D.RIDING.lvl; // a disabled button says why (#169)
    if (!P.riding) b.append(h('button', { class: 'btn wide' + (rLow || rShort > 0 ? ' why' : ''), disabled: rLow || rShort > 0, onclick: () => { G.learnRiding(); ui.sheetFn(); } },
      rLow ? `Riding at level ${D.RIDING.lvl} · ${G.moneyText(D.RIDING.cost)}` : rShort > 0 ? ['Need ', h('span', { html: moneyHtml(rShort, false, true) }), ' more'] : `Learn Riding · ${G.moneyText(D.RIDING.cost)}`));
    const list = h('div', { class: 'list' });
    for (const [k, M] of Object.entries(D.MOUNTS)) {
      if (M.faction !== G.myFaction()) continue;
      const owned = (P.mounts || []).includes(k), noX = M.swift && !P.expertRiding; // a swift mount needs Expert Riding (#506)
      list.append(h('button', { class: 'row' + (!owned && (!P.riding || noX) ? ' why' : ''), disabled: !owned && (!P.riding || noX), onclick: () => { G.buyMount(k); ui.sheetFn(); } },
        h('div', { class: 'ic' }, img(art('icon', 'mount_' + k))),
        h('div', { class: 't' }, h('b', { style: { color: D.QUALITY[M.swift ? 3 : 1].color } }, M.name), h('small', null, owned ? (P.mount === k ? 'Riding this one' : 'Owned · tap to ride') : !P.riding ? 'Learn Riding first' : noX ? 'Learn Expert Riding first' : M.swift ? `Swift ${D.RACES[M.race].name} mount · 70% faster with Expert Riding` : `${D.RACES[M.race].name} mount · every road 40% faster`)),
        h('div', { class: 'r' }, owned ? '' : G.moneyText(M.cost))));
    }
    if (P.riding) { // Expert Riding (#506)
      const X = D.EXPERT_RIDING, xLow = P.level < X.lvl, xShort = X.cost - P.money;
      b.append(h('div', { class: 'sec-h' }, 'Expert Riding', h('small', null, P.expertRiding ? 'swift mounts: roads 70% faster' : `from level ${X.lvl}`)));
      if (!P.expertRiding) b.append(h('button', { class: 'btn wide' + (xLow || xShort > 0 ? ' why' : ''), disabled: xLow || xShort > 0, onclick: () => { G.learnExpertRiding(); ui.sheetFn(); } },
        xLow ? `Expert Riding at level ${X.lvl} · ${G.moneyText(X.cost)}` : xShort > 0 ? ['Need ', h('span', { html: moneyHtml(xShort, false, true) }), ' more'] : `Learn Expert Riding · ${G.moneyText(X.cost)}`));
    }
    b.append(list, h('p', { class: 'ai-note' }, 'Boats, zeppelins, gryphons and the tram keep their own time.'));
  }
  // Artisan collections (v10.9): what 300 in this skill gives, and the crafted looks, each saying where it comes from
  function profCollections(k, p) {
    const R = (D.PROF_REWARDS || {})[k]; if (!R) return null;
    const looks = new Set(G.account().looks || []), done = p.skill >= 300, t = D.TITLES.find((x) => x.id === 'prof_' + k);
    const crafted = Object.values(D.ITEMS).filter((it) => it.look && it.crafted && (it.source || '').startsWith(`Crafted: ${D.PROFESSIONS[k].name}`));
    const have = crafted.filter((it) => looks.has(it.look[0] + ':' + it.look[1])).length;
    const rows = [h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', R.keepsake))), h('div', { class: 't' }, h('b', { class: done ? 'q4' : '' }, R.name), h('small', null, done ? 'Earned: a look for your back, in the wardrobe' : `Keepsake: ${p.skill}/300`))),
      h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', 'journal'))), h('div', { class: 't' }, h('b', { class: done ? 'q4' : '' }, G.titleName(t, G.S.player.name)), h('small', null, done ? 'Earned: wear it from Hero → Journey → Titles' : 'Title: reach 300')))];
    if (crafted.length) rows.push(h('div', { class: 'row' }, h('div', { class: 'ic' }, itemIcon(crafted[0])), h('div', { class: 't' }, h('b', null, `Crafted looks: ${have}/${crafted.length}`), h('small', { style: { whiteSpace: 'normal' } }, crafted.map((it) => `${it.name}${looks.has(it.look[0] + ':' + it.look[1]) ? ' ✓' : ''}`).join(' · ') + '. Only from crafting.'))));
    return h('div', null, h('div', { class: 'sec-h' }, 'Collections', h('small', null, 'for every character on this device')), h('div', { class: 'list' }, ...rows));
  }
  // unlearning a profession (#145): free and anywhere, after a confirmation that says what is lost and what is kept; from
  // skill 150 the button carries the skill, so it isn't tapped by habit
  function unlearnDialog(k) {
    const i = G.unlearnInfo(k); if (!i) return;
    const lost = `Your skill (${i.skill} of ${i.max})` + (i.recipes ? ` and the ${i.recipes} recipe${i.recipes > 1 ? 's' : ''} you know are lost.` : ' is lost.');
    showDialog([h('h3', null, `Unlearn ${i.name}?`),
      h('p', null, `${lost} You can learn it again from a trainer, from skill 1.`),
      h('p', { class: 'ai-note' }, 'You keep everything you made or gathered, and any keepsake or title you earned' + (i.artisan ? `, the Artisan ${i.name} title included` : '') + '.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => { G.unlearnProf(k); closeDialog(); ui.profTab = null; if (ui.sheetFn) ui.sheetFn(); } }, `Unlearn ${i.name}` + (i.skill >= 150 ? ` (${i.skill})` : '')),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
  }
  // what is being made, on the Professions screen itself: name, how far the batch is, and this one's progress (#606)
  function paintCraft() {
    if (ui.sheet !== 'profs' || !ui.sheetBody) return;
    const el = ui.sheetBody.querySelector('.pf-cast'); if (!el) return;
    const c = G.S.player.casting, on = !!c && c.what === 'craft'; if (el.hidden === on) el.hidden = !on; if (!on) return;
    el.querySelector('i').style.width = Math.max(0, Math.min(100, ((now() - c.start) / (c.end - c.start)) * 100)) + '%';
    setTxt(el.querySelector('b'), c.total > 1 ? `${c.label} ${c.total - c.left + 1}/${c.total}` : c.label);
  }
  function openProfessions() {
    ui.profTab = ui.profTab || null;
    openSheet('profs', 'Professions', ' ', (b, title) => {
      const P = G.S.player, profs = G.profs(), ids = G.knownProfIds(); // a skill from a newer build is skipped (issue #17)
      title.querySelector('small').textContent = ids.length ? `Primary: ${G.primaryCount()}/${D.PROF_MAX}` : 'Learn up to two from a profession trainer';
      ids.sort((a, c) => (D.isSecondary(a) ? 1 : 0) - (D.isSecondary(c) ? 1 : 0)); // your two professions, then Cooking and Fishing
      if (!ids.length) { // the nearest trainer as a fact, one tap from it (#76)
        const t = G.nearestTrainer(), N = t && D.NPCS[t.npc];
        b.append(h('p', null, 'No professions yet.'));
        if (t) b.append(h('div', { class: 'sec-h' }, 'Nearest trainer'), h('div', { class: 'list' }, h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', 'prof_blacksmithing'))), h('div', { class: 't' }, h('b', null, N.name), h('small', null, t.secs ? `${D.PLACES[t.place].name} · about ${t.secs} s` : 'Here')),
          h('div', { class: 'r' }, h('button', { class: 'chip gold', onclick: () => t.secs ? routeDialog(t.place) : openNpc(t.npc) }, t.secs ? 'Show the way' : 'Open trainer')))));
        return;
      }
      if (!ids.includes(ui.profTab)) ui.profTab = ids.find((k) => D.PROFESSIONS[k].kind === 'craft') || ids.find((k) => k === 'mining') || ids[0];
      b.append(tabRow(ids.map((k) => [k, D.PROFESSIONS[k].name, `${profs[k].skill}/${profs[k].max}`]), ui.profTab, (k) => { ui.profTab = k; }));
      const k = ui.profTab, Pd = D.PROFESSIONS[k], p = profs[k], rank = (D.PROF_RANKS.find((r) => r.max === p.max) || {}).name || '', coll = profCollections(k, p);
      const back = () => h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back');
      const NOTE = { mining: 'Ore veins show in the world: tap one to mine it. Copper in starting zones, tin from about level 10, silver is rare.', fishing: 'Fish anywhere with water. Auto lands common fish; big and rare fish need you on the reel.', herbalism: 'Herbs show in the world: tap one to pick it.', skinning: 'Skin beasts as you loot them.' };
      put(b, h('div', { class: 'so-line' }, h('b', null, rank || Pd.name), h('button', { class: 'sec-i', 'aria-label': `About ${Pd.name}`, onclick: () => showDialog([h('h3', null, Pd.name), h('p', null, Pd.desc),
        h('div', { class: 'ai-box' }, ...[['Orange', 'always raises your skill'], ['Yellow', 'often'], ['Green', 'rarely'], ['Grey', 'never']].map(([c, t], x) => h('div', { class: 'ai-row' }, h('span', { style: { color: SKILL_COL[x + 1] } }, c), h('b', null, t)))), h('p', null, NOTE[k] || 'Rare recipes drop from dungeon bosses and rares.'), back()], true) }, 'ⓘ'),
        coll ? h('button', { class: 'chip so-end', onclick: () => showDialog([coll, back()], true) }, 'Rewards') : null,
        D.isSecondary(k) ? null : h('button', { class: 'chip' + (coll ? '' : ' so-end'), onclick: () => unlearnDialog(k) }, 'Unlearn')), h('div', { class: 'pf-prog' }, profBar(p), h('div', { class: 'castbar pf-cast', hidden: true }, h('i'), h('b')))); paintCraft(); // #145
      // one thing you make, pick or catch: its icon, and its name in the skill colour
      const cell = (it, col, name, onTap, n) => goodCell(it, { cls: 'pf-cell' + (col < 0 ? ' dim' : ''), n, label: name, under: h('span', { class: 'pf-n', style: { color: SKILL_COL[col + 1] } }, name), onTap });
      const facts = (it, name, col, need, rows) => () => showDialog([h('h3', null, name), h('div', { class: 'ai-box' }, aiFact('Needs', `${Pd.name} ${need}`, col < 0), ...rows.map(([l, v]) => aiFact(l, v)), aiFact('Raises your skill', ['not yet', 'always', 'often', 'rarely', 'never'][col + 1])), back()], true);
      const gather = (title, cells) => { const pg = pageOf('prof_' + k, cells, 20); put(b, h('div', { class: 'sec-h' }, title), h('div', { class: 'qm-grid pf-grid' }, ...pg.items), pg.bar); };
      if (k === 'fishing') { // what bites, by water: common fish by skill, then the big and rare ones that fight on the reel
        const lv = { 1: 'lakes and coasts to level 15', 2: 'level 16–28', 3: 'level 29–45', 4: 'level 46–60' };
        return gather('What you can catch', Object.entries(D.FISH).flatMap(([tier, T]) => T.common.map((c) => [c[0], c[1], 'Common']).concat([[T.big[0], T.big[1], 'Big · on the reel'], [T.rare[0], T.rare[1], 'Rare · on the reel']]).map(([id, need, tag]) => {
          const it = D.ITEMS[id], col = G.skillColor(p.skill, [need, need + 25, need + 50, need + 100]); return cell(Object.assign({}, it, { icon: id }), col, it.name, facts(it, it.name, col, need, [['Waters', lv[tier]], ['Catch', tag]])); })));
      }
      if (k === 'herbalism' || k === 'skinning') {
        const rows = k === 'herbalism' ? Object.values(D.NODES).filter((N) => N.prof === 'herbalism').map((N) => [N.name, N.skill, G.nodeSk(N), N.item]) : [[1, 10], [15, 50], [20, 100], [25, 125], [30, 150], [35, 175], [40, 200], [45, 225], [50, 250], [55, 275], [60, 300]].filter(([, sk]) => sk <= p.max + 25).map(([l, sk]) => [`Beasts level ${l}`, sk, [sk, sk + 25, sk + 50, sk + 100], D.skinLeather(l)]);
        return gather(k === 'herbalism' ? 'What you can pick' : 'What you can skin', rows.map(([name, need, sk, item]) => { const col = G.skillColor(p.skill, sk); return cell(D.ITEMS[item], col, name, facts(D.ITEMS[item], name, col, need, [['Gives', D.ITEMS[item].name]])); }));
      }
      const recipes = G.recipesFor(k), colOf = (r) => G.skillColor(p.skill, r.sk), ready = (r) => colOf(r) >= 0 && G.craftable(r.id) > 0;
      // a recipe's card: pick how many, and the screen stays open while they are made (#606)
      const recipeCard = (r, want) => {
        const cook = k === 'cooking', col = colOf(r), can = G.craftable(r.id), max = can > 0 && !cook ? G.craftFit(r.id) : can, n = Math.max(1, Math.min(want || 1, max)); // #598: the most you can make counts bag space
        const step = (label, to, name) => h('button', { class: 'chip', disabled: to === n || to < 1 || to > max, 'aria-label': name, onclick: () => recipeCard(r, to) }, label);
        const start = () => { if (cook) { closeDialog(); openCookBar(r.id, n); } else if (G.craft(r.id, n) === true) { closeDialog(); paintCraft(); } };
        showDialog([itemTip(G.copyItem(r.makes)), h('div', { class: 'ai-box' }, r.n > 1 ? aiFact('Makes', String(r.n * n)) : null, ...Object.entries(r.mats).map(([m, q]) => { const have = G.matCount(m); return aiFact(D.ITEMS[m].name, `${have}/${q * n}`, have < q * n); })),
          can > 0 && max < can ? h('p', { class: 'red' }, max ? `Bag room: ${max}/${can}` : 'Bags are full.') : null,
          col < 0 ? h('p', { class: 'red' }, `Requires ${Pd.name} ${r.sk[0]}.`) : max > 1 ? h('div', { class: 'pf-step' }, step('−', n - 1, 'One fewer'), h('b', { class: 'tnum', 'aria-live': 'polite' }, `${n}/${max}`), step('+', n + 1, 'One more'), step('Max', max, `Make ${max}`)) : null,
          h('div', { class: 'btn-row' }, col < 0 ? null : h('button', { class: 'btn', disabled: max < 1, onclick: start }, `${cook ? 'Cook' : 'Create'}${n > 1 ? ' ' + n : ''}`), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))].filter(Boolean), true);
      };
      // four short lists (v10.21): what you can make now, what still raises your skill (hardest first), grey ones, and what needs more skill (the next one first)
      const LISTS = [['now', 'Ready', recipes.filter(ready)], ['up', 'Skill up', recipes.filter((r) => colOf(r) >= 0 && colOf(r) < 3).sort((a, c) => c.sk[0] - a.sk[0])], ['grey', 'Grey', recipes.filter((r) => colOf(r) === 3)], ['later', 'Locked', recipes.filter((r) => colOf(r) < 0)]];
      const cur = LISTS.find(([id]) => id === (ui.profList || {})[k]) || LISTS.find((l) => l[2].length) || LISTS[1], pg = pageOf(`prof_${k}_${cur[0]}`, cur[2], 20);
      put(b, tabRow(LISTS.map(([id, l, rs]) => [id, l, rs.length]), cur[0], (id) => { ui.profList = Object.assign({}, ui.profList, { [k]: id }); }),
        cur[2].length ? h('div', { class: 'qm-grid pf-grid' }, ...pg.items.map((r) => cell(D.ITEMS[r.makes], colOf(r), D.ITEMS[r.makes].name, () => recipeCard(r), G.craftable(r.id)))) : h('p', { class: 'so-note' }, { now: 'No materials for a recipe yet.', up: 'Nothing raises your skill now.', grey: 'No grey recipes.', later: 'No locked recipes.' }[cur[0]]), pg.bar);
    });
  }
  // ---------- talents: three trees, tap a talent to spend a point
  // a capstone's reaction is part of its text (v10.4), so the choice shows what will light up
  const talentText = (t, rank) => { const x = t.desc.replace('{v}', String(Math.round(t.fx[0].v * Math.max(1, rank) * 100) / 100)); const pr = Object.values(D.PROCS || {}).flat().find((q) => q.talent === t.id); return pr ? `${x} Reaction (${pr.name}): ${teachBody(pr)}` : x; };
  function openTalents() {
    ui.talentTree = ui.talentTree || null;
    openSheet('talents', 'Talents', ' ', (b, title) => {
      const P = G.S.player, trees = D.TALENTS[P.cls], tp = G.talentPoints(P);
      if (!ui.talentTree || !trees.some((t) => t.id === ui.talentTree)) ui.talentTree = (trees.slice().sort((x, y) => G.treeSpent(P, y.id) - G.treeSpent(P, x.id))[0] || trees[0]).id;
      title.querySelector('small').textContent = P.level < D.TALENT_START ? `Your first point comes at level ${D.TALENT_START}` : `${tp.free} to spend · ${tp.spent}/${tp.total} spent · 1 point per level`;
      b.append(tabRow(trees.map((t) => [t.id, t.name, G.treeSpent(P, t.id)]), ui.talentTree, (id) => { ui.talentTree = id; }));
      const tree = trees.find((t) => t.id === ui.talentTree), spent = G.treeSpent(P, tree.id), grid = (ts) => h('div', { class: 'ab-tiles' }, ...ts.map((t) => talentTile(P, tree, spent, t)));
      if (tree.talents.some((t) => t.branch)) for (const br of ['songs', 'instrument']) b.append(h('div', { class: 'sec-h' }, BRANCH[br][0], h('small', null, BRANCH[br][1])), grid(tree.talents.filter((t) => t.branch === br).sort((x, y) => x.tier - y.tier)));
      else for (const tier of [1, 2, 3]) { const need = D.TALENT_TIER_POINTS[tier]; b.append(h('div', { class: 'sec-h' }, `Tier ${tier}`, h('small', null, spent >= need ? (tier > 1 ? 'open' : '') : `needs ${need} points in ${tree.name} (${spent}/${need})`)), grid(tree.talents.filter((x) => x.tier === tier))); }
      talentReset(b, tp);
    });
  }
  // a tree in two branches (the Bard's, #253): Songs, then Instrument, each in tier order
  const BRANCH = { songs: ['Songs', 'what your songs do'], instrument: ['Instrument', 'what your beat does'] };
  // a talent is a tile with its rank; its card says what it does now, what the next rank does, and what keeps it locked
  function talentTile(P, tree, spent, t) {
    const r = (P.talents || {})[t.id] || 0, off = spent < D.TALENT_TIER_POINTS[t.tier] || (tree.pickOne === t.tier && G.talentRival(P, t, tree));
    return h('button', { class: 'ab-tile tl-tile' + (r ? ' has' : '') + (off ? ' dim' : '') + (r >= t.ranks ? ' max' : ''), 'aria-label': `${t.name}, rank ${r}/${t.ranks}`, onclick: () => talentCard(tree, t) }, img(abIcon(t.icon)), h('b', null, t.name), h('small', { class: 'tnum' }, `${r}/${t.ranks}`));
  }
  function talentCard(tree, t) {
    const P = G.S.player, r = (P.talents || {})[t.id] || 0, need = D.TALENT_TIER_POINTS[t.tier], spent = G.treeSpent(P, tree.id), rival = tree.pickOne === t.tier ? G.talentRival(P, t, tree) : null, why = G.canLearnTalent(P, t.id);
    const pair = tree.pickOne === t.tier ? tree.talents.find((x) => x !== t && x.tier === t.tier) : null, ab = G.talentAbilityNote(P, t);
    const note = spent < need ? `Opens at ${need} points in ${tree.name} (${spent}/${need})` : rival ? `You chose ${rival.name}: one per tree` : pair && !r ? `Keystone: this or ${pair.name}, one per tree` : null;
    const left = (text) => h('p', { style: { textAlign: 'left' } }, text);
    showDialog([h('div', { class: 'ab-head' }, img(abIcon(t.icon)), h('div', null, h('h3', null, t.name), h('small', null, `Rank ${r}/${t.ranks}`))), left(talentText(t, r || 1)),
      r && r < t.ranks ? h('p', { class: 'tl-next' }, 'Next rank: ' + talentText(t, r + 1)) : null, note ? h('p', { class: 'tl-lock' }, note) : null, ab ? h('p', { class: 'tl-lock' }, ab) : null,
      h('div', { class: 'btn-row' }, r >= t.ranks ? null : h('button', { class: 'btn' + (why ? ' why' : ''), disabled: !!why, onclick: () => { G.learnTalent(t.id); ui.sheetFn(); if (window.SND) window.SND.play('quest_accept', { vol: 0.5 }); talentCard(tree, t); } }, why ? String(why).replace(/\.$/, '') : r ? 'Learn next rank' : 'Learn'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))].filter(Boolean), true);
  }
  function talentReset(b, tp) {
    const cost = G.respecCost();
    b.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', disabled: !tp.spent, onclick: () => showDialog([h('h3', null, 'Reset talents?'), h('p', null, `All ${tp.spent} points come back to spend again. ${cost ? `This costs ${G.moneyText(cost)}.` : 'The first reset is free.'}`),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); G.resetTalents(); ui.sheetFn(); } }, 'Reset'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true) }, !tp.spent ? 'Reset: no points spent' : cost ? `Reset (${G.moneyText(cost)})` : 'Reset (free)')));
  }
  // ---------- Friends (friends.js): real players, added by friend code. Social → Friends. The live view (fw) runs
  // while Friends is on; the tab and the Social dot read it.
  const fw = { view: null, stop: null, starting: false };
  function friendsStart() {
    if (!window.FRIENDS || !FRIENDS.available() || !FRIENDS.on() || fw.stop || fw.starting) return;
    fw.starting = true;
    FRIENDS.resume().then(() => {
      fw.stop = FRIENDS.watch((v) => { fw.view = v; if (G.S) renderNavDots(); if (ui.sheet === 'social' && ui.socialTab === 'friends') ui.sheetFn(); else if (ui.sheet === 'friend' && ui.sheetFn) ui.sheetFn(); });
      FRIENDS.online(!document.hidden);
    }).catch(() => {}).finally(() => { fw.starting = false; });
  }
  function friendsStop() { if (fw.stop) fw.stop(); fw.stop = null; fw.view = null; if (G.S) renderNavDots(); }
  const friendsShare = () => { if (window.CLOUD && CLOUD.on() && CLOUD.fresh()) CLOUD.syncAccount().catch(() => {}); }; // the switch, to your other devices now
  if (window.FRIENDS) FRIENDS.onSwitch = () => { if (FRIENDS.on()) friendsStart(); else friendsStop(); if ((ui.sheet === 'social' && ui.socialTab === 'friends') && ui.sheetFn) ui.sheetFn(); };
  const friendsWaiting = () => !!(fw.view && fw.view.requests.length);
  const friendErr = (e) => { if (e && e.code === 'cancelled') return; toast((e && e.message) || 'Friends did not answer. Try again.'); };
  const friendNote = (t) => h('p', { class: 'ai-note', style: { margin: 0 } }, t);
  // a friend's characters, newest first; the one they are playing leads
  function friendChars(f) {
    const p = f.profile; if (!p) return [];
    const list = Object.entries(p.chars || {}).map(([id, c]) => Object.assign({ id }, c)).sort((a, b) => (b.at || 0) - (a.at || 0));
    const cur = f.online && f.char ? list.findIndex((c) => c.id === f.char) : -1;
    if (cur > 0) list.unshift(list.splice(cur, 1)[0]);
    return list;
  }
  const charLine = (c) => `Level ${c.level} ${(D.RACES[c.race] || D.RACES.human).name} ${(D.CLASSES[c.cls] || { name: c.cls }).name}`;
  const charPortrait = (c) => img(art('portrait', { cls: D.CLASSES[c.cls] ? c.cls : 'warrior', race: D.RACES[c.race] ? c.race : 'human', gender: c.look[0] || 'm', skin: +c.look[1] || 0, hair: +c.look[2] || 0 }));
  function friendStatus(f) {
    const p = f.profile;
    if (!p) return 'Friends turned off';
    const c = friendChars(f)[0];
    if (f.online) {
      const pl = p.playing;
      if (!f.char || !pl || pl.char !== f.char) return 'Online';
      const ch = (p.chars || {})[f.char];
      return [ch ? charLine(ch) : 'Online', pl.run ? 'in ' + pl.run : pl.zone ? pl.zone + (pl.place && pl.place !== pl.zone ? ', ' + pl.place : '') : null].filter(Boolean).join(' · ');
    }
    return p.lastSeen ? `Last played ${agoText(p.lastSeen)}` : 'Offline';
  }
  function copyText(text, done) {
    const fallback = () => showDialog([h('h3', null, 'Copy this'), h('input', { value: text, readonly: true, style: { width: '100%' }, onfocus: (e) => e.target.select() }), h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Done'))], true);
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => toast(done || 'Copied.', true), fallback); } catch (e) { }
    fallback();
  }
  function friendAdd(prefill) {
    const input = h('input', { placeholder: 'K7QM-P2XD', value: prefill || '', autocapitalize: 'characters', autocomplete: 'off', style: { width: '100%', fontSize: '18px', letterSpacing: '.08em', textTransform: 'uppercase' } });
    const go = h('button', { class: 'btn', onclick: () => {
      go.disabled = true;
      FRIENDS.add(input.value).then((r) => { closeDialog(); toast(r.what === 'accepted' ? 'They had already asked you, so you are friends now.' : 'Request sent. You will be friends once they accept.', true); if (ui.sheetFn) ui.sheetFn(); })
        .catch((e) => { go.disabled = false; friendErr(e); });
    } }, 'Send request');
    showDialog([h('h3', null, 'Add a friend'), h('p', null, 'Enter their friend code. They can accept or decline.'), input,
      h('div', { class: 'btn-row' }, go, h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
    setTimeout(() => input.focus(), 50);
  }
  // #46: turning Friends on with cloud save off (and cloud save possible here) offers cloud save too, once: "Friends
  // only" is kept on this device's account and never asked again
  const cloudOffer = () => !!(window.CLOUD && CLOUD.available() && !CLOUD.on() && !G.account().friendsOnly && !FRIENDS.state().pendingOn);
  function openCloudOffer(friendsOn) {
    const only = () => { closeDialog(); G.saveAccount(Object.assign(G.account(), { friendsOnly: true }));
      friendsOn().catch((e) => { friendErr(e); ui.sheetFn(); }); }; // Friends' own window, from this tap
    const both = () => { closeDialog();
      CLOUD.signInBoth().then(async (r) => { // one Google window, opened from this tap
        let fOk = true;
        await friendsOn(r.friendsToken ? { token: r.friendsToken } : {}).catch((e) => { fOk = false; friendErr(e); ui.sheetFn(); });
        if (r.cloud === true) await cloudSignedIn(() => ui.sheetFn(), fOk ? 'Friends and cloud save are on. Your characters are backed up.' : null).catch(cloudError);
        else cloudError(r.cloud);
      }).catch((e) => { friendErr(e); ui.sheetFn(); }); // cancelled or failed before either: both stay off
    };
    showDialog([h('h3', null, 'Also back up your characters?'),
      h('p', null, 'Friends lets real friends see your characters. Cloud save is separate: it keeps a copy of your characters in your own Google Drive, so you can play them on another device or get them back if this one is lost. Both use your Google account.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: both }, 'Turn on both'), h('button', { class: 'btn alt', onclick: only }, 'Friends only'))], true);
  }
  // the people on the realm you helped (#320): where they are, each opening their card
  function realmFriends(b) {
    const list = window.SOC ? SOC.friends() : [], d = new Date();
    const S = G.S, party = new Set(((S.wparty && S.wparty.members) || []).map((m) => m.bot.id)), inRun = new Set(S.run && S.group ? S.group.members.filter((m) => m.bot && !m.gone).map((m) => m.bot.id) : []); // a run's group too (#391)
    const rank = (x) => (party.has(x.bot.id) || inRun.has(x.bot.id) ? 0 : x.bot.away > d.getTime() ? 2 : B.isOnline(x.bot, d) ? 0 : 1), online = list.filter((x) => rank(x) === 0).length;
    // online/all, online first; a long list shows its first 10 until asked (#339)
    b.append(h('div', { class: 'sec-h' }, 'Realm friends', h('small', null, list.length ? `${online}/${list.length} online · tap for their card` : 'people you helped')));
    if (!list.length) { b.append(friendNote('None yet. Help someone with a request in chat and they remember you.')); return; }
    const rows = h('div', { class: 'list' }), all = list.slice().sort((p, q) => rank(p) - rank(q) || q.n - p.n), shown = ui.allFriends ? all : all.slice(0, 10);
    for (const x of shown) {
      const bot = x.bot;
      rows.append(h('button', { class: 'row nav', onclick: () => playerCard(bot) }, h('div', { class: 't' }, h('b', { class: 'cls-' + bot.cls }, bot.name), h('small', null, `${bot.level} ${D.CLASSES[bot.cls].name} · ${party.has(bot.id) ? 'In your party' : inRun.has(bot.id) ? S.run.name : whereText(bot)}`)))); // no icon: the text takes the whole row (#377)
    }
    b.append(rows);
    if (shown.length < all.length) b.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => { ui.allFriends = true; ui.sheetFn(); } }, `Show all (${all.length})`)));
  }
  function friendsTab(b) {
    realmFriends(b);
    if (!window.FRIENDS || !FRIENDS.available()) {
      b.append(friendNote(UPD.inApp() ? 'Friends needs the newest version of the app.' : `Friends works in the app and on the game's own page, ${UPD.WEB}.`));
      return;
    }
    FRIENDS.prepare().catch(() => {}); // load ahead, so a tap can open Google's window straight away
    const code = ui.friendCode; // from a share link (#friend=…)
    if (!FRIENDS.on()) {
      const friendsOn = (opts) => FRIENDS.turnOn(opts).then(() => { toast('Friends is on. Send your code to a friend.', true); friendsStart(); friendsShare(); ui.sheetFn(); if (ui.friendCode) { const c = ui.friendCode; ui.friendCode = null; friendAdd(c); } });
      const on = h('button', { class: 'btn', onclick: () => {
        if (cloudOffer()) return openCloudOffer(friendsOn);
        on.disabled = true; on.textContent = 'Turning on…';
        friendsOn().catch((e) => { friendErr(e); ui.sheetFn(); });
      } }, FRIENDS.state().pendingOn ? 'Connect Friends here' : 'Turn on Friends');
      if (cloudOffer()) CLOUD.prepare(); // Google's script ready, so [Turn on both] can open its window from the tap
      b.append(h('div', { class: 'sec-h' }, 'Friends', h('small', null, 'real players, by friend code')), // the feature's own name (#339)
        h('p', null, 'Add the people you know by friend code, see their characters and gear, and see when they are playing.'),
        FRIENDS.state().pendingOn ? friendNote('You turned Friends on on another device. Connect here with one tap to see your friends on this one too.')
          : friendNote('Optional, and off until you turn it on. It uses your Google sign-in (only to know it is you, not your email). Your friends see the characters you share: their level, gear, talents, professions and guild, where you are, and when you last played. Nobody else does. With cloud save on, the switch follows you to your other devices.'),
        ...(code ? [friendNote(`Turn on Friends to add ${FRIENDS.showCode(FRIENDS.cleanCode(code) || '')}.`)] : []),
        h('div', { class: 'btn-row' }, on), privacyLink('How Friends handles your data'));
      return;
    }
    friendsStart();
    const st = FRIENDS.state(), v = fw.view;
    if (code) { ui.friendCode = null; setTimeout(() => friendAdd(code), 0); }
    b.append(h('div', { class: 'sec-h' }, 'Your friend code', h('small', null, 'send it to a friend')),
      h('div', { class: 'fr-code' }, FRIENDS.showCode(st.code)),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => friendAdd() }, 'Add a friend'),
        h('button', { class: 'btn alt', onclick: () => copyText(FRIENDS.showCode(st.code), 'Code copied.') }, 'Copy code'),
        h('button', { class: 'btn alt', onclick: () => copyText(`Add me in Realm of Loner: ${FRIENDS.link(st.code)}`, 'Link copied. Paste it to your friend.') }, 'Copy link')));
    if (!v) { b.append(friendNote(FRIENDS.signedIn() ? 'Loading your friends…' : 'Connecting…'), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: friendsSignIn }, 'Reconnect'))); friendsFooter(b); return; }
    if (v.requests.length) {
      b.append(h('div', { class: 'sec-h' }, 'Friend requests', h('small', null, `${v.requests.length} waiting`))); // not Chat's Requests (#398)
      const list = h('div', { class: 'list' });
      for (const r of v.requests) {
        const busy = (btn, p) => { btn.disabled = true; p.catch(friendErr); };
        const yes = h('button', { class: 'btn', onclick: () => busy(yes, FRIENDS.accept(r.from).then(() => toast(`You and ${r.name} are friends now.`, true))) }, 'Accept');
        const no = h('button', { class: 'btn alt', onclick: () => busy(no, FRIENDS.decline(r.from)) }, 'Decline');
        list.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, (r.name || '?')[0]), h('div', { class: 't' }, h('b', { class: 'cls-' + r.cls }, r.name), h('small', null, `Level ${r.level} ${(D.CLASSES[r.cls] || { name: '' }).name}`), h('div', { class: 'btn-row', style: { marginTop: '6px' } }, yes, no)))); // buttons under the name, so it isn't cut at 375 px (#401)
      }
      b.append(list);
    }
    const sent = v.sent.filter((s) => !v.friends.some((f) => f.uid === s.uid));
    if (sent.length) {
      b.append(h('div', { class: 'sec-h' }, 'Sent', h('small', null, 'waiting for them to accept')));
      const list = h('div', { class: 'list' });
      for (const s of sent) list.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, '?'), h('div', { class: 't' }, h('b', null, FRIENDS.showCode(s.code)), h('small', null, `sent ${agoText(s.at)}`)), h('div', { class: 'r' }, h('button', { class: 'btn alt', onclick: () => FRIENDS.cancel(s.uid).then(() => ui.sheetFn()).catch(friendErr) }, 'Cancel'))));
      b.append(list);
    }
    const online = v.friends.filter((f) => f.online).length;
    b.append(h('div', { class: 'sec-h' }, 'Friends', h('small', null, v.friends.length ? `${online}/${v.friends.length} online` : '')));
    if (!v.friends.length) b.append(friendNote('No friends yet. Send your code to someone, or add theirs.'));
    else {
      const list = h('div', { class: 'list' });
      for (const f of v.friends) {
        const c = friendChars(f)[0];
        list.append(h('button', { class: 'row', onclick: () => openFriend(f.uid) },
          h('div', { class: 'ic' }, c ? charPortrait(c) : ''),
          h('div', { class: 't' }, h('b', { class: c ? 'cls-' + c.cls : '' }, h('span', { class: 'fr-dot' + (f.online ? ' on' : '') }), c ? c.name : 'A friend'), h('small', { style: { whiteSpace: 'normal' } }, friendStatus(f))), h('div')));
      }
      b.append(list);
    }
    // what friends see of each of your characters on this device
    b.append(h('div', { class: 'sec-h' }, 'My sharing', h('small', null, 'what your friends see')));
    const mine = h('div', { class: 'list' });
    for (const ch of G.characters()) {
      const S = G.S && G.S.id === ch.id ? G.S : G.readSave(ch.id), on = FRIENDS.shared(S);
      mine.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('portrait', { cls: ch.cls, race: ch.race || 'human', gender: ch.gender || 'm', skin: +ch.skin || 0, hair: +ch.hair || 0 }))), h('div', { class: 't' }, h('b', { class: 'cls-' + ch.cls }, ch.name), h('small', null, `Level ${ch.level} ${raceClass(ch)}`)),
        h('div', { class: 'r' }, h('button', { class: 'chip' + (on ? ' gold' : ''), onclick: () => FRIENDS.setShared(ch.id, !on).then(() => ui.sheetFn()) }, on ? 'Shared' : 'Hidden'))));
    }
    b.append(mine, friendNote('Hidden characters, and where you are while you play one, stay private. The switch travels with the character in cloud save.'));
    friendsFooter(b);
  }
  function friendsSignIn() { FRIENDS.signIn().then(() => { friendsStop(); friendsStart(); if (ui.sheetFn) ui.sheetFn(); }).catch(friendErr); } // straight from the tap
  function friendsFooter(b) {
    b.append(h('div', { class: 'btn-row', style: { marginTop: '14px' } },
      h('button', { class: 'btn alt', onclick: () => showDialog([h('h3', null, 'Turn off Friends?'),
        h('p', null, 'Your profile, online status and sent requests are deleted from Firebase, and friends see you as "Friends turned off". Your friends and your code are kept, so turning it on again brings everything back. With cloud save on, Friends turns off on your other devices too.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); FRIENDS.turnOff().then(() => { friendsStop(); friendsShare(); toast('Friends is off.', true); ui.sheetFn(); }).catch(friendErr); } }, 'Turn off'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))]) }, 'Turn off Friends'),
      h('button', { class: 'btn alt', onclick: () => showDialog([h('h3', null, 'Delete your Friends data?'),
        h('p', null, 'Everything Friends keeps about you is deleted: your profile, status, code, requests and every friendship (you leave your friends\' lists too). This cannot be undone; to be friends again, you would add each other again.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', style: { background: '#a01010' }, onclick: () => { closeDialog(); FRIENDS.deleteAll().then(() => { friendsStop(); friendsShare(); toast('Your Friends data is deleted.', true); ui.sheetFn(); }).catch(friendErr); } }, 'Delete'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))]) }, 'Delete my Friends data')),
      privacyLink('How Friends handles your data'));
  }
  // a friend's profile: every character they share; tap one for its gear
  function openFriend(uid) {
    const find = () => fw.view && fw.view.friends.find((x) => x.uid === uid);
    const f0 = find(), c0 = f0 && friendChars(f0)[0];
    openSheet('friend', c0 ? c0.name : 'Friend', 'Friend', (b) => {
      const f = find();
      if (!f) { b.append(friendNote('You are no longer friends.')); return; }
      b.append(h('p', { class: 'ai-note', style: { margin: '0 0 6px' } }, h('span', { class: 'fr-dot' + (f.online ? ' on' : '') }), friendStatus(f)));
      const chars = friendChars(f);
      if (!f.profile) b.append(friendNote('They have turned Friends off, so there is nothing to show for now.'));
      else if (!chars.length) b.append(friendNote('They are not sharing any characters right now.'));
      const list = h('div', { class: 'list' });
      for (const c of chars) {
        const extra = [c.guild ? `<${c.guild.name}>${c.guild.rank ? ' ' + c.guild.rank : ''}` : null, c.role ? ({ tank: 'Tank', healer: 'Healer', dps: 'Damage' }[c.role] || c.role) : null].filter(Boolean).join(' · ');
        list.append(h('button', { class: 'row', onclick: () => openFriendChar(uid, c.id) },
          h('div', { class: 'ic' }, charPortrait(c)),
          h('div', { class: 't' }, h('b', { class: 'cls-' + c.cls }, friendTitle(c)), h('small', { style: { whiteSpace: 'normal' } }, charLine(c) + (extra ? ' · ' + extra : ''))), h('div', { class: 'r' }, f.online && f.char === c.id ? 'playing' : '')));
      }
      b.append(list);
      const rm = h('button', { class: 'btn alt', onclick: () => showDialog([h('h3', null, 'Remove this friend?'), h('p', null, 'You leave each other\'s lists. To be friends again, one of you sends a new request.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); rm.disabled = true; FRIENDS.remove(uid).then(() => { toast('Removed.', true); closeSheet(); openSocial('friends'); }).catch(friendErr); } }, 'Remove'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))]) }, 'Remove friend');
      b.append(h('div', { class: 'btn-row', style: { marginTop: '14px' } }, rm));
    });
  }
  function friendTitle(c) {
    const t = c.title && D.TITLES.find((x) => x.id === c.title);
    if (!t) return c.name;
    const horde = (D.RACES[c.race] || {}).faction === 'horde';
    return (horde && t.horde ? t.horde : t.name).replace('%s', c.name);
  }
  // one of a friend's characters: gear (like your own Hero screen, read-only), talents, professions
  function openFriendChar(uid, id) {
    const get = () => { const f = fw.view && fw.view.friends.find((x) => x.uid === uid); return f && f.profile && f.profile.chars && f.profile.chars[id] ? Object.assign({ id }, f.profile.chars[id]) : null; };
    const c0 = get();
    openSheet('friendchar', c0 ? friendTitle(c0) : 'Character', c0 ? charLine(c0) : '', (b) => {
      const c = get();
      if (!c) { b.append(friendNote('This character is no longer shared.')); return; }
      const who = { level: c.level, equip: {} };
      for (const slot in c.gear || {}) { const it = FRIENDS.item(c.gear[slot]); if (it) who.equip[slot] = it; }
      const facts = [c.guild ? `<${c.guild.name}>${c.guild.rank ? ', ' + c.guild.rank : ''}` : null, c.role ? 'Plays as ' + ({ tank: 'tank', healer: 'healer', dps: 'damage' }[c.role] || c.role) : null, c.mounts ? `${c.mounts} mount${c.mounts > 1 ? 's' : ''}` : null].filter(Boolean);
      if (facts.length) b.append(h('p', { class: 'ai-note', style: { margin: '0 0 6px' } }, facts.join(' · ')));
      const trees = D.TALENTS[c.cls] || [];
      const spent = trees.map((tr) => tr.talents.reduce((n, t) => n + ((c.talents || {})[t.id] || 0), 0));
      if (spent.some((n) => n > 0)) b.append(h('div', { class: 'sec-h' }, 'Talents', h('small', null, spent.join(' / '))), friendNote(trees.map((tr, i) => `${tr.name} ${spent[i]}`).join(' · ')));
      const profs = Object.entries(c.profs || {}).filter(([k]) => D.PROFESSIONS[k]);
      if (profs.length) b.append(h('div', { class: 'sec-h' }, 'Professions'), friendNote(profs.map(([k, n]) => `${D.PROFESSIONS[k].name} ${n}`).join(' · ')));
      b.append(h('div', { class: 'sec-h' }, 'Equipment', h('small', null, 'tap to inspect')));
      const gear = h('div', { class: 'gear' });
      for (const slot of D.GEAR_SLOTS) {
        const g = (c.gear || {})[slot], it = FRIENDS.item(g);
        gear.append(h('button', { class: 'row' + (it ? '' : ' off'), onclick: () => { if (it) showDialog(itemTip(it, null, who), true); else if (g) toast('Update the game to see this item.'); } },
          h('div', { class: 'ic' }, it ? img(art('icon', it.icon)) : ''),
          h('div', { class: 't' }, h('b', { class: it ? 'q' + it.q : '' }, it ? it.name : g ? 'Unknown item' : 'Empty', it ? finName(it) : null), h('small', null, D.SLOT_LABEL[slot])), h('div')));
      }
      b.append(gear);
    });
  }

  // ---------- the inbox (#258): letters about your auctions, read anywhere; an expired auction's item is taken at a
  // town mailbox. The envelope by the gold has a dot while anything is unread; opening the inbox reads them all.
  const MAIL_SVG = '<svg viewBox="0 0 20 14" width="18" height="13" aria-hidden="true"><rect x="1" y="1" width="18" height="12" rx="1.5" fill="#d8c8a4" stroke="#3a2a14" stroke-width="1.4"/><path d="M1.6,1.8 L10,8 L18.4,1.8" fill="none" stroke="#3a2a14" stroke-width="1.4"/></svg>';
  function mailDot() { if (els.pMail && G.S) els.pMail.classList.toggle('unread', G.mailUnread() > 0); }
  function openMail() {
    const fresh = new Set(G.mail().filter((m) => !m.read).map((m) => m.id));
    G.mailReadAll(); if (ui.pages) ui.pages.mail = 0; // opens on the newest
    openSheet('mail', 'Mail', ' ', (b, title) => { // ' ': the subtitle is set below, as it changes
      const L = G.mail().slice().reverse(), here = G.mailboxHere(), waiting = L.filter(G.mailWaiting).length;
      title.querySelector('small').textContent = here ? 'A mailbox is here' : waiting ? 'Items are taken at a mailbox, in any town' : `Letters: ${L.length}/${G.MAIL_KEEP}`;
      if (!L.length) { b.append(h('div', { class: 'people' }, 'No mail. Letters about your auctions arrive here.')); return; }
      // eight letters a page, so the screen never scrolls; one with an item still to take comes first, wherever it is
      const list = h('div', { class: 'list' }), pg = pageOf('mail', L.slice().sort((x, y) => !!G.mailWaiting(y) - !!G.mailWaiting(x)), 8);
      if (waiting) b.append(h('div', { class: 'sec-h' }, 'Letters', h('small', { class: 'tnum' }, `To take: ${waiting}`)));
      for (const m of pg.items) {
        if (m.kind === 'letter') { const row = h('button', { class: 'row', onclick: () => openLetter(m) }, h('div', { class: 'ic' }, img(abIcon('song_of_rest'))), h('div', { class: 't' }, h('b', null, m.title), h('small', null, `${m.from}, ${agoText(m.at)}`)), h('div', { class: 'r' }, '›')); if (fresh.has(m.id)) row.classList.add('mail-new'); list.append(row); continue; } // a letter (#256)
        const sub = (m.kind === 'sold' ? `Sold to ${m.buyer}, ` : m.kind === 'reward' ? `${m.gift ? 'Gift from ' + m.from : m.from + ' reward'}, ${m.taken ? 'taken' : 'waiting'}, ` : m.taken ? 'Expired, taken, ' : 'Expired, waiting, ') + agoText(m.at);
        const right = m.kind === 'sold' ? G.moneyText((m.got || 0) + (m.dep || 0)) : G.mailWaiting(m) && here ? 'Take' : '';
        const row = itemRow(m.item, m.n || 1, right, () => openLetter(m), sub);
        if (fresh.has(m.id)) row.classList.add('mail-new');
        list.append(row);
      }
      put(b, list, pg.bar);
    });
  }
  function openLetter(m) {
    if (m.kind === 'letter') return showDialog([h('h3', null, m.title), h('p', { class: 'dim' }, m.from), h('p', null, m.text),
      h('div', { class: 'btn-row' }, G.rehearsalOpen() && m.title === 'The Rehearsal' ? h('button', { class: 'btn', onclick: () => { const w = G.rehearse(); if (w) return toast(w); closeDialog(); closeSheet(); } }, 'Rehearse') : null,
        h('button', { class: 'btn alt', onclick: () => { G.mailDelete(m.id); closeDialog(); if (ui.sheetFn) ui.sheetFn(); } }, 'Delete'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Close'))], true);
    const rows = [h('h3', null, (m.kind === 'sold' ? 'Sold: ' : m.kind === 'reward' ? (m.gift ? 'Gift: ' : 'Reward: ') : 'Expired: ') + m.item.name + ((m.n || 1) > 1 ? ` ×${m.n}` : ''))];
    if (m.kind === 'sold') rows.push(h('p', null, `Bought by ${m.buyer}, ${agoText(m.at)}.`),
      h('p', { html: 'Received: ' + moneyHtml(m.got || 0, false, true) + ' after the 5% cut' + (m.dep ? ', plus ' + moneyHtml(m.dep, false, true) + ' deposit back' : '') + '.' }));
    else if (m.kind === 'reward') rows.push(h('p', null, `From ${m.from}${m.gift ? '' : ': your bags were full when it ended'}. ${m.taken ? 'You took it.' : 'It waits here until you take it.'}`));
    else rows.push(h('p', null, `Nobody bought it in a day. ${m.dep ? `The deposit of ${G.moneyText(m.dep)} was kept. ` : ''}${m.taken ? 'You took it back.' : 'It waits here until you take it.'}`));
    const btns = h('div', { class: 'btn-row' });
    if (G.mailWaiting(m)) {
      const why = G.mailTakeWhy(m);
      btns.append(h('button', Object.assign({ class: 'btn' + (why ? ' why' : '') }, why ? { 'aria-disabled': 'true' } : {}, { onclick: () => { if (why) return toast(why); G.mailTake(m.id); closeDialog(); if (ui.sheetFn) ui.sheetFn(); } }), 'Take'));
      if (why) rows.push(h('p', { class: 'ai-note' }, why));
    } else btns.append(h('button', { class: 'btn alt', onclick: () => { G.mailDelete(m.id); closeDialog(); if (ui.sheetFn) ui.sheetFn(); } }, 'Delete'));
    btns.append(h('button', { class: 'btn alt', onclick: closeDialog }, 'Close'));
    showDialog(rows.concat(btns), true);
  }

  // ---------- cloud save (cloud.js): an optional copy of every character in the player's own Google Drive
  const agoText = (ms) => (!ms ? 'never' : Date.now() - ms < 90000 ? 'just now' : fmtTime(Date.now() - ms).trim() + ' ago');
  const devName = (d) => (d === 'phone' ? 'your phone' : 'the browser');
  const cloudNote = (t) => h('p', { class: 'ai-note', style: { margin: 0 } }, t);
  function cloudError(e) {
    if (e && e.code === 'cancelled') return;
    toast((e && e.message) || 'Cloud save did not work. Try again.');
    if (ui.sheet === 'hero' && ui.sheetFn) ui.sheetFn();
  }
  // from a tap: make sure there is a Google token (may open Google's window), then run fn
  function withCloud(fn) { return CLOUD.token(true).then(fn).catch(cloudError); }
  function cloudSummary() {
    if (!CLOUD.available()) return 'Unavailable'; // a standard status word (#495)
    if (!CLOUD.on()) return 'Off';
    const st = CLOUD.state();
    if (st.lastError && st.lastError.code === 'auth') return 'Reconnect';
    return st.lastBackup ? 'On · ' + agoText(st.lastBackup) : 'On';
  }
  function cloudKids() {
    if (!CLOUD.available()) return [cloudNote(CLOUD.why === 'play' ? 'Cloud save needs Google Play services, which this phone does not have. Save codes (below) work everywhere.'
      : UPD.inApp() ? 'Cloud save needs the newest version of the app. Save codes (below) work in the meantime.' : (CLOUD.webOk && CLOUD.webOk() ? `Cloud save works on the game's own page, ${UPD.WEB}. Save codes (below) work everywhere.` : 'Cloud save isn\'t available in this version of the game. Save codes (below) move your characters to another device or version.'))];
    CLOUD.prepare(); // load Google's script now, so a tap can open its window straight away
    const testing = CLOUD.TESTING ? cloudNote('Testing: only invited Google accounts can sign in for now.') : null;
    const refresh = () => { if (ui.sheetFn) ui.sheetFn(); };
    if (!CLOUD.on()) return [cloudNote('Keep a copy of your characters in your own Google Drive, so you can pick them up on another phone or in a browser. Optional: the game works the same without it.'), testing,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => cloudSignIn(refresh) }, 'Sign in with Google')), privacyLink('How cloud save handles your data')];
    const st = CLOUD.state(), expired = st.lastError && st.lastError.code === 'auth';
    const status = expired ? 'The Google sign-in ran out. Tap Reconnect to carry on backing up.'
      : `Signed in · last backup ${agoText(st.lastBackup)}${st.lastBackup ? ` (this ${CLOUD.device()})` : ''}.` + (st.lastError ? ` Last try: ${st.lastError.message}` : '');
    return [cloudNote(status), testing,
      h('div', { class: 'btn-row' },
        expired ? h('button', { class: 'btn', onclick: () => withCloud(() => cloudBackupAll(refresh)) }, 'Reconnect') : null,
        h('button', { class: 'btn alt', onclick: () => withCloud(() => cloudBackupAll(refresh)) }, 'Back up now'),
        h('button', { class: 'btn alt', onclick: () => openRestore(refresh) }, 'Restore…'),
        h('button', { class: 'btn alt', onclick: () => { CLOUD.signOut(); toast('Signed out on this device. Your characters and their cloud copies stay.', true); refresh(); } }, 'Sign out')),
      cloudNote('Saves go only to a hidden folder in your own Google Drive that only this game can see. Backups also happen by themselves while you play.'), privacyLink('How cloud save handles your data')];
  }
  function cloudSignIn(after) { CLOUD.signIn().then(() => cloudSignedIn(after)).catch(cloudError); }
  // once signed in: back everything up, and offer characters from another device straight away
  async function cloudSignedIn(after, msg) {
    const cl = await CLOUD.list();
    await cloudBackupAll(null, true);
    toast(msg || 'Signed in. Your characters are backed up.', true);
    if (after) after();
    if (cl.some((c) => !G.readSave(c.id))) openRestore(after);
  }
  // Back up now: every character; each conflict is asked about in turn
  async function cloudBackupAll(after, quiet) {
    const conflicts = await CLOUD.backupAll();
    const next = () => { const r = conflicts.shift(); if (r) askConflict(r, next); else { if (!quiet) toast('Backed up to Google Drive.', true); if (after) after(); } };
    next();
  }
  // Two different saves for one character: this device's, the cloud's, or both (the cloud's becomes its own character)
  function askConflict(r, after) {
    const L = r.local, C = r.cloud, playing = G.S && G.S.id === L.id;
    const pick = (choice) => { closeDialog();
      CLOUD.resolve(L.id, choice).then((x) => {
        if (x.what === 'both') toast(`Kept both: the cloud's ${x.copy.name} is now a separate character.`, true);
        if (playing && (!G.S || G.S.id !== L.id)) enterNow(L.id); // the one being played was replaced: open it again
      }).catch(cloudError).finally(() => { if (after) after(); });
    };
    const side = (lvl, xp, played) => `level ${lvl} (${Math.round(xp).toLocaleString()} XP into it), ${fmtTime(played * 1000).trim()} played in all`;
    showDialog([h('h3', null, `Two different saves for ${L.name}`),
      h('p', null, h('b', null, `This ${CLOUD.device()}: `), `${side(L.level, L.xp, L.played)}; last played ${agoText(L.at)}.`),
      h('p', null, h('b', null, `Google Drive (from ${devName(C.dev)}): `), `${side(C.level, C.xp || 0, C.played)}; saved ${agoText(C.at)}.`),
      cloudNote('Keep both makes the Drive one a separate character, so nothing is lost.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => pick('local') }, `Keep this ${CLOUD.device()}'s`),
        h('button', { class: 'btn alt', onclick: () => pick('cloud') }, 'Keep the Drive one'),
        h('button', { class: 'btn alt', onclick: () => pick('both') }, 'Keep both'))]);
  }
  // Restore: the characters in the player's Drive; signs in first when needed
  function openRestore(after) {
    showDialog([h('h3', null, 'Restore from Google Drive'), h('p', null, 'Looking in your Drive…')], true);
    const first = CLOUD.on() ? CLOUD.token(true) : CLOUD.signIn();
    first.then(() => CLOUD.list()).then((cl) => {
      const rows = h('div', { class: 'list' });
      const fresh = cl.filter((c) => !G.readSave(c.id));
      const done = (res) => {
        const pending = res.filter((x) => x.what === 'conflict'); const got = res.filter((x) => x.what === 'restored' || x.what === 'pulled');
        const next = () => { const r = pending.shift(); if (r) askConflict(r, next); else { if (got.length) toast(`Restored ${got.map((x) => x.local.name).join(', ')}.`, true); if (after) after(); } };
        closeDialog(); next();
      };
      for (const c of cl) {
        const have = !!G.readSave(c.id), cn = D.CLASSES[c.cls] ? D.CLASSES[c.cls].name : c.cls;
        rows.append(h('div', { class: 'row' },
          h('div', { class: 'ic' }, img(art('portrait', { cls: c.cls, race: c.race || 'human', gender: c.look[0] || 'm', skin: +c.look[1] || 0, hair: +c.look[2] || 0 }))),
          h('div', { class: 't' }, h('b', { class: 'cls-' + c.cls }, c.name), h('small', { style: { whiteSpace: 'normal' } }, `Level ${c.level} ${cn} · saved ${agoText(c.at)} from ${devName(c.dev)}${have ? ' · already on this device' : ''}`)),
          h('button', { class: 'btn alt', onclick: () => CLOUD.restore([c.id]).then(done).catch(cloudError) }, have ? 'Check' : 'Restore')));
      }
      if (!cl.length) rows.append(h('div', { class: 'people' }, 'Nothing in your Drive yet. Characters appear here after their first backup.'));
      showDialog([h('h3', null, 'Restore from Google Drive'), rows,
        fresh.length > 1 ? h('button', { class: 'btn wide', onclick: () => CLOUD.restore(fresh.map((c) => c.id)).then(done).catch(cloudError) }, `Restore all ${fresh.length} new`) : null,
        h('button', { class: 'btn alt wide', onclick: () => { closeDialog(); if (after) after(); } }, 'Close')], true);
    }).catch((e) => { closeDialog(); cloudError(e); });
  }
  // (signed-out players never load Google's script until they tap this, so nobody contacts Google without asking to)
  const restoreButton = (after) => (window.CLOUD && CLOUD.available() ? h('button', { class: 'btn alt', onclick: () => openRestore(after) }, 'Restore from Google Drive') : null);
  function exportSave() {
    const ta = h('textarea', { readonly: true, style: { width: '100%', height: '120px', background: '#0c0906', color: 'var(--text)', border: '1px solid #5c4526', fontSize: '12px' } });
    const note = h('p', { class: 'ai-note', style: { margin: 0 } }, 'Preparing your code...');
    const copy = h('button', { class: 'btn', disabled: true }, 'Copy');
    // the same code as a file: shared through Android's share sheet in the app, downloaded in a browser
    const file = h('button', { class: 'btn alt', disabled: true }, window.SAVEFILE && SAVEFILE.inApp() ? 'Share file' : 'Save file');
    showDialog([h('h3', null, 'Save code'), h('p', null, 'Keep this somewhere safe, or send it to yourself. Load it back with Load save code, in the app or a browser. A file is the safest way to send it.'), ta, note,
      h('div', { class: 'btn-row' }, copy, window.SAVEFILE ? file : null), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Close')]);
    G.exportSave().then((code) => {
      ta.value = code; copy.disabled = false; file.disabled = false;
      const P = G.S.player, name = `${P.name}-level${P.level}.azsave`;
      file.onclick = () => SAVEFILE.save(name, code).then(() => { if (!SAVEFILE.inApp()) toast(`Saved ${name}`, true); }, (e) => toast('Could not save the file: ' + ((e && e.message) || 'error')));
      note.textContent = `${code.length.toLocaleString()} characters. Copy all of it.`;
      copy.onclick = () => { ta.select(); try { navigator.clipboard.writeText(code).then(() => toast('Copied', true), () => { document.execCommand('copy'); toast('Copied', true); }); } catch (e) { document.execCommand('copy'); } };
    }, () => { note.textContent = 'Could not make a code on this device.'; });
  }
  function importSave() {
    const ta = h('textarea', { style: { width: '100%', height: '120px', background: '#0c0906', color: 'var(--text)', border: '1px solid #5c4526', fontSize: '12px' }, placeholder: 'Paste your save code' });
    const err = h('p', { style: { color: '#ff6a5a' } });
    const doLoad = async () => {
      load.disabled = true; err.textContent = '';
      try { const id = await G.importSave(ta.value); closeDialog(); closeSheet(); enter(id); toast('Save loaded as a new character', true); }
      catch (e) { err.textContent = (e && e.message) || 'That code did not work. Copy the whole code and try again.'; load.disabled = false; }
    };
    const load = h('button', { class: 'btn', onclick: doLoad }, 'Load');
    const fromFile = window.SAVEFILE ? h('button', { class: 'btn alt', onclick: () => {
      err.textContent = '';
      SAVEFILE.pick().then((text) => { if (text == null) return; ta.value = text; doLoad(); }, (e) => { err.textContent = 'Could not read that file: ' + ((e && e.message) || 'error'); });
    } }, 'Load from file') : null;
    showDialog([h('h3', null, 'Load save code'), h('p', null, 'Paste a code, or pick a save file, from Hero → Settings → Copy save code in the app or another browser. It is added as a new character; your others stay.'), ta, err,
      h('div', { class: 'btn-row' }, load, fromFile), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Cancel')]);
  }
  function confirmDelete() {
    showDialog([h('h3', null, 'Delete ' + G.S.player.name + '?'), h('p', null, 'Your character, gear and quests are gone for good. Copy your save code first if you might want it back.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { G.wipeSave(); closeDialog(); closeSheet(); showCreate(); } }, 'Delete'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Keep'))]);
  }

  // ---------- social: group finder, chat, news, guild
  function openSocial(tab) {
    ui.socialTab = tab || ui.socialTab || 'group';
    openSheet('social', 'Social', `${D.REALM} · ${B.onlineCount(G.S, new Date())} players online`, (b) => {
      const tabs = h('div', { class: 'tabbar so-tabs', role: 'tablist', style: { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' } }); // five equal tabs that always fit a phone
      for (const [k, label] of [['group', 'Groups'], ['chat', 'Chat'], ['news', 'News'], ['guild', 'Guild'], ['friends', 'Friends']]) tabs.append(h('button', { class: (ui.socialTab === k ? 'on' : '') + (k === 'friends' && friendsWaiting() ? ' dot' : ''), role: 'tab', 'aria-selected': String(ui.socialTab === k), onclick: () => { ui.socialTab = k; ui.sheetFn(); ui.sheetBody.scrollTop = k === 'chat' ? ui.sheetBody.scrollHeight : 0; } }, label));
      // pinned, so you can switch tabs even when the chat is scrolled to the newest line
      ui.socialHead = h('div', { class: 'sheet-stick' }, tabs);
      b.append(ui.socialHead);
      if (ui.socialTab === 'group') groupTab(b);
      else if (ui.socialTab === 'chat') chatTab(b);
      else if (ui.socialTab === 'news') newsTab(b);
      else if (ui.socialTab === 'friends') friendsTab(b);
      else guildTab(b);
    });
  }
  // ---- the Group Finder (v10): role and queue first, then For You and one tab per kind (Dungeons, Raids, Wanted).
  // For You holds only what you can do now; each kind tab folds what is still to come and what you have outlevelled.
  const actKind = (A) => (A.bg ? 'pvp' : (A.size || 5) > 5 ? 'raid' : A.dungeon ? 'dungeon' : 'wanted');
  const KIND_LABEL = { dungeon: 'Dungeon', raid: 'Raid', wanted: 'Wanted', pvp: 'Battleground' };
  // an Omen as a chip: tap it for its rule (v10.4; never how to beat it)
  function omenChip(k, lvl) {
    const O = window.TRIALS.OMENS[k];
    return h('button', { class: 'chip', onclick: () => showDialog([h('h3', null, `Omen: ${O.name}`), h('p', null, O.rule), h('p', { class: 'ai-note' }, `From Trial ${window.TRIALS.TIER_LVL[O.tier]}. Changes on the 1st, 8th, 15th and 22nd.`), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Got it'))], true) }, O.name, lvl ? h('small', null, `from ${lvl}`) : null);
  }
  // ---------- Trials (v10.4): this month's 8 dungeons, rating and realm rank, the weekly goal; a row opens a level picker
  const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function trialsTab(b) {
    const S = G.S, P = S.player, T = window.TRIALS, k = T.season(new Date());
    const note = (t) => h('p', { class: 'ai-note', style: { margin: '4px 0' } }, t);
    if (!T.open(k)) { b.append(note(`Trials begin on 1 ${T.name(0)}. Every dungeon comes back at level ${D.LEVEL_CAP}, harder at each Trial level, with a new mix every month.`)); return; }
    const pre = k === -1 ? note(`The Preseason: a trial run until ${T.name(0)} begins at midnight. It counts in your history, but gives no rank title.`) : null;
    const picks = G.trialPicks();
    if (P.level < D.LEVEL_CAP) {
      b.append(h('div', { class: 'sec-h' }, `${T.name(k)} Trials`, h('small', null, `opens at level ${D.LEVEL_CAP}`)), note(`At level ${D.LEVEL_CAP}, this month's dungeons come back as Trials: ${picks.map((a) => D.ACTIVITIES[a].name).join(', ')}.`));
      return;
    }
    const Rec = G.trials(), rating = G.trialRating(), board = G.trialBoard(), wk = Rec.week && Rec.week.id === T.period(new Date()).id ? Rec.week : { n: 0, paid: false }, days = T.daysLeft();
    if (pre) b.append(pre);
    b.append(factLine(['Rating', rating], ['Realm rank', `${board.rank}/${board.of}`], ['This week', wk.paid ? 'Done' : `${Math.min(4, wk.n)}/4`, wk.paid ? 'ok' : ''], ['Ends in', k === -1 ? T.name(0) : `${days} day${days === 1 ? '' : 's'}`]));
    const weekOmens = T.omensFor(T.period(new Date()).id);
    b.append(h('div', { class: 'so-more' }, weekOmens.length ? h('button', { class: 'chip', onclick: () => openOmens(weekOmens) }, `Omens (${weekOmens.length})`) : null,
      h('button', { class: 'chip', onclick: () => openTrialRewards() }, 'Rewards'), h('button', { class: 'chip', onclick: () => openTrialBoard() }, 'Ranking'), h('button', { class: 'chip', onclick: () => openTrialHistory() }, 'History')));
    for (const act of picks) {
      const A = D.ACTIVITIES[act], best = Rec.best[act], why = G.trialBlock(act), max = G.trialMax(act), queued = S.queue && S.queue.act === act && S.queue.trial;
      b.append(h('div', { class: 'row gf-row so-row tap' + (why ? ' gf-locked' : '') + (queued ? ' gf-queued' : ''), onclick: (e) => { if (e.target.closest('button')) return; if (why) toast(why); else openTrialBriefing(act); } },
        actPic(A),
        h('div', { class: 't' }, h('b', null, A.name), h('small', null, why || (best ? `Best: Trial ${best.lvl}, ${best.timed ? 'in time' : 'over par'}` : 'Not tried yet'))),
        queued ? h('button', { class: 'chip', onclick: () => { G.leaveQueue(); ui.sheetFn(); } }, 'Leave')
          : S.queue && !why ? queuedChip() : h('button', { class: 'chip gold', disabled: !!why, onclick: () => openTrialBriefing(act) }, `Trial ${max}`)));
    }
  }
  // this week's Omens with their rules, in one place
  function openOmens(list) {
    const T = window.TRIALS;
    showDialog([h('h3', null, 'Omens'), h('p', { class: 'ai-note' }, `Extra rules until ${G.whenText(G.nextChange('omens'))}.`),
      ...list.map((o) => h('div', { class: 'so-omen' }, h('b', null, T.OMENS[o].name, h('small', null, `from Trial ${T.TIER_LVL[T.OMENS[o].tier]}`)), h('span', null, T.OMENS[o].rule))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true);
  }
  // facts side by side in one line: label over value
  function factLine(...facts) {
    return h('div', { class: 'so-facts' }, ...facts.filter(Boolean).map(([l, v, cls]) => h('div', null, h('small', null, l), h('b', { class: 'tnum ' + (cls || '') }, v))));
  }
  // what Trials pay (v10.7 the Trialsworn set, the month's cloak, the first year), and how levels and Omens work
  function openTrialRewards() {
    const T = window.TRIALS, k = T.season(new Date()), got = G.account().trialsworn || {}, TS = D.TRIALSWORN, looks = new Set(G.account().looks || []);
    const line = (l, v, ok) => h('div', { class: 'ai-row' }, h('span', null, l), h('b', { class: ok ? 'gold' : '' }, ok ? 'Owned' : v));
    const part = (x, label) => line(label, `Trial ${TS[x].lvl} in time`, got[x]);
    const mc = k >= 0 ? G.monthCloak(k) : null, ids = G.yearCloaks('year1'), n1 = ids.filter((i) => looks.has(D.ITEMS[i].look.join(':'))).length;
    showDialog([modeMark('trials', 'Trials') || h('h3', null, 'Trials'),
      h('div', { class: 'sec-h' }, 'Trialsworn set', h('small', null, 'for all your characters')),
      h('div', { class: 'ai-box' }, part('cloak', 'Cloak'), part('weapons', 'Weapon looks'), part('mount', 'Charger'), part('t15', 'Glowing set'), part('t20', 'Radiant set')),
      h('div', { class: 'sec-h' }, 'Cloaks'),
      h('div', { class: 'ai-box' }, k < 0 ? line('Preseason', 'No monthly cloak')
        : mc ? line(mc.name, 'Trial 10 in time', looks.has(mc.look.join(':')))
          : h('div', { class: 'ai-row' }, h('span', null, 'This month, Trial 10 in time'), h('b', null, (got.monthPaid || []).includes(k) ? 'Taken' : `${G.MONTH_FALLBACK_MARKS} Mentor Marks`)),
        line(`${D.MOUNTS.trialsworn_year1.name}: all first-year cloaks`, `${n1}/${ids.length}`, got.year1)),
      h('div', { class: 'sec-h' }, 'Mentor Marks'),
      h('div', { class: 'ai-box' }, h('div', { class: 'ai-row' }, h('span', null, 'Each clear'), h('b', null, '5 + the Trial level')), h('div', { class: 'ai-row' }, h('span', null, '4 a week at your best or higher'), h('b', null, '+25'))),
      h('p', { class: 'ai-note' }, 'Beat par to open the next level, or by a wide margin to open two. Omens are extra rules that change on the 1st, 8th, 15th and 22nd.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true);
  }
  // how a Trial level compares with a normal level-60 run: "−17% health and damage", "normal ...", "+23% ..."
  const trialStrength = (lvl) => { const d = Math.round((window.TRIALS.factor(lvl) - 1) * 100); return Math.abs(d) <= 2 ? 'normal health and damage' : `${d > 0 ? '+' : '−'}${Math.abs(d)}% health and damage`; };
  // The briefing (v10.4): everything about a dungeon, raid, Wanted target or Trial, so you can plan before you queue:
  // level and strength, par and bonuses, (Trials) this level's Omens, and every pull with each
  // enemy's health and hits, what the bosses do and what they drop.
  // an activity's picture: its last boss standing in its own room (the briefing and the group pop); null with neither
  function actHero(act, ...kids) {
    const A = D.ACTIVITIES[act], pl = (A.dungeon ? D.DUNGEONS[A.dungeon].pulls : A.pulls) || [], isBoss = (m) => D.MOBS[m].boss || m === A.boss;
    const last = [...pl].reverse().find((p) => p.mobs.some(isBoss)) || pl[pl.length - 1];
    const bossKey = last ? last.mobs.find(isBoss) || last.mobs[0] : A.boss;
    const scene = (last && last.scene) || (A.where && D.PLACES[A.where] && D.PLACES[A.where].scene) || (A.bg && D.BG[A.bg] && D.BG[A.bg].scene);
    return scene || bossKey ? h('div', { class: 'brief-hero' }, scene ? img(art('scene', scene), 'stage-bg') : null, h('div', { class: 'stage-shade' }), bossKey ? img(mobArt(bossKey), 'brief-boss') : null, ...kids) : null;
  }
  function openBriefing(act, trial, lvlIn) {
    const A = D.ACTIVITIES[act], Dg = A.dungeon ? D.DUNGEONS[A.dungeon] : null, T = window.TRIALS, kind = actKind(A);
    const max = trial ? G.trialMax(act) : 1;
    ui.trialLvl = trial ? Math.max(1, Math.min(max, lvlIn || max)) : 0;
    const sub = trial ? `Trial briefing · ${T.name(T.season(new Date()))}` : `${A.worldBoss ? 'World boss' : KIND_LABEL[kind]} briefing · ${A.size || 5} players`;
    if (!trial && !(Dg && Dg.hard && G.hardOpen(act))) ui.briefHard = false;
    openSheet('brief', A.name, sub, (b) => {
      const lvl = ui.trialLvl, P = G.S.player, om = trial ? T.active(lvl, new Date()) : [], f = trial ? T.factor(lvl) : 1;
      const hard = !trial && !!(Dg && Dg.hard) && !!ui.briefHard; // Hard raids (v10.7): Normal or Hard, chosen here
      if (!trial && Dg && Dg.hard) {
        const open = G.hardOpen(act);
        b.append(h('div', { class: 'chips', style: { justifyContent: 'center', margin: '0 0 8px' } },
          h('button', { class: 'chip' + (!hard ? ' gold' : ''), onclick: () => { ui.briefHard = false; ui.sheetFn(); } }, 'Normal'),
          h('button', { class: 'chip' + (hard ? ' gold' : '') + (open ? '' : ' off'), onclick: () => { if (!open) return toast(`Hard opens after a Normal clear at level ${D.LEVEL_CAP}.`); ui.briefHard = true; ui.sheetFn(); } }, open ? 'Hard' : 'Hard (clear Normal first)')));
      }
      const k = (n) => (n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1) + 'k' : String(Math.round(n)));
      const pulls = Dg ? Dg.pulls : A.pulls || [], mobLvl = trial ? D.LEVEL_CAP : null;
      if (trial) b.append(h('div', { class: 'btn-row', style: { alignItems: 'center', justifyContent: 'center', margin: '0 0 8px' } },
        h('button', { class: 'btn alt', disabled: lvl <= 1, onclick: () => { ui.trialLvl--; ui.sheetFn(); } }, '−'),
        h('b', { class: 'tnum', style: { fontSize: '20px', minWidth: '110px', textAlign: 'center' } }, `Trial ${lvl}`),
        h('button', { class: 'btn alt', disabled: lvl >= max, onclick: () => { ui.trialLvl++; ui.sheetFn(); } }, '+')));
      { // the hero (v10.21): the last boss standing in its own room, so you see where you are going; and what it drops
        const pl = Dg ? Dg.pulls : A.pulls || [];
        const hero = actHero(act, h('p', { class: 'brief-desc' }, A.desc || '')); if (hero) { if (trial || (Dg && Dg.raid)) hero.classList.add('low'); b.append(hero); }
        const drops = trial ? [] : [...new Set(pl.flatMap((p) => p.mobs.flatMap((m) => (D.MOBS[m].boss || m === A.boss) && D.MOBS[m].loot ? D.MOBS[m].loot : [])))].filter((id) => D.ITEMS[id] && G.canUseItem(D.ITEMS[id])), shown = drops.slice(0, 6), cells = (ids) => h('div', { class: 'brief-drops' }, ...ids.map((id) => { const it = G.copyItem(id); return itemCell(it, 1, { onTap: () => showItem(it), keep: true }); }));
        if (drops.length) b.append(h('div', { class: 'sec-h' }, 'Drops for you', drops.length > shown.length ? h('button', { class: 'chip', onclick: () => showDialog([h('h3', null, `Drops for you (${drops.length})`), cells(drops), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true) }, `See all ${drops.length}`) : h('small', null, 'tap one to see it')), cells(shown));
      }
      const rows = [];
      const row = (a, v) => rows.push(h('div', { class: 'ai-row' }, h('span', null, a), h('b', null, v)));
      if (trial) {
        const Rec = G.trials(), best = Rec.best[act];
        row('Enemies', `Level ${D.LEVEL_CAP}, ${trialStrength(lvl)}`); row('Par time', clockText(T.par(Dg, om)) + (om.includes('hasty') ? ' (Hasty)' : ''));
        row('Beat par', `opens Trial ${lvl + 1} (Trial ${lvl + 2} if 20% faster)`); row('Pays', `${5 + lvl} Mentor Marks`);
        row('Your best here', best ? `Trial ${best.lvl}, ${best.timed ? 'in time' : 'over par'}` : 'Not tried yet');
        // the Trial find (#22, #31): what you would actually get, with its Effect line and where it is from, tappable
        if (D.TRIAL_FIND && D.TRIAL_FIND[act]) { const fid = G.trialFindFor(act), fit = fid && G.copyItem(fid), F = fit && G.effectOf(fit), odds = `1 in ${Math.round(1 / D.TRIAL_FIND_CHANCE)}`;
          if (!fit) row('Beat it in time', `${odds} chance of ${5 + lvl} more Mentor Marks: you have every Trial find you can use this season`);
          else {
            rows.push(h('button', { class: 'ai-row', style: { textAlign: 'left', width: '100%' }, onclick: () => showItem(fit) }, h('span', null, 'Beat it in time'),
              h('b', null, `${odds} chance of `, h('span', { class: 'q' + fit.q }, fit.name))));
            if (F) rows.push(h('div', { class: 'eff', style: { fontSize: '13px' } }, `Effect: ${F.name}. ${F.desc(fit.lvl || 1, D.fxGrow(fit.fxScale, fit.effect))}`));
            const own = D.ITEMS[D.TRIAL_FIND[act]], fromAct = Object.keys(D.TRIAL_FIND).find((a) => D.TRIAL_FIND[a] === fid), from = fromAct ? D.ACTIVITIES[fromAct].name : fit.name;
            const why = fid === D.TRIAL_FIND[act] ? null : !G.canUseItem(own) ? `Your class can't use this dungeon's own find (${own.name}), so a timed run here can bring this one instead` : `You have this dungeon's own find (${own.name}), so a timed run here can bring this one instead`;
            if (why) rows.push(h('button', { class: 'ai-row', style: { textAlign: 'left', width: '100%' }, onclick: () => toast(`${why}: the find of ${from}.`, true) }, h('span', null, 'Find from ⓘ'), h('b', null, from)));
          } }
      } else {
        const cx = (P.codex || {})[act];
        row('Level', A.minLvl === A.maxLvl ? String(A.minLvl) : `${A.minLvl}–${A.maxLvl}${P.level > A.maxLvl ? ` (you are synced to ${A.maxLvl})` : ''}`);
        { const rn = !A.bg && G.recItemPower(act, false), mine = avgItemPower(P); /* what a careful group-finder player brings; yours in red below it */
          if (rn) { const rh = Dg && Dg.raid ? G.recItemPower(act, true) : null, low = mine != null && mine < rn;
            rows.push(h('button', { class: 'ai-row', style: { width: '100%', textAlign: 'left' }, onclick: () => toast(ITEM_POWER_HELP + ' Recommended: what a careful group finder player wears here.', true) }, h('span', null, 'Item Power ⓘ'),
              h('b', { class: 'tnum' }, `Recommended ${rn}${rh && rh !== rn ? ` · Hard ${rh}` : ''}`, mine != null ? h('span', { style: low ? { color: '#ff6a5a' } : null }, ` · You ${mine}`) : null))); } }
        if (A.bg) { const C = D.BG[A.bg], L = P.level;
          row('Teams', `${C.team} against ${C.team}, all at your level (${L})`); row('Banners', C.banners.map((x) => x[1]).join(', '));
          rows.push(h('button', { class: 'ai-row', style: { width: '100%', textAlign: 'left' }, onclick: () => showDialog([h('h3', null, 'How it works'), h('p', { style: { textAlign: 'left' } }, `each round your group (you and two) and the pair (two more) each go to a banner: where both teams meet they fight, an empty banner is taken, and they take the banners they reach alone`), h('p', { style: { textAlign: 'left' } }, 'Score: ' + `every banner you hold scores each round; first to ${C.win}, or the most after ${C.rounds} rounds`), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true) }, h('span', null, 'Score ⓘ'), h('b', null, `First to ${C.win}, or the most after ${C.rounds} rounds`)));
          row('Reward', `${Math.round((C.honor.base + C.honor.perLvl * L) * C.honor.win)} Honor for a win, ${Math.round(C.honor.base + C.honor.perLvl * L)} otherwise${L >= D.LEVEL_CAP ? `; ${C.marksAtCap.win} or ${C.marksAtCap.loss} Mentor Marks` : ''}`);
          const pv = G.pvpStats(); if (pv.bgPlayed) row('Your record', `${pv.bgWins || 0} wins in ${pv.bgPlayed}`); }
        if (Dg && G.par(Dg)) row('Par time', `${clockText(G.par(Dg))} · beat it: speed chest`);
        if (Dg) row('Flawless', 'bonus for no wipes');
        if (cx && cx.clears) row('Your record', `${cx.clears} clear${cx.clears > 1 ? 's' : ''}${cx.hard ? ` (${cx.hard} on Hard)` : ''}${cx.best ? ', best ' + clockText(cx.best) : ''}`);
        if (A.worldBoss) row('This week', G.worldBossLooted(act) ? `looted · a new world boss ${clockAt('week')}` : `its first kill drops its loot and ${G.WB_MARKS} Mentor Marks; after that, nothing · a new world boss ${clockAt('week')}`);
        if (G.isFeaturedDungeon(act)) row('Featured this week', `speed and no-wipe rewards ×${G.FD_MULT}; ${G.featuredDungeonClaimed() ? 'first-clear bonus taken' : `first clear: ${G.S.player.level >= D.LEVEL_CAP ? G.FD_MARKS + ' Mentor Marks' : 'gold and a green item'}`}`);
        if (Dg && Dg.raid && act === G.featuredRaid()) {
          const looks = G.raidLooksLeft(act).length;
          row('Featured this week', G.featuredClaimed() ? `bonus taken · a new raid is featured ${clockAt('week')}` : `first clear: +${G.FEATURED_MARKS} Mentor Marks${looks ? ' and a set look' : ''}`);
        }
        if (hard) {
          row('Hard', 'stronger, +1 mechanic per boss');
          rows.push(h('button', { class: 'ai-row', style: { width: '100%', textAlign: 'left' }, onclick: () => toast(`The first kill of each boss each week drops its items ${G.HARD_STEPS} upgrade steps up. After that, Normal items until Monday.`, true) }, h('span', null, 'Hard loot ⓘ'), h('b', null, `+${G.HARD_STEPS * Math.round(D.UPGRADE.step * 100)} Item Power, once a week per boss`)));
        }
      }
      b.append(h('div', { class: 'ai-box' }, ...rows));
      if (trial) {
        b.append(h(om.length ? 'button' : 'div', { class: 'row nav so-row', onclick: om.length ? () => openOmens(om) : null },
          h('div', { class: 't' }, h('b', null, om.length ? `Omens: ${om.length}` : 'Omens: none'), h('small', null, om.length ? om.map((o) => T.OMENS[o].name).join(', ') : `From Trial ${Math.min(...Object.values(T.TIER_LVL))}`)), om.length ? h('span', { class: 'nav-arr' }, '›') : null));
      }
      // every pull, with the numbers you will meet (a Trial's at the level picked, Omens included)
      const Bs = Dg ? G.runBase(Dg, hard, trial) : {}, tm = Bs.trashMult || { hp: 1, dmg: 1 }, bmu = Bs.bossMult || { hp: 1, dmg: 1 };
      const trash = { hp: (tm.hp || 1) * f, dmg: (tm.dmg || 1) * f }, boss = { hp: (bmu.hp || 1) * f * (om.includes('hardened') ? T.OMENS.hardened.hp : 1), dmg: (bmu.dmg || 1) * f }; // (Guarded and Enraging change fights, not numbers)
      const list = h('div', { class: 'list brief-pulls' });
      for (const p of pulls) {
        const counts = {}; for (const m of p.mobs) counts[m] = (counts[m] || 0) + 1;
        const fk3 = om.find((x) => x === 'warded' || x === 'vengeful' || x === 'sheltered'), fName = fk3 && p.mobs.length >= 2 ? D.MOBS[p.mobs[p.mobs.length - 1]].name : null;
        const lines = Object.entries(counts).map(([m, n]) => { const M = D.MOBS[m], L = mobLvl || (M.lvl ? M.lvl[1] : A.maxLvl), u2 = E.mobUnit(m, L, M.boss ? boss : trash); return `${n > 1 ? n + '× ' : ''}${M.name === p.label && n === 1 ? `Level ${L}` : `${M.name} (${L})`}: ${k(u2.maxHp)} health, hits for ${k(u2.dmg[0])}–${k(u2.dmg[1])}${fName === M.name ? (fk3 === 'warded' ? ' · the warden' : fk3 === 'sheltered' ? ' · sheltered' : ' · vengeance') : ''}`; });
        const bk = p.mobs.find((m) => D.MOBS[m].boss || m === A.boss), bm = bk ? D.MOBS[bk] : null; // a Wanted target is named on the activity
        const drops = bm && bm.loot && !trial ? bm.loot.filter((id) => D.ITEMS[id]) : [];
        // a boss row stays short: its numbers and one line of what the card holds; the card has the rest (v10.7)
        const bkeys = [...new Set(p.mobs.filter((m) => D.MOBS[m].boss || m === A.boss))];
        const unitOf = (key) => { const M = D.MOBS[key], u = E.mobUnit(key, mobLvl || (M.lvl ? M.lvl[1] : A.maxLvl), M.boss ? boss : trash); if (hard) u.hardX = G.hardExtra(act, key); else if (!trial && A.dungeon && G.normalExtra(act, key)) u.hardX = G.normalExtra(act, key); else if (A.extra && A.extra[key]) u.hardX = A.extra[key]; return u; };
        const abil = bkeys.flatMap((key) => E.specialRows(unitOf(key))), nHard = abil.filter((r) => r.hard).length;
        const summary = bkeys.length ? [abil.length ? `${abil.length} ${abil.length === 1 ? 'ability' : 'abilities'}` : 'no special abilities', nHard ? `${nHard} Hard` : '', drops.length ? `${drops.length} drops${drops.some((id) => D.ITEMS[id].effect) ? `, ${drops.filter((id) => D.ITEMS[id].effect).length} with an Effect` : ''}` : '', 'tap for details'].filter(Boolean).join(' · ') : null;
        list.append(h(bkeys.length ? 'button' : 'div', { class: 'row', onclick: bkeys.length ? () => openBossCard({ act, label: p.label || bm.name, keys: bkeys, unitOf, hard, drops }) : null }, h('div', { class: 'ic mob' }, img(mobArt(bk || p.mobs[0]))),
          h('div', { class: 't' }, h('b', null, p.label || D.MOBS[p.mobs[0]].name, bm ? h('span', { class: 'gf-kind k-raid', style: { marginLeft: '6px' } }, 'Boss') : null),
            ...lines.map((l) => h('small', { style: { whiteSpace: 'normal' } }, l)),
            summary ? h('small', { style: { whiteSpace: 'normal', color: 'var(--gold)' } }, summary) : null),
          bkeys.length ? h('div', { class: 'r' }, h('span', { class: 'nav-arr' }, '›')) : null));
      }
      if (pulls.length) b.append(...foldSec('brief.pulls', 'Pulls', `${pulls.length} in order${om.includes('swarming') ? ' · each +1 enemy (Swarming)' : ''} · bosses ${pulls.filter((p) => p.mobs.some((m) => D.MOBS[m].boss || m === A.boss)).length}`, [list], false));
      if (!trial && A.where && G.stormBlocks(A.where)) { const ch = G.stormChain(); // what lifts the storm (#288), one tap away
        b.append(h('button', { class: 'row nav so-row', onclick: () => showDialog([...stormSteps(), h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back')], true) }, h('div', { class: 't' }, h('b', null, 'To lift the storm'), h('small', null, `Steps done: ${ch.filter((x) => x.state === 'done').length}/${ch.length}`)), h('span', { class: 'nav-arr' }, '›'))); }
      const why = trial ? G.trialBlock(act) : G.activityBlock(act), queued = G.S.queue && G.S.queue.act === act;
      b.append(h('div', { class: 'btn-row brief-cta' }, queued
        ? h('button', { class: 'btn alt', onclick: () => { G.leaveQueue(); ui.sheetFn(); } }, 'Leave the queue')
        : G.S.queue && !why ? [h('button', { class: 'btn why', disabled: true }, `In queue for ${D.ACTIVITIES[G.S.queue.act].name}`), // queued for something else says so (#169)
          h('button', { class: 'btn alt', onclick: () => { G.leaveQueue(); ui.sheetFn(); } }, 'Leave the queue')]
        : h('button', { class: 'btn' + (why ? ' why' : ''), disabled: !!why, onclick: () => { if (trial ? G.queueTrial(act, ui.trialLvl) : (G.queueFor(act, hard ? { hard: true } : undefined), !!G.S.queue)) closeSheet(); } }, why ? (why === 'hidden' ? 'Only for the other faction' : why) : trial ? `Queue for Trial ${lvl}` : hard ? 'Queue for Hard' : 'Queue')));
      { const c = G.gearCondition(); if (c.broken && !queued) b.append(h('small', { class: 'gear-note' }, `Broken gear: ${c.broken} (no stats). Repair at a vendor.`)); } // before you queue (#551)
    });
  }
  // Veshmira's storm (#288): what lifts it, as facts: a Lair clear, or the quest chain step by step (giver, place, state),
  // with the way to the next giver
  const STORM_STATE = { done: 'Done', current: 'In your log', next: 'Next', ahead: '' };
  function stormSteps() {
    const P = G.S.player, ch = G.stormChain(), list = h('div', { class: 'list' });
    ch.forEach((s, i) => {
      const Q = D.QUESTS[s.q], N = D.NPCS[s.npc], pl = D.PLACES[s.place], here = P.place === s.place;
      const go = s.state === 'next' || s.state === 'current' ? h('button', { class: 'chip gold', onclick: () => { closeDialog(); if (here) openNpc(s.npc); else routeDialog(s.place); } }, here ? 'Talk' : 'Show the way') : null;
      list.append(h('div', { class: 'row' + (s.state === 'ahead' ? ' dim' : '') }, h('div', { class: 'ic step' }, String(i + 1)),
        h('div', { class: 't' }, h('b', { style: s.state === 'done' ? { color: 'var(--muted)' } : null }, Q.name), h('small', { style: { whiteSpace: 'normal' } }, `${N.name} · ${pl.name}, ${pl.zone}`)),
        h('div', { class: 'r' }, go || STORM_STATE[s.state])));
    });
    return [h('div', { class: 'sec-h', style: { marginTop: '12px' } }, 'To lift the storm', h('small', null, `${ch.filter((s) => s.state === 'done').length}/${ch.length}`)),
      h('p', { class: 'ai-note', style: { margin: '0 0 6px' } }, "Clear Veshmira's Lair, or hand in The Brood Mother at the end of this chain."), list];
  }
  // the boss card (v10.7): one boss (or both Twin Tides) in full: numbers, each ability as its own row (name, when, what,
  // Hard ones tagged), this week's Hard bonus and the drops as rows. Facts only (docs/design-mindset.md).
  function openBossCard(o) {
    const { act, label, keys, unitOf, hard, drops } = o, k = (n) => (n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1) + 'k' : String(Math.round(n)));
    openSheet('bosscard', label, hard ? 'Boss · Hard' : 'Boss', (b) => {
      for (const key of keys) {
        const M = D.MOBS[key], u = unitOf(key), rows = E.specialRows(u);
        b.append(h('div', { class: 'row' }, h('div', { class: 'ic mob' }, img(mobArt(key))), h('div', { class: 't' }, h('b', null, M.name), h('small', null, `Level ${u.level} · ${k(u.maxHp)} health · hits for ${k(u.dmg[0])}–${k(u.dmg[1])}`))));
        if (M.specialText) b.append(h('p', { class: 'ai-note', style: { fontStyle: 'italic', margin: '6px 2px' } }, `“${M.specialText}”`));
        b.append(h('div', { class: 'sec-h' }, keys.length > 1 ? `${M.short || M.name.split(' ')[0]}'s abilities` : 'Abilities', h('small', null, rows.length ? String(rows.length) : 'none')));
        if (!rows.length) b.append(h('p', { class: 'ai-note' }, 'No special abilities: only its normal attacks.'));
        else b.append(h('div', { class: 'list' }, ...rows.map((r) => h('div', { class: 'row nav' + (r.hard ? ' hard' : '') },
          h('div', { class: 't' }, h('b', null, r.name, r.hard ? h('span', { class: 'tag-hard' }, 'Hard') : null), h('small', { style: { whiteSpace: 'normal' } }, `${r.when}: ${r.what}`))))));
      }
      if (hard && G.S.player) b.append(h('div', { class: 'ai-box', style: { marginTop: '8px' } }, h('div', { class: 'ai-row' }, h('span', null, 'Hard bonus this week'), h('b', null, G.hardBonusLeft(act, keys[0]) ? `${G.HARD_STEPS} upgrade steps up (not taken yet)` : 'taken: Normal items until Monday'))));
      if (drops && drops.length) {
        b.append(h('div', { class: 'sec-h' }, 'Drops', h('small', null, `${drops.length <= 2 ? 'both drop' : `2 of ${drops.length} drop`} per kill · tap one`)));
        b.append(h('div', { class: 'list' }, ...drops.flatMap((id) => { const it = hard && G.hardBonusLeft(act, keys[0]) ? G.hardCopy(id) : G.copyItem(id), F = G.effectOf(it);
          return [itemRow(it, 1, '', () => showItem(it)), F ? h('div', { class: 'eff', style: { fontSize: '12px', margin: '-2px 4px 6px' } }, `Effect: ${F.name}. ${F.desc(it.lvl || 1, D.fxGrow(it.fxScale, it.effect))}`) : null]; }))); // the Effect line, to plan before a run (#23)
      }
    });
  }
  const openTrialBriefing = (act, lvl) => openBriefing(act, true, lvl);
  function trialDialog(act) {
    const A = D.ACTIVITIES[act], par = window.TRIALS.par(D.DUNGEONS[A.dungeon]), max = G.trialMax(act), T = window.TRIALS;
    let lvl = max;
    const draw = () => showDialog([h('h3', null, A.name),
      h('div', { class: 'btn-row', style: { alignItems: 'center', justifyContent: 'center' } },
        h('button', { class: 'btn alt', disabled: lvl <= 1, onclick: () => { lvl--; draw(); } }, '−'),
        h('b', { class: 'tnum', style: { fontSize: '20px', minWidth: '96px', textAlign: 'center' } }, `Trial ${lvl}`),
        h('button', { class: 'btn alt', disabled: lvl >= max, onclick: () => { lvl++; draw(); } }, '+')),
      h('p', null, `Enemies: level ${D.LEVEL_CAP}, ${trialStrength(lvl)}. Par ${clockText(par)}. Pays ${5 + lvl} Mentor Marks.`),
      (() => { const om = T.active(lvl, new Date()); return om.length ? h('div', { class: 'chips' }, h('small', { class: 'dim', style: { alignSelf: 'center' } }, 'Omens:'), ...om.map((k) => omenChip(k))) : h('p', { class: 'ai-note' }, `No Omens yet: they start at Trial ${Math.min(...Object.values(T.TIER_LVL))}.`); })(),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { closeDialog(); if (G.queueTrial(act, lvl)) ui.sheetFn && ui.sheetFn(); } }, 'Queue'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
    draw();
  }
  // the realm leaderboard: the top 10 and the players around you, never the whole realm
  function openTrialBoard() {
    const T = window.TRIALS, k = T.season(new Date());
    openSheet('trialboard', 'Realm leaderboard', `${T.name(k)} Trials`, (b) => {
      const bd = G.trialBoard(), list = h('div', { class: 'tb-list' }), tenth = bd.rows.find((r) => r.rank === 10), days = T.daysLeft();
      let prev = 0;
      for (const r of bd.rows) {
        if (prev === 10) list.append(h('div', { class: 'tb-cut' }, k === -1 ? 'Top 10' : 'Top 10 at month\'s end: a title')); /* the Preseason gives no title */
        if (prev && r.rank > prev + 1) list.append(h('div', { class: 'tb-gap', 'aria-hidden': 'true' }, '…'));
        const C = r.cls && D.CLASSES[r.cls];
        list.append(h('div', { class: 'tb-row' + (r.me ? ' me' : '') + (r.rank <= 3 ? ' top' : '') }, h('span', { class: 'tnum' }, r.rank), h('b', { style: { color: C ? C.color : 'var(--gold)' } }, r.me ? `${r.name} (you)` : r.name), h('small', null, C ? C.name : ''), h('em', { class: 'tnum' }, r.rating.toLocaleString('en-US'))));
        prev = r.rank;
      }
      put(b, factLine(['Your rank', `${bd.rank}/${bd.of}`], ['Rating', G.trialRating().toLocaleString('en-US')], ['10th place', tenth ? tenth.rating.toLocaleString('en-US') : '-'], ['Ends in', `${days} day${days === 1 ? '' : 's'}`]), list,
        h('div', { class: 'so-line tb-foot' }, h('span', null, 'The other names are simulated players.'), h('button', { class: 'sec-i', 'aria-label': 'About the leaderboard', onclick: () => showDialog([h('h3', null, 'Realm leaderboard'), h('p', null, 'Your rating adds up your best run in each of this month\'s Trials.'), h('p', null, 'Everyone else is a simulated player, and they climb all month. A new leaderboard starts each month.'), h('button', { class: 'btn', onclick: closeDialog }, 'Got it')], true) }, 'ⓘ')));
    });
  }
  function openTrialHistory() {
    openSheet('trialhistory', 'Trials history', 'Your past months', (b) => {
      const H = (G.trials().history || []);
      if (!H.length) { b.append(h('p', { class: 'ai-note' }, 'Your first month of Trials. When it ends, it is kept here.')); return; }
      const list = h('div', { class: 'list' });
      for (const x of H) list.append(h('div', { class: 'row' }, h('div', { class: 'ic' }, img(art('icon', 'journal'))),
        h('div', { class: 't' }, h('b', null, x.name), h('small', null, `Best Trial ${x.best} · rating ${x.rating}`)), h('div', { class: 'r tnum' }, `#${x.rank}`)));
      b.append(list);
    });
  }
  const ROLE_NAME = { tank: 'Tank', healer: 'Healer', dps: 'Damage' };
  function groupTab(b) {
    const S = G.S, P = S.player;
    if (S.run) { b.append(h('p', null, `You are in a group for ${B.midName(S.run.name)}.`), h('button', { class: 'btn alt wide', onclick: () => confirmLeaveGroup(() => ui.sheetFn && ui.sheetFn()) }, 'Leave group')); return; }
    // one line: your role, or what you are queued for (the role can't change while you queue)
    const roles = G.roles();
    b.append(S.queue ? h('div', { class: 'gf-queue' }, h('span', null, 'In queue: ', h('b', null, D.ACTIVITIES[S.queue.act].name + (S.queue.trial ? ` · Trial ${S.queue.trial}` : '')), S.queue.popped ? ' · Group ready' : ''),
      S.queue.popped ? h('button', { class: 'chip gold', onclick: () => showPop(S.queue) }, 'Open') : null, // the pop, if it was closed (#325); the button is the action, the status is the line (#397)
      h('button', { class: 'chip', onclick: () => { G.leaveQueue(); ui.sheetFn(); } }, 'Leave'))
      : h('div', { class: 'so-line' }, h('span', null, 'Queue as'),
        ...roles.map((r) => roles.length > 1 ? h('button', { class: 'chip' + (G.role() === r ? ' gold' : ''), 'aria-pressed': String(G.role() === r), onclick: () => { G.setRole(r); ui.sheetFn(); } }, ROLE_NAME[r] || r) : h('b', null, ROLE_NAME[r] || r)),
        h('span', { class: 'so-end tnum' }, `Mentor Marks: ${G.account().marks}`)));
    // everything this character can see, with why it can't be done yet
    const all = Object.keys(D.ACTIVITIES).map((k) => ({ k, A: D.ACTIVITIES[k], why: G.activityBlock(k) })).filter((x) => x.why !== 'hidden');
    const travel = (x) => /^Go to /.test(x.why || '');
    const doable = (x) => !x.why || travel(x) || /^Deserter/.test(x.why);
    const atLevel = (x) => doable(x) && P.level <= x.A.maxLvl;
    const hw = (S.helpWanted || []).filter((r) => r.expires > Date.now());
    const kinds = ['dungeon', 'raid', 'wanted', 'pvp'];
    const tab = ui.gfTab || 'you';
    const tabs = h('div', { class: 'tabbar gf-tabs', role: 'tablist', style: { gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' } });
    for (const [k, label] of [['you', 'For You'], ['dungeon', 'Dungeons'], ['raid', 'Raids'], ['wanted', 'Wanted'], ['pvp', 'PvP'], ['trials', 'Trials']]) {
      const n = k === 'you' ? hw.length : 0;
      tabs.append(h('button', { class: (tab === k ? 'on' : '') + (n ? ' dot' : ''), role: 'tab', 'aria-selected': String(tab === k), onclick: () => { ui.gfTab = k; ui.gfView = null; if (ui.pages) ui.pages['gf_' + k] = 0; ui.sheetFn(); } }, label));
    }
    b.append(tabs);
    const qa = G.questActs(); // the activities your quests need (#285), marked on their rows and listed in For You
    const row = (x, showKind) => {
      const A = x.A, queued = S.queue && S.queue.act === x.k, kind = actKind(A);
      const synced = !x.why && P.level > A.maxLvl ? `synced to level ${A.maxLvl}` : '';
      const note = travel(x) ? `${x.why}.` : x.why || synced; /* the description is in the briefing (v10.21) */
      const btn = queued ? h('button', { class: 'chip', onclick: () => { G.leaveQueue(); ui.sheetFn(); } }, 'Leave')
        : G.bgBusy() && S.bg.act === x.k ? h('button', { class: 'chip', disabled: true }, 'In battleground') // the one you're in (#459)
        : S.queue && (travel(x) || !x.why) ? queuedChip()
        : travel(x) ? h('button', { class: 'chip', onclick: () => { closeSheet(); G.travelRoute(A.where); renderAll(); } }, 'Travel')
        : h('button', { class: 'chip gold', disabled: !!x.why, onclick: () => { G.queueFor(x.k); ui.sheetFn(); } }, 'Queue');
      const tag = (cls, t) => h('i', { class: 'k-' + cls }, t);
      return h('div', { class: 'row gf-row so-row tap' + (!doable(x) ? ' gf-locked' : '') + (queued ? ' gf-queued' : ''), onclick: (e) => { if (e.target.closest('button')) return; openBriefing(x.k, false); } }, // tap the row for its briefing (v10.4)
        actPic(A),
        h('div', { class: 't' }, h('b', null, A.name, h('span', { class: 'gf-lvl tnum' }, A.minLvl === A.maxLvl ? String(A.minLvl) : `${A.minLvl}–${A.maxLvl}`)),
          h('small', { class: 'so-tags' }, ...[ // what matters first: the line cuts at its end
            note ? h('span', null, note) : null,
            qa[x.k] ? tag('featured', 'Your quest') : null,
            A.worldBoss ? tag('featured', G.worldBossLooted(x.k) ? `Looted until ${untilAt('week')}` : `Until ${untilAt('week')}`) : null,
            A.event ? tag('featured', `${D.EVENTS[A.event].name}: ${(A.event === 'longnight' ? G.lnLoot()[x.k === D.EVENTS.longnight.guest ? 'guest' : 'knocker'] : G.lwDaily().normal) ? 'daily loot ready' : 'loot taken'}`) : null,
            x.k === G.featuredRaid() ? tag('featured', `Featured until ${untilAt('week')}`) : null,
            G.isFeaturedDungeon(x.k) ? tag('featured', `Featured: ×${G.FD_MULT} rewards`) : null].filter(Boolean), showKind ? tag(kind, KIND_LABEL[kind]) : null)),
        btn);
    };
    const byLevel = (a, c) => a.A.minLvl - c.A.minLvl || kinds.indexOf(actKind(a.A)) - kinds.indexOf(actKind(c.A));
    if (tab === 'you') {
      const rows = []; // everything in one list, seven to a page
      // groups asking for help, the daily roulette, then what you can do at your level right now
      if (hw.length) {
        for (const r of hw) {
          const A = D.ACTIVITIES[r.act], Dg = D.DUNGEONS[A.dungeon];
          const marks = `${10 + (r.firstTimers ? 5 : 0) + (r.startIdx ? 3 : 0)}–${15 + (r.firstTimers ? 5 : 0) + (r.startIdx ? 3 : 0)} Marks`;
          const what = r.startIdx ? `Stuck on ${Dg.pulls[r.startIdx].label}` : 'Full run', left = `${Math.ceil((r.expires - Date.now()) / 60000)} min left`, need = r.role === 'dps' ? 'damage dealer' : r.role;
          const go = () => { closeDialog(); closeSheet(); G.joinHelpWanted(r.id); renderAll(); };
          rows.push(h('div', { class: 'row hw gf-row so-row tap', onclick: (e) => { if (e.target.closest('button')) return;
            showDialog([h('h3', null, A.name), h('div', { class: 'ai-box' }, ...[['Asked by', r.posterName], ['Needs a', need], ['Help with', what], r.firstTimers ? ['First-timers', 'Yes'] : null, ['Pays', marks], ['Open for', left]].filter(Boolean).map(([l, v]) => h('div', { class: 'ai-row' }, h('span', null, l), h('b', null, v)))),
              h('div', { class: 'btn-row' }, S.queue ? null : h('button', { class: 'btn', onclick: go }, 'Help'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))], true); } },
            actPic(A),
            h('div', { class: 't' }, h('b', null, `${A.name} needs a ${need}`), h('small', null, `Help Wanted · ${marks} · ${left}`)),
            S.queue ? queuedChip() : h('button', { class: 'chip gold', onclick: go }, 'Help')));
        }
      }
      const rr = G.rouletteReady(), ropts = G.rouletteOptions();
      if (ropts.length) rows.push(h('div', { class: 'row gf-row so-row gf-roulette' },
        h('div', { class: 'ic' }, img(art('icon', 'hearthstone'))),
        h('div', { class: 't' }, h('b', null, 'Dungeon Roulette', h('span', { class: 'gf-lvl' }, rr ? 'daily' : `again ${clockAt('day')}`)),
h('small', null, `${ropts.length === 1 ? '1 dungeon' : `Random, from ${ropts.length} dungeons`} · +15 Marks, bonus loot`)), // issue #14
        rr && S.queue ? queuedChip() : h('button', { class: 'chip ' + (rr ? 'gold' : 'why'), disabled: !rr, onclick: () => { closeSheet(); G.startRoulette(); renderAll(); } }, rr ? 'Go' : 'Done')));
      let mine = all.filter(atLevel).sort(byLevel);
      if (!mine.length) {
        // between brackets: offer the closest you have outlevelled, synced down
        mine = all.filter(doable).sort((a, c) => c.A.maxLvl - a.A.maxLvl).slice(0, 4);
        b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, mine.length ? 'Nothing at your level. Closest shown; you are synced down.' : 'Nothing to queue for yet. Keep levelling: the first groups open at level 8.'));
      }
      for (const x of mine) rows.push(row(x, true));
      const forQuests = all.filter((x) => qa[x.k] && doable(x) && !mine.includes(x)).sort(byLevel); // outlevelled or not, if a quest needs it (#285)
      for (const x of forQuests) rows.push(row(x, true)); // its row says Your quest
      const pg = pageOf('gf_you', rows, 7);
      put(b, ...pg.items, pg.bar);
      const next = all.filter((x) => !doable(x) && /^Requires level/.test(x.why)).sort(byLevel)[0];
      if (next) b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, `Next: ${next.A.name}${next.A.name.toLowerCase().startsWith(KIND_LABEL[actKind(next.A)].toLowerCase()) ? '' : ' (' + KIND_LABEL[actKind(next.A)].toLowerCase() + ')'} at level ${next.A.minLvl}.`));
    } else if (tab === 'trials') {
      trialsTab(b);
    } else {
      const ofKind = all.filter((x) => actKind(x.A) === tab).sort(byLevel);
      const now = ofKind.filter(atLevel), up = ofKind.filter((x) => !doable(x)), low = ofKind.filter((x) => doable(x) && P.level > x.A.maxLvl);
      const more = { up: ['Coming up', up, up.length && (up[0].A.minLvl > P.level ? `From level ${up[0].A.minLvl}` : 'Not open to you yet')], low: ['Earlier', low, 'Below your level, synced to fit'] };
      const V = more[ui.gfView], view = (k) => () => { ui.gfView = k; if (ui.pages) ui.pages['gf_' + tab + k] = 0; ui.sheetFn(); };
      if (V && V[1].length) {
        const pg = pageOf('gf_' + tab + ui.gfView, V[1], 7);
        put(b, h('div', { class: 'sec-h' }, h('button', { class: 'chip', onclick: view(null) }, '‹ At your level'), V[0], h('small', { class: 'tnum' }, String(V[1].length))), ...pg.items.map((x) => row(x, false)), pg.bar);
        return;
      }
      if (tab === 'pvp') b.append(honorRow()); // your Honor rank and the next step (#57)
      b.append(h('div', { class: 'sec-h' }, 'At your level', h('small', null, `${P.level}`))); // the level once (#495)
      if (!now.length) b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, up.length ? `None at your level. The next opens at level ${up[0].A.minLvl}.` : 'You have outlevelled all of these; they are below, synced to fit.'));
      const pg = pageOf('gf_' + tab, now, 5);
      put(b, ...pg.items.map((x) => row(x, false)), pg.bar);
      for (const k in more) if (more[k][1].length) b.append(h('button', { class: 'row nav lore-more', onclick: view(k) },
        h('div', { class: 't' }, h('b', null, `${more[k][0]}: ${more[k][1].length}`), h('small', null, more[k][2])), h('div', { class: 'r' }, '›')));
    }
  }
  // a dungeon's picture in the group finder is its last boss
  // an activity's picture (#52): its own icon if it has one, else its boss's portrait, else the picture for its kind.
  // Never another activity's boss: an activity added without a boss (a battleground, say) gets its kind's picture
  const KIND_ICON = { pvp: 'battleground', raid: 'hearthstone', dungeon: 'hearthstone', wanted: 'sword' };
  function actPic(A) {
    if (A.icon) return h('div', { class: 'ic' }, img(art('icon', A.icon)));
    const b = A.boss || finalBoss(A);
    return b ? h('div', { class: 'ic mob' }, img(mobArt(b))) : h('div', { class: 'ic' }, img(art('icon', KIND_ICON[actKind(A)] || 'hearthstone')));
  }
  function finalBoss(A) {
    const Dg = A.dungeon && D.DUNGEONS[A.dungeon]; if (!Dg) return null;
    const bosses = Dg.pulls.filter((p) => p.boss); const last = bosses[bosses.length - 1];
    return last ? last.mobs[0] : null;
  }
  function chatTab(b) {
    const tabs = h('div', { class: 'tabs' });
    const p = chatPrefs();
    const nReq = G.S.chat.filter(isOpenReq).length;
    tabs.append(h('button', { class: 'req-tab' + (p.active === 'requests' ? ' on' : ''), onclick: () => setChatTab('requests') }, nReq ? `Requests (${nReq})` : 'Requests'));
    p.tabs.forEach((tab, i) => tabs.append(h('button', { class: p.active === i ? 'on' : '', onclick: () => setChatTab(i) }, tab.name)));
    tabs.append(h('button', { class: 'tab-edit', onclick: () => editChatTabs(), 'aria-label': 'Edit chat tabs' }, 'Edit'));
    (ui.socialHead && ui.socialHead.isConnected ? ui.socialHead : b).append(tabs);
    ui.chatLog = h('div', { class: 'chat-full', onclick: (e) => { const ln = e.target.closest('.ln.tap'); const m = ln && G.S.chat.find((x) => String(x.id) === ln.dataset.mid); if (m) msgDialog(m); } });
    b.append(ui.chatLog);
    refreshChatLog();
    const sel = h('select', { id: 'chat-ch', 'aria-label': 'Channel' }, ...[['say', 'Say'], ['general', 'General'], ['lfg', 'LFG'], ['party', 'Party'], ['guild', 'Guild'], ['whisper', 'Reply']].map(([v, l]) => { const o = h('option', { value: v }, l); if (v === ui.chatCh) o.selected = true; return o; }));
    sel.addEventListener('change', () => { ui.chatCh = sel.value; });
    const inp = h('input', { id: 'chat-in', type: 'text', placeholder: 'Say something...', maxlength: '180', autocomplete: 'off' });
    const send = () => { const t = inp.value; if (!t.trim()) return; if (ui.chatCh === 'whisper' && !G.S.lastWhisper) { toast('Nobody has whispered you yet.'); return; } G.say(ui.chatCh, t); const last = G.S.chat[G.S.chat.length - 1]; if (ui.chatCh === 'whisper') last.to = G.S.lastWhisper; inp.value = ''; refreshChatLog(); renderChat(); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
    b.append(h('div', { class: 'chatbox' }, sel, inp, h('button', { class: 'btn', onclick: send }, 'Send')));
    setTimeout(() => { ui.sheetBody.scrollTop = ui.sheetBody.scrollHeight; }, 0);
  }
  function refreshChatLog() {
    if (!ui.chatLog || !ui.chatLog.isConnected) return;
    const f = chatPrefs().active;
    const msgs = G.S.chat.filter(chatFilter(f)).slice(-80);
    const atBottom = ui.sheetBody.scrollHeight - ui.sheetBody.scrollTop - ui.sheetBody.clientHeight < 60;
    ui.chatLog.innerHTML = msgs.map(chatLineHtml).join('') || `<div class="ln" style="color:var(--muted)">${f === 'requests' ? 'No open requests. They show up in LFG, whispers, General and guild chat.' : 'Nothing here yet.'}</div>`;
    if (atBottom) ui.sheetBody.scrollTop = ui.sheetBody.scrollHeight;
  }
  function newsTab(b) {
    const S = G.S;
    const list = h('div', { class: 'news' });
    const items = S.news.slice(0, 30);
    if (!items.length) list.append(h('div', null, 'Quiet so far. News appears here while you are away.'));
    for (const n of items) list.append(h('div', { class: n.big ? 'big' : '' }, h('time', null, new Date(n.t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })), n.text));
    const top = S.bots.slice().sort((a, b2) => b2.level - a.level || b2.xpf - a.xpf).slice(0, 8);
    b.append(h('div', { class: 'sec-h' }, 'Highest level on ' + D.REALM), h('div', { class: 'people', html: top.map((x) => `<span class="cls-${x.cls}">${esc(x.name)}</span> ${x.level}`).join(' · ') }));
    b.append(h('div', { class: 'sec-h' }, 'News'), list);
  }
  // ---------- a chat message: what it asks for, linked items, and quick replies (v9.5, src/social.js)
  function linkedItems(m) {
    const out = [];
    if (m.act && m.act.itemData) out.push(m.act.itemData);
    else if (m.act && m.act.item && D.ITEMS[m.act.item]) out.push(D.ITEMS[m.act.item]);
    const re = /\[\[\d\|([^\]]+)\]\]/g; let x;
    while ((x = re.exec(m.text))) { const name = x[1]; if (out.some((it) => it.name === name)) continue; const id = Object.keys(D.ITEMS).find((k) => D.ITEMS[k].name === name); if (id) out.push(D.ITEMS[id]); }
    return out;
  }
  function msgDialog(m) {
    if (m.go === 'talents') return openTalents(); // a system line that points somewhere goes there (#273)
    // a nudge or goodbye ("still up for it?") opens the request it belongs to
    if (m.ref && !m.act) { const orig = G.S.chat.find((x) => x.id === m.ref); if (orig) m = orig; }
    const a = m.act;
    const ch = D.CHANNELS[m.ch] || D.CHANNELS.system;
    const who = m.me ? 'You' : m.from || ch.label || 'System';
    // the speaker's name opens their player card (#84)
    const sb = !m.me && m.fromId != null && G.S.bots.find((x) => x.id === m.fromId);
    const nameEl = sb ? h('button', { class: 'linkbtn cls-' + sb.cls, onclick: () => playerCard(sb) }, who) : who;
    const parts = [h('h3', null, nameEl, m.ch === 'whisper' ? ' whispers' : ch.label ? ' · ' + ch.label : ''), h('p', { html: richText(m.text) })];
    for (const it of linkedItems(m).slice(0, 2)) parts.push(itemTip(it));
    if (a && a.state !== 'open') parts.push(h('p', { class: 'ai-note' }, a.state === 'done' ? 'Done.' : a.state === 'declined' ? 'You said no.' : 'This request has expired.'));
    if (a && a.state === 'open') { const mins = Math.floor((a.until - Date.now()) / 60000); parts.splice(1, 0, h('p', { class: 'ai-note' }, mins >= 1 ? `Open for ${mins} more minute${mins === 1 ? '' : 's'}.` : 'Open for less than a minute.')); } // (#166)
    if (a && a.kind === 'help_kill' && a.accepted) parts.push(h('p', { class: 'ai-note' }, `${a.got}/${a.n} ${D.MOBS[a.mob].name} at ${D.PLACES[a.place].name}.`));
    const acts = window.SOC ? SOC.actions(m) : [];
    if (acts.length) {
      const row = h('div', { class: 'btn-row wrap' });
      for (const x of acts) row.append(h('button', { class: 'btn' + (x.why ? ' why' : x.primary ? '' : ' alt'), disabled: !!x.disabled, onclick: () => {
        const ran = G.S.run || G.S.bg, r = x.fn();
        // a refusal keeps the dialog open (the request is still open), so the player can fix it and try again (#166)
        if (typeof r === 'string' && !r.startsWith('route:') && a && a.state === 'open') { toast(r); renderAll(); msgDialog(m); return; }
        if (x.primary) G.lessonDo('request');
        closeDialog(); if (!ran && (G.S.run || G.S.bg)) closeSheet(); // a run you joined from chat starts in view, as the pop's Enter does (#327)
        renderAll();
        if (typeof r === 'string' && r.startsWith('route:')) { const to = r.slice(6); if (G.S.player.place !== to) routeDialog(to); }
        else if (r) toast(r);
      } }, x.need ? ['Need ', h('span', { html: moneyHtml(x.need, false, true) })] : x.label)); // a shortfall in coin colours (#169)
      parts.push(row);
    }
    const reps = window.SOC && !(a && a.state === 'open' && a.kind !== 'chat') && !(a && a.state === 'expired') && !(a && (m.ch === 'lfg' || m.ch === 'general')) ? SOC.replies(m) : []; // an expired request: only Close (#166)
    if (reps.length) {
      parts.push(h('div', { class: 'sec-h' }, 'Reply', h('small', null, reps[0].ch === 'whisper' ? 'as a whisper' : 'in ' + reps[0].ch)));
      parts.push(h('div', { class: 'chips' }, ...reps.map((r) => h('button', { class: 'chip', onclick: () => { r.fn(); closeDialog(); renderChat(); } }, r.label))));
    }
    parts.push(h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: closeDialog }, 'Close')));
    showDialog(parts, true);
  }

  // a guild's raid progress under its name (#565): the furthest raid, and Crestbearer once the newest is cleared on Hard
  function progSmall(pr) { const l = SOC.progressLine(pr); return l ? h('small', { class: 'gprog' }, 'Raids: ' + l, SOC.crestGuild(pr) ? h('b', { class: 'gold' }, ' · Crestbearer') : null) : null; }
  // the realm ranking (#565): every guild with raid progress, both factions, yours marked
  const openRanking = () => openSheet('ranking', 'Realm ranking', 'by raid progress · weekly', rankingBlock);
  const styleName = (gi) => gi.style === 'pvp' ? 'PvP' : gi.style[0].toUpperCase() + gi.style.slice(1);
  const guildFact = (l, v, cls) => h('div', { class: 'ai-row' }, h('span', null, l), h('b', { class: cls || '' }, v));
  // one guild before you join: what it does, how far it is, and Apply
  function guildCard(gi, ap) {
    const ok = G.S.player.level >= gi.min, pr = SOC.guildProgress(gi.g), best = gi.style === 'trials' ? SOC.guildTrials(gi.g) : 0;
    showDialog([ART.crest ? h('div', { class: 'guild-crest', html: ART.crest(gi.name, gi.faction) }) : null, h('h3', null, '<' + gi.name + '>'), h('p', null, gi.blurb),
      h('div', { class: 'ai-box' }, guildFact('Type', styleName(gi)), guildFact('Online', `${gi.online}/${gi.members}`), guildFact('Level', `${gi.min}+`), guildFact('Raids', SOC.progressLine(pr) || 'None yet'),
        SOC.crestGuild(pr) ? guildFact('Crestbearer', SOC.newestRaid().name, 'gold') : null, gi.style === 'trials' ? guildFact('Trials best', best ? String(best) : 'None this month') : null),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn' + (ap || !ok ? ' why' : ''), disabled: !!ap || !ok, onclick: () => { SOC.apply(gi.g); closeDialog(); ui.sheetFn && ui.sheetFn(); } }, ap ? (ap.g === gi.g ? 'Applied' : 'One at a time') : ok ? 'Apply' : `Requires level ${gi.min}`), h('button', { class: 'btn alt', onclick: closeDialog }, 'Back'))].filter(Boolean), true);
  }
  function rankingBlock(b) {
    const rk = SOC.ranking(), mine = G.S.player.guild;
    b.append(h('div', { class: 'list' }, ...rk.map((r) => h('div', { class: 'row' + (r.g === mine ? ' gold' : ''), style: { gridTemplateColumns: '28px auto 1fr' } },
      h('b', { class: 'tnum', style: { alignSelf: 'center', textAlign: 'center' } }, String(r.rank)),
      h('div', { class: 'ic crest', html: ART.crest ? ART.crest(r.info.name, r.info.faction) : '' }),
      h('div', { class: 't' }, h('b', null, '<' + r.info.name + '>'), h('small', null, r.info.faction === 'horde' ? 'Krugar' : 'Accord'), progSmall(r.pr) || h('small', { class: 'gprog' }, 'Raids: none yet'))))));
    const n = SOC.newestRaid();
    if (n) b.append(h('p', { class: 'ai-note', style: { margin: 0 } }, `Crestbearer: clear ${B.midName(n.name)} on Hard while it is the newest raid.`));
  }
  function guildTab(b) {
    const S = G.S, P = S.player;
    if (P.guild < 0) {
      const ap = S.soc && S.soc.applied && S.soc.applied.until > Date.now() ? S.soc.applied : null;
      b.append(h('p', { class: 'so-note' }, ap ? `Applied to <${B.GUILDS[ap.g]}>. ${ap.waiting ? 'A member answers when one is online.' : 'An officer will answer soon.'}` : 'No guild yet. Tap one to see it and apply.'));
      for (const gi of SOC.myGuilds()) b.append(h('button', { class: 'row nav so-row' + (P.level < gi.min ? ' gf-locked' : '') + (ap && ap.g === gi.g ? ' gf-queued' : ''), onclick: () => guildCard(gi, ap) },
        h('div', { class: 'ic crest', html: ART.crest ? ART.crest(gi.name, gi.faction) : '' }),
        h('div', { class: 't' }, h('b', null, '<' + gi.name + '>'), h('small', null, `${styleName(gi)} · ${gi.online}/${gi.members} online · level ${gi.min}+`)),
        h('div', { class: 'r' }, ap && ap.g === gi.g ? 'Applied' : h('span', { class: 'nav-arr' }, '›'))));
      b.append(h('div', { class: 'so-more' }, h('button', { class: 'chip', onclick: openRanking }, 'Realm ranking')));
      return;
    }
    const gi = SOC.guildInfo(P.guild), st = SOC.standing(), r = SOC.rank(), R = SOC.RANKS, nx = R[r + 1];
    const mates = S.bots.filter((x) => x.guild === P.guild);
    const on = mates.filter((x) => B.isOnline(x, new Date()));
    const rk = SOC.ranking(), me = rk.find((x) => x.g === P.guild), wk = SOC.week();
    const bar = (pct, done) => h('div', { class: 'so-bar' + (done ? ' done' : '') }, h('i', { style: { width: Math.max(0, Math.min(100, Math.round(pct))) + '%' } }));
    b.append(h('div', { class: 'row so-guild' }, h('div', { class: 'ic crest', role: 'img', 'aria-label': `<${gi.name}> crest`, html: ART.crest ? ART.crest(gi.name, gi.faction) : '' }), // #525
      h('div', { class: 't' }, h('b', null, '<' + gi.name + '>'), h('small', null, `${styleName(gi)} · ${on.length}/${mates.length} online`), h('small', { class: 'so-motd' }, SOC.motd(P.guild)))));
    b.append(factLine(['Raids', (me && SOC.progressLine(me.pr)) || 'None yet'], ['Realm rank', me ? `${me.rank}/${rk.length}` : '—'], gi.style === 'trials' ? ['Trials best', String(SOC.guildTrials(gi.g))] : null, me && me.crest ? ['Crestbearer', 'Yes', 'gold'] : null)); // raid progress and the realm ranking (#565)
    const perks = () => showDialog([h('h3', null, 'Guild ranks'), h('div', { class: 'ai-box' }, ...R.slice(1).map((k, i) => guildFact(`${k.name}: ${k.perk}`, i + 1 <= r ? 'Unlocked' : `${st}/${k.at}`, i + 1 <= r ? 'gold' : ''))), h('p', { class: 'ai-note' }, 'Help guildmates to earn standing: their requests are on the Guild tab and in guild chat.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true);
    b.append(h('button', { class: 'row nav so-goal', onclick: perks }, h('div', { class: 't' }, h('div', { class: 'ai-row' }, h('span', null, `Your rank: ${R[r].name}`), h('b', { class: 'tnum' }, nx ? `${st}/${nx.at} to ${nx.name}` : 'Top rank')), bar(nx ? (st - R[r].at) / (nx.at - R[r].at) * 100 : 100)), h('span', { class: 'nav-arr' }, '›'))); // n/max, as everywhere (#399)
    if (wk) b.append(h('button', { class: 'row nav so-goal', onclick: () => showDialog([h('h3', null, 'Weekly goal'), h('p', null, `The guild wants ${wk.goal} ${wk.what} this week. Everything you do counts.`), h('div', { class: 'ai-box' }, guildFact('Reward', 'Gold, +100 standing')), h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Back'))], true) },
      h('div', { class: 't' }, h('div', { class: 'ai-row' }, h('span', null, `Weekly goal: ${wk.what}`), h('b', { class: 'tnum' }, wk.done ? 'Done' : `${Math.min(wk.got, wk.goal)}/${wk.goal}`)), bar(wk.got / wk.goal * 100, wk.done)), h('span', { class: 'nav-arr' }, '›')));
    const reqs = S.chat.filter((m) => m.act && m.act.guild && m.act.state === 'open').slice(-6).reverse();
    b.append(h('div', { class: 'sec-h' }, 'Guild requests', h('small', null, reqs.length ? 'tap to help' : 'none right now')));
    for (const m of reqs) b.append(h('button', { class: 'row so-req', onclick: () => msgDialog(m) }, h('div', { class: 't' }, h('b', { class: 'cls-' + (m.cls || '') }, m.from), h('small', { html: richText(m.text) })), h('span', { class: 'chip gold' }, 'Help')));
    b.append(h('div', { class: 'so-more' },
      h('button', { class: 'chip', onclick: () => openSheet('guildmates', 'Online', `<${gi.name}> · ${on.length}/${mates.length}`, (c) => c.append(on.length ? h('div', { class: 'list' }, ...on.slice(0, 30).map((x) => h('button', { class: 'row so-row', onclick: () => playerCard(x) }, h('div', { class: 'ic' }, img(art('portrait', looks(x)))), h('div', { class: 't' }, h('b', { class: 'cls-' + x.cls }, x.name), h('small', null, `Level ${x.level} ${D.CLASSES[x.cls].name}`))))) : h('p', { class: 'so-note' }, 'No one is online right now.'))) }, `Online (${on.length})`),
      h('button', { class: 'chip', onclick: openRanking }, 'Realm ranking'),
      h('button', { class: 'chip', onclick: () => showDialog([h('h3', null, `Leave <${gi.name}>?`), h('p', null, 'Your guild standing resets to zero.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { SOC.leaveGuild(); closeDialog(); ui.sheetFn && ui.sheetFn(); } }, 'Leave'), h('button', { class: 'btn alt', onclick: closeDialog }, 'Stay'))], true) }, 'Leave guild')));
  }


  // ---------- loot rolls
  // After a roll: a card with every player's choice and roll, counting up one by one, then the winner. The next roll
  // prompt waits behind it, and its timer is held for as long as the card shows (G.holdRolls).
  function showRollCard() {
    const d = (ui.rollQueue || []).shift(); if (!d) return;
    if (d.entries.some((e) => e.me && e.c === 'pass')) { if ((ui.rollQueue || []).length) showRollCard(); else renderRolls(); return; } // you passed: no need to watch it (the Loot chat has the winner)
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const order = d.entries.slice().sort((a, b) => (a.c === 'pass') - (b.c === 'pass'));
    const STEP = calm ? 0 : order.length > 6 ? 150 : 320, COUNT = calm ? 0 : 650, SHOW = order.length > 6 ? 3400 : 2800; // a raid reveals faster and stays a little longer
    const total = order.length * STEP + COUNT + SHOW;
    G.holdRolls(total + 400);
    if (ui.rollEl) { ui.rollEl.remove(); ui.rollEl = null; }
    const head = h('div', { class: 'rc-head' }, 'Rolling...');
    const rows = order.map((e) => {
      const num = h('b', { class: 'tnum' }, e.c === 'pass' ? '' : '0');
      const row = h('div', { class: 'rc-row' + (e.me ? ' me' : '') },
        h('span', { class: 'rc-name' + (e.m && e.m.cls ? ' cls-' + e.m.cls : e.me ? ' cls-' + G.S.player.cls : '') }, e.me ? 'You' : e.name),
        h('span', { class: 'rc-c rc-' + e.c }, e.c === 'need' ? 'Need' : e.c === 'greed' ? 'Greed' : 'Pass'), num);
      row._e = e; row._num = num; return row;
    });
    const it = d.item;
    // in a fight the card docks above the bar in one line (the item and who won), taking its own room like the roll prompt:
    // the full card floated over the panel and hid most of the party rows a healer needs (play-test at 375 px)
    const docked = !!G.fight;
    const card = h('div', { class: 'rollcard' + (docked ? ' docked' : ''), onclick: closeRollCard },
      h('div', { class: 'rc-item' }, itemIcon(it, 'rollic'), h('div', null, h('div', { class: 'q' + it.q, style: { fontWeight: 800 } }, it.name), head)),
      h('div', { class: 'rc-rows' }, ...rows), h('div', { class: 'rc-tap' }, 'Tap to close'));
    ui.rollCard = card; if (docked) els.bottom.prepend(card); else els.bottom.append(card);
    rows.forEach((row, i) => setTimeout(() => {
      if (ui.rollCard !== card) return;
      row.classList.add('in');
      const e = row._e; if (e.c === 'pass') return;
      const t0 = performance.now();
      const tick = () => { if (ui.rollCard !== card) return; const k = COUNT ? Math.min(1, (performance.now() - t0) / COUNT) : 1; row._num.textContent = k < 1 ? Math.max(1, Math.round(Math.random() * 100)) : e.v; if (k < 1) requestAnimationFrame(tick); };
      tick();
    }, i * STEP));
    setTimeout(() => {
      if (ui.rollCard !== card) return;
      const winRow = rows.find((r) => r._e.name === d.winner || (d.me && r._e.me));
      if (winRow) winRow.classList.add('win');
      head.textContent = !d.winner ? 'Everyone passed' : d.me ? `You won! (${d.how === 'need' ? 'Need' : 'Greed'} ${d.v})` : `${d.winner} won (${d.how === 'need' ? 'Need' : 'Greed'} ${d.v})`;
      head.classList.add(d.me ? 'me' : 'done');
      // a higher Greed that lost looks like a bug unless you know the rule
      if (d.how === 'need' && d.entries.some((e) => e.c === 'greed' && e.v > d.v)) head.append(h('small', { class: 'rc-rule' }, 'Need beats Greed'));
    }, order.length * STEP + COUNT);
    ui.rollTimer = setTimeout(closeRollCard, total);
  }
  function closeRollCard() {
    clearTimeout(ui.rollTimer);
    if (ui.rollCard) ui.rollCard.remove();
    ui.rollCard = null;
    if ((ui.rollQueue || []).length) showRollCard(); else renderRolls();
  }
  // inspect a drop: its details next to what you wear, the roll's clock stopped, and the choice right there (v10.4)
  function inspectRoll(i) {
    const R = G.S.run, r = R && R.rolls[i]; if (!r || r.done || r.player) return;
    const it = r.item;
    G.pauseRolls(true);
    const pickIt = (c) => { closeDialog(); G.pauseRolls(false); G.roll(i, c); renderRolls(); };
    showDialog([canCompare(it) ? compareCard(it, 'New', () => inspectRoll(i)) : itemTip(it),
      h('div', { class: 'stick-foot' }, h('p', { class: 'ai-note', style: { margin: 0 } }, 'The roll waits while you look.'),
        h('div', { class: 'btn-row' }, h('button', { class: needFirst(it) ? 'btn' : 'btn alt', onclick: () => pickIt('need') }, 'Need'), h('button', { class: needFirst(it) ? 'btn alt' : 'btn', onclick: () => pickIt('greed') }, 'Greed'), h('button', { class: 'btn alt', onclick: () => pickIt('pass') }, 'Pass')),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn alt wide', onclick: () => { closeDialog(); G.pauseRolls(false); } }, 'Back')))], false);
  }
  function renderRolls() {
    if (ui.rollEl) { ui.rollEl.remove(); ui.rollEl = null; }
    if (ui.rollCard) return; // the result card is showing; the next prompt waits for it
    const R = G.S.run;
    if (!R) return;
    const open = R.rolls.map((r, i) => ({ r, i })).filter((x) => !x.r.done && !x.r.player);
    if (!open.length) return;
    const { r, i } = open[0];
    const it = r.item;
    // a small card docked above the action bar (#66): it takes its own room, so it never covers the party or the panel's
    // decision. The item, its effect named (plan the roll without opening it, #23), the time left, Need / Greed / Pass;
    // tap the icon for the whole item
    const F = G.effectOf(it);
    ui.rollEl = h('div', { class: 'roll docked' },
      h('button', { style: { padding: 0 }, 'aria-label': 'See the item', onclick: () => inspectRoll(i) }, itemIcon(it, 'rollic')),
      h('div', { class: 'roll-t' },
        h('div', { class: 'q' + it.q, style: { fontWeight: 800 } }, it.name + (open.length > 1 ? `  (+${open.length - 1} more)` : ''), F ? h('span', { class: 'eff', style: { marginLeft: '5px', fontWeight: 700 } }, '◆ ' + F.name) : gearTag(it)),
        h('div', { class: 'bar' }, h('i', { 'data-roll': i, style: { width: '100%' } })), h('small', { class: 'roll-paused', 'data-roll-paused': '' })),
      h('div', { class: 'roll-b' },
        h('button', { class: needFirst(it) ? 'btn' : 'btn alt', onclick: () => { G.roll(i, 'need'); renderRolls(); } }, 'Need'),
        h('button', { class: needFirst(it) ? 'btn alt' : 'btn', onclick: () => { G.roll(i, 'greed'); renderRolls(); } }, 'Greed'),
        h('button', { class: 'btn alt', onclick: () => { G.roll(i, 'pass'); renderRolls(); } }, 'Pass')));
    els.bottom.prepend(ui.rollEl);
  }

  // ---------- away report, pops, invites
  function showAway(rep) {
    const S = G.S;
    const news = rep.news.filter((n) => !n.joined).slice(-8).reverse(); // New players is its row (#372)
    const newsEl = news.length ? h('div', { class: 'news' }, ...news.map((n) => h('div', { class: n.big ? 'big' : '' }, n.text))) : null;
    const row = (k, v, c) => h('div', { class: 'ai-row' }, h('span', null, k), h('b', c ? { style: { color: c } } : null, v));
    // label: value rows, counting the realm as it is now (#334)
    showDialog([h('h3', null, 'Welcome back'),
      h('div', { class: 'ai-box' }, row('Away', fmtTime(rep.away)), rep.rested > 0 ? row('Rested', `+${rep.rested} XP`, '#6fa8ff') : null,
        rep.dings ? row('Players leveled', String(rep.dings)) : null, rep.joined ? row('New players', String(rep.joined)) : null, row('Online now', String(rep.online))),
      newsEl,
      h('button', { class: 'btn wide', onclick: closeDialog }, 'Continue')], true); // a tap anywhere closes it, so the first tap in the world is never lost (#487)
  }
  // who you'll play with (#189): one row each (name in its class colour, level and class, role); a raid's nine others are
  // counted by role instead, with a row only for players you know, so the dialog stays the same size
  // a tap on someone in the pop: their card, Back to the pop (#323)
  function popMember(m) {
    const P = G.S.player, known = SOC.isFriend(m.bot.id) ? 'Friend' : P.guild >= 0 && m.bot.guild === P.guild ? 'Guild' : '';
    return popRow('button', m, m.name, looks(m), m.role, known, () => playerCard(m, () => { closeDialog(); if (G.S.queue && G.S.queue.popped) showPop(G.S.queue); }));
  }
  function popRow(tag, c, name, look, role, known, onclick) {
    return h(tag, { class: 'pop-m cls-' + c.cls, onclick }, h('div', { class: 'portrait' }, h('div', { class: 'pclip' }, img(art('portrait', look)))),
      h('div', { class: 'pop-who' }, h('span', { class: 'cls-' + c.cls }, name), h('small', null, `${c.level} ${D.CLASSES[c.cls].name}${ipTag(c)}`, known ? h('i', { class: 'pop-known' }, known) : null)),
      h('b', null, ROLE_NAME[role] || 'Damage')); // the role's one name, as the card and the count say it (#339)
  }
  function showPop(q) {
    const A = D.ACTIVITIES[q.act], ms = q.group ? q.group.members : [];
    const n = (r) => ms.filter((m) => m.role === r).length + (G.role() === r ? 1 : 0), P = G.S.player; // the count includes you (#597)
    const knownOnly = ms.filter((m) => SOC.isFriend(m.bot.id) || (P.guild >= 0 && m.bot.guild === P.guild));
    const tappable = ms.length <= 4 ? ms.length : knownOnly.length; /* a raid shows counts, plus only friends and guildmates to tap: no hint with nobody to tap */
    const order = { tank: 0, healer: 1, dps: 2 }, you = popRow('div', P, 'You', looks(P), G.role(), '', null);
    const who = !ms.length ? null : ms.length <= 4 ? h('div', { class: 'pop-group' }, ...[{ role: G.role(), el: you }, ...ms.map((m) => ({ role: m.role, el: popMember(m) }))].sort((x, y) => order[x.role] - order[y.role]).map((x) => x.el))
      : h('div', { class: 'pop-group' }, h('p', { class: 'pop-count' }, [[n('tank'), 'tank'], [n('healer'), 'healer'], [n('dps'), 'damage']].filter((x) => x[0]).map(([k, w]) => `${k} ${w}${k > 1 && w !== 'damage' ? 's' : ''}`).join(' · ')), ...knownOnly.map(popMember));
    // the group's average Item Power, you included, against what the briefing recommends; over those at the cap (Item Power starts there), once you are
    const ips = [P, ...ms].map((c) => (c.level >= D.LEVEL_CAP ? G.avgItemPower(c.equip) : null)).filter((x) => x != null), avg = ms.length && P.level >= D.LEVEL_CAP && ips.length ? Math.round(ips.reduce((x, y) => x + y, 0) / ips.length) : null;
    const rec = avg != null && !q.trial && !A.bg ? G.recItemPower(q.act, !!q.hard) : null;
    const power = avg == null ? null : h('button', { class: 'ai-row pop-ip', onclick: () => toast(`The average Item Power of the group's level ${D.LEVEL_CAP} players, you included.` + (rec ? ' Recommended: what a careful group finder player wears here.' : ''), true) }, h('span', null, 'Group Item Power ⓘ'),
      h('b', { class: 'tnum' }, h('span', { style: rec && avg < rec ? { color: '#ff6a5a' } : null }, String(avg)), rec ? ` · Recommended ${rec}` : null));
    // the time left to answer, as a bar that empties
    const left = Math.max(0, (q.poppedAt || now()) + G.POP_WAIT - now()), timer = h('div', { class: 'pop-time' }, h('small', null, 'Time to answer'), h('span', null, h('i', { style: { animationDuration: G.POP_WAIT + 'ms', animationDelay: `-${G.POP_WAIT - left}ms` } })));
    showDialog([h('h3', null, 'Your group is ready'), actHero(q.act, h('p', { class: 'brief-desc pop-name' }, A.name + (q.trial ? ` · Trial ${q.trial}` : q.hard ? ' · Hard' : ''))) || h('p', null, A.name), h('p', { style: { color: 'var(--muted)' } }, `Role: ${G.role() === 'tank' ? 'Tank' : G.role() === 'healer' ? 'Healer' : 'Damage'}${tappable ? ' · tap someone for their card' : ''}`), who, power, timer,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { if (G.fight) return G.acceptPop(); closeDialog(); closeSheet(); G.acceptPop(); renderAll(); } }, 'Enter'), h('button', { class: 'btn alt', onclick: () => { closeDialog(); G.declinePop(); renderAll(); } }, 'Decline'))]);
    ui.dialog.classList.add('pop-dialog'); // closed if the pop times out (#412)
  }
  function showInvite(d) {
    if (G.S && G.S.player.guild >= 0) return; // joined another guild while it waited for a calm moment (#498)
    showDialog([h('h3', null, 'Guild invitation'), h('p', null, `${d.from} invites you to join <${d.guildName}>.`), d.line ? h('p', { class: 'ai-note' }, `"${d.line}"`) : null,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { G.joinGuild(d.guild); closeDialog(); renderChat(); } }, 'Accept'), h('button', { class: 'btn alt', onclick: () => { G.declineGuild(d.guild); closeDialog(); } }, 'Decline'))]);
    ui.dialogLost = () => G.S && G.reofferGuild(); // the group pop took its place: asked again later
  }
  function playChapter(id) {
    const ch = window.CS && CS.byId(id);
    if (!ch || !ch.shots || !G.S) return Promise.resolve(); // nothing to play never pauses the game (#355)
    G.paused = true;
    const P = G.S.player;
    const startPlace = D.PLACES[D.RACES[P.race || 'human'].start];
    // a movie waits (up to 6 s) for its song to load, then starts it with the first shot, so the cuts land on the beat
    const ready = ch.movie && ch.music && window.SND && SND.preload ? Promise.race([SND.preload(ch.music), new Promise((r) => setTimeout(r, 6000))]) : Promise.resolve();
    return ready.then(() => { if (ch.movie && window.SND) { ui.csMusic = ch.music; SND.music(ch.music, true); } }).then(() => CS.play(ch, {
      art, heroUrl: art('hero', looks(P)), name: P.name, zone: startPlace.zone,
      startScene: startPlace.scene, hereScene: D.PLACES[P.place].scene,
      setMusic: (m) => { ui.csMusic = m; G.paused = !!m || !!(window.CS && CS.playing); },
    })).then(() => { G.paused = false; P.story = P.story || {}; P.story[id] = true; G.save(); if (ch.then && CS.byId(ch.then) && !CS.unlocked().has(ch.then)) ui.pendingChapter = ch.then; },
      () => { G.paused = false; }); // a chapter that fails to play lets the game go on (#355)
  }
  // a Legend's first cameo: about 5 seconds in the run's own first scene; they walk in and say one line
  function playCameoScene(key) {
    const L = D.LEGENDS[key], R = G.S.run, A = R && D.ACTIVITIES[R.act];
    if (!window.CS || !A) return Promise.resolve();
    const pull0 = A.dungeon && D.DUNGEONS[A.dungeon].pulls[0], place = D.PLACES[A.where] || D.PLACES[G.S.player.place];
    const bg = 'scene:' + ((pull0 && pull0.scene) || (place && place.scene) || 'elwynn_forest');
    const ch = { id: 'cameo_' + key, title: L.name, shots: [
      { bg, dur: 8, cam: [[4, 0, 1.12], [0, 0, 1.04]], fx: ['fadein', 'fadeout'],
        actors: [{ a: 'story:' + key, x: 42, y: 2, w: 32, anim: 'breathe', from: { x: 34, o: 0 }, dur: 1.4 }],
        lines: [{ t: 0.4, text: L.cameo.first.say }, { t: 2.4, who: L.short, text: L.cameo.first.line }] },
    ] };
    G.paused = true;
    return CS.play(ch, { art, heroUrl: art('hero', looks(G.S.player)), name: G.S.player.name, zone: place ? place.zone : '', setMusic: () => {} })
      .then(() => { G.paused = false; }, () => { G.paused = false; });
  }
  // ---------- first-hour tips: only what a lesson can't say in time (a fight, a loot roll, a first run); the Handbook has the
  // rest. One short card at the moment it helps, once per device, always skippable
  const TIPS = {
    fight: 'Your abilities are on the bar at the bottom. Tap one to use it; press and hold to read what it does.',
    roll: 'Loot! Need if you will use it, Greed if you would sell it, Pass to leave it to others.',
    run: 'In a group the tank pulls. Tap Pull (or Ready) when you are set; Pace sets how long the group rests.',
    travel: 'You can craft and answer chat while you travel.',
  };
  const TIP_KEY = 'azsolo.tips';
  function tipState() {
    let s = null; try { s = JSON.parse(localStorage.getItem(TIP_KEY) || 'null'); } catch (e) { }
    if (!s) { // first time on this version: players who already know the game start with tips off
      const veteran = (G.characters() || []).some((c) => c.level >= 5);
      s = { seen: [], off: veteran }; try { localStorage.setItem(TIP_KEY, JSON.stringify(s)); } catch (e) { }
    }
    return s;
  }
  const saveTips = (s) => { try { localStorage.setItem(TIP_KEY, JSON.stringify(s)); } catch (e) { } };
  // a class reaction explained the first time it happens for this character (v10.4). Shown even with tips off:
  // a glowing button alone is easy to miss.
  // the Bard's teaching cards (#256): once per character, at the moment each one helps, always shown (the first-hour tips
  // start off for older players, who roll the first Bards); each opens How Bards play. Numbers come from the data.
  function bardCard(key) {
    const P = G.S && G.S.player; if (!P || P.cls !== 'bard' || G.rehearsalNow()) return; // the Rehearsal's own steps teach there
    P.bardSeen = P.bardSeen || {}; if (P.bardSeen[key]) return;
    const R = E.RHYTHM, L = R.lute, win = L.win / L.len, inst = (k) => { const a = D.ABILITIES['play_' + k], r = R[k]; return `${a.name.replace(/^Play the /, '')}: ${r.len} sec rounds, a ${r.win} sec beat, up to ${r.max} verses. Tap its button outside a fight to switch.`; };
    const C = {
      finale: ['Finale ready', 'Every verse is gold. Tap the song off the beat to play them all at once in a burst.', () => bardDemo({ left: 0.6, win, verses: L.max, max: L.max, finale: true })],
      lapse: ['Song ran out', 'A song that runs out loses its verses. Tap it on the gold beat to keep it playing.', () => bardDemo({ left: 0.02, win, verses: 0, max: L.max })],
      second: ['Two songs', `Up to ${E.SONG_SLOTS} songs play at once, on one shared beat. A new song takes the place of the one started first.`, () => img(abIcon('marching_song'))],
      drum: ['New instrument', inst('drum'), () => img(abIcon('play_drum'))],
      horn: ['New instrument', inst('horn'), () => img(abIcon('play_horn'))],
      talents: ['Bard talents', 'Bard talents change how songs work: Hero → Abilities → Talents.', () => img(abIcon('song_of_rest'))],
    }[key];
    if (!C) return;
    P.bardSeen[key] = 1; G.save();
    const pic = C[2](); pic.classList.add('tip-pic');
    const el = h('div', { class: 'tip-card bard-card' }, h('div', { class: 'tip-row' }, pic, h('div', { class: 'tip-t' }, h('b', { style: { color: 'var(--gold)' } }, C[0] + ' '), C[1])),
      h('div', { class: 'tip-b' }, h('button', { class: 'chip', onclick: () => { el.remove(); openBardHow(); } }, 'How Bards play'), h('button', { class: 'chip gold', onclick: () => el.remove() }, 'Got it')));
    putCard(el);
    setTimeout(() => el.remove(), 14000);
  }
  // telegraphs (#179): a boss's red bar over its head and in the target frame, with the answer's icon on its left (your
  // own interrupt or defensive, or Step Back); the bar fills as the cast runs, and lands when it is full
  // a slam on the tank (#179) also shows who has answered: a shield for a raid tank's brace, a plus for the mend, a diamond for each kick that counts (1-3, by the boss's style); a steel bar once the tank's defensive is up
  function teleBar(cls) { return h('div', { class: 'tbar' + (cls ? ' ' + cls : ''), hidden: true }, h('span', { class: 'tb-ic' }), h('i'), h('b'), h('span', { class: 'tb-pips', hidden: true }, h('i', { class: 'pg', hidden: true }), h('i', { class: 'pm' }), h('i', { class: 'pk' }), h('i', { class: 'pk' }), h('i', { class: 'pk' }))); }
  // of your answers, the one that is ready (two ready: the shorter cooldown, so a Paladin sees Holy Shield before Divine
  // Protection), else the one ready soonest (#597)
  function teleIconId(ans) {
    const u = G.pUnit, C = G.fight, have = u ? E.answersOf(u, ans === 'kick' ? 'cut' : ans) : [];
    const left = (id) => Math.max(0, ((u.cds || {})[id] || 0) - (C ? C.t : 0));
    const off = (id) => (u && E.formOk && !E.formOk(u, id) ? 1 : 0); /* one the form can use first: a bear is never shown a heal it can't cast */
    const best = have.slice().sort((a, b) => off(a) - off(b) || left(a) - left(b) || (D.ABILITIES[a].cd || 0) - (D.ABILITIES[b].cd || 0))[0];
    return best || (ans === 'step' ? 'step_back' : ans === 'cut' || ans === 'kick' ? D.INTERRUPTS[G.S.player.cls] : 'shield_wall');
  }
  function paintTele(bar, C, u) {
    if (!bar) return;
    const t = u && !u.dead && u.tele;
    if (!t) { if (!bar.hidden) { bar.hidden = true; bar.dataset.id = ''; } return; }
    if (bar.dataset.id != t.id) { bar.dataset.id = t.id; bar.hidden = false; bar.dataset.sz = ''; bar.classList.remove('drop'); } // a new telegraph starts at its full size
    { const mine = G.pUnit && E.teleFor(C, G.pUnit).find((x) => x.m === u); /* your own answer's icon: a slam on the tank asks a healer for a mend, the others for a kick */
      const id = teleIconId(mine ? mine.ans : E.teleAnswer(t)); /* recomputed while the bar is up: the one ready now (#597) */
      if (bar.dataset.ic !== id) { bar.dataset.ic = id; const ic = bar.querySelector('.tb-ic'); ic.innerHTML = ''; ic.append(img(abIcon(id))); } }
    const team = t.who === 'target', blocked = team && E.teleBlocked(C, t), size = team ? E.teleSize(t) : 0;
    const name = blocked ? `${t.name}: blocked` : team ? `${t.name} ${size}x` : t.name; // a slam shrinks as the team answers it
    const nb = bar.querySelector('b');
    if (nb.textContent !== name) { nb.textContent = name; if (team && bar.dataset.sz && +bar.dataset.sz > size) { bar.classList.remove('drop'); void bar.offsetWidth; bar.classList.add('drop'); setTimeout(() => bar.classList.remove('drop'), 500); } }
    bar.dataset.sz = size;
    bar.classList.toggle('blocked', blocked);
    if (team) { const top = E.teleNum(t, 'size'), lo = E.teleNum(t, 'floor'); bar.style.setProperty('--heat', String(top > lo ? Math.max(0, Math.min(1, (top - size) / (top - lo))) : 0)); } // 0 unanswered (ember red) .. 1 at its floor (amber)
    const pips = bar.querySelector('.tb-pips');
    if (pips) {
      pips.hidden = !team || blocked;
      if (team) { pips.querySelector('.pm').classList.toggle('on', !!t.mended); const pg = pips.querySelector('.pg'); pg.hidden = t.brace == null; pg.classList.toggle('on', !!t.braced); const cap = E.teleNum(t, 'kickCap'); pips.querySelectorAll('.pk').forEach((k, i) => { k.hidden = i >= cap; k.classList.toggle('on', i < t.kicks.size); }); pips.classList.toggle('full', t.kicks.size >= cap); }
    }
    bar.querySelector('i').style.width = Math.min(100, ((C.t - t.start) / (t.until - t.start)) * 100) + '%';
  }
  // the first red bar a character sees: what it is and what to press, once
  function teleCard(ans) {
    const P = G.S.player, team = ans === 'mend' || ans === 'kick';
    if (team ? P.teleSlamSeen : P.teleSeen) return;
    if (team) P.teleSlamSeen = 1; else P.teleSeen = 1; G.save();
    const pic = img(abIcon(teleIconId(ans))); pic.classList.add('tip-pic');
    const el = h('div', { class: 'tip-card fight-tip' }, h('div', { class: 'tip-row' }, pic, h('div', { class: 'tip-t' }, h('b', { style: { color: '#ff7a52' } }, team ? 'Slam on your tank! ' : 'Red bar! '),
      team ? 'Shield or heal the tank, or interrupt the boss, before the bar fills. Each answer makes the slam smaller.' : 'A red bar is an attack you can answer. Press the glowing button before it fills.')),
      h('div', { class: 'tip-b' }, h('button', { class: 'chip gold', onclick: () => el.remove() }, 'Got it')));
    putCard(el);
    setTimeout(() => el.remove(), 14000);
  }
  function reactionCard(pr) {
    const P = G.S.player, key = pr.aura || pr.on[0]; P.procSeen = P.procSeen || {};
    if (P.procSeen[key]) return;
    P.procSeen[key] = 1; G.save();
    const el = h('div', { class: 'tip-card fight-tip' }, h('div', { class: 'tip-t' }, h('b', { style: { color: 'var(--gold)' } }, 'New reaction! '), pr.teach),
      h('div', { class: 'tip-b' }, h('button', { class: 'chip gold', onclick: () => el.remove() }, 'Got it')));
    putCard(el);
    setTimeout(() => el.remove(), 14000);
  }
  // finding crafting (#76): from level 5, once per character with no profession, shown even with tips off (a player who
  // skips text must still find it). In a trainer town its button opens the trainer; elsewhere it shows the way.
  function profCard() {
    const P = G.S && G.S.player;
    if (!P || P.level < 5 || P.profTipSeen || G.knownProfIds().length || G.S.run || lessonsOn()) return; // with lessons on, the Handbook's lesson says it
    const t = G.nearestTrainer(); if (!t) return;
    P.profTipSeen = 1; G.save();
    const N = D.NPCS[t.npc], here = !t.secs;
    const el = h('div', { class: 'tip-card' }, h('div', { class: 'tip-t' }, h('b', { style: { color: 'var(--gold)' } }, 'Professions! '),
      'Profession trainers teach gathering and crafting. You can learn two. ', here ? `One is here: ${N.name}.` : `The nearest: ${N.name} in ${D.PLACES[t.place].name} (about ${t.secs} s).`),
      h('div', { class: 'tip-b' }, h('button', { class: 'chip gold', onclick: () => { el.remove(); if (here) openNpc(t.npc); else routeDialog(t.place); } }, here ? 'Open trainer' : 'Show the way'),
        h('button', { class: 'chip', onclick: () => el.remove() }, 'Got it')));
    putCard(el);
  }
  const profCardSoon = () => { const P = G.S && G.S.player; if (P && P.level >= 5 && !P.profTipSeen && !G.knownProfIds().length) whenCalm(profCard); };
  // one teaching card on screen at a time (play-test: a level-10 tip, the Bard's and the professions card stacked on one
  // spot over Talents): a card that comes while another shows waits its turn and shows when that one goes. A card closed
  // before its turn (a fight banner's timer) never shows.
  function putCard(el) {
    const host = document.getElementById('app') || document.body;
    el.remove = function () { this._dropped = true; Element.prototype.remove.call(this); };
    ui.cardQ = ui.cardQ || [];
    if (host.querySelector(':scope > .tip-card:not(.reh-card)')) { ui.cardQ.push(el); return; }
    host.append(el);
    if (!ui.cardMO && window.MutationObserver) {
      ui.cardMO = new MutationObserver(() => {
        if (host.querySelector(':scope > .tip-card:not(.reh-card)')) return;
        let next; while ((next = (ui.cardQ || []).shift()) && next._dropped);
        if (next) host.append(next);
      });
      ui.cardMO.observe(host, { childList: true });
    }
  }
  function tip(id) {
    const s = tipState(); if (s.off || s.seen.includes(id) || !TIPS[id]) return;
    s.seen.push(id); saveTips(s);
    ui.tipQueue = (ui.tipQueue || []).concat([id]);
    if (!ui.tipEl) nextTip();
  }
  // One rule for every popup that interrupts (issue #24): it waits for a calm moment, with no fight, no run, no open sheet,
  // dialog or cutscene, so it never takes a tap meant for something else. A new popup uses whenCalm and gets the rule.
  const isCalm = () => !!G.S && !G.fight && !G.S.run && !G.S.queue && !G.paused && !ui.sheet && !ui.dialog && !(window.CS && CS.playing);
  function whenCalm(fn) { if (!G.S) return; if (!isCalm()) return setTimeout(() => whenCalm(fn), 2000); fn(); }
  // tips wait only for no sheet, dialog or cutscene (#35): a tip about the fight or the run shows during it; invites keep
  // whenCalm's full calm (#12, #24)
  const tipCalm = () => !!G.S && !G.paused && !ui.sheet && !ui.dialog && !(window.CS && CS.playing);
  function nextTip() {
    clearTimeout(ui.tipWait);
    if ((ui.tipQueue || []).length && !tipCalm()) { ui.tipWait = setTimeout(nextTip, 1500); return; } // a tip waits for an open screen to close (issues #8, #35)
    const id = (ui.tipQueue || []).shift(); if (!id) { ui.tipEl = null; return; }
    let gone = false, el = null; const close = () => { if (gone) return; gone = true; el.remove(); ui.tipEl = null; setTimeout(nextTip, 400); };
    if (G.fight) { // in a fight: a banner that taps pass through (it never swallows an ability press), its × or a few seconds close it
      el = h('div', { class: 'tip-card banner' }, h('div', { class: 'tip-t' }, TIPS[id]), h('button', { class: 'tip-x', onclick: close, 'aria-label': 'Close' }, '×'));
      ui.tipEl = el; putCard(el); setTimeout(close, 7000); return;
    }
    el = h('div', { class: 'tip-card' }, h('div', { class: 'tip-t' }, TIPS[id]),
      h('div', { class: 'tip-b' }, h('button', { class: 'chip gold', onclick: close }, 'Got it'),
        h('button', { class: 'chip', onclick: () => { const s = tipState(); s.off = true; saveTips(s); ui.tipQueue = []; el.remove(); ui.tipEl = null; toast('Tips off. Hero → Settings can turn them back on.', true); } }, 'Skip all tips')));
    ui.tipEl = el; putCard(el);
  }
  // ---------- bug reports (src/report.js): a prefilled GitHub issue, or a copy for Discord
  function reportDialog(err) {
    const what = h('textarea', { placeholder: 'What happened? What were you doing just before?', maxlength: '800', style: { width: '100%', height: '84px', background: '#0c0906', color: 'var(--text)', border: '1px solid #5c4526', fontSize: '14px', padding: '6px' } });
    const title = err ? `Error: ${err.message.slice(0, 80)}` : 'Bug report';
    const preview = h('pre', { class: 'report-pre' }, REPORT.details().join('\n') + (REPORT.errors().length ? `\n\n${REPORT.errors().length} error(s) caught this session` : ''));
    showDialog([h('h3', null, 'Report a bug'),
      h('p', { class: 'ai-note', style: { margin: 0 } }, 'This opens a new issue on the game\'s GitHub with these details filled in (you need a GitHub account). No save data is sent. Or copy the report and paste it in the Discord.'),
      what, preview,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => { UPD.open(REPORT.issueUrl(title, what.value)); closeDialog(); } }, 'Open on GitHub'),
        h('button', { class: 'btn alt', onclick: () => { const t = REPORT.text(what.value); try { navigator.clipboard.writeText(t).then(() => toast('Report copied', true), () => toast('Could not copy')); } catch (e) { toast('Could not copy'); } } }, 'Copy report')),
      window.FLOG && FLOG.lost() ? h('p', { class: 'ai-note', style: { margin: '6px 0 0' } }, 'Lost a fight? Attach its log: every hit, heal and red bar of the last fight you lost.') : null,
      fightLogButton('btn alt wide'),
      h('button', { class: 'btn alt wide', onclick: closeDialog }, 'Cancel')], true);
  }
  // an error while playing: a small notice (once per kind of error), never a blocking dialog
  if (window.REPORT) REPORT.onError((e) => {
    ui.reported = ui.reported || new Set(); if (ui.reported.has(e.message)) return; ui.reported.add(e.message);
    setTimeout(() => {
      if (!document.body) return;
      const n = h('div', { class: 'err-note' }, h('span', null, 'Something went wrong.'),
        h('button', { class: 'chip gold', onclick: () => { n.remove(); reportDialog(e); } }, 'Report'),
        h('button', { class: 'chip', onclick: () => n.remove() }, 'Dismiss'));
      (document.getElementById('app') || document.body).append(n);
      setTimeout(() => n.remove(), 20000);
    }, 50);
  });
  // ---------- Lore Journal (src/data/lore*.js): story recaps, Legends, dungeons (first clear) and zones (first visit)
  const LORE_READ = 'azsolo.loreread';
  const loreRead = () => { try { return new Set(JSON.parse(localStorage.getItem(LORE_READ) || '[]')); } catch (e) { return new Set(); } };
  function markLoreRead(k) { G.lessonDo('lore'); const s = loreRead(); if (s.has(k)) return; s.add(k); try { localStorage.setItem(LORE_READ, JSON.stringify([...s])); } catch (e) { } }
  let zonePlaces = null; // zone name -> its place ids, built once
  const placesOf = (zone) => { if (!zonePlaces) { zonePlaces = {}; for (const [k, p] of Object.entries(D.PLACES)) (zonePlaces[p.zone] = zonePlaces[p.zone] || []).push(k); } return zonePlaces[zone] || []; };
  const dungeonActs = (dg) => Object.keys(D.ACTIVITIES).filter((a) => D.ACTIVITIES[a].dungeon === dg);
  function loreLvl(E) {
    if (E.lvl != null) return E.lvl;
    if (E.dungeon) return Math.min(...dungeonActs(E.dungeon).map((a) => D.ACTIVITIES[a].minLvl), 60);
    if (E.zone) return Math.min(...placesOf(E.zone).map((k) => (D.PLACES[k].lvl || [1])[0]), 60);
    return 1;
  }
  function loreOpen(k) {
    const E = (D.LORE || {})[k]; if (!E || !G.S) return false;
    const P = G.S.player;
    if (E.open) return true;
    if (E.quest) return !!P.done[E.quest];
    if (E.dungeon) return dungeonActs(E.dungeon).some((a) => ((P.codex || {})[a] || {}).clears > 0);
    if (E.zone) return placesOf(E.zone).some((k2) => P.visited && P.visited[k2]);
    if (E.book) return !!(P.books && P.books[k]);
    return !!(E.chapter && window.CS && CS.unlocked().has(E.chapter));
  }
  // where a book turns up: the dungeon of its first source, or the zone of a rare
  function bookWhere(E) {
    const m = Object.keys(E.from || {})[0]; if (!m) return '';
    for (const dk in D.DUNGEONS) if (D.DUNGEONS[dk].pulls.some((p) => p.mobs.includes(m))) { const A = Object.values(D.ACTIVITIES).find((a) => a.dungeon === dk); return A ? `in ${B.midName(A.name)}` : ''; }
    const pl = Object.values(D.PLACES).find((p) => (p.named || {})[m] || (p.mobs || []).some((x) => x[0] === m));
    return pl ? `in ${pl.zone}` : '';
  }
  // pages for places you can never reach (the other faction's dungeons and cities) are left out of the list
  function loreVisible(k) {
    const E = D.LORE[k]; if (loreOpen(k)) return true;
    if (E.dungeon) return dungeonActs(E.dungeon).some((a) => G.activityBlock(a) !== 'hidden');
    if (E.zone) return placesOf(E.zone).some((pl) => pl === G.S.player.place || G.canReach(G.S.player.place, pl));
    if (E.book) return !E.faction || E.faction === 'both' || E.faction === G.myFaction();
    return true;
  }
  const firstSentence = (t) => { const s = t.split(/(?<=[.!?])\s/)[0]; return /[.!?]$/.test(s) ? s : s + '.'; };
  const loreKeys = () => Object.keys(D.LORE || {});
  const loreUnread = () => { const r = loreRead(); return loreKeys().filter((k) => loreOpen(k) && !r.has(k)).length; };
  function loreHint(E) {
    if (E.quest) return 'Finish the story of this Legend to unlock.';
    if (E.dungeon) return 'Clear it once to unlock.';
    if (E.zone) return 'Travel there to unlock.';
    if (E.book) { const w = bookWhere(E); return w ? `Said to be found ${w}.` : 'Found somewhere in the world.'; }
    const ch = window.CS && CS.byId(E.chapter);
    return ch && ch.level ? `Unlocks with the chapter at level ${ch.level}.` : 'Unlocks as the story goes on.';
  }
  // a toast when a page opens during play (not for the pages you already had when you logged in)
  function loreNotice() {
    if (!G.S) return;
    const open = loreKeys().filter(loreOpen);
    if (!ui.loreSeen || ui.loreSeenFor !== G.S.id) { ui.loreSeen = new Set(open); ui.loreSeenFor = G.S.id; return; }
    for (const k of open) if (!ui.loreSeen.has(k)) { ui.loreSeen.add(k); toast(`New in your Lore Journal: ${D.LORE[k].title}`, true); }
  }
  const LORE_TABS = [['story', 'Story', ['story']], ['legend', 'Legends', ['legend']], ['dungeon', 'Dungeons', ['dungeon']], ['zone', 'Zones', ['zone']], ['book', 'Library', ['book']]];
  // what opens the next locked page of a tab, for the one line that stands for them all
  function loreNext(E) {
    const L = G.S.player.level, ch = E.chapter && window.CS && CS.byId(E.chapter);
    if (E.dungeon || E.zone) return L >= loreLvl(E) - 5 ? `Next: ${E.dungeon ? 'clear' : 'visit'} ${B.midName(E.title)}` : `Next: level ${loreLvl(E)}`;
    return ch && ch.level > L ? `Next: level ${ch.level}` : loreHint(E);
  }
  function openLore(key) {
    ui.loreKey = key || null; ui.loreLocked = false;
    openSheet('lore', 'Lore Journal', 'The story so far, to read at your own pace', (b) => {
      const k = ui.loreKey, E = k && D.LORE[k];
      const tabOf = (sec) => (LORE_TABS.find((t) => t[2].includes(sec)) || LORE_TABS[0])[0];
      if (E) ui.loreTab = tabOf(E.section);
      ui.loreTab = ui.loreTab || 'story';
      const read = loreRead();
      const tabs = h('div', { class: 'tabs lore-tabs' });
      for (const [t, label, secs] of LORE_TABS) {
        const keys = loreKeys().filter((x) => secs.includes(D.LORE[x].section)); if (!keys.length) continue;
        const fresh = keys.some((x) => loreOpen(x) && !read.has(x));
        tabs.append(h('button', { class: (ui.loreTab === t ? 'on' : '') + (fresh ? ' dot' : ''), onclick: () => { ui.loreTab = t; ui.loreKey = null; ui.loreLocked = false; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } }, label));
      }
      b.append(h('div', { class: 'sheet-stick' }, tabs));
      const tab = LORE_TABS.find((t) => t[0] === ui.loreTab) || LORE_TABS[0];
      const inTab = loreKeys().filter((x) => tab[2].includes(D.LORE[x].section) && loreVisible(x));
      if (tab[0] !== 'story') inTab.sort((x, y) => loreLvl(D.LORE[x]) - loreLvl(D.LORE[y]));
      if (E && loreOpen(k)) {
        markLoreRead(k); renderNavDots();
        const open = inTab.filter(loreOpen), i = open.indexOf(k);
        const page = h('div', { class: 'lore-page' }, h('h3', null, E.title), ...E.text.map((p) => h('p', null, p)));
        if (E.bosses) {
          page.append(h('div', { class: 'sec-h' }, 'Who waits inside'));
          const list = h('div', { class: 'lore-bosses' });
          for (const [mob, note] of Object.entries(E.bosses)) list.append(h('div', { class: 'lore-boss' }, h('div', { class: 'ic mob' }, img(mobArt(mob))), h('div', null, h('b', null, D.MOBS[mob] ? D.MOBS[mob].name : mob), h('p', null, note))));
          page.append(list);
        }
        b.append(page, h('div', { class: 'btn-row' },
          h('button', { class: 'btn alt', disabled: i <= 0, onclick: () => { ui.loreKey = open[i - 1]; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } }, '‹ Previous'),
          h('button', { class: 'btn alt', onclick: () => { ui.loreKey = null; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } }, 'All pages'),
          h('button', { class: 'btn alt', disabled: i < 0 || i >= open.length - 1, onclick: () => { ui.loreKey = open[i + 1]; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } }, 'Next ›')));
        return;
      }
      // the pages you have, unread ones first (the story keeps its order), a screen at a time; the locked ones are one
      // line that says what opens next, and a tap lists them with how each opens
      const L = G.S.player.level, has = inTab.filter(loreOpen), locked = inTab.filter((x) => !loreOpen(x)), list = h('div', { class: 'list lore-list' });
      const go = (on) => () => { ui.loreLocked = on; ui.sheetFn(); ui.sheetBody.scrollTop = 0; };
      if (ui.loreLocked && locked.length) {
        const pg = pageOf('lorelocked_' + tab[0], locked, 7);
        for (const x of pg.items) {
          const P = D.LORE[x], place = P.dungeon || P.zone;
          // a locked dungeon or zone keeps its name once you are near its level; story pages stay hidden
          list.append(h('div', { class: 'row locked' }, h('div', { class: 'ic' }, h('span', { class: 'mark grey' }, '·')),
            h('div', { class: 't' }, h('b', null, place && L >= loreLvl(P) - 5 ? P.title : '???'), h('small', null, place ? `Level ${loreLvl(P)}. ${loreHint(P)}` : loreHint(P)))));
        }
        b.append(h('div', { class: 'sec-h' }, h('button', { class: 'chip', onclick: go(false) }, `‹ ${tab[1]}`), 'Locked', h('small', { class: 'tnum' }, `${locked.length} ${locked.length === 1 ? 'page' : 'pages'}`)), list);
        if (pg.bar) b.append(pg.bar);
        return;
      }
      if (tab[0] !== 'story') has.sort((x, y) => read.has(x) - read.has(y));
      const pg = pageOf('lore_' + tab[0], has, 7);
      for (const x of pg.items) {
        const P = D.LORE[x];
        list.append(h('button', { class: 'row', onclick: () => { ui.loreKey = x; ui.sheetFn(); ui.sheetBody.scrollTop = 0; } },
          h('div', { class: 'ic' + (P.dungeon ? ' mob' : '') }, img(P.dungeon && P.bosses ? mobArt(Object.keys(P.bosses).pop()) : art('icon', 'journal'))),
          h('div', { class: 't' }, h('b', null, P.title), h('small', null, firstSentence(P.text[0]))),
          h('div', { class: 'r' }, read.has(x) ? '›' : h('span', { class: 'chip gold lore-new' }, 'New'))));
      }
      if (locked.length) list.append(h('button', { class: 'row nav lore-more', onclick: go(true) },
        h('div', { class: 't' }, h('b', null, `${locked.length} locked`), h('small', null, loreNext(D.LORE[locked[0]]))), h('div', { class: 'r' }, '›')));
      b.append(h('div', { class: 'sec-h' }, tab[1], h('small', { class: 'tnum' }, `${has.length}/${inTab.length} pages`)), list);
      if (pg.bar) b.append(pg.bar);
    });
  }
  const chapterReady = (c) => (!c.after || c.after.some((q) => G.S && G.S.player.done[q])) && (!c.movie || (D.PREPATCH && D.PREPATCH.live && G.prepatchOpen())); // the saga's opening movie: once you reach the pre-patch
  // the scenes this character can have, and which are open: seen, or passed (a scene you went by before it existed)
  const myChapters = () => (window.CS ? CS.CHAPTERS : []).filter((c) => !(c.faction && G.S && c.faction !== G.myFaction()));
  function chapterOpen(ch, un) {
    const P = G.S && G.S.player, passed = P && (ch.scene ? (ch.quest ? [].concat(ch.quest).some((q) => P.done[q] || (ch.on === 'accept' && P.quests[q])) : P.level >= ch.level)
      : !ch.instance && !ch.legend && P.level >= ch.level && chapterReady(ch)); // a chapter you have reached, by the rule that plays it
    return !!((un.has(ch.id) || (ch.legend && !ch.scene) || passed) && ch.shots); // legend lore is open from the start
  }
  // Theater: a wall of posters, six to a page, the ones you can play first
  function openTheater() {
    ui.pages = Object.assign(ui.pages || {}, { theater: 0 });
    openSheet('theater', 'Theater', 'Replay the scenes you have reached', (b, title) => {
      const un = window.CS ? CS.unlocked() : new Set(), kind = (c) => (c.instance ? 'inst' : c.legend ? 'leg' : 'story'), all = myChapters(), open = (c) => chapterOpen(c, un);
      const tabs = [['story', 'Story'], ['leg', 'Legends'], ['inst', 'Dungeons & Raids']].filter(([k]) => all.some((c) => kind(c) === k)), tab = tabs.some(([k]) => k === ui.theaterTab) ? ui.theaterTab : tabs.length ? tabs[0][0] : null;
      title.querySelector('small').textContent = `Open: ${all.filter(open).length}/${all.length}`;
      if (!tab) return;
      const mine = all.filter((c) => kind(c) === tab); if (tab === 'story') mine.sort((x, y) => (x.level || 0) - (y.level || 0));
      const pg = pageOf('theater', mine.filter(open).concat(mine.filter((c) => !open(c))), 6);
      // the first real picture in the scene; one filmed wherever you stand has none, so it shows the realm at dawn
      const still = (c) => { const bg = ((c.shots || []).map((s) => s.bg).find((x) => x && !x.includes('@')) || 'story:azeroth_dawn').split(':'); return img(art(bg[0], bg[1])); };
      const poster = (ch) => {
        const on = open(ch), secret = ch.scene && !on, due = !!G.S && G.S.player.level >= (ch.level || 0); /* the level is there: it waits on a quest */
        const why = ch.scene ? 'Plays during a quest. Keep going!' : ch.instance ? 'Enter the dungeon to unlock.' : ch.movie ? 'Clear a level-60 raid to unlock.' : !ch.shots ? 'Arrives with a later update.' : due ? 'Continue the story quests to unlock.' : `Reach level ${ch.level} to unlock.`;
        const name = secret ? (ch.legend ? 'Legend scene' : 'Story scene') : ch.title, sub = on ? 'Play' : !ch.shots ? 'Coming' : ch.instance ? 'Not entered' : ch.movie ? 'Clear a raid' : due ? 'In a quest' : `Level ${ch.level}`;
        return h('button', { class: 'th-card' + (on ? '' : ' locked'), 'aria-label': `${name}, ${on ? 'play' : 'locked, ' + sub}`, onclick: () => { if (!on) toast(why); else if (G.fight) toast('Not during a fight.'); else { closeSheet(); playChapter(ch.id); } } },
          h('span', { class: 'th-still' }, secret ? h('b', null, '?') : still(ch), on ? h('i', { 'aria-hidden': 'true' }, '▶') : null, on ? null : h('em', null, sub)), h('b', null, name));
      };
      put(b, tabRow(tabs.map(([k, l]) => { const c = all.filter((x) => kind(x) === k); return [k, l, `${c.filter(open).length}/${c.length}`]; }), tab, (k) => { ui.theaterTab = k; ui.pages.theater = 0; }), h('div', { class: 'th-wall' }, ...pg.items.map(poster)), pg.bar);
    });
  }
  function banner(text, sub) {
    const b = h('div', { class: 'banner' }, text, sub ? h('small', null, sub) : null);
    els.scene.append(b); setTimeout(() => b.remove(), 2900);
  }

  // ============================================================ character creation
  // the roles a class can queue as, read from its data (#245: Warrior and Priest gained Damage, and a hand-written list missed it)
  const roleLine = (c) => { const r = D.CLASSES[c].roles || [D.CLASSES[c].role]; return r.length >= 3 ? 'Any role' : r.length === 1 ? { tank: 'Tank', healer: 'Healer', dps: 'Damage' }[r[0]] : r.map((x) => ({ tank: 'Tank', healer: 'Heal', dps: 'Damage' })[x]).join(' / '); }; // one word for damage (#495)
  const CLASS_BLURB = {
    warrior: 'Tank or damage. Wears mail, holds the enemy\'s attention or hits hard. Rage builds as you hit and get hit.',
    mage: 'Damage. Fire and frost from range. Fragile, and thirsty for mana.',
    priest: 'Healer or damage. Keeps the group alive, or turns to Shadow and hurts from range.',
    rogue: 'Damage. Fast strikes build combo points; finishers spend them.',
    paladin: 'Healer or tank. Holy knight in mail: seals and Verdict in melee, Holy Light to heal.',
    warlock: 'Damage. Curses and shadow from range, with a demon at your side. Trades health for mana.',
    shaman: 'Damage or healer. Lightning and earth shocks, totems for the party, and healing waves.',
    hunter: 'Damage. Shoots from range with a bow. At level 10 you tame a beast to fight beside you.',
    druid: 'Healer, tank or damage. Nature spells and heals; at level 10, Bear Form makes you a tank.',
    bard: 'Healer or damage. Songs that grow when you tap on the beat; daggers, staves and an instrument.',
  };
  // ============================================================ in-app updater (v9.3, src/update.js)
  // Checks when the character list opens and whenever you come back to the app (at most every 10 min here, and
  // update.js reuses GitHub's answer for 30 min). If a dialog or a fight is in the way, the offer waits for it.
  function autoUpdateCheck() {
    if (!window.UPD) return;
    const t = Date.now(); if (ui.updAt && t - ui.updAt < 10 * 60000) return; ui.updAt = t;
    UPD.check(false).then((rel) => { if (rel && rel.newer && !rel.skipped) offerUpdate(rel); }).catch(() => {});
  }
  // an offer held back by a fight or a dialog shows once the way is clear
  setInterval(() => { if (ui.updPending && !ui.dialog) offerUpdate(ui.updPending); }, 5000);
  function offerUpdate(rel) {
    // a browser that just reloaded for this version but still got the old one: the site is still updating
    if (!UPD.inApp() && UPD.justReloadedFor(rel.latest)) { if (!ui.updWaitToast) { ui.updWaitToast = true; toast(`${rel.latest} is still reaching the site. Try again in a few minutes.`, true); } return; }
    if (ui.dialog || G.fight || (G.S && G.S.run && G.S.run.phase !== 'done')) { ui.updPending = rel; return; }
    ui.updPending = null; updateDialog(rel);
  }
  function manualUpdateCheck() {
    if (!window.UPD) return;
    toast('Checking for updates...');
    UPD.check(true).then((rel) => {
      if (!rel) return toast("Couldn't reach GitHub. Check your connection.");
      if (rel.newer) updateDialog(rel); else toast(`You're up to date (v${UPD.current()}).`);
    });
  }
  function updateDialog(rel) {
    const cur = UPD.current(), inApp = UPD.inApp() && rel.apk;
    const notes = h('div', { class: 'upd-notes', style: { textAlign: 'left', maxHeight: '42vh', overflowY: 'auto', margin: '8px 0', padding: '8px 10px', background: '#0c0906', border: '1px solid #3a2c18', borderRadius: '3px', fontSize: '14px', lineHeight: '1.4' } });
    notes.innerHTML = UPD.notesHtml(rel.notes) || '<p>No details were written for this release.</p>';
    const status = h('p', { class: 'ai-note', style: { minHeight: '1.2em' } });
    const bar = h('div', { style: { height: '8px', background: '#1a140c', border: '1px solid #3a2c18', borderRadius: '4px', overflow: 'hidden', display: 'none' } }, h('i', { style: { display: 'block', height: '100%', width: '0%', background: 'var(--gold)' } }));
    const row = h('div', { class: 'btn-row' });
    const later = h('button', { class: 'btn alt', onclick: closeDialog }, 'Later');
    const skip = h('button', { class: 'btn alt', onclick: () => { UPD.skip(rel.latest); closeDialog(); toast(`Skipped ${rel.latest}. Hero has a manual check.`); } }, 'Skip this version');
    const permissionStep = () => {
      status.textContent = 'Android needs your OK once: allow Realm of Loner to install apps, then come back and tap Install.';
      row.innerHTML = '';
      row.append(h('button', { class: 'btn', onclick: () => UPD.askPermission() }, 'Open settings'),
        h('button', { class: 'btn alt', onclick: () => UPD.install().then((r) => { if (r === 'need_permission') status.textContent = 'Not allowed yet. Turn on "Allow from this source" for Realm of Loner.'; else status.textContent = 'Opening the installer...'; }).catch((e) => { status.textContent = 'Install failed: ' + ((e && e.message) || 'unknown error'); }) }, 'Install'), later);
    };
    const web = !UPD.inApp();
    const go = h('button', { class: 'btn', onclick: async () => {
      if (web) { if (G.S) G.save(); UPD.reloadWeb(rel.latest); return; }
      if (!inApp) { UPD.open(rel.url); return; }
      if (G.S) G.save();
      go.disabled = true; later.disabled = true; skip.disabled = true; bar.style.display = 'block';
      try {
        const r = await UPD.download(rel, (f) => { bar.firstChild.style.width = Math.round(f * 100) + '%'; status.textContent = `Downloading... ${Math.round(f * 100)}%`; });
        bar.firstChild.style.width = '100%';
        if (r === 'need_permission') permissionStep();
        else status.textContent = 'Opening the installer... Your characters stay: the update keeps this phone\'s saves.';
      } catch (e) {
        status.textContent = 'Download failed: ' + ((e && e.message) || 'unknown error') + '. Try again, or get it from the release page.';
        go.disabled = false; later.disabled = false; skip.disabled = false;
        go.textContent = 'Try again';
        row.append(h('button', { class: 'btn alt', onclick: () => UPD.open(rel.url) }, 'Release page'));
      }
    } }, web ? 'Reload to update' : inApp ? `Update now${rel.size ? ` (${(rel.size / 1048576).toFixed(0)} MB)` : ''}` : 'Open the release page');
    row.append(go, later, skip);
    showDialog([h('h3', null, rel.beta ? 'Beta update available' : 'Update available'), h('p', null, h('b', { style: { color: 'var(--gold)' } }, rel.name), h('br'), `You have v${cur}.`), notes, bar, status, row], false);
  }

  // Settings → About (since v10 the world, story and art are our own, so the old fan-project notice is gone)
  const ABOUT_NOTE = 'Realm of Loner: a single-player online RPG where everyone else on the realm is simulated. The world of Caldreth, its story, art, music and code are all original. Free to play, and it will stay free.';
  // the title on the character screens: the lantern from the app icon over the lettering, and the tagline
  const LANTERN_MARK = '<svg viewBox="-24 -46 48 80" aria-hidden="true"><defs><linearGradient id="tlg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c8"/><stop offset=".6" stop-color="#ffd67a"/><stop offset="1" stop-color="#f4a840"/></linearGradient></defs>'
    + '<circle cx="0" cy="-37" r="5" fill="none" stroke="#140f09" stroke-width="5"/><circle cx="0" cy="-37" r="5" fill="none" stroke="#e6b450" stroke-width="2.4"/>'
    + '<path d="M-13,-24 L13,-24 L9,-31 L-9,-31 Z" fill="#6a4c26" stroke="#140f09" stroke-width="3" stroke-linejoin="round"/>'
    + '<path d="M-15,-24 L15,-24 L12,22 L-12,22 Z" fill="url(#tlg)" stroke="#140f09" stroke-width="3.4" stroke-linejoin="round"/>'
    + '<path d="M-5.5,6 C-5.5,-3 0,-9 0,-15 C3.5,-8 6.5,-3 6.5,5 C6.5,10 3.5,13 0.5,13 C-3,13 -5.5,10 -5.5,6 Z" fill="#ff9a2e" stroke="#c85a10" stroke-width="1.3"/>'
    + '<path d="M-14.5,-9 L14,-9 M-13.5,7 L13,7 M0,-24 L0,22" stroke="#6a4c26" stroke-width="2.2"/>'
    + '<path d="M-16,22 L16,22 L12,29 L-12,29 Z" fill="#6a4c26" stroke="#140f09" stroke-width="3" stroke-linejoin="round"/></svg>';
  // while a festival is on, the title screens wear it (v10.13, #226): festSky() behind them, its tagline under the title
  const festNow = () => (window.G && G.liveEvents ? G.liveEvents()[0] : null);
  // while the Ruinfall Saga is on (#524), the name and the saga are one logo (art/ruinfall/wordmark.py); a festival keeps its line under it
  // a festival with its own logo takes the title for its weeks (Longnight); else the saga's; else the lantern and name
  const FEST_LOGO = { longnight: 'longnightLogo', lanternwake: 'lanternwakeLogo' };
  const titleMark = () => festNow() && ART[FEST_LOGO[festNow()]] ? [h('div', { class: 'title-logo', role: 'img', 'aria-label': `Realm of Loner: ${D.EVENTS[festNow()].name}`, html: ART[FEST_LOGO[festNow()]] }),
    h('div', { class: 'tagline' }, evDates(festNow()))]
    : sagaNow() && ART[D.SAGA.logo] ? [h('div', { class: 'title-logo', role: 'img', 'aria-label': `Realm of Loner: ${D.SAGA.name}`, html: ART[D.SAGA.logo] }),
    festNow() ? h('div', { class: 'tagline' }, `${D.EVENTS[festNow()].name} · ${evDates(festNow())}`) : null].filter(Boolean) : ART.gameLogo && !festNow() ? [h('div', { class: 'title-logo', role: 'img', 'aria-label': 'Realm of Loner', html: ART.gameLogo })] : [h('div', { class: 'title-lantern', html: LANTERN_MARK }),
    h('h1', { class: 'title-word' }, 'Realm ', h('span', { class: 'of' }, 'of'), ' Loner'), sagaNow() ? h('div', { class: 'tagline saga' }, h('span', { class: 'saga-mark', html: ART.emblem }), festNow() ? `${D.EVENTS[festNow()].name} · ${evDates(festNow())}` : 'The Ruinfall Saga')
      : h('div', { class: 'tagline' }, festNow() ? `${D.EVENTS[festNow()].name} · ${evDates(festNow())}` : 'A World of Your Own')];
  // the Ruinfall Saga's look (#524) from the pre-patch on, while D.SAGA is set: v11 moves D.SAGA.chapter on and swaps the logo
  const sagaNow = () => !!(ART.emblem && D.SAGA);
  // the menu's one moving piece during Lanternwake: small lanterns drifting slowly up behind the title (still with reduced motion)
  function festSky(root) {
    const k = festNow(); if (!k) return root;
    root.classList.add('fest-' + k);
    const sky = h('div', { class: 'fest-sky', 'aria-hidden': 'true' });
    for (let i = 0; i < 12; i++) sky.append(h('i', { style: { left: (4 + ((i * 37) % 92)) + '%', animationDelay: (-i * 2.3).toFixed(1) + 's', animationDuration: (22 + (i % 4) * 4) + 's', '--s': (0.6 + ((i * 7) % 5) / 10).toFixed(2) } }));
    if (k === 'longnight' && G.lnFinale()) for (let i = 0; i < 4; i++) sky.append(h('b', { style: { left: (14 + i * 22) + '%', top: (8 + (i % 2) * 14) + '%', animationDelay: (i * 1.3).toFixed(1) + 's', '--c': ['#ffc24a', '#7ad8ff', '#ff6a8a', '#ffffff'][i] } })); // the New Year finale: fireworks over the title
    root.prepend(sky); root._sky = sky;
    return root;
  }
  const clearScreen = (root) => { root.innerHTML = ''; if (root._sky) root.append(root._sky); }; // a redraw keeps the sky
  const discordLink = () => window.UPD ? h('button', { class: 'discord-link', onclick: () => UPD.open(UPD.DISCORD) }, 'Join us on Discord') : null;
  const privacyLink = (label) => window.UPD ? h('button', { class: 'discord-link', onclick: () => UPD.open(UPD.PRIVACY) }, label || 'Privacy') : null;
  const footLinks = () => h('div', { class: 'foot-links' }, discordLink(), privacyLink());
  // which music plays (v10.8): a cutscene's own, else G.musicFor (game.js) with the tracks this build ships
  const musicNow = () => ui.csMusic || G.musicFor((n) => !!(window.SND && SND.has(n)));
  // the main menu has its own theme once approved (before that, the menu stays as it was)
  const menuMusic = () => { if (!window.SND) return; const f = festNow(), fm = f && (SND.has(f) ? f : D.EVENTS[f].music); if (fm && SND.has(fm)) SND.music(fm); else if (D.PREPATCH && D.PREPATCH.live && SND.has('coronation_call')) SND.music('coronation_call'); else if (SND.has('menu')) SND.music('menu'); }; // the pre-patch's own theme until v11 sets live off // a festival's own theme once it ships
  // What's new (issue #29): the notes bundled with this build (window.AZ_NOTES), shown once per device on the first open of
  // a new version, and any time from the version tag on the main menu. A brand-new device is marked seen silently.
  const SEEN_KEY = 'azsolo.seenVersion', verNow = () => (window.UPD ? UPD.current() : String(window.AZ_VERSION || ''));
  const verLabel = () => { if (window.AZ_DEV) return `Dev build ${window.AZ_DEV.sha}`; const v = verNow(); return /-beta\./.test(v) ? `v${v} · Beta` : `v${v}`; };
  // a hidden frame-rate readout (#99), to measure the same scene in the Android app and in a browser on one phone: quick
  // taps on the title screen's version label, counted when they stop: one opens What's new (as before), five to seven
  // show or hide the readout (remembered on this device), eight or more switch the app's WebView mode (below). It
  // counts its own animation frames: the frames per second, the slowest frame of the last second, and where it runs
  // ("browser", or the app's "hybrid" or "texture" mode), so two measurements can't be mixed up
  const FPS_KEY = 'azsolo.fps', fps = { on: false, el: null, raf: 0, frames: 0, worst: 0, last: 0, since: 0 };
  function fpsTick(t) {
    if (!fps.on) return;
    if (fps.last && t - fps.last > fps.worst) fps.worst = t - fps.last;
    fps.last = t; fps.frames++; if (!fps.since) fps.since = t;
    if (t - fps.since >= 1000) { fps.el.textContent = `${Math.round((fps.frames * 1000) / (t - fps.since))} fps · slowest ${Math.round(fps.worst)} ms · ${view.mode || 'browser'}`; fps.frames = 0; fps.worst = 0; fps.since = t; }
    fps.raf = requestAnimationFrame(fpsTick);
  }
  function setFps(on) {
    fps.on = on; try { if (on) localStorage.setItem(FPS_KEY, '1'); else localStorage.removeItem(FPS_KEY); } catch (e) { }
    cancelAnimationFrame(fps.raf);
    if (!on) { if (fps.el) fps.el.remove(); fps.el = null; return; }
    if (!fps.el) { fps.el = h('div', { class: 'fps-readout', 'aria-hidden': 'true' }, '… fps'); document.body.append(fps.el); }
    Object.assign(fps, { frames: 0, worst: 0, last: 0, since: 0 }); fps.raf = requestAnimationFrame(fpsTick);
  }
  // the Android app's WebView mode (#99, lib/main.dart): "hybrid" by default, "texture" to compare; it applies the next
  // time the app starts. Asked once through the AzView bridge; null in a browser
  const view = { mode: null, seq: 0, wait: {} };
  window.AZVIEW_REPLY = (s) => { try { const r = JSON.parse(s), w = view.wait[r.id]; delete view.wait[r.id]; if (w) w(r); } catch (e) { } };
  const viewCall = (cmd, args) => new Promise((res) => { if (!(window.AzView && window.AzView.postMessage)) return res(null); const id = ++view.seq; view.wait[id] = res; window.AzView.postMessage(JSON.stringify({ id, cmd, args: args || {} })); });
  viewCall('getMode').then((r) => { if (r && r.ok) view.mode = r.value; });
  // the Android app keeps the screen on during a fight or a group run, and only then (#563); a browser has no AzView
  // the screen stays on in a fight, and in a run still going that you touched in the last 2 minutes: a cleared run
  // or a tank who walked away lets the phone sleep (#572)
  if (window.AzView) { let awake = false, touched = Date.now(); for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { touched = Date.now(); }, { capture: true, passive: true });
    setInterval(() => { const R = G.S && G.S.run, want = !!(G.S && (G.fight || (R && R.phase !== 'done' && Date.now() - touched < 120000))); if (want !== awake) { awake = want; viewCall('keepAwake', { on: want }); } }, 2000); }
  function switchViewMode() {
    if (!view.mode) return toast('Only in the Android app.');
    const next = view.mode === 'hybrid' ? 'texture' : 'hybrid';
    showDialog([h('h3', null, 'WebView mode'), h('p', null, `Now: ${view.mode}. Switch to ${next}? It applies the next time the app starts.`),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => viewCall('setMode', { mode: next }).then((r) => { closeDialog(); toast(r && r.ok ? `WebView mode: ${next} from the next start. Close and reopen the app.` : 'Could not switch.', true); }) }, `Switch to ${next}`),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Cancel'))], true);
  }
  let verTaps = 0, verTimer = 0;
  function verTap() {
    verTaps++; clearTimeout(verTimer);
    verTimer = setTimeout(() => {
      const n = verTaps; verTaps = 0;
      if (n >= 8) switchViewMode();
      else if (n >= 5) { setFps(!fps.on); toast(fps.on ? 'Frame rate shown' : 'Frame rate hidden', true); }
      else if (n === 1) showWhatsNew();
    }, 450);
  }
  try { if (localStorage.getItem(FPS_KEY) === '1') setFps(true); } catch (e) { }
  function showWhatsNew() {
    if (window.AZ_DEV) return; // a dev build has no release notes (#92)
    const md = String(window.AZ_NOTES || ''), html = md && window.UPD && UPD.notesHtml ? UPD.notesHtml(md) : '';
    try { localStorage.setItem(SEEN_KEY, verNow()); } catch (e) { }
    // long notes scroll (v10.9.0 is about 3 phone screens): an × at the top and Got it at the bottom stay in view (#29)
    showDialog([h('div', { class: 'stick-head' }, h('h3', null, `What's new in v${verNow()}`), h('button', { class: 'x-close', onclick: closeDialog, 'aria-label': 'Close' }, '×')),
      sagaNow() ? h('div', { class: 'notes-saga', html: ART.emblem, 'aria-hidden': 'true' }) : null,
      h('div', { class: 'notes', html: html || '<p>No notes were written for this version.</p>' }),
      h('div', { class: 'stick-foot' }, h('button', { class: 'btn wide', onclick: closeDialog }, 'Got it'))].filter(Boolean), true);
  }
  function whatsNewCheck(hasChars) {
    let seen = null; try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { return; }
    if (seen === verNow()) return;
    if (!seen && !hasChars) { try { localStorage.setItem(SEEN_KEY, verNow()); } catch (e) { } return; } // a new player gets the intro, not a changelog
    const calm = () => { if (G.S) return; if (ui.dialog || (window.CS && CS.playing)) return setTimeout(calm, 1500); showWhatsNew(); }; // never over a dialog or a cutscene (#24's rule)
    setTimeout(calm, 900);
  }
  // the character screens' stage (v10.21): a place's own scene edge to edge, the character standing in it, a card under them
  const stageEl = (pl, heroLook, ...card) => /* stageEl.last: the hero drawn last, so only a new one fades in */ h('div', { class: 'stage' },
    pl && pl.scene ? img(art('scene', pl.scene), 'stage-bg') : null,
    h('div', { class: 'stage-shade' }), h('div', { class: 'stage-ground' }),
    ((src) => { const fresh = stageEl.last !== src; stageEl.last = src; return h('img', { class: 'stage-hero' + (fresh ? ' new' : ''), src, alt: '' }); })(art('hero', heroLook)),
    h('div', { class: 'stage-card' }, ...card));
  function showSelect() {
    closeDialog(); closeSheet();
    setTimeout(autoUpdateCheck, 1200);
    if (window.CLOUD && CLOUD.on()) CLOUD.prepare(); // Google's script ready before Enter World, so its window may open from that tap
    menuMusic();
    const list = G.characters();
    whatsNewCheck(list.length > 0);
    if (!list.length) return showCreate();
    app.innerHTML = '';
    let sel = list[0].id;
    // the main menu (v10.21): your character stands where you left them, in that place's own scene; the others are a
    // strip of portraits; Enter World is the one loud button, and Delete sits behind More
    const root = festSky(h('div', { class: 'create sel-screen' }));
    app.append(root);
    const draw = () => {
      clearScreen(root);
      const cur = list.find((c) => c.id === sel) || list[0];
      const look = (c) => ({ cls: c.cls, race: c.race || 'human', skin: c.skin || 0, hair: c.hair || 0, gender: c.gender || 'm' });
      const pl = D.PLACES[cur.place], cls = D.CLASSES[cur.cls], race = D.RACES[cur.race];
      const stage = stageEl(pl, Object.assign(look(cur), { gear: cur.gear || undefined }),
        h('b', { class: 'cls-' + cur.cls }, cur.name),
        h('span', null, `Level ${cur.level} ${race ? race.name + ' ' : ''}${cls ? cls.name : cur.cls}`),
        h('small', null, `${pl ? pl.name : 'Unknown place'} · Last played: ${lastPlayed(cur.lastSeen)}`));
      const strip = h('div', { class: 'roster', role: 'listbox', 'aria-label': 'Characters' });
      for (const c of list) {
        strip.append(h('button', { class: 'pick' + (c.id === sel ? ' on' : ''), role: 'option', 'aria-selected': String(c.id === sel), 'aria-label': `${c.name}, level ${c.level} ${D.CLASSES[c.cls] ? D.CLASSES[c.cls].name : c.cls}`, onclick: () => { if (c.id !== sel) { sel = c.id; draw(); } } },
          img(art('portrait', look(c))), h('span', { class: 'lv' }, String(c.level))));
      }
      const full = list.length >= G.MAX_CHARS;
      strip.append(h('button', { class: 'pick add', disabled: full, 'aria-label': full ? `Character slots full (${list.length}/${G.MAX_CHARS})` : 'Create a new character', onclick: () => showCreate(true) }, full ? 'Full' : '+'));
      root.append(
        ...titleMark(), h('div', { class: 'sub' }, `Realm: ${D.REALM} · Characters: ${list.length}/${G.MAX_CHARS}`),
        stage, strip,
        h('button', { class: 'btn wide go', onclick: () => enter(sel) }, 'Enter World'),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn alt', onclick: () => { if (!G.S) { const r = G.load(sel); if (!r) return; } openTheater(); } }, 'Theater'),
          h('button', { class: 'btn alt', onclick: () => selMore(cur) }, 'More')),
        footLinks(), h('button', { class: 'ver-tag', onclick: verTap, 'aria-label': "What's new" }, verLabel()));
      const on = strip.querySelector('.pick.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
    const lastPlayed = (t) => { const m = (Date.now() - (t || 0)) / 60000; return !t ? 'Never' : m < 2 ? 'Just now' : m < 60 ? `${Math.floor(m)}m ago` : m < 48 * 60 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; };
    // the menu's less used actions: save codes, Google Drive, and deleting the character shown
    const selMore = (cur) => showDialog([h('h3', null, 'More'),
      h('div', { class: 'more-list' },
        h('button', { class: 'btn alt', onclick: () => { closeDialog(); importSave(); } }, 'Load save code'),
        restoreButton(() => showSelect()),
        h('button', { class: 'btn alt danger', onclick: () => { closeDialog(); confirmDeleteChar(cur, () => showSelect()); } }, `Delete ${cur.name}`),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Close'))], true);
    draw();
  }
  // Enter World opens the character straight away. When signed in to cloud save, the same tap also renews Google's
  // token and checks Drive in the background: a newer save from another device (with nothing played here since)
  // replaces this one a moment later, with a note; two different saves are asked about in the world.
  function enter(id) {
    enterNow(id);
    if (!(window.CLOUD && CLOUD.on() && CLOUD.available() && G.S && G.S.id === id)) return;
    CLOUD.token(true).then(() => CLOUD.sync(id)).then((r) => CLOUD.syncAccount().then(() => r, () => r)).then((r) => { // marks and heirlooms too
      if (r.what === 'pulled') { enterNow(id); toast(`Loaded your latest save from ${devName(r.cloud.dev)} (level ${r.local.level}).`, true); }
      else if (r.what === 'conflict') askConflict(r);
    }).catch(() => {}); // offline or cancelled: play on; the next backup tries again
  }
  function enterNow(id) {
    const rep = G.load(id);
    if (!rep) return toast('That character could not be loaded.');
    start(); if (rep.away > 120000) showAway(rep);
    friendsEnter();
    setTimeout(weekOnEnter, 1800); // This week, once a week (#541)
    // a chapter added in an update after you passed its level plays the next time you come in
    if (window.CS) { const seen = CS.unlocked(); const ch = CS.CHAPTERS.find((c) => c.shots && !c.scene && c.level > 1 && c.level <= G.S.player.level && !seen.has(c.id) && chapterReady(c)); if (ch) ui.pendingChapter = ch.id; }
  }
  function confirmDeleteChar(c, after) {
    const input = h('input', { type: 'text', placeholder: 'Type DELETE', style: { minHeight: '44px', background: '#0c0906', color: 'var(--text)', border: '1px solid #5c4526', borderRadius: '3px', padding: '0 10px', width: '100%', fontSize: '16px' } });
    const err = h('p', { style: { color: '#ff6a5a' } });
    const inCloud = window.CLOUD && CLOUD.on() && CLOUD.state().chars[c.id];
    const alsoCloud = inCloud ? h('input', { type: 'checkbox' }) : null;
    showDialog([h('h3', null, `Delete ${c.name}?`), h('p', null, `Level ${c.level} ${D.CLASSES[c.cls] ? D.CLASSES[c.cls].name : ''}. The character, gear and quests are gone for good${inCloud ? ' from this device' : ''}.`), input,
      inCloud ? h('label', { class: 'ai-note', style: { display: 'flex', gap: '8px', alignItems: 'center' } }, alsoCloud, 'Also delete the copy in Google Drive') : null, err,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => { if (input.value.trim().toUpperCase() !== 'DELETE') { err.textContent = 'Type DELETE to confirm.'; return; }
          G.deleteCharacter(c.id); closeDialog(); if (window.FRIENDS && FRIENDS.on()) FRIENDS.forgetChar(c.id);
          if (inCloud) { if (alsoCloud.checked) withCloud(() => CLOUD.deleteCloud(c.id)).then(() => toast('Deleted from Google Drive too.', true)); else CLOUD.forget(c.id); }
          after(); } }, 'Delete'),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Keep'))]);
  }
  // The Android app moved to a new package (com.starlighthvn.realmofloner): a fresh install starts empty, so the first
  // launch with no characters says this is the new app and offers the way back to the old one's characters. Once.
  const MOVE_KEY = 'azsolo.moveAsked';
  function moveCheck() {
    if (!(window.UPD && UPD.inApp()) || G.characters().length) return;
    try { if (localStorage.getItem(MOVE_KEY)) return; localStorage.setItem(MOVE_KEY, '1'); } catch (e) { return; }
    const calm = () => { if (G.S || G.characters().length) return; if (ui.dialog || (window.CS && CS.playing)) return setTimeout(calm, 1500); moveDialog(); };
    setTimeout(calm, 900);
  }
  function moveDialog() {
    const cloud = window.CLOUD && CLOUD.available(), back = () => { if (G.characters().length) showSelect(); };
    showDialog([h('h3', null, 'Played before?'),
      h('p', null, `This is the new Realm of Loner app. Bring your characters over from the old one with ${cloud ? 'cloud save' : 'a save code'}.`),
      h('p', { class: 'ai-note' }, cloud ? 'In the old app, turn on Hero → Settings → Cloud save first.' : 'In the old app: Hero → Settings → Copy save code.'),
      h('div', { class: 'btn-row' },
        cloud ? h('button', { class: 'btn', onclick: () => { closeDialog(); openRestore(back); } }, 'Restore from Google Drive')
          : h('button', { class: 'btn', onclick: () => { closeDialog(); importSave(); } }, 'Load save code'),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Start new'))]);
  }
  // character creation (v10.21): your new character stands where they will begin; Race, Class and Looks are tabs, so the
  // name and Enter World stay on screen. Any race can play any class (house rule).
  function showCreate(fromSelect) {
    menuMusic();
    if (!fromSelect) moveCheck();
    app.innerHTML = '';
    const st = { name: B.makeName(new Set()), faction: 'alliance', race: 'human', cls: 'warrior', gender: 'm', skin: 1, hair: 0, tab: 'race' };
    const SKINS = 4, HAIRS = 5;
    const root = festSky(h('div', { class: 'create sel-screen cc' }));
    app.append(root);
    const hasChars = G.characters().length > 0;
    const go = () => {
      const n = (st.name || '').trim();
      if (n.length < 2) return toast('Name needs at least 2 letters.');
      G.newGame({ name: n.charAt(0).toUpperCase() + n.slice(1).toLowerCase(), race: st.race, cls: st.cls, gender: st.gender, skin: st.skin, hair: st.hair });
      const sp = D.PLACES[D.RACES[st.race].start];
      start();
      playChapter('intro').then(() => banner(sp.zone, D.REGIONS[sp.region].name !== sp.zone ? D.REGIONS[sp.region].name : ''));
    };
    const more = () => showDialog([h('h3', null, 'More'),
      h('div', { class: 'more-list' },
        h('button', { class: 'btn alt', onclick: () => { closeDialog(); importSave(); } }, 'Load save code'),
        restoreButton(() => { if (G.characters().length) showSelect(); }),
        h('button', { class: 'btn alt', onclick: closeDialog }, 'Close'))], true);
    const panel = () => {
      const R = D.RACES[st.race];
      if (st.tab === 'race') {
        const factions = h('div', { class: 'cc-factions' });
        for (const f in D.FACTIONS) factions.append(h('button', { class: 'chip' + (st.faction === f ? ' gold' : ''), 'aria-pressed': String(st.faction === f), style: { color: st.faction === f ? D.FACTIONS[f].color : '' }, onclick: () => { st.faction = f; st.race = Object.keys(D.RACES).find((r) => D.RACES[r].faction === f); draw(); } }, D.FACTIONS[f].name));
        const races = h('div', { class: 'races' });
        for (const r in D.RACES) if (D.RACES[r].faction === st.faction) races.append(h('button', { class: 'chip' + (st.race === r ? ' gold' : ''), 'aria-pressed': String(st.race === r), onclick: () => { st.race = r; draw(); } }, D.RACES[r].name, h('small', null, D.RACES[r].startZone)));
        return [factions, races, h('p', { class: 'cc-note' }, h('b', null, `${D.ABILITIES[D.RACIALS[st.race].active].name}: `), D.RACIALS[st.race].text.join(' · '))];
      }
      if (st.tab === 'class') {
        const classes = h('div', { class: 'classes' });
        for (const c of R.classes) classes.append(h('button', { class: st.cls === c ? 'on' : '', 'aria-pressed': String(st.cls === c), onclick: () => { st.cls = c; draw(); } }, sealed(img(art('portrait', { cls: c, race: st.race, skin: st.skin, hair: st.hair, gender: st.gender })), c), h('span', { class: 'cls-' + c }, D.CLASSES[c].name)));
        return [classes, h('p', { class: 'cc-note' }, h('b', { class: 'cls-' + st.cls }, `${D.CLASSES[st.cls].name}: `), CLASS_BLURB[st.cls])];
      }
      const step = (k, n, d) => { st[k] = (st[k] + d + n) % n; draw(); };
      const row = (label, value, prev, next) => h('div', { class: 'cc-look' },
        h('span', { class: 'k' }, label),
        h('button', { class: 'arrow', 'aria-label': `Previous ${label.toLowerCase()}`, onclick: prev }, '‹'),
        h('span', { class: 'v' }, value),
        h('button', { class: 'arrow', 'aria-label': `Next ${label.toLowerCase()}`, onclick: next }, '›'));
      const flip = () => { st.gender = st.gender === 'm' ? 'f' : 'm'; draw(); };
      return [h('div', { class: 'cc-looks' },
        row('Body', st.gender === 'm' ? 'Male' : 'Female', flip, flip),
        row('Skin', `${st.skin + 1}/${SKINS}`, () => step('skin', SKINS, -1), () => step('skin', SKINS, 1)),
        row('Hair', `${st.hair + 1}/${HAIRS}`, () => step('hair', HAIRS, -1), () => step('hair', HAIRS, 1))),
        h('button', { class: 'btn alt cc-random', onclick: () => { st.gender = Math.random() < 0.5 ? 'm' : 'f'; st.skin = Math.floor(Math.random() * SKINS); st.hair = Math.floor(Math.random() * HAIRS); draw(); } }, 'Random look')];
    };
    const draw = () => {
      clearScreen(root);
      const R = D.RACES[st.race], sp = D.PLACES[R.start];
      const nameIn = h('input', { type: 'text', id: 'cc-name', value: st.name, maxlength: '12', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Character name' });
      nameIn.addEventListener('input', () => { st.name = nameIn.value.replace(/[^A-Za-z]/g, '').slice(0, 12); });
      const tabs = h('div', { class: 'tabs cc-tabs', role: 'tablist' });
      for (const [k, label] of [['race', 'Race'], ['class', 'Class'], ['looks', 'Looks']]) tabs.append(h('button', { class: 'tab' + (st.tab === k ? ' on' : ''), role: 'tab', 'aria-selected': String(st.tab === k), onclick: () => { st.tab = k; draw(); } }, label));
      root.append(
        ...titleMark(), h('div', { class: 'sub' }, `Realm: ${D.REALM}`),
        stageEl(sp, { cls: st.cls, race: st.race, skin: st.skin, hair: st.hair, gender: st.gender },
          h('b', { class: 'cls-' + st.cls }, `${R.name} ${D.CLASSES[st.cls].name}`),
          h('span', null, roleLine(st.cls)),
          h('small', null, `Begins in ${sp && sp.name !== R.startZone ? sp.name + ', ' : ''}${R.startZone}`)),
        h('div', { class: 'cc-name' }, nameIn, h('button', { class: 'btn alt', 'aria-label': 'Random name', onclick: () => { st.name = B.makeName(new Set()); draw(); } }, 'Random')),
        tabs, h('div', { class: 'cc-panel', role: 'tabpanel' }, ...panel()),
        h('button', { class: 'btn wide go', onclick: go }, 'Enter World'),
        hasChars ? h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: () => showSelect() }, 'Back'), h('button', { class: 'btn alt', onclick: more }, 'More')) /* a new device: getting a save back stays in sight */ : h('div', { class: 'btn-row' }, h('button', { class: 'btn alt', onclick: importSave }, 'Load save code'), restoreButton(() => { if (G.characters().length) showSelect(); })),
        ...(hasChars ? [] : [h('div', { class: 'sub cc-foot' }, 'Everyone else on this realm is simulated. The world keeps going while you are away.')]), /* the DOM's append prints a null */
        footLinks());
    };
    draw();
  }

  // ============================================================ boot
  let bound = false;
  function bind() {
    if (bound) return; bound = true;
    G.on('change', renderSoon);
    // a Legend's cameo: their name across the scene and a short sound, without stopping the game
    // (after a dungeon's first-entry intro, if one plays, so the banner is not hidden under it)
    // The very first cameo of each Legend plays a short scene first (once, skippable).
    G.on('legendJoin', (d) => {
      const L = D.LEGENDS[d.key]; if (!L) return;
      let tries = 0;
      const show = () => {
        if (!G.S || !G.S.run) return;
        if (window.CS && CS.playing && tries++ < 240) return setTimeout(show, 500);
        const P = G.S.player, mem = (P.legendMem || {})[d.key] || {};
        const bannerNow = () => { banner(`${L.name} joins your group`, L.title); if (window.SND) SND.play('legend', { vol: 0.8 }); };
        if (!mem.intro && L.cameo && L.cameo.first) { P.legendMem = P.legendMem || {}; P.legendMem[d.key] = Object.assign(mem, { intro: true }); G.save(); playCameoScene(d.key).then(bannerNow); }
        else bannerNow();
      };
      setTimeout(show, 1400);
    });
    G.on('change', () => { if (G.S && window.FRIENDS && FRIENDS.on()) FRIENDS.touch(G.S.id); });
    G.on('arrive', () => { if (G.S && window.FRIENDS && FRIENDS.on()) FRIENDS.touch(G.S.id); }); // a new place is news for friends
    G.on('arrive', (d) => { closeSheet(); renderSoon(); if (d.first) banner(D.PLACES[d.place].name, D.PLACES[d.place].zone !== D.PLACES[d.place].name ? D.PLACES[d.place].zone : ''); });
    G.on('fightStart', () => { renderSoon(); tip('fight'); });
    G.on('lesson', (d) => { const n = lessonsOn() && nextLesson(); toast(`Lesson done: ${D.LESSON[d.id].name}. +${G.moneyText(D.LESSON[d.id].pay)}`, true); if (n && ui.sheet) return; renderSoon(); });
    G.on('roll', () => tip('roll'));
    G.on('runUpdate', () => { if (G.S && G.S.run && G.S.run.phase === 'rest') tip('run'); });
    G.on('snow', (Z) => snowArena(Z)); G.on('snowLog', (l) => snowLog(l)); G.on('fireworks', () => fireworks(5)); G.on('lnGuestFirst', () => setTimeout(lnMidnight, 1500)); // Longnight
    G.on('rehearsal', (R) => rehearsalCallout(R)); G.on('fightStart', () => setTimeout(() => rehearsalCallout(G.rehearsalNow()), 50)); // #256
    G.on('levelup', (d) => { const l = d.learned || [], ks = [['marching_song', 'second'], ['play_drum', 'drum'], ['play_horn', 'horn']].filter(([a]) => l.includes(a)).map(([, k]) => k).concat(d.level === D.TALENT_START ? ['talents'] : []); ks.forEach((k, i) => whenCalm(() => setTimeout(() => bardCard(k), i * 15000))); }); // the Bard's teaching cards (#256)
    G.on('fightEnd', (d) => { fightEndAt = performance.now(); if (ui.singing) { ui.singing = false; if (window.SND && SND.songOut) SND.songOut(); } renderSoon(); if (d.result === 'lose' && !G.S.run) banner('You died'); });
    G.on('runUpdate', renderSoon);
    G.on('runTick', () => {});
    // a chapter that waits on a quest (x1 waits for Veshmira) plays as soon as that quest is turned in
    G.on('questDone', (d) => { const ch = d && d.qid && window.CS && CS.CHAPTERS.find((c) => c.after && c.after.includes(d.qid) && c.shots && G.S.player.level >= c.level && !CS.unlocked().has(c.id)); if (ch) ui.pendingChapter = ch.id; });
    // quest scenes (v10.2): a short scene on accepting or finishing a key quest, once
    const questScene = (qid, on) => { const ch = qid && window.CS && CS.CHAPTERS.find((c) => c.scene && [].concat(c.quest).includes(qid) && (c.on || 'done') === on && c.shots && !CS.unlocked().has(c.id)); if (ch) ui.pendingChapter = ch.id; };
    G.on('questAccept', (d) => questScene(d && d.qid, 'accept'));
    G.on('questDone', (d) => questScene(d && d.qid, 'done'));
    G.on('levelup', (d) => { const ch = window.CS && CS.CHAPTERS.find((c) => c.level === d.level && c.shots && c.id !== 'intro' && (!c.scene || c.beat) && (!c.faction || c.faction === G.myFaction()) && !CS.unlocked().has(c.id) && chapterReady(c)); if (ch) ui.pendingChapter = ch.id; renderSoon(); banner('Level ' + d.level, d.learned.length ? 'New: ' + d.learned.map((a) => D.ABILITIES[a].name).join(', ') : D.CLASSES[G.S.player.cls].resource === 'mana' ? 'Health and mana restored' : 'Health restored'); }); // no mana to a Warrior (#492)
    G.on('combat', onCombat);
    G.on('instanceEnter', (d) => {
      if (d.act && (D.ACTIVITIES[d.act] || {}).event) lwIntro(d.act); // a festival run's first-entry story
      const ch = d.dungeon && window.CS && CS.forInstance(d.dungeon);
      if (ch && !CS.unlocked().has(ch.id)) setTimeout(() => playChapter(ch.id), 400);
    });
    const snd = (name, o) => window.SND && window.SND.play(name, o);
    G.on('levelup', () => snd('levelup'));
    G.on('questDone', () => snd('quest_done'));
    G.on('questAccept', () => snd('quest_accept'));
    G.on('lootGain', (d) => { if (d.items) snd('loot'); else if (d.money) snd('coin'); });
    G.on('sold', (e) => { snd('coin'); ui.lastSale = e; ui.saleAt = Date.now(); });
    G.on('recap', (r) => { if (r.self) setTimeout(recapDialog, 600); else renderPanel(); }); // your own death opens it at once (#192)
    G.on('bought', () => snd('coin', { vol: 0.7 }));
    G.on('pop', () => snd('pop'));
    G.on('error', () => snd('error', { gap: 0.4, vol: 0.6 }));
    // v10.8: the rest of the game makes a sound too
    G.on('equipped', () => snd('equip', { vol: 0.7 }));
    G.on('collected', () => snd('collect', { gap: 0.5, vol: 0.6 }));
    G.on('castBegin', () => snd('begin', { vol: 0.5 }));
    G.on('arrive', () => { if (!G.replaying) snd('arrive', { vol: 0.45 }); }); // not once a stop when a route rode on without you (#248)
    G.on('arrive', profCardSoon); G.on('levelup', profCardSoon); // finding crafting (#76)
    G.on('roll', () => snd('roll', { gap: 0.4, vol: 0.6 }));
    G.on('invite', () => snd('chime', { gap: 0.5, vol: 0.6 }));
    G.on('partyInvite', () => snd('chime', { gap: 0.5, vol: 0.6 }));
    G.on('chat', () => { // a new whisper to you chimes (the newest one, compared with the last one heard)
      const S = G.S; if (!S) return; let w = null; for (let i = S.chat.length - 1; i >= 0 && i >= S.chat.length - 6; i--) if (S.chat[i].ch === 'whisper' && !S.chat[i].me) { w = S.chat[i]; break; }
      if (w && ui.whisperHeard != null && w.id > ui.whisperHeard) snd('chime', { gap: 0.8, vol: 0.5 });
      if (w) ui.whisperHeard = Math.max(ui.whisperHeard || 0, w.id); else if (ui.whisperHeard == null) ui.whisperHeard = 0;
    });
    G.on('runComplete', () => snd('victory', { vol: 0.75 }));
    G.on('bgRound', (r) => { if (r && r.took) snd('capture', { vol: 0.7 }); });
    G.on('bgEnd', (r) => snd(r && r.result === 'win' ? 'victory' : 'defeat', { vol: 0.75 }));
    // any other button: a soft tap (the action bar and the bottom tabs have their own sounds)
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('button'); if (!b || b.disabled) return;
      if (b.classList.contains('ab') || b.closest('.nav') || b.classList.contains('x')) return;
      snd('tap', { gap: 0.05, vol: 0.3 });
    }, true);
    G.on('chat', renderChat);
    G.on('toast', (t) => toast(t));
    G.on('info', (t) => toast(t, true));
    G.on('mail', mailDot); // yellow: worth knowing, not a refusal (#178)
    G.on('infoToast', (t) => toast(t, true)); // yellow: a note, not an error (#193)
    G.on('error', (t) => toast(t));
    G.on('pop', (q) => { renderNavDots(); showPop(q); });
    G.on('popExpired', () => { if (ui.dialog && ui.dialog.classList.contains('pop-dialog')) closeDialog(); renderAll(); });
    G.on('invite', (d) => whenCalm(() => showInvite(d))); // the guild invitation (issues #12, #24)
    G.on('helpWanted', (r) => toast(`Help Wanted: a group in ${D.ACTIVITIES[r.act].name} needs a ${r.role === 'dps' ? 'damage dealer' : r.role}. See Social → Groups.`, true));
    // wait for a calm moment: no fight, no run, no other dialog, no cutscene
    G.on('warModeIntro', () => whenCalm(showWarModeIntro));
    G.on('effectItem', () => whenCalm(() => { const a = G.account(); if (a.effectCard) return; a.effectCard = 1; G.saveAccount(a); // once per device (v10.10)
      showDialog([h('h3', null, 'Items with an Effect'), h('p', null, 'Some items trade stats for an Effect. The item shows what it did in your last run. The same effect twice counts once.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: closeDialog }, 'Got it'))]); }));
    G.on('intruder', (it) => { toast(`Enemy player nearby: ${it.name}`); snd('error', { gap: 0.4, vol: 0.5 }); renderAll(); });
    // a party invite waits for a calm moment too; by then the bot may have moved on, and then it lapses quietly (issue #24)
    G.on('partyInvite', (d) => whenCalm(() => { const S = G.S; if (S.flags.pendingInvite !== d.bot.id || S.wparty || !B.onlineIn(S, S.player.place, new Date()).some((x) => x.id === d.bot.id)) { if (S.flags.pendingInvite === d.bot.id) S.flags.pendingInvite = null; return; } showPartyInvite(d); }));
    G.on('roll', () => renderRolls());
    G.on('questReady', (d) => {
      ui.flashQ = { qid: d && d.qid, at: Date.now() }; renderNavDots(); renderPanel();
      const qb = els.nav && els.nav.querySelector('[data-nav="quests"]'); if (qb) { qb.classList.remove('bump'); void qb.offsetWidth; qb.classList.add('bump'); }
    });
    G.on('lootGain', (d) => lootFly(d || {}));
    // level up: a gold burst around your portrait, and the level number pops
    G.on('levelup', () => setTimeout(() => {
      const lv = document.getElementById('pf-lvl'); if (!lv) return;
      const pt = lv.parentNode; pt.append(h('span', { class: 'lvlburst' })); lv.classList.add('pop');
      setTimeout(() => { const b = pt.querySelector('.lvlburst'); if (b) b.remove(); lv.classList.remove('pop'); }, 1400);
    }, 60));
    G.on('questDone', (d) => { toast((d && d.text) || 'Quest complete', true); }); // a bounty brings its own line (#115)
    G.on('selfheal', (n) => fct('me', '+' + n, 'heal'));
    G.on('partySay', (d) => ui.bubbleFor(d.m, d.text));
    G.on('xp', (d) => { if (G.pUnit && ui.spriteEls[G.pUnit.uid]) fct(G.pUnit.uid, '+' + d.amount + ' XP', 'xp'); xpFloat(d); });
    G.on('rollResult', (d) => { ui.rollQueue = ui.rollQueue || []; ui.rollQueue.push(d); if (!ui.rollCard) showRollCard(); });
  }
  let panelTick = 0;
  function start() {
    closeDialog();
    buildLayout(); bind(); renderAll();
    setTimeout(profCardSoon, 3000); // a character already past 5 with no profession meets it once (#76)
  }
  let last = performance.now(), cloudTick = 0, lastFrame = Date.now();
  // the frames that never ran (a hidden tab, the app in the background) are played forward once, whoever notices first (#248)
  function playMissed() {
    const ms = Date.now() - lastFrame; lastFrame = Date.now();
    if (G.S && ms > 2000 && G.playAway(ms - 1000)) renderSoon(); // the frame itself plays the last second
  }
  function loop(t) {
    requestAnimationFrame(loop); // first (#121): an error below shows once (REPORT) and the game keeps running; it used to stop every frame after it, so only a refresh brought the game back
    const dt = (t - last) / 1000; last = t;
    playMissed();
    if (G.S) {
      if (dt > 20) resume();
      if (ui.pendingChapter && !ui.sceneBusy && !G.fight && !ui.dialog && !(ui.chapterWait && ui.sheet) && !(window.CS && CS.playing)) { const id = ui.pendingChapter; ui.pendingChapter = null; ui.sceneBusy = true; closeSheet(); setTimeout(() => { const done = () => { ui.sceneBusy = false; }; if (ui.dialog || ui.sheet || G.fight) { ui.pendingChapter = id; ui.chapterWait = true; return done(); } ui.chapterWait = false; if (!(window.CS && CS.unlocked().has(id))) Promise.resolve(playChapter(id)).then(done, done); else done(); }, 2600); } // something opened in the 2.6 s: it waits again (#340) // one at a time; seen on another device (cloud save) in the meantime: skip it
      G.update(Math.min(dt, 1));
      cloudTick += dt; if (cloudTick > 30) { cloudTick = 0; cloudAuto(false); if (window.FRIENDS && FRIENDS.on()) FRIENDS.flush(false); }
      frame();
      panelTick += dt;
      // refresh the idle panel now and then so respawns and people show up
      if (panelTick > 2 && !G.fight && els.panel && !ui.sheet) {
        panelTick = 0;
        if (!G.S.run) {
          const P = G.S.player;
          const sig = JSON.stringify([P.place, P.travel && P.travel.to, P.ghostUntil ? 1 : 0, G.placeMobs().map((m) => m.id + m.state + (m.by || '')), B.onlineIn(G.S, P.place, new Date()).map((b) => b.id), Object.keys(P.quests).map((q) => G.questProgress(q).map((x) => x.have)), G.S.queue && G.S.queue.act, (G.S.world[P.place] || {}).nodes, G.S.wparty && G.S.wparty.members.map((m) => m.bot.id + ':' + Math.round(m.hp || 0))]);
          if (sig !== ui.panelSig) { ui.panelSig = sig; renderPanel(); renderScene(); }
        }
      }
    }
  }
  function resume() {
    autoUpdateCheck();
    if (!G.S) return;
    playMissed();
    const away = Date.now() - G.S.lastSeen;
    if (away > 120000 && !G.fight) { const rep = G.catchUp(); renderAll(); showAway(rep); }
  }
  window.GAME = {
    save: () => { G.save(); cloudAuto(true); friendsAway(true); if (window.SND) window.SND.pause(); },
    resume: () => { if (window.SND) window.SND.resume(); resume(); friendsAway(false); },
    back: () => { if (ui.dialog) closeDialog(); else if (ui.sheet) closeSheet(); },
    bardHow: () => openBardHow(), // the How Bards play sheet and the teaching cards (#256), also for the dev checks
    bardCard: (k) => bardCard(k),
  };
  const cloudAuto = (force) => { if (window.CLOUD && CLOUD.on()) CLOUD.maybeBackup(force); };
  // Friends: what changed goes out (gathered, once a minute), and the online dot follows the game being on screen
  function friendsEnter() {
    if (!window.FRIENDS || !FRIENDS.on()) { if (ui.friendCode && G.S) toast(`To add ${FRIENDS.showCode(FRIENDS.cleanCode(ui.friendCode) || '')}, open Social, then Friends.`, true); return; }
    FRIENDS.touch(G.S.id); friendsStart();
    FRIENDS.resume().then(() => { FRIENDS.online(!document.hidden); FRIENDS.flush(true); }).catch(() => {});
    if (ui.friendCode) toast(`Friend code ${FRIENDS.showCode(FRIENDS.cleanCode(ui.friendCode) || '')}: open Social, then Friends, to send the request.`, true);
  }
  function friendsAway(away) {
    if (!window.FRIENDS || !FRIENDS.on() || !FRIENDS.signedIn()) return;
    if (away) { FRIENDS.flush(true); FRIENDS.online(false); } else if (G.S) FRIENDS.online(true);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { G.save(); cloudAuto(true); friendsAway(true); if (window.SND) window.SND.pause(); } else { if (window.SND) window.SND.resume(); resume(); friendsAway(false); } });
  window.addEventListener('pagehide', () => G.save());

  function boot() {
    // a friend's share link (…#friend=K7QM-P2XD): kept for the Friends tab, and taken out of the address
    try { const m = String(location.hash || '').match(/friend=([0-9A-Za-z-]+)/); if (m && window.FRIENDS && FRIENDS.cleanCode(m[1])) { ui.friendCode = m[1]; history.replaceState(null, '', location.pathname + location.search); } } catch (e) { }
    try { G.setSpeed(+localStorage.getItem('azsolo.speed') || 1); } catch (e) { } // battle speed, saved on this device
    if (!G.characters().length) { try { localStorage.setItem(SEEN_KEY, verNow()); } catch (e) { } } // a brand-new player never gets the changelog, on this visit or a later one (#29)
    if (G.hasSave()) showSelect(); else showCreate();
    requestAnimationFrame(loop);
  }
  boot();
})();
