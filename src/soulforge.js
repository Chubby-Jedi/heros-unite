// Heros Unite Soulforge: hero ownership, Soul Shards, Soul Stars and pull charges. Pure functions on the save.
// Balance lives in assets/soulforge/soulforge-rules.json (generated into src/soulrules.js).
//
// save.souls = { v: 1, owned: [heroId], stars: { heroId: 1..max }, shards: { heroId: n }, charges: n,
//                repeat: n (repeat Story wins toward the next charge), seq: n (request counter), last: result | null }
// Soul Stars belong to the hero, not the gear: Prestige (gear tier, portrait border) lives on save.heroes[id].prestige
// and nothing here reads or writes it.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const DEFAULT_RULES = NODE ? require('./soulrules.js') : root.HU_SOUL_RULES;
  const V = 1;
  // The selectable roster when hero ownership arrived. Every save from before then keeps all of these (grandfathered),
  // plus any hero its own progress or saved lineups mention. A fixed list, so adding a hero later doesn't gift it.
  const BASELINE_IDS = Object.freeze(['taunt', 'warden', 'anvil', 'duelist', 'archer', 'hexer', 'healer', 'drummer', 'mage', 'wickett', 'dockjaw', 'alice']);
  const SLOTS = 10000; // the amount bucket is drawn from 10,000 equally likely slots (weights are basis points)

  const int = x => (typeof x === 'number' && isFinite(x) && x > 0 ? Math.floor(x) : 0);
  const tuning = rules => (rules || DEFAULT_RULES).previewTuning;
  const locked = rules => (rules || DEFAULT_RULES).lockedRules;
  const maxStars = rules => tuning(rules).maxStars;
  // Heroes the Soulforge can ever name: data heroes that aren't switched off. Pals and enemies are not in data.heroes.
  const selectable = data => (data || DEFAULT_DATA).heroes.filter(h => !h.disabled && !h.testOnly);
  const isHero = (id, data) => selectable(data).some(h => h.id === id);
  const clone = x => JSON.parse(JSON.stringify(x));
  function deepFreeze(o) { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; }

  // Shards paid to reach `star` (1 = the unlock). null past the top.
  function costFor(star, rules) {
    if (star === 1) return locked(rules).unlockCost;
    if (!(star >= 2 && star <= maxStars(rules))) return null;
    const c = tuning(rules).costByResultingStar[star];
    return int(c) || null;
  }

  // ---- Save shape -------------------------------------------------------------------------------------
  // A truly new save owns no hero, not even the former starters: every hero starts locked at 0/50 and is recruited
  // with 50 of their own shards (the onboarding prologue pays the first ones). rules.starterHeroIds now only names the
  // loaned prologue team. Older saves are never relocked: they keep their stored or grandfathered heroes.
  function fresh() {
    return { v: V, owned: [], stars: {}, shards: {}, charges: 0, repeat: 0, seq: 0, last: null };
  }
  // Only a save the game really wrote counts as legacy (every version stored a `heroes` object). Empty, junk or
  // corrupted data is a new save, never a reason to grandfather the whole roster.
  const isLegacy = raw => !!raw && typeof raw === 'object' && !Array.isArray(raw) && !!raw.heroes && typeof raw.heroes === 'object' && !Array.isArray(raw.heroes);
  // A save written before Soul Stars existed: everything it could already field stays owned, at 1 star, for free.
  function grandfather(save, data) {
    const ids = new Set(BASELINE_IDS);
    Object.keys((save && save.heroes) || {}).forEach(id => ids.add(id));
    ((save && save.lastLineup) || []).forEach(p => p && ids.add(p.id));
    Object.values((save && save.story && save.story.lineup) || {}).forEach(l => Array.isArray(l) && l.forEach(id => ids.add(id)));
    const owned = selectable(data).map(h => h.id).filter(id => ids.has(id)), stars = {};
    owned.forEach(id => { stars[id] = 1; });
    return { v: V, owned, stars, shards: {}, charges: 0, repeat: 0, seq: 0, last: null };
  }
  // Repair a stored souls object without losing anything valid. Shards above any cost are kept as they are.
  function normalize(s, data, rules) {
    const owned = [...new Set(Array.isArray(s.owned) ? s.owned : [])].filter(id => isHero(id, data)), stars = {}, shards = {};
    for (const id of owned) stars[id] = Math.min(maxStars(rules), Math.max(1, int((s.stars || {})[id])));
    for (const id in (s.shards || {})) if (isHero(id, data) && int(s.shards[id])) shards[id] = int(s.shards[id]);
    const per = int(tuning(rules).pullChargeSources.repeatVictoriesPerCharge) || 1;
    const last = s.last && typeof s.last === 'object' && Array.isArray(s.last.pulls) ? s.last : null;
    return { v: V, owned, stars, shards, charges: int(s.charges), repeat: int(s.repeat) % per, seq: int(s.seq), last };
  }
  // The souls block of any save: stored (repaired), or grandfathered when the save predates it.
  function soulsOf(save, data, rules) {
    const s = save && save.souls;
    return s && typeof s === 'object' ? normalize(s, data, rules) : grandfather(save, data);
  }
  // load(): raw is the stored save before defaults were merged in, so a missing souls block means "old save".
  // Idempotent: a save that already has souls keeps them (repaired), and running it again changes nothing.
  function migrate(save, raw, data, rules) {
    const next = Object.assign({}, save);
    next.souls = raw && raw.souls && typeof raw.souls === 'object' ? normalize(raw.souls, data, rules) : isLegacy(raw) ? grandfather(raw, data) : fresh();
    return next;
  }

  // ---- Reads ------------------------------------------------------------------------------------------
  const owns = (save, id, data, rules) => soulsOf(save, data, rules).owned.includes(id);
  const starOf = (save, id, data, rules) => { const s = soulsOf(save, data, rules); return s.owned.includes(id) ? s.stars[id] || 1 : 0; };
  const shardsOf = (save, id, data, rules) => soulsOf(save, data, rules).shards[id] || 0;
  // Everything a roster card or the Soulforge needs about one hero.
  function heroSoul(save, id, data, rules) {
    const s = soulsOf(save, data, rules), star = s.owned.includes(id) ? s.stars[id] || 1 : 0, have = s.shards[id] || 0;
    const next = star < maxStars(rules) ? costFor(star + 1, rules) : null;
    return { id, owned: star > 0, star, shards: have, next, nextStar: next ? star + 1 : null, ready: !!next && have >= next, max: maxStars(rules) };
  }
  // Heroes a pull can name: every selectable hero below the star cap, locked or owned.
  const eligible = (save, data, rules) => selectable(data).map(h => h.id).filter(id => starOf(save, id, data, rules) < maxStars(rules));

  // Lineup entries ({ id } or ids) whose hero isn't owned yet: those can't start a new fight. Owned heroes never lose
  // ownership, so lineups saved by an older build (all grandfathered) stay valid.
  const lockedIn = (save, lineup, data, rules) => { const s = soulsOf(save, data, rules);
    return (lineup || []).map(p => (typeof p === 'string' ? p : p && p.id)).filter(id => !s.owned.includes(id)); };

  // ---- Odds -------------------------------------------------------------------------------------------
  // The buckets exactly as the resolver reads them, for the odds panel and the tests.
  function odds(rules) {
    const B = tuning(rules).amountBuckets;
    return { buckets: B.map(b => ({ min: b.min, max: b.max, chance: b.weightBps / SLOTS })),
      expected: B.reduce((a, b) => a + (b.weightBps / SLOTS) * (b.min + b.max) / 2, 0) };
  }
  // Problems with a rules file (empty = fine). Locked rules: 1..30 per pull, unlock 50 at 1 star.
  function checkRules(rules) {
    const R = rules || DEFAULT_RULES, B = tuning(R).amountBuckets, out = [], L = locked(R);
    if (B.reduce((a, b) => a + b.weightBps, 0) !== SLOTS) out.push('bucket weights must sum to 10000');
    B.forEach((b, i) => {
      if (!(Number.isInteger(b.min) && Number.isInteger(b.max) && b.min <= b.max)) out.push(`bucket ${i} range`);
      if (!(b.weightBps > 0 && Number.isInteger(b.weightBps))) out.push(`bucket ${i} weight`);
      if (i === 0 ? b.min !== L.minShardsPerPull : b.min !== B[i - 1].max + 1) out.push(`bucket ${i} is not contiguous`);
    });
    if (B.length && B[B.length - 1].max !== L.maxShardsPerPull) out.push('buckets must end at maxShardsPerPull');
    if (L.unlockCost !== 50 || L.unlockStar !== 1) out.push('unlock is fixed at 50 shards for 1 star');
    let prev = L.unlockCost;
    for (let st = 2; st <= maxStars(R); st++) { const c = costFor(st, R); if (!c || c <= prev) out.push(`star ${st} cost must rise`); prev = c || prev; }
    return out;
  }
  // One amount: a bucket from 10,000 slots, then a whole number inside it, each equally likely.
  function rollAmount(rng, rules) {
    const B = tuning(rules).amountBuckets, slot = Math.min(SLOTS - 1, Math.floor(rng() * SLOTS));
    let acc = 0, b = B[B.length - 1];
    for (const x of B) { acc += x.weightBps; if (slot < acc) { b = x; break; } }
    return Math.min(b.max, b.min + Math.floor(rng() * (b.max - b.min + 1)));
  }

  // ---- Transitions (each returns a whole new save; nothing is written until the caller stores it) --------
  // count: 1 or 10 (rules.pullCounts). expectSeq: the souls.seq the screen showed; a stale or repeated request
  // is refused before anything is spent. rng: () => [0, 1). Ten pulls = ten independent heroes and amounts from a
  // pool frozen at the start; repeats are normal and nothing is guaranteed.
  function pull(save, count, rng, opts) {
    opts = opts || {};
    const data = opts.data || DEFAULT_DATA, rules = opts.rules, s = soulsOf(save, data, rules);
    if (!tuning(rules).pullCounts.includes(count)) return { ok: false, reason: 'bad-count', save };
    if (opts.expectSeq != null && opts.expectSeq !== s.seq) return { ok: false, reason: 'stale', save };
    const pool = Object.freeze(eligible(save, data, rules));
    if (!pool.length) return { ok: false, reason: 'empty-pool', save };
    if (s.charges < count) return { ok: false, reason: 'charges', save, have: s.charges, need: count };
    const pulls = [];
    for (let i = 0; i < count; i++) {
      const id = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
      pulls.push({ id, amount: rollAmount(rng, rules) });
    }
    const next = clone(save), n = next.souls = clone(s);
    n.charges -= count; n.seq++;
    const totals = {};
    for (const p of pulls) { n.shards[p.id] = (n.shards[p.id] || 0) + p.amount; totals[p.id] = (totals[p.id] || 0) + p.amount; }
    n.last = { seq: n.seq, count, pulls, totals: Object.keys(totals).map(id => ({ id, gained: totals[id], shards: n.shards[id] })) };
    return { ok: true, save: next, result: deepFreeze(clone(n.last)) };
  }
  // Unlock (0 -> 1 star, 50 shards) or Star Up (+1 star at the next rung). Spends only this hero's shards.
  // A new unlock starts at level 1, Common Prestige, no gear: the hero simply has no progress yet.
  function starUp(save, id, opts) {
    opts = opts || {};
    const data = opts.data || DEFAULT_DATA, rules = opts.rules, s = soulsOf(save, data, rules);
    if (!isHero(id, data)) return { ok: false, reason: 'no-such-hero', save };
    if (opts.expectSeq != null && opts.expectSeq !== s.seq) return { ok: false, reason: 'stale', save };
    const star = s.owned.includes(id) ? s.stars[id] || 1 : 0;
    if (star >= maxStars(rules)) return { ok: false, reason: 'max-stars', save };
    const cost = costFor(star + 1, rules), have = s.shards[id] || 0;
    if (have < cost) return { ok: false, reason: 'shards', save, have, need: cost };
    const next = clone(save), n = next.souls = clone(s);
    n.shards[id] = have - cost; if (!n.shards[id]) delete n.shards[id];
    if (!star) n.owned.push(id);
    n.stars[id] = star + 1; n.seq++;
    return { ok: true, save: next, id, star: star + 1, cost, unlocked: !star, shards: n.shards[id] || 0 };
  }
  // Story's earn-only faucet, applied inside campaign's own settle/sweep transition (so a settled or stale
  // result can never pay twice). Mutates `save` (already a clone). Returns { charges gained, repeat progress }.
  function awardStory(save, ev, data, rules) {
    const src = tuning(rules).pullChargeSources, per = int(src.repeatVictoriesPerCharge) || 1;
    const n = save.souls = soulsOf(save, data, rules);
    let gained = ev.firstClear ? int(src.perFirstStoryClear) : 0;
    n.repeat += int(ev.repeats);
    gained += Math.floor(n.repeat / per) * int(src.repeatChargeAmount); n.repeat %= per;
    n.charges += gained;
    return { gained, repeat: n.repeat, per, charges: n.charges };
  }

  const api = { V, BASELINE_IDS, SLOTS, costFor, fresh, isLegacy, grandfather, normalize, soulsOf, migrate, owns, starOf, shardsOf, heroSoul, eligible, lockedIn,
    odds, checkRules, rollAmount, pull, starUp, awardStory, maxStars, selectable, rules: () => DEFAULT_RULES };
  if (NODE) module.exports = api; else root.HU_SOULFORGE = api;
})(typeof window !== 'undefined' ? window : globalThis);
