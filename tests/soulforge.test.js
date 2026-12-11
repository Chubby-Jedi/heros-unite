// Soulforge: pull odds and resolution, Soul Stars, ownership, pull charges from Story, and the save migration.
// Every random draw is injected, so each test is exact.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const { starterSave } = require('./saves.js');
const C = require('../src/campaign.js');
const SF = require('../src/soulforge.js');
const RULES = require('../src/soulrules.js');

const T0 = 1_700_000_000_000;
const seq = vals => { let i = 0; return () => { if (i >= vals.length) throw new Error('rng ran out'); return vals[i++]; }; };
const slot = n => (n + 0.5) / SF.SLOTS; // an rng value that lands in amount slot n
const ALL = D.heroes.map(h => h.id);
const STARTERS = RULES.previewTuning.starterHeroIds;
const withCharges = (n, s = starterSave()) => Object.assign({}, s, { souls: Object.assign(SF.soulsOf(s), { charges: n }) });
const mem = init => { const m = { [P.KEY]: init == null ? null : JSON.stringify(init) }; return { getItem: k => (m[k] == null ? null : m[k]), setItem: (k, v) => { m[k] = v; }, m }; };

// ---- rules and odds -------------------------------------------------------------------------------
test('generated rules match the JSON; the rules pass their own checks; odds come from the same buckets', () => {
  assert.deepEqual(RULES, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/soulforge/soulforge-rules.json'), 'utf8')));
  assert.deepEqual(SF.checkRules(), []);
  const o = SF.odds();
  assert.deepEqual(o.buckets.map(b => [b.min, b.max, b.chance]), [[1, 5, 0.6], [6, 10, 0.28], [11, 20, 0.09], [21, 29, 0.029], [30, 30, 0.001]]);
  assert.ok(Math.abs(o.expected - 6.19) < 1e-9, 'expected 6.19 shards per pull');
  // a broken file is caught: weights not summing to 10000, a gap, a cheaper later star
  const bad = JSON.parse(JSON.stringify(RULES)); bad.previewTuning.amountBuckets[4].weightBps = 11; bad.previewTuning.amountBuckets[2].min = 12; bad.previewTuning.costByResultingStar['4'] = 90;
  assert.equal(SF.checkRules(bad).length, 3);
});

test('amount edges: every bucket boundary, the 1, 29 and exact-30 cases, and the whole 10,000-slot table', () => {
  const amt = (s, inner) => SF.rollAmount(seq([slot(s), inner]));
  assert.equal(amt(0, 0), 1, 'lowest slot, lowest number');
  assert.equal(amt(5999, 0.9999), 5); assert.equal(amt(6000, 0), 6); assert.equal(amt(8799, 0.9999), 10);
  assert.equal(amt(8800, 0), 11); assert.equal(amt(9699, 0.9999), 20); assert.equal(amt(9700, 0), 21);
  assert.equal(amt(9989, 0.9999), 29, 'top of 21-29 is 29, never 30'); assert.equal(amt(9990, 0), 30); assert.equal(amt(9999, 0.9999), 30);
  assert.equal(SF.rollAmount(seq([0.99999999, 0.99999999])), 30, 'rng just under 1 stays in range');
  // exact: count each amount's probability over all slots and an evenly spaced inner draw
  const p = {}, inner = 90; // 90 inner draws split every bucket size (5, 5, 10, 9, 1) evenly
  for (let s = 0; s < SF.SLOTS; s++) for (let k = 0; k < inner; k++) { const a = amt(s, (k + 0.5) / inner); p[a] = (p[a] || 0) + 1 / (SF.SLOTS * inner); }
  assert.deepEqual(Object.keys(p).map(Number).sort((a, b) => a - b), Array.from({ length: 30 }, (_, i) => i + 1), 'every amount 1..30 reachable, nothing else');
  assert.ok(Math.abs(p[30] - 0.001) < 1e-12, 'exactly 30 is 1 in 1,000');
  assert.ok(Math.abs(p[1] - 0.12) < 1e-12 && Math.abs(p[29] - 0.029 / 9) < 1e-12);
  const ev = Object.entries(p).reduce((a, [k, v]) => a + k * v, 0); assert.ok(Math.abs(ev - 6.19) < 1e-9);
});

// ---- pulls ----------------------------------------------------------------------------------------
test('eligible pool: every selectable hero below max stars, locked or owned; never Pals or enemies', () => {
  const s = starterSave();
  assert.deepEqual(SF.eligible(s), ALL);
  for (const p of D.pals) assert.ok(!SF.eligible(s).includes(p.id));
  const capped = withCharges(0, s); capped.souls.stars.taunt = 6;
  assert.ok(!SF.eligible(capped).includes('taunt'), 'a max-star hero drops out');
  const D2 = Object.assign({}, D, { heroes: D.heroes.map(h => (h.id === 'mage' ? Object.assign({}, h, { testOnly: true }) : h)) });
  assert.ok(!SF.eligible(s, D2).includes('mage'), 'test-only heroes never appear');
});

test('Pull 1 and Pull 10: one hero and one amount per pull, independent, repeats allowed, exact charges spent', () => {
  const s = withCharges(11), pool = SF.eligible(s), heroAt = i => (i + 0.5) / pool.length;
  const one = SF.pull(s, 1, seq([heroAt(11), slot(9990), 0]), { expectSeq: 0 });
  assert.ok(one.ok); assert.deepEqual(one.result.pulls, [{ id: 'alice', amount: 30 }]);
  assert.equal(one.save.souls.charges, 10); assert.equal(one.save.souls.shards.alice, 30);
  assert.ok(Object.isFrozen(one.result) && Object.isFrozen(one.result.pulls[0]), 'reveal data is immutable');
  const vals = []; for (let i = 0; i < 10; i++) vals.push(heroAt(i < 6 ? 11 : 2), slot(i * 997), 0.5); // six repeats of Alice
  const ten = SF.pull(one.save, 10, seq(vals), { expectSeq: 1 });
  assert.ok(ten.ok); assert.equal(ten.result.pulls.length, 10); assert.equal(ten.save.souls.charges, 0);
  assert.equal(ten.result.pulls.filter(p => p.id === 'alice').length, 6, 'the same hero can come up again');
  const gained = ten.result.pulls.filter(p => p.id === 'alice').reduce((a, p) => a + p.amount, 0);
  assert.deepEqual(ten.result.totals.find(t => t.id === 'alice'), { id: 'alice', gained, shards: 30 + gained });
  assert.equal(ten.save.souls.shards.alice, 30 + gained);
  for (const p of ten.result.pulls) assert.ok(p.amount >= 1 && p.amount <= 30 && pool.includes(p.id));
  assert.equal(SF.soulsOf(s).charges, 11, 'input save untouched');
});

test('no reward without a valid request: short balance, bad batch size, empty pool, stale or repeated request', () => {
  const s = withCharges(9), rng = () => 0.3;
  for (const [n, why] of [[10, 'charges'], [5, 'bad-count'], [0, 'bad-count']]) { const r = SF.pull(s, n, rng, { expectSeq: 0 }); assert.equal(r.reason, why); assert.equal(r.save, s); }
  const full = withCharges(20); for (const id of ALL) { full.souls.owned.includes(id) || full.souls.owned.push(id); full.souls.stars[id] = 6; }
  const e = SF.pull(full, 1, rng, { expectSeq: 0 }); assert.equal(e.reason, 'empty-pool'); assert.equal(SF.soulsOf(e.save).charges, 20, 'nothing spent');
  const a = SF.pull(s, 1, rng, { expectSeq: 0 }); assert.ok(a.ok);
  const b = SF.pull(a.save, 1, rng, { expectSeq: 0 }); assert.equal(b.reason, 'stale', 'the same click again is refused');
  assert.equal(SF.soulsOf(b.save).charges, 8);
  const u = SF.starUp(a.save, 'taunt', { expectSeq: 0 }); assert.equal(u.reason, 'stale');
});

test('a committed pull survives reload as the same result; loading never rerolls', () => {
  const r = SF.pull(withCharges(3), 1, seq([0.1, slot(42), 0.2]), { expectSeq: 0 });
  const st = mem(null); P.store(st, r.save);
  const a = P.load(st), b = P.load(st);
  assert.deepEqual(a.souls, r.save.souls); assert.deepEqual(b.souls.last, r.result);
  assert.equal(a.souls.charges, 2);
});

// ---- Soul Stars -----------------------------------------------------------------------------------
test('unlock: 49 shards is not enough, 50 is; only that hero\'s shards are spent; starts at 1 star, level 1, Common, no gear', () => {
  const s = withCharges(0); s.souls.shards = { alice: 49, mage: 80 };
  assert.ok(!SF.owns(s, 'alice')); assert.equal(SF.starOf(s, 'alice'), 0);
  assert.deepEqual(SF.starUp(s, 'alice', { expectSeq: 0 }), { ok: false, reason: 'shards', save: s, have: 49, need: 50 });
  s.souls.shards.alice = 50;
  const r = SF.starUp(s, 'alice', { expectSeq: 0 });
  assert.ok(r.ok && r.unlocked); assert.equal(r.star, 1); assert.equal(r.cost, 50);
  assert.ok(SF.owns(r.save, 'alice')); assert.equal(r.save.souls.shards.alice, undefined); assert.equal(r.save.souls.shards.mage, 80, 'other heroes untouched');
  assert.equal(P.heroProgress(r.save, 'alice').level, 1); assert.deepEqual(P.gearOf(r.save, 'alice'), { prestige: 1, slots: {} });
  assert.deepEqual(SF.lockedIn(r.save, ['alice', 'mage']), ['mage']);
});

test('Star Up climbs 75, 100, 150, 200, 300; stops at 6; extra shards are kept, never converted', () => {
  let s = withCharges(0); s.souls.shards = { taunt: 75 + 100 + 150 + 200 + 300 + 41 };
  const paid = [];
  for (let want = 2; want <= 6; want++) { const r = SF.starUp(s, 'taunt', { expectSeq: s.souls.seq }); assert.ok(r.ok); assert.equal(r.star, want); paid.push(r.cost); s = r.save; }
  assert.deepEqual(paid, [75, 100, 150, 200, 300]);
  assert.equal(SF.starUp(s, 'taunt').reason, 'max-stars'); assert.equal(s.souls.shards.taunt, 41, 'leftovers stay');
  assert.deepEqual(SF.heroSoul(s, 'taunt'), { id: 'taunt', owned: true, star: 6, shards: 41, next: null, nextStar: null, ready: false, max: 6 });
});

test('Prestige moves the border tier, never the stars; Star Up moves the stars, never the gear tier, slots or border', () => {
  let s = withCharges(0); s.souls.shards = { anvil: 75 };
  s.heroes = { anvil: { level: 3, xp: 0, prestige: 2, slots: { weapon: 'bruiser:weapon:2', helm: 'bruiser:helm:2' } } };
  const up = SF.starUp(s, 'anvil');
  assert.equal(SF.starOf(up.save, 'anvil'), 2); assert.deepEqual(P.gearOf(up.save, 'anvil'), P.gearOf(s, 'anvil'));
  const full = JSON.parse(JSON.stringify(up.save)); for (const sl of D.gear.slots) full.heroes.anvil.slots[sl.id] = `bruiser:${sl.id}:2`;
  const pr = P.prestige(full, 'anvil', D);
  assert.ok(pr.ok); assert.equal(pr.prestige, 3); assert.equal(SF.starOf(pr.save, 'anvil'), 2, 'stars unchanged'); assert.deepEqual(pr.save.souls, full.souls);
});

test('Soul Star stat tuning is neutral by default, and Story and standalone fights read it through the same path', () => {
  const d = D.heroes.find(h => h.id === 'taunt');
  assert.equal(RULES.previewTuning.soulStatBonusPerStar, 0);
  assert.deepEqual(E.deriveStats(d, 5, D, null, null, null, { star: 6, bonusPerStar: 0 }), E.deriveStats(d, 5, D));
  const line = STARTERS.map((id, i) => ({ id, row: ['front', 'front', 'middle', 'back', 'back'][i] }));
  const souls = { stars: { taunt: 6 }, bonusPerStar: 0.05 };
  const story = E.createBattle({ lineup: line, palId: 'guard', seed: 1, souls, encounter: C.encounter('ch01-m01', D) });
  const rift = E.createBattle({ lineup: line, palId: 'guard', seed: 1, souls, tier: 0 });
  const want = E.deriveStats(d, 1, D, null, null, null, { star: 6, bonusPerStar: 0.05 });
  for (const b of [story, rift]) assert.equal(b.heroes.find(h => h.id === 'taunt').st.hp, want.hp);
  assert.ok(want.hp > E.deriveStats(d, 1, D).hp);
});

// ---- ownership and saves --------------------------------------------------------------------------
test('a brand-new save owns no hero (not even the old starters): all locked at 0/50; a previous-build save keeps its 5', () => {
  const s = P.newSave();
  assert.deepEqual(STARTERS, ['taunt', 'anvil', 'archer', 'healer', 'drummer'], 'the loaned prologue team');
  assert.deepEqual(s.souls.owned, []); assert.deepEqual(s.souls.stars, {}); assert.deepEqual(s.souls.shards, {});
  assert.deepEqual(SF.lockedIn(s, ALL), ALL, 'nothing can be fielded');
  for (const id of ALL) assert.deepEqual(SF.heroSoul(s, id), { id, owned: false, star: 0, shards: 0, next: 50, nextStar: 1, ready: false, max: 6 });
  assert.deepEqual(SF.eligible(s), ALL, 'pull odds and pool unchanged: every hero, locked or owned');
  assert.equal(s.souls.charges, 0);
  assert.deepEqual(SF.soulsOf(P.load(mem(null))), SF.soulsOf(s), 'empty storage is a new save');
  // a save the previous build wrote (it stored its souls block with the 5 starters): loading never relocks them
  const prev = starterSave(); prev.heroes = { taunt: { level: 3, xp: 10 } }; prev.souls.shards = { mage: 12 };
  const back = P.load(mem(prev));
  assert.deepEqual(back.souls.owned, STARTERS); assert.equal(back.souls.shards.mage, 12); assert.equal(back.heroes.taunt.level, 3);
});

test('legacy is only a save the game really wrote: empty, junk or corrupted data loads as a new save, never grandfathered', () => {
  for (const raw of [{}, { heroes: 'x' }, { heroes: [] }, { gold: 5 }, [], 7, 'text', null]) {
    const s = P.load(mem(raw));
    assert.deepEqual(s.souls.owned, [], JSON.stringify(raw));
  }
  const st = { getItem: () => '{not json', setItem() {} };
  assert.deepEqual(P.load(st).souls.owned, [], 'unparseable storage');
  // a real pre-Soul-Stars save (a heroes object, no souls block) keeps everything it could field
  assert.equal(P.load(mem({ heroes: {}, gold: 0, sp: 3 })).souls.owned.length, ALL.length);
  assert.equal(SF.isLegacy({ heroes: {} }), true); assert.equal(SF.isLegacy({}), false); assert.equal(SF.isLegacy(null), false);
});

test('old saves: gear star becomes Prestige (same stats), every hero they could field stays owned at 1 star, idempotent', () => {
  const old = { heroes: { anvil: { level: 6, xp: 30, star: 3, slots: { weapon: 'bruiser:weapon:3' }, skills: { gray: 4, green: 2, blue: 1, ult: 3 } }, mage: { level: 2, xp: 0 } },
    lastLineup: [{ id: 'anvil', row: 'front' }], lastPal: 'guard', inv: { 'bruiser:helm:3': 2 }, legacyInv: {}, gearV: 2, gold: 321, sp: 7, marks: { hero: 3, pal: 1 },
    palLevels: { guard: 2 }, glyphs: { anvil: { x: 1 } }, story: { v: 1, energy: { amount: 40, at: T0 }, best: { 'ch01-m01': 3 }, lineup: { 'ch01-m01': ['anvil', 'mage'] }, pending: null, seq: 3 },
    quests: { v: 1, claimed: { 'rift-hunt': 1 }, stats: { riftWins: 2 } }, profile: { v: 1, name: 'Mike', avatar: 'leader', frame: 'riftglass' } };
  const d = D.heroes.find(h => h.id === 'anvil'), before = E.deriveStats(d, 6, D, { prestige: 3, slots: old.heroes.anvil.slots });
  const st = mem(old), s = P.load(st);
  assert.equal(s.heroes.anvil.prestige, 3); assert.equal('star' in s.heroes.anvil, false);
  assert.deepEqual(E.deriveStats(d, 6, D, P.gearOf(s, 'anvil')), before, 'stats unchanged');
  assert.deepEqual(s.souls.owned, ALL, 'the whole pre-migration roster is grandfathered');
  for (const id of ALL) assert.equal(SF.starOf(s, id), 1, id + ' at 1 star (not the old gear rank)');
  assert.deepEqual(s.souls.shards, {}); assert.equal(s.souls.charges, 0);
  for (const k of ['inv', 'gold', 'sp', 'marks', 'palLevels', 'glyphs', 'story', 'quests', 'profile', 'lastLineup']) assert.deepEqual(s[k], old[k], k);
  assert.deepEqual(s.heroes.anvil.skills, old.heroes.anvil.skills); assert.deepEqual(s.heroes.anvil.slots, old.heroes.anvil.slots);
  assert.deepEqual(SF.lockedIn(s, old.story.lineup['ch01-m01']), [], 'saved Auto Finish lineups stay valid');
  P.store(st, s); assert.deepEqual(P.load(st), s, 'second load changes nothing');
  // a save that already has souls keeps them (repaired, never re-grandfathered)
  const mid = Object.assign({}, old, { souls: { v: 1, owned: ['taunt', 'ghost'], stars: { taunt: 9 }, shards: { alice: 12, nobody: 4 }, charges: 5.7, repeat: 2, seq: 4, last: null } });
  const m = P.load(mem(mid)).souls;
  assert.deepEqual(m, { v: 1, owned: ['taunt'], stars: { taunt: 6 }, shards: { alice: 12 }, charges: 5, repeat: 2, seq: 4, last: null });
  // an old save that predates class gear goes through both migrations
  const ancient = P.load(mem({ heroes: { taunt: { level: 2, xp: 0, star: 2, slots: { helm: true } } }, inv: { 'helm-2': 1 } }));
  assert.equal(ancient.heroes.taunt.prestige, 2); assert.equal(ancient.heroes.taunt.slots.helm, 'tank:helm:2'); assert.ok(SF.owns(ancient, 'alice'));
});

// ---- pull charges from Story ----------------------------------------------------------------------
const squad = ['taunt', 'anvil', 'archer', 'healer', 'drummer'];
function play(save, mid, win, now = T0) {
  const st = C.startFight(save, mid, now, D);
  assert.ok(st.ok, st.reason);
  return C.settleFight(st.save, st.token, { win, fallen: [], heroIds: squad, wave: 3, waves: 3 }, () => 0.99, D);
}
test('charges: +1 on each first clear, +1 per three repeat wins (carried across reloads), nothing for losses or re-settles', () => {
  let s = C.normalize(P.newSave(), T0, D);
  let r = play(s, 'ch01-m01', false); assert.equal(r.charges, null); assert.equal(SF.soulsOf(r.save).charges, 0, 'a loss pays nothing');
  r = play(r.save, 'ch01-m01', true); assert.equal(r.charges.gained, 1); assert.equal(r.save.souls.repeat, 0, 'a first clear is not a repeat');
  assert.ok(r.drops !== undefined);
  r = play(r.save, 'ch01-m01', true); assert.equal(r.charges.gained, 0); assert.equal(r.save.souls.repeat, 1);
  const st = mem(null); P.store(st, r.save); s = C.normalize(P.load(st), T0, D); assert.equal(s.souls.repeat, 1, 'progress survives a reload');
  r = play(s, 'ch01-m01', true); assert.equal(r.save.souls.repeat, 2);
  const tok = C.startFight(r.save, 'ch01-m01', T0, D), w = C.settleFight(tok.save, tok.token, { win: true, fallen: [], heroIds: squad }, () => 0.99, D);
  assert.equal(w.charges.gained, 1); assert.equal(w.save.souls.repeat, 0); assert.equal(w.save.souls.charges, 2);
  assert.equal(C.settleFight(w.save, tok.token, { win: true, fallen: [], heroIds: squad }, () => 0.99, D).reason, 'settled', 'no second payout');
  r = play(w.save, 'ch01-m02', true); assert.equal(r.charges.gained, 1, 'a new mission\'s first clear');
});

test('Auto Finish: each run counts as a repeat win, remainders carry, gear still drops', () => {
  let s = C.normalize(P.newSave(), T0, D);
  s.story.best['ch01-m01'] = 3; s.story.lineup['ch01-m01'] = squad.slice(); s.story.energy.amount = 500; s.souls.repeat = 2;
  const r = C.sweep(s, 'ch01-m01', 5, T0, () => 0, D, s.story.seq);
  assert.ok(r.ok); assert.equal(r.runs, 5); assert.deepEqual([r.charges.gained, r.save.souls.repeat, r.save.souls.charges], [2, 1, 2], '2 + 5 = 7 repeat wins: 2 charges, 1 left over');
  assert.ok(r.drops.length >= 1, 'Auto Finish is still a gear source');
  assert.equal(C.sweep(r.save, 'ch01-m01', 5, T0, () => 0, D, s.story.seq).reason, 'stale', 'the same Auto Finish click twice pays once');
});

test('the gear quest counts Prestige tiers by name and ignores Soul Stars', () => {
  const Q = require('../src/quests.js'), ENV = { story: { missionIds: C.allIds(D), kindOf: id => C.kindOf(id, D) } };
  let s = withCharges(0); for (const id of STARTERS) s.souls.stars[id] = 6;
  const row = sv => Q.board(Q.normalize(sv, D), T0, D, ENV).rows.find(r => r.id === 'forge-prestige');
  const r0 = row(s);
  assert.ok(r0, 'forge-prestige is on the board'); assert.match(r0.objective, /Uncommon Prestige/);
  assert.equal(r0.cur, 0, 'six Soul Stars count for nothing here');
  s.heroes = { taunt: { level: 1, xp: 0, prestige: 2, slots: {} } };
  assert.equal(row(s).cur, 1);
});
