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

  // ---- Glyphs (assets/glyphs/hero-glyphs.json -> src/glyphs.js) ----------------------------------
  // Each hero has its own four options: three stat glyphs and one signature tied to one named ability.
  // Signature hooks the engine implements: hook -> how the bonus applies and the exact ability it touches.
  // A signature whose hook, tier, key or ability name doesn't match the hero's live ability is inert (available: false).
  const DEFAULT_GLYPHS = NODE ? require('./glyphs.js') : root.HU_GLYPHS;
  const GLYPH_HOOKS = {
    'taunt.duration': { kind: 'add', tier: 'ult', key: 'taunt' },          // + seconds of taunt
    'barrier.amountScale': { kind: 'scale', tier: 'ult', key: 'barrier' }, // x(1 + b) shield amount
    'smash.wardDamageScale': { kind: 'scale', tier: 'ult', key: 'smash' }, // x(1 + b) on the ward multiplier only
    'flurry.fixedCritChance': { kind: 'add', tier: 'ult', key: 'flurry', max: 1 }, // + crit chance of each cut
    'piercer.damageScale': { kind: 'scale', tier: 'blue', key: 'piercer' },
    'hex.duration': { kind: 'add', tier: 'ult', key: 'hex' },              // + seconds of the vulnerability
    'mend.healScale': { kind: 'scale', tier: 'ult', key: 'mend' },
    'rally.attackBuffDuration': { kind: 'add', tier: 'ult', key: 'rally' }, // + seconds of the attack buff; energy untouched
    'tide.hitScale': { kind: 'scale', tier: 'ult', key: 'tide' },          // the direct hit only; Undertow/ward cut untouched
    'light.healScale': { kind: 'scale', tier: 'ult', key: 'light' },       // Keep the Light's triggered heal only (not Spare Wick)
    'hatch.takenCut': { kind: 'sub', tier: 'ult', key: 'hatch', min: 0.5 }, // - share of the transferred hit Dockjaw takes
    'strings.duration': { kind: 'add', tier: 'ult', key: 'strings' },     // + seconds the redirect mark waits; the rules stay
  };
  const FLAT_GLYPH = { apen: 1, mpen: 1, dodge: 1 }; // flat ratings; crit is percentage points; the rest are fractions
  const rankIn = (r, cap) => { r = Math.floor(+r); return r > 0 && isFinite(r) ? Math.min(r, cap) : 0; };
  // A hero's own options, only when its glyph profile's role is the hero's live role (no reclassing, no guessing).
  function glyphProfile(d, G) {
    G = G || DEFAULT_GLYPHS;
    const pr = d && G && G.heroProfiles && G.heroProfiles[d.id];
    if (!pr || pr.role !== d.role) return null;
    const common = pr.common.filter(k => G.common[k]).map(k => Object.assign({ id: k, sig: false, available: true }, G.common[k]));
    const sg = pr.signature, H = sg && GLYPH_HOOKS[sg.hook], ab = H && d[H.tier];
    const sig = sg ? Object.assign({}, sg, { sig: true, tier: H ? H.tier : null, available: !!(ab && ab.key === H.key && ab.name === sg.ability) }) : null;
    return { cap: G.defaults.rankCap, common, sig, options: sig ? common.concat([sig]) : common };
  }
  // The signature bonus a hero takes into battle: { id, hook, bonus } or null (rank 0, inert or not theirs).
  function sigOf(d, ranks, G) {
    const p = glyphProfile(d, G); if (!p || !p.sig || !p.sig.available) return null;
    const r = rankIn((ranks || {})[p.sig.id], p.cap);
    return r ? { id: p.sig.id, hook: p.sig.hook, bonus: Math.round(p.sig.step * r * 1e6) / 1e6 } : null;
  }
  // One formula for battle and the Glyphs tab preview.
  function sigApply(sig, hook, base) {
    if (!sig || sig.hook !== hook || !sig.bonus) return base;
    const H = GLYPH_HOOKS[hook], v = H.kind === 'add' ? base + sig.bonus : H.kind === 'sub' ? base - sig.bonus : base * (1 + sig.bonus);
    return H.max != null ? Math.min(H.max, v) : H.min != null ? Math.max(H.min, v) : v;
  }

  // ---- Relics (assets/relics/relic-rules.json -> src/relics.js) ----------------------------------------
  // Three fixed slots per hero: 1 the hero's own Signature Relic (one part of one real ultimate), 2 a Class Relic (Lore),
  // 3 a Class Relic (Emblem). Slots 2-3 come from the hero's LIVE role, so two heroes of a class share items (ranks are
  // still per hero). A signature whose tier/key/name/hook no longer matches the live ult is inert (available: false).
  // Relics are Story and standalone Rift only: createBattle applies them only when opts.relics is passed.
  const DEFAULT_RELICS = NODE ? require('./relics.js') : root.HU_RELICS;
  // hook -> the one ult part it touches. kind: 'scale' x(1 + b), 'add' +b (seconds or points), 'cut' x(1 - b).
  const RELIC_HOOKS = {
    tauntDirectReduction: { tier: 'ult', key: 'taunt', kind: 'cut' },   // direct hits into the taunting hero, after defense
    barrierDuration: { tier: 'ult', key: 'barrier', kind: 'add' },      // + seconds on Hold the Line's own 3s shield timer
    smashHitScale: { tier: 'ult', key: 'smash', kind: 'scale' },        // Drop the Anvil's single hit
    flurryLastHitScale: { tier: 'ult', key: 'flurry', kind: 'scale' },  // the third cut only
    volleyLastHitScale: { tier: 'ult', key: 'volley', kind: 'scale' },  // the fifth arrow only
    hexVulnerabilityPoints: { tier: 'ult', key: 'hex', kind: 'add' },   // + points of vulnerability, under the hexVuln cap
    healLowestOnceScale: { tier: 'ult', key: 'mend', kind: 'scale' },   // the heal on the lowest-HP% ally at cast
    rallyAttackPoints: { tier: 'ult', key: 'rally', kind: 'add' },      // + points of War Beat's attack buff
    tideWindowDuration: { tier: 'ult', key: 'tide', kind: 'add' },      // + seconds of the tideT window
    lightWindowDuration: { tier: 'ult', key: 'light', kind: 'add' },    // + seconds Keep the Light's mark waits
    hatchWindowDuration: { tier: 'ult', key: 'hatch', kind: 'add' },    // + seconds Hatch Guard's charge waits
    redirectDamagePoints: { tier: 'ult', key: 'strings', kind: 'add' }, // + share of the redirected basic, max 1.0
  };
  const RELIC_STATS = { hp: 1, patk: 1, matk: 1, armor: 1, mdef: 1, apen: 1, mpen: 1, dodge: 1, crit: 1 };
  const RELIC_OPS = { scale: 1, flat: 1, points: 1 };
  const SLOT_KIND = ['signature', 'lore', 'emblem'];
  // A hero's three relic slots: [{ id, name, slot 1-3, kind, icon, unlock, available, ...def }]. null for a hero the
  // manifest doesn't know (no fabricated signature); a slot the manifest can't back is listed as unavailable.
  function relicProfile(d, RD) {
    RD = RD || DEFAULT_RELICS;
    if (!d || !RD || !RD.defaults) return null;
    const lv = RD.defaults.unlockHeroLevels || [], cap = RD.defaults.rankCap;
    const sg = RD.signatures && RD.signatures[d.id], H = sg && RELIC_HOOKS[sg.hook], ab = H && d[H.tier];
    const out = [];
    if (sg) out.push(Object.assign({}, sg, { slot: 1, kind: 'signature', unlock: lv[0], cap,
      available: !!(ab && sg.abilityTier === H.tier && sg.abilityKey === H.key && ab.key === H.key && ab.name === sg.abilityName && +sg.step > 0) }));
    const cls = (RD.classRelics && RD.classRelics[d.role]) || [];
    for (const n of [2, 3]) {
      const c = cls.find(x => x.slot === n);
      if (c) out.push(Object.assign({}, c, { kind: SLOT_KIND[n - 1], unlock: lv[n - 1], cap, role: d.role,
        available: !!(RELIC_STATS[c.stat] && RELIC_OPS[c.operation] && +c.step > 0) }));
    }
    return out.length ? { cap, slots: out } : null;
  }
  // Ranks for one hero, read only against that hero's own available relics (foreign ids, junk and overflow are inert).
  function relicRanksFor(d, ranks, RD) {
    const p = relicProfile(d, RD), out = {}; if (!p || !ranks || typeof ranks !== 'object') return out;
    for (const r of p.slots) { const k = r.available ? rankIn(ranks[r.id], p.cap) : 0; if (k) out[r.id] = k; }
    return out;
  }
  // Class relic stats, once, on the final level/gear/Glyph-adjusted stat: scale x(1 + step x rank), flat + rating,
  // points + step x rank of a probability (crit is stored in percent, so x100). Wearer only.
  function relicStats(d, st, ranks, RD) {
    const p = relicProfile(d, RD), rk = relicRanksFor(d, ranks, RD); if (!p) return st;
    for (const r of p.slots) {
      const n = rk[r.id]; if (!n || r.kind === 'signature' || !(r.stat in st)) continue;
      if (r.operation === 'scale') st[r.stat] = round(st[r.stat] * (1 + r.step * n));
      else if (r.operation === 'flat') st[r.stat] = r.stat === 'crit' ? Math.round((st.crit + r.step * n) * 10) / 10 : round(st[r.stat] + r.step * n);
      else st[r.stat] = r.stat === 'crit' ? Math.round((st.crit + r.step * n * 100) * 100) / 100 : st[r.stat] + r.step * n;
    }
    return st;
  }
  // The signature a hero takes into battle: { id, hook, bonus } or null (rank 0, inert, or not theirs).
  function relicSig(d, ranks, RD) {
    const p = relicProfile(d, RD), sg = p && p.slots.find(x => x.kind === 'signature');
    if (!sg || !sg.available) return null;
    const n = relicRanksFor(d, ranks, RD)[sg.id];
    return n ? { id: sg.id, hook: sg.hook, bonus: Math.round(sg.step * n * 1e6) / 1e6 } : null;
  }
  const relicB = (h, hook) => (h && h.relic && h.relic.hook === hook ? h.relic.bonus : 0);

  // ---- Skins (outworld.js decides who has which skin bonus) ----------------------------------------------
  // skin: { stat, pct } for the hero's equipped skin, or null. Applied once, after every other stat source (the
  // "pre-skin" stats), before Pal and in-fight buffs. Only Story, the standalone Rift and Outworld pass skins.
  const SKIN_STATS = { hp: 1, patk: 1, matk: 1, armor: 1, mdef: 1 };
  function skinStats(st, skin) {
    if (!skin || !SKIN_STATS[skin.stat] || !(skin.pct > 0) || !(skin.stat in st)) return st;
    st[skin.stat] = round(st[skin.stat] * (1 + Math.min(1, skin.pct)));
    return st;
  }

  // A hero's ability tiers, in display order. Most heroes have all four; a kit can leave out green and blue
  // (the roster-expansion heroes have a basic, an ultimate and a passive instead).
  const ALL_TIERS = ['gray', 'green', 'blue', 'ult'];
  const tiersOf = d => ALL_TIERS.filter(t => d && d[t]);

  // ---- Lineup validation ------------------------------------------------------
  // lineup: [{ id: 'taunt', row: 'front' }, ...]
  // ---- Awakening (awakening.js owns the track; the engine owns what a learned node does in a fight) ----------
  // Stat nodes: additive fractions per stat, applied once to the combat-ready stat (after gear, Glyphs, Relics and
  // Skins, before the Pal's HP bonus and every temporary effect). Repeat nodes on one stat add, never compound.
  const AW_STATS = ['hp', 'patk', 'matk', 'armor', 'mdef'];
  function awStats(st, f) {
    if (!f || typeof f !== 'object') return st;
    let out = st;
    for (const k of AW_STATS) {
      const x = +f[k]; if (!(x > 0 && x < 1) || !(k in st)) continue;
      if (out === st) out = Object.assign({}, st);
      out[k] = round(out[k] * (1 + x));
    }
    return out;
  }
  // Passives: one fixed hook each, tied to one live ability (tier + key + name, checked against the hero's kit) and a
  // numeric parameter schema [min, max]. A hook that doesn't match the live kit is never applied (awHookOk = false).
  // `also`: a second ability of the same kit the hook reads (Red Hot spends on Ringing Blow, Night Mark on Night Volley).
  const AW_HOOKS = {
    reduceNextDirectHit: { key: 'ironhide', p: { reduction: [0, 0.9] } },
    healOnFirstTauntedHpHit: { key: 'taunt', p: { healLostFraction: [0, 1], healMaxHpCap: [0, 1] } },
    secondaryWard: { key: 'hexward', p: { shieldFractionOfPrimary: [0, 1] } },
    healAllOnBarrier: { key: 'barrier', p: { sourceMaxHpFraction: [0, 1] } },
    nextRingingBlowScale: { key: 'temper', also: 'ringing', p: { damageBonus: [0, 3] } },
    energyOnOwnWardBreak: { key: 'smash', p: { energy: [0, 100] } },
    lungeArmorDebuff: { key: 'lunge', p: { armorReduction: [0, 1], seconds: [0, 30] } },
    healOnFlurryCrit: { key: 'flurry', p: { selfMaxHpFraction: [0, 1] } },
    secondArrowScale: { key: 'split', p: { damageBonus: [0, 3], packetIndex1: [1, 10] } },
    markForNextVolley: { key: 'piercer', also: 'volley', p: { seconds: [0, 30], damageBonus: [0, 3], packetCount: [1, 5] } },
    weakenNextBasic: { key: 'unblink', p: { reduction: [0, 0.9], seconds: [0, 30] } },
    boostFirstAllyBasic: { key: 'hex', p: { damageBonus: [0, 3] } },
    shareOverheal: { key: 'remedy', p: { overhealFraction: [0, 1], recipientMaxHpCap: [0, 1] } },
    postMendShield: { key: 'mend', p: { recipientBelowHp: [0, 1], recipientMaxHpFraction: [0, 1], seconds: [0, 30] } },
    rhythmBasicBoost: { key: 'rhythm', p: { damageBonus: [0, 3] } },
    reduceAllySkillCooldowns: { key: 'rally', p: { seconds: [0, 30] } },
    thirdPulseScale: { key: 'riptide', p: { damageBonus: [0, 3], packetIndex1: [1, 10] } },
    reduceFirstPartyHitInTide: { key: 'tide', p: { reduction: [0, 0.9] } },
    wardAfterWarmGlow: { key: 'warmglow', p: { recipientBelowHp: [0, 1], recipientMaxHpFraction: [0, 1], seconds: [0, 30] } },
    shareTriggeredLightHeal: { key: 'light', p: { effectiveHealFraction: [0, 1], secondaryMaxHpCap: [0, 1] } },
    shieldOnBraceUp: { key: 'braceup', p: { selfMaxHpFraction: [0, 1], seconds: [0, 30] } },
    shieldInterceptedAlly: { key: 'hatch', p: { recipientMaxHpFraction: [0, 1], seconds: [0, 30] } },
    gainEnergyOnTangledBasic: { key: 'tangledthread', p: { energy: [0, 100], seconds: [0, 30] } },
    delayRedirectVictimBasic: { key: 'strings', p: { seconds: [0, 10], ttl: [0, 30] } },
  };
  const kitKeys = d => ['gray', 'green', 'blue', 'ult'].map(t => d[t] && d[t].key).filter(Boolean);
  // d: the live hero; n: { hook, parameters, abilityTier, abilityKey, abilityName } (an Awakening passive node)
  function awHookOk(d, n) {
    const H = n && AW_HOOKS[n.hook], k = d && n && d[n.abilityTier];
    if (!H || !k || k.key !== n.abilityKey || k.name !== n.abilityName || H.key !== n.abilityKey) return false;
    if (H.also && !kitKeys(d).includes(H.also)) return false;
    const P = n.parameters || {};
    for (const q in H.p) { const v = P[q], [lo, hi] = H.p[q]; if (typeof v !== 'number' || !isFinite(v) || v <= lo || v > hi) return false; }
    if ('packetIndex1' in H.p && !Number.isInteger(P.packetIndex1)) return false;
    return true;
  }
  // The live hooks of one hero for a fight: { hookName: parameters } (copies), or null when nothing applies.
  function awHooksFor(d, list) {
    if (!Array.isArray(list)) return null;
    let out = null;
    for (const n of list) if (awHookOk(d, n)) { out = out || {}; out[n.hook] = Object.assign({ name: n.name }, n.parameters); }
    return out;
  }
  const awP = (h, hook) => (h && h.aw ? h.aw[hook] || null : null);
  const awFx = (s, h, P, target) => emit(s, { type: 'fx', fx: 'aw', source: h.id, target: target || h.id, name: P.name });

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

  // ---- Outworld lineups (outworld.js holds the save side: ownership, ranks, rewards) ---------------------------
  // Exactly five different known heroes. No rows, no row caps, no Pal. requires: 'str' | 'agi' | 'int' checks each
  // hero's live data `main` (never role, damage type, highest stat or art). Entries are ids or { id }; anything else
  // on an entry (a row from another mode) is ignored, never used.
  const OW_SIZE = 5;
  const owId = p => (typeof p === 'string' ? p : p && typeof p === 'object' ? p.id : undefined);
  function validateOutworld(lineup, data, requires) {
    data = data || DEFAULT_DATA;
    if (!Array.isArray(lineup)) return { ok: false, errors: ['No lineup.'] };
    const errors = [], seen = new Set();
    if (lineup.length !== OW_SIZE) errors.push(`Pick exactly ${OW_SIZE} heroes (you have ${lineup.length}).`);
    for (const p of lineup) {
      const id = owId(p), h = typeof id === 'string' ? data.heroes.find(x => x.id === id) : null;
      if (!h) { errors.push(`Unknown hero "${id}".`); continue; }
      if (seen.has(h.id)) errors.push(`${nameOf(h)} is in the lineup twice.`);
      seen.add(h.id);
      if (requires && h.main !== requires) errors.push(`${nameOf(h)} isn't a ${MAIN_NAME[requires] || requires} hero.`);
    }
    return { ok: errors.length === 0, errors };
  }
  const MAIN_NAME = { str: 'Strength', agi: 'Agility', int: 'Intelligence' };
  // The fight runs in stable hero-id order whatever order the heroes were picked in, so the picked order (kept as
  // h.pick, for display and hotkeys) never decides who acts first, who a basic hits or who wins a tie.
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const NO_PAL = { id: 'none', name: 'No Pal', hpBonus: 0, energyBonus: 0, passive: '', trigger: '' };

  // ---- Stats ---------------------------------------------------------------------
  // Core stats (str/agi/int) feed the rest; levels then scale everything by statPerLevel.
  // gear (optional): { prestige, slots: { weapon: true, ... } } from the save. No gear = Prestige 1 (Common), empty slots.
  // soul (optional): { star, bonusPerStar } Soul Stars: all stats x (1 + bonusPerStar x (star - 1)). Separate from gear;
  // the preview tuning is 0, so stars change no numbers yet. createBattle passes the same values, so Story and standalone match.
  // glyphs (optional): this hero's saved glyph ranks { glyphId: rank }. Stat glyphs apply once, after level and gear:
  // fractions add step x rank of that stat (no compounding), apen/mpen/dodge add flat rating, crit adds points.
  // relics (optional): this hero's relic ranks { relicId: rank } (Story/Rift only). Class relic stats apply last.
  function deriveStats(d, level, data, gear, glyphs, glyphDefs, soul, relics, relicDefs) {
    data = data || DEFAULT_DATA;
    const G = data.gear, tier = gear && gear.prestige > 1 ? gear.prestige : 1;
    const ss = soul && soul.star > 1 && soul.bonusPerStar ? 1 + soul.bonusPerStar * (soul.star - 1) : 1;
    const R = data.statRules, m = (1 + data.levels.statPerLevel * ((level || 1) - 1)) * (G ? 1 + G.prestigeBonus * (tier - 1) : 1) * ss, b = d.base, c = d.core;
    const main = c[d.main];
    const st = {
      str: c.str, agi: c.agi, int: c.int,
      hp: b.hp + R.hpPerStr * c.str,
      patk: b.patk + (d.dmg === 'phys' ? R.atkPerMain * main : 0),
      matk: b.matk + (d.dmg === 'magic' ? R.atkPerMain * main : 0),
      armor: b.armor + R.armorPerAgi * c.agi,
      mdef: b.mdef + R.mdefPerInt * c.int,
      apen: b.apen + (d.main === 'agi' ? R.penPerMain * c.agi : 0),
      mpen: b.mpen + (d.main === 'int' ? R.penPerMain * c.int : 0),
      dodge: b.dodge, crit: b.crit,
    };
    for (const k in st) if (k !== 'crit') st[k] = round(st[k] * m);
    if (G && gear && gear.slots) for (const sl of G.slots) {
      if (!gear.slots[sl.id]) continue;
      const k = sl.stat === 'atk' ? (d.dmg === 'phys' ? 'patk' : 'matk') : sl.stat;
      if (sl.pct) st[k] = round(st[k] * (1 + sl.pct * tier));
      if (sl.add) st[k] = k === 'crit' ? Math.round((st[k] + sl.add * tier) * 10) / 10 : round(st[k] + sl.add * tier);
    }
    const gp = glyphs && glyphProfile(d, glyphDefs);
    if (gp) for (const o of gp.common) {
      const r = rankIn(glyphs[o.id], gp.cap), k = o.stat; if (!r || !(k in st)) continue;
      if (k === 'crit') st.crit = Math.round((st.crit + o.step * r) * 10) / 10;
      else if (FLAT_GLYPH[k]) st[k] = round(st[k] + o.step * r);
      else st[k] = round(st[k] * (1 + o.step * r));
    }
    return relics ? relicStats(d, st, relics, relicDefs) : st;
  }
  const mitigate = (def, K) => K / (K + Math.max(0, def));

  // ---- Boss tiers -----------------------------------------------------------------
  // The boss's numbers for a tier (0 = tier I). Returns a fresh object; data is never modified.
  function bossFor(data, tier) {
    const base = data.boss, tiers = base.tiers || [{ name: 'I', hp: 1, dmg: 1, def: 0, xp: 1 }];
    const ti = Math.max(0, Math.min(tiers.length - 1, tier | 0)), T = tiers[ti];
    const B = JSON.parse(JSON.stringify(Object.assign({}, base, { tiers: undefined })));
    for (const k of ['ward', 'mark', 'bolt', 'enrage']) if (T[k]) Object.assign(B[k], T[k]);
    B.hp = round(base.hp * T.hp); B.ward.amount = round(base.ward.amount * T.hp);
    B.patk = round(base.patk * T.dmg); B.matk = round(base.matk * T.dmg);
    B.ward.blastDmg = round(base.ward.blastDmg * T.dmg); B.ward.burnDps = round(base.ward.burnDps * T.dmg); B.mark.slamDmg = round(base.mark.slamDmg * T.dmg);
    B.armor = base.armor + (T.def || 0); B.mdef = base.mdef + (T.def || 0);
    B.tier = ti; B.tierName = T.name; B.xpMult = T.xp || 1; B.twist = T.twist || '';
    return B;
  }

  // ---- Battle setup ------------------------------------------------------------
  // A Pal at a trained level: its passive grows by pal.growth per level above 1, capped by training.pal.max.
  // Level 1 (or no level) returns the data object itself, so untrained fights are exactly as before.
  function palAt(pal, level, data) {
    data = data || DEFAULT_DATA;
    const max = (data.training && data.training.pal && data.training.pal.max) || 1;
    const lv = Math.min(Math.max(1, level | 0), max);
    if (lv <= 1 || !pal || !pal.growth) return pal;
    const out = Object.assign({}, pal, { level: lv });
    for (const k in pal.growth) out[k] = Math.round(((pal[k] || 0) + pal.growth[k] * (lv - 1)) * 10000) / 10000;
    return out;
  }
  function createBattle(opts) {
    const data = opts.data || DEFAULT_DATA;
    // opts.outworld: { boss: cfg (outworld.js bossAt), requires: 'str'|'agi'|'int', secs }. Its own validator and
    // rowless targeting; every other mode keeps validateLineup, rows and its seeded results exactly as before.
    const OW = opts.outworld || null;
    const v = OW ? validateOutworld(opts.lineup, data, OW.requires) : validateLineup(opts.lineup, opts.palId, data);
    if (!v.ok) throw new Error('Invalid lineup: ' + v.errors.join(' '));
    const seed = opts.seed != null ? opts.seed >>> 0 : (Math.random() * 2 ** 31) >>> 0;
    const rng = mulberry32(seed);
    const pal = OW ? NO_PAL : palAt(data.pals.find(p => p.id === opts.palId), (opts.palLevels || {})[opts.palId], data);
    const levels = opts.levels || {};
    const L = data.levels;
    const order = OW ? opts.lineup.map((p, pick) => ({ id: owId(p), row: null, pick })).sort(byId) : formationOrder(opts.lineup, data);

    const heroes = order.map((p, slot) => {
      const d = data.heroes.find(h => h.id === p.id);
      const lvl = Math.max(1, Math.min(L.max, levels[d.id] || 1));
      const gr = (opts.glyphs || {})[d.id];
      // opts.souls: { stars: { heroId: n }, bonusPerStar } (Soul Stars; neutral when bonusPerStar is 0 or missing)
      const so = opts.souls ? { star: (opts.souls.stars || {})[d.id] || 1, bonusPerStar: opts.souls.bonusPerStar || 0 } : null;
      // opts.relics: { heroId: { relicId: rank } }, passed by Story and the standalone Rift only (never Arena/Armies)
      const rr = opts.relics ? opts.relics[d.id] || null : null;
      // opts.skins: { heroId: { stat, pct } } (Story, Rift, Outworld): the equipped skin's bonus, last
      // opts.awakening: { heroId: { stats, passives } } (Story, Rift, Outworld; never Arena/Armies): snapshot at the start
      const aw = opts.awakening ? opts.awakening[d.id] || null : null;
      const st = awStats(skinStats(deriveStats(d, lvl, data, (opts.gear || {})[d.id], gr, opts.glyphDefs, so, rr, opts.relicDefs), opts.skins ? opts.skins[d.id] : null), aw && aw.stats);
      const sl = Object.assign({ gray: 1, green: 1, blue: 1, ult: 1 }, (opts.skillLevels || {})[d.id]);
      const maxHp = round(st.hp * (1 + pal.hpBonus));
      return {
        id: d.id, slot, row: p.row, pick: p.pick != null ? p.pick : slot, name: nameOf(d), level: lvl, ult: d.ult, green: d.green, blue: d.blue, gray: d.gray,
        dmg: d.dmg, st, maxHp, hp: maxHp, aspd: d.aspd, healsOnAttack: d.healsOnAttack || 0,
        atkTimer: d.aspd * (0.3 + rng() * 0.7), energy: 0,
        // skills start part-way charged (staggered so they don't all go off at once). A kit without green/blue
        // draws no dice for them, so every existing hero's fight is unchanged.
        cd: { green: d.green ? d.green.cd * (0.35 + rng() * 0.3) : Infinity, blue: d.blue ? d.blue.cd * (0.45 + rng() * 0.3) : Infinity }, held: { green: 0, blue: 0 },
        passive: d.passive || null,
        lightT: 0, lightBy: null, spareUsed: false, // Keep the Light mark on this hero (lightBy: Wickett's id); Spare Wick spent
        hatchT: 0, // Dockjaw: a Hatch Guard charge is waiting while > 0
        shield: 0, shieldT: 0, burnT: 0, burnDps: 0, tauntT: 0, buffT: 0, alive: true,
        armorUpT: 0, armorUp: 0, mdefUpT: 0, mdefUp: 0, temperT: 0, temperUp: 0, hasteT: 0, haste: 0, rallyUp: 0, sureCrits: 0,
        coral: 0, coralT: 0, coralBy: null,
        sl, pw: {}, bf: {}, sig: sigOf(d, gr, opts.glyphDefs), relic: rr ? relicSig(d, rr, opts.relicDefs) : null,
        aw: aw ? awHooksFor(d, aw.passives) : null, awIR: false, awSH: false, awRH: false, beat: 0, // Awakening hooks and their charges
      };
    });

    const K = data.skills;
    heroes.forEach(h => { for (const t in h.sl) { h.sl[t] = Math.max(1, Math.min(K.max, h.sl[t] | 0)); h.pw[t] = 1 + K.powerPerLevel * (h.sl[t] - 1); h.bf[t] = 1 + K.buffPerLevel * (h.sl[t] - 1); } });
    // Two kinds of fight:
    //  - Rift boss mode (no encounter, or a single-boss encounter): one wave holding one enemy, Krylex at a tier.
    //  - Story waves (encounter.waves, from campaign.js): exactly the listed waves, fought in order in one run.
    // Either way the enemies are "foes"; s.boss is the foe the heroes are currently hitting (see focus()).
    const enc = OW ? JSON.parse(JSON.stringify(OW.boss)) : opts.encounter ? JSON.parse(JSON.stringify(opts.encounter)) : null;
    const multi = !!(enc && enc.waves);
    const B = multi ? null : (enc || bossFor(data, opts.tier));
    const waveCfgs = multi ? enc.waves.map(w => w.enemies) : [[Object.assign({ eid: 'boss', boss: true }, B)]];

    const stats = {};
    heroes.forEach(h => { stats[h.id] = { dmg: 0, pdmg: 0, mdmg: 0, heal: 0, shield: 0, ults: 0, skills: 0 }; });

    // Bonded Pals (pal.bond): bound to one hero in the lineup. opts.palBond picks them; otherwise the front-most hero.
    const bondId = pal.bond ? (heroes.some(h => h.id === opts.palBond) ? opts.palBond : heroes[0].id) : null;
    const s = {
      data, B, seed, rng, pal, palUsed: false, bondId, time: 0, heroes, boss: null, stats,
      heroDeaths: 0, fallen: [], later: [], events: [], timeline: [], over: false, winner: null, endReason: null,
      multi, waveCfgs, waves: waveCfgs.length, wave: 0, waveT: 0, enemies: [], transition: 0,
      waveSecs: multi ? enc.waveSecs : null, transitionSecs: multi ? (enc.transitionSecs != null ? enc.transitionSecs : 2) : 0,
      encounter: multi ? { id: enc.id, name: enc.name, kind: enc.kind } : null,
      // Outworld: the mechanic's state. Fresh every attempt: no brace, guard or cooldown carries over.
      ow: OW ? { boss: enc.owId, rank: enc.rank, M: enc.ow, next: enc.ow.first, tell: null, braceT: 0, braceCd: 0, lastHit: null, counts: { tells: 0, countered: 0, landed: 0 } } : null,
    };
    if (OW) s.waveSecs = OW.secs > 0 ? OW.secs : 90;
    spawnWave(s, 1, true);
    return s;
  }

  // ---- Foes and waves ------------------------------------------------------------
  // One enemy. cfg carries its stats plus optional mechanics: ward, mark, bolt, enrage, heal (null/absent = none).
  // Multi-enemy waves stagger first attacks by position so a fresh wave doesn't hit all at once (no dice used).
  function makeFoe(cfg, i, multi) {
    const nameStr = cfg.eid === 'boss' ? nameOf(cfg) + (cfg.tier > 0 ? ' ' + cfg.tierName : '') : cfg.name;
    const f = {
      id: cfg.eid, eid: cfg.eid, name: nameStr, art: cfg.art || null, level: cfg.level || null, isBoss: !!cfg.boss, cfg,
      dmg: cfg.dmg || 'phys', targets: cfg.targets || 'front', tier: cfg.tier, alive: true,
      maxHp: cfg.hp, hp: cfg.hp, patk: cfg.patk, matk: cfg.matk, armor: cfg.armor, mdef: cfg.mdef, aspd: cfg.aspd,
      atkTimer: multi ? 1.5 + 0.35 * i : 1.5, staggerT: 0, hexT: 0, ward: null, mark: null, enraged: false,
      shredT: 0, shred: 0, tangleT: 0, tangle: 0, curtainT: 0, curtainDelay: 0, stunT: 0, weaken: 0, hexVuln: 0, boltT: cfg.bolt ? cfg.bolt.first : Infinity, markDelayed: false,
      underT: 0, underVuln: 0, underDown: 0, slowT: 0, slow: 0, tideT: 0, tideLonger: 0, tideWeaker: 0,
      nextWard: 0, nextMark: 0, healT: cfg.heal ? cfg.heal.every : Infinity,
      guard: null, guardT: cfg.guard ? (cfg.guard.when === 'every' ? cfg.guard.first : 0) : Infinity, guardHalf: false,
      strT: 0, strBy: null, threadT: 0, threadSlow: 0, // Alice: Pull the Strings mark; Loose Thread wind-up slow
      // Awakening marks: Cut the Chain, Night Mark, Dim the Eye, Snared Fist, Evil Bloom, Deepwater Shelter
      chainT: 0, chain: 0, chainBy: null, nightT: 0, nightBy: null, nightLeft: 0, dimT: 0, dim: 0, dimBy: null, snareT: 0, snareBy: null, bloomBy: null, bloom: 0, deepBy: null, deep: 0,
    };
    return f;
  }
  // Heroes all hit one foe: whoever has a Rift Ward up (break it or it explodes), else a support add (a healer or a
  // shield-caster, so it can't keep the others topped up forever), else the first add standing, else the named boss.
  function focus(s) { const al = s.enemies.filter(e => e.alive); return al.find(e => e.ward) || al.find(e => !e.isBoss && (e.cfg.heal || (e.cfg.guard && e.cfg.guard.ally))) || al.find(e => !e.isBoss) || al[0] || null; }
  const refocus = s => { s.boss = focus(s) || s.boss; return s.boss; };
  const livingFoes = s => s.enemies.filter(e => e.alive);
  // The foe whose mechanics the smart Auto and the HUD should read: the named boss if one is standing.
  const mechOwner = s => s.enemies.find(e => e.alive && e.isBoss) || s.boss;
  const markOf = s => { const e = s.enemies.find(x => x.alive && x.mark); return e ? e.mark : null; };
  const markFoe = s => s.enemies.find(x => x.alive && x.mark) || null;
  function spawnWave(s, n, quiet) {
    s.wave = n; s.waveT = 0; s.transition = 0;
    s.enemies = s.waveCfgs[n - 1].map((c, i) => makeFoe(c, i, s.multi));
    s.boss = focus(s);
    if (s.multi) { emit(s, { type: 'wave', n, of: s.waves }); note(s, 'wave', `Wave ${n} of ${s.waves}: ${s.enemies.map(e => e.name).join(', ')}.`); }
  }
  // Wave cleared: a short pause, then the next wave. Hero HP, ult energy, cooldowns, shields and buffs carry over
  // (nothing heals or revives). Effects that lived on the enemies (ward, mark, hex, stun...) end with them, and
  // delayed hits still in flight (Riptide pulses) fizzle. During the pause nothing ticks.
  function foeDown(s, e) {
    e.alive = false; e.hp = 0; e.ward = null; e.mark = null;
    e.chainT = 0; e.chainBy = null; e.nightT = 0; e.nightBy = null; e.nightLeft = 0; e.dimT = 0; e.dimBy = null; e.snareT = 0; e.snareBy = null; e.bloomBy = null; e.deepBy = null; e.deep = 0; // Awakening marks end with it
    if (livingFoes(s).length) { emit(s, { type: 'foe-down', target: e.eid }); note(s, 'foe-down', `${e.name} fell.`); refocus(s); return; }
    if (s.wave >= s.waves) { finish(s, 'heroes', 'boss-dead'); return; }
    emit(s, { type: 'foe-down', target: e.eid });
    note(s, 'wave-clear', `Wave ${s.wave} cleared.`, { good: true });
    s.later = [];
    // short-lived guard and heal statuses end with the wave: no heal, no Spare Wick, no refund
    for (const h of s.heroes) { h.lightT = 0; h.lightBy = null; h.hatchT = 0; }
    s.transition = s.transitionSecs;
    if (s.transition <= 0) spawnWave(s, s.wave + 1);
  }
  // The UI's "skip" on the wave pause.
  function skipTransition(s) { if (!s.over && s.transition > 0) spawnWave(s, s.wave + 1); }

  // ---- Helpers -------------------------------------------------------------------
  const living = s => s.heroes.filter(h => h.alive);
  // lowest HP % living hero; a tie goes to the earlier formation slot
  const lowestSlot = s => living(s).slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0] || null;
  const emit = (s, e) => { e.t = s.time; s.events.push(e); };
  const note = (s, type, text, extra) => { s.timeline.push(Object.assign({ t: s.time, type, text }, extra || {})); };
  const has = (s, id) => s.heroes.some(h => h.id === id);
  const heroLabel = (s, id) => nameOf(s.data.heroes.find(h => h.id === id));

  // Ends the fight once. Order inside a tick is fixed (delayed hits, then enemies, then heroes in slot order), so
  // whichever side falls first in that order loses. A "win" with no hero standing is never a win (mutual KO).
  function finish(s, winner, reason) {
    if (s.over) return;
    if (winner === 'heroes' && !living(s).length) { winner = 'boss'; reason = 'mutual-ko'; }
    s.over = true; s.winner = winner; s.endReason = reason;
    note(s, 'end', winner === 'heroes' ? (s.multi ? 'Final wave cleared.' : 'Boss defeated.') : 'Squad defeated.');
  }

  function gainEnergy(s, h, n) {
    if (h.alive) h.energy = Math.min(100, h.energy + n * (1 + s.pal.energyBonus));
  }

  function damageBoss(s, h, raw, o) {
    if (s.over || s.transition > 0) return;
    const b = focus(s); if (!b) return;
    s.boss = b;
    const R = s.data.rules, W = b.cfg.ward;
    o = o || {};
    let amt = raw * (1 - R.variance + s.rng() * 2 * R.variance);
    let crit = false;
    if (o.canCrit && h.sureCrits > 0 && o.basic) { h.sureCrits--; amt *= R.critMult; crit = true; }
    else if (o.canCrit && s.rng() < (o.critChance != null ? o.critChance : h.st.crit / 100)) { amt *= R.critMult; crit = true; }
    // Cut the Chain (Awakening) joins Unblinking's Armor shred under the one shred cap; without it, exactly as before
    const type = o.type || h.dmg, SR = s.data.statRules, shred = b.chainT > 0 ? 1 - Math.min(capOf(s, 'shred'), (b.shredT > 0 ? b.shred : 0) + b.chain) : b.shredT > 0 ? 1 - b.shred : 1;
    const def = type === 'phys' ? b.armor * shred * (1 - (o.ignore || 0)) - h.st.apen : b.mdef * mdefLeft(s, b) - h.st.mpen;
    amt *= mitigate(def, SR.defenseK);
    if (b.hexT > 0) amt *= 1 + b.hexVuln;
    if (o.basic && b.bloomBy && b.hexT > 0 && b.bloomBy !== h.id) { // Evil Bloom: this basic packet only, once per Evil Eye
      amt *= 1 + b.bloom; const by = s.heroes.find(x => x.id === b.bloomBy); b.bloomBy = null; b.bloom = 0;
      if (by) awFx(s, by, by.aw.boostFirstAllyBasic, h.id);
    }
    if (b.underT > 0) amt *= type === 'phys' ? 1 - b.underDown : 1 + b.underVuln;
    if (b.staggerT > 0 && W) amt *= 1 + W.staggerVuln;
    amt = round(amt);
    amt = pouncePal(s, h, b, amt, o);
    let toBoss = amt, shieldHit = 0, wardBroke = false, lostHp = 0;
    if (b.ward) {
      const wm = o.wardMult || 1;
      const hit = round(amt * wm);
      const absorbed = Math.min(b.ward.hp, hit);
      b.ward.hp -= absorbed;
      toBoss = Math.max(0, round(amt - absorbed / wm));
      s.stats[h.id].dmg += absorbed; s.stats[h.id][type === 'phys' ? 'pdmg' : 'mdmg'] += absorbed;
      emit(s, { type: 'dmg', target: b.eid, amount: absorbed, crit, kind: 'ward', dtype: type });
      shieldHit += absorbed;
      if (b.ward.hp <= 0) { breakWard(s, b); wardBroke = absorbed > 0; }
    }
    if (toBoss > 0 && b.guard) { // Guard (story foes only): a plain shield that soaks hits until broken or it fades
      const absorbed = Math.min(b.guard.hp, toBoss);
      b.guard.hp -= absorbed; toBoss -= absorbed; shieldHit += absorbed;
      s.stats[h.id].dmg += absorbed; s.stats[h.id][type === 'phys' ? 'pdmg' : 'mdmg'] += absorbed;
      emit(s, { type: 'dmg', target: b.eid, amount: absorbed, crit, kind: 'guard', dtype: type });
      if (b.guard.hp <= 0) { b.guard = null; emit(s, { type: 'fx', fx: 'guard-break', source: b.eid }); }
    }
    if (toBoss > 0 && b.fracture) { // Outworld Fracture Guard: its own shield, either damage type chips it
      const absorbed = Math.min(b.fracture.hp, toBoss);
      b.fracture.hp -= absorbed; toBoss -= absorbed; shieldHit += absorbed;
      s.stats[h.id].dmg += absorbed; s.stats[h.id][type === 'phys' ? 'pdmg' : 'mdmg'] += absorbed;
      emit(s, { type: 'dmg', target: b.eid, amount: absorbed, crit, kind: 'fracture', dtype: type });
      if (b.fracture.hp <= 0) breakFracture(s, b, h);
    }
    // Stormkite: the first damaging ult packet that lands during Static Dive's windup calls the dive off
    if (o.kind === 'big' && amt > 0 && s.ow && s.ow.tell && s.ow.tell.kind === 'static_dive') diveCancel(s, b, h);
    if (toBoss > 0) {
      const lost = Math.min(b.hp, toBoss);
      b.hp -= lost; lostHp = lost;
      s.stats[h.id].dmg += lost; s.stats[h.id][type === 'phys' ? 'pdmg' : 'mdmg'] += lost;
      emit(s, { type: 'dmg', target: b.eid, amount: lost, crit, kind: o.kind || 'hit', dtype: type });
      if (b.hp <= 0) foeDown(s, b);
    }
    // what this one packet did (callers that don't care ignore it): a resolved hit, never an aborted one
    return { target: b, lost: lostHp, shield: shieldHit, wardBroke, crit };
  }

  // Enemy hits that land directly (Rift Burn ticks never come through damageHero). Cinderjaw Buckle trims these.
  const DIRECT_HIT = { hit: 1, slam: 1, bolt: 1, blast: 1 };
  const OW_DIRECT = { hit: 1, verdict: 1, anchor: 1, dive: 1 }; // Outworld boss hits that land directly
  // o.single: a single-target direct enemy hit (a basic attack, a one-target Rift Bolt, the Crushing Slam): the only
  // kind Hatch Guard intercepts. o.redirected: a hit Hatch Guard already moved (never moved again, no Pal bubble).
  function damageHero(s, h, raw, o) {
    if (!h.alive || s.over) return { lost: 0, absorbed: 0 };
    o = o || {};
    const R = s.data.rules;
    const SR = s.data.statRules, type = o.type || 'phys';
    const dj = o.single && !o.redirected && hatchFor(s, h);
    if (dj) { // the charge is spent first, so the transferred hit gets no Hard Shell on top of Dockjaw's defenses
      dj.hatchT = 0;
      emit(s, { type: 'fx', fx: 'hatch', source: dj.id, target: h.id });
      note(s, 'hatch', `${dj.name}'s Hatch Guard took a hit meant for ${h.name}.`, { good: true });
      const r = damageHero(s, dj, raw * sigApply(dj.sig, 'hatch.takenCut', dj.ult.taken), Object.assign({}, o, { redirected: true }));
      const SH = awP(dj, 'shieldInterceptedAlly'); // Safe Harbor: after the intercept resolved, the ally he covered
      if (SH && h.alive && !s.over) { const amt = round(h.maxHp * SH.recipientMaxHpFraction); h.shield = Math.max(h.shield, amt); h.shieldT = Math.max(h.shieldT, SH.seconds); s.stats[dj.id].shield += amt; awFx(s, dj, SH, h.id); }
      return { lost: 0, absorbed: 0, intercepted: dj.id, moved: r };
    }
    if (h.coral > 0 && (o.kind === 'hit' || o.kind === 'bolt')) return blockCoral(s, h);
    if (type === 'phys' && !o.noDodge && h.st.dodge > 0 && s.rng() < Math.min(SR.dodgeCap, h.st.dodge / (h.st.dodge + SR.dodgeK))) {
      emit(s, { type: 'dodge', target: h.id });
      return { lost: 0, absorbed: 0, dodged: true };
    }
    if (s.ow && OW_DIRECT[o.kind]) s.ow.lastHit = h.id; // Coral Bulwark's Outworld fallback
    let amt = o.exact ? raw : raw * (1 - R.variance + s.rng() * 2 * R.variance);
    if (type === 'phys') amt *= mitigate(h.st.armor * (h.armorUpT > 0 ? 1 + h.armorUp : 1), SR.defenseK);
    else if (type === 'magic') amt *= mitigate(h.st.mdef * (h.mdefUpT > 0 ? 1 + h.mdefUp : 1), SR.defenseK);
    if (type === 'phys' && h.hatchT > 0 && h.passive && h.passive.key === 'hardshell') amt *= 1 - h.passive.physCut; // Hard Shell
    if (h.tauntT > 0 && DIRECT_HIT[o.kind] && relicB(h, 'tauntDirectReduction')) amt *= 1 - relicB(h, 'tauntDirectReduction'); // Cinderjaw Buckle
    const direct = DIRECT_HIT[o.kind] || OW_DIRECT[o.kind];
    if (h.awIR && h.armorUpT > 0 && direct) { const P = h.aw.reduceNextDirectHit; amt *= 1 - P.reduction; h.awIR = false; awFx(s, h, P); } // Iron Rebound, before shields
    const src = o.src; // Deepwater Shelter: the tide-struck enemy's first direct single-target hit, before shields
    if (src && src.deep > 0 && src.tideT > 0 && o.single && direct) { amt *= 1 - src.deep; src.deep = 0; const by = s.heroes.find(x => x.id === src.deepBy); src.deepBy = null; if (by) awFx(s, by, by.aw.reduceFirstPartyHitInTide, h.id); }
    amt = round(amt);
    const absorbed = Math.min(h.shield, amt);
    h.shield -= absorbed;
    const toHp = bubblePal(s, h, amt - absorbed, type, o);
    const lost = Math.min(h.hp, toHp);
    h.hp -= lost;
    gainEnergy(s, h, (lost / h.maxHp) * R.energyPerHpLost);
    emit(s, { type: 'dmg', target: h.id, amount: lost, absorbed, kind: o.kind || 'hit', dtype: type });
    const sh = lost > 0 && h.awSH && h.tauntT > 0 && direct; if (sh) h.awSH = false; // Stoneheart: first HP hit per taunt
    if (lost > 0 && h.lightT > 0) keepLight(s, h); // the first hit that takes HP spends the mark, lethal or not
    if (h.hp <= 0) killHero(s, h, o.kind);
    else {
      guardPalCheck(s, h);
      if (sh) { const P = h.aw.healOnFirstTauntedHpHit; healHero(s, h, h, Math.min(lost * P.healLostFraction, h.maxHp * P.healMaxHpCap)); awFx(s, h, P); } // never on a lethal hit
    }
    return { lost, absorbed };
  }

  // ---- Roster expansion hooks (MOVESETS.md) ------------------------------------------------
  // Hatch Guard: a living Dockjaw with a waiting charge covers allies in his ult's rows. Never himself.
  function hatchFor(s, h) {
    if (s.ow) return s.heroes.find(x => x !== h && x.alive && x.hatchT > 0) || null; // Outworld: no rows, covers any other hero
    return s.heroes.find(x => x !== h && x.alive && x.hatchT > 0 && x.ult.rows && x.ult.rows.includes(h.row)) || null;
  }
  // Keep the Light: spent by the first hit that takes HP. Heals only if the target survived it.
  function keepLight(s, h) {
    const src = s.heroes.find(x => x.id === h.lightBy);
    h.lightT = 0; h.lightBy = null;
    if (h.hp <= 0 || !src) { emit(s, { type: 'fx', fx: 'light-out', target: h.id }); return; }
    const before = h.hp;
    healHero(s, src, h, sigApply(src.sig, 'light.healScale', h.maxHp * src.ult.pct * src.pw.ult));
    emit(s, { type: 'fx', fx: 'light-heal', target: h.id, source: src.id, amount: h.hp - before });
    note(s, 'light', `${src.name}'s Keep the Light healed ${h.name} for ${fmt(h.hp - before)}.`, { good: true });
    const TF = awP(src, 'shareTriggeredLightHeal'), got = h.hp - before; // Twin Flames: a share of HP actually restored
    if (TF && got > 0) { const a = woundedOther(s, h); if (a) { healHero(s, src, a, Math.min(got * TF.effectiveHealFraction, a.maxHp * TF.secondaryMaxHpCap)); awFx(s, src, TF, a.id); } }
  }
  // Spare Wick (Wickett's passive, once per battle): the mark ran out unused and its target is alive.
  function lightExpired(s, h) {
    const src = s.heroes.find(x => x.id === h.lightBy);
    h.lightT = 0; h.lightBy = null;
    if (!src || src.spareUsed || !h.alive || !src.passive || src.passive.key !== 'sparewick') return;
    src.spareUsed = true;
    const before = h.hp;
    healHero(s, src, h, h.maxHp * src.passive.pct);
    emit(s, { type: 'fx', fx: 'spare-wick', target: h.id, source: src.id, amount: h.hp - before });
  }
  // Bonded Pals. Both are once per battle (s.palUsed survives wave changes) and only act while their hero lives.
  // Ember Pounce: + bonus on the bonded hero's first direct hit with damage after defenses, before ward/guard.
  function pouncePal(s, h, b, amt, o) {
    const P = s.pal.bond;
    if (!P || P.kind !== 'pounce' || s.palUsed || h.id !== s.bondId || !h.alive || o.bonus || !(amt > 0)) return amt;
    s.palUsed = true;
    const out = round(amt * (1 + P.bonus));
    emit(s, { type: 'pal', pal: s.pal.id, bond: 'pounce', source: h.id, target: b.eid, amount: out - amt, text: nameOf(s.pal) + ' pounces' });
    note(s, 'pal', `${nameOf(s.pal)} pounced with ${h.name}: +${fmt(out - amt)} damage.`, { good: true });
    return out;
  }
  // Bubble Guard: absorbs pct of the first enemy magic hit that would still reach the bonded hero's HP after defenses
  // and shields, capped at cap x their max HP. Nothing reaching HP: no charge spent.
  function bubblePal(s, h, toHp, type, o) {
    const P = s.pal.bond;
    if (!P || P.kind !== 'bubble' || s.palUsed || h.id !== s.bondId || type !== 'magic' || o.redirected || !(toHp > 0)) return toHp;
    const cut = Math.min(round(toHp * P.pct), round(h.maxHp * P.cap));
    if (!(cut > 0)) return toHp;
    s.palUsed = true;
    emit(s, { type: 'pal', pal: s.pal.id, bond: 'bubble', target: h.id, amount: cut, text: nameOf(s.pal) + ' bubbles' });
    note(s, 'pal', `${nameOf(s.pal)}'s bubble soaked ${fmt(cut)} magic damage on ${h.name}.`, { good: true });
    return toHp - cut;
  }
  // Pull the Strings: who can be marked (no bosses, nothing control-immune), strongest basic attack first.
  const foeHit = e => (e.dmg === 'magic' ? e.matk : e.patk); // its basic attack's base damage
  function stringsTarget(s) {
    const pool = s.enemies.map((e, i) => ({ e, i })).filter(x => x.e.alive && !x.e.isBoss && !x.e.cfg.controlImmune);
    pool.sort((a, b) => foeHit(b.e) - foeHit(a.e) || a.i - b.i);
    return pool.length ? pool[0].e : null;
  }
  // The redirected attack lands on the nearest other living foe (by formation position; earlier one on a tie).
  function stringsRecipient(s, e) {
    const i = s.enemies.indexOf(e);
    return s.enemies.map((x, j) => ({ x, d: Math.abs(j - i), j })).filter(c => c.x !== e && c.x.alive)
      .sort((a, b) => a.d - b.d || a.j - b.j).map(c => c.x)[0] || null;
  }
  // One damage resolution on a foe, from a foe: the recipient's defenses, then its ward/guard, then HP.
  // Credited to the hero who pulled the strings. No crits, no Pal bonus, no on-hit effects.
  function damageFoeByFoe(s, src, t, raw, by) {
    const R = s.data.rules, SR = s.data.statRules, type = src.dmg;
    let amt = raw * (1 - R.variance + s.rng() * 2 * R.variance);
    amt = round(amt * mitigate(type === 'phys' ? t.armor : t.mdef, SR.defenseK));
    const credit = n => { if (by && s.stats[by]) { s.stats[by].dmg += n; s.stats[by][type === 'phys' ? 'pdmg' : 'mdmg'] += n; } };
    let left = amt;
    if (t.ward && left > 0) { const a = Math.min(t.ward.hp, left); t.ward.hp -= a; left -= a; credit(a); emit(s, { type: 'dmg', target: t.eid, amount: a, kind: 'ward', dtype: type, forced: true }); if (t.ward.hp <= 0) breakWard(s, t); }
    if (t.guard && left > 0) { const a = Math.min(t.guard.hp, left); t.guard.hp -= a; left -= a; credit(a); emit(s, { type: 'dmg', target: t.eid, amount: a, kind: 'guard', dtype: type, forced: true }); if (t.guard.hp <= 0) { t.guard = null; emit(s, { type: 'fx', fx: 'guard-break', source: t.eid }); } }
    if (left > 0) {
      const lost = Math.min(t.hp, left); t.hp -= lost; credit(lost);
      emit(s, { type: 'dmg', target: t.eid, amount: lost, kind: 'forced', dtype: type, forced: true });
      if (t.hp <= 0) foeDown(s, t);
    }
  }

  function guardPalCheck(s, h) {
    if (s.pal.id !== 'guard' || s.palUsed || !h.alive || h.hp / h.maxHp >= 0.3) return;
    s.palUsed = true;
    const amt = round(h.maxHp * 0.25);
    h.shield = Math.max(h.shield, amt); h.shieldT = Math.max(h.shieldT, 5);
    emit(s, { type: 'pal', target: h.id, text: nameOf(s.pal) + ' shields ' + h.name });
    note(s, 'pal', `${nameOf(s.pal)} shielded ${h.name} for ${fmt(amt)} at low HP.`, { good: true });
  }

  function healHero(s, src, h, amt) { // returns the HP actually restored
    if (!h.alive) return 0;
    if (h.burnT > 0) amt *= 0.5; // Rift Burn halves healing: cleanse it
    const got = round(Math.min(h.maxHp - h.hp, amt));
    if (got <= 0) return 0;
    h.hp += got;
    s.stats[src.id].heal += got;
    emit(s, { type: 'heal', target: h.id, amount: got });
    return got;
  }
  // The living, wounded ally with the lowest HP % other than `not` (ties: earlier slot). Awakening's secondary heals.
  const woundedOther = (s, not) => living(s).filter(a => a !== not && a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0] || null;
  // A normal shield (the bigger amount and the longer timer win, never added together), credited to src
  function awShield(s, src, a, amt, secs) { amt = round(amt); a.shield = Math.max(a.shield, amt); a.shieldT = Math.max(a.shieldT, secs); s.stats[src.id].shield += amt; }

  function killHero(s, h, cause) {
    h.alive = false; h.hp = 0; h.energy = 0; h.shield = 0; h.burnT = 0; h.tauntT = 0; h.coral = 0;
    h.lightT = 0; h.lightBy = null; h.hatchT = 0; // a mark on the fallen ends with no heal; a fallen Dockjaw guards no one
    h.awIR = false; h.awSH = false; h.awRH = false; h.beat = 0; // Awakening charges end with the hero
    s.heroDeaths++; // every death, whole run
    if (!s.fallen.includes(h.id)) s.fallen.push(h.id); // distinct heroes who fell this run (Story stars); a revive never removes one
    emit(s, { type: 'death', target: h.id });
    if (cause !== 'slam') note(s, 'death', `${h.name} went down.`, { hero: h.id, cause });
    for (const e of s.enemies) if (e.mark && e.mark.target === h.id) e.mark = null;
    if (living(s).length === 0) finish(s, 'boss', 'wipe');
  }

  // ---- Mishi's tide mechanics ------------------------------------------------------------
  // Control effects (Undertow, stuns, slam delays) last longer while Abyssal Tide floods the field.
  const ctlMult = s => (s.boss.tideT > 0 ? 1 + s.boss.tideLonger : 1);
  // Undertow: the boss is stunned briefly, then for a few seconds takes more magic damage and less physical damage.
  function undertow(s, h, F) {
    const b = s.boss, U = s.data.tuning.undertow, m = ctlMult(s);
    b.underT = Math.max(b.underT, U.secs * m);
    b.underVuln = Math.min(capOf(s, 'underVuln'), U.magicVuln * (F || 1));
    b.underDown = U.physDown;
    b.stunT = Math.max(b.stunT, U.stun * m);
    emit(s, { type: 'fx', fx: 'undertow', source: h.id });
  }
  function blockCoral(s, h) {
    const src = s.heroes.find(x => x.id === h.coralBy), k = src && src.blue;
    h.coral--;
    emit(s, { type: 'block', target: h.id, left: h.coral });
    if (src && k) {
      gainEnergy(s, src, k.energy * src.bf.blue);
      s.boss.slowT = k.slowSecs; s.boss.slow = Math.min(capOf(s, 'slow'), k.slow * src.bf.blue);
    }
    if (h.coral <= 0) shatterCoral(s, h);
    return { lost: 0, absorbed: 0, blocked: true };
  }
  function shatterCoral(s, h) {
    const src = s.heroes.find(x => x.id === h.coralBy);
    h.coral = 0; h.coralT = 0; h.coralBy = null;
    emit(s, { type: 'fx', fx: 'coral-burst', target: h.id, source: src && src.id });
    if (!src || !src.alive) return;
    damageBoss(s, src, src.maxHp * src.blue.burst * src.pw.blue, { kind: 'skill', type: 'magic', bonus: true });
    if (!s.over) undertow(s, src, src.bf.blue);
  }
  // Things that land a moment after they're cast (Riptide Orb pulses as it travels)
  function later(s, delay, run) { s.later.push({ at: s.time + delay, run }); }

  // ---- Ultimates -----------------------------------------------------------------
  // Ults that need a target: checked before any energy is spent (useUlt returns 'no-target').
  const ULT_CAN = { strings: s => !!stringsTarget(s) };
  const ULTS = {
    taunt(s, h) {
      h.tauntT = sigApply(h.sig, 'taunt.duration', 4 * h.bf.ult);
      const m = markOf(s);
      if (awP(h, 'healOnFirstTauntedHpHit')) h.awSH = true; // Stoneheart: one charge per taunt
      if (m && m.target !== h.id) {
        const from = s.heroes.find(x => x.id === m.target);
        m.target = h.id;
        note(s, 'mark-moved', `${h.name} taunted and pulled the mark off ${from ? from.name : 'an ally'}.`, { good: true });
      }
    },
    barrier(s, h) {
      const amt = round(sigApply(h.sig, 'barrier.amountScale', h.maxHp * 0.3 * h.pw.ult));
      const secs = 3 + relicB(h, 'barrierDuration'); // Hexglass Lens: this cast's own timer only
      living(s).forEach(a => { a.shield = Math.max(a.shield, amt); a.shieldT = Math.max(a.shieldT, secs); s.stats[h.id].shield += amt; });
      const SL = awP(h, 'healAllOnBarrier'); // Shelterlight: after the shields, each living ally (Jay too)
      if (SL) { living(s).forEach(a => healHero(s, h, a, h.maxHp * SL.sourceMaxHpFraction)); awFx(s, h, SL); }
    },
    smash(s, h) {
      const r = damageBoss(s, h, atkOf(h) * 4 * h.pw.ult * (1 + relicB(h, 'smashHitScale')), { wardMult: sigApply(h.sig, 'smash.wardDamageScale', 1.5), kind: 'big' });
      const FR = awP(h, 'energyOnOwnWardBreak'); // Forge Rebate: this packet broke a Rift Ward that still had HP
      if (FR && r && r.wardBroke && h.alive) { h.energy = Math.min(100, h.energy + FR.energy); awFx(s, h, FR); }
    },
    flurry(s, h) {
      const cc = sigApply(h.sig, 'flurry.fixedCritChance', 0.5), BR = awP(h, 'healOnFlurryCrit'); let bled = false;
      for (let i = 0; i < 3; i++) { const r = damageBoss(s, h, atkOf(h) * 1.6 * h.pw.ult * (i === 2 ? 1 + relicB(h, 'flurryLastHitScale') : 1), { canCrit: true, critChance: cc, kind: 'big' }); if (r && r.crit && r.lost > 0) bled = true; }
      if (BR && bled && h.alive) { healHero(s, h, h, h.maxHp * BR.selfMaxHpFraction); awFx(s, h, BR); } // Blood Rhythm: one heal, after all three
    },
    volley(s, h) {
      const NM = awP(h, 'markForNextVolley'); let spent = false;
      for (let i = 0; i < 5; i++) {
        const t = NM ? focus(s) : null, night = !!t && t.nightBy === h.id && t.nightT > 0 && t.nightLeft > 0; // Night Mark: the marked foe only
        const r = damageBoss(s, h, atkOf(h) * 0.9 * h.pw.ult * (night ? (i === 4 ? 1 + relicB(h, 'volleyLastHitScale') : 1) + NM.damageBonus : i === 4 ? 1 + relicB(h, 'volleyLastHitScale') : 1), { kind: 'big' });
        if (night && r) { t.nightLeft--; spent = true; }
      }
      if (spent) { for (const e of s.enemies) if (e.nightBy === h.id) { e.nightT = 0; e.nightBy = null; e.nightLeft = 0; } awFx(s, h, NM); }
    },
    hex(s, h) {
      damageBoss(s, h, atkOf(h) * 1.5 * h.pw.ult, { kind: 'big' }); s.boss.hexT = sigApply(h.sig, 'hex.duration', s.data.tuning.hexSecs); s.boss.hexVuln = Math.min(capOf(s, 'hexVuln'), s.data.tuning.hexVuln * h.bf.ult + relicB(h, 'hexVulnerabilityPoints'));
      const EB = awP(h, 'boostFirstAllyBasic'); // Evil Bloom: one other ally's basic on this enemy during this Evil Eye
      if (EB && s.boss.alive) { for (const e of s.enemies) if (e.bloomBy === h.id) { e.bloomBy = null; e.bloom = 0; } s.boss.bloomBy = h.id; s.boss.bloom = EB.damageBonus; }
    },
    mend(s, h) {
      const rb = relicB(h, 'healLowestOnceScale'), lo = rb ? lowestSlot(s) : null; // Pondkeeper's Cup: picked before any heal lands
      living(s).forEach(a => { a.burnT = 0; healHero(s, h, a, sigApply(h.sig, 'mend.healScale', a.maxHp * (h.ult.pct || 0.25) * h.pw.ult) * (a === lo ? 1 + rb : 1)); });
      const LG = awP(h, 'postMendShield'); // Lilyguard: actual HP % after the heal and cleanse
      if (LG) living(s).forEach(a => { if (a.hp / a.maxHp < LG.recipientBelowHp) { awShield(s, h, a, a.maxHp * LG.recipientMaxHpFraction, LG.seconds); awFx(s, h, LG, a.id); } });
    },
    tide(s, h) {
      const u = h.ult, b = refocus(s);
      const DS = awP(h, 'reduceFirstPartyHitInTide'); // Deepwater Shelter: one protected hit per cast, this enemy only
      if (DS) { for (const e of s.enemies) if (e.deepBy === h.id) { e.deepBy = null; e.deep = 0; } b.deepBy = h.id; b.deep = DS.reduction; }
      b.tideT = u.secs + relicB(h, 'tideWindowDuration'); b.tideLonger = Math.min(capOf(s, 'tideLonger'), u.longer * h.bf.ult); b.tideWeaker = Math.min(capOf(s, 'tideWeaker'), u.weaker * h.bf.ult);
      if (b.ward) { const cut = round(b.ward.hp * b.tideWeaker); b.ward.hp -= cut; b.ward.max = Math.max(1, b.ward.max); }
      damageBoss(s, h, sigApply(h.sig, 'tide.hitScale', atkOf(h) * u.mult * h.pw.ult), { kind: 'big' });
      if (!s.over) undertow(s, h, h.bf.ult);
    },
    light(s, h) { // the living ally with the lowest HP %, ties to the earlier slot; recasting moves the mark (no stacking)
      const t = living(s).slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0];
      for (const a of s.heroes) if (a.lightBy === h.id) { a.lightT = 0; a.lightBy = null; }
      t.lightT = h.ult.secs + relicB(h, 'lightWindowDuration'); t.lightBy = h.id;
      emit(s, { type: 'fx', fx: 'light-mark', source: h.id, target: t.id });
      return t.id;
    },
    hatch(s, h) { h.hatchT = h.ult.secs + relicB(h, 'hatchWindowDuration'); emit(s, { type: 'fx', fx: 'hatch-ready', source: h.id }); },
    strings(s, h) {
      const e = stringsTarget(s); // useUlt checked there is one before spending energy
      for (const x of s.enemies) if (x.strBy === h.id) { x.strT = 0; x.strBy = null; }
      e.strT = sigApply(h.sig, 'strings.duration', h.ult.secs); e.strBy = h.id;
      emit(s, { type: 'fx', fx: 'strings', source: h.id, target: e.eid });
      note(s, 'strings', `${h.name} pulled the strings on ${e.name}.`);
      return e.eid;
    },
    rally(s, h) {
      living(s).forEach(a => { if (a !== h) a.energy = Math.min(100, a.energy + 35 * h.bf.ult); a.buffT = sigApply(h.sig, 'rally.attackBuffDuration', 5); a.rallyUp = 0.15 * h.bf.ult + relicB(h, 'rallyAttackPoints'); });
      const EC = awP(h, 'reduceAllySkillCooldowns'); // Encore Clock: other living allies' running green/blue cooldowns, floored at 0
      if (EC) { living(s).forEach(a => { if (a === h) return; for (const t of ['green', 'blue']) if (a[t] && a.cd[t] > 0 && isFinite(a.cd[t])) a.cd[t] = Math.max(0, a.cd[t] - EC.seconds); }); awFx(s, h, EC); }
    },
  };
  // A signature's exact number at a rank, for the Glyphs tab and ability tooltips. Same bases as ULTS / SKILLS above
  // (a test checks these against real casts). st: deriveStats output; sl: { ult, blue } skill levels. Before Pal
  // bonuses, temporary buffs and enemy defense. unit: 's' seconds, 'hp', 'x' multiplier, '%' fraction, 'n' damage.
  const SIG_BASE = {
    'taunt.duration': { label: 'Taunt lasts', unit: 's', base: (d, st, pw, bf) => 4 * bf.ult },
    'barrier.amountScale': { label: 'Shield on each ally', unit: 'hp', base: (d, st, pw) => st.hp * 0.3 * pw.ult },
    'smash.wardDamageScale': { label: 'Damage multiplier into an active ward', unit: 'x', base: () => 1.5 },
    'flurry.fixedCritChance': { label: 'Crit chance of each cut', unit: '%', base: () => 0.5 },
    'piercer.damageScale': { label: 'Rift Piercer hit (before defense)', unit: 'n', base: (d, st, pw) => (d.dmg === 'phys' ? st.patk : st.matk) * d.blue.mult * pw.blue },
    'hex.duration': { label: 'Vulnerability lasts', unit: 's', base: (d, st, pw, bf, data) => data.tuning.hexSecs },
    'mend.healScale': { label: 'Heals each ally (of their max HP)', unit: '%', base: (d, st, pw) => (d.ult.pct || 0.25) * pw.ult },
    'rally.attackBuffDuration': { label: 'Attack buff lasts', unit: 's', base: () => 5 },
    'tide.hitScale': { label: 'Direct hit (before defense)', unit: 'n', base: (d, st, pw) => (d.dmg === 'phys' ? st.patk : st.matk) * d.ult.mult * pw.ult },
    'light.healScale': { label: 'Triggered heal (of the target\'s max HP)', unit: '%', base: (d, st, pw) => d.ult.pct * pw.ult },
    'hatch.takenCut': { label: 'Share of the moved hit Dockjaw takes', unit: '%', base: d => d.ult.taken },
    'strings.duration': { label: 'Mark waits for an attack', unit: 's', base: d => d.ult.secs },
  };
  function sigPreview(d, st, sl, rank, G, data) {
    data = data || DEFAULT_DATA;
    const p = glyphProfile(d, G); if (!p || !p.sig || !p.sig.available || !SIG_BASE[p.sig.hook]) return null;
    const K = data.skills, lv = t => Math.max(1, Math.min(K.max, ((sl || {})[t] | 0) || 1));
    const pw = { ult: 1 + K.powerPerLevel * (lv('ult') - 1), blue: 1 + K.powerPerLevel * (lv('blue') - 1) };
    const bf = { ult: 1 + K.buffPerLevel * (lv('ult') - 1), blue: 1 + K.buffPerLevel * (lv('blue') - 1) };
    const S = SIG_BASE[p.sig.hook], sig = sigOf(d, { [p.sig.id]: rank }, G);
    return { label: S.label, unit: S.unit, value: sigApply(sig, p.sig.hook, S.base(d, st, pw, bf, data)) };
  }
  // A signature relic's exact number at a rank: the same bases as the ULTS code above (a test checks these against
  // real casts), after this hero's signature glyph where the two touch the same number. Before Pal bonuses, temporary
  // buffs and enemy defense. unit: 's' seconds, '%' fraction, 'n' damage before defense.
  const RELIC_BASE = {
    tauntDirectReduction: { label: 'Direct hits taken while taunting', unit: '%', val: (b) => 1 - b },
    barrierDuration: { label: 'Hold the Line shields last', unit: 's', val: (b) => 3 + b },
    smashHitScale: { label: 'Drop the Anvil hit (before defense)', unit: 'n', val: (b, d, st, pw) => (d.dmg === 'phys' ? st.patk : st.matk) * 4 * pw.ult * (1 + b) },
    flurryLastHitScale: { label: 'Third cut (before defense)', unit: 'n', val: (b, d, st, pw) => (d.dmg === 'phys' ? st.patk : st.matk) * 1.6 * pw.ult * (1 + b) },
    volleyLastHitScale: { label: 'Fifth arrow (before defense)', unit: 'n', val: (b, d, st, pw) => (d.dmg === 'phys' ? st.patk : st.matk) * 0.9 * pw.ult * (1 + b) },
    hexVulnerabilityPoints: { label: 'Evil Eye: marked enemy takes more damage', unit: '%', val: (b, d, st, pw, bf, data) => Math.min(data.skills.caps.hexVuln, data.tuning.hexVuln * bf.ult + b) },
    healLowestOnceScale: { label: 'Heal on the lowest-health ally (of their max HP)', unit: '%', val: (b, d, st, pw, bf, data, gs) => sigApply(gs, 'mend.healScale', (d.ult.pct || 0.25) * pw.ult) * (1 + b) },
    rallyAttackPoints: { label: 'War Beat attack buff', unit: '%', val: (b, d, st, pw, bf) => 0.15 * bf.ult + b },
    tideWindowDuration: { label: 'Abyssal Tide window lasts', unit: 's', val: (b, d) => d.ult.secs + b },
    lightWindowDuration: { label: 'Keep the Light waits for a hit', unit: 's', val: (b, d) => d.ult.secs + b },
    hatchWindowDuration: { label: 'Hatch Guard stays ready', unit: 's', val: (b, d) => d.ult.secs + b },
    redirectDamagePoints: { label: 'Redirected attack hits for (of its damage)', unit: '%', val: (b, d) => (b ? Math.min(1, d.ult.mult + b) : d.ult.mult) },
  };
  // st: deriveStats output; sl: skill levels; glyphs: this hero's glyph ranks (for a glyph on the same number)
  function relicPreview(d, st, sl, rank, glyphs, RD, data, G) {
    data = data || DEFAULT_DATA;
    const p = relicProfile(d, RD), sg = p && p.slots.find(x => x.kind === 'signature');
    if (!sg || !sg.available || !RELIC_BASE[sg.hook]) return null;
    const K = data.skills, lv = t => Math.max(1, Math.min(K.max, ((sl || {})[t] | 0) || 1));
    const pw = { ult: 1 + K.powerPerLevel * (lv('ult') - 1) }, bf = { ult: 1 + K.buffPerLevel * (lv('ult') - 1) };
    const R = relicSig(d, { [sg.id]: rank }, RD), B = RELIC_BASE[sg.hook];
    return { label: B.label, unit: B.unit, value: B.val(R ? R.bonus : 0, d, st, pw, bf, data, sigOf(d, glyphs, G)) };
  }
  // The hero's attack for their damage type, with temporary buffs
  const atkOf = h => (h.dmg === 'phys' ? h.st.patk * (h.temperT > 0 ? 1 + h.temperUp : 1) : h.st.matk) * (h.buffT > 0 ? 1 + h.rallyUp : 1);
  const capOf = (s, k) => s.data.skills.caps[k];
  // Magic defense left after Unblinking's shred and Tangled Thread together, under the one shred cap
  const mdefLeft = (s, b) => 1 - Math.min(capOf(s, 'shred'), (b.shredT > 0 ? b.shred : 0) + (b.tangleT > 0 ? b.tangle : 0));

  // ---- Green and blue skills: cast themselves off cooldown --------------------------------
  // ready(s, h, sk): optional "waits for" condition. If it stays false, the skill fires anyway after sk.hold seconds.
  const lowest = s => living(s).slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  const SKILLS = {
    ironhide: { cast(s, h, k, P, F) { h.armorUpT = k.secs; h.armorUp = k.up * F; gainEnergy(s, h, k.energy * F); if (awP(h, 'reduceNextDirectHit')) h.awIR = true; } }, // Iron Rebound: a fresh charge
    skullbash: { cast(s, h, k, P, F) { damageBoss(s, h, atkOf(h) * k.mult * P, { kind: 'skill' }); s.boss.weaken = Math.min(capOf(s, 'weaken'), k.weaken * F); } },
    hexward: {
      ready: s => living(s).some(a => a.hp / a.maxHp < 0.9),
      cast(s, h, k, P) {
        const t = lowest(s); const amt = round(h.maxHp * k.pct * P); t.shield = Math.max(t.shield, amt); t.shieldT = Math.max(t.shieldT, k.secs); s.stats[h.id].shield += amt;
        const PT = awP(h, 'secondaryWard'), u = PT && living(s).filter(a => a !== t).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0]; // Prism Twin
        if (u) { awShield(s, h, u, amt * PT.shieldFractionOfPrimary, k.secs); awFx(s, h, PT, u.id); }
        return t.id;
      },
    },
    sanctuary: {
      ready: s => s.enemies.some(e => e.alive && e.ward),
      cast(s, h, k, P, F) { living(s).forEach(a => { a.mdefUpT = k.secs; a.mdefUp = k.up * F; }); },
    },
    ringing: { cast(s, h, k, P) {
      const hot = h.awRH && h.temperT > 0, RH = hot && h.aw.nextRingingBlowScale; // Red Hot: the first Ringing Blow inside this Temper
      const r = damageBoss(s, h, hot ? atkOf(h) * k.mult * P * (1 + RH.damageBonus) : atkOf(h) * k.mult * P, { kind: 'skill', canCrit: true });
      if (hot && r) { h.awRH = false; awFx(s, h, RH); }
    } },
    temper: { cast(s, h, k, P, F) { healHero(s, h, h, h.maxHp * k.pct * P); h.temperT = k.secs; h.temperUp = k.up * F; if (awP(h, 'nextRingingBlowScale')) h.awRH = true; } },
    feint: { cast(s, h, k) { h.sureCrits = k.count; } },
    lunge: {
      ready: s => !!s.boss.ward || s.boss.staggerT > 0,
      cast(s, h, k, P) {
        const r = damageBoss(s, h, atkOf(h) * k.mult * P, { kind: 'skill', wardMult: k.wardMult, canCrit: true });
        const CC = awP(h, 'lungeArmorDebuff'), e = r && r.target; // Cut the Chain: a landed Lunge (HP or shield), living target
        if (CC && e && e.alive && (r.lost > 0 || r.shield > 0)) {
          for (const x of s.enemies) if (x.chainBy === h.id) { x.chainT = 0; x.chain = 0; x.chainBy = null; }
          e.chainT = CC.seconds; e.chain = Math.min(capOf(s, 'shred'), CC.armorReduction); e.chainBy = h.id; awFx(s, h, CC, e.eid);
        }
      },
    },
    split: { cast(s, h, k, P) {
      const SW = awP(h, 'secondArrowScale'); // Splitwood: only the existing packet at that index
      for (let i = 0; i < k.count; i++) { const hit = SW && i === SW.packetIndex1 - 1, r = damageBoss(s, h, hit ? atkOf(h) * k.mult * P * (1 + SW.damageBonus) : atkOf(h) * k.mult * P, { kind: 'skill', canCrit: true }); if (hit && r) awFx(s, h, SW, r.target && r.target.eid); }
    } },
    piercer: { cast(s, h, k, P) {
      const r = damageBoss(s, h, sigApply(h.sig, 'piercer.damageScale', atkOf(h) * k.mult * P), { kind: 'skill', ignore: k.ignore, canCrit: true });
      const NM = awP(h, 'markForNextVolley'), e = r && r.target; // Night Mark: on a landed Piercer; a recast moves it
      if (NM && e && e.alive && (r.lost > 0 || r.shield > 0)) {
        for (const x of s.enemies) if (x.nightBy === h.id) { x.nightT = 0; x.nightBy = null; x.nightLeft = 0; }
        e.nightT = NM.seconds; e.nightBy = h.id; e.nightLeft = NM.packetCount; awFx(s, h, NM, e.eid);
      }
    } },
    unblink: { cast(s, h, k, P, F) {
      s.boss.shredT = k.secs; s.boss.shred = Math.min(capOf(s, 'shred'), k.down * F);
      const DE = awP(h, 'weakenNextBasic'); // Dim the Eye: on the enemy Unblinking actually hit; a recast moves it
      if (DE && s.boss.alive) { for (const x of s.enemies) if (x.dimBy === h.id) { x.dimT = 0; x.dim = 0; x.dimBy = null; } s.boss.dimT = DE.seconds; s.boss.dim = DE.reduction; s.boss.dimBy = h.id; }
    } },
    blink: {
      ready: s => { const e = markFoe(s); return !!e && !e.markDelayed; },
      cast(s, h, k, P, F) {
        const e = markFoe(s), m = e && e.mark, delay = +(k.delay * F * ctlMult(s)).toFixed(1);
        if (m && !e.markDelayed) { m.left += delay; m.total += delay; e.markDelayed = true; note(s, 'delay', `${h.name} delayed the Crushing Slam by ${delay}s.`, { good: true }); return 'delay'; }
        refocus(s).stunT = Math.max(s.boss.stunT, k.stun * F * ctlMult(s)); return 'stun';
      },
    },
    remedy: {
      ready: s => living(s).some(a => a.hp / a.maxHp < 0.8),
      cast(s, h, k, P) {
        const t = lowest(s), amt = h.st.matk * k.mult * P, eff = t.burnT > 0 ? amt * 0.5 : amt, got = healHero(s, h, t, amt);
        const SC = awP(h, 'shareOverheal'), spare = eff - got; // Second Cup: unused primary healing, once, never recursive
        if (SC && spare > 0) { const a = woundedOther(s, t); if (a) { healHero(s, h, a, Math.min(spare * SC.overhealFraction, a.maxHp * SC.recipientMaxHpCap)); awFx(s, h, SC, a.id); } }
        return t.id;
      },
    },
    rain: {
      ready: s => living(s).filter(a => a.burnT > 0).length >= 2,
      cast(s, h, k, P) { living(s).forEach(a => { a.burnT = 0; healHero(s, h, a, h.st.matk * k.mult * P); }); },
    },
    drumroll: {
      cast(s, h, k, P, F) {
        const t = living(s).filter(a => a !== h && a.energy < 100).sort((a, b) => b.energy - a.energy)[0];
        if (t) gainEnergy(s, t, k.energy * F);
        return t && t.id;
      },
    },
    riptide: {
      cast(s, h, k, P, F) {
        for (let i = 0; i < k.pulses; i++) {
          later(s, i * k.gap, () => {
            if (!h.alive) return;
            emit(s, { type: 'fx', fx: 'pulse', source: h.id, n: i });
            const UC = awP(h, 'thirdPulseScale'); // Undertow Crest: that one already-scheduled pulse
            const hit = UC && i === UC.packetIndex1 - 1, r = damageBoss(s, h, hit ? atkOf(h) * k.mult * P * (1 + UC.damageBonus) : atkOf(h) * k.mult * P, { kind: 'skill' });
            if (hit && r) awFx(s, h, UC, r.target && r.target.eid);
            if (i === k.pulses - 1 && !s.over) undertow(s, h, F);
          });
        }
      },
    },
    coral: {
      cast(s, h, k) {
        const alive = living(s);
        const last = s.ow && alive.find(a => a.id === s.ow.lastHit); // Outworld: no rows. Taunter, else last direct victim, else lowest HP %
        const t = alive.find(a => a.tauntT > 0) || (s.ow ? last || lowestSlot(s) : alive.filter(a => a.row === alive[0].row).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]);
        if (t.coral > 0) shatterCoral(s, t);
        t.coral = k.hits; t.coralT = k.secs; t.coralBy = h.id;
        return t.id;
      },
    },
    rhythm: { cast(s, h, k, P, F) { const FB = awP(h, 'rhythmBasicBoost'); living(s).forEach(a => { a.hasteT = k.secs; a.haste = k.up * F; if (FB) a.beat = FB.damageBonus; }); } }, // First Beat: one boosted basic each
    // ---- Roster expansion green/blue
    warmglow: {
      ready: s => living(s).some(a => a.hp / a.maxHp < 0.8),
      cast(s, h, k, P) {
        const t = lowest(s); healHero(s, h, t, h.st.matk * k.mult * P);
        const LH = awP(h, 'wardAfterWarmGlow'); // Lantern Hood: the recipient's HP % after the heal
        if (LH && t.alive && t.hp / t.maxHp < LH.recipientBelowHp) { awShield(s, h, t, t.maxHp * LH.recipientMaxHpFraction, LH.seconds); awFx(s, h, LH, t.id); }
        return t.id;
      },
    },
    beaconward: {
      cast(s, h, k, P) {
        const back = s.ow ? [] : living(s).filter(a => a.row === 'back'), pool = back.length ? back : living(s); // Outworld: lowest HP % overall
        const t = pool.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        const amt = round(h.maxHp * k.pct * P); t.shield = Math.max(t.shield, amt); t.shieldT = Math.max(t.shieldT, k.secs); s.stats[h.id].shield += amt;
        return t.id;
      },
    },
    braceup: { cast(s, h, k, P, F) { h.armorUpT = k.secs; h.armorUp = k.up * F; const RS = awP(h, 'shieldOnBraceUp'); if (RS) { awShield(s, h, h, h.maxHp * RS.selfMaxHpFraction, RS.seconds); awFx(s, h, RS); } } }, // Rivet Shell // same timed Armor buff as Iron Hide: refreshes, never stacks
    hatchslam: {
      cast(s, h, k, P, F) {
        const e = focus(s); if (!e) return;
        damageBoss(s, h, atkOf(h) * k.mult * P, { kind: 'skill' });
        if (e.alive) e.weaken = Math.max(e.weaken, Math.min(capOf(s, 'weaken'), k.weaken * F));
        return e.eid;
      },
    },
    tangledthread: {
      cast(s, h, k, P, F) {
        const e = focus(s); if (!e) return;
        e.tangleT = k.secs; e.tangle = Math.min(capOf(s, 'shred'), k.down * F); // refreshes, never stacks
        emit(s, { type: 'fx', fx: 'tangle', source: h.id, target: e.eid });
        const SF_ = awP(h, 'gainEnergyOnTangledBasic'); // Snared Fist: this enemy's next HP-damaging basic, once per cast
        if (SF_) { for (const x of s.enemies) if (x.snareBy === h.id) { x.snareT = 0; x.snareBy = null; } e.snareT = SF_.seconds; e.snareBy = h.id; }
        return e.eid;
      },
    },
    curtaincall: {
      cast(s, h, k, P, F) {
        const e = focus(s); if (!e) return;
        damageBoss(s, h, atkOf(h) * k.mult * P, { kind: 'skill' });
        if (e.alive && !e.cfg.controlImmune && !(e.curtainT > 0) && !(e.threadT > 0)) { e.curtainT = k.secs; e.curtainDelay = +(k.delay * ctlMult(s)).toFixed(2); }
        return e.eid;
      },
    },
  };

  function skillStep(s, h, dt) {
    for (const tier of ['green', 'blue']) {
      const k = h[tier]; if (!k) continue; // this kit has no skill in that tier
      const def = SKILLS[k.key];
      if (h.cd[tier] > 0) { h.cd[tier] -= dt; continue; }
      if (def.ready && !def.ready(s, h, k)) { h.held[tier] += dt; if (h.held[tier] < (k.hold || 0)) continue; }
      h.held[tier] = 0; h.cd[tier] = k.cd;
      s.stats[h.id].skills++;
      const ev = { type: 'skill', source: h.id, tier, key: k.key, name: k.name };
      emit(s, ev);
      const target = def.cast(s, h, k, h.pw[tier], h.bf[tier]);
      if (target) ev.target = target; // on the skill event itself, not on whatever the cast emitted last
      if (s.over) return;
    }
  }

  // Player (or auto) action. Never throws: returns { ok, reason }.
  function useUlt(s, slot) {
    if (s.over) return { ok: false, reason: 'battle-over' };
    const h = s.heroes[slot];
    if (!h) return { ok: false, reason: 'no-such-hero' };
    if (!h.alive) return { ok: false, reason: 'hero-down' };
    if (h.energy < 100) return { ok: false, reason: 'not-enough-energy' };
    if (s.transition > 0) return { ok: false, reason: 'between-waves' };
    const can = ULT_CAN[h.ult.key];
    if (can && !can(s, h)) return { ok: false, reason: 'no-target' };
    h.energy = 0;
    s.stats[h.id].ults++;
    emit(s, { type: 'ult', source: h.id, text: `${h.name}: ${h.ult.name}` });
    const target = ULTS[h.ult.key](s, h);
    if (target) s.events.filter(e => e.type === 'ult' && e.source === h.id).pop().target = target;
    return { ok: true };
  }

  // ---- Boss mechanics --------------------------------------------------------------
  // Mechanics belong to the foe that has them (e.cfg). Their timers count from the start of the wave (s.waveT);
  // in Rift boss mode there is one wave, so that is the fight clock.
  function startWard(s, e) {
    const W = e.cfg.ward;
    const amt = e.tideT > 0 ? round(W.amount * (1 - e.tideWeaker)) : W.amount;
    e.ward = { hp: amt, max: amt, left: W.duration, total: W.duration };
    refocus(s);
    emit(s, { type: 'fx', fx: 'ward-up', source: e.eid });
    note(s, 'ward-up', 'Rift Ward went up.');
    if (s.pal.id === 'spark') living(s).forEach(h => { h.energy = Math.min(100, h.energy + 20); });
  }

  function breakWard(s, e) {
    const W = e.cfg.ward, w = e.ward;
    e.ward = null;
    e.staggerT = W.staggerSecs;
    refocus(s);
    emit(s, { type: 'fx', fx: 'ward-break', source: e.eid });
    note(s, 'ward-broken', `Broke Rift Ward with ${sec(w.left)} to spare. ${s.multi ? e.name : 'Boss'} staggered.`, { good: true, spare: w.left });
  }

  function burstWard(s, e) {
    const W = e.cfg.ward, w = e.ward;
    e.ward = null;
    refocus(s);
    const held = living(s).filter(h => h.energy >= 100 && ['smash', 'flurry', 'hex', 'volley', 'rally', 'tide'].includes(h.ult.key)).map(h => h.name);
    let total = 0;
    emit(s, { type: 'fx', fx: 'ward-burst', source: e.eid });
    for (const h of living(s)) {
      total += damageHero(s, h, W.blastDmg * (e.tideT > 0 ? 1 - e.tideWeaker : 1), { kind: 'blast', type: 'magic' }).lost;
      if (h.alive) { h.burnT = W.burnSecs; h.burnDps = W.burnDps; }
    }
    emit(s, { type: 'warn', text: 'Rift Ward exploded!' });
    note(s, 'ward-burst', `Rift Ward exploded for ${fmt(total)} team damage plus Rift Burn. It had ${fmt(w.hp)} shield left.`,
      { bad: true, total, remaining: w.hp, held, duration: W.duration });
  }

  function startMark(s, e) {
    const alive = living(s);
    if (!alive.length) return;
    const taunter = alive.find(h => h.tauntT > 0);
    let target = taunter;
    if (!target) {
      let pool = alive.filter(h => h.row !== 'front');
      if (!pool.length) pool = alive;
      target = pool.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0];
    }
    const M = e.cfg.mark;
    e.mark = { target: target.id, first: target.id, left: M.windup, total: M.windup };
    e.markDelayed = false;
    emit(s, { type: 'fx', fx: 'mark', target: target.id, source: e.eid });
    note(s, 'mark', `${s.multi ? e.name : 'Boss'} marked ${target.name}.`);
  }

  function slam(s, e) {
    const m = e.mark, M = e.cfg.mark;
    e.mark = null;
    const h = s.heroes.find(x => x.id === m.target);
    if (!h || !h.alive) return;
    const ready = living(s).filter(x => x !== h && x.energy >= 100 && ['taunt', 'barrier', 'mend'].includes(x.ult.key)).map(x => x.name);
    emit(s, { type: 'fx', fx: 'slam', target: h.id, source: e.eid });
    const r = damageHero(s, h, M.slamDmg, { kind: 'slam', exact: true, type: 'phys', noDodge: true, single: true, src: e });
    const how = r.intercepted ? 'hatch' : m.target !== m.first ? 'taunt' : r.absorbed > 0 ? 'shield' : 'hp';
    if (!h.alive) {
      note(s, 'slam', `Crushing Slam killed ${h.name}.`, { bad: true, killed: true, hero: h.id, ready, windup: M.windup });
    } else {
      const why = how === 'hatch' ? ' (Hatch Guard took it)' : how === 'taunt' ? ' (taunted)' : how === 'shield' ? ` (shield soaked ${fmt(r.absorbed)})` : '';
      note(s, 'slam', `${h.name} survived Crushing Slam${why}.`, { good: true, killed: false, hero: h.id });
    }
  }

  // Who a foe's basic attack hits: a taunting hero first; then 'front' foes pick the front-most row, 'back' foes
  // the back-most row (a random hero within that row).
  function foeTarget(s, e) {
    const alive = living(s);
    const t = alive.find(h => h.tauntT > 0);
    if (t) return t;
    if (s.ow) return alive.length ? alive[Math.floor(s.rng() * alive.length)] : null; // Outworld: seeded pick in stable id order
    if (e.targets === 'lowest') return alive.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0] || null;
    const rows = e.targets === 'back' ? s.data.rules.rows.slice().reverse() : s.data.rules.rows;
    for (const r of rows) {
      const inRow = alive.filter(h => h.row === r);
      if (inRow.length) return inRow[Math.floor(s.rng() * inRow.length)];
    }
    return null;
  }

  // Guard: cfg.guard = { when: 'start' | 'half' | 'every', first, every, pct, secs, ally }. Raises a shield worth pct of
  // the holder's max HP for secs. ally: true puts it on the most hurt living foe (itself included) instead.
  function guardStep(s, b, dt) {
    const G = b.cfg.guard;
    if (b.guard) { b.guard.left -= dt; if (b.guard.left <= 0) b.guard = null; }
    let go = false;
    if (G.when === 'start') { if (b.guardT !== Infinity) { b.guardT = Infinity; go = true; } }
    else if (G.when === 'half') { if (!b.guardHalf && b.hp <= b.maxHp / 2) { b.guardHalf = true; go = true; } }
    else { b.guardT -= dt; if (b.guardT <= 0) { b.guardT += G.every; go = true; } }
    if (!go) return;
    const t = G.ally ? livingFoes(s).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0] : b;
    if (!t) return;
    const hp = round(t.maxHp * G.pct);
    t.guard = { hp, max: hp, left: G.secs };
    emit(s, { type: 'fx', fx: 'guard-up', source: b.eid, target: t.eid });
    note(s, 'guard', `${b.name} raised a guard${t !== b ? ` on ${t.name}` : ''} (${fmt(hp)}).`);
  }
  function foeStep(s, b, dt) {
    const C = b.cfg, T = s.waveT;
    if (b.hexT > 0) b.hexT -= dt;
    if (b.staggerT > 0) b.staggerT -= dt;
    if (b.shredT > 0) b.shredT -= dt;
    if (b.stunT > 0) b.stunT -= dt;
    if (b.underT > 0) b.underT -= dt;
    if (b.slowT > 0) b.slowT -= dt;
    if (b.tideT > 0) b.tideT -= dt;
    // Alice's mark and Loose Thread's window run on the clock, stunned or not
    if (b.strT > 0) { b.strT -= dt; if (b.strT <= 0) { b.strT = 0; b.strBy = null; } }
    if (b.threadT > 0) { b.threadT -= dt; if (b.threadT <= 0) b.threadT = 0; }
    if (b.tangleT > 0) { b.tangleT -= dt; if (b.tangleT <= 0) { b.tangleT = 0; b.tangle = 0; } }
    if (b.curtainT > 0) { b.curtainT -= dt; if (b.curtainT <= 0) { b.curtainT = 0; b.curtainDelay = 0; } }
    // Awakening marks on this enemy run on the clock too (each belongs to one hero; a recast moves it)
    if (b.chainT > 0) { b.chainT -= dt; if (b.chainT <= 0) { b.chainT = 0; b.chain = 0; b.chainBy = null; } }
    if (b.nightT > 0) { b.nightT -= dt; if (b.nightT <= 0) { b.nightT = 0; b.nightBy = null; b.nightLeft = 0; } }
    if (b.dimT > 0) { b.dimT -= dt; if (b.dimT <= 0) { b.dimT = 0; b.dim = 0; b.dimBy = null; } }
    if (b.snareT > 0) { b.snareT -= dt; if (b.snareT <= 0) { b.snareT = 0; b.snareBy = null; } }

    if (C.ward && b.nextWard < C.ward.times.length && T >= C.ward.times[b.nextWard]) { b.nextWard++; startWard(s, b); }
    if (b.ward) { b.ward.left -= dt; if (b.ward.left <= 0) { burstWard(s, b); if (s.over) return; } }

    if (C.mark && b.nextMark < C.mark.times.length && T >= C.mark.times[b.nextMark]) { b.nextMark++; startMark(s, b); }
    if (b.mark) { b.mark.left -= dt; if (b.mark.left <= 0) { slam(s, b); if (s.over) return; } }

    if (C.enrage && !b.enraged && T >= C.enrage.at) {
      b.enraged = true;
      emit(s, { type: 'fx', fx: 'enrage', source: b.eid });
      note(s, 'enrage', `${s.multi ? b.name : 'Boss'} enraged with ${round(100 * b.hp / b.maxHp)}% HP left.`, { bad: true });
    }
    if (C.guard) guardStep(s, b, dt);
    if (C.ow && s.ow) { owStep(s, b, dt); if (s.over || s.ow.tell) return; } // no basics during a windup
    if (b.staggerT > 0 || b.stunT > 0) return;
    const mult = b.enraged ? 1 + C.enrage.atkPerSec * (T - C.enrage.at) : 1;
    // Lantern-style healers mend the most hurt foe (including themselves)
    if (C.heal) {
      b.healT -= dt;
      if (b.healT <= 0) {
        b.healT += C.heal.every;
        const t = livingFoes(s).filter(x => x.hp < x.maxHp).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
        if (t) { const got = round(Math.min(t.maxHp - t.hp, t.maxHp * C.heal.pct)); t.hp += got; emit(s, { type: 'heal', target: t.eid, source: b.eid, amount: got }); }
      }
    }
    // Rift Bolt: magic damage on a random back-row hero (or the furthest-back row that has anyone)
    if (C.bolt) {
      b.boltT -= dt;
      if (b.boltT <= 0) {
        b.boltT += C.bolt.every;
        const alive = living(s);
        // back row first; if it has fewer heroes than targets, the next row forward fills in
        const order = s.data.rules.rows.slice().reverse().flatMap(r => {
          const inRow = alive.filter(h => h.row === r);
          for (let i = inRow.length - 1; i > 0; i--) { const j = Math.floor(s.rng() * (i + 1)); [inRow[i], inRow[j]] = [inRow[j], inRow[i]]; }
          return inRow;
        });
        for (const t of order.slice(0, C.bolt.targets || 1)) {
          emit(s, { type: 'fx', fx: 'bolt', target: t.id, source: b.eid });
          damageHero(s, t, b.matk * C.bolt.mult * mult * (b.tideT > 0 ? 1 - b.tideWeaker : 1), { kind: 'bolt', type: 'magic', single: (C.bolt.targets || 1) === 1, src: b });
          if (s.over) return;
        }
      }
    }
    b.atkTimer -= dt * (b.slowT > 0 ? 1 - b.slow : 1) * (b.threadT > 0 ? 1 - b.threadSlow : 1);
    if (b.atkTimer > 0) return;
    if (b.curtainT > 0) { // Curtain Call: this basic comes late, once (Loose Thread's slow takes priority)
      const d = b.threadT > 0 ? 0 : b.curtainDelay; b.curtainT = 0; b.curtainDelay = 0;
      if (d > 0) { b.atkTimer += d; emit(s, { type: 'fx', fx: 'curtain', source: b.eid }); return; }
    }
    b.atkTimer += b.aspd;
    b.threadT = 0; // Loose Thread: one slowed wind-up at most
    const target = foeTarget(s, b);
    const w0 = b.weaken, weak = 1 - w0; b.weaken = 0;
    if (!target) return;
    const raw = (b.dmg === 'magic' ? b.matk : b.patk) * mult * weak;
    if (b.strT > 0) { // Pull the Strings: this basic is spent on the nearest other foe, or lands normally if there's none
      const by = s.heroes.find(x => x.id === b.strBy), to = stringsRecipient(s, b);
      b.strT = 0; b.strBy = null;
      if (to && by) {
        emit(s, { type: 'attack', source: b.eid, target: to.eid, forced: true, from: target.id });
        emit(s, { type: 'fx', fx: 'strings-pull', source: b.eid, target: to.eid, by: by.id });
        note(s, 'strings', `${b.name}'s attack was pulled into ${to.name}.`, { good: true });
        const share = relicB(by, 'redirectDamagePoints') ? Math.min(1, by.ult.mult + relicB(by, 'redirectDamagePoints')) : by.ult.mult; // Scarlet Spool
        damageFoeByFoe(s, b, to, raw * share, by.id);
        if (b.alive && by.passive && by.passive.key === 'loosethread') { b.threadT = by.passive.secs; b.threadSlow = by.passive.slow; }
        const DS = awP(by, 'delayRedirectVictimBasic'); // Dropped Stitch: the foe that got hit, through Curtain Call's one-delay rule
        if (DS && to.alive && !to.isBoss && !to.cfg.controlImmune && !(to.strT > 0) && !(to.curtainT > 0) && !(to.threadT > 0)) {
          to.curtainT = DS.ttl; to.curtainDelay = +(DS.seconds * ctlMult(s)).toFixed(2); awFx(s, by, DS, to.eid);
        }
        return;
      }
    }
    emit(s, { type: 'attack', source: b.eid, target: target.id });
    let hit = raw;
    if (b.dimT > 0 && b.dim > 0) { // Dim the Eye: this one basic; with a weaken on it too, only the stronger applies
      hit = (b.dmg === 'magic' ? b.matk : b.patk) * mult * (1 - Math.max(w0, b.dim));
      const by = s.heroes.find(x => x.id === b.dimBy); b.dimT = 0; b.dim = 0; b.dimBy = null;
      if (by) awFx(s, by, by.aw.weakenNextBasic, b.eid);
    }
    const r = damageHero(s, target, hit, { type: b.dmg, kind: 'hit', single: true, src: b });
    if (b.snareT > 0 && r.lost > 0 && !r.intercepted) { // Snared Fist: a real HP-damaging basic, not a redirected one
      const by = s.heroes.find(x => x.id === b.snareBy); b.snareT = 0; b.snareBy = null;
      if (by && by.alive) { by.energy = Math.min(100, by.energy + by.aw.gainEnergyOnTangledBasic.energy); awFx(s, by, by.aw.gainEnergyOnTangledBasic); }
    }
  }
  function bossStep(s, dt) {
    for (const e of s.enemies) { if (!e.alive) continue; foeStep(s, e, dt); if (s.over) return; }
  }

  // ---- Outworld boss mechanics ------------------------------------------------------------
  // One telegraph at a time, on its own clock (first, then every interval after each start), separate from the Rift
  // Ward, slam marks and Story guards. The boss throws no basics while a windup is up. Party hits land on every living
  // hero in stable id order; taunt and Hatch Guard only ever touch single-target basics.
  //  guard_break (The Glass Archivist): Fracture Guard, a barrier worth guardBaseHpFraction of the boss's max HP at this
  //    rank, for the windup. Break it in time: Verdict is cancelled and the boss staggers. It holds: the barrier
  //    clears and Verdict hits the whole party once for verdictAtkMult x attack (magic).
  //  anchor_slam (The Anchorback): Anchor Slam hits the party for slamAtkMult x attack (physical, can't be dodged).
  //    brace() inside the windup gives the squad a braceWindow-second guard and starts braceCooldown; if the guard is
  //    still up at impact the slam deals slamIfBracedMult of its damage. Too early and it runs out first.
  //  static_dive (The Stormkite): marks two different living heroes (one if only one is left), seeded, picked from
  //    stable id order. Those two are hit at impact, whoever is standing then (no retargeting). The first damaging ult
  //    packet that lands before impact cancels the whole dive and grounds the boss for `stagger` seconds.
  // Same-instant rule (all modes): enemies act before heroes inside a tick, and a "win" with no hero standing is a loss.
  function owStep(s, b, dt) {
    const O = s.ow, M = O.M;
    if (O.braceCd > 0) O.braceCd = Math.max(0, O.braceCd - dt);
    if (O.braceT > 0 || O.tell) O.braceT -= dt; // runs out on the same clock as the windup (may go negative: spent)
    if (!O.tell && s.waveT >= O.next - 1e-9) { O.next += M.interval; owTell(s, b); }
    if (O.tell) { O.tell.left -= dt; if (O.tell.left <= 1e-9) owResolve(s, b); }
  }
  function owTell(s, b) {
    const O = s.ow, M = O.M, T = { kind: M.kind, left: M.windup, total: M.windup, targets: null, braced: false };
    O.tell = T; O.counts.tells++; O.braceT = 0;
    if (M.kind === 'guard_break') {
      const hp = Math.max(1, round(b.maxHp * M.guardBaseHpFraction));
      b.fracture = { hp, max: hp };
      emit(s, { type: 'fx', fx: 'fracture-up', source: b.eid, amount: hp });
      note(s, 'ow-tell', `${b.name} raised Fracture Guard (${fmt(hp)}). Break it within ${sec(M.windup)} or Verdict hits everyone.`);
    } else if (M.kind === 'anchor_slam') {
      emit(s, { type: 'fx', fx: 'anchor-windup', source: b.eid });
      note(s, 'ow-tell', `${b.name} heaved its anchor: Anchor Slam in ${sec(M.windup)}. Brace!`);
    } else if (M.kind === 'static_dive') {
      const pool = living(s).slice(); // already stable id order
      const pick = [];
      while (pick.length < 2 && pool.length) pick.push(pool.splice(Math.floor(s.rng() * pool.length), 1)[0]);
      T.targets = pick.map(h => h.id);
      emit(s, { type: 'fx', fx: 'dive-mark', source: b.eid, targets: T.targets.slice() });
      note(s, 'ow-tell', `${b.name} lit up ${pick.map(h => h.name).join(' and ')}: Static Dive in ${sec(M.windup)}.`);
    }
  }
  function owResolve(s, b) {
    const O = s.ow, M = O.M, T = O.tell, atk = M.kind === 'anchor_slam' ? b.patk : b.matk;
    O.tell = null;
    let total = 0;
    const hitAll = (raw, o) => { for (const h of living(s)) { total += damageHero(s, h, raw, o).lost; if (s.over) return; } };
    if (M.kind === 'guard_break') {
      b.fracture = null; O.counts.landed++;
      emit(s, { type: 'fx', fx: 'verdict', source: b.eid });
      hitAll(atk * M.verdictAtkMult, { kind: 'verdict', type: 'magic', noDodge: true });
      note(s, 'ow-hit', `Fracture Guard held: Verdict hit the party for ${fmt(total)}.`, { bad: true, total });
    } else if (M.kind === 'anchor_slam') {
      const braced = T.braced && O.braceT - T.left >= -1e-6; // guard still up at impact (same clock as the windup)
      O.braceT = 0;
      if (braced) O.counts.countered++; else O.counts.landed++;
      emit(s, { type: 'fx', fx: 'anchor-slam', source: b.eid, braced });
      hitAll(atk * M.slamAtkMult * (braced ? M.slamIfBracedMult : 1), { kind: 'anchor', type: 'phys', noDodge: true });
      note(s, 'ow-hit', braced ? `Braced! Anchor Slam hit for ${fmt(total)} (${Math.round(100 * M.slamIfBracedMult)}% damage).`
        : `Anchor Slam hit the party for ${fmt(total)}${T.braced ? ' (the brace ran out before impact)' : ''}.`, braced ? { good: true, total } : { bad: true, total });
    } else if (M.kind === 'static_dive') {
      O.counts.landed++;
      emit(s, { type: 'fx', fx: 'dive', source: b.eid, targets: T.targets.slice() });
      for (const id of T.targets) {
        const h = s.heroes.find(x => x.id === id); if (!h || !h.alive) continue; // a fallen target isn't swapped for another
        total += damageHero(s, h, atk * M.diveAtkMult, { kind: 'dive', type: 'magic', noDodge: true }).lost;
        if (s.over) break;
      }
      note(s, 'ow-hit', `Static Dive landed for ${fmt(total)}.`, { bad: true, total });
    }
  }
  function breakFracture(s, b, h) {
    const O = s.ow;
    b.fracture = null;
    if (!O || !O.tell || O.tell.kind !== 'guard_break') return;
    const left = O.tell.left;
    O.tell = null; O.counts.countered++;
    b.staggerT = Math.max(b.staggerT, O.M.breakStagger);
    emit(s, { type: 'fx', fx: 'fracture-break', source: b.eid, by: h && h.id });
    note(s, 'ow-counter', `Broke Fracture Guard with ${sec(Math.max(0, left))} to spare: Verdict cancelled.`, { good: true, spare: left });
  }
  function diveCancel(s, b, h) {
    const O = s.ow, left = O.tell.left;
    O.tell = null; O.counts.countered++;
    b.staggerT = Math.max(b.staggerT, O.M.stagger);
    emit(s, { type: 'fx', fx: 'dive-cancel', source: b.eid, by: h.id });
    note(s, 'ow-counter', `${h.name}'s ${h.ult.name} knocked the Stormkite out of its dive with ${sec(Math.max(0, left))} to spare.`, { good: true, spare: left });
  }
  // The Anchorback's Brace control (key B / the Brace button). Never throws: { ok, reason }.
  //  no-brace: not this fight; no-windup: nothing to brace for (missed press, nothing spent);
  //  cooldown / already: refused, no mitigation.
  function brace(s) {
    if (!s || !s.ow || s.ow.M.kind !== 'anchor_slam') return { ok: false, reason: 'no-brace' };
    if (s.over) return { ok: false, reason: 'battle-over' };
    const O = s.ow;
    if (!O.tell) return { ok: false, reason: 'no-windup' };
    if (O.tell.braced) return { ok: false, reason: 'already' };
    if (O.braceCd > 0) return { ok: false, reason: 'cooldown', left: O.braceCd };
    O.tell.braced = true; O.braceT = O.M.braceWindow; O.braceCd = O.M.braceCooldown;
    emit(s, { type: 'fx', fx: 'brace', source: 'party' });
    note(s, 'brace', `Braced with ${sec(Math.max(0, O.tell.left))} to impact.`);
    return { ok: true };
  }
  // What the HUD and smart Auto read: the windup in progress (or null) and seconds to the next one.
  function owStatus(s) {
    if (!s || !s.ow) return null;
    const O = s.ow, b = s.enemies[0];
    return { kind: O.M.kind, tell: O.tell, nextIn: O.tell ? null : Math.max(0, O.next - s.waveT), braceCd: O.braceCd, braceT: Math.max(0, O.braceT),
      fracture: b && b.fracture ? { hp: b.fracture.hp, max: b.fracture.max } : null };
  }
  // Smart Auto for Outworld: damage ults go into the counterplay (break the guard, stop the dive) unless there's time to
  // recharge before the next windup; shields and heals wait for party hits. Auto never presses Brace.
  const DAMAGE_ULT = { smash: 1, flurry: 1, volley: 1, hex: 1, tide: 1 };
  function owAuto(s) {
    const fired = [], O = s.ow, M = O.M, b = s.enemies[0];
    const fire = h => { if (useUlt(s, h.slot).ok) fired.push(h.slot); };
    const alive = living(s), avg = alive.reduce((a, h) => a + h.hp / h.maxHp, 0) / Math.max(1, alive.length);
    for (const h of alive.filter(x => x.energy >= 100)) {
      const T = O.tell, soon = T ? 0 : O.next - s.waveT, k = h.ult.key;
      const party = T && (M.kind === 'anchor_slam' || (M.kind === 'guard_break' && b.fracture && b.fracture.hp > b.maxHp * 0.02));
      if (DAMAGE_ULT[k] || k === 'rally') {
        const recharge = 100 / (s.data.rules.energyPerAttack / h.aspd);
        const counter = M.kind === 'static_dive' ? !!T : M.kind === 'guard_break' ? !!b.fracture : false;
        if (counter || M.kind === 'anchor_slam' || b.staggerT > 0 || soon > recharge * s.data.rules.autoHold + 0.5) fire(h);
      } else if (k === 'barrier') { if ((party && T.left <= 1.2) || (!T && avg < 0.6)) fire(h); }
      else if (k === 'mend') { if (alive.some(x => x.hp / x.maxHp < 0.4) || avg < 0.6) fire(h); }
      else if (k === 'light') { if (party || alive.some(x => x.hp / x.maxHp < 0.7)) fire(h); }
      else fire(h); // taunt, hatch, strings (refused with no target: energy kept)
    }
    return fired;
  }

  // ---- Main step ---------------------------------------------------------------------
  function step(s, dt) {
    if (s.over) return;
    s.time += dt;
    if (s.transition > 0) { s.transition -= dt; if (s.transition <= 1e-9) spawnWave(s, s.wave + 1); return; } // wave pause: nothing ticks
    s.waveT += dt;
    if (s.later.length) {
      const due = s.later.filter(x => x.at <= s.time + 1e-9);
      if (due.length) { s.later = s.later.filter(x => x.at > s.time + 1e-9); for (const x of due) { x.run(); if (s.over) return; } }
    }
    bossStep(s, dt);
    if (s.over) return;
    refocus(s);
    for (const h of s.heroes) {
      if (s.transition > 0) break; // the wave just ended: the rest of this tick is pause
      if (!h.alive) continue;
      if (h.burnT > 0) {
        h.burnT -= dt;
        h.hp -= h.burnDps * dt;
        if (h.hp <= 0) { killHero(s, h, 'burn'); if (s.over) return; continue; }
      }
      if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0) h.shield = 0; }
      if (h.tauntT > 0) h.tauntT -= dt;
      if (h.buffT > 0) h.buffT -= dt;
      if (h.armorUpT > 0) h.armorUpT -= dt;
      if (h.mdefUpT > 0) h.mdefUpT -= dt;
      if (h.temperT > 0) h.temperT -= dt;
      if (h.hasteT > 0) h.hasteT -= dt;
      if (h.hatchT > 0) { h.hatchT -= dt; if (h.hatchT <= 0) h.hatchT = 0; }
      if (h.lightT > 0) { h.lightT -= dt; if (h.lightT <= 0) lightExpired(s, h); }
      if (h.coral > 0) { h.coralT -= dt; if (h.coralT <= 0) { shatterCoral(s, h); if (s.over) return; } }
      skillStep(s, h, dt);
      if (s.over) return;
      if (!h.alive) continue;
      h.atkTimer -= dt * (h.hasteT > 0 ? 1 + h.haste : 1);
      if (h.atkTimer <= 0) {
        h.atkTimer += h.aspd;
        emit(s, { type: 'attack', source: h.id });
        const beat = h.beat > 0 && h.hasteT > 0; // First Beat: one boosted basic per ally per Battle Rhythm
        const r = damageBoss(s, h, beat ? atkOf(h) * (h.gray.mult || 1) * h.pw.gray * (1 + h.beat) : atkOf(h) * (h.gray.mult || 1) * h.pw.gray, { canCrit: true, basic: true });
        if (beat && r) { h.beat = 0; const g = s.heroes.find(x => awP(x, 'rhythmBasicBoost')); if (g) awFx(s, g, g.aw.rhythmBasicBoost, h.id); }
        if (s.over) return;
        if (s.transition > 0) break;
        gainEnergy(s, h, s.data.rules.energyPerAttack);
        if (h.healsOnAttack) healHero(s, h, lowest(s), h.st.matk * h.healsOnAttack * h.pw.gray);
      }
    }
    // time limit: per wave in Story (waveSecs), the whole fight in Rift boss mode
    if (!s.over && s.transition <= 0 && s.waveT >= (s.waveSecs || s.data.rules.maxFightSecs)) finish(s, 'boss', 'timeout');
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
    if (s.ow) return owAuto(s);

    if (s.transition > 0) return fired; // hold ults through the wave pause
    const b = mechOwner(s), B = b.cfg, T = s.waveT;
    const wardFoe = () => s.enemies.find(e => e.alive && e.ward), mf = markFoe(s); // re-read: an ult fired in this loop can break the ward
    const nextWardAt = B.ward ? B.ward.times[b.nextWard] : null;
    const wardSoon = nextWardAt != null ? nextWardAt - T : Infinity;
    const marksLeft = !!B.mark && b.nextMark < B.mark.times.length;
    const mark = mf && mf.mark;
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
          else if (wardFoe() && wardFoe().ward.left <= 1 && wardFoe().ward.hp > 300) fire(h);
          else if (!mark && !marksLeft && !wardFoe() && wardSoon === Infinity && avg < 0.75) fire(h);
          break;
        }
        case 'mend': {
          // Also top up a marked hero who wouldn't survive the slam (and isn't being taunted away from it)
          const tgt = mark && s.heroes.find(x => x.id === mark.target);
          const slamWouldKill = tgt && tgt.alive && mark.left <= 1.5 && tgt.hp + tgt.shield < mf.cfg.mark.slamDmg * mitigate(tgt.st.armor, s.data.statRules.defenseK) * 1.05;
          if (slamWouldKill || alive.some(x => x.hp / x.maxHp < 0.4) || avg < 0.6 || alive.filter(x => x.burnT > 0).length >= 3) fire(h);
          break;
        }
        case 'tide': // an uptime effect: weaker wards and bolts, longer control. Keep it rolling.
        case 'strings': // fires only when there is a foe it can mark (useUlt refuses otherwise, keeping the energy)
          fire(h);
          break;
        case 'light': { // cast before the blow: a slam is coming, someone is hurt, or nothing big is left
          const tgt = mark && s.heroes.find(x => x.id === mark.target);
          if ((tgt && tgt.alive) || alive.some(x => x.hp / x.maxHp < 0.7) || (!marksLeft && avg < 0.85)) fire(h);
          break;
        }
        case 'hatch': { // a slam is aimed at someone he covers, or there's no slam left to save it for
          const tgt = mark && s.heroes.find(x => x.id === mark.target);
          if ((tgt && tgt !== h && h.ult.rows.includes(tgt.row)) || !marksLeft) fire(h);
          break;
        }
        default: { // smash, flurry, volley, hex, rally: save for the ward unless there's time to recharge first
          const recharge = 100 / (s.data.rules.energyPerAttack * (1 + s.pal.energyBonus) / h.aspd);
          if (wardFoe() || b.staggerT > 0 || wardSoon > recharge * s.data.rules.autoHold + 0.5) fire(h);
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

    if (s.ow) {
      const O = s.ow, M = O.M, b = s.enemies[0], C = O.counts;
      const what = { guard_break: 'Fracture Guard', anchor_slam: 'Anchor Slam', static_dive: 'Static Dive' }[M.kind];
      const how = { guard_break: 'Break Fracture Guard with any damage before the windup ends.', anchor_slam: 'Press Brace (B) in the last ' + M.braceWindow + 's before the anchor lands. Too early and the guard runs out.', static_dive: 'Land a damaging ult (not a heal or a basic) while its wings glow.' }[M.kind];
      const record = `${what}: ${C.countered} countered, ${C.landed} landed.`;
      if (s.winner === 'heroes') { headline = `${b.name} down in ${sec(s.time)} with ${standing} of ${s.heroes.length} heroes standing.`; tip = C.landed ? `${record} ${how}` : `${record} Clean.`; }
      else if (s.endReason === 'timeout') { headline = `Out of time: ${b.name} had ${round(100 * b.hp / b.maxHp)}% HP left.`; tip = `${record} More damage, or more counters (a stagger is free damage time).`; }
      else { headline = `Squad defeated at ${sec(s.time)}. ${b.name} had ${round(100 * b.hp / b.maxHp)}% HP left.`; tip = `${record} ${how}`; }
      return { win: s.winner === 'heroes', time: s.time, headline, tip, timeline: tl, meter, standing, bossHpPct: b.hp / b.maxHp, wave: 1, waves: 1, fallen: s.fallen.slice(), ow: { boss: O.boss, rank: O.rank, counts: Object.assign({}, C), endReason: s.endReason } };
    }
    if (s.winner === 'heroes') {
      headline = s.multi ? `All ${s.waves} waves cleared in ${sec(s.time)} with ${standing} of ${s.heroes.length} heroes standing.`
        : `Boss down in ${sec(s.time)} with ${standing} of ${s.heroes.length} heroes standing.`;
      const brk = s.timeline.filter(e => e.type === 'ward-broken').sort((a, b) => a.spare - b.spare)[0];
      const save = s.timeline.find(e => e.type === 'mark-moved') || s.timeline.find(e => e.type === 'slam' && !e.killed);
      tip = brk ? `Closest call: ${brk.text.replace('Broke', 'you broke')}` : save ? `Key save: ${save.text}` : 'Clean win. Try a lineup you trust less.';
    } else {
      // A ward explosion only counts as the cause if it actually hurt (a shield can soak it all)
      const teamHp = s.heroes.reduce((n, h) => n + h.maxHp, 0);
      const fail = s.timeline.find(e => (e.type === 'ward-burst' && e.total >= teamHp * 0.1) || (e.type === 'slam' && e.killed));
      const has2 = id => has(s, id);
      if (fail && fail.type === 'ward-burst') {
        headline = `Rift Ward exploded at ${sec(fail.t)}: ${fmt(fail.total)} team damage. It needed ${fmt(fail.remaining)} more damage.`;
        if (fail.held.length) tip = `${fail.held.join(' and ')} had a full ult and held it through the ward.`;
        else if (!has2('anvil')) tip = `${heroLabel(s, 'anvil')}'s ult does +50% to wards. Or save every damage ult until the ward goes up.`;
        else if (s.pal.id !== 'spark') tip = `${nameOf(s.data.pals.find(p => p.id === 'spark'))} gives every hero +20 energy the moment the ward goes up.`;
        else tip = `Fire your damage ults inside the ${fail.duration}s ward window, not before it. ${heroLabel(s, 'hexer')}'s Evil Eye (+${Math.round(100 * s.data.tuning.hexVuln)}%) stacks with everything.`;
      } else if (fail) {
        const who = s.heroes.find(h => h.id === fail.hero);
        headline = `Crushing Slam killed ${who.name} at ${sec(fail.t)}.`;
        if (fail.ready.length) tip = `${fail.ready.join(' and ')} had a full ult ready during the 2.5s windup and didn't use it.`;
        else if (!has2('taunt')) tip = `${heroLabel(s, 'taunt')}'s ult pulls the mark onto a tank, who shrugs it off.`;
        else if (!has2('warden')) tip = `${heroLabel(s, 'warden')}'s barrier, fired during the windup, soaks most of the slam.`;
        else tip = 'The slam picks the lowest-HP hero in the middle and back rows. Keep them topped up before it lands.';
      } else if (s.boss.enraged || s.endReason === 'timeout') {
        headline = s.multi ? `Out of time in wave ${s.wave}: ${s.boss.name} had ${round(100 * s.boss.hp / s.boss.maxHp)}% HP left.`
          : `Out of time: the boss enraged with ${round(100 * s.boss.hp / s.boss.maxHp)}% HP left.`;
        tip = 'Not enough damage. Swap a tank or support for a Duelist or Archer, and burst during staggers (+30% damage).';
      } else {
        const d = s.timeline.find(e => e.type === 'death');
        headline = d ? `${s.heroes.find(h => h.id === d.hero).name} went down at ${sec(d.t)} to steady damage, and it snowballed.` : 'Squad defeated.';
        tip = has(s, 'healer') ? 'Put a second tank in front so the boss splits its hits.' : `Bring ${heroLabel(s, 'healer')}, or a second tank to split the boss's hits.`;
      }
    }
    if (!s.winner || s.winner !== 'heroes') { if (s.multi && headline && !/wave/i.test(headline)) headline = `Fell in wave ${s.wave} of ${s.waves}. ` + headline; }
    return { win: s.winner === 'heroes', time: s.time, headline, tip, timeline: tl, meter, standing, bossHpPct: s.boss.hp / s.boss.maxHp,
      wave: s.wave, waves: s.waves, fallen: s.fallen.slice() };
  }

  const api = { awStats, awHookOk, AW_HOOKS, AW_STATS, validateOutworld, OW_SIZE, MAIN_NAME, skinStats, brace, owStatus, tiersOf, ALL_TIERS, bossFor, skipTransition, focus, deriveStats, validateLineup, formationOrder, lineupKey, createBattle, palAt, glyphProfile, sigOf, sigApply, sigPreview, GLYPH_HOOKS, RELIC_HOOKS, RELIC_BASE, relicProfile, relicRanksFor, relicStats, relicSig, relicPreview, step, useUlt, autoUlts, analyze, nameOf, DEFAULT_DATA, mulberry32 };
  if (NODE) module.exports = api;
  else root.HU_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
