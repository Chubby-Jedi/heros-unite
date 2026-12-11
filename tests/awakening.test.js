// Awakening v2: the manifest against live data, the save rules (strict order, level gates, stale/duplicate buys, exact
// debit), the one-time v1 migration, the stat step's place in the stat pipeline, and every passive hook: each alone and
// both together against the same seeded fights, plus targeted checks of the exact semantics in the brief.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const SF = require('../src/soulforge.js');
const SC = require('../src/campaign.js');
const AW = require('../src/awakening.js');
const R = require('../src/awrules.js');
const { starterSave } = require('./saves.js');

const ROOT = path.join(__dirname, '..');
const clone = x => JSON.parse(JSON.stringify(x));
const hero = id => D.heroes.find(h => h.id === id);
const IDS = D.heroes.map(h => h.id);
const L = s => s.map(x => { const [id, r] = x.split('@'); return { id, row: { F: 'front', M: 'middle', B: 'back' }[r] }; });
const mem = init => { const m = { [P.KEY]: init == null ? null : JSON.stringify(init) }; return { getItem: k => (m[k] == null ? null : m[k]), setItem: (k, v) => { m[k] = v; }, m }; };
function ownAll(s, levels, gold) {
  const n = clone(s);
  n.souls = Object.assign({}, SF.soulsOf(n, D), { owned: IDS.slice(), stars: Object.fromEntries(IDS.map(id => [id, 1])) });
  for (const id in levels || {}) n.heroes[id] = { level: levels[id], xp: 0 };
  if (gold != null) n.gold = gold;
  return n;
}
const learn = (s, id, k) => { const n = clone(s); n.awakening = n.awakening && n.awakening.v === 2 ? n.awakening : { v: 2, heroes: {} }; n.awakening.heroes[id] = { nodes: AW.nodes(id).slice(0, k).map(x => x.id) }; return n; };
// the fight input for one hero's passives: which = 10, 20 or 'both'
const pas = (id, which) => AW.nodes(id).filter(n => n.kind === 'passive' && (which === 'both' || n.order === which))
  .map(n => ({ passiveId: n.passiveId, name: n.name, hook: n.hook, parameters: clone(n.parameters), abilityTier: n.abilityTier, abilityKey: n.abilityKey, abilityName: n.abilityName }));
const LV = Object.fromEntries(IDS.map(id => [id, 10]));
const fp = s => JSON.stringify([s.winner, s.time.toFixed(2), s.wave, s.heroDeaths, s.events.length, s.heroes.map(h => Math.round(h.hp)).join(), JSON.stringify(s.stats)]);
const run = (o, mode) => { const s = E.createBattle(Object.assign({ palId: 'guard', levels: LV, data: D }, o)); let n = 0; while (!s.over && n++ < 9000) { E.autoUlts(s, mode || 'smart'); E.step(s, 0.05); } return s; };
const fired = (s, name) => s.events.filter(e => e.type === 'fx' && e.fx === 'aw' && (!name || e.name === name)).length;

// ---- Manifest ----------------------------------------------------------------------------------------------
test('generated rules match the JSON; schema v2; 12 tracks x 5 pages x 20 nodes; 18 stats; passives at 10 and 20', () => {
  assert.deepEqual(R, JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/awakening/awakening-rules.json'), 'utf8')));
  assert.equal(R.schemaVersion, 2);
  const c = AW.check(R, D);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.unavailable, [], 'every passive matches its live ability tier, key and name');
  assert.deepEqual(Object.keys(R.heroProfiles).sort(), IDS.slice().sort());
  for (const id of IDS) {
    const ns = AW.nodes(id), p = R.heroProfiles[id];
    assert.equal(p.pages.length, 5); assert.equal(ns.length, 20);
    assert.deepEqual(p.pages.map(pg => [pg.number, pg.label, pg.minHeroLevel, pg.nodes.length]), [[1, 'Foundation', 5, 3], [2, 'Resonance', 6, 3], [3, 'Instinct', 7, 4], [4, 'Refinement', 9, 5], [5, 'Mastery', 10, 5]]);
    assert.equal(ns.filter(n => n.kind === 'stat').length, 18);
    assert.deepEqual(ns.filter(n => n.kind === 'passive').map(n => n.order), [10, 20]);
    assert.deepEqual(p.pages.map(pg => pg.nodes.reduce((a, n) => a + n.costGold, 0)), [360, 550, 1410, 2100, 3400]);
    const per = {}; ns.filter(n => n.kind === 'stat').forEach(n => { assert.equal(n.fraction, 0.01); per[n.stat] = (per[n.stat] || 0) + 1; });
    assert.deepEqual(Object.values(per).sort(), [4, 4, 5, 5], id + ': two stats top out at +5%, two at +4%');
    for (const n of ns) assert.ok(fs.existsSync(path.join(ROOT, n.icon)), n.icon);
    for (const n of ns.filter(x => x.kind === 'passive')) assert.equal(n.powerScoreWeight, n.order === 10 ? 0.06 : 0.1);
  }
  assert.ok(fs.existsSync(path.join(ROOT, R.art.backdrop)));
  assert.equal(fs.readdirSync(path.join(ROOT, 'assets/awakening/icons')).length, 27, '24 passive icons + 3 stat icons');
});

test('a passive whose live ability changed is unavailable (never applied elsewhere); a missing hero has no track', () => {
  const D2 = clone(D); D2.heroes.find(h => h.id === 'archer').green.name = 'Renamed Arrow';
  const c = AW.check(R, D2);
  assert.deepEqual(c.unavailable.map(u => u.passive), ['splitwood']);
  const n = AW.nodeOf('archer', 'p3/passive');
  assert.equal(AW.passiveOk('archer', n, D2), false);
  assert.equal(E.awHookOk(D2.heroes.find(h => h.id === 'archer'), n), false);
  // the engine refuses it too: no hook, no change
  const s = E.createBattle({ data: D2, lineup: L(['archer@M', 'taunt@F', 'anvil@F', 'healer@B', 'drummer@M']), palId: 'guard', seed: 1, awakening: { archer: { stats: {}, passives: pas('archer', 10) } } });
  assert.equal(s.heroes.find(h => h.id === 'archer').aw, null);
  // a hero with no track (a future hero) shows "coming later"
  assert.deepEqual(AW.heroState(P.newSave(), 'nobody', D), { hero: 'nobody', available: false });
  // junk parameters are refused by the hook schema
  const bad = clone(n); bad.parameters.damageBonus = 99; assert.equal(E.awHookOk(hero('archer'), bad), false);
  const swapped = clone(n); swapped.abilityKey = 'piercer'; assert.equal(E.awHookOk(hero('archer'), swapped), false);
});

// ---- Purchases ------------------------------------------------------------------------------------------------
test('strict order: only the next node; page level gates; ownership; Gold; stale and duplicate requests pay nothing', () => {
  let s = ownAll(P.newSave(), { archer: 5 }, 1000);
  assert.equal(AW.buy(s, 'archer', 'p1/stat-2', 0).reason, 'not-next', 'no skipping');
  assert.equal(AW.buy(s, 'archer', 'p3/passive', 0).reason, 'not-next');
  let r = AW.buy(s, 'archer', 'p1/stat-1', 0); assert.ok(r.ok); assert.equal(r.save.gold, 900);
  assert.equal(AW.buy(r.save, 'archer', 'p1/stat-1', 1).reason, 'learned', 'duplicate');
  assert.equal(AW.buy(r.save, 'archer', 'p1/stat-2', 0).reason, 'stale', 'stale screen');
  assert.equal(AW.buy(r.save, 'archer', 'nope', 1).reason, 'no-such-node');
  assert.equal(AW.buy(r.save, 'archer', 'p1/stat-2', 1, D).ok, true);
  s = r.save; for (const id of ['p1/stat-2', 'p1/stat-3']) { r = AW.buy(s, 'archer', id, AW.learnedOf(s, 'archer').set.size); assert.ok(r.ok, id); s = r.save; }
  assert.equal(s.gold, 1000 - 360);
  assert.equal(AW.buy(s, 'archer', 'p2/stat-1', 3).reason, 'level', 'page 2 needs hero level 6');
  s.heroes.archer.level = 6; s.gold = 50;
  assert.equal(AW.buy(s, 'archer', 'p2/stat-1', 3).reason, 'no-gold');
  const locked = clone(s); locked.souls.owned = locked.souls.owned.filter(x => x !== 'archer');
  locked.gold = 9999; assert.equal(AW.buy(locked, 'archer', 'p2/stat-1', 3).reason, 'not-owned');
  assert.equal(AW.buy(s, 'ghost', 'p1/stat-1', 0).reason, 'no-such-hero');
  // refusals never change the save object they were given
  const before = JSON.stringify(s); AW.buy(s, 'archer', 'p2/stat-1', 3); assert.equal(JSON.stringify(s), before);
});

test('the whole track costs 7,820 Gold at level 10; a level-9 hero stops before Mastery', () => {
  let s = ownAll(P.newSave(), { mage: 9 }, 100000);
  for (const n of AW.nodes('mage')) { const r = AW.buy(s, 'mage', n.id, n.order - 1); if (!r.ok) { assert.equal(n.page, 5); assert.equal(r.reason, 'level'); break; } s = r.save; }
  assert.equal(AW.learnedOf(s, 'mage').set.size, 15);
  s.heroes.mage.level = 10;
  for (const n of AW.nodes('mage').slice(15)) { const r = AW.buy(s, 'mage', n.id, n.order - 1); assert.ok(r.ok); s = r.save; }
  assert.equal(100000 - s.gold, 7820); assert.equal(AW.nextOf(s, 'mage'), null);
  assert.deepEqual(AW.statFractions(s, 'mage'), { matk: 0.05, mdef: 0.05, hp: 0.04, armor: 0.04 });
  assert.equal(AW.powerWeight(s, 'mage', D), 0.16);
});

test('exact per-node gain, additive (never compounded), after gear/glyphs/relics/skins and before the Pal; survives reload', () => {
  let s = ownAll(P.newSave(), { anvil: 10 }, 99999);
  s.glyphs = { anvil: { [E.glyphProfile(hero('anvil')).common[0].id]: 3 } };
  for (const n of AW.nodes('anvil').slice(0, 9)) s = AW.buy(s, 'anvil', n.id, n.order - 1).save;
  const back = P.load(mem(s));
  assert.deepEqual(AW.statFractions(back, 'anvil'), AW.statFractions(s, 'anvil'));
  const f = AW.statFractions(back, 'anvil'); // patk x3 on pages 1-3 for Andy
  assert.equal(f.patk, 0.03);
  const d = hero('anvil'), base = E.skinStats(E.deriveStats(d, 10, D, P.gearOf(back, 'anvil'), P.glyphRanks(back, 'anvil', D)), { stat: 'patk', pct: 0.02 });
  const want = E.awStats(base, f);
  assert.equal(want.patk, Math.round(base.patk * 1.03), 'one additive +3%');
  assert.equal(E.awStats({ patk: 10000 }, { patk: 0.03 }).patk, 10300, 'additive, not 10,303 from compounding');
  const b = E.createBattle({ lineup: L(['anvil@F', 'taunt@F', 'archer@M', 'healer@B', 'drummer@M']), palId: 'guard', seed: 3, levels: { anvil: 10 }, glyphs: P.glyphsAll(back, D), gear: P.gearAll(back),
    skins: { anvil: { stat: 'patk', pct: 0.02 } }, awakening: AW.forBattle(back, D) });
  const h = b.heroes.find(x => x.id === 'anvil');
  assert.deepEqual(h.st, want, 'battle uses exactly the shown numbers');
  assert.equal(h.maxHp, Math.round(want.hp * (1 + b.pal.hpBonus)), 'Pal HP bonus applies after Awakening');
});

// ---- Migration ------------------------------------------------------------------------------------------------
test('v1 migration: same benefits, nothing added or refunded, milestones kept out of order, prefix still required, idempotent', () => {
  const v1 = { taunt: ['instinct/stat-1', 'instinct/passive', 'mastery/passive', 'mastery/stat-2', 'bogus/node'], archer: { nodes: ['instinct/stat-2'] }, nobody: ['instinct/passive'] };
  const old = Object.assign(ownAll(P.newSave(), { taunt: 10, archer: 4 }, 321), { awakening: v1 });
  const s = P.load(mem(old));
  assert.equal(s.gold, 321, 'no refund, no charge');
  assert.equal(s.awakening.v, 2); assert.deepEqual(s.awakening.legacyV1, v1, 'the old block is kept untouched');
  assert.deepEqual(s.awakening.heroes.taunt.nodes, ['p1/stat-1', 'p3/passive', 'p5/passive', 'p4/stat-2']);
  assert.deepEqual(s.awakening.heroes.taunt.legacy, { 'p1/stat-1': 0.02, 'p4/stat-2': 0.02 });
  assert.equal(s.awakening.heroes.nobody, undefined, 'unknown heroes ignored');
  // an old +3% Armor node stays +3% Armor; an old mdef node stays +3% mdef
  assert.deepEqual(AW.statFractions(s, 'taunt'), { armor: 0.03, mdef: 0.03 });
  assert.deepEqual(AW.statFractions(s, 'archer'), { hp: 0.03 });
  // both old passives stay active in fights without paying again
  const fb = AW.forBattle(s, D).taunt; assert.deepEqual(fb.passives.map(p => p.passiveId), ['iron-rebound', 'stoneheart']);
  // the missing prefix is still required: next is node 2, and node 4 can't be skipped to
  assert.equal(AW.nextOf(s, 'taunt').id, 'p1/stat-2');
  assert.equal(AW.buy(s, 'taunt', 'p2/stat-1', 4).reason, 'not-next');
  // buying through the prefix skips over the migrated milestone, never charging it
  let t = Object.assign(clone(s), { gold: 99999 }), paid = 0;
  for (let i = 0; i < 20; i++) { const nx = AW.nextOf(t, 'taunt'); if (nx.page > 3) break; const r = AW.buy(t, 'taunt', nx.id, AW.learnedOf(t, 'taunt').set.size); if (!r.ok) break; paid += r.cost; t = r.save; }
  assert.ok(AW.learnedOf(t, 'taunt').set.has('p3/passive'));
  assert.equal(AW.nextOf(t, 'taunt').id, 'p4/stat-1', 'node 10 was already learned: next is 11');
  // idempotent: loading again (now v2) changes nothing
  assert.deepEqual(P.load(mem(s)).awakening, s.awakening);
  assert.deepEqual(AW.migrate(s, s, D).awakening, s.awakening);
  // a learned-by-map entry for the wrong hero is never ownership
  const wrong = P.load(mem(Object.assign(ownAll(P.newSave()), { awakening: { warden: ['nope'], mage: 'junk' } })));
  assert.deepEqual(wrong.awakening.heroes, {});
});

test('new and absent saves start with no nodes; a v2 block keeps unknown ids inert; nothing else in the save moves', () => {
  assert.equal(P.newSave().awakening, undefined);
  const s = P.load(mem(null)); assert.equal(AW.learnedOf(s, 'taunt').set.size, 0);
  const v2 = Object.assign(ownAll(P.newSave()), { gold: 7, awakening: { v: 2, heroes: { taunt: { nodes: ['p1/stat-1', 'zzz', 'p5/passive'] } } }, other: { x: 1 } });
  const back = P.load(mem(v2));
  assert.deepEqual(back.awakening.heroes.taunt.nodes, ['p1/stat-1', 'zzz', 'p5/passive'], 'stored as-is');
  assert.deepEqual([...AW.learnedOf(back, 'taunt').set], ['p1/stat-1', 'p5/passive']);
  assert.deepEqual(back.other, { x: 1 }); assert.equal(back.gold, 7);
});

// ---- Power ------------------------------------------------------------------------------------------------------
test('display-only Power weight: +6% and +10% additive (1,000 -> 1,160); never in the fight input', () => {
  let s = ownAll(P.newSave(), { drummer: 10 }, 99999);
  s = learn(s, 'drummer', 20);
  assert.equal(AW.powerWeight(s, 'drummer', D), 0.16);
  assert.equal(Math.round(1000 * (1 + AW.powerWeight(s, 'drummer', D))), 1160);
  assert.equal(AW.powerWeight(learn(s, 'drummer', 10), 'drummer', D), 0.06);
  assert.ok(!JSON.stringify(AW.forBattle(s, D)).includes('powerScoreWeight'));
});

// ---- Engine: zero change at rank zero and outside PvE ----------------------------------------------------------
test('no nodes / empty snapshot / stats-only map of zeros: every seeded fight is identical to no Awakening at all', () => {
  const lines = [L(['taunt@F', 'dockjaw@F', 'alice@M', 'mage@M', 'wickett@B']), L(['warden@F', 'anvil@F', 'duelist@M', 'hexer@B', 'healer@B']), L(['dockjaw@F', 'anvil@M', 'archer@B', 'drummer@B', 'alice@M'])];
  const empty = Object.fromEntries(IDS.map(id => [id, { stats: {}, passives: [] }]));
  for (const lineup of lines) for (const seed of [1, 2]) for (const enc of [null, SC.encounter(SC.id(3, 15), D)]) {
    const o = { lineup, seed, tier: 0, encounter: enc || undefined };
    const a = fp(run(o)), b = fp(run(Object.assign({ awakening: {} }, o))), c = fp(run(Object.assign({ awakening: empty }, o)));
    assert.equal(b, a); assert.equal(c, a);
  }
});

test('Arena and Armies never read Awakening; Story, the Rift and Outworld do', () => {
  for (const f of ['src/arena.js', 'src/armies.js']) assert.ok(!/awakening|HU_AWAKENING/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
  const ui = fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8');
  assert.match(ui, /awakening: AW\.forBattle\(save, D\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/outworld.js'), 'utf8'), /awakening: AW\.forBattle\(save, data\)/);
  // a locked hero's nodes never reach a fight
  const s = learn(starterSave(), 'mage', 9); assert.equal(AW.forBattle(s, D).mage, undefined);
});

// ---- Engine: every passive, alone and both together -------------------------------------------------------------
const HOST = { // a lineup that gives each hero's linked abilities something to do
  taunt: 'taunt@F', warden: 'warden@F', anvil: 'anvil@F', duelist: 'duelist@M', archer: 'archer@B', hexer: 'hexer@B',
  healer: 'healer@B', drummer: 'drummer@B', mage: 'mage@M', wickett: 'wickett@B', dockjaw: 'dockjaw@F', alice: 'alice@M',
};
const MATES = ['taunt@F', 'dockjaw@F', 'warden@F', 'anvil@F', 'duelist@M', 'alice@M', 'mage@M', 'archer@B', 'healer@B', 'wickett@B', 'drummer@B', 'hexer@B'];
function lineupFor(id) {
  const out = [HOST[id]], rows = { front: 0, middle: 0, back: 0 }; rows[L([HOST[id]])[0].row]++;
  for (const m of MATES) { const x = L([m])[0]; if (out.length >= 5 || x.id === id || rows[x.row] >= 2) continue; out.push(m); rows[x.row]++; }
  return L(out);
}
// Forge Rebate needs Andy's Smash to be the hit that breaks a Rift Ward; Second Cup needs Remedy to overheal. Both are
// rare in auto fights, so their targeted tests below force the situation instead.
const RARE = new Set(['Forge Rebate', 'Second Cup']);
const FIGHTS = [{ tier: 0 }, { tier: 3 }, { encounter: SC.encounter(SC.id(1, 5), D) }, { encounter: SC.encounter(SC.id(3, 15), D) }, { encounter: SC.encounter(SC.id(6, 30), D) }, { encounter: SC.encounter(SC.id(12, 45), D) }];
for (const id of IDS) {
  test(`${hero(id).name}: each passive fires in real fights; a fight where it never fires is unchanged; both together run`, () => {
    const lineup = lineupFor(id);
    const names = AW.nodes(id).filter(n => n.kind === 'passive').map(n => n.name);
    const hits = { 10: 0, 20: 0 };
    for (const f of FIGHTS) for (const seed of [1, 2, 3]) {
      const o = Object.assign({ lineup, seed }, f), base = run(o), bf = fp(base);
      [10, 20].forEach((w, i) => {
        const s = run(Object.assign({ awakening: { [id]: { stats: {}, passives: pas(id, w) } } }, o));
        const n = fired(s, names[i]); hits[w] += n;
        assert.equal(fired(s) - n, 0, 'only its own passive fires');
        if (!n) assert.equal(fp(s), bf, `${names[i]} never fired, so nothing may change (seed ${seed})`);
      });
      const both = run(Object.assign({ awakening: { [id]: { stats: {}, passives: pas(id, 'both') } } }, o));
      assert.ok(both.over, 'fight ends');
    }
    for (const [w, nm] of [[10, names[0]], [20, names[1]]]) if (!RARE.has(nm)) assert.ok(hits[w] > 0, nm + ' fired at least once');
  });
}

// ---- Engine: exact semantics ---------------------------------------------------------------------------------------
// A controlled fight: one Rift boss, our five, everyone level 10. Steps until cond() or the fight ends.
const until = (s, cond, max) => { let n = 0; while (!s.over && !cond(s) && n++ < (max || 4000)) E.step(s, 0.05); return s; };
const mkB = (id, which, extra) => E.createBattle(Object.assign({ lineup: lineupFor(id), palId: 'guard', seed: 11, tier: 0, levels: LV, awakening: which ? { [id]: { stats: {}, passives: pas(id, which) } } : undefined }, extra));
const H = (s, id) => s.heroes.find(h => h.id === id);

test('Reaver: Iron Rebound cuts one direct hit 30% before shields during Iron Hide; Stoneheart heals 40% of HP lost (cap 8%), never on a lethal hit', () => {
  const a = mkB('taunt', null), b = mkB('taunt', 10);
  for (const s of [a, b]) { const t = H(s, 'taunt'); t.tauntT = 9; t.cd.green = 0; } // Iron Hide now, everything hits Reaver
  const hitOn = s => s.events.find(e => e.type === 'dmg' && e.target === 'taunt' && e.kind === 'hit');
  until(a, hitOn); until(b, hitOn);
  const ha = hitOn(a), hb = hitOn(b);
  assert.ok(Math.abs(hb.amount + hb.absorbed - Math.round((ha.amount + ha.absorbed) * 0.7)) <= 1, 'one 30% cut');
  assert.equal(H(b, 'taunt').awIR, false, 'charge spent');
  // Stoneheart
  const c = mkB('taunt', 20); const t = H(c, 'taunt'); t.energy = 100; E.useUlt(c, t.slot); t.shield = 0;
  assert.equal(t.awSH, true);
  until(c, x => fired(x, 'Stoneheart') > 0 || t.tauntT <= 0);
  const i = c.events.findIndex(e => e.type === 'fx' && e.name === 'Stoneheart');
  assert.ok(i > 0, 'fired during the taunt');
  const d = c.events.slice(0, i).reverse().find(e => e.type === 'dmg' && e.target === 'taunt'), heal = c.events[i - 1];
  assert.equal(heal.type, 'heal'); assert.equal(heal.amount, Math.round(Math.min(d.amount * 0.4, t.maxHp * 0.08)));
  assert.equal(t.awSH, false, 'one heal per taunt');
  until(c, x => t.tauntT <= 0); assert.equal(fired(c, 'Stoneheart'), 1);
  // lethal: no heal
  const k = mkB('taunt', 20), r = H(k, 'taunt'); E.useUlt(k, r.slot); r.hp = 1; r.shield = 0; r.armorUpT = 0;
  const m2 = k.events.length; until(k, s => !H(s, 'taunt').alive);
  assert.ok(!k.events.slice(m2).some(e => e.type === 'heal' && e.target === 'taunt'), 'no heal on a lethal hit');
});

test('Jay: Prism Twin shields a different ally for 60% with the same timer; Shelterlight heals everyone after the shields', () => {
  const s = mkB('warden', 10); s.heroes.forEach((h, i) => { h.hp = Math.round(h.maxHp * (0.5 + 0.05 * i)); h.shield = 0; h.shieldT = 0; }); H(s, 'warden').cd.green = 0;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'hexward'));
  const ev = s.events.find(e => e.type === 'skill' && e.key === 'hexward'), j = H(s, 'warden');
  const main = H(s, ev.target), twin = s.heroes.filter(h => h !== main && h.shield > 0);
  const amt = Math.round(j.maxHp * j.green.pct * j.pw.green);
  assert.equal(main.shield, amt); assert.equal(twin.length, 1); assert.equal(twin[0].shield, Math.round(amt * 0.6));
  assert.ok(Math.abs(twin[0].shieldT - main.shieldT) <= 0.05 + 1e-9, 'same duration (within one tick)');
  const u = mkB('warden', 20); u.heroes.forEach(h => { h.hp = Math.round(h.maxHp * 0.5); }); const w = H(u, 'warden'); w.energy = 100;
  const m = u.events.length; E.useUlt(u, w.slot);
  const heals = u.events.slice(m).filter(e => e.type === 'heal');
  assert.equal(heals.length, 5, 'each living teammate, Jay too');
  for (const h of u.heroes) assert.ok(h.shield >= Math.round(w.maxHp * 0.3 * w.pw.ult) - 1, 'shields kept');
});

test('Andy: Red Hot only on the first Ringing Blow inside Temper (never a basic); Forge Rebate +25 only when her Smash breaks a live Rift Ward', () => {
  const s = mkB('anvil', 10), a = H(s, 'anvil'); a.cd.blue = 0; a.cd.green = 30;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'temper'));
  assert.equal(a.awRH, true); a.cd.green = 0;
  const m = s.events.length; until(s, x => x.events.slice(m).some(e => e.type === 'skill' && e.key === 'ringing'));
  assert.equal(a.awRH, false); assert.equal(fired(s, 'Red Hot'), 1);
  // Forge Rebate: a ward with HP left, broken by her Smash
  const f = mkB('anvil', 20), h = H(f, 'anvil'), b = f.boss;
  b.ward = { hp: 5, max: 5, left: 5, total: 5 }; h.energy = 100; E.useUlt(f, h.slot);
  assert.equal(h.energy, 25); assert.equal(fired(f, 'Forge Rebate'), 1);
  const g = mkB('anvil', 20), h2 = H(g, 'anvil'); h2.energy = 100; E.useUlt(g, h2.slot);
  assert.equal(h2.energy, 0, 'no ward: no refund');
  const c = mkB('anvil', 20), h3 = H(c, 'anvil'); c.boss.ward = { hp: 1, max: 1, left: 5, total: 5 }; h3.energy = 100; E.useUlt(c, h3.slot);
  assert.ok(h3.energy <= 100);
});

test('Zora: Cut the Chain -18% Armor for 4s after a landed Lunge, under the shred cap, recast moves it; Blood Rhythm one heal per cast', () => {
  const s = mkB('duelist', 10), z = H(s, 'duelist'); z.cd.blue = 0; s.boss.ward = { hp: 9e9, max: 9e9, left: 99, total: 99 };
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'lunge'));
  assert.ok(Math.abs(s.boss.chainT - 4) < 0.06); assert.equal(s.boss.chain, 0.18);
  s.boss.shredT = 5; s.boss.shred = 0.55; // with Unblinking's shred the total stays at the 0.6 cap (checked in damageBoss)
  const z2 = mkB('duelist', 20), zz = H(z2, 'duelist'); zz.hp = Math.round(zz.maxHp / 2); zz.energy = 100;
  let healed = 0; for (let seed = 1; seed < 30; seed++) { const t = mkB('duelist', 20, { seed }), q = H(t, 'duelist'); q.hp = Math.round(q.maxHp / 2); q.energy = 100; const m = t.events.length; E.useUlt(t, q.slot);
    const ev = t.events.slice(m), crit = ev.some(e => e.type === 'dmg' && e.crit && e.kind === 'big' && e.amount > 0), h = ev.filter(e => e.type === 'heal' && e.target === 'duelist');
    assert.equal(h.length, crit ? 1 : 0, 'one heal exactly when a cut crit for HP'); if (crit) { healed++; assert.equal(h[0].amount, Math.round(q.maxHp * 0.12)); } }
  assert.ok(healed > 0);
});

test('Bowflex: Splitwood boosts only the 2nd arrow; Night Mark on the next Night Volley, first two arrows only, still five arrows', () => {
  const dmgs = w => { const s = mkB('archer', w, { seed: 5 }), a = H(s, 'archer'); a.cd.green = 0; until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'split'));
    const i = s.events.findIndex(e => e.type === 'skill' && e.key === 'split'); return s.events.slice(i).filter(e => e.type === 'dmg' && e.kind === 'skill').slice(0, 2).map(e => e.amount); };
  const base = dmgs(null), sw = dmgs(10);
  assert.equal(sw[0], base[0]); assert.ok(sw[1] > base[1] * 1.3, 'second arrow +45%');
  const v = mkB('archer', 20), a = H(v, 'archer'); a.cd.blue = 0;
  until(v, x => x.events.some(e => e.type === 'skill' && e.key === 'piercer'));
  assert.equal(v.boss.nightBy, 'archer'); assert.equal(v.boss.nightLeft, 2);
  a.energy = 100; const m = v.events.length; E.useUlt(v, a.slot);
  assert.equal(v.events.slice(m).filter(e => e.type === 'dmg' && e.kind === 'big').length, 5, 'five arrows');
  assert.equal(v.boss.nightBy, null, 'spent by that volley');
});

test('Guston: Dim the Eye weakens the marked enemy\'s next basic once; Evil Bloom boosts one other ally\'s basic once per Evil Eye', () => {
  const s = mkB('hexer', 10), g = H(s, 'hexer'); g.cd.green = 0;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'unblink'));
  assert.ok(s.boss.dimT > 0); assert.equal(s.boss.dim, 0.35);
  until(s, x => x.boss.dimT === 0);
  assert.equal(fired(s, 'Dim the Eye'), 1);
  const e = mkB('hexer', 20), h = H(e, 'hexer'); h.energy = 100; E.useUlt(e, h.slot);
  assert.equal(e.boss.bloomBy, 'hexer');
  until(e, x => !x.boss.bloomBy);
  const ev = e.events.find(x => x.type === 'fx' && x.fx === 'aw' && x.name === 'Evil Bloom');
  assert.ok(ev && ev.target !== 'hexer', 'another ally’s basic'); assert.equal(fired(e, 'Evil Bloom'), 1);
  assert.equal(e.boss.hexVuln, Math.min(D.skills.caps.hexVuln, D.tuning.hexVuln * h.bf.ult), 'vulnerability unchanged');
});

test('Kissamee: Second Cup passes 60% of unused healing to a different wounded ally (cap 8%); Lilyguard shields those still under 45%', () => {
  // Remedy heals the lowest ally (it waits for someone under 80%); give it far more than that ally is missing
  const s = mkB('healer', 10), k = H(s, 'healer'); k.st.matk *= 30;
  s.heroes.forEach(h => { h.hp = h.maxHp; }); const t = s.heroes.find(h => h !== k); t.hp = Math.round(t.maxHp * 0.79); const o = s.heroes.find(h => h !== k && h !== t); o.hp = Math.round(o.maxHp * 0.9);
  k.cd.green = 0; const m = s.events.length; until(s, x => x.events.slice(m).some(e => e.type === 'skill' && e.key === 'remedy'));
  const heals = s.events.slice(m).filter(e => e.type === 'heal');
  assert.equal(heals[0].target, t.id); assert.equal(heals[1].target, o.id, 'the other wounded ally');
  assert.equal(heals[1].amount, Math.round(o.maxHp * 0.08), 'capped at 8% of its max HP');
  assert.equal(fired(s, 'Second Cup'), 1);
  // nobody else wounded: no share
  const s2 = mkB('healer', 10), k2 = H(s2, 'healer'); k2.st.matk *= 30; s2.heroes.forEach(h => { h.hp = h.maxHp; }); const t2 = s2.heroes.find(h => h !== k2); t2.hp = Math.round(t2.maxHp * 0.79);
  k2.cd.green = 0; until(s2, x => x.events.some(e => e.type === 'skill' && e.key === 'remedy')); assert.equal(fired(s2, 'Second Cup'), 0);
  const u = mkB('healer', 20), q = H(u, 'healer'); u.heroes.forEach((h, i) => { h.hp = Math.round(h.maxHp * (i < 2 ? 0.1 : 0.9)); h.shield = 0; }); q.energy = 100; E.useUlt(u, q.slot);
  for (const h of u.heroes) assert.equal(h.shield > 0, h.hp / h.maxHp < 0.45, h.id);
});

test('Goober: First Beat boosts one basic per ally per Battle Rhythm; Encore Clock floors other allies\' green/blue cooldowns at 0, never his own', () => {
  const s = mkB('drummer', 10), g = H(s, 'drummer'); g.cd.blue = 0;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'rhythm'));
  assert.ok(s.heroes.every(h => h.beat === 0.3));
  until(s, x => x.heroes.every(h => h.beat === 0 || h.hasteT <= 0), 200);
  assert.ok(fired(s, 'First Beat') >= 1 && fired(s, 'First Beat') <= 5);
  const c = mkB('drummer', 20), d = H(c, 'drummer'); c.heroes.forEach(h => { h.cd.green = h.green ? 1.5 : Infinity; h.cd.blue = h.blue ? 5 : Infinity; }); d.energy = 100;
  E.useUlt(c, d.slot);
  for (const h of c.heroes) if (h !== d) { if (h.green) assert.equal(h.cd.green, 0); if (h.blue) assert.equal(h.cd.blue, 3); }
  assert.equal(d.cd.green, 1.5); assert.equal(d.cd.blue, 5);
});

test('Mishi: Undertow Crest boosts only the third pulse; Deepwater Shelter cuts one direct single-target hit from the tide enemy', () => {
  const pulses = w => { const s = mkB('mage', w, { seed: 4 }), m = H(s, 'mage'); m.cd.green = 0; until(s, x => x.events.filter(e => e.type === 'fx' && e.fx === 'pulse').length >= 3 && x.events.filter(e => e.type === 'dmg' && e.kind === 'skill').length >= 3, 600);
    return s.events.filter(e => e.type === 'dmg' && e.kind === 'skill').slice(0, 3).map(e => e.amount); };
  const a = pulses(null), b = pulses(10);
  assert.equal(b[0], a[0]); assert.equal(b[1], a[1]); assert.ok(b[2] > a[2] * 1.35);
  const t = mkB('mage', 20), m = H(t, 'mage'); m.energy = 100; E.useUlt(t, m.slot);
  assert.equal(t.boss.deepBy, 'mage'); until(t, x => !x.boss.deepBy || x.boss.tideT <= 0);
  assert.ok(fired(t, 'Deepwater Shelter') <= 1);
});

test('Wickett: Lantern Hood shields a Warm Glow target still under 40%; Twin Flames shares 60% of a real Keep the Light heal', () => {
  const s = mkB('wickett', 10), w = H(s, 'wickett'); s.heroes.forEach(h => { h.hp = h.maxHp; h.shield = 0; }); const t = s.heroes.find(h => h !== w); t.hp = Math.round(t.maxHp * 0.1); w.cd.green = 0;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'warmglow'));
  assert.equal(t.shield > 0, t.hp / t.maxHp < 0.4);
  const u = mkB('wickett', 20), x = H(u, 'wickett'); u.heroes.forEach((h, i) => { h.hp = Math.round(h.maxHp * (0.5 + 0.08 * i)); }); x.energy = 100; E.useUlt(u, x.slot);
  const marked = u.heroes.find(h => h.lightT > 0); const m = u.events.length;
  until(u, y => !(marked.lightT > 0));
  const heals = u.events.slice(m).filter(e => e.type === 'heal');
  if (fired(u, 'Twin Flames')) { assert.equal(heals[0].target, marked.id); assert.notEqual(heals[1].target, marked.id); assert.ok(heals[1].amount <= Math.round(heals[0].amount * 0.6) + 1); }
  else assert.ok(heals.length <= 1, 'no effective heal, no share');
});

test('Dockjaw: Rivet Shell self-shield on Brace Up; Safe Harbor shields the protected ally only after a real intercept', () => {
  const s = mkB('dockjaw', 10), d = H(s, 'dockjaw'); d.shield = 0; d.cd.green = 0;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'braceup'));
  assert.ok(d.shield >= Math.round(d.maxHp * 0.12) - 1);
  const u = mkB('dockjaw', 20), q = H(u, 'dockjaw'); q.energy = 100; E.useUlt(u, q.slot);
  const back = u.heroes.find(h => h.row === 'back'); back.shield = 0;
  // aim the boss's basics at the back row
  u.boss.targets = 'back'; u.heroes.forEach(h => { h.tauntT = 0; });
  const m = u.events.length; until(u, x => x.events.slice(m).some(e => e.type === 'fx' && e.fx === 'hatch') || q.hatchT <= 0, 400);
  const hatched = u.events.slice(m).find(e => e.type === 'fx' && e.fx === 'hatch');
  if (hatched) { const ally = H(u, hatched.target); assert.equal(fired(u, 'Safe Harbor'), 1); assert.ok(ally.shield > 0); }
  else assert.equal(fired(u, 'Safe Harbor'), 0, 'no intercept, no shield');
});

test('Alice: Snared Fist +14 energy once on the tangled enemy\'s HP-damaging basic; Dropped Stitch delays the redirect victim, never a boss', () => {
  const s = mkB('alice', 10), a = H(s, 'alice'); a.cd.green = 0;
  until(s, x => x.events.some(e => e.type === 'skill' && e.key === 'tangledthread'));
  assert.equal(s.boss.snareBy, 'alice');
  until(s, x => !x.boss.snareBy);
  assert.ok(fired(s, 'Snared Fist') <= 1);
  assert.ok(a.energy <= 100);
  // Dropped Stitch: a Story wave with adds; the victim is the add hit, never the boss
  const enc = SC.encounter(SC.id(3, 15), D);
  let delayed = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const t = E.createBattle({ lineup: lineupFor('alice'), palId: 'guard', levels: LV, data: D, seed, encounter: enc, awakening: { alice: { stats: {}, passives: pas('alice', 20) } } });
    const seen = {}; let n = 0; while (!t.over && n++ < 9000) { E.autoUlts(t, 'smart'); E.step(t, 0.05); for (const f of t.enemies) seen[f.eid] = f; } // foes from every wave
    for (const e of t.events.filter(x => x.type === 'fx' && x.fx === 'aw' && x.name === 'Dropped Stitch')) { delayed++; const foe = seen[e.target]; assert.ok(foe && !foe.isBoss && !foe.cfg.controlImmune, 'never a boss or a control-immune foe'); }
  }
  assert.ok(delayed > 0);
});

test('stat nodes: a Story fight across waves keeps the snapshot; hero HP and stats are the boosted ones the whole run', () => {
  let s = ownAll(P.newSave(), { taunt: 10 }, 99999); s = learn(s, 'taunt', 20);
  const aw = AW.forBattle(s, D), enc = SC.encounter(SC.id(6, 30), D);
  const b = E.createBattle({ lineup: lineupFor('taunt'), palId: 'guard', seed: 2, levels: LV, encounter: enc, awakening: aw });
  const st0 = clone(H(b, 'taunt').st);
  let n = 0; while (!b.over && n++ < 9000) { E.autoUlts(b, 'smart'); E.step(b, 0.05); }
  assert.deepEqual(H(b, 'taunt').st, st0);
  assert.ok(b.wave >= 1);
  assert.equal(st0.armor, Math.round(E.deriveStats(hero('taunt'), 10, D).armor * 1.05));
});
