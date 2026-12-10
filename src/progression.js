// Heros Unite progression: XP, levels and the save file. Pure functions plus thin storage helpers.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const KEY = 'heros-unite-save-v1';

  function newSave(data) {
    data = data || DEFAULT_DATA;
    return { heroes: {}, lastLineup: null, lastPal: null, records: {}, sp: data.skills.startPoints, spAt: null, tierUnlocked: 0, inv: {}, gold: 0 };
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
    if (!data.heroes.some(h => h.id === id) || !TIERS.includes(tier)) return { ok: false, reason: 'no-such-skill', save };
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

  // ---- Gear and stars ----
  // Item ids are '<slot>-<star>', e.g. 'helm-2' is the Uncommon helm. save.inv counts unequipped pieces.
  const itemId = (slot, star) => slot + '-' + star;
  function gearOf(save, id) {
    const h = save.heroes[id] || {};
    return { star: h.star || 1, slots: Object.assign({}, h.slots) };
  }
  function gearAll(save) { const out = {}; for (const id in save.heroes) out[id] = gearOf(save, id); return out; }
  const isFull = (g, data) => data.gear.slots.every(sl => g.slots[sl.id]);
  // Put one owned piece of this hero's current tier into an empty slot. Never throws: { ok, reason, save }.
  function equip(save, id, slot, data) {
    data = data || DEFAULT_DATA;
    if (!data.heroes.some(h => h.id === id) || !data.gear.slots.some(s => s.id === slot)) return { ok: false, reason: 'no-such-slot', save };
    const g = gearOf(save, id), item = itemId(slot, g.star);
    if (g.slots[slot]) return { ok: false, reason: 'filled', save };
    if (!((save.inv || {})[item] > 0)) return { ok: false, reason: 'missing', save };
    const next = JSON.parse(JSON.stringify(save)); next.inv = next.inv || {};
    next.inv[item]--; if (!next.inv[item]) delete next.inv[item];
    const h = next.heroes[id] = Object.assign({ level: 1, xp: 0 }, next.heroes[id]);
    h.slots = Object.assign({}, h.slots, { [slot]: true });
    noteEquip(next);
    return { ok: true, save: next };
  }
  // All six filled: +1 star and the slots empty for the next, rarer set.
  function prestige(save, id, data) {
    data = data || DEFAULT_DATA;
    const g = gearOf(save, id);
    if (!data.heroes.some(h => h.id === id)) return { ok: false, reason: 'no-such-hero', save };
    if (g.star >= data.gear.maxStar) return { ok: false, reason: 'max-star', save };
    if (!isFull(g, data)) return { ok: false, reason: 'not-full', save };
    const next = JSON.parse(JSON.stringify(save));
    const h = next.heroes[id] = Object.assign({ level: 1, xp: 0 }, next.heroes[id]);
    h.star = g.star + 1; h.slots = {};
    return { ok: true, save: next, star: h.star };
  }
  // Rift drops: each piece goes to a random hero who fought and is a piece they still need at their star
  // (an empty slot they don't already have a spare for); if nobody needs anything, a random piece for a random hero.
  function rollDrops(save, heroIds, count, rng, data) {
    const out = [], inv = Object.assign({}, save.inv);
    for (let i = 0; i < count; i++) {
      const needs = [];
      for (const id of heroIds) {
        const g = gearOf(save, id); if (g.star >= data.gear.maxStar && isFull(g, data)) continue;
        for (const sl of data.gear.slots) { const it = itemId(sl.id, g.star); if (!g.slots[sl.id] && !(inv[it] > 0)) needs.push(it); }
      }
      let it;
      if (needs.length) it = needs[Math.floor(rng() * needs.length)];
      else {
        const id = heroIds[Math.floor(rng() * heroIds.length)], g = gearOf(save, id);
        it = itemId(data.gear.slots[Math.floor(rng() * data.gear.slots.length)].id, g.star);
      }
      inv[it] = (inv[it] || 0) + 1; out.push(it);
    }
    return out;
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
    // gear drops (opts.rng: () => [0,1); without one there are no drops, which keeps old callers unchanged)
    let drops = [];
    if (opts.rng && data.gear) {
      const n = opts.win ? data.gear.drops.win + tier : data.gear.drops.loss;
      drops = rollDrops(next, opts.heroIds, n, opts.rng, data);
      next.inv = next.inv || {};
      for (const it of drops) next.inv[it] = (next.inv[it] || 0) + 1;
    }
    const r = next.records[opts.key] || { w: 0, l: 0, best: null };
    if (opts.win) { r.w++; r.best = r.best == null ? opts.time : Math.min(r.best, opts.time); } else r.l++;
    next.records[opts.key] = r;
    if (opts.win) noteWin(next, { rift: true, tier, palId: opts.palId }, data);
    return { save: next, gains, unlocked, drops };
  }

  function load(storage) {
    try {
      const raw = storage && storage.getItem(KEY);
      if (!raw) return newSave();
      const s = JSON.parse(raw);
      return Object.assign(newSave(), s);
    } catch (e) { return newSave(); }
  }

  function store(storage, save) {
    try { storage && storage.setItem(KEY, JSON.stringify(save)); return true; } catch (e) { return false; }
  }

  const api = { KEY, TIERS, newSave, heroProgress, levelsOf, applyResult, load, store, tickSkillPoints, skillLevel, skillLevelsOf, upgradeSkill, itemId, gearOf, gearAll, equip, prestige, rollDrops, grantXp, noteWin };
  if (NODE) module.exports = api;
  else root.HU_PROGRESS = api;
})(typeof window !== 'undefined' ? window : globalThis);
