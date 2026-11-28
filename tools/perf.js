// Performance baseline: the built game (dist/index.html) in headless Chrome at phone size, on REAL time, with the CPU
// slowed (default 4x, roughly a mid-range Android phone). Prints one table: load times, heap, frame times and long
// tasks in town, in a fight and in a 5-player run, and the save's size and write time.
//   node tools/perf.js [--cpu 4] [--secs 15] [--json out.json] [--runs 1] [--profile <dir>]
// --muts: each scene's DOM changes by element (type[attribute] tag#id.class), to find what writes when nothing changed.
// --profile: a CPU profile of each scene (<dir>/<n>.cpuprofile, opens in Chrome DevTools) and its top functions by self
// and total time, so a fix can be aimed before it is made.
// Its own static server (PERF_PORT, default 8782; never 8765) and a throwaway Chrome profile: it never touches a
// player's saves or another session's preview. Numbers move between runs; compare medians of --runs 3 or more.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os');

const ROOT = path.resolve(__dirname, '..');
const DIST = process.env.PERF_DIST || path.join(ROOT, 'dist');
const PORT = +process.env.PERF_PORT || 8782, CDP_PORT = +process.env.PERF_CDP || 9336;
const CHROME = process.env.PERF_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const CPU = +arg('--cpu', 4), SECS = +arg('--secs', 15), RUNS = +arg('--runs', 1), JSON_OUT = arg('--json', null), PROFILE = arg('--profile', null), MUTS = process.argv.includes('--muts');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.json': 'application/json', '.woff2': 'font/woff2' };

// in the page before any game script: frame times from requestAnimationFrame, long tasks, and when a selector first shows
const HOOK = `(() => {
  const P = window.__perf = { frames: [], long: [], marks: {}, watch: {}, rec: false, live: 0, ticks: 0, muts: 0 };
  P.mby = {};
  const who = (n) => { if (n.nodeType !== 1) n = n.parentNode; if (!n || !n.tagName) return '?'; return n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''); };
  new MutationObserver((l) => { if (!P.rec) return; P.muts += l.length; for (const m of l) { const k = m.type[0] + (m.attributeName ? '[' + m.attributeName + ']' : '') + ' ' + who(m.target); P.mby[k] = (P.mby[k] || 0) + 1; } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  let last = 0;
  const loop = (t) => { if (P.rec && last) { P.frames.push(t - last); P.ticks++; if (window.G && (G.fight || (G.S && G.S.run))) P.live++; } last = t;
    for (const [k, sel] of Object.entries(P.watch)) if (!P.marks[k] && document.querySelector(sel)) P.marks[k] = performance.now();
    requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (P.rec) P.long.push(e.duration); }).observe({ type: 'longtask', buffered: false }); } catch (e) {}
  P.watch.title = '.create .btn.go, .create .row';
  P.watch.game = '.scene';
})();`;

let server, chrome, ws, msgId = 0; const waiting = {};
function serve() {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(DIST, p); if (!f.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(data); });
  }).listen(PORT, '127.0.0.1');
}
const send = (method, params = {}) => new Promise((r) => { const i = ++msgId; waiting[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
async function js(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) { const d = r.result.exceptionDetails; throw new Error((d.exception && d.exception.description) || d.text); }
  return r.result && r.result.result && r.result.result.value;
}
async function launch(profile) {
  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', '--enable-precise-memory-info', 'about:blank'], { stdio: 'ignore' });
  let targets; for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json(); if (targets.length) break; } catch (e) {} await sleep(250); }
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; } });
  await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
}
async function until(expr, ms = 120000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await js(expr)) return true; await sleep(100); } return false; }
// close whatever the game opened on top (tips, what's new, a cutscene) so the scene underneath is what gets measured
const CLEAR = `(() => { let n = 0; for (let i = 0; i < 6; i++) { const b = document.querySelector('.cs-skip') || [...document.querySelectorAll('.dialog button, .sheet button')].find((x) => /^(Close|OK|Got it|Skip|Later|Not now|Continue|Start new|No thanks)$/i.test(x.textContent.trim())); if (!b) break; b.click(); n++; } const x = document.querySelector('.sheet .x'); if (x) { x.click(); n++; } /* a sheet that opened by itself (This week) */ return n; })()`;
async function heapMB() { await send('HeapProfiler.collectGarbage'); const r = await send('Runtime.getHeapUsage'); return +(r.result.usedSize / 1048576).toFixed(1); }
async function domNodes() { const r = await send('Performance.getMetrics'); const m = Object.fromEntries(r.result.metrics.map((x) => [x.name, x.value])); return { nodes: m.Nodes, listeners: m.JSEventListeners }; }
// self and total ms per function from a CPU profile (total counts a function once per stack, so recursion isn't doubled)
function topFns(prof, n = 12) {
  const byId = new Map(prof.nodes.map((x) => [x.id, x])), parent = new Map(), dt = new Map();
  for (const x of prof.nodes) for (const c of x.children || []) parent.set(c, x.id);
  prof.samples.forEach((id, i) => dt.set(id, (dt.get(id) || 0) + (prof.timeDeltas[i] || 0) / 1000));
  const self = {}, total = {}, key = (x) => `${x.callFrame.functionName || '(anonymous)'}:${x.callFrame.lineNumber + 1}`;
  for (const [id, ms] of dt) {
    const x = byId.get(id); self[key(x)] = (self[key(x)] || 0) + ms; const seen = new Set();
    for (let y = id; y != null; y = parent.get(y)) { const k = key(byId.get(y)); if (!seen.has(k)) { seen.add(k); total[k] = (total[k] || 0) + ms; } }
  }
  const skip = /^\((root|program|idle|garbage collector)\)/, top = (o) => Object.entries(o).filter(([k]) => !skip.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { self: top(self), total: top(total), idleMs: Math.round(Object.entries(self).filter(([k]) => /^\(idle\)/.test(k)).reduce((a, [, v]) => a + v, 0)) };
}
let profN = 0;
async function record(label, secs, during) {
  if (PROFILE) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('Profiler.start'); }
  await js('(() => { const P = window.__perf; P.frames = []; P.long = []; P.live = 0; P.ticks = 0; P.muts = 0; P.mby = {}; P.rec = true; })()');
  const t0 = Date.now(); if (during) await during(); const rest = secs * 1000 - (Date.now() - t0); if (rest > 0) await sleep(rest);
  const r = await js('(() => { const P = window.__perf; P.rec = false; return { f: P.frames, l: P.long, live: P.ticks ? P.live / P.ticks : 0, muts: P.muts, mby: Object.entries(P.mby).sort((a, b) => b[1] - a[1]).slice(0, 12), sheet: (document.querySelector(".sheet") || {}).className || "" }; })()');
  let prof = null;
  if (PROFILE) { const p = (await send('Profiler.stop')).result.profile; fs.mkdirSync(PROFILE, { recursive: true }); fs.writeFileSync(path.join(PROFILE, `${++profN}.cpuprofile`), JSON.stringify(p)); prof = topFns(p); }
  const f = r.f.slice().sort((a, b) => a - b), q = (p) => f.length ? +f[Math.min(f.length - 1, Math.floor(p * f.length))].toFixed(1) : null;
  const total = r.f.reduce((a, b) => a + b, 0) || 1;
  return { label, sheet: r.sheet, live: Math.round(r.live * 100), mutsPerSec: Math.round(r.muts / secs), fps: +(r.f.length / (total / 1000)).toFixed(1), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), janky: r.f.filter((x) => x > 50).length, longTasks: r.l.length, longMs: Math.round(r.l.reduce((a, b) => a + b, 0)), heapMB: await heapMB(), ...(await domNodes()), prof, mby: r.mby };
}

async function once() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'azperf-'));
  await launch(profile);
  const out = { cpu: CPU, secs: SECS, scenes: [] };
  const url = `http://127.0.0.1:${PORT}/`;
  // 1. cold load to the create screen (empty profile)
  await send('Page.navigate', { url });
  if (!await until('!!(window.__perf && window.__perf.marks.title)')) throw new Error('title screen never showed');
  const nav = await js('(() => { const n = performance.getEntriesByType("navigation")[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), title: Math.round(window.__perf.marks.title) }; })()');
  await sleep(1500); await js(CLEAR);
  out.load = { coldToTitleMs: nav.title, domContentLoadedMs: nav.dcl, loadEventMs: nav.load, heapAtTitleMB: await heapMB() };
  // 2. a level-60 character in a level-60 town, blue gear, saved; then a reload measures the warm path into the world
  const setup = await js(`(() => {
    G.newGame({ name: 'Perf', cls: 'warrior', race: 'human' });
    const S = G.S, P = S.player; P.level = 60; P.money = 1e7; S.flags.warModeAsked = true;
    for (const slot of D.GEAR_SLOTS) P.equip[slot] = G.genGear(slot, 60, 3, { atype: D.CLASSES.warrior.armorType }); /* as sim/difficulty.js gears a level-60 group */
    const town = Object.entries(D.PLACES).find(([k, p]) => p.city && p.inn && (p.lvl || [])[1] >= 60);
    S.place = town[0];
    for (const c of (window.CS ? CS.CHAPTERS : [])) { try { const st = JSON.parse(localStorage.getItem('azsolo.story') || '{}'); st[c.id] = 1; localStorage.setItem('azsolo.story', JSON.stringify(st)); } catch (e) {} }
    const t0 = performance.now(); G.save(); const saveMs = performance.now() - t0;
    const k = Object.keys(localStorage).filter((x) => x.startsWith('azsolo')); let bytes = 0, charBytes = 0;
    for (const x of k) { const n = (localStorage.getItem(x) || '').length; bytes += n; if (x.startsWith('azsolo.char.')) charBytes += n; }
    return { town: town[1].name, saveMs: +saveMs.toFixed(1), storageKB: Math.round(bytes / 1024), charKB: Math.round(charBytes / 1024), keys: k.length };
  })()`);
  out.save = setup;
  await send('Page.navigate', { url });
  if (!await until('!!document.querySelector(".create .btn.go")')) throw new Error('select screen never showed');
  out.load.warmToSelectMs = Math.round(await js('window.__perf.marks.title'));
  await js(CLEAR);
  const t0 = await js('performance.now()');
  await js('document.querySelector(".create .btn.go").click()');
  if (!await until('!!document.querySelector(".scene")')) throw new Error('world never showed');
  out.load.enterWorldMs = Math.round(await js('window.__perf.marks.game') - t0);
  await sleep(2000); await js(CLEAR); await sleep(500); await js(CLEAR);
  // 3. scenes
  out.scenes.push(await record(`town (${setup.town})`, SECS));
  const fightPlace = await js(`(() => { const e = Object.entries(D.PLACES).find(([k, p]) => !p.safe && (p.mobs || []).length && (p.lvl || [])[0] >= 55); return e && e[0]; })()`);
  out.scenes.push(await record('fight (open world, level 55+)', SECS, async () => {
    await js(`(() => { G.S.place = ${JSON.stringify(fightPlace)}; const m = G.placeMobs().find((x) => x.state === 'alive'); if (m) G.engage(m.id); })()`);
    await sleep(300); await js(CLEAR);
    // keep fighting: a new pull whenever the last one ends
    const end = Date.now() + SECS * 1000 - 400;
    while (Date.now() < end) { await sleep(1000); await js(`(() => { if (!G.fight) { const p = G.S.player; p.hp = 1e9; const m = G.placeMobs().find((x) => x.state === 'alive'); if (m) G.engage(m.id); } })()`).catch(() => {}); await js(CLEAR); }
  }));
  const runAct = await js(`(() => { const e = Object.entries(D.ACTIVITIES).find(([k, a]) => a.dungeon && a.size === 5 && a.maxLvl >= 60 && !G.activityBlock(k)); return e && e[0]; })()`);
  if (runAct) {
    out.scenes.push(await record(`5-player run (${await js(`D.ACTIVITIES[${JSON.stringify(runAct)}].name`)})`, SECS, async () => {
      await js(`(() => { if (G.fight) G.fight = null; G.joinChatGroup(${JSON.stringify(runAct)}, 'dps'); })()`).catch(() => {});
      await until('!!document.querySelector(".dialog") || !!(G.S && G.S.run)', 20000);
      
      await sleep(1500); await js(CLEAR);
    }));
  }
  out.errors = await js('(window.__ptErrors || []).slice(0, 5)').catch(() => []);
  chrome.kill('SIGKILL'); ws.close(); await sleep(500);
  fs.rmSync(profile, { recursive: true, force: true });
  return out;
}

(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('no dist/index.html: run python3 build.py first'); process.exit(1); }
  serve();
  const all = [];
  for (let i = 0; i < RUNS; i++) all.push(await once());
  server.close();
  const med = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const L = (k) => med(all.map((r) => r.load[k]));
  const size = fs.statSync(path.join(DIST, 'index.html')).size;
  console.log(`perf: dist/index.html ${(size / 1048576).toFixed(1)} MB, CPU ${CPU}x slower, ${SECS}s per scene, median of ${RUNS} run${RUNS > 1 ? 's' : ''}`);
  console.log(`\n| Load | ms |\n|---|---|`);
  for (const [k, n] of [['coldToTitleMs', 'Cold load → title screen'], ['domContentLoadedMs', '  DOMContentLoaded'], ['warmToSelectMs', 'Reload → character select'], ['enterWorldMs', 'Enter World → world shown']]) console.log(`| ${n} | ${L(k)} |`);
  console.log(`\nHeap at title: ${L('heapAtTitleMB')} MB · save: ${med(all.map((r) => r.save.saveMs))} ms, character ${all[0].save.charKB} KB, all storage ${all[0].save.storageKB} KB`);
  console.log(`\n| Scene | in fight/run % | DOM changes/s | fps | frame p50 | p95 | p99 | max | frames >50 ms | long tasks (ms) | heap MB | DOM nodes | listeners |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (let i = 0; i < all[0].scenes.length; i++) {
    const s = (k) => med(all.map((r) => r.scenes[i] && r.scenes[i][k]));
    console.log(`| ${all[0].scenes[i].label} | ${s('live')} | ${s('mutsPerSec')} | ${s('fps')} | ${s('p50')} | ${s('p95')} | ${s('p99')} | ${s('max')} | ${s('janky')} | ${s('longTasks')} (${s('longMs')}) | ${s('heapMB')} | ${s('nodes')} | ${s('listeners')} |`);
  }
  if (PROFILE) for (const sc of all[0].scenes) if (sc.prof) {
    console.log(`\n${sc.label}: busiest functions, ms of ${SECS * 1000} (idle ${sc.prof.idleMs})`);
    console.log('  total: ' + sc.prof.total.map(([k, v]) => `${k} ${v}`).join(' · '));
    console.log('  self:  ' + sc.prof.self.map(([k, v]) => `${k} ${v}`).join(' · '));
  }
  if (MUTS) for (const sc of all[0].scenes) if (sc.mby) console.log(`\n${sc.label}: DOM changes by target, of ${SECS} s\n  ` + sc.mby.map(([k, v]) => `${k} ${v}`).join('\n  '));
  if (all.some((r) => r.errors && r.errors.length)) console.log('\npage errors:', all.flatMap((r) => r.errors).slice(0, 5));
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(all, null, 1));
  process.exit(0);
})().catch((e) => { console.error('perf failed:', e.message); try { chrome && chrome.kill('SIGKILL'); } catch (x) {} process.exit(1); });
