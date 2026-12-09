// Heros Unite progression: XP, levels and the save file. Pure functions plus thin storage helpers.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const KEY = 'heros-unite-save-v1';

  function newSave() { return { heroes: {}, lastLineup: null, lastPal: null, records: {} }; }

  function heroProgress(save, id) { return save.heroes[id] || { level: 1, xp: 0 }; }

  function levelsOf(save) {
    const out = {};
    for (const id in save.heroes) out[id] = save.heroes[id].level;
    return out;
  }

  // Award XP to every hero who fought. Returns a new save plus what changed, for the result screen.
  function applyResult(save, opts, data) {
    data = data || DEFAULT_DATA;
    const L = data.levels;
    const next = JSON.parse(JSON.stringify(save));
    const xp = opts.win ? L.xpWin : L.xpLoss;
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
    return { save: next, gains };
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

  const api = { KEY, newSave, heroProgress, levelsOf, applyResult, load, store };
  if (NODE) module.exports = api;
  else root.HU_PROGRESS = api;
})(typeof window !== 'undefined' ? window : globalThis);
