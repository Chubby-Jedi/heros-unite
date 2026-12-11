// Quests (src/quests.js): lifetime tracks, one-time history migration, single claims, capped rewards.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = require('../src/data.js');
const Q = require('../src/quests.js');
const P = require('../src/progression.js');
const C = require('../src/campaign.js');
const CFG = require('../src/questtracks.js');

const T0 = 1_700_000_000_000;
const STORY = { missionIds: C.allIds(D), kindOf: id => C.kindOf(id, D) };
const ENV = { story: STORY }, NOSTORY = { story: null };
const fresh = () => Q.normalize(C.normalize(P.newSave(), T0, D), D);
const KEY = 'taunt@front,warden@front,duelist@middle,hexer@back,healer@back|guard';
const row = (b, id) => b.rows.find(r => r.id === id);
const board = (s, env = ENV) => Q.board(s, T0, D, env);
function claimAll(s, id, env = ENV) { // claim every earned tier in order; returns [save, tiers claimed]
  let n = 0;
  for (;;) { const r = row(board(s, env), id); if (!r || !r.claimable) return [s, n]; const c = Q.claim(s, id, r.tier, T0, D, env); assert.ok(c.ok, c.reason); s = c.save; n++; }
}

test('generated questtracks.js matches the JSON manifest', () => {
  assert.deepEqual(CFG, JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/quests/quest-tracks.json'), 'utf8')));
  for (const u of [CFG.board, ...Object.values(CFG.icons)]) { assert.ok(!u.startsWith('/') && !/^https?:/.test(u), u); assert.ok(fs.existsSync(path.join(__dirname, '..', u)), u); }
});

test('every track id is stable, has a metric, and its data targets never decrease', () => {
  const ids = new Set();
  for (const t of CFG.tracks) {
    assert.ok(!ids.has(t.id)); ids.add(t.id);
    assert.ok(Q.METRICS[t.id], 'metric for ' + t.id);
    for (let i = 1; i < t.targets.length; i++) {
      const a = t.targets[i - 1], b = t.targets[i];
      assert.ok(Array.isArray(a) ? a.every((x, j) => b[j] >= x) : b >= a, `${t.id} tier ${i + 1}`);
    }
  }
});

test('visible targets are all reachable in this release (no impossible tiers)', () => {
  const { tracks } = Q.tracksFor(D, ENV);
  const H = D.heroes.length;
  for (const t of tracks) for (const tg of t.targets) {
    if (t.base.id === 'squad-drills') assert.ok(tg[0] <= H && tg[1] <= D.levels.max);
    if (t.base.id === 'forge-prestige') assert.ok(tg[0] <= H && tg[1] <= D.gear.maxPrestige);
    if (t.base.id === 'rift-ladder') assert.ok(tg <= D.boss.tiers.length);
    if (t.base.id === 'pal-partners') assert.ok(tg <= D.pals.length);
    if (t.base.id === 'trailblazer' || t.base.id === 'clean-clear') assert.ok(tg <= D.campaign.chapters * D.campaign.missions);
    if (t.base.id === 'checkpoint') assert.ok(tg <= D.campaign.chapters * 2);
    if (t.base.id === 'rift-seal') assert.ok(tg <= D.campaign.chapters);
    if (t.role) assert.ok(tg <= D.heroes.filter(h => h.role === t.role).length * 4 * (D.skills.max - 1));
  }
  // a smaller release hides the out-of-reach tiers instead of showing them
  const small = { missionIds: STORY.missionIds.filter(id => /^ch0[1-2]/.test(id)), kindOf: STORY.kindOf };
  const seal = Q.tracksFor(D, { story: small }).tracks.find(t => t.id === 'rift-seal');
  assert.deepEqual(seal.targets, [1, 2]);
});

test('one role-training track per role that has heroes, named from data', () => {
  const ids = Q.tracksFor(D, ENV).tracks.filter(t => t.base.id === 'role-training').map(t => t.role).sort();
  assert.deepEqual(ids, [...new Set(D.heroes.map(h => h.role))].sort());
  assert.ok(ids.includes('Sharpshooter'));
  const b = board(fresh());
  assert.match(row(b, 'role-training:Sharpshooter').objective, /^Raise Sharpshooter abilities by 1 total level\.$/);
  assert.equal(row(b, 'role-training:Sharpshooter').cta, 'Train Sharpshooter');
});

test('Story gated: story tracks hidden and listed as gated when Story is not playable', () => {
  const b = board(fresh(), NOSTORY);
  for (const id of ['trailblazer', 'clean-clear', 'checkpoint', 'rift-seal']) {
    assert.equal(row(b, id), undefined);
    assert.ok(b.gated.some(g => g.id === id));
  }
  assert.ok(b.rows.every(r => r.destination !== 'story'));
  assert.ok(row(board(fresh()), 'trailblazer'), 'shown when Story is playable');
});

test('fresh save: everything at tier 1, nothing ready, text formatted', () => {
  const b = board(fresh());
  assert.equal(b.readyCount, 0);
  assert.ok(b.rows.every(r => r.tier === 0 && !r.ready && !r.complete));
  assert.equal(row(b, 'rift-hunt').objective, 'Defeat Krylex once.');
  assert.equal(row(b, 'rift-ladder').objective, 'Win a Krylex fight at difficulty I or higher.');
  assert.equal(row(b, 'squad-drills').objective, 'Reach hero level 2 with 1 distinct hero.');
  assert.equal(row(b, 'checkpoint').objective, 'Defeat 1 different Story mini-boss.');
});

test('old save migrates once from provable history; bad keys are ignored', () => {
  const old = P.newSave();
  old.records = { [KEY]: { w: 3, l: 1 }, [KEY + '#5']: { w: 1, l: 0 }, [KEY.replace('guard', 'spark') + '#2']: { w: 2, l: 0 },
    'garbage': { w: 50 }, [KEY.replace('taunt', 'nobody')]: { w: 9 }, [KEY + '#1']: { w: 7 }, [KEY + '#9']: { w: 7 } };
  old.heroes = { taunt: { level: 3, xp: 0, prestige: 3, slots: { weapon: true, helm: true } }, archer: { level: 1, xp: 0, slots: { boots: true } } };
  const s = Q.normalize(old, D);
  assert.deepEqual(s.quests.stats, { riftWins: 6, riftBestTier: 5, palWins: 6, palsWon: ['guard', 'spark'], equips: 2 * 6 + 2 + 1 });
  // never re-read: wins already in records are not counted again on the next load
  const again = Q.normalize(JSON.parse(JSON.stringify(s)), D);
  assert.deepEqual(again.quests.stats, s.quests.stats);
  // tier V proof: ladder claims I..V in order and completes
  const [done, n] = claimAll(s, 'rift-ladder');
  assert.equal(n, 5);
  assert.equal(row(board(done), 'rift-ladder').complete, true);
});

test('tierUnlocked alone proves the tier below it was won', () => {
  const old = P.newSave(); old.tierUnlocked = 2;
  assert.equal(Q.normalize(old, D).quests.stats.riftBestTier, 2);
});

test('live wins count once each; losses, sweeps and duplicate settlements never count', () => {
  let s = fresh();
  const win = (sv, w) => P.applyResult(sv, { heroIds: ['taunt'], win: w, key: KEY, time: 30, tier: 0, palId: 'guard' }, D).save;
  s = win(s, true); s = win(s, false);
  assert.equal(s.quests.stats.riftWins, 1); assert.equal(s.quests.stats.palWins, 1);
  // story: a played win counts once; settling the same token again does nothing
  s.story.energy.amount = 500;
  const st = C.startFight(s, 'ch01-m01', T0, D); assert.ok(st.ok);
  const r1 = C.settleFight(st.save, st.token, { win: true, deaths: 0, heroIds: ['taunt'], palId: 'spark' }, () => 0.99, D);
  const r2 = C.settleFight(r1.save, st.token, { win: true, deaths: 0, heroIds: ['taunt'], palId: 'spark' }, () => 0.99, D);
  assert.equal(r2.ok, false);
  s = r1.save;
  assert.equal(s.quests.stats.palWins, 2); assert.deepEqual(s.quests.stats.palsWon, ['guard', 'spark']);
  assert.equal(s.quests.stats.riftWins, 1, 'story wins are not Krylex wins');
  // sweep: rewards but no quest credit
  s.story.best['ch01-m01'] = 3; s.story.lineup['ch01-m01'] = ['taunt'];
  const sw = C.sweep(s, 'ch01-m01', 5, T0, () => 0.99, D);
  assert.ok(sw.ok);
  assert.deepEqual(sw.save.quests.stats, s.quests.stats);
  // abandon / loss: nothing
  const st2 = C.startFight(sw.save, 'ch01-m02', T0, D);
  assert.deepEqual(C.abandon(st2.save, st2.token).save.quests.stats, s.quests.stats);
  const lost = C.settleFight(st2.save, st2.token, { win: false, deaths: 5, heroIds: ['taunt'], palId: 'guard' }, () => 0.99, D);
  assert.deepEqual(lost.save.quests.stats, s.quests.stats);
});

test('equips: monotonic count that survives Prestige emptying the slots', () => {
  let s = fresh(); s.inv = {};
  for (const sl of D.gear.slots) s.inv[P.itemId('tank', sl.id, 1)] = 1;
  for (const sl of D.gear.slots) { const r = P.equip(s, 'taunt', sl.id, D); assert.ok(r.ok); s = r.save; }
  assert.equal(s.quests.stats.equips, 6);
  assert.equal(P.equip(s, 'taunt', 'helm', D).ok, false);
  s = P.prestige(s, 'taunt', D).save;
  assert.equal(s.quests.stats.equips, 6, 'Prestige does not lower it');
  assert.equal(row(board(s), 'forge-work').cur, 6);
});

test('claim: grants once, rolls into the next tier, carries progress forward', () => {
  let s = fresh(); s.quests.stats.riftWins = 4;
  let b = board(s), r = row(b, 'rift-hunt');
  assert.equal(b.rows[0].id, 'rift-hunt', 'ready rewards sort first');
  assert.ok(r.claimable); assert.equal(r.reward.kind, 'heroMarks'); assert.ok(r.reward.qty >= 1);
  const inv0 = JSON.stringify(s.inv), m0 = JSON.stringify(P.marksOf(s));
  const c = Q.claim(s, 'rift-hunt', 0, T0, D, ENV);
  assert.ok(c.ok);
  assert.equal(P.marksOf(c.save).hero, r.reward.qty, 'exactly the shown amount');
  assert.equal(JSON.stringify(c.save.inv), inv0, 'no item from a quest');
  assert.equal(JSON.stringify(P.marksOf(s)), m0, 'input save untouched');
  // double click / stale screen: same expected tier again pays nothing
  const again = Q.claim(c.save, 'rift-hunt', 0, T0, D, ENV);
  assert.equal(again.ok, false); assert.equal(again.reason, 'stale');
  // reload: claimed tier is in the save itself
  const reloaded = Q.normalize(JSON.parse(JSON.stringify(c.save)), D);
  r = row(board(reloaded), 'rift-hunt');
  assert.equal(r.tier, 1); assert.equal(r.cur, 4); assert.equal(r.need, 3); assert.ok(r.claimable, '4 wins carry into tier 2 (3 wins)');
  const c2 = Q.claim(reloaded, 'rift-hunt', 1, T0, D, ENV);
  r = row(board(c2.save), 'rift-hunt');
  assert.equal(r.tier, 2); assert.equal(r.need, 7); assert.equal(r.shown, 4); assert.equal(r.ready, false);
  assert.equal(Q.claim(c2.save, 'rift-hunt', 2, T0, D, ENV).reason, 'not-earned');
});

test('bar caps at the target; the metric does not', () => {
  const s = fresh(); s.quests.stats.palWins = 40;
  const r = row(board(s), 'pal-patrol');
  assert.equal(r.cur, 40); assert.equal(r.shown, 1); assert.equal(r.need, 1);
  const [done, n] = claimAll(s, 'pal-patrol');
  assert.equal(n, 5, '1,3,8,15,25 earned; 45 not yet');
  assert.equal(row(board(done), 'pal-patrol').need, 45);
});

test('quests pay Training Marks only: Hero marks for combat, gear and training, Pal marks for Pal tracks', () => {
  const b = board(fresh());
  for (const r of b.rows) {
    assert.ok(['heroMarks', 'palMarks'].includes(r.reward.kind), r.id + ' pays ' + r.reward.kind);
    assert.equal(r.reward.kind, r.id.startsWith('pal-') ? 'palMarks' : 'heroMarks', r.id);
  }
  const s = fresh(); s.heroes.archer = { level: 1, xp: 0, skills: { gray: 2, green: 1, blue: 1, ult: 1 } }; s.sp = 3;
  const c = Q.claim(s, 'training', 0, T0, D, ENV);
  assert.ok(c.ok); assert.equal(c.save.sp, 3, 'skill points untouched'); assert.equal(P.marksOf(c.save).hero, row(board(s), 'training').reward.qty);
  assert.deepEqual(c.save.inv, s.inv);
});

test('unique counts: heroes, Pals and Story missions are counted once each', () => {
  const s = fresh();
  s.heroes.taunt = { level: 5, xp: 0 }; s.heroes.archer = { level: 3, xp: 0 };
  s.quests.stats.palsWon = ['guard', 'guard', 'spark', 'ghost'];
  s.story.best = { 'ch01-m01': 1, 'ch01-m15': 3, 'ch01-m30': 2, 'ch01-m45': 3, 'ch02-m15': 1, 'ch99-m01': 3 };
  const n = Q.normalize(s, D); const b = board(n);
  assert.deepEqual(n.quests.stats.palsWon, ['guard', 'spark']);
  assert.equal(row(b, 'pal-partners').cur, 2);
  assert.equal(row(b, 'squad-drills').cur, 2, 'level 2+ heroes');
  assert.equal(row(b, 'trailblazer').cur, 5, 'unknown mission ids ignored');
  assert.equal(row(b, 'clean-clear').cur, 2);
  assert.equal(row(b, 'checkpoint').cur, 3);
  assert.equal(row(b, 'rift-seal').cur, 1);
  // replaying a cleared mission adds nothing
  const replay = JSON.parse(JSON.stringify(n)); replay.story.best['ch01-m01'] = 3;
  assert.equal(row(board(replay), 'trailblazer').cur, 5);
});

test('final tier: Complete, no reward, sorted last, claim refused', () => {
  let s = fresh(); s.quests.stats.palsWon = ['guard', 'spark'];
  [s] = claimAll(s, 'pal-partners');
  const b = board(s), r = row(b, 'pal-partners');
  assert.equal(r.complete, true); assert.equal(r.reward, null); assert.equal(r.tier, 2);
  assert.equal(b.rows[b.rows.length - 1].id, 'pal-partners');
  assert.equal(Q.claim(s, 'pal-partners', 2, T0, D, ENV).reason, 'complete');
});

test('a player past many thresholds claims each tier once, in order', () => {
  const s = fresh();
  for (const h of D.heroes) s.heroes[h.id] = { level: 10, xp: 0 };
  const [done, n] = claimAll(s, 'squad-drills');
  assert.equal(n, 6);
  assert.equal(P.marksOf(done).hero, 6 * row(board(s), 'squad-drills').reward.qty, 'one payout per tier, no more');
  assert.deepEqual(done.inv, s.inv, 'no gear');
});

test('explicit id migration carries claims to the renamed track', () => {
  const cfg = JSON.parse(JSON.stringify(CFG)); cfg.renames = { 'old-hunt': 'rift-hunt' };
  const s = fresh(); s.quests.claimed = { 'old-hunt': 2 };
  assert.deepEqual(Q.normalize(s, D, cfg).quests.claimed, { 'rift-hunt': 2 });
});

test('reward config: gear, Energy, skill points or an empty amount are refused, never half-paid', () => {
  const s = fresh(); s.quests.stats.riftWins = 1;
  for (const bad of [{ kind: 'gear', quantity: 1, star: 1, slotRotation: ['weapon'] }, { kind: 'energy', quantity: 5 }, { kind: 'skillPoints', quantity: 1 }, { kind: 'heroMarks', quantity: 0 }, { kind: 'gold', quantity: 50 }]) {
    const cfg = JSON.parse(JSON.stringify(CFG)); cfg.starterRewards.default = bad;
    const r = Q.claim(s, 'rift-hunt', 0, T0, D, ENV, cfg);
    assert.equal(r.ok, false, bad.kind); assert.equal(r.reason, 'bad-reward'); assert.equal(r.save, s);
  }
});
