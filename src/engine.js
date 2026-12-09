// Heros Unite combat engine. Pure rules: no DOM, no timers, no storage.
// Runs in the browser (window.HU_ENGINE) and in Node (require) for tests and balance sims.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;

  // ---- Seeded RNG: same seed, same fight -------------------------------------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const nameOf = x => (x && (x.name || x.label)) || '?';
  const round = Math.round;
  const fmt = n => round(n).toLocaleString('en-US');
  const sec = t => t.toFixed(1) + 's';

  // ---- Lineup validation ------------------------------------------------------
  // lineup: [{ id: 'taunt', row: 'front' }, ...]
  function validateLineup(lineup, palId, data) {
    data = data || DEFAULT_DATA;
    const R = data.rules, errors = [];
    if (!Array.isArray(lineup)) return { ok: false, errors: ['No lineup.'] };
    if (lineup.length !== R.squadSize) errors.push(`Pick exactly ${R.squadSize} heroes (you have ${lineup.length}).`);
    const seen = new Set(), counts = {};
    for (const p of lineup) {
      const h = data.heroes.find(x => x.id === (p && p.id));
      if (!h) { errors.push(`Unknown hero "${p && p.id}".`); continue; }
      if (seen.has(h.id)) errors.push(`${nameOf(h)} is in the squad twice.`);
      seen.add(h.id);
      if (!R.rows.includes(p.row)) errors.push(`${nameOf(h)} has no row.`);
      else if (!h.rows.includes(p.row)) errors.push(`${nameOf(h)} can't stand in the ${p.row} row.`);
      counts[p.row] = (counts[p.row] || 0) + 1;
    }
    for (const r of R.rows) if ((counts[r] || 0) > R.rowCap) errors.push(`The ${r} row holds at most ${R.rowCap}.`);
    if (!data.pals.some(p => p.id === palId)) errors.push('Pick a pal.');
    return { ok: errors.length === 0, errors };
  }

  // Front to back, keeping pick order inside a row. This order is also hotkeys 1-5.
  function formationOrder(lineup, data) {
    const rows = (data || DEFAULT_DATA).rules.rows;
    return lineup.map((p, i) => ({ p, i })).sort((a, b) => rows.indexOf(a.p.row) - rows.indexOf(b.p.row) || a.i - b.i).map(x => x.p);
  }

  function lineupKey(lineup, palId, data) {
    return formationOrder(lineup, data).map(p => p.id + '@' + p.row).join(',') + '|' + palId;
  }

  // ---- Battle setup ------------------------------------------------------------
  function createBattle(opts) {
    const data = opts.data || DEFAULT_DATA;
    const v = validateLineup(opts.lineup, opts.palId, data);
    if (!v.ok) throw new Error('Invalid lineup: ' + v.errors.join(' '));
    const seed = opts.seed != null ? opts.seed >>> 0 : (Math.random() * 2 ** 31) >>> 0;
    const rng = mulberry32(seed);
    const pal = data.pals.find(p => p.id === opts.palId);
    const levels = opts.levels || {};
    const L = data.levels;

    const heroes = formationOrder(opts.lineup, data).map((p, slot) => {
      const d = data.heroes.find(h => h.id === p.id);
      const lvl = Math.max(1, Math.min(L.max, levels[d.id] || 1));
      const m = 1 + L.statPerLevel * (lvl - 1);
      const maxHp = round(d.hp * m * (1 + pal.hpBonus));
      return {
        id: d.id, slot, row: p.row, name: nameOf(d), level: lvl, ult: d.ult,
        maxHp, hp: maxHp, atk: round(d.atk * m), armor: d.def, aspd: d.aspd, healsOnAttack: d.healsOnAttack || 0,
        atkTimer: d.aspd * (0.3 + rng() * 0.7), energy: 0,
        shield: 0, shieldT: 0, burnT: 0, burnDps: 0, tauntT: 0, buffT: 0, alive: true,
      };
    });

    const B = data.boss;
    const boss = {
      id: 'boss', name: nameOf(B), maxHp: B.hp, hp: B.hp, atk: B.atk, armor: B.def, aspd: B.aspd,
      atkTimer: 1.5, staggerT: 0, hexT: 0, ward: null, mark: null, enraged: false,
    };

    const stats = {};
    heroes.forEach(h => { stats[h.id] = { dmg: 0, heal: 0, shield: 0, ults: 0 }; });

    return {
      data, seed, rng, pal, palUsed: false, time: 0, heroes, boss, stats,
      nextWard: 0, nextMark: 0, events: [], timeline: [], over: false, winner: null, endReason: null,
    };
  }

  // ---- Helpers -------------------------------------------------------------------
  const living = s => s.heroes.filter(h => h.alive);
  const emit = (s, e) => { e.t = s.time; s.events.push(e); };
  const note = (s, type, text, extra) => { s.timeline.push(Object.assign({ t: s.time, type, text }, extra || {})); };
  const has = (s, id) => s.heroes.some(h => h.id === id);
  const heroLabel = (s, id) => nameOf(s.data.heroes.find(h => h.id === id));

  function finish(s, winner, reason) {
    if (s.over) return;
    s.over = true; s.winner = winner; s.endReason = reason;
    note(s, 'end', winner === 'heroes' ? 'Boss defeated.' : 'Squad defeated.');
  }

  function gainEnergy(s, h, n) {
    if (h.alive) h.energy = Math.min(100, h.energy + n * (1 + s.pal.energyBonus));
  }

  function damageBoss(s, h, raw, o) {
    const b = s.boss, R = s.data.rules, W = s.data.boss.ward;
    if (s.over) return;
    o = o || {};
    let amt = raw * (1 - R.variance + s.rng() * 2 * R.variance);
    let crit = false;
    if (o.canCrit && s.rng() < (o.critChance != null ? o.critChance : R.critChance)) { amt *= R.critMult; crit = true; }
    amt *= 1 - b.armor;
    if (b.hexT > 0) amt *= 1 + s.data.tuning.hexVuln;
    if (b.staggerT > 0) amt *= 1 + W.staggerVuln;
    amt = round(amt);
    let toBoss = amt;
    if (b.ward) {
      const wm = o.wardMult || 1;
      const hit = round(amt * wm);
      const absorbed = Math.min(b.ward.hp, hit);
      b.ward.hp -= absorbed;
      toBoss = Math.max(0, round(amt - absorbed / wm));
      s.stats[h.id].dmg += absorbed;
      emit(s, { type: 'dmg', target: 'boss', amount: absorbed, crit, kind: 'ward' });
      if (b.ward.hp <= 0) breakWard(s);
    }
    if (toBoss > 0) {
      const lost = Math.min(b.hp, toBoss);
      b.hp -= lost;
      s.stats[h.id].dmg += lost;
      emit(s, { type: 'dmg', target: 'boss', amount: lost, crit, kind: o.kind || 'hit' });
      if (b.hp <= 0) finish(s, 'heroes', 'boss-dead');
    }
  }

  function damageHero(s, h, raw, o) {
    if (!h.alive || s.over) return { lost: 0, absorbed: 0 };
    o = o || {};
    const R = s.data.rules;
    let amt = o.exact ? raw : raw * (1 - R.variance + s.rng() * 2 * R.variance);
    const armor = h.armor;
    if (!o.pierce) amt *= 1 - armor;
    amt = round(amt);
    const absorbed = Math.min(h.shield, amt);
    h.shield -= absorbed;
    const lost = Math.min(h.hp, amt - absorbed);
    h.hp -= lost;
    gainEnergy(s, h, (lost / h.maxHp) * R.energyPerHpLost);
    emit(s, { type: 'dmg', target: h.id, amount: lost, absorbed, kind: o.kind || 'hit' });
    if (h.hp <= 0) killHero(s, h, o.kind);
    else guardPalCheck(s, h);
    return { lost, absorbed };
  }

  function guardPalCheck(s, h) {
    if (s.pal.id !== 'guard' || s.palUsed || !h.alive || h.hp / h.maxHp >= 0.3) return;
    s.palUsed = true;
    const amt = round(h.maxHp * 0.25);
    h.shield = Math.max(h.shield, amt); h.shieldT = Math.max(h.shieldT, 5);
    emit(s, { type: 'pal', target: h.id, text: nameOf(s.pal) + ' shields ' + h.name });
    note(s, 'pal', `${nameOf(s.pal)} shielded ${h.name} for ${fmt(amt)} at low HP.`, { good: true });
  }

  function healHero(s, src, h, amt) {
    if (!h.alive) return;
    if (h.burnT > 0) amt *= 0.5; // Rift Burn halves healing: cleanse it
    const got = round(Math.min(h.maxHp - h.hp, amt));
    if (got <= 0) return;
    h.hp += got;
    s.stats[src.id].heal += got;
    emit(s, { type: 'heal', target: h.id, amount: got });
  }

  function killHero(s, h, cause) {
    h.alive = false; h.hp = 0; h.energy = 0; h.shield = 0; h.burnT = 0; h.tauntT = 0;
    emit(s, { type: 'death', target: h.id });
    if (cause !== 'slam') note(s, 'death', `${h.name} went down.`, { hero: h.id, cause });
    if (s.boss.mark && s.boss.mark.target === h.id) s.boss.mark = null;
    if (living(s).length === 0) finish(s, 'boss', 'wipe');
  }

  // ---- Ultimates -----------------------------------------------------------------
  const ULTS = {
    taunt(s, h) {
      h.tauntT = 4;
      const m = s.boss.mark;
      if (m && m.target !== h.id) {
        const from = s.heroes.find(x => x.id === m.target);
        m.target = h.id;
        note(s, 'mark-moved', `${h.name} taunted and pulled the mark off ${from ? from.name : 'an ally'}.`, { good: true });
      }
    },
    barrier(s, h) {
      const amt = round(h.maxHp * 0.3);
      living(s).forEach(a => { a.shield = Math.max(a.shield, amt); a.shieldT = Math.max(a.shieldT, 3); s.stats[h.id].shield += amt; });
    },
    smash(s, h) { damageBoss(s, h, h.atk * 4 * atkMult(h), { wardMult: 1.5, kind: 'big' }); },
    flurry(s, h) { for (let i = 0; i < 3; i++) damageBoss(s, h, h.atk * 1.6 * atkMult(h), { canCrit: true, critChance: 0.5, kind: 'big' }); },
    volley(s, h) { for (let i = 0; i < 5; i++) damageBoss(s, h, h.atk * 0.9 * atkMult(h), { kind: 'big' }); },
    hex(s, h) { damageBoss(s, h, h.atk * 1.5 * atkMult(h), { kind: 'big' }); s.boss.hexT = s.data.tuning.hexSecs; },
    mend(s, h) { living(s).forEach(a => { a.burnT = 0; healHero(s, h, a, a.maxHp * 0.25); }); },
    rally(s, h) {
      living(s).forEach(a => { if (a !== h) a.energy = Math.min(100, a.energy + 35); a.buffT = 5; });
    },
  };
  const atkMult = h => (h.buffT > 0 ? 1.15 : 1);

  // Player (or auto) action. Never throws: returns { ok, reason }.
  function useUlt(s, slot) {
    if (s.over) return { ok: false, reason: 'battle-over' };
    const h = s.heroes[slot];
    if (!h) return { ok: false, reason: 'no-such-hero' };
    if (!h.alive) return { ok: false, reason: 'hero-down' };
    if (h.energy < 100) return { ok: false, reason: 'not-enough-energy' };
    h.energy = 0;
    s.stats[h.id].ults++;
    emit(s, { type: 'ult', source: h.id, text: `${h.name}: ${h.ult.name}` });
    ULTS[h.ult.key](s, h);
    return { ok: true };
  }

  // ---- Boss mechanics --------------------------------------------------------------
  function startWard(s) {
    const W = s.data.boss.ward;
    s.boss.ward = { hp: W.amount, max: W.amount, left: W.duration, total: W.duration };
    emit(s, { type: 'fx', fx: 'ward-up' });
    note(s, 'ward-up', 'Rift Ward went up.');
    if (s.pal.id === 'spark') living(s).forEach(h => { h.energy = Math.min(100, h.energy + 20); });
  }

  function breakWard(s) {
    const W = s.data.boss.ward, w = s.boss.ward;
    s.boss.ward = null;
    s.boss.staggerT = W.staggerSecs;
    emit(s, { type: 'fx', fx: 'ward-break' });
    note(s, 'ward-broken', `Broke Rift Ward with ${sec(w.left)} to spare. Boss staggered.`, { good: true, spare: w.left });
  }

  function burstWard(s) {
    const W = s.data.boss.ward, w = s.boss.ward;
    s.boss.ward = null;
    const held = living(s).filter(h => h.energy >= 100 && ['smash', 'flurry', 'hex', 'volley', 'rally'].includes(h.ult.key)).map(h => h.name);
    let total = 0;
    emit(s, { type: 'fx', fx: 'ward-burst' });
    for (const h of living(s)) {
      total += damageHero(s, h, W.blastDmg, { kind: 'blast' }).lost;
      if (h.alive) { h.burnT = W.burnSecs; h.burnDps = W.burnDps; }
    }
    emit(s, { type: 'warn', text: 'Rift Ward exploded!' });
    note(s, 'ward-burst', `Rift Ward exploded for ${fmt(total)} team damage plus Rift Burn. It had ${fmt(w.hp)} shield left.`,
      { bad: true, total, remaining: w.hp, held });
  }

  function startMark(s) {
    const alive = living(s);
    if (!alive.length) return;
    const taunter = alive.find(h => h.tauntT > 0);
    let target = taunter;
    if (!target) {
      let pool = alive.filter(h => h.row !== 'front');
      if (!pool.length) pool = alive;
      target = pool.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0];
    }
    const M = s.data.boss.mark;
    s.boss.mark = { target: target.id, first: target.id, left: M.windup, total: M.windup };
    emit(s, { type: 'fx', fx: 'mark', target: target.id });
    note(s, 'mark', `Boss marked ${target.name}.`);
  }

  function slam(s) {
    const m = s.boss.mark, M = s.data.boss.mark;
    s.boss.mark = null;
    const h = s.heroes.find(x => x.id === m.target);
    if (!h || !h.alive) return;
    const ready = living(s).filter(x => x !== h && x.energy >= 100 && ['taunt', 'barrier', 'mend'].includes(x.ult.key)).map(x => x.name);
    emit(s, { type: 'fx', fx: 'slam', target: h.id });
    const r = damageHero(s, h, M.slamDmg, { kind: 'slam', exact: true });
    const how = m.target !== m.first ? 'taunt' : r.absorbed > 0 ? 'shield' : 'hp';
    if (!h.alive) {
      note(s, 'slam', `Crushing Slam killed ${h.name}.`, { bad: true, killed: true, hero: h.id, ready });
    } else {
      const why = how === 'taunt' ? ' (taunted)' : how === 'shield' ? ` (shield soaked ${fmt(r.absorbed)})` : '';
      note(s, 'slam', `${h.name} survived Crushing Slam${why}.`, { good: true, killed: false, hero: h.id });
    }
  }

  function bossStep(s, dt) {
    const b = s.boss, B = s.data.boss;
    if (b.hexT > 0) b.hexT -= dt;
    if (b.staggerT > 0) b.staggerT -= dt;

    if (s.nextWard < B.ward.times.length && s.time >= B.ward.times[s.nextWard]) { s.nextWard++; startWard(s); }
    if (b.ward) { b.ward.left -= dt; if (b.ward.left <= 0) { burstWard(s); if (s.over) return; } }

    if (s.nextMark < B.mark.times.length && s.time >= B.mark.times[s.nextMark]) { s.nextMark++; startMark(s); }
    if (b.mark) { b.mark.left -= dt; if (b.mark.left <= 0) { slam(s); if (s.over) return; } }

    if (!b.enraged && s.time >= B.enrage.at) {
      b.enraged = true;
      emit(s, { type: 'fx', fx: 'enrage' });
      note(s, 'enrage', `Boss enraged with ${round(100 * b.hp / b.maxHp)}% HP left.`, { bad: true });
    }
    if (b.staggerT > 0) return;
    b.atkTimer -= dt;
    if (b.atkTimer > 0) return;
    b.atkTimer += b.aspd;
    const alive = living(s);
    let target = alive.find(h => h.tauntT > 0);
    if (!target) {
      for (const r of s.data.rules.rows) {
        const inRow = alive.filter(h => h.row === r);
        if (inRow.length) { target = inRow[Math.floor(s.rng() * inRow.length)]; break; }
      }
    }
    const mult = b.enraged ? 1 + B.enrage.atkPerSec * (s.time - B.enrage.at) : 1;
    if (target) { emit(s, { type: 'attack', source: 'boss', target: target.id }); damageHero(s, target, b.atk * mult); }
  }

  // ---- Main step ---------------------------------------------------------------------
  function step(s, dt) {
    if (s.over) return;
    s.time += dt;
    bossStep(s, dt);
    if (s.over) return;
    for (const h of s.heroes) {
      if (!h.alive) continue;
      if (h.burnT > 0) {
        h.burnT -= dt;
        h.hp -= h.burnDps * dt;
        if (h.hp <= 0) { killHero(s, h, 'burn'); if (s.over) return; continue; }
      }
      if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0) h.shield = 0; }
      if (h.tauntT > 0) h.tauntT -= dt;
      if (h.buffT > 0) h.buffT -= dt;
      h.atkTimer -= dt;
      if (h.atkTimer <= 0) {
        h.atkTimer += h.aspd;
        emit(s, { type: 'attack', source: h.id });
        damageBoss(s, h, h.atk * atkMult(h), { canCrit: true });
        if (s.over) return;
        gainEnergy(s, h, s.data.rules.energyPerAttack);
        if (h.healsOnAttack) {
          const low = living(s).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          healHero(s, h, low, h.atk * h.healsOnAttack);
        }
      }
    }
    if (!s.over && s.time >= s.data.rules.maxFightSecs) finish(s, 'boss', 'timeout');
  }

  // ---- Auto ults -------------------------------------------------------------------
  // 'smart' plays the mechanics the way the result screen tells you to. 'basic' mashes.
  function autoUlts(s, skill) {
    skill = skill || s.data.rules.autoSkill;
    if (s.over) return [];
    const fired = [];
    const fire = h => { if (useUlt(s, h.slot).ok) fired.push(h.slot); };
    const ready = living(s).filter(h => h.energy >= 100);
    if (skill === 'basic') { ready.forEach(fire); return fired; }

    const b = s.boss, B = s.data.boss;
    const nextWardAt = B.ward.times[s.nextWard];
    const wardSoon = nextWardAt != null ? nextWardAt - s.time : Infinity;
    const marksLeft = s.nextMark < B.mark.times.length;
    const mark = b.mark;
    const alive = living(s);
    const avg = alive.reduce((a, h) => a + h.hp / h.maxHp, 0) / Math.max(1, alive.length);

    for (const h of ready) {
      switch (h.ult.key) {
        case 'taunt':
          if ((mark && mark.target !== h.id) || (!mark && !marksLeft)) fire(h);
          break;
        case 'barrier': {
          const tgt = mark && s.heroes.find(x => x.id === mark.target);
          if (mark && mark.left <= 1.2 && tgt && tgt.tauntT <= 0) fire(h);
          else if (b.ward && b.ward.left <= 1 && b.ward.hp > 300) fire(h);
          else if (!mark && !marksLeft && !b.ward && wardSoon === Infinity && avg < 0.75) fire(h);
          break;
        }
        case 'mend':
          if (alive.some(x => x.hp / x.maxHp < 0.4) || avg < 0.6 || alive.filter(x => x.burnT > 0).length >= 3) fire(h);
          break;
        default: { // smash, flurry, volley, hex, rally: save for the ward unless there's time to recharge first
          const recharge = 100 / (s.data.rules.energyPerAttack * (1 + s.pal.energyBonus) / h.aspd);
          if (b.ward || b.staggerT > 0 || wardSoon > recharge + 0.5) fire(h);
        }
      }
    }
    return fired;
  }

  // ---- Post-fight report -------------------------------------------------------------
  function analyze(s) {
    const tl = s.timeline.filter(e => e.type !== 'ward-up' && e.type !== 'mark');
    const meter = s.heroes.map(h => Object.assign({ id: h.id, name: h.name }, s.stats[h.id]))
      .sort((a, b) => b.dmg + b.heal + b.shield - (a.dmg + a.heal + a.shield));
    const standing = living(s).length;
    let headline, tip;

    if (s.winner === 'heroes') {
      headline = `Boss down in ${sec(s.time)} with ${standing} of ${s.heroes.length} heroes standing.`;
      const brk = s.timeline.filter(e => e.type === 'ward-broken').sort((a, b) => a.spare - b.spare)[0];
      const save = s.timeline.find(e => e.type === 'mark-moved') || s.timeline.find(e => e.type === 'slam' && !e.killed);
      tip = brk ? `Closest call: ${brk.text.replace('Broke', 'you broke')}` : save ? `Key save: ${save.text}` : 'Clean win. Try a lineup you trust less.';
    } else {
      const fail = s.timeline.find(e => (e.type === 'ward-burst') || (e.type === 'slam' && e.killed));
      const has2 = id => has(s, id);
      if (fail && fail.type === 'ward-burst') {
        headline = `Rift Ward exploded at ${sec(fail.t)}: ${fmt(fail.total)} team damage. It needed ${fmt(fail.remaining)} more damage.`;
        if (fail.held.length) tip = `${fail.held.join(' and ')} had a full ult and held it through the ward.`;
        else if (!has2('anvil')) tip = `${heroLabel(s, 'anvil')}'s ult does +50% to wards. Or save every damage ult until the ward goes up.`;
        else if (s.pal.id !== 'spark') tip = `${nameOf(s.data.pals.find(p => p.id === 'spark'))} gives every hero +20 energy the moment the ward goes up.`;
        else tip = `Fire your damage ults inside the ${s.data.boss.ward.duration}s ward window, not before it. ${heroLabel(s, 'hexer')}'s Evil Eye (+${Math.round(100 * s.data.tuning.hexVuln)}%) stacks with everything.`;
      } else if (fail) {
        const who = s.heroes.find(h => h.id === fail.hero);
        headline = `Crushing Slam killed ${who.name} at ${sec(fail.t)}.`;
        if (fail.ready.length) tip = `${fail.ready.join(' and ')} had a full ult ready during the 2.5s windup and didn't use it.`;
        else if (!has2('taunt')) tip = `${heroLabel(s, 'taunt')}'s ult pulls the mark onto a tank, who shrugs it off.`;
        else if (!has2('warden')) tip = `${heroLabel(s, 'warden')}'s barrier, fired during the windup, soaks most of the slam.`;
        else tip = 'The slam picks the lowest-HP hero in the middle and back rows. Keep them topped up before it lands.';
      } else if (s.boss.enraged || s.endReason === 'timeout') {
        headline = `Out of time: the boss enraged with ${round(100 * s.boss.hp / s.boss.maxHp)}% HP left.`;
        tip = 'Not enough damage. Swap a tank or support for a Duelist or Archer, and burst during staggers (+30% damage).';
      } else {
        const d = s.timeline.find(e => e.type === 'death');
        headline = d ? `${s.heroes.find(h => h.id === d.hero).name} went down at ${sec(d.t)} to steady damage, and it snowballed.` : 'Squad defeated.';
        tip = has(s, 'healer') ? 'Put a second tank in front so the boss splits its hits.' : `Bring ${heroLabel(s, 'healer')}, or a second tank to split the boss's hits.`;
      }
    }
    return { win: s.winner === 'heroes', time: s.time, headline, tip, timeline: tl, meter, standing, bossHpPct: s.boss.hp / s.boss.maxHp };
  }

  const api = { mulberry32, validateLineup, formationOrder, lineupKey, createBattle, step, useUlt, autoUlts, analyze, nameOf, DEFAULT_DATA };
  if (NODE) module.exports = api;
  else root.HU_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
