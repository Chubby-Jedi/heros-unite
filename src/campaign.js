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
  const SF = (typeof module !== 'undefined' && module.exports) ? require('./soulforge.js') : root.HU_SOULFORGE;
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
  // Energy to try a mission (manual run or one Auto Finish run): see data.campaign.energy.cost.
  function costOf(mid, data) {
    const p = parse(mid, data); if (!p) return null;
    const K = cfgOf(data).energy.cost, normal = K.base + Math.floor((p.ch - 1) / K.everyChapters);
    return p.kind === 'normal' ? normal : normal * K.bossMult;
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
    if (s.last && typeof s.last === 'object' && parse(s.last.id, data)) st.last = Object.assign({}, s.last);
    const rf = s.refill; // Full Refill use: { day: 'YYYY-MM-DD' (UTC), n }
    if (rf && /^\d{4}-\d{2}-\d{2}$/.test(rf.day) && fin(rf.n) && rf.n >= 1) st.refill = { day: rf.day, n: Math.floor(rf.n) };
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

  // ---- Full Refill ------------------------------------------------------------------------------
  // Fills Campaign Energy to the cap for a fixed Gold price, perDay times per UTC day. Nothing for a full bar.
  // A clock set back to an earlier day than the last use counts as already used (no replays by changing the clock).
  const utcDay = now => new Date(now).toISOString().slice(0, 10);
  function refillView(save, now, data) {
    const E = cfgOf(data).energy, R = E.fullRefill, n = normalize(save, now, data), e = reconcile(n.story.energy, now, data);
    const day = utcDay(now), rf = n.story.refill, used = rf ? (rf.day === day ? rf.n : rf.day > day ? R.perDay : 0) : 0;
    const gain = Math.max(0, E.cap - e.amount), gold = n.gold;
    const why = used >= R.perDay ? 'used' : gain <= 0 ? 'full' : gold < R.price ? 'gold' : null;
    const tomorrow = Date.UTC(...day.split('-').map((v, i) => i === 1 ? +v - 1 : +v)) + 86400000;
    return { ok: !why, why, amount: e.amount, cap: E.cap, gain, price: R.price, currency: R.currency, gold, left: Math.max(0, R.perDay - used), perDay: R.perDay, resetInMs: Math.max(0, tomorrow - now) };
  }
  function fullRefill(save, now, data) {
    const v = refillView(save, now, data);
    if (!v.ok) return { ok: false, reason: v.why, save, view: v };
    const n = normalize(save, now, data), st = n.story, day = utcDay(now);
    n.gold -= v.price;
    st.energy = { amount: v.cap, at: now }; // at the cap nothing banks; the first spend restarts the timer
    st.refill = { day, n: (st.refill && st.refill.day === day ? st.refill.n : 0) + 1 };
    return { ok: true, save: n, gained: v.gain, price: v.price };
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
  // Player profile numbers: missions with 1+ stars, the best stars summed once per mission, and the chapter
  // of the next playable mission (the frontier; the last chapter once everything is cleared).
  function profileProgress(save, data, now) {
    const n = normalize(save, now || 0, data), best = Object.values(n.story.best);
    return { cleared: best.length, stars: best.reduce((a, b) => a + b, 0), chapter: parse(frontier(n, data), data).ch };
  }
  const canSweep = (save, mid) => bestOf(save, mid) === 3 && !!(save.story && save.story.lineup[mid] && save.story.lineup[mid].length);
  // fallen = how many DISTINCT deployed heroes fell during the run (a hero who falls twice counts once).
  function starsFor(win, fallen, data) {
    if (!win) return 0;
    const t = cfgOf(data).starsByDeaths;
    return t[Math.min(t.length - 1, Math.max(0, fallen | 0))];
  }
  // Distinct fallen heroes from a settled result: only ids that were deployed count (never Pals or anything else).
  function fallenCount(result) {
    if (Array.isArray(result.fallen)) return new Set(result.fallen.filter(id => (result.heroIds || []).includes(id))).size;
    return result.deaths | 0; // older callers
  }

  // ---- Encounters --------------------------------------------------------------------------------------------
  // bossBlock: a template + chapter/mission scaling on the Krylex stat block (the Phase 1 single-enemy fight).
  // Phase 2 uses it for the named boss in wave 3 of missions 15 / 30 / 45.
  function bossBlock(mid, data) {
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
    // the slam grows at half the damage curve's rate, so late chapters punish a missed taunt/shield without a sure one-shot
    B.mark.slamDmg = round(base.mark.slamDmg * (1 + (dmgS / T.dmg - 1) * 0.5) * T.dmg * (T.mark.slamMult || 1));
    if (T.bolt) Object.assign(B.bolt, T.bolt); else B.bolt.first = 1e9;
    Object.assign(B.enrage, T.enrage);
    B.tier = 0; B.tierName = ''; B.xpMult = 1; B.twist = T.twist || '';
    return B;
  }
  const hashOf = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  // FNV's low bits barely change between similar strings ("…/w1", "…/w2"): scramble before taking a small modulo
  const mix = h => { h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return h >>> 0; };
  // Displayed enemy level: chapter, +1 per later third of the chapter, +1 for the named boss. Shown, not a stat input.
  const levelOf = (p, boss) => p.ch + Math.floor((p.m - 1) / 15) + (boss ? 1 : 0);
  // Regional families: chapter -> family (data.campaign.waves.chapterFamily); templates use role tokens (see data.js).
  const BASE = { b1: 'mossguard', b2: 'thorn-hound', b3: 'shardbow' };
  const familyOf = (p, W) => (W.families && W.chapterFamily ? W.families[W.chapterFamily[p.ch - 1]] || null : null);
  const isSupport = (id, W) => { const R = W.roster[id]; return !!(R && (R.heal || (R.guard && R.guard.ally))); };
  const isBolt = (id, W) => !!(W.roster[id] && W.roster[id].bolt);
  const opening = (p) => p.ch === 1 && p.m <= 5 && p.kind === 'normal';
  // The mission's three waves of enemy ids, before sizing. Fixed by the mission id (and leg): replays, the 3-star run,
  // Auto Finish and the panel preview all see the same lineup.
  function waveSetOf(p, mid, W) {
    if (opening(p)) return W.sets.opening[hashOf(mid) % W.sets.opening.length];
    const F = familyOf(p, W);
    if (!F || !W.templates) {
      const pool = p.kind === 'normal' ? W.sets.normal : W.sets[p.kind];
      return pool[hashOf(mid) % pool.length];
    }
    const list = W.templates[p.kind], leg = Math.floor((p.m - 1) / 15);
    const set = list[(hashOf(mid) + leg) % list.length].map(w => w.map(t => (t === 'BOSS' ? t : BASE[t] || F[t])));
    const E = W.escort;
    if (p.kind === 'normal' && E && p.ch >= E.fromChapter && mix(hashOf(`${mid}/escort`)) % E.every === 0) set[1] = set[1].concat(W.families[F.escort].D);
    return set;
  }
  // Size each wave: a count from the chapter's [min, max] band (fixed per mission), trimming from the end (never the
  // boss) or adding from the family's own members. A wave keeps its template's stat budget, so a bigger wave has weaker
  // members. Caps: one healer/shield-caster per wave; in early chapters one bolt-caster per wave. Returns [{ ids, share }].
  function sizedWaves(p, mid, W) {
    const set = waveSetOf(p, mid, W);
    if (!W.sizes || opening(p)) return set.map(ids => ({ ids: ids.slice(), share: 1 }));
    const F = familyOf(p, W), band = W.sizes.filter(b => p.ch >= b.from).pop().w;
    const fill = F ? [F.T, F.D, F.E, F.S, 'thorn-hound', 'mossguard'] : W.fill;
    const tank = F ? F.T : 'mossguard';
    const ok = (ids, e) => !(isSupport(e, W) && ids.some(x => isSupport(x, W))) && !(p.ch <= (W.earlyCalm || 0) && isBolt(e, W) && ids.some(x => isBolt(x, W)));
    return set.map((tpl, wi) => {
      const h = mix(hashOf(`${mid}/w${wi + 1}`)), [lo, hi] = band[wi], n = Math.max(lo, Math.min(hi, lo + h % (hi - lo + 1)));
      const ids = [];
      for (const e of tpl) ids.push(e === 'BOSS' || ok(ids, e) ? e : tank);
      for (let k = 0; ids.length < n; k++) { const e = fill[mix(hashOf(`${mid}/w${wi + 1}/${k}`)) % fill.length]; ids.push(ok(ids, e) ? e : tank); }
      while (ids.length > n && ids.some(x => x !== 'BOSS')) ids.splice(ids.lastIndexOf(ids.filter(x => x !== 'BOSS').pop()), 1);
      const budget = tpl.filter(x => x !== 'BOSS').length, regs = ids.filter(x => x !== 'BOSS').length;
      return { ids, share: regs ? budget / regs : 1 };
    });
  }
  // The named boss of a 15/30/45 mission: mini-bosses are shared, every chapter has its own Rift Lord
  const bossOf = (p, W) => (p.kind === 'lord' && W.lords ? Object.assign({ bossHp: W.bosses.lord.bossHp }, W.lords[p.ch - 1]) : W.bosses[p.kind]);
  // The whole mission as the engine fights it: { id, kind, waves: [{ enemies: [foe cfg] } x3], waveSecs, transitionSecs }.
  // The mission panel's "Final Wave" preview reads waves[2] of this same object, so what you see is what you fight.
  function encounter(mid, data) {
    const C = cfgOf(data), p = parse(mid, data); if (!p) return null;
    const W = C.waves, cv = C.curve;
    const sc = k => 1 + cv[k].perChapter * (p.ch - 1) + cv[k].perMission * (p.m - 1);
    const defAdd = round(cv.def.perChapter * (p.ch - 1) + cv.def.perMission * (p.m - 1));
    const waves = sizedWaves(p, mid, W).map(({ ids, share }, wi) => ({
      enemies: ids.map((eid, i) => {
        const key = `w${wi + 1}-${i + 1}`;
        if (eid === 'BOSS') {
          const BS = bossOf(p, W), B = bossBlock(mid, data);
          B.hp = round(B.hp * BS.bossHp); B.ward.amount = round(B.ward.amount * BS.bossHp);
          if (!B.ward.times.length) B.ward = null;
          if (!B.mark.times.length) B.mark = null;
          if (B.bolt.first >= 1e9) B.bolt = null;
          return Object.assign(B, { eid: key, name: BS.name, art: BS.art || BS.id, bossId: BS.id, level: levelOf(p, true), boss: true, dmg: 'phys', targets: 'front' });
        }
        const R = W.roster[eid], k = W.waveStep[wi] * share;
        return {
          eid: key, name: R.name, art: eid, level: levelOf(p, false), boss: false,
          hp: round(W.unit.hp * R.hp * sc('hp') * k), patk: round(W.unit.atk * R.atk * sc('dmg') * k), matk: round(W.unit.atk * R.atk * sc('dmg') * k),
          armor: round(W.unit.def * (R.def || 1)) + defAdd, mdef: round(W.unit.def * (R.def || 1)) + defAdd,
          aspd: R.aspd, dmg: R.dmg, targets: R.targets,
          bolt: R.bolt ? Object.assign({}, R.bolt) : null, heal: R.heal ? Object.assign({}, R.heal) : null,
          guard: R.guard ? Object.assign({}, R.guard) : null,
          // a telegraphed heavy hit on a back-row hero: hit x this enemy's own (scaled) attack, exact damage
          mark: R.mark ? { times: R.mark.times.slice(), windup: R.mark.windup, slamDmg: round(W.unit.atk * R.atk * sc('dmg') * k * R.mark.hit) } : null,
          ability: R.ability || null,
          enrage: Object.assign({}, W.enrage), ward: null,
        };
      }),
    }));
    return { id: mid, kind: p.kind, chapter: p.ch, mission: p.m, waves, waveSecs: W.waveSecs, transitionSecs: W.transitionSecs };
  }
  // What the mission panel shows for the final wave: built from encounter(), never from separate data.
  function finalWave(mid, data) {
    const e = encounter(mid, data); if (!e) return null;
    return e.waves[e.waves.length - 1].enemies.map(f => ({ eid: f.eid, art: f.art, name: f.name, level: f.level, boss: !!f.boss, ability: f.ability || null }));
  }

  // ---- Gold: earned in missions only, scaled by chapter and mission ------------------------------
  // One resolver for the panel, settlement and Auto Finish. which: 'repeat' (every win / sweep run), 'first' (the
  // extra paid once on a first clear), 'loss' (always 0).
  function goldFor(mid, which, data) {
    const G = cfgOf(data).gold, p = parse(mid, data); if (!p || which === 'loss') return 0;
    const repeat = (G.base + G.perChapter * (p.ch - 1) + G.perStep * Math.floor((p.m - 1) / G.everyMissions)) * (p.kind === 'normal' ? 1 : G.bossMult);
    return which === 'first' ? round(repeat * G.firstClearMult) : repeat;
  }
  // ---- Loot: which items a Story win can drop ---------------------------------------------------------
  // One immutable table per mission: { id, star, cls, total, picks: [{ cls, slot, item, weight, chance }] }. Every gear
  // piece a win (or Auto Finish run) rolls is one weighted pick from it; the panel shows the same picks and chances.
  // Items are class gear ('<class>:<slot>:<tier>'). Each regular table is one class and one slot group; any 14 missions
  // in a row of a chapter cover all 7 classes x 6 slots at that chapter's tier, so every class/slot is farmable from
  // chapter 1 mission 14 onward, whoever is in your lineup. Story is the main source of new gear (Story and limited Merchant stock: the Quartermaster only stocks pieces these tables already drop on cleared missions).
  function lootOf(mid, data) {
    const L = cfgOf(data).loot, p = parse(mid, data); if (!p || !L) return null;
    const o = (L.overrides || {})[mid] || null;
    const tier = (o && o.tier) || L.bands.find(b => p.ch <= b.lastChapter).tier;
    const classes = P.classIds(), groups = L.groups, nT = classes.length * groups.length;
    let picks;
    if (o && o.picks) picks = o.picks.map(([cls, slot, weight]) => ({ cls, slot, weight }));
    else {
      const i = p.m - 1, t = (i + L.chapterShift * (p.ch - 1)) % nT, cls = classes[Math.floor(t / groups.length)];
      const g = groups[t % groups.length], r = (Math.floor(i / nT) + p.ch - 1) % g.length; // who gets the big weight rotates
      picks = L.weights.map((weight, k) => ({ cls, slot: L.slots[g[(k + r) % g.length]], weight }));
    }
    picks = picks.filter(x => P.parseItem(P.itemId(x.cls, x.slot, tier), data)); // a bad override entry drops nothing
    const total = picks.reduce((a, x) => a + x.weight, 0);
    const one = new Set(picks.map(x => x.cls)).size === 1 ? picks[0].cls : null;
    return Object.freeze({ id: mid, tier, cls: one, total, picks: Object.freeze(picks.map(x => Object.freeze({ cls: x.cls, slot: x.slot, item: P.itemId(x.cls, x.slot, tier), weight: x.weight, chance: x.weight / total }))) });
  }
  function rollLoot(table, n, rng) {
    const out = [];
    for (let i = 0; i < n; i++) {
      let r = rng() * table.total, pick = table.picks[table.picks.length - 1];
      for (const x of table.picks) { if (r < x.weight) { pick = x; break; } r -= x.weight; }
      out.push(pick.item);
    }
    return out;
  }
  // Everything the mission panel lists as rewards for the NEXT win, from the same numbers settlement uses.
  // gear: guaranteed whole pieces; possible: chance (0-1) of one more piece ("Possible loot").
  function rewardsOf(save, mid, data) {
    const C = cfgOf(data), p = parse(mid, data); if (!p) return null;
    const first = bestOf(save, mid) < 1, R = C.rewards.repeat[p.kind], F = C.rewards.first[p.kind];
    const frac = x => +(x - Math.floor(x)).toFixed(4);
    return { first, gold: goldFor(mid, 'repeat', data) + (first ? goldFor(mid, 'first', data) : 0), goldRepeat: goldFor(mid, 'repeat', data),
      xp: R.xp + (first ? F.xp : 0), gear: Math.floor(R.drops) + (first ? Math.floor(F.drops) : 0),
      possible: [frac(R.drops), first ? frac(F.drops) : 0].filter(x => x > 0), cost: costOf(mid, data),
      sweep: { gold: goldFor(mid, 'repeat', data), xp: R.xp, gear: Math.floor(R.drops), possible: frac(R.drops) },
      // the same numbers split for the panel: what every win pays, and the one-time first-clear extra (null once cleared)
      repeat: { gold: goldFor(mid, 'repeat', data), xp: R.xp, gear: Math.floor(R.drops), possible: frac(R.drops) },
      firstBonus: first ? { gold: goldFor(mid, 'first', data), xp: F.xp, gear: Math.floor(F.drops), possible: frac(F.drops) } : null,
      loot: lootOf(mid, data) };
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
  // result: { win, fallen: [distinct hero ids who fell anywhere in the run], heroIds, palId, wave, waves }. rng: () => [0,1)
  // A loss, wipe, forfeit or timeout is win: false: no stars, no clear rewards, nothing unlocked.
  function settleFight(save, token, result, rng, data) {
    const C = cfgOf(data);
    const st0 = save.story;
    if (!st0 || !st0.pending || st0.pending.token !== token) return { ok: false, reason: 'settled', save };
    const next = clone(save), st = next.story, mid = st.pending.id, kind = kindOf(mid, data);
    st.pending = null; st.seq++;
    const fallen = fallenCount(result), prevBest = st.best[mid] || 0, stars = starsFor(result.win, fallen, data);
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
    } else { xp = C.rewards.loss.xp; gold = 0; }
    addGold(next, gold);
    const gains = P.grantXp(next, result.heroIds, xp, data);
    const drops = dropN ? rollLoot(lootOf(mid, data), dropN, rng) : []; // played wins only (dropN is 0 on a loss)
    next.inv = next.inv || {};
    for (const it of drops) next.inv[it] = (next.inv[it] || 0) + 1;
    if (result.win) P.noteWin(next, { palId: result.palId }, data); // quest credit: played wins only (never sweeps)
    // Soulforge pull charges: the first win of a mission pays once; every other win counts toward the next charge.
    // Inside this one transition, so a settled token can never pay again.
    const charges = result.win ? SF.awardStory(next, { firstClear, repeats: firstClear ? 0 : 1 }, data) : null;
    // compact record of the latest attempt, shown on the mission panel
    st.last = { id: mid, win: !!result.win, wave: result.wave | 0 || null, waves: result.waves | 0 || null, fallen, stars, best: Math.max(prevBest, stars), gold, xp, gear: drops.length };
    return { ok: true, save: next, id: mid, stars, fallen, prevBest, best: Math.max(prevBest, stars), firstClear, unlocked, gains, drops, xp, gold, charges };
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
    const cap = cfgOf(data).sweepMax || 50;
    const runs = count === 'max' ? Math.min(cap, Math.floor(e.amount / cost)) : (Number.isInteger(count) && count > 0 && count <= cap ? count : 0);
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
    // each run rolls its own count, then each piece is a pick from the mission's loot table (the panel's table)
    const table = lootOf(mid, data), drops = [];
    for (let i = 0; i < plan.runs; i++) drops.push(...rollLoot(table, rollCount(plan.dropsEach, rng), rng));
    next.inv = next.inv || {};
    for (const it of drops) next.inv[it] = (next.inv[it] || 0) + 1;
    const charges = SF.awardStory(next, { repeats: plan.runs }, data); // every Auto Finish run is a repeat win
    return { ok: true, save: next, runs: plan.runs, cost: plan.cost, gains, drops, xp: plan.xp, gold: plan.gold, charges };
  }

  const api = { profileProgress, id, parse, kindOf, nextId, prevId, allIds, costOf, normalize, reconcile, energyView, refillView, fullRefill, bestOf, isUnlocked, frontier,
    canSweep, starsFor, fallenCount, goldFor, rewardsOf, lootOf, rollLoot, encounter, finalWave, bossBlock, startFight, settleFight, abandon, sweepPlan, sweep };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HU_CAMPAIGN = api;
})(typeof window !== 'undefined' ? window : globalThis);
