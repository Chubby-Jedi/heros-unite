// Heros Unite Town Merchant: two stalls on one screen, paid only in earned currencies.
//   Town Supplies: one listing per enabled slot (assets/merchant/merchant-rules.json), each buyable once a day. Rewards are
//     exact and land immediately: Story Energy, Hero/Pal Training Marks or Skill Points. Never Gold, never the tender back.
//   Quartermaster: up to six DIFFERENT existing class pieces (Common/Uncommon), drawn only from positive-weight loot picks
//     of Story missions this save has cleared, for classes it owns a hero of. One gear purchase a day in total.
// A day is a UTC calendar day ('YYYY-MM-DD'). The first open of a day mints that day's board from a pure, seeded draw
// (per-save seed, made once; a separate stream for each stall and slot) and stores the resolved listings, so the board
// never changes that day: not on reload, not after Story progress, not after a balance change or a new catalog. Only
// funds and caps update in place. A clock set back keeps the board it already has: nothing refills.
// This is a local save with the device clock. It is not server-grade enforcement.
//
// save.merchant = { v: 1, seed, day: null | board, prev: null | { supplies: [ids], gear: [skus] } }
// board = { key, v, rev, supplies: [listing], gear: [gearListing], gearEmpty: null | { reason, text }, bought: { offerKey: n },
//           gearBought: null | sku, energy: n }
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const RULES = NODE ? require('./mrules.js') : root.HU_MERCHANT_RULES;
  const P = NODE ? require('./progression.js') : root.HU_PROGRESS;
  const SC = NODE ? require('./campaign.js') : root.HU_CAMPAIGN;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;
  const CG = NODE ? require('./classgear.js') : root.HU_CLASS_GEAR;
  const OWM = NODE ? (() => { try { return require('./outworld.js'); } catch (e) { return null; } })() : root.HU_OUTWORLD || null;
  const V = 1;
  const DAY_MS = 86400000;
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const clone = x => JSON.parse(JSON.stringify(x));
  const posInt = x => Number.isSafeInteger(x) && x > 0;
  const natInt = x => Number.isSafeInteger(x) && x >= 0;

  // ---- UTC day ---------------------------------------------------------------------------------------------------
  // null when the clock reading is unusable: then nothing is minted and no new-day board appears.
  function dayKey(now) { if (typeof now !== 'number' || !isFinite(now)) return null; const d = new Date(now); return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10); }
  function msToRollover(now) { if (dayKey(now) == null) return null; return (Math.floor(now / DAY_MS) + 1) * DAY_MS - now; }

  // ---- Seeded draws (its own PRNG: combat RNG is never touched) ----------------------------------------------------
  function hash32(str) { let h = 2166136261 >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function stream(seed, key, version, label) { // mulberry32 on a hash of (seed, day, catalog version, stream label)
    let a = hash32(`${seed >>> 0}|${key}|v${version}|${label}`);
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pickIdx = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));

  // ---- Catalog --------------------------------------------------------------------------------------------------
  const REWARD_KINDS = ['energy', 'heroMarks', 'palMarks', 'skillPoints'];
  const TENDERS = ['gold', 'heroMarks', 'palMarks', 'veilstones'];
  const catalogItem = (id, R) => (R || RULES).supplies.catalog.find(c => c.id === id) || null;
  // A catalog entry the game can actually honour: a known tender, a supported reward, positive integers, and never the
  // same currency in and out.
  function supportedDef(c) {
    return !!c && isObj(c.tender) && isObj(c.reward) && TENDERS.includes(c.tender.currency) && posInt(c.tender.price)
      && REWARD_KINDS.includes(c.reward.kind) && posInt(c.reward.quantity) && c.reward.kind !== c.tender.currency;
  }
  // Checked by the tests: every slot candidate exists and is supported, no reward is Gold or Veilstones (no way to make
  // tender), and no chain of listings gives back what it costs.
  function check(R) {
    R = R || RULES; const errors = [];
    if (R.schemaVersion !== 1) errors.push('schemaVersion');
    if (!(R.rotation && R.rotation.timezone === 'UTC' && R.rotation.resetAt === '00:00' && R.rotation.paidRefresh === false)) errors.push('rotation');
    const ids = new Set();
    for (const c of R.supplies.catalog) { if (ids.has(c.id)) errors.push('dup ' + c.id); ids.add(c.id); if (!supportedDef(c)) errors.push('unsupported ' + c.id); }
    for (const s of R.supplies.slots) for (const id of s.candidates) if (!ids.has(id)) errors.push(`slot ${s.slot}: ${id}`);
    for (const c of R.supplies.catalog) if (['gold', 'veilstones'].includes(c.reward.kind)) errors.push('pays tender ' + c.id);
    // marks are the only reward that is also a tender: a mark-paid listing must never pay marks of either kind
    for (const c of R.supplies.catalog) if (['heroMarks', 'palMarks'].includes(c.tender.currency) && ['heroMarks', 'palMarks'].includes(c.reward.kind)) errors.push('mark loop ' + c.id);
    const Q = R.quartermaster;
    if (!(posInt(Q.offerCountMax) && posInt(Q.maxGearPurchasesPerDay) && Q.tender === 'gold' && posInt(Q.maxGearTier))) errors.push('quartermaster');
    for (let t = 1; t <= Q.maxGearTier; t++) if (!posInt(Q.priceByTier[t])) errors.push('price tier ' + t);
    return errors;
  }

  // ---- Wallet and room ---------------------------------------------------------------------------------------------
  const featureOutworld = () => !!OWM;
  function balanceOf(save, currency) {
    if (currency === 'gold') return save.gold;
    if (currency === 'heroMarks') return P.marksOf(save).hero;
    if (currency === 'palMarks') return P.marksOf(save).pal;
    if (currency === 'veilstones') return OWM ? OWM.veilstones(save) : null;
    return null;
  }
  function wallet(save, opts) {
    opts = opts || {}; const ow = opts.outworld != null ? opts.outworld : featureOutworld();
    const w = { gold: balanceOf(save, 'gold') || 0, heroMarks: balanceOf(save, 'heroMarks'), palMarks: balanceOf(save, 'palMarks') };
    if (ow) w.veilstones = balanceOf(save, 'veilstones') || 0;
    return w;
  }
  // Current Energy and Skill Points, reconciled with their own timers (nothing is reset), and the room left.
  function rooms(save, now, data) {
    data = data || DEFAULT_DATA;
    const n = SC.normalize(save, now, data), e = SC.reconcile(n.story.energy, now, data), E = data.campaign.energy;
    const sp = P.tickSkillPoints(save, now, data).save.sp, cap = data.skills.cap;
    return { energy: e.amount, energyCap: E.cap, energyRoom: Math.max(0, E.cap - e.amount), sp, spCap: cap, spRoom: Math.max(0, cap - sp) };
  }

  // ---- Quartermaster pool ----------------------------------------------------------------------------------------------
  const ownedClasses = (save, data) => { const out = new Set(); for (const id of SF.soulsOf(save, data).owned) { const c = P.classOf(id, data); if (c) out.add(c); } return out; };
  const clearedIds = (save, data) => SC.allIds(data).filter(mid => SC.bestOf(save, mid) >= 1);
  // Every class piece a cleared Story mission can actually drop (positive weight, a real item id), at or under the tier cap.
  function storySkus(save, data, R) {
    R = R || RULES; const out = new Map();
    for (const mid of clearedIds(save, data)) {
      const t = SC.lootOf(mid, data); if (!t) continue;
      for (const p of t.picks) {
        if (!(p.weight > 0) || !P.parseItem(p.item, data) || p.item !== P.itemId(p.cls, p.slot, t.tier)) continue;
        if (t.tier > R.quartermaster.maxGearTier) continue;
        if (!out.has(p.item)) out.set(p.item, mid);
      }
    }
    return out; // sku -> first cleared mission that drops it
  }
  // The pool the day's board draws from (cleared drops, tier cap, owned classes), or the exact reason it is empty.
  function gearPool(save, data, R) {
    data = data || DEFAULT_DATA; R = R || RULES;
    if (!clearedIds(save, data).length) return { pool: [], empty: { reason: 'no-story', text: 'Clear a Story mission to open this stall.' } };
    const src = storySkus(save, data, R), cls = ownedClasses(save, data);
    const pool = [...src.keys()].filter(k => cls.has(P.parseItem(k, data).cls)).sort();
    if (pool.length) return { pool, empty: null };
    if (!src.size) return { pool, empty: { reason: 'no-tier', text: `Your cleared missions only drop gear above ${data.gear.rarity[R.quartermaster.maxGearTier - 1].name}, which this stall doesn't stock.` } };
    const want = [...new Set([...src.keys()].map(k => P.parseItem(k, data).cls))].map(c => CG.classes[c].role).sort();
    return { pool, empty: { reason: 'no-class', text: `Your cleared missions drop ${want.join(', ')} gear, and you don't have a hero of ${want.length > 1 ? 'those classes' : 'that class'} yet. Recruit one to open this stall.` } };
  }
  function gearListing(sku, data, R) {
    const q = P.parseItem(sku, data), cd = CG.classes[q.cls], pc = cd.pieces[q.slot];
    return { sku, cls: q.cls, slot: q.slot, tier: q.tier, name: pc.name, className: cd.role, rarity: data.gear.rarity[q.tier - 1].name, icon: pc.icon,
      tender: { currency: R.quartermaster.tender, price: R.quartermaster.priceByTier[q.tier] }, quantity: R.quartermaster.quantity };
  }
  const supplyListing = (slot, c) => ({ offer: 'sup:' + slot, slot, id: c.id, name: c.name, tender: clone(c.tender), reward: clone(c.reward), asset: c.asset });

  // ---- The daily board (pure) ---------------------------------------------------------------------------------------------
  // snapshot: { outworld: bool, pool: [skus], empty } ; prev: the last committed board's { supplies: [ids], gear: [skus] }.
  function mint(key, seed, snapshot, prev, data, R) {
    data = data || DEFAULT_DATA; R = R || RULES;
    const ver = R.schemaVersion, supplies = [];
    const slots = R.supplies.slots.filter(s => !s.requiresFeature || (s.requiresFeature === 'outworld' && snapshot.outworld));
    for (const s of slots) { // one stream per slot: enabling one slot never moves another
      const cands = s.candidates.map(id => catalogItem(id, R)).filter(supportedDef);
      if (!cands.length) continue;
      supplies.push({ s, cands, i: pickIdx(stream(seed, key, ver, 'sup:' + s.slot), cands.length) });
    }
    // prefer a visibly different board: if every slot repeats yesterday's pick, move the first slot that has another option
    if (prev && Array.isArray(prev.supplies) && R.rotation.preferChangedOfferFromPreviousDay && supplies.length
      && supplies.every(x => prev.supplies.includes(x.cands[x.i].id))) {
      const x = supplies.find(y => y.cands.length > 1); if (x) x.i = (x.i + 1) % x.cands.length;
    }
    const pool = (snapshot.pool || []).slice().sort(), n = Math.min(R.quartermaster.offerCountMax, pool.length);
    const g = stream(seed, key, ver, 'qm'), order = pool.slice();
    for (let i = order.length - 1; i > 0; i--) { const j = pickIdx(g, i + 1); [order[i], order[j]] = [order[j], order[i]]; } // without replacement
    let gear = order.slice(0, n);
    if (prev && Array.isArray(prev.gear) && R.rotation.preferChangedOfferFromPreviousDay && n && pool.length > n
      && gear.slice().sort().join() === prev.gear.slice().sort().join()) gear[n - 1] = order[n]; // one fresh piece
    gear = gear.filter((k, i, a) => a.indexOf(k) === i);
    const board = { key, v: ver, supplies: supplies.map(x => supplyListing(x.s.slot, x.cands[x.i])), gear: gear.map(k => gearListing(k, data, R)),
      gearEmpty: gear.length ? null : snapshot.empty || { reason: 'empty', text: 'Nothing to stock today.' }, bought: {}, gearBought: null, energy: 0 };
    board.rev = hash32(JSON.stringify([board.key, board.v, board.supplies.map(s => [s.id, s.tender, s.reward]), board.gear.map(x => [x.sku, x.tender])])).toString(36);
    return board;
  }

  // ---- Save state ------------------------------------------------------------------------------------------------------------
  function stateOf(save) {
    const m = save && save.merchant;
    if (!isObj(m) || !natInt(m.seed)) return null;
    const day = isObj(m.day) && typeof m.day.key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.day.key) ? m.day : null;
    return { v: V, seed: m.seed >>> 0, day, prev: isObj(m.prev) ? m.prev : null };
  }
  const newSeed = () => (typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 4294967296)) >>> 0;
  // The board for `now`. Mints (and returns changed: true) only when the stored board is from an earlier UTC day or
  // missing; a stored board from a LATER day (clock set back) stays as it is. Nothing is minted on an unusable clock.
  function open(save, now, opts) {
    opts = opts || {}; const data = opts.data || DEFAULT_DATA, R = opts.rules || RULES, key = dayKey(now);
    if (key == null) return { ok: false, reason: 'clock', save };
    const st = stateOf(save);
    if (st && st.day && st.day.key >= key) return { ok: true, save, board: st.day, changed: false, rolledBack: st.day.key > key };
    const seed = st ? st.seed : opts.seed != null ? opts.seed >>> 0 : newSeed();
    const prev = st && st.day ? { supplies: st.day.supplies.map(s => s.id), gear: st.day.gear.map(g => g.sku) } : st && st.prev;
    const gp = gearPool(save, data, R), ow = opts.outworld != null ? opts.outworld : featureOutworld();
    const board = mint(key, seed, { outworld: ow, pool: gp.pool, empty: gp.empty }, prev, data, R);
    const next = clone(save); next.merchant = { v: V, seed, day: board, prev: prev || null };
    return { ok: true, save: next, board, changed: true, rolledBack: false };
  }

  // ---- One listing, as the screen shows it -------------------------------------------------------------------------------------
  // why: null (can buy) | sold | gear-limit | energy-cap | energy-room | sp-room | no-funds | unsupported | mismatch | no-outworld
  function offerInfo(save, board, offer, now, opts) {
    opts = opts || {}; const data = opts.data || DEFAULT_DATA, R = opts.rules || RULES;
    const isGear = offer.startsWith('qm:'), L = isGear ? board.gear.find(g => 'qm:' + g.sku === offer) : board.supplies.find(s => s.offer === offer);
    if (!L) return null;
    const tender = L.tender, bal = balanceOf(save, tender.currency), rm = rooms(save, now, data);
    const base = { offer, listing: L, gear: isGear, currency: tender.currency, cost: tender.price, balance: bal, after: bal == null ? null : bal - tender.price, rooms: rm };
    const sold = (board.bought[offer] || 0) >= (isGear ? 1 : R.supplies.maxPurchasesPerOfferPerDay);
    if (sold) return Object.assign(base, { why: 'sold' });
    if (isGear) {
      if (board.gearBought) return Object.assign(base, { why: 'gear-limit' });
      if (!validGear(save, L, data, R)) return Object.assign(base, { why: 'unsupported' });
    } else {
      const c = catalogItem(L.id, R);
      if (!supportedDef(L) || !c) return Object.assign(base, { why: 'unsupported' });
      if (c.tender.currency !== L.tender.currency || c.tender.price !== L.tender.price || c.reward.kind !== L.reward.kind || c.reward.quantity !== L.reward.quantity) return Object.assign(base, { why: 'mismatch' });
      const q = L.reward.quantity, k = L.reward.kind;
      if (k === 'energy') {
        const capLeft = R.supplies.maxEnergyFromMerchantPerDay - (board.energy || 0);
        if (q > capLeft) return Object.assign(base, { why: 'energy-cap', capLeft });
        if (q > rm.energyRoom) return Object.assign(base, { why: 'energy-room' });
      }
      if (k === 'skillPoints' && q > rm.spRoom) return Object.assign(base, { why: 'sp-room' });
    }
    if (bal == null) return Object.assign(base, { why: 'no-outworld' });
    if (!natInt(bal)) return Object.assign(base, { why: 'bad-balance' });
    if (bal < tender.price) return Object.assign(base, { why: 'no-funds' });
    return Object.assign(base, { why: null });
  }
  // A gear listing is honoured only while it is a real, in-cap item that a cleared mission really drops (never a
  // fabricated or zero-weight entry). Ownership was checked when the board was minted.
  function validGear(save, L, data, R) {
    const q = P.parseItem(L.sku, data);
    return !!q && q.cls === L.cls && q.slot === L.slot && q.tier === L.tier && q.tier <= R.quartermaster.maxGearTier
      && L.tender.currency === R.quartermaster.tender && L.tender.price === R.quartermaster.priceByTier[q.tier] && L.quantity === 1 && storySkus(save, data, R).has(L.sku);
  }

  // ---- Buying -------------------------------------------------------------------------------------------------------------
  // quote = exactly what the confirmation showed: { day, stall: 'supplies' | 'quartermaster', offer, sku, quantity, currency, cost, rev }
  function quoteFor(board, offer) {
    const isGear = offer.startsWith('qm:'), L = isGear ? board.gear.find(g => 'qm:' + g.sku === offer) : board.supplies.find(s => s.offer === offer);
    if (!L) return null;
    return { day: board.key, stall: isGear ? 'quartermaster' : 'supplies', offer, sku: isGear ? L.sku : L.id, quantity: isGear ? L.quantity : L.reward.quantity, currency: L.tender.currency, cost: L.tender.price, rev: board.rev };
  }
  // Spends the exact tender once and grants the exact reward once, in one new save. `save` must be the latest stored save.
  function buy(save, quote, now, opts) {
    opts = opts || {}; const data = opts.data || DEFAULT_DATA, R = opts.rules || RULES, key = dayKey(now);
    if (key == null) return { ok: false, reason: 'clock', save };
    const st = stateOf(save), board = st && st.day;
    if (!isObj(quote) || !board) return { ok: false, reason: 'stale', save };
    if (key > board.key) return { ok: false, reason: 'new-day', save }; // past the rollover: reopen for the new board
    if (quote.day !== board.key || quote.rev !== board.rev) return { ok: false, reason: 'stale', save };
    const want = quoteFor(board, quote.offer);
    if (!want) return { ok: false, reason: 'stale', save };
    if (!TENDERS.includes(quote.currency)) return { ok: false, reason: 'tender', save };
    if (!posInt(quote.cost) || !posInt(quote.quantity)) return { ok: false, reason: 'amount', save };
    for (const k of ['stall', 'sku', 'quantity', 'currency', 'cost']) if (quote[k] !== want[k]) return { ok: false, reason: k === 'currency' ? 'tender' : 'stale', save };
    const info = offerInfo(save, board, quote.offer, now, { data, rules: R });
    if (info.why) return { ok: false, reason: info.why, save, info };
    const next = clone(save), nb = next.merchant.day, L = info.listing, cost = L.tender.price;
    // debit
    if (L.tender.currency === 'gold') next.gold = save.gold - cost;
    else if (L.tender.currency === 'heroMarks' || L.tender.currency === 'palMarks') { const m = P.marksOf(next); m[L.tender.currency === 'heroMarks' ? 'hero' : 'pal'] -= cost; next.marks = m; }
    else if (L.tender.currency === 'veilstones') next.outworld = Object.assign({}, next.outworld, { veilstones: info.balance - cost });
    else return { ok: false, reason: 'tender', save };
    // grant
    let granted;
    if (info.gear) { next.inv = Object.assign({}, next.inv); next.inv[L.sku] = (next.inv[L.sku] || 0) + 1; nb.gearBought = L.sku; granted = { item: L.sku, quantity: 1 }; }
    else {
      const k = L.reward.kind, q = L.reward.quantity;
      if (k === 'energy') { const n = SC.normalize(next, now, data), e = SC.reconcile(n.story.energy, now, data); next.story = n.story; next.story.energy = { amount: e.amount + q, at: e.at }; nb.energy = (nb.energy || 0) + q; }
      else if (k === 'skillPoints') { const t = P.tickSkillPoints(next, now, data).save; next.sp = t.sp + q; next.spAt = t.spAt; }
      else if (k === 'heroMarks') P.grantMarks(next, 'hero', q);
      else if (k === 'palMarks') P.grantMarks(next, 'pal', q);
      granted = { kind: k, quantity: q };
    }
    nb.bought[quote.offer] = (nb.bought[quote.offer] || 0) + 1;
    return { ok: true, save: next, listing: clone(L), cost, currency: L.tender.currency, granted };
  }

  const api = { V, RULES, DAY_MS, dayKey, msToRollover, stream, hash32, check, supportedDef, catalogItem, wallet, balanceOf, rooms, storySkus, gearPool, mint, stateOf, open, offerInfo, quoteFor, buy, validGear };
  if (NODE) module.exports = api; else root.HU_MERCHANT = api;
})(typeof window !== 'undefined' ? window : globalThis);
