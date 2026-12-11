// Heros Unite Outworld: three ranked bosses, Veilstones, and hero Skins.
//
// Rules and tuning come from assets/outworld/outworld-rules.json (src/owrules.js). This file is the save side:
//  - who can fight which boss (the hero's live data `main`, owned heroes only, exactly five, no rows, no Pal)
//  - each boss's own rank (bestDefeatedRank; the fight on offer is best + 1) and its numbers at that rank
//  - attempts: a fresh id plus the expected rank are stored when a fight starts; a result settles at most once, and
//    only a real win at the current rank pays Veilstones and moves that one boss up, in one save update
//  - Skins: every owned hero has their Default Skin at level 0; levels cost Veilstones; only the equipped skin's bonus
//    applies, in Outworld, Story and the standalone Rift (never Arena or Armies)
// The fight itself is engine.js (createBattle with opts.outworld).
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const E = NODE ? require('./engine.js') : root.HU_ENGINE;
  const P = NODE ? require('./progression.js') : root.HU_PROGRESS;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;
  const SR = NODE ? require('./soulrules.js') : root.HU_SOUL_RULES;
  const AW = NODE ? require('./awakening.js') : root.HU_AWAKENING; // rules: Awakening counts in Outworld (includeOutworldIfExistingFlag)
  const DEFAULT_RULES = NODE ? require('./owrules.js') : root.HU_OW_RULES;

  const V = 1;
  const RANK_MAX = 999999;     // arithmetic bound: ranks never wrap; the top rank shows as reached, it doesn't overflow
  const WIN_PER_RANK = 2;      // Veilstones: min(winCap, winBase + 2 x (rank - 1))
  const LEDGER_MAX = 40, SETTLED_MAX = 60;
  const FALLBACK_SKIN_STAT = 'hp'; // a future hero without a configured skin stat gets +HP until it is set
  const DMG = { guard_break: 'magic', anchor_slam: 'phys', static_dive: 'magic' }; // the boss's basic attack type
  const MAIN_NAME = E.MAIN_NAME;
  const int = (n, lo) => { n = Math.floor(+n); return Number.isFinite(n) && n >= (lo || 0) ? n : (lo || 0); };
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  const clone = x => JSON.parse(JSON.stringify(x));

  const rulesOf = R => R || DEFAULT_RULES;
  const bossDef = (id, R) => rulesOf(R).bosses.find(b => b.id === id) || null;
  const bossIds = R => rulesOf(R).bosses.map(b => b.id);

  // ---- Who can fight -------------------------------------------------------------------------------------
  // Every live hero whose data `main` matches, in roster order. Never role, damage type, highest stat or art.
  const matching = (bossId, data, R) => { const b = bossDef(bossId, R); return b ? (data || DEFAULT_DATA).heroes.filter(h => h.main === b.requiresMain) : []; };

  // ---- Rank numbers --------------------------------------------------------------------------------------
  const rankOk = r => Math.min(RANK_MAX, Math.max(1, int(r, 1)));
  // x = min(rank - 1, 24) + 0.25 x max(0, rank - 25): linear to rank 25, then a quarter as steep. Never exponential.
  function rankX(rank, R) {
    const G = rulesOf(R).progression, r = rankOk(rank), soft = G.softCurveAfterRank || 25;
    return Math.min(r - 1, soft - 1) + (G.softCurveBonusPerRank != null ? G.softCurveBonusPerRank : 0.25) * Math.max(0, r - soft);
  }
  // base x (1 + gain x), rounded, and always at least the previous rank's value + 1.
  function scaled(base, gain, rank, R) {
    const r = rankOk(rank), raw = k => Math.round(base * (1 + gain * rankX(k, R)));
    const soft = rulesOf(R).progression.softCurveBonusPerRank != null ? rulesOf(R).progression.softCurveBonusPerRank : 0.25;
    if (base * gain * Math.min(1, soft) >= 1) return raw(r); // every step already adds at least 1 after rounding
    let v = raw(1); for (let k = 2; k <= r; k++) v = Math.max(raw(k), v + 1);
    return v;
  }
  // The boss as createBattle wants it (one foe). Defense and attack speed stay at their base values for now.
  function bossAt(bossId, rank, R) {
    const b = bossDef(bossId, R); if (!b) return null;
    const G = rulesOf(R).progression, r = rankOk(rank);
    const hp = scaled(b.hp, G.hpGainPerRank, r, R), atk = scaled(b.atk, G.atkGainPerRank, r, R);
    return { eid: 'boss', boss: true, owId: b.id, rank: r, name: b.name, hp, patk: atk, matk: atk, armor: b.armor, mdef: b.mdef,
      aspd: b.attackEvery, dmg: DMG[b.mechanic.kind] || 'phys', targets: 'any', ow: clone(b.mechanic) };
  }
  const reward = (rank, R) => { const W = rulesOf(R).rewards; return Math.min(W.winCap, W.winBase + WIN_PER_RANK * (rankOk(rank) - 1)); };

  // ---- Save: save.outworld and save.skins (separate fields; anything unknown inside them is kept) -------------
  function normalize(save, R) {
    const next = Object.assign({}, save);
    const o = obj(save && save.outworld) ? Object.assign({}, save.outworld) : {};
    o.v = V;
    o.veilstones = int(o.veilstones);
    const bosses = obj(o.bosses) ? Object.assign({}, o.bosses) : {};
    for (const id of bossIds(R)) { const b = obj(bosses[id]) ? Object.assign({}, bosses[id]) : {}; b.best = Math.min(RANK_MAX, int(b.best)); bosses[id] = b; }
    o.bosses = bosses;
    o.ledger = Array.isArray(o.ledger) ? o.ledger.filter(obj).slice(-LEDGER_MAX) : [];
    o.settled = Array.isArray(o.settled) ? o.settled.filter(x => typeof x === 'string').slice(-SETTLED_MAX) : [];
    o.attempt = obj(o.attempt) && typeof o.attempt.id === 'string' ? o.attempt : null;
    o.seq = int(o.seq);
    next.outworld = o;
    next.skins = obj(save && save.skins) ? save.skins : {};
    return next;
  }
  const stateOf = (save, R) => normalize(save || {}, R).outworld;
  const bestOf = (save, bossId, R) => (stateOf(save, R).bosses[bossId] || { best: 0 }).best;
  const veilstones = (save, R) => stateOf(save, R).veilstones;

  // Everything the boss panel needs, from the same rules startAttempt checks.
  function status(save, bossId, data, R) {
    data = data || DEFAULT_DATA;
    const b = bossDef(bossId, R); if (!b) return null;
    const best = bestOf(save, bossId, R), rank = Math.min(RANK_MAX, best + 1), top = best >= RANK_MAX;
    const heroes = matching(bossId, data, R).map(h => ({ id: h.id, owned: SF.owns(save, h.id, data) }));
    const owned = heroes.filter(h => h.owned).length, size = E.OW_SIZE;
    return { id: b.id, boss: b, best, rank, top, reward: reward(rank, R), requires: b.requiresMain, requiresName: MAIN_NAME[b.requiresMain],
      heroes, matching: heroes.length, owned, size, missing: Math.max(0, size - owned), rosterShort: Math.max(0, size - heroes.length), playable: !top && owned >= size };
  }

  // A lineup for this boss: the engine's own rules (five, different, right `main`) plus ownership.
  function checkTeam(save, bossId, lineup, data, R) {
    data = data || DEFAULT_DATA;
    const b = bossDef(bossId, R); if (!b) return { ok: false, errors: ['Unknown boss.'] };
    const v = E.validateOutworld(lineup, data, b.requiresMain), errors = v.errors.slice();
    const ids = Array.isArray(lineup) ? lineup.map(p => (typeof p === 'string' ? p : p && p.id)) : [];
    const locked = ids.filter(id => data.heroes.some(h => h.id === id) && !SF.owns(save, id, data));
    if (locked.length) errors.push(`${locked.map(id => E.nameOf(data.heroes.find(h => h.id === id))).join(', ')} ${locked.length === 1 ? 'is' : 'are'} locked.`);
    return { ok: !errors.length, errors };
  }

  // Start: one attempt at a time, snapshot of lineup, rank and seed. Pays nothing and moves nothing. A previous attempt
  // still open (closed tab, reload) is simply dropped: it never pays.
  function startAttempt(save, bossId, lineup, opts, R) {
    opts = opts || {}; const data = opts.data || DEFAULT_DATA;
    const st = status(save, bossId, data, R); if (!st) return { ok: false, reason: 'no-such-boss', save };
    if (st.top) return { ok: false, reason: 'top-rank', save };
    const c = checkTeam(save, bossId, lineup, data, R); if (!c.ok) return { ok: false, reason: 'bad-team', errors: c.errors, save };
    const next = normalize(save, R), o = next.outworld = Object.assign({}, next.outworld);
    o.seq = o.seq + 1;
    const rnd = Math.floor((opts.rng || Math.random)() * 1e9).toString(36);
    const attempt = { id: `ow-${o.seq}-${rnd}`, boss: bossId, rank: st.rank, lineup: lineup.map(p => (typeof p === 'string' ? p : p.id)),
      seed: opts.seed != null ? opts.seed >>> 0 : Math.floor((opts.rng || Math.random)() * 2 ** 31) >>> 0, at: opts.at || 0 };
    o.attempt = attempt;
    return { ok: true, save: next, attempt };
  }
  // Giving up or a reload: the attempt closes with no change to rank or Veilstones.
  function abandon(save, attemptId, R) {
    const next = normalize(save, R), o = next.outworld;
    if (!o.attempt || (attemptId && o.attempt.id !== attemptId)) return { ok: false, reason: 'no-attempt', save: next };
    next.outworld = Object.assign({}, o, { attempt: null, settled: o.settled.concat([o.attempt.id]).slice(-SETTLED_MAX) });
    return { ok: true, save: next };
  }
  // The fight ended. result: { win, endReason, boss, rank } from the engine (analyze().ow). Pays only when this exact
  // attempt is still open, its rank is still the boss's best + 1, and it was a real kill (endReason 'boss-dead').
  // Loss, timeout, wipe, a mismatched or repeated call: no Veilstones, no rank. Never throws.
  function settle(save, attemptId, result, opts, R) {
    opts = opts || {};
    const next = normalize(save, R), o = next.outworld, a = o.attempt;
    if (o.settled.includes(attemptId)) return { ok: false, reason: 'already-settled', save: next };
    if (!a || a.id !== attemptId) return { ok: false, reason: 'no-attempt', save: next };
    const close = extra => Object.assign({}, o, { attempt: null, settled: o.settled.concat([a.id]).slice(-SETTLED_MAX) }, extra || {});
    const best = (o.bosses[a.boss] || { best: 0 }).best;
    const r = result || {};
    if (a.rank !== best + 1 || r.boss !== a.boss || r.rank !== a.rank) { next.outworld = close(); return { ok: true, paid: 0, reason: 'stale', save: next }; }
    if (!(r.win === true && r.endReason === 'boss-dead')) { next.outworld = close(); return { ok: true, paid: 0, reason: 'no-win', save: next }; }
    const paid = reward(a.rank, R);
    next.outworld = close({
      veilstones: o.veilstones + paid,
      bosses: Object.assign({}, o.bosses, { [a.boss]: Object.assign({}, o.bosses[a.boss], { best: a.rank }) }),
      ledger: o.ledger.concat([{ attempt: a.id, boss: a.boss, rank: a.rank, veilstones: paid, at: opts.at || 0 }]).slice(-LEDGER_MAX),
    });
    return { ok: true, paid, rank: a.rank, next: Math.min(RANK_MAX, a.rank + 1), save: next };
  }

  // ---- Skins -----------------------------------------------------------------------------------------------
  // A hero's skins, data-driven: the Default Skin for everyone (their approved art, no separate purchase), plus any
  // future entries under rules.skins.catalog[heroId] ({ skinId, name, art?, stat?, unlock? }). Nothing else is invented.
  function skinDefs(heroId, data, R) {
    data = data || DEFAULT_DATA; const S = rulesOf(R).skins;
    if (!data.heroes.some(h => h.id === heroId)) return [];
    const stat = (S.byHero && S.byHero[heroId]) || FALLBACK_SKIN_STAT;
    const base = { skinId: S.defaultSkinId, name: S.displayName, art: null, stat, isDefault: true, unlock: 'owned', fallbackStat: !(S.byHero && S.byHero[heroId]) };
    const extra = (S.catalog && Array.isArray(S.catalog[heroId]) ? S.catalog[heroId] : []).filter(k => obj(k) && typeof k.skinId === 'string' && k.skinId !== S.defaultSkinId)
      .map(k => Object.assign({ art: null, stat, isDefault: false, unlock: 'locked' }, k));
    return [base].concat(extra);
  }
  function skinState(save, heroId, R) {
    const S = rulesOf(R).skins, all = obj(save && save.skins) ? save.skins : {}, mine = obj(all[heroId]) ? all[heroId] : {};
    const levels = obj(mine.levels) ? mine.levels : {};
    const known = skinDefs(heroId, undefined, R).map(k => k.skinId);
    return { equipped: known.includes(mine.equipped) ? mine.equipped : S.defaultSkinId, level: id => Math.min(S.maxLevel, int(levels[id])) };
  }
  const skinPct = (level, R) => Math.round(rulesOf(R).skins.rankStatScale * level * 1e6) / 1e6;
  // One skin's numbers and why it can't level (null when it can).
  function skinInfo(save, heroId, skinId, data, R) {
    data = data || DEFAULT_DATA; const S = rulesOf(R).skins;
    const def = skinDefs(heroId, data, R).find(k => k.skinId === skinId); if (!def) return null;
    const owned = SF.owns(save, heroId, data), level = skinState(save, heroId, R).level(skinId), max = S.maxLevel;
    const cost = level < max ? S.upgradeCost[level] : null, balance = veilstones(save, R);
    const unlocked = def.isDefault ? owned : false; // no alternate skins exist yet; one would need its own unlock rule first
    const why = !owned ? 'not-owned' : !unlocked ? 'skin-locked' : level >= max ? 'max-level' : !(Number.isInteger(cost) && cost > 0) ? 'bad-cost' : balance < cost ? 'no-veilstones' : null;
    return { hero: heroId, skin: def, skinId, owned, unlocked, level, max, cost, balance, stat: def.stat, pct: skinPct(level, R), nextPct: level < max ? skinPct(level + 1, R) : null,
      equipped: skinState(save, heroId, R).equipped === skinId, why };
  }
  // One level. expectLevel is what the screen showed: stale screens and double clicks pay nothing.
  function buySkin(save, heroId, skinId, expectLevel, data, R) {
    data = data || DEFAULT_DATA;
    if (!data.heroes.some(h => h.id === heroId)) return { ok: false, reason: 'no-such-hero', save };
    const info = skinInfo(save, heroId, skinId, data, R);
    if (!info) return { ok: false, reason: 'unknown-skin', save };
    if (expectLevel !== info.level) return { ok: false, reason: 'stale', save };
    if (info.why) return { ok: false, reason: info.why, save, info };
    const next = normalize(save, R);
    next.outworld = Object.assign({}, next.outworld, { veilstones: info.balance - info.cost });
    const all = Object.assign({}, next.skins), mine = obj(all[heroId]) ? Object.assign({}, all[heroId]) : {};
    mine.levels = Object.assign({}, obj(mine.levels) ? mine.levels : {}, { [skinId]: info.level + 1 });
    if (typeof mine.equipped !== 'string') mine.equipped = rulesOf(R).skins.defaultSkinId;
    all[heroId] = mine; next.skins = all;
    return { ok: true, save: next, level: info.level + 1, cost: info.cost };
  }
  // The equipped skin's bonus for an owned hero, or null (unowned, level 0, unknown stat). Only this skin counts.
  function skinBonus(save, heroId, data, R) {
    data = data || DEFAULT_DATA;
    if (!SF.owns(save, heroId, data)) return null;
    const st = skinState(save, heroId, R), def = skinDefs(heroId, data, R).find(k => k.skinId === st.equipped);
    const lv = def ? st.level(def.skinId) : 0;
    return lv > 0 ? { stat: def.stat, pct: skinPct(lv, R), skinId: def.skinId, level: lv } : null;
  }
  // createBattle's opts.skins for Story, the standalone Rift and Outworld.
  function skinsForBattle(save, data, R) {
    data = data || DEFAULT_DATA; const out = {};
    for (const h of data.heroes) { const b = skinBonus(save, h.id, data, R); if (b) out[h.id] = { stat: b.stat, pct: b.pct }; }
    return out;
  }

  // ---- The fight's inputs -----------------------------------------------------------------------------------
  // Same PvE builds as Story and the Rift (level, skills, gear Prestige, Glyphs, Soul Stars, skins). Relics stay
  // Story/Rift only (their v1 scope) and there is no Pal.
  function battleOpts(save, attempt, data, R) {
    data = data || DEFAULT_DATA;
    const b = bossDef(attempt.boss, R);
    return { data, lineup: attempt.lineup.map(id => ({ id })), seed: attempt.seed,
      levels: P.levelsOf(save), skillLevels: P.skillLevelsOf(save), gear: P.gearAll(save), glyphs: P.glyphsAll(save, data),
      souls: { stars: SF.soulsOf(save, data).stars, bonusPerStar: (SR.previewTuning && SR.previewTuning.soulStatBonusPerStar) || 0 },
      skins: skinsForBattle(save, data, R), awakening: AW.forBattle(save, data),
      outworld: { boss: bossAt(attempt.boss, attempt.rank, R), requires: b.requiresMain, secs: rulesOf(R).progression.timerSeconds } };
  }

  const api = { V, RANK_MAX, WIN_PER_RANK, MAIN_NAME, bossDef, bossIds, matching, rankX, scaled, bossAt, reward, normalize, stateOf, bestOf, veilstones,
    status, checkTeam, startAttempt, abandon, settle, skinDefs, skinState, skinPct, skinInfo, buySkin, skinBonus, skinsForBattle, battleOpts, rules: () => DEFAULT_RULES };
  if (NODE) module.exports = api;
  else root.HU_OUTWORLD = api;
})(typeof window !== 'undefined' ? window : globalThis);
