// Campaign variety add-on: regional enemy families, new foe mechanics (guard, lowest-HP targeting, marks on regular
// foes) and mission loot tables that feed the panel, played wins and Auto Finish from one resolver.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const C = require('../src/campaign.js');
const E = require('../src/engine.js');
const P = require('../src/progression.js');
const VA = require('../assets/story/variety/campaign-variety.json');
const P2 = require('../assets/story/story-phase2-art.json');

const T0 = 1_700_000_000_000;
const W = D.campaign.waves, L = D.campaign.loot;
const IDS = ['taunt', 'warden', 'duelist', 'hexer', 'healer'];
const LINEUP = IDS.map((id, i) => ({ id, row: ['front', 'front', 'middle', 'back', 'back'][i] }));
const all = () => C.allIds(D);
const enemiesOf = mid => C.encounter(mid, D).waves.flatMap(w => w.enemies);
const rng = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const fresh = () => { const s = C.normalize(P.newSave(), T0, D); s.story.energy.amount = 500; return s; };
const winOnce = (s, mid, r) => { const st = C.startFight(s, mid, T0, D); return C.settleFight(st.save, st.token, { win: true, fallen: [], heroIds: IDS, palId: 'guard', wave: 3, waves: 3 }, r, D); };

test('families and art match campaign-variety.json by id, and no asset id is unknown', () => {
  assert.deepEqual(W.chapterFamily, Array.from({ length: 20 }, (_, i) => VA.chapterFamily['ch' + String(i + 1).padStart(2, '0')]));
  for (const [fid, f] of Object.entries(VA.families)) {
    const ours = W.families[fid]; assert.ok(ours, fid);
    for (const m of f.members) { assert.ok([ours.T, ours.D, ours.E, ours.S].includes(m), `${fid} uses ${m}`); assert.ok(W.roster[m], m); assert.equal(W.roster[m].name, VA.enemies[m].name); }
  }
  for (const id of Object.keys(VA.enemies)) assert.ok(W.roster[id], 'variety enemy missing from roster: ' + id);
  const known = id => P2.enemies[id] || VA.enemies[id];
  for (const mid of all()) for (const f of enemiesOf(mid)) assert.ok(known(f.art), `${mid}: ${f.art}`);
  for (const t of Object.values(VA.loot.gearVisuals)) for (const sl of L.slots) assert.ok(t[sl] && t[sl].icon, sl);
});

test('regional enemies stay in their region (late-chapter escorts excepted) and each family has several distinct rosters', () => {
  const home = {}; for (const [fid, f] of Object.entries(VA.families)) for (const m of f.members) home[m] = fid;
  const rosters = {};
  for (const mid of all()) {
    const p = C.parse(mid, D), fam = W.chapterFamily[p.ch - 1];
    for (const f of enemiesOf(mid)) {
      if (f.boss || !home[f.art] || home[f.art] === fam) continue;
      const esc = W.families[fam].escort;
      assert.ok(p.ch >= W.escort.fromChapter && home[f.art] === esc && f.art === W.families[esc].D, `${mid}: ${f.art} from ${home[f.art]} in ${fam}`);
    }
    if (p.kind === 'normal' && !(p.ch === 1 && p.m <= 5)) (rosters[fam] = rosters[fam] || new Set()).add(C.encounter(mid, D).waves.map(w => w.enemies.map(e => e.art).join('+')).join(' / '));
  }
  for (const [fam, set] of Object.entries(rosters)) assert.ok(set.size >= 10, `${fam}: ${set.size} distinct rosters`);
  // neighbouring chapters of different families really look different
  const arts = mid => new Set(enemiesOf(mid).filter(f => !f.boss).map(f => f.art));
  const a = arts('ch02-m20'), b = arts('ch03-m20');
  assert.ok([...b].some(x => !a.has(x)), 'ch02 vs ch03');
});

test('late chapters bring an occasional cross-family escort, early chapters never', () => {
  let late = 0;
  for (const mid of all()) {
    const p = C.parse(mid, D), fam = W.chapterFamily[p.ch - 1], esc = W.families[W.families[fam].escort].D;
    const has = C.encounter(mid, D).waves[1].enemies.some(f => f.art === esc && !Object.values(W.families[fam]).includes(esc));
    if (p.ch < W.escort.fromChapter) assert.equal(has, false, mid);
    else if (has) late++;
  }
  assert.ok(late >= 30 && late <= 200, 'escort missions: ' + late);
});

test('no wave stacks healers or shield-casters, and early chapters hold one bolt-caster per wave at most', () => {
  const sup = a => W.roster[a] && (W.roster[a].heal || (W.roster[a].guard && W.roster[a].guard.ally));
  const bolt = a => W.roster[a] && W.roster[a].bolt;
  for (const mid of all()) {
    const p = C.parse(mid, D);
    for (const w of C.encounter(mid, D).waves) {
      const arts = w.enemies.filter(f => !f.boss).map(f => f.art);
      assert.ok(arts.filter(sup).length <= 1, `${mid} healers: ${arts}`);
      if (p.ch <= W.earlyCalm) assert.ok(arts.filter(bolt).length <= 1, `${mid} bolts: ${arts}`);
    }
  }
  // the opening missions stay the gentle fixed sets
  for (let m = 1; m <= 5; m++) for (const f of enemiesOf(C.id(1, m))) assert.ok(['mossguard', 'thorn-hound', 'shardbow', 'rift-scribe'].includes(f.art));
});

test('every shown ability is backed by an engine field, and the named bosses stay in wave 3 of 15/30/45', () => {
  for (const [id, R] of Object.entries(W.roster)) if (VA.enemies[id]) {
    assert.ok(R.ability, id + ' needs an ability line');
    const backed = R.bolt || R.heal || R.guard || R.mark || R.targets === 'lowest' || R.aspd >= 2 || ['back', 'front'].includes(R.targets);
    assert.ok(backed, id);
    if (/guard|barrier|plating|shields its/i.test(R.ability)) assert.ok(R.guard, id + ': text promises a guard');
    if (/marks|leap|lunge/i.test(R.ability)) assert.ok(R.mark, id + ': text promises a mark');
    if (/heals/i.test(R.ability)) assert.ok(R.heal, id + ': text promises a heal');
    if (/lowest HP/i.test(R.ability)) assert.equal(R.targets, 'lowest', id);
  }
  for (const mid of all()) {
    const p = C.parse(mid, D), e = C.encounter(mid, D);
    e.waves.forEach((w, i) => assert.equal(w.enemies.filter(f => f.boss).length, i === 2 && p.kind !== 'normal' ? 1 : 0, mid));
    assert.equal(C.costOf(mid, D), (5 + Math.floor((p.ch - 1) / 4)) * (p.kind === 'normal' ? 1 : 2), mid);
  }
});

test('guard soaks damage then breaks; it only exists on foes that have one (Rift boss untouched)', () => {
  const enc = { id: 'x', kind: 'normal', chapter: 3, mission: 2, waveSecs: 75, transitionSecs: 2, waves: [
    { enemies: [Object.assign({}, C.encounter('ch03-m20', D).waves[0].enemies[0], { eid: 'w1-1', name: 'Kiln', art: 'kilnback', hp: 5000, guard: { when: 'start', pct: 0.4, secs: 9 } })] },
    { enemies: [{ eid: 'w2-1', name: 'a', art: 'mossguard', hp: 10, patk: 1, matk: 1, armor: 0, mdef: 0, aspd: 2, dmg: 'phys', targets: 'front' }] },
    { enemies: [{ eid: 'w3-1', name: 'b', art: 'mossguard', hp: 10, patk: 1, matk: 1, armor: 0, mdef: 0, aspd: 2, dmg: 'phys', targets: 'front' }] }] };
  const b = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 3, data: D, encounter: enc });
  E.step(b, 0.05);
  const k = b.enemies[0];
  assert.ok(k.guard && k.guard.hp === 2000, 'guard up at the start');
  let n = 0; while (k.guard && n++ < 4000) { E.step(b, 0.05); }
  assert.equal(k.guard, null);
  assert.ok(b.events.some(e => e.kind === 'guard') || b.timeline.some(t => t.type === 'guard'));
  assert.ok(k.hp <= 5000);
  const rift = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 3, data: D, tier: 0 });
  assert.equal(rift.enemies[0].cfg.guard, undefined);
});

test('lowest-HP targeting and marks on regular foes do what their text says', () => {
  const base = { patk: 50, matk: 50, armor: 0, mdef: 0, dmg: 'magic' };
  const glass = Object.assign({ eid: 'w1-1', name: 'Pale Glass', art: 'pale-glass', hp: 1e6, aspd: 1, targets: 'lowest' }, base);
  const filler = eid => ({ eid, name: 'f', art: 'mossguard', hp: 10, patk: 1, matk: 1, armor: 0, mdef: 0, aspd: 9, dmg: 'phys', targets: 'front' });
  const b = E.createBattle({ lineup: LINEUP, palId: 'guard', seed: 5, data: D, encounter: { id: 'x', waves: [{ enemies: [glass] }, { enemies: [filler('w2-1')] }, { enemies: [filler('w3-1')] }], waveSecs: 75, transitionSecs: 2 } });
  b.heroes[3].hp = Math.round(b.heroes[3].maxHp * 0.3); // the hexer is the most hurt
  b.events.length = 0;
  let n = 0; while (!b.events.some(e => e.type === 'attack' && e.source === 'w1-1') && n++ < 400) E.step(b, 0.05);
  assert.equal(b.events.find(e => e.type === 'attack' && e.source === 'w1-1').target, 'hexer');
  // Clinker Jack's mark comes from data and slams for hit x its own attack
  const cj = C.encounter('ch03-m20', D).waves.flatMap(w => w.enemies).find(f => f.art === 'clinker-jack')
    || C.encounter('ch09-m11', D).waves.flatMap(w => w.enemies).find(f => f.art === 'clinker-jack');
  if (cj) { assert.ok(cj.mark && cj.mark.slamDmg > 0); assert.ok(Math.abs(cj.mark.slamDmg - cj.patk * W.roster['clinker-jack'].mark.hit) <= 1.5); }
});

test('every class x slot x tier can be farmed; chapter 1 and 20 cover all 42 class/slot pairs at their tiers', () => {
  const where = {}, classes = P.classIds();
  for (const mid of all()) for (const x of C.lootOf(mid, D).picks) (where[x.item] = where[x.item] || []).push(mid);
  for (let star = 1; star <= D.gear.maxPrestige; star++) for (const c of classes) for (const sl of D.gear.slots) assert.ok(where[P.itemId(c, sl.id, star)], `${c}:${sl.id}:${star} drops nowhere`);
  // early: the first 14 missions of chapter 1 already reach every class/slot (Common)
  const early = new Set(); for (let m = 1; m <= 14; m++) for (const x of C.lootOf(C.id(1, m), D).picks) early.add(x.item);
  assert.equal(early.size, 42);
  const inCh = (item, a, b) => where[item].some(mid => { const ch = C.parse(mid, D).ch; return ch >= a && ch <= b; });
  for (const c of classes) for (const sl of D.gear.slots) { assert.ok(inCh(P.itemId(c, sl.id, 1), 1, 1)); assert.ok(inCh(P.itemId(c, sl.id, 6), 20, 20)); }
  // bands follow data; a regular table is one class, three distinct slots, weighted 50/30/20; every item parses
  for (const mid of ['ch01-m01', 'ch04-m45', 'ch05-m01', 'ch12-m30', 'ch13-m02', 'ch19-m44', 'ch20-m45']) {
    const t = C.lootOf(mid, D), ch = C.parse(mid, D).ch;
    assert.equal(t.tier, L.bands.find(b => ch <= b.lastChapter).tier, mid);
    assert.equal(new Set(t.picks.map(x => x.slot)).size, 3); assert.deepEqual(t.picks.map(x => x.weight), [50, 30, 20]);
    assert.equal(new Set(t.picks.map(x => x.cls)).size, 1); assert.equal(t.cls, t.picks[0].cls);
    for (const x of t.picks) assert.deepEqual(P.parseItem(x.item), { cls: x.cls, slot: x.slot, tier: t.tier });
    assert.ok(Object.isFrozen(t) && Object.isFrozen(t.picks[0]), 'immutable');
  }
});

test('an override replaces a mission table and is what wins award; a bad override entry drops nothing', () => {
  const D2 = JSON.parse(JSON.stringify(D)); D2.gear = D.gear; D2.heroes = D.heroes; D2.pals = D.pals; D2.levels = D.levels; D2.rules = D.rules; D2.statRules = D.statRules;
  D2.campaign.loot.overrides = { 'ch01-m01': { tier: 2, picks: [['healer', 'boots', 1], ['wizard', 'boots', 5], ['healer', 'cape', 5]] } };
  const t = C.lootOf('ch01-m01', D2);
  assert.deepEqual(t.picks.map(x => x.item), ['healer:boots:2']);
  assert.deepEqual(C.rollLoot(t, 4, rng(1)), ['healer:boots:2', 'healer:boots:2', 'healer:boots:2', 'healer:boots:2']);
});

test('played wins and Auto Finish award only items from the displayed table, at the displayed odds', () => {
  for (const mid of ['ch01-m07', 'ch09-m30', 'ch20-m45']) {
    const shown = new Set(C.rewardsOf(fresh(), mid, D).loot.picks.map(x => x.item));
    let s = fresh(); s.story.best[C.prevId ? C.prevId(mid, D) || mid : mid] = 3;
    for (let ch = 1; ch <= C.parse(mid, D).ch; ch++) for (let m = 1; m <= 45; m++) { const id = C.id(ch, m); if (id === mid) break; s.story.best[id] = 3; }
    const r = rng(7);
    const got = [];
    for (let i = 0; i < 25; i++) { s.story.energy = { amount: 500, at: T0 }; const w = winOnce(s, mid, r); assert.ok(w.ok); s = w.save; got.push(...w.drops); }
    s.story.energy = { amount: 500, at: T0 };
    const sw = C.sweep(s, mid, 'max', T0, r, D);
    assert.ok(sw.ok); got.push(...sw.drops);
    assert.ok(got.length > 10, mid + ' rolled ' + got.length);
    for (const it of got) assert.ok(shown.has(it), `${mid} awarded ${it}, panel shows ${[...shown]}`);
  }
  // odds: many seeded picks land near 50/30/20
  const t = C.lootOf('ch06-m10', D), r = rng(99), cnt = {};
  for (const it of C.rollLoot(t, 20000, r)) cnt[it] = (cnt[it] || 0) + 1;
  t.picks.forEach(x => assert.ok(Math.abs(cnt[x.item] / 20000 - x.chance) < 0.015, `${x.item} ${cnt[x.item] / 20000} vs ${x.chance}`));
});

test('first-clear gear is paid once, never by Auto Finish; a loss pays no gear and keeps the save’s best', () => {
  const mid = 'ch01-m15'; // first clear: 1 + 1 guaranteed pieces (repeat 1, first 1) at r = 0.999 (no fractional extra)
  let s = fresh(); for (let m = 1; m < 15; m++) s.story.best[C.id(1, m)] = 3;
  const R = D.campaign.rewards, k = 'mini1';
  const first = winOnce(s, mid, () => 0.999);
  assert.equal(first.drops.length, Math.floor(R.repeat[k].drops) + Math.floor(R.first[k].drops));
  const again = winOnce(first.save, mid, () => 0.999);
  assert.equal(again.drops.length, Math.floor(R.repeat[k].drops));
  const sw = C.sweep(again.save, mid, 5, T0, () => 0.999, D);
  assert.equal(sw.drops.length, 5 * Math.floor(R.repeat[k].drops));
  assert.equal(C.rewardsOf(again.save, mid, D).firstBonus, null);
  assert.ok(C.rewardsOf(s, mid, D).firstBonus.gear >= 0);
  // loss
  const st = C.startFight(again.save, mid, T0, D);
  const lost = C.settleFight(st.save, st.token, { win: false, fallen: IDS, heroIds: IDS, palId: 'guard', wave: 2, waves: 3 }, () => 0, D);
  assert.deepEqual(lost.drops, []); assert.equal(lost.gold, 0); assert.equal(lost.save.story.best[mid], again.save.story.best[mid]);
  assert.deepEqual(lost.save.inv, again.save.inv);
});

test('old saves still load: completion, items and storage key untouched by the new content', () => {
  const old = Object.assign(P.newSave(), { gold: 123, inv: { 'helm-1': 2 }, story: { v: 1, energy: { amount: 40, at: T0 }, best: { 'ch01-m01': 3, 'ch03-m10': 2 }, lineup: { 'ch01-m01': IDS }, pending: null, seq: 4 } });
  const n = C.normalize(JSON.parse(JSON.stringify(old)), T0, D);
  assert.equal(n.story.best['ch01-m01'], 3); assert.equal(n.story.best['ch03-m10'], 2); assert.equal(n.gold, 123); assert.deepEqual(n.inv, { 'helm-1': 2 });
  assert.ok(C.canSweep(n, 'ch01-m01'));
  assert.equal(require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/progression.js'), 'utf8').includes("'heros-unite-save-v1'"), true);
});
