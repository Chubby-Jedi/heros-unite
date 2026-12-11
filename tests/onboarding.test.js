// Proposed onboarding: a brand-new save owns nobody; one prologue with five LOANED starters; the first real win pays
// 50 matching shards to each, once per save; the player then unlocks each with the normal Soul Forge action.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const SF = require('../src/soulforge.js');
const SC = require('../src/campaign.js');
const ON = require('../src/onboarding.js');
const { starterSave, STARTERS } = require('./saves.js');

const clone = x => JSON.parse(JSON.stringify(x));
const mem = init => { const m = { [P.KEY]: init === undefined ? null : typeof init === 'string' ? init : JSON.stringify(init) }; return { getItem: k => (m[k] == null ? null : m[k]), setItem: (k, v) => { m[k] = v; }, m }; };
const WIN = { win: true, endReason: 'boss-dead' };
const fight = (attempt, mode) => { const s = E.createBattle(ON.battleOpts(attempt, D)); let n = 0; while (!s.over && n++ < 20000) { if (mode) E.autoUlts(s, mode); E.step(s, 0.05); } return s; };
const owned = s => SF.soulsOf(s, D).owned;

test('the prologue team is the five starters; 50 shards is exactly one unlock', () => {
  assert.deepEqual(ON.team(), STARTERS);
  assert.equal(ON.team().length, 5);
  assert.equal(ON.grantAmount(), 50);
  for (const id of ON.team()) { const h = SF.heroSoul(Object.assign(P.newSave(), { souls: { shards: { [id]: 50 } } }), id, D); assert.equal(h.next, 50); assert.equal(h.ready, true); }
});

test('a brand-new save owns no hero and needs the prologue; a previous-build save never sees it', () => {
  const s = P.load(mem());
  assert.deepEqual(owned(s), []);
  assert.equal(ON.needed(s, D), true);
  const old = P.load(mem(starterSave()));
  assert.deepEqual(owned(old).sort(), STARTERS.slice().sort());
  assert.equal(ON.needed(old, D), false);
  assert.equal(ON.startAttempt(old, { seed: 1 }).reason, 'not-needed');
});

test('empty or invalid storage is a new player; a real old save is legacy', () => {
  for (const raw of [undefined, '', '{}', 'null', '[]', '{"gold":"x"}', 'not json{']) {
    const s = P.load(mem(raw)); assert.deepEqual(owned(s), [], String(raw)); assert.equal(ON.needed(s, D), true, String(raw));
  }
  const legacy = P.load(mem({ heroes: {} }));
  assert.equal(owned(legacy).length, D.heroes.length); assert.equal(ON.needed(legacy, D), false);
});

test('the prologue fight is winnable with the loaned level-1 team and uses nothing of the save', () => {
  let wins = 0;
  for (let seed = 1; seed <= 25; seed++) { const s = fight({ id: 1, seed }, 'smart'); if (s.winner === 'heroes' && s.endReason === 'boss-dead') wins++; }
  assert.equal(wins, 25, 'every seed on smart Auto');
  const o = ON.battleOpts({ id: 1, seed: 3 }, D);
  assert.deepEqual(o.levels, {}); assert.deepEqual(o.skillLevels, {});
  for (const k of ['gear', 'glyphs', 'relics', 'skins', 'awakening', 'souls', 'outworld']) assert.equal(o[k], undefined, k);
  assert.equal(o.encounter.id, 'prologue'); assert.equal(o.encounter.kind, 'prologue');
  assert.deepEqual(o.encounter.waves, SC.encounter('ch01-m01', D).waves, 'the first mission\'s waves');
  const b = E.createBattle(o); assert.ok(b.heroes.every(h => h.level === 1));
});

test('a loss, a timeout, an abandon or a stale attempt pays nothing', () => {
  let s = P.newSave();
  let r = ON.startAttempt(s, { seed: 4 }); s = r.save; const a1 = r.attempt;
  for (const res of [{ win: false, endReason: 'wipe' }, { win: false, endReason: 'timeout' }, { win: true, endReason: 'timeout' }, null]) {
    const x = ON.settle(s, a1.id, res); assert.equal(x.paid, false); assert.equal(ON.stateOf(x.save).granted, false);
    assert.deepEqual(SF.soulsOf(x.save, D).shards, {});
  }
  const ab = ON.abandon(s, a1.id); assert.ok(ab.ok); assert.equal(ON.stateOf(ab.save).attempt, null);
  assert.equal(ON.settle(ab.save, a1.id, WIN).reason, 'stale', 'an abandoned attempt can\'t be paid later');
  // a second attempt makes the first stale
  r = ON.startAttempt(s, { seed: 5 }); const a2 = r.attempt; assert.notEqual(a2.id, a1.id);
  assert.equal(ON.settle(r.save, a1.id, WIN).reason, 'stale');
  assert.equal(ON.abandon(r.save, a1.id).reason, 'stale');
});

test('the first real win pays 50 to each of the five exactly once; nothing is unlocked or leaked', () => {
  let s = P.load(mem()); const before = clone(s);
  const r = ON.startAttempt(s, { seed: 7 }); s = r.save;
  const b = fight(r.attempt, 'smart'); assert.equal(b.winner, 'heroes');
  const x = ON.settle(s, r.attempt.id, { win: b.winner === 'heroes', endReason: b.endReason }, { at: 123 });
  assert.deepEqual(x.paid, Object.fromEntries(STARTERS.map(id => [id, 50])));
  s = x.save;
  assert.deepEqual(SF.soulsOf(s, D).shards, Object.fromEntries(STARTERS.map(id => [id, 50])));
  assert.deepEqual(owned(s), [], 'still locked after the win');
  assert.equal(ON.stateOf(s).granted, true); assert.equal(ON.stateOf(s).grantedAt, 123);
  // no loaner leak: XP, Gold, Story, records, gear all untouched
  for (const k of Object.keys(before)) if (k !== 'souls' && k !== 'onboarding') assert.deepEqual(s[k], before[k], k);
  // settling the same attempt again, or a new attempt, pays nothing more
  assert.equal(ON.settle(s, r.attempt.id, WIN).reason, 'stale');
  assert.equal(ON.startAttempt(s, { seed: 8 }).reason, 'granted');
  const forged = Object.assign(clone(s), { onboarding: Object.assign(clone(s.onboarding), { attempt: { id: 99, seed: 1 } }) });
  const y = ON.settle(forged, 99, WIN); assert.equal(y.paid, false); assert.equal(y.reason, 'granted');
  assert.deepEqual(SF.soulsOf(y.save, D).shards, SF.soulsOf(s, D).shards);
  // the grant survives a reload
  const back = P.load(mem(s)); assert.equal(ON.stateOf(back).granted, true); assert.deepEqual(SF.soulsOf(back, D).shards, SF.soulsOf(s, D).shards);
  assert.equal(ON.needed(back, D), false);
});

test('recruiting: the normal unlock, 1 star each, once; 49 shards is not enough', () => {
  let s = P.newSave(); const r = ON.startAttempt(s, { seed: 2 }); s = ON.settle(r.save, r.attempt.id, WIN).save;
  assert.equal(ON.recruitPending(s, D), true);
  const short = clone(s); short.souls.shards.taunt = 49;
  assert.equal(SF.starUp(short, 'taunt', { data: D }).reason, 'shards');
  for (const id of STARTERS) {
    const u = SF.starUp(s, id, { data: D }); assert.ok(u.ok, id); s = u.save;
    const h = SF.heroSoul(s, id, D); assert.equal(h.owned, true); assert.equal(h.star, 1); assert.equal(h.shards, 0);
    assert.equal(SF.starUp(s, id, { data: D }).reason, 'shards', 'no second unlock from the grant');
  }
  assert.equal(ON.recruitPending(s, D), false);
  assert.deepEqual(owned(s).slice().sort(), STARTERS.slice().sort());
  assert.ok(STARTERS.every(id => !s.heroes[id] || s.heroes[id].level === 1), 'recruits start at level 1');
});

test('a fresh player reaches a normal first Story fight with their recruited team', () => {
  let s = P.load(mem()); const r = ON.startAttempt(s, { seed: 9 }); s = ON.settle(r.save, r.attempt.id, WIN).save;
  for (const id of STARTERS) s = SF.starUp(s, id, { data: D }).save;
  s = P.load(mem(s));
  const lineup = ON.lineup();
  assert.deepEqual(SF.lockedIn(s, lineup, D), []);
  const b = E.createBattle({ data: D, lineup, palId: 'guard', seed: 1, encounter: SC.encounter(SC.id(1, 1), D), levels: P.levelsOf(s) });
  let n = 0; while (!b.over && n++ < 20000) { E.autoUlts(b, 'smart'); E.step(b, 0.05); }
  assert.equal(b.winner, 'heroes');
});

test('existing progress is never touched: no relock, no reset, no prologue for anyone who owns a hero', () => {
  const rich = starterSave(); rich.gold = 5000; rich.heroes.taunt = { level: 9, xp: 3 }; rich.souls.owned.push('mage'); rich.souls.stars.mage = 3;
  const back = P.load(mem(rich));
  assert.deepEqual(owned(back).slice().sort(), rich.souls.owned.slice().sort());
  assert.equal(back.gold, 5000); assert.deepEqual(back.heroes.taunt, { level: 9, xp: 3 }); assert.equal(SF.heroSoul(back, 'mage', D).star, 3);
  assert.equal(ON.needed(back, D), false);
  // a save that owns one non-starter hero also skips the prologue
  const one = P.newSave(); one.souls = { owned: ['mage'], stars: { mage: 1 } };
  assert.equal(ON.needed(P.load(mem(one)), D), false);
});
