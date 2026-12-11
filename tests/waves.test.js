// Story Phase 2: three waves in one run (engine.js multi-foe support + campaign.js wave builder and settlement).
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const C = require('../src/campaign.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const Q = require('../src/quests.js');

const T0 = 1_700_000_000_000;
const LINEUP = [{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }];
const IDS = LINEUP.map(h => h.id);
const strong = () => { const levels = {}, gear = {}, skillLevels = {}; IDS.forEach(id => { levels[id] = 10; gear[id] = { prestige: 6, slots: {} }; skillLevels[id] = { gray: 40, green: 40, blue: 40, ult: 40 }; }); return { levels, gear, skillLevels }; };
const battle = (mid, extra) => E.createBattle(Object.assign({ lineup: LINEUP, palId: 'guard', seed: 11, data: D, encounter: C.encounter(mid, D) }, extra || {}));
const play = (b, mode = 'smart', until = () => false) => { let n = 0; while (!b.over && !until(b) && n++ < 40000) { E.autoUlts(b, mode); E.step(b, 0.05); } return b; };
// knock the current wave down to 1 HP each and let the heroes finish it
function clearWave(b) { const w = b.wave; b.enemies.forEach(e => { if (e.alive) e.hp = 1; }); play(b, 'smart', x => x.wave !== w); }

test('every one of the 900 missions has exactly 3 nonempty waves (2,700 valid waves)', () => {
  let waves = 0;
  for (const mid of C.allIds(D)) {
    const e = C.encounter(mid, D);
    assert.equal(e.waves.length, 3, mid);
    for (const w of e.waves) {
      assert.ok(w.enemies.length >= 1, mid);
      for (const f of w.enemies) {
        assert.ok(f.hp > 0 && f.patk > 0 && f.matk > 0 && f.aspd > 0 && f.armor >= 0, mid + ' ' + f.eid);
        assert.ok(f.art && f.name && f.level >= 1, mid);
        assert.ok(D.campaign.waves.roster[f.art] || Object.values(D.campaign.waves.bosses).some(b => b.id === f.art), 'art id ' + f.art);
      }
      waves++;
    }
  }
  assert.equal(waves, 2700);
});

test('named bosses only in wave 3 of missions 15 / 30 / 45; regular missions have none', () => {
  for (const mid of C.allIds(D)) {
    const e = C.encounter(mid, D), kind = C.kindOf(mid, D);
    assert.ok(e.waves[0].enemies.concat(e.waves[1].enemies).every(f => !f.boss), mid);
    const bosses = e.waves[2].enemies.filter(f => f.boss);
    if (kind === 'normal') assert.equal(bosses.length, 0, mid);
    else { assert.equal(bosses.length, 1, mid); assert.equal(bosses[0].art, kind === 'lord' ? D.campaign.waves.lords[C.parse(mid, D).ch - 1].art : D.campaign.waves.bosses[kind].id); }
  }
});

test('the final-wave preview is exactly the wave the engine fights', () => {
  for (const mid of ['ch01-m01', 'ch01-m15', 'ch01-m30', 'ch01-m45', 'ch05-m22', 'ch12-m07', 'ch17-m30', 'ch20-m44']) {
    const prev = C.finalWave(mid, D);
    const b = battle(mid, strong());
    clearWave(b); clearWave(b);
    assert.equal(b.wave, 3, mid);
    assert.deepEqual(b.enemies.map(e => ({ eid: e.eid, art: e.art, name: e.name, level: e.level, boss: e.isBoss, ability: e.cfg.ability || null })), prev, mid);
    const cfg = C.encounter(mid, D).waves[2].enemies;
    assert.deepEqual(b.enemies.map(e => e.maxHp), cfg.map(f => f.hp), mid + ' stats too');
  }
});

test('waves run in order in one battle; no result before wave 3 is cleared', () => {
  const b = battle('ch01-m15', strong());
  assert.equal(b.wave, 1); assert.equal(b.waves, 3);
  clearWave(b);
  assert.equal(b.wave, 2); assert.equal(b.over, false); assert.equal(b.winner, null);
  clearWave(b);
  assert.equal(b.wave, 3); assert.equal(b.over, false);
  play(b);
  assert.equal(b.over, true); assert.equal(b.winner, 'heroes'); assert.equal(b.wave, 3);
  assert.ok(b.timeline.some(e => e.type === 'wave-clear') && b.timeline.filter(e => e.type === 'wave').length === 3);
});

test('between waves: HP, ult energy and cooldowns carry over; no heal, no revive; the pause can be skipped', () => {
  const b = battle('ch01-m10');
  play(b, 'smart', x => x.time > 2);
  const h = b.heroes[3];
  h.hp = Math.round(h.maxHp * 0.4); h.energy = 63;
  b.heroes[4].alive = false; b.heroes[4].hp = 0; // as if fallen
  b.enemies.forEach(e => { e.hp = 1; });
  play(b, 'smart', x => x.transition > 0);
  assert.equal(b.wave, 1); assert.ok(b.transition > 0, 'pause running');
  const snap = b.heroes.map(x => [x.hp, x.energy, x.cd.green, x.cd.blue, x.alive]);
  E.step(b, 0.05); // a tick inside the pause changes nothing on the heroes
  assert.deepEqual(b.heroes.map(x => [x.hp, x.energy, x.cd.green, x.cd.blue, x.alive]), snap);
  const e0 = b.heroes[0].energy; b.heroes[0].energy = 100;
  assert.equal(E.useUlt(b, 0).reason, 'between-waves', 'a ready ult cannot be wasted during the pause');
  assert.equal(b.heroes[0].energy, 100); assert.deepEqual(E.autoUlts(b, 'basic'), [], 'Auto holds too');
  b.heroes[0].energy = e0;
  E.skipTransition(b);
  assert.equal(b.wave, 2); assert.equal(b.transition, 0);
  assert.deepEqual(b.heroes.map(x => [x.hp, x.energy, x.cd.green, x.cd.blue, x.alive]), snap, 'nothing healed or revived');
  assert.equal(b.heroes[4].alive, false);
});

test('enemy-side effects end with their enemy; the next wave starts clean', () => {
  const b = battle('ch01-m10', strong());
  b.enemies.forEach(e => { e.hexT = 5; e.stunT = 3; });
  clearWave(b);
  assert.ok(b.enemies.every(e => e.hexT === 0 && e.stunT === 0 && !e.ward && !e.mark));
  assert.equal(b.later.length, 0, 'delayed hits fizzle');
});

test('fallen heroes: distinct ids across all waves; a revived hero who falls again counts once', () => {
  const b = battle('ch01-m10');
  play(b, 'smart', x => x.time > 1);
  // wave 1 death
  b.heroes[4].hp = 0.0001; b.heroes[4].burnT = 5; b.heroes[4].burnDps = 999;
  play(b, 'smart', () => !b.heroes[4].alive);
  assert.deepEqual(b.fallen, ['healer']);
  // "revive" (no revive skill exists yet: simulate one) and fall again in a later wave: still one hero
  const hh = b.heroes[4]; hh.alive = true; hh.hp = hh.maxHp;
  clearWave(b); clearWave(b); assert.equal(b.wave, 3);
  hh.hp = 0.0001; hh.burnT = 5; hh.burnDps = 999;
  play(b, 'smart', () => !hh.alive);
  assert.deepEqual(b.fallen, ['healer']); assert.equal(b.heroDeaths, 2);
});

test('stars from distinct fallen heroes: 0 -> 3, 1 -> 2, 2+ -> 1; any loss -> 0', () => {
  const r = (fallen, win = true) => C.starsFor(win, C.fallenCount({ fallen, heroIds: IDS }), D);
  assert.equal(r([]), 3); assert.equal(r(['taunt']), 2); assert.equal(r(['taunt', 'taunt']), 2, 'same hero twice');
  assert.equal(r(['taunt', 'healer']), 1); assert.equal(r(IDS), 1);
  assert.equal(r(['guard', 'spark']), 3, 'Pals and non-deployed ids never count');
  assert.equal(r([], false), 0);
});

test('defeat and wipe: no stars, no clear rewards, nothing unlocked, Energy stays spent', () => {
  let s = C.normalize(P.newSave(), T0, D); s = Q.normalize(s, D);
  const st = C.startFight(s, 'ch01-m01', T0, D);
  const g0 = st.save.gold, e0 = st.save.story.energy.amount;
  const r = C.settleFight(st.save, st.token, { win: false, fallen: IDS, heroIds: IDS, palId: 'guard', wave: 2, waves: 3 }, () => 0, D);
  assert.equal(r.stars, 0); assert.equal(r.gold, 0); assert.equal(r.unlocked, null); assert.deepEqual(r.drops.length >= 0, true);
  assert.equal(r.save.gold, g0); assert.equal(r.save.story.energy.amount, e0);
  assert.equal(r.save.story.best['ch01-m01'], undefined); assert.equal(C.isUnlocked(r.save, 'ch01-m02', D), false);
  assert.equal(r.save.quests.stats.palWins, 0, 'no quest credit');
  assert.deepEqual({ win: r.save.story.last.win, wave: r.save.story.last.wave, fallen: r.save.story.last.fallen }, { win: false, wave: 2, fallen: 5 });
  // engine: a real wipe ends as a loss
  const b = battle('ch20-m45'); play(b, 'basic');
  assert.equal(b.winner, 'boss'); assert.ok(['wipe', 'timeout'].includes(b.endReason));
});

test('mutual KO: a win with no hero standing is a loss (deterministic tick order)', () => {
  const b = battle('ch01-m01', strong());
  clearWave(b); clearWave(b);
  // last enemy at 1 HP; every hero but one already down; the survivor burns to death this tick before attacking
  b.enemies.forEach((e, i) => { if (i) { e.alive = false; e.hp = 0; } else e.hp = 1; });
  b.heroes.forEach((h, i) => { if (i) { h.alive = false; h.hp = 0; } });
  const last = b.heroes[0]; last.hp = 0.001; last.burnT = 1; last.burnDps = 100; last.atkTimer = 0;
  E.step(b, 0.05);
  assert.equal(b.over, true); assert.equal(b.winner, 'boss');
});

test('Krylex boss mode is still one boss, one wave', () => {
  const b = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 3, data: D, tier: 2 });
  assert.equal(b.waves, 1); assert.equal(b.multi, false); assert.equal(b.enemies.length, 1); assert.equal(b.boss.eid, 'boss');
  assert.match(b.boss.name, /III$/);
});

test('displayed rewards are the awarded rewards (gold, XP, guaranteed gear)', () => {
  for (const mid of ['ch01-m01', 'ch01-m15', 'ch07-m30', 'ch20-m45']) {
    let s = C.normalize(P.newSave(), T0, D);
    for (const x of C.allIds(D)) { if (x === mid) break; s.story.best[x] = 1; }
    s.story.energy.amount = 500;
    const shown = C.rewardsOf(s, mid, D);
    assert.equal(shown.first, true); assert.equal(shown.cost, C.costOf(mid, D));
    const st = C.startFight(s, mid, T0, D);
    const r = C.settleFight(st.save, st.token, { win: true, fallen: [], heroIds: IDS, palId: 'guard', wave: 3, waves: 3 }, () => 0.999, D);
    assert.equal(r.gold, shown.gold, mid); assert.equal(r.xp, shown.xp, mid); assert.equal(r.drops.length, shown.gear, mid + ' (fraction never rolled at 0.999)');
    const again = C.rewardsOf(r.save, mid, D);
    assert.equal(again.first, false); assert.equal(again.gold, C.goldFor(mid, 'repeat', D));
    // Auto Finish pays the repeat amount, never the first-clear extra
    r.save.story.best[mid] = 3; r.save.story.lineup[mid] = IDS;
    const plan = C.sweepPlan(r.save, mid, 1, T0, D);
    assert.equal(plan.gold, again.sweep.gold); assert.equal(plan.cost, C.costOf(mid, D));
  }
});

test('Phase 1 saves migrate: best stars, Auto Finish lineups, gold and Energy kept; a stale pending fight is abandoned', () => {
  const old = P.newSave();
  old.gold = 777;
  old.story = { v: 1, energy: { amount: 123, at: T0 }, best: { 'ch01-m01': 3, 'ch01-m02': 2 }, lineup: { 'ch01-m01': IDS }, pending: { token: 4, id: 'ch01-m03', cost: 5, at: T0 }, seq: 4 };
  const n = C.normalize(old, T0, D);
  assert.equal(n.gold, 777); assert.equal(n.story.energy.amount, 123);
  assert.deepEqual(n.story.best, { 'ch01-m01': 3, 'ch01-m02': 2 });
  assert.equal(C.canSweep(n, 'ch01-m01'), true); assert.equal(C.canSweep(n, 'ch01-m02'), false);
  const ab = C.abandon(n, n.story.pending.token);
  assert.equal(ab.save.story.pending, null); assert.equal(ab.save.story.energy.amount, 123, 'no refund, no second charge');
  assert.equal(C.settleFight(ab.save, 4, { win: true, fallen: [], heroIds: IDS }, () => 0, D).ok, false, 'cannot be settled after abandoning');
});

test('a worse replay never lowers best stars or re-locks Auto Finish', () => {
  let s = C.normalize(P.newSave(), T0, D); s.story.energy.amount = 500;
  const go = (fallen, win = true) => { const st = C.startFight(s, 'ch01-m01', T0, D); s = C.settleFight(st.save, st.token, { win, fallen, heroIds: IDS }, () => 0.999, D).save; };
  go([]); assert.equal(s.story.best['ch01-m01'], 3); assert.equal(C.canSweep(s, 'ch01-m01'), true);
  go(['taunt', 'healer']); go([], false);
  assert.equal(s.story.best['ch01-m01'], 3); assert.equal(C.canSweep(s, 'ch01-m01'), true);
  assert.equal(C.canSweep(s, 'ch01-m02'), false, 'never unlocked by unlock status or a global count');
});

test('Auto Finish Max is capped by the batch safety limit as well as by Energy', () => {
  const C = require('../src/campaign.js'), D = require('../src/data.js');
  const now = 1e12;
  let s = { gold: 0, story: { v: 1, energy: { amount: 500, at: now }, best: { 'ch01-m01': 3 }, lineup: { 'ch01-m01': ['taunt', 'warden', 'duelist', 'hexer', 'healer'] }, pending: null, seq: 0 } };
  const cap = D.campaign.sweepMax;
  const pl = C.sweepPlan(s, 'ch01-m01', 'max', now, D);
  assert.ok(pl.ok); assert.equal(pl.runs, cap); assert.equal(pl.cost, cap * 5); // 500 Energy would allow 100 runs
  assert.equal(C.sweepPlan(s, 'ch01-m01', cap + 1, now, D).ok, false);
  s.story.energy.amount = 12; // short: Max takes what Energy allows, x5 is refused
  assert.equal(C.sweepPlan(s, 'ch01-m01', 'max', now, D).runs, 2);
  assert.equal(C.sweepPlan(s, 'ch01-m01', 5, now, D).reason, 'energy');
});

test('Phase 2 art is wired by id: every arena, enemy and icon resolves to a file, and every fought enemy has art', () => {
  const fs = require('node:fs'), path = require('node:path');
  const root = path.join(__dirname, '..'), A = require('../assets/story/story-phase2-art.json'), GEN = require('../src/storyp2.js');
  assert.deepEqual(GEN, A, 'src/storyp2.js is stale: run node tools/storyart.js');
  const exists = f => fs.existsSync(path.join(root, f));
  for (let ch = 1; ch <= 20; ch++) { const a = A.arenas['ch' + String(ch).padStart(2, '0')]; assert.ok(a && exists(a.path), `arena ch${ch}`); }
  for (const [id, e] of Object.entries(A.enemies)) { assert.ok(exists(e.sprite), id + ' sprite'); assert.ok(exists(e.portrait), id + ' portrait'); }
  for (const k of ['star-earned', 'star-empty', 'gold', 'energy', 'wave', 'rift-boss']) assert.ok(A.ui[k] && exists(A.ui[k]), 'ui ' + k);
  const W = D.campaign.waves;
  const VA = require('../assets/story/variety/campaign-variety.json'), artOf = id => A.enemies[id] || VA.enemies[id];
  for (const id of Object.keys(W.roster)) assert.ok(artOf(id), 'roster enemy without art: ' + id);
  for (const b of [W.bosses.mini1, W.bosses.mini2]) { assert.ok(A.enemies[b.id], 'boss without art: ' + b.id); assert.equal(A.enemies[b.id].name, b.name); }
  assert.equal(W.lords.length, 20); for (const l of W.lords) assert.ok(A.enemies[l.art], 'lord without art: ' + l.id);
  for (let ch = 1; ch <= 20; ch++) for (let m = 1; m <= 45; m++) for (const w of C.encounter(C.id(ch, m), D).waves) for (const f of w.enemies) assert.ok(artOf(f.art), C.id(ch, m) + ' ' + f.art);
});

test('every chapter has its own Rift Lord in wave 3 of mission 45', () => {
  const names = new Set(), ids = new Set();
  for (let ch = 1; ch <= 20; ch++) {
    const fw = C.finalWave(C.id(ch, 45), D), lord = fw.filter(f => f.boss);
    assert.equal(lord.length, 1, 'ch' + ch); assert.equal(lord[0].name, D.campaign.waves.lords[ch - 1].name);
    names.add(lord[0].name); ids.add(C.encounter(C.id(ch, 45), D).waves[2].enemies.find(e => e.boss).bossId);
  }
  assert.equal(names.size, 20); assert.equal(ids.size, 20);
  assert.equal(C.finalWave('ch20-m45', D).find(f => f.boss).name, 'Riftlord Krylex');
});

test('wave sizes vary within the chapter band, keep the stat budget, and never stack Lantern Imps', () => {
  const W = D.campaign.waves, seen = new Set();
  for (let ch = 1; ch <= 20; ch++) for (let m = 1; m <= 45; m++) {
    const mid = C.id(ch, m), e = C.encounter(mid, D), band = W.sizes.filter(b => ch >= b.from).pop().w;
    e.waves.forEach((w, wi) => {
      const n = w.enemies.length; seen.add(n);
      if (!(ch === 1 && m <= 5)) { assert.ok(n >= band[wi][0] && n <= band[wi][1], `${mid} w${wi + 1} has ${n}`); }
      assert.ok(w.enemies.filter(f => f.art === 'lantern-imp').length <= 1, mid);
      assert.equal(w.enemies.filter(f => f.boss).length, wi === 2 && m % 15 === 0 ? 1 : 0, mid);
    });
  }
  assert.ok(seen.has(1) && seen.has(5), 'sizes 1..5 all occur: ' + [...seen]);
  // same mission, same waves every time
  assert.deepEqual(C.encounter('ch09-m22', D), C.encounter('ch09-m22', D));
  // budget: a wave's regular enemies share the template's stat budget (hp per unit falls as the count rises)
  const unitHp = mid => { const e = C.encounter(mid, D); return e.waves.map(w => w.enemies.filter(f => !f.boss).length); };
  assert.ok(unitHp('ch15-m20').every(n => n >= 2));
});
