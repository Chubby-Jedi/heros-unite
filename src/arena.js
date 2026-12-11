// Heros Unite Arena: squad vs squad.
//
// Two parts:
//  1. simulate / createMatch / stepMatch: a two-sided, seeded fight. Both squads are built through the same
//     E.deriveStats path as Story and Rift (level, gear Prestige, glyph ranks, Soul Stars, skill levels, Pal), and every
//     hero kit works the same on either side: ults, green/blue skills, passives and bonded Pals all act relative to
//     their own team (allies) and the other team (enemies). Both sides are driven by the same auto policy, so the
//     defender isn't handicapped by having no player. Story and Rift (engine.js) are untouched.
//  2. Practice: local NPC rivals, a saved Defense template, the last valid Attack team, a match ledger that settles at
//     most once, and a local log. The opponent source is one object (PRACTICE) so a server source can replace it.
//
// What the two-sided fight leaves out (boss-only mechanics with nothing to act on in a squad fight) is listed in
// NOT_IN_ARENA and shown in the UI.
(function (root) {
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const E = NODE ? require('./engine.js') : root.HU_ENGINE;
  const P = NODE ? require('./progression.js') : root.HU_PROGRESS;
  const SF = NODE ? require('./soulforge.js') : root.HU_SOULFORGE;
  const SR = NODE ? require('./soulrules.js') : root.HU_SOUL_RULES;

  const V = 1;
  const DT = 0.05;            // fixed tick: the UI steps by exactly this, so a replay is the same fight
  const MAX_SECS = 90;        // time cap; a fight still running then is a draw (no winner, nothing moves)
  const LOG_MAX = 30;
  const round = Math.round;
  const mitigate = (def, K) => K / (K + Math.max(0, def));
  const clone = x => JSON.parse(JSON.stringify(x));

  // Boss-only mechanics. Kits still work; these parts have nothing to trigger on in a squad fight.
  const NOT_IN_ARENA = [
    'Rift Ward, Crushing Slam marks, Rift Bolts and Rift Burn (boss mechanics): none in a squad fight.',
    'Sanctuary, Lunge, Blink and Rain wait for a ward, a mark or burns that never come, so they fire on their normal hold timer (Blink stuns instead of delaying a slam).',
    'Sparks (Spark Pal) keeps +10% energy, but its "Rift Ward goes up" trigger never fires.',
    'Abyssal Tide\'s "weaker wards and bolts" has nothing to weaken; its longer control still applies.',
  ];

  // ---- Building a side ---------------------------------------------------------------------------------
  // team: { lineup, palId, palBond, levels, gear, glyphs, skillLevels, souls: { stars, bonusPerStar }, palLevels }
  function makeSide(data, team, side, rng) {
    const v = E.validateLineup(team.lineup, team.palId, data);
    if (!v.ok) throw new Error('Invalid arena team: ' + v.errors.join(' '));
    const pal = E.palAt(data.pals.find(p => p.id === team.palId), (team.palLevels || {})[team.palId], data);
    const L = data.levels, K = data.skills;
    const units = E.formationOrder(team.lineup, data).map((p, slot) => {
      const d = data.heroes.find(h => h.id === p.id);
      const lvl = Math.max(1, Math.min(L.max, (team.levels || {})[d.id] || 1));
      const gr = (team.glyphs || {})[d.id];
      const so = team.souls ? { star: (team.souls.stars || {})[d.id] || 1, bonusPerStar: team.souls.bonusPerStar || 0 } : null;
      const st = E.deriveStats(d, lvl, data, (team.gear || {})[d.id], gr, undefined, so);
      const sl = Object.assign({ gray: 1, green: 1, blue: 1, ult: 1 }, (team.skillLevels || {})[d.id]);
      const maxHp = round(st.hp * (1 + pal.hpBonus));
      const u = {
        uid: side + ':' + d.id, id: d.id, side, slot, row: p.row, name: E.nameOf(d), level: lvl,
        ult: d.ult, green: d.green, blue: d.blue, gray: d.gray, dmg: d.dmg, st, maxHp, hp: maxHp, aspd: d.aspd,
        healsOnAttack: d.healsOnAttack || 0, passive: d.passive || null, alive: true, energy: 0, tgt: null,
        atkTimer: d.aspd * (0.3 + rng() * 0.7),
        cd: { green: d.green ? d.green.cd * (0.35 + rng() * 0.3) : Infinity, blue: d.blue ? d.blue.cd * (0.45 + rng() * 0.3) : Infinity }, held: { green: 0, blue: 0 },
        // own buffs (the hero side of engine.js)
        shield: 0, shieldT: 0, tauntT: 0, buffT: 0, rallyUp: 0, armorUpT: 0, armorUp: 0, mdefUpT: 0, mdefUp: 0, temperT: 0, temperUp: 0,
        hasteT: 0, haste: 0, sureCrits: 0, coral: 0, coralT: 0, coralBy: null, lightT: 0, lightBy: null, spareUsed: false, hatchT: 0,
        // debuffs an enemy puts on it (the foe side of engine.js)
        hexT: 0, hexVuln: 0, shredT: 0, shred: 0, tangleT: 0, tangle: 0, stunT: 0, weaken: 0, underT: 0, underVuln: 0, underDown: 0,
        slowT: 0, slow: 0, tideT: 0, tideLonger: 0, strT: 0, strBy: null, threadT: 0, threadSlow: 0, curtainT: 0, curtainDelay: 0,
        sl, pw: {}, bf: {}, sig: E.sigOf(d, gr),
      };
      for (const t in u.sl) { u.sl[t] = Math.max(1, Math.min(K.max, u.sl[t] | 0)); u.pw[t] = 1 + K.powerPerLevel * (u.sl[t] - 1); u.bf[t] = 1 + K.buffPerLevel * (u.sl[t] - 1); }
      return u;
    });
    const bondId = pal.bond ? (units.some(u => u.id === team.palBond) ? team.palBond : units[0].id) : null;
    const stats = {}; units.forEach(u => { stats[u.uid] = { dmg: 0, heal: 0, shield: 0, ults: 0, skills: 0 }; });
    return { side, key: side === 0 ? 'attack' : 'defense', units, pal, palUsed: false, bondId, stats };
  }

  // ---- Match state -------------------------------------------------------------------------------------
  function createMatch(opts) {
    const data = opts.data || DEFAULT_DATA;
    const seed = opts.seed >>> 0;
    const rng = E.mulberry32(seed);
    const s = { data, seed, rng, time: 0, tick: 0, maxSecs: opts.maxSecs || MAX_SECS, over: false, winner: null, endReason: null, events: [], timeline: [], later: [] };
    s.sides = [makeSide(data, opts.attack, 0, rng), makeSide(data, opts.defense, 1, rng)];
    return s;
  }
  const emit = (s, e) => { e.t = s.time; s.events.push(e); };
  const note = (s, type, text) => { s.timeline.push({ t: s.time, type, text }); };
  const living = (s, side) => s.sides[side].units.filter(u => u.alive);
  const allies = (s, u) => living(s, u.side);
  const enemies = (s, u) => living(s, 1 - u.side);
  const lowest = (s, u) => allies(s, u).slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0];
  const capOf = (s, k) => s.data.skills.caps[k];
  const atkOf = u => (u.dmg === 'phys' ? u.st.patk * (u.temperT > 0 ? 1 + u.temperUp : 1) : u.st.matk) * (u.buffT > 0 ? 1 + u.rallyUp : 1);
  const ctlMult = t => (t.tideT > 0 ? 1 + t.tideLonger : 1);
  const mdefLeft = (s, t) => 1 - Math.min(capOf(s, 'shred'), (t.shredT > 0 ? t.shred : 0) + (t.tangleT > 0 ? t.tangle : 0));
  const sideOf = (s, u) => s.sides[u.side];
  const later = (s, delay, run) => { s.later.push({ at: s.time + delay, run }); };

  function finish(s, winner, reason) {
    if (s.over) return;
    s.over = true; s.winner = winner; s.endReason = reason;
    note(s, 'end', winner === 'draw' ? 'Time ran out: a draw.' : winner === 'attack' ? 'Your attack won.' : 'The defenders held.');
  }
  // Who a unit hits: a taunting enemy first, else its current target while it stands, else the front-most row (a
  // random enemy within it). Sticky targets keep a squad from spreading damage at random.
  function target(s, u) {
    const foes = enemies(s, u); if (!foes.length) return null;
    const taunt = foes.find(e => e.tauntT > 0);
    if (taunt) return (u.tgt = taunt);
    if (u.tgt && u.tgt.alive) return u.tgt;
    for (const r of s.data.rules.rows) { const inRow = foes.filter(e => e.row === r); if (inRow.length) return (u.tgt = inRow[Math.floor(s.rng() * inRow.length)]); }
    return null;
  }
  function gainEnergy(s, u, n) { if (u.alive) u.energy = Math.min(100, u.energy + n * (1 + sideOf(s, u).pal.energyBonus)); }
  function heal(s, src, t, amt) {
    if (!t || !t.alive) return;
    const got = round(Math.min(t.maxHp - t.hp, amt)); if (got <= 0) return;
    t.hp += got; sideOf(s, src).stats[src.uid].heal += got;
    emit(s, { type: 'heal', target: t.uid, source: src.uid, amount: got });
  }
  function shieldOn(s, src, t, amt, secs) { t.shield = Math.max(t.shield, amt); t.shieldT = Math.max(t.shieldT, secs); sideOf(s, src).stats[src.uid].shield += amt; }
  function kill(s, t) {
    t.alive = false; t.hp = 0; t.energy = 0; t.shield = 0; t.tauntT = 0; t.coral = 0; t.lightT = 0; t.lightBy = null; t.hatchT = 0;
    emit(s, { type: 'death', target: t.uid });
    note(s, 'death', `${t.side === 0 ? 'Your' : 'Their'} ${t.name} went down.`);
    if (!living(s, t.side).length) finish(s, t.side === 0 ? 'defense' : 'attack', 'wipe');
  }
  function guardPal(s, t) {
    const sd = sideOf(s, t);
    if (sd.pal.id !== 'guard' || sd.palUsed || !t.alive || t.hp / t.maxHp >= 0.3) return;
    sd.palUsed = true;
    t.shield = Math.max(t.shield, round(t.maxHp * 0.25)); t.shieldT = Math.max(t.shieldT, 5);
    emit(s, { type: 'pal', side: t.side, target: t.uid, text: E.nameOf(sd.pal) + ' shields ' + t.name });
  }
  function keepLight(s, t) {
    const src = allies(s, t).find(x => x.id === t.lightBy) || sideOf(s, t).units.find(x => x.id === t.lightBy);
    t.lightT = 0; t.lightBy = null;
    if (t.hp <= 0 || !src) return;
    heal(s, src, t, E.sigApply(src.sig, 'light.healScale', t.maxHp * src.ult.pct * src.pw.ult));
  }
  function lightExpired(s, t) {
    const src = sideOf(s, t).units.find(x => x.id === t.lightBy);
    t.lightT = 0; t.lightBy = null;
    if (!src || src.spareUsed || !t.alive || !src.passive || src.passive.key !== 'sparewick') return;
    src.spareUsed = true; heal(s, src, t, t.maxHp * src.passive.pct);
  }
  function undertow(s, t, F) {
    if (!t || !t.alive) return;
    const U = s.data.tuning.undertow, m = ctlMult(t);
    t.underT = Math.max(t.underT, U.secs * m); t.underVuln = Math.min(capOf(s, 'underVuln'), U.magicVuln * (F || 1)); t.underDown = U.physDown;
    t.stunT = Math.max(t.stunT, U.stun * m);
    emit(s, { type: 'fx', fx: 'undertow', target: t.uid });
  }
  function blockCoral(s, t, attacker) {
    const src = sideOf(s, t).units.find(x => x.id === t.coralBy), k = src && src.blue;
    t.coral--;
    emit(s, { type: 'block', target: t.uid, left: t.coral });
    if (src && k) { gainEnergy(s, src, k.energy * src.bf.blue); if (attacker && attacker.alive) { attacker.slowT = k.slowSecs; attacker.slow = Math.min(capOf(s, 'slow'), k.slow * src.bf.blue); } }
    if (t.coral <= 0) shatterCoral(s, t);
    return 0;
  }
  function shatterCoral(s, t) {
    const src = sideOf(s, t).units.find(x => x.id === t.coralBy);
    t.coral = 0; t.coralT = 0; t.coralBy = null;
    if (!src || !src.alive) return;
    const e = target(s, src); if (!e) return;
    damage(s, src, e, src.maxHp * src.blue.burst * src.pw.blue, { kind: 'skill', type: 'magic', bonus: true });
    if (!s.over) undertow(s, e, src.bf.blue);
  }

  // One hit from src onto t. The attacker's side of engine.js damageBoss (crit, penetration, the target's hex /
  // undertow / shred, Ember Pounce) plus the defender's side of damageHero (Hatch Guard, coral, dodge, armor buffs,
  // Hard Shell, shields, Bubble Guard, energy from damage taken, Keep the Light, Guard Pal). Returns HP lost.
  function damage(s, src, t, raw, o) {
    if (!t || !t.alive || s.over) return 0;
    o = o || {};
    const R = s.data.rules, SRu = s.data.statRules, type = o.type || src.dmg;
    if (o.single && !o.redirected) {
      const dj = allies(s, t).find(x => x !== t && x.hatchT > 0 && x.ult.rows && x.ult.rows.includes(t.row));
      if (dj) { dj.hatchT = 0; emit(s, { type: 'fx', fx: 'hatch', source: dj.uid, target: t.uid }); return damage(s, src, dj, raw * E.sigApply(dj.sig, 'hatch.takenCut', dj.ult.taken), Object.assign({}, o, { redirected: true })); }
    }
    if (t.coral > 0 && o.kind === 'hit') return blockCoral(s, t, src);
    if (type === 'phys' && !o.noDodge && t.st.dodge > 0 && s.rng() < Math.min(SRu.dodgeCap, t.st.dodge / (t.st.dodge + SRu.dodgeK))) { emit(s, { type: 'dodge', target: t.uid }); return 0; }
    let amt = o.exact ? raw : raw * (1 - R.variance + s.rng() * 2 * R.variance);
    let crit = false;
    if (o.canCrit && src.sureCrits > 0 && o.basic) { src.sureCrits--; amt *= R.critMult; crit = true; }
    else if (o.canCrit && s.rng() < (o.critChance != null ? o.critChance : src.st.crit / 100)) { amt *= R.critMult; crit = true; }
    const def = type === 'phys'
      ? t.st.armor * (t.armorUpT > 0 ? 1 + t.armorUp : 1) * (t.shredT > 0 ? 1 - t.shred : 1) * (1 - (o.ignore || 0)) - (o.byFoe ? 0 : src.st.apen)
      : t.st.mdef * (t.mdefUpT > 0 ? 1 + t.mdefUp : 1) * mdefLeft(s, t) - (o.byFoe ? 0 : src.st.mpen);
    amt *= mitigate(def, SRu.defenseK);
    if (t.hexT > 0) amt *= 1 + t.hexVuln;
    if (t.underT > 0) amt *= type === 'phys' ? 1 - t.underDown : 1 + t.underVuln;
    if (type === 'phys' && t.hatchT > 0 && t.passive && t.passive.key === 'hardshell') amt *= 1 - t.passive.physCut;
    amt = round(amt);
    const ss = sideOf(s, src), ts = sideOf(s, t);
    if (!o.byFoe && ss.pal.bond && ss.pal.bond.kind === 'pounce' && !ss.palUsed && src.id === ss.bondId && src.alive && !o.bonus && amt > 0) {
      ss.palUsed = true; const out = round(amt * (1 + ss.pal.bond.bonus));
      emit(s, { type: 'pal', side: src.side, source: src.uid, target: t.uid, amount: out - amt, text: E.nameOf(ss.pal) + ' pounces' }); amt = out;
    }
    const absorbed = Math.min(t.shield, amt); t.shield -= absorbed;
    let toHp = amt - absorbed;
    if (ts.pal.bond && ts.pal.bond.kind === 'bubble' && !ts.palUsed && t.id === ts.bondId && type === 'magic' && !o.redirected && toHp > 0) {
      const cut = Math.min(round(toHp * ts.pal.bond.pct), round(t.maxHp * ts.pal.bond.cap));
      if (cut > 0) { ts.palUsed = true; toHp -= cut; emit(s, { type: 'pal', side: t.side, target: t.uid, amount: cut, text: E.nameOf(ts.pal) + ' bubbles' }); }
    }
    const lost = Math.min(t.hp, toHp);
    t.hp -= lost;
    const cr = o.creditTo || src; sideOf(s, cr).stats[cr.uid].dmg += lost + absorbed;
    gainEnergy(s, t, (lost / t.maxHp) * R.energyPerHpLost);
    emit(s, { type: 'dmg', target: t.uid, source: src.uid, amount: lost, absorbed, crit, kind: o.kind || 'hit', dtype: type });
    if (lost > 0 && t.lightT > 0) keepLight(s, t);
    if (t.hp <= 0) kill(s, t); else guardPal(s, t);
    return lost;
  }
  // a multi-hit ult/skill: each hit re-reads the target, so a kill moves the rest on
  const hits = (s, u, n, raw, o) => { for (let i = 0; i < n && !s.over; i++) damage(s, u, target(s, u), raw, o); };

  // ---- Ultimates (same numbers as engine.js ULTS, relative to the caster's team) ----------------------
  const ULTS = {
    taunt(s, u) { u.tauntT = E.sigApply(u.sig, 'taunt.duration', 4 * u.bf.ult); },
    barrier(s, u) { const amt = round(E.sigApply(u.sig, 'barrier.amountScale', u.maxHp * 0.3 * u.pw.ult)); allies(s, u).forEach(a => shieldOn(s, u, a, amt, 3)); },
    smash(s, u) { damage(s, u, target(s, u), atkOf(u) * 4 * u.pw.ult, { kind: 'big' }); },
    flurry(s, u) { hits(s, u, 3, atkOf(u) * 1.6 * u.pw.ult, { canCrit: true, critChance: E.sigApply(u.sig, 'flurry.fixedCritChance', 0.5), kind: 'big' }); },
    volley(s, u) { hits(s, u, 5, atkOf(u) * 0.9 * u.pw.ult, { kind: 'big' }); },
    hex(s, u) { const t = target(s, u); damage(s, u, t, atkOf(u) * 1.5 * u.pw.ult, { kind: 'big' }); if (t && t.alive) { t.hexT = E.sigApply(u.sig, 'hex.duration', s.data.tuning.hexSecs); t.hexVuln = Math.min(capOf(s, 'hexVuln'), s.data.tuning.hexVuln * u.bf.ult); } },
    mend(s, u) { allies(s, u).forEach(a => heal(s, u, a, E.sigApply(u.sig, 'mend.healScale', a.maxHp * (u.ult.pct || 0.25) * u.pw.ult))); },
    tide(s, u) {
      const t = target(s, u); if (!t) return; const k = u.ult;
      t.tideT = k.secs; t.tideLonger = Math.min(capOf(s, 'tideLonger'), k.longer * u.bf.ult);
      damage(s, u, t, E.sigApply(u.sig, 'tide.hitScale', atkOf(u) * k.mult * u.pw.ult), { kind: 'big' });
      if (!s.over) undertow(s, t, u.bf.ult);
    },
    light(s, u) {
      const t = lowest(s, u);
      for (const a of sideOf(s, u).units) if (a.lightBy === u.id) { a.lightT = 0; a.lightBy = null; }
      t.lightT = u.ult.secs; t.lightBy = u.id; return t.uid;
    },
    hatch(s, u) { u.hatchT = u.ult.secs; },
    strings(s, u) { // the enemy with the strongest basic attack; its next basic is pulled into its own nearest ally
      const t = enemies(s, u).slice().sort((a, b) => atkOf(b) - atkOf(a) || a.slot - b.slot)[0]; if (!t) return;
      for (const x of enemies(s, u)) if (x.strBy === u.uid) { x.strT = 0; x.strBy = null; }
      t.strT = E.sigApply(u.sig, 'strings.duration', u.ult.secs); t.strBy = u.uid; return t.uid;
    },
    rally(s, u) { allies(s, u).forEach(a => { if (a !== u) a.energy = Math.min(100, a.energy + 35 * u.bf.ult); a.buffT = E.sigApply(u.sig, 'rally.attackBuffDuration', 5); a.rallyUp = 0.15 * u.bf.ult; }); },
  };

  // ---- Green and blue skills (engine.js SKILLS, relative to the caster's team) ---------------------
  const SKILLS = {
    ironhide: { cast(s, u, k, P, F) { u.armorUpT = k.secs; u.armorUp = k.up * F; gainEnergy(s, u, k.energy * F); } },
    skullbash: { cast(s, u, k, P, F) { const t = target(s, u); damage(s, u, t, atkOf(u) * k.mult * P, { kind: 'skill' }); if (t && t.alive) t.weaken = Math.min(capOf(s, 'weaken'), k.weaken * F); } },
    hexward: { ready: (s, u) => allies(s, u).some(a => a.hp / a.maxHp < 0.9), cast(s, u, k, P) { const t = lowest(s, u); shieldOn(s, u, t, round(u.maxHp * k.pct * P), k.secs); } },
    sanctuary: { ready: () => false, cast(s, u, k, P, F) { allies(s, u).forEach(a => { a.mdefUpT = k.secs; a.mdefUp = k.up * F; }); } },
    ringing: { cast(s, u, k, P) { damage(s, u, target(s, u), atkOf(u) * k.mult * P, { kind: 'skill', canCrit: true }); } },
    temper: { cast(s, u, k, P, F) { heal(s, u, u, u.maxHp * k.pct * P); u.temperT = k.secs; u.temperUp = k.up * F; } },
    feint: { cast(s, u, k) { u.sureCrits = k.count; } },
    lunge: { ready: () => false, cast(s, u, k, P) { damage(s, u, target(s, u), atkOf(u) * k.mult * P, { kind: 'skill', canCrit: true }); } },
    split: { cast(s, u, k, P) { hits(s, u, k.count, atkOf(u) * k.mult * P, { kind: 'skill', canCrit: true }); } },
    piercer: { cast(s, u, k, P) { damage(s, u, target(s, u), E.sigApply(u.sig, 'piercer.damageScale', atkOf(u) * k.mult * P), { kind: 'skill', ignore: k.ignore, canCrit: true }); } },
    unblink: { cast(s, u, k, P, F) { const t = target(s, u); if (t) { t.shredT = k.secs; t.shred = Math.min(capOf(s, 'shred'), k.down * F); } } },
    blink: { ready: () => false, cast(s, u, k, P, F) { const t = target(s, u); if (t) t.stunT = Math.max(t.stunT, k.stun * F * ctlMult(t)); } },
    remedy: { ready: (s, u) => allies(s, u).some(a => a.hp / a.maxHp < 0.8), cast(s, u, k, P) { heal(s, u, lowest(s, u), u.st.matk * k.mult * P); } },
    rain: { ready: () => false, cast(s, u, k, P) { allies(s, u).forEach(a => heal(s, u, a, u.st.matk * k.mult * P)); } },
    drumroll: { cast(s, u, k, P, F) { const t = allies(s, u).filter(a => a !== u && a.energy < 100).sort((a, b) => b.energy - a.energy)[0]; if (t) gainEnergy(s, t, k.energy * F); } },
    riptide: {
      cast(s, u, k, P, F) {
        for (let i = 0; i < k.pulses; i++) later(s, i * k.gap, () => {
          if (!u.alive) return; const t = target(s, u); if (!t) return;
          damage(s, u, t, atkOf(u) * k.mult * P, { kind: 'skill' });
          if (i === k.pulses - 1 && !s.over) undertow(s, t, F);
        });
      },
    },
    coral: {
      cast(s, u, k) {
        const al = allies(s, u), t = al.find(a => a.tauntT > 0) || al.filter(a => a.row === al[0].row).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (t.coral > 0) shatterCoral(s, t);
        if (!t.alive || s.over) return;
        t.coral = k.hits; t.coralT = k.secs; t.coralBy = u.id;
      },
    },
    rhythm: { cast(s, u, k, P, F) { allies(s, u).forEach(a => { a.hasteT = k.secs; a.haste = k.up * F; }); } },
    warmglow: { ready: (s, u) => allies(s, u).some(a => a.hp / a.maxHp < 0.8), cast(s, u, k, P) { heal(s, u, lowest(s, u), u.st.matk * k.mult * P); } },
    beaconward: {
      cast(s, u, k, P) { const al = allies(s, u), back = al.filter(a => a.row === 'back'), pool = back.length ? back : al;
        const t = pool.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; shieldOn(s, u, t, round(u.maxHp * k.pct * P), k.secs); },
    },
    braceup: { cast(s, u, k, P, F) { u.armorUpT = k.secs; u.armorUp = k.up * F; } },
    hatchslam: { cast(s, u, k, P, F) { const t = target(s, u); if (!t) return; damage(s, u, t, atkOf(u) * k.mult * P, { kind: 'skill' }); if (t.alive) t.weaken = Math.max(t.weaken, Math.min(capOf(s, 'weaken'), k.weaken * F)); } },
    tangledthread: { cast(s, u, k, P, F) { const t = target(s, u); if (!t) return; t.tangleT = k.secs; t.tangle = Math.min(capOf(s, 'shred'), k.down * F); } },
    curtaincall: {
      cast(s, u, k, P) { const t = target(s, u); if (!t) return; damage(s, u, t, atkOf(u) * k.mult * P, { kind: 'skill' });
        if (t.alive && !(t.curtainT > 0) && !(t.threadT > 0)) { t.curtainT = k.secs; t.curtainDelay = +(k.delay * ctlMult(t)).toFixed(2); } },
    },
  };

  function skillStep(s, u, dt) {
    for (const tier of ['green', 'blue']) {
      const k = u[tier]; if (!k) continue;
      const def = SKILLS[k.key];
      if (u.cd[tier] > 0) { u.cd[tier] -= dt; continue; }
      if (def.ready && !def.ready(s, u, k)) { u.held[tier] += dt; if (u.held[tier] < (k.hold || 0)) continue; }
      u.held[tier] = 0; u.cd[tier] = k.cd;
      sideOf(s, u).stats[u.uid].skills++;
      emit(s, { type: 'skill', source: u.uid, tier, key: k.key, name: k.name });
      def.cast(s, u, k, u.pw[tier], u.bf[tier]);
      if (s.over || !u.alive) return;
    }
  }
  // The auto policy, identical for both teams: damage and tempo ults go when ready; heals and shields wait until
  // someone is hurt; Pull the Strings needs an enemy standing.
  function autoUlts(s, side) {
    const al = living(s, side), avg = al.reduce((a, x) => a + x.hp / x.maxHp, 0) / Math.max(1, al.length);
    for (const u of al) {
      if (s.over || u.energy < 100 || u.stunT > 0) continue;
      const k = u.ult.key;
      if ((k === 'mend' || k === 'barrier' || k === 'light') && !(avg < 0.8 || al.some(a => a.hp / a.maxHp < 0.5))) continue;
      if (k === 'strings' && !enemies(s, u).length) continue;
      u.energy = 0; sideOf(s, u).stats[u.uid].ults++;
      const ev = { type: 'ult', source: u.uid, name: u.ult.name }; emit(s, ev);
      const t = ULTS[k](s, u); if (t) ev.target = t;
    }
  }
  function unitStep(s, u, dt) {
    for (const k of ['hexT', 'shredT', 'stunT', 'underT', 'slowT', 'tideT', 'tauntT', 'buffT', 'armorUpT', 'mdefUpT', 'temperT', 'hasteT']) if (u[k] > 0) u[k] = Math.max(0, u[k] - dt);
    if (u.strT > 0) { u.strT -= dt; if (u.strT <= 0) { u.strT = 0; u.strBy = null; } }
    if (u.threadT > 0) u.threadT = Math.max(0, u.threadT - dt);
    if (u.tangleT > 0) { u.tangleT -= dt; if (u.tangleT <= 0) { u.tangleT = 0; u.tangle = 0; } }
    if (u.curtainT > 0) { u.curtainT -= dt; if (u.curtainT <= 0) { u.curtainT = 0; u.curtainDelay = 0; } }
    if (u.shieldT > 0) { u.shieldT -= dt; if (u.shieldT <= 0) u.shield = 0; }
    if (u.hatchT > 0) u.hatchT = Math.max(0, u.hatchT - dt);
    if (u.lightT > 0) { u.lightT -= dt; if (u.lightT <= 0) lightExpired(s, u); }
    if (u.coral > 0) { u.coralT -= dt; if (u.coralT <= 0) { shatterCoral(s, u); if (s.over) return; } }
    if (u.stunT > 0) return; // stunned: no skills, no swing
    skillStep(s, u, dt);
    if (s.over || !u.alive) return;
    u.atkTimer -= dt * (u.hasteT > 0 ? 1 + u.haste : 1) * (u.slowT > 0 ? 1 - u.slow : 1) * (u.threadT > 0 ? 1 - u.threadSlow : 1);
    if (u.atkTimer > 0) return;
    if (u.curtainT > 0) { const d = u.threadT > 0 ? 0 : u.curtainDelay; u.curtainT = 0; u.curtainDelay = 0; if (d > 0) { u.atkTimer += d; return; } }
    u.atkTimer += u.aspd; u.threadT = 0;
    const t = target(s, u); if (!t) return;
    const raw = atkOf(u) * (u.gray.mult || 1) * u.pw.gray * (1 - u.weaken); u.weaken = 0;
    if (u.strT > 0) { // Pull the Strings: this basic lands on the attacker's own nearest ally instead
      const by = s.sides[1 - u.side].units.find(x => x.uid === u.strBy);
      const to = allies(s, u).filter(x => x !== u).sort((a, b) => Math.abs(a.slot - u.slot) - Math.abs(b.slot - u.slot) || a.slot - b.slot)[0];
      u.strT = 0; u.strBy = null;
      if (to && by) {
        emit(s, { type: 'attack', source: u.uid, target: to.uid, forced: true });
        damage(s, u, to, raw * by.ult.mult, { type: u.dmg, kind: 'forced', byFoe: true, noDodge: true, creditTo: by, bonus: true });
        if (u.alive && by.passive && by.passive.key === 'loosethread') { u.threadT = by.passive.secs; u.threadSlow = by.passive.slow; }
        return;
      }
    }
    emit(s, { type: 'attack', source: u.uid, target: t.uid });
    damage(s, u, t, raw, { canCrit: true, basic: true, single: true, kind: 'hit' });
    if (s.over) return;
    gainEnergy(s, u, s.data.rules.energyPerAttack);
    if (u.healsOnAttack) heal(s, u, lowest(s, u), u.st.matk * u.healsOnAttack * u.pw.gray);
  }
  // One fixed tick. Sides alternate who acts first each tick, so neither gets a standing first-strike edge.
  function stepMatch(s) {
    if (s.over) return;
    s.time = +(s.time + DT).toFixed(6); s.tick++;
    if (s.later.length) {
      const due = s.later.filter(x => x.at <= s.time + 1e-9);
      if (due.length) { s.later = s.later.filter(x => x.at > s.time + 1e-9); for (const x of due) { x.run(); if (s.over) return; } }
    }
    const order = s.tick % 2 ? [0, 1] : [1, 0];
    for (const side of order) for (const u of s.sides[side].units) { if (!u.alive) continue; unitStep(s, u, DT); if (s.over) return; }
    for (const side of order) { autoUlts(s, side); if (s.over) return; }
    if (s.time >= s.maxSecs - 1e-9) finish(s, 'draw', 'timeout');
  }
  function simulate(opts) {
    const s = createMatch(opts);
    while (!s.over) stepMatch(s);
    return s;
  }
  const summary = s => ({ winner: s.winner, endReason: s.endReason, secs: +s.time.toFixed(2),
    attack: s.sides[0].units.map(u => ({ id: u.id, hp: u.hp, maxHp: u.maxHp, alive: u.alive })),
    defense: s.sides[1].units.map(u => ({ id: u.id, hp: u.hp, maxHp: u.maxHp, alive: u.alive })) });

  // ---- Practice rivals: static NPC squads, stable ids, versioned. Grouped in sets for Refresh Rivals. ----
  // level/skill/prestige apply to all five. Names are the squad's, not invented players.
  const R = (id, name, level, lineup, palId, palBond) => ({ id, version: 1, name, level, skill: 1, prestige: 1, palId, palBond: palBond || null,
    lineup: lineup.map(x => { const [h, r] = x.split('@'); return { id: h, row: { F: 'front', M: 'middle', B: 'back' }[r] }; }) });
  // Ordered easiest first: set 1 is Lv 1 with the squads that win least in mirror tests, set 3 is Lv 5 with the most.
  const PRACTICE_SETS = [
    [R('pr-lantern-line', 'Lantern Line', 1, ['dockjaw@F', 'taunt@F', 'archer@M', 'drummer@M', 'healer@B'], 'jakob', 'archer'),
     R('pr-velvet-knives', 'Velvet Knives', 1, ['warden@F', 'duelist@M', 'alice@M', 'hexer@B', 'wickett@B'], 'spark'),
     R('pr-tidebreakers', 'Tidebreakers', 1, ['anvil@F', 'warden@M', 'mage@M', 'archer@B', 'healer@B'], 'sizzle', 'mage')],
    [R('pr-hexfire-pact', 'Hexfire Pact', 3, ['taunt@F', 'duelist@M', 'alice@M', 'hexer@B', 'drummer@B'], 'jakob', 'duelist'),
     R('pr-dock-patrol', 'Dock Patrol', 3, ['warden@F', 'dockjaw@F', 'alice@M', 'mage@M', 'wickett@B'], 'spark'),
     R('pr-ironbell', 'Ironbell Line', 3, ['dockjaw@F', 'anvil@F', 'drummer@M', 'wickett@B', 'archer@B'], 'guard')],
    [R('pr-last-drumline', 'Last Drumline', 5, ['anvil@F', 'warden@F', 'drummer@M', 'hexer@B', 'healer@B'], 'sizzle', 'warden'),
     R('pr-stormwall', 'Stormwall', 5, ['taunt@F', 'dockjaw@F', 'mage@M', 'healer@B', 'archer@B'], 'guard'),
     R('pr-bronze-watch', 'Bronze Watch', 5, ['taunt@F', 'anvil@F', 'duelist@M', 'hexer@B', 'healer@B'], 'guard')],
  ];
  // A rival's fight inputs: every hero at the rival's level, skill level and Prestige; no glyphs; Pal level 1.
  function rivalTeam(r) {
    const levels = {}, gear = {}, skillLevels = {};
    r.lineup.forEach(p => { levels[p.id] = r.level; gear[p.id] = { prestige: r.prestige, slots: {} }; skillLevels[p.id] = { gray: r.skill, green: r.skill, blue: r.skill, ult: r.skill }; });
    return { lineup: clone(r.lineup), palId: r.palId, palBond: r.palBond, levels, gear, glyphs: {}, skillLevels, souls: null, palLevels: {} };
  }
  // The opponent source. A server-backed source would offer the same shape (mode, list, get), with rank/attempts.
  const PRACTICE = {
    mode: 'practice',
    sets: PRACTICE_SETS.length,
    list(save) { const a = arenaOf(save); return PRACTICE_SETS[a.set % PRACTICE_SETS.length].map(clone); },
    get(id) { for (const set of PRACTICE_SETS) { const r = set.find(x => x.id === id); if (r) return clone(r); } return null; },
    teamOf: r => rivalTeam(r),
  };

  // ---- Save: save.arena = { v, defense, attack, set, seq, pending, log } -----------------------------------
  // defense / attack: { lineup: [{id,row}], palId, palBond } (separate copies; Story and Rift squads are not touched)
  const fresh = () => ({ v: V, defense: null, attack: null, set: 0, seq: 0, pending: null, log: [] });
  const teamShape = t => t && Array.isArray(t.lineup) ? { lineup: t.lineup.map(p => ({ id: String(p.id), row: String(p.row) })), palId: String(t.palId || ''), palBond: t.palBond ? String(t.palBond) : null } : null;
  function normalize(save) {
    const a = save && save.arena && typeof save.arena === 'object' ? save.arena : {};
    const out = fresh();
    out.defense = teamShape(a.defense); out.attack = teamShape(a.attack);
    out.set = Number.isInteger(a.set) && a.set >= 0 ? a.set % PRACTICE_SETS.length : 0;
    out.seq = Number.isInteger(a.seq) && a.seq >= 0 ? a.seq : 0;
    out.pending = a.pending && typeof a.pending === 'object' && a.pending.id ? a.pending : null;
    out.log = Array.isArray(a.log) ? a.log.filter(x => x && x.id).slice(0, LOG_MAX) : [];
    return Object.assign({}, save, { arena: out });
  }
  const arenaOf = save => normalize(save).arena;

  // A team the player can field: the normal lineup rules, every hero unlocked, and a bonded Pal's hero in the team.
  function checkTeam(save, t, data) {
    data = data || DEFAULT_DATA;
    if (!t || !Array.isArray(t.lineup)) return { ok: false, errors: ['No team yet.'] };
    const v = E.validateLineup(t.lineup, t.palId, data), errors = v.errors.slice();
    const locked = SF.lockedIn(save, t.lineup, data);
    if (locked.length) errors.push(`${locked.map(id => E.nameOf(data.heroes.find(h => h.id === id) || { name: id })).join(', ')} ${locked.length === 1 ? 'is' : 'are'} locked.`);
    const pal = data.pals.find(p => p.id === t.palId);
    if (pal && pal.bond && t.palBond && !t.lineup.some(p => p.id === t.palBond)) errors.push(`${E.nameOf(pal)}'s bonded hero isn't in the team.`);
    return { ok: !errors.length, errors };
  }
  // The player's fight inputs for a team, read from the save exactly as Story/Rift read them (createBattle opts).
  function playerTeam(save, t, data) {
    data = data || DEFAULT_DATA;
    const ids = t.lineup.map(p => p.id), pick = o => { const r = {}; ids.forEach(id => { if (o && o[id] != null) r[id] = clone(o[id]); }); return r; };
    const st = SF.soulsOf(save, data).stars;
    return { lineup: clone(t.lineup), palId: t.palId, palBond: t.palBond || null,
      levels: pick(P.levelsOf(save)), gear: pick(P.gearAll(save)), glyphs: pick(P.glyphsAll(save, data)), skillLevels: pick(P.skillLevelsOf(save)),
      souls: { stars: pick(st), bonusPerStar: (SR.previewTuning && SR.previewTuning.soulStatBonusPerStar) || 0 }, palLevels: pick(P.palLevelsOf(save, data)) };
  }
  const stale = (a, opts) => opts && opts.expectSeq != null && opts.expectSeq !== a.seq;

  // Save Defense: the only way the defense changes. Stores its own copy.
  function saveDefense(save, team, opts) {
    const data = (opts && opts.data) || DEFAULT_DATA, s0 = normalize(save), a = s0.arena;
    if (stale(a, opts)) return { ok: false, reason: 'stale', save: s0 };
    const t = teamShape(team), c = checkTeam(s0, t, data);
    if (!c.ok) return { ok: false, reason: 'invalid', errors: c.errors, save: s0 };
    const next = clone(s0); next.arena.defense = t; next.arena.seq++;
    return { ok: true, save: next };
  }
  function refreshRivals(save, opts) {
    const s0 = normalize(save), a = s0.arena;
    if (stale(a, opts)) return { ok: false, reason: 'stale', save: s0 };
    if (a.pending) return { ok: false, reason: 'pending', save: s0 };
    const next = clone(s0); next.arena.set = (a.set + 1) % PRACTICE_SETS.length; next.arena.seq++;
    return { ok: true, save: next };
  }
  // Start Battle: binds to the exact rival id + version shown, checks the team, snapshots both sides' fight inputs,
  // and records a pending match. Remembers the attack team (a copy). Nothing else in the save changes.
  function startMatch(save, req, opts) {
    const data = (opts && opts.data) || DEFAULT_DATA, src = (opts && opts.source) || PRACTICE, s0 = normalize(save), a = s0.arena;
    if (stale(a, req)) return { ok: false, reason: 'stale', save: s0 };
    if (a.pending) return { ok: false, reason: 'pending', save: s0 };
    const r = src.get(req.rivalId);
    if (!r || !src.list(s0).some(x => x.id === r.id)) return { ok: false, reason: 'no-rival', save: s0 };
    if (r.version !== req.version) return { ok: false, reason: 'rival-changed', save: s0, rival: r };
    const t = teamShape(req.team), c = checkTeam(s0, t, data);
    if (!c.ok) return { ok: false, reason: 'invalid', errors: c.errors, save: s0 };
    const seed = (req.seed >>> 0) || 1;
    const match = { id: `m${a.seq + 1}-${seed.toString(36)}`, rivalId: r.id, version: r.version, rivalName: r.name, seed,
      attack: playerTeam(s0, t, data), defense: src.teamOf(r), at: req.at || 0 };
    const next = clone(s0); next.arena.pending = match; next.arena.attack = t; next.arena.seq++;
    return { ok: true, save: next, match: clone(match) };
  }
  const matchOpts = (m, data) => ({ data, seed: m.seed, attack: m.attack, defense: m.defense });
  // Settle: replays the pending match from its own snapshot (the outcome is computed, never reported by the UI) and
  // logs it once. A second settle of the same id, or of an id that isn't pending, is refused.
  function settle(save, matchId, opts) {
    const data = (opts && opts.data) || DEFAULT_DATA, s0 = normalize(save), a = s0.arena;
    if (!a.pending || a.pending.id !== matchId) return { ok: false, reason: 'not-pending', save: s0 };
    const m = a.pending, res = summary(simulate(matchOpts(m, data)));
    const entry = { id: m.id, rivalId: m.rivalId, rivalName: m.rivalName, version: m.version, result: res.winner === 'attack' ? 'win' : res.winner === 'defense' ? 'loss' : 'draw',
      secs: res.secs, team: m.attack.lineup.map(p => p.id), foes: m.defense.lineup.map(p => p.id), at: (opts && opts.at) || m.at || 0, mode: 'practice', side: 'attack' };
    const next = clone(s0); next.arena.pending = null; next.arena.log = [entry, ...a.log].slice(0, LOG_MAX); next.arena.seq++;
    return { ok: true, save: next, entry, result: res };
  }

  const api = { V, DT, MAX_SECS, NOT_IN_ARENA, PRACTICE, PRACTICE_SETS, createMatch, stepMatch, simulate, summary, matchOpts,
    normalize, arenaOf, checkTeam, playerTeam, rivalTeam, saveDefense, refreshRivals, startMatch, settle, ULTS, SKILLS };
  if (NODE) module.exports = api; else root.HU_ARENA = api;
})(typeof window !== 'undefined' ? window : globalThis);
