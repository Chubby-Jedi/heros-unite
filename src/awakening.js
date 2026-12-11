// Heros Unite Awakening: a per-hero five-page constellation track bought node by node with earned Gold.
// Rules (pages, nodes, costs, passives, legacy map) live in assets/awakening/awakening-rules.json (src/awrules.js).
//
// save.awakening = { v: 2, heroes: { heroId: { nodes: [nodeId, ...], legacy: { nodeId: extraFraction } } },
//                    migratedFrom?: 1, legacyV1?: <the untouched old block> }
// nodes: learned node ids in purchase order. Ids that aren't in that hero's live track stay stored but do nothing.
// legacy: the +2 percentage points an old v1 +3% stat node keeps on the v2 node it moved to (migration only).
// Every new purchase is strictly the next node in order (the full prefix learned), at the page's hero level.
// The engine gets a snapshot (forBattle) at fight start: per-hero stat fractions and the passives' fixed hooks.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const DEFAULT_RULES = NODE ? require('./awrules.js') : root.HU_AW_RULES;
  const E = NODE ? require('./engine.js') : root.HU_ENGINE;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;
  const V = 2;
  const STATS = ['hp', 'patk', 'matk', 'armor', 'mdef'];
  const clone = x => JSON.parse(JSON.stringify(x));
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const goldOf = save => (Number.isFinite(save && save.gold) && save.gold > 0 ? Math.floor(save.gold) : 0);

  // ---- Track ---------------------------------------------------------------------------------------
  const profile = (heroId, R) => ((R || DEFAULT_RULES).heroProfiles || {})[heroId] || null;
  // Every node of a hero in purchase order, each with its page. Cached per rules object.
  const cache = new WeakMap();
  function nodes(heroId, R) {
    R = R || DEFAULT_RULES;
    let c = cache.get(R); if (!c) { c = {}; cache.set(R, c); }
    if (c[heroId]) return c[heroId];
    const p = profile(heroId, R); if (!p) return (c[heroId] = null);
    const out = [];
    for (const pg of p.pages) for (const n of pg.nodes) out.push(Object.assign({}, n, { page: pg.number, pageId: pg.id, pageLabel: pg.label, minHeroLevel: pg.minHeroLevel }));
    out.sort((a, b) => a.order - b.order);
    return (c[heroId] = out);
  }
  const nodeOf = (heroId, id, R) => { const l = nodes(heroId, R); return (l && l.find(n => n.id === id)) || null; };
  // A passive is live only while its linked ability still exists with the same tier, key and name (engine check).
  function passiveOk(n, data) {
    data = data || DEFAULT_DATA;
    return !!n && n.kind === 'passive' && E.awHookOk(data.heroes.find(h => h.id === n.heroId), n);
  }
  const withHero = (heroId, n) => n && Object.assign({}, n, { heroId });

  // Problems with the rules file against live data (empty = fine) plus passives that can't apply. Used by the tests
  // and shown on the hero's page as "unavailable" instead of being applied to some other ability.
  function check(R, data) {
    R = R || DEFAULT_RULES; data = data || DEFAULT_DATA;
    const errors = [], unavailable = [], T = R.track || {};
    if (R.schemaVersion !== V) errors.push('schemaVersion must be ' + V);
    for (const id in R.heroProfiles) {
      const p = R.heroProfiles[id], l = nodes(id, R), d = data.heroes.find(h => h.id === id);
      if (!d) { errors.push(`${id}: no such live hero`); continue; }
      if (!Array.isArray(p.pages) || p.pages.length !== T.pages) errors.push(`${id}: ${T.pages} pages expected`);
      if (l.length !== T.nodes) errors.push(`${id}: ${T.nodes} nodes expected, got ${l.length}`);
      const st = l.filter(n => n.kind === 'stat'), ps = l.filter(n => n.kind === 'passive');
      if (st.length !== T.smallStatNodes) errors.push(`${id}: ${T.smallStatNodes} stat nodes expected`);
      if (JSON.stringify(ps.map(n => n.order)) !== JSON.stringify(T.capstoneAt)) errors.push(`${id}: passives must sit at ${T.capstoneAt}`);
      l.forEach((n, i) => {
        if (n.order !== i + 1) errors.push(`${id}: node ${n.id} order ${n.order}`);
        const want = i ? [l[i - 1].id] : [];
        if (JSON.stringify(n.requires) !== JSON.stringify(want)) errors.push(`${id}: ${n.id} must require exactly the node before it`);
        if (!(Number.isInteger(n.costGold) && n.costGold > 0)) errors.push(`${id}: ${n.id} cost`);
        if (typeof n.icon !== 'string' || !/^assets\/awakening\//.test(n.icon)) errors.push(`${id}: ${n.id} icon path`);
        if (n.kind === 'stat' && !(STATS.includes(n.stat) && n.fraction > 0 && n.fraction < 1)) errors.push(`${id}: ${n.id} stat`);
        if (n.kind === 'passive' && !passiveOk(withHero(id, n), data)) unavailable.push({ hero: id, node: n.id, passive: n.passiveId, reason: 'live ability changed or hook unknown' });
      });
      for (const k in (p.legacyNodeMap || {})) {
        const m = p.legacyNodeMap[k], to = typeof m === 'string' ? m : m && m.id, n = nodeOf(id, to, R);
        if (!n) errors.push(`${id}: legacy ${k} points at no node`);
        else if (typeof m === 'string' ? n.kind !== 'passive' : n.kind !== 'stat' || !(m.extraStatFraction >= 0 && m.extraStatFraction < 1)) errors.push(`${id}: legacy ${k} kind`);
      }
    }
    return { errors, unavailable };
  }

  // ---- Save --------------------------------------------------------------------------------------
  function blockOf(save) {
    const a = save && save.awakening;
    return isObj(a) && a.v === V && isObj(a.heroes) ? a : { v: V, heroes: {} };
  }
  // Learned, valid node ids for one hero (a Set) and their legacy credits. Unknown ids are ignored, never fatal.
  function learnedOf(save, heroId, R) {
    const l = nodes(heroId, R), rec = blockOf(save).heroes[heroId], out = new Set(), legacy = {};
    if (!l || !isObj(rec)) return { set: out, legacy };
    for (const id of Array.isArray(rec.nodes) ? rec.nodes : []) if (typeof id === 'string' && l.some(n => n.id === id)) out.add(id);
    if (isObj(rec.legacy)) for (const id in rec.legacy) { const n = l.find(x => x.id === id), f = +rec.legacy[id]; if (n && n.kind === 'stat' && out.has(id) && f > 0 && f < 1) legacy[id] = f; }
    return { set: out, legacy };
  }
  // The next node a purchase may take: the first one in order not learned yet. Migrated milestones bought out of
  // order are simply skipped once their turn comes; they never open anything that's still missing before them.
  function nextOf(save, heroId, R) {
    const l = nodes(heroId, R); if (!l) return null;
    const { set } = learnedOf(save, heroId, R);
    return l.find(n => !set.has(n.id)) || null;
  }
  // Everything the Awakening tab needs about one hero.
  function heroState(save, heroId, data, R) {
    data = data || DEFAULT_DATA; R = R || DEFAULT_RULES;
    const l = nodes(heroId, R), d = data.heroes.find(h => h.id === heroId);
    if (!l || !d) return { hero: heroId, available: false };
    const { set, legacy } = learnedOf(save, heroId, R), next = nextOf(save, heroId, R);
    const pages = profile(heroId, R).pages.map(pg => {
      const ns = l.filter(n => n.page === pg.number), done = ns.filter(n => set.has(n.id)).length;
      return { number: pg.number, id: pg.id, label: pg.label, minHeroLevel: pg.minHeroLevel, total: ns.length, done, complete: done === ns.length, cost: ns.reduce((a, n) => a + n.costGold, 0) };
    });
    const firstOpen = pages.find(p => !p.complete);
    return { hero: heroId, available: true, count: set.size, total: l.length, learned: set, legacy, next, pages, openPage: firstOpen ? firstOpen.number : pages.length,
      stats: statFractions(save, heroId, R), passives: l.filter(n => n.kind === 'passive').map(n => ({ node: n, learned: set.has(n.id), live: passiveOk(withHero(heroId, n), data) })) };
  }
  // Additive stat fractions from learned stat nodes plus legacy credit: { patk: 0.03, ... }. Never compounds.
  function statFractions(save, heroId, R) {
    const l = nodes(heroId, R), out = {}; if (!l) return out;
    const { set, legacy } = learnedOf(save, heroId, R);
    for (const n of l) if (n.kind === 'stat' && set.has(n.id)) out[n.stat] = Math.round(((out[n.stat] || 0) + n.fraction + (legacy[n.id] || 0)) * 10000) / 10000;
    return out;
  }
  // Display-only PvE Power weight of the learned, live passives (0.06 + 0.10). Never used by a fight or a reward.
  function powerWeight(save, heroId, data, R) {
    const l = nodes(heroId, R); if (!l) return 0;
    const { set } = learnedOf(save, heroId, R);
    return l.filter(n => n.kind === 'passive' && set.has(n.id) && passiveOk(withHero(heroId, n), data)).reduce((a, n) => a + (n.powerScoreWeight || 0), 0);
  }
  // Fight input for Story, the standalone Rift and Outworld: owned heroes only. Arena and Armies never pass this.
  // { heroId: { stats: { stat: fraction }, passives: [ { hook, parameters, abilityTier, abilityKey, abilityName } ] } }
  function forBattle(save, data, R) {
    data = data || DEFAULT_DATA; R = R || DEFAULT_RULES;
    const out = {};
    for (const d of data.heroes) {
      const l = nodes(d.id, R); if (!l || !SF.owns(save, d.id, data)) continue;
      const { set } = learnedOf(save, d.id, R); if (!set.size) continue;
      const passives = l.filter(n => n.kind === 'passive' && set.has(n.id) && passiveOk(withHero(d.id, n), data))
        .map(n => ({ passiveId: n.passiveId, name: n.name, hook: n.hook, parameters: clone(n.parameters), abilityTier: n.abilityTier, abilityKey: n.abilityKey, abilityName: n.abilityName }));
      out[d.id] = { stats: statFractions(save, d.id, R), passives };
    }
    return out;
  }

  // Why the next purchase on this node can't happen (null = it can), from the same rules buy() checks.
  function nodeInfo(save, heroId, nodeId, data, R) {
    data = data || DEFAULT_DATA; R = R || DEFAULT_RULES;
    const n = nodeOf(heroId, nodeId, R); if (!n) return null;
    const { set } = learnedOf(save, heroId, R), next = nextOf(save, heroId, R), l = nodes(heroId, R);
    const level = ((save && save.heroes && save.heroes[heroId]) || { level: 1 }).level || 1, gold = goldOf(save), owned = SF.owns(save, heroId, data);
    const learned = set.has(n.id), prefix = l.filter(x => x.order < n.order).every(x => set.has(x.id)) && n.requires.every(id => set.has(id));
    const live = n.kind !== 'passive' || passiveOk(withHero(heroId, n), data);
    const why = learned ? 'learned' : !owned ? 'not-owned' : !live ? 'unavailable' : !(next && next.id === n.id) || !prefix ? 'not-next'
      : level < n.minHeroLevel ? 'level' : !(Number.isInteger(n.costGold) && n.costGold > 0) ? 'bad-cost' : gold < n.costGold ? 'no-gold' : null;
    return { hero: heroId, node: n, learned, isNext: !!next && next.id === n.id, live, owned, level, gold, cost: n.costGold, count: set.size, why };
  }
  // One deliberate purchase. expectCount is the learned count the screen showed: a second click or a stale screen
  // gets 'stale' and pays nothing. The learned node and the Gold come off in one new save. Never throws.
  function buy(save, heroId, nodeId, expectCount, data, R) {
    data = data || DEFAULT_DATA; R = R || DEFAULT_RULES;
    if (!data.heroes.some(h => h.id === heroId)) return { ok: false, reason: 'no-such-hero', save };
    if (!nodes(heroId, R)) return { ok: false, reason: 'no-track', save };
    const info = nodeInfo(save, heroId, nodeId, data, R);
    if (!info) return { ok: false, reason: 'no-such-node', save };
    if (info.learned) return { ok: false, reason: 'learned', save, info };
    if (expectCount !== info.count) return { ok: false, reason: 'stale', save, info };
    if (info.why) return { ok: false, reason: info.why, save, info };
    const next = clone(save), a = next.awakening = clone(blockOf(save));
    const rec = a.heroes[heroId] = isObj(a.heroes[heroId]) ? a.heroes[heroId] : {};
    rec.nodes = Array.isArray(rec.nodes) ? rec.nodes : [];
    rec.nodes.push(info.node.id);
    next.gold = info.gold - info.cost;
    return { ok: true, save: next, node: info.node, cost: info.cost, count: info.count + 1 };
  }

  // ---- Migration (once, idempotent) ----------------------------------------------------------------
  // A v2 block is kept (unknown ids stay inert). Anything else that is really there is treated as the old six-node
  // preview: each genuinely learned old node of a real track moves through that hero's legacyNodeMap. Old passives keep
  // their milestone (even out of order), old +3% stat nodes become the same-stat +1% v2 node plus a +2 point legacy
  // credit on that node. Nothing is refunded, charged, or filled in. The untouched old block is kept as legacyV1.
  function oldLearned(rec) {
    if (Array.isArray(rec)) return rec.filter(x => typeof x === 'string');
    if (!isObj(rec)) return [];
    for (const k of ['nodes', 'learned']) if (Array.isArray(rec[k])) return rec[k].filter(x => typeof x === 'string');
    return Object.keys(rec).filter(k => rec[k] === true || rec[k] === 1);
  }
  function migrate(save, raw, data, R) {
    data = data || DEFAULT_DATA; R = R || DEFAULT_RULES;
    const old = raw && raw.awakening;
    if (old === undefined || old === null) { if (save && save.awakening === undefined) return save; }
    if (isObj(old) && old.v === V) return Object.assign({}, save, { awakening: Object.assign({}, old, { heroes: isObj(old.heroes) ? old.heroes : {} }) });
    const next = Object.assign({}, save), heroes = {};
    if (isObj(old)) {
      const src = isObj(old.heroes) ? old.heroes : old;
      for (const id in src) {
        const p = profile(id, R); if (!p || !data.heroes.some(h => h.id === id) || !isObj(p.legacyNodeMap)) continue;
        const nodesTo = [], legacy = {};
        for (const k of oldLearned(src[id])) {
          const m = p.legacyNodeMap[k]; if (!m) continue; // not a real old node of this hero: stays only in legacyV1
          const to = typeof m === 'string' ? m : m.id, n = nodeOf(id, to, R); if (!n || nodesTo.includes(to)) continue;
          if (typeof m === 'string' ? n.kind !== 'passive' : n.kind !== 'stat') continue;
          nodesTo.push(to);
          if (typeof m !== 'string' && m.extraStatFraction > 0) legacy[to] = m.extraStatFraction;
        }
        if (nodesTo.length) heroes[id] = Object.assign({ nodes: nodesTo }, Object.keys(legacy).length ? { legacy } : {});
      }
    }
    next.awakening = { v: V, heroes };
    if (old !== undefined && old !== null) { next.awakening.migratedFrom = isObj(old) && Number.isInteger(old.v) ? old.v : 1; next.awakening.legacyV1 = clone(old); }
    return next;
  }

  const api = { V, STATS, nodes, nodeOf, profile, check, heroState, learnedOf, nextOf, statFractions, powerWeight, forBattle, nodeInfo, buy, migrate, passiveOk: (heroId, n, data) => passiveOk(withHero(heroId, n), data), rules: () => DEFAULT_RULES };
  if (NODE) module.exports = api; else root.HU_AWAKENING = api;
})(typeof window !== 'undefined' ? window : globalThis);
