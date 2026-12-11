const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const D = require('../src/data.js');
const SLOTS = D.gear.slots.map(s => s.id);
const seq = vals => { let i = 0; return () => vals[i++ % vals.length]; };

test('equip needs the class piece for the hero\'s current tier, and uses it up', () => {
  let s = P.newSave();
  assert.equal(P.equip(s, 'anvil', 'helm').reason, 'missing');
  s.inv = { 'bruiser:helm:2': 1 };
  assert.equal(P.equip(s, 'anvil', 'helm').reason, 'missing', 'a tier-2 helm does not fit a 1-star hero');
  s.inv = { 'bruiser:helm:1': 1 };
  const r = P.equip(s, 'anvil', 'helm');
  assert.ok(r.ok); assert.equal(r.save.inv['bruiser:helm:1'], undefined); assert.equal(P.gearOf(r.save, 'anvil').slots.helm, 'bruiser:helm:1');
  assert.equal(P.equip(r.save, 'anvil', 'helm').reason, 'filled');
});

test('prestige only with all six filled: +1 star, slots empty', () => {
  let s = P.newSave(); s.inv = {};
  for (const sl of SLOTS) s.inv['mage:' + sl + ':1'] = 1;
  for (const sl of SLOTS.slice(0, 5)) s = P.equip(s, 'mage', sl).save;
  assert.equal(P.prestige(s, 'mage').reason, 'not-full');
  s = P.equip(s, 'mage', SLOTS[5]).save;
  const r = P.prestige(s, 'mage');
  assert.ok(r.ok); assert.equal(r.prestige, 2); assert.deepEqual(P.gearOf(r.save, 'mage'), { prestige: 2, slots: {} });
});

test('stars and gear raise stats; no gear leaves stats as before', () => {
  const d = D.heroes.find(h => h.id === 'anvil');
  const base = E.deriveStats(d, 1, D), none = E.deriveStats(d, 1, D, { prestige: 1, slots: {} });
  assert.deepEqual(none, base);
  const helm = E.deriveStats(d, 1, D, { prestige: 1, slots: { helm: true, weapon: true, gloves: true } });
  assert.ok(helm.hp > base.hp && helm.patk > base.patk && helm.crit > base.crit);
  const star2 = E.deriveStats(d, 1, D, { prestige: 2, slots: {} });
  assert.ok(star2.hp > base.hp && star2.armor > base.armor);
});

test('a battle uses the gear it is given', () => {
  const lineup = [{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }];
  const a = E.createBattle({ lineup, palId: 'guard', seed: 1 });
  const b = E.createBattle({ lineup, palId: 'guard', seed: 1, gear: { taunt: { prestige: 3, slots: { helm: true } } } });
  assert.ok(b.heroes.find(h => h.id === 'taunt').maxHp > a.heroes.find(h => h.id === 'taunt').maxHp);
});

test('standalone Rift results pay XP and records, never gear, on a win or a loss', () => {
  const s = P.newSave(); s.inv = { 'tank:helm:1': 1 };
  const opts = { heroIds: ['anvil', 'mage'], key: 'k', time: 30, tier: 2, rng: seq([0.1, 0.5, 0.9]) };
  for (const win of [true, false]) {
    const r = P.applyResult(s, Object.assign({ win }, opts));
    assert.deepEqual(r.save.inv, s.inv); assert.equal(r.drops, undefined);
    assert.ok(r.gains.every(g => g.xp > 0)); assert.equal(r.save.records.k[win ? 'w' : 'l'], 1);
  }
  assert.equal(P.rollDrops, undefined, 'the old generic drop helper is gone');
});
