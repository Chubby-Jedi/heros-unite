// Heros Unite Armies: a best-of-three Arena series, three squads a side.
// Battle n is attacker squad n vs defender squad n, each a fresh, separate Arena fight (arena.js createMatch:
// symmetric two-sided rules, full HP / energy / cooldowns / Pal bond every round; nothing carries over). First to two
// wins takes the series; a round that times out is a draw for neither side. Only a series with two attack wins moves
// the attacker up one rung. This build has no player service, so the ladder is a local Practice ladder of NPC armies.
//
// Armies-only config: squads of CFG.squadSize (4 while the roster has 12 heroes; three squads of five need 15). The
// global squad size (data.rules.squadSize, 5) is untouched: Armies fights read a copy of the data with its own size.
(function (root) {
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const E = NODE ? require('./engine.js') : root.HU_ENGINE;
  const A = NODE ? require('./arena.js') : root.HU_ARENA;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;

  const V = 1;
  const CFG = { squads: 3, squadSize: 4, winsToTake: 2, rungs: 10, logMax: 30 };
  // Slot labels (standards are art for the slot, never gear or a stat bonus)
  const SLOTS = [{ key: 'vanguard', name: 'Vanguard', art: 'standard-vanguard' }, { key: 'storm', name: 'Storm', art: 'standard-storm' }, { key: 'rift', name: 'Rift', art: 'standard-rift' }];
  const clone = x => JSON.parse(JSON.stringify(x));
  const dataFor = data => { data = data || DEFAULT_DATA; return Object.assign({}, data, { rules: Object.assign({}, data.rules, { squadSize: CFG.squadSize }) }); };

  // ---- NPC armies: each uses all 12 heroes once (4/4/4) and three different Pals ---------------------------
  const sq = (spec, palId, palBond) => ({ lineup: spec.map(x => { const [id, r] = x.split('@'); return { id, row: { F: 'front', M: 'middle', B: 'back' }[r] }; }), palId, palBond: palBond || null });
  const ARMIES = [
    { id: 'pa-lantern-guard', name: 'Lantern Guard', squads: [
      sq(['taunt@F', 'duelist@M', 'archer@B', 'healer@B'], 'guard'),
      sq(['dockjaw@F', 'anvil@F', 'alice@M', 'wickett@B'], 'jakob', 'alice'),
      sq(['warden@F', 'mage@M', 'drummer@M', 'hexer@B'], 'spark')] },
    { id: 'pa-ember-pact', name: 'Ember Pact', squads: [
      sq(['dockjaw@F', 'warden@M', 'hexer@B', 'archer@B'], 'sizzle', 'warden'),
      sq(['taunt@F', 'anvil@M', 'drummer@B', 'healer@B'], 'guard'),
      sq(['duelist@M', 'alice@M', 'mage@B', 'wickett@B'], 'jakob', 'duelist')] },
    { id: 'pa-ironmarch', name: 'Ironmarch', squads: [
      sq(['anvil@F', 'taunt@F', 'mage@M', 'wickett@B'], 'spark'),
      sq(['warden@F', 'duelist@M', 'archer@M', 'hexer@B'], 'jakob', 'archer'),
      sq(['dockjaw@F', 'alice@M', 'drummer@B', 'healer@B'], 'sizzle', 'healer')] },
    { id: 'pa-tide-court', name: 'Tide Court', squads: [
      sq(['warden@F', 'alice@M', 'drummer@M', 'healer@B'], 'guard'),
      sq(['taunt@F', 'mage@M', 'hexer@B', 'wickett@B'], 'sizzle', 'mage'),
      sq(['dockjaw@F', 'anvil@F', 'duelist@M', 'archer@B'], 'jakob', 'anvil')] },
  ];
  // Trial teams: three legal, all-different squads for Practice testing with fewer than 12 unlocked heroes.
  // A trial hero you don't own fights at base stats (level 1, no gear, glyphs or skill levels). Never unlocks
  // anything and can never be saved as a defense.
  const TRIAL = ARMIES[2].squads;

  const levelAt = rung => Math.min(DEFAULT_DATA.levels.max, 1 + rung);
  // Rivals at a rung: three of the four armies, rotating with the rung. Id carries the rung so it's stable per rung.
  function rivalsAt(rung) {
    return [0, 1, 2].map(k => { const a = ARMIES[(rung + k) % ARMIES.length];
      return { id: `${a.id}-r${rung + 1}`, army: a.id, version: 1, name: a.name, rung, level: levelAt(rung), squads: clone(a.squads) }; });
  }
  function armyTeam(squad, level) {
    const t = A.rivalTeam({ lineup: squad.lineup, palId: squad.palId, palBond: squad.palBond, level, skill: 1, prestige: 1 });
    return t;
  }
  const SOURCE = {
    mode: 'practice',
    list: save => rivalsAt(armiesOf(save).rung),
    get(save, id) { return this.list(save).find(r => r.id === id) || null; },
  };

  // ---- Save: save.armies = { v, defenses: [3 squads] | null, attack: { squads, trial } | null, rung, seq, pending, log }
  const fresh = () => ({ v: V, defenses: null, attack: null, rung: 0, seq: 0, pending: null, log: [] });
  const squadShape = t => t && Array.isArray(t.lineup) ? { lineup: t.lineup.map(p => ({ id: String(p.id), row: String(p.row) })), palId: t.palId ? String(t.palId) : '', palBond: t.palBond ? String(t.palBond) : null } : null;
  const armyShape = a => Array.isArray(a) && a.length === CFG.squads && a.every(squadShape) ? a.map(squadShape) : null;
  function normalize(save) {
    const a = save && save.armies && typeof save.armies === 'object' ? save.armies : {}, out = fresh();
    out.defenses = armyShape(a.defenses);
    out.attack = a.attack && armyShape(a.attack.squads) ? { squads: armyShape(a.attack.squads), trial: !!a.attack.trial } : null;
    out.rung = Number.isInteger(a.rung) ? Math.max(0, Math.min(CFG.rungs - 1, a.rung)) : 0;
    out.seq = Number.isInteger(a.seq) && a.seq >= 0 ? a.seq : 0;
    out.pending = a.pending && typeof a.pending === 'object' && a.pending.id ? a.pending : null;
    out.log = Array.isArray(a.log) ? a.log.filter(x => x && x.id).slice(0, CFG.logMax) : [];
    return Object.assign({}, save, { armies: out });
  }
  const armiesOf = save => normalize(save).armies;

  // ---- Checks -------------------------------------------------------------------------------------------------
  // Per-squad problems (array of 3 lists) plus cross-squad ones: a hero or Pal in two squads of the same army.
  // trial: unowned heroes allowed (Practice attack only).
  function checkArmy(save, squads, opts) {
    opts = opts || {};
    const data = opts.data || DEFAULT_DATA, AD = dataFor(data), nm = id => E.nameOf(data.heroes.find(h => h.id === id) || data.pals.find(p => p.id === id) || { name: id });
    const per = [0, 1, 2].map(() => []);
    if (!Array.isArray(squads) || squads.length !== CFG.squads) return { ok: false, per, errors: ['Three squads needed.'] };
    squads.forEach((t, i) => {
      if (!t || !Array.isArray(t.lineup)) { per[i].push('Empty squad.'); return; }
      per[i].push(...E.validateLineup(t.lineup, t.palId, AD).errors);
      if (!opts.trial) { const lk = SF.lockedIn(save, t.lineup, data); if (lk.length) per[i].push(`${lk.map(nm).join(', ')} ${lk.length === 1 ? 'is' : 'are'} locked.`); }
      const pal = data.pals.find(p => p.id === t.palId);
      if (pal && pal.bond && t.palBond && !t.lineup.some(p => p.id === t.palBond)) per[i].push(`${nm(pal.id)}'s bonded hero isn't in this squad.`);
    });
    const seen = {}, pals = {};
    squads.forEach((t, i) => {
      (t && t.lineup || []).forEach(p => { if (seen[p.id] != null && seen[p.id] !== i) { per[i].push(`${nm(p.id)} is also in the ${SLOTS[seen[p.id]].name} squad.`); } else if (seen[p.id] == null) seen[p.id] = i; });
      if (t && t.palId) { if (pals[t.palId] != null) per[i].push(`${nm(t.palId)} is already the ${SLOTS[pals[t.palId]].name} squad's Pal.`); else pals[t.palId] = i; }
    });
    const errors = per.flatMap((l, i) => l.map(x => `${SLOTS[i].name}: ${x}`));
    return { ok: !errors.length, per, errors };
  }
  const ownedCount = (save, data) => (data || DEFAULT_DATA).heroes.filter(h => SF.owns(save, h.id, data)).length;
  const needed = () => CFG.squads * CFG.squadSize;
  const stale = (a, o) => o && o.expectSeq != null && o.expectSeq !== a.seq;

  // ---- Transitions ------------------------------------------------------------------------------------------
  // Save defenses: the only way they change. Owned heroes only (never trial).
  function saveDefenses(save, squads, opts) {
    const data = (opts && opts.data) || DEFAULT_DATA, s0 = normalize(save), a = s0.armies;
    if (stale(a, opts)) return { ok: false, reason: 'stale', save: s0 };
    const sh = armyShape(squads), c = checkArmy(s0, sh, { data });
    if (!sh || !c.ok) return { ok: false, reason: 'invalid', errors: c.errors, per: c.per, save: s0 };
    const next = clone(s0); next.armies.defenses = sh; next.armies.seq++;
    return { ok: true, save: next };
  }
  const seedOf = (seed, i) => ((seed >>> 0) + Math.imul(i + 1, 0x9E3779B1)) >>> 0 || 1;
  // Start Series: binds to the rival id + version shown, checks all three squads, and freezes deep copies of both
  // armies (with each attacking hero's current stats inputs). Later edits only affect a future series.
  function startSeries(save, req, opts) {
    const data = (opts && opts.data) || DEFAULT_DATA, s0 = normalize(save), a = s0.armies;
    if (stale(a, req)) return { ok: false, reason: 'stale', save: s0 };
    if (a.pending) return { ok: false, reason: 'pending', save: s0 };
    const r = SOURCE.get(s0, req.rivalId);
    if (!r) return { ok: false, reason: 'no-rival', save: s0 };
    if (r.version !== req.version) return { ok: false, reason: 'rival-changed', save: s0, rival: r };
    const sh = armyShape(req.squads), trial = !!req.trial, c = checkArmy(s0, sh, { data, trial });
    if (!sh || !c.ok) return { ok: false, reason: 'invalid', errors: c.errors, per: c.per, save: s0 };
    const seed = (req.seed >>> 0) || 1;
    const series = { id: `s${a.seq + 1}-${seed.toString(36)}`, rivalId: r.id, version: r.version, rivalName: r.name, rung: a.rung, level: r.level, trial,
      attack: sh.map(t => A.playerTeam(s0, t, data)), defense: r.squads.map(t => armyTeam(t, r.level)), seeds: [0, 1, 2].map(i => seedOf(seed, i)), at: req.at || 0 };
    const next = clone(s0); next.armies.pending = series; next.armies.attack = { squads: sh, trial }; next.armies.seq++;
    return { ok: true, save: next, series: clone(series) };
  }
  // One round's fight options (the UI plays exactly these; settle replays them).
  // series.caps (optional, tests only): a per-round time cap, to force a timeout draw in a known round.
  const roundOpts = (series, i, data) => ({ data: dataFor(data), seed: series.seeds[i], attack: series.attack[i], defense: series.defense[i], maxSecs: series.caps ? series.caps[i] : undefined });
  // Play out a series from its snapshot: rounds in order, stopping once a side has two wins.
  function resolve(series, data) {
    const rounds = []; let w = 0, l = 0;
    for (let i = 0; i < CFG.squads; i++) {
      if (w >= CFG.winsToTake || l >= CFG.winsToTake) { rounds.push({ n: i + 1, result: 'not-played' }); continue; }
      const s = A.simulate(roundOpts(series, i, data)), res = s.winner === 'attack' ? 'win' : s.winner === 'defense' ? 'loss' : 'draw';
      if (res === 'win') w++; else if (res === 'loss') l++;
      rounds.push({ n: i + 1, result: res, secs: +s.time.toFixed(2), standing: [s.sides[0].units.filter(u => u.alive).length, s.sides[1].units.filter(u => u.alive).length] });
    }
    return outcome(rounds);
  }
  // Ledger -> series result. Only two attack wins take it; anything else (1-1, 1-0 with draws, losses) doesn't.
  function outcome(rounds) {
    const w = rounds.filter(r => r.result === 'win').length, l = rounds.filter(r => r.result === 'loss').length;
    return { rounds, wins: w, losses: l, draws: rounds.filter(r => r.result === 'draw').length,
      result: w >= CFG.winsToTake ? 'won' : l >= CFG.winsToTake ? 'lost' : 'undecided', advance: w >= CFG.winsToTake };
  }
  // Settle once per series id: replays the snapshot (the UI never reports a winner), moves up one rung on a
  // series win (capped at the top rung), logs the full ledger.
  function settleSeries(save, id, opts) {
    const data = (opts && opts.data) || DEFAULT_DATA, s0 = normalize(save), a = s0.armies;
    if (!a.pending || a.pending.id !== id) return { ok: false, reason: 'not-pending', save: s0 };
    const sr = a.pending, o = resolve(sr, data);
    const rungAfter = o.advance ? Math.min(CFG.rungs - 1, a.rung + 1) : a.rung;
    const entry = { id: sr.id, rivalId: sr.rivalId, rivalName: sr.rivalName, version: sr.version, level: sr.level, trial: sr.trial,
      result: o.result, score: `${o.wins}–${o.losses}`, rungBefore: a.rung, rungAfter, moved: rungAfter !== a.rung, at: (opts && opts.at) || sr.at || 0,
      rounds: o.rounds.map((r, i) => Object.assign({}, r, { attack: sr.attack[i].lineup.map(p => p.id + '@' + p.row), attackPal: sr.attack[i].palId,
        defense: sr.defense[i].lineup.map(p => p.id + '@' + p.row), defensePal: sr.defense[i].palId })) };
    const next = clone(s0); next.armies.pending = null; next.armies.rung = rungAfter; next.armies.log = [entry, ...a.log].slice(0, CFG.logMax); next.armies.seq++;
    return { ok: true, save: next, entry, outcome: o };
  }

  const api = { V, CFG, SLOTS, ARMIES, TRIAL, SOURCE, dataFor, rivalsAt, armyTeam, normalize, armiesOf, checkArmy, ownedCount, needed,
    saveDefenses, startSeries, roundOpts, resolve, outcome, settleSeries };
  if (NODE) module.exports = api; else root.HU_ARMIES = api;
})(typeof window !== 'undefined' ? window : globalThis);
