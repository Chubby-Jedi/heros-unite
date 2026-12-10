// Heros Unite Quests: lifetime progression tracks ("Expedition Board"). Pure functions on the save; no DOM.
// Track definitions, targets and rewards come from assets/quests/quest-tracks.json (generated copy: questtracks.js).
// Each track shows its lowest unclaimed tier; claiming pays that tier's reward once and opens the next.
// save.quests = { v, claimed: { trackId: tiersClaimed }, stats: { riftWins, riftBestTier, palWins, palsWon, equips } }
// Stats are counters for things the save can't otherwise prove. They are filled from provable history ONCE
// (migrate) and after that only grow from live play (P.noteWin, P.equip).
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const DEFAULT_CFG = NODE ? require('./questtracks.js') : root.HU_QUEST_TRACKS;
  const P = NODE ? require('./progression.js') : root.HU_PROGRESS;
  const V = 1;
  const fin = n => typeof n === 'number' && isFinite(n);
  const cnt = n => (fin(n) && n > 0 ? Math.floor(n) : 0);
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---- Provable history -------------------------------------------------------------------------
  // Rift records are keyed 'heroId@row,...(5)|palId' plus '#N' for Krylex tier N >= II (format unchanged since the
  // first save version). Only keys that parse completely against the current data count as proof.
  function parseRecordKey(key, data) {
    const m = /^([^|#]+)\|([^|#]+)(?:#(\d+))?$/.exec(key);
    if (!m) return null;
    const tiers = (data.boss.tiers || [{}]).length;
    const tier = m[3] == null ? 1 : +m[3];
    if (m[3] != null && !(tier >= 2 && tier <= tiers)) return null;
    if (!data.pals.some(p => p.id === m[2])) return null;
    const parts = m[1].split(','), seen = new Set();
    if (parts.length !== data.rules.squadSize) return null;
    for (const p of parts) {
      const [id, row] = p.split('@'), h = data.heroes.find(x => x.id === id);
      if (!h || !h.rows.includes(row) || seen.has(id)) return null;
      seen.add(id);
    }
    return { tier, pal: m[2] };
  }
  function historyStats(save, data) {
    const st = { riftWins: 0, riftBestTier: 0, palWins: 0, palsWon: [], equips: 0 };
    for (const key in (save.records || {})) {
      const k = parseRecordKey(key, data), w = cnt(save.records[key] && save.records[key].w);
      if (!k || !w) continue;
      st.riftWins += w; st.palWins += w;
      st.riftBestTier = Math.max(st.riftBestTier, k.tier);
      if (!st.palsWon.includes(k.pal)) st.palsWon.push(k.pal);
    }
    // tierUnlocked = n only ever rises when tier n (1-based) was won
    const tu = cnt(save.tierUnlocked);
    if (tu >= 1 && tu <= (data.boss.tiers || []).length) st.riftBestTier = Math.max(st.riftBestTier, tu);
    // Equips: Prestige needs all six slots filled, so each finished star proves six equips; plus what's on now.
    for (const id in (save.heroes || {})) {
      if (!data.heroes.some(h => h.id === id)) continue;
      const g = P.gearOf(save, id), star = Math.min(Math.max(1, cnt(g.star)), data.gear.maxStar);
      st.equips += (star - 1) * data.gear.slots.length + data.gear.slots.filter(s => g.slots[s.id]).length;
    }
    return st;
  }

  // Repair / create save.quests. The first call on a save (no v) migrates history exactly once.
  function normalize(save, data, cfg) {
    data = data || DEFAULT_DATA; cfg = cfg || DEFAULT_CFG;
    const next = Object.assign({}, save);
    const q0 = save.quests && typeof save.quests === 'object' ? save.quests : null;
    if (q0 && fin(q0.v) && q0.v > V) return next; // written by a newer build: leave it alone
    let q;
    if (!q0 || q0.v !== V) q = { v: V, claimed: q0 && q0.claimed ? clone(q0.claimed) : {}, stats: historyStats(save, data) };
    else {
      q = clone(q0);
      const s = q.stats && typeof q.stats === 'object' ? q.stats : {};
      q.stats = { riftWins: cnt(s.riftWins), riftBestTier: Math.min(cnt(s.riftBestTier), (data.boss.tiers || []).length),
        palWins: cnt(s.palWins), palsWon: [...new Set(Array.isArray(s.palsWon) ? s.palsWon : [])].filter(id => data.pals.some(p => p.id === id)),
        equips: cnt(s.equips) };
    }
    const claimed = {};
    for (const k in (q.claimed || {})) if (cnt(q.claimed[k])) claimed[k] = cnt(q.claimed[k]);
    // explicit id migrations: an old id's claims move to the new id (never double: keep the larger)
    const ren = cfg.renames || {};
    for (const old in ren) if (claimed[old] != null) { claimed[ren[old]] = Math.max(claimed[ren[old]] || 0, claimed[old]); delete claimed[old]; }
    q.claimed = claimed;
    next.quests = q;
    return next;
  }

  // ---- Metrics ---------------------------------------------------------------------------------
  // One entry per track id. value(save, target, ctx) -> { cur, need }; cap(ctx) -> the highest target the current
  // release can satisfy (targets above it are hidden). ctx = { data, story, role }.
  const skillSum = (save, data, role) => data.heroes.filter(h => !role || h.role === role)
    .reduce((a, h) => a + P.TIERS.reduce((b, t) => b + Math.max(0, P.skillLevel(save, h.id, t) - 1), 0), 0);
  const skillCap = (data, role) => data.heroes.filter(h => !role || h.role === role).length * P.TIERS.length * (data.skills.max - 1);
  const heroesWith = (save, data, ok) => data.heroes.filter(h => ok(h.id)).length;
  const storyCount = (save, story, keep) => story.missionIds.filter(id => keep(id, (save.story && save.story.best && save.story.best[id]) || 0)).length;
  const pair = cap2 => (t, ctx) => Array.isArray(t) && t[0] >= 1 && t[0] <= ctx.data.heroes.length && t[1] >= 1 && t[1] <= cap2(ctx.data);
  const num = capf => (t, ctx) => Number.isInteger(t) && t >= 1 && t <= capf(ctx);
  const METRICS = {
    'rift-hunt': { value: s => s.quests.stats.riftWins, fits: num(() => Infinity) },
    'rift-ladder': { value: s => s.quests.stats.riftBestTier, fits: num(c => (c.data.boss.tiers || []).length), roman: true },
    'forge-work': { value: s => s.quests.stats.equips, fits: num(c => c.data.heroes.length * c.data.gear.slots.length * c.data.gear.maxStar) },
    'forge-prestige': { pair: true, value: (s, t, c) => heroesWith(s, c.data, id => P.gearOf(s, id).star >= t[1]), fits: pair(d => d.gear.maxStar), keys: ['count', 'stars'] },
    'training': { value: (s, t, c) => skillSum(s, c.data), fits: num(c => skillCap(c.data)) },
    'role-training': { value: (s, t, c) => skillSum(s, c.data, c.role), fits: num(c => skillCap(c.data, c.role)) },
    'squad-drills': { pair: true, value: (s, t, c) => heroesWith(s, c.data, id => P.heroProgress(s, id).level >= t[1]), fits: pair(d => d.levels.max), keys: ['count', 'level'] },
    'pal-patrol': { value: s => s.quests.stats.palWins, fits: num(() => Infinity) },
    'pal-partners': { value: s => s.quests.stats.palsWon.length, fits: num(c => c.data.pals.length) },
    'trailblazer': { story: true, value: (s, t, c) => storyCount(s, c.story, (id, b) => b >= 1), fits: num(c => c.story.missionIds.length) },
    'clean-clear': { story: true, value: (s, t, c) => storyCount(s, c.story, (id, b) => b >= 3), fits: num(c => c.story.missionIds.length) },
    'checkpoint': { story: true, value: (s, t, c) => storyCount(s, c.story, (id, b) => b >= 1 && /^mini/.test(c.story.kindOf(id))),
      fits: num(c => c.story.missionIds.filter(id => /^mini/.test(c.story.kindOf(id))).length) },
    'rift-seal': { story: true, value: (s, t, c) => storyCount(s, c.story, (id, b) => b >= 1 && c.story.kindOf(id) === 'lord'),
      fits: num(c => c.story.missionIds.filter(id => c.story.kindOf(id) === 'lord').length) },
  };
  const need = (m, t) => (m.pair ? t[0] : t);
  const nondecreasing = (a, b) => (Array.isArray(a) ? a.every((x, i) => b[i] >= x) : b >= a);

  // The tracks this release can actually offer. env.story: null (Story not playable) or
  // { missionIds: [...released mission ids], kindOf(id) -> 'normal'|'mini1'|'mini2'|'lord' }.
  // Returns { tracks, gated: [{ id, why }] }.
  function tracksFor(data, env, cfg) {
    data = data || DEFAULT_DATA; cfg = cfg || DEFAULT_CFG; env = env || {};
    const story = env.story && env.story.missionIds && env.story.missionIds.length ? env.story : null;
    const tracks = [], gated = [];
    for (const t of cfg.tracks) {
      const m = METRICS[t.id];
      if (!m) { gated.push({ id: t.id, why: 'no metric in this build' }); continue; }
      if ((t.requires === 'story' || m.story) && !story) { gated.push({ id: t.id, why: 'Story Mode is not playable in this build' }); continue; }
      const roles = t.id === 'role-training' ? data.roles.filter(r => data.heroes.some(h => h.role === r.id)).map(r => r.id) : [null];
      for (const role of roles) {
        const ctx = { data, story, role };
        const targets = [];
        for (const tg of t.targets || []) {
          if (!m.fits(tg, ctx)) continue; // impossible in this release: hidden, kept in the data for later
          if (targets.length && !nondecreasing(targets[targets.length - 1], tg)) continue;
          targets.push(tg);
        }
        if (!targets.length) { gated.push({ id: t.id + (role ? ':' + role : ''), why: 'no target reachable in this release' }); continue; }
        tracks.push({ id: role ? `${t.id}:${role}` : t.id, base: t, metric: m, role, ctx, targets });
      }
    }
    return { tracks, gated };
  }

  // ---- Rewards ---------------------------------------------------------------------------------
  const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  // The exact reward for tier k of a track (what the card shows is what claim grants).
  function rewardFor(track, k, data, cfg) {
    const R = cfg.starterRewards || {}, r = R[track.base.reward || 'default'] || R.default || {};
    const qty = cnt(r.quantity) || 1;
    if (r.kind === 'gear') {
      const rot = (r.slotRotation || []).filter(id => data.gear.slots.some(s => s.id === id));
      const star = cnt(r.star) || 1;
      if (!rot.length || star > data.gear.maxStar) return { kind: 'invalid' };
      const slot = rot[(hash(track.id) + k) % rot.length], sd = data.gear.slots.find(s => s.id === slot), rar = data.gear.rarity[star - 1];
      return { kind: 'gear', qty, slot, star, item: P.itemId(slot, star), label: `${qty} ${rar.name} ${sd.name}${qty > 1 ? 's' : ''}` };
    }
    if (r.kind === 'skillPoints') return { kind: 'skillPoints', qty, blockWhenFull: r.blockWhenFull !== false, label: `${qty} skill point${qty > 1 ? 's' : ''}` };
    if (r.kind === 'energy') return R.campaignEnergyEnabled ? { kind: 'energy', qty, label: `${qty} Energy` } : { kind: 'invalid' };
    return { kind: 'invalid' };
  }
  // Why a reward can't be paid right now (null = it can). Full banks hold the claim instead of wasting it.
  function rewardBlock(save, rw, now, data, env) {
    if (rw.kind === 'invalid') return { reason: 'bad-reward', text: 'This reward is not available in this build.' };
    if (rw.kind === 'skillPoints') {
      const sp = P.tickSkillPoints(save, now, data).save.sp, capN = data.skills.cap;
      if (sp + rw.qty > capN) return { reason: 'bank-full', text: `Your skill point bank is full (${sp}/${capN}). Spend a point on a hero, then claim. The reward waits here.` };
    }
    if (rw.kind === 'energy') {
      const SC = env && env.campaign;
      if (!SC || !save.story) return { reason: 'bad-reward', text: 'Energy rewards need Story Mode.' };
      const e = SC.reconcile(save.story.energy, now, data);
      if (e.amount + rw.qty > data.campaign.energy.cap) return { reason: 'bank-full', text: `Energy is full (${e.amount}/${data.campaign.energy.cap}). Spend some, then claim. The reward waits here.` };
    }
    return null;
  }

  // ---- Text ------------------------------------------------------------------------------------
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  function singularOne(s) {
    return s.replace(/\b1 times\b/g, 'once').replace(/\b1 ((?:[A-Za-z-]+ ){0,2}?)([A-Za-z-]+?)(oes|sses|s)\b/g,
      (all, pre, stem, suf) => (suf === 's' && /s$/.test(stem) ? all : `1 ${pre}${stem}${suf === 'oes' ? 'o' : suf === 'sses' ? 'ss' : ''}`));
  }
  function fill(str, track, tg) {
    const m = track.metric, vals = { role: track.role || '' };
    if (m.pair) { vals[m.keys[0]] = tg[0]; vals[m.keys[1]] = tg[1]; } else { vals.target = tg; vals.tier = m.roman ? ROMAN[tg - 1] || tg : tg; }
    return singularOne(String(str || '').replace(/\{(\w+)\}/g, (a, k) => (vals[k] != null ? vals[k] : a)));
  }

  // ---- Board -----------------------------------------------------------------------------------
  // Everything the Quests screen shows, ready rewards first, then ongoing tracks, then completed ones.
  function board(save, now, data, env, cfg) {
    data = data || DEFAULT_DATA; cfg = cfg || DEFAULT_CFG;
    const s = save.quests && save.quests.v === V ? save : normalize(save, data, cfg);
    const { tracks, gated } = tracksFor(data, env, cfg);
    const rows = tracks.map((t, order) => {
      const k = s.quests.claimed[t.id] || 0, complete = k >= t.targets.length;
      const tg = t.targets[Math.min(k, t.targets.length - 1)];
      const cur = t.metric.value(s, tg, t.ctx), nd = need(t.metric, tg);
      const reward = complete ? null : rewardFor(t, k, data, cfg);
      const ready = !complete && cur >= nd;
      const block = ready ? rewardBlock(s, reward, now, data, env) : null;
      return { id: t.id, order, title: t.base.title, icon: t.base.icon, iconUrl: (cfg.icons || {})[t.base.icon] || null,
        objective: fill(t.base.objective, t, tg), cta: fill(t.base.cta, t, tg), destination: t.base.destination, role: t.role,
        tier: k, tiers: t.targets.length, complete, cur, need: nd, shown: Math.min(cur, nd), ready, claimable: ready && !block, block, reward };
    });
    const rank = r => (r.ready ? 0 : r.complete ? 2 : 1);
    rows.sort((a, b) => rank(a) - rank(b) || a.order - b.order);
    return { rows, gated, readyCount: rows.filter(r => r.claimable).length };
  }

  // Claim tier `expectTier` of a track: grant + bookkeeping in one new save. expectTier is the tier the player
  // saw; a repeat click or a stale screen gets 'stale' and nothing is paid twice.
  function claim(save, trackId, expectTier, now, data, env, cfg) {
    data = data || DEFAULT_DATA; cfg = cfg || DEFAULT_CFG;
    const s = normalize(save, data, cfg);
    const t = tracksFor(data, env, cfg).tracks.find(x => x.id === trackId);
    if (!t) return { ok: false, reason: 'unknown', save };
    const k = s.quests.claimed[t.id] || 0;
    if (expectTier !== k) return { ok: false, reason: 'stale', save };
    if (k >= t.targets.length) return { ok: false, reason: 'complete', save };
    const tg = t.targets[k];
    if (t.metric.value(s, tg, t.ctx) < need(t.metric, tg)) return { ok: false, reason: 'not-earned', save };
    const rw = rewardFor(t, k, data, cfg), block = rewardBlock(s, rw, now, data, env);
    if (block) return { ok: false, reason: block.reason, text: block.text, save };
    let next = clone(s);
    if (rw.kind === 'gear') { next.inv = next.inv || {}; next.inv[rw.item] = (next.inv[rw.item] || 0) + rw.qty; }
    if (rw.kind === 'skillPoints') { next = P.tickSkillPoints(next, now, data).save; next.sp += rw.qty; if (next.sp >= data.skills.cap) next.spAt = now; }
    if (rw.kind === 'energy') { const e = env.campaign.reconcile(next.story.energy, now, data); next.story.energy = { amount: e.amount + rw.qty, at: e.at }; }
    next.quests.claimed[t.id] = k + 1;
    return { ok: true, save: next, reward: rw, tier: k, complete: k + 1 >= t.targets.length };
  }

  const api = { V, normalize, historyStats, parseRecordKey, tracksFor, rewardFor, board, claim, singularOne, METRICS };
  if (NODE) module.exports = api;
  else root.HU_QUESTS = api;
})(typeof window !== 'undefined' ? window : globalThis);
