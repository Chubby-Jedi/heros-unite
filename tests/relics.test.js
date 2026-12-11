// Relics: the manifest binds to live heroes (ids, roles, ult keys), the save rules (sparse ranks, owned + level + Gold,
// stale/double buys, junk inert), class relic stat math, every signature hook at rank 5 against the same seeded fight at
// rank 0, and that rank 0 / no relics / Arena leave fights exactly as they were.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const { starterSave } = require('./saves.js');
const SF = require('../src/soulforge.js');
const SC = require('../src/campaign.js');
const A = require('../src/arena.js');
const RL = require('../src/relics.js');

const ROOT = path.join(__dirname, '..');
const clone = x => JSON.parse(JSON.stringify(x));
const hero = id => D.heroes.find(h => h.id === id);
const L = s => s.map(x => { const [id, r] = x.split('@'); return { id, row: { F: 'front', M: 'middle', B: 'back' }[r] }; });
const ALL5 = id => { const p = E.relicProfile(hero(id)), o = {}; p.slots.forEach(r => { o[r.id] = 5; }); return o; };
function ownAll(s, levels, gold) {
  const n = clone(s), ids = D.heroes.map(h => h.id);
  n.souls = Object.assign({}, SF.soulsOf(n, D), { owned: ids.slice(), stars: Object.fromEntries(ids.map(id => [id, 1])) });
  for (const id in levels || {}) n.heroes[id] = { level: levels[id], xp: 0 };
  if (gold != null) n.gold = gold;
  return n;
}

// ---- Manifest --------------------------------------------------------------------------------------------
test('generated relics.js matches the JSON; all 26 art paths exist', () => {
  assert.deepEqual(RL, JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/relics/relic-rules.json'), 'utf8')));
  const paths = [RL.art.backdrop, ...Object.values(RL.signatures).map(s => s.icon), ...Object.values(RL.classRelics).flat().map(c => c.icon)];
  assert.equal(paths.length, 27); // 26 icons + the backdrop
  for (const p of paths) { assert.ok(!p.startsWith('/'), p); assert.ok(fs.existsSync(path.join(ROOT, p)), p); }
});
test('12 signatures: one per live hero, distinct icons, real ult keys and names, a known hook', () => {
  const sigs = Object.entries(RL.signatures);
  assert.equal(sigs.length, 12);
  assert.equal(new Set(sigs.map(([, s]) => s.icon)).size, 12);
  assert.equal(new Set(sigs.map(([, s]) => s.id)).size, 12);
  for (const [id, s] of sigs) {
    const d = hero(id); assert.ok(d, id);
    assert.equal(s.abilityTier, 'ult'); assert.equal(d.ult.key, s.abilityKey, id); assert.equal(d.ult.name, s.abilityName, id);
    assert.ok(E.RELIC_HOOKS[s.hook] && E.RELIC_HOOKS[s.hook].key === s.abilityKey, id + ' hook');
    assert.ok(E.RELIC_BASE[s.hook], id + ' preview');
    assert.equal(E.relicProfile(d).slots[0].available, true, id);
  }
  for (const d of D.heroes) assert.ok(RL.signatures[d.id], 'manifest covers ' + d.id);
});
test('7 live classes each give exactly slots 2 and 3 with real stat keys and operations', () => {
  const roles = [...new Set(D.heroes.map(h => h.role))].sort();
  assert.deepEqual(Object.keys(RL.classRelics).sort(), roles);
  assert.equal(roles.length, 7);
  for (const r of roles) {
    const c = RL.classRelics[r]; assert.equal(c.length, 2, r); assert.deepEqual(c.map(x => x.slot).sort(), [2, 3]);
    for (const x of c) { assert.ok(['hp', 'patk', 'matk', 'armor', 'mdef', 'apen', 'mpen', 'dodge', 'crit'].includes(x.stat), x.id); assert.ok(['scale', 'flat', 'points'].includes(x.operation), x.id); }
  }
});
test('profiles follow the live role: Zora is a Bruiser; the three Tanks share class relics, never signatures', () => {
  const p = id => E.relicProfile(hero(id)).slots.map(r => r.id);
  assert.equal(hero('duelist').role, 'Bruiser');
  assert.deepEqual(p('duelist'), ['sable-twins', 'anvilbound-folio', 'emberspun-wrap']);
  const tanks = ['taunt', 'warden', 'dockjaw'].map(p);
  for (const t of tanks) assert.deepEqual(t.slice(1), ['bastion-tablet', 'iron-oath']);
  assert.equal(new Set(tanks.map(t => t[0])).size, 3);
  assert.deepEqual(E.relicProfile(hero('taunt')).slots.map(r => r.kind), ['signature', 'lore', 'emblem']);
  assert.deepEqual(E.relicProfile(hero('mage')).slots.map(r => r.unlock), [3, 5, 7]);
});
test('no relics for Pals, bosses or a hero the manifest does not know; a changed ult makes the signature inert', () => {
  for (const p of D.pals) assert.equal(E.relicProfile(p), null, p.id);
  assert.equal(E.relicProfile(Object.assign({}, D.boss, { id: 'boss' })), null);
  assert.equal(E.relicProfile({ id: 'newcomer', role: 'Wizard', ult: { key: 'x', name: 'X' } }), null);
  const renamed = Object.assign({}, hero('mage'), { ult: Object.assign({}, hero('mage').ult, { name: 'Abyssal Wave' }) });
  const sig = E.relicProfile(renamed).slots[0];
  assert.equal(sig.available, false);
  assert.equal(E.relicSig(renamed, { 'abyssal-pearl': 5 }), null);
  const D2 = Object.assign({}, D, { heroes: D.heroes.map(h => h.id === 'mage' ? renamed : h) });
  const s = ownAll(P.newSave(), { mage: 10 }, 9999);
  assert.equal(P.buyRelic(s, 'mage', 'abyssal-pearl', 0, D2).reason, 'unavailable');
  assert.equal(P.buyRelic(s, 'mage', 'starfall-grimoire', 0, D2).ok, true, 'class relics still work');
});

// ---- Save rules -------------------------------------------------------------------------------------------
test('buy: owned + level + Gold; cost per rank 100/225/450/750/1100; one rank per call; stale and Rank 5 refused', () => {
  let s = ownAll(P.newSave(), { mage: 7 }, 10000); s.unrelated = { x: [1, 2] };
  const spent = [];
  for (let r = 0; r < 5; r++) { const x = P.buyRelic(s, 'mage', 'abyssal-pearl', r); assert.ok(x.ok, x.reason); spent.push(x.cost); assert.equal(x.rank, r + 1); s = x.save; }
  assert.deepEqual(spent, [100, 225, 450, 750, 1100]);
  assert.equal(s.gold, 10000 - 2625);
  assert.deepEqual(s.relics, { mage: { 'abyssal-pearl': 5 } });
  assert.equal(P.buyRelic(s, 'mage', 'abyssal-pearl', 5).reason, 'max-rank');
  assert.equal(P.buyRelic(s, 'mage', 'abyssal-pearl', 4).reason, 'stale');
  assert.deepEqual(s.unrelated, { x: [1, 2] });
  assert.deepEqual(s.souls, ownAll(P.newSave()).souls, 'Soul Stars untouched');
  assert.deepEqual(P.gearOf(s, 'mage'), P.gearOf(P.newSave(), 'mage'), 'Prestige untouched');
});
test('buy refusals change nothing: locked level, unowned, no Gold, another hero\'s signature, unknown ids', () => {
  const s = ownAll(P.newSave(), { mage: 4, taunt: 7 }, 150);
  const same = r => { assert.equal(r.ok, false); assert.equal(r.save, s); return r.reason; };
  assert.equal(same(P.buyRelic(s, 'mage', 'starfall-grimoire', 0)), 'locked');       // slot 2 needs level 5
  assert.equal(same(P.buyRelic(s, 'mage', 'abyssal-pearl', 1)), 'stale');
  assert.equal(same(P.buyRelic(s, 'taunt', 'abyssal-pearl', 0)), 'not-this-hero');   // Mishi's signature on Reaver
  assert.equal(same(P.buyRelic(s, 'taunt', 'starfall-grimoire', 0)), 'not-this-hero'); // a Mage relic on a Tank
  assert.equal(same(P.buyRelic(s, 'nobody', 'abyssal-pearl', 0)), 'no-such-hero');
  assert.ok(P.buyRelic(s, 'taunt', 'bastion-tablet', 0).ok, 'the same save can still buy a legal rank');
  const fresh = P.newSave(); fresh.gold = 5000; fresh.heroes.alice = { level: 9, xp: 0 };
  assert.equal(SF.owns(fresh, 'alice', D), false);
  assert.equal(P.buyRelic(fresh, 'alice', 'scarlet-spool', 0).reason, 'not-owned');
});
test('Gold: not enough is refused with the cost; exactly enough works', () => {
  const s = ownAll(P.newSave(), { taunt: 3 }, 99);
  const r = P.buyRelic(s, 'taunt', 'cinderjaw-buckle', 0); assert.equal(r.reason, 'no-gold'); assert.equal(r.info.cost, 100);
  assert.equal(P.buyRelic(Object.assign(clone(s), { gold: 100 }), 'taunt', 'cinderjaw-buckle', 0).save.gold, 0);
});
test('same-class heroes share items but not ranks', () => {
  let s = ownAll(P.newSave(), { taunt: 5, warden: 5 }, 1000);
  s = P.buyRelic(s, 'taunt', 'bastion-tablet', 0).save;
  assert.equal(P.relicRanks(s, 'taunt')['bastion-tablet'], 1);
  assert.equal(P.relicRanks(s, 'warden')['bastion-tablet'], undefined);
  assert.equal(P.relicInfo(s, 'warden', 'bastion-tablet').rank, 0);
});
test('old and malformed saves are inert; unknown and foreign ids do nothing; ranks over 5 are capped', () => {
  const old = ownAll(P.newSave(), { mage: 7 }); delete old.relics;
  assert.deepEqual(P.relicRanks(old, 'mage'), {});
  assert.deepEqual(P.relicsForBattle(old, D), {});
  for (const junk of [[], 'x', 7, null, { mage: 'x' }, { mage: [] }, { mage: { 'abyssal-pearl': -2, 'starfall-grimoire': 'NaN', 'cinderjaw-buckle': 5, foo: 3 } }]) {
    const s = Object.assign(clone(old), { relics: junk });
    assert.deepEqual(P.relicRanks(s, 'mage'), {}, JSON.stringify(junk));
  }
  const big = Object.assign(clone(old), { relics: { mage: { 'abyssal-pearl': 99 } } });
  assert.deepEqual(P.relicRanks(big, 'mage'), { 'abyssal-pearl': 5 });
  // a buy keeps another hero's raw entries exactly as stored
  const keep = Object.assign(clone(old), { gold: 500, relics: { ghost: { what: 1 }, mage: { foo: 2 } } });
  const r = P.buyRelic(keep, 'mage', 'abyssal-pearl', 0);
  assert.deepEqual(r.save.relics, { ghost: { what: 1 }, mage: { foo: 2, 'abyssal-pearl': 1 } });
  // load() of a stored save keeps relics; reload loses nothing
  const st = { v: null, getItem: () => st.v, setItem: (k, v) => { st.v = v; } };
  P.store(st, r.save);
  assert.deepEqual(P.load(st).relics, r.save.relics);
  assert.deepEqual(P.load(st).glyphs, r.save.glyphs);
});
test('battle input: owned heroes only', () => {
  const s = starterSave(); s.relics = { alice: { 'scarlet-spool': 3 }, taunt: { 'cinderjaw-buckle': 2 } };
  assert.deepEqual(P.relicsForBattle(s, D), { taunt: { 'cinderjaw-buckle': 2 } });
});

// ---- Class relic stats ---------------------------------------------------------------------------------
test('class relic math: scale once on the final stat, flat rating, crit points (percent), wearer only', () => {
  const gl = id => ({ [E.glyphProfile(hero(id)).common[0].id]: 3 }), gear = { prestige: 2, slots: { weapon: true } };
  const base = id => E.deriveStats(hero(id), 6, D, gear, gl(id));
  const withR = (id, r) => E.deriveStats(hero(id), 6, D, gear, gl(id), undefined, undefined, r);
  const t0 = base('taunt'), t5 = withR('taunt', { 'bastion-tablet': 5, 'iron-oath': 2 });
  assert.equal(t5.armor, Math.round(t0.armor * 1.04)); assert.equal(t5.hp, Math.round(t0.hp * 1.016));
  for (const k of ['patk', 'matk', 'mdef', 'apen', 'mpen', 'dodge', 'crit']) assert.equal(t5[k], t0[k], k);
  const a0 = base('archer'), a5 = withR('archer', { 'windtrail-journal': 5, 'farwind-lens': 5 });
  assert.equal(a5.apen, a0.apen + 10); assert.equal(a5.crit, Math.round((a0.crit + 2) * 100) / 100);
  const h0 = base('alice'), h5 = withR('alice', { 'hush-scroll': 3, 'gloam-shard': 4 });
  assert.equal(h5.mpen, h0.mpen + 6); assert.equal(h5.dodge, h0.dodge + 8);
  assert.deepEqual(withR('taunt', {}), t0);
  assert.deepEqual(withR('taunt', { 'starfall-grimoire': 5 }), t0, 'another class\'s relic is inert');
});

// ---- Fights ---------------------------------------------------------------------------------------------
const LINE = L(['taunt@F', 'anvil@F', 'duelist@M', 'hexer@B', 'healer@B']);
const LINE2 = L(['warden@F', 'dockjaw@F', 'archer@M', 'drummer@B', 'wickett@B']);
const LINE3 = L(['taunt@F', 'alice@M', 'mage@M', 'healer@B', 'wickett@B']);
const LV = Object.fromEntries(D.heroes.map(h => [h.id, 6]));
const play = (opts, n) => { const s = E.createBattle(Object.assign({ levels: LV, data: D, seed: 5, palId: 'guard' }, opts)); let k = 0; while (!s.over && k++ < (n || 9000)) { E.autoUlts(s, 'smart'); E.step(s, 0.05); } return s; };
const sum = s => JSON.stringify([s.winner, s.time, s.wave, s.events.length, s.heroes.map(h => [h.hp, h.maxHp, h.st]), s.stats]);
test('rank 0, missing ranks, junk and other heroes\' relics leave seeded Story (3 waves) and Rift fights identical', () => {
  const enc = SC.encounter('ch03-m15', D);
  for (const lu of [LINE, LINE2, LINE3]) for (const o of [{ tier: 1 }, { encounter: enc }]) {
    const base = sum(play(Object.assign({ lineup: lu }, o)));
    for (const relics of [{}, { taunt: {} }, { taunt: { 'cinderjaw-buckle': 0, 'bastion-tablet': 0 } }, { taunt: { 'abyssal-pearl': 5, junk: 9 }, ghost: { x: 1 } }])
      assert.equal(sum(play(Object.assign({ lineup: lu, relics }, o))), base, JSON.stringify(relics));
  }
});
test('relics never relatch: max HP and stats fixed for the whole three-wave mission', () => {
  const relics = { taunt: ALL5('taunt'), healer: ALL5('healer') };
  const s = E.createBattle({ lineup: LINE, palId: 'guard', levels: LV, data: D, seed: 3, encounter: SC.encounter('ch02-m15', D), relics });
  const start = s.heroes.map(h => [h.maxHp, JSON.stringify(h.st)]);
  let waves = new Set([s.wave]);
  for (let k = 0; k < 9000 && !s.over; k++) { E.autoUlts(s, 'smart'); E.step(s, 0.05); waves.add(s.wave); assert.deepEqual(s.heroes.map(h => [h.maxHp, JSON.stringify(h.st)]), start); }
  assert.ok(waves.size >= 2, 'reached a later wave');
  const base = E.deriveStats(hero('taunt'), 6, D, undefined, undefined, undefined, undefined, relics.taunt);
  assert.equal(s.heroes.find(h => h.id === 'taunt').st.armor, base.armor, 'battle uses the same stats as the page');
});

// Same seed, same actions, rank 0 vs rank 5: everything matches until the relic's one change.
function twin(opts, act) {
  const mk = rk => { const s = E.createBattle(Object.assign({ levels: LV, data: D, seed: 9, palId: 'guard', tier: 0 }, opts, { relics: rk })); return s; };
  const a = mk({}), b = mk(opts.relics5);
  act(a); act(b);
  return [a, b];
}
const ultNow = (s, id) => { const h = s.heroes.find(x => x.id === id); h.energy = 100; const r = E.useUlt(s, h.slot); assert.ok(r.ok, id + ' ' + r.reason); return h; };
const dmgFrom = (s, from) => s.events.filter(e => e.type === 'dmg' && e.kind === 'big').map(e => e.amount); // ult hits
const near = (x, y, msg) => assert.ok(Math.abs(x - y) <= 1, `${msg}: ${x} vs ${y}`);
test('hooks: Foundry Heart, Sable Twins, Nightfletch Bracer scale only their hit, no extra packets', () => {
  let [a, b] = twin({ lineup: LINE, relics5: { anvil: ALL5('anvil') } }, s => ultNow(s, 'anvil'));
  let x = dmgFrom(a), y = dmgFrom(b); assert.equal(x.length, 1); assert.equal(y.length, 1);
  const anvil = s => s.heroes.find(h => h.id === 'anvil');
  const k = E.deriveStats(hero('anvil'), 6, D, undefined, undefined, undefined, undefined, ALL5('anvil')).patk / anvil(a).st.patk; // Anvilbound Folio also lifts patk
  near(y[0], Math.round(x[0] * k * 1.06), 'smash');
  [a, b] = twin({ lineup: LINE, relics5: { duelist: { 'sable-twins': 5 } } }, s => ultNow(s, 'duelist'));
  x = dmgFrom(a); y = dmgFrom(b); assert.equal(x.length, 3); assert.equal(y.length, 3);
  assert.equal(y[0], x[0]); assert.equal(y[1], x[1]); near(y[2], Math.round(x[2] * 1.15), 'third cut');
  [a, b] = twin({ lineup: LINE2, relics5: { archer: { 'nightfletch-bracer': 5 } } }, s => ultNow(s, 'archer'));
  x = dmgFrom(a); y = dmgFrom(b); assert.equal(x.length, 5); assert.equal(y.length, 5);
  assert.deepEqual(y.slice(0, 4), x.slice(0, 4)); near(y[4], Math.round(x[4] * 1.15), 'fifth arrow');
  assert.equal(a.rng(), b.rng(), 'same RNG position afterwards');
});
test('hooks: Watcher\'s Locket adds points under the cap; Rallyhide Drum adds points; durations untouched', () => {
  let [a, b] = twin({ lineup: LINE, relics5: { hexer: { 'watchers-locket': 5 } } }, s => ultNow(s, 'hexer'));
  near(Math.round((b.boss.hexVuln - a.boss.hexVuln) * 1000), 25, 'hexVuln +2.5 points'); assert.equal(b.boss.hexT, a.boss.hexT);
  const capped = Object.assign({}, D, { skills: Object.assign({}, D.skills, { caps: Object.assign({}, D.skills.caps, { hexVuln: D.tuning.hexVuln }) }) });
  [a, b] = twin({ lineup: LINE, data: capped, relics5: { hexer: { 'watchers-locket': 5 } } }, s => ultNow(s, 'hexer'));
  assert.equal(b.boss.hexVuln, capped.skills.caps.hexVuln); assert.equal(a.boss.hexVuln, b.boss.hexVuln);
  [a, b] = twin({ lineup: LINE2, relics5: { drummer: { 'rallyhide-drum': 5 } } }, s => ultNow(s, 'drummer'));
  for (const h of a.heroes) { const g = b.heroes.find(x => x.id === h.id); near(Math.round((g.rallyUp - h.rallyUp) * 1000), 25, 'rallyUp'); assert.equal(g.buffT, h.buffT); assert.equal(g.energy, h.energy); }
});
test('hooks: window timers at rank 5: +0.8s Hexglass Lens, +1s Abyssal Pearl, Everwick Lantern, Tidegate Hinge)', () => {
  let [a, b] = twin({ lineup: LINE2, relics5: { warden: { 'hexglass-lens': 5 } } }, s => { s.heroes[4].shield = 50; s.heroes[4].shieldT = 10; ultNow(s, 'warden'); });
  for (let i = 0; i < 4; i++) { assert.equal(a.heroes[i].shieldT, 3); assert.equal(b.heroes[i].shieldT, 3.8); assert.equal(a.heroes[i].shield, b.heroes[i].shield); }
  assert.equal(a.heroes[4].shieldT, 10); assert.equal(b.heroes[4].shieldT, 10, 'a longer unrelated shield keeps its timer');
  [a, b] = twin({ lineup: LINE3, relics5: { mage: { 'abyssal-pearl': 5 } } }, s => ultNow(s, 'mage'));
  assert.equal(b.boss.tideT - a.boss.tideT, 1); assert.equal(a.boss.tideT, hero('mage').ult.secs);
  assert.equal(b.boss.underT, a.boss.underT); assert.equal(b.boss.tideLonger, a.boss.tideLonger);
  [a, b] = twin({ lineup: LINE2, relics5: { wickett: { 'everwick-lantern': 5 } } }, s => ultNow(s, 'wickett'));
  const lt = s => s.heroes.find(h => h.lightT > 0).lightT; assert.equal(lt(b) - lt(a), 1);
  [a, b] = twin({ lineup: LINE2, relics5: { dockjaw: { 'tidegate-hinge': 5 } } }, s => ultNow(s, 'dockjaw'));
  const dj = s => s.heroes.find(h => h.id === 'dockjaw').hatchT; assert.equal(dj(b) - dj(a), 1);
});
test('hook: Pondkeeper\'s Cup scales only the lowest-HP ally\'s heal (tie: earlier slot), no extra heal packet', () => {
  const hurt = s => { s.heroes.forEach((h, i) => { h.maxHp = 4000; h.hp = i === 2 || i === 1 ? 800 : 2000; }); ultNow(s, 'healer'); }; // slots 1 and 2 tie exactly
  const [a, b] = twin({ lineup: LINE, relics5: { healer: { 'pondkeepers-cup': 5 } } }, hurt);
  const heals = s => s.events.filter(e => e.type === 'heal').map(e => [e.target, e.amount]);
  const x = heals(a), y = heals(b); assert.equal(x.length, y.length);
  const lo = a.heroes[1].id; // slots 1 and 2 tie at 20%: the earlier slot gets it
  for (let i = 0; i < x.length; i++) { if (x[i][0] === lo) near(y[i][1], Math.round(x[i][1] * 1.15), 'lowest'); else assert.deepEqual(y[i], x[i]); }
});
test('hook: Cinderjaw Buckle trims direct hits into a taunting Reaver by 4%; taunt length unchanged', () => {
  const [a, b] = twin({ lineup: LINE, relics5: { taunt: { 'cinderjaw-buckle': 5 } } }, s => ultNow(s, 'taunt'));
  assert.equal(a.heroes[0].tauntT, b.heroes[0].tauntT);
  const first = s => { for (let k = 0; k < 400; k++) { E.step(s, 0.05); const e = s.events.find(x => x.type === 'dmg' && x.target === 'taunt' && (x.amount + (x.absorbed || 0)) > 0); if (e) return e.amount + (e.absorbed || 0); } return null; };
  const x = first(a), y = first(b); assert.ok(x > 0);
  near(y, Math.round(x * 0.96), 'taunting hit');
});
test('hook: Scarlet Spool raises the redirected share 0.60 -> 0.75 (capped at 1.0), using the emitting Alice', () => {
  const e = SC.encounter('ch01-m01', D), two = { id: 'x', name: 'x', kind: 'normal', waves: [e.waves[1]], waveSecs: e.waveSecs, transitionSecs: 0 };
  const [a, b] = twin({ lineup: LINE3, encounter: two, relics5: { alice: { 'scarlet-spool': 5 } } }, s => ultNow(s, 'alice'));
  const forced = s => { for (let k = 0; k < 400; k++) { E.step(s, 0.05); const ev = s.events.filter(x => x.type === 'dmg' && x.forced); if (ev.length) return ev.reduce((t, x) => t + x.amount, 0); } return null; };
  const x = forced(a), y = forced(b); assert.ok(x > 0);
  near(y, Math.round(x * 0.75 / 0.6), 'redirect share');
  const big = clone(hero('alice')); big.ult.mult = 0.98;
  assert.equal(E.relicPreview(big, null, {}, 5).value, 1);
});
test('preview numbers come from the same formulas as the casts', () => {
  const st = E.deriveStats(hero('mage'), 6, D);
  assert.equal(E.relicPreview(hero('mage'), st, {}, 0).value, hero('mage').ult.secs);
  assert.equal(E.relicPreview(hero('mage'), st, {}, 5).value, hero('mage').ult.secs + 1);
  assert.equal(E.relicPreview(hero('taunt'), st, {}, 5).value, 1 - 0.04);
  assert.equal(E.relicPreview(hero('hexer'), st, {}, 2).value, D.tuning.hexVuln + 0.01);
});

// ---- Off where it should be off -------------------------------------------------------------------------
test('Arena and Armies ignore relics: same fight with or without saved ranks', () => {
  const s0 = ownAll(P.newSave(), LV, 0), s5 = clone(s0);
  s5.relics = Object.fromEntries(D.heroes.map(h => [h.id, ALL5(h.id)]));
  const team = { lineup: LINE, palId: 'guard', palBond: null }, foe = A.PRACTICE_SETS[0][0];
  const run = s => A.summary(A.simulate({ seed: 4, attack: A.playerTeam(s, team, D), defense: A.rivalTeam(foe) }));
  assert.deepEqual(run(s5), run(s0));
  assert.deepEqual(A.playerTeam(s5, team, D), A.playerTeam(s0, team, D));
});
