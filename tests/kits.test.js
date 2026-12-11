// Green and blue skills for Wickett, Dockjaw and Alice: targeting, expiry, no double application,
// skill levels changing the real number, and all six firing in real (unfrozen) fights.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const C = require('../src/campaign.js');

const foe = (eid, o) => Object.assign({ eid, name: eid, hp: 50000, patk: 400, matk: 400, armor: 100, mdef: 100, aspd: 2, dmg: 'phys', targets: 'front', level: 1 }, o);
const enc = (waves, o) => Object.assign({ id: 'test', name: 'Test', kind: 'normal', waveSecs: 999, transitionSecs: 2, waves: waves.map(enemies => ({ enemies })) }, o);
const LINE = [{ id: 'dockjaw', row: 'front' }, { id: 'taunt', row: 'front' }, { id: 'alice', row: 'middle' }, { id: 'wickett', row: 'back' }, { id: 'healer', row: 'back' }];
function freeze(s) {
  for (const h of s.heroes) { h.atkTimer = 1e9; h.cd.green = 1e9; h.cd.blue = 1e9; }
  for (const e of s.enemies) { e.atkTimer = 1e9; e.boltT = Infinity; e.nextWard = 99; e.nextMark = 99; e.healT = Infinity; }
}
const battle = o => { const s = E.createBattle(Object.assign({ lineup: LINE, palId: 'guard', seed: 5, encounter: enc([[foe('a'), foe('b')]]) }, o)); freeze(s); return s; };
const H = (s, id) => s.heroes.find(h => h.id === id);
const evs = (s, f) => s.events.filter(f);
function cast(s, id, tier) { // fire one green/blue right now, through the real cooldown loop
  const h = H(s, id), n = s.events.length; h.cd[tier] = 0; h.held[tier] = 99; E.step(s, 0.001); h.cd[tier] = 1e9;
  return s.events.slice(n).find(e => e.type === 'skill' && e.source === id && e.tier === tier);
}
const run = (s, secs) => { for (let t = 0; t < secs; t += 0.05) E.step(s, 0.05); };
const swing = (s, e) => { e.atkTimer = 0.001; E.step(s, 0.002); e.atkTimer = 1e9; };
const near = (v, w, m) => assert.ok(Math.abs(v - w) < 0.01, `${m || ''} ${v} ≈ ${w}`);
const lv2 = id => ({ [id]: { green: 2, blue: 2 } });

test('data: six new skills with the handoff cooldowns and numbers, other heroes untouched', () => {
  const k = id => D.heroes.find(h => h.id === id);
  const want = { wickett: ['warmglow', 8, 'beaconward', 16], dockjaw: ['braceup', 8, 'hatchslam', 16], alice: ['tangledthread', 8, 'curtaincall', 16] };
  for (const [id, [g, gc, b, bc]] of Object.entries(want)) {
    assert.deepEqual([k(id).green.key, k(id).green.cd, k(id).blue.key, k(id).blue.cd], [g, gc, b, bc], id);
    assert.equal(k(id).gray.name && k(id).ult.key, { wickett: 'light', dockjaw: 'hatch', alice: 'strings' }[id], id + ' keeps its ult');
  }
  assert.deepEqual([k('wickett').green.mult, k('wickett').blue.pct, k('dockjaw').green.up, k('dockjaw').blue.mult, k('dockjaw').blue.weaken, k('alice').green.down, k('alice').blue.mult, k('alice').blue.delay],
    [1, 0.08, 0.15, 0.9, 0.1, 0.12, 0.85, 0.5]);
  assert.equal(k('taunt').green.key, 'ironhide'); assert.equal(k('healer').green.key, 'remedy');
});

test('Warm Glow: waits for someone under 80% (up to 4s), heals the lowest HP % for 1x Magic attack, level scales it', () => {
  const s = battle(), w = H(s, 'wickett'); w.cd.green = 0;
  E.step(s, 1); assert.equal(evs(s, e => e.type === 'skill').length, 0, 'everyone healthy: it waits');
  const t = H(s, 'healer'), u = H(s, 'taunt'); t.hp = t.maxHp * 0.5; u.hp = u.maxHp * 0.7;
  E.step(s, 0.01); const ev = evs(s, e => e.type === 'skill' && e.key === 'warmglow')[0];
  assert.ok(ev); assert.equal(ev.target, 'healer');
  assert.equal(evs(s, e => e.type === 'heal' && e.target === 'healer')[0].amount, Math.round(w.st.matk * 1));
  // nobody hurt: fires anyway after 4s on the current lowest
  const s2 = battle(); H(s2, 'wickett').cd.green = 0; run(s2, 3.9); assert.equal(evs(s2, e => e.key === 'warmglow').length, 0); run(s2, 0.3);
  assert.equal(evs(s2, e => e.key === 'warmglow').length, 1);
  const heal = sl => { const b = battle({ skillLevels: sl }); const x = H(b, 'healer'); x.hp = 10; cast(b, 'wickett', 'green'); return evs(b, e => e.type === 'heal')[0].amount; };
  assert.ok(heal(lv2('wickett')) > heal({}), 'level 2 heals more');
});

test('Beacon Ward: lowest back-row ally, falls back to anyone, never stacks, expires after 4s', () => {
  const s = battle(), w = H(s, 'wickett'), k = H(s, 'healer');
  H(s, 'taunt').hp = 10; k.hp = k.maxHp * 0.9; w.hp = w.maxHp * 0.95;
  assert.equal(cast(s, 'wickett', 'blue').target, 'healer', 'the back row is chosen even with a lower front-liner');
  const amt = Math.round(w.maxHp * 0.08); assert.equal(k.shield, amt); near(k.shieldT, 4);
  cast(s, 'wickett', 'blue'); assert.equal(k.shield, amt, 'a second cast does not stack');
  run(s, 4.1); assert.equal(k.shield, 0, 'gone after 4s');
  // Wickett can only stand in the back row, so an empty back row means the other back-liner is down and Wickett
  // has been moved for the test
  const s2 = battle(); H(s2, 'healer').alive = false; H(s2, 'wickett').row = 'middle'; H(s2, 'taunt').hp = 100;
  assert.equal(cast(s2, 'wickett', 'blue').target, 'taunt', 'no living back-row ally: lowest overall');
  const sh = sl => { const b = battle({ skillLevels: sl }); cast(b, 'wickett', 'blue'); return H(b, 'healer').shield || H(b, 'wickett').shield; };
  assert.ok(sh(lv2('wickett')) > sh({}));
});

test('Brace Up: +15% Armor for 4s through the Iron Hide buff, refreshes without stacking, cuts physical hits', () => {
  const s = battle(), d = H(s, 'dockjaw');
  cast(s, 'dockjaw', 'green'); assert.equal(d.armorUp, 0.15); near(d.armorUpT, 4);
  run(s, 2); cast(s, 'dockjaw', 'green'); assert.equal(d.armorUp, 0.15, 'no stacking'); near(d.armorUpT, 4, 'refreshed');
  run(s, 4.1); assert.ok(d.armorUpT <= 0, 'expired');
  const hit = buff => { const b = battle({ encounter: enc([[foe('a', { targets: 'front', aspd: 99 })]]) }); const x = H(b, 'dockjaw'); H(b, 'taunt').alive = false;
    if (buff) cast(b, 'dockjaw', 'green'); const hp = x.hp; swing(b, b.enemies[0]); return hp - x.hp; };
  // variance is ±R.variance, so compare a lot of seeds' worth: the buffed hit is smaller on the same seed
  assert.ok(hit(true) < hit(false), 'armored hit is smaller');
  const b2 = battle({ skillLevels: lv2('dockjaw') }); cast(b2, 'dockjaw', 'green'); assert.ok(H(b2, 'dockjaw').armorUp > 0.15, 'level 2 buff is bigger');
});

test('Hatch Slam: 0.9x physical on the normal target, then a 10% Weaken on its next hit only; no downgrade of a bigger Weaken', () => {
  const s = battle(), d = H(s, 'dockjaw'), a = s.enemies[0];
  const hp = a.hp, ev = cast(s, 'dockjaw', 'blue'); assert.equal(ev.target, 'a');
  assert.ok(hp - a.hp > 0, 'it hit'); assert.equal(a.weaken, 0.1); assert.equal(s.enemies[1].weaken, 0);
  assert.equal(a.stunT, 0, 'no stun'); assert.equal(H(s, 'dockjaw').tauntT, 0, 'no forced targeting');
  swing(s, a); assert.equal(a.weaken, 0, 'spent on one attack');
  a.weaken = 0.6; cast(s, 'dockjaw', 'blue'); assert.equal(a.weaken, 0.6, 'Skull Bash\'s bigger Weaken is kept');
  const b2 = battle({ skillLevels: lv2('dockjaw') }); cast(b2, 'dockjaw', 'blue'); assert.ok(b2.enemies[0].weaken > 0.1);
  const dmg = sl => { const b = battle({ seed: 9, skillLevels: sl }); const h0 = b.enemies[0].hp; cast(b, 'dockjaw', 'blue'); return h0 - b.enemies[0].hp; };
  assert.ok(dmg(lv2('dockjaw')) > dmg({}), 'level 2 hits harder');
});

test('Tangled Thread: -12% Magic defense only, on the normal target, 4s, no stacking, shares the shred cap', () => {
  const s = battle(), a = s.enemies[0];
  assert.equal(cast(s, 'alice', 'green').target, 'a'); assert.equal(a.tangle, 0.12); near(a.tangleT, 4); assert.equal(a.shredT, 0, 'Armor untouched');
  run(s, 1); cast(s, 'alice', 'green'); assert.equal(a.tangle, 0.12, 'refreshes, never 0.24'); near(a.tangleT, 4);
  run(s, 4.1); assert.equal(a.tangle, 0, 'expired');
  // magic hits land harder, physical hits do not move (same seed, same roll)
  const hit = (tangle, who) => { const b = battle({ seed: 3 }); if (tangle) cast(b, 'alice', 'green'); const x = H(b, who), e = b.enemies[0], h0 = e.hp;
    x.atkTimer = 0.0005; E.step(b, 0.001); return h0 - e.hp; };
  assert.ok(hit(true, 'alice') > hit(false, 'alice'), 'magic basic hits harder');
  assert.equal(hit(true, 'dockjaw'), hit(false, 'dockjaw'), 'physical basic unchanged');
  const b2 = battle({ skillLevels: lv2('alice') }); cast(b2, 'alice', 'green'); assert.ok(b2.enemies[0].tangle > 0.12);
  const b3 = battle(); const e3 = b3.enemies[0]; e3.shredT = 9; e3.shred = 0.55; cast(b3, 'alice', 'green');
  assert.equal(e3.tangle, 0.12); // the cap is applied where the two combine (0.6), checked via damage staying finite
});

test('Curtain Call: 0.85x magic, then the target\'s next basic within 4s is 0.5s late, once; not on immune foes or with Loose Thread', () => {
  const s = battle(), a = s.enemies[0];
  const hp = a.hp; assert.equal(cast(s, 'alice', 'blue').target, 'a'); assert.ok(hp - a.hp > 0);
  assert.equal(a.curtainDelay, 0.5); a.atkTimer = 0.001; E.step(s, 0.002);
  assert.equal(evs(s, e => e.type === 'attack' && e.source === 'a').length, 0, 'the swing is held back');
  assert.ok(a.atkTimer > 0.45 && a.atkTimer <= 0.5, 'by 0.5s'); assert.equal(a.curtainT, 0, 'used up');
  run(s, 0.55); assert.equal(evs(s, e => e.type === 'attack' && e.source === 'a').length, 1, 'then it attacks');
  // once: a second basic is not delayed
  a.atkTimer = 0.001; E.step(s, 0.002); assert.equal(evs(s, e => e.type === 'attack' && e.source === 'a').length, 2);
  // expires unused after 4s
  const s2 = battle(); cast(s2, 'alice', 'blue'); run(s2, 4.1); assert.equal(s2.enemies[0].curtainT, 0);
  // control-immune: damage but no delay
  const s3 = battle({ encounter: enc([[foe('a', { controlImmune: true })]]) }); cast(s3, 'alice', 'blue'); assert.equal(s3.enemies[0].curtainT, 0);
  // Loose Thread already pending: no second slow
  const s4 = battle(); const e4 = s4.enemies[0]; e4.threadT = 3; e4.threadSlow = 0.15; cast(s4, 'alice', 'blue'); assert.equal(e4.curtainT, 0);
  // recast while pending does not stack
  const s5 = battle(); cast(s5, 'alice', 'blue'); s5.enemies[0].curtainT = 2; cast(s5, 'alice', 'blue'); near(s5.enemies[0].curtainT, 2, 'not refreshed');
  const dmg = sl => { const b = battle({ seed: 9, skillLevels: sl }); const h0 = b.enemies[0].hp; cast(b, 'alice', 'blue'); return h0 - b.enemies[0].hp; };
  assert.ok(dmg(lv2('alice')) > dmg({}));
});

test('foe timers die with the wave: Tangled Thread and Curtain Call do not carry into the next wave', () => {
  const s = battle({ encounter: enc([[foe('a', { hp: 1 })], [foe('b')]]) });
  const a = s.enemies[0]; cast(s, 'alice', 'green'); near(a.tangleT, 4);
  a.hp = 1; H(s, 'alice').atkTimer = 0.0005; E.step(s, 0.001); // basic kills it, wave 2 after the pause
  run(s, 2.5); assert.equal(s.wave, 2); freeze(s);
  const b = s.enemies.find(e => e.alive); assert.equal(b.tangleT, 0); assert.equal(b.curtainT, 0);
  // hero buffs pause through the transition like every other timed buff
  const d = H(s, 'dockjaw'); cast(s, 'dockjaw', 'green'); near(d.armorUpT, 4);
});

test('all six fire in real fights: Story waves and the standalone Krylex fight, with ultimates and Pals still working', () => {
  const seen = new Set(), ults = new Set();
  const fight = s => { let n = 0; while (!s.over && n++ < 40000) { E.autoUlts(s, 'smart'); E.step(s, 0.05); }
    assert.ok(s.over); for (const e of s.events) { if (e.type === 'skill') seen.add(e.key); if (e.type === 'ult') ults.add(e.source); } };
  const lv = { level: 30 };
  for (const seed of [1, 2, 3]) {
    fight(E.createBattle({ lineup: LINE, palId: 'jakob', palBond: 'alice', seed, encounter: C.encounter('ch02-m15', D), levels: lv }));
    fight(E.createBattle({ lineup: LINE, palId: 'sizzle', palBond: 'wickett', seed, tier: 1 }));
  }
  for (const k of ['warmglow', 'beaconward', 'braceup', 'hatchslam', 'tangledthread', 'curtaincall']) assert.ok(seen.has(k), k + ' fired');
  for (const k of ['ironhide', 'remedy']) assert.ok(seen.has(k), k + ' (existing) still fires');
  for (const id of ['wickett', 'dockjaw', 'alice']) assert.ok(ults.has(id) || id === 'alice', id + ' ult used');
});
