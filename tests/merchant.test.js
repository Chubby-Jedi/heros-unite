// Town Merchant: the daily board (pure, seeded, UTC), immutability for the day, the Supplies and Quartermaster purchase
// rules, every rejection path, and that Energy, Skill Points, marks, Gold, Veilstones and gear land exactly once.
// Every time is a fixed Date.UTC value: no real clock, no sleeps.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../src/data.js');
const P = require('../src/progression.js');
const SC = require('../src/campaign.js');
const SF = require('../src/soulforge.js');
const OW = require('../src/outworld.js');
const M = require('../src/merchant.js');
const R = require('../src/mrules.js');
const { starterSave } = require('./saves.js');

const ROOT = path.join(__dirname, '..');
const clone = x => JSON.parse(JSON.stringify(x));
const mem = init => { const m = { [P.KEY]: init == null ? null : JSON.stringify(init) }; return { getItem: k => (m[k] == null ? null : m[k]), setItem: (k, v) => { m[k] = v; }, m }; };
const T = (y, mo, d, h = 12, mi = 0, s = 0, ms = 0) => Date.UTC(y, mo - 1, d, h, mi, s, ms);
const DAY_A = T(2026, 12, 11, 15), DAY_B = T(2026, 12, 12, 9);
const SEED = 1234567;
// A previous-build save with the five starters, chapter 1 missions 1-14 cleared (every class/slot at tier 1), money.
function rich(opts) {
  opts = opts || {};
  let s = starterSave(); s = SC.normalize(s, DAY_A, D);
  for (let m = 1; m <= (opts.cleared == null ? 14 : opts.cleared); m++) s.story.best[SC.id(1, m)] = 1;
  s.gold = opts.gold == null ? 20000 : opts.gold; s.marks = { hero: 200, pal: 200 };
  s.outworld = Object.assign({}, OW.normalize(s).outworld, { veilstones: 200 });
  s.sp = opts.sp == null ? 10 : opts.sp; s.spAt = DAY_A - 1000;
  s.story.energy = { amount: opts.energy == null ? 100 : opts.energy, at: DAY_A - 60000 };
  return s;
}
const opened = (s, now, o) => M.open(s, now == null ? DAY_A : now, Object.assign({ seed: SEED, data: D }, o)).save;
// Put exactly these catalog items on today's Supplies board (for rules that depend on a specific listing).
function withSupplies(s, ids) {
  const n = clone(s); n.merchant.day.supplies = ids.map((id, i) => { const c = M.catalogItem(id); return { offer: 'sup:t' + i, slot: 't' + i, id, name: c.name, tender: clone(c.tender), reward: clone(c.reward), asset: c.asset }; });
  return n;
}
const buyOffer = (s, offer, now) => M.buy(s, M.quoteFor(s.merchant.day, offer), now == null ? DAY_A : now, { data: D });

// ---- Rules and art --------------------------------------------------------------------------------------------------
test('rules: generated copy equals the JSON, catalog is valid, nothing pays tender back, art present, no previews copied', () => {
  assert.deepEqual(R, JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/merchant/merchant-rules.json'), 'utf8')));
  assert.deepEqual(M.check(), []);
  for (const c of R.supplies.catalog) { assert.ok(fs.existsSync(path.join(ROOT, c.asset)), c.asset); assert.ok(!['gold', 'veilstones'].includes(c.reward.kind)); }
  for (const f of [R.art.backdrop, R.art.townIcon]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'assets/merchant')).filter(f => !/\.(webp|json)$/.test(f)), [], 'no JPG previews in the repo');
  // the brief's examples are real catalog entries
  const ex = id => { const c = M.catalogItem(id); return [c.tender.currency, c.tender.price, c.reward.kind, c.reward.quantity]; };
  assert.deepEqual(ex('spark-draft'), ['gold', 320, 'energy', 20]);
  assert.deepEqual(ex('camp-notes'), ['heroMarks', 22, 'skillPoints', 4]);
  assert.deepEqual(ex('rift-tonic'), ['veilstones', 12, 'energy', 25]);
  const bad = clone(R); bad.supplies.catalog.push({ id: 'loop', name: 'x', tender: { currency: 'heroMarks', price: 1 }, reward: { kind: 'palMarks', quantity: 2 } });
  bad.supplies.slots[0].candidates.push('loop'); assert.ok(M.check(bad).some(e => /mark loop/.test(e)));
});

// ---- UTC day ------------------------------------------------------------------------------------------------------------
test('UTC day: midnight from either side, DST weekends change nothing, countdown is to the next 00:00 UTC, bad clock mints nothing', () => {
  assert.equal(M.dayKey(T(2026, 12, 11, 23, 59, 59, 999)), '2026-12-11');
  assert.equal(M.dayKey(T(2026, 12, 12, 0, 0, 0, 0)), '2026-12-12');
  assert.equal(M.msToRollover(T(2026, 12, 11, 23, 59, 59, 999)), 1);
  assert.equal(M.msToRollover(T(2026, 12, 12, 0, 0, 0, 0)), 86400000);
  assert.equal(M.msToRollover(T(2026, 12, 11, 16, 17, 42)), (7 * 3600 + 42 * 60 + 18) * 1000);
  // US (Mar 8) and EU (Mar 29) DST changes: UTC days stay 24h and keys follow UTC only
  for (const [mo, d] of [[3, 8], [3, 29], [10, 25], [11, 1]]) {
    assert.equal(M.dayKey(T(2026, mo, d, 0, 0)), `2026-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    assert.equal(M.msToRollover(T(2026, mo, d, 0, 0)), 86400000);
  }
  for (const bad of [NaN, Infinity, undefined, '2026-12-11', 8.64e15 + 1]) { assert.equal(M.dayKey(bad), null); assert.equal(M.msToRollover(bad), null); }
  const s = rich(); const r = M.open(s, NaN, { seed: SEED }); assert.equal(r.ok, false); assert.equal(r.reason, 'clock'); assert.equal(r.save, s);
});

// ---- The board ----------------------------------------------------------------------------------------------------------
test('same snapshot, same board; day A and day B differ; separate streams per stall and slot', () => {
  const s = rich(), a1 = M.open(s, DAY_A, { seed: SEED }).board, a2 = M.open(s, T(2026, 12, 11, 23, 59), { seed: SEED }).board;
  assert.deepEqual(a2, a1, 'same day, same seed, same snapshot');
  assert.equal(a1.key, '2026-12-11'); assert.equal(a1.supplies.length, 6); assert.equal(a1.gear.length, 6);
  // across a fortnight the board changes from one day to the next
  let prev = null, changes = 0;
  for (let d = 1; d <= 14; d++) { const b = M.open(s, T(2027, 1, d), { seed: SEED }).board, sig = JSON.stringify([b.supplies.map(x => x.id), b.gear.map(x => x.sku)]); if (prev && sig !== prev) changes++; prev = sig; }
  assert.ok(changes >= 12, `boards changed on ${changes} of 13 rollovers`);
  const b = M.open(s, DAY_B, { seed: SEED }).board; assert.notDeepEqual([b.supplies.map(x => x.id), b.gear.map(x => x.sku)], [a1.supplies.map(x => x.id), a1.gear.map(x => x.sku)]);
  // a different save seed gives a different board; the seed is made once and kept
  assert.notDeepEqual(M.open(s, DAY_A, { seed: SEED + 1 }).board.gear, a1.gear);
  const first = M.open(rich(), DAY_A); assert.ok(Number.isInteger(first.save.merchant.seed));
  assert.equal(M.open(first.save, DAY_B).save.merchant.seed, first.save.merchant.seed);
  // toggling Outworld removes its slot and moves nothing else
  const noOw = M.open(s, DAY_A, { seed: SEED, outworld: false }).board;
  assert.deepEqual(noOw.supplies.map(x => x.id), a1.supplies.filter(x => x.slot !== 'outworld-exchange').map(x => x.id));
  assert.deepEqual(noOw.gear, a1.gear);
});

test('Supplies: one offer per enabled slot from its own candidates; Quartermaster: up to six different real SKUs, fewer if the pool is smaller', () => {
  for (let d = 1; d <= 30; d++) {
    const b = M.open(rich(), T(2027, 3, d), { seed: SEED + d }).board;
    assert.deepEqual(b.supplies.map(x => x.slot), R.supplies.slots.map(x => x.slot));
    for (const L of b.supplies) assert.ok(R.supplies.slots.find(x => x.slot === L.slot).candidates.includes(L.id));
    assert.equal(new Set(b.gear.map(g => g.sku)).size, b.gear.length, 'no duplicate SKU');
    assert.equal(b.gear.length, 6);
  }
  const small = rich({ cleared: 1 }), pool = M.gearPool(small, D).pool;
  assert.ok(pool.length > 0 && pool.length < 6, 'one cleared mission: a small pool');
  const b = M.open(small, DAY_A, { seed: SEED }).board;
  assert.equal(b.gear.length, pool.length); assert.deepEqual(b.gear.map(g => g.sku).sort(), pool.slice().sort());
});

test('prefer a visibly different board when yesterday\'s would repeat exactly', () => {
  const s = rich(), snap = { outworld: true, pool: M.gearPool(s, D).pool };
  const base = M.mint('2027-02-02', SEED, snap, null, D);
  const again = M.mint('2027-02-02', SEED, snap, { supplies: base.supplies.map(x => x.id), gear: base.gear.map(x => x.sku) }, D);
  assert.notDeepEqual(again.supplies.map(x => x.id), base.supplies.map(x => x.id));
  assert.notDeepEqual(again.gear.map(x => x.sku).sort(), base.gear.map(x => x.sku).sort());
  assert.equal(new Set(again.gear.map(x => x.sku)).size, again.gear.length);
  // a pool too small to change is left as it is (no duplicates to fill space)
  const tiny = { outworld: true, pool: base.gear.slice(0, 3).map(g => g.sku) }, t1 = M.mint('2027-02-02', SEED, tiny, null, D);
  const t2 = M.mint('2027-02-02', SEED, tiny, { supplies: [], gear: t1.gear.map(g => g.sku) }, D);
  assert.deepEqual(t2.gear.map(g => g.sku).sort(), t1.gear.map(g => g.sku).sort());
});

// ---- Immutability for the day ----------------------------------------------------------------------------------------------
test('same-day reopen and reload keep the board and the purchases; Story progress, a new hero or money never reroll it', () => {
  let s = opened(rich({ cleared: 4 }));
  const board = clone(s.merchant.day);
  s = buyOffer(s, board.supplies[0].offer).save;
  const back = P.load(mem(s));
  const r = M.open(back, T(2026, 12, 11, 23, 59, 59, 999));
  assert.equal(r.changed, false); assert.deepEqual(r.board.supplies, board.supplies); assert.deepEqual(r.board.gear, board.gear);
  assert.equal(r.board.bought[board.supplies[0].offer], 1, 'still sold out after reload');
  // progress, a new class and a windfall the same day: same board
  const moved = clone(back); for (let m = 5; m <= 28; m++) moved.story.best[SC.id(1, m)] = 1; moved.gold += 99999;
  moved.souls.owned.push('mage', 'alice', 'wickett'); moved.souls.stars.mage = 1;
  const r2 = M.open(moved, T(2026, 12, 11, 22), { seed: 999 });
  assert.equal(r2.changed, false); assert.deepEqual(r2.board.gear, board.gear); assert.equal(r2.save, moved);
  // the next UTC day mints a new board from the new snapshot
  const r3 = M.open(moved, T(2026, 12, 12, 0, 0, 0, 0)); assert.equal(r3.changed, true); assert.equal(r3.board.key, '2026-12-12'); assert.deepEqual(r3.board.bought, {});
  assert.deepEqual(r3.save.merchant.prev.gear, board.gear.map(g => g.sku));
});

test('a clock set back keeps today\'s board and purchases: nothing refills', () => {
  let s = opened(rich(), DAY_B);
  s = buyOffer(s, s.merchant.day.supplies[0].offer, DAY_B).save;
  const back = M.open(s, DAY_A); // yesterday on the device clock
  assert.equal(back.changed, false); assert.equal(back.rolledBack, true); assert.equal(back.board.key, '2026-12-12');
  assert.equal(back.board.bought[s.merchant.day.supplies[0].offer], 1);
  const again = buyOffer(back.save, s.merchant.day.supplies[0].offer, DAY_A); assert.equal(again.reason, 'sold');
});

test('a new catalog deployed mid-day keeps the stored board; changed definitions are refused without charge, never replaced', () => {
  const s = opened(rich()); const L = s.merchant.day.supplies[0];
  const R2 = clone(R); R2.schemaVersion = 2; R2.supplies.catalog.find(c => c.id === L.id).tender.price += 1;
  const r = M.open(s, DAY_A, { rules: R2 }); assert.equal(r.changed, false); assert.deepEqual(r.board, s.merchant.day);
  const q = M.quoteFor(s.merchant.day, L.offer), b = M.buy(s, q, DAY_A, { rules: R2 });
  assert.equal(b.ok, false); assert.equal(b.reason, 'mismatch'); assert.equal(b.save, s);
  const R3 = clone(R); R3.supplies.catalog = R3.supplies.catalog.filter(c => c.id !== L.id);
  assert.equal(M.buy(s, q, DAY_A, { rules: R3 }).reason, 'unsupported');
  // an unknown reward kind stored on the board can't be granted
  const odd = clone(s); odd.merchant.day.supplies[0].reward.kind = 'gems';
  assert.equal(M.buy(odd, M.quoteFor(odd.merchant.day, L.offer), DAY_A).reason, 'unsupported');
});

// ---- Buying ---------------------------------------------------------------------------------------------------------------
test('each Supplies offer sells once a day; the exact tender is spent once and the exact reward granted once', () => {
  let s = withSupplies(opened(rich()), ['spark-draft', 'trail-drills', 'focused-practice', 'camp-notes', 'trail-companion', 'rift-study']);
  const before = clone(s), now = DAY_A;
  const steps = [['sup:t0', 'gold', 320, x => x.story.energy.amount, 20], ['sup:t1', 'gold', 240, x => x.marks.hero, 8], ['sup:t2', 'gold', 400, x => x.sp, 3],
    ['sup:t3', 'heroMarks', 22, x => x.sp, 4], ['sup:t4', 'palMarks', 14, x => x.story.energy.amount, 15], ['sup:t5', 'veilstones', 17, x => x.sp, 5]];
  for (const [offer, cur, cost, get, q] of steps) {
    const was = M.balanceOf(s, cur), had = get(SC.normalize(P.tickSkillPoints(s, now, D).save, now, D));
    const r = buyOffer(s, offer, now); assert.ok(r.ok, offer + ' ' + r.reason);
    assert.equal(M.balanceOf(r.save, cur), was - cost, offer + ' spent exactly');
    assert.equal(get(r.save), had + q, offer + ' granted exactly');
    assert.equal(buyOffer(r.save, offer, now).reason, 'sold', offer + ' once a day');
    s = r.save;
  }
  assert.equal(s.gold, before.gold - 960);
  assert.equal(s.merchant.day.energy, 35, 'Merchant Energy counted across currencies');
  assert.deepEqual(s.inv, before.inv, 'Supplies never add gear');
});

test('Energy and Skill Points: timers reconciled first and kept, the 500 / 24 caps and the 50-a-day Merchant cap block without payment', () => {
  // partial ticks survive: energy.at and spAt are carried, not reset
  let s = withSupplies(opened(rich({ energy: 100 })), ['spark-draft', 'trail-draft', 'camp-refill', 'trail-companion', 'focused-practice', 'quick-study']);
  const now = DAY_A, e0 = SC.reconcile(s.story.energy, now, D), t0 = P.tickSkillPoints(s, now, D).save;
  let r = buyOffer(s, 'sup:t0', now); assert.deepEqual(r.save.story.energy, { amount: e0.amount + 20, at: e0.at });
  r = buyOffer(r.save, 'sup:t4', now); assert.equal(r.save.sp, t0.sp + 3); assert.equal(r.save.spAt, t0.spAt);
  // Merchant Energy: 20 so far; +30 reaches 50 exactly; then +15 is over the cap
  r = buyOffer(r.save, 'sup:t1', now); assert.ok(r.ok); assert.equal(r.save.merchant.day.energy, 50);
  const capped = buyOffer(r.save, 'sup:t2', now); assert.equal(capped.reason, 'energy-cap'); assert.equal(capped.save, r.save);
  // near the 500 Energy cap: blocked, nothing spent
  const full = withSupplies(opened(rich({ energy: 490 })), ['spark-draft']); const f = buyOffer(full, 'sup:t0', now);
  assert.equal(f.reason, 'energy-room'); assert.equal(f.save.gold, full.gold);
  // Skill Points at 22 of 24: +3 blocked
  const sp = withSupplies(opened(rich({ sp: 22 })), ['focused-practice']); sp.spAt = now; assert.equal(buyOffer(sp, 'sup:t0', now).reason, 'sp-room');
  // the cap is never exceeded: exactly to the cap is fine
  const edge = withSupplies(opened(rich({ energy: 480 })), ['spark-draft']); const ok = buyOffer(edge, 'sup:t0', now);
  assert.ok(ok.ok); assert.equal(SC.reconcile(ok.save.story.energy, now, D).amount, 500);
});

test('rejections: wrong or unknown tender, bad amounts, outdated quote, new day, low funds, oversized balance; the input save never changes', () => {
  const s = withSupplies(opened(rich({ gold: 100 })), ['spark-draft', 'camp-notes']), q = M.quoteFor(s.merchant.day, 'sup:t0'), snap = JSON.stringify(s);
  const tries = [
    [Object.assign({}, q, { currency: 'gems' }), 'tender'], [Object.assign({}, q, { currency: 'heroMarks' }), 'tender'],
    [Object.assign({}, q, { cost: -320 }), 'amount'], [Object.assign({}, q, { cost: 1 }), 'stale'], [Object.assign({}, q, { quantity: 99 }), 'stale'],
    [Object.assign({}, q, { rev: 'old' }), 'stale'], [Object.assign({}, q, { day: '2026-12-10' }), 'stale'], [Object.assign({}, q, { offer: 'sup:nope' }), 'stale'],
    [Object.assign({}, q, { sku: 'camp-notes' }), 'stale'], [null, 'stale'], [q, 'no-funds'],
  ];
  for (const [quote, why] of tries) { const r = M.buy(s, quote, DAY_A); assert.equal(r.ok, false); assert.equal(r.reason, why, JSON.stringify(quote)); }
  assert.equal(M.buy(s, q, T(2026, 12, 12, 0, 0, 0, 0)).reason, 'new-day', 'a quote from before midnight');
  assert.equal(M.buy(s, q, NaN).reason, 'clock');
  const huge = clone(s); huge.gold = 1e20; assert.equal(M.buy(huge, q, DAY_A).reason, 'bad-balance');
  assert.equal(JSON.stringify(s), snap, 'buy never mutates its input (a failed save write loses nothing)');
});

test('no double sale: a second click or a second tab with the same quote is refused once the first is stored', () => {
  const s = opened(rich()), offer = s.merchant.day.supplies.find(x => x.tender.currency === 'gold').offer, q = M.quoteFor(s.merchant.day, offer);
  const st = mem(s); const r1 = M.buy(P.load(st), q, DAY_A); assert.ok(r1.ok); P.store(st, r1.save);
  const r2 = M.buy(P.load(st), q, DAY_A); assert.equal(r2.reason, 'sold'); // the UI always buys on the latest stored save
  assert.equal(P.load(st).gold, s.gold - M.catalogItem(q.sku).tender.price);
});

// ---- Quartermaster ------------------------------------------------------------------------------------------------------------
test('Quartermaster: one gear purchase a day; the rest stay visible as "Daily gear limit reached"; Supplies still work', () => {
  let s = opened(rich()); const g = s.merchant.day.gear;
  const r = buyOffer(s, 'qm:' + g[0].sku); assert.ok(r.ok);
  assert.equal(r.save.inv[g[0].sku], (s.inv[g[0].sku] || 0) + 1, 'one piece into the unequipped stash');
  assert.equal(r.save.gold, s.gold - R.quartermaster.priceByTier[g[0].tier]);
  assert.deepEqual(r.save.heroes, s.heroes, 'nothing equipped, no Prestige change');
  assert.deepEqual(r.save.souls, s.souls);
  const d = r.save.merchant.day;
  assert.equal(M.offerInfo(r.save, d, 'qm:' + g[0].sku, DAY_A).why, 'sold');
  for (const x of g.slice(1)) assert.equal(M.offerInfo(r.save, d, 'qm:' + x.sku, DAY_A).why, 'gear-limit', 'still listed, not sold');
  assert.equal(d.gear.length, g.length, 'no replacement');
  assert.equal(buyOffer(r.save, 'qm:' + g[1].sku).reason, 'gear-limit');
  assert.ok(buyOffer(r.save, d.supplies.find(x => x.tender.currency !== 'gold').offer).ok, 'other stall unaffected');
  // the piece is ordinary class gear: the existing equip rules decide where it goes
  const it = P.parseItem(g[0].sku, D); assert.ok(it.tier <= 2);
});

test('the pool: only positive-weight drops of cleared missions, tier cap, owned classes; explained when empty', () => {
  // nothing cleared
  const none = M.gearPool(SC.normalize(starterSave(), DAY_A, D), D);
  assert.deepEqual(none.pool, []); assert.equal(none.empty.text, 'Clear a Story mission to open this stall.');
  const b0 = M.open(SC.normalize(starterSave(), DAY_A, D), DAY_A, { seed: SEED }).board; assert.deepEqual(b0.gear, []); assert.equal(b0.gearEmpty.reason, 'no-story');
  // cleared, but no hero of the classes those missions drop
  const noCls = rich({ cleared: 1 }); noCls.souls.owned = []; noCls.souls.stars = {};
  const nc = M.gearPool(noCls, D); assert.equal(nc.empty.reason, 'no-class'); assert.match(nc.empty.text, /don't have a hero/);
  // every pool item is a real positive-weight pick of a cleared mission, in an owned class, tier <= 2
  const s = rich({ cleared: 14 }), owned = new Set(SF.soulsOf(s, D).owned.map(id => P.classOf(id, D)));
  const legit = new Set(); for (let m = 1; m <= 14; m++) for (const p of SC.lootOf(SC.id(1, m), D).picks) if (p.weight > 0) legit.add(p.item);
  for (const k of M.gearPool(s, D).pool) { const q = P.parseItem(k, D); assert.ok(legit.has(k), k); assert.ok(owned.has(q.cls), k); assert.ok(q.tier <= 2); }
  // a Mage-class piece shows up only when a Mage is owned AND a cleared mission drops it
  const mageCls = P.classOf('mage', D), mage = M.gearPool(s, D).pool.filter(k => k.startsWith(mageCls + ':'));
  assert.deepEqual(mage, [], 'no mage owned: no mage gear');
  // zero-weight override picks never enter the pool
  const D2 = clone(D); D2.campaign.loot.overrides[SC.id(1, 1)] = { tier: 1, picks: [['tank', 'weapon', 0], ['tank', 'helm', 5]] };
  const z = rich({ cleared: 1 }), zp = M.gearPool(z, D2).pool; assert.ok(!zp.includes('tank:weapon:1')); assert.ok(zp.includes('tank:helm:1'));
  // a higher-tier piece is never stocked, even from a cleared mission
  const hi = rich({ cleared: 0 }); hi.story.best[SC.id(9, 1)] = 1; for (const k of M.gearPool(hi, D).pool) assert.ok(P.parseItem(k, D).tier <= 2);
});

test('a fabricated or edited gear listing is refused without charge', () => {
  const s = opened(rich({ cleared: 2 })), fake = clone(s), L = fake.merchant.day.gear[0];
  for (const [k, v] of [['sku', 'mage:weapon:1'], ['sku', 'tank:weapon:6'], ['tier', 3], ['quantity', 2]]) {
    const f = clone(fake); const x = f.merchant.day.gear[0]; x[k] = v; if (k === 'sku') { const q = P.parseItem(v, D); if (q) Object.assign(x, { cls: q.cls, slot: q.slot, tier: q.tier }); }
    const q = M.quoteFor(f.merchant.day, 'qm:' + x.sku), r = M.buy(f, q, DAY_A);
    assert.equal(r.ok, false, k + '=' + v); assert.equal(r.save.gold, s.gold); assert.deepEqual(r.save.inv, s.inv);
  }
  assert.ok(M.buy(s, M.quoteFor(s.merchant.day, 'qm:' + L.sku), DAY_A).ok, 'the real listing still sells');
});

// ---- Outworld ------------------------------------------------------------------------------------------------------------------
test('without Outworld: no Veilstone slot, no Veilstone balance; with it: Veilstones spent here leave Skins working', () => {
  const s = opened(rich(), DAY_A, { outworld: false });
  assert.ok(!s.merchant.day.supplies.some(x => x.tender.currency === 'veilstones'));
  assert.equal(M.wallet(s, { outworld: false }).veilstones, undefined);
  let t = withSupplies(opened(rich()), ['rift-tonic']); const before = OW.veilstones(t);
  t = buyOffer(t, 'sup:t0').save; assert.equal(OW.veilstones(t), before - 12);
  const skinId = OW.skinDefs('taunt', D)[0].skinId, info = OW.skinInfo(t, 'taunt', skinId, D);
  const r = OW.buySkin(t, 'taunt', skinId, info.level, D);
  assert.ok(r.ok, 'skin levelling still spends Veilstones: ' + r.reason); assert.equal(OW.veilstones(r.save), OW.veilstones(t) - info.cost);
});

test('Story rewards, Gold, marks, training and Soul Forge are untouched by opening the Merchant', () => {
  const s = rich(), o = M.open(s, DAY_A, { seed: SEED }).save;
  for (const k of Object.keys(s)) if (k !== 'merchant') assert.deepEqual(o[k], s[k], k);
  assert.equal(SC.goldFor(SC.id(1, 1), 'repeat', D), SC.goldFor(SC.id(1, 1), 'repeat', D));
  const tr = P.trainHero(o, 'taunt', D); assert.equal(tr.ok, true, 'training with marks still works');
});
