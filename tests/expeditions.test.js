// Guild Expedition Map (src/expeditions.js): save planners, payouts, daily slots, claims, Auto Send on real saves.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../src/expeditions.js');
const P = require('../src/progression.js');
const D = require('../src/data.js');

const root = path.join(__dirname, '..');
const MIN = 60000, H = 60 * MIN;
const T0 = Date.UTC(2026, 11, 11, 12, 0, 0); // 2026-12-11 12:00 UTC
const M = X.missions();
const site = id => M.find(m => m.id === id);
// A save owning the given hero ids (real souls block), with optional extra fields.
function saveWith(ids, extra) {
  const s = P.newSave();
  s.souls = Object.assign({}, s.souls, { owned: ids.slice(), stars: Object.fromEntries(ids.map(i => [i, 1])) });
  return Object.assign(s, extra || {});
}
const ALL = D.heroes.map(h => h.id);
const pw = (ids, p) => ids.map((id, i) => ({ id, power: typeof p === 'function' ? p(id, i) : p }));
// A roster bigger than the game's: same data, more hero ids, so the 70-hero cohort runs through the real owned check.
const BIG = Object.assign({}, D, { heroes: Array.from({ length: 70 }, (_, i) => Object.assign({}, D.heroes[i % D.heroes.length], { id: 'h' + String(i).padStart(2, '0') })) });
const BIG_IDS = BIG.heroes.map(h => h.id);
const batchOf = (v, items) => ({ rev: v.rev, day: v.day, items });

test('manifest: 10 sites, 30 minutes to 4 hours, earned Gold/Marks only, pins on the 3:2 canvas', () => {
  assert.equal(M.length, 10);
  assert.equal(Math.min(...M.map(m => m.minutes)), 30);
  assert.equal(Math.max(...M.map(m => m.minutes)), 240);
  assert.equal(X.RULES.rules.maxDurationMinutes, 240);
  for (const m of M) {
    assert.ok(Object.keys(m.rewards).every(k => ['gold', 'heroMarks', 'palMarks'].includes(k)), m.id);
    assert.ok(m.pin.x > 0 && m.pin.x < 100 && m.pin.y > 0 && m.pin.y < 100);
  }
  assert.equal(X.RULES.canvas.width / X.RULES.canvas.height, 1.5);
  assert.ok(fs.existsSync(path.join(root, X.RULES.art)));
  // a broken entry (too long, unknown currency) is not offered
  const R = JSON.parse(JSON.stringify(X.RULES));
  R.missions[0].minutes = 241; R.missions[1].rewards = { gems: 5 };
  assert.equal(X.missions(R).length, 8);
});

test('cohorts: 0, 7 and 12 owned heroes fill min(free heroes, open sites)', () => {
  for (const [n, want] of [[0, 0], [7, 7], [12, 10]]) {
    const ids = ALL.slice(0, n), s = saveWith(ids), v = X.view(s, T0, pw(ALL, 9000));
    assert.equal(v.free.length, n, 'unowned heroes are never candidates');
    const p = X.plan(v);
    assert.equal(p.length, want);
    assert.equal(new Set(p.map(q => q.hero)).size, want);
    if (want) { const r = X.dispatch(s, batchOf(v, p), T0, pw(ALL, 9000)); assert.ok(r.ok); assert.equal(r.runs.length, want); }
  }
});

test('70 max-Power owned heroes: exactly ten distinct 100% pairs; no hero is cut from the pool', () => {
  const s = saveWith(BIG_IDS), heroes = pw(BIG_IDS, (id, i) => (i === 69 ? 9999 : 6000));
  const v = X.view(s, T0, heroes, { data: BIG });
  assert.equal(v.free.length, 70);
  const p = X.plan(v);
  assert.equal(p.length, 10);
  assert.equal(new Set(p.map(q => q.hero)).size, 10);
  assert.equal(new Set(p.map(q => q.site)).size, 10);
  assert.ok(p.every(q => q.full && q.bps === X.BPS));
  // the strongest is the last id; it's still reachable when it's the only one that can meet a target
  const R = JSON.parse(JSON.stringify(X.RULES)); R.missions = [Object.assign({}, R.missions[9], { targetPower: 9999 })];
  const v2 = X.view(s, T0, heroes, { data: BIG, rules: R });
  assert.equal(X.plan(v2)[0].hero, 'h69');
});

test('more sites in the manifest: more simultaneous runs, no hidden cap', () => {
  const R = JSON.parse(JSON.stringify(X.RULES));
  for (let i = 0; i < 9; i++) R.missions.push(Object.assign({}, R.missions[i], { id: 'extra-' + i, name: 'Extra ' + i }));
  const s = saveWith(BIG_IDS), v = X.view(s, T0, pw(BIG_IDS, 6000), { data: BIG, rules: R });
  const p = X.plan(v);
  assert.equal(p.length, 19);
  const r = X.dispatch(s, batchOf(v, p), T0, pw(BIG_IDS, 6000), { data: BIG, rules: R });
  assert.ok(r.ok); assert.equal(r.runs.length, 19);
});

test('busy heroes and unavailable sites are excluded from candidates and plans', () => {
  const s0 = saveWith(ALL), heroes = pw(ALL, 9000);
  let v = X.view(s0, T0, heroes);
  const q = X.candidates(v, 'ashen-citadel')[0];
  const r = X.dispatch(s0, batchOf(v, [q]), T0, heroes); assert.ok(r.ok);
  v = X.view(r.save, T0 + MIN, heroes);
  assert.ok(!v.free.some(h => h.id === q.hero));
  assert.equal(v.sites.find(x => x.id === 'ashen-citadel').status, 'active');
  assert.deepEqual(X.candidates(v, 'ashen-citadel'), []);
  const p = X.plan(v);
  assert.equal(p.length, 9);
  assert.ok(!p.some(x => x.hero === q.hero || x.site === 'ashen-citadel'));
  // a site already started today (and claimed) is also out
  const s2 = Object.assign({}, r.save, { expeditions: Object.assign({}, r.save.expeditions, { started: Object.assign({}, r.save.expeditions.started, { 'guild-crossing': X.dayKey(T0) }) }) });
  assert.equal(X.view(s2, T0, heroes).sites.find(x => x.id === 'guild-crossing').status, 'done');
});

test('non-greedy case: the strong hero is kept for the hard site', () => {
  const R = JSON.parse(JSON.stringify(X.RULES));
  R.missions = [Object.assign({}, R.missions[0], { id: 'easy', targetPower: 2000 }), Object.assign({}, R.missions[1], { id: 'hard', targetPower: 4100 })];
  const s = saveWith(['taunt', 'warden']), heroes = [{ id: 'taunt', power: 4100 }, { id: 'warden', power: 2000 }];
  const p = X.plan(X.view(s, T0, heroes, { rules: R }));
  assert.deepEqual(p.map(q => [q.site, q.hero]), [['easy', 'warden'], ['hard', 'taunt']]);
  assert.ok(p.every(q => q.full));
});

test('payout: low, equal, high Power; per-resource flooring; one resource can round to zero', () => {
  assert.deepEqual(X.payout(750, 1000, { gold: 100, heroMarks: 5 }), { gold: 75, heroMarks: 3 });
  assert.deepEqual(X.payout(1000, 1000, { gold: 100 }), { gold: 100 });
  assert.deepEqual(X.payout(99999, 1000, { gold: 100 }), { gold: 100 });
  const m = site('frostwatch-beacon'); // 58 Gold + 3 Pal Marks at 3200
  const q = X.quoteFor(m, { id: 'taunt', power: 1000 });
  assert.deepEqual(q.reward, { gold: Math.floor(58 * 1000 / 3200), palMarks: 0 });
  assert.equal(q.full, false);
  assert.deepEqual(q.base, { gold: 58, palMarks: 3 });
});

test('dispatch freezes Power, target, time and reward; later upgrades don\'t change it', () => {
  const s = saveWith(['taunt']);
  let v = X.view(s, T0, [{ id: 'taunt', power: 2000 }]);
  const q = X.candidates(v, 'emberstone-quarry')[0];
  const r = X.dispatch(s, batchOf(v, [q]), T0, [{ id: 'taunt', power: 2000 }]);
  assert.ok(r.ok);
  const run = r.save.expeditions.runs[0];
  assert.deepEqual([run.power, run.target, run.minutes, run.completesAt - run.startedAt], [2000, 2500, 75, 75 * MIN]);
  assert.deepEqual(run.reward, { gold: 36, heroMarks: 1 });
  // the hero levels up / gears up: the stored run doesn't move, and the claim pays the snapshot
  v = X.view(r.save, T0 + 75 * MIN, [{ id: 'taunt', power: 9000 }]);
  assert.deepEqual(v.ready[0].reward, { gold: 36, heroMarks: 1 });
  const c = X.claim(r.save, null, T0 + 75 * MIN);
  assert.ok(c.ok); assert.equal(c.save.gold, 36); assert.equal(P.marksOf(c.save).hero, 1);
});

test('offline completion, hero released at completion before the claim, Claim All mixed with already-claimed', () => {
  const s = saveWith(ALL, { gold: 10 }), heroes = pw(ALL, 9000);
  let v = X.view(s, T0, heroes);
  const p = X.plan(v);
  let r = X.dispatch(s, batchOf(v, p), T0, heroes); assert.ok(r.ok);
  // browser "closed" for 31 minutes: the 30-minute run is ready, its hero is free, nothing else
  v = X.view(r.save, T0 + 31 * MIN, heroes);
  const crossing = r.runs.find(x => x.site === 'guild-crossing');
  assert.equal(v.sites.find(x => x.id === 'guild-crossing').status, 'ready');
  assert.ok(v.free.some(h => h.id === crossing.hero));
  assert.equal(v.ready.length, 1);
  // claim that one, then everything at 4 h: Claim All pays the other nine, never the first again
  const c1 = X.claim(r.save, [crossing.id], T0 + 31 * MIN); assert.ok(c1.ok); assert.equal(c1.save.gold, 10 + 20);
  const again = X.claim(c1.save, [crossing.id], T0 + 31 * MIN); assert.equal(again.ok, false);
  const c2 = X.claim(c1.save, null, T0 + 4 * H);
  assert.ok(c2.ok); assert.equal(c2.runs.length, 9);
  const full = M.reduce((t, m) => ({ gold: t.gold + (m.rewards.gold || 0), heroMarks: t.heroMarks + (m.rewards.heroMarks || 0), palMarks: t.palMarks + (m.rewards.palMarks || 0) }), { gold: 0, heroMarks: 0, palMarks: 0 });
  assert.equal(c2.save.gold, 10 + full.gold);
  assert.deepEqual(P.marksOf(c2.save), { hero: full.heroMarks, pal: full.palMarks });
  assert.equal(X.claim(c2.save, null, T0 + 5 * H).reason, 'nothing');
  // a run not yet complete can't be claimed
  assert.equal(X.claim(r.save, [r.runs.find(x => x.site === 'ashen-citadel').id], T0 + H).reason, 'not-ready');
});

test('daily slots: one start per site per UTC day; open runs cross midnight; claim then rerun on the new day', () => {
  const late = Date.UTC(2026, 11, 11, 23, 59, 0), heroes = [{ id: 'taunt', power: 9000 }, { id: 'warden', power: 9000 }];
  const s = saveWith(['taunt', 'warden']);
  let v = X.view(s, late, heroes);
  const r = X.dispatch(s, batchOf(v, [X.candidates(v, 'ashen-citadel')[0]]), late, heroes); assert.ok(r.ok);
  // a minute later it's a new UTC day: the run is still active and still holds its site
  v = X.view(r.save, late + MIN, heroes);
  assert.equal(v.day, '2026-12-12'); assert.equal(v.sites.find(x => x.id === 'ashen-citadel').status, 'active');
  // finished and unclaimed for a day and a half: nothing is lost, the site waits for the claim
  v = X.view(r.save, late + 36 * H, heroes);
  assert.equal(v.sites.find(x => x.id === 'ashen-citadel').status, 'ready');
  const c = X.claim(r.save, null, late + 36 * H); assert.ok(c.ok); assert.equal(c.save.gold, 140);
  // claimed on a day it wasn't started: it can run again right away
  v = X.view(c.save, late + 36 * H, heroes);
  assert.equal(v.sites.find(x => x.id === 'ashen-citadel').status, 'available');
  // the same day it was started: done until midnight
  const s2 = saveWith(['taunt']), t = Date.UTC(2026, 11, 11, 8, 0, 0);
  let v2 = X.view(s2, t, [{ id: 'taunt', power: 9000 }]);
  const r2 = X.dispatch(s2, batchOf(v2, [X.candidates(v2, 'guild-crossing')[0]]), t, [{ id: 'taunt', power: 9000 }]);
  const c2 = X.claim(r2.save, null, t + 30 * MIN);
  v2 = X.view(c2.save, t + 31 * MIN, [{ id: 'taunt', power: 9000 }]);
  assert.equal(v2.sites.find(x => x.id === 'guild-crossing').status, 'done');
  assert.equal(X.view(c2.save, Date.UTC(2026, 11, 12, 0, 0, 0), [{ id: 'taunt', power: 9000 }]).sites.find(x => x.id === 'guild-crossing').status, 'available');
});

test('clock rollback: no free daily reset, no un-finishing, no early claim', () => {
  const t = Date.UTC(2026, 11, 12, 0, 30, 0), heroes = [{ id: 'taunt', power: 9000 }];
  const s = saveWith(['taunt']);
  let v = X.view(s, t, heroes);
  const r = X.dispatch(s, batchOf(v, [X.candidates(v, 'guild-crossing')[0]]), t, heroes);
  const c = X.claim(r.save, null, t + 30 * MIN); assert.ok(c.ok);
  // clock wound back to "yesterday": the site was started on the 12th, so it stays done
  v = X.view(c.save, t - 2 * H, heroes);
  assert.equal(v.day, '2026-12-12');
  assert.equal(v.sites.find(x => x.id === 'guild-crossing').status, 'done');
  // a dispatch made with a rolled-back clock is stamped at the high-water mark, so it can't finish early either
  const r2 = X.dispatch(c.save, batchOf(v, [X.candidates(v, 'goldleaf-grove')[0]]), t - 2 * H, heroes);
  assert.ok(r2.ok); assert.equal(r2.runs[0].startedAt, t + 30 * MIN);
  assert.equal(X.claim(r2.save, null, t + 40 * MIN).ok, false);
});

test('stale previews: changed Power, busy hero, rollover, revision, conflicts and repeats leave the save unchanged', () => {
  const s = saveWith(['taunt', 'warden']), heroes = [{ id: 'taunt', power: 3000 }, { id: 'warden', power: 2000 }];
  const v = X.view(s, T0, heroes), p = X.plan(v), b = batchOf(v, p), before = JSON.stringify(s);
  const fail = (r, why) => { assert.equal(r.ok, false); assert.equal(r.reason, why); assert.equal(JSON.stringify(r.save), before); };
  fail(X.dispatch(s, b, T0, [{ id: 'taunt', power: 3100 }, { id: 'warden', power: 2000 }]), 'changed');
  fail(X.dispatch(s, Object.assign({}, b, { rev: b.rev + 1 }), T0, heroes), 'stale');
  fail(X.dispatch(s, b, Date.UTC(2026, 11, 12, 0, 0, 0), heroes), 'new-day');
  fail(X.dispatch(s, batchOf(v, [p[0], Object.assign({}, p[1], { hero: p[0].hero })]), T0, heroes), 'conflict');
  fail(X.dispatch(s, batchOf(v, [Object.assign({}, p[0], { reward: { gold: 999 } })]), T0, heroes), 'changed');
  fail(X.dispatch(s, batchOf(v, [Object.assign({}, p[0], { hero: 'mage' })]), T0, heroes.concat({ id: 'mage', power: 9000 })), 'not-owned');
  fail(X.dispatch(s, { rev: v.rev, day: v.day, items: [] }, T0, heroes), 'empty');
  fail(X.dispatch(s, b, NaN, heroes), 'clock');
  // applying the same preview twice (double click) dispatches once
  const r1 = X.dispatch(s, b, T0, heroes); assert.ok(r1.ok);
  const r2 = X.dispatch(r1.save, b, T0, heroes); assert.equal(r2.ok, false); assert.equal(r2.reason, 'stale');
  assert.equal(r1.save.expeditions.runs.length, p.length);
  // a stale preview after another tab sent one of the heroes: whole batch refused, nothing partial
  const other = X.dispatch(s, batchOf(v, [p[0]]), T0, heroes);
  const late = X.dispatch(other.save, Object.assign({}, b, { rev: other.save.expeditions.rev }), T0, heroes);
  assert.equal(late.ok, false); assert.equal(late.save.expeditions.runs.length, 1);
});

test('browsing writes nothing: view, candidates and plan never change the save', () => {
  const s = saveWith(ALL), before = JSON.stringify(s), heroes = pw(ALL, 3000);
  const v = X.view(s, T0, heroes); X.candidates(v, 'guild-crossing'); X.plan(v); X.plan(v, ['guild-crossing']);
  assert.equal(JSON.stringify(s), before);
  assert.equal(s.expeditions, undefined);
});

test('unchecking sites in Auto Send recalculates over the remaining ones', () => {
  const s = saveWith(ALL.slice(0, 3)), v = X.view(s, T0, pw(ALL.slice(0, 3), 9000));
  const p = X.plan(v, ['guild-crossing', 'ashen-citadel']);
  assert.deepEqual(p.map(q => q.site).sort(), ['ashen-citadel', 'guild-crossing']);
});

test('old and malformed saves: no block, bad runs, duplicate ids, paid ids, junk fields', () => {
  const heroes = [{ id: 'taunt', power: 9000 }];
  assert.equal(X.view(saveWith(['taunt']), T0, heroes).sites.every(x => x.status === 'available'), true);
  const good = { id: 'ex1', site: 'guild-crossing', hero: 'taunt', power: 9000, target: 1600, minutes: 30, base: { gold: 20 }, reward: { gold: 20 }, startedAt: T0, completesAt: T0 + 30 * MIN, day: '2026-12-11' };
  const junk = [null, 5, Object.assign({}, good, { id: 'ex2', reward: { gold: 21 } }), Object.assign({}, good, { id: 'ex3', reward: { gems: 1 }, base: { gems: 1 } }),
    Object.assign({}, good, { id: 'ex4', minutes: 999, completesAt: T0 + 999 * MIN }), Object.assign({}, good, { id: 'ex5', completesAt: T0 + 1 }), good, Object.assign({}, good)];
  const s = saveWith(['taunt'], { expeditions: { v: 1, rev: 'x', seq: -3, runs: junk, started: { 'guild-crossing': 'yesterday' }, claimed: ['zzz', 7] } });
  const st = X.stateOf(s);
  assert.deepEqual(st.runs.map(r => r.id), ['ex1']);
  assert.deepEqual([st.rev, st.seq, st.claimed], [0, 0, ['zzz']]);
  const c = X.claim(s, null, T0 + H); assert.ok(c.ok); assert.equal(c.save.gold, 20);
  assert.equal(X.claim(c.save, null, T0 + H).ok, false);
  // a run whose id is already in the paid list never pays again
  const s2 = saveWith(['taunt'], { expeditions: { v: 1, runs: [good], claimed: ['ex1'] } });
  assert.equal(X.claim(s2, null, T0 + H).ok, false);
  // unknown version: ignored, not crashed on
  assert.equal(X.stateOf(saveWith([], { expeditions: { v: 99, runs: [good] } })).runs.length, 0);
  // new run ids never reuse a paid one
  const v = X.view(c.save, T0 + 2 * H, heroes), r = X.dispatch(c.save, batchOf(v, [X.candidates(v, 'goldleaf-grove')[0]]), T0 + 2 * H, heroes);
  assert.ok(!c.save.expeditions.claimed.includes(r.runs[0].id));
});

test('claim history is bounded but never drops open or ready runs', () => {
  const claimed = Array.from({ length: 400 }, (_, i) => 'old' + i);
  const run = { id: 'ex500', site: 'guild-crossing', hero: 'taunt', power: 9000, target: 1600, minutes: 30, base: { gold: 20 }, reward: { gold: 20 }, startedAt: T0, completesAt: T0 + 30 * MIN, day: '2026-12-11' };
  const s = saveWith(['taunt'], { expeditions: { v: 1, rev: 1, seq: 500, runs: [run], claimed } });
  const st = X.stateOf(s);
  assert.equal(st.claimed.length, X.CLAIM_KEEP); assert.equal(st.runs.length, 1);
  const c = X.claim(s, null, T0 + H); assert.ok(c.ok);
  assert.equal(c.save.expeditions.claimed.length, X.CLAIM_KEEP);
  assert.equal(c.save.expeditions.claimed.at(-1), 'ex500');
});

test('claim refuses an overflow instead of paying part of it', () => {
  const run = { id: 'ex1', site: 'guild-crossing', hero: 'taunt', power: 9000, target: 1600, minutes: 30, base: { gold: 20 }, reward: { gold: 20 }, startedAt: T0, completesAt: T0 + 30 * MIN, day: '2026-12-11' };
  const s = saveWith(['taunt'], { gold: Number.MAX_SAFE_INTEGER, expeditions: { v: 1, runs: [run] } });
  const c = X.claim(s, null, T0 + H); assert.equal(c.ok, false); assert.equal(c.reason, 'overflow'); assert.equal(c.save, s);
});

test('the Guild registry opens Expedition Map on its stable key; Quests keeps its own screen', () => {
  const GD = require('../src/guild.js');
  const d = GD.destinations().find(x => x.id === 'expedition-board');
  assert.equal(d.title, 'Expedition Map'); assert.equal(d.status, 'enabled'); assert.equal(d.route, 'expeditions');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<section id="quests"/); assert.match(html, /<section id="expeditions"/);
});

test('source audit: only claim() credits Gold or Marks; nothing in expeditions.js reads a clock', () => {
  const src = fs.readFileSync(path.join(root, 'src/expeditions.js'), 'utf8');
  assert.ok(!/Date\.now\(\)|new Date\(\)|setTimeout|setInterval|localStorage/.test(src));
  const claimFn = src.slice(src.indexOf('function claim('));
  const before = src.slice(0, src.indexOf('function claim('));
  assert.ok(!/next\.gold\s*=|grantMarks\(/.test(before));
  assert.ok(/next\.gold\s*=/.test(claimFn) && /grantMarks\(/.test(claimFn));
});
