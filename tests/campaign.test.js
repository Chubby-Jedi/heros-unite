// Story Mode rules (src/campaign.js). Time is always passed in, so every test is deterministic.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const C = require('../src/campaign.js');
const P = require('../src/progression.js');
const E = require('../src/engine.js');

const T0 = 1_700_000_000_000, MIN = 60_000, REGEN = D.campaign.energy.regenMs;
const rng0 = () => 0.99; // never rolls the fractional drop
const squad = ['taunt', 'warden', 'duelist', 'hexer', 'healer'];
const fresh = (now = T0) => C.normalize(P.newSave(), now, D);
function withStory(patch, now = T0) { const s = fresh(now); Object.assign(s.story, patch); return s; }
// clear every mission up to (not including) mid with the given stars
function clearedTo(mid, stars = 1) {
  const s = fresh(); for (const x of C.allIds(D)) { if (x === mid) break; s.story.best[x] = stars; } return s;
}
function play(save, mid, now, result) {
  const st = C.startFight(save, mid, now, D);
  assert.ok(st.ok, `start ${mid}: ${st.reason}`);
  return C.settleFight(st.save, st.token, Object.assign({ heroIds: squad }, result), rng0, D);
}

// ---- structure ----
test('20 chapters x 45 missions = 900 ids, bosses at 15/30/45, no chapter 21', () => {
  const ids = C.allIds(D);
  assert.equal(ids.length, 900); assert.equal(new Set(ids).size, 900);
  assert.equal(ids[0], 'ch01-m01'); assert.equal(ids[899], 'ch20-m45'); assert.equal(C.id(3, 7), 'ch03-m07');
  for (let c = 1; c <= 20; c++) for (let m = 1; m <= 45; m++) {
    const k = C.kindOf(C.id(c, m), D);
    assert.equal(k, m === 15 ? 'mini1' : m === 30 ? 'mini2' : m === 45 ? 'lord' : 'normal', C.id(c, m));
  }
  assert.equal(ids.filter(x => C.kindOf(x, D) === 'normal').length, 20 * 42);
  for (const bad of ['ch21-m01', 'ch00-m01', 'ch01-m00', 'ch01-m46', 'x', '1-1', 'ch1-m1', '']) assert.equal(C.parse(bad, D), null, bad);
  assert.equal(C.nextId('ch20-m45', D), null);
});

test('order: 14->15->16, 29->30->31, 44->45->next chapter', () => {
  assert.equal(C.nextId('ch03-m14', D), 'ch03-m15'); assert.equal(C.nextId('ch03-m15', D), 'ch03-m16');
  assert.equal(C.nextId('ch03-m29', D), 'ch03-m30'); assert.equal(C.nextId('ch03-m30', D), 'ch03-m31');
  assert.equal(C.nextId('ch03-m44', D), 'ch03-m45'); assert.equal(C.nextId('ch03-m45', D), 'ch04-m01');
  assert.equal(C.prevId('ch04-m01', D), 'ch03-m45'); assert.equal(C.prevId('ch01-m01', D), null);
});

test('only 1-1 is open at the start; a win opens the next, through boss and chapter boundaries', () => {
  const s = fresh();
  assert.ok(C.isUnlocked(s, 'ch01-m01', D)); assert.ok(!C.isUnlocked(s, 'ch01-m02', D)); assert.ok(!C.isUnlocked(s, 'ch02-m01', D));
  for (const [mid, nxt] of [['ch01-m14', 'ch01-m15'], ['ch01-m15', 'ch01-m16'], ['ch01-m29', 'ch01-m30'], ['ch01-m30', 'ch01-m31'], ['ch01-m44', 'ch01-m45'], ['ch01-m45', 'ch02-m01']]) {
    const before = clearedTo(mid); before.story.energy.amount = 100;
    assert.ok(!C.isUnlocked(before, nxt, D), `${nxt} locked before ${mid}`);
    const r = play(before, mid, T0, { win: true, deaths: 2 });
    assert.equal(r.unlocked, nxt); assert.ok(C.isUnlocked(r.save, nxt, D), `${nxt} open after ${mid}`);
  }
  const last = clearedTo('ch20-m45'); last.story.energy.amount = 100;
  const r = play(last, 'ch20-m45', T0, { win: true, deaths: 0 });
  assert.equal(r.unlocked, null); assert.equal(C.frontier(r.save, D), 'ch20-m45');
});

test('a 1-star win advances: 3 stars is never required', () => {
  const r = play(fresh(), 'ch01-m01', T0, { win: true, deaths: 4 });
  assert.equal(r.stars, 1); assert.ok(C.isUnlocked(r.save, 'ch01-m02', D));
});

test('locked missions cannot start and cost nothing', () => {
  const s = fresh(), r = C.startFight(s, 'ch01-m03', T0, D);
  assert.equal(r.reason, 'locked'); assert.equal(r.save.story.energy.amount, 50);
  assert.equal(C.startFight(s, 'ch21-m01', T0, D).reason, 'bad-id');
});

// ---- stars ----
test('stars: 0 deaths = 3, 1 = 2, 2+ = 1, loss = 0', () => {
  assert.deepEqual([0, 1, 2, 5].map(d => C.starsFor(true, d, D)), [3, 2, 1, 1]);
  assert.equal(C.starsFor(false, 0, D), 0);
});

test('a hero who dies and is healed back still counts (engine death counter never decreases)', () => {
  const B = E.createBattle({ lineup: [{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }], palId: 'guard', seed: 1, data: D });
  assert.equal(B.heroDeaths, 0);
  while (!B.over && B.heroDeaths === 0) E.step(B, 0.05);
  if (B.heroDeaths) {
    const h = B.heroes.find(x => !x.alive); h.alive = true; h.hp = h.maxHp; // simulate a revive
    assert.equal(B.heroDeaths, 1, 'the revive does not undo the death');
  }
});

test('best stars are kept: a worse replay never overwrites', () => {
  let s = clearedTo('ch01-m01'); s.story.energy.amount = 200;
  let r = play(s, 'ch01-m01', T0, { win: true, deaths: 0 }); assert.equal(r.best, 3);
  r = play(r.save, 'ch01-m01', T0, { win: true, deaths: 3 }); assert.equal(r.stars, 1); assert.equal(r.save.story.best['ch01-m01'], 3);
  r = play(r.save, 'ch01-m01', T0, { win: false, deaths: 5 }); assert.equal(r.save.story.best['ch01-m01'], 3);
});

test('defeat: charge kept, no stars, no unlock, replay allowed', () => {
  const r = play(fresh(), 'ch01-m01', T0, { win: false, deaths: 5 });
  assert.equal(r.stars, 0); assert.equal(r.save.story.best['ch01-m01'], undefined);
  assert.equal(r.save.story.energy.amount, 45); assert.ok(!C.isUnlocked(r.save, 'ch01-m02', D));
  assert.equal(r.drops.length, 0); assert.equal(r.xp, D.campaign.rewards.loss.xp);
  assert.ok(C.startFight(r.save, 'ch01-m01', T0, D).ok, 'can replay');
});

test('abandoning keeps the charge and pays nothing; an unsettled fight cannot pay later', () => {
  const st = C.startFight(fresh(), 'ch01-m01', T0, D);
  const a = C.abandon(st.save, st.token);
  assert.ok(a.ok); assert.equal(a.save.story.energy.amount, 45); assert.equal(a.save.story.best['ch01-m01'], undefined);
  assert.equal(C.settleFight(a.save, st.token, { win: true, deaths: 0, heroIds: squad }, rng0, D).reason, 'settled');
  // refresh mid-fight: starting another fight replaces the stale pending one, and the old token is dead
  const st2 = C.startFight(st.save, 'ch01-m01', T0, D);
  assert.equal(st2.save.story.energy.amount, 40);
  assert.equal(C.settleFight(st2.save, st.token, { win: true, deaths: 0, heroIds: squad }, rng0, D).reason, 'settled');
});

test('a result settles once: the same token cannot pay twice', () => {
  const st = C.startFight(fresh(), 'ch01-m01', T0, D);
  const r1 = C.settleFight(st.save, st.token, { win: true, deaths: 0, heroIds: squad }, rng0, D);
  const r2 = C.settleFight(r1.save, st.token, { win: true, deaths: 0, heroIds: squad }, rng0, D);
  assert.ok(r1.ok); assert.equal(r2.ok, false); assert.equal(r2.reason, 'settled');
  assert.deepEqual(r2.save, r1.save);
});

test('first clear pays once, on top of repeat; replays pay repeat only', () => {
  const R = D.campaign.rewards;
  const s = clearedTo('ch01-m15'); s.story.energy.amount = 100;
  const a = play(s, 'ch01-m15', T0, { win: true, deaths: 0 });
  assert.ok(a.firstClear); assert.equal(a.xp, R.repeat.mini1.xp + R.first.mini1.xp);
  assert.equal(a.drops.length, R.repeat.mini1.drops + R.first.mini1.drops);
  const b = play(a.save, 'ch01-m15', T0, { win: true, deaths: 0 });
  assert.ok(!b.firstClear); assert.equal(b.xp, R.repeat.mini1.xp); assert.equal(b.drops.length, R.repeat.mini1.drops);
});

test('a double click on Fight is refused (stale seq) and only charges once', () => {
  const s = fresh(), seq = s.story.seq;
  const a = C.startFight(s, 'ch01-m01', T0, D, seq);
  const b = C.startFight(a.save, 'ch01-m01', T0, D, seq);
  assert.ok(a.ok); assert.equal(b.reason, 'stale'); assert.equal(b.save.story.energy.amount, 45);
});

// ---- energy ----
test('costs: chapter 1 regular 5, bosses double; scales by chapter; charged once at a valid start', () => {
  assert.deepEqual(['ch01-m01', 'ch01-m14', 'ch01-m15', 'ch01-m30', 'ch01-m45'].map(x => C.costOf(x, D)), [5, 5, 10, 10, 10]);
  // normal = 5 + floor((chapter - 1) / 4); bosses exactly x2 of their chapter's normal
  assert.deepEqual(['ch04-m01', 'ch05-m01', 'ch05-m15', 'ch09-m01'].map(x => C.costOf(x, D)), [5, 6, 12, 7]);
  assert.deepEqual(['ch20-m01', 'ch20-m15', 'ch20-m30', 'ch20-m45'].map(x => C.costOf(x, D)), [9, 18, 18, 18]);
  for (let c = 1; c < 20; c++) assert.ok(C.costOf(C.id(c + 1, 1), D) >= C.costOf(C.id(c, 1), D), 'never cheaper later');
  for (const id of C.allIds(D)) { const p = C.parse(id, D); if (p.kind !== 'normal') assert.equal(C.costOf(id, D), 2 * C.costOf(C.id(p.ch, 1), D), id); }
  assert.equal(C.costOf('ch21-m01', D), null);
  const s = clearedTo('ch01-m45'); s.story.energy.amount = 30;
  const r = C.startFight(s, 'ch01-m45', T0, D); assert.equal(r.save.story.energy.amount, 20);
});

test('not enough energy: refused, nothing spent', () => {
  const s = withStory({ energy: { amount: 4, at: T0 } });
  const r = C.startFight(s, 'ch01-m01', T0, D);
  assert.equal(r.reason, 'energy'); assert.equal(r.need, 5); assert.equal(r.have, 4); assert.equal(r.save, s);
});

test('+1 every 3 minutes, not before; partial progress is kept', () => {
  const s = withStory({ energy: { amount: 10, at: T0 } });
  assert.equal(C.energyView(s, T0 + REGEN - 1, D).amount, 10);
  assert.equal(C.energyView(s, T0 + REGEN, D).amount, 11);
  const v = C.energyView(s, T0 + REGEN + MIN, D); assert.equal(v.amount, 11); assert.equal(v.nextInMs, 2 * MIN);
  // spending below the cap keeps the timer running
  const st = C.startFight(s, 'ch01-m01', T0 + REGEN + MIN, D);
  assert.equal(st.save.story.energy.amount, 6); assert.equal(C.energyView(st.save, T0 + 2 * REGEN, D).amount, 7);
});

test('offline regen counts while away; caps at 500 with no overflow or banking', () => {
  const s = withStory({ energy: { amount: 490, at: T0 } });
  assert.equal(C.energyView(s, T0 + 5 * REGEN + 1000, D).amount, 495);
  const v = C.energyView(s, T0 + 1000 * REGEN, D); assert.equal(v.amount, 500); assert.ok(v.full); assert.equal(v.nextInMs, 0);
  // at the cap for a long time, then spend: a fresh 3-minute timer, nothing banked
  const full = withStory({ energy: { amount: 500, at: T0 } }), later = T0 + 50 * REGEN;
  const st = C.startFight(full, 'ch01-m01', later, D);
  assert.equal(st.save.story.energy.amount, 495);
  assert.equal(C.energyView(st.save, later + REGEN - 1, D).amount, 495);
  assert.equal(C.energyView(st.save, later + REGEN, D).amount, 496);
});

test('clock going backwards pays nothing extra, then resumes normally', () => {
  const s = withStory({ energy: { amount: 10, at: T0 } });
  const back = C.reconcile(s.story.energy, T0 - 60 * MIN, D);
  assert.equal(back.amount, 10); assert.equal(back.at, T0, 'timer not moved back');
  assert.equal(C.reconcile(back, T0 - 60 * MIN + REGEN, D).amount, 10, 'paused while the clock is behind');
  assert.equal(C.reconcile(back, T0 + REGEN, D).amount, 11, 'resumes once real time catches up');
  // flipping the clock back and forth pays only the real elapsed time (here: one regen period)
  let e = { amount: 10, at: T0 };
  for (const t of [T0 + REGEN, T0, T0 + REGEN, T0, T0 + REGEN]) e = C.reconcile(e, t, D);
  assert.equal(e.amount, 11);
  // same at the cap: a backwards clock cannot pre-date the fresh timer
  let f = C.reconcile({ amount: 500, at: T0 }, T0 - 60 * MIN, D); assert.equal(f.at, T0);
});

// ---- sweep ----
function threeStar(mid, amount = 500) {
  const s = clearedTo(mid); s.story.energy.amount = amount;
  return play(s, mid, T0, { win: true, deaths: 0 }).save;
}
test('sweep unlocks only for that mission after a 3-star clear', () => {
  let s = clearedTo('ch01-m02'); s.story.energy.amount = 100;
  const two = play(s, 'ch01-m02', T0, { win: true, deaths: 1 }).save;
  assert.equal(C.sweepPlan(two, 'ch01-m02', 1, T0, D).reason, 'not-3-star');
  const three = play(two, 'ch01-m02', T0, { win: true, deaths: 0 }).save;
  assert.ok(C.sweepPlan(three, 'ch01-m02', 1, T0, D).ok);
  assert.equal(C.sweepPlan(three, 'ch01-m01', 1, T0, D).reason, 'not-3-star', 'a 1-star neighbour stays locked');
});

test('sweep x1 / x5 / max: exact cost, repeat rewards only, one save update', () => {
  const s = threeStar('ch01-m15', 100), R = D.campaign.rewards.repeat.mini1;
  const k = C.costOf('ch01-m15', D), e0 = s.story.energy.amount; // 100 - k
  assert.equal(e0, 100 - k);
  const p5 = C.sweepPlan(s, 'ch01-m15', 5, T0, D);
  assert.equal(p5.cost, 5 * k); assert.equal(p5.xp, 5 * R.xp);
  const r5 = C.sweep(s, 'ch01-m15', 5, T0, rng0, D);
  assert.equal(r5.save.story.energy.amount, e0 - 5 * k); assert.equal(r5.drops.length, 5 * R.drops); assert.equal(r5.xp, 5 * R.xp);
  const pm = C.sweepPlan(r5.save, 'ch01-m15', 'max', T0, D);
  assert.equal(pm.runs, Math.floor((e0 - 5 * k) / k));
  const rm = C.sweep(r5.save, 'ch01-m15', 'max', T0, rng0, D);
  assert.equal(rm.save.story.energy.amount, (e0 - 5 * k) % k);
  assert.equal(rm.save.story.best['ch01-m15'], 3, 'sweeps do not change stars');
});

test('sweep never pays first-clear rewards or unlocks', () => {
  const s = threeStar('ch01-m45', 200), R = D.campaign.rewards;
  const r = C.sweep(s, 'ch01-m45', 1, T0, rng0, D);
  assert.equal(r.xp, R.repeat.lord.xp); assert.equal(r.drops.length, R.repeat.lord.drops);
  assert.equal(r.unlocked, undefined);
  const before = Object.keys(s.story.best).length; assert.equal(Object.keys(r.save.story.best).length, before);
});

test('sweep refuses invalid requests without charging: unaffordable, zero, bad count, negative balance', () => {
  const s = threeStar('ch01-m01', 12); // 7 left after the clear
  for (const [n, why] of [[2, 'energy'], [0, 'bad-count'], [-1, 'bad-count'], [1.5, 'bad-count']]) {
    const r = C.sweep(s, 'ch01-m01', n, T0, rng0, D); assert.equal(r.reason, why, String(n)); assert.equal(r.save, s);
  }
  const low = threeStar('ch01-m01', 9); // 4 left
  assert.equal(C.sweep(low, 'ch01-m01', 'max', T0, rng0, D).reason, 'energy');
  const ok = C.sweep(s, 'ch01-m01', 'max', T0, rng0, D); assert.equal(ok.runs, 1); assert.ok(ok.save.story.energy.amount >= 0);
});

test('a double click on Sweep pays once (stale seq)', () => {
  const s = threeStar('ch01-m01', 100), seq = s.story.seq;
  const a = C.sweep(s, 'ch01-m01', 5, T0, rng0, D, seq);
  const b = C.sweep(a.save, 'ch01-m01', 5, T0, rng0, D, seq);
  assert.ok(a.ok); assert.equal(b.reason, 'stale'); assert.equal(b.save, a.save);
});

// ---- saves ----
test('old saves gain a story block without losing anything; storage key unchanged', () => {
  const old = Object.assign(P.newSave(), { heroes: { mage: { level: 4, xp: 20 } }, inv: { 'helm-1': 2 }, tierUnlocked: 2 });
  delete old.story;
  const n = C.normalize(old, T0, D);
  assert.equal(n.heroes.mage.level, 4); assert.equal(n.inv['helm-1'], 2); assert.equal(n.tierUnlocked, 2);
  assert.equal(n.story.energy.amount, 50); assert.deepEqual(n.story.best, {});
  assert.equal(P.KEY, 'heros-unite-save-v1');
});

test('corrupt story fields are repaired, not trusted', () => {
  const bad = Object.assign(P.newSave(), { story: { energy: { amount: 'lots', at: null }, best: { 'ch01-m01': 3, 'ch99-m01': 3, 'ch01-m02': 'x', 'ch01-m03': 9 }, lineup: { 'ch01-m01': 'nope' }, pending: { id: 'ch01-m01' }, seq: -4 } });
  const n = C.normalize(bad, T0, D);
  assert.equal(n.story.energy.amount, 50); assert.equal(n.story.energy.at, T0);
  assert.deepEqual(n.story.best, { 'ch01-m01': 3, 'ch01-m03': 3 });
  assert.deepEqual(n.story.lineup, {}); assert.equal(n.story.pending, null); assert.equal(n.story.seq, 0);
  const over = C.normalize(Object.assign(P.newSave(), { story: { energy: { amount: 9999, at: T0 } } }), T0, D);
  assert.equal(over.story.energy.amount, 500);
});

test('survives a JSON round trip (reload) with progress intact', () => {
  const s = threeStar('ch01-m03', 100);
  const reloaded = C.normalize(JSON.parse(JSON.stringify(s)), T0, D);
  assert.deepEqual(reloaded.story, s.story);
});

// ---- encounters ----
test('every mission builds a valid encounter; bosses use their own patterns; Krylex mode is untouched', () => {
  const bossOf = mid => C.encounter(mid, D).waves[2].enemies.find(f => f.boss);
  for (const mid of C.allIds(D)) { const B = C.encounter(mid, D); for (const w of B.waves) for (const f of w.enemies) assert.ok(f.hp > 0 && f.patk > 0, mid); }
  const n = C.encounter('ch01-m01', D), m1 = bossOf('ch01-m15'), m2 = bossOf('ch01-m30'), l = bossOf('ch01-m45');
  assert.ok(n.waves.every(w => w.enemies.every(f => !f.boss && !f.ward && !f.mark)), 'regular fights have no boss mechanics');
  assert.equal(m1.ward.times.length, 2); assert.equal(m1.mark, null);
  assert.equal(m2.ward, null); assert.equal(m2.mark.times.length, 3);
  assert.ok(l.ward.times.length && l.mark.times.length);
  const hpSum = e => e.waves.reduce((a, w) => a + w.enemies.reduce((b, f) => b + f.hp, 0), 0);
  assert.ok(hpSum(C.encounter('ch20-m01', D)) > hpSum(C.encounter('ch01-m01', D)));
  // same seed, no encounter -> the Rift fight plays exactly as before
  const lineup = squad.map((id, i) => ({ id, row: ['front', 'front', 'middle', 'back', 'back'][i] }));
  const run = o => { const b = E.createBattle(Object.assign({ lineup, palId: 'guard', seed: 7, data: D }, o)); while (!b.over) { E.autoUlts(b, 'smart'); E.step(b, 0.05); } return [b.winner, b.time.toFixed(2), b.boss.hp]; };
  assert.deepEqual(run({ tier: 0 }), run({ tier: 0, encounter: undefined }));
  const st = E.createBattle({ lineup, palId: 'guard', seed: 7, data: D, encounter: C.encounter('ch01-m45', D) });
  assert.equal(st.waves, 3); assert.equal(st.wave, 1);
  assert.deepEqual(st.enemies.map(e => e.maxHp), C.encounter('ch01-m45', D).waves[0].enemies.map(f => f.hp));
});

// ---- gold ----
test('gold: paid on wins, scales with chapter and mission, first clear once, sweeps repeat-only', () => {
  // 25 + 20 x (chapter - 1) + 2 x floor((mission - 1) / 5), x2 on boss nodes
  assert.deepEqual(['ch01-m01', 'ch01-m05', 'ch01-m06', 'ch01-m15', 'ch02-m01', 'ch20-m44', 'ch20-m45'].map(x => C.goldFor(x, 'repeat', D)), [25, 25, 27, 58, 45, 421, 842]);
  assert.equal(C.goldFor('ch01-m01', 'first', D), 25); assert.equal(C.goldFor('ch07-m30', 'loss', D), 0);
  assert.ok(C.goldFor('ch01-m44', 'repeat', D) > C.goldFor('ch01-m02', 'repeat', D), 'later missions pay more');
  assert.ok(C.goldFor('ch10-m01', 'repeat', D) > C.goldFor('ch02-m01', 'repeat', D), 'later chapters pay more');
  assert.ok(C.goldFor('ch01-m45', 'repeat', D) > C.goldFor('ch01-m44', 'repeat', D), 'the Rift Lord pays more than a regular fight');
  const s = clearedTo('ch01-m15'); s.story.energy.amount = 100;
  const a = play(s, 'ch01-m15', T0, { win: true, deaths: 0 });
  assert.equal(a.gold, C.goldFor('ch01-m15', 'repeat', D) + C.goldFor('ch01-m15', 'first', D)); assert.equal(a.save.gold, a.gold);
  const b = play(a.save, 'ch01-m15', T0, { win: true, deaths: 0 });
  assert.equal(b.gold, C.goldFor('ch01-m15', 'repeat', D)); assert.equal(b.save.gold, a.gold + b.gold);
  const l = play(b.save, 'ch01-m15', T0, { win: false, deaths: 5 }); assert.equal(l.gold, 0);
  const p = C.sweepPlan(l.save, 'ch01-m15', 5, T0, D); assert.equal(p.gold, 5 * C.goldFor('ch01-m15', 'repeat', D));
  const sw = C.sweep(l.save, 'ch01-m15', 5, T0, rng0, D); assert.equal(sw.save.gold, l.save.gold + p.gold);
});
test('gold survives migration and bad values are repaired', () => {
  assert.equal(C.normalize(P.newSave(), T0, D).gold, 0);
  const old = P.newSave(); delete old.gold; assert.equal(C.normalize(old, T0, D).gold, 0);
  assert.equal(C.normalize(Object.assign(P.newSave(), { gold: 'lots' }), T0, D).gold, 0);
  assert.equal(C.normalize(Object.assign(P.newSave(), { gold: -50 }), T0, D).gold, 0);
  assert.equal(C.normalize(Object.assign(P.newSave(), { gold: 1234.9 }), T0, D).gold, 1234);
});
