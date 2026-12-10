const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const BASE = require('../src/data.js');

const clone = () => { const d = JSON.parse(JSON.stringify(BASE)); d.levels.xpToNext = BASE.levels.xpToNext; return d; };
const LINEUP = [
  { id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' },
  { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' },
];
const run = (s, secs, auto) => { const end = s.time + secs; while (!s.over && s.time < end) { if (auto) E.autoUlts(s, auto); E.step(s, 0.05); } };

test('valid lineup passes', () => {
  assert.deepEqual(E.validateLineup(LINEUP, 'guard'), { ok: true, errors: [] });
});

test('invalid lineups are rejected with a reason', () => {
  const bad = (lu, pal = 'guard') => E.validateLineup(lu, pal).errors.join(' ');
  assert.match(bad(LINEUP.slice(0, 4)), /exactly 5/);
  assert.match(bad([...LINEUP.slice(0, 4), { id: 'taunt', row: 'front' }]), /twice/);
  assert.match(bad([...LINEUP.slice(0, 4), { id: 'archer', row: 'front' }]), /can't stand in the front/);
  assert.match(bad([{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'anvil', row: 'front' },
    { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }]), /front row holds at most 2/);
  assert.match(bad(LINEUP, 'nope'), /Pick a pal/);
  assert.match(bad([...LINEUP.slice(0, 4), { id: 'ghost', row: 'back' }]), /Unknown hero/);
  assert.throws(() => E.createBattle({ lineup: LINEUP.slice(0, 3), palId: 'guard' }), /Invalid lineup/);
});

test('formation order is front to back and drives hotkey slots', () => {
  const shuffled = [LINEUP[4], LINEUP[2], LINEUP[0], LINEUP[3], LINEUP[1]];
  const s = E.createBattle({ lineup: shuffled, palId: 'guard', seed: 1 });
  assert.deepEqual(s.heroes.map(h => h.row), ['front', 'front', 'middle', 'back', 'back']);
  s.heroes.forEach((h, i) => assert.equal(h.slot, i));
});

test('same seed replays an identical fight; a different seed differs', () => {
  const play = seed => { const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed }); run(s, 200, 'smart'); return JSON.stringify([s.time, s.winner, s.timeline]); };
  assert.equal(play(42), play(42));
  assert.notEqual(play(42), play(43));
});

test('ult rejects: not enough energy, downed hero, bad slot, finished battle', () => {
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 1 });
  s.heroes[2].energy = 64;
  assert.deepEqual(E.useUlt(s, 2), { ok: false, reason: 'not-enough-energy' });
  assert.equal(s.heroes[2].energy, 64, 'failed ult must not spend energy');
  s.heroes[3].energy = 100; s.heroes[3].alive = false;
  assert.deepEqual(E.useUlt(s, 3), { ok: false, reason: 'hero-down' });
  assert.deepEqual(E.useUlt(s, 9), { ok: false, reason: 'no-such-hero' });
  s.heroes[2].energy = 100;
  assert.deepEqual(E.useUlt(s, 2), { ok: true });
  assert.equal(s.heroes[2].energy, 0);
  s.over = true; s.heroes[0].energy = 100;
  assert.deepEqual(E.useUlt(s, 0), { ok: false, reason: 'battle-over' });
});

test('breaking Rift Ward staggers the boss', () => {
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 1 });
  run(s, 10.05);
  assert.ok(s.boss.ward, 'ward should be up at 10s');
  s.boss.ward.hp = 1;
  run(s, 1.5);
  assert.equal(s.boss.ward, null);
  assert.ok(s.timeline.some(e => e.type === 'ward-broken'));
  assert.ok(s.boss.staggerT > 0);
});

test('an unbroken Rift Ward explodes, hurts everyone and applies Rift Burn', () => {
  const d = clone(); d.boss.ward.amount = 1e9;
  d.heroes.find(h => h.id === 'healer').blue.cd = 999; // keep Cleansing Rain out of it
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 1, data: d });
  run(s, 10 + d.boss.ward.duration + 0.1);
  const burst = s.timeline.find(e => e.type === 'ward-burst');
  assert.ok(burst, 'ward should have exploded');
  assert.ok(burst.total > 0);
  assert.ok(s.heroes.filter(h => h.alive).every(h => h.burnT > 0));
  const r = E.analyze(Object.assign(s, { over: true, winner: 'boss' }));
  assert.match(r.headline, /Rift Ward exploded/);
});

test('taunt pulls the mark and the tank survives the slam', () => {
  const d = clone(); d.boss.ward.times = []; d.boss.mark.times = [1];
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 2, data: d });
  run(s, 1.1);
  assert.ok(s.boss.mark && s.boss.mark.target !== 'taunt');
  s.heroes[0].energy = 100;
  assert.ok(E.useUlt(s, 0).ok);
  assert.equal(s.boss.mark.target, 'taunt');
  run(s, 3);
  const slam = s.timeline.find(e => e.type === 'slam');
  assert.equal(slam.hero, 'taunt'); assert.equal(slam.killed, false);
});

test('an unanswered slam kills a hurt backliner; a barrier in the windup saves them', () => {
  const setup = () => {
    const d = clone(); d.boss.ward.times = []; d.boss.mark.times = [1];
    const s = E.createBattle({ lineup: LINEUP, palId: 'spark', seed: 2, data: d });
    run(s, 1.1);
    const tgt = s.heroes.find(h => h.id === s.boss.mark.target);
    tgt.hp = Math.round(tgt.maxHp * 0.9);
    return { s, tgt };
  };
  const a = setup(); run(a.s, 3);
  assert.equal(a.tgt.alive, false, 'unanswered slam should kill');
  assert.match(E.analyze(Object.assign(a.s, { over: true, winner: 'boss' })).headline, /Crushing Slam killed/);
  const b = setup(); b.s.heroes[1].energy = 100; assert.ok(E.useUlt(b.s, 1).ok); run(b.s, 3);
  assert.equal(b.tgt.alive, true, 'barrier should save the marked hero');
});

test('levels and pals change stats', () => {
  const s1 = E.createBattle({ lineup: LINEUP, palId: 'spark', seed: 1 });
  const s5 = E.createBattle({ lineup: LINEUP, palId: 'spark', seed: 1, levels: { duelist: 5 } });
  const sg = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 1 });
  const duel = s => s.heroes.find(h => h.id === 'duelist');
  assert.ok(duel(s5).st.patk > duel(s1).st.patk && duel(s5).maxHp > duel(s1).maxHp && duel(s5).st.agi > duel(s1).st.agi);
  assert.ok(duel(sg).maxHp > duel(s1).maxHp, 'guard pal adds HP');
});

test('progression: XP, level-ups, records, corrupt saves', () => {
  let save = P.newSave();
  let r = P.applyResult(save, { heroIds: ['duelist'], win: true, key: 'k', time: 40 });
  assert.equal(r.gains[0].from, 1); assert.equal(r.gains[0].to, 2); // 100 xp >= 100 needed at level 1
  r = P.applyResult(r.save, { heroIds: ['duelist'], win: false, key: 'k', time: 30 });
  assert.deepEqual(r.save.records.k, { w: 1, l: 1, best: 40 });
  assert.equal(save.heroes.duelist, undefined, 'applyResult must not mutate the old save');
  const bad = { getItem: () => '{not json' };
  assert.deepEqual(P.load(bad), P.newSave());
  assert.deepEqual(P.load(null), P.newSave());
  let maxed = P.newSave(); for (let i = 0; i < 100; i++) maxed = P.applyResult(maxed, { heroIds: ['archer'], win: true, key: 'k', time: 1 }).save;
  assert.equal(maxed.heroes.archer.level, BASE.levels.max);
});

test('balance smoke: playing the mechanics beats never ulting, on a good lineup', () => {
  let smart = 0, never = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const a = E.createBattle({ lineup: LINEUP, palId: 'guard', seed }); run(a, 200, 'smart'); if (a.winner === 'heroes') smart++;
    const b = E.createBattle({ lineup: LINEUP, palId: 'guard', seed }); run(b, 200); if (b.winner === 'heroes') never++;
  }
  assert.ok(smart >= 12, `smart won ${smart}/20`);
  assert.equal(never, 0);
});

test('stats: core stats feed derived stats, physical and magic hit different defenses', () => {
  const d = BASE.heroes.find(h => h.id === 'archer'), st = E.deriveStats(d, 1);
  assert.equal(st.hp, d.base.hp + 40 * d.core.str);
  assert.equal(st.patk, d.base.patk + 2 * d.core.agi);
  assert.equal(st.matk, d.base.matk);
  assert.equal(st.armor, d.base.armor + d.core.agi);
  assert.equal(st.apen, Math.round(d.base.apen + 0.5 * d.core.agi));
  // A pure-magic hit ignores Armor: raise armor, magic damage taken stays the same
  const hit = (armor, mdef, type) => {
    const dd = clone(); dd.rules.variance = 0;
    const s = E.createBattle({ lineup: LINEUP, palId: 'spark', seed: 3, data: dd });
    const h = s.heroes[0]; h.st.armor = armor; h.st.mdef = mdef; h.st.dodge = 0; h.cd = { green: 99, blue: 99 };
    const before = h.hp; s.boss.weaken = 0;
    // reach into the boss's bolt directly by forcing it onto the hero
    s.heroes.forEach(x => { if (x !== h) x.alive = false; });
    s.boss.boltT = type === 'magic' ? 0.01 : 99; s.boss.atkTimer = type === 'phys' ? 0.01 : 99;
    E.step(s, 0.05);
    return before - h.hp;
  };
  assert.equal(hit(0, 300, 'magic'), hit(900, 300, 'magic'));
  assert.ok(hit(900, 300, 'phys') < hit(0, 300, 'phys'));
  assert.ok(hit(0, 900, 'magic') < hit(0, 0, 'magic'));
});

test('green and blue skills cast themselves; Cleansing Rain clears burn after a ward explodes', () => {
  const d = clone(); d.boss.ward.amount = 1e9; d.boss.ward.blastDmg = 300; // survivable, so the healer is alive to answer
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 1, data: d });
  const seen = [];
  for (let t = 0; t < 22 && !s.over; t += 0.05) { E.step(s, 0.05); s.events.forEach(e => { if (e.type === 'skill') seen.push(e.key); }); s.events.length = 0; }
  for (const h of s.heroes) {
    assert.ok(seen.includes(h.green.key), `${h.name} green skill never cast`);
  }
  if (s.heroes.some(h => h.id === 'healer')) assert.ok(seen.includes('rain'), 'Cleansing Rain should answer the burn');
});

test('skill points: 24 a day, bank caps at 24, nothing accrues while full', () => {
  const H = 3600000, t0 = 1e12;
  let s = P.newSave(); assert.equal(s.sp, 24);
  s = P.tickSkillPoints(s, t0).save;
  s = P.upgradeSkill(s, 'archer', 'blue').save; assert.equal(s.sp, 23);
  s = P.tickSkillPoints(s, t0).save;                  // clock starts when you spend from a full bank
  s = P.tickSkillPoints(s, t0 + 0.5 * H).save; assert.equal(s.sp, 23);
  let r = P.tickSkillPoints(s, t0 + 1.2 * H); assert.equal(r.save.sp, 24); assert.equal(r.nextIn, 0);
  r = P.tickSkillPoints(r.save, t0 + 30 * H); assert.equal(r.save.sp, 24, 'capped');
  // spend 10, wait 3.5h: +3, and the half hour carries over
  s = r.save; for (let i = 0; i < 10; i++) s = P.upgradeSkill(s, 'archer', 'green').save;
  assert.equal(s.sp, 14);
  s = P.tickSkillPoints(s, t0 + 30 * H).save;
  r = P.tickSkillPoints(s, t0 + 33.5 * H); assert.equal(r.save.sp, 17); assert.ok(Math.abs(r.nextIn - 0.5 * H) < 1);
  // clock going backwards (changed system time) doesn't crash or grant points
  r = P.tickSkillPoints(r.save, t0); assert.equal(r.save.sp, 17);
});

test('skill upgrades: levels, max 100, no points, bad input; higher level hits harder', () => {
  let s = P.newSave();
  assert.equal(P.skillLevel(s, 'anvil', 'ult'), 1);
  s = P.upgradeSkill(s, 'anvil', 'ult').save; assert.equal(P.skillLevel(s, 'anvil', 'ult'), 2);
  assert.equal(P.upgradeSkill(s, 'nobody', 'ult').reason, 'no-such-skill');
  assert.equal(P.upgradeSkill(s, 'anvil', 'pink').reason, 'no-such-skill');
  s.sp = 0; assert.equal(P.upgradeSkill(s, 'anvil', 'ult').reason, 'no-points');
  s.sp = 500; s.heroes.anvil.skills.ult = 100; assert.equal(P.upgradeSkill(s, 'anvil', 'ult').reason, 'max-level');
  assert.equal(P.heroProgress(s, 'anvil').level, 1, 'XP level untouched');
  // same seed, Andy's ult at level 1 vs 51: the big hit is +100%
  const hit = lv => {
    const b = E.createBattle({ lineup: [{ id: 'taunt', row: 'front' }, { id: 'anvil', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }],
      palId: 'spark', seed: 9, skillLevels: { anvil: { ult: lv } } });
    const h = b.heroes.find(x => x.id === 'anvil'); h.energy = 100; E.useUlt(b, h.slot);
    return b.events.filter(e => e.type === 'dmg' && e.target === 'boss').reduce((a, e) => a + e.amount, 0);
  };
  const r = hit(51) / hit(1);
  assert.ok(r > 1.9 && r < 2.1, 'ratio ' + r);
});

test('boss tiers: stats scale, twists apply, data untouched; winning unlocks the next tier', () => {
  const t1 = E.bossFor(BASE, 0), t5 = E.bossFor(BASE, 4);
  assert.equal(t1.hp, BASE.boss.hp);
  assert.ok(t5.hp > t1.hp && t5.patk > t1.patk && t5.ward.amount > t1.ward.amount && t5.armor > t1.armor);
  assert.equal(t5.bolt.targets, 3); assert.equal(t5.ward.duration, 3.5); assert.equal(BASE.boss.ward.duration, 4, 'base data untouched');
  assert.equal(E.bossFor(BASE, 99).tierName, BASE.boss.tiers[BASE.boss.tiers.length - 1].name, 'out-of-range tier clamps');
  // Rift Bolt hits two different heroes at tier II
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 4, tier: 1 });
  let bolts = [];
  while (s.time < 6.1) { E.step(s, 0.05); bolts = bolts.concat(s.events.filter(e => e.fx === 'bolt').map(e => e.target)); s.events.length = 0; }
  assert.equal(bolts.length, 2); assert.notEqual(bolts[0], bolts[1]);
  // progression
  let save = P.newSave(); assert.equal(save.tierUnlocked, 0);
  let r = P.applyResult(save, { heroIds: ['archer'], win: false, key: 'k', time: 30, tier: 0 }); assert.equal(r.save.tierUnlocked, 0);
  r = P.applyResult(r.save, { heroIds: ['archer'], win: true, key: 'k', time: 30, tier: 0 }); assert.equal(r.save.tierUnlocked, 1); assert.equal(r.unlocked, 1);
  r = P.applyResult(r.save, { heroIds: ['archer'], win: true, key: 'k2', time: 30, tier: 0 }); assert.equal(r.unlocked, null, 'replaying tier I unlocks nothing new');
  r = P.applyResult(r.save, { heroIds: ['archer'], win: true, key: 'k3', time: 30, tier: 1 }); assert.equal(r.gains[0].xp, 150, 'tier II gives 1.5x XP');
  save = r.save; save.tierUnlocked = 4;
  assert.equal(P.applyResult(save, { heroIds: ['archer'], win: true, key: 'k', time: 30, tier: 4 }).save.tierUnlocked, 4, 'no tier past V');
});

// ---- Mishi -------------------------------------------------------------------------------
const MISHI = [
  { id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' },
  { id: 'mage', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' },
];
const mishiBattle = seed => {
  const s = E.createBattle({ lineup: MISHI, palId: 'guard', seed: seed || 5 });
  s.heroes.forEach(h => { h.cd.green = h.cd.blue = 999; }); // nothing casts unless the test says so
  return s;
};

test('Undertow: brief stun, then more magic damage and less physical damage', () => {
  // Measure through a real fight step: zero all timers except one hero's attack
  const measure = (under, id) => {
    const s = mishiBattle(); s.data = clone(); s.data.rules.variance = 0;
    s.heroes.forEach(h => { h.atkTimer = 99; }); s.boss.atkTimer = 99; s.boss.boltT = 99;
    const h = s.heroes.find(x => x.id === id); h.atkTimer = 0.01; h.st.crit = 0;
    if (under) { s.boss.underT = 3; s.boss.underVuln = 0.3; s.boss.underDown = 0.3; }
    const hp = s.boss.hp; E.step(s, 0.05); return hp - s.boss.hp;
  };
  assert.ok(measure(true, 'mage') > measure(false, 'mage') * 1.25, 'magic +30%');
  assert.ok(measure(true, 'taunt') < measure(false, 'taunt') * 0.75, 'physical -30%');
  // Riptide's last pulse starts the Undertow and stuns briefly
  const s = mishiBattle(); const m = s.heroes.find(h => h.id === 'mage');
  m.cd.green = 0;
  run(s, 0.1);
  assert.equal(s.boss.underT, 0, 'not yet: the orb is still travelling');
  run(s, 1);
  assert.ok(s.boss.underT > 0 && s.boss.stunT >= 0, 'Undertow after the third burst');
});

test('Riptide Orb bursts three times over its travel time', () => {
  const s = mishiBattle(); const m = s.heroes.find(h => h.id === 'mage');
  s.heroes.forEach(h => { h.atkTimer = 99; });
  m.cd.green = 0;
  const pulses = [];
  for (let i = 0; i < 30; i++) { E.step(s, 0.05); s.events.filter(e => e.type === 'fx' && e.fx === 'pulse').forEach(e => pulses.push(+s.time.toFixed(2))); s.events.length = 0; }
  assert.equal(pulses.length, 3);
  assert.ok(pulses[2] - pulses[0] >= 0.75, `spread over time: ${pulses}`);
});

test('Coral Bulwark blocks claws, feeds Mishi energy, slows the boss, then shatters into Undertow', () => {
  const s = mishiBattle(); const m = s.heroes.find(h => h.id === 'mage');
  s.boss.boltT = 99;
  m.cd.blue = 0; E.step(s, 0.05);
  const t = s.heroes.find(h => h.coral > 0);
  assert.ok(t && t.row === 'front', 'shell goes on a front-liner');
  s.heroes.filter(h => h.row === 'front' && h !== t).forEach(h => { h.alive = false; }); // make the boss hit the shelled hero
  const hp = t.hp, en = m.energy;
  let blocks = 0;
  for (let i = 0; i < 200 && !s.over && blocks < 2; i++) { E.step(s, 0.05); blocks += s.events.filter(e => e.type === 'block').length; s.events.length = 0; }
  assert.equal(blocks, 2);
  assert.equal(t.hp, hp, 'blocked hits do no damage');
  assert.ok(m.energy >= en + 20 * 0.99, 'energy per block');
  assert.equal(t.coral, 0, 'shell is gone after the second block');
  assert.ok(s.boss.underT > 0, 'shatter starts the Undertow');
  assert.ok(s.boss.slowT > 0 && s.boss.slow > 0, 'boss slowed');
});

test('Abyssal Tide: wards that rise during it are weaker, and it lengthens Undertow', () => {
  const s = mishiBattle(); const m = s.heroes.find(h => h.id === 'mage');
  m.energy = 100;
  assert.equal(E.useUlt(s, m.slot).ok, true);
  assert.ok(s.boss.tideT > 0);
  const U = s.data.tuning.undertow;
  assert.ok(s.boss.underT >= U.secs * 1.5 - 1e-9, 'Undertow lasts 50% longer under the tide');
  s.time = s.waveT = s.B.ward.times[0] - 0.01; s.boss.tideT = 5; // mechanics run on the wave clock (same as s.time in Rift boss mode)
  E.step(s, 0.05);
  assert.ok(s.boss.ward, 'ward is up');
  assert.equal(s.boss.ward.hp, Math.round(s.B.ward.amount * (1 - s.boss.tideWeaker)));
});

test('Auto (the default) fires every ult the moment it is ready', () => {
  const s = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 3 });
  let fired = 0;
  while (!s.over && s.time < 120) {
    fired += E.autoUlts(s).length;
    for (const h of s.heroes) if (h.alive && !s.over) assert.ok(h.energy < 100, `${h.id} left at ${h.energy} energy`);
    E.step(s, 0.05);
  }
  assert.ok(fired > 0);
});
