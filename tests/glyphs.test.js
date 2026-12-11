// Hero Glyphs: per-hero loadouts, Gold purchases, one stat derivation, signature hooks in real combat.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const C = require('../src/campaign.js');
const Q = require('../src/quests.js');
const G = require('../src/glyphs.js');

const ROOT = path.join(__dirname, '..');
const hero = id => D.heroes.find(h => h.id === id);
const opts = id => E.glyphProfile(hero(id)).options.map(o => o.id);
const L1 = [{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }];
const L2 = [{ id: 'anvil', row: 'front' }, { id: 'archer', row: 'middle' }, { id: 'drummer', row: 'middle' }, { id: 'mage', row: 'back' }, { id: 'healer', row: 'back' }];
const lineupOf = id => (L1.some(p => p.id === id) ? L1 : L2);
const sigId = id => G.heroProfiles[id].signature.id;
const maxed = id => ({ [id]: { [sigId(id)]: G.defaults.rankCap } });
function richSave(level = 10, gold = 100000) { const s = P.newSave(); s.gold = gold; for (const h of D.heroes) s.heroes[h.id] = { level, xp: 0 }; return s; }

// ---- data and bindings -------------------------------------------------------------------------
test('generated glyphs.js matches the JSON; every live hero bound by id, with art on disk', () => {
  assert.deepEqual(G, JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/glyphs/hero-glyphs.json'), 'utf8')));
  assert.deepEqual(Object.keys(G.heroProfiles).sort(), D.heroes.map(h => h.id).sort());
  assert.ok(fs.existsSync(path.join(ROOT, G.backdrop)));
  for (const h of D.heroes) {
    const pr = G.heroProfiles[h.id], p = E.glyphProfile(h);
    assert.equal(pr.name, h.name, h.id); assert.equal(pr.role, h.role, h.id + ' role matches live data');
    assert.equal(p.options.length, 4); assert.equal(p.common.length, 3); assert.ok(p.sig.available, h.id + ' signature hook maps to the live ability');
    for (const o of p.options) assert.ok(fs.existsSync(path.join(ROOT, o.icon)), o.icon);
  }
  assert.equal(hero('duelist').role, 'Bruiser', 'Zora stays a Bruiser');
});

test('signatures are exclusive, loadouts differ, and same-class heroes get different menus', () => {
  const sigs = D.heroes.map(h => sigId(h.id));
  assert.equal(new Set(sigs).size, D.heroes.length);
  for (const sg of sigs) assert.ok(!G.common[sg], sg + ' is not a shared stat glyph');
  const sets = D.heroes.map(h => opts(h.id).slice().sort().join(','));
  assert.equal(new Set(sets).size, D.heroes.length, 'every loadout is different');
  // Tanks
  assert.ok(opts('taunt').includes('armor') && !opts('warden').includes('armor'));
  assert.ok(opts('warden').includes('matk') && !opts('taunt').includes('matk'));
  assert.equal(G.heroProfiles.taunt.signature.hook, 'taunt.duration'); assert.equal(G.heroProfiles.warden.signature.hook, 'barrier.amountScale');
  // Bruisers
  assert.deepEqual(G.heroProfiles.anvil.common.slice().sort(), ['armor', 'hp', 'patk']); assert.equal(G.heroProfiles.anvil.signature.ability, 'Drop the Anvil');
  assert.deepEqual(G.heroProfiles.duelist.common.slice().sort(), ['apen', 'crit', 'dodge']); assert.equal(G.heroProfiles.duelist.signature.ability, 'Thousand Cuts');
});

test('a profile whose role no longer matches the live hero is refused, not guessed', () => {
  const G2 = JSON.parse(JSON.stringify(G)); G2.heroProfiles.duelist.role = 'Mage';
  assert.equal(E.glyphProfile(hero('duelist'), G2), null);
  const s = richSave(); assert.equal(P.buyGlyph(s, 'duelist', 'crit', 0, D, G2).reason, 'not-this-hero');
  const G3 = JSON.parse(JSON.stringify(G)); G3.heroProfiles.taunt.signature.hook = 'nope.hook';
  assert.equal(E.glyphProfile(hero('taunt'), G3).sig.available, false);
  assert.equal(P.buyGlyph(s, 'taunt', 'gatehold', 0, D, G3).reason, 'unavailable', 'inert signature can not be bought');
  assert.equal(E.sigOf(hero('taunt'), { gatehold: 5 }, G3), null);
});

// ---- rank 0 parity -----------------------------------------------------------------------------
test('rank 0 / old saves: identical stats, Power inputs and seeded fights', () => {
  for (const h of D.heroes) for (const lv of [1, 7]) {
    const g = { prestige: 3, slots: { weapon: 'x', helm: 'y' } };
    assert.deepEqual(E.deriveStats(h, lv, D, g, {}), E.deriveStats(h, lv, D, g));
    assert.deepEqual(E.deriveStats(h, lv, D, g, P.glyphRanks(P.newSave(), h.id)), E.deriveStats(h, lv, D, g));
  }
  for (const L of [L1, L2]) {
    const a = E.createBattle({ lineup: L, palId: 'guard', seed: 9 }), b = E.createBattle({ lineup: L, palId: 'guard', seed: 9, glyphs: P.glyphsAll(P.newSave()) });
    for (let i = 0; i < 2000 && !a.over; i++) { E.autoUlts(a); E.autoUlts(b); E.step(a, 0.05); E.step(b, 0.05); }
    assert.deepEqual(b.events, a.events); assert.equal(b.winner, a.winner);
  }
  const old = Object.assign(P.newSave(), { gold: 500, heroes: { taunt: { level: 4, xp: 10, star: 2, slots: { helm: 'tank:helm:2' } } } });
  assert.deepEqual(P.glyphRanks(old, 'taunt'), {}); assert.equal(old.glyphs, undefined, 'nothing added until a purchase');
});

// ---- stat glyphs -------------------------------------------------------------------------------
test('stat glyphs: fractions add once on the post-level/gear value, flat ratings and crit points add, no compounding', () => {
  const g = { prestige: 2, slots: { armor: 'z' } }, cap = G.defaults.rankCap;
  const base = E.deriveStats(hero('taunt'), 6, D, g);
  const up = E.deriveStats(hero('taunt'), 6, D, g, { armor: cap, hp: 2, mdef: 1 });
  assert.equal(up.armor, Math.round(base.armor * (1 + G.common.armor.step * cap)));
  assert.equal(up.hp, Math.round(base.hp * (1 + G.common.hp.step * 2)));
  assert.equal(up.patk, base.patk); assert.equal(up.crit, base.crit);
  const z0 = E.deriveStats(hero('duelist'), 3, D), z = E.deriveStats(hero('duelist'), 3, D, null, { crit: 3, dodge: 5, apen: 4 });
  assert.equal(z.crit, Math.round((z0.crit + 3 * G.common.crit.step) * 10) / 10);
  assert.equal(z.dodge, z0.dodge + 5 * G.common.dodge.step); assert.equal(z.apen, z0.apen + 4 * G.common.apen.step);
  // someone else's glyph ids and over-cap ranks do nothing / clamp
  assert.deepEqual(E.deriveStats(hero('taunt'), 6, D, g, { matk: 5, crit: 5 }), base, 'not on Knight Reaver\'s menu');
  assert.deepEqual(E.deriveStats(hero('taunt'), 6, D, g, { armor: 99 }), E.deriveStats(hero('taunt'), 6, D, g, { armor: cap }));
});

test('a stat glyph changes the hero in actual combat (Story and Krylex alike)', () => {
  const gl = { taunt: { armor: 5, hp: 5 } };
  const a = E.createBattle({ lineup: L1, palId: 'guard', seed: 3 }), b = E.createBattle({ lineup: L1, palId: 'guard', seed: 3, glyphs: gl });
  const ta = a.heroes.find(h => h.id === 'taunt'), tb = b.heroes.find(h => h.id === 'taunt');
  assert.ok(tb.st.armor > ta.st.armor && tb.maxHp > ta.maxHp);
  for (const h of b.heroes) if (h.id !== 'taunt') assert.deepEqual(h.st, a.heroes.find(x => x.id === h.id).st, 'only the owner');
  const enc = C.encounter('ch02-m15', D);
  const sa = E.createBattle({ lineup: L1, palId: 'guard', seed: 3, encounter: enc }), sb = E.createBattle({ lineup: L1, palId: 'guard', seed: 3, encounter: enc, glyphs: gl });
  assert.ok(sb.heroes[0].maxHp > sa.heroes[0].maxHp, 'Story uses the same derivation');
  // fewer HP lost to the same hits
  let la = 0, lb = 0;
  for (let i = 0; i < 600 && !a.over && !b.over; i++) { E.step(a, 0.05); E.step(b, 0.05); }
  for (const ev of a.events) if (ev.type === 'dmg' && ev.target === 'taunt' && ev.dtype === 'phys') la += ev.amount + (ev.absorbed || 0);
  for (const ev of b.events) if (ev.type === 'dmg' && ev.target === 'taunt' && ev.dtype === 'phys') lb += ev.amount + (ev.absorbed || 0);
  assert.ok(lb < la, `physical damage taken ${lb} < ${la}`);
});

// ---- signatures in seeded combat ---------------------------------------------------------------
// Fire one ultimate in an otherwise identical seeded fight at rank 0 and at max rank.
function fireUlt(id, glyphs, prep, encounter) {
  const s = E.createBattle({ lineup: lineupOf(id), palId: 'guard', seed: 11, glyphs, encounter });
  for (let i = 0; i < 20; i++) E.step(s, 0.05);
  if (prep) prep(s);
  const h = s.heroes.find(x => x.id === id); h.energy = 100;
  const n0 = s.events.length; assert.ok(E.useUlt(s, s.heroes.indexOf(h)).ok);
  return { s, h, ev: s.events.slice(n0) };
}
const dmgOf = (ev, kind) => ev.filter(e => e.type === 'dmg' && (!kind || e.kind === kind) && !/^(taunt|warden|anvil|duelist|archer|hexer|healer|drummer|mage)$/.test(e.target)).reduce((a, e) => a + e.amount, 0);
const near = (a, b, tol = 0.012) => Math.abs(a / b - 1) <= tol;

test('each active signature changes only its own ability, by its data step, in seeded combat', () => {
  const cap = G.defaults.rankCap, step = id => G.heroProfiles[id].signature.step * cap;
  // Gatehold: taunt seconds
  let a = fireUlt('taunt'), b = fireUlt('taunt', maxed('taunt'));
  assert.ok(Math.abs(b.h.tauntT - a.h.tauntT - step('taunt')) < 1e-9);
  // Aegis Lattice: every shield from Hold the Line
  a = fireUlt('warden'); b = fireUlt('warden', maxed('warden'));
  assert.ok(near(b.s.heroes[0].shield, a.s.heroes[0].shield * (1 + step('warden'))));
  // Wardcrack: more damage into an active ward, nothing extra without one
  const ward = s => { s.boss.ward = { hp: 1e7, max: 1e7, t: 0 }; };
  a = fireUlt('anvil', null, ward); b = fireUlt('anvil', maxed('anvil'), ward);
  assert.ok(near(dmgOf(b.ev, 'ward'), dmgOf(a.ev, 'ward') * (1 + step('anvil'))), 'ward damage scaled');
  a = fireUlt('anvil'); b = fireUlt('anvil', maxed('anvil'));
  if (!a.s.boss.ward) assert.equal(dmgOf(b.ev), dmgOf(a.ev), 'no ward: identical hit');
  // Rift Finesse: a roll between 0.5 and 0.5 + bonus crits only at max rank
  const fixed = x => s => { s.rng = () => x; };
  a = fireUlt('duelist', null, fixed(0.5 + step('duelist') / 2)); b = fireUlt('duelist', maxed('duelist'), fixed(0.5 + step('duelist') / 2));
  assert.equal(a.ev.filter(e => e.type === 'dmg' && e.crit).length, 0); assert.equal(b.ev.filter(e => e.type === 'dmg' && e.crit).length, 3);
  // Lingering Latch: vulnerability seconds, same strength
  a = fireUlt('hexer'); b = fireUlt('hexer', maxed('hexer'));
  assert.ok(Math.abs(b.s.boss.hexT - a.s.boss.hexT - step('hexer')) < 1e-9); assert.equal(b.s.boss.hexVuln, a.s.boss.hexVuln);
  // Brimming Cup: Pond Blessing heals more
  const hurt = s => s.heroes.forEach(x => { x.hp = Math.round(x.maxHp * 0.3); });
  a = fireUlt('healer', null, hurt); b = fireUlt('healer', maxed('healer'), hurt);
  const healed = r => r.ev.filter(e => e.type === 'heal').reduce((t, e) => t + e.amount, 0);
  assert.ok(healed(a) > 0 && near(healed(b), healed(a) * (1 + step('healer'))));
  // Encore: attack buff lasts longer; energy granted is unchanged
  a = fireUlt('drummer'); b = fireUlt('drummer', maxed('drummer'));
  const other = r => r.s.heroes.find(x => x.id !== 'drummer');
  assert.ok(Math.abs(other(b).buffT - other(a).buffT - step('drummer')) < 1e-9); assert.equal(other(b).energy, other(a).energy); assert.equal(other(b).rallyUp, other(a).rallyUp);
  // Pearl Tide: the direct hit only; Undertow and control untouched
  a = fireUlt('mage'); b = fireUlt('mage', maxed('mage'));
  assert.ok(near(dmgOf(b.ev), dmgOf(a.ev) * (1 + step('mage')))); assert.equal(b.s.boss.underT, a.s.boss.underT); assert.equal(b.s.boss.stunT, a.s.boss.stunT);
  assert.equal(b.s.boss.tideLonger, a.s.boss.tideLonger, 'Mishi\'s control duration is not extended');
});

test('Pinpoint scales Rift Piercer only, and only Bowflex\'s', () => {
  const run = glyphs => {
    const s = E.createBattle({ lineup: L2, palId: 'guard', seed: 5, glyphs }), out = { piercer: 0, other: 0 };
    let cur = null;
    for (let i = 0; i < 1200 && !s.over; i++) {
      const n0 = s.events.length; E.step(s, 0.05);
      for (const e of s.events.slice(n0)) { if (e.type === 'skill' || e.type === 'attack' || e.type === 'ult') cur = e.source + ':' + (e.key || e.type);
        if (e.type === 'dmg' && cur && cur.startsWith('archer:') && !/^(anvil|archer|drummer|mage|healer)$/.test(e.target)) out[cur === 'archer:piercer' ? 'piercer' : 'other'] += e.amount; }
      if (out.piercer) break;
    }
    return out;
  };
  const a = run(), b = run(maxed('archer'));
  assert.ok(a.piercer > 0); assert.ok(near(b.piercer, a.piercer * (1 + 0.02 * G.defaults.rankCap), 0.03));
  assert.equal(b.other, a.other, 'his other attacks are untouched');
});

test('no hero carries another hero\'s signature, even from a tampered save', () => {
  const tampered = {}; for (const h of D.heroes) tampered[h.id] = Object.fromEntries(D.heroes.map(x => [sigId(x.id), 5]));
  for (const L of [L1, L2]) {
    const s = E.createBattle({ lineup: L, palId: 'guard', seed: 1, glyphs: tampered });
    for (const h of s.heroes) assert.equal(h.sig.id, sigId(h.id), h.id);
  }
  const sv = richSave(); for (const h of D.heroes) for (const x of D.heroes) if (x.id !== h.id) assert.equal(P.buyGlyph(sv, h.id, sigId(x.id), 0).reason, 'not-this-hero');
  sv.glyphs = tampered; assert.deepEqual(Object.keys(P.glyphRanks(sv, 'taunt')), ['gatehold']);
});

// ---- purchases ---------------------------------------------------------------------------------
test('purchases: unlock level, Gold cost per rank, cap, short Gold, double click, reload', () => {
  const C0 = G.defaults.suggestedUpgradeCost, U = G.defaults.ownerLevelBySocket;
  let s = richSave(1, 10000);
  const ids = opts('anvil');
  ids.forEach((id, k) => { const i = P.glyphInfo(s, 'anvil', id); assert.equal(i.unlock, U[k]); assert.equal(i.why, U[k] > 1 ? 'locked' : null); });
  assert.equal(P.buyGlyph(s, 'anvil', ids[0], 0).reason, 'locked');
  s.heroes.anvil.level = U[0];
  let r = P.buyGlyph(s, 'anvil', ids[0], 0); assert.ok(r.ok); assert.equal(r.save.gold, 10000 - C0[0]);
  assert.equal(s.gold, 10000, 'input untouched');
  const again = P.buyGlyph(r.save, 'anvil', ids[0], 0); assert.equal(again.reason, 'stale'); assert.equal(again.save, r.save, 'double click pays nothing');
  assert.equal(P.buyGlyph(r.save, 'anvil', ids[1], 0).reason, 'locked', 'socket 2 needs a higher level');
  s = r.save; for (let k = 1; k < G.defaults.rankCap; k++) { r = P.buyGlyph(s, 'anvil', ids[0], k); assert.ok(r.ok, k); s = r.save; }
  assert.equal(s.gold, 10000 - C0.reduce((a, b) => a + b, 0));
  const cap = P.buyGlyph(s, 'anvil', ids[0], G.defaults.rankCap); assert.equal(cap.reason, 'max-rank'); assert.equal(cap.save, s);
  const poor = Object.assign({}, s, { gold: C0[0] - 1 }); poor.heroes = Object.assign({}, s.heroes, { anvil: { level: 10, xp: 0 } });
  assert.equal(P.buyGlyph(poor, 'anvil', ids[1], 0).reason, 'no-gold'); assert.equal(P.buyGlyph(poor, 'anvil', ids[1], 0).save.gold, C0[0] - 1);
  for (const bad of [-50, NaN, 'lots', undefined]) assert.equal(P.buyGlyph(Object.assign({}, poor, { gold: bad }), 'anvil', ids[1], 0).reason, 'no-gold');
  const reloaded = JSON.parse(JSON.stringify(s)); assert.deepEqual(P.glyphRanks(reloaded, 'anvil'), { [ids[0]]: 5 });
  // nothing else moved: level, gear, marks, energy, inventory
  for (const k of ['inv', 'marks', 'sp', 'quests', 'story']) assert.deepEqual(s[k], richSave(1, 0)[k], k);
  assert.deepEqual(s.heroes.anvil, { level: U[0], xp: 0 }, 'level untouched');
});

test('Glyphs spend only Gold: no Energy, skill points, marks, items or quest payouts touched', () => {
  const s = Q.normalize(C.normalize(richSave(5, 1000), 0, D), D); s.marks = { hero: 7, pal: 3 }; s.sp = 11; s.inv = { 'tank:helm:1': 1 };
  const r = P.buyGlyph(s, 'taunt', 'hp', 0); assert.ok(r.ok);
  for (const k of ['marks', 'sp', 'inv', 'legacyInv', 'story', 'quests', 'palLevels']) assert.deepEqual(r.save[k], s[k], k);
  assert.equal(r.save.gold, 1000 - G.defaults.suggestedUpgradeCost[0]);
  const src = f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  assert.doesNotMatch(src('quests.js'), /glyph/i, 'quests never grant glyphs');
  assert.doesNotMatch(src('campaign.js'), /glyph/i, 'Story never drops glyphs');
});

test('the Glyphs tab preview uses the numbers the battle uses', () => {
  const st = id => E.deriveStats(hero(id), 1, D);
  const pv = (id, r) => E.sigPreview(hero(id), st(id), {}, r).value;
  for (const r of [0, G.defaults.rankCap]) {
    const g = r ? maxed : () => null;
    assert.ok(Math.abs(fireUlt('taunt', g('taunt')).h.tauntT - pv('taunt', r)) < 1e-9);
    assert.ok(Math.abs(fireUlt('hexer', g('hexer')).s.boss.hexT - pv('hexer', r)) < 1e-9);
    const dr = fireUlt('drummer', g('drummer')); assert.ok(Math.abs(dr.s.heroes.find(x => x.id !== 'drummer').buffT - pv('drummer', r)) < 1e-9);
    const w = fireUlt('warden', g('warden')); assert.equal(w.s.heroes.find(x => x.id === 'healer').shield, Math.round(w.s.heroes.find(x => x.id === 'warden').maxHp * 0.3 * (pv('warden', r) / (st('warden').hp * 0.3))));
  }
  assert.equal(E.sigPreview(hero('duelist'), st('duelist'), {}, 5).value, 0.5 + 0.005 * 5);
  assert.equal(E.sigPreview(hero('anvil'), st('anvil'), {}, 0).value, 1.5);
});
