const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const D = require('../src/data.js');
const SLOTS = D.gear.slots.map(s => s.id);
const seq = vals => { let i = 0; return () => vals[i++ % vals.length]; };

test('equip needs the piece for the hero\'s current star, and uses it up', () => {
  let s = P.newSave();
  assert.equal(P.equip(s, 'anvil', 'helm').reason, 'missing');
  s.inv = { 'helm-2': 1 };
  assert.equal(P.equip(s, 'anvil', 'helm').reason, 'missing', 'a star-2 helm does not fit a star-1 hero');
  s.inv = { 'helm-1': 1 };
  const r = P.equip(s, 'anvil', 'helm');
  assert.ok(r.ok); assert.equal(r.save.inv['helm-1'], undefined); assert.equal(P.gearOf(r.save, 'anvil').slots.helm, true);
  assert.equal(P.equip(r.save, 'anvil', 'helm').reason, 'filled');
});

test('prestige only with all six filled: +1 star, slots empty', () => {
  let s = P.newSave(); s.inv = {};
  for (const sl of SLOTS) s.inv[sl + '-1'] = 1;
  for (const sl of SLOTS.slice(0, 5)) s = P.equip(s, 'mage', sl).save;
  assert.equal(P.prestige(s, 'mage').reason, 'not-full');
  s = P.equip(s, 'mage', SLOTS[5]).save;
  const r = P.prestige(s, 'mage');
  assert.ok(r.ok); assert.equal(r.star, 2); assert.deepEqual(P.gearOf(r.save, 'mage'), { star: 2, slots: {} });
});

test('stars and gear raise stats; no gear leaves stats as before', () => {
  const d = D.heroes.find(h => h.id === 'anvil');
  const base = E.deriveStats(d, 1, D), none = E.deriveStats(d, 1, D, { star: 1, slots: {} });
  assert.deepEqual(none, base);
  const helm = E.deriveStats(d, 1, D, { star: 1, slots: { helm: true, weapon: true, gloves: true } });
  assert.ok(helm.hp > base.hp && helm.patk > base.patk && helm.crit > base.crit);
  const star2 = E.deriveStats(d, 1, D, { star: 2, slots: {} });
  assert.ok(star2.hp > base.hp && star2.armor > base.armor);
});

test('a battle uses the gear it is given', () => {
  const lineup = [{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }];
  const a = E.createBattle({ lineup, palId: 'guard', seed: 1 });
  const b = E.createBattle({ lineup, palId: 'guard', seed: 1, gear: { taunt: { star: 3, slots: { helm: true } } } });
  assert.ok(b.heroes.find(h => h.id === 'taunt').maxHp > a.heroes.find(h => h.id === 'taunt').maxHp);
});

test('Rift results drop pieces the fighters still need, more on wins', () => {
  const s = P.newSave();
  const opts = { heroIds: ['anvil', 'mage'], key: 'k', time: 30, tier: 0 };
  const win = P.applyResult(s, Object.assign({ win: true, rng: seq([0.1, 0.5, 0.9]) }, opts));
  const loss = P.applyResult(s, Object.assign({ win: false, rng: seq([0.3]) }, opts));
  assert.equal(win.drops.length, D.gear.drops.win); assert.equal(loss.drops.length, D.gear.drops.loss);
  for (const it of win.drops) assert.match(it, /^(weapon|helm|armor|charm|gloves|boots)-1$/);
  assert.equal(Object.values(win.save.inv).reduce((a, b) => a + b, 0), D.gear.drops.win);
  assert.equal(new Set(win.drops).size, win.drops.length, 'no duplicate spares while someone still needs something');
  assert.equal(P.applyResult(s, Object.assign({ win: true }, opts)).drops.length, 0, 'no rng, no drops');
});
