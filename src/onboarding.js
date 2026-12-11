// Heros Unite onboarding (PROPOSED flow, for review): a brand-new save owns no hero, so the first step can't be a
// normal fight. One free prologue fight with a LOANED copy of the starter team (soulforge-rules starterHeroIds); the
// first real win pays 50 matching Soul Shards to each of those five, once per save. The player then recruits each one
// with the normal Soul Forge unlock (SF.starUp: exactly 50 shards -> 1 star). Pure functions on the save.
//
// save.onboarding = { v: 1, seq: n, attempt: null | { id, seed }, granted: false | true, grantedAt: ms | null }
// Loaned heroes are never added to souls.owned, never get XP, gear, records, quest counts, Story progress or Pull
// Charges, and exist only inside the prologue fight. A save that already owns any hero never sees the prologue.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;
  const SR = NODE ? require('./soulrules.js') : root.HU_SOUL_RULES;
  const SC = NODE ? require('./campaign.js') : root.HU_CAMPAIGN;
  const V = 1;
  const PAL = 'guard';
  const MISSION = 'ch01-m01'; // the prologue borrows the first mission's three short waves (same enemies, not Story)
  const ROW = { taunt: 'front', anvil: 'front', archer: 'middle', drummer: 'middle', healer: 'back' };
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const int = x => (Number.isInteger(x) && x > 0 ? x : 0);
  const clone = x => JSON.parse(JSON.stringify(x));

  const team = () => SR.previewTuning.starterHeroIds.slice();
  const grantAmount = () => SR.lockedRules.unlockCost; // exactly one unlock's worth each
  function stateOf(save) {
    const o = save && save.onboarding;
    if (!isObj(o)) return { v: V, seq: 0, attempt: null, granted: false, grantedAt: null };
    const a = isObj(o.attempt) && int(o.attempt.id) ? { id: o.attempt.id, seed: o.attempt.seed >>> 0 } : null;
    return { v: V, seq: int(o.seq), attempt: a, granted: o.granted === true, grantedAt: Number.isFinite(o.grantedAt) ? o.grantedAt : null };
  }
  // The prologue is offered only to a save that owns nobody and hasn't been paid yet.
  const needed = (save, data) => !stateOf(save).granted && SF.soulsOf(save, data).owned.length === 0;
  // After the grant: the five loaned heroes and where each stands (owned, shards, ready to unlock).
  function recruits(save, data) { return team().map(id => SF.heroSoul(save, id, data)); }
  const recruitPending = (save, data) => stateOf(save).granted && recruits(save, data).some(h => !h.owned);

  // The prologue lineup (fixed rows) and its encounter: Story's first mission's waves under the prologue's own id.
  const lineup = () => team().map(id => ({ id, row: ROW[id] || 'middle' }));
  function encounter(data) {
    const e = SC.encounter(MISSION, data || DEFAULT_DATA);
    return Object.assign(clone(e), { id: 'prologue', name: 'Prologue: Borrowed Blades', kind: 'prologue' });
  }
  // Fight input: loaned copies at level 1 with nothing of the player's (no gear, glyphs, relics, skins, Awakening).
  function battleOpts(attempt, data) {
    data = data || DEFAULT_DATA;
    return { data, lineup: lineup(), palId: PAL, seed: attempt.seed, encounter: encounter(data), levels: {}, skillLevels: {} };
  }

  // ---- Transitions (each returns a whole new save; nothing is written until the caller stores it) ------------
  function startAttempt(save, opts) {
    opts = opts || {}; const data = opts.data || DEFAULT_DATA, o = stateOf(save);
    if (o.granted) return { ok: false, reason: 'granted', save };
    if (!needed(save, data)) return { ok: false, reason: 'not-needed', save };
    const seed = opts.seed != null ? opts.seed >>> 0 : Math.floor(Math.random() * 2 ** 31);
    const next = clone(save), n = next.onboarding = clone(o);
    n.seq++; n.attempt = { id: n.seq, seed };
    return { ok: true, save: next, attempt: clone(n.attempt) };
  }
  // Giving up: the attempt closes, nothing is paid.
  function abandon(save, attemptId) {
    const o = stateOf(save); if (!o.attempt || o.attempt.id !== attemptId) return { ok: false, reason: 'stale', save };
    const next = clone(save); next.onboarding = Object.assign(clone(o), { attempt: null });
    return { ok: true, save: next };
  }
  // Settle once. Pays only on a real win (the last wave cleared) of the attempt that is still open, and only once per
  // save: the shards go straight into souls.shards, nothing is unlocked automatically.
  function settle(save, attemptId, res, opts) {
    opts = opts || {}; const data = opts.data || DEFAULT_DATA, o = stateOf(save);
    if (!o.attempt || o.attempt.id !== attemptId) return { ok: false, reason: 'stale', save };
    const next = clone(save), n = next.onboarding = Object.assign(clone(o), { attempt: null });
    if (o.granted) return { ok: true, save: next, paid: false, reason: 'granted' };
    if (!(res && res.win === true && res.endReason === 'boss-dead')) return { ok: true, save: next, paid: false, reason: 'no-win' };
    const souls = next.souls = SF.soulsOf(next, data), amt = grantAmount(), paid = {};
    for (const id of team()) { souls.shards[id] = (souls.shards[id] || 0) + amt; paid[id] = amt; }
    n.granted = true; n.grantedAt = Number.isFinite(opts.at) ? opts.at : null;
    return { ok: true, save: next, paid };
  }

  const api = { V, PAL, MISSION, team, grantAmount, stateOf, needed, recruits, recruitPending, lineup, encounter, battleOpts, startAttempt, abandon, settle };
  if (NODE) module.exports = api; else root.HU_ONBOARD = api;
})(typeof window !== 'undefined' ? window : globalThis);
