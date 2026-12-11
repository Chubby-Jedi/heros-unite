// Class gear, Story-only gear sources, Training Marks and the class-gear save migration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = require('../src/data.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const C = require('../src/campaign.js');
const Q = require('../src/quests.js');
const CG = require('../src/classgear.js');
const CFG = require('../src/questtracks.js');

const ROOT = path.join(__dirname, '..');
const T0 = 1_700_000_000_000;
const SLOTS = D.gear.slots.map(s => s.id);
const ENV = { story: { missionIds: C.allIds(D), kindOf: id => C.kindOf(id, D) } };
const rng = seed => E.mulberry32(seed);
const IDS = ['taunt', 'warden', 'duelist', 'hexer', 'healer'];
const fresh = () => Q.normalize(C.normalize(P.newSave(), T0, D), D);
function memStore(init) { const m = new Map(Object.entries(init || {})); return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; }

// ---- classes and art --------------------------------------------------------------------------
test('generated classgear.js matches the JSON; 7 classes x 6 slots = 42 bindings, every icon on disk', () => {
  assert.deepEqual(CG, JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/class-gear/class-gear-art.json'), 'utf8')));
  assert.deepEqual(P.classIds(), ['tank', 'bruiser', 'mage', 'sharpshooter', 'healer', 'support', 'disruptor']);
  const icons = new Set();
  for (const c of P.classIds()) {
    assert.deepEqual(Object.keys(CG.classes[c].pieces).sort(), SLOTS.slice().sort(), c);
    for (const sl of SLOTS) {
      const pc = CG.classes[c].pieces[sl];
      assert.ok(pc.name && pc.name.trim(), `${c} ${sl} name`);
      assert.equal(pc.icon, `assets/class-gear/${c}-${sl}.png`); assert.ok(fs.existsSync(path.join(ROOT, pc.icon)), pc.icon);
      icons.add(pc.icon);
    }
  }
  assert.equal(icons.size, 42, 'one distinct base icon per class/slot, none per tier');
  for (const k of ['heroTrainingMarks', 'palTrainingMarks']) assert.ok(fs.existsSync(path.join(ROOT, CG.currencies[k].icon)), k);
});

test('class comes from each hero\'s live role; ids, names and roles unchanged; Zora stays a Bruiser', () => {
  const want = { taunt: ['Knight Reaver', 'tank'], warden: ['Paladin Jay', 'tank'], anvil: ['Andy', 'bruiser'], duelist: ['Zora', 'bruiser'],
    archer: ['Bowflex', 'sharpshooter'], hexer: ['Guston', 'disruptor'], healer: ['Kissamee', 'healer'], drummer: ['Goober', 'support'], mage: ['Mishi', 'mage'],
    wickett: ['Wickett', 'healer'], dockjaw: ['Dockjaw', 'tank'], alice: ['Alice', 'disruptor'] };
  assert.deepEqual(D.heroes.map(h => h.id).sort(), Object.keys(want).sort());
  for (const h of D.heroes) { assert.equal(h.name, want[h.id][0]); assert.equal(P.classOf(h.id), want[h.id][1], h.id); assert.equal(CG.classes[P.classOf(h.id)].role, h.role); }
  assert.equal(D.heroes.find(h => h.id === 'duelist').role, 'Bruiser');
  // every class has a live hero (no orphan sets), and the mapping is by role, not order
  for (const c of P.classIds()) assert.ok(D.heroes.some(h => P.classOf(h.id) === c), c);
  const D2 = Object.assign({}, D, { heroes: D.heroes.map(h => (h.id === 'duelist' ? Object.assign({}, h, { role: 'Mage' }) : h)) });
  assert.equal(P.classOf('duelist', D2), 'mage', 'driven by data, not a hard-coded list');
  const D3 = Object.assign({}, D, { heroes: D.heroes.map(h => (h.id === 'duelist' ? Object.assign({}, h, { role: 'Pirate' }) : h)) });
  assert.equal(P.classOf('duelist', D3), null, 'an unmapped role gets no class rather than a guess');
});

// ---- equip rules -------------------------------------------------------------------------------
test('class rejection both ways: Bruiser gear never fits a Mage and Mage gear never fits a Bruiser', () => {
  const s = P.newSave(); s.inv = { 'bruiser:weapon:1': 1, 'mage:weapon:1': 1 };
  assert.equal(P.equip(s, 'mage', 'weapon', D, 'bruiser:weapon:1').reason, 'wrong-class');
  assert.equal(P.equip(s, 'anvil', 'weapon', D, 'mage:weapon:1').reason, 'wrong-class');
  assert.equal(P.whyNot(s, 'mage', 'bruiser:weapon:1'), 'wrong-class'); assert.equal(P.whyNot(s, 'duelist', 'mage:weapon:1'), 'wrong-class');
  // without a picked item it still only consumes the hero's own class piece
  const onlyBruiser = Object.assign(P.newSave(), { inv: { 'bruiser:weapon:1': 3 } });
  assert.equal(P.equip(onlyBruiser, 'mage', 'weapon').reason, 'missing');
  const m = P.equip(s, 'mage', 'weapon', D, 'mage:weapon:1'); assert.ok(m.ok);
  assert.deepEqual(m.save.inv, { 'bruiser:weapon:1': 1 }, 'the right item was consumed');
  const b = P.equip(s, 'anvil', 'weapon', D, 'bruiser:weapon:1'); assert.ok(b.ok); assert.deepEqual(b.save.inv, { 'mage:weapon:1': 1 });
  // same class heroes share one pool
  const two = Object.assign(P.newSave(), { inv: { 'tank:helm:1': 2 } });
  const t1 = P.equip(two, 'taunt', 'helm'), t2 = P.equip(t1.save, 'warden', 'helm');
  assert.ok(t1.ok && t2.ok); assert.deepEqual(t2.save.inv, {});
});

test('slot and tier must match too; legacy and junk ids are not equipment', () => {
  const s = Object.assign(P.newSave(), { inv: { 'mage:helm:1': 1, 'mage:weapon:2': 1, 'weapon-1': 4 }, heroes: {} });
  assert.equal(P.equip(s, 'mage', 'weapon', D, 'mage:helm:1').reason, 'wrong-slot');
  assert.equal(P.equip(s, 'mage', 'weapon', D, 'mage:weapon:2').reason, 'wrong-tier');
  assert.equal(P.equip(s, 'mage', 'weapon', D, 'weapon-1').reason, 'not-class-gear');
  assert.equal(P.equip(s, 'mage', 'weapon').reason, 'missing', 'legacy stock is never pulled in');
  for (const bad of ['mage:weapon:0', 'mage:weapon:7', 'wizard:weapon:1', 'mage:cape:1', 'mage:weapon:1:x', '']) assert.equal(P.parseItem(bad), null, bad);
  assert.equal(P.equip(s, 'nobody', 'weapon').reason, 'no-such-slot');
});

// ---- gear sources ------------------------------------------------------------------------------
function storySave(energy = 500) { const s = fresh(); s.story.energy = { amount: energy, at: T0 }; return s; }
function play(s, mid, win, seed = 1) {
  s.story.best = Object.assign({}, s.story.best); // unlock: mark everything before mid as cleared
  for (const id of C.allIds(D)) { if (id === mid) break; s.story.best[id] = s.story.best[id] || 1; }
  const st = C.startFight(s, mid, T0, D); assert.ok(st.ok, st.reason);
  return C.settleFight(st.save, st.token, { win, fallen: [], heroIds: IDS, palId: 'guard', wave: 3, waves: 3 }, rng(seed), D);
}

test('gear sources: Story wins and legal sweeps award displayed class items; defeats, bad sweeps, quests and Rift award none', () => {
  const mid = 'ch01-m15', shown = new Set(C.rewardsOf(storySave(), mid, D).loot.picks.map(x => x.item));
  // played win: guaranteed mini-boss drops, all from the displayed table
  const w = play(storySave(), mid, true); assert.ok(w.drops.length >= 1);
  for (const it of w.drops) { assert.ok(shown.has(it), it); assert.ok(P.parseItem(it)); }
  // the lineup has no Mage, yet a Mage table still pays Mage pieces: drops never follow the squad
  const mageMid = C.allIds(D).find(id => C.lootOf(id, D).cls === 'mage' && C.kindOf(id, D) !== 'normal');
  const mw = play(storySave(), mageMid, true, 7);
  assert.ok(mw.drops.length && mw.drops.every(it => P.parseItem(it).cls === 'mage'));
  // defeat: nothing
  const l = play(storySave(), mid, false); assert.deepEqual(l.drops, []); assert.deepEqual(l.save.inv, {});
  // legal sweep pays from the same table; illegal sweeps pay nothing and change nothing
  let s = w.save; s.story.best[mid] = 3; s.story.lineup[mid] = IDS; s.story.energy = { amount: 500, at: T0 };
  const sw = C.sweep(s, mid, 5, T0, rng(3), D, s.story.seq); assert.ok(sw.ok); assert.ok(sw.drops.length >= 5);
  for (const it of sw.drops) assert.ok(shown.has(it));
  const noStar = storySave(); noStar.story.best[mid] = 2;
  for (const [sv, n, seq] of [[noStar, 5, undefined], [Object.assign({}, s, { story: Object.assign({}, s.story, { energy: { amount: 0, at: T0 } }) }), 5, undefined], [s, 0, undefined], [s, 51, undefined], [s, 5, s.story.seq - 1]]) {
    const r = C.sweep(sv, mid, n, T0, rng(3), D, seq);
    assert.equal(r.ok, false); assert.equal(r.save, sv);
  }
  // quests: claiming every earned tier of every track adds no item
  let q = fresh(); q.quests.stats = { riftWins: 500, riftBestTier: 5, palWins: 500, palsWon: ['guard', 'spark'], equips: 500 };
  for (const h of D.heroes) q.heroes[h.id] = { level: 10, xp: 0, prestige: 6, skills: { gray: 100, green: 100, blue: 100, ult: 100 } };
  for (const id of C.allIds(D)) q.story.best[id] = 3;
  let claims = 0;
  for (;;) { const r = Q.board(q, T0, D, ENV).rows.find(x => x.claimable); if (!r) break; const c = Q.claim(q, r.id, r.tier, T0, D, ENV); assert.ok(c.ok); q = c.save; claims++; }
  assert.ok(claims > 50); assert.deepEqual(q.inv, {}); assert.deepEqual(q.legacyInv, {});
  // standalone Rift, win and loss
  for (const win of [true, false]) { const r = P.applyResult(fresh(), { heroIds: IDS, win, key: 'k', time: 30, tier: 4, rng: Math.random, palId: 'guard' }, D); assert.deepEqual(r.save.inv, {}); }
});

test('source audit: only campaign.js (Story) and merchant.js (one Quartermaster purchase) add items to save.inv; quests.js and the UI never write it', () => {
  const src = f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  const adds = /\binv\[[^\]]+\]\s*=\s*\([^)]*\)\s*\+|\binv\[[^\]]+\]\s*\+\+|\binv\[[^\]]+\]\s*\+=/;
  for (const f of fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js'))) {
    const hits = src(f).split('\n').filter(l => adds.test(l));
    if (f === 'campaign.js') assert.equal(hits.length, 2, 'settleFight and sweep');
    else if (f === 'merchant.js') assert.equal(hits.length, 1, 'the one Quartermaster grant (a narrow, approved exception)');
    else assert.deepEqual(hits, [], f);
  }
  assert.doesNotMatch(src('quests.js'), /\.inv\b/); assert.doesNotMatch(src('ui.js'), /save\.inv\s*=|\.inv\[[^\]]+\]\s*=/);
});

// ---- Training Marks ----------------------------------------------------------------------------
test('Hero marks buy exactly one level through the XP path; costs from data; no negatives, no past the cap', () => {
  let s = fresh(); s.marks = { hero: 3, pal: 0 }; s.heroes.mage = { level: 1, xp: 40 };
  const c1 = D.training.hero.costs[1];
  let r = P.trainHero(s, 'mage', D); assert.ok(r.ok); assert.equal(r.level, 2); assert.equal(r.cost, c1);
  assert.equal(P.marksOf(r.save).hero, 3 - c1); assert.deepEqual(r.save.heroes.mage, { level: 2, xp: 0 });
  assert.deepEqual(s.heroes.mage, { level: 1, xp: 40 }, 'old save untouched');
  s = r.save; s.marks.hero = 0;
  r = P.trainHero(s, 'mage', D); assert.equal(r.reason, 'no-marks'); assert.equal(r.save, s);
  s.marks.hero = 1000; s.heroes.mage = { level: D.levels.max, xp: 0 };
  r = P.trainHero(s, 'mage', D); assert.equal(r.reason, 'max-level'); assert.equal(P.marksOf(r.save).hero, 1000);
  // a full climb costs the sum of the table and stops at max
  let t = fresh(); t.marks = { hero: 1000, pal: 0 }, n = 0;
  for (;;) { const x = P.trainHero(t, 'archer', D); if (!x.ok) { assert.equal(x.reason, 'max-level'); break; } t = x.save; n++; }
  assert.equal(n, D.levels.max - 1); assert.equal(P.marksOf(t).hero, 1000 - D.training.hero.costs.slice(1, D.levels.max).reduce((a, b) => a + b, 0));
  assert.equal(P.trainHero(fresh(), 'ghost', D).reason, 'no-such-hero');
  for (const bad of [{ hero: -5 }, { hero: 'lots' }, { hero: NaN }, null]) assert.equal(P.marksOf({ marks: bad }).hero, 0);
});

test('Pal marks buy Pal levels; the passive grows a little and caps; level 1 fights are unchanged', () => {
  let s = fresh(); s.marks = { hero: 0, pal: 100 };
  assert.equal(P.palLevel(s, 'guard'), 1);
  let r = P.trainPal(s, 'guard', D); assert.ok(r.ok); assert.equal(r.level, 2); assert.equal(P.marksOf(r.save).pal, 100 - D.training.pal.costs[1]);
  for (;;) { const x = P.trainPal(r.save, 'guard', D); if (!x.ok) { assert.equal(x.reason, 'max-level'); break; } r = x; }
  assert.equal(P.palLevel(r.save, 'guard'), D.training.pal.max);
  assert.equal(P.trainPal(fresh(), 'spark', D).reason, 'no-marks'); assert.equal(P.trainPal(s, 'ghost', D).reason, 'no-such-pal');
  const g = D.pals.find(p => p.id === 'guard');
  assert.equal(E.palAt(g, 1, D), g); assert.equal(E.palAt(g, undefined, D), g);
  assert.equal(E.palAt(g, 10, D).hpBonus, +(g.hpBonus + 9 * g.growth.hpBonus).toFixed(4));
  assert.equal(E.palAt(g, 99, D).hpBonus, E.palAt(g, 10, D).hpBonus, 'capped at max');
  assert.equal(E.palAt(g, 10, D).trigger, g.trigger, 'triggers do not change');
  const lineup = [{ id: 'taunt', row: 'front' }, { id: 'warden', row: 'front' }, { id: 'duelist', row: 'middle' }, { id: 'hexer', row: 'back' }, { id: 'healer', row: 'back' }];
  const a = E.createBattle({ lineup, palId: 'guard', seed: 1 }), b = E.createBattle({ lineup, palId: 'guard', seed: 1, palLevels: { guard: 10 } });
  assert.ok(b.heroes[0].maxHp > a.heroes[0].maxHp);
  assert.deepEqual(E.createBattle({ lineup, palId: 'guard', seed: 1, palLevels: { guard: 1 } }).heroes, a.heroes);
});

test('quest payouts can\'t feed themselves: one tier\'s marks never buy the next squad-drills tier', () => {
  const T = CFG.tracks.find(t => t.id === 'squad-drills').targets, qty = CFG.starterRewards[CFG.tracks.find(t => t.id === 'squad-drills').reward || 'default'].quantity;
  const costTo = (from, to) => D.training.hero.costs.slice(from, to).reduce((a, b) => a + b, 0);
  for (let k = 0; k + 1 < T.length; k++) {
    const [n0, l0] = T[k], [n1, l1] = T[k + 1];
    // cheapest route from exactly meeting tier k: raise the n0 heroes at l0, then n1-n0 more from level 1
    const need = Math.min(n0, n1) * costTo(l0, Math.max(l0, l1)) + Math.max(0, n1 - n0) * costTo(1, l1);
    assert.ok(need > qty, `tier ${k + 1} pays ${qty}, tier ${k + 2} needs ${need}`);
  }
  // Pal levels feed no quest metric, and nothing but marks buys a level
  assert.ok(!CFG.tracks.some(t => /pal level/i.test(t.metric)));
});

test('duplicate claims pay once; tiers claimed before the update stay claimed and pay nothing again', () => {
  const s = fresh(); s.quests.stats.riftWins = 3; s.quests.claimed = { 'rift-hunt': 1 }; // tier 1 claimed under the old gear rules
  const before = P.marksOf(s).hero;
  const b = Q.board(s, T0, D, ENV).rows.find(r => r.id === 'rift-hunt'); assert.equal(b.tier, 1); assert.ok(b.claimable);
  const c = Q.claim(s, 'rift-hunt', 1, T0, D, ENV); assert.ok(c.ok);
  assert.equal(P.marksOf(c.save).hero, before + b.reward.qty);
  const again = Q.claim(c.save, 'rift-hunt', 1, T0, D, ENV); assert.equal(again.reason, 'stale'); assert.equal(again.save, c.save);
  assert.equal(Q.claim(s, 'rift-hunt', 0, T0, D, ENV).reason, 'stale', 'the old tier can not be re-claimed');
});

// ---- migration ---------------------------------------------------------------------------------
function legacySave() {
  return { heroes: { anvil: { level: 6, xp: 30, star: 2, slots: { weapon: true, helm: true }, skills: { gray: 3, green: 1, blue: 1, ult: 1 } },
      mage: { level: 4, xp: 0, slots: { boots: true } }, ghost: { level: 2, xp: 0, slots: { helm: true } } },
    inv: { 'helm-1': 2, 'weapon-3': 1, 'boots-0': 1, 'armor-2': 0 }, gold: 777, sp: 9, spAt: T0, tierUnlocked: 2, records: { k: { w: 3, l: 1, best: 40 } },
    story: { v: 1, energy: { amount: 40, at: T0 }, best: { 'ch01-m01': 3 }, lineup: { 'ch01-m01': IDS }, pending: null, seq: 4 },
    quests: { v: 1, claimed: { 'rift-hunt': 2 }, stats: { riftWins: 3, riftBestTier: 2, palWins: 3, palsWon: ['guard'], equips: 9 } } };
}

test('migration binds worn legacy pieces to the wearer\'s class, keeps loose stock as labeled legacy, and is idempotent', () => {
  const old = legacySave(), raw = JSON.stringify(old);
  // the old gear rank lived in heroes[id].star; it is the Prestige tier under its new name
  const st0 = E.deriveStats(D.heroes.find(h => h.id === 'anvil'), 6, D, { prestige: old.heroes.anvil.star, slots: old.heroes.anvil.slots });
  const n = P.migrateGear(Object.assign(P.newSave(), old, { gearV: 0 }));
  assert.equal(JSON.stringify(old), raw, 'input untouched');
  assert.deepEqual(n.heroes.anvil.slots, { weapon: 'bruiser:weapon:2', helm: 'bruiser:helm:2' });
  assert.deepEqual(n.heroes.mage.slots, { boots: 'mage:boots:1' });
  assert.deepEqual(n.heroes.ghost, old.heroes.ghost, 'unknown hero untouched');
  const m = P.migrateSouls(n, old);
  assert.deepEqual(E.deriveStats(D.heroes.find(h => h.id === 'anvil'), 6, D, P.gearOf(m, 'anvil')), st0, 'stats unchanged');
  assert.equal(m.heroes.anvil.prestige, 2); assert.equal('star' in m.heroes.anvil, false, 'old gear rank renamed, not copied into Soul Stars');
  assert.deepEqual(n.inv, {}); assert.deepEqual(n.legacyInv, { 'helm-1': 2, 'weapon-3': 1, 'boots-0': 1 });
  for (const k of ['gold', 'sp', 'spAt', 'tierUnlocked', 'records', 'story', 'quests']) assert.deepEqual(n[k], old[k], k);
  assert.equal(n.gearV, P.GEAR_V);
  assert.deepEqual(P.migrateGear(n), n); assert.equal(P.migrateGear(n), n, 'second run is a no-op');
  // legacy stock can't be equipped or spent
  assert.equal(P.equip(n, 'mage', 'helm').reason, 'missing');
  // a newer build's save is left alone
  const future = Object.assign({}, n, { gearV: 9 }); assert.equal(P.migrateGear(future), future);
});

test('load() backs up the raw save once before migrating, then later loads are plain', () => {
  const raw = JSON.stringify(legacySave()), s1 = memStore({ [P.KEY]: raw });
  const a = P.load(s1);
  assert.equal(s1.getItem(P.BACKUP_KEY), raw); assert.equal(s1.getItem(P.KEY), raw, 'live save only changes on the next store');
  assert.equal(a.gearV, P.GEAR_V); assert.deepEqual(a.legacyInv, { 'helm-1': 2, 'weapon-3': 1, 'boots-0': 1 });
  P.store(s1, a);
  const b = P.load(s1); assert.deepEqual(b, a, 'reload is stable'); assert.equal(s1.getItem(P.BACKUP_KEY), raw, 'backup never overwritten');
  // a second legacy load (e.g. another tab) never replaces the first backup
  const s2 = memStore({ [P.KEY]: raw, [P.BACKUP_KEY]: 'older' }); P.load(s2); assert.equal(s2.getItem(P.BACKUP_KEY), 'older');
  // fresh players need no backup
  const s3 = memStore(); assert.equal(P.load(s3).gearV, P.GEAR_V); assert.equal(s3.getItem(P.BACKUP_KEY), null);
  assert.equal(P.KEY, 'heros-unite-save-v1');
});
