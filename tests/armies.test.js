// Armies: best-of-three series of three 4-hero squads. Ledger rules (first to two, draws for neither side, third round
// not played after 2-0, advance once), squad rules (no hero or Pal twice in an army, legal rows, owned heroes, trial
// teams never saved), defense/attack separation, one settle per series, and that nothing else in the save moves.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const { starterSave } = require('./saves.js');
const SF = require('../src/soulforge.js');
const A = require('../src/arena.js');
const M = require('../src/armies.js');

const clone = x => JSON.parse(JSON.stringify(x));
const sq = (spec, palId, palBond = null) => ({ lineup: spec.map(x => { const [id, r] = x.split('@'); return { id, row: { F: 'front', M: 'middle', B: 'back' }[r] }; }), palId, palBond });
const ALL_IDS = D.heroes.map(h => h.id);
const ownAll = s => { const n = clone(s); n.souls = Object.assign({}, SF.soulsOf(n, D), { owned: ALL_IDS.slice(), stars: Object.fromEntries(ALL_IDS.map(id => [id, 1])) }); return n; };
const fresh = () => M.normalize(starterSave()); // a save from before the Soul Forge correction: the 5 starters
const owned = () => M.normalize(ownAll(P.newSave()));
const army = id => clone(M.ARMIES.find(a => a.id === id).squads);
const perm = (sqs, order) => order.map(i => clone(sqs[i]));
const rivalAt = (s, name) => M.SOURCE.list(s).find(r => r.name === name);
const begin = (s, rival, squads, extra) => M.startSeries(s, Object.assign({ rivalId: rival.id, version: rival.version, squads, seed: 1, expectSeq: M.armiesOf(s).seq }, extra || {}));
const strip = s => { const c = clone(s); delete c.armies; return c; };
const letters = o => o.rounds.map(r => r.result === 'not-played' ? 'n' : r.result[0]).join('');

// ---- Ledger rules -------------------------------------------------------------------------------------------
test('outcome: W-W takes the series; the third round is not played', () => {
  const o = M.outcome([{ result: 'win' }, { result: 'win' }, { result: 'not-played' }]);
  assert.equal(o.result, 'won'); assert.equal(o.advance, true); assert.equal(o.wins, 2); assert.equal(o.losses, 0);
});
test('outcome: W-L-W wins; L-L loses; W-L-D and W-D-D are undecided and never advance', () => {
  const o = rs => M.outcome(rs.map(result => ({ result })));
  assert.equal(o(['win', 'loss', 'win']).advance, true);
  assert.equal(o(['loss', 'loss', 'not-played']).result, 'lost'); assert.equal(o(['loss', 'loss', 'not-played']).advance, false);
  for (const rs of [['win', 'loss', 'draw'], ['win', 'draw', 'draw'], ['draw', 'draw', 'draw'], ['loss', 'win', 'draw']]) {
    assert.equal(o(rs).result, 'undecided', rs.join()); assert.equal(o(rs).advance, false, rs.join());
  }
  assert.equal(o(['draw', 'win', 'win']).advance, true);
});

// Real fights. At equal level a 4v4 matchup is decided by the squads, so these orders give known ledgers
// for a given seed (Trial = the Ironmarch squads; rivals at rung 0 are level 1). Seeds picked from a scan.
function played(order, rivalName, caps, seed = 1) {
  const s = fresh(), r = rivalAt(s, rivalName), res = begin(s, r, perm(M.TRIAL, order), { trial: true, seed });
  assert.ok(res.ok, res.reason);
  const sr = res.save.armies.pending; if (caps) sr.caps = caps;
  return { s: res.save, sr, o: M.resolve(sr, D) };
}
test('real series: W-W stops after two; the third squad never fights', () => {
  const { o } = played([0, 1, 2], 'Ironmarch');
  assert.equal(letters(o), 'wwn'); assert.equal(o.rounds[2].secs, undefined); assert.equal(o.advance, true);
});
test('real series: W-L-W, L-L, and draws forced by a short time cap (W-L-D, W-D-D)', () => {
  assert.equal(letters(played([1, 2, 0], 'Ember Pact').o), 'wlw');
  assert.equal(letters(played([0, 2, 1], 'Ember Pact').o), 'lln');
  const wld = played([1, 2, 0], 'Ember Pact', [90, 90, 2]).o; assert.equal(letters(wld), 'wld'); assert.equal(wld.advance, false);
  const natural = played([0, 1, 2], 'Ironmarch', null, 16).o; // a real 90s timeout in round 3, no cap needed
  assert.equal(letters(natural), 'wld'); assert.equal(natural.rounds[2].secs, 90); assert.equal(natural.result, 'undecided');
  const wdd = played([0, 1, 2], 'Ironmarch', [90, 2, 2]).o; assert.equal(letters(wdd), 'wdd'); assert.equal(wdd.advance, false);
});
test('settle: advance exactly once on a series win, never on a loss or an undecided series', () => {
  const w = played([0, 1, 2], 'Ironmarch'), r1 = M.settleSeries(w.s, w.sr.id, { at: 5 });
  assert.ok(r1.ok); assert.equal(r1.save.armies.rung, 1); assert.equal(r1.entry.moved, true); assert.equal(r1.entry.score, '2–0');
  assert.equal(r1.entry.rounds[2].result, 'not-played');
  // retry / replay / double click: the same id again changes nothing
  const r2 = M.settleSeries(r1.save, w.sr.id); assert.equal(r2.ok, false); assert.equal(r2.reason, 'not-pending'); assert.equal(r2.save.armies.rung, 1);
  assert.equal(M.settleSeries(r1.save, w.sr.id).save.armies.log.length, 1);
  const l = played([0, 2, 1], 'Ember Pact'), rl = M.settleSeries(l.s, l.sr.id);
  assert.equal(rl.save.armies.rung, 0); assert.equal(rl.entry.result, 'lost'); assert.equal(rl.entry.moved, false);
  const d = played([0, 1, 2], 'Ironmarch', [90, 2, 2]), sv = d.s; sv.armies.pending = d.sr; const rd = M.settleSeries(sv, d.sr.id);
  assert.equal(rd.entry.result, 'undecided'); assert.equal(rd.save.armies.rung, 0); assert.equal(rd.entry.score, '1–0');
});
test('top rung: a win at the top logs the series but cannot go past it', () => {
  const w = played([0, 1, 2], 'Ironmarch'); w.s.armies.rung = M.CFG.rungs - 1;
  const st = M.settleSeries(w.s, w.sr.id);
  assert.equal(st.entry.result, 'won'); assert.equal(st.save.armies.rung, M.CFG.rungs - 1); assert.equal(st.entry.moved, false);
});

// ---- Rounds start fresh ------------------------------------------------------------------------------------
test('each round is a fresh fight: full HP and no energy at the start, same as a standalone match', () => {
  const { sr } = played([1, 2, 0], 'Ember Pact');
  for (let i = 0; i < 3; i++) {
    const m = A.createMatch(M.roundOpts(sr, i, D));
    for (const sd of m.sides) for (const u of sd.units) { assert.equal(u.hp, u.maxHp); assert.equal(u.energy, 0); }
    assert.equal(m.sides[0].units.length, 4); assert.equal(m.sides[1].units.length, 4);
    const solo = A.summary(A.simulate({ data: M.dataFor(D), seed: sr.seeds[i], attack: sr.attack[i], defense: sr.defense[i] }));
    assert.equal(solo.winner, A.summary(A.simulate(M.roundOpts(sr, i, D))).winner);
  }
  // resolving twice gives the same ledger (replay is the source of truth)
  assert.deepEqual(M.resolve(sr, D), M.resolve(clone(sr), D));
});

// ---- Squad rules ------------------------------------------------------------------------------------------
test('npc armies: 12 different heroes, 3 different Pals, legal 4-hero squads; rivals rotate per rung', () => {
  for (const a of M.ARMIES) {
    assert.ok(M.checkArmy(ownAll(fresh()), a.squads).ok, a.id);
    assert.equal(new Set(a.squads.flatMap(t => t.lineup.map(p => p.id))).size, 12);
    assert.equal(new Set(a.squads.map(t => t.palId)).size, 3);
  }
  assert.deepEqual(M.rivalsAt(0).map(r => r.id), ['pa-lantern-guard-r1', 'pa-ember-pact-r1', 'pa-ironmarch-r1']);
  assert.equal(M.rivalsAt(4)[0].level, 5);
  assert.equal(D.rules.squadSize, 5, 'global squad size untouched');
});
test('duplicates across squads: same hero or same Pal in two squads is refused, per squad', () => {
  const s = owned(), a = army('pa-lantern-guard');
  a[2].lineup[0] = { id: 'taunt', row: 'front' }; // taunt is already Vanguard's
  let c = M.checkArmy(s, a); assert.equal(c.ok, false); assert.match(c.per[2].join(' '), /also in the Vanguard squad/); assert.equal(c.per[0].length, 0);
  const b = army('pa-lantern-guard'); b[1].palId = 'guard'; b[1].palBond = null;
  c = M.checkArmy(s, b); assert.equal(c.ok, false); assert.match(c.per[1].join(' '), /already the Vanguard squad's Pal/);
  assert.equal(begin(s, M.SOURCE.list(s)[0], a).reason, 'invalid');
  assert.equal(M.saveDefenses(s, b, { expectSeq: 0 }).reason, 'invalid');
});
test('squad size and rows: exactly 4, row caps hold, bond hero must be in the squad', () => {
  const s = owned();
  const five = army('pa-lantern-guard'); five[0].lineup.push({ id: 'wickett', row: 'back' }); five[1].lineup.pop();
  assert.equal(M.checkArmy(s, five).ok, false);
  const rows = army('pa-lantern-guard'); rows[0].lineup = rows[0].lineup.map(p => ({ id: p.id, row: 'back' }));
  const c = M.checkArmy(s, rows); assert.equal(c.ok, false); assert.ok(c.per[0].length);
  const bond = army('pa-lantern-guard'); bond[1].palBond = 'taunt';
  assert.match(M.checkArmy(s, bond).per[1].join(' '), /bonded hero/);
  assert.equal(M.checkArmy(s, army('pa-lantern-guard').slice(0, 2)).ok, false);
});
test('ownership: a previous-build save (5 starters) cannot field an army; trial teams can, only for a practice attack', () => {
  const s = fresh();
  assert.equal(M.ownedCount(s, D), 5); assert.equal(M.needed(), 12);
  const c = M.checkArmy(s, M.TRIAL); assert.equal(c.ok, false); assert.match(c.errors.join(' '), /locked/);
  assert.ok(M.checkArmy(s, M.TRIAL, { trial: true }).ok);
  assert.equal(M.saveDefenses(s, M.TRIAL, { expectSeq: 0 }).reason, 'invalid', 'trial never saved as a defense');
  const r = begin(s, M.SOURCE.list(s)[0], clone(M.TRIAL), { trial: true });
  assert.ok(r.ok); assert.equal(r.series.trial, true);
  assert.deepEqual(SF.soulsOf(r.save, D).owned, SF.soulsOf(s, D).owned, 'trial never unlocks anything');
  assert.equal(begin(s, M.SOURCE.list(s)[0], clone(M.TRIAL)).reason, 'invalid', 'not without the trial flag');
  // an unowned trial hero fights at base stats
  const u = r.series.attack.flatMap(t => t.lineup.map(p => p.id)).find(id => !SF.owns(s, id, D));
  assert.equal(r.series.attack.find(t => t.lineup.some(p => p.id === u)).levels[u], undefined);
});

// ---- Defenses vs attack drafts -----------------------------------------------------------------------------
test('defenses: save, cancel (no call = no change), stale refused, reload keeps them', () => {
  let s = owned(); const def = army('pa-tide-court');
  const r = M.saveDefenses(s, def, { expectSeq: 0 }); assert.ok(r.ok); s = r.save;
  assert.deepEqual(s.armies.defenses, def);
  assert.equal(M.saveDefenses(s, army('pa-ember-pact'), { expectSeq: 0 }).reason, 'stale');
  const re = M.normalize(JSON.parse(JSON.stringify(s))); assert.deepEqual(re.armies.defenses, def);
  assert.deepEqual(M.normalize(P.load({ getItem: () => JSON.stringify(s) })).armies.defenses, def);
});
test('attacks never touch the defenses, and the defense snapshot of a started series is a deep copy', () => {
  let s = owned(); s = M.saveDefenses(s, army('pa-tide-court'), { expectSeq: 0 }).save;
  const before = clone(s.armies.defenses), rv = M.SOURCE.list(s)[0];
  const atk = perm(army('pa-tide-court'), [2, 0, 1]); // the same heroes on attack, reordered
  const r = begin(s, rv, atk); assert.ok(r.ok, r.reason);
  assert.deepEqual(r.save.armies.defenses, before);
  assert.deepEqual(r.save.armies.attack.squads, atk, 'attack draft remembered in its own order');
  atk[0].lineup[0].id = 'mutated'; assert.notEqual(r.save.armies.attack.squads[0].lineup[0].id, 'mutated');
  // later defense edit: the pending series keeps its frozen inputs
  const s2 = M.saveDefenses(r.save, army('pa-ember-pact'), { expectSeq: r.save.armies.seq }).save;
  assert.deepEqual(s2.armies.pending, r.save.armies.pending);
  assert.equal(M.settleSeries(s2, r.series.id).ok, true);
});
test('start series: reorder matters, binds rival id + version, one pending at a time, stale refused', () => {
  const s = fresh(), rv = rivalAt(s, 'Ember Pact');
  assert.equal(letters(M.resolve(begin(s, rv, perm(M.TRIAL, [0, 2, 1]), { trial: true }).series, D)), 'lln');
  assert.equal(letters(M.resolve(begin(s, rv, perm(M.TRIAL, [1, 2, 0]), { trial: true }).series, D)), 'wlw');
  assert.equal(begin(s, Object.assign({}, rv, { version: 2 }), clone(M.TRIAL), { trial: true }).reason, 'rival-changed');
  assert.equal(begin(s, Object.assign({}, rv, { id: 'nope' }), clone(M.TRIAL), { trial: true }).reason, 'no-rival');
  const r = begin(s, rv, clone(M.TRIAL), { trial: true });
  assert.equal(begin(r.save, rv, clone(M.TRIAL), { trial: true }).reason, 'pending');
  assert.equal(M.startSeries(r.save, { rivalId: rv.id, version: 1, squads: M.TRIAL, trial: true, expectSeq: 0 }).reason, 'stale');
  assert.match(r.series.id, /^s1-/); assert.equal(r.series.seeds.length, 3); assert.equal(new Set(r.series.seeds).size, 3);
});

// ---- Nothing else moves ---------------------------------------------------------------------------------
test('no rewards and no cross-talk: a series changes only save.armies', () => {
  const s0 = owned(); s0.lastLineup = [{ id: 'taunt', row: 'front' }];
  const w = begin(s0, rivalAt(s0, 'Ironmarch'), perm(army('pa-ironmarch'), [0, 1, 2]));
  const st = M.settleSeries(w.save, w.series.id);
  assert.deepEqual(strip(st.save), strip(s0));
  assert.deepEqual(A.arenaOf(st.save), A.arenaOf(s0), 'single Arena untouched');
  assert.equal(st.entry.rounds.length, 3);
});
test('normalize: junk repaired, rung clamped, log capped', () => {
  const j = M.normalize({ armies: { defenses: [1, 2], rung: 99, seq: -3, pending: { nope: 1 }, log: Array.from({ length: 50 }, (_, i) => ({ id: 'x' + i })) } });
  assert.equal(j.armies.defenses, null); assert.equal(j.armies.rung, M.CFG.rungs - 1); assert.equal(j.armies.seq, 0);
  assert.equal(j.armies.pending, null); assert.equal(j.armies.log.length, M.CFG.logMax);
});
test('five-hero modes unchanged: Story and single Arena still field and validate five', () => {
  const five = sq(['taunt@F', 'anvil@F', 'archer@M', 'drummer@M', 'healer@B'], 'guard');
  assert.ok(E.validateLineup(five.lineup, 'guard', D).ok);
  assert.equal(E.validateLineup(five.lineup.slice(0, 4), 'guard', D).ok, false);
  assert.ok(A.checkTeam(fresh(), five, D).ok);
  assert.ok(E.validateLineup(five.lineup.slice(0, 4), 'guard', M.dataFor(D)).ok);
});
