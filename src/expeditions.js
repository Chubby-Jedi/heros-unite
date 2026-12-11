// Heros Unite Guild Expedition Map: personal, timed hero assignments reached from the Guild Hall. Pure functions on
// the save; the current time is always an argument, so nothing here reads a clock, a timer or the DOM.
//
// Rules (assets/expeditions/expedition-rules.json):
// - One owned hero per site, a hero on at most one active run, no global dispatch cap: you can run as many sites at once
//   as you have free heroes and dispatchable sites. A hero away on a run still fights, levels and joins lineups.
// - Elapsed time only: no combat, no injury, no speedups, no cancel. A run is "active" until completesAt and "ready"
//   after it; the hero is free again at completesAt even if the reward hasn't been claimed.
// - Payout per resource = floor(base * min(power, target) / target), from the hero's PvE card Power, frozen at dispatch
//   together with the target, duration and full reward. Resources round separately (one can reach 0).
// - Each site can be started once per UTC day. Open (active or unclaimed) runs carry across midnight and keep their site
//   busy; once claimed, the site can run again if it hasn't been started on the current UTC day.
// - Rewards are earned Gold, Hero Training Marks and Pal Training Marks only.
//
// Save block: save.expeditions = { v: 1, rev, seq, hwm, runs: [run], started: { siteId: 'YYYY-MM-DD' }, claimed: [runId] }
//   run = { id, site, hero, power, target, minutes, base: {res: n}, reward: {res: n}, startedAt, completesAt, day }
//   rev   bumps on every write; a preview carries it, so a stale preview can't be applied.
//   seq   run-id counter, never reused. claimed keeps the last CLAIM_KEEP paid ids (open runs are never dropped).
//   hwm   the latest time this block was written. Time never runs backwards for the rules below: winding the clock back
//         can't reopen a site started "tomorrow" or un-finish a run.
// Local save + device clock: best effort, not server-enforced.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const RULES = NODE ? require('./exprules.js') : root.HU_EXPEDITION_RULES;
  const P = NODE ? require('./progression.js') : root.HU_PROGRESS;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;

  const V = 1, MIN = 60000, CLAIM_KEEP = 200;
  const RES = ['gold', 'heroMarks', 'palMarks'];
  const RES_NAME = { gold: 'Gold', heroMarks: 'Hero Training Marks', palMarks: 'Pal Training Marks' };
  const MARK_KIND = { heroMarks: 'hero', palMarks: 'pal' };
  const int = n => Number.isSafeInteger(n) && n >= 0;
  const DAY_RE = /^\d{4}-\d\d-\d\d$/;

  // ---- Assignment and payout math: the supplied reference (auto-send-reference.js), behaviour unchanged ---------------
  const BPS = 10000;
  function wholePower(n) { if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Invalid Power'); return n; }
  function fractionBps(power, target) {
    wholePower(power); wholePower(target);
    if (!target) throw new RangeError('Target Power must be positive');
    return power >= target ? BPS : Number(BigInt(power) * BigInt(BPS) / BigInt(target));
  }
  // The exact ratio, not a rounded percentage, decides the payout.
  function payout(power, target, base) {
    wholePower(power); wholePower(target);
    if (!target) throw new RangeError('Target Power must be positive');
    if (!base || typeof base !== 'object' || Array.isArray(base)) throw new TypeError('Reward must be an object');
    return Object.fromEntries(Object.entries(base).map(([id, n]) => [id, Number(BigInt(wholePower(n)) * BigInt(Math.min(power, target)) / BigInt(target))]));
  }
  // Minimum-cost assignment with fixed cardinality (rectangular Hungarian, O(rows^2 * cols)). Rows must be <= columns.
  function minAssign(a) {
    const n = a.length, m = a[0].length;
    const u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0;
      const min = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const cost = a[i0 - 1][j - 1] - u[i0] - v[j];
          if (cost < min[j]) { min[j] = cost; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta; }
        j0 = j1;
      } while (p[j0]);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    return p.slice(1).flatMap((i, j) => (i ? [[i - 1, j]] : []));
  }
  function checked(list, key) {
    if (!Array.isArray(list)) throw new TypeError('Expected a list');
    const ids = new Set();
    for (const x of list) {
      if (!x || typeof x.id !== 'string' || !x.id || ids.has(x.id)) throw new TypeError('Invalid or duplicate ID');
      ids.add(x.id); wholePower(x[key]);
      if (key === 'targetPower' && !x[key]) throw new RangeError('Target Power must be positive');
    }
  }
  const byId = (a, b) => (a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
  // Most distinct routes first, then most full payouts, then the largest total payout ratio. Deterministic ties.
  function autoSend(heroes, missions) {
    checked(heroes, 'power'); checked(missions, 'targetPower');
    if (!heroes.length || !missions.length) return [];
    const hs = heroes.slice().sort((a, b) => a.power - b.power || byId(a, b));
    const ms = missions.slice().sort(byId);
    const rowsAreHeroes = hs.length <= ms.length;
    const rows = rowsAreHeroes ? hs : ms, cols = rowsAreHeroes ? ms : hs;
    const fullBonus = rows.length * BPS + 1; // one more 100% match beats any partial gains
    const score = (h, m) => fractionBps(h.power, m.targetPower) + (h.power >= m.targetPower ? fullBonus : 0);
    const costs = rows.map(a => cols.map(b => (rowsAreHeroes ? -score(a, b) : -score(b, a))));
    return minAssign(costs).map(([i, j]) => {
      const h = rowsAreHeroes ? hs[i] : hs[j], m = rowsAreHeroes ? ms[j] : ms[i];
      return { heroId: h.id, missionId: m.id, heroPower: h.power, targetPower: m.targetPower, payoutBps: fractionBps(h.power, m.targetPower), full: h.power >= m.targetPower };
    }).sort((a, b) => byId({ id: a.missionId }, { id: b.missionId }));
  }

  // ---- Sites -----------------------------------------------------------------------------------------------------------
  // A site is usable only if every field is sane: known reward ids, whole amounts, a positive target, 1..max minutes.
  function missions(R) {
    R = R || RULES; const max = R.rules.maxDurationMinutes;
    return (R.missions || []).filter(m => m && typeof m.id === 'string' && m.id && typeof m.name === 'string'
      && Number.isSafeInteger(m.minutes) && m.minutes > 0 && m.minutes <= max && Number.isSafeInteger(m.targetPower) && m.targetPower > 0
      && m.rewards && Object.keys(m.rewards).length && Object.entries(m.rewards).every(([k, n]) => RES.includes(k) && int(n))
      && m.pin && Number.isFinite(m.pin.x) && Number.isFinite(m.pin.y))
      .filter((m, i, a) => a.findIndex(x => x.id === m.id) === i);
  }
  const missionOf = (id, R) => missions(R).find(m => m.id === id) || null;

  // ---- Time --------------------------------------------------------------------------------------------------------------
  const okTime = t => Number.isSafeInteger(t) && t > 0;
  const dayKey = t => new Date(t).toISOString().slice(0, 10);
  const msToRollover = t => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - t; };

  // ---- Save block --------------------------------------------------------------------------------------------------------
  function cleanReward(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    const out = {}; for (const [k, n] of Object.entries(r)) { if (!RES.includes(k) || !int(n)) return null; out[k] = n; }
    return Object.keys(out).length ? out : null;
  }
  function cleanRun(x, max) {
    if (!x || typeof x !== 'object') return null;
    const base = cleanReward(x.base), reward = cleanReward(x.reward);
    if (typeof x.id !== 'string' || !x.id || typeof x.site !== 'string' || !x.site || typeof x.hero !== 'string' || !x.hero) return null;
    if (!int(x.power) || !int(x.target) || !x.target || !Number.isSafeInteger(x.minutes) || x.minutes < 1 || x.minutes > max) return null;
    if (!base || !reward || Object.keys(reward).some(k => !(k in base) || reward[k] > base[k])) return null;
    if (!okTime(x.startedAt) || !okTime(x.completesAt) || x.completesAt !== x.startedAt + x.minutes * MIN) return null;
    if (typeof x.day !== 'string' || !DAY_RE.test(x.day)) return null;
    return { id: x.id, site: x.site, hero: x.hero, power: x.power, target: x.target, minutes: x.minutes, base, reward, startedAt: x.startedAt, completesAt: x.completesAt, day: x.day };
  }
  // The block as the rules read it. Malformed runs can't be paid safely, so they are left out (and not shown); a run that
  // repeats a site or a hero already open, or an id already paid, is left out too.
  function stateOf(save, R) {
    R = R || RULES; const max = R.rules.maxDurationMinutes;
    const b = save && save.expeditions && typeof save.expeditions === 'object' && save.expeditions.v === V ? save.expeditions : {};
    const claimed = Array.isArray(b.claimed) ? [...new Set(b.claimed.filter(x => typeof x === 'string' && x))].slice(-CLAIM_KEEP) : [];
    const paid = new Set(claimed), runs = [], ids = new Set(), sites = new Set();
    for (const r of (Array.isArray(b.runs) ? b.runs : []).map(x => cleanRun(x, max)).filter(Boolean)) {
      if (ids.has(r.id) || paid.has(r.id) || sites.has(r.site)) continue;
      ids.add(r.id); sites.add(r.site); runs.push(r);
    }
    const started = {};
    if (b.started && typeof b.started === 'object') for (const [k, d] of Object.entries(b.started)) if (typeof d === 'string' && DAY_RE.test(d)) started[k] = d;
    return { v: V, rev: int(b.rev) ? b.rev : 0, seq: int(b.seq) ? b.seq : 0, hwm: int(b.hwm) ? b.hwm : 0, runs, started, claimed };
  }
  const effNow = (st, now) => Math.max(now, st.hwm);

  // ---- Reading: what the map shows right now ------------------------------------------------------------------------------
  // heroes: [{ id, power }] with the current card Power for each hero the UI knows; only owned ones are used.
  function view(save, now, heroes, opts) {
    opts = opts || {}; const R = opts.rules || RULES, data = opts.data || DEFAULT_DATA;
    if (!okTime(now)) return { ok: false, reason: 'clock' };
    const st = stateOf(save, R), t = effNow(st, now), day = dayKey(t);
    const busy = new Map(st.runs.filter(r => r.completesAt > t).map(r => [r.hero, r]));
    const owned = (heroes || []).filter(h => h && typeof h.id === 'string' && int(h.power) && SF.owns(save, h.id, data))
      .filter((h, i, a) => a.findIndex(x => x.id === h.id) === i);
    const free = owned.filter(h => !busy.has(h.id));
    const sites = missions(R).map(m => {
      const run = st.runs.find(r => r.site === m.id) || null;
      const status = run ? (run.completesAt > t ? 'active' : 'ready') : st.started[m.id] && st.started[m.id] >= day ? 'done' : 'available';
      return Object.assign({}, m, { status, run, left: run && run.completesAt > t ? run.completesAt - t : 0 });
    });
    // Runs whose site left the manifest still show (and pay) from their own snapshot.
    const orphans = st.runs.filter(r => !sites.some(s => s.id === r.site));
    return { ok: true, now: t, day, rev: st.rev, toRollover: msToRollover(t), sites, orphans, owned, free, busy,
      ready: st.runs.filter(r => r.completesAt <= t), active: st.runs.filter(r => r.completesAt > t) };
  }
  // Exactly what a dispatch would freeze. reward = the earned amount per resource; full = the base.
  function quoteFor(m, h) {
    const reward = payout(h.power, m.targetPower, m.rewards), bps = fractionBps(h.power, m.targetPower);
    return { site: m.id, hero: h.id, power: h.power, target: m.targetPower, minutes: m.minutes, base: Object.assign({}, m.rewards), reward, bps, full: bps === BPS };
  }
  // Free heroes for one site, best first (Power, then id).
  function candidates(v, siteId) {
    const m = v.sites.find(s => s.id === siteId); if (!m || m.status !== 'available') return [];
    return v.free.slice().sort((a, b) => b.power - a.power || byId(a, b)).map(h => quoteFor(m, h));
  }
  // Auto Send preview over the chosen available sites (default: all of them).
  function plan(v, siteIds) {
    const pick = siteIds ? new Set(siteIds) : null;
    const ms = v.sites.filter(s => s.status === 'available' && (!pick || pick.has(s.id)));
    const res = autoSend(v.free.map(h => ({ id: h.id, power: h.power })), ms.map(m => ({ id: m.id, targetPower: m.targetPower })));
    return res.map(r => quoteFor(ms.find(m => m.id === r.missionId), v.free.find(h => h.id === r.heroId)));
  }

  // ---- Writing: dispatch (one or a batch) ---------------------------------------------------------------------------------
  // batch = { rev, day, items: [quote] } exactly as previewed. Every item is re-checked against the save given (the UI
  // passes the latest stored save) and the heroes' current Power. Any mismatch refuses the whole batch: no partial send.
  const sameReward = (a, b) => { const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]); };
  function dispatch(save, batch, now, heroes, opts) {
    opts = opts || {}; const R = opts.rules || RULES;
    const v = view(save, now, heroes, opts); if (!v.ok) return { ok: false, reason: v.reason, save };
    if (!batch || !Array.isArray(batch.items) || !batch.items.length) return { ok: false, reason: 'empty', save };
    if (batch.rev !== v.rev) return { ok: false, reason: 'stale', save };
    if (batch.day !== v.day) return { ok: false, reason: 'new-day', save };
    const sites = new Set(), heroIds = new Set();
    for (const q of batch.items) {
      if (!q || sites.has(q.site) || heroIds.has(q.hero)) return { ok: false, reason: 'conflict', save };
      sites.add(q.site); heroIds.add(q.hero);
      const m = v.sites.find(s => s.id === q.site);
      if (!m) return { ok: false, reason: 'no-site', save };
      if (m.status !== 'available') return { ok: false, reason: 'site-busy', site: q.site, save };
      const h = v.free.find(x => x.id === q.hero);
      if (!h) return { ok: false, reason: v.owned.some(x => x.id === q.hero) ? 'hero-busy' : 'not-owned', hero: q.hero, save };
      const fresh = quoteFor(m, h);
      if (fresh.power !== q.power || fresh.target !== q.target || fresh.minutes !== q.minutes || !sameReward(fresh.reward, q.reward || {}) || !sameReward(fresh.base, q.base || {}))
        return { ok: false, reason: 'changed', site: q.site, hero: q.hero, save };
    }
    const st = stateOf(save, R), t = v.now, next = JSON.parse(JSON.stringify(save)), runs = [];
    const taken = new Set(st.claimed.concat(st.runs.map(r => r.id))); // a repaired counter must never reissue a used id
    for (const q of batch.items) {
      do st.seq += 1; while (taken.has(`ex${st.seq}`));
      const run = { id: `ex${st.seq}`, site: q.site, hero: q.hero, power: q.power, target: q.target, minutes: q.minutes,
        base: Object.assign({}, q.base), reward: Object.assign({}, q.reward), startedAt: t, completesAt: t + q.minutes * MIN, day: v.day };
      st.runs.push(run); st.started[q.site] = v.day; runs.push(run);
    }
    st.rev += 1; st.hwm = t;
    next.expeditions = st;
    return { ok: true, save: next, runs };
  }

  // ---- Writing: claim one, several or all ready runs -----------------------------------------------------------------------
  // ids: a list of run ids, or null for every ready run. Each run pays once: it leaves runs and joins claimed together
  // with the wallet credit, in the one save the caller stores.
  function claim(save, ids, now, opts) {
    opts = opts || {}; const R = opts.rules || RULES;
    if (!okTime(now)) return { ok: false, reason: 'clock', save };
    const st = stateOf(save, R), t = effNow(st, now), want = ids ? new Set(ids) : null;
    const pay = st.runs.filter(r => r.completesAt <= t && (!want || want.has(r.id)));
    if (!pay.length) return { ok: false, reason: want && st.runs.some(r => want.has(r.id)) ? 'not-ready' : 'nothing', save };
    const next = JSON.parse(JSON.stringify(save)), total = { gold: 0, heroMarks: 0, palMarks: 0 };
    for (const r of pay) for (const [k, n] of Object.entries(r.reward)) total[k] += n;
    const gold = (Number.isFinite(next.gold) && next.gold > 0 ? Math.floor(next.gold) : 0) + total.gold;
    const marks = P.marksOf(next);
    if (!Number.isSafeInteger(gold) || !Number.isSafeInteger(marks.hero + total.heroMarks) || !Number.isSafeInteger(marks.pal + total.palMarks)) return { ok: false, reason: 'overflow', save };
    next.gold = gold;
    if (total.heroMarks) P.grantMarks(next, MARK_KIND.heroMarks, total.heroMarks);
    if (total.palMarks) P.grantMarks(next, MARK_KIND.palMarks, total.palMarks);
    const paid = new Set(pay.map(r => r.id));
    st.runs = st.runs.filter(r => !paid.has(r.id));
    st.claimed = st.claimed.concat(pay.map(r => r.id)).slice(-CLAIM_KEEP);
    st.rev += 1; st.hwm = t;
    next.expeditions = st;
    return { ok: true, save: next, runs: pay, total };
  }

  const api = { V, RULES, RES, RES_NAME, CLAIM_KEEP, BPS, autoSend, payout, fractionBps, missions, missionOf, dayKey, msToRollover, stateOf, view, quoteFor, candidates, plan, dispatch, claim };
  if (NODE) module.exports = api; else root.HU_EXPEDITIONS = api;
})(typeof window !== 'undefined' ? window : globalThis);
