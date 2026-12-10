// Story Mode rules: mission ids and order, encounters, stars, Campaign Energy and sweeps.
// Pure functions on the save (like progression.js): they return a new save and never touch storage,
// the DOM or the real clock. Callers pass `now` (ms) so tests can drive time.
//
// Save shape (save.story, added without touching anything else in the save):
//   { v: 1, energy: { amount, at }, best: { 'ch01-m01': 3, ... }, lineup: { 'ch01-m01': [heroIds] }, pending: null | { token, id, cost, at }, seq }
//   best      highest stars ever earned per mission (0-3). A mission is cleared when best >= 1.
//   lineup    the heroes of the latest 3-star clear: sweeps pay their XP and gear to this squad.
//   pending   the fight that has been paid for but not settled. Settling clears it, so a result can only pay once.
//   seq       bumps on every change; callers pass the seq they rendered with, so a double click is refused.
(function (root) {
  const P = (typeof module !== 'undefined' && module.exports) ? require('./progression.js') : root.HU_PROGRESS;
  const round = Math.round;

  const cfgOf = data => data.campaign;
  // Mission ids match the art pack (campaign-art.json): 'ch01-m01' ... 'ch20-m45'. They are also the save keys.
  const pad = n => (n < 10 ? '0' : '') + n;
  const id = (c, m) => 'ch' + pad(c) + '-m' + pad(m);
  function parse(mid, data) {
    const C = cfgOf(data), m = /^ch(\d\d)-m(\d\d)$/.exec(String(mid));
    if (!m) return null;
    const ch = +m[1], mi = +m[2];
    if (ch < 1 || ch > C.chapters || mi < 1 || mi > C.missions) return null;
    return { ch, m: mi, kind: C.bossAt[mi] || 'normal' };
  }
  const kindOf = (mid, data) => { const p = parse(mid, data); return p && p.kind; };
  function nextId(mid, data) {
    const C = cfgOf(data), p = parse(mid, data); if (!p) return null;
    if (p.m < C.missions) return id(p.ch, p.m + 1);
    return p.ch < C.chapters ? id(p.ch + 1, 1) : null;
  }
  function prevId(mid, data) {
    const C = cfgOf(data), p = parse(mid, data); if (!p) return null;
    if (p.m > 1) return id(p.ch, p.m - 1);
    return p.ch > 1 ? id(p.ch - 1, C.missions) : null;
  }
  function allIds(data) {
    const C = cfgOf(data), out = [];
    for (let c = 1; c <= C.chapters; c++) for (let m = 1; m <= C.missions; m++) out.push(id(c, m));
    return out;
  }
  // Energy to try a mission: scales by chapter; bosses (15, 30, 45) cost bossMult x a regular fight in that chapter.
  function costOf(mid, data) {
    const p = parse(mid, data); if (!p) return null;
    const K = cfgOf(data).energy.cost, normal = K.base + K.perChapter * (p.ch - 1);
    return Math.round(p.kind === 'normal' ? normal : normal * K.bossMult);
  }

  // ---- Save migration / repair --------------------------------------------------------------
  const fin = x => typeof x === 'number' && isFinite(x);
  function freshStory(now, data) { return { v: 1, energy: { amount: cfgOf(data).energy.start, at: now }, best: {}, lineup: {}, pending: null, seq: 0 }; }
  // Returns a save whose .story is valid. Old saves (no story) get a fresh one; broken fields are repaired.
  function normalize(save, now, data) {
    const E = cfgOf(data).energy;
    const next = Object.assign({}, save);
    next.gold = fin(next.gold) && next.gold > 0 ? Math.floor(next.gold) : 0;
    const s = save && save.story && typeof save.story === 'object' ? save.story : null;
    if (!s) { next.story = freshStory(now, data); return next; }
    const st = { v: 1, best: {}, lineup: {}, pending: null, seq: fin(s.seq) && s.seq >= 0 ? Math.floor(s.seq) : 0 };
    const e = s.energy || {};
    st.energy = { amount: fin(e.amount) ? Math.max(0, Math.min(E.cap, Math.floor(e.amount))) : E.start, at: fin(e.at) ? e.at : now };
    for (const [k, v] of Object.entries(s.best || {})) if (parse(k, data) && fin(v) && v >= 1) st.best[k] = Math.min(3, Math.floor(v));
    for (const [k, v] of Object.entries(s.lineup || {})) if (parse(k, data) && Array.isArray(v) && v.every(x => typeof x === 'string')) st.lineup[k] = v.slice();
    const pd = s.pending;
    if (pd && parse(pd.id, data) && fin(pd.token) && fin(pd.cost)) st.pending = { token: pd.token, id: pd.id, cost: pd.cost, at: fin(pd.at) ? pd.at : now };
    next.story = st;
    return next;
  }

  // ---- Campaign Energy ------------------------------------------------------------------------
  // 1 point every regenMs, counted from energy.at, up to cap. At the cap nothing banks (at = now), so the
  // first spend from full starts a fresh timer. Below the cap the leftover partial progress is kept.
  // The timer never moves backwards: if the clock is set back (now < at), regeneration pauses until real time
  // catches up again, so flipping the clock back and forth can never pay the same minutes twice.
  function reconcile(energy, now, data) {
    const E = cfgOf(data).energy;
    let amount = energy.amount, at = energy.at;
    if (amount >= E.cap) return { amount: Math.min(amount, E.cap), at: Math.max(at, now) };
    if (now < at) return { amount, at };
    const gained = Math.floor((now - at) / E.regenMs);
    if (gained > 0) {
      amount = Math.min(E.cap, amount + gained);
      at = amount >= E.cap ? now : at + gained * E.regenMs;
    }
    return { amount, at };
  }
  function energyView(save, now, data) {
    const E = cfgOf(data).energy, n = normalize(save, now, data), e = reconcile(n.story.energy, now, data);
    const full = e.amount >= E.cap;
    return { amount: e.amount, cap: E.cap, full, nextInMs: full ? 0 : Math.max(0, e.at + E.regenMs - now) };
  }

  // ---- Progress queries -------------------------------------------------------------------------
  const bestOf = (save, mid) => (save.story && save.story.best[mid]) || 0;
  function isUnlocked(save, mid, data) {
    if (!parse(mid, data)) return false;
    const pv = prevId(mid, data);
    return !pv || bestOf(save, pv) >= 1;
  }
  // The furthest unlocked mission: where "Continue" goes.
  function frontier(save, data) {
    let cur = id(1, 1);
    for (;;) { const n = nextId(cur, data); if (!n || !isUnlocked(save, n, data)) return cur; cur = n; }
  }
  const canSweep = (save, mid) => bestOf(save, mid) === 3 && !!(save.story && save.story.lineup[mid] && save.story.lineup[mid].length);
  function starsFor(win, deaths, data) {
    if (!win) return 0;
    const t = cfgOf(data).starsByDeaths;
    return t[Math.min(t.length - 1, Math.max(0, deaths | 0))];
  }

  // ---- Encounters: a template + chapter/mission scaling, in the same stat block the engine uses -------------
  function encounter(mid, data) {
    const C = cfgOf(data), p = parse(mid, data); if (!p) return null;
    const T = C.templates[p.kind], base = data.boss, cv = C.curve;
    const sc = k => 1 + cv[k].perChapter * (p.ch - 1) + cv[k].perMission * (p.m - 1);
    const hpS = T.hp * sc('hp'), dmgS = T.dmg * sc('dmg'), def = round(cv.def.perChapter * (p.ch - 1) + cv.def.perMission * (p.m - 1));
    const B = JSON.parse(JSON.stringify(Object.assign({}, base, { tiers: undefined })));
    B.name = T.label; B.label = T.label; B.kind = p.kind; B.storyId = mid; B.chapter = p.ch; B.mission = p.m;
    B.hp = round(base.hp * hpS); B.patk = round(base.patk * dmgS); B.matk = round(base.matk * dmgS);
    B.armor = base.armor + def; B.mdef = base.mdef + def; B.aspd = T.aspd || base.aspd;
    const w = Object.assign({}, T.ward); delete w.amountMult;
    Object.assign(B.ward, w);
    B.ward.amount = round(base.ward.amount * hpS * (T.ward.amountMult || 1));
    B.ward.blastDmg = round(base.ward.blastDmg * dmgS); B.ward.burnDps = round(base.ward.burnDps * dmgS);
    const mk = Object.assign({}, T.mark); delete mk.slamMult;
    Object.assign(B.mark, mk);
    B.mark.slamDmg = round(base.mark.slamDmg * dmgS * (T.mark.slamMult || 1));
    if (T.bolt) Object.assign(B.bolt, T.bolt); else B.bolt.first = 1e9;
    Object.assign(B.enrage, T.enrage);
    B.tier = 0; B.tierName = ''; B.xpMult = 1; B.twist = T.twist || '';
    return B;
  }

  // ---- Gold: earned in missions only, scaled by chapter and mission ------------------------------
  function goldFor(mid, which, data) { // which: 'repeat' | 'first' | 'loss'
    const R = cfgOf(data).rewards, p = parse(mid, data); if (!p) return 0;
    const base = which === 'loss' ? (R.loss.gold || 0) : (R[which][p.kind].gold || 0), g = R.goldCurve || { perChapter: 0, perMission: 0 };
    return round(base * (1 + g.perChapter * (p.ch - 1)) * (1 + g.perMission * (p.m - 1)));
  }
  const addGold = (save, n) => { save.gold = (fin(save.gold) && save.gold > 0 ? Math.floor(save.gold) : 0) + n; };

  // ---- Fights: pay once at a valid start, settle once ---------------------------------------------
  const stale = (save, expectSeq) => expectSeq != null && expectSeq !== save.story.seq;
  function clone(save) { return JSON.parse(JSON.stringify(save)); }
  function startFight(save, mid, now, data, expectSeq) {
    const n = normalize(save, now, data);
    if (!parse(mid, data)) return { ok: false, reason: 'bad-id', save };
    if (stale(n, expectSeq)) return { ok: false, reason: 'stale', save };
    if (!isUnlocked(n, mid, data)) return { ok: false, reason: 'locked', save };
    const cost = costOf(mid, data), e = reconcile(n.story.energy, now, data);
    if (e.amount < cost) return { ok: false, reason: 'energy', save, need: cost, have: e.amount };
    const next = clone(n), st = next.story;
    // an earlier fight that was never settled (closed tab, refresh) counts as abandoned: its charge stays
    st.energy = { amount: e.amount - cost, at: e.at }; // from full, reconcile has already restarted the timer
    st.seq++;
    st.pending = { token: st.seq, id: mid, cost, at: now };
    return { ok: true, save: next, token: st.seq, cost };
  }
  // Drop count for one run: whole part always, fractional part as a chance.
  const rollCount = (x, rng) => Math.floor(x) + (rng() < x - Math.floor(x) ? 1 : 0);
  // result: { win, deaths (hero deaths over the whole fight), heroIds }. rng: () => [0,1)
  function settleFight(save, token, result, rng, data) {
    const C = cfgOf(data);
    const st0 = save.story;
    if (!st0 || !st0.pending || st0.pending.token !== token) return { ok: false, reason: 'settled', save };
    const next = clone(save), st = next.story, mid = st.pending.id, kind = kindOf(mid, data);
    st.pending = null; st.seq++;
    const prevBest = st.best[mid] || 0, stars = starsFor(result.win, result.deaths, data);
    const firstClear = !!result.win && prevBest < 1;
    const nid = nextId(mid, data), unlocked = firstClear && nid ? nid : null;
    if (stars > prevBest) st.best[mid] = stars;
    if (stars === 3) st.lineup[mid] = result.heroIds.slice();
    let xp = 0, dropN = 0, gold = 0;
    if (result.win) {
      const R = C.rewards.repeat[kind], F = C.rewards.first[kind];
      xp = R.xp + (firstClear ? F.xp : 0);
      dropN = rollCount(R.drops, rng) + (firstClear ? rollCount(F.drops, rng) : 0);
      gold = goldFor(mid, 'repeat', data) + (firstClear ? goldFor(mid, 'first', data) : 0);
    } else { xp = C.rewards.loss.xp; gold = goldFor(mid, 'loss', data); }
    addGold(next, gold);
    const gains = P.grantXp(next, result.heroIds, xp, data);
    const drops = dropN ? P.rollDrops(next, result.heroIds, dropN, rng, data) : [];
    next.inv = next.inv || {};
    for (const it of drops) next.inv[it] = (next.inv[it] || 0) + 1;
    if (result.win) P.noteWin(next, { palId: result.palId }, data); // quest credit: played wins only (never sweeps)
    return { ok: true, save: next, id: mid, stars, prevBest, best: Math.max(prevBest, stars), firstClear, unlocked, gains, drops, xp, gold };
  }
  // Leaving a paid fight without a result: no refund, no rewards, no stars.
  function abandon(save, token) {
    if (!save.story || !save.story.pending || save.story.pending.token !== token) return { ok: false, reason: 'settled', save };
    const next = clone(save); next.story.pending = null; next.story.seq++;
    return { ok: true, save: next };
  }

  // ---- Sweep (Auto Finish): instant repeats of a 3-star mission. Repeat rewards only. ----------------------
  // count: 1, 5, ... or 'max' (as many as Energy allows). Returns the exact plan; nothing is spent.
  function sweepPlan(save, mid, count, now, data) {
    const n = normalize(save, now, data);
    if (!parse(mid, data)) return { ok: false, reason: 'bad-id' };
    if (!canSweep(n, mid)) return { ok: false, reason: 'not-3-star' };
    const cost = costOf(mid, data), e = reconcile(n.story.energy, now, data);
    const runs = count === 'max' ? Math.floor(e.amount / cost) : (Number.isInteger(count) && count > 0 ? count : 0);
    const R = cfgOf(data).rewards.repeat[kindOf(mid, data)];
    const goldEach = goldFor(mid, 'repeat', data);
    const plan = { mid, runs, costEach: cost, cost: runs * cost, have: e.amount, heroIds: n.story.lineup[mid].slice(), xpEach: R.xp, xp: R.xp * runs, dropsEach: R.drops, goldEach, gold: goldEach * runs };
    if (runs < 1) return Object.assign(plan, { ok: false, reason: count === 'max' ? 'energy' : 'bad-count' });
    if (plan.cost > e.amount) return Object.assign(plan, { ok: false, reason: 'energy' });
    return Object.assign(plan, { ok: true });
  }
  // Spends and pays in one new save. expectSeq guards against a second click on the same screen state.
  function sweep(save, mid, count, now, rng, data, expectSeq) {
    const n = normalize(save, now, data);
    if (stale(n, expectSeq)) return { ok: false, reason: 'stale', save };
    const plan = sweepPlan(n, mid, count, now, data);
    if (!plan.ok) return { ok: false, reason: plan.reason, save, plan };
    const e = reconcile(n.story.energy, now, data);
    const next = clone(n), st = next.story;
    st.energy = { amount: e.amount - plan.cost, at: e.at };
    st.seq++;
    const gains = P.grantXp(next, plan.heroIds, plan.xp, data);
    addGold(next, plan.gold);
    let dropN = 0; for (let i = 0; i < plan.runs; i++) dropN += rollCount(plan.dropsEach, rng);
    const drops = dropN ? P.rollDrops(next, plan.heroIds, dropN, rng, data) : [];
    next.inv = next.inv || {};
    for (const it of drops) next.inv[it] = (next.inv[it] || 0) + 1;
    return { ok: true, save: next, runs: plan.runs, cost: plan.cost, gains, drops, xp: plan.xp, gold: plan.gold };
  }

  const api = { id, parse, kindOf, nextId, prevId, allIds, costOf, normalize, reconcile, energyView, bestOf, isUnlocked, frontier,
    canSweep, starsFor, goldFor, encounter, startFight, settleFight, abandon, sweepPlan, sweep };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HU_CAMPAIGN = api;
})(typeof window !== 'undefined' ? window : globalThis);
