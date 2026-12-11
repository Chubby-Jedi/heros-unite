// Outworld + Skins: matchups, lineups, rowless targeting, the three telegraphs, ranks, attempts, rewards and skins.
// The live roster can't field five Strength or five Agility heroes yet, so those bosses are tested with FIXTURE heroes:
// copies of live kits under test-only ids, in a cloned data object. Nothing here touches the real roster.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../src/engine.js');
const OW = require('../src/outworld.js');
const P = require('../src/progression.js');
const { starterSave } = require('./saves.js');
const SF = require('../src/soulforge.js');
const AR = require('../src/arena.js');
const D = require('../src/data.js');
const RULES = require('../src/owrules.js');

const clone = x => JSON.parse(JSON.stringify(x));
const FX = clone(D);
const fixture = (src, id, main) => { const h = clone(D.heroes.find(x => x.id === src)); h.id = id; h.name = 'Fixture ' + id; h.main = main; FX.heroes.push(h); return id; };
const STR5 = ['taunt', 'warden', 'anvil', 'dockjaw', fixture('duelist', 'zz-str', 'str')];
const AGI5 = ['duelist', 'archer', fixture('taunt', 'zz-agi1', 'agi'), fixture('healer', 'zz-agi2', 'agi'), fixture('mage', 'zz-agi3', 'agi')];
const INT5 = ['hexer', 'healer', 'drummer', 'mage', 'wickett'];
const POOL = { 'glass-archivist': STR5, anchorback: AGI5, stormkite: INT5 };

function battle(boss, opts) {
  opts = opts || {};
  const ids = opts.ids || POOL[boss], b = OW.bossDef(boss);
  return E.createBattle({ data: FX, lineup: ids.map(id => ({ id })), seed: opts.seed != null ? opts.seed : 7, levels: opts.levels,
    outworld: { boss: OW.bossAt(boss, opts.rank || 1), requires: b.requiresMain, secs: 90 } });
}
const run = (s, each) => { while (!s.over) { if (each) each(s); E.step(s, 0.05); } return s; };
const until = (s, cond, max) => { let n = 0; while (!s.over && !cond(s) && n++ < (max || 4000)) E.step(s, 0.05); return s; };
const ownAll = (save, data) => { const s = clone(save); s.souls.owned = (data || D).heroes.map(h => h.id); s.souls.owned.forEach(id => { s.souls.stars[id] = s.souls.stars[id] || 1; }); return s; };
const fresh = () => OW.normalize(P.newSave());

test('manifest: three bosses, real files, the attribute cycle', () => {
  assert.equal(RULES.bosses.length, 3);
  const req = Object.fromEntries(RULES.bosses.map(b => [b.bossMain, b.requiresMain]));
  assert.deepEqual(req, { int: 'str', str: 'agi', agi: 'int' });
  assert.equal(OW.bossDef('glass-archivist').requiresMain, 'str');
  assert.equal(OW.bossDef('anchorback').requiresMain, 'agi');
  assert.equal(OW.bossDef('stormkite').requiresMain, 'int');
  for (const b of RULES.bosses) for (const k of ['bossAsset', 'arenaAsset', 'cardAsset']) assert.ok(fs.existsSync(path.join(__dirname, '..', b[k])), b[k]);
  assert.ok(fs.existsSync(path.join(__dirname, '..', RULES.rewards.icon)));
  assert.deepEqual(RULES.skins.upgradeCost, [6, 10, 14, 20, 28, 38, 50, 65, 82, 100]);
});

test('live roster: attribute comes from data main only (4 STR, 2 AGI, 6 INT)', () => {
  const ids = b => OW.matching(b, D).map(h => h.id);
  assert.deepEqual(ids('glass-archivist'), ['taunt', 'warden', 'anvil', 'dockjaw']);
  assert.deepEqual(ids('anchorback'), ['duelist', 'archer']);
  assert.deepEqual(ids('stormkite'), ['hexer', 'healer', 'drummer', 'mage', 'wickett', 'alice']);
  const jay = D.heroes.find(h => h.id === 'warden'), zora = D.heroes.find(h => h.id === 'duelist');
  assert.equal(jay.dmg, 'magic'); assert.equal(jay.main, 'str'); // magic damage, still Strength
  assert.equal(zora.role, 'Bruiser'); assert.equal(zora.main, 'agi');
});

test('lineup rules: exactly five, different, matching main; rows and Pals play no part', () => {
  const V = (l, r) => E.validateOutworld(l, FX, r);
  assert.ok(V(INT5, 'int').ok);
  assert.ok(V(INT5.map(id => ({ id, row: 'front' })), 'int').ok, 'a stray row field is ignored, not a rule');
  assert.ok(!V(INT5.slice(0, 4), 'int').ok, 'four');
  assert.ok(!V(INT5.concat(['alice']), 'int').ok, 'six');
  assert.ok(!V(['hexer', 'hexer', 'healer', 'drummer', 'mage'], 'int').ok, 'duplicate');
  assert.ok(!V(['taunt', 'healer', 'drummer', 'mage', 'wickett'], 'int').ok, 'wrong stat');
  assert.match(V(['warden', 'healer', 'drummer', 'mage', 'wickett'], 'int').errors.join(), /Paladin Jay isn't a Intelligence hero/);
  assert.ok(!V(['nope', 'healer', 'drummer', 'mage', 'wickett'], 'int').ok, 'unknown');
  assert.ok(V(AGI5, 'agi').ok); assert.ok(V(STR5, 'str').ok);
  // the engine refuses a wrong-stat lineup even when called directly
  assert.throws(() => E.createBattle({ data: FX, lineup: ['taunt', 'healer', 'drummer', 'mage', 'wickett'].map(id => ({ id })), outworld: { boss: OW.bossAt('stormkite', 1), requires: 'int' } }), /Invalid lineup/);
  const s = battle('stormkite');
  assert.equal(s.pal.id, 'none'); assert.equal(s.bondId, null);
  assert.ok(s.heroes.every(h => h.row === null));
});

test('ownership: locked heroes are refused; missing counts for each short group', () => {
  const s0 = OW.normalize(starterSave()); // a previous-build save: the 5 starters
  const st = OW.status(s0, 'stormkite', D);
  assert.equal(st.owned, 2); assert.equal(st.missing, 3); assert.equal(st.playable, false); // Kissamee and Goober only
  assert.ok(!OW.checkTeam(s0, 'stormkite', INT5, D).ok);
  assert.match(OW.checkTeam(s0, 'stormkite', INT5, D).errors.join(), /locked/);
  const all = ownAll(s0);
  assert.equal(OW.status(all, 'stormkite', D).playable, true);
  const a = OW.status(all, 'glass-archivist', D), b = OW.status(all, 'anchorback', D);
  assert.equal(a.rosterShort, 1); assert.equal(a.playable, false);
  assert.equal(b.rosterShort, 3); assert.equal(b.playable, false);
  assert.equal(OW.startAttempt(all, 'anchorback', ['duelist', 'archer', 'taunt', 'healer', 'mage'], { data: D }).ok, false);
});

test('stable targeting: the picked order changes nothing in the fight', () => {
  const ids = INT5, rev = ids.slice().reverse(), mix = [ids[2], ids[4], ids[0], ids[3], ids[1]];
  const out = l => { const s = run(battle('stormkite', { ids: l, seed: 11 }), x => E.autoUlts(x, 'smart'));
    return JSON.stringify({ t: s.time, w: s.winner, hp: s.heroes.map(h => [h.id, h.hp]), tl: s.timeline.map(e => e.text) }); };
  assert.equal(out(ids), out(rev)); assert.equal(out(ids), out(mix));
  const s = battle('stormkite', { ids: mix });
  assert.deepEqual(s.heroes.map(h => h.id), ids.slice().sort());
  assert.deepEqual(s.heroes.map(h => h.pick), s.heroes.map(h => mix.indexOf(h.id)));
});

test('taunt catches basics, never cancels a party hit or moves dive marks', () => {
  const s = battle('anchorback'), t = s.heroes.find(h => h.id === 'zz-agi1');
  t.tauntT = 60; s.ow.next = 999;
  const hits = new Set(); until(s, x => x.time > 20); for (const e of s.events) if (e.type === 'attack' && e.source === 'boss') hits.add(e.target);
  assert.deepEqual([...hits], ['zz-agi1']);
  const s2 = battle('anchorback'); s2.heroes.find(h => h.id === 'zz-agi1').tauntT = 60;
  until(s2, x => x.ow.counts.landed > 0);
  const struck = new Set(s2.events.filter(e => e.type === 'dmg' && e.kind === 'anchor').map(e => e.target));
  assert.equal(struck.size, 5, 'every hero takes the slam');
  const s3 = battle('stormkite'); until(s3, x => !!x.ow.tell);
  const marks = s3.ow.tell.targets.slice(); s3.heroes.find(h => h.id === 'mage').tauntT = 30;
  E.step(s3, 0.05); assert.deepEqual(s3.ow.tell.targets, marks);
});

test('rowless fallbacks: Beacon Ward, Coral Bulwark, Hatch Guard', () => {
  // Beacon Ward: lowest HP % overall (Wickett's blue)
  let s = battle('stormkite', { ids: ['hexer', 'healer', 'drummer', 'mage', 'wickett'] });
  s.heroes.forEach(h => { h.hp = h.maxHp; }); s.heroes.find(h => h.id === 'drummer').hp = 10;
  const w = s.heroes.find(h => h.id === 'wickett');
  const SK = D.heroes.find(h => h.id === 'wickett').blue;
  assert.equal(SK.key, 'beaconward');
  w.cd.blue = 0; s.ow.next = 999; let got;
  for (let i = 0; i < 3 && !got; i++) { E.step(s, 0.05); got = s.events.find(e => e.type === 'skill' && e.key === 'beaconward'); }
  assert.equal(got.target, 'drummer');
  // Coral Bulwark: taunter, else the last direct victim, else lowest HP %
  const coral = (setup) => { const x = battle('stormkite', { ids: ['hexer', 'healer', 'drummer', 'mage', 'wickett'] }); x.ow.next = 999; x.heroes.forEach(h => { h.hp = h.maxHp; }); setup(x);
    const m = x.heroes.find(h => h.id === 'mage'); m.cd.blue = 0; let ev; for (let i = 0; i < 3 && !ev; i++) { E.step(x, 0.05); ev = x.events.find(e => e.type === 'skill' && e.key === 'coral'); } return ev.target; };
  assert.equal(coral(x => { x.heroes.find(h => h.id === 'healer').tauntT = 10; }), 'healer');
  assert.equal(coral(x => { x.ow.lastHit = 'wickett'; }), 'wickett');
  assert.equal(coral(x => { x.heroes.find(h => h.id === 'hexer').hp = 50; }), 'hexer');
  // Hatch Guard: covers any other living hero, for one single-target hit
  s = battle('glass-archivist'); s.ow.next = 999;
  const dj = s.heroes.find(h => h.id === 'dockjaw'), far = s.heroes.find(h => h.id === 'zz-str');
  dj.hatchT = 5; dj.energy = 0; far.tauntT = 5; // the basic goes to far; Hatch Guard moves it onto Dockjaw
  s.enemies[0].atkTimer = 0; s.heroes.filter(h => h !== far && h !== dj).forEach(h => { h.alive = false; });
  E.step(s, 0.05);
  assert.ok(s.events.some(e => e.type === 'fx' && e.fx === 'hatch' && e.target === 'zz-str' && e.source === 'dockjaw'));
});

test('ranks: HP and attack rise every rank, the curve softens after 25, nothing overflows', () => {
  for (const id of OW.bossIds()) {
    let prev = null;
    for (let r = 1; r <= 60; r++) { const b = OW.bossAt(id, r); if (prev) { assert.ok(b.hp >= prev.hp + 1 && b.patk >= prev.patk + 1, `${id} r${r}`); assert.equal(b.armor, prev.armor); assert.equal(b.aspd, prev.aspd); } prev = b; }
  }
  const b1 = OW.bossDef('stormkite');
  assert.equal(OW.bossAt('stormkite', 2).hp, Math.round(b1.hp * 1.08));
  assert.equal(OW.bossAt('stormkite', 25).hp, Math.round(b1.hp * (1 + 0.08 * 24)));
  assert.equal(OW.bossAt('stormkite', 26).hp, Math.round(b1.hp * (1 + 0.08 * 24.25))); // a quarter of the step after 25
  assert.equal(OW.rankX(25), 24); assert.equal(OW.rankX(29), 25);
  const top = OW.bossAt('stormkite', 1e12);
  assert.equal(top.rank, OW.RANK_MAX); assert.ok(Number.isFinite(top.hp) && Number.isSafeInteger(top.hp));
  assert.equal(OW.bossAt('stormkite', -3).rank, 1); assert.equal(OW.bossAt('stormkite', 'x').rank, 1);
  // a tiny base still climbs by at least 1 a rank (the prior + 1 rule)
  assert.deepEqual([1, 2, 3, 30, 31].map(r => OW.scaled(3, 0.01, r)), [3, 4, 5, 32, 33]);
  // rewards cap at 50, difficulty doesn't
  assert.deepEqual([1, 2, 10, 20, 21, 100].map(r => OW.reward(r)), [12, 14, 30, 50, 50, 50]);
  assert.ok(OW.bossAt('stormkite', 100).hp > OW.bossAt('stormkite', 20).hp);
});

test('attempts: two wins in a row, one ledger line each, no double credit; loss/timeout/abandon pay nothing', () => {
  let s = ownAll(fresh());
  const before = JSON.stringify(OW.status(s, 'stormkite', D)); OW.status(s, 'stormkite', D); OW.bossAt('stormkite', 1);
  assert.equal(JSON.stringify(OW.status(s, 'stormkite', D)), before, 'previews change nothing');
  const start = () => { const r = OW.startAttempt(s, 'stormkite', INT5, { data: D, seed: 5 }); assert.ok(r.ok); s = r.save; return r.attempt; };
  const win = a => ({ win: true, endReason: 'boss-dead', boss: 'stormkite', rank: a.rank });
  let a = start(); assert.equal(a.rank, 1); assert.equal(s.outworld.veilstones, 0);
  let r = OW.settle(s, a.id, win(a)); assert.equal(r.paid, 12); s = r.save;
  assert.equal(OW.settle(s, a.id, win(a)).ok, false, 'a repeat callback pays nothing');
  assert.equal(OW.bestOf(s, 'stormkite'), 1); assert.equal(OW.status(s, 'stormkite', D).rank, 2);
  a = start(); assert.equal(a.rank, 2);
  r = OW.settle(s, a.id, win(a)); assert.equal(r.paid, 14); s = r.save;
  assert.equal(s.outworld.veilstones, 26); assert.equal(s.outworld.ledger.length, 2);
  assert.deepEqual(s.outworld.ledger.map(x => [x.boss, x.rank, x.veilstones]), [['stormkite', 1, 12], ['stormkite', 2, 14]]);
  assert.equal(OW.bestOf(s, 'glass-archivist'), 0); assert.equal(OW.bestOf(s, 'anchorback'), 0);
  for (const res of [{ win: false, endReason: 'wipe' }, { win: false, endReason: 'timeout' }, { win: true, endReason: 'timeout' }]) {
    a = start(); r = OW.settle(s, a.id, Object.assign({ boss: 'stormkite', rank: a.rank }, res)); s = r.save;
    assert.equal(r.paid, 0); assert.equal(s.outworld.veilstones, 26); assert.equal(OW.bestOf(s, 'stormkite'), 2);
  }
  a = start(); s = OW.abandon(s, a.id).save; assert.equal(s.outworld.attempt, null);
  assert.equal(OW.settle(s, a.id, win(a)).ok, false, 'an abandoned attempt never pays');
  // stale: another tab already won this rank; the older attempt pays nothing
  const t1 = start(), t2save = OW.settle(s, t1.id, win(t1)).save;
  const t2 = OW.startAttempt(t2save, 'stormkite', INT5, { data: D }).attempt;
  const old = Object.assign({}, t2save, { outworld: Object.assign({}, t2save.outworld, { attempt: Object.assign({}, t2, { rank: t1.rank }) }) });
  r = OW.settle(old, t2.id, win({ rank: t1.rank })); assert.equal(r.paid, 0); assert.equal(r.reason, 'stale');
});

test('real fights settle through the engine result: one win and one loss per boss (fixtures for short pools)', () => {
  for (const boss of OW.bossIds()) {
    const won = run(battle(boss, { seed: 3, levels: Object.fromEntries(POOL[boss].map(id => [id, 10])) }), x => { E.autoUlts(x, 'smart'); const st = E.owStatus(x); if (st.tell && st.tell.left <= 0.5) E.brace(x); });
    const lost = run(battle(boss, { seed: 3, rank: 400 }), x => E.autoUlts(x, 'smart'));
    const rw = E.analyze(won), rl = E.analyze(lost);
    assert.equal(rw.win, true, boss + ' win'); assert.equal(rw.ow.endReason, 'boss-dead');
    assert.equal(rl.win, false, boss + ' loss'); assert.ok(['timeout', 'wipe'].includes(rl.ow.endReason));
    assert.ok(won.enemies[0].hp === 0 && lost.enemies[0].hp > 0);
    assert.equal(rw.ow.boss, boss); assert.equal(rw.ow.rank, 1); assert.equal(rl.ow.rank, 400);
  }
});

test('Glass Archivist: Fracture Guard breaks to either damage type; if it holds, Verdict hits everyone once', () => {
  const tell = rank => { const s = battle('glass-archivist', { rank }); s.ow.next = 0; E.step(s, 0.05); return s; };
  for (const type of ['phys', 'magic']) {
    const s = tell(1), b = s.enemies[0], hp = b.fracture.hp;
    assert.equal(hp, Math.round(b.maxHp * 0.075));
    assert.ok(hp > 0);
    // one basic of this damage type, big enough to break it
    const src = s.heroes.find(x => x.dmg === type);
    src.st.patk = src.st.matk = 100000; src.atkTimer = 0; E.step(s, 0.05);
    assert.equal(b.fracture, null, type + ' breaks it'); assert.equal(s.ow.tell, null);
    assert.ok(b.staggerT > 1.3); assert.equal(s.ow.counts.countered, 1);
    until(s, x => x.time > 6); assert.equal(s.events.filter(e => e.fx === 'verdict').length, 0, 'Verdict cancelled');
  }
  // guard scales with the boss's HP at its rank
  assert.ok(tell(20).enemies[0].fracture.hp > tell(1).enemies[0].fracture.hp);
  // it holds: heroes can't scratch it
  const s = tell(1); s.heroes.forEach(h => { h.st.patk = h.st.matk = 0; h.cd.green = h.cd.blue = 999; });
  const atks = s.events.length;
  until(s, x => !x.ow.tell);
  const v = s.events.filter(e => e.type === 'dmg' && e.kind === 'verdict');
  assert.equal(s.events.filter(e => e.fx === 'verdict').length, 1);
  assert.equal(new Set(v.map(e => e.target)).size, 5); assert.equal(v.length, 5, 'one hit per hero');
  assert.equal(s.enemies[0].fracture, null);
  assert.equal(s.events.slice(atks).filter(e => e.type === 'attack' && e.source === 'boss').length, 0, 'no basics during the windup');
});

test('Anchorback: brace in the last 0.9s halves the slam; early, missed, double and cooldown presses do not', () => {
  const slam = press => { const s = battle('anchorback', { seed: 9 }); s.ow.next = 0; s.heroes.forEach(h => { h.st.dodge = 0; });
    let r = null; until(s, x => { if (x.ow.tell && r == null && x.ow.tell.left <= press) r = E.brace(x); return !x.ow.tell && x.ow.counts.tells > 0; });
    const dmg = s.events.filter(e => e.type === 'dmg' && e.kind === 'anchor').reduce((a, e) => a + e.amount + (e.absorbed || 0), 0);
    return { s, r, dmg }; };
  const none = slam(-1), late = slam(0.5), edge = slam(0.9), early = slam(2.0);
  assert.equal(none.r, null); assert.equal(late.r.ok, true); assert.equal(early.r.ok, true);
  assert.equal(late.s.ow.counts.countered, 1); assert.equal(edge.s.ow.counts.countered, 1);
  assert.equal(early.s.ow.counts.countered, 0, 'pressed 2s early: the 0.9s guard ran out');
  assert.ok(Math.abs(late.dmg / none.dmg - 0.5) < 0.08, `braced ${late.dmg} vs ${none.dmg}`);
  assert.ok(Math.abs(early.dmg / none.dmg - 1) < 0.08);
  // outside a windup: refused, nothing spent
  const s = battle('anchorback'); assert.equal(E.brace(s).reason, 'no-windup'); assert.equal(s.ow.braceCd, 0);
  // double press and cooldown
  s.ow.next = 0; E.step(s, 0.05); assert.ok(E.brace(s).ok); assert.equal(E.brace(s).reason, 'already');
  until(s, x => !x.ow.tell); assert.ok(s.ow.braceCd > 0);
  s.ow.next = s.waveT; E.step(s, 0.05); assert.ok(s.ow.tell); assert.equal(E.brace(s).reason, 'cooldown');
  assert.equal(battle('anchorback').ow.braceCd, 0, 'a new attempt starts with Brace ready');
  assert.equal(E.brace(battle('stormkite')).reason, 'no-brace');
});

test('Stormkite: only a landed damaging ult cancels the dive; targets are fixed when announced', () => {
  const dive = (seed, ids) => { const s = battle('stormkite', { seed, ids }); s.ow.next = 0; s.heroes.forEach(h => { h.energy = 0; h.cd.green = h.cd.blue = 999; h.atkTimer = 99; }); E.step(s, 0.05); return s; };
  let s = dive(1);
  assert.equal(s.ow.tell.targets.length, 2); assert.notEqual(s.ow.tell.targets[0], s.ow.tell.targets[1]);
  // a heal ult doesn't cancel
  const kiss = s.heroes.find(h => h.id === 'healer'); kiss.energy = 100; assert.ok(E.useUlt(s, kiss.slot).ok); assert.ok(s.ow.tell, 'Mend leaves the dive');
  // a basic doesn't
  const g = s.heroes.find(h => h.id === 'hexer'); g.atkTimer = 0; E.step(s, 0.05); assert.ok(s.ow.tell, 'a basic leaves the dive');
  // a damaging ult does, once
  g.energy = 100; assert.ok(E.useUlt(s, g.slot).ok);
  assert.equal(s.ow.tell, null); assert.ok(s.enemies[0].staggerT > 1.4); assert.equal(s.ow.counts.countered, 1);
  assert.ok(s.events.some(e => e.fx === 'dive-cancel' && e.by === 'hexer'));
  // no counter: the dive lands on the announced two, and a fallen target is not replaced
  s = dive(2); const [t1, t2] = s.ow.tell.targets; const h1 = s.heroes.find(h => h.id === t1);
  h1.alive = false; h1.hp = 0;
  until(s, x => !x.ow.tell);
  const hit = s.events.filter(e => e.type === 'dmg' && e.kind === 'dive').map(e => e.target);
  assert.deepEqual(hit, [t2]);
  // one hero left: one target
  s = battle('stormkite'); s.heroes.slice(1).forEach(h => { h.alive = false; }); s.ow.next = 0; E.step(s, 0.05);
  assert.equal(s.ow.tell.targets.length, 1);
  // Alice: no valid target against a lone boss, energy kept
  s = battle('stormkite', { ids: ['hexer', 'healer', 'drummer', 'mage', 'alice'] });
  const al = s.heroes.find(h => h.id === 'alice'); al.energy = 100;
  assert.equal(E.useUlt(s, al.slot).reason, 'no-target'); assert.equal(al.energy, 100);
  // targets come from seeded randomness over stable ids: same seed, same marks, whatever the pick order
  const m1 = dive(4).ow.tell.targets, m2 = dive(4, INT5.slice().reverse()).ow.tell.targets;
  assert.deepEqual(m1, m2);
});

test('fresh state each attempt: full HP, zero energy, no guard, no tell', () => {
  const s = battle('glass-archivist');
  assert.ok(s.heroes.every(h => h.hp === h.maxHp && h.energy === 0 && h.shield === 0));
  assert.equal(s.ow.tell, null); assert.ok(!s.enemies[0].fracture);
  assert.equal(s.waveSecs, 90);
});

test('skins: level 0 for everyone, costs, Veilstone checks, owner checks, max level', () => {
  let s = ownAll(fresh());
  for (const h of D.heroes) { const i = OW.skinInfo(s, h.id, 'default', D); assert.equal(i.level, 0); assert.equal(i.cost, 6); assert.equal(OW.skinBonus(s, h.id, D), null); }
  assert.equal(OW.skinInfo(s, 'mage', 'default', D).stat, 'matk');
  assert.equal(OW.skinInfo(s, 'dockjaw', 'default', D).stat, 'armor');
  assert.equal(OW.buySkin(s, 'mage', 'default', 0, D).reason, 'no-veilstones');
  s.outworld.veilstones = 1000;
  let spent = 0;
  for (let lv = 0; lv < 10; lv++) { const r = OW.buySkin(s, 'mage', 'default', lv, D); assert.ok(r.ok, 'lv ' + lv); assert.equal(r.cost, RULES.skins.upgradeCost[lv]); spent += r.cost; s = r.save; }
  assert.equal(spent, 413); assert.equal(s.outworld.veilstones, 1000 - 413);
  assert.equal(OW.buySkin(s, 'mage', 'default', 10, D).reason, 'max-level');
  assert.deepEqual(OW.skinBonus(s, 'mage', D), { stat: 'matk', pct: 0.05, skinId: 'default', level: 10 });
  assert.equal(OW.buySkin(s, 'healer', 'default', 3, D).reason, 'stale');
  assert.equal(OW.buySkin(s, 'healer', 'gold-plated', 0, D).reason, 'unknown-skin');
  assert.equal(OW.buySkin(s, 'nobody', 'default', 0, D).reason, 'no-such-hero');
  const s0 = fresh(); s0.outworld.veilstones = 50;
  assert.equal(OW.buySkin(s0, 'mage', 'default', 0, D).reason, 'not-owned');
  s0.skins = { mage: { levels: { default: 7 } } };
  assert.equal(OW.skinBonus(s0, 'mage', D), null, 'an unowned hero gets nothing');
  const badCost = clone(RULES); badCost.skins.upgradeCost[0] = -1;
  assert.equal(OW.skinInfo(ownAll(fresh()), 'mage', 'default', D, badCost).why, 'bad-cost');
});

test('skins: preview equals battle; Story/Rift/Outworld only; no stacking; old and malformed saves', () => {
  let s = ownAll(fresh()); s.outworld.veilstones = 100;
  for (let lv = 0; lv < 4; lv++) s = OW.buySkin(s, 'taunt', 'default', lv, D).save;
  const d = D.heroes.find(h => h.id === 'taunt');
  const preview = E.skinStats(E.deriveStats(d, 1, D), OW.skinBonus(s, 'taunt', D));
  const b = E.createBattle({ lineup: [{ id: 'taunt', row: 'front' }, { id: 'anvil', row: 'front' }, { id: 'archer', row: 'middle' }, { id: 'healer', row: 'back' }, { id: 'drummer', row: 'back' }], palId: 'jakob', seed: 1, skins: OW.skinsForBattle(s, D) });
  assert.equal(b.heroes.find(h => h.id === 'taunt').st.hp, preview.hp);
  assert.equal(preview.hp, Math.round(E.deriveStats(d, 1, D).hp * 1.02));
  // no skins = exactly the old fight
  const L = [{ id: 'taunt', row: 'front' }, { id: 'anvil', row: 'front' }, { id: 'archer', row: 'middle' }, { id: 'healer', row: 'back' }, { id: 'drummer', row: 'back' }];
  const fp = o => { const x = E.createBattle(Object.assign({ lineup: L, palId: 'guard', seed: 3 }, o)); run(x); return JSON.stringify([x.time, x.winner, x.heroes.map(h => h.hp)]); };
  assert.equal(fp({}), fp({ skins: {} })); assert.equal(fp({}), fp({ skins: OW.skinsForBattle(ownAll(fresh()), D) }));
  // Arena builds its sides without skins
  const team = AR.playerTeam ? AR.playerTeam(s, { lineup: L, palId: 'guard' }, D) : null;
  if (team) assert.equal(team.skins, undefined);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../src/arena.js'), 'utf8'), /skin/i);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../src/armies.js'), 'utf8'), /skin/i);
  // only the equipped skin counts: a future alternate's levels do nothing while the default is equipped
  const R2 = clone(RULES); R2.skins.catalog = { taunt: [{ skinId: 'iron-oath-plate', name: 'Test Plate' }] };
  const s2 = clone(s); s2.skins.taunt.levels['iron-oath-plate'] = 9;
  assert.deepEqual(OW.skinBonus(s2, 'taunt', D, R2), OW.skinBonus(s, 'taunt', D));
  assert.equal(OW.skinInfo(s2, 'taunt', 'iron-oath-plate', D, R2).why, 'skin-locked', 'no buying a skin nobody unlocked');
  // old / malformed saves
  for (const junk of [undefined, null, 7, 'x', [], { taunt: 'x' }, { taunt: { levels: { default: 'lots' } } }, { taunt: { levels: { default: -4 } } }, { taunt: { levels: { default: 1e9 } }, equipped: 9 }]) {
    const x = ownAll(fresh()); x.skins = junk; const n = OW.normalize(x);
    assert.doesNotThrow(() => OW.skinsForBattle(n, D));
    const bo = OW.skinBonus(n, 'taunt', D); assert.ok(bo === null || bo.level === 10);
  }
  for (const junk of [undefined, null, 'x', [], { veilstones: -5, bosses: 'no', ledger: 3, attempt: 'z' }, { veilstones: 1.7, bosses: { stormkite: { best: 'x' } }, future: { a: 1 } }]) {
    const n = OW.normalize(Object.assign(P.newSave(), { outworld: junk }));
    assert.ok(Number.isInteger(n.outworld.veilstones) && n.outworld.veilstones >= 0);
    for (const id of OW.bossIds()) assert.ok(Number.isInteger(n.outworld.bosses[id].best));
    assert.equal(n.outworld.attempt, null);
  }
  assert.deepEqual(OW.normalize(Object.assign(P.newSave(), { outworld: { future: { a: 1 } } })).outworld.future, { a: 1 }, 'unknown data kept');
});
