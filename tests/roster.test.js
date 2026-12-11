// Roster expansion (Wickett, Dockjaw, Alice, Jakob, Sizzle): deterministic rule checks on the real engine.
// Fights are frozen (no one acts) and single actions are forced, so each test sees exactly one event.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const C = require('../src/campaign.js');
const Q = require('../src/quests.js');

const hero = id => D.heroes.find(h => h.id === id);
const foe = (eid, o) => Object.assign({ eid, name: eid, hp: 50000, patk: 400, matk: 400, armor: 100, mdef: 100, aspd: 2, dmg: 'phys', targets: 'front', level: 1 }, o);
const enc = (waves, o) => Object.assign({ id: 'test', name: 'Test', kind: 'normal', waveSecs: 999, transitionSecs: 2, waves: waves.map(enemies => ({ enemies })) }, o);
const LINE = [{ id: 'dockjaw', row: 'front' }, { id: 'taunt', row: 'front' }, { id: 'alice', row: 'middle' }, { id: 'wickett', row: 'back' }, { id: 'healer', row: 'back' }];
function battle(o) {
  const s = E.createBattle(Object.assign({ lineup: LINE, palId: 'guard', seed: 5 }, o));
  freeze(s); return s;
}
// nobody acts on their own: no basics, skills, bolts, wards or marks (tests force what they need)
function freeze(s) {
  for (const h of s.heroes) { h.atkTimer = 1e9; h.cd.green = 1e9; h.cd.blue = 1e9; }
  for (const e of s.enemies) { e.atkTimer = 1e9; e.boltT = Infinity; e.nextWard = 99; e.nextMark = 99; e.healT = Infinity; }
}
const H = (s, id) => s.heroes.find(h => h.id === id);
const ult = (s, id) => { const h = H(s, id); h.energy = 100; return E.useUlt(s, h.slot); };
function foeSwing(s, e, keep) { e.atkTimer = 0.001; E.step(s, 0.01); if (!keep) e.atkTimer = 1e9; } // one swing, then frozen again
const evs = (s, f) => s.events.filter(f);

// ---- data, ids and the rest of the roster -----------------------------------------------------
test('ids: three heroes and two Pals, no reuse, Pals never in hero selection', () => {
  for (const id of ['wickett', 'dockjaw', 'alice']) assert.ok(hero(id), id);
  assert.deepEqual([hero('wickett').role, hero('dockjaw').role, hero('alice').role], ['Healer', 'Tank', 'Disruptor']);
  for (const id of ['jakob', 'sizzle']) { assert.ok(D.pals.find(p => p.id === id), id); assert.equal(hero(id), undefined, id + ' is not a hero'); }
  const ids = D.heroes.map(h => h.id).concat(D.pals.map(p => p.id));
  assert.equal(new Set(ids).size, ids.length, 'no id shared between heroes and Pals');
  for (const id of ['wickett', 'dockjaw', 'alice']) assert.ok(hero(id).passive, id + ' keeps its passive (shown under the ultimate)');
  for (const h of D.heroes) assert.deepEqual(E.tiersOf(h), E.ALL_TIERS, h.id + ' has all four tiers');
  assert.equal(E.validateLineup([{ id: 'jakob', row: 'front' }], 'guard').ok, false, 'a Pal can not stand in a lineup');
});

test('old saves load: no new fields needed, new heroes start at level 1, Pal training refuses bonded Pals', () => {
  const old = { heroes: { taunt: { level: 6, xp: 3 } }, lastLineup: [{ id: 'taunt', row: 'front' }], lastPal: 'spark', records: {}, sp: 5, gold: 40, gearV: 2, inv: {}, legacyInv: {}, marks: { hero: 1, pal: 9 }, palLevels: { spark: 3 } };
  const store = { getItem: () => JSON.stringify(old), setItem() {} };
  const s = P.load(store);
  assert.equal(s.heroes.taunt.level, 6); assert.equal(P.heroProgress(s, 'wickett').level, 1); assert.equal(P.palLevel(s, 'spark'), 3);
  assert.equal(P.trainPal(s, 'jakob').reason, 'nothing-to-train'); assert.equal(P.marksOf(s).pal, 9, 'no marks spent');
  for (const t of ['gray', 'green', 'blue', 'ult']) assert.equal(P.skillLevel(s, 'alice', t), 1, 'a missing tier starts at level 1');
  assert.ok(P.upgradeSkill(Object.assign({}, s, { sp: 5 }), 'alice', 'green').ok);
  assert.ok(P.upgradeSkill(Object.assign({}, s, { sp: 5 }), 'alice', 'ult').ok);
});

test('quest board is unchanged by the new heroes and Pals (same tracks, same targets)', () => {
  const NEW = ['wickett', 'dockjaw', 'alice', 'jakob', 'sizzle'];
  const D0 = Object.assign({}, D, { heroes: D.heroes.filter(h => !NEW.includes(h.id)), pals: D.pals.filter(p => !NEW.includes(p.id)) });
  const env = { story: { missionIds: ['ch01-m01', 'ch01-m15'], kindOf: id => (id.endsWith('15') ? 'mini1' : 'normal') } };
  const show = d => Q.tracksFor(d, env).tracks.map(t => [t.id, t.role || '', JSON.stringify(t.targets)]);
  assert.deepEqual(show(D), show(D0));
});

// ---- Wickett ----------------------------------------------------------------------------------
test('Keep the Light: marks the lowest HP %, heals 20% max HP after a survived hit, once, capped to missing HP', () => {
  const s = battle({ encounter: enc([[foe('a', { targets: 'lowest' })]]) });
  const w = H(s, 'wickett'), k = H(s, 'healer');
  k.hp = Math.round(k.maxHp * 0.5); w.hp = Math.round(w.maxHp * 0.5) + 1; // Kissamee is lowest by a hair
  assert.ok(ult(s, 'wickett').ok);
  assert.equal(k.lightT, D.heroes.find(h => h.id === 'wickett').ult.secs); assert.equal(k.lightBy, 'wickett');
  assert.equal(k.hp, Math.round(k.maxHp * 0.5), 'no heal on cast');
  const before = k.hp; foeSwing(s, s.enemies[0]);
  const hit = evs(s, e => e.type === 'dmg' && e.target === 'healer')[0], heal = evs(s, e => e.type === 'heal' && e.target === 'healer')[0];
  assert.ok(hit.amount > 0 && k.alive);
  assert.equal(heal.amount, Math.round(Math.min(k.maxHp - (before - hit.amount), k.maxHp * 0.2)), '20% of max HP, capped to missing');
  assert.equal(k.lightT, 0, 'spent');
  s.events.length = 0; foeSwing(s, s.enemies[0]);
  assert.equal(evs(s, e => e.type === 'heal').length, 0, 'second hit: no heal');
});

test('Keep the Light: a tie goes to the earlier slot; recasting moves the mark (no stacking)', () => {
  const s = battle({ encounter: enc([[foe('a')]]) });
  for (const h of s.heroes) h.hp = h.maxHp * 0.6;
  ult(s, 'wickett');
  assert.equal(s.heroes.filter(h => h.lightT > 0).map(h => h.id).join(), s.heroes[0].id, 'stable roster order');
  H(s, 'alice').hp = 1; ult(s, 'wickett');
  assert.deepEqual(s.heroes.filter(h => h.lightT > 0).map(h => h.id), ['alice'], 'one mark, moved');
});

test('Keep the Light: no heal on a lethal hit, a fully absorbed hit, a dodge, or burn; Spare Wick only on a clean expiry', () => {
  // lethal: spent, no heal, no Spare Wick later
  let s = battle({ encounter: enc([[foe('a', { targets: 'lowest', patk: 99999 })]]) });
  let k = H(s, 'healer'); k.hp = 5; ult(s, 'wickett'); foeSwing(s, s.enemies[0]);
  assert.equal(k.alive, false); assert.equal(evs(s, e => e.type === 'heal').length, 0); assert.equal(H(s, 'wickett').spareUsed, false);
  // absorbed by a shield: mark stays
  s = battle({ encounter: enc([[foe('a', { targets: 'lowest' })]]) });
  k = H(s, 'healer'); k.hp = Math.round(k.maxHp * 0.3); ult(s, 'wickett'); k.shield = 1e6; k.shieldT = 99;
  foeSwing(s, s.enemies[0]);
  assert.ok(evs(s, e => e.type === 'dmg' && e.target === 'healer' && e.absorbed > 0 && e.amount === 0).length === 1);
  assert.ok(k.lightT > 0, 'fully absorbed: not spent'); assert.equal(evs(s, e => e.type === 'heal').length, 0);
  // burn ticks never spend it
  k.shield = 0; k.burnT = 3; k.burnDps = 30; s.events.length = 0;
  for (let i = 0; i < 20; i++) E.step(s, 0.05);
  assert.ok(k.lightT > 0 && k.hp < Math.round(k.maxHp * 0.3), 'burned, still marked');
  // runs out unused on a living target: Spare Wick heals 5%, once per battle
  k.burnT = 0; s.events.length = 0;
  for (let i = 0; i < 120 && k.lightT > 0; i++) E.step(s, 0.05);
  const sw = evs(s, e => e.type === 'fx' && e.fx === 'spare-wick');
  assert.equal(sw.length, 1); assert.equal(sw[0].amount, Math.round(k.maxHp * 0.05));
  ult(s, 'wickett'); s.events.length = 0; for (let i = 0; i < 120 && s.heroes.some(h => h.lightT > 0); i++) E.step(s, 0.05);
  assert.equal(evs(s, e => e.fx === 'spare-wick').length, 0, 'Spare Wick is once per battle');
});

test('Keep the Light: wave teardown clears it with no heal and no Spare Wick', () => {
  const s = battle({ encounter: enc([[foe('a', { hp: 10 })], [foe('b')]]) });
  const k = H(s, 'healer'); k.hp = 100; ult(s, 'wickett');
  const a = H(s, 'alice'); a.atkTimer = 0.001; E.step(s, 0.01); // Alice's basic kills the only foe
  assert.ok(s.transition > 0, 'wave cleared');
  assert.equal(k.lightT, 0); assert.equal(H(s, 'wickett').spareUsed, false);
  for (let i = 0; i < 60; i++) E.step(s, 0.05);
  assert.equal(s.wave, 2); assert.equal(evs(s, e => e.type === 'heal' || e.fx === 'spare-wick').length, 0);
});

// ---- Dockjaw ----------------------------------------------------------------------------------
test('Hatch Guard: intercepts one single-target hit on a back-row ally; only Dockjaw takes damage, at 80%', () => {
  const s = battle({ encounter: enc([[foe('a', { targets: 'back' })]]) });
  const dj = H(s, 'dockjaw'); assert.ok(ult(s, 'dockjaw').ok); assert.equal(dj.hatchT, 4);
  const hpBefore = s.heroes.map(h => h.hp);
  foeSwing(s, s.enemies[0]);
  const dmg = evs(s, e => e.type === 'dmg');
  assert.equal(dmg.length, 1, 'one damage resolution'); assert.equal(dmg[0].target, 'dockjaw');
  s.heroes.forEach((h, i) => { if (h !== dj) assert.equal(h.hp, hpBefore[i], h.id + ' untouched'); });
  assert.equal(dj.hatchT, 0, 'consumed');
  // the hit itself: 400 x 0.8 through his armor, variance +-10%, and no Hard Shell (the charge was spent first)
  const m = 600 / (600 + dj.st.armor), lo = Math.floor(400 * 0.8 * 0.9 * m), hi = Math.ceil(400 * 0.8 * 1.1 * m);
  assert.ok(dmg[0].amount >= lo && dmg[0].amount <= hi, `${dmg[0].amount} in [${lo}, ${hi}]`);
  s.events.length = 0; foeSwing(s, s.enemies[0]);
  assert.notEqual(evs(s, e => e.type === 'dmg')[0].target, 'dockjaw', 'the next hit is not intercepted');
});

test('Hatch Guard ignores area hits, multi-target bolts, front-row targets and Dockjaw himself; dead Dockjaw guards no one', () => {
  const W = { times: [0], amount: 100, duration: 0.01, staggerSecs: 1, staggerVuln: 0, blastDmg: 300, burnDps: 0, burnSecs: 0 };
  let s = battle({ encounter: enc([[foe('a', { ward: W })]]) });
  ult(s, 'dockjaw'); s.enemies[0].nextWard = 0;
  for (let i = 0; i < 4; i++) E.step(s, 0.01);
  assert.ok(evs(s, e => e.kind === 'blast').length >= 4, 'the ward blast hit everyone');
  assert.equal(evs(s, e => e.fx === 'hatch').length, 0, 'area blast not intercepted'); assert.ok(H(s, 'dockjaw').hatchT > 0);
  s = battle({ encounter: enc([[foe('a', { bolt: { first: 0, every: 99, mult: 1, targets: 2 } })]]) });
  ult(s, 'dockjaw'); s.enemies[0].boltT = 0; E.step(s, 0.01);
  assert.equal(evs(s, e => e.kind === 'bolt').length, 2); assert.equal(evs(s, e => e.fx === 'hatch').length, 0, 'two-target bolt not intercepted');
  s = battle({ encounter: enc([[foe('a', { targets: 'front' })]]) });
  ult(s, 'dockjaw'); foeSwing(s, s.enemies[0]);
  assert.equal(evs(s, e => e.fx === 'hatch').length, 0, 'front-row target is not in his rows'); assert.ok(H(s, 'dockjaw').hatchT > 0);
  s = battle({ encounter: enc([[foe('a', { bolt: { first: 0, every: 99, mult: 1, targets: 1 } })]]) });
  ult(s, 'dockjaw'); H(s, 'dockjaw').hp = 0; H(s, 'dockjaw').alive = false; H(s, 'dockjaw').hatchT = 4; s.enemies[0].boltT = 0; E.step(s, 0.01);
  assert.equal(evs(s, e => e.fx === 'hatch').length, 0, 'a fallen Dockjaw intercepts nothing');
});

test('Hatch Guard takes the Crushing Slam for a back-row hero, once, with no chaining', () => {
  const s = battle({ encounter: enc([[foe('a', { mark: { times: [0], windup: 0.05, slamDmg: 1000 } })]]) });
  H(s, 'wickett').hp = H(s, 'wickett').maxHp * 0.5; // the slam picks the most hurt hero outside the front row
  ult(s, 'dockjaw'); s.enemies[0].nextMark = 0;
  for (let i = 0; i < 10; i++) E.step(s, 0.01);
  const slamHits = evs(s, e => e.type === 'dmg' && e.kind === 'slam');
  assert.equal(slamHits.length, 1); assert.equal(slamHits[0].target, 'dockjaw');
  assert.ok(s.timeline.some(t => t.type === 'slam' && /Hatch Guard/.test(t.text)));
});

test('Hard Shell: 10% less physical damage only while the charge waits; never on top of the moved hit', () => {
  const run = charge => { const s = battle({ encounter: enc([[foe('a', { targets: 'front' })]]), seed: 3, lineup: [{ id: 'dockjaw', row: 'front' }, { id: 'alice', row: 'middle' }, { id: 'archer', row: 'middle' }, { id: 'wickett', row: 'back' }, { id: 'healer', row: 'back' }] });
    if (charge) ult(s, 'dockjaw'); foeSwing(s, s.enemies[0]); return evs(s, e => e.type === 'dmg' && e.target === 'dockjaw')[0].amount; };
  const plain = run(false), shell = run(true);
  assert.ok(Math.abs(shell - Math.round(plain * 0.9)) <= 1, `${shell} ~ 0.9 x ${plain}`);
});

// ---- Alice ------------------------------------------------------------------------------------
test('Pull the Strings: marks the strongest non-boss basic, redirects one basic into the nearest other foe at 60%', () => {
  const s = battle({ encounter: enc([[foe('a', { patk: 300 }), foe('b', { patk: 700, armor: 0 }), foe('c', { patk: 500, armor: 0 })]]) });
  const hpBefore = s.heroes.map(h => h.hp);
  assert.ok(ult(s, 'alice').ok);
  const b = s.enemies[1]; assert.equal(b.strBy, 'alice'); assert.equal(b.strT, 5);
  foeSwing(s, b);
  const dmg = evs(s, e => e.type === 'dmg');
  assert.equal(dmg.length, 1, 'exactly one damage resolution'); assert.equal(dmg[0].target, 'a', 'nearest other foe, earlier slot on a tie');
  assert.ok(dmg[0].forced);
  s.heroes.forEach((h, i) => assert.equal(h.hp, hpBefore[i], h.id + ' took nothing'));
  const m = 600 / 700, lo = Math.floor(700 * 0.6 * 0.9 * m), hi = Math.ceil(700 * 0.6 * 1.1 * m);
  assert.ok(dmg[0].amount >= lo && dmg[0].amount <= hi, `${dmg[0].amount} in [${lo}, ${hi}] (recipient's defenses)`);
  assert.equal(b.strT, 0, 'consumed'); assert.equal(s.stats.alice.dmg, dmg[0].amount, 'credited to Alice');
  assert.ok(b.threadT > 0 && b.threadSlow === 0.15, 'Loose Thread on the marked attacker');
});

test('Pull the Strings: bosses and control-immune foes cannot be marked; no target keeps the energy (Krylex)', () => {
  const s = battle({ tier: 0 }); // standalone Krylex: the only foe is a boss
  const a = H(s, 'alice'); a.energy = 100;
  const r = E.useUlt(s, a.slot);
  assert.equal(r.ok, false); assert.equal(r.reason, 'no-target'); assert.equal(a.energy, 100);
  const s2 = battle({ encounter: enc([[foe('a', { controlImmune: true }), Object.assign(foe('boss1'), { boss: true })]]) });
  assert.equal(ult(s2, 'alice').reason, 'no-target');
});

test('Pull the Strings: with no other foe at impact the basic lands normally and the mark is spent', () => {
  const s = battle({ encounter: enc([[foe('a', { targets: 'front' }), foe('b', { hp: 1 })]]) });
  ult(s, 'alice'); const a = s.enemies[0]; assert.equal(a.strBy, 'alice');
  s.enemies[1].alive = false; s.enemies[1].hp = 0;
  foeSwing(s, a);
  const dmg = evs(s, e => e.type === 'dmg');
  assert.equal(dmg.length, 1); assert.ok(['dockjaw', 'taunt'].includes(dmg[0].target), 'hit a hero as normal'); assert.equal(a.strT, 0);
  assert.equal(a.threadT, 0, 'no Loose Thread without a redirect');
});

test('Loose Thread slows exactly one wind-up by 15% and never stacks', () => {
  const mk = () => battle({ encounter: enc([[foe('a', { patk: 900, aspd: 1 }), foe('b')]]) });
  const s1 = mk(), s2 = mk();
  ult(s1, 'alice'); foeSwing(s1, s1.enemies[0], true);
  foeSwing(s2, s2.enemies[0], true);
  // steps until that foe's next basic attack lands
  const t = s => { s.events.length = 0; let n = 0; while (!s.events.some(e => e.type === 'attack' && e.source === 'a') && n < 1000) { E.step(s, 0.01); n++; } return n; };
  const slowed = t(s1), plain = t(s2);
  assert.ok(Math.abs(slowed - plain / 0.85) <= 2, `${slowed} steps vs ${plain}/0.85`);
  assert.equal(s1.enemies[0].threadT, 0);
  assert.ok(Math.abs(t(s1) - t(s2)) <= 1, 'the attack after that is back to normal');
});

// ---- Pals -------------------------------------------------------------------------------------
test('Jakob: +12% on the bonded hero\'s first damaging hit, once per battle, not reset by a new wave', () => {
  const s = battle({ palId: 'jakob', palBond: 'alice', encounter: enc([[foe('a', { hp: 1e6, armor: 0, mdef: 0 })], [foe('b')]]) });
  assert.equal(s.bondId, 'alice');
  const tk = H(s, 'taunt'); tk.atkTimer = 0.001; E.step(s, 0.01);
  assert.equal(evs(s, e => e.type === 'pal').length, 0, 'another hero\'s hit does nothing');
  const a = H(s, 'alice'); a.atkTimer = 0.001; E.step(s, 0.01);
  const p = evs(s, e => e.type === 'pal'); assert.equal(p.length, 1); assert.equal(p[0].bond, 'pounce');
  const hit = evs(s, e => e.type === 'dmg' && e.target === 'a').pop();
  assert.equal(p[0].amount, hit.amount - Math.round(hit.amount / 1.12));
  // clear the wave: no fresh charge
  s.enemies[0].hp = 1; a.atkTimer = 0.001; E.step(s, 0.01); assert.ok(s.transition > 0);
  for (let i = 0; i < 60; i++) E.step(s, 0.05); assert.equal(s.wave, 2);
  s.events.length = 0; a.atkTimer = 0.001; E.step(s, 0.01);
  assert.equal(evs(s, e => e.type === 'pal').length, 0, 'once per battle, across waves');
});

test('Jakob: a redirected (friendly-forced) hit or a fallen bonded hero never triggers it', () => {
  const s = battle({ palId: 'jakob', palBond: 'alice', encounter: enc([[foe('a'), foe('b')]]) });
  ult(s, 'alice'); foeSwing(s, s.enemies.find(e => e.strT > 0));
  assert.equal(evs(s, e => e.type === 'pal').length, 0);
  const a = H(s, 'alice'); a.alive = false; a.hp = 0; a.atkTimer = 0.001; E.step(s, 0.01);
  assert.equal(s.palUsed, false);
});

test('Sizzle: absorbs 30% of the first magic hit that reaches HP, capped at 8% max HP; skips physical and shielded hits', () => {
  const s = battle({ palId: 'sizzle', palBond: 'wickett', encounter: enc([[foe('a', { targets: 'back', dmg: 'magic', matk: 300 })]]) });
  const w = H(s, 'wickett'), k = H(s, 'healer'); k.shield = 1e6; k.shieldT = 99; // only Wickett can lose HP in the back row
  w.shield = 1e6; w.shieldT = 99;
  for (let i = 0; i < 6; i++) foeSwing(s, s.enemies[0]);
  assert.equal(s.palUsed, false, 'nothing reached HP: no charge spent');
  w.shield = 0; s.events.length = 0;
  let tries = 0; while (!s.palUsed && tries++ < 20) foeSwing(s, s.enemies[0]);
  const p = evs(s, e => e.type === 'pal'); assert.equal(p.length, 1); assert.equal(p[0].target, 'wickett');
  const hit = evs(s, e => e.type === 'dmg' && e.target === 'wickett').pop();
  assert.ok(p[0].amount <= Math.round(w.maxHp * 0.08));
  assert.ok(Math.abs(p[0].amount - Math.min(Math.round((hit.amount + p[0].amount) * 0.3), Math.round(w.maxHp * 0.08))) <= 1);
  // physical hits never use it
  const s2 = battle({ palId: 'sizzle', palBond: 'dockjaw', encounter: enc([[foe('a', { targets: 'front' })]]) });
  for (let i = 0; i < 5; i++) foeSwing(s2, s2.enemies[0]);
  assert.equal(s2.palUsed, false);
});

test('Sizzle: capped hit and once per battle across waves', () => {
  const s = battle({ palId: 'sizzle', palBond: 'dockjaw', encounter: enc([[foe('a', { targets: 'front', dmg: 'magic', matk: 20000, hp: 5 })], [foe('b', { targets: 'front', dmg: 'magic', matk: 300 })]]) });
  const dj = H(s, 'dockjaw'); H(s, 'taunt').tauntT = 0; H(s, 'taunt').alive = false; // only Dockjaw in front
  foeSwing(s, s.enemies[0]);
  const p = evs(s, e => e.type === 'pal'); assert.equal(p.length, 1); assert.equal(p[0].amount, Math.round(dj.maxHp * 0.08), 'capped');
  H(s, 'alice').atkTimer = 0.001; E.step(s, 0.01); assert.ok(s.transition > 0);
  for (let i = 0; i < 60; i++) E.step(s, 0.05); freeze(s);
  s.events.length = 0; dj.hp = dj.maxHp; foeSwing(s, s.enemies[0]);
  assert.equal(evs(s, e => e.type === 'pal').length, 0, 'no fresh charge on wave 2');
});

test('bond default: the front-most hero when none (or an absent hero) is picked', () => {
  assert.equal(battle({ palId: 'jakob' }).bondId, 'dockjaw');
  assert.equal(battle({ palId: 'sizzle', palBond: 'mage' }).bondId, 'dockjaw');
  assert.equal(battle({ palId: 'guard', palBond: 'alice' }).bondId, null, 'old Pals have no bond');
});

// ---- same rules everywhere; stars, deaths and Auto Finish untouched ---------------------------
test('Story waves and the standalone fight run the same hooks (Hatch Guard on a Krylex mark and on a story foe)', () => {
  // standalone Krylex: the slam mark goes to a back-row hero (not front); Dockjaw takes it
  const s = battle({ tier: 0 });
  H(s, 'wickett').hp = H(s, 'wickett').maxHp * 0.5;
  ult(s, 'dockjaw'); const b = s.enemies[0]; b.nextMark = 0; b.cfg.mark.times = [0]; b.cfg.mark.windup = 0.05;
  for (let i = 0; i < 10; i++) E.step(s, 0.01);
  assert.equal(evs(s, e => e.kind === 'slam')[0].target, 'dockjaw');
  // a real Story encounter
  const st = battle({ encounter: C.encounter('ch01-m01', D) });
  ult(st, 'dockjaw'); const f = st.enemies[0]; f.targets = 'back'; foeSwing(st, f);
  assert.equal(evs(st, e => e.type === 'dmg')[0].target, 'dockjaw');
});

test('full auto fights with the new kit finish cleanly in both modes, deaths and stars counted as before', () => {
  for (const pal of ['jakob', 'sizzle']) for (const mode of ['basic', 'smart']) {
    const s = E.createBattle({ lineup: LINE, palId: pal, palBond: 'alice', seed: 21, encounter: C.encounter('ch02-m15', D) });
    let n = 0; while (!s.over && n++ < 20000) { E.autoUlts(s, mode); E.step(s, 0.05); }
    assert.ok(s.over, `${pal}/${mode} finished`);
    assert.equal(s.fallen.length <= s.heroDeaths, true);
    const k = E.createBattle({ lineup: LINE, palId: pal, palBond: 'dockjaw', seed: 21, tier: 1 });
    n = 0; while (!k.over && n++ < 20000) { E.autoUlts(k, mode); E.step(k, 0.05); }
    assert.ok(k.over);
  }
  // stars still come from distinct fallen heroes only, through the unchanged campaign rules
  assert.deepEqual(D.campaign.starsByDeaths, [3, 2, 1]);
});

// ---- signature glyphs for the new heroes (glyphs live on this branch) -------------------------
const G = require('../src/glyphs.js');
test('new signatures: rank 0 vs max change only their own ability, by the data step', () => {
  const cap = G.defaults.rankCap, step = id => G.heroProfiles[id].signature.step * cap;
  const g = (id, r) => ({ [id]: { [G.heroProfiles[id].signature.id]: r } });
  for (const id of ['wickett', 'dockjaw', 'alice']) assert.ok(E.glyphProfile(hero(id)).sig.available, id);
  // Steady Flame: Keep the Light's triggered heal
  const heal = r => { const s = battle({ glyphs: g('wickett', r), encounter: enc([[foe('a', { targets: 'lowest', patk: 50 })]]) });
    const k = H(s, 'healer'); k.hp = k.maxHp * 0.2; ult(s, 'wickett'); foeSwing(s, s.enemies[0]);
    return { amt: evs(s, e => e.type === 'heal')[0].amount, k }; };
  const h0 = heal(0), h5 = heal(cap);
  assert.equal(h0.amt, Math.round(h0.k.maxHp * 0.2)); assert.equal(h5.amt, Math.round(h5.k.maxHp * 0.2 * (1 + step('wickett'))));
  // Reinforced Hatch: Dockjaw takes less of the moved hit (fixed rng: same roll both times)
  const moved = r => { const s = battle({ glyphs: g('dockjaw', r), encounter: enc([[foe('a', { targets: 'back', patk: 2000 })]]) });
    s.rng = () => 0.5; ult(s, 'dockjaw'); foeSwing(s, s.enemies[0]); return evs(s, e => e.type === 'dmg')[0]; };
  const m0 = moved(0), m5 = moved(cap), dj = hero('dockjaw');
  assert.equal(m0.target, 'dockjaw'); assert.equal(m5.target, 'dockjaw');
  assert.ok(Math.abs(m5.amount / m0.amount - (0.8 - step('dockjaw')) / 0.8) < 0.01, `${m5.amount}/${m0.amount}`);
  // Taut Thread: the mark waits longer; the 60% and the one-redirect rule stay
  const mark = r => { const s = battle({ glyphs: g('alice', r), encounter: enc([[foe('a'), foe('b')]]) }); ult(s, 'alice'); return s.enemies.find(e => e.strBy).strT; };
  assert.equal(mark(0), 5); assert.ok(Math.abs(mark(cap) - 5 - step('alice')) < 1e-9);
  // previews match the battle numbers
  const st = id => E.deriveStats(hero(id), 1, D);
  assert.equal(E.sigPreview(hero('wickett'), st('wickett'), {}, cap).value, 0.2 * (1 + step('wickett')));
  assert.ok(Math.abs(E.sigPreview(hero('dockjaw'), st('dockjaw'), {}, cap).value - (0.8 - step('dockjaw'))) < 1e-9);
  assert.equal(E.sigPreview(hero('alice'), st('alice'), {}, cap).value, 5 + step('alice'));
  void dj;
});

test('Pull the Strings: the 5s mark runs out on the clock even while the marked foe is stunned', () => {
  const s = battle({ encounter: enc([[foe('a'), foe('b')]]) });
  ult(s, 'alice'); const e = s.enemies.find(x => x.strBy); e.stunT = 99;
  for (let i = 0; i < 110; i++) E.step(s, 0.05);
  assert.equal(e.strT, 0); assert.equal(e.strBy, null);
  e.stunT = 0; foeSwing(s, e);
  assert.ok(evs(s, x => x.type === 'dmg' && !x.forced).length === 1, 'expired: the next basic hits a hero as normal');
});
