// #108: how often a party member comes along, by who it is and how far you go. Real bots of the realm at 5 levels, every
// place near your level as the start and every place a trip can end in, one new party each. SEED=n node sim/partyfollow.js
const W = require('../test/world.js'); const { G, D, B } = W;
for (let i = 0; i < +(process.env.SEED || 0) * 97; i++) Math.random();
const T = {}, why = {}, put = (k, r) => { const x = T[k] = T[k] || { n: 0, odds: 0 }; x.n++; x.odds += r.odds; };
for (const race of ['human', 'orc']) for (const L of [10, 20, 32, 45, 58]) {
  const { S, P } = W.character(L, 'warrior', race); W.advance(1); P.guild = 3; S.soc.friends = {};
  const bots = S.bots.filter((b) => B.factionOf(b) === G.myFaction() && Math.abs(b.level - L) <= 3).slice(0, 25);
  const spots = Object.keys(D.PLACES).filter((k) => { const p = D.PLACES[k]; return p.lvl && !p.safe && p.lvl[0] <= L && p.lvl[1] >= L - 2 && !G.placeFaction(k); }).slice(0, 6);
  for (const from of spots) for (const to of Object.keys(G.travelTimes(from))) {
    if (to === from || G.enemyTown(to)) continue;
    const r = G.route(from, to); if (!r) continue;
    const zones = r.path.filter((p, i) => i && D.PLACES[p].zone !== D.PLACES[r.path[i - 1]].zone).length, dist = zones === 0 ? 'same zone' : zones === 1 ? 'next zone' : 'further';
    const lvl = D.PLACES[to].lvl; if (lvl && Math.abs((lvl[0] + lvl[1]) / 2 - L) > 12) continue; // trips a player of this level makes
    for (const b of bots) for (const who of ['stranger', 'guildmate', 'friend']) {
      const g = b.guild; b.guild = who === 'guildmate' ? 3 : -1; S.soc.friends = who === 'friend' ? { [b.id]: { name: b.name } } : {};
      const o = G.followOdds({ bot: b }, r.path); put(`${dist}|${who}`, o); if (who === 'stranger') why[o.why] = (why[o.why] || 0) + 1 - o.odds; b.guild = g;
    }
  }
}
console.log('chance to come along | stranger | guildmate | friend | trips');
for (const d of ['same zone', 'next zone', 'further']) { const f = (w) => { const x = T[`${d}|${w}`]; return x ? Math.round(x.odds / x.n * 100) + '%' : '-'; }; console.log(`${d.padEnd(20)} | ${f('stranger').padEnd(8)} | ${f('guildmate').padEnd(9)} | ${f('friend').padEnd(6)} | ${(T[`${d}|stranger`] || {}).n}`); }
const all = Object.values(why).reduce((a, b) => a + b, 0); console.log('why strangers stay: ' + Object.entries(why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / all * 100)}%`).join(', '));
