// Arena: the two-sided fight (stats path, kit parity, determinism, draws) and Practice save rules
// (defense draft, attack setup binding, single settle, log, no rewards).
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const { starterSave } = require('./saves.js');
const SF = require('../src/soulforge.js');
const A = require('../src/arena.js');

const ALL = A.PRACTICE_SETS.flat();
const team = (spec, palId = 'guard', palBond = null) => ({ lineup: spec.map(x => { const [id, r] = x.split('@'); return { id, row: { F: 'front', M: 'middle', B: 'back' }[r] }; }), palId, palBond });
const STARTER = team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'healer@B']); // the five a new save owns
const STARTER2 = team(['taunt@F', 'anvil@M', 'archer@B', 'drummer@M', 'healer@B'], 'jakob', 'archer');
const strip = s => { const c = JSON.parse(JSON.stringify(s)); delete c.arena; return c; };
const start = (s, rival, t, extra) => A.startMatch(s, Object.assign({ rivalId: rival.id, version: rival.version, team: t, seed: 42, expectSeq: A.arenaOf(s).seq }, extra || {}));

test('practice rivals: 3 sets of 3, stable unique ids, legal lineups, versioned', () => {
  assert.equal(A.PRACTICE_SETS.length, 3);
  A.PRACTICE_SETS.forEach(set => assert.equal(set.length, 3));
  assert.equal(new Set(ALL.map(r => r.id)).size, 9);
  for (const r of ALL) {
    assert.ok(E.validateLineup(r.lineup, r.palId, D).ok, r.id);
    assert.equal(r.version, 1);
    if (D.pals.find(p => p.id === r.palId).bond) assert.ok(r.lineup.some(p => p.id === r.palBond), r.id + ' bond');
  }
  assert.deepEqual(A.PRACTICE.list(A.normalize(starterSave())).map(r => r.id), A.PRACTICE_SETS[0].map(r => r.id));
});

test('same stats path as Story/Rift: arena units match createBattle heroes', () => {
  const t = A.rivalTeam(ALL[4]), b = E.createBattle({ lineup: t.lineup, palId: t.palId, levels: t.levels, gear: t.gear, skillLevels: t.skillLevels, seed: 1 });
  const m = A.createMatch({ seed: 1, attack: t, defense: A.rivalTeam(ALL[0]) });
  for (const h of b.heroes) { const u = m.sides[0].units.find(x => x.id === h.id); assert.equal(u.maxHp, h.maxHp); assert.deepEqual(u.st, h.st); assert.equal(u.slot, h.slot); }
});

test('every hero kit works in the Arena: each ult, skill and passive key is implemented and actually fires', () => {
  for (const h of D.heroes) {
    assert.ok(A.ULTS[h.ult.key], 'ult ' + h.ult.key);
    for (const t of ['green', 'blue']) if (h[t]) assert.ok(A.SKILLS[h[t].key], t + ' ' + h[t].key);
  }
  const ults = new Set(), skills = new Set();
  for (const a of ALL) for (const d of ALL) {
    const s = A.simulate({ seed: 3, attack: A.rivalTeam(a), defense: A.rivalTeam(d) });
    s.events.forEach(e => { if (e.type === 'ult') ults.add(e.source.split(':')[1]); if (e.type === 'skill') skills.add(e.key); });
  }
  for (const h of D.heroes) {
    assert.ok(ults.has(h.id), h.id + ' never cast its ult');
    for (const t of ['green', 'blue']) if (h[t]) assert.ok(skills.has(h[t].key), h[t].key + ' never fired');
  }
});

test('seeded and reproducible; a mirror match favours neither side', () => {
  const o = { seed: 99, attack: A.rivalTeam(ALL[1]), defense: A.rivalTeam(ALL[2]) };
  assert.deepEqual(A.summary(A.simulate(o)), A.summary(A.simulate(o)));
  let atk = 0, def = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const t = A.rivalTeam(ALL[0]), w = A.simulate({ seed, attack: t, defense: A.rivalTeam(ALL[0]) }).winner;
    if (w === 'attack') atk++; else if (w === 'defense') def++;
  }
  assert.ok(atk >= 18 && def >= 18, `mirror ${atk}-${def}`); // same squad both sides: roughly even, no built-in edge
});

test('deterministic win and loss with two real teams; the time cap is an explicit draw', () => {
  const strong = A.rivalTeam(ALL[8]), weak = A.rivalTeam(ALL[0]); // Bronze Watch Lv 5 vs Lantern Line Lv 1
  const win = A.simulate({ seed: 1, attack: strong, defense: weak }), loss = A.simulate({ seed: 1, attack: weak, defense: strong });
  assert.equal(win.winner, 'attack'); assert.equal(win.endReason, 'wipe');
  assert.equal(loss.winner, 'defense');
  assert.ok(win.sides[1].units.every(u => !u.alive) && win.sides[0].units.some(u => u.alive));
  const draw = A.simulate({ seed: 5, attack: strong, defense: weak, maxSecs: 1 });
  assert.equal(draw.winner, 'draw'); assert.equal(draw.endReason, 'timeout');
});

test('defense draft: only Save Defense changes it, stored as its own copy; bad teams refused', () => {
  let s = A.normalize(starterSave());
  assert.equal(s.arena.defense, null);
  const draft = JSON.parse(JSON.stringify(STARTER));
  const r = A.saveDefense(s, draft, { expectSeq: 0 });
  assert.ok(r.ok); s = r.save;
  draft.lineup[0].row = 'back'; draft.palId = 'spark'; // editing the draft afterwards doesn't touch the saved one
  assert.deepEqual(s.arena.defense, STARTER);
  assert.equal(A.saveDefense(s, STARTER2, { expectSeq: 0 }).reason, 'stale');
  const bad = [
    team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'warden@F']),       // locked hero + 3 in front
    team(['taunt@F', 'taunt@F', 'archer@M', 'drummer@M', 'healer@B']),        // duplicate
    team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'healer@M']),        // healer can't stand in middle
    team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M']),                    // four heroes
    team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'healer@B'], 'jakob', 'mage'), // bond hero not in team
    team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'healer@B'], 'nope'),
  ];
  for (const t of bad) { const x = A.saveDefense(s, t, { expectSeq: s.arena.seq }); assert.equal(x.ok, false, JSON.stringify(t)); assert.equal(x.reason, 'invalid'); }
  assert.match(A.checkTeam(s, bad[0]).errors.join(' '), /locked/);
  assert.deepEqual(s.arena.defense, STARTER);
});

test('attack: binds to the rival id and version shown; refuses stale, changed, unlisted and double starts', () => {
  let s = A.normalize(starterSave());
  s = A.saveDefense(s, STARTER, { expectSeq: 0 }).save;
  const B = A.PRACTICE_SETS[0][1], before = JSON.parse(JSON.stringify(s));
  assert.equal(start(s, B, STARTER2, { version: 2 }).reason, 'rival-changed');
  assert.equal(start(s, A.PRACTICE_SETS[1][0], STARTER2).reason, 'no-rival'); // not in the listed set
  assert.equal(start(s, B, STARTER2, { expectSeq: 0 }).reason, 'stale');
  assert.equal(start(s, B, team(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'warden@M'])).reason, 'invalid');
  assert.deepEqual(s, before); // refusals change nothing
  const r = start(s, B, STARTER2);
  assert.ok(r.ok);
  assert.equal(r.match.rivalId, B.id); assert.equal(r.match.version, 1);
  assert.deepEqual(r.match.defense.lineup, B.lineup);
  assert.equal(start(r.save, B, STARTER2).reason, 'pending'); // a second Start (double click) can't open another match
  // only the arena block changed: defense A as saved, attack remembered separately, Story/Rift squad untouched
  assert.deepEqual(strip(r.save), strip(s));
  assert.deepEqual(r.save.arena.defense, STARTER);
  assert.deepEqual(r.save.arena.attack, STARTER2);
  r.save.arena.attack.lineup[0].row = 'back';
  assert.deepEqual(r.save.arena.defense, STARTER);
});

test('settle: once per match id, outcome replayed from the snapshot, one log entry, no rewards', () => {
  let s = A.normalize(starterSave());
  s = A.saveDefense(s, STARTER, { expectSeq: 0 }).save;
  const B = A.PRACTICE_SETS[0][0], st = start(s, B, STARTER2);
  const shown = A.summary(A.simulate(A.matchOpts(st.match, D))); // what the fight screen plays
  const r = A.settle(st.save, st.match.id, { at: 123 });
  assert.ok(r.ok);
  assert.equal(r.result.winner, shown.winner);
  assert.equal(r.save.arena.log.length, 1);
  assert.equal(r.entry.result, { attack: 'win', defense: 'loss', draw: 'draw' }[shown.winner]);
  assert.deepEqual([...r.entry.team].sort(), STARTER2.lineup.map(p => p.id).sort());
  assert.deepEqual([...r.entry.foes].sort(), B.lineup.map(p => p.id).sort());
  assert.equal(r.save.arena.pending, null);
  assert.equal(A.settle(r.save, st.match.id).reason, 'not-pending');
  assert.equal(A.settle(st.save, 'm999-x').reason, 'not-pending');
  // no gold, XP, energy, gear, shards, charges, quest progress or squad changes
  assert.deepEqual(strip(r.save), strip(s));
  assert.deepEqual(r.save.arena.defense, STARTER);
  // a reload mid-fight: the stored pending match settles to the same outcome
  const reloaded = A.normalize(JSON.parse(JSON.stringify(st.save)));
  assert.equal(A.settle(reloaded, st.match.id).result.winner, shown.winner);
});

test('a pending match snapshots the attacker: later progress does not change its outcome', () => {
  let s = A.normalize(starterSave());
  const st = start(s, A.PRACTICE_SETS[0][2], STARTER);
  const later = JSON.parse(JSON.stringify(st.save));
  later.heroes = { taunt: { xp: 0, level: 30 }, anvil: { xp: 0, level: 30 } };
  assert.deepEqual(A.settle(later, st.match.id).result, A.settle(st.save, st.match.id).result);
});

test('refresh rivals rotates sets, wraps, and waits for a pending match', () => {
  let s = A.normalize(starterSave());
  const ids = () => A.PRACTICE.list(s).map(r => r.id);
  const a = ids(); s = A.refreshRivals(s, { expectSeq: 0 }).save; const b = ids();
  assert.notDeepEqual(a, b);
  s = A.refreshRivals(s).save; s = A.refreshRivals(s).save;
  assert.deepEqual(ids(), a);
  const st = start(s, A.PRACTICE.list(s)[0], STARTER);
  assert.equal(A.refreshRivals(st.save).reason, 'pending');
});

test('save round trip: load keeps the arena block; normalize repairs junk', () => {
  const m = {}; const store = { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } };
  let s = A.normalize(starterSave()); s = A.saveDefense(s, STARTER, { expectSeq: 0 }).save;
  P.store(store, s);
  assert.deepEqual(A.normalize(P.load(store)).arena.defense, STARTER);
  const junk = A.normalize(Object.assign(starterSave(), { arena: { defense: 'x', set: 99, log: [null, { id: 'a' }], seq: -3 } }));
  assert.equal(junk.arena.defense, null); assert.equal(junk.arena.set, 0); assert.equal(junk.arena.seq, 0); assert.equal(junk.arena.log.length, 1);
});

test('the same hero may defend and attack; never twice in one team', () => {
  let s = A.normalize(starterSave());
  s = A.saveDefense(s, STARTER, { expectSeq: 0 }).save;
  assert.ok(start(s, A.PRACTICE_SETS[0][0], STARTER).ok);
  assert.equal(SF.owns(s, 'taunt'), true);
});
