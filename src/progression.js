// Heros Unite progression: XP, levels and the save file. Pure functions plus thin storage helpers.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const KEY = 'heros-unite-save-v1';

  function newSave(data) {
    data = data || DEFAULT_DATA;
    return { heroes: {}, lastLineup: null, lastPal: null, records: {}, sp: data.skills.startPoints, spAt: null, tierUnlocked: 0 };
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
    const gains = opts.heroIds.map(id => {
      const p = Object.assign({}, heroProgress(next, id));
      const from = p.level;
      p.xp += xp;
      while (p.level < L.max && p.xp >= L.xpToNext(p.level)) { p.xp -= L.xpToNext(p.level); p.level++; }
      if (p.level >= L.max) p.xp = 0;
      next.heroes[id] = p;
      return { id, xp, from, to: p.level, xpNow: p.xp, xpNeed: p.level >= L.max ? 0 : L.xpToNext(p.level) };
    });
    const r = next.records[opts.key] || { w: 0, l: 0, best: null };
    if (opts.win) { r.w++; r.best = r.best == null ? opts.time : Math.min(r.best, opts.time); } else r.l++;
    next.records[opts.key] = r;
    return { save: next, gains, unlocked };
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

  const api = { KEY, TIERS, newSave, heroProgress, levelsOf, applyResult, load, store, tickSkillPoints, skillLevel, skillLevelsOf, upgradeSkill };
  if (NODE) module.exports = api;
  else root.HU_PROGRESS = api;
})(typeof window !== 'undefined' ? window : globalThis);
