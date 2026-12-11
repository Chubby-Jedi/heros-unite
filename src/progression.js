// Heros Unite progression: XP, levels and the save file. Pure functions plus thin storage helpers.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const DEFAULT_CG = NODE ? require('./classgear.js') : root.HU_CLASS_GEAR;
  const E = NODE ? require('./engine.js') : root.HU_ENGINE; // glyph profiles live with the stat rules
  const DEFAULT_GLYPHS = NODE ? require('./glyphs.js') : root.HU_GLYPHS;
  const DEFAULT_RELICS = NODE ? require('./relics.js') : root.HU_RELICS;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE; // hero ownership and Soul Stars
  const AW = NODE ? require('./awakening.js') : root.HU_AWAKENING; // Awakening tracks (save.awakening)
  const KEY = 'heros-unite-save-v1';
  // A copy of the raw save from before the class-gear migration, written once and never overwritten.
  const BACKUP_KEY = 'heros-unite-save-v1-backup-before-class-gear';

  function newSave(data) {
    data = data || DEFAULT_DATA;
    // a brand-new save owns only the starter squad (soulforge-rules.json); load() grandfathers older saves instead
    return { heroes: {}, lastLineup: null, lastPal: null, records: {}, sp: data.skills.startPoints, spAt: null, tierUnlocked: 0, inv: {}, gold: 0, gearV: 2, legacyInv: {}, marks: { hero: 0, pal: 0 }, palLevels: {}, souls: SF.fresh(data) };
  }

  function heroProgress(save, id) { return save.heroes[id] || { level: 1, xp: 0 }; }

  function levelsOf(save) {
    const out = {};
    for (const id in save.heroes) out[id] = save.heroes[id].level;
    return out;
  }

  // ---- Skill points and skill levels ----
  const TIERS = ['gray', 'green', 'blue', 'ult'];
  const msPerPoint = data => 86400000 / data.skills.perDay;

  // Bank points earned since spAt. Nothing accrues while the bank is full. Returns a new save
  // plus ms until the next point (0 when full).
  function tickSkillPoints(save, now, data) {
    data = data || DEFAULT_DATA;
    const K = data.skills, per = msPerPoint(data), next = Object.assign({}, save);
    if (typeof next.sp !== 'number' || !isFinite(next.sp)) next.sp = K.startPoints;
    if (typeof next.spAt !== 'number' || next.spAt > now) next.spAt = now;
    if (next.sp >= K.cap) { next.spAt = now; return { save: next, nextIn: 0 }; }
    const earned = Math.floor((now - next.spAt) / per);
    if (earned > 0) {
      next.sp = Math.min(K.cap, next.sp + earned);
      next.spAt = next.sp >= K.cap ? now : next.spAt + earned * per;
    }
    return { save: next, nextIn: next.sp >= K.cap ? 0 : per - (now - next.spAt) };
  }

  function skillLevel(save, id, tier) {
    const h = save.heroes[id];
    return (h && h.skills && h.skills[tier]) || 1;
  }

  function skillLevelsOf(save) {
    const out = {};
    for (const id in save.heroes) if (save.heroes[id].skills) out[id] = Object.assign({}, save.heroes[id].skills);
    return out;
  }

  // Spend points to raise one ability. Never throws: { ok, reason, save }.
  function upgradeSkill(save, id, tier, data) {
    data = data || DEFAULT_DATA;
    const K = data.skills;
    const hd = data.heroes.find(h => h.id === id);
    if (!hd || !TIERS.includes(tier) || !hd[tier]) return { ok: false, reason: 'no-such-skill', save }; // a kit without that tier
    const lv = skillLevel(save, id, tier);
    if (lv >= K.max) return { ok: false, reason: 'max-level', save };
    if ((save.sp || 0) < K.costPerLevel) return { ok: false, reason: 'no-points', save };
    const next = JSON.parse(JSON.stringify(save));
    const h = next.heroes[id] = Object.assign({ level: 1, xp: 0 }, next.heroes[id]);
    h.skills = Object.assign({ gray: 1, green: 1, blue: 1, ult: 1 }, h.skills);
    h.skills[tier] = lv + 1;
    // spending from a full bank starts the refill clock now
    if (next.sp >= K.cap) next.spAt = null;
    next.sp -= K.costPerLevel;
    return { ok: true, save: next, level: lv + 1 };
  }

  // ---- Gear and Prestige ----
  // A hero's Prestige tier (1 Common .. 6 Mythic, save.heroes[id].prestige) is the gear rank: it picks which item tier
  // fits and is shown as the portrait border. It is not a Soul Star (src/soulforge.js) and neither changes the other.
  // Item ids are '<classId>:<slot>:<tier>', e.g. 'bruiser:weapon:1' (a Common Bruiser weapon). Classes come from
  // assets/class-gear/class-gear-art.json (src/classgear.js); a hero's class is the one whose role is the hero's live
  // data.js role. save.inv counts unequipped class pieces. Pre-class saves kept generic '<slot>-<star>' pieces: those
  // move once to save.legacyInv (see migrateGear) and can't be equipped. hero.slots[slot] = the item id worn there.
  // New gear comes from Story missions (campaign.js) and limited Merchant stock (merchant.js); nothing in this file creates an item.
  const classIds = cg => Object.keys((cg || DEFAULT_CG).classes);
  function classOf(heroId, data, cg) {
    data = data || DEFAULT_DATA; cg = cg || DEFAULT_CG;
    const h = data.heroes.find(x => x.id === heroId); if (!h) return null;
    const hit = classIds(cg).filter(c => cg.classes[c].role === h.role);
    return hit.length === 1 ? hit[0] : null; // no guessing: an unmapped or ambiguous role has no class gear
  }
  const itemId = (cls, slot, tier) => cls + ':' + slot + ':' + tier;
  // { cls, slot, tier } for a valid class item, else null (legacy ids, unknown class/slot, tier out of range).
  function parseItem(it, data, cg) {
    data = data || DEFAULT_DATA; cg = cg || DEFAULT_CG;
    const m = /^([a-z]+):([a-z]+):(\d+)$/.exec(String(it));
    if (!m || !cg.classes[m[1]] || !data.gear.slots.some(s => s.id === m[2])) return null;
    const tier = +m[3]; if (!(tier >= 1 && tier <= data.gear.maxPrestige)) return null;
    return { cls: m[1], slot: m[2], tier };
  }
  function gearOf(save, id) {
    const h = save.heroes[id] || {};
    return { prestige: h.prestige || 1, slots: Object.assign({}, h.slots) };
  }
  function gearAll(save) { const out = {}; for (const id in save.heroes) out[id] = gearOf(save, id); return out; }
  const isFull = (g, data) => data.gear.slots.every(sl => g.slots[sl.id]);
  // The one piece that fits this hero's slot right now, or why nothing can go there.
  function fitFor(save, id, slot, data, cg) {
    data = data || DEFAULT_DATA;
    if (!data.heroes.some(h => h.id === id) || !data.gear.slots.some(s => s.id === slot)) return { reason: 'no-such-slot' };
    const cls = classOf(id, data, cg); if (!cls) return { reason: 'no-class' };
    return { item: itemId(cls, slot, gearOf(save, id).prestige), cls };
  }
  // Why `item` can't go on hero `id` (null = it fits): class, slot and tier must all match.
  function whyNot(save, id, item, data, cg) {
    data = data || DEFAULT_DATA;
    const p = parseItem(item, data, cg); if (!p) return 'not-class-gear';
    const f = fitFor(save, id, p.slot, data, cg); if (f.reason) return f.reason;
    if (p.cls !== f.cls) return 'wrong-class';
    if (p.tier !== gearOf(save, id).prestige) return 'wrong-tier';
    return null;
  }
  // Put one owned piece into an empty slot. item is optional (the UI passes the piece the player picked); it must be
  // exactly this hero's class, that slot and the hero's current tier. Never throws: { ok, reason, save }.
  function equip(save, id, slot, data, item, cg) {
    data = data || DEFAULT_DATA;
    const f = fitFor(save, id, slot, data, cg); if (f.reason) return { ok: false, reason: f.reason, save };
    if (item != null) {
      const p = parseItem(item, data, cg);
      if (!p) return { ok: false, reason: 'not-class-gear', save };
      if (p.slot !== slot) return { ok: false, reason: 'wrong-slot', save };
      const why = whyNot(save, id, item, data, cg); if (why) return { ok: false, reason: why, save };
    }
    if (gearOf(save, id).slots[slot]) return { ok: false, reason: 'filled', save };
    if (!((save.inv || {})[f.item] > 0)) return { ok: false, reason: 'missing', save };
    const next = JSON.parse(JSON.stringify(save)); next.inv = next.inv || {};
    next.inv[f.item]--; if (!next.inv[f.item]) delete next.inv[f.item];
    const h = next.heroes[id] = Object.assign({ level: 1, xp: 0 }, next.heroes[id]);
    h.slots = Object.assign({}, h.slots, { [slot]: f.item });
    noteEquip(next);
    return { ok: true, save: next, item: f.item };
  }
  // All six filled: Prestige tier +1 (new border colour) and the slots empty for the next, rarer set. Soul Stars untouched.
  function prestige(save, id, data) {
    data = data || DEFAULT_DATA;
    const g = gearOf(save, id);
    if (!data.heroes.some(h => h.id === id)) return { ok: false, reason: 'no-such-hero', save };
    if (g.prestige >= data.gear.maxPrestige) return { ok: false, reason: 'max-prestige', save };
    if (!isFull(g, data)) return { ok: false, reason: 'not-full', save };
    const next = JSON.parse(JSON.stringify(save));
    const h = next.heroes[id] = Object.assign({ level: 1, xp: 0 }, next.heroes[id]);
    h.prestige = g.prestige + 1; h.slots = {};
    return { ok: true, save: next, prestige: h.prestige };
  }

  // ---- Save migration: generic gear -> class gear (once, idempotent) ----
  // gearV 2 = class gear. Equipped generic pieces are bound to the wearer's class (same slot, same tier: stats don't
  // move). Unequipped generic stock can't be given a class without guessing, so it moves untouched to save.legacyInv,
  // shown as a labeled legacy section; it can't be equipped or spent. Nothing is deleted, duplicated or re-rolled.
  const GEAR_V = 2;
  const needsGearMigration = s => !!s && !((s.gearV | 0) >= GEAR_V);
  function migrateGear(save, data, cg) {
    data = data || DEFAULT_DATA;
    if (!needsGearMigration(save)) return save;
    const next = JSON.parse(JSON.stringify(save));
    for (const id in (next.heroes || {})) {
      const h = next.heroes[id]; if (!h || !h.slots) continue;
      const cls = classOf(id, data, cg); if (!cls) continue; // unknown hero: left exactly as it was
      const tier = h.prestige || h.star || 1; // still the old field name here: the Prestige rename runs after this
      for (const sl of data.gear.slots) {
        const v = h.slots[sl.id]; if (!v) continue;
        const p = parseItem(v, data, cg);
        if (!(p && p.cls === cls && p.slot === sl.id && p.tier === tier)) h.slots[sl.id] = itemId(cls, sl.id, tier);
      }
    }
    const inv = {}, legacy = Object.assign({}, next.legacyInv);
    for (const k in (next.inv || {})) {
      const n = next.inv[k]; if (!(typeof n === 'number' && n > 0)) continue;
      if (parseItem(k, data, cg)) inv[k] = n; else legacy[k] = (legacy[k] || 0) + n;
    }
    next.inv = inv; next.legacyInv = legacy; next.gearV = GEAR_V;
    return next;
  }

  // ---- Training marks: quest currency spent on Hero and Pal levels ----
  // save.marks = { hero, pal }. Only Quest claims add marks (grantMarks); only trainHero / trainPal spend them.
  // A Hero purchase is one level through the normal XP path (it pays the XP still missing to the next level).
  // A Pal purchase is one Pal level; Pal levels grow the Pal's passive by data.pals[].growth (see engine palAt).
  const marksOf = save => { const m = save.marks || {}, n = x => (typeof x === 'number' && isFinite(x) && x > 0 ? Math.floor(x) : 0); return { hero: n(m.hero), pal: n(m.pal) }; };
  function grantMarks(next, kind, qty) { const m = marksOf(next); m[kind] += Math.max(0, qty | 0); next.marks = m; }
  const heroTrainCost = (level, data) => { const T = (data || DEFAULT_DATA).training.hero; return level >= (data || DEFAULT_DATA).levels.max ? null : T.costs[level]; };
  const palLevel = (save, palId, data) => { data = data || DEFAULT_DATA; const v = (save.palLevels || {})[palId] | 0; return Math.min(Math.max(1, v), data.training.pal.max); };
  function palLevelsOf(save, data) { const out = {}; for (const p of (data || DEFAULT_DATA).pals) out[p.id] = palLevel(save, p.id, data); return out; }
  const palTrainable = pal => !!(pal && pal.growth && Object.keys(pal.growth).length);
  const palTrainCost = (level, data) => { const T = (data || DEFAULT_DATA).training.pal; return level >= T.max ? null : T.costs[level]; };
  function trainHero(save, id, data) {
    data = data || DEFAULT_DATA;
    if (!data.heroes.some(h => h.id === id)) return { ok: false, reason: 'no-such-hero', save };
    const p = heroProgress(save, id), cost = heroTrainCost(p.level, data);
    if (cost == null) return { ok: false, reason: 'max-level', save };
    if (!(cost > 0)) return { ok: false, reason: 'bad-cost', save };
    if (marksOf(save).hero < cost) return { ok: false, reason: 'no-marks', save };
    const next = JSON.parse(JSON.stringify(save));
    const m = marksOf(next); m.hero -= cost; next.marks = m;
    const [g] = grantXp(next, [id], data.levels.xpToNext(p.level) - p.xp, data);
    return { ok: true, save: next, cost, from: g.from, level: g.to };
  }
  function trainPal(save, palId, data) {
    data = data || DEFAULT_DATA;
    const pd = data.pals.find(p => p.id === palId);
    if (!pd) return { ok: false, reason: 'no-such-pal', save };
    if (!palTrainable(pd)) return { ok: false, reason: 'nothing-to-train', save }; // bonded Pals have no passive to grow
    const lv = palLevel(save, palId, data), cost = palTrainCost(lv, data);
    if (cost == null) return { ok: false, reason: 'max-level', save };
    if (!(cost > 0)) return { ok: false, reason: 'bad-cost', save };
    if (marksOf(save).pal < cost) return { ok: false, reason: 'no-marks', save };
    const next = JSON.parse(JSON.stringify(save));
    const m = marksOf(next); m.pal -= cost; next.marks = m;
    next.palLevels = Object.assign({}, next.palLevels, { [palId]: lv + 1 });
    return { ok: true, save: next, cost, from: lv, level: lv + 1 };
  }

  // ---- Glyphs: per hero, per glyph ranks bought with earned Gold ----
  // save.glyphs = { heroId: { glyphId: rank } }. Missing = rank 0 (old saves are unchanged). Options, unlock levels,
  // rank cap and Gold costs come from assets/glyphs/hero-glyphs.json (src/glyphs.js), never from screens.
  // Option k (0-3: three stat glyphs, then the signature) unlocks at ownerLevelBySocket[k]; rank r -> r+1 costs
  // suggestedUpgradeCost[r] Gold. Only buyGlyph changes ranks, and only by one.
  function glyphRanks(save, heroId, data, G) {
    data = data || DEFAULT_DATA;
    const d = data.heroes.find(h => h.id === heroId), p = d && E.glyphProfile(d, G), raw = ((save && save.glyphs) || {})[heroId] || {}, out = {};
    if (!p) return out;
    for (const o of p.options) { const r = Math.floor(+raw[o.id]); if (r > 0 && isFinite(r)) out[o.id] = Math.min(r, p.cap); }
    return out;
  }
  function glyphsAll(save, data, G) { const out = {}; for (const h of (data || DEFAULT_DATA).heroes) { const r = glyphRanks(save, h.id, data, G); if (Object.keys(r).length) out[h.id] = r; } return out; }
  // Everything the Glyphs tab needs about one option, from the same rules buyGlyph checks.
  function glyphInfo(save, heroId, glyphId, data, G) {
    data = data || DEFAULT_DATA; G = G || DEFAULT_GLYPHS;
    const d = data.heroes.find(h => h.id === heroId), p = d && E.glyphProfile(d, G);
    if (!p) return null;
    const k = p.options.findIndex(o => o.id === glyphId); if (k < 0) return null;
    const o = p.options[k], rank = glyphRanks(save, heroId, data, G)[glyphId] || 0, cap = p.cap;
    const unlock = G.defaults.ownerLevelBySocket[k], lv = heroProgress(save, heroId).level;
    const cost = rank < cap ? G.defaults.suggestedUpgradeCost[rank] : null, gold = Number.isFinite(save.gold) && save.gold > 0 ? Math.floor(save.gold) : 0;
    const why = !o.available ? 'unavailable' : lv < unlock ? 'locked' : rank >= cap ? 'max-rank' : !(Number.isInteger(cost) && cost > 0) ? 'bad-cost' : gold < cost ? 'no-gold' : null;
    return { hero: heroId, id: glyphId, socket: k, option: o, rank, cap, unlock, level: lv, cost, gold, why };
  }
  // One deliberate upgrade. expectRank is the rank the player was looking at: a second click or a stale screen gets
  // 'stale' and pays nothing. Every rule is re-checked here, right before spending. Never throws: { ok, reason, save }.
  function buyGlyph(save, heroId, glyphId, expectRank, data, G) {
    data = data || DEFAULT_DATA;
    const d = data.heroes.find(h => h.id === heroId);
    if (!d) return { ok: false, reason: 'no-such-hero', save };
    const info = glyphInfo(save, heroId, glyphId, data, G);
    if (!info) return { ok: false, reason: 'not-this-hero', save }; // unknown id, or another hero's signature
    if (expectRank !== info.rank) return { ok: false, reason: 'stale', save };
    if (info.why) return { ok: false, reason: info.why, save, info };
    const next = JSON.parse(JSON.stringify(save));
    next.gold = info.gold - info.cost;
    next.glyphs = Object.assign({}, next.glyphs);
    next.glyphs[heroId] = Object.assign({}, glyphRanks(save, heroId, data, G), { [glyphId]: info.rank + 1 });
    return { ok: true, save: next, rank: info.rank + 1, cost: info.cost };
  }

  // ---- Relics: three fixed slots per hero, ranked up with earned Gold ----
  // save.relics = { heroId: { relicId: rank } }, sparse: missing = rank 0, so old saves work unchanged. Slots, unlock
  // levels, cap and costs come from assets/relics/relic-rules.json (src/relics.js) via E.relicProfile, never from
  // screens. Slot k unlocks at unlockHeroLevels[k-1]; buying rank r+1 costs upgradeCostGold[r]. Only buyRelic changes
  // ranks, one at a time. Ranks of a relic the hero can't use (another hero's, junk, an inert signature) do nothing.
  function relicRanks(save, heroId, data, RD) {
    data = data || DEFAULT_DATA;
    const d = data.heroes.find(h => h.id === heroId), raw = save && save.relics && typeof save.relics === 'object' ? save.relics[heroId] : null;
    return d ? E.relicRanksFor(d, raw, RD) : {};
  }
  // Fight input for Story and the standalone Rift: owned heroes only. Arena and Armies never pass this.
  function relicsForBattle(save, data, RD) {
    data = data || DEFAULT_DATA; const out = {};
    for (const h of data.heroes) { if (!SF.owns(save, h.id, data)) continue; const r = relicRanks(save, h.id, data, RD); if (Object.keys(r).length) out[h.id] = r; }
    return out;
  }
  // Everything the Relics tab needs about one slot, from the same rules buyRelic checks.
  function relicInfo(save, heroId, relicId, data, RD) {
    data = data || DEFAULT_DATA; RD = RD || DEFAULT_RELICS;
    const d = data.heroes.find(h => h.id === heroId), p = d && E.relicProfile(d, RD);
    if (!p) return null;
    const r = p.slots.find(x => x.id === relicId); if (!r) return null;
    const rank = relicRanks(save, heroId, data, RD)[relicId] || 0, cap = p.cap, lv = heroProgress(save, heroId).level, owned = SF.owns(save, heroId, data);
    const C = RD.defaults.upgradeCostGold || [], cost = rank < cap ? C[rank] : null, gold = Number.isFinite(save.gold) && save.gold > 0 ? Math.floor(save.gold) : 0;
    const why = !r.available ? 'unavailable' : !owned ? 'not-owned' : lv < r.unlock ? 'locked' : rank >= cap ? 'max-rank'
      : !(Number.isInteger(cost) && cost > 0) ? 'bad-cost' : gold < cost ? 'no-gold' : null;
    return { hero: heroId, id: relicId, relic: r, slot: r.slot, rank, cap, unlock: r.unlock, level: lv, owned, cost, gold, why };
  }
  // One deliberate upgrade. expectRank is the rank the screen showed: a second click or a stale screen gets 'stale' and
  // pays nothing. Every rule is re-checked here, right before spending. Never throws: { ok, reason, save }.
  function buyRelic(save, heroId, relicId, expectRank, data, RD) {
    data = data || DEFAULT_DATA;
    const d = data.heroes.find(h => h.id === heroId);
    if (!d) return { ok: false, reason: 'no-such-hero', save };
    const info = relicInfo(save, heroId, relicId, data, RD);
    if (!info) return { ok: false, reason: 'not-this-hero', save }; // unknown id, or another hero's signature
    if (expectRank !== info.rank) return { ok: false, reason: 'stale', save };
    if (info.why) return { ok: false, reason: info.why, save, info };
    const next = JSON.parse(JSON.stringify(save));
    next.gold = info.gold - info.cost;
    const all = next.relics && typeof next.relics === 'object' && !Array.isArray(next.relics) ? next.relics : {};
    const mine = all[heroId] && typeof all[heroId] === 'object' ? all[heroId] : {};
    next.relics = Object.assign({}, all, { [heroId]: Object.assign({}, mine, { [relicId]: info.rank + 1 }) }); // unrelated keys kept as they were
    return { ok: true, save: next, rank: info.rank + 1, cost: info.cost };
  }

  // ---- Quest counters (save.quests.stats, see quests.js) ----
  // Only live play bumps these, inside the same save update as the result. A save that hasn't been migrated
  // yet (no quests.v) is skipped: its history still sits in records/slots and the one-time migration reads it.
  const qstats = next => (next.quests && next.quests.v && next.quests.stats) || null;
  function noteEquip(next) { const st = qstats(next); if (st) st.equips = (st.equips || 0) + 1; }
  // A settled, actually played win. opts: { palId, rift: true for Krylex, tier: 0-based Krylex tier }.
  function noteWin(next, opts, data) {
    const st = qstats(next); if (!st) return;
    if (opts.rift) { st.riftWins = (st.riftWins || 0) + 1; st.riftBestTier = Math.max(st.riftBestTier || 0, (opts.tier | 0) + 1); }
    if (data.pals.some(p => p.id === opts.palId)) {
      st.palWins = (st.palWins || 0) + 1;
      st.palsWon = Array.isArray(st.palsWon) ? st.palsWon : [];
      if (!st.palsWon.includes(opts.palId)) st.palsWon.push(opts.palId);
    }
  }

  // Give xp to each hero (mutates next). Shared by Rift fights and Story Mode so levelling works one way.
  function grantXp(next, heroIds, xp, data) {
    const L = data.levels;
    return heroIds.map(id => {
      const p = Object.assign({}, heroProgress(next, id));
      const from = p.level;
      p.xp += xp;
      while (p.level < L.max && p.xp >= L.xpToNext(p.level)) { p.xp -= L.xpToNext(p.level); p.level++; }
      if (p.level >= L.max) p.xp = 0;
      next.heroes[id] = p;
      return { id, xp, from, to: p.level, xpNow: p.xp, xpNeed: p.level >= L.max ? 0 : L.xpToNext(p.level) };
    });
  }

  // Award XP to every hero who fought. Returns a new save plus what changed, for the result screen.
  function applyResult(save, opts, data) {
    data = data || DEFAULT_DATA;
    const L = data.levels;
    const next = JSON.parse(JSON.stringify(save));
    const tier = opts.tier | 0, tiers = data.boss.tiers || [{}];
    const xp = Math.round((opts.win ? L.xpWin : L.xpLoss) * ((tiers[tier] && tiers[tier].xp) || 1));
    // beating your highest unlocked tier opens the next one
    let unlocked = null;
    if (opts.win && tier >= (next.tierUnlocked | 0) && tier + 1 < tiers.length) { next.tierUnlocked = tier + 1; unlocked = tier + 1; }
    const gains = grantXp(next, opts.heroIds, xp, data);
    // Standalone Rift fights pay XP only. Gear comes from Story missions alone (campaign.js).
    const r = next.records[opts.key] || { w: 0, l: 0, best: null };
    if (opts.win) { r.w++; r.best = r.best == null ? opts.time : Math.min(r.best, opts.time); } else r.l++;
    next.records[opts.key] = r;
    if (opts.win) noteWin(next, { rift: true, tier, palId: opts.palId }, data);
    return { save: next, gains, unlocked };
  }

  // ---- Player profile (cosmetic) ----------------------------------------------------------------
  // save.profile = { v: 1, name, avatar, frame }. avatar is 'leader' (follow the squad leader) or a hero id.
  // Missing or invalid fields fall back one by one, so old saves show Chubbyjedi / squad leader / Town-Forged.
  const PROFILE_V = 1;
  const BAD_NAME_CHARS = /[\p{Cc}\u2028\u2029]/u; // control characters and line/paragraph separators
  function checkName(raw, data) {
    data = data || DEFAULT_DATA;
    if (typeof raw !== 'string') return { ok: false, reason: 'not-text' };
    const name = raw.trim(), n = Array.from(name).length;
    if (!n) return { ok: false, reason: 'empty' };
    if (n > data.profile.nameMax) return { ok: false, reason: 'too-long' };
    if (BAD_NAME_CHARS.test(name)) return { ok: false, reason: 'bad-chars' };
    return { ok: true, name };
  }
  const frameOk = (id, data) => data.profile.frames.some(f => f.id === id);
  const avatarOk = (id, data) => id === 'leader' || data.heroes.some(h => h.id === id);
  function profileOf(save, data) {
    data = data || DEFAULT_DATA;
    const p = save && save.profile && typeof save.profile === 'object' ? save.profile : {};
    const nm = checkName(p.name, data);
    return {
      name: nm.ok ? nm.name : data.profile.defaultName,
      avatar: avatarOk(p.avatar, data) ? p.avatar : 'leader',
      frame: frameOk(p.frame, data) ? p.frame : data.profile.defaultFrame,
    };
  }
  // patch: any of { name, avatar, frame }. Never throws: { ok, reason, save }. Touches save.profile only.
  function setProfile(save, patch, data) {
    data = data || DEFAULT_DATA;
    const cur = profileOf(save, data), next = Object.assign({}, cur);
    if ('name' in patch) { const c = checkName(patch.name, data); if (!c.ok) return { ok: false, reason: c.reason, save }; next.name = c.name; }
    if ('avatar' in patch) { if (!avatarOk(patch.avatar, data)) return { ok: false, reason: 'no-such-avatar', save }; next.avatar = patch.avatar; }
    if ('frame' in patch) { if (!frameOk(patch.frame, data)) return { ok: false, reason: 'no-such-frame', save }; next.frame = patch.frame; }
    return { ok: true, save: Object.assign({}, save, { profile: Object.assign({ v: PROFILE_V }, next) }) };
  }

  // ---- Save migration: gear star -> Prestige, and Soul Stars / ownership (once, idempotent) ----
  // The old gear rank lived in heroes[id].star; it is the same number, now called prestige (same tier, same colour,
  // same stats). Soul Stars are new: an old save keeps every hero it could field, at 1 star, for free (soulforge.js).
  function migrateSouls(save, raw, data) {
    data = data || DEFAULT_DATA;
    const next = Object.assign({}, save, { heroes: Object.assign({}, save.heroes) });
    for (const id in next.heroes) {
      const h = next.heroes[id]; if (!h || typeof h !== 'object' || !('star' in h)) continue;
      const c = Object.assign({}, h); if (!(c.prestige >= 1)) c.prestige = Math.min(data.gear.maxPrestige, Math.max(1, c.star | 0)); delete c.star;
      next.heroes[id] = c;
    }
    return SF.migrate(next, raw, data);
  }

  function load(storage) {
    try {
      const raw = storage && storage.getItem(KEY);
      if (!raw) return newSave();
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return newSave();
      if (needsGearMigration(s)) {
        // keep the untouched original first; the migrated save is only written by the next store()
        try { if (!storage.getItem(BACKUP_KEY)) storage.setItem(BACKUP_KEY, raw); } catch (e) { /* full storage: migrate anyway, nothing is lost */ }
        return AW.migrate(migrateSouls(migrateGear(Object.assign(newSave(), s, { gearV: s.gearV | 0 })), s), s);
      }
      return AW.migrate(migrateSouls(Object.assign(newSave(), s), s), s); // Awakening: an old v1 block moves once to v2
    } catch (e) { return newSave(); }
  }

  function store(storage, save) {
    try { storage && storage.setItem(KEY, JSON.stringify(save)); return true; } catch (e) { return false; }
  }

  const api = { palTrainable, profileOf, setProfile, checkName, PROFILE_V, KEY, BACKUP_KEY, TIERS, GEAR_V, newSave, heroProgress, levelsOf, applyResult, load, store, tickSkillPoints, skillLevel, skillLevelsOf, upgradeSkill,
    classIds, classOf, itemId, parseItem, gearOf, gearAll, fitFor, whyNot, equip, prestige, needsGearMigration, migrateGear, migrateSouls,
    glyphRanks, glyphsAll, glyphInfo, buyGlyph, relicRanks, relicsForBattle, relicInfo, buyRelic, marksOf, grantMarks, heroTrainCost, palTrainCost, palLevel, palLevelsOf, trainHero, trainPal, grantXp, noteWin };
  if (NODE) module.exports = api;
  else root.HU_PROGRESS = api;
})(typeof window !== 'undefined' ? window : globalThis);
