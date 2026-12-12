// Heros Unite interface: squad select, battle board, result screen. All rules live in engine.js.
{
  const D = window.HU_DATA, E = window.HU_ENGINE, P = window.HU_PROGRESS, S = window.HU_SPRITES, PM = window.HU_PAL_MOTION;
  const SC = window.HU_CAMPAIGN, ART = window.HU_STORY_ART, P2 = window.HU_STORY_P2 || null, VAR = window.HU_STORY_VAR || null, Q = window.HU_QUESTS, QCFG = window.HU_QUEST_TRACKS;
  const STEP = 0.05;
  const $ = id => document.getElementById(id);
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const heroDef = id => D.heroes.find(h => h.id === id);
  const nm = E.nameOf;
  const SF = window.HU_SOULFORGE, SR = window.HU_SOUL_RULES, AR = window.HU_ARENA, AM = window.HU_ARMIES, OW = window.HU_OUTWORLD, AW = window.HU_AWAKENING, ON = window.HU_ONBOARD, MC = window.HU_MERCHANT, GH = window.HU_GUILD, XP = window.HU_EXPEDITIONS;
  // Soulforge art: inlined by the bundle (HU_SOUL_PICS), else the files under assets/soulforge/
  // keys: backdrop, charge, singleShard, featuredShardStack (soulforge-rules.json "assets")
  const sfPic = k => (window.HU_SOUL_PICS && window.HU_SOUL_PICS[k]) || SR.assets[k];
  const soulOpts = () => ({ stars: SF.soulsOf(save, D).stars, bonusPerStar: SR.previewTuning.soulStatBonusPerStar || 0 });
  let store = null;
  try { store = window.localStorage; } catch (e) { store = null; }

  // ---- State -------------------------------------------------------------------
  let save = P.load(store);
  // Story Mode: add/repair save.story and save.gold. A fight that was paid for but never settled (tab closed,
  // page refreshed mid-fight) counts as abandoned: its Energy stays spent and it pays nothing.
  save = SC.normalize(save, Date.now(), D);
  if (save.story.pending) save = SC.abandon(save, save.story.pending.token).save;
  // Quests: the first load on a save reads its provable history once (quests.js migrate); later loads don't.
  save = Q.normalize(save, D);
  // Arena: add/repair save.arena. A match that was started but never settled (closed mid-fight) is settled now by
  // replaying its stored snapshot, so the outcome is the same one the fight would have shown.
  save = AR.normalize(save);
  let arResolved = null;
  if (save.arena.pending) { const r = AR.settle(save, save.arena.pending.id, { data: D, at: Date.now() }); if (r.ok) { save = r.save; arResolved = r.entry; } }
  if (arResolved) setTimeout(() => toast(`Arena match vs ${arResolved.rivalName} was settled: ${arResolved.result}. See the Battle log.`), 700);
  // Armies: same idea. A series closed mid-way is settled from its frozen snapshot, every round replayed.
  save = AM.normalize(save);
  let amResolved = null;
  if (save.armies.pending) { const r = AM.settleSeries(save, save.armies.pending.id, { data: D, at: Date.now() }); if (r.ok) { save = r.save; amResolved = r.entry; } }
  if (amResolved) setTimeout(() => toast(`Armies series vs ${amResolved.rivalName} was settled: ${amResolved.result} ${amResolved.score}. See the Series log.`), 900);
  // Outworld: add/repair save.outworld and save.skins. A fight left open (reload, closed tab) closes with no change:
  // the rank stays where it was and nothing is paid.
  save = OW.normalize(save);
  if (save.outworld.attempt) { save = OW.abandon(save).save; setTimeout(() => toast('An Outworld fight was interrupted. Its rank and Veilstones are unchanged.'), 1100); }
  P.store(store, save);
  let storyCtx = null; // { mid, token } while the team screen / battle / result belong to a Story mission
  let owCtx = null; // { attempt, dev } while the battle / result belong to an Outworld fight
  let pgCtx = null; // { attempt } while the battle / result belong to the onboarding prologue (loaned heroes)
  let spNextIn = 0;
  function tickSp() { const r = P.tickSkillPoints(save, Date.now(), D); save = r.save; spNextIn = r.nextIn; P.store(store, save); }
  tickSp();
  const sel = { lineup: [], palId: D.pals[0].id, tier: 0, bond: save.lastBond || null };
  if (save.lastLineup && E.validateLineup(save.lastLineup, save.lastPal, D).ok) {
    sel.lineup = save.lastLineup.map(p => ({ id: p.id, row: p.row }));
    sel.palId = save.lastPal;
  }
  let introUntil = 0, B = null, refs = null, running = false, paused = false, speed = 1, auto = false, acc = 0, lastTs = 0, resetArmed = false;

  function show(id) {
    ['hub', 'onboard', 'outworld', 'merchant', 'guild', 'pethub', 'paltrails', 'expeditions', 'story', 'quests', 'soulforge', 'arenaLobby', 'arenaSetup', 'arenaFight', 'armies', 'armySetup', 'armyResult', 'inventory', 'heroes', 'hero', 'squad', 'battle', 'result'].forEach(s => { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
    syncTownMotion();
  }

  // The new map uses lightweight SVG motion; the painted still remains visible without it.
  function syncTownMotion() {
    $('town').classList.toggle('cliff-paused', document.hidden || $('hub').hidden);
  }
  document.addEventListener('visibilitychange', syncTownMotion);

  let toastT = 0;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---- Squad select ("Gather your team") ----------------------------------------------
  const inRow = r => sel.lineup.filter(p => p.row === r).length;
  const ROW_ABBR = { front: 'F', middle: 'M', back: 'B' };
  let tab = 'heroes', focusId = null, roleFilter = 'All';
  const roleOf = r => D.roles.find(x => x.id === r) || { icon: '?', color: '#888' };
  const roleBadge = r => `<span class="rb" style="--rc:${roleOf(r).color}" title="${esc(r)}">${roleOf(r).icon}</span>`;

  // Every screen and every fight reads a hero's stats through this one call: level, gear and saved glyph ranks.
  const glyphsOf = id => P.glyphRanks(save, id, D);
  // Relics count only for owned heroes, as in battle. relics: undefined = the saved ranks, null = none (Arena/Armies).
  const relicsOf = id => (SF.owns(save, id, D) ? P.relicRanks(save, id, D) : {});
  // skin: undefined = the equipped skin's saved bonus (owned heroes), null = none (Arena/Armies). Same call as battle.
  // Awakening stat nodes count only for owned heroes, as in battle. aw: undefined = the saved nodes, null = none
  // (Arena/Armies), or a { stat: fraction } map (the Awakening tab's before/after).
  const awOf = id => (SF.owns(save, id, D) ? AW.statFractions(save, id) : {});
  const statsOf = (d, lv, glyphs, relics, skin, aw) => E.awStats(E.skinStats(E.deriveStats(d, lv, D, P.gearOf(save, d.id), glyphs || glyphsOf(d.id), undefined, { star: SF.starOf(save, d.id, D) || 1, bonusPerStar: SR.previewTuning.soulStatBonusPerStar || 0 }, relics === undefined ? relicsOf(d.id) : relics), skin === undefined ? OW.skinBonus(save, d.id, D) : skin), aw === undefined ? awOf(d.id) : aw);
  // sk: skill levels above 1, summed over the kit (default: read from the save)
  function powerOf(d, st, sk) {
    const atk = d.dmg === 'phys' ? st.patk : st.matk;
    if (sk == null) sk = P.TIERS.filter(t => d[t]).reduce((a, t) => a + P.skillLevel(save, d.id, t) - 1, 0);
    return Math.round(st.hp * 0.5 + atk * 12 / d.aspd + (st.armor + st.mdef) * 2 + (st.apen + st.mpen + st.dodge) + st.crit * 20 + sk * 25);
  }
  // PvE Power shown on screens: the stat-derived score, plus the learned Awakening passives' display-only weights
  // (+6% / +10%, additive). Never used by a fight, a reward or matchmaking.
  const awWeight = id => (SF.owns(save, id, D) ? AW.powerWeight(save, id, D) : 0);
  const pvePower = (d, st) => Math.round(powerOf(d, st) * (1 + awWeight(d.id)));
  // pvp: without relics, skins or Awakening (Arena and Armies fight without them)
  function heroPower(d, pvp) { const st = statsOf(d, P.heroProgress(save, d.id).level, undefined, pvp ? null : undefined, pvp ? null : undefined, pvp ? null : undefined); return pvp ? powerOf(d, st) : pvePower(d, st); }

  function toggleHero(id) {
    const i = sel.lineup.findIndex(p => p.id === id);
    if (i >= 0) { sel.lineup.splice(i, 1); return renderSquad(); }
    const d = heroDef(id);
    if (!SF.owns(save, id, D)) { const h = SF.heroSoul(save, id, D); return renderSquad(`${nm(d)} is locked: ${h.shards} / ${h.next} Soul Shards. Unlock them on the Heroes page.`); }
    if (sel.lineup.length >= D.rules.squadSize) return renderSquad('Team is full. Tap a hero in your team to remove them.');
    const row = d.rows.find(r => inRow(r) < D.rules.rowCap);
    if (!row) return renderSquad(`No room for ${nm(d)}: the ${d.rows.join(' and ')} ${d.rows.length > 1 ? 'rows are' : 'row is'} full. Move someone first.`);
    sel.lineup.push({ id, row });
    renderSquad();
  }

  // Row tag on a team slot: step to the hero's next legal row that has room
  function cycleRow(id) {
    const p = sel.lineup.find(x => x.id === id), d = heroDef(id);
    if (!p) return;
    const opts = d.rows.filter(r => r !== p.row);
    if (!opts.length) return renderSquad(`${nm(d)} only fights in the ${p.row} row.`);
    const to = opts.find(r => inRow(r) < D.rules.rowCap);
    if (!to) return renderSquad(`The ${opts.join(' and ')} ${opts.length > 1 ? 'rows are' : 'row is'} full (2 max).`);
    p.row = to; renderSquad();
  }

  function msg(t) { $('sqErr').textContent = t; }
  // Records are per lineup per tier (tier I keeps the old key so earlier records carry over)
  const recKey = () => E.lineupKey(sel.lineup, sel.palId, D) + (sel.tier ? '#' + (sel.tier + 1) : '');
  function renderTiers() {
    $('tiers').hidden = !!storyCtx;
    if (storyCtx) return renderStorySquad();
    $('startBtn').textContent = 'To battle!';
    const T = D.boss.tiers, un = save.tierUnlocked | 0;
    $('tiers').innerHTML = T.map((t, i) => `<button class="tierb${i === sel.tier ? ' on' : ''}" data-tier="${i}" ${i > un ? 'disabled' : ''}
      aria-pressed="${i === sel.tier}" title="${i > un ? `Beat Krylex ${T[i - 1].name} to unlock` : esc(t.twist)}">${i > un ? '🔒 ' : ''}${t.name}</button>`).join('');
    const t = T[sel.tier];
    $('tierInfo').innerHTML = `<b>Krylex ${t.name}</b> · ${esc(t.twist)}${t.xp > 1 ? ` · <em>x${t.xp} XP</em>` : ''}`;
  }

  function card(id, o) {
    // o: {lv, picked, label, small}
    return `<span class="pc${o.picked ? ' picked' : ''}${o.small ? ' small' : ''}">
      ${S.svg(id, 'face', true)}
      ${o.lv != null ? `<span class="lvb">${o.lv}</span>` : ''}
      ${o.role ? roleBadge(o.role) : ''}
      ${o.picked ? '<span class="tick" aria-hidden="true">✔</span>' : ''}
      ${o.label ? `<span class="pn">${esc(o.label)}</span>` : ''}</span>`;
  }

  // ---- Abilities: gray / green / blue / purple (ult) ----
  const TIERS = [['gray', 'Basic'], ['green', 'Uncommon'], ['blue', 'Rare'], ['ult', 'Ultimate']];
  const tiersFor = d => TIERS.filter(([t]) => d[t]);
  // A kit's passive is the secondary part of its ultimate: described in the ultimate's text, never a fifth row
  const skillText = (d, tier) => esc(d[tier].text) + (tier === 'ult' && d.passive ? `<br><i>Also, <b>${esc(d.passive.name)}</b>: ${esc(d.passive.text)}</i>` : '');
  const GLYPH = { taunt: '⚔', warden: '⬡', anvil: '⚒', duelist: '➶', archer: '➹', hexer: '◉', healer: '❦', drummer: '♫',
    ironhide: '⛨', skullbash: '☠', hexward: '⬢', sanctuary: '✧', ringing: '✹', temper: '♨', feint: '↯', lunge: '➤',
    split: '⋔', piercer: '➳', unblink: '◎', blink: '⏳', remedy: '✚', rain: '☂', drumroll: '♪', rhythm: '♬',
    mage: '♆', riptide: '🌀', coral: '🐚', wickett: '🏮', dockjaw: '🦀', alice: '✂',
    warmglow: '☀', beaconward: '⛉', braceup: '⛊', hatchslam: '⬓', tangledthread: '➰', curtaincall: '🎭' };
  const ULTGLYPH = { taunt: '❗', barrier: '⛊', smash: '▼', flurry: '✶', volley: '⇶', hex: '👁', mend: '❀', rally: '📯', tide: '🌊', light: '🕯', hatch: '⛨', strings: '🧵' };
  const STATNAME = { phys: 'Physical attack', magic: 'Magic attack' };
  function abilityNumber(d, tier, st, sl) {
    const K = D.skills, pw = 1 + K.powerPerLevel * (sl - 1), bf = 1 + K.buffPerLevel * (sl - 1);
    const k = d[tier], atk = (d.dmg === 'phys' ? st.patk : st.matk) * pw;
    const extra = sl > 1 ? `<br>Skill level ${sl}: damage, healing and shields <b>+${Math.round(100 * (pw - 1))}%</b>, buffs and energy <b>+${Math.round(100 * (bf - 1))}%</b>` : '';
    // what the next level would make it (the same formula one level up)
    const pw2 = pw + K.powerPerLevel, bf2 = bf + K.buffPerLevel, next = sl < K.max && tier !== 'gray' ? abilityNumber0(d, tier, st, k, atk / pw * pw2, pw2, bf2) : '';
    const now = abilityNumber0(d, tier, st, k, atk, pw, bf); // a number that doesn't grow with levels gets no "next" line
    return now + extra + (next && next !== now ? `<br><span class="nextlv">Next level: ${next}</span>` : '') + sigLine(d, tier, st);
  }
  // A bought signature glyph, shown on the one ability it changes, with the number the battle uses
  function sigLine(d, tier, st) {
    const p = E.glyphProfile(d), sg = p && p.sig; if (!sg || !sg.available || sg.tier !== tier) return '';
    const r = glyphsOf(d.id)[sg.id] || 0; if (!r) return '';
    const sl = { ult: P.skillLevel(save, d.id, 'ult'), blue: P.skillLevel(save, d.id, 'blue') }, v = E.sigPreview(d, st, sl, r);
    return `<br>Glyph ${esc(sg.name)} rank ${r}: ${esc(v.label)} <b>${sigFmt(v)}</b> (was ${sigFmt(E.sigPreview(d, st, sl, 0))})`;
  }
  function abilityNumber0(d, tier, st, k, atk, pw, bf) {
    if (tier === 'gray') return `Damage: <b>${fmt(atk * (k.mult || 1))}</b> (depends on ${STATNAME[d.dmg]})`;
    const pc = v => Math.round(1000 * v) / 10 + '%', cap = c => Math.min(D.skills.caps[c], 1);
    if (k.key === 'warmglow') return `Heal: <b>${fmt(st.matk * k.mult * pw)}</b> (depends on Magic attack)`;
    if (k.key === 'beaconward') return `Shield: <b>${fmt(st.hp * k.pct * pw)}</b> for ${k.secs}s (depends on Health)`;
    if (k.key === 'braceup') return `Armor: <b>+${pc(k.up * bf)}</b> for ${k.secs}s`;
    if (k.key === 'hatchslam') return `Damage: <b>${fmt(atk * k.mult)}</b> (depends on Physical attack) · next enemy attack <b>-${pc(Math.min(cap('weaken'), k.weaken * bf))}</b>`;
    if (k.key === 'tangledthread') return `Magic defense: <b>-${pc(Math.min(cap('shred'), k.down * bf))}</b> for ${k.secs}s`;
    if (k.key === 'curtaincall') return `Damage: <b>${fmt(atk * k.mult)}</b> (depends on Magic attack) · next basic <b>${k.delay}s</b> late`;
    if (k.key === 'remedy' || k.key === 'rain') return `Heal: <b>${fmt(st.matk * k.mult * pw)}</b> (depends on Magic attack)`;
    if (k.key === 'hexward') return `Shield: <b>${fmt(st.hp * k.pct * pw)}</b> (depends on Health)`;
    if (k.key === 'coral') return `Shatter damage: <b>${fmt(st.hp * k.burst * pw)}</b> (depends on Health)`;
    if (k.key === 'riptide') return `Damage per burst: <b>${fmt(atk * k.mult)}</b> x${k.pulses} (depends on Magic attack)`;
    if (tier === 'ult') {
      const U = { smash: 4, flurry: 1.6, volley: 0.9, hex: 1.5, tide: k.mult }[k.key];
      if (U) return `Damage: <b>${fmt(atk * U)}</b>${k.key === 'flurry' ? ' x3' : k.key === 'volley' ? ' x5' : ''} (depends on ${STATNAME[d.dmg]})`;
      if (k.key === 'barrier') return `Shield: <b>${fmt(st.hp * 0.3 * pw)}</b> each (depends on Health)`;
      if (k.key === 'mend') return `Heal: <b>${Math.round(100 * k.pct * pw)}%</b> of each ally's max HP`;
      if (k.key === 'light') return `Triggered heal: <b>${Math.round(1000 * k.pct * pw) / 10}%</b> of the target's max HP · mark lasts ${k.secs}s`;
      if (k.key === 'hatch') return `Dockjaw takes <b>${Math.round(100 * k.taken)}%</b> of the moved hit, through his own defenses · ${k.secs}s · covers the ${k.rows.join(' and ')} row`;
      if (k.key === 'strings') return `Redirected hit: <b>${Math.round(100 * k.mult)}%</b> of the marked enemy's attack · mark lasts ${k.secs}s`;
      return '';
    }
    if (k.mult) return `Damage: <b>${fmt(atk * k.mult)}</b>${k.count ? ` x${k.count}` : ''} (depends on ${STATNAME[d.dmg]})`;
    return '';
  }
  function abilityIcon(d, tier, small) {
    const k = d[tier], g = tier === 'gray' ? GLYPH[d.id] : tier === 'ult' ? ULTGLYPH[k.key] : GLYPH[k.key];
    return `<span class="ab t-${tier}${small ? ' sm' : ''}" aria-hidden="true">${g || '?'}</span>`;
  }
  function abilityList(d, lv) {
    const st = statsOf(d, lv), K = D.skills;
    return `<div class="abl">${tiersFor(d).map(([tier, label]) => {
      const k = d[tier], cd = k.cd ? `${k.cd}s cooldown` : tier === 'ult' ? 'Energy · you fire it' : 'Every attack';
      const sl = P.skillLevel(save, d.id, tier), num = abilityNumber(d, tier, st, sl);
      return `<div class="abr" tabindex="0">${abilityIcon(d, tier)}<span class="abn"><b>${esc(k.name)}</b><i>Level ${sl}/${K.max} · ${label} · ${cd}</i></span>
        <span class="tip"><b>${esc(k.name)}</b> ${skillText(d, tier)}${num ? `<br>${num}` : ''}</span></div>`;
    }).join('')}</div>`;
  }
  function spLine() {
    const K = D.skills, m = Math.ceil(spNextIn / 60000);
    return `Skill points: <b>${save.sp}/${K.cap}</b> <i>${save.sp >= K.cap ? 'full, spend them' : `+1 in ${m >= 60 ? Math.floor(m / 60) + 'h ' : ''}${m % 60}m`}</i>`;
  }
  function statSheet(d, lv) {
    const st = statsOf(d, lv), MAIN = { str: 'Strength', agi: 'Agility', int: 'Intelligence' };
    return `<div class="sheet"><p class="sh-h">Fights at the ${d.rows.join(' or ')} line<br>Main role: <em>${esc(d.role)}</em> · Special: <em>${esc(d.special)}</em><br>Main hero stat: <em>${MAIN[d.main]}</em> · Deals <em>${d.dmg === 'phys' ? 'physical' : 'magic'}</em> damage</p>
      <dl>${D.statList.map(([k, label]) => `<div${k === d.main ? ' class="main"' : ''}><dt>${label}:</dt><dd>${fmt(st[k])}${k === 'crit' ? '%' : ''}</dd></div>`).join('')}</dl></div>`;
  }

  function infoFor(id) {
    const d = heroDef(id);
    if (!d) {
      const p = D.pals.find(x => x.id === id);
      const tm = !!PM.of(p.id);
      const art = tm ? `<div class="palstage">${S.svg(p.id, 'art palart')}</div>` : infoArt(p.id);
      return `<div class="info-art">${art}</div><div><h3>${esc(nm(p))} <span class="role">Pal</span>${p.bond ? '' : ` <span class="lv">Lv ${P.palLevel(save, p.id, D)}</span>`}</h3>
        <p>${esc(p.passive)} ${esc(p.trigger)}</p>${p.bond ? palBondUI(p) : palTrain(p)}
        ${tm ? `<p><button class="trainb" data-palpreview="${esc(p.id)}" ${REDUCE ? 'aria-disabled="true"' : ''}>▶ Preview ${esc(nm(p))}'s reaction</button></p>` : ''}</div>`;
    }
    const pr = P.heroProgress(save, d.id);
    const need = pr.level >= D.levels.max ? 0 : D.levels.xpToNext(pr.level);
    return `<div class="info-art">${infoArt(d.id)}</div><div>
      <h3>${esc(nm(d))} <span class="role" style="--rc:${roleOf(d.role).color}">${roleOf(d.role).icon} ${esc(d.role)}</span> <span class="lv">Lv ${pr.level}</span></h3>
      <span class="xpbar" title="XP ${pr.xp}/${need || 'max'}"><i style="width:${need ? Math.round(100 * pr.xp / need) : 100}%"></i></span>
      <p class="spl">Skills and gear are upgraded on the hero's page (Heroes, in town).</p>
      <div class="info-cols">${abilityList(d, pr.level)}${statSheet(d, pr.level)}</div></div>`;
  }

  // Detail art: the painted portrait where the character has one (roster expansion), else the battle picture
  const infoArt = id => S.PIC[id] && S.PIC[id].portrait ? `<img class="portrait" src="${esc(S.picSrc(id, 'portrait'))}" alt="" draggable="false" decoding="async">` : S.svg(id);
  // Bonded Pals: pick which squad hero they bond with. Default is the front-most hero (the engine's default too).
  const bondOf = () => { const p = D.pals.find(x => x.id === sel.palId); if (!p || !p.bond || !sel.lineup.length) return null;
    const f = E.formationOrder(sel.lineup, D); return f.some(x => x.id === sel.bond) ? sel.bond : f[0].id; };
  function palBondUI(p) {
    const picked = sel.palId === p.id, f = sel.lineup.length ? E.formationOrder(sel.lineup, D) : [], b = picked ? bondOf() : null;
    const btns = f.map(x => `<button class="bondb" data-bond="${esc(x.id)}" aria-pressed="${b === x.id}">${esc(nm(heroDef(x.id)))}</button>`).join('');
    return `<div class="pal-bond"><p><b>Bond:</b> ${picked ? (f.length ? `bonded to <b>${esc(nm(heroDef(b)))}</b>. Pick who ${esc(nm(p))} follows:` : 'add heroes to the team, then pick one.') : `pick ${esc(nm(p))} as your Pal, then choose a hero.`}</p>
      ${picked && f.length ? `<p class="bond-row">${btns}</p>` : ''}
      <p class="hp-note">${esc(nm(p))} has no team passive, so there is nothing to train with ${esc(markName('pal'))}. The bond fires once per battle (all waves of a Story mission count as one battle) and stops if that hero falls.</p>
      <p><button class="trainb" data-palpreview="${esc(p.id)}">▶ Preview ${esc(nm(p))}'s reaction</button></p></div>`;
  }
  // Pal Training Marks: each Pal level grows the team passive by pal.growth (engine palAt); triggers stay the same
  const pctTxt = x => `${Math.round(x * 1000) / 10}%`;
  const palEffect = q => [q.hpBonus ? `+${pctTxt(q.hpBonus)} max HP` : '', q.energyBonus ? `+${pctTxt(q.energyBonus)} energy gain` : ''].filter(Boolean).join(', ');
  // Pal reaction preview (squad Pal tab): the trigger animation, then the optional hurt frame, on a little stage.
  // Cosmetic only; it never touches a battle.
  function previewPal(id) {
    const def = S.PIC[id], box = $('info').querySelector('.info-art'); if (palMotionReduced() || !def || !box) return;
    box.innerHTML = `<div class="palstage">${S.svg(id, 'art palart')}</div>`;
    const pic = box.querySelector('.pic'); pic.querySelectorAll('.pose').forEach(i => { if (i.decode) i.decode().catch(() => {}); });
    const p = D.pals.find(x => x.id === id);
    const ms = palPlay(pic, def, p && p.bond && p.bond.kind === 'bubble');
    if (!def.poses?.hurt) return;
    setTimeout(() => { if (!pic.isConnected || !def.poses?.hurt) return; const h = def.poses.hurt, el = poseEl(pic, h[0]);
      if (el) { track(el, [[0, 1], [h[1] * 2 - 0.3, 1], [h[1] * 2, 0]], h[1] * 2); track(pic.querySelector('.still'), [[0, 0], [h[1] * 2 - 0.3, 0], [h[1] * 2, 1]], h[1] * 2); } }, ms + 250);
  }
  function palTrain(p) {
    const lv = P.palLevel(save, p.id, D), max = D.training.pal.max, cost = P.palTrainCost(lv, D), have = P.marksOf(save).pal;
    const nowE = palEffect(E.palAt(p, lv, D)), nextE = cost == null ? '' : palEffect(E.palAt(p, lv + 1, D));
    return `<div class="pal-train"><p><b>Pal level ${lv}/${max}</b>: team passive ${esc(nowE)}${nextE ? `, ${esc(nextE)} at level ${lv + 1}` : ' (max)'}. Levels grow the passive only; the trigger stays the same.</p>
      <p class="mk-row">${markIcon('pal')}<span>${esc(markName('pal'))}: <b>${have}</b></span>${cost == null ? '<em>Max level</em>'
        : `<button class="trainb" data-trainpal="${esc(p.id)}" ${have < cost ? 'aria-disabled="true"' : ''} aria-label="Train ${esc(nm(p))} to level ${lv + 1} for ${cost} ${esc(markName('pal'))}. You have ${have}.">Train → Lv ${lv + 1} · ${cost}${markIcon('pal')}</button>`}</p>
      <p class="hp-note">Earn ${esc(markName('pal'))} from the Pal quests on the Quest board.</p></div>`;
  }
  function renderSquad(note) {
    msg('');
    $('tabHeroes').classList.toggle('on', tab === 'heroes'); $('tabHeroes').setAttribute('aria-selected', tab === 'heroes');
    $('tabPal').classList.toggle('on', tab === 'pal'); $('tabPal').setAttribute('aria-selected', tab === 'pal');
    $('roleBar').hidden = tab !== 'heroes';
    $('roleBar').innerHTML = ['All', ...D.roles.map(r => r.id)].map(r => {
      const n = r === 'All' ? D.heroes.length : D.heroes.filter(d => d.role === r).length;
      return `<button class="rf${roleFilter === r ? ' on' : ''}" data-role="${esc(r)}" aria-pressed="${roleFilter === r}" ${n ? '' : 'disabled title="No heroes with this role yet"'}>${r === 'All' ? '' : roleOf(r).icon + ' '}${esc(r)}</button>`;
    }).join('');
    if (tab === 'heroes') {
      $('roster').innerHTML = D.heroes.filter(d => roleFilter === 'All' || d.role === roleFilter).map(d => {
        const placed = sel.lineup.find(p => p.id === d.id), so = SF.heroSoul(save, d.id, D);
        if (!so.owned) return `<button class="pick locked" data-id="${esc(d.id)}" aria-disabled="true" aria-label="${esc(nm(d))}, ${esc(d.role)}, locked, ${so.shards} of ${so.next} Soul Shards">
          ${card(d.id, { label: nm(d), role: d.role })}<span class="pick-lock"><b aria-hidden="true">🔒</b>${so.shards}/${so.next}</span></button>`;
        return `<button class="pick" data-id="${esc(d.id)}" aria-pressed="${!!placed}" aria-label="${esc(nm(d))}, ${esc(d.role)}${placed ? ', in team' : ''}">
          ${card(d.id, { lv: P.heroProgress(save, d.id).level, picked: !!placed, label: nm(d), role: d.role })}
          <span class="rowpips">${D.rules.rows.map(r => `<i class="${d.rows.includes(r) ? 'on' : ''}" title="${cap(r)}">${ROW_ABBR[r]}</i>`).join('')}</span></button>`;
      }).join('');
    } else {
      $('roster').innerHTML = D.pals.map(p => `<button class="pick" data-pal="${esc(p.id)}" aria-pressed="${sel.palId === p.id}" aria-label="${esc(nm(p))}, pal">
        ${card(p.id, { picked: sel.palId === p.id, label: nm(p) })}</button>`).join('');
    }
    const fid = focusId || (tab === 'pal' ? sel.palId : (sel.lineup[0] && sel.lineup[0].id) || D.heroes[0].id);
    $('info').innerHTML = infoFor(tab === 'pal' && heroDef(fid) ? sel.palId : fid);

    // Team bar: slots in battle order, back row on the left, front row nearest the boss
    const order = [...sel.lineup].sort((a, b) => D.rules.rows.indexOf(b.row) - D.rules.rows.indexOf(a.row));
    const slots = order.map(p => {
      const d = heroDef(p.id);
      return `<div class="slot"><button class="slotpc" data-remove="${esc(p.id)}" aria-label="Remove ${esc(nm(d))}">${card(p.id, { lv: P.heroProgress(save, p.id).level })}</button>
        <button class="rowtag r-${p.row}" data-cycle="${esc(p.id)}" ${d.rows.length < 2 ? 'disabled' : ''} title="${d.rows.length < 2 ? 'Only fits ' + p.row : 'Move to another row'}">${cap(p.row)}${d.rows.length > 1 ? ' ⇄' : ''}</button></div>`;
    });
    while (slots.length < D.rules.squadSize) slots.push('<div class="slot"><span class="pc empty"></span><span class="rowtag ghost">Empty</span></div>');
    $('slots').innerHTML = slots.join('');
    const pal = D.pals.find(p => p.id === sel.palId);
    const bd = pal.bond && bondOf();
    $('palSlot').innerHTML = card(pal.id, {}) + `<span class="rowtag pal">${bd ? '→ ' + esc(nm(heroDef(bd))) : 'Pal'}</span>`;
    $('palSlot').setAttribute('aria-label', `Pal: ${nm(pal)}${bd ? `, bonded to ${nm(heroDef(bd))}` : ''}. Change pal`);
    $('power').textContent = fmt(sel.lineup.reduce((a, p) => a + heroPower(heroDef(p.id)), 0));

    const v = E.validateLineup(sel.lineup, sel.palId, D), lk = SF.lockedIn(save, sel.lineup, D);
    if (v.ok && lk.length) { v.ok = false; v.errors = [`${lk.map(id => nm(heroDef(id))).join(', ')} ${lk.length === 1 ? 'is' : 'are'} locked. Unlock with Soul Shards first.`]; }
    $('startBtn').disabled = !v.ok;
    if (note) msg(note);
    else if (!v.ok && sel.lineup.length) msg(v.errors[0]);
    else if (!sel.lineup.length) msg('Tap heroes to add them. F / M / B shows which rows each hero can fight in.');
    sel.tier = Math.min(sel.tier, save.tierUnlocked | 0);
    renderTiers();
    const rec = v.ok && !storyCtx && save.records[recKey()];
    $('lineupRec').textContent = storyCtx ? '' : rec ? `This exact lineup: ${rec.w} won, ${rec.l} lost${rec.best != null ? `, best ${rec.best.toFixed(1)}s` : ''}.` : v.ok ? 'New lineup: no record yet.' : '';
    const tot = Object.values(save.records).reduce((a, r) => [a[0] + r.w, a[1] + r.l], [0, 0]);
    $('sqMeta').textContent = `Record ${tot[0]} won, ${tot[1]} lost`;
  }

  $('roster').addEventListener('click', e => {
    const b = e.target.closest('[data-id]'); if (b) { focusId = b.dataset.id; return toggleHero(b.dataset.id); }
    const p = e.target.closest('[data-pal]'); if (p) { sel.palId = focusId = p.dataset.pal; renderSquad(); }
  });
  const peek = e => { const b = e.target.closest('[data-id],[data-pal]'); if (b) { const id = b.dataset.id || b.dataset.pal; if (id !== focusId) { focusId = id; $('info').innerHTML = infoFor(id); } } };
  $('roster').addEventListener('mouseover', peek); $('roster').addEventListener('focusin', peek);
  $('roleBar').addEventListener('click', e => { const b = e.target.closest('[data-role]'); if (b && !b.disabled) { roleFilter = b.dataset.role; renderSquad(); } });
  $('tabPal').closest('.tabs').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; focusId = null; renderSquad(); } });
  $('slots').addEventListener('click', e => {
    const c = e.target.closest('[data-cycle]'); if (c) return cycleRow(c.dataset.cycle);
    const r = e.target.closest('[data-remove]'); if (r) toggleHero(r.dataset.remove);
  });
  setInterval(() => { const before = save.sp; tickSp(); const hs = $('hpSp'); if (hs) hs.innerHTML = spLine(); if (save.sp !== before && !$('hero').hidden) renderHero(); }, 30000);
  $('palSlot').addEventListener('click', () => { tab = 'pal'; focusId = null; renderSquad(); });
  $('info').addEventListener('click', e => {
    const bb = e.target.closest('[data-bond]');
    if (bb) { sel.bond = bb.dataset.bond; save.lastBond = sel.bond; P.store(store, save); focusId = sel.palId; renderSquad(); const f = $('info').querySelector(`[data-bond="${sel.bond}"]`); if (f) f.focus(); return; }
    const pv = e.target.closest('[data-palpreview]');
    if (pv) { previewPal(pv.dataset.palpreview); return; }
    const b = e.target.closest('[data-trainpal]'); if (!b) return;
    const id = b.dataset.trainpal, r = P.trainPal(save, id, D), pal = D.pals.find(x => x.id === id);
    if (!r.ok) return toast(r.reason === 'no-marks' ? `Training costs ${P.palTrainCost(P.palLevel(save, id, D), D)} ${markName('pal')}; you have ${P.marksOf(save).pal}. Pal quests pay them.` : r.reason === 'max-level' ? 'Already at max level.' : 'Can’t train right now.');
    save = r.save; P.store(store, save); focusId = id; $('info').innerHTML = infoFor(id);
    toast(`${nm(pal)} trained to level ${r.level} (−${r.cost} ${markName('pal')}).`);
    const again = $('info').querySelector('[data-trainpal]'); if (again) again.focus();
  });
  $('startBtn').addEventListener('click', () => startBattle());
  $('tiers').addEventListener('click', e => { const b = e.target.closest('[data-tier]'); if (b && !b.disabled) { sel.tier = +b.dataset.tier; renderSquad(); } });
  $('resetBtn').addEventListener('click', () => {
    if (!resetArmed) { resetArmed = true; $('resetBtn').textContent = 'Click again to wipe levels and records'; setTimeout(() => { resetArmed = false; $('resetBtn').textContent = 'Reset progress'; }, 3000); return; }
    resetArmed = false; save = Q.normalize(SC.normalize(P.newSave(D), Date.now(), D), D); tickSp(); P.store(store, save); $('resetBtn').textContent = 'Progress reset'; renderSquad();
  });

  // ---- Battle -------------------------------------------------------------------------
  const REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ROW_X = { front: 50, middle: 35, back: 20 };
  const MELEE = { taunt: 1, warden: 1, anvil: 1, duelist: 1 };
  const SHOT = { archer: 'arrow', hexer: 'orb', healer: 'leaf', drummer: 'note', mage: 'tide' };
  const SHOTS = {
    arrow: '<svg viewBox="0 0 40 40"><path d="M2 20 L34 20" stroke="#e9d8b4" stroke-width="3"/><path d="M40 20 L30 14 L30 26Z" fill="#cfd8cf"/><path d="M2 20 l-2 -5 M2 20 l-2 5" stroke="#8fe07a" stroke-width="3"/></svg>',
    orb: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#9b5de5" opacity=".35"/><circle cx="20" cy="20" r="9" fill="#c9a8ff"/><circle cx="17" cy="17" r="3" fill="#fff"/></svg>',
    leaf: '<svg viewBox="0 0 40 40"><path d="M6 30 Q8 6 34 6 Q32 30 6 30Z" fill="#8fe07a"/><path d="M6 30 L30 10" stroke="#4f9a40" stroke-width="2"/></svg>',
    note: '<svg viewBox="0 0 40 40"><path d="M10 20 Q20 6 30 20 Q20 34 10 20Z" fill="none" stroke="#ffc845" stroke-width="3"/><path d="M4 20 Q20 -4 36 20 Q20 44 4 20Z" fill="none" stroke="#ffc845" stroke-width="2" opacity=".5"/></svg>',
    anvil: '<svg viewBox="0 0 40 40"><path d="M4 12 L36 12 L36 16 Q30 17 28 21 L28 27 L33 32 L9 32 L14 27 L14 21 Q12 17 4 16Z" fill="#6f7680"/><rect x="4" y="12" width="32" height="2" fill="#fff" opacity=".3"/></svg>',
    pierce: '<svg viewBox="0 0 40 40"><path d="M0 20 L30 20" stroke="#a6ff7a" stroke-width="6" opacity=".5"/><path d="M2 20 L32 20" stroke="#fff" stroke-width="3"/><path d="M40 20 L28 13 L28 27Z" fill="#dcffc4"/></svg>',
    bolt: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15" fill="#ff4f9a" opacity=".4"/><path d="M24 4 L14 20 L22 20 L16 36 L28 16 L20 16Z" fill="#ffd6e8"/></svg>',
    shard: '<svg viewBox="0 0 40 40"><path d="M20 2 L30 20 L20 38 L12 18Z" fill="#bfe6ff" opacity=".9"/></svg>',
    tide: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="14" fill="#ff4fc8" opacity=".35"/><circle cx="20" cy="20" r="8" fill="#ffb3ec"/><path d="M12 20 Q20 10 28 20" stroke="#fff" stroke-width="2" fill="none"/></svg>',
    whirl: '<svg viewBox="0 0 40 40" class="spin"><circle cx="20" cy="20" r="18" fill="#ff4fc8" opacity=".25"/><path d="M20 20 m0 -3 a3 3 0 1 1 -3 3 a7 7 0 0 1 7 -7 a11 11 0 1 1 -11 11 a15 15 0 0 1 15 -15" stroke="#ffc4f0" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    coral: '<svg viewBox="0 0 40 40"><path d="M20 4 L26 18 L20 36 L14 18Z" fill="#ff8fb8"/><path d="M20 4 L23 18 L20 30Z" fill="#ffd6e6"/></svg>',
  };
  const WARD_CRACKS = '<svg viewBox="0 0 100 100" class="cracks"><path d="M50 8 L44 30 L56 42 L46 60 M56 42 L74 48 L82 66 M44 30 L24 36 L16 54 M46 60 L40 80 M74 48 L88 38" stroke="#fff" stroke-width="2" fill="none"/></svg>';
  const RETICLE = '<svg viewBox="0 0 50 50"><circle cx="25" cy="25" r="20" fill="none" stroke="#ff4f9a" stroke-width="3" stroke-dasharray="8 5"/><circle cx="25" cy="25" r="4" fill="#ff4f9a"/><path d="M25 0v10M25 40v10M0 25h10M40 25h10" stroke="#ff4f9a" stroke-width="3"/></svg>';

  function startBattle(seed) {
    const v = E.validateLineup(sel.lineup, sel.palId, D);
    if (!v.ok) { show('squad'); renderSquad(); return msg(v.errors[0]); }
    const lk = SF.lockedIn(save, sel.lineup, D); // a locked hero can't start a new fight (Story or standalone)
    if (lk.length) { show('squad'); renderSquad(); return; }
    let encounter;
    if (storyCtx) { // pay the mission's Energy once, here, for a valid start; a refused start costs nothing
      const r = SC.startFight(save, storyCtx.mid, Date.now(), D, save.story.seq);
      if (!r.ok) { show('squad'); renderSquad(); return msg(storyRefusal(r)); }
      save = r.save; storyCtx.token = r.token; encounter = SC.encounter(storyCtx.mid, D);
    }
    save.lastLineup = sel.lineup.map(p => ({ id: p.id, row: p.row })); save.lastPal = sel.palId;
    const palBond = bondOf(); if (palBond) save.lastBond = palBond;
    P.store(store, save);
    owCtx = null; pgCtx = null;
    B = E.createBattle({ lineup: sel.lineup, palId: sel.palId, palLevels: P.palLevelsOf(save, D), glyphs: P.glyphsAll(save, D), relics: P.relicsForBattle(save, D), skins: OW.skinsForBattle(save, D), awakening: AW.forBattle(save, D), levels: P.levelsOf(save), skillLevels: P.skillLevelsOf(save), gear: P.gearAll(save), souls: soulOpts(), tier: sel.tier, seed, encounter, palBond });
    beginBattle();
  }
  // The battle screen for whatever B is (Story, Rift or Outworld)
  function beginBattle() {
    show('battle');
    buildArena();
    // preload: decode every pose frame now so the first attack doesn't flash an undecoded image
    refs.arena.querySelectorAll('.pose').forEach(i => { if (i.decode) i.decode().catch(() => {}); });
    running = true; paused = false; acc = 0;
    $('pauseBtn').textContent = 'Pause'; $('battle').classList.remove('paused'); $('pauseBox').hidden = true;
    introUntil = performance.now() + (REDUCE ? 0 : dur(1300));
    if (!REDUCE) {
      B.heroes.forEach((h, i) => {
        const el = refs.heroes[i].body;
        anim(el, [{ transform: 'translateX(-420%)' }, { transform: 'translateX(-420%)', offset: 0.05 + 0.08 * (4 - i) / 4 }, { transform: 'translateX(12%) translateY(-6%)', offset: 0.85 }, { transform: 'translateX(0)' }], 1150, { easing: 'ease-out' });
        const idle = el.querySelector('.idle');
        anim(idle, Array.from({ length: 9 }, (_, k) => ({ transform: k % 2 ? 'translateY(-5%) rotate(4deg)' : 'translateY(0) rotate(-2deg)' })), 1000);
      });
      for (const e of B.enemies) anim(refs.foes[e.eid].body, [{ transform: 'translateY(-130%)', opacity: 0 }, { transform: 'translateY(-130%)', opacity: 1, offset: 0.55 }, { transform: 'translateY(4%) scaleY(.9)', offset: 0.85 }, { transform: 'translateY(0)' }], 1250, { easing: 'ease-in' });
      setTimeout(() => { if (refs) shake(10); }, dur(1060));
      setTimeout(() => { if (refs && running) engage(); }, dur(1250));
    }
    render();
  }

  // Outworld has no rows: five spots in picked order (display only; the fight itself runs in stable id order)
  const OW_SPOTS = [{ x: 50, y: 15, far: false }, { x: 34.5, y: 27, far: true }, { x: 38.5, y: 4, far: false }, { x: 19.5, y: 27, far: true }, { x: 23.5, y: 4, far: false }];
  const keyOf = h => (B && B.ow ? h.pick : h.slot); // the 1-5 key and label a hero shows
  function heroPlacement() {
    const out = {};
    if (B.ow) { B.heroes.forEach(h => { out[h.slot] = OW_SPOTS[h.pick] || OW_SPOTS[0]; }); return out; }
    for (const r of D.rules.rows) {
      const hs = B.heroes.filter(h => h.row === r);
      hs.forEach((h, i) => {
        if (hs.length === 1) out[h.slot] = { x: ROW_X[r], y: 15, far: false };
        else out[h.slot] = i === 0 ? { x: ROW_X[r] - 2.5, y: 27, far: true } : { x: ROW_X[r] + 1.5, y: 4, far: false };
      });
    }
    return out;
  }

  function buildArena() {
    const pos = heroPlacement();
    const lanes = B.ow ? '' : D.rules.rows.filter(r => B.heroes.some(h => h.row === r))
      .map(r => `<span class="lane" style="left:${ROW_X[r] - 4}%;bottom:1%">${cap(r)}</span>`).join('');
    const heroes = B.heroes.map(h => {
      const p = pos[h.slot];
      return `<div class="unit hero${p.far ? ' far' : ''}" id="u${h.slot}" data-slot="${h.slot}" style="left:${p.x}%;bottom:${p.y}%;z-index:${p.far ? 10 : 20}" title="${esc(h.name)}: ${esc(h.ult.name)}">
        <span class="ukey">${keyOf(h) + 1}</span>
        <div class="mark">${RETICLE}<span class="mt"></span></div>
        <div class="uhp"><i class="f"></i><i class="sh"></i></div><div class="uen"><i></i></div>
        <div class="body"><div class="idle" style="animation-delay:-${(h.slot * 0.47).toFixed(2)}s">
          <span class="aura buff"></span><span class="aura taunt"></span>${S.svg(h.id)}<span class="aura bubble"></span><span class="aura burn"></span><span class="aura coral"></span><span class="aura light"></span><span class="aura hatch"></span>
        </div></div></div>`;
    }).join('');
    $('units').innerHTML = lanes + heroes + '<div id="foes"></div>';
    // Story fights stand on the chapter's battlefield (by chapter id from story-phase2-art.json); the Rift keeps its sky
    const owB = B.ow ? OW.bossDef(B.ow.boss) : null; // Outworld: each boss stands on its own battlefield (boss not baked in)
    const ar = owB ? { path: owB.arenaAsset, ow: true } : storyCtx && P2 ? P2.arenas['ch' + String(SC.parse(storyCtx.mid, D).ch).padStart(2, '0')] : null;
    $('arenaArt').hidden = !ar; $('arena').querySelector('svg.bg').style.display = ar ? 'none' : '';
    if (ar) { $('arenaArt').src = ar.ow ? owPic(ar.path) : storyPic(ar.path); $('arenaArt').alt = ''; }
    $('arena').classList.toggle('ow', !!owB); $('arena').dataset.owk = owB ? owB.mechanic.kind : '';
    $('fx').innerHTML = '';
    $('bossHud').innerHTML = `<div class="bname">${B.multi ? '<span class="wavec" id="bWave"></span>' : ''}<span id="bName">${esc(B.boss.name)}</span><span class="chips" id="bChips"></span></div>
      <div class="bar hp"><i class="f" id="bHp"></i><span class="t" id="bHpT"></span></div>
      <div class="bar ward" id="bWard" hidden><i id="bWardI"></i><span class="t" id="bWardT"></span></div>
      <div class="next" id="bNext"></div>`;
    $('herobar').innerHTML = B.heroes.slice().sort((a, b) => keyOf(a) - keyOf(b)).map(h => `
      <button class="hb" id="hb${h.slot}" data-slot="${h.slot}" aria-label="${esc(h.name)}: fire ${esc(h.ult.name)} (key ${keyOf(h) + 1})" title="${esc(h.ult.name)}: ${esc(h.ult.text)}">
        <span class="key">${keyOf(h) + 1}</span>${card(h.id, { lv: P.heroProgress(save, h.id).level, label: h.name, role: heroDef(h.id).role })}
        <span class="rdy"></span><span class="chips"></span>
        <span class="cds"><span class="cdp g${h.green ? '' : ' none'}"><i></i></span><span class="cdp b${h.blue ? '' : ' none'}"><i></i></span></span>
        <span class="bars"><span class="bar hp"><i class="f"></i><i class="sh"></i><span class="t"></span></span><span class="bar en"><i class="f"></i></span></span>
      </button>`).join('');
    $('palBadge').hidden = !!B.ow; $('braceBtn').hidden = !(B.ow && B.ow.M.kind === 'anchor_slam');
    $('battleHint').textContent = B.ow ? `Click a hero or press 1–5 to fire their ult when it says READY.${B.ow.M.kind === 'anchor_slam' ? ' Press B (or Brace) in the last moment before Anchor Slam lands.' : ''} Space pauses.`
      : 'Click a hero or press 1–5 to fire their ult when it says READY. Space pauses (you can still fire while paused).';
    $('palBadge').innerHTML = B.ow ? '' : card(B.pal.id, {}) + `<span class="pbn">${esc(nm(B.pal))}</span>`;
    $('palBadge').title = `${nm(B.pal)}: ${B.pal.passive} ${B.pal.trigger}${B.bondId ? ` Bonded to ${heroDef(B.bondId) ? nm(heroDef(B.bondId)) : B.bondId}.` : ''}`;
    if (B.bondId) $('palBadge').querySelector('.pbn').textContent = `${nm(B.pal)} → ${nm(heroDef(B.bondId))}`;
    refs = {
      arena: $('arena'), foes: {}, foesWave: 0,
      heroes: B.heroes.map(h => {
        const u = $('u' + h.slot), c = $('hb' + h.slot);
        return { u, body: u.querySelector('.body'), uhp: u.querySelector('.uhp .f'), ush: u.querySelector('.uhp .sh'), uen: u.querySelector('.uen i'), mt: u.querySelector('.mt'),
          c, hp: c.querySelector('.hp .f'), sh: c.querySelector('.hp .sh'), hpT: c.querySelector('.hp .t'), en: c.querySelector('.en .f'), rdy: c.querySelector('.rdy'), chips: c.querySelector('.chips'), cdg: c.querySelector('.cdp.g i'), cdb: c.querySelector('.cdp.b i') };
      }),
    };
    buildFoes(false);
  }

  // One unit per living foe of the current wave. Rebuilt when a new wave spawns (anim: drop the newcomers in).
  // Placement: the middle slot is the front one, so a wave-3 boss (always listed second) stands centre-front.
  const FOE_POS = { 1: [[80, 3]], 2: [[72, 14], [87, 3]], 3: [[69, 20], [81, 3], [93, 20]], 4: [[66, 20], [77, 3], [87, 21], [92, 4]], 5: [[63, 22], [75, 3], [84, 25], [91, 5], [92, 30]] }; // centres <= 92% so nothing clips
  function buildFoes(animIn) {
    if (refs.foesWave === B.wave) return;
    refs.foesWave = B.wave;
    const pos = FOE_POS[Math.min(5, B.enemies.length)] || FOE_POS[5];
    $('foes').innerHTML = B.enemies.map((e, i) => {
      if (B.ow) { const ob = OW.bossDef(B.ow.boss), air = ob.mechanic.kind === 'static_dive';
        return `<div class="unit boss foe owf k-${ob.mechanic.kind}" id="uF-${e.eid}" style="left:${air ? 78 : 77}%;bottom:${air ? 22 : 2}%" title="${esc(e.name)} · Rank ${fmt(B.ow.rank)}">
        <div class="body"><div class="idle"><img class="ow-art" src="${esc(owPic(ob.bossAsset))}" alt="${esc(e.name)}" draggable="false"><span class="ow-shell" aria-hidden="true"></span></div></div></div>`; }
      if (!B.multi) return `<div class="unit boss foe" id="uF-${e.eid}" style="left:80%;bottom:3%">
        <div class="body"><div class="idle">${S.svg('rift')}<div class="ward">${WARD_CRACKS}</div><div class="stars">✦ ✧ ✦</div></div></div></div>`;
      const [x, y] = pos[i] || [80, 3], rig = e.art === 'krylex', P = foeArt(e.art);
      const art = rig ? S.svg('rift') : P ? `<img class="foe-art" src="${esc(storyPic(P.sprite))}" alt="" draggable="false">` : '';
      return `<div class="unit foe m${e.isBoss ? ' named' : ''}${rig ? ' rig' : ''}" id="uF-${e.eid}" style="left:${x}%;bottom:${y}%;z-index:${y > 10 ? 4 : 6}" title="${esc(e.name)} · Lv ${e.level}">
        <div class="fname">${e.isBoss ? '<b>BOSS</b> ' : ''}${esc(e.name)} <i>Lv ${e.level}</i></div>
        <div class="uhp"><i class="f"></i></div>
        <div class="body"><div class="idle" style="animation-delay:-${(i * 0.6).toFixed(1)}s">${art}<div class="ward">${WARD_CRACKS}</div><div class="stars">✦ ✧ ✦</div></div></div></div>`;
    }).join('');
    refs.foes = {};
    for (const e of B.enemies) { const u = $('uF-' + e.eid); refs.foes[e.eid] = { u, body: u.querySelector('.body'), hp: u.querySelector('.uhp .f'), cracks: u.querySelector('.cracks') }; }
    if (animIn && !REDUCE) B.enemies.forEach((e, i) => anim(refs.foes[e.eid].body, [{ transform: 'translateX(60%)', opacity: 0 }, { transform: 'translateX(60%)', opacity: 0, offset: 0.1 + 0.15 * i }, { transform: 'none', opacity: 1 }], 700, { easing: 'ease-out' }));
    if (B.multi && $('bName')) $('bName').textContent = B.boss.name;
  }

  $('herobar').addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (b) fire(+b.dataset.slot); });
  $('units').addEventListener('click', e => { const b = e.target.closest('.unit.hero'); if (b) fire(+b.dataset.slot); });

  function fire(slot) {
    if (!B || !running) return;
    const h = B.heroes[slot];
    const r = E.useUlt(B, slot);
    if (!r.ok) {
      if (r.reason === 'not-enough-energy') toast(`${h.name} isn't ready: ${Math.floor(h.energy)}/100 energy.`);
      else if (r.reason === 'hero-down') toast(`${h.name} is down and can't act.`);
      else if (r.reason === 'between-waves') toast('Between waves: ults fire again when the next wave arrives.');
      else if (r.reason === 'no-target') toast(`${h.ult.name} needs an enemy it can mark (no bosses). Energy kept.`);
      else if (r.reason === 'battle-over') toast('The fight is over.');
      return;
    }
    drain(); render();
  }

  // ---- Visual effects (Web Animations; purely cosmetic) -----------------------------------
  // Enemies: 'boss' means whichever foe the heroes are hitting (B.boss); any other foe is addressed by its eid.
  // The one-wave Krylex fight has a single foe whose eid is 'boss', so it renders exactly as before.
  const foeRef = id => refs && refs.foes && refs.foes[id === 'boss' ? (B.boss && B.boss.eid) : id];
  const isFoe = id => id === 'boss' || !!(refs && refs.foes && refs.foes[id]);
  const foeOf = id => id === 'boss' ? B.boss : B.enemies.find(e => e.eid === id);
  // Which rig/pose set an id animates with: Krylex keeps his animated rig, painted story enemies have none
  const artKey = id => { if (!isFoe(id)) return id; if (B.ow) return null; const f = foeOf(id); return !B.multi || (f && f.art === 'krylex') ? 'rift' : null; };
  const unitEl = id => isFoe(id) ? foeRef(id)?.u : refs.heroes[B.heroes.findIndex(h => h.id === id)]?.u;
  const bodyOf = id => isFoe(id) ? foeRef(id)?.body : refs.heroes[B.heroes.findIndex(h => h.id === id)]?.body;
  function centerOf(id, yFrac) {
    const el = bodyOf(id); if (!el) return null;
    const a = refs.arena.getBoundingClientRect(), r = el.getBoundingClientRect();
    return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height * (yFrac == null ? 0.5 : yFrac), w: r.width };
  }
  const dur = ms => ms / Math.max(1, speed);
  function anim(el, frames, ms, opt) { if (!el || !el.animate) return null; return el.animate(frames, Object.assign({ duration: dur(ms), easing: 'ease-out' }, opt || {})); }
  function spawn(html, cls, x, y, size) {
    const d = document.createElement('div'); d.className = cls; d.innerHTML = html || '';
    d.style.left = x + 'px'; d.style.top = y + 'px'; if (size) { d.style.width = size + 'px'; d.style.height = size + 'px'; }
    $('fx').appendChild(d); return d;
  }
  function burst(x, y, color, size, ms) {
    const d = spawn('', 'burst', x, y, size);
    d.style.background = `radial-gradient(circle, ${color} 0%, ${color}88 35%, transparent 70%)`;
    const a = anim(d, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 0 }], ms || 420);
    a ? a.onfinish = () => d.remove() : d.remove();
  }
  function ring(x, y, color, size, ms) {
    const d = spawn('', 'burst', x, y, size); d.style.border = `4px solid ${color}`; d.style.boxShadow = `0 0 16px ${color}`;
    const a = anim(d, [{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], ms || 600);
    a ? a.onfinish = () => d.remove() : d.remove();
  }
  function shoot(kind, fromId, toId, delay, onHit) {
    const f = centerOf(fromId, 0.45), t = centerOf(toId, 0.5);
    if (!f || !t) return;
    const p = spawn(SHOTS[kind], 'p', f.x, f.y);
    const dx = t.x - f.x, dy = t.y - f.y, ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const a = anim(p, [{ transform: `translate(0,0) rotate(${ang}deg)`, opacity: 1 }, { transform: `translate(${dx}px,${dy - 30}px) rotate(${ang}deg)`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) rotate(${ang}deg)`, opacity: 1 }], 320, { delay: dur(delay || 0), easing: 'linear', fill: 'backwards' });
    if (!a) { p.remove(); return; }
    a.onfinish = () => { p.remove(); if (onHit) onHit(t); };
  }
  // Basic-attack motions for each rig. hit = fraction of the motion where the blow lands.
  const ARM = {
    swing: { ms: 460, hit: 0.55, f: [{ transform: 'rotate(0)' }, { transform: 'rotate(-28deg)', offset: 0.3 }, { transform: 'rotate(115deg)', offset: 0.58 }, { transform: 'rotate(95deg)', offset: 0.7 }, { transform: 'rotate(0)' }] },
    bash: { ms: 400, hit: 0.5, f: [{ transform: 'translate(0,0)' }, { transform: 'translate(-6px,0)', offset: 0.3 }, { transform: 'translate(18px,-3px) scale(1.12)', offset: 0.5 }, { transform: 'translate(0,0)' }] },
    thrust: { ms: 360, hit: 0.45, f: [{ transform: 'translate(0,0) rotate(0)' }, { transform: 'translate(-8px,2px) rotate(8deg)', offset: 0.3 }, { transform: 'translate(22px,-3px) rotate(-6deg)', offset: 0.45 }, { transform: 'translate(0,0) rotate(0)' }] },
    shoot: { ms: 440, hit: 0.5, f: [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(-12px)', offset: 0.45 }, { transform: 'translateX(40px)', opacity: 0, offset: 0.55 }, { transform: 'translateX(0)', opacity: 0, offset: 0.8 }, { transform: 'translateX(0)', opacity: 1 }] },
    cast: { ms: 460, hit: 0.5, f: [{ transform: 'rotate(0)' }, { transform: 'rotate(-38deg)', offset: 0.35 }, { transform: 'rotate(14deg)', offset: 0.55 }, { transform: 'rotate(0)' }] },
    drum: { ms: 420, hit: 0.3, f: [{ transform: 'rotate(0)' }, { transform: 'rotate(-38deg)', offset: 0.3 }, { transform: 'rotate(10deg)', offset: 0.5 }, { transform: 'rotate(-38deg)', offset: 0.75 }, { transform: 'rotate(0)' }] },
    claw: { ms: 520, hit: 0.6, f: [{ transform: 'rotate(0)' }, { transform: 'rotate(45deg)', offset: 0.4 }, { transform: 'rotate(-30deg)', offset: 0.62 }, { transform: 'rotate(0)' }] },
  };
  // Painted art has no separate arm, so the whole figure leans, winds up and strikes instead (pivot at the feet).
  const POSE = {
    swing: { ms: 460, hit: 0.55, f: [{ transform: 'none' }, { transform: 'rotate(-9deg) translateX(-4%)', offset: 0.3 }, { transform: 'rotate(9deg) translateX(10%) scale(1.04)', offset: 0.58 }, { transform: 'rotate(5deg) translateX(6%)', offset: 0.7 }, { transform: 'none' }] },
    bash: { ms: 400, hit: 0.5, f: [{ transform: 'none' }, { transform: 'translateX(-5%) rotate(-4deg)', offset: 0.3 }, { transform: 'translateX(14%) rotate(5deg) scale(1.06)', offset: 0.5 }, { transform: 'none' }] },
    thrust: { ms: 360, hit: 0.45, f: [{ transform: 'none' }, { transform: 'translateX(-6%) rotate(-5deg)', offset: 0.3 }, { transform: 'translateX(16%) rotate(6deg)', offset: 0.45 }, { transform: 'none' }] },
    shoot: { ms: 440, hit: 0.5, f: [{ transform: 'none' }, { transform: 'rotate(-3deg) scale(1.02)', offset: 0.45 }, { transform: 'translateX(-7%) rotate(-5deg)', offset: 0.55 }, { transform: 'none' }] },
    cast: { ms: 460, hit: 0.5, f: [{ transform: 'none', filter: 'none' }, { transform: 'translateY(-6%) scale(1.05)', filter: 'brightness(1.35)', offset: 0.45 }, { transform: 'rotate(3deg)', offset: 0.6 }, { transform: 'none', filter: 'none' }] },
    drum: { ms: 420, hit: 0.3, f: [{ transform: 'none' }, { transform: 'scale(1.03,.94)', offset: 0.3 }, { transform: 'scale(.98,1.04)', offset: 0.5 }, { transform: 'scale(1.03,.94)', offset: 0.75 }, { transform: 'none' }] },
    claw: { ms: 520, hit: 0.6, f: [{ transform: 'none' }, { transform: 'rotate(6deg) translateX(4%)', offset: 0.4 }, { transform: 'rotate(-8deg) translateX(-8%) scale(1.04)', offset: 0.62 }, { transform: 'none' }] },
  };
  // Motions for the cut-out parts. P() wraps a frame in a perspective so rotateX/Y read as depth.
  const P3 = t => ({ transform: 'perspective(700px) ' + t });
  const PART_MOVES = {
    swing: { hit: 0.55, f: [P3('rotate(0)'), Object.assign(P3('rotate(-38deg) rotateY(-20deg)'), { offset: 0.35 }), Object.assign(P3('rotate(78deg) rotateY(25deg) scale(1.08)'), { offset: 0.55 }), Object.assign(P3('rotate(70deg) rotateY(20deg)'), { offset: 0.7 }), P3('rotate(0)')] },
    drum: { hit: 0.3, f: [P3('rotate(0)'), Object.assign(P3('rotate(-18deg)'), { offset: 0.15 }), Object.assign(P3('rotate(58deg) rotateX(15deg)'), { offset: 0.3 }), Object.assign(P3('rotate(-10deg)'), { offset: 0.5 }), Object.assign(P3('rotate(58deg) rotateX(15deg)'), { offset: 0.68 }), P3('rotate(0)')] },
    bash: { hit: 0.5, f: [P3('rotate(0)'), Object.assign(P3('translateX(-5%) rotateY(25deg)'), { offset: 0.3 }), Object.assign(P3('translateX(16%) rotateY(-30deg) scale(1.12)'), { offset: 0.5 }), Object.assign(P3('translateX(12%) rotateY(-20deg) scale(1.08)'), { offset: 0.65 }), P3('rotate(0)')] },
    shoot: { hit: 0.5, f: [P3('rotate(0)'), Object.assign(P3('rotate(-4deg) translateY(-3%) rotateY(-15deg)'), { offset: 0.4 }), Object.assign(P3('rotate(-12deg) translateX(-7%) rotateY(10deg)'), { offset: 0.52 }), P3('rotate(0)')] },
    staff: { hit: 0.5, f: [P3('rotate(0)'), Object.assign(P3('rotate(-22deg) translateY(-4%) rotateY(-25deg)'), { offset: 0.35 }), Object.assign(P3('rotate(28deg) rotateY(20deg)'), { offset: 0.55 }), P3('rotate(0)')] },
    orb: { hit: 0.5, f: [Object.assign(P3('rotate(0) scale(1)'), { filter: 'none' }), Object.assign(P3('rotate(200deg) scale(1.5) rotateX(30deg)'), { filter: 'brightness(1.6)', offset: 0.5 }), Object.assign(P3('rotate(360deg) scale(1)'), { filter: 'none' })] },
    spin: { hit: 0.5, f: [Object.assign(P3('rotateY(0)'), { filter: 'none' }), Object.assign(P3('translateY(-10%) rotateY(180deg) scale(1.15)'), { filter: 'brightness(1.7) drop-shadow(0 0 10px #6be0cc)', offset: 0.5 }), Object.assign(P3('rotateY(360deg)'), { filter: 'none' })] },
    raise: { hit: 0.5, f: [Object.assign(P3('rotate(0)'), { filter: 'none' }), Object.assign(P3('translateY(-14%) rotateX(20deg) scale(1.15)'), { filter: 'brightness(1.6) drop-shadow(0 0 10px #c9a8ff)', offset: 0.45 }), Object.assign(P3('translateY(-10%) scale(1.1)'), { offset: 0.65 }), Object.assign(P3('rotate(0)'), { filter: 'none' })] },
    keys: { hit: 0.6, f: [P3('rotate(0)'), Object.assign(P3('rotate(25deg) rotateY(30deg)'), { offset: 0.35 }), Object.assign(P3('rotate(-30deg) translateX(14%) rotateY(-25deg) scale(1.15)'), { offset: 0.6 }), P3('rotate(0)')] },
  };
  // Plays the swing and returns ms (already speed-scaled) until the blow lands
  function swingArm(id, big) {
    const u = unitEl(id);
    if (!u || REDUCE) return 0;
    return playAttack(u, id, big);
  }
  // Plays one attack on any element holding a hero's art (battle unit or the hero page). Returns ms to the hit.
  function playAttack(u, id, big) {
    const rig = S.RIG[artKey(id)]; if (!rig) return 0;
    const pic = u.querySelector('.pic');
    const def = S.PIC[artKey(id)];
    if (pic && def && def.poses) return posePlay(pic, def, big, id);
    if (pic && def && def.parts) {
      // Rigged art: the weapon / shield / spell hand moves on its own layer (perspective gives the swing depth),
      // and the body leans into it a little.
      const ms = big ? 620 : 470;
      let hitAt = 0.5;
      def.parts.forEach(q => {
        const m = PART_MOVES[q.move]; if (!m) return;
        const el = pic.querySelector('.p-' + q.part);
        anim(el, m.f, ms, { easing: 'ease-in-out' });
        hitAt = m.hit;
      });
      // body: the same render-clock motion the pose-frame heroes use (no hit-stop: the weapon layer keeps moving)
      const M = motionFor(id);
      if (M) {
        const h = ms * hitAt, r = ms - h;
        playMotion(pic, M, { wind: h * 0.45, rel: h * 0.8, hit: h, stop: h, follow: h + r * 0.35, settle: h + r * 0.6, end: ms * 0.9 }, ms, false);
      }
      return dur(ms * hitAt);
    }
    if (pic) {
      const m = POSE[rig.kind] || POSE.bash;
      anim(pic, m.f, big ? m.ms * 1.3 : m.ms, { easing: 'ease-in-out' });
      return dur((big ? m.ms * 1.3 : m.ms) * m.hit);
    }
    const m = ARM[rig.kind], arm = u.querySelector('.arm');
    anim(arm, m.f, big ? m.ms * 1.3 : m.ms, { easing: 'ease-in-out' });
    return dur((big ? m.ms * 1.3 : m.ms) * m.hit);
  }
  // Pose frames: flip between drawn pictures. This runs on the Web Animations clock (the browser's render clock),
  // not the combat tick, so frames change smoothly at any speed setting. The window before the hit lands stays
  // exactly what it was: frames before the action pose share it, the action pose starts on the hit, and the
  // rest share the recovery, each in proportion to the pack's suggested hold.
  const POSE_MS = 560, POSE_BIG = 760, POSE_HIT = 0.42, POSE_END = 0.86;
  // Dock options saved in localStorage: blend cross-fades similar frames for BLEND_MS (off by default); autoMode is
  // what Auto does with a ready ult: 'basic' fires instantly (default), 'smart' holds damage ults for the ward.
  const LAB_KEY = 'hu.animlab', BLEND_MS = 24;
  const LAB = Object.assign({ blend: false, autoMode: 'basic' }, (() => { try { return JSON.parse(localStorage.getItem(LAB_KEY)) || {}; } catch (e) { return {}; } })());
  // Body motion for every fighter, on the render clock, on the .pic layer only (the unit's combat position never
  // moves). Pivot is the feet; rest is 'none' so the feet are anchored at rest. Keys are attack phases:
  // wind = middle of the wind-up frame, rel = release starts, hit = action pose (the combat hit), stop = end of the
  // visual hit-stop, follow = middle of follow-through, settle = settle starts, end = back on the idle frame.
  // hitStop freezes the visuals (frames and motion) for that many ms after the hit; combat timing is untouched.
  const CAST = k => ({ hitStop: 0, k: [ // restrained cast: small lean back, a step of weight forward, glide home
    ['wind', `translateX(${-1.2 * k}%) rotate(${-0.8 * k}deg)`, 'ease-in-out'],
    ['rel', `translateX(${0.4 * k}%) rotate(0deg)`, 'ease-out'],
    ['hit', `translateX(${2.2 * k}%) rotate(${0.8 * k}deg)`, 'ease-out'],
    ['follow', `translateX(${1.8 * k}%) rotate(${0.5 * k}deg)`, 'ease-in-out'],
    ['end', `translateX(${0.3 * k}%) rotate(0deg)`, 'ease-out']] });
  const STRIKE = { hitStop: 60, k: [ // big strike: rise back, dip hard into the hit, rebound, settle
    ['wind', 'translateX(-2.5%) rotate(-2.2deg) scale(0.99, 1.03)', 'ease-in'],
    ['rel', 'translateX(1.2%) rotate(0.5deg) scale(1.03, 0.95)', 'ease-in'],
    ['hit', 'translateX(3.2%) rotate(1.6deg) scale(1.06, 0.9)', 'linear'],
    ['stop', 'translateX(3.2%) rotate(1.6deg) scale(1.06, 0.9)', 'ease-out'],
    ['follow', 'translateX(1.6%) translateY(-2%) rotate(-0.6deg) scale(0.97, 1.05)', 'ease-in-out'],
    ['settle', 'translateX(0.6%) rotate(0deg) scale(1.01, 0.985)', 'ease-out'],
    ['end', 'translateX(0.1%) scale(1, 1)', 'ease-out']] };
  const BASH = { hitStop: 40, k: [ // shield/fist shove: weight back, drive forward, hold, ease home
    ['wind', 'translateX(-2%) rotate(-1.5deg)', 'ease-in'],
    ['rel', 'translateX(1.5%) rotate(0.5deg)', 'ease-in'],
    ['hit', 'translateX(4.5%) rotate(1.2deg) scale(1.03, 0.97)', 'linear'],
    ['stop', 'translateX(4.5%) rotate(1.2deg) scale(1.03, 0.97)', 'ease-out'],
    ['follow', 'translateX(2.5%) rotate(0.4deg) scale(1, 1)', 'ease-in-out'],
    ['settle', 'translateX(0.8%) rotate(0deg)', 'ease-out'],
    ['end', 'translateX(0.1%)', 'ease-out']] };
  const SHOOT = { hitStop: 0, k: [ // shooter: settle in, lean into the aim, recoil back on the shot, recover
    ['wind', 'translateX(-0.8%) rotate(-0.5deg)', 'ease-in-out'],
    ['rel', 'translateX(0.8%) rotate(0.3deg)', 'ease-in'],
    ['hit', 'translateX(-2.2%) rotate(-1.2deg)', 'ease-out'],
    ['follow', 'translateX(-1.2%) rotate(-0.5deg)', 'ease-in-out'],
    ['end', 'translateX(-0.1%) rotate(0deg)', 'ease-out']] };
  // the boss faces left: same motion, mirrored, no hit-stop
  const MIRROR = M => ({ hitStop: 0, k: M.k.map(([ph, tf, ez]) => [ph, tf.replace(/(translateX|rotate)\((-?[\d.]+)/g, (_, f, v) => `${f}(${-v}`), ez]) });
  const MOTION = { mage: CAST(1), hexer: CAST(1), healer: CAST(1), duelist: CAST(1.4), drummer: STRIKE, anvil: STRIKE,
    taunt: BASH, warden: BASH, archer: SHOOT, rift: MIRROR(BASH) };
  const motionFor = id => MOTION[artKey(id)] || null;
  // body motion keyframes at phase times (ms) over total ms; pivot is the feet and it starts/ends at rest
  function playMotion(pic, M, at, total, withStop) {
    const kf = [{ transform: 'none', offset: 0, easing: 'ease-in-out' }];
    M.k.forEach(([ph, tf, ez]) => { if (ph === 'stop' && !withStop) return; kf.push({ transform: tf, offset: Math.min(1, at[ph] / total), easing: ez }); });
    kf.push({ transform: 'none', offset: 1 });
    for (let i = 1; i < kf.length; i++) if (kf[i].offset < kf[i - 1].offset) kf[i].offset = kf[i - 1].offset;
    anim(pic, kf, total, { easing: 'linear' }); // per-keyframe easings only: a whole-timeline easing would shift the hit
  }
  // Opacity track for one layer from [ms, opacity] points, as a Web Animation over total ms.
  function track(el, pts, total) {
    if (!el) return;
    const k = pts.map(([t, o]) => ({ opacity: o, offset: Math.min(1, Math.max(0, t / total)) }));
    for (let i = 1; i < k.length; i++) if (k[i].offset < k[i - 1].offset) k[i].offset = k[i - 1].offset;
    if (k[0].offset > 0) k.unshift({ opacity: k[0].opacity, offset: 0 });
    if (k[k.length - 1].offset < 1) k.push({ opacity: k[k.length - 1].opacity, offset: 1 });
    anim(el, k, total, { easing: 'linear' });
  }
  function posePlay(pic, def, big, id) {
    const ms = big ? POSE_BIG : POSE_MS, F = def.poses.attack, M = motionFor(id);
    const stop = M ? M.hitStop * (big ? 1.2 : 1) : 0;
    const hitMs = ms * POSE_HIT, endMs = ms * POSE_END + stop, total = ms + stop;
    const ai = F.findIndex(f => f[0] === def.poses.action);
    const span = (list, a, b) => { const tot = list.reduce((t, f) => t + f[1], 0); let t = a; return list.map(f => { const s0 = t; t += (b - a) * f[1] / tot; return { n: f[0], a: s0, b: t }; }); };
    // the action frame starts on the hit and holds through the hit-stop; the frames after it start that much later
    const post = span(F.slice(ai), hitMs + stop, endMs); post[0].a = hitMs;
    const segs = span(F.slice(0, ai), 0, hitMs).concat(post);
    // boundaries: idle > first ... last > idle. A blended boundary fades over BLEND_MS ending on the cut
    // (starting at 0 for the very first). Cuts are 0.3 ms steps.
    const names = ['idle'].concat(segs.map(x => x.n), ['idle']);
    const times = [0].concat(segs.map(x => x.b));
    const win = i => {
      const t = times[i], blend = LAB.blend && (def.poses.similar || []).includes(names[i] + '>' + names[i + 1]);
      const w = blend ? BLEND_MS : 0.3;
      return t === 0 ? [0, w] : [t - w, t];
    };
    const e = 0.3, gaps = []; // frames whose picture is missing or broken: the idle picture shows for that span
    segs.forEach((sg, k) => {
      if (!poseEl(pic, sg.n)) { gaps.push(sg); return; }
      const [i0, i1] = win(k), [o0, o1] = win(k + 1), last = k === segs.length - 1;
      // in: fade up over the window (incoming frames are stacked above the outgoing ones)
      const pts = [[0, 0], [i0, 0], [i1, 1]];
      // out: if the next layer is above, stay until it is fully opaque, then cut; if it's the idle (below), fade out
      if (last) pts.push([o0, 1], [o1, 0]); else pts.push([o1, 1], [o1 + e, 0]);
      track(pic.querySelector('.pz-' + sg.n), pts, total);
    });
    const [f0, f1] = win(0), [l0, l1] = win(segs.length);
    track(pic.querySelector('.still'), [[0, 1], [f1, 1], [f1 + e, 0]].concat(...gaps.map(g => [[g.a, 0], [g.a + e, 1], [g.b, 1], [g.b + e, 0]]), [[l0 - e, 0], [l0, 1], [total, 1]]), total);
    if (M) playMotion(pic, M, { wind: segs[1] ? (segs[1].a + segs[1].b) / 2 : hitMs * 0.4, rel: segs[ai - 1] ? segs[ai - 1].a : hitMs * 0.8, hit: hitMs, stop: hitMs + stop,
      follow: segs[ai + 1] ? (segs[ai + 1].a + segs[ai + 1].b) / 2 : hitMs + stop + 60, settle: segs[ai + 2] ? segs[ai + 2].a : endMs - 60, end: endMs }, total, stop > 0);
    return dur(hitMs);
  }
  // Hurt frame: only on a confirmed hit (flash() is called when damage lands), and never over an attack.
  function hitPose(id) {
    const def = S.PIC[artKey(id)], u = unitEl(id);
    if (!def || !def.poses || !def.poses.hurt || !u) return;
    const pic = u.querySelector('.pic'), st = pic && pic.querySelector('.still');
    if (!st || st.getAnimations().length) return;
    const ms = def.poses.hurt[1];
    track(pic.querySelector('.pz-' + def.poses.hurt[0]), [[0, 1], [ms - 0.3, 1], [ms, 0]], ms);
    track(st, [[0, 0], [ms - 0.3, 0], [ms, 1]], ms);
  }
  // A straight line from a to b that fades (Alice's red threads, Hatch Guard's intercept)
  function thread(a, b, color, ms) {
    if (REDUCE) return;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), el = spawn('', 'thread', a.x, a.y);
    el.style.width = len + 'px'; el.style.background = color; el.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    const an = anim(el, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], ms);
    an ? an.onfinish = () => el.remove() : el.remove();
  }
  // Bonded Pal reaction: the Pal appears beside its hero only when the bond fires. Pounce hits as the hero's hit
  // lands (the action frame sits where the hero's does); Bubble pops at once (the action frame first).
  function palReact(ev) {
    const host = ev.bond === 'pounce' ? ev.source : ev.target, c = centerOf(host, 0.75);
    floater(host, `${nm(B.pal)}: ${ev.bond === 'pounce' ? 'Ember Pounce' : 'Bubble Guard'}${ev.amount ? (ev.bond === 'pounce' ? ' +' : ' −') + fmt(ev.amount) : ''}`, 'skn');
    if (!c || !refs) return;
    const el = spawn(S.svg(B.pal.id, 'art palart'), 'palfx', c.x + c.w * (ev.bond === 'pounce' ? 0.35 : -0.15), c.y);
    el.style.width = c.w * 0.9 + 'px'; el.style.height = c.w * 0.9 * 760 / 560 + 'px';
    const pic = el.querySelector('.pic'), def = S.PIC[B.pal.id];
    const ms = palPlay(pic, def, ev.bond === 'bubble');
    if (ev.bond === 'bubble') ring(c.x, c.y - c.w * 0.3, '#8ff0ff', c.w * 1.2, 520);
    setTimeout(() => el.remove(), ms + dur(120));
  }
  const palMotionReduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const originalPalMotion = new WeakMap();
  function stopOriginalPal(pic) {
    const a = originalPalMotion.get(pic);
    if (!a) return;
    originalPalMotion.delete(pic);
    a.body?.cancel(); a.fx?.cancel(); a.draw.remove();
  }
  function playOriginalPal(pic, kind) {
    const m = PM.of(kind), body = pic?.querySelector('.rw');
    if (!m || !body || palMotionReduced()) return 0;
    stopOriginalPal(pic);
    const draw = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    draw.setAttribute('class', `pm-effect pm-effect-${kind}`);
    draw.setAttribute('viewBox', '0 0 100 100');
    draw.setAttribute('aria-hidden', 'true');
    draw.setAttribute('focusable', 'false');
    draw.innerHTML = m.art;
    pic.appendChild(draw);
    const motion = { draw, body: anim(body, m.body, m.ms, { easing: 'linear' }), fx: anim(draw, m.fx, m.ms) };
    if (!motion.body) { draw.remove(); return 0; }
    originalPalMotion.set(pic, motion);
    const end = () => {
      if (originalPalMotion.get(pic) === motion) stopOriginalPal(pic);
    };
    motion.body.finished.then(end, end);
    return dur(m.ms);
  }
  function originalPalReact(ev) {
    const kind = PM.cueFor(B.pal.id, ev);
    if (!refs || B.ow || !kind || palMotionReduced()) return;
    const host = kind === 'guard' ? ev.target : B.heroes.find(h => h.alive)?.id;
    if (!host) return;
    const c = centerOf(host, .91); if (!c) return;
    const w = Math.min(140, c.w * .85);
    const x = Math.min(refs.arena.clientWidth - w * .56, Math.max(w * .58, c.x - c.w * .53));
    const el = spawn(S.svg(kind, 'art palart'), 'palfx pm-battle', x, c.y);
    el.style.width = w + 'px'; el.dataset.palReaction = kind;
    const pic = el.querySelector('.pic'), ms = playOriginalPal(pic, kind);
    if (!ms) { el.remove(); return; }
    const fad = anim(el, [{ opacity: .2 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .84 }, { opacity: 0 }], PM.of(kind).ms);
    const clear = () => { stopOriginalPal(pic); el.remove(); };
    if (fad) fad.finished.then(clear, clear); else clear();
  }
  // Plays a Pal's frames on the render clock and returns the ms until it's done. fromAction starts on the action pose.
  // A frame whose image is missing or broken shows the idle picture instead.
  function palPlay(pic, def, fromAction) {
    if (def?.motion && pic?.dataset.palMotion) return playOriginalPal(pic, pic.dataset.palMotion);
    if (!pic || !def || !def.poses || REDUCE) return dur(600);
    if (!fromAction) { posePlay(pic, def, false, null); return dur(POSE_MS); }
    const F = def.poses.attack, ai = F.findIndex(f => f[0] === def.poses.action), list = F.slice(ai), tot = list.reduce((t, f) => t + f[1], 0), ms = POSE_MS * (1 - POSE_HIT);
    let t = 0; const gaps = [];
    list.forEach(([n, h]) => { const a = t; t += ms * 0.86 * h / tot; const el = poseEl(pic, n);
      if (el) track(el, [[0, 0], [a, 0], [a + 0.3, 1], [t, 1], [t + 0.3, 0]], ms); else gaps.push([a, t]); });
    track(pic.querySelector('.still'), [[0, 0]].concat(...gaps.map(([a, b]) => [[a, 0], [a + 0.3, 1], [b, 1], [b + 0.3, 0]]), [[t, 0], [t + 0.3, 1], [ms, 1]]), ms);
    return dur(ms);
  }
  // A pose layer, or null when the picture is missing or failed to load (the caller falls back to idle)
  const poseEl = (pic, n) => { const el = pic.querySelector('.pz-' + n); return el && !(el.complete && !el.naturalWidth) ? el : null; };
  function lunge(id, dist, ms) { anim(bodyOf(id), [{ transform: 'translateX(0)' }, { transform: `translateX(${dist}%)` }, { transform: 'translateX(0)' }], ms || 300); }
  function flash(id) {
    const el = bodyOf(id); if (!el) return;
    hitPose(id);
    // red hit tint + knock back, like the reference video
    const dir = isFoe(id) ? 1 : -1;
    anim(el, [{ filter: 'brightness(1.3) sepia(1) saturate(7) hue-rotate(-45deg)', transform: `translateX(${7 * dir}%) rotate(${3 * dir}deg)` }, { filter: 'brightness(1.15) sepia(.6) saturate(4) hue-rotate(-45deg)', offset: 0.4 }, { filter: 'none', transform: 'translateX(0)' }], 300);
  }
  function shake(power) { if (!REDUCE) anim(refs.arena, [{ transform: 'translate(0,0)' }, { transform: `translate(${power}px,${-power / 2}px)` }, { transform: `translate(${-power}px,${power / 2}px)` }, { transform: 'translate(0,0)' }], 260); }
  function slash(x, y, w, color, delay) {
    const d = spawn('', 'burst', x, y); d.style.width = w + 'px'; d.style.height = '5px'; d.style.borderRadius = '3px';
    d.style.background = `linear-gradient(90deg, transparent, ${color}, transparent)`; d.style.boxShadow = `0 0 10px ${color}`;
    const rot = -30 + Math.random() * 60;
    const a = anim(d, [{ transform: `translate(-50%,-50%) rotate(${rot}deg) scaleX(.1)`, opacity: 1 }, { transform: `translate(-50%,-50%) rotate(${rot}deg) scaleX(1)`, opacity: 0 }], 260, { delay: dur(delay || 0), fill: 'backwards' });
    a ? a.onfinish = () => d.remove() : d.remove();
  }
  function floater(id, text, cls) {
    const c = centerOf(id, isFoe(id) ? 0.25 : 0.1); if (!c) return;
    const f = spawn('', 'fl ' + (cls || ''), c.x + (Math.random() * 30 - 15), c.y);
    f.textContent = text; setTimeout(() => f.remove(), 950);
  }

  // ---- Movement: heroes walk, charge, leap and recoil instead of standing still -------------------
  // Melee heroes close in on the boss after the walk-in and fight from there; ranged heroes hold their row.
  function gait(el, ms) {
    anim(el, Array.from({ length: 9 }, (_, k) => ({ transform: k % 2 ? 'translateY(-5%) rotate(3deg)' : 'translateY(0) rotate(-2deg)' })), ms);
  }
  function engage() {
    if (REDUCE) return;
    let i = 0;
    B.heroes.forEach((h, slot) => {
      if (!MELEE[h.id] || !h.alive) return;
      const r = refs.heroes[slot], x = 61 - 4.5 * i++;
      if (x <= parseFloat(r.u.style.left)) return;
      r.u.style.transition = `left ${dur(750)}ms ease-in-out`;
      r.u.style.left = x + '%';
      gait(r.body.querySelector('.idle'), 750);
    });
  }
  // Pixel gap from one unit to another (for charges and leaps)
  function gapTo(fromId, toId, frac) {
    const f = centerOf(fromId), t = centerOf(toId);
    return f && t ? (t.x - f.x) * frac : 0;
  }
  function move(id, frames, ms, opt) { return anim(bodyOf(id), frames, ms, Object.assign({ easing: 'ease-in-out' }, opt || {})); }
  // Ults: every hero has their own big move
  const ULTMOVE = {
    taunt: id => move(id, [{ transform: 'none' }, { transform: 'translateY(-30%) scale(1.08)', offset: 0.4 }, { transform: 'translateY(4%) scale(1.12,.9)', offset: 0.6 }, { transform: 'none' }], 520),
    barrier: id => move(id, [{ transform: 'none' }, { transform: 'translateX(12%) scale(1.1)', offset: 0.35 }, { transform: 'translateX(12%) scale(1.1)', offset: 0.7 }, { transform: 'none' }], 620),
    smash: id => { const g = gapTo(id, 'boss', 0.55); return move(id, [{ transform: 'none' }, { transform: `translate(${g * 0.6}px,-70%) rotate(-12deg)`, offset: 0.45 }, { transform: `translate(${g}px,0) rotate(10deg) scale(1.08,.92)`, offset: 0.65 }, { transform: `translate(${g}px,0)`, offset: 0.8 }, { transform: 'none' }], 760); },
    flurry: id => { const g = gapTo(id, 'boss', 0.6); return move(id, [{ transform: 'none' }, { transform: `translateX(${g}px)`, offset: 0.2 }, { transform: `translateX(${g * 0.8}px) rotate(-8deg)`, offset: 0.4 }, { transform: `translateX(${g * 1.1}px) rotate(8deg)`, offset: 0.6 }, { transform: `translateX(${g}px)`, offset: 0.75 }, { transform: 'none' }], 760); },
    volley: id => move(id, [{ transform: 'none' }, { transform: 'translate(-18%,-35%) rotate(-6deg)', offset: 0.35 }, { transform: 'translate(-18%,-35%) rotate(-6deg)', offset: 0.75 }, { transform: 'none' }], 700),
    cast: id => move(id, [{ transform: 'none', filter: 'none' }, { transform: 'translateY(-22%) scale(1.06)', filter: 'brightness(1.4)', offset: 0.4 }, { transform: 'translateY(-22%) scale(1.06)', filter: 'brightness(1.4)', offset: 0.7 }, { transform: 'none', filter: 'none' }], 700),
    rally: id => move(id, [{ transform: 'none' }, { transform: 'translateY(-15%)', offset: 0.2 }, { transform: 'none', offset: 0.4 }, { transform: 'translateY(-15%)', offset: 0.6 }, { transform: 'none' }], 640),
  };
  ULTMOVE.hex = ULTMOVE.mend = ULTMOVE.tide = ULTMOVE.cast;
  // The boss moves too: it lunges at whoever it claws and leaps onto a marked hero
  function bossClaw(src, targetId) {
    const g = gapTo(src, targetId, 0.35);
    move(src, [{ transform: 'none' }, { transform: 'translateX(4%) rotate(3deg)', offset: 0.3 }, { transform: `translateX(${g}px) rotate(-4deg)`, offset: 0.6 }, { transform: 'none' }], 560);
  }
  function bossLeap(src, targetId) {
    const g = gapTo(src, targetId, 0.75);
    move(src, [{ transform: 'none' }, { transform: `translate(${g * 0.5}px,-45%)`, offset: 0.35 }, { transform: `translate(${g}px,0) scale(1.06,.94)`, offset: 0.5 }, { transform: `translate(${g}px,0)`, offset: 0.7 }, { transform: 'none' }], 900);
  }
  function celebrate(win) {
    if (REDUCE || !refs) return;
    if (win) {
      B.heroes.forEach((h, i) => { if (h.alive) move(h.id, [{ transform: 'none' }, { transform: 'translateY(-22%)', offset: 0.25 }, { transform: 'none', offset: 0.5 }, { transform: 'translateY(-22%)', offset: 0.75 }, { transform: 'none' }], 800, { delay: i * 80 }); });
      if (!B.multi) anim(foeRef('boss').body, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(10%) rotate(8deg) scale(.95)', opacity: 0.2 }], 900, { fill: 'forwards' });
    } else {
      B.enemies.forEach(e => { if (e.alive) move(e.eid, [{ transform: 'none' }, { transform: 'translateY(-12%) scale(1.06)', offset: 0.4 }, { transform: 'none' }], 600); });
    }
  }

  // Green and blue skills: each one has its own motion and effect
  const TIERCOL = { green: '#62e23a', blue: '#5ab0ff' };
  function skillFx(ev) {
    const h = B.heroes.find(x => x.id === ev.source); if (!h) return;
    const me = centerOf(h.id), bc = centerOf('boss', 0.5), tc = ev.target && ev.target !== 'delay' && ev.target !== 'stun' ? centerOf(ev.target) : null;
    const col = TIERCOL[ev.tier];
    if (ev.key === 'riptide') ev.gapTotal = h.green.gap * (h.green.pulses - 1) / Math.max(1, speed);
    floater(h.id, ev.name, 'skn ' + ev.tier);
    const hit = swingArm(h.id, ev.tier === 'blue');
    const later = fn => setTimeout(() => { if (refs) fn(); }, hit || 0);
    const living = B.heroes.filter(x => x.alive);
    switch (ev.key) {
      case 'ironhide': if (me) { ring(me.x, me.y, '#c9d2e0', me.w * 1.2, 500); burst(me.x, me.y, '#9aa8bf', me.w, 400); } break;
      case 'skullbash': lunge(h.id, 22, 420); later(() => { if (bc) { burst(bc.x - bc.w * 0.2, bc.y, '#ff5a3c', bc.w * 0.5, 420); slash(bc.x - bc.w * 0.2, bc.y, bc.w * 0.5, '#ffd0c0'); shake(5); } }); break;
      case 'hexward': if (tc) { burst(tc.x, tc.y, '#6be0cc', tc.w * 1.2, 520); ring(tc.x, tc.y, '#6be0cc', tc.w, 520); } break;
      case 'sanctuary': living.forEach(x => { const c = centerOf(x.id); if (c) ring(c.x, c.y, '#8fd3ff', c.w * 1.3, 700); }); if (me) burst(me.x, me.y - me.w * 0.3, '#e6f6ff', me.w * 2, 700); break;
      case 'ringing': lunge(h.id, 18, 420); later(() => { if (bc) { ring(bc.x - bc.w * 0.2, bc.y + 20, '#ffe066', bc.w * 0.6, 420); slash(bc.x - bc.w * 0.15, bc.y + 10, bc.w * 0.45, '#ffe066'); } }); break;
      case 'temper': if (me) { burst(me.x, me.y, '#ff8a3d', me.w * 1.4, 600); ring(me.x, me.y, '#ffb36b', me.w, 500); } break;
      case 'feint': if (me) for (let i = 0; i < 3; i++) setTimeout(() => { if (refs) { const c = centerOf(h.id); if (c) ring(c.x + (i - 1) * 14, c.y, '#ff83ae', c.w * 0.5, 300); } }, dur(i * 90)); break;
      case 'lunge': lunge(h.id, 40, 460); later(() => { if (bc) { slash(bc.x - bc.w * 0.2, bc.y, bc.w * 0.8, '#ffffff'); burst(bc.x - bc.w * 0.2, bc.y, '#7593ff', bc.w * 0.5, 400); } }); break;
      case 'split': shoot('arrow', h.id, 'boss', hit * Math.max(1, speed)); shoot('arrow', h.id, 'boss', hit * Math.max(1, speed) + 90); break;
      case 'piercer': shoot('pierce', h.id, 'boss', hit * Math.max(1, speed), t => { burst(t.x, t.y, '#a6ff7a', t.w * 0.6, 400); ring(t.x, t.y, '#dcffc4', t.w * 0.5, 400); }); break;
      case 'unblink': if (bc) { ring(bc.x, bc.y, '#9b5de5', bc.w * 1.1, 600); ring(bc.x, bc.y, '#c9a8ff', bc.w * 0.7, 500); } break;
      case 'blink': if (bc) { burst(bc.x, bc.y, '#c9a8ff', bc.w * 0.9, 600); floater('boss', ev.target === 'delay' ? 'Slam delayed!' : 'Stunned!', 'skn blue'); } break;
      case 'remedy': if (tc) { burst(tc.x, tc.y, '#5fd38a', tc.w * 1.2, 520); shoot('leaf', h.id, ev.target); } break;
      case 'rain': living.forEach(x => { const c = centerOf(x.id); if (c) { burst(c.x, c.y - c.w * 0.4, '#8fd3ff', c.w, 600); for (let i = 0; i < 3; i++) { const d = spawn('💧', 'fl heal', c.x + (i - 1) * 14, c.y - c.w * 0.5); d.style.fontSize = '14px'; setTimeout(() => d.remove(), 950); } } }); break;
      case 'drumroll': if (ev.target) shoot('note', h.id, ev.target, hit * Math.max(1, speed)); break;
      case 'riptide': if (bc && me) {
          const p = spawn(SHOTS.whirl, 'p whirl', me.x, me.y); p.style.width = p.style.height = me.w * 0.5 + 'px';
          const ms = 1000 * ev.gapTotal || 900, dx = bc.x - bc.w * 0.2 - me.x, dy = bc.y - me.y;
          const a = anim(p, [{ transform: 'translate(-50%,-50%) scale(.4)' }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.3)` }], ms, { easing: 'linear' });
          a ? a.onfinish = () => p.remove() : p.remove();
        } break;
      case 'coral': if (tc) { ring(tc.x, tc.y, '#ff8fb8', tc.w * 1.2, 520); burst(tc.x, tc.y + tc.w * 0.3, '#ffb3d1', tc.w, 500); shoot('coral', h.id, ev.target); } break;
      case 'warmglow': if (tc) { burst(tc.x, tc.y, '#ffc56b', tc.w * 1.2, 520); ring(tc.x, tc.y, '#ffe2a8', tc.w, 520); } break;
      case 'beaconward': if (tc) { ring(tc.x, tc.y, '#ffd27a', tc.w * 1.2, 560); burst(tc.x, tc.y, '#fff0c8', tc.w, 480); } break;
      case 'braceup': if (me) { ring(me.x, me.y, '#5fc7c0', me.w * 1.2, 500); burst(me.x, me.y, '#ff9a5c', me.w, 400); } break;
      case 'hatchslam': case 'curtaincall': { const t = ev.target ? centerOf(ev.target) : bc; lunge(h.id, 20, 420);
        later(() => { if (t) { burst(t.x, t.y, ev.key === 'hatchslam' ? '#ff8a3d' : '#d23b5a', t.w * 0.5, 420); slash(t.x, t.y, t.w * 0.5, ev.key === 'hatchslam' ? '#ffd0a0' : '#ffc4d0'); } }); } break;
      case 'tangledthread': { const t = ev.target ? centerOf(ev.target) : bc; if (t) { ring(t.x, t.y, '#d23b5a', t.w * 0.9, 600); ring(t.x, t.y, '#ff9ab0', t.w * 0.6, 500); } } break;
      case 'rhythm': if (me) for (let i = 0; i < 3; i++) setTimeout(() => { if (refs) ring(me.x, me.y, '#ffc845', me.w * (1.2 + i * 0.7), 600); }, dur(i * 150)); living.forEach(x => anim(bodyOf(x.id), [{ transform: 'translateY(0)' }, { transform: 'translateY(-6%)' }, { transform: 'translateY(0)' }], 300)); break;
    }
    if (me) ring(me.x, me.y, col, me.w * 0.9, 380);
  }

  // Ult moment: the arena dims for a beat and the skill's name drops in at the top.
  function ultBanner(h) {
    if (!refs || REDUCE) return;
    const A = refs.arena;
    A.querySelectorAll('.ultdim,.ultban').forEach(x => x.remove()); // several ults at once: newest name wins
    const dim = document.createElement('div'), ban = document.createElement('div');
    dim.className = 'ultdim'; ban.className = 'ultban'; ban.textContent = h.ult.name || '';
    A.appendChild(dim); A.appendChild(ban);
    const u = unitEl(h.id); if (u) u.classList.add('ulting');
    const a = anim(dim, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 900);
    anim(ban, [{ opacity: 0, transform: 'translate(-50%,-30px) scale(1.4)' }, { opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0, transform: 'translate(-50%,0) scale(1)' }], 1300);
    setTimeout(() => { dim.remove(); ban.remove(); if (u) u.classList.remove('ulting'); }, dur(1300));
    if (!a) { dim.remove(); }
  }
  function ultFx(h) {
    ultBanner(h);
    swingArm(h.id, true);
    const me = centerOf(h.id), bc = centerOf('boss', 0.5);
    (ULTMOVE[h.ult.key] || ULTMOVE.cast)(h.id);
    if (me) ring(me.x, me.y, '#ffc845', me.w * 1.3, 520);
    const living = B.heroes.filter(x => x.alive);
    switch (h.ult.key) {
      case 'taunt': if (me) { ring(me.x, me.y, '#ff5a3c', me.w * 2.2, 700); ring(me.x, me.y, '#ff5a3c', me.w * 1.4, 500); } break;
      case 'barrier': living.forEach(x => { const c = centerOf(x.id); if (c) burst(c.x, c.y, '#8fd3ff', c.w * 1.4, 500); }); break;
      case 'smash': if (bc) {
        const p = spawn(SHOTS.anvil, 'p', bc.x, bc.y - 40); p.style.width = bc.w * 0.45 + 'px'; p.style.height = bc.w * 0.45 + 'px';
        const a = anim(p, [{ transform: `translate(-30%, -${bc.y + 60}px)` }, { transform: 'translate(-30%, 0)' }], 340, { easing: 'ease-in' });
        const hit = () => { p.remove(); burst(bc.x, bc.y + 30, '#ffc845', bc.w * 0.9, 480); shake(10); };
        a ? a.onfinish = hit : hit();
      } break;
      case 'flurry': if (bc) for (let i = 0; i < 3; i++) slash(bc.x + (i - 1) * 18, bc.y + (i - 1) * 14, bc.w * 0.8, '#ffffff', i * 110); break;
      case 'volley': for (let i = 0; i < 5; i++) shoot('arrow', h.id, 'boss', i * 70); break;
      case 'hex': shoot('orb', h.id, 'boss', 0, t => { burst(t.x, t.y, '#9b5de5', t.w * 1.1, 600); ring(t.x, t.y, '#c9a8ff', t.w * 0.9, 600); }); break;
      case 'mend': living.forEach(x => { const c = centerOf(x.id); if (c) { burst(c.x, c.y, '#5fd38a', c.w * 1.3, 600); for (let i = 0; i < 3; i++) { const s = spawn('✦', 'fl heal', c.x + (i - 1) * 16, c.y); s.style.fontSize = '18px'; setTimeout(() => s.remove(), 950); } } }); break;
      case 'tide': {
        const A = refs.arena, wv = spawn('', 'wave', 0, 0); wv.style.height = A.clientHeight + 'px';
        const a = anim(wv, [{ transform: 'translateX(-60%)', opacity: 0.9 }, { transform: `translateX(${A.clientWidth}px)`, opacity: 0.6 }], 900, { easing: 'ease-in' });
        a ? a.onfinish = () => wv.remove() : wv.remove();
        if (bc) setTimeout(() => { if (refs) { burst(bc.x, bc.y, '#ff4fc8', bc.w * 1.2, 600); shake(8); } }, dur(600));
      } break;
      case 'rally': if (me) { for (let i = 0; i < 3; i++) setTimeout(() => ring(me.x, me.y, '#ffc845', me.w * (1.6 + i * 0.6), 700), dur(i * 140)); } break;
    }
  }

  function drain() {
    for (const ev of B.events) {
      switch (ev.type) {
        case 'attack':
          if (isFoe(ev.source)) {
            const hit = swingArm(ev.source);
            bossClaw(ev.source, ev.target);
            const t = centerOf(ev.target); if (t) setTimeout(() => { if (refs) slash(t.x, t.y, t.w * 0.9, '#ff4f9a'); }, hit || dur(140));
          } else if (MELEE[ev.source]) {
            const hit = swingArm(ev.source);
            lunge(ev.source, 32, 420);
            const bc = centerOf('boss'); if (bc) setTimeout(() => { if (refs) slash(bc.x - bc.w * 0.15, bc.y + 10, bc.w * 0.35, '#fff3c4'); }, hit || dur(150));
          } else {
            const hit = swingArm(ev.source);
            if (!motionFor(ev.source)) move(ev.source, [{ transform: 'none' }, { transform: 'translateX(5%)', offset: 0.4 }, { transform: 'translateX(-4%)', offset: 0.6 }, { transform: 'none' }], 420);
            shoot(SHOT[ev.source] || 'orb', ev.source, 'boss', hit * Math.max(1, speed));
          }
          break;
        case 'dmg':
          if (!isFoe(ev.target)) flash(ev.target);
          if (isFoe(ev.target) && ev.kind === 'hit' && !ev.crit) break;
          if (ev.absorbed) floater(ev.target, `(${fmt(ev.absorbed)})`, 'abs');
          if (ev.amount) floater(ev.target, '-' + fmt(ev.amount) + (ev.crit ? '!' : ''), ev.crit ? 'crit' : ev.kind);
          break;
        case 'heal': floater(ev.target, '+' + fmt(ev.amount), 'heal'); break;
        case 'skill': skillFx(ev); break;
        case 'block': { floater(ev.target, 'Blocked!', 'abs'); const c = centerOf(ev.target); if (c) ring(c.x, c.y, '#ff8fb8', c.w * 0.9, 380); break; }
        case 'dodge': { floater(ev.target, 'Dodge!', 'abs'); const el = bodyOf(ev.target); anim(el, [{ transform: 'translateX(0)' }, { transform: 'translateX(-14%) translateY(-4%)' }, { transform: 'translateX(0)' }], 300); break; }
        case 'ult': { const h = B.heroes.find(x => x.id === ev.source); floater(h.id, h.ult.name, 'ultn'); ultFx(h); break; }
        case 'death': { const c = centerOf(ev.target); if (c) burst(c.x, c.y, '#ffffff', c.w, 500); break; }
        case 'pal': {
          if (ev.bond) { palReact(ev); break; }
          originalPalReact(ev);
          const c = centerOf(ev.target); if (c) ring(c.x, c.y, '#8fd3ff', c.w * 1.5, 600); floater(ev.target, nm(B.pal), 'abs'); break; }
        case 'wave': buildFoes(true); break;
        case 'foe-down': {
          const r = refs.foes[ev.target]; if (!r) break;
          const c = centerOf(ev.target); if (c) burst(c.x, c.y, '#c9a8ff', c.w, 500);
          r.u.classList.add('dead'); break;
        }
        case 'fx': {
          const fs = isFoe(ev.source) ? ev.source : 'boss'; // the foe that did it, or the one being hit
          const bc = centerOf(fs);
          if (ev.fx === 'ward-up') {
            if (bc) ring(bc.x, bc.y, '#8fd3ff', bc.w * 1.1, 700);
            originalPalReact(ev);
          }
          else if (ev.fx === 'pulse') {
            const me = centerOf(ev.source); const h = B.heroes.find(x => x.id === ev.source);
            if (me && bc && h) { const f = ev.n / Math.max(1, h.green.pulses - 1), x = me.x + (bc.x - bc.w * 0.2 - me.x) * f, y = me.y + (bc.y - me.y) * f; burst(x, y, '#ff4fc8', bc.w * 0.35, 380); ring(x, y, '#ffc4f0', bc.w * 0.3, 380); }
          } else if (ev.fx === 'undertow' && bc) { ring(bc.x, bc.y + bc.w * 0.3, '#ff4fc8', bc.w * 1.2, 700); ring(bc.x, bc.y + bc.w * 0.3, '#ffc4f0', bc.w * 0.8, 600); floater(fs, 'Undertow!', 'skn blue'); }
          else if (ev.fx === 'coral-burst') {
            const t = centerOf(ev.target);
            if (t) { burst(t.x, t.y, '#ff8fb8', t.w * 1.3, 500); for (let i = 0; i < 5; i++) setTimeout(() => { if (refs) shoot('coral', ev.target, 'boss'); }, dur(i * 60)); }
          } else if (ev.fx === 'bolt') { if (bc) burst(bc.x, bc.y - bc.w * 0.15, '#ff4f9a', bc.w * 0.4, 300); shoot('bolt', fs, ev.target, 0, t => burst(t.x, t.y, '#ff4f9a', t.w, 420)); }
          else if (ev.fx === 'ward-break' && bc) {
            for (let i = 0; i < 8; i++) {
              const sd = spawn(SHOTS.shard, 'p', bc.x, bc.y); const ang = i * 45, dx = Math.cos(ang * Math.PI / 180) * bc.w * 0.7, dy = Math.sin(ang * Math.PI / 180) * bc.w * 0.7;
              const a = anim(sd, [{ transform: `translate(0,0) rotate(${ang}deg)`, opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${ang + 180}deg)`, opacity: 0 }], 650);
              a ? a.onfinish = () => sd.remove() : sd.remove();
            }
            burst(bc.x, bc.y, '#ffc845', bc.w, 600); shake(8);
          } else if (ev.fx === 'ward-burst' && bc) {
            burst(bc.x, bc.y, '#ff4f9a', bc.w * 1.6, 700);
            const w = spawn('', 'burst', bc.x, bc.y); w.style.width = '40px'; w.style.height = refs.arena.clientHeight * 0.9 + 'px'; w.style.borderRadius = '50%';
            w.style.background = 'radial-gradient(ellipse, #ff4f9aaa, transparent 70%)';
            const a = anim(w, [{ transform: 'translate(-50%,-50%) translateX(0)', opacity: 1 }, { transform: `translate(-50%,-50%) translateX(-${bc.x}px)`, opacity: 0.2 }], 600, { easing: 'ease-in' });
            a ? a.onfinish = () => w.remove() : w.remove();
            shake(14);
          } else if (ev.fx === 'slam') {
            const t = centerOf(ev.target);
            bossLeap(fs, ev.target);
            if (t) setTimeout(() => {
              if (!refs) return;
              move(ev.target, [{ transform: 'none' }, { transform: 'translate(-18%,4%) scale(1.06,.9)', offset: 0.3 }, { transform: 'none' }], 500);
              burst(t.x, t.y + t.w * 0.2, '#ff4f9a', t.w * 1.8, 560); ring(t.x, t.y + t.w * 0.3, '#ff4f9a', t.w * 2, 600); shake(16);
            }, dur(430));
          } else if (ev.fx === 'curtain') floater(fs, 'Delayed!', 'skn blue');
          else if (ev.fx === 'aw') { const at = ev.target || ev.source, c = centerOf(at); if (c) ring(c.x, c.y, '#9df0c0', c.w, 500); floater(at, ev.name, 'skn aw'); } // an Awakening passive fired
          else if (ev.fx === 'guard-up') { const t = centerOf(ev.target || fs); if (t) ring(t.x, t.y, '#6be0cc', t.w * 1.2, 650); }
          else if (ev.fx === 'guard-break' && bc) { burst(bc.x, bc.y, '#bff6ee', bc.w, 450);
          } else if (ev.fx === 'enrage' && bc) { ring(bc.x, bc.y, '#ff2d55', bc.w * 1.4, 900); shake(6); }
          // Outworld tells and their outcomes (cosmetic; the HUD text carries the same information)
          else if (ev.fx === 'fracture-up' && bc) { ring(bc.x, bc.y, '#d6adff', bc.w * 1.2, 700); floater('boss', 'Fracture Guard', 'skn blue'); }
          else if (ev.fx === 'fracture-break' && bc) { burst(bc.x, bc.y, '#f1dcff', bc.w * 1.1, 600); shake(8); floater('boss', 'Guard broken!', 'skn'); }
          else if (ev.fx === 'verdict') { if (bc) ring(bc.x, bc.y, '#b77bff', bc.w * 1.6, 600); B.heroes.forEach(h => { const t = h.alive && centerOf(h.id); if (t) burst(t.x, t.y, '#b77bff', t.w * 1.1, 520); }); shake(10); }
          else if (ev.fx === 'anchor-windup') { move('boss', [{ transform: 'none' }, { transform: 'translateY(-8%) rotate(-5deg)', offset: 0.5 }, { transform: 'translateY(-6%) rotate(-4deg)' }], 600, { fill: 'forwards' }); }
          else if (ev.fx === 'anchor-slam') { move('boss', [{ transform: 'translateY(-6%) rotate(-4deg)' }, { transform: 'translateY(3%) rotate(3deg) scale(1.04,.96)', offset: 0.35 }, { transform: 'none' }], 520);
            B.heroes.forEach(h => { const t = h.alive && centerOf(h.id); if (t) burst(t.x, t.y + t.w * 0.25, ev.braced ? '#9fd8ff' : '#ffbf80', t.w * 1.3, 520); }); shake(ev.braced ? 6 : 16); }
          else if (ev.fx === 'brace') { B.heroes.forEach(h => { const t = h.alive && centerOf(h.id); if (t) ring(t.x, t.y, '#9fd8ff', t.w * 1.1, 500); }); }
          else if (ev.fx === 'dive-mark') { (ev.targets || []).forEach(id => { const t = centerOf(id); if (t) ring(t.x, t.y, '#9eece9', t.w * 1.4, 700); }); if (bc) ring(bc.x, bc.y, '#9eece9', bc.w, 600); }
          else if (ev.fx === 'dive-cancel' && bc) { burst(bc.x, bc.y, '#e9fffe', bc.w, 520); move('boss', [{ transform: 'none' }, { transform: 'translateY(30%) rotate(10deg)', offset: 0.4 }, { transform: 'translateY(22%) rotate(6deg)' }], 500); floater('boss', 'Grounded!', 'skn'); }
          else if (ev.fx === 'dive') { const t0 = (ev.targets || [])[0]; if (t0) bossLeap('boss', t0); (ev.targets || []).forEach(id => { const t = centerOf(id); if (t) setTimeout(() => { if (refs) burst(t.x, t.y, '#9eece9', t.w * 1.3, 500); }, dur(430)); }); }
          // roster expansion
          else if (ev.fx === 'light-mark') { const t = centerOf(ev.target); if (t) { ring(t.x, t.y, '#ffd36b', t.w * 1.6, 700); burst(t.x, t.y - t.w * 0.2, '#fff1b8', t.w * 0.9, 520); } floater(ev.target, 'Keep the Light', 'skn'); }
          else if (ev.fx === 'light-heal') { const t = centerOf(ev.target); if (t) { burst(t.x, t.y, '#ffe08a', t.w * 0.7, 380); ring(t.x, t.y, '#ffd36b', t.w * 0.8, 380); } }
          else if (ev.fx === 'light-out') floater(ev.target, 'Light lost', 'abs');
          else if (ev.fx === 'spare-wick') { const t = centerOf(ev.target); if (t) ring(t.x, t.y, '#ffe9b0', t.w * 0.7, 420); floater(ev.target, 'Spare Wick', 'skn'); }
          else if (ev.fx === 'hatch-ready') { const t = centerOf(ev.source); if (t) { ring(t.x, t.y, '#3fc6b8', t.w * 1.5, 650); ring(t.x, t.y, '#bff6ee', t.w * 1.0, 500); } }
          else if (ev.fx === 'hatch') {
            const a = centerOf(ev.target), d = centerOf(ev.source);
            if (a && d) { ring(a.x, a.y, '#3fc6b8', a.w * 0.9, 380); thread(a, d, '#3fc6b8', 360); burst(d.x, d.y, '#bff6ee', d.w * 0.9, 420); }
            floater(ev.source, 'Hatch Guard!', 'skn'); swingArm(ev.source, false);
          } else if (ev.fx === 'strings') { const a = centerOf(ev.source), t = centerOf(ev.target); if (a && t) thread(a, t, '#e0233d', 650); if (t) ring(t.x, t.y, '#e0233d', t.w * 1.1, 650); }
          else if (ev.fx === 'strings-pull') { const a = centerOf(ev.source), t = centerOf(ev.target); if (a && t) { thread(a, t, '#e0233d', 520); burst(t.x, t.y, '#ff6b7f', t.w * 0.8, 420); } floater(ev.source, 'Pulled!', 'skn'); }
          break;
          break;
        }
      }
    }
    B.events.length = 0;
  }

  function bar(el, frac) { el.style.width = Math.max(0, Math.min(100, 100 * frac)) + '%'; }

  function render() {
    // b: the foe the heroes are hitting (HUD); M: the foe whose mechanics are coming (the named boss while it stands)
    const b = B.boss, M = B.enemies.find(e => e.alive && e.isBoss) || b, C = M.cfg, T = B.waveT;
    const vuln = ((b.cfg && b.cfg.ward) || {}).staggerVuln || 0;
    $('clock').textContent = B.time.toFixed(1) + 's';
    if (B.multi) {
      $('bWave').textContent = `Wave ${B.wave}/${B.waves}`;
      if ($('bName').textContent !== b.name) $('bName').textContent = b.name;
    }
    bar($('bHp'), b.hp / b.maxHp);
    $('bHpT').textContent = `${fmt(b.hp)} / ${fmt(b.maxHp)}`;
    $('bWard').hidden = !b.ward;
    if (b.ward) { bar($('bWardI'), b.ward.hp / b.ward.max); $('bWardT').textContent = `Rift Ward ${fmt(b.ward.hp)} · ${Math.max(0, b.ward.left).toFixed(1)}s left`; }
    refs.arena.classList.toggle('tide', B.enemies.some(e => e.alive && e.tideT > 0));
    for (const e of B.enemies) {
      const r = refs.foes[e.eid]; if (!r) continue;
      const bu = r.u.classList;
      bu.toggle('under', e.underT > 0); bu.toggle('warded', !!e.ward); bu.toggle('staggered', e.staggerT > 0); bu.toggle('hexed', e.hexT > 0);
      bu.toggle('strung', e.strT > 0);
      bu.toggle('enraged', e.enraged); bu.toggle('focus', B.multi && e === b && e.alive); bu.toggle('dead', !e.alive); bu.toggle('guarded', !!e.guard);
      if (e.ward && r.cracks) r.cracks.style.opacity = (1 - e.ward.hp / e.ward.max).toFixed(2);
      if (r.hp) bar(r.hp, e.hp / e.maxHp);
    }
    const chips = [];
    if (b.staggerT > 0) chips.push(`<span class="st good">Staggered +${Math.round(100 * vuln)}% dmg ${b.staggerT.toFixed(1)}s</span>`);
    if (b.hexT > 0) chips.push(`<span class="st good">Hexed +${Math.round(100 * D.tuning.hexVuln)}% ${b.hexT.toFixed(1)}s</span>`);
    if (b.underT > 0) chips.push(`<span class="st good">Undertow ${b.underT.toFixed(1)}s</span>`);
    if (b.slowT > 0) chips.push(`<span class="st good">Slowed</span>`);
    if (b.tideT > 0) chips.push(`<span class="st good">Abyssal Tide ${b.tideT.toFixed(1)}s</span>`);
    if (b.guard) chips.push(`<span class="st bad">Guard ${fmt(b.guard.hp)} · ${Math.max(0, b.guard.left).toFixed(1)}s</span>`);
    if (b.enraged) chips.push('<span class="st bad">Enraged</span>');
    $('bChips').innerHTML = chips.join('');
    if (B.ow) return renderOw(b);
    const nextWard = C.ward && C.ward.times ? C.ward.times[M.nextWard] : null, nextMark = C.mark && C.mark.times ? C.mark.times[M.nextMark] : null;
    const nexts = [], who = B.multi && M !== b ? `${M.name}: ` : '';
    if (B.transition > 0) nexts.push(`Wave ${B.wave + 1} of ${B.waves} in ${B.transition.toFixed(1)}s`);
    else {
      if (nextWard != null) nexts.push(`${who}Rift Ward in ${(nextWard - T).toFixed(1)}s`);
      if (nextMark != null) nexts.push(`${who}Slam mark in ${(nextMark - T).toFixed(1)}s`);
      if (C.enrage && !M.enraged) nexts.push(`${B.multi ? 'Wave enrage' : 'Enrage'} in ${(C.enrage.at - T).toFixed(1)}s`);
    }
    $('bNext').textContent = nexts.length ? 'Coming up: ' + nexts.join(' · ') : '';

    const co = $('callout');
    const mf = B.enemies.find(e => e.alive && e.mark), mk = mf && mf.mark;
    const marked = mk && B.heroes.find(h => h.id === mk.target);
    const wardFoe = B.enemies.find(e => e.alive && e.ward), wd = wardFoe && wardFoe.ward;
    if (B.transition > 0) co.className = 'callout';
    else if (wd) { co.className = 'callout warn'; co.textContent = `Rift Ward: break ${fmt(wd.hp)} in ${Math.max(0, wd.left).toFixed(1)}s or it explodes. Burst now!`; }
    else if (marked) { co.className = 'callout warn'; co.textContent = `${marked.name} is MARKED: Crushing Slam in ${Math.max(0, mk.left).toFixed(1)}s. Taunt, shield or heal!`; }
    else if (b.guard && b.guard.hp > b.maxHp * 0.1) { co.className = 'callout warn'; co.textContent = `${b.name} is guarded: ${fmt(b.guard.hp)} to break, fades in ${Math.max(0, b.guard.left).toFixed(1)}s.`; }
    else if (b.staggerT > 0) { co.className = 'callout good'; co.textContent = `Ward broken! +${Math.round(100 * vuln)}% damage for ${b.staggerT.toFixed(1)}s.`; }
    else if (b.enraged) { co.className = 'callout warn'; co.textContent = 'Enraged: it hits harder every second. Finish it!'; }
    else if (paused) { co.className = 'callout plain'; co.textContent = 'Paused. You can still fire ults.'; }
    else if (B.multi && T < 2.5) { co.className = 'callout plain'; co.textContent = B.wave === 1 ? 'Wave 1 of 3. HP and ult energy carry into the next wave: nothing heals between waves.' : B.wave === B.waves ? `Final wave: ${(B.enemies.find(e => e.isBoss) || b).name}${B.enemies.some(e => e.isBoss) ? ' is here' : ''}.` : `Wave ${B.wave} of ${B.waves}.`; }
    else if (!B.multi && B.time < 2) { co.className = 'callout plain'; co.textContent = 'Fight! Save damage ults for the Rift Ward.'; }
    else co.className = 'callout';
    // Between waves: a short pause the player can skip (Enter or the button). It is not the Auto toggle.
    const wb = $('waveBanner');
    if (B.multi && B.transition > 0 && !B.over) {
      if (wb.hidden) {
        const nx = B.wave + 1, boss = (B.waveCfgs[nx - 1].find(e => e.boss) || {}).name;
        $('wbHead').textContent = `Wave ${B.wave} cleared`;
        $('wbSub').textContent = nx === B.waves ? `Final wave${boss ? `: ${boss}` : ''} · ${B.waves} of ${B.waves}` : `Wave ${nx} of ${B.waves} incoming`;
        wb.hidden = false;
      }
      $('wbBar').style.width = (100 * (1 - B.transition / (B.transitionSecs || 2))) + '%';
    } else if (!wb.hidden) wb.hidden = true;

    renderUnits(marked, mk);
  }
  // Hero cards and units (all modes). marked/mk: the hero under a slam mark and the mark, if any.
  function renderUnits(marked, mk, dive) {
    B.heroes.forEach((h, i) => {
      const r = refs.heroes[i], c = r.c, u = r.u;
      const hpF = h.hp / h.maxHp, shF = Math.min(1 - hpF, h.shield / h.maxHp);
      bar(r.hp, hpF); bar(r.uhp, hpF);
      r.sh.style.left = r.ush.style.left = Math.min(100, 100 * hpF) + '%';
      bar(r.sh, shF); bar(r.ush, shF);
      r.hpT.textContent = h.alive ? `${fmt(h.hp)} / ${fmt(h.maxHp)}` : 'Down';
      bar(r.en, h.energy / 100); bar(r.uen, h.energy / 100);
      r.cdg.style.height = (h.alive && h.green ? 100 * (1 - Math.max(0, h.cd.green) / h.green.cd) : 0) + '%';
      r.cdb.style.height = (h.alive && h.blue ? 100 * (1 - Math.max(0, h.cd.blue) / h.blue.cd) : 0) + '%';
      const ready = h.alive && h.energy >= 100, isMarked = !!(marked && marked === h) || !!(dive && dive.targets.includes(h.id) && h.alive);
      c.classList.toggle('ready', ready); u.classList.toggle('ready', ready);
      c.classList.toggle('down', !h.alive); u.classList.toggle('dead', !h.alive);
      c.classList.toggle('marked', isMarked); u.classList.toggle('marked', isMarked);
      if (isMarked) r.mt.textContent = dive ? `DIVE ${Math.max(0, dive.left).toFixed(1)}s` : `MARKED ${Math.max(0, mk.left).toFixed(1)}s`;
      u.classList.toggle('show-bubble', h.shield > 0); u.classList.toggle('show-taunt', h.tauntT > 0);
      u.classList.toggle('show-burn', h.burnT > 0); u.classList.toggle('show-buff', h.buffT > 0); u.classList.toggle('show-coral', h.coral > 0);
      u.classList.toggle('show-light', h.lightT > 0); u.classList.toggle('show-hatch', h.hatchT > 0);
      r.rdy.textContent = !h.alive ? 'Down' : ready ? 'READY' : `${Math.floor(h.energy)}/100`;
      const st = [];
      if (isMarked) st.push(`<span class="st bad">◎ ${dive ? 'Dive target' : 'Marked'}</span>`);
      if (B.ow && B.ow.braceT > 0 && B.ow.tell && B.ow.tell.braced && h.alive) st.push('<span class="st info">Braced</span>');
      if (h.tauntT > 0) st.push('<span class="st info">Taunting</span>');
      if (h.shield > 0) st.push(`<span class="st info">Shield ${fmt(h.shield)}</span>`);
      if (h.burnT > 0) st.push('<span class="st bad">Burn</span>');
      if (h.coral > 0) st.push(`<span class="st info">Coral ×${h.coral}</span>`);
      r.chips.innerHTML = st.join('');
    });
  }

  function frame(ts) {
    const dt = Math.min(0.1, (ts - lastTs) / 1000); lastTs = ts;
    if (running && !paused && ts >= introUntil) {
      acc += dt * speed;
      while (acc >= STEP && !B.over) {
        if (auto) E.autoUlts(B, LAB.autoMode === 'smart' ? 'smart' : 'basic');
        E.step(B, STEP);
        acc -= STEP;
      }
      drain(); render();
      if (B.over) { running = false; celebrate(B.winner === 'heroes'); setTimeout(endBattle, 1100); }
    }
    requestAnimationFrame(frame);
  }

  $('speedSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    speed = +b.dataset.s;
    $('speedSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  });
  // blend toggle
  function labUI() {
    document.querySelectorAll('#labSeg [data-lab]').forEach(b => { const [k, v] = b.dataset.lab.split(':'); const on = String(LAB[k]) === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }
  $('labSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-lab]'); if (!b) return;
    const [k, v] = b.dataset.lab.split(':'); LAB[k] = k === 'blend' ? v === 'true' : v;
    if (k === 'autoMode') toast(v === 'smart' ? 'Smart Auto: holds damage ults for the ward, saves shields for the slam.' : 'Instant Auto: fires every ult the moment it is ready.');
    try { localStorage.setItem(LAB_KEY, JSON.stringify(LAB)); } catch (err) {}
    labUI();
  });
  labUI();
  $('autoBtn').addEventListener('click', () => {
    auto = !auto;
    $('autoBtn').classList.toggle('on', auto); $('autoBtn').setAttribute('aria-pressed', auto);
    $('autoBtn').title = `Auto ults ${auto ? 'on' : 'off'}`;
  });
  function togglePause() {
    if (!running) return;
    paused = !paused;
    $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
    $('pauseBox').hidden = !paused;
    $('battle').classList.toggle('paused', paused);
    render();
  }
  $('pauseBtn').addEventListener('click', togglePause);
  $('contBtn').addEventListener('click', togglePause);
  $('retreatBtn').addEventListener('click', () => $('quitBtn').click());
  $('quitBtn').addEventListener('click', () => {
    running = false;
    if (pgCtx) { // leaving the prologue: the attempt closes, nothing is paid; try again any time
      const r = ON.abandon(save, pgCtx.attempt.id); if (r.ok) { save = r.save; P.store(store, save); }
      pgCtx = null; toast('Left the prologue. Nothing lost: try again any time.'); return openOnboard();
    }
    if (owCtx) { // giving up an Outworld fight: the attempt closes, rank and Veilstones stay as they were
      if (!owCtx.dev) { const r = OW.abandon(save, owCtx.attempt.id); if (r.ok) { save = r.save; P.store(store, save); } }
      owCtx = null; toast('Gave up. Rank and Veilstones unchanged.'); return openOutworld();
    }
    if (storyCtx && storyCtx.token) { // giving up a Story mission: Energy stays spent, no stars, no rewards
      const r = SC.abandon(save, storyCtx.token); save = r.save; storyCtx.token = null; P.store(store, save);
      toast('Mission abandoned. The Energy stays spent.');
    }
    show('squad'); renderSquad();
  });

  function skipWave() { if (!B || !running || !(B.transition > 0)) return; E.skipTransition(B); drain(); render(); }
  $('waveSkip').addEventListener('click', skipWave);
  document.addEventListener('keydown', e => {
    if ($('battle').hidden) return;
    if (e.key === 'Enter' && B && B.transition > 0 && !e.target.closest('button')) { e.preventDefault(); skipWave(); }
    else if (e.key >= '1' && e.key <= '5') { e.preventDefault(); const h = B && B.ow ? B.heroes.find(x => x.pick === +e.key - 1) : null; fire(h ? h.slot : +e.key - 1); }
    else if ((e.key === 'b' || e.key === 'B') && B && B.ow) { e.preventDefault(); doBrace(); }
    else if (e.key === ' ') { e.preventDefault(); togglePause(); }
  });

  // ---- Result ----------------------------------------------------------------------------
  function endBattle() {
    if (!B.over || !$('result').hidden || $('battle').hidden) return;
    running = false;
    const rep = E.analyze(B);
    $('rSame').hidden = false; $('rChange').textContent = 'Change lineup'; // the prologue and Outworld relabel these
    if (pgCtx) return pgEnd(rep);
    if (owCtx) return owEnd(rep);
    if (storyCtx) return storyEnd(rep);
    $('rStory').hidden = true; $('rNext').hidden = true; $('rMap').hidden = true;
    $('rSame').textContent = 'Retry same seed'; $('rNew').textContent = 'Retry new seed';
    const key = recKey();
    const res = P.applyResult(save, { heroIds: B.heroes.map(h => h.id), win: rep.win, key, time: B.time, tier: B.boss.tier, palId: B.pal.id, rng: Math.random }, D);
    save = res.save; P.store(store, save);

    $('rTitle').textContent = rep.win ? 'Victory' : 'Defeat';
    $('rTitle').parentElement.classList.toggle('loss', !rep.win);
    $('rHead').textContent = rep.headline;
    $('rUnlock').hidden = res.unlocked == null;
    if (res.unlocked != null) { $('rUnlock').textContent = `Krylex ${D.boss.tiers[res.unlocked].name} unlocked! ${D.boss.tiers[res.unlocked].twist}`; sel.tier = res.unlocked; }
    $('rTipLabel').textContent = rep.win ? 'What went right' : 'What would have changed it';
    $('rTip').textContent = rep.tip;

    resultDetails(rep, res);
    $('rSeed').textContent = `Seed ${B.seed}. "Retry same seed" replays the same dice rolls. If anyone leveled up, their stats changed, so it won't be an exact replay.`;
    show('result');
    $('rSame').focus();
  }
  // Timeline, meter and XP: the same for Rift and Story fights
  function resultDetails(rep, res) {
    const keep = ['wave', 'ward-broken', 'ward-burst', 'mark-moved', 'slam', 'pal', 'enrage', 'death', 'end'];
    let deaths = 0;
    const tl = B.timeline.filter(e => keep.includes(e.type) && (e.type !== 'death' || deaths++ < 2)).slice(0, B.multi ? 10 : 7);
    $('rTl').innerHTML = tl.map(e => `<li class="${e.good ? 'good' : e.bad || e.type === 'death' ? 'bad' : ''}">
      <span class="tt">${e.t.toFixed(1)}s</span><span class="mk" aria-hidden="true">${e.good ? '+' : e.bad || e.type === 'death' ? '!' : '·'}</span><span>${esc(e.text)}</span></li>`).join('');

    const max = Math.max(1, ...rep.meter.map(m => m.dmg + m.heal + m.shield));
    $('rMeter').innerHTML = rep.meter.map(m => `<div class="mrow"><span class="mn">${esc(m.name)}</span>
      <span class="mbar"><i style="width:${100 * m.dmg / max}%"></i><i style="width:${100 * m.heal / max}%"></i><i style="width:${100 * m.shield / max}%"></i></span>
      <span class="mv">${fmt(m.dmg)} dmg${m.dmg ? ` (${Math.round(100 * m.pdmg / m.dmg)}% physical)` : ''}${m.heal ? ` · ${fmt(m.heal)} heal` : ''}${m.shield ? ` · ${fmt(m.shield)} shield` : ''} · ${m.ults} ult${m.ults === 1 ? '' : 's'}</span></div>`).join('');

    $('rXp').innerHTML = res.gains.map(g => `<div class="xrow"><span>${esc(nm(heroDef(g.id)))}</span>
      <span>+${g.xp} XP ${g.to > g.from ? `<span class="up">Lv ${g.from} → ${g.to}!</span>` : `<span class="meta">Lv ${g.to} · ${g.xpNow}/${g.xpNeed}</span>`}</span></div>`).join('');
    // standalone Rift fights pay XP only: gear comes from Story missions
  }

  $('rSame').addEventListener('click', () => (pgCtx ? startPrologue(B.seed) : owCtx ? owStart(owCtx.dev, B.seed) : startBattle(B.seed)));
  $('rNew').addEventListener('click', () => (pgCtx ? (pgCtx.paid ? (pgCtx = null, openOnboard()) : startPrologue()) : owCtx ? owStart(owCtx.dev) : startBattle()));
  $('rChange').addEventListener('click', () => { if (pgCtx) { pgCtx = null; return openOnboard(); } if (owCtx) { owCtx = null; return openOutworld(); } show('squad'); renderSquad(); });

  // ---- Town hub --------------------------------------------------------------------------
  const QUIPS = ['The rift is open again. Someone left it on.', 'Krylex has four eyes and all of them are on you.',
    'Everything here is earned. Including your bruises.', 'Gear is coming. Until then, hit harder.',
    'Front row takes the hits. Back row takes the credit.', 'Break the ward or wear the ward.'];
  const squadLead = () => (sel.lineup.find(p => p.row === 'front') || sel.lineup[0] || { id: 'taunt' }).id;
  const topLevel = () => Math.max(1, ...D.heroes.map(d => P.heroProgress(save, d.id).level));
  function renderHub() {
    const lead = squadLead();
    $('townHero').innerHTML = S.svg(lead);
    renderPlate();
    $('hubLv').textContent = 'Lv ' + topLevel();
    $('townQuip').textContent = QUIPS[Math.floor(Math.random() * QUIPS.length)];
    $('hubGold').textContent = fmt(save.gold || 0);
    $('hubVeil').textContent = fmt(OW.veilstones(save));
    energyTick(true);
    questBadge(); sfBadge(); obBanner();
  }
  // ---- Player profile (cosmetic: name, avatar, frame) ----
  const profPic = p => (window.HU_PROFILE_PICS && HU_PROFILE_PICS[p]) || p;
  const frameDef = id => D.profile.frames.find(f => f.id === id) || D.profile.frames[0];
  const avatarHero = pr => (pr.avatar === 'leader' ? squadLead() : pr.avatar);
  function framed(heroId, frameId) {
    const f = frameDef(frameId), d = heroDef(heroId);
    return `<span class="pf-face" style="--hole:${f.hole}"><img src="${S.picSrc(heroId, true)}" alt="" decoding="async"></span><img class="pf-ring" src="${profPic(f.art)}" alt="">`
      + `<span class="sr">${esc(d ? nm(d) : heroId)} avatar, ${esc(f.name)} frame</span>`;
  }
  function renderPlate() {
    const pr = P.profileOf(save, D);
    $('hubAvatar').innerHTML = framed(avatarHero(pr), pr.frame);
    $('hubName').textContent = pr.name;
    $('hubProfile').setAttribute('aria-label', `Open player profile: ${pr.name}`);
  }
  let profMode = null; // which editor is open in the panel: 'name' | 'avatar' | null
  function renderProfile() {
    const pr = P.profileOf(save, D), hid = avatarHero(pr), hd = heroDef(hid);
    $('profBanner').style.backgroundImage = `url("${profPic('assets/profile/town-overlook.webp')}")`; // JS so the bundled build can use the embedded copy
    $('profAvatar').innerHTML = framed(hid, pr.frame);
    $('profName').textContent = pr.name;
    $('profAvNote').textContent = pr.avatar === 'leader' ? `Following squad leader · ${hd ? nm(hd) : hid}` : `${hd ? nm(hd) : hid} avatar`;
    const g = SC.profileProgress(save, D, Date.now()), ch = chArt(g.chapter);
    $('profStats').innerHTML = `<div class="ps"><b>${fmt(topLevel())}</b><span>Highest hero level</span></div><div class="ps"><b>${fmt(g.cleared)}</b><span>Missions cleared</span></div>`
      + `<div class="ps"><b>${fmt(g.stars)}</b><span>Stars earned</span></div><div class="ps wide"><span>Current chapter</span><b>${g.chapter} · ${esc(ch ? ch.name : '')}</b></div>`;
    $('profFrames').innerHTML = D.profile.frames.map(f => `<button type="button" class="pfo${f.id === pr.frame ? ' on' : ''}" data-frame="${f.id}" aria-pressed="${f.id === pr.frame}">`
      + `<img src="${profPic(f.art)}" alt=""><span>${esc(f.name)}${f.id === pr.frame ? ' · Selected' : ''}</span></button>`).join('');
    $('profEditName').setAttribute('aria-expanded', profMode === 'name'); $('profEditAv').setAttribute('aria-expanded', profMode === 'avatar');
    $('profEditName').classList.toggle('on', profMode === 'name'); $('profEditAv').classList.toggle('on', profMode === 'avatar');
    const pn = $('profPanel'); pn.hidden = !profMode;
    if (profMode === 'avatar') {
      const opt = (id, label, face) => `<button type="button" class="pao${pr.avatar === id ? ' on' : ''}" data-avatar="${id}" aria-pressed="${pr.avatar === id}"><img src="${S.picSrc(face, true)}" alt=""><span>${esc(label)}</span></button>`;
      pn.innerHTML = `<p class="prof-ph" id="profAvH">Pick the face on your profile and town badge. Your squad doesn't change.</p><div class="prof-avs" role="group" aria-labelledby="profAvH">`
        + opt('leader', 'Follow squad leader', squadLead()) + D.heroes.map(d => opt(d.id, nm(d), d.id)).join('') + '</div>';
    } else if (profMode !== 'name') pn.innerHTML = '';
  }
  const NAME_ERR = { empty: 'Type at least one character.', 'too-long': `Keep it to ${D.profile.nameMax} characters or fewer.`, 'bad-chars': 'That name has a control character in it.', 'not-text': 'Type a name.' };
  function openNameEditor() {
    profMode = 'name'; renderProfile();
    $('profPanel').innerHTML = `<form class="prof-nf" id="profNameForm" novalidate><label for="profNameIn">Player name</label>
      <input id="profNameIn" type="text" autocomplete="nickname" spellcheck="false" aria-describedby="profNameErr">
      <span class="prof-nb"><button type="submit">Save name</button><button type="button" id="profNameCancel">Cancel</button></span>
      <p class="prof-err" id="profNameErr" role="alert"></p></form>`;
    const inp = $('profNameIn'); inp.value = P.profileOf(save, D).name; inp.focus(); inp.select();
  }
  function setProf(patch) {
    const r = P.setProfile(save, patch, D); if (!r.ok) return r;
    save = r.save; P.store(store, save); renderPlate(); return r;
  }
  function closeEditor(focusId) { profMode = null; renderProfile(); if (focusId) $(focusId).focus(); }
  function openProfile() {
    profMode = null; renderProfile();
    const dl = $('profDlg');
    if (dl.showModal) { if (!dl.open) dl.showModal(); } else dl.setAttribute('open', '');
    document.body.classList.add('dlg-open');
    $('profEditName').focus();
  }
  function closeProfile() { const dl = $('profDlg'); if (dl.open) { if (dl.close) dl.close(); else { dl.removeAttribute('open'); onProfClosed(); } } }
  function onProfClosed() { profMode = null; document.body.classList.remove('dlg-open'); $('hubProfile').focus(); }
  $('hubProfile').addEventListener('click', openProfile);
  $('profClose').addEventListener('click', closeProfile);
  $('profDlg').addEventListener('close', onProfClosed);
  $('profDlg').addEventListener('cancel', e => { if (profMode) { e.preventDefault(); closeEditor(profMode === 'name' ? 'profEditName' : 'profEditAv'); } }); // Escape closes an open editor first
  $('profDlg').addEventListener('click', e => { if (e.target === $('profDlg')) closeProfile(); }); // backdrop
  $('profEditName').addEventListener('click', () => (profMode === 'name' ? closeEditor('profEditName') : openNameEditor()));
  $('profEditAv').addEventListener('click', () => { profMode = profMode === 'avatar' ? null : 'avatar'; renderProfile(); const on = $('profPanel').querySelector('.pao.on'); (on || $('profEditAv')).focus(); });
  $('profEditFrame').addEventListener('click', () => { if (profMode) closeEditor(); const on = $('profFrames').querySelector('.pfo.on'); on.scrollIntoView({ block: 'nearest', behavior: REDUCE ? 'auto' : 'smooth' }); on.focus(); });
  $('profPanel').addEventListener('click', e => {
    const a = e.target.closest('[data-avatar]');
    if (a) { setProf({ avatar: a.dataset.avatar }); renderProfile(); $('profPanel').querySelector(`[data-avatar="${a.dataset.avatar}"]`).focus(); return; }
    if (e.target.closest('#profNameCancel')) closeEditor('profEditName');
  });
  $('profPanel').addEventListener('submit', e => {
    e.preventDefault();
    const r = setProf({ name: $('profNameIn').value });
    if (!r.ok) { $('profNameErr').textContent = NAME_ERR[r.reason] || 'That name can’t be used.'; $('profNameIn').setAttribute('aria-invalid', 'true'); $('profNameIn').focus(); return; }
    closeEditor('profEditName');
  });
  $('profFrames').addEventListener('click', e => {
    const f = e.target.closest('[data-frame]'); if (!f) return;
    setProf({ frame: f.dataset.frame }); renderProfile(); $('profFrames').querySelector(`[data-frame="${f.dataset.frame}"]`).focus();
  });
  // ---------------- Onboarding (proposed): prologue with loaned starters, then "Recruit your team" (onboarding.js) ----
  function obBanner() {
    const need = ON.needed(save, D), rec = ON.recruitPending(save, D), b = $('obBanner');
    b.hidden = !(need || rec);
    b.textContent = need ? '⚔ Start here: the Prologue' : rec ? `★ Recruit your team (${ON.recruits(save, D).filter(h => !h.owned && h.ready).length} ready)` : '';
  }
  function openOnboard() { running = false; storyCtx = null; owCtx = null; pgCtx = null; show('onboard'); renderOnboard(); const f = $('obBody').querySelector('#obStart, [data-recruit]:not([aria-disabled]), #obDone'); if (f) f.focus({ preventScroll: true }); }
  function renderOnboard() {
    const o = ON.stateOf(save), team = ON.team(), seq = SF.soulsOf(save, D).seq;
    const face = id => `<span class="ob-face">${S.svg(id, 'face', true)}</span>`;
    if (!o.granted) {
      if (!ON.needed(save, D)) { $('obBody').innerHTML = '<h2 class="ribbon" id="obTitle">Prologue</h2><p class="ob-p">Your squad already has heroes, so there’s no prologue to play.</p><button class="ob-go" id="obDone">To town</button>'; return; }
      $('obBody').innerHTML = `<h2 class="ribbon" id="obTitle">Prologue: Borrowed Blades</h2>
        <p class="ob-p">You don’t have a team yet. Five heroes lend you their blades for one fight. Win it and each of them leaves you <b>${ON.grantAmount()} of their Soul Shards</b>: exactly enough to recruit them for real.</p>
        <ul class="ob-team">${team.map(id => `<li>${face(id)}<b>${esc(nm(heroDef(id)))}</b><small>${esc(heroDef(id).role)} · loaned</small></li>`).join('')}</ul>
        <p class="ob-note">Loaned heroes fight at level 1 with no gear, only in this fight. They don’t join your roster until you recruit them. Free: losing or leaving costs nothing, and you can retry as often as you like. The reward pays once.</p>
        <button class="ob-go" id="obStart">Start the prologue</button>
        <p class="ob-note">${o.seq ? `Attempts so far: ${o.seq}.` : ''} Three short waves. Auto (A) plays the ults for you if you like.</p>`;
      return;
    }
    const rs = ON.recruits(save, D), left = rs.filter(h => !h.owned);
    $('obBody').innerHTML = `<h2 class="ribbon" id="obTitle">${left.length ? 'Recruit your team' : 'Your team is ready'}</h2>
      <p class="ob-p">${left.length ? `Each unlock spends exactly ${ON.grantAmount()} of that hero’s own Soul Shards and recruits them at 1★: the same Unlock as the Soulforge and the hero pages.` : 'All five are recruited. Take them into your first Story mission.'}</p>
      <ul class="ob-team ob-rec">${rs.map(h => { const d = heroDef(h.id);
        return `<li class="${h.owned ? 'own' : ''}">${face(h.id)}<b>${esc(nm(d))}</b>${shardBar(h.id)}
          ${h.owned ? `<span class="ob-done">Recruited · ${h.star}★</span>` : `<button class="ob-un" data-recruit data-hero="${esc(h.id)}" data-seq="${seq}" ${h.ready ? '' : 'aria-disabled="true"'} aria-label="Unlock ${esc(nm(d))}: spend ${fmt(h.next)} of ${fmt(h.shards)} Soul Shards">Unlock · ${fmt(h.next)} shards</button>`}</li>`; }).join('')}</ul>
      <p class="ob-note">${left.length ? 'You can leave and come back: unspent shards stay banked. The town banner, the Soulforge and each hero’s page all lead back here.' : ''}</p>
      <div class="ob-row">${left.length ? '<button class="ob-go ghost" id="obDone">Later: to town</button>' : '<button class="ob-go" id="obStory">First Story mission</button><button class="ob-go ghost" id="obDone">To town</button>'}</div>`;
  }
  function startPrologue(seed) {
    const disk = diskSave(); if (disk) save = disk; // another tab may already have won it
    const r = ON.startAttempt(save, { data: D, seed });
    if (!r.ok) { openOnboard(); return toast(r.reason === 'granted' ? 'The prologue already paid out: recruit your team.' : 'You already have heroes, so the prologue is closed.'); }
    if (!P.store(store, r.save)) { openOnboard(); return toast('Couldn’t save, so the prologue didn’t start. Free up browser storage and try again.'); }
    save = r.save; storyCtx = null; owCtx = null; pgCtx = { attempt: r.attempt, paid: false };
    B = E.createBattle(ON.battleOpts(r.attempt, D));
    beginBattle();
  }
  // The prologue is over: settle once against the stored save (pays only on a real win, only once per save).
  function pgEnd(rep) {
    const a = pgCtx.attempt, base = diskSave() || save;
    const r = ON.settle(base, a.id, { win: rep.win, endReason: B.endReason }, { data: D, at: Date.now() });
    let note;
    if (r.ok && P.store(store, r.save)) { save = r.save; pgCtx.paid = !!r.paid;
      note = r.paid ? `Each of the five left you ${ON.grantAmount()} Soul Shards. Nobody is recruited yet: recruit them next.` : r.reason === 'granted' ? 'The prologue already paid out once, so this win pays nothing more.' : 'No reward this time. Losses cost nothing: try again.'; }
    else if (r.ok) note = 'Couldn’t save the result, so nothing was paid. Free up browser storage and try again.';
    else { save = base; note = 'This prologue fight was already settled, so it pays nothing more.'; }
    $('rStory').hidden = true; $('rNext').hidden = true; $('rMap').hidden = true;
    $('rSame').hidden = pgCtx.paid; $('rSame').textContent = 'Same seed';
    $('rNew').textContent = pgCtx.paid ? 'Recruit your team' : 'Try again'; $('rChange').textContent = 'Prologue';
    $('rTitle').textContent = rep.win ? 'Victory' : 'Defeat';
    $('rTitle').parentElement.classList.toggle('loss', !rep.win);
    $('rHead').textContent = `Prologue. ${rep.headline}`;
    $('rUnlock').hidden = false; $('rUnlock').textContent = note;
    $('rTipLabel').textContent = rep.win ? 'What went right' : 'What would have changed it';
    $('rTip').textContent = rep.tip;
    resultDetails(rep, { gains: [] });
    $('rXp').innerHTML = '<p class="hp-note">Loaned heroes: no XP, gear, records, quests or Story progress. Only the one-time shard reward.</p>';
    $('rSeed').textContent = `Seed ${B.seed}.`;
    show('result');
    (pgCtx.paid ? $('rNew') : $('rSame')).focus();
  }
  $('onboard').addEventListener('click', e => {
    if (e.target.closest('#obStart')) return startPrologue();
    const u = e.target.closest('[data-recruit]'); if (u) return doStarUp(u);
    if (e.target.closest('#obStory')) return openStory();
    if (e.target.closest('#obDone')) return goHub();
  });
  $('obBanner').addEventListener('click', openOnboard);
  function goHub() { running = false; storyCtx = null; qReturn = null; pgCtx = null; show('hub'); renderHub(); }
  $('goRift').addEventListener('click', () => { show('squad'); renderSquad(); });
  // ---------------- Outworld: three ranked bosses (outworld.js rules, engine.js fight) ----------------
  // Art: inlined by the bundle (HU_OW_PICS, keyed by path), else the files under assets/outworld/
  const owPic = src => (src && window.HU_OW_PICS && HU_OW_PICS[src]) || src;
  const OW_DEV = /[?&]dev=outworld\b/.test(location.search); // dev-only practice: any owned heroes, no attempt, no rank, no rewards
  const OW_MECH = {
    guard_break: (M, b) => `<b>Fracture Guard</b> every ${M.interval}s (first at ${M.first}s): a barrier worth ${Math.round(M.guardBaseHpFraction * 1000) / 10}% of its max HP for ${M.windup}s, and it stops attacking while it holds. Break it with any damage, physical or magic, and Verdict is cancelled and it staggers for ${M.breakStagger}s. If it holds, <b>Verdict</b> hits every hero for ${M.verdictAtkMult}× its attack (magic). Its normal attacks are magic.`,
    anchor_slam: M => `<b>Anchor Slam</b> every ${M.interval}s (first at ${M.first}s), with a ${M.windup}s windup. Press <b>Brace</b> (B) during the windup: the squad is guarded for ${M.braceWindow}s, and if that guard is still up when the anchor lands everyone takes ${Math.round(M.slamIfBracedMult * 100)}% instead of ${M.slamAtkMult}× its attack (physical, can’t be dodged). Press too early and the guard runs out first. Brace then needs ${M.braceCooldown}s to come back. Its normal attacks are physical.`,
    static_dive: M => `<b>Static Dive</b> every ${M.interval}s (first at ${M.first}s): it lights up two heroes, then dives on them ${M.windup}s later for ${M.diveAtkMult}× its attack each (magic). The first <b>damaging ultimate</b> that lands during the windup cancels the whole dive and grounds it for ${M.stagger}s. Heals, basics and skills don’t. Every hero can hit it the whole time. Its normal attacks are magic.`,
  };
  const OW_TELL = { guard_break: 'Fracture Guard', anchor_slam: 'Anchor Slam', static_dive: 'Static Dive' };
  const MAIN_ICON = { str: '✊', agi: '➶', int: '✦' };
  const owSel = { boss: null, lineups: {}, dev: false, busy: false };
  const owLast = () => (save.outworld && save.outworld.last && typeof save.outworld.last === 'object' ? save.outworld.last : {});
  function owLineup(bossId) {
    if (!owSel.lineups[bossId]) { const l = owLast()[bossId]; owSel.lineups[bossId] = Array.isArray(l) ? l.slice(0, E.OW_SIZE) : []; }
    // only owned heroes that match (or, in dev practice, any owned hero) stay picked
    const ok = id => SF.owns(save, id, D) && (owSel.dev || OW.matching(bossId, D).some(h => h.id === id));
    owSel.lineups[bossId] = owSel.lineups[bossId].filter((id, i, a) => typeof id === 'string' && ok(id) && a.indexOf(id) === i);
    return owSel.lineups[bossId];
  }
  function openOutworld() {
    owCtx = null; pgCtx = null; running = false;
    if (!owSel.boss) { const ids = OW.bossIds(); owSel.boss = ids.find(id => OW.status(save, id, D).playable) || 'stormkite'; }
    show('outworld'); renderOutworld();
  }
  const veil = cls => `<img class="${cls || 'vs-i'}" src="${esc(owPic(OW.rules().rewards.icon))}" alt="">`;
  function renderOutworld() {
    const ids = OW.bossIds(), cur = OW.status(save, owSel.boss, D), b = cur.boss, M = b.mechanic, at = OW.bossAt(b.id, cur.rank);
    $('owBg').src = owPic(b.arenaAsset);
    $('owBal').innerHTML = `${veil()}<span><b>${fmt(OW.veilstones(save))}</b> Veilstones</span>`;
    $('owBosses').innerHTML = ids.map(id => { const st = OW.status(save, id, D), x = st.boss, on = id === owSel.boss;
      const state = st.top ? 'Top rank reached' : st.playable ? 'Ready' : st.rosterShort ? `Roster has ${st.matching} of ${st.size}` : `Own ${st.owned} of ${st.size}`;
      return `<button class="ow-card${on ? ' on' : ''}${st.playable ? '' : ' locked'}" data-owboss="${esc(id)}" aria-pressed="${on}" style="--ac:${esc(x.accent)}"
        aria-label="${esc(x.name)}. Rank ${fmt(st.rank)}. Only ${st.requiresName} heroes. ${esc(state)}.">
        <img src="${esc(owPic(x.cardAsset))}" alt="" draggable="false">
        <span class="ow-ct"><b>${esc(x.name)}</b><small>${esc(x.arena)}</small>
        <span class="ow-tags"><em class="ow-rank">Rank ${fmt(st.rank)}</em><em class="ow-req m-${st.requires}">${MAIN_ICON[st.requires]} Only ${st.requiresName} heroes</em></span>
        <span class="ow-state${st.playable ? ' ok' : ''}">${st.playable ? '' : '🔒 '}${esc(state)}</span></span></button>`; }).join('');
    const pool = owSel.dev ? D.heroes.map(h => ({ id: h.id, owned: SF.owns(save, h.id, D) })) : cur.heroes;
    const line = owLineup(b.id), full = line.length === E.OW_SIZE;
    const why = cur.top ? 'Top rank reached.' : owSel.dev ? (full ? '' : `Pick ${E.OW_SIZE - line.length} more.`)
      : cur.rosterShort ? `The live roster has only ${cur.matching} ${cur.requiresName} hero${cur.matching === 1 ? '' : 'es'}; this fight needs ${cur.size}. It opens when ${cur.rosterShort} more join${cur.rosterShort === 1 ? 's' : ''} the roster.`
      : cur.missing ? `You own ${cur.owned} of the ${cur.size} ${cur.requiresName} heroes this fight needs. Unlock ${cur.missing} more with Soul Shards.`
      : full ? '' : `Pick ${E.OW_SIZE - line.length} more ${cur.requiresName} hero${E.OW_SIZE - line.length === 1 ? '' : 'es'}.`;
    const slots = Array.from({ length: E.OW_SIZE }, (_, i) => { const id = line[i];
      return id ? `<button class="ow-slot" data-owrm="${esc(id)}" aria-label="Remove ${esc(nm(heroDef(id)))} (slot ${i + 1})">${card(id, { lv: P.heroProgress(save, id).level, small: true })}<i aria-hidden="true">${i + 1}</i></button>`
        : `<span class="ow-slot empty" aria-hidden="true"><i>${i + 1}</i></span>`; }).join('');
    const roster = pool.map(h => { const d = heroDef(h.id), on = line.includes(h.id);
      if (!h.owned) return `<button class="ow-hero locked" disabled aria-label="${esc(nm(d))}, locked: unlock with Soul Shards">${card(h.id, { small: true })}<span class="ow-hn">${esc(nm(d))}</span><span class="ow-lk">🔒 Locked</span></button>`;
      return `<button class="ow-hero${on ? ' on' : ''}" data-owpick="${esc(h.id)}" aria-pressed="${on}" ${!on && full ? 'aria-disabled="true"' : ''} aria-label="${esc(nm(d))}, level ${P.heroProgress(save, h.id).level}${on ? ', picked' : ''}">${card(h.id, { lv: P.heroProgress(save, h.id).level, small: true, picked: on })}<span class="ow-hn">${esc(nm(d))}</span><span class="ow-mn">${MAIN_ICON[d.main]} ${E.MAIN_NAME[d.main]}</span></button>`; }).join('');
    const can = !owSel.busy && full && (owSel.dev ? !cur.top : cur.playable);
    $('owDetail').style.setProperty('--ac', b.accent);
    $('owDetail').innerHTML = `<div class="ow-dh"><img class="ow-face" src="${esc(owPic(b.bossAsset))}" alt=""><div>
        <h3 class="ar-h" id="owBossH">${esc(b.name)}</h3><p class="ow-sub">${esc(b.arena)} · ${esc(b.tag)}</p>
        <p class="ow-req big m-${cur.requires}">${MAIN_ICON[cur.requires]} Only ${cur.requiresName} heroes</p></div></div>
      <dl class="ow-facts"><div><dt>Fight</dt><dd>Rank ${fmt(cur.rank)}</dd></div><div><dt>Best defeated</dt><dd>${cur.best ? 'Rank ' + fmt(cur.best) : 'None yet'}</dd></div>
        <div><dt>Win reward</dt><dd>${veil()} ${cur.top ? '—' : '+' + fmt(cur.reward)} Veilstones</dd></div><div><dt>Time limit</dt><dd>${OW.rules().progression.timerSeconds}s</dd></div></dl>
      <p class="ow-nums">At rank ${fmt(cur.rank)}: ${fmt(at.hp)} HP · ${fmt(at.patk)} attack (${at.dmg === 'magic' ? 'magic' : 'physical'}) · ${fmt(at.armor)} armor · ${fmt(at.mdef)} magic defense. Each rank adds HP and attack; defense stays the same.</p>
      <p class="ow-mech">${OW_MECH[M.kind](M, b)}</p>
      <div class="ow-team"><div class="ow-th"><h4>${owSel.dev ? 'Dev practice lineup' : 'Your lineup'}</h4><span class="ow-count" id="owCount"><b>${line.length}/${E.OW_SIZE}</b> selected</span></div>
        <div class="ow-slots" role="group" aria-label="Picked heroes">${slots}</div>
        <p class="ow-own">${owSel.dev ? 'Dev practice: any owned hero, no rank, no Veilstones, nothing saved.' : `Owned ${cur.requiresName} heroes: <b>${cur.owned}</b> of ${cur.matching} in the roster (needs ${cur.size}). Five different heroes, no rows, no Pal.`}</p>
        <div class="ow-roster" role="group" aria-label="${owSel.dev ? 'Owned heroes' : `${cur.requiresName} heroes`}">${roster || '<p class="hp-note">No matching heroes.</p>'}</div>
        ${!owSel.dev && (cur.missing || cur.rosterShort) ? `<p class="ow-links"><button class="ar-btn" id="owToHeroes">Heroes</button><button class="ar-btn" id="owToSoul">Soulforge</button></p>` : ''}
        <div class="ow-go"><button class="tobattle" id="owStart" ${can ? '' : 'aria-disabled="true"'} aria-describedby="owWhy">${owSel.dev ? 'Dev practice' : `Fight rank ${fmt(cur.rank)}`}</button>
          <p class="gl-why" id="owWhy" ${why ? 'role="note"' : 'hidden'}>${esc(why)}</p>
          ${OW_DEV ? `<label class="ow-dev"><input type="checkbox" id="owDevT" ${owSel.dev ? 'checked' : ''}> Dev practice (no rank, no rewards)</label>` : ''}</div></div>`;
    $('owRules').innerHTML = `<ul><li>Each boss keeps its own rank. A win at the rank on offer pays Veilstones and moves that boss up one rank; nothing else changes.</li>
      <li>Reward: ${OW.rules().rewards.winBase} Veilstones at rank 1, +${OW.WIN_PER_RANK} per rank, up to ${OW.rules().rewards.winCap}. Difficulty keeps rising after the reward caps.</li>
      <li>A loss, a timeout, giving up or a reload costs nothing and changes nothing. No Energy, no entry fee, no paid retries.</li>
      <li>Heroes fight with their Story builds: level, skills, gear, Glyphs, Soul Stars and skins. Relics stay Story/Rift only; no Pal.</li>
      <li>Veilstones level hero Skins (hero page → Skins), their main use. They aren’t sold. The Town Merchant’s Rift slot also takes a few for Energy or Skill Points.</li></ul>`;
  }
  function owPick(id) {
    const b = owSel.boss, line = owLineup(b), i = line.indexOf(id);
    if (i >= 0) line.splice(i, 1);
    else {
      const d = heroDef(id), st = OW.status(save, b, D);
      if (!d || !SF.owns(save, id, D)) return toast('That hero is locked.');
      if (!owSel.dev && d.main !== st.requires) return toast(`Only ${st.requiresName} heroes can fight ${st.boss.name}.`);
      if (line.length >= E.OW_SIZE) return toast(`Five heroes already picked. Remove one first.`);
      line.push(id);
    }
    if (!owSel.dev) save.outworld = Object.assign({}, save.outworld, { last: Object.assign({}, owLast(), { [b]: line.slice() }) });
    renderOutworld(); P.store(store, save);
    const n = $('owDetail').querySelector(`[data-owpick="${CSS.escape(id)}"]`); if (n) n.focus();
  }
  // Start: the attempt (fresh id, rank on offer, lineup and seed) is stored first; a refused start changes nothing.
  function owStart(dev, seed) {
    const bossId = owCtx && owCtx.attempt ? owCtx.attempt.boss : owSel.boss;
    owSel.boss = bossId;
    const line = owLineup(bossId).slice();
    let attempt;
    if (dev) {
      if (!OW_DEV) return;
      const st = OW.status(save, bossId, D);
      if (line.length !== E.OW_SIZE) { openOutworld(); return toast(`Pick ${E.OW_SIZE} heroes.`); }
      attempt = { id: null, boss: bossId, rank: st.rank, lineup: line, seed: seed != null ? seed : Math.floor(Math.random() * 2 ** 31) };
    } else {
      const disk = diskSave(); if (disk) save = disk; // another tab may have won this rank already
      const r = OW.startAttempt(save, bossId, line, { data: D, seed, at: Date.now() });
      if (!r.ok) { openOutworld(); return toast(r.reason === 'bad-team' ? r.errors[0] : r.reason === 'top-rank' ? 'Top rank reached.' : 'Can’t start that fight.'); }
      if (!P.store(store, r.save)) { openOutworld(); return toast('Couldn’t save, so the fight didn’t start. Free up browser storage and try again.'); }
      save = r.save; attempt = r.attempt;
    }
    const opts = OW.battleOpts(save, attempt, D);
    if (dev) opts.outworld.requires = null; // dev practice only: any owned heroes
    storyCtx = null; owCtx = { attempt, dev: !!dev };
    B = E.createBattle(opts);
    beginBattle();
  }
  // The fight is over: settle once, against the stored save as it is now (another tab may have moved on).
  function owEnd(rep) {
    const a = owCtx.attempt, o = rep.ow;
    let res = null, note = '';
    if (owCtx.dev) note = 'Dev practice: no rank change, no Veilstones, nothing saved.';
    else {
      const base = diskSave() || save;
      const r = OW.settle(base, a.id, { win: rep.win, endReason: o.endReason, boss: o.boss, rank: o.rank }, { at: Date.now() });
      if (r.ok && P.store(store, r.save)) { save = r.save; res = r; }
      else if (r.ok) note = 'Couldn’t save the result, so it wasn’t recorded. Free up browser storage. Rank and Veilstones are unchanged.';
      else { save = base; note = 'This fight was already settled (another tab or a repeat), so it pays nothing more.'; }
      if (res) note = res.paid ? `Rank ${fmt(res.rank)} cleared! +${fmt(res.paid)} Veilstones (now ${fmt(OW.veilstones(save))}). Next: rank ${fmt(res.next)}.`
        : res.reason === 'stale' ? 'This rank was already cleared elsewhere, so this win pays nothing.' : 'No rank change. Losses cost nothing.';
    }
    const bdef = OW.bossDef(a.boss);
    $('rStory').hidden = true; $('rNext').hidden = true; $('rMap').hidden = true;
    $('rSame').textContent = 'Same seed'; $('rNew').textContent = res && res.paid ? `Fight rank ${fmt(res.next)}` : 'Fight again'; $('rChange').textContent = 'Outworld';
    $('rTitle').textContent = rep.win ? 'Victory' : 'Defeat';
    $('rTitle').parentElement.classList.toggle('loss', !rep.win);
    $('rHead').textContent = `${bdef.name}, rank ${fmt(a.rank)}. ${rep.headline}`;
    $('rUnlock').hidden = false; $('rUnlock').textContent = note;
    $('rTipLabel').textContent = rep.win ? 'What went right' : 'What would have changed it';
    $('rTip').textContent = rep.tip;
    resultDetails(rep, { gains: [] });
    $('rXp').innerHTML = '<p class="hp-note">Outworld pays Veilstones only: no XP, Gold, gear or shards.</p>';
    $('rSeed').textContent = `Seed ${B.seed}. "Same seed" replays the same dice rolls if nothing about your heroes changed.`;
    show('result');
    $('rSame').focus();
  }
  function doBrace() {
    if (!B || !B.ow || !running || B.over) return;
    const r = E.brace(B);
    if (!r.ok) toast(r.reason === 'no-windup' ? 'Nothing to brace for yet: wait for the anchor to rise.' : r.reason === 'cooldown' ? `Brace is recovering: ${r.left.toFixed(1)}s.` : r.reason === 'already' ? 'Already braced for this slam.' : 'Can’t brace now.');
    drain(); render();
  }
  $('braceBtn').addEventListener('click', doBrace);
  // HUD for an Outworld fight: the boss bar, its one mechanic, and the hero cards
  function renderOw(b) {
    const st = E.owStatus(B), T = st.tell, M = B.ow.M, name = OW_TELL[M.kind];
    const chips = [];
    if (b.staggerT > 0) chips.push(`<span class="st good">${M.kind === 'static_dive' ? 'Grounded' : 'Staggered'} ${b.staggerT.toFixed(1)}s</span>`);
    if (b.hexT > 0) chips.push(`<span class="st good">Hexed +${Math.round(100 * b.hexVuln)}% ${b.hexT.toFixed(1)}s</span>`);
    if (b.underT > 0) chips.push(`<span class="st good">Undertow ${b.underT.toFixed(1)}s</span>`);
    if (b.tideT > 0) chips.push(`<span class="st good">Abyssal Tide ${b.tideT.toFixed(1)}s</span>`);
    $('bChips').innerHTML = `<span class="st info">Rank ${fmt(B.ow.rank)}</span>` + chips.join('');
    $('bWard').hidden = !st.fracture;
    if (st.fracture) { bar($('bWardI'), st.fracture.hp / st.fracture.max); $('bWardT').textContent = `Fracture Guard ${fmt(st.fracture.hp)} · ${Math.max(0, T ? T.left : 0).toFixed(1)}s left`; }
    const brace = M.kind === 'anchor_slam' ? (st.braceCd > 0 ? ` · Brace back in ${st.braceCd.toFixed(1)}s` : ' · Brace ready') : '';
    $('bNext').textContent = T ? `${name} incoming${brace}` : `Coming up: ${name} in ${st.nextIn.toFixed(1)}s${brace} · ${Math.max(0, B.waveSecs - B.waveT).toFixed(0)}s left`;
    const fu = refs.foes.boss && refs.foes.boss.u;
    if (fu) { fu.classList.toggle('windup', !!T); fu.classList.toggle('fractured', !!st.fracture); }
    refs.arena.classList.toggle('ow-tell', !!T);
    const co = $('callout'), dive = T && T.kind === 'static_dive' ? T : null;
    if (T && T.kind === 'guard_break') { co.className = 'callout warn'; co.textContent = `FRACTURE GUARD: break ${fmt(st.fracture ? st.fracture.hp : 0)} in ${Math.max(0, T.left).toFixed(1)}s or Verdict hits everyone. Any damage type works.`; }
    else if (T && T.kind === 'anchor_slam') { co.className = 'callout warn'; co.textContent = T.braced ? `BRACED: Anchor Slam in ${Math.max(0, T.left).toFixed(1)}s. Guard ${st.braceT > 0 ? st.braceT.toFixed(1) + 's left' : 'ran out'}.`
      : `ANCHOR SLAM in ${Math.max(0, T.left).toFixed(1)}s: press Brace (B) in the last ${M.braceWindow}s.${st.braceCd > 0 ? ` Brace is recovering (${st.braceCd.toFixed(1)}s).` : ''}`; }
    else if (dive) { co.className = 'callout warn'; co.textContent = `STATIC DIVE on ${dive.targets.map(id => (B.heroes.find(h => h.id === id) || {}).name).join(' and ')} in ${Math.max(0, dive.left).toFixed(1)}s: land a damaging ult to knock it down.`; }
    else if (b.staggerT > 0) { co.className = 'callout good'; co.textContent = `${M.kind === 'static_dive' ? 'Grounded' : 'Staggered'}: it can’t attack for ${b.staggerT.toFixed(1)}s.`; }
    else if (paused) { co.className = 'callout plain'; co.textContent = 'Paused. You can still fire ults.'; }
    else if (B.time < 2.5) { co.className = 'callout plain'; co.textContent = `Rank ${fmt(B.ow.rank)}. ${OW.bossDef(B.ow.boss).tag}`; }
    else co.className = 'callout';
    const bb = $('braceBtn');
    if (!bb.hidden) {
      const ok = !!T && !T.braced && !(st.braceCd > 0);
      bb.setAttribute('aria-disabled', ok ? 'false' : 'true'); bb.classList.toggle('hot', ok);
      bb.textContent = T && T.braced ? 'Braced' : st.braceCd > 0 ? `Brace ${st.braceCd.toFixed(0)}s` : 'Brace (B)';
    }
    renderUnits(null, null, dive);
  }
  $('owBack').addEventListener('click', goHub);
  $('navOutworld').addEventListener('click', openOutworld);
  $('owBosses').addEventListener('click', e => { const c = e.target.closest('[data-owboss]'); if (!c) return; owSel.boss = c.dataset.owboss; renderOutworld(); const n = $('owBosses').querySelector(`[data-owboss="${c.dataset.owboss}"]`); if (n) n.focus(); });
  $('owDetail').addEventListener('click', e => {
    const pk = e.target.closest('[data-owpick]'); if (pk) return owPick(pk.dataset.owpick);
    const rm = e.target.closest('[data-owrm]'); if (rm) { owPick(rm.dataset.owrm); const f = $('owDetail').querySelector('.ow-slot') || $('owStart'); if (f) f.focus(); return; }
    if (e.target.closest('#owToHeroes')) { show('heroes'); return renderHeroes(); }
    if (e.target.closest('#owToSoul')) return openSoulforge();
    if (e.target.closest('#owStart')) {
      const st = OW.status(save, owSel.boss, D), line = owLineup(owSel.boss);
      if (owSel.dev) return owStart(true);
      if (!st.playable || line.length !== E.OW_SIZE) return toast($('owWhy').textContent || 'Not ready.');
      return owStart(false);
    }
  });
  $('owDetail').addEventListener('change', e => { if (e.target.id === 'owDevT') { owSel.dev = e.target.checked; renderOutworld(); const t = $('owDevT'); if (t) t.focus(); } });

  // ---- Skins tab: the Default Skin (the hero's approved art), levelled with Veilstones -------------------
  let skLock = 0;
  const SK_WHY = {
    'not-owned': () => 'Unlock this hero first. Until then this is a preview: nothing can be spent.',
    'max-level': () => 'Maximum level.', 'skin-locked': () => 'This skin isn’t unlocked.', 'bad-cost': () => 'Not available: cost data is invalid.',
    'no-veilstones': i => `Needs ${fmt(i.cost)} Veilstones; you have ${fmt(i.balance)}. Win Outworld boss fights to earn more.`,
  };
  const skLv = i => `<span class="sk-lv" role="img" aria-label="Skin level ${i.level} of ${i.max}"><b>Lv ${i.level}</b>${Array.from({ length: i.max }, (_, k) => `<i class="${k < i.level ? 'on' : ''}"></i>`).join('')}</span>`;
  const skPct = v => `${Math.round(v * 1000) / 10}%`;
  function heroSkinTab(d, lv) {
    const defs = OW.skinDefs(d.id, D), cur = OW.skinInfo(save, d.id, defs[0].skinId, D), maxed = cur.level >= cur.max, lab = STATLABEL[cur.stat] || cur.stat;
    const st0 = statsOf(d, lv), base = statsOf(d, lv, undefined, undefined, null);
    const st1 = statsOf(d, lv, undefined, undefined, cur.owned && !maxed ? { stat: cur.stat, pct: cur.nextPct } : OW.skinBonus(save, d.id, D));
    const cards = defs.map(k => { const i = OW.skinInfo(save, d.id, k.skinId, D);
      return `<div class="sk-card on${i.owned ? '' : ' locked'}"><span class="sk-pic">${S.svg(d.id, 'face', true)}</span><span class="rl-ct"><small>${k.isDefault ? 'Owned with the hero' : 'Skin'}</small><b>${esc(k.name)}</b>
        <span class="rl-cs">${skLv(i)}${i.owned ? (i.equipped ? '<em>Equipped</em>' : '') : '<em>Hero locked · preview</em>'}</span></span></div>`; }).join('');
    const why = cur.why ? SK_WHY[cur.why](cur) : '';
    return `<div class="rl-wrap sk-wrap"><div class="gl-top"><h3 class="hp-h">${esc(nm(d))}’s skins</h3><span class="gl-gold">${veil()} ${fmt(cur.balance)} Veilstones</span></div>
      <div class="rl-grid"><div class="rl-cards" role="group" aria-label="${esc(nm(d))}’s skins">${cards}</div>
      <div class="gl-detail rl-detail sk-detail">
        <div class="gl-dh sk-dh"><span class="sk-body">${S.svg(d.id)}</span><div><h4>${esc(cur.skin.name)}</h4><p class="gl-kind">${esc(nm(d))}’s own look · no separate purchase</p>
          <p class="gl-rank">${skLv(cur)}</p></div></div>
        <p class="gl-kind">Bonus stat: <b>${esc(lab)}</b>${cur.skin.fallbackStat ? ' (default until this hero’s skin stat is set)' : ''} · +${skPct(OW.skinPct(1))} of ${esc(nm(d))}’s ${esc(lab)} per level, ${skPct(OW.skinPct(cur.max))} at level ${cur.max}.</p>
        <p class="gl-ch"><span>Current bonus</span><b>+${skPct(cur.owned ? cur.pct : 0)} ${esc(lab)}</b> <small class="sk-x">(${statVal(cur.stat, base[cur.stat])} → ${statVal(cur.stat, st0[cur.stat])})</small></p>
        ${maxed ? '' : `<p class="gl-ch"><span>Next level</span><b>${statVal(cur.stat, st0[cur.stat])}</b> → <b class="up">${statVal(cur.stat, st1[cur.stat])}</b> <small class="sk-x">(+${skPct(cur.nextPct - cur.pct)} ${esc(lab)}${st1[cur.stat] === st0[cur.stat] ? ', rounds to no visible change at this stat' : ''}${cur.owned ? '' : ', preview'})</small></p>`}
        <p class="gl-ch"><span>Power (PvE)</span><b>${fmt(pvePower(d, st0))}</b>${maxed ? '' : ` → <b class="up">${fmt(pvePower(d, st1))}</b>`}</p>
        <p class="rl-modes">Skin bonuses work in Outworld, Story and the Rift. Arena and Armies ignore them. Only the equipped skin counts.</p>
        <div class="gl-buy"><button class="trainb" id="skBuy" data-hero="${esc(d.id)}" data-skin="${esc(cur.skinId)}" data-level="${cur.level}" ${cur.why ? 'aria-disabled="true"' : ''} aria-describedby="skWhy"
          aria-label="${maxed ? `${esc(cur.skin.name)}: maximum level` : `Level ${esc(cur.skin.name)} to ${cur.level + 1} for ${fmt(cur.cost)} Veilstones. You have ${fmt(cur.balance)}.`}">${maxed ? 'Max level' : `Level up → ${cur.level + 1} · ${veil()} ${fmt(cur.cost)}`}</button>
          <button class="ar-btn" id="skEarn">Earn in Outworld</button>
          <p class="gl-why" id="skWhy" ${why ? 'role="note"' : 'hidden'}>${esc(why)}</p></div>
        <p class="hp-note">One level per purchase, permanent. Veilstones come only from Outworld boss wins; they’re never sold. Skins don’t change Soul Stars, Prestige, Glyphs or Relics.</p>
      </div></div></div>`;
  }
  function buySkinClick(b) {
    if (performance.now() < skLock) return; // a double click spends once
    if (b.dataset.hero !== heroId) return renderHero();
    const disk = diskSave(); // another tab spent Veilstones or levelled a skin: adopt it and ask again
    if (disk && (OW.veilstones(disk) !== OW.veilstones(save) || JSON.stringify(disk.skins || null) !== JSON.stringify(save.skins || null))) { save = disk; renderHero(); return toast('Updated from another tab. Check the skin and try again.'); }
    const r = OW.buySkin(save, b.dataset.hero, b.dataset.skin, +b.dataset.level, D);
    if (!r.ok) { renderHero(); const i = r.info || OW.skinInfo(save, heroId, b.dataset.skin, D); return toast(r.reason === 'stale' ? 'Already levelled.' : i && SK_WHY[r.reason] ? SK_WHY[r.reason](i) : 'Can’t level that.'); }
    skLock = performance.now() + 400;
    const prev = save; save = r.save;
    if (!P.store(store, save)) { save = prev; renderHero(); return toast('Couldn’t save, so nothing was spent. Free up browser storage and try again.'); }
    renderHero();
    $('rlLive').textContent = ''; $('rlLive').textContent = `Default Skin is now level ${r.level}. Spent ${fmt(r.cost)} Veilstones, ${fmt(OW.veilstones(save))} left.`;
    toast(`Default Skin → level ${r.level} (−${fmt(r.cost)} Veilstones).`);
    const again = $('skBuy'); if (again) again.focus();
  }

  // ---------------- Hero pages ----------------
  // Tabs: each is a way to make one hero stronger. Only Skills and Stats exist so far; the others describe the
  // planned system (earned only, nothing sold) so it can be agreed before it's built.
  const HTABS = [
    ['skills', 'Skills'], ['stats', 'Stats'],
    ['gear', 'Gear'],
    ['glyphs', 'Glyphs'],
    ['relic', 'Relics'],
    ['awaken', 'Awakening'],
    ['skins', 'Skins'],
  ];
  // ---- Gear UI ----
  // Items are class gear '<class>:<slot>:<tier>' (P.parseItem). Art: one base icon per class/slot from
  // class-gear-art.json; rarity is shown by the border colour and label, never baked into the picture.
  const GD = D.gear, slotDef = id => GD.slots.find(x => x.id === id), CGA = window.HU_CLASS_GEAR;
  const gearPic = src => (src && window.HU_GEAR_PICS && HU_GEAR_PICS[src]) || src;
  const classDef = c => CGA.classes[c], className = c => classDef(c).role;
  function parseItem(it) {
    const q = P.parseItem(it, D); if (!q) return null;
    const cd = classDef(q.cls), pc = cd.pieces[q.slot];
    return { cls: q.cls, slot: q.slot, tier: q.tier, sd: slotDef(q.slot), r: GD.rarity[q.tier - 1], cd, piece: pc, icon: gearPic(pc.icon) };
  }
  const itemName = it => { const q = parseItem(it); return q ? `${q.r.name} ${q.piece.name}` : String(it); };
  const itemKind = it => { const q = parseItem(it); return q ? `${className(q.cls)} ${q.sd.name}` : ''; }; // e.g. "Bruiser Weapon"
  const gearImg = q => `<img src="${esc(q.icon)}" alt="" draggable="false">`;
  function gearBonusText(d, slot, star) {
    const sd = slotDef(slot), what = sd.stat === 'atk' ? STATNAME[d ? d.dmg : 'phys'] : (D.statList.find(x => x[0] === sd.stat) || [0, sd.stat])[1];
    return sd.pct ? `${what} +${Math.round(sd.pct * star * 100)}%` : `${what} +${Math.round(sd.add * star * 10) / 10}${sd.stat === 'crit' ? '%' : ''}`;
  }
  function gearIcon(it, withName) {
    const q = parseItem(it); if (!q) return '';
    return `<span class="gico gimg" style="--gc:${q.r.color}" title="${esc(itemName(it))} (${esc(itemKind(it))})">${gearImg(q)}</span>${withName ? `<span class="gname" style="color:${q.r.color}">${esc(itemName(it))}</span>` : ''}`;
  }
  // Training Marks (Quest currency): names and icons from class-gear-art.json, balances from the save
  const MK = { hero: 'heroTrainingMarks', pal: 'palTrainingMarks' };
  const markName = k => CGA.currencies[MK[k]].name;
  const markIcon = k => `<img class="mk-ico" src="${esc(gearPic(CGA.currencies[MK[k]].icon))}" alt="" draggable="false">`;
  // Soul Stars (hero rank from the Soulforge): gold glyphs under the name. Prestige (gear tier): a named, coloured border.
  const soulStars = n => n ? `<span class="stars-row" role="img" aria-label="${n} Soul Star${n === 1 ? '' : 's'} of ${SF.maxStars()}">${'★'.repeat(n)}<i>${'★'.repeat(SF.maxStars() - n)}</i></span>`
    : '<span class="stars-row locked">Locked</span>';
  const prestigeName = t => GD.rarity[Math.max(1, Math.min(GD.maxPrestige, t | 0)) - 1].name;
  const prestigeColor = t => GD.rarity[Math.max(1, Math.min(GD.maxPrestige, t | 0)) - 1].color;
  const prestigeTag = t => `<span class="ptag" style="--pc:${prestigeColor(t)}">${esc(prestigeName(t))} Prestige</span>`;
  // shard tracker toward the next unlock / star: "12 / 50 Alice Soul Shards"
  function shardBar(id, cls) {
    const h = SF.heroSoul(save, id), d = heroDef(id);
    if (!h.next) return `<span class="sbar ${cls || ''} max"><span class="sbar-t"><img src="${sfPic('singleShard')}" alt="">${fmt(h.shards)} ${esc(nm(d))} Soul Shards · max stars</span></span>`;
    return `<span class="sbar ${cls || ''}${h.ready ? ' ready' : ''}"><span class="sbar-t"><img src="${sfPic('singleShard')}" alt="">${fmt(h.shards)} / ${fmt(h.next)} ${esc(nm(d))} Soul Shards</span>
      <span class="sbar-b" role="progressbar" aria-label="${esc(nm(d))} Soul Shards" aria-valuemin="0" aria-valuemax="${h.next}" aria-valuenow="${Math.min(h.shards, h.next)}"><i style="width:${Math.min(100, Math.round(100 * h.shards / h.next))}%"></i></span></span>`;
  }
  function gearSlots(d) {
    const g = P.gearOf(save, d.id), r = GD.rarity[g.prestige - 1];
    const slot = sd => {
      const f = P.fitFor(save, d.id, sd.id, D), it = f.item, on = g.slots[sd.id], have = it ? (save.inv || {})[it] || 0 : 0;
      const q = parseItem(on && parseItem(on) ? on : it);
      const label = !it ? `${sd.name}: this hero has no class gear.` : `${itemName(it)} (${itemKind(it)}): ${gearBonusText(d, sd.id, g.prestige)}. ${on ? 'Equipped.' : have ? `You have ${have}. Click to equip.` : 'Not found yet. Drops in Story missions.'}`;
      return `<button class="gslot${on ? ' on' : have ? ' can' : ''}" data-slot="${sd.id}" style="--gc:${r.color}" aria-label="${esc(label)}" title="${esc(label)}">
        <span class="gs-ic">${q ? gearImg(q) : sd.icon}</span>${on ? '' : have ? '<b class="gs-plus">+</b>' : ''}</button>`;
    };
    return { left: GD.slots.filter(x => x.side === 'left').map(slot).join(''), right: GD.slots.filter(x => x.side === 'right').map(slot).join(''), g };
  }
  let heroId = null, heroTab = 'skills';
  const heroOrder = () => D.heroes.map(h => h.id);
  function renderHeroes() {
    const q = ($('heroSearch').value || '').trim().toLowerCase();
    const list = D.heroes.filter(d => !q || nm(d).toLowerCase().includes(q) || d.role.toLowerCase().includes(q));
    $('totPower').textContent = fmt(D.heroes.reduce((a, d) => a + heroPower(d), 0));
    $('heroGrid').innerHTML = list.map(d => {
      const pr = P.heroProgress(save, d.id), need = pr.level >= D.levels.max ? 0 : D.levels.xpToNext(pr.level), rc = roleOf(d.role);
      const tt = P.TIERS.filter(t => d[t]), sk = tt.map(t => P.skillLevel(save, d.id, t));
      const so = SF.heroSoul(save, d.id), pt = P.gearOf(save, d.id).prestige;
      if (!so.owned) return `<button class="hcard locked" data-hero="${esc(d.id)}" style="--rc:${rc.color}" aria-label="${esc(nm(d))}, ${esc(d.role)}, locked, ${so.shards} of ${so.next} Soul Shards">
        <span class="hc-face">${S.svg(d.id, 'face', true)}<b class="hc-lock" aria-hidden="true">🔒</b></span>
        <span class="hc-main"><b class="hc-name">${esc(nm(d))}</b>${soulStars(0)}<span class="role" style="--rc:${rc.color}">${rc.icon} ${esc(d.role)}</span>
          ${shardBar(d.id)}${so.ready ? '<span class="hc-ready">Ready to unlock</span>' : ''}</span></button>`;
      return `<button class="hcard" data-hero="${esc(d.id)}" style="--rc:${rc.color};--pc:${prestigeColor(pt)}" aria-label="${esc(nm(d))}, ${esc(d.role)}, level ${pr.level}, ${so.star} Soul Stars, ${esc(prestigeName(pt))} Prestige">
        <span class="hc-face pframe-g">${S.svg(d.id, 'face', true)}<b class="hc-lv">${pr.level}</b></span>
        <span class="hc-main"><b class="hc-name">${esc(nm(d))}</b>${soulStars(so.star)}${prestigeTag(pt)}<span class="role" style="--rc:${rc.color}">${rc.icon} ${esc(d.role)}</span>
          <span class="hc-pow">⚔ ${fmt(heroPower(d))}</span>
          <span class="hc-sk">${tt.map((t, i) => `<i class="t-${t}" title="${esc(d[t].name)}: level ${sk[i]}">${sk[i]}</i>`).join('')}</span>
          <span class="xpbar" title="XP ${pr.xp}/${need || 'max'}"><i style="width:${need ? Math.round(100 * pr.xp / need) : 100}%"></i></span>${so.ready ? `<span class="hc-ready">Star Up ready</span>` : ''}</span>
      </button>`;
    }).join('') || '<p class="hr-none">No hero by that name.</p>';
  }
  function heroSkills(d, lv) {
    const st = statsOf(d, lv), K = D.skills;
    return `<p class="spl hp-sp" id="hpSp">${spLine()}</p><div class="hsk">${tiersFor(d).map(([tier, label]) => {
      const k = d[tier], sl = P.skillLevel(save, d.id, tier), maxed = sl >= K.max, num = abilityNumber(d, tier, st, sl);
      const cd = k.cd ? `${k.cd}s cooldown` : tier === 'ult' ? 'Energy, you fire it' : 'Every attack';
      return `<div class="hsk-row t-${tier}">${abilityIcon(d, tier)}
        <span class="hsk-txt"><b>${esc(k.name)}</b><span class="hsk-lv">Level ${sl}<i>/${K.max}</i></span><span class="hsk-meta">${label} · ${cd}</span>
          <span class="hsk-d">${skillText(d, tier)}${num ? `<br>${num}` : ''}</span></span>
        <button class="upb" data-up="${esc(d.id)}" data-tier="${tier}" ${maxed || save.sp < K.costPerLevel ? 'disabled' : ''} aria-label="Level up ${esc(k.name)} (${K.costPerLevel} skill point)" title="${maxed ? 'Max level' : `Level up: ${K.costPerLevel} skill point`}">${maxed ? 'MAX' : '+'}</button>
      </div>`;
    }).join('')}</div>`;
  }
  const whyText = (d, it) => { const w = P.whyNot(save, d.id, it, D), q = parseItem(it);
    return w === 'wrong-class' ? `${className(q.cls)} heroes only` : w === 'wrong-tier' ? `needs ${q.r.name} Prestige (${nm(d)} is ${prestigeName(P.gearOf(save, d.id).prestige)})` : w ? 'can’t be equipped' : ''; };
  function heroGearTab(d) {
    const g = P.gearOf(save, d.id), r = GD.rarity[g.prestige - 1], cls = P.classOf(d.id, D);
    const nFilled = GD.slots.filter(x => g.slots[x.id]).length, full = nFilled === GD.slots.length, top = g.prestige >= GD.maxPrestige;
    if (!cls) return '<p class="hp-note">This hero has no class gear set.</p>';
    const rows = GD.slots.map(sd => {
      const it = P.itemId(cls, sd.id, g.prestige), on = g.slots[sd.id], have = (save.inv || {})[it] || 0;
      return `<div class="grow${on ? ' on' : ''}">${gearIcon(it)}<span class="grow-t"><b style="color:${r.color}">${esc(itemName(it))}</b><span>${esc(itemKind(it))} · ${esc(gearBonusText(d, sd.id, g.prestige))}</span></span>
        <span class="grow-s">${on ? '<em class="ok">Equipped</em>' : have ? `<button class="equipb" data-slot="${sd.id}" data-item="${esc(it)}">Equip</button><small>have ${have}</small>` : '<small>Drops in Story missions</small>'}</span></div>`;
    }).join('');
    const own = Object.entries(save.inv || {}).filter(([it, n]) => n > 0 && parseItem(it));
    const fits = own.filter(([it]) => !P.whyNot(save, d.id, it, D)), other = own.filter(([it]) => P.whyNot(save, d.id, it, D));
    const next = !top ? `Fill all six, then <b>Prestige</b>: the border turns <b style="color:${GD.rarity[g.prestige].color}">${GD.rarity[g.prestige].name}</b> and all stats <b>+${Math.round(GD.prestigeBonus * 100)}%</b>. The slots empty and the next set is ${GD.rarity[g.prestige].name}, with bigger bonuses. Soul Stars don’t change.` : 'This hero is at the highest Prestige.';
    const pbtn = top ? '<span class="maxrank">Maximum Prestige</span>' : `<button class="prestige" id="hPrestige" ${full ? '' : 'aria-disabled="true"'} aria-describedby="hPrestWhy">Prestige → ${esc(GD.rarity[g.prestige].name)}</button>
      <small id="hPrestWhy">${full ? 'All six slots are filled.' : `Gear ${nFilled}/6: fill every slot first.`}</small>`;
    return `<h3 class="hp-h">${esc(classDef(cls).setName)} set · ${prestigeTag(g.prestige)}</h3>
      <div class="hp-prest" style="--pc:${prestigeColor(g.prestige)}"><span class="gcount">Gear set filled · ${nFilled}/6</span><span class="sbar-b"><i style="width:${Math.round(100 * nFilled / 6)}%"></i></span>${pbtn}</div>
      <p class="hp-note">${esc(nm(d))} is a ${esc(className(cls))} and wears ${esc(className(cls))} gear only. Every ${esc(className(cls))} hero shares the same pieces.</p><div class="glist">${rows}</div><p class="hp-note">${next}</p>
      <h3 class="hp-h">Fits ${esc(nm(d))} now</h3>${fits.length ? `<div class="loot">${fits.map(([it, n]) => `<span class="bagi">${gearIcon(it, true)}<b>×${n}</b></span>`).join('')}</div>`
        : `<p class="hp-note">Nothing in your bag fits right now. ${esc(className(cls))} pieces drop in Story missions: each mission’s Gear Drops list shows which class it pays, and the mission list can filter by class.</p>`}
      ${other.length ? `<h3 class="hp-h">In your bag, can’t go on ${esc(nm(d))}</h3><div class="loot">${other.map(([it, n]) => `<span class="bagi no">${gearIcon(it, true)}<b>×${n}</b><small>${esc(whyText(d, it))}</small></span>`).join('')}</div>` : ''}`;
  }
  // ---- Glyphs: four per hero (three stat glyphs, one signature), ranked up with earned Gold ----
  // Options, unlock levels, steps, cap and costs come from hero-glyphs.json via P.glyphInfo; the upgrade is P.buyGlyph.
  const GLY = window.HU_GLYPHS, glyphPic = src => (src && window.HU_GLYPH_PICS && HU_GLYPH_PICS[src]) || src;
  let glSel = { hero: null, id: null }; // the option shown in the detail card, per hero
  const STATLABEL = Object.fromEntries(D.statList);
  const sigFmt = v => v.unit === 's' ? `${v.value.toFixed(1)}s` : v.unit === '%' ? `${(Math.round(v.value * 1000) / 10)}%` : v.unit === 'x' ? `×${v.value.toFixed(2)}` : fmt(v.value);
  const statVal = (k, v) => k === 'crit' ? `${v}%` : fmt(v);
  const WHY = { locked: i => `Unlocks at hero level ${i.unlock} (now ${i.level}).`, 'max-rank': () => 'Maximum rank.', 'no-gold': i => `Needs ${fmt(i.cost)} Gold; you have ${fmt(i.gold)}. Gold comes from Story wins.`,
    unavailable: () => 'Not available in this build yet.', 'bad-cost': () => 'Not available: cost data is invalid.' };
  function glyphEffect(o, d) {
    if (o.sig) {
      const H = E.GLYPH_HOOKS[o.hook], v = E.sigPreview(d, statsOf(d, 1, {}), {}, 0); if (!H || !v) return `${o.ability} only.`;
      const per = H.kind === 'scale' ? `+${Math.round(o.step * 1000) / 10}%` : v.unit === 's' ? `+${o.step}s` : v.unit === '%' ? `+${Math.round(o.step * 1000) / 10} percentage points` : `+${o.step}`;
      return `${o.ability} only: ${v.label.replace(/ \(.*\)$/, '')} ${per} per rank.${o.hook === 'rally.attackBuffDuration' ? ' Energy given is unchanged.' : o.hook === 'tide.hitScale' ? ' The Undertow and flood are unchanged.' : o.hook === 'smash.wardDamageScale' ? ' No extra damage when no ward is up.' : ''}`;
    }
    const lab = STATLABEL[o.stat] || o.stat;
    return o.stat === 'crit' ? `+${o.step} percentage points of Crit chance per rank.` : o.stat in { apen: 1, mpen: 1, dodge: 1 } ? `+${o.step} ${lab} rating per rank.`
      : `+${Math.round(o.step * 1000) / 10}% of this hero's ${lab} (after level and gear) per rank.`;
  }
  function heroGlyphTab(d, lv) {
    const p = E.glyphProfile(d);
    if (!p) return '<p class="hp-note">This hero has no glyphs.</p>';
    if (glSel.hero !== d.id || !p.options.some(o => o.id === glSel.id)) glSel = { hero: d.id, id: p.options[0].id };
    const infos = p.options.map(o => P.glyphInfo(save, d.id, o.id, D)), cur = infos.find(i => i.id === glSel.id), o = cur.option;
    const pips = i => `<span class="gl-pips" aria-hidden="true">${Array.from({ length: i.cap }, (_, k) => `<i class="${k < i.rank ? 'on' : ''}"></i>`).join('')}</span>`;
    const btns = infos.map((i, k) => `<button class="gl-opt s${k}${i.id === glSel.id ? ' on' : ''}${i.why === 'locked' ? ' locked' : ''}${i.option.sig ? ' sig' : ''}" data-glyph="${esc(i.id)}" aria-pressed="${i.id === glSel.id}"
        aria-label="${esc(i.option.name)}, ${i.option.sig ? 'signature' : 'stat'} glyph, rank ${i.rank} of ${i.cap}${i.why === 'locked' ? `, locked until level ${i.unlock}` : ''}">
        <img src="${esc(glyphPic(i.option.icon))}" alt="" draggable="false"><b>${esc(i.option.name)}</b><span class="gl-rk">${i.why === 'locked' ? `🔒 Lv ${i.unlock}` : `Rank ${i.rank}/${i.cap}`}</span>${pips(i)}</button>`).join('');
    // before -> after, from the same derivation the battle uses
    let change;
    const g0 = glyphsOf(d.id), nextRank = Math.min(cur.rank + 1, cur.cap), g1 = Object.assign({}, g0, { [o.id]: nextRank });
    const st0 = statsOf(d, lv, g0), st1 = statsOf(d, lv, g1), maxed = cur.rank >= cur.cap;
    if (o.sig) {
      const sl = { ult: P.skillLevel(save, d.id, 'ult'), blue: P.skillLevel(save, d.id, 'blue') }, a = E.sigPreview(d, st0, sl, cur.rank), b = E.sigPreview(d, st0, sl, nextRank);
      change = a ? `<p class="gl-ch"><span>${esc(a.label)}</span><b>${sigFmt(a)}</b>${maxed ? '' : ` → <b class="up">${sigFmt(b)}</b>`}</p>
        <p class="hp-note">Power doesn’t count signature glyphs: this is their exact effect on ${esc(o.ability)}, at its current skill level, before Pal bonuses and enemy defense.</p>` : '<p class="hp-note">Not available in this build yet.</p>';
    } else {
      change = `<p class="gl-ch"><span>${esc(STATLABEL[o.stat] || o.stat)}</span><b>${statVal(o.stat, st0[o.stat])}</b>${maxed ? '' : ` → <b class="up">${statVal(o.stat, st1[o.stat])}</b>`}</p>
        <p class="gl-ch"><span>Power (PvE)</span><b>${fmt(pvePower(d, st0))}</b>${maxed ? '' : ` → <b class="up">${fmt(pvePower(d, st1))}</b>`}</p>`;
    }
    const why = cur.why ? WHY[cur.why](cur) : '';
    const bg = glyphPic(GLY.backdrop);
    return `<div class="gl-wrap">${bg ? `<img class="gl-bg" src="${esc(bg)}" alt="" aria-hidden="true" decoding="async">` : ''}
      <div class="gl-top"><h3 class="hp-h">${esc(nm(d))}’s glyphs</h3><span class="gl-gold"><b class="ic gold">●</b> ${fmt(cur.gold)} Gold</span></div>
      <div class="gl-arc" role="group" aria-label="Glyphs">${btns}</div>
      <div class="gl-detail" aria-live="polite">
        <div class="gl-dh"><img src="${esc(glyphPic(o.icon))}" alt=""><div><h4>${esc(o.name)}</h4><p class="gl-kind">${o.sig ? `Signature · ${esc(o.ability)} · ${esc(nm(d))} only` : `Stat glyph · ${esc(STATLABEL[o.stat] || o.stat)}`}</p>
          <p class="gl-rank">Rank <b>${cur.rank}</b> / ${cur.cap} ${pips(cur)} · unlocks at hero level ${cur.unlock}</p></div></div>
        <p class="gl-eff">${esc(glyphEffect(o, d))}</p>${change}
        <div class="gl-buy"><button class="trainb" id="glBuy" data-hero="${esc(d.id)}" data-glyph="${esc(o.id)}" data-rank="${cur.rank}" ${cur.why ? 'aria-disabled="true"' : ''}
          aria-label="${maxed ? 'Maximum rank' : `Upgrade ${esc(o.name)} to rank ${cur.rank + 1} for ${fmt(cur.cost)} Gold`}">${maxed ? 'Max rank' : `Upgrade → rank ${cur.rank + 1} · <b class="ic gold">●</b> ${fmt(cur.cost)}`}</button>
          ${why ? `<p class="gl-why" role="note">${esc(why)}</p>` : ''}</div>
        <p class="hp-note">Each upgrade is permanent and adds exactly one rank. There’s no reset. Paid with Gold you earn in Story.</p>
      </div></div>`;
  }
  // ---- Relics: three fixed slots per hero (signature, class Lore, class Emblem), ranked up with earned Gold ----
  // Slots, unlock levels, steps, cap and costs come from relic-rules.json via P.relicInfo; the upgrade is P.buyRelic.
  // Effects shown here come from the same engine functions battle uses (E.relicPreview, deriveStats with relics).
  const RLC = window.HU_RELICS, relicPic = src => (src && window.HU_RELIC_PICS && HU_RELIC_PICS[src]) || src;
  let rlSel = { hero: null, id: null }, rlLock = 0;
  const RL_KIND = { signature: 'Signature Relic', lore: 'Class Relic · Lore', emblem: 'Class Relic · Emblem' };
  const RL_WHY = {
    locked: i => `Unlocks at hero level ${i.unlock} (now ${i.level}).`, 'not-owned': () => 'Unlock this hero in the Soulforge first. Until then this is a preview.',
    'max-rank': () => 'Maximum rank.', 'no-gold': i => `Needs ${fmt(i.cost)} Gold; you have ${fmt(i.gold)}. Gold comes from Story wins.`,
    unavailable: () => 'Unavailable: this relic doesn’t match the hero’s current ability, so it does nothing and can’t be upgraded until it’s remapped.',
    'bad-cost': () => 'Not available: cost data is invalid.',
  };
  const RL_MODES = 'Works in Story (every wave) and the Rift. Off in Arena and Armies for now.';
  const rlPct = v => `${Math.round(v * 1000) / 10}%`;
  const relicFmt = v => v.unit === 's' ? `${(Math.round(v.value * 100) / 100).toFixed(1)}s` : v.unit === '%' ? rlPct(v.value) : fmt(v.value);
  function relicPer(r) {
    if (r.kind === 'signature') return r.unit === 's' ? `+${r.step}s per rank` : r.unit === 'pp' ? `+${Math.round(r.step * 1000) / 10} percentage points per rank` : `${r.hook === 'tauntDirectReduction' ? '−' : '+'}${Math.round(r.step * 1000) / 10}% per rank`;
    const lab = STATLABEL[r.stat] || r.stat;
    return r.operation === 'scale' ? `+${Math.round(r.step * 1000) / 10}% ${lab} per rank (after level, gear and glyphs)` : r.operation === 'flat' ? `+${r.step} ${lab} rating per rank`
      : `+${Math.round(r.step * 1000) / 10} percentage points of ${lab} per rank`;
  }
  const rlRank = i => `<span class="rl-rank" role="img" aria-label="Rank ${i.rank} of ${i.cap}"><b>R${i.rank}</b>${Array.from({ length: i.cap }, (_, k) => `<i class="${k < i.rank ? 'on' : ''}"></i>`).join('')}</span>`;
  function heroRelicTab(d, lv) {
    const p = E.relicProfile(d);
    if (!p) return '<p class="hp-note">This hero has no relics yet.</p>';
    if (rlSel.hero !== d.id || !p.slots.some(r => r.id === rlSel.id)) rlSel = { hero: d.id, id: p.slots[0].id }; // a new hero starts on their signature
    const infos = p.slots.map(r => P.relicInfo(save, d.id, r.id, D)), cur = infos.find(i => i.id === rlSel.id), r = cur.relic, maxed = cur.rank >= cur.cap;
    const state = i => i.why === 'unavailable' ? 'Unavailable' : i.why === 'not-owned' ? 'Hero locked' : i.why === 'locked' ? `🔒 Hero Lv ${i.unlock}` : i.rank >= i.cap ? 'Max rank' : '';
    const cards = infos.map(i => `<button class="rl-card k-${i.relic.kind}${i.id === rlSel.id ? ' on' : ''}${i.why === 'locked' || i.why === 'not-owned' ? ' locked' : ''}${i.why === 'unavailable' ? ' off' : ''}" data-relic="${esc(i.id)}" aria-pressed="${i.id === rlSel.id}"
        aria-label="${esc(i.relic.name)}, ${RL_KIND[i.relic.kind]}, rank ${i.rank} of ${i.cap}${state(i) ? ', ' + state(i).replace('🔒 ', 'locked until ') : ''}">
        <img src="${esc(relicPic(i.relic.icon))}" alt="" draggable="false"><span class="rl-ct"><small>${RL_KIND[i.relic.kind]}</small><b>${esc(i.relic.name)}</b>
        <span class="rl-cs">${rlRank(i)}${state(i) ? `<em>${esc(state(i))}</em>` : ''}</span></span></button>`).join('');
    const lab = STATLABEL[r.stat] || r.stat;
    let linked, change;
    if (r.kind === 'signature') {
      linked = `Linked ability: <b>${esc(r.abilityName)}</b> (Ultimate) · ${esc(nm(d))} only`;
      const st = statsOf(d, lv), sl = Object.fromEntries(P.TIERS.filter(t => d[t]).map(t => [t, P.skillLevel(save, d.id, t)]));
      const a = E.relicPreview(d, st, sl, cur.rank, glyphsOf(d.id)), b = E.relicPreview(d, st, sl, Math.min(cur.rank + 1, cur.cap), glyphsOf(d.id));
      change = a ? `<p class="gl-ch"><span>${esc(a.label)}</span><b>${relicFmt(a)}</b>${maxed ? '' : ` → <b class="up">${relicFmt(b)}</b>`}</p>
        <p class="hp-note">At ${esc(r.abilityName)}’s current skill level, before Pal bonuses and enemy defense. Situational, so it isn’t counted in Power.</p>`
        : '<p class="hp-note">No effect: this signature doesn’t match the live ability.</p>';
    } else {
      linked = `Affects: <b>${esc(lab)}</b> · worn by ${esc(nm(d))} only. Every ${esc(d.role)} has this relic; ranks are per hero.`;
      const rk = P.relicRanks(save, d.id, D), r0 = SF.owns(save, d.id, D) ? rk : {}, r1 = Object.assign({}, r0, { [r.id]: Math.min(cur.rank + 1, cur.cap) });
      const st0 = statsOf(d, lv, undefined, r0), st1 = statsOf(d, lv, undefined, r1);
      change = `<p class="gl-ch"><span>${esc(lab)}</span><b>${statVal(r.stat, st0[r.stat])}</b>${maxed ? '' : ` → <b class="up">${statVal(r.stat, st1[r.stat])}</b>`}</p>
        <p class="gl-ch"><span>Power (PvE)</span><b>${fmt(pvePower(d, st0))}</b>${maxed ? '' : ` → <b class="up">${fmt(pvePower(d, st1))}</b>`}</p>`;
    }
    const why = cur.why ? RL_WHY[cur.why](cur) : '';
    const desc = r.kind === 'signature' ? r.description : `Passive. ${relicPer(r)}.`;
    return `<div class="rl-wrap"><img class="gl-bg rl-bg" src="${esc(relicPic(RLC.art.backdrop))}" alt="" aria-hidden="true" decoding="async" onerror="this.remove()">
      <div class="gl-top"><h3 class="hp-h">${esc(nm(d))}’s relics</h3><span class="gl-gold"><b class="ic gold">●</b> ${fmt(cur.gold)} Gold</span></div>
      <div class="rl-grid"><div class="rl-cards" role="group" aria-label="${esc(nm(d))}’s relic slots">${cards}</div>
      <div class="gl-detail rl-detail">
        <div class="gl-dh"><img src="${esc(relicPic(r.icon))}" alt=""><div><h4>${esc(r.name)}</h4><p class="gl-kind">${RL_KIND[r.kind]} · slot ${r.slot}</p>
          <p class="gl-rank">${rlRank(cur)} · unlocks at hero level ${cur.unlock}</p></div></div>
        <p class="gl-kind">${linked}</p>
        <p class="gl-eff">${esc(desc)}${r.kind === 'signature' ? ` <span class="rl-step">${esc(relicPer(r))}.</span>` : ''}</p>${change}
        <p class="rl-modes">${RL_MODES}</p>
        <div class="gl-buy"><button class="trainb" id="rlBuy" data-hero="${esc(d.id)}" data-relic="${esc(r.id)}" data-rank="${cur.rank}" ${cur.why ? 'aria-disabled="true"' : ''} aria-describedby="rlWhy"
          aria-label="${maxed ? `${esc(r.name)}: maximum rank` : `Upgrade ${esc(r.name)} to rank ${cur.rank + 1} for ${fmt(cur.cost)} Gold. You have ${fmt(cur.gold)}.`}">${maxed ? 'Max rank' : `Upgrade → rank ${cur.rank + 1} · <b class="ic gold">●</b> ${fmt(cur.cost)}`}</button>
          <p class="gl-why" id="rlWhy" ${why ? 'role="note"' : 'hidden'}>${esc(why)}</p></div>
        <p class="hp-note">One rank per upgrade, permanent, no reset. Paid with Gold you earn in Story. Relics don’t change Soul Stars or Prestige.</p>
      </div></div></div>`;
  }
  function buyRelicClick(b) {
    if (performance.now() < rlLock) return; // a double click spends once
    if (b.dataset.hero !== heroId) return renderHero(); // a card left over from another hero never spends
    const disk = diskSave(); // another tab spent Gold or bought a rank: adopt it and ask again
    if (disk && (disk.gold !== save.gold || JSON.stringify(disk.relics || null) !== JSON.stringify(save.relics || null))) { save = disk; renderHero(); return toast('Updated from another tab. Check the relic and try again.'); }
    const r = P.buyRelic(save, b.dataset.hero, b.dataset.relic, +b.dataset.rank, D);
    if (!r.ok) { renderHero(); const i = r.info || P.relicInfo(save, heroId, b.dataset.relic, D);
      return toast(r.reason === 'stale' ? 'Already upgraded.' : i && RL_WHY[r.reason] ? RL_WHY[r.reason](i) : 'Can’t upgrade that.'); }
    rlLock = performance.now() + 400;
    const prev = save; save = r.save;
    if (!P.store(store, save)) { save = prev; renderHero(); return toast('Couldn’t save, so nothing was spent. Free up browser storage and try again.'); }
    renderHero();
    const name = E.relicProfile(heroDef(heroId)).slots.find(x => x.id === b.dataset.relic).name;
    $('rlLive').textContent = ''; $('rlLive').textContent = `${name} upgraded to rank ${r.rank}. Spent ${fmt(r.cost)} Gold, ${fmt(save.gold)} left.`;
    toast(`${name} is now rank ${r.rank} (−${fmt(r.cost)} Gold).`);
    const again = $('rlBuy'); if (again) again.focus();
  }
  // ---- Awakening: five pages, 20 nodes, bought strictly in order with Gold (awakening.js) ----
  const awPic = src => (src && window.HU_AW_PICS && HU_AW_PICS[src]) || src;
  const AWR = AW.rules();
  const TIER_LABEL = { gray: 'Basic', green: 'Green skill', blue: 'Blue skill', ult: 'Ultimate' };
  const AW_MODES = 'Counts in Story, the Rift and Outworld. Off in Arena and Armies (and their practice), as before.';
  let awSel = { hero: null, page: 1, node: null }, awLock = 0;
  const awPct = f => `${Math.round(f * 1000) / 10}%`;
  const awLabel = n => (n.kind === 'passive' ? n.name : `+${awPct(n.fraction)} ${STATLABEL[n.stat] || n.stat}`);
  function awPageState(p, st, lv) {
    if (p.complete) return { cls: 'done', text: 'Complete' };
    if (lv < p.minHeroLevel) return { cls: 'locked', text: `Locked · Level ${p.minHeroLevel}` };
    return { cls: 'open', text: `${p.done} / ${p.total} learned` };
  }
  const AW_WHY = {
    learned: () => 'Already learned.',
    'not-owned': () => `${nm(heroDef(heroId))} is locked. Recruit them with Soul Shards first; until then you can only preview.`,
    unavailable: () => 'Unavailable: the linked ability no longer matches this passive, so it can’t be learned or applied. Reported for review.',
    'not-next': i => { const nx = AW.nextOf(save, i.hero); return nx ? `Learn node ${nx.order} (${awLabel(nx)}) first. Nodes go strictly in order.` : 'Every node is learned.'; },
    level: i => `Needs hero level ${i.node.minHeroLevel} (yours: ${i.level}).`,
    'bad-cost': () => 'This node has no valid cost in the rules file, so it can’t be bought.',
    'no-gold': i => `Needs ${fmt(i.cost)} Gold; you have ${fmt(i.gold)}. Story pays Gold.`,
  };
  function heroAwakenTab(d, lv) {
    const st = AW.heroState(save, d.id, D);
    if (!st.available) return `<div class="aw-wrap aw-none"><h3 class="hp-h">Awakening</h3><p class="hp-note">Awakening coming later for ${esc(nm(d))}.</p></div>`;
    const nodes = AW.nodes(d.id);
    if (awSel.hero !== d.id) { const p = st.openPage, nx = st.next; awSel = { hero: d.id, page: p, node: nx && nx.page === p ? nx.id : nodes.find(n => n.page === p).id }; }
    const page = st.pages.find(p => p.number === awSel.page) || st.pages[0];
    const here = nodes.filter(n => n.page === page.number);
    if (!here.some(n => n.id === awSel.node)) awSel.node = (st.next && st.next.page === page.number ? st.next : here[0]).id;
    const sel = nodes.find(n => n.id === awSel.node), info = AW.nodeInfo(save, d.id, sel.id, D), owned = SF.owns(save, d.id, D);
    const tabs = st.pages.map(p => { const ps = awPageState(p, st, lv), on = p.number === page.number;
      return `<button class="aw-pt ${ps.cls}${on ? ' on' : ''}" data-awpage="${p.number}" aria-pressed="${on}"${on ? ' aria-current="page"' : ''} aria-label="Page ${p.number}, ${esc(p.label)}: ${esc(ps.text)}${on ? ', viewing' : ''}">
        <b>${String(p.number).padStart(2, '0')} ${esc(p.label)}</b><small>${on ? 'Viewing · ' : ''}${esc(ps.text)}</small></button>`; }).join('');
    // the trail: this page's nodes in order, on one connected path (positions are display only)
    const pts = here.map((n, i) => ({ n, x: 24 + (here.length > 1 ? (64 * i) / (here.length - 1) : 32), y: i % 2 ? 26 : 66 }));
    const line = [{ x: 5, y: 93 }].concat(pts).map(q => `${q.x},${q.y}`).join(' ');
    const nodeState = n => (st.learned.has(n.id) ? 'learned' : st.next && st.next.id === n.id ? 'nx' : 'future'); // not 'next': the battle HUD hides .next on phones
    const trail = pts.map(({ n, x, y }) => { const ns = nodeState(n), ms = n.kind === 'passive', live = !ms || AW.passiveOk(d.id, n, D);
      const stateTxt = ns === 'learned' ? 'learned' : ns === 'nx' ? 'next to learn' : 'not learned yet';
      return `<li class="aw-n ${ns}${ms ? ' ms' : ''}${n.id === sel.id ? ' on' : ''}${live ? '' : ' off'}" style="--x:${x}%;--y:${y}%">
        <button class="aw-nb" data-awnode="${esc(n.id)}" aria-pressed="${n.id === sel.id}" aria-label="Node ${n.order} of ${st.total}: ${esc(awLabel(n))}${ms ? ', passive milestone' : ''}, ${stateTxt}${live ? '' : ', unavailable'}">
          <small class="aw-no">${String(n.order).padStart(2, '0')}</small><span class="aw-ic"><img src="${esc(awPic(n.icon))}" alt="" draggable="false"></span>
          <span class="aw-lb">${esc(awLabel(n))}${ns === 'learned' ? ' <i aria-hidden="true">✓</i>' : ''}</span></button></li>`; }).join('');
    const miles = st.passives.map(p => `<li class="${p.learned ? 'on' : ''}${p.live ? '' : ' off'}"><b>${p.node.order}</b> · ${esc(p.node.name)} <small>${!p.live ? 'unavailable' : p.learned ? 'active' : `page ${p.node.page}`}</small></li>`).join('');
    // the right panel: the selected node, exact cost and requirements, from the same rules the purchase checks
    let body;
    if (sel.kind === 'stat') {
      const now = st.stats, add = info.learned ? now : Object.assign({}, now, { [sel.stat]: Math.round(((now[sel.stat] || 0) + sel.fraction) * 10000) / 10000 });
      const without = info.learned ? Object.assign({}, now, { [sel.stat]: Math.round(((now[sel.stat] || 0) - sel.fraction - (st.legacy[sel.id] || 0)) * 10000) / 10000 }) : now;
      const a = statsOf(d, lv, undefined, undefined, undefined, owned ? without : {}), b = statsOf(d, lv, undefined, undefined, undefined, owned ? add : { [sel.stat]: sel.fraction });
      const same = a[sel.stat] === b[sel.stat], leg = st.legacy[sel.id];
      body = `<p class="gl-eff">${info.learned ? 'Learned: ' : ''}+${awPct(sel.fraction)} ${esc(STATLABEL[sel.stat])}${leg ? ` <span class="aw-leg">+${awPct(leg)} legacy credit</span>` : ''}, permanent, for ${esc(nm(d))} only.</p>
        <p class="gl-ch"><span>${esc(STATLABEL[sel.stat])}</span><b>${statVal(sel.stat, a[sel.stat])}</b> → <b class="up">${statVal(sel.stat, b[sel.stat])}</b>${info.learned ? ' <small>(without → with this node)</small>' : ''}</p>
        ${same ? `<p class="hp-note">+${awPct(sel.fraction + (leg || 0))} is real but rounds to no visible change at this level.</p>` : ''}
        <p class="gl-ch"><span>${esc(STATLABEL[sel.stat])} from Awakening</span><b>+${awPct(now[sel.stat] || 0)}</b>${info.learned ? '' : ` → <b class="up">+${awPct(add[sel.stat])}</b>`}</p>
        <p class="hp-note">Nodes on the same stat add up once (never compounded), on top of gear, Glyphs, Relics and Skins, before Pals and buffs.</p>
        <p class="gl-ch"><span>Power (PvE)</span><b>${fmt(pvePower(d, a))}</b> → <b class="up">${fmt(pvePower(d, b))}</b></p>`;
    } else {
      const ab = d[sel.abilityTier], live = AW.passiveOk(d.id, sel, D);
      body = `<p class="gl-kind">Passive milestone · Affects: <b>${esc(ab ? ab.name : sel.abilityName)}</b> (${TIER_LABEL[sel.abilityTier] || sel.abilityTier})</p>
        <p class="gl-eff">${esc(sel.description)}</p>
        ${live ? `<p class="hp-note aw-ab">${esc(sel.abilityName)} now: ${esc(ab.text)}</p>` : '<p class="gl-why">Unavailable: the live ability doesn’t match this passive. Not applied anywhere; reported for review.</p>'}
        <p class="gl-ch"><span>Display-only PvE Power</span><b>+${Math.round(sel.powerScoreWeight * 100)}%</b> <small>not used in fights</small></p>`;
    }
    const pageOf = st.pages.find(p => p.number === sel.page), prev = nodes.find(n => n.order === sel.order - 1);
    const req = `<ul class="aw-req">
        <li class="${lv >= sel.minHeroLevel ? 'ok' : ''}">Hero level ${sel.minHeroLevel} <small>(yours: ${lv})</small></li>
        <li class="${!prev || st.learned.has(prev.id) ? 'ok' : ''}">${prev ? `Node ${prev.order} learned (${esc(awLabel(prev))}) and every node before it` : 'First node: no earlier node'}</li>
        <li class="${owned ? 'ok' : ''}">${owned ? `${esc(nm(d))} is recruited` : `Recruit ${esc(nm(d))} first`}</li></ul>`;
    const nx = st.next, after = nodes.find(n => n.order === sel.order + 1);
    let btn;
    if (info.learned) btn = after ? `<button class="trainb aw-go" id="awNext" data-awnode="${esc(after.id)}" data-awpage="${after.page}">${after.page === page.number ? `Next node ${after.order} →` : `Next node is on page ${after.page} →`}</button>` : '<span class="maxrank">Every node learned</span>';
    else btn = `<button class="trainb" id="awBuy" data-hero="${esc(d.id)}" data-node="${esc(sel.id)}" data-count="${st.count}" ${info.why ? 'aria-disabled="true"' : ''} aria-describedby="awWhy"
        aria-label="Learn node ${sel.order}, ${esc(awLabel(sel))}, for ${fmt(sel.costGold)} Gold. You have ${fmt(info.gold)}.">Learn node · <b class="ic gold">●</b> ${fmt(sel.costGold)}</button>`;
    const why = !info.learned && info.why ? AW_WHY[info.why](info) : '';
    return `<div class="aw-wrap"><img class="gl-bg aw-bg" src="${esc(awPic(AWR.art.backdrop))}" alt="" aria-hidden="true" decoding="async" onerror="this.remove()">
      <div class="gl-top"><div class="aw-who">${S.svg(d.id, 'face', true)}<div><h3 class="hp-h">${esc(nm(d))}: Awakening</h3><small>Level ${lv} · Power ${fmt(heroPower(d))} · <b>${st.count} / ${st.total}</b> nodes learned</small></div></div>
        <span class="gl-gold"><b class="ic gold">●</b> ${fmt(info.gold)} Gold</span></div>
      <p class="aw-sub">Every ordinary node grows one stat by 1%. Nodes 10 and 20 are milestones that change an ability. One path, strictly in order.${owned ? '' : ` <b>${esc(nm(d))} is locked: preview only.</b>`}</p>
      <div class="aw-pages" role="group" aria-label="Awakening pages">${tabs}</div>
      <div class="aw-grid">
        <div class="aw-trail"><p class="aw-pg"><small>Page ${page.number} / ${st.pages.length}</small><b>${esc(page.label)}</b><span>${page.done} / ${page.total} here · ${fmt(page.cost)} Gold for the page</span></p>
          <div class="aw-field"><svg class="aw-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}"/></svg>
          <span class="aw-start" aria-hidden="true">${S.svg(d.id, 'face', true)}</span>
          <ol class="aw-nodes" aria-label="Page ${page.number} nodes, in order">${trail}</ol></div>
          <div class="aw-miles"><small>Awakening milestones</small><ul>${miles}</ul></div></div>
        <div class="gl-detail aw-detail">
          <p class="aw-k">${sel.kind === 'passive' ? 'Passive milestone' : 'Stat node'} · node ${sel.order} of ${st.total}${nx && nx.id === sel.id ? ' · <b>next</b>' : ''}</p>
          <div class="gl-dh"><img src="${esc(awPic(sel.icon))}" alt=""><div><h4>${esc(awLabel(sel))}</h4><p class="gl-kind">Page ${sel.page}, ${esc(pageOf.label)}${sel.kind === 'passive' ? ` · milestone ${sel.order}` : ''}</p></div></div>
          ${body}
          <p class="aw-cost">Cost: <b class="ic gold">●</b> <b>${fmt(sel.costGold)}</b> Gold</p>${req}
          <div class="gl-buy">${btn}<p class="gl-why" id="awWhy" ${why ? 'role="note"' : 'hidden'}>${esc(why)}</p></div>
          <p class="rl-modes">${AW_MODES}</p>
          <p class="hp-note">Earned Gold only. Permanent, no reset, no refunds, nothing sold.</p>
        </div></div></div>`;
  }
  function awFocus(sel) { const b = $('heroTab').querySelector(sel); if (b) b.focus(); return !!b; }
  function buyAwClick(b) {
    if (performance.now() < awLock) return; // a double click spends once
    if (b.dataset.hero !== heroId) return renderHero(); // a panel left over from another hero never spends
    const disk = diskSave(); // another tab spent Gold or learned a node: adopt it and ask again
    if (disk && (disk.gold !== save.gold || JSON.stringify(disk.awakening || null) !== JSON.stringify(save.awakening || null))) { save = disk; renderHero(); return toast('Updated from another tab. Check the node and try again.'); }
    const r = AW.buy(save, b.dataset.hero, b.dataset.node, +b.dataset.count, D);
    if (!r.ok) { renderHero(); const i = r.info || AW.nodeInfo(save, heroId, b.dataset.node, D);
      return toast(r.reason === 'stale' ? 'That screen was out of date. Nothing was spent.' : i && AW_WHY[r.reason] ? AW_WHY[r.reason](i) : 'Can’t learn that node.'); }
    awLock = performance.now() + 400;
    const prev = save; save = r.save;
    if (!P.store(store, save)) { save = prev; renderHero(); return toast('Couldn’t save, so nothing was spent. Free up browser storage and try again.'); }
    renderHero(); // same page, same node selected: it now shows as learned with the new number
    $('rlLive').textContent = ''; $('rlLive').textContent = `Learned node ${r.node.order}: ${awLabel(r.node)}. Spent ${fmt(r.cost)} Gold, ${fmt(save.gold)} left.`;
    toast(`${awLabel(r.node)} learned (−${fmt(r.cost)} Gold).`);
    awFocus('#awNext') || awFocus('.aw-n.on .aw-nb'); // focus stays where the purchase was: the same spot, now "Next node"
  }
  function heroTabHtml(d, lv) {
    if (heroTab === 'skills') return heroSkills(d, lv);
    if (heroTab === 'stats') { const pve = heroPower(d), pvp = heroPower(d, true);
      return `<h3 class="hp-h">Stats at level ${lv}${pve !== pvp ? ' <small class="rl-pve">PvE</small>' : ''}</h3>${statSheet(d, lv)}<p class="hp-note">Power ${fmt(pve)}: a rough sum of health, damage, defenses and skill levels, for comparing heroes. Fights are decided by the battle, not this number.</p>
        ${pve !== pvp ? `<p class="hp-note">PvE numbers: these include ${esc(nm(d))}’s class relics (Story and the Rift), skin bonus and Awakening (Story, the Rift and Outworld). In Arena and Armies they’re off (Power there: ${fmt(pvp)}). Signature relics aren’t counted in Power; learned Awakening passives add a display-only +6% / +10% to PvE Power.</p>` : ''}`; }
    if (heroTab === 'awaken') return heroAwakenTab(d, lv);
    if (heroTab === 'relic') return heroRelicTab(d, lv);
    if (heroTab === 'skins') return heroSkinTab(d, lv);
    if (heroTab === 'gear') return heroGearTab(d);
    if (heroTab === 'glyphs') return heroGlyphTab(d, lv);
    const t = HTABS.find(x => x[0] === heroTab);
    return `<div class="hp-plan"><span class="soon">Planned</span><h3 class="hp-h">${t[1]}</h3><p>${t[2]}</p><p class="hp-note">Nothing here is for sale. Every upgrade comes from playing.</p></div>`;
  }
  // Painted backdrop behind the hero on their own page. Decorative only; if the file is missing the
  // stage's gradient shows instead.
  const stageBg = id => { const u = window.HU_STAGES && HU_STAGES.stageUrl(id);
    return u ? `<img class="hp-bg" src="${esc(u)}" alt="" aria-hidden="true" decoding="async" draggable="false">` : ''; };
  function renderHero() {
    const d = heroDef(heroId); if (!d) return;
    const pr = P.heroProgress(save, d.id), need = pr.level >= D.levels.max ? 0 : D.levels.xpToNext(pr.level), rc = roleOf(d.role);
    const gs = gearSlots(d), so = SF.heroSoul(save, d.id);
    $('heroTabs').innerHTML = HTABS.map(([k, label, plan]) => `<button role="tab" data-htab="${k}" aria-selected="${k === heroTab}" class="${k === heroTab ? 'on' : ''}${plan ? ' plan' : ''}">${label}${plan ? '<i>soon</i>' : ''}</button>`).join('');
    $('heroTab').innerHTML = heroTabHtml(d, pr.level);
    $('heroTab').closest('.hp-body').classList.toggle('aw', heroTab === 'awaken'); // Awakening uses the full width
    $('heroShow').innerHTML = `<h2 class="ribbon hp-name" id="hName">${esc(nm(d))}</h2>
      <div class="hp-gear"><div class="gcol">${gs.left}</div>
        <div class="hp-stage" style="--rc:${rc.color};--pc:${prestigeColor(gs.g.prestige)}">${stageBg(d.id)}${S.svg(d.id)}<span class="hp-shadow"></span></div>
        <div class="gcol">${gs.right}</div></div>
      <div class="hp-rank">${soulStars(so.star)}${prestigeTag(gs.g.prestige)}</div>
      <div class="hp-soul">${shardBar(d.id, 'wide')}${so.next ? `<button class="starup${so.ready ? ' ready' : ''}" id="hStarUp" data-seq="${SF.soulsOf(save, D).seq}" ${so.ready ? '' : 'aria-disabled="true"'} aria-describedby="hStarWhy">${so.owned ? `Star Up → ${so.nextStar}★` : 'Unlock'} · ${fmt(so.next)} shards</button>` : '<span class="maxrank">Maximum Soul Stars</span>'}
        <small id="hStarWhy">${so.next ? (so.ready ? `Spends ${fmt(so.next)} of ${esc(nm(d))}’s ${fmt(so.shards)} Soul Shards. Prestige and gear stay the same.` : `Needs ${fmt(so.next - so.shards)} more ${esc(nm(d))} Soul Shards. Pull them in the Soulforge.`) : 'Extra shards are kept.'}</small></div>
      <div class="hp-under"><span class="role" style="--rc:${rc.color}">${rc.icon} ${esc(d.role)}</span>
        <button class="hp-try" id="hTry" ${S.PIC[d.id] && (S.PIC[d.id].poses || S.PIC[d.id].parts) ? '' : 'disabled'}>▶ Attack</button>${S.PIC[d.id] && S.PIC[d.id].poses && S.PIC[d.id].poses.hurt ? '<button class="hp-try hp-hit" id="hHit" title="Preview the hurt frame">▶ Hit</button>' : ''}</div>
      <div class="hp-stats"><div class="hp-lv"><b>Level ${pr.level}</b><span class="xpbar" title="XP ${pr.xp}/${need || 'max'}"><i style="width:${need ? Math.round(100 * pr.xp / need) : 100}%"></i></span><small>${need ? `${fmt(pr.xp)} / ${fmt(need)} XP · earn XP in fights` : 'Max level'}</small>${heroTrain(d, pr)}</div>
        <div class="hp-pow">⚔<b>${fmt(heroPower(d))}</b><small>Power</small></div></div>`;
    const bg = $('heroShow').querySelector('.hp-bg'); if (bg) bg.addEventListener('error', () => bg.remove());
    $('heroStrip').innerHTML = heroOrder().map(id => `<button class="hs-face${id === heroId ? ' on' : ''}${SF.owns(save, id, D) ? '' : ' locked'}" data-hero="${esc(id)}" aria-label="${esc(nm(heroDef(id)))}"${id === heroId ? ' aria-current="true"' : ''}>${S.svg(id, 'face', true)}<b>${P.heroProgress(save, id).level}</b></button>`).join('');
    $('heroShow').querySelectorAll('.pose').forEach(i => { if (i.decode) i.decode().catch(() => {}); });
    const cur = $('heroStrip').querySelector('.on'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  // Hero Training Marks: one purchase = one level, through the normal XP path (P.trainHero)
  function heroTrain(d, pr) {
    const cost = P.heroTrainCost(pr.level, D), have = P.marksOf(save).hero;
    return `<span class="hp-train">${markIcon('hero')}<span class="mk-bal" title="${esc(markName('hero'))}: earned from Quests, spent on Hero levels">${esc(markName('hero'))}: <b>${have}</b></span>
      ${cost == null ? '<em>Max level</em>' : `<button class="trainb" id="hTrain" ${have < cost ? 'aria-disabled="true"' : ''} aria-label="Train ${esc(nm(d))} to level ${pr.level + 1} for ${cost} ${esc(markName('hero'))}. You have ${have}.">Train → Lv ${pr.level + 1} · ${cost}${markIcon('hero')}</button>`}</span>`;
  }
  function openHero(id) { heroId = id; show('hero'); renderHero(); }
  function stepHero(dir) { const o = heroOrder(), i = o.indexOf(heroId); heroId = o[(i + dir + o.length) % o.length]; renderHero(); }
  $('navHeroes').addEventListener('click', () => { show('heroes'); renderHeroes(); });

  // ---- Soulforge: Pull Charges -> random Soul Shards; shards -> Unlock / Star Up. Rules: soulforge.js. ----------
  // Every spend is one save transition (SF.pull / SF.starUp), stored before anything animates. A request carries the
  // souls.seq the screen showed; the stored save is reread first, so a second tab or a double tap can't pay twice.
  let sfBusy = false, sfAnim = null;
  const cryptoRng = () => { const c = window.crypto; if (!c || !c.getRandomValues) return Math.random(); const a = new Uint32Array(1); c.getRandomValues(a); return a[0] / 4294967296; };
  const chargeIcon = cls => `<img class="${cls || 'chg'}" src="${esc(sfPic('charge'))}" alt="">`;
  const chargeLine = c => c && c.gained ? ` · <b class="r-chg">${chargeIcon()}+${c.gained} Pull Charge${c.gained === 1 ? '' : 's'}</b>` : c ? ` · <span class="r-chg">repeat wins ${c.repeat}/${c.per} toward a Pull Charge</span>` : '';
  // the whole stored save, with the same load-time repairs as startup; null when storage can't be read
  function diskSave() {
    if (!store) return null;
    try { let s = P.load(store); s = SC.normalize(s, Date.now(), D); return OW.normalize(AM.normalize(AR.normalize(Q.normalize(s, D)))); } catch (e) { return null; }
  }
  // Another tab changed the souls block since this screen drew: adopt the stored save and refuse this request.
  function sfFresh() {
    const disk = diskSave(); if (!disk) return true;
    if (SF.soulsOf(disk, D).seq === SF.soulsOf(save, D).seq && SF.soulsOf(disk, D).charges === SF.soulsOf(save, D).charges) return true;
    save = disk; return false;
  }
  function sfWhyNot(n) {
    const s = SF.soulsOf(save, D);
    if (sfBusy) return 'Working…';
    if (!SF.eligible(save, D).length) return 'Every hero is at max Soul Stars: nothing left to pull for.';
    if (s.charges < n) return `Needs ${n} Pull Charge${n === 1 ? '' : 's'}; you have ${s.charges}. Win Story missions to earn more.`;
    return '';
  }
  function renderSoulforge() {
    const s = SF.soulsOf(save, D), pool = SF.eligible(save, D), od = SF.odds(), per = SR.previewTuning.pullChargeSources;
    $('sfBal').innerHTML = `${chargeIcon('sf-chg')}<span><b>${fmt(s.charges)}</b> Pull Charge${s.charges === 1 ? '' : 's'}</span>`;
    $('sfPulls').innerHTML = SR.previewTuning.pullCounts.map(n => { const why = sfWhyNot(n);
      return `<button class="sf-pull${n > 1 ? ' ten' : ''}" data-pull="${n}" data-seq="${s.seq}" ${why ? 'aria-disabled="true"' : ''} aria-describedby="sfWhy">
        <b>Pull ${n}</b><span>${chargeIcon()}${n}</span></button>`; }).join('');
    const whys = SR.previewTuning.pullCounts.map(n => sfWhyNot(n)).filter(Boolean);
    $('sfWhy').textContent = whys.length ? whys[0] : `Pull 10 is ten separate pulls. Repeats are normal; nothing is guaranteed.`;
    // results: the last committed batch, straight from the save, so a reload shows the same thing
    const L = s.last;
    $('sfResults').innerHTML = !L ? '<p class="sf-empty">No pulls yet. Your results will stay here until your next pull.</p>'
      : `<p class="sf-sub">Pull ${L.count}: ${L.pulls.reduce((a, p) => a + p.amount, 0)} shards</p>
        <ol class="sf-pullrow">${L.pulls.map(p => { const d = heroDef(p.id);
          return `<li class="sf-res" title="${esc(nm(d))}: +${p.amount}">${S.svg(p.id, 'face', true)}<b>+${p.amount}</b><span>${esc(nm(d))}</span></li>`; }).join('')}</ol>
        <ul class="sf-totals">${L.totals.map(t => { const h = SF.heroSoul(save, t.id, D);
          return `<li><button class="sf-hero" data-hero="${esc(t.id)}">${S.svg(t.id, 'face', true)}<span class="sf-ht"><b>${esc(nm(heroDef(t.id)))}</b> +${t.gained}${h.owned ? ` · ${h.star}★` : ' · locked'}</span>${shardBar(t.id)}${h.ready ? `<span class="hc-ready">${h.owned ? 'Star Up ready' : 'Ready to unlock'}</span>` : ''}</button></li>`; }).join('')}</ul>`;
    $('sfEarn').innerHTML = `<ul class="sf-earnlist">
        <li>${chargeIcon()}<span><b>+${per.perFirstStoryClear}</b> for the first win on each Story mission, at any star rating.</span></li>
        <li>${chargeIcon()}<span><b>+${per.repeatChargeAmount}</b> for every ${per.repeatVictoriesPerCharge} repeat Story wins. Auto Finish runs count.</span></li>
      </ul>
      <p class="sf-prog">Repeat wins toward the next charge: <b>${s.repeat} / ${per.repeatVictoriesPerCharge}</b></p>
      <span class="sbar-b" role="progressbar" aria-label="Repeat wins toward the next charge" aria-valuemin="0" aria-valuemax="${per.repeatVictoriesPerCharge}" aria-valuenow="${s.repeat}"><i style="width:${Math.round(100 * s.repeat / per.repeatVictoriesPerCharge)}%"></i></span>
      <p class="sf-sub">Losses pay nothing. Charges are never sold.</p>
      <button class="sf-go" id="sfStory">Go to Story</button>`;
    $('sfOdds').innerHTML = `<table class="sf-odds-t"><thead><tr><th scope="col">Shards per pull</th><th scope="col">Chance</th></tr></thead><tbody>
      ${od.buckets.map(b => `<tr><td>${b.min === b.max ? b.min : `${b.min}–${b.max}`}</td><td>${+(b.chance * 100).toFixed(2)}%</td></tr>`).join('')}</tbody></table>
      <p class="sf-sub">Average ${od.expected.toFixed(2)} shards per pull. The hero is picked evenly from the ${pool.length} below${pool.length ? ` (${+(100 / pool.length).toFixed(2)}% each)` : ''}, owned or locked. Heroes at ${SF.maxStars()}★ leave the pool. Never Pals, gear or gold.</p>
      <div class="sf-pool">${pool.map(id => `<span class="sf-pf${SF.owns(save, id, D) ? '' : ' locked'}" title="${esc(nm(heroDef(id)))}${SF.owns(save, id, D) ? '' : ' (locked)'}">${S.svg(id, 'face', true)}</span>`).join('') || '<p class="sf-empty">No eligible heroes.</p>'}</div>`;
    $('sfRoster').innerHTML = `<ul class="sf-roslist">${D.heroes.filter(h => SF.selectable(D).includes(h)).map(d => { const h = SF.heroSoul(save, d.id, D);
        return `<li><button class="sf-hero" data-hero="${esc(d.id)}">${S.svg(d.id, 'face', true)}<span class="sf-ht"><b>${esc(nm(d))}</b>${h.owned ? soulStars(h.star) : '<span class="stars-row locked">Locked</span>'}</span>${shardBar(d.id)}${h.ready ? `<span class="hc-ready">${h.owned ? 'Star Up ready' : 'Ready to unlock'}</span>` : ''}</button></li>`; }).join('')}</ul>
      <button class="sf-go" id="sfHeroes">Open Heroes</button>`;
  }
  function sfBadge() {
    const s = SF.soulsOf(save, D), ready = SF.selectable(D).some(h => SF.heroSoul(save, h.id, D).ready), n = s.charges;
    $('sfBadge').hidden = !(n || ready); $('sfBadge').textContent = n || '!';
    $('goSoul').setAttribute('aria-label', `Soulforge${n ? `, ${n} Pull Charge${n === 1 ? '' : 's'}` : ''}${ready ? ', a hero is ready to unlock or star up' : ''}`);
  }
  function openSoulforge() {
    const bg = $('sfBg'); if (!bg.getAttribute('src')) bg.src = sfPic('backdrop');
    show('soulforge'); renderSoulforge(); $('sfBack').focus({ preventScroll: true });
  }
  // Reveal: cosmetic only. The result is already saved; Skip (or reduced motion) just shows it at once.
  function sfReveal(res) {
    const box = $('sfReveal'), reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { box.hidden = true; return; }
    clearTimeout(sfAnim);
    box.innerHTML = `<div class="sf-rv">${res.pulls.map((p, i) => `<span class="sf-rc" style="--i:${i}">${S.svg(p.id, 'face', true)}<b>+${p.amount}</b></span>`).join('')}</div><button class="sf-skip" id="sfSkip">Skip</button>`;
    box.hidden = false; $('sfSkip').focus({ preventScroll: true });
    sfAnim = setTimeout(sfHideReveal, 900 + 140 * res.pulls.length);
  }
  function sfHideReveal() { clearTimeout(sfAnim); const box = $('sfReveal'); if (!box.hidden) { box.hidden = true; const b = $('sfPulls').querySelector('.sf-pull'); if (b && !$('soulforge').hidden) b.focus({ preventScroll: true }); } }
  function doPull(btn) {
    const n = +btn.dataset.pull, seq = +btn.dataset.seq;
    if (sfBusy) return;
    const why = sfWhyNot(n); if (why) { renderSoulforge(); return toast(why); }
    sfBusy = true;
    try {
      if (!sfFresh()) { renderSoulforge(); sfBadge(); return toast('Updated from another tab. Check your balance and try again.'); }
      const r = SF.pull(save, n, cryptoRng, { expectSeq: seq, data: D });
      if (!r.ok) { renderSoulforge(); return toast(r.reason === 'stale' ? 'That screen was out of date. Nothing was spent.' : r.reason === 'charges' ? 'Not enough Pull Charges.' : r.reason === 'empty-pool' ? 'No hero can take shards right now.' : 'Can’t pull right now.'); }
      save = r.save; P.store(store, save); // committed before anything moves
      sfBusy = false; renderSoulforge(); sfBadge(); sfReveal(r.result);
    } finally { sfBusy = false; }
  }
  $('goSoul').addEventListener('click', openSoulforge);

  // ---------------- Town Merchant (merchant.js): earned currency only, new stock at 00:00 UTC ----------------
  // The day's board is minted on the first open of a UTC day and stored; after that only funds and caps update.
  const mcPic = src => (src && window.HU_MERCHANT_PICS && HU_MERCHANT_PICS[src]) || src;
  let mcSel = { stall: 'supplies' }, mcQuote = null, mcLock = 0, mcTimer = null, mcErr = null;
  const MC_CUR = {
    gold: { name: 'Gold', src: 'Gold comes from Story wins.', icon: () => '<b class="ic gold mc-ci">●</b>' },
    heroMarks: { name: () => markName('hero'), src: 'Hero Training Marks come from Quests.', icon: () => markIcon('hero') },
    palMarks: { name: () => markName('pal'), src: 'Pal Training Marks come from Quests.', icon: () => markIcon('pal') },
    veilstones: { name: 'Veilstones', src: 'Veilstones come from Outworld boss wins.', icon: () => veil('mc-ci vs-i') },
  };
  const curName = c => { const x = MC_CUR[c]; return typeof x.name === 'function' ? x.name() : x.name; };
  const MC_REWARD = { energy: 'Story Energy', skillPoints: 'Skill Points', heroMarks: () => markName('hero'), palMarks: () => markName('pal') };
  const rewardName = k => { const x = MC_REWARD[k]; return typeof x === 'function' ? x() : x; };
  const hms = ms => { const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s2 = t % 60; return [h, m, s2].map(x => String(x).padStart(2, '0')).join(':'); };
  // Adopt the latest stored save, then mint today's board if this is the first open of the UTC day. A failed write keeps
  // showing the board but says so: nothing can be bought until it saves.
  function mcBoard() {
    const base = diskSave() || save, r = MC.open(base, Date.now(), { data: D });
    if (!r.ok) { mcErr = 'The device clock can’t be read, so no stock is shown. Nothing was changed.'; return null; }
    if (r.changed) { if (!P.store(store, r.save)) { mcErr = 'Couldn’t save today’s stock. Free up browser storage, then reopen the Merchant.'; save = r.save; return r.board; } mcQuote = null; }
    mcErr = null; save = r.save; return r.board;
  }
  function openMerchant() {
    pgCtx = null; running = false; mcQuote = null;
    const bg = $('mcBg'); if (!bg.getAttribute('src')) bg.src = mcPic(MC.RULES.art.backdrop);
    $('mcCrest').src = mcPic(MC.RULES.art.townIcon);
    show('merchant'); renderMerchant(); $('mcBack').focus({ preventScroll: true });
    clearInterval(mcTimer); mcTimer = setInterval(mcTick, 1000);
  }
  function mcTick() {
    if ($('merchant').hidden) { clearInterval(mcTimer); mcTimer = null; return; }
    const st = MC.stateOf(save), key = MC.dayKey(Date.now());
    if (st && st.day && key && key > st.day.key) { renderMerchant(); toast('New stock is in. Anything you hadn’t confirmed was not bought.'); return; }
    mcClock();
  }
  function mcClock() {
    const ms = MC.msToRollover(Date.now()), st = MC.stateOf(save), back = st && st.day && MC.dayKey(Date.now()) < st.day.key;
    $('mcClock').innerHTML = ms == null ? '<small>New stock</small><b>—</b><span>Clock unavailable</span>'
      : `<small>${back ? 'Clock set back: today’s stock stays' : 'New stock in'}</small><b>${hms(ms)}</b><span>00:00 UTC daily</span>`;
    $('mcClock').setAttribute('aria-label', ms == null ? 'New stock time unavailable' : `New stock in ${hms(ms)}, at 00:00 UTC`);
  }
  function mcWhy(i) {
    const L = i.listing, cn = curName(i.currency), q = L.reward ? L.reward.quantity : 1, rm = i.rooms;
    switch (i.why) {
      case 'sold': return i.gear ? 'Sold out: you bought this one today.' : 'Sold out today. New stock at 00:00 UTC.';
      case 'gear-limit': return 'Daily gear limit reached: 1 gear purchase a day.';
      case 'energy-cap': return `Merchant Energy is capped at ${MC.RULES.supplies.maxEnergyFromMerchantPerDay} a day (${i.capLeft} left today), so +${q} won’t fit.`;
      case 'energy-room': return `Energy is ${fmt(rm.energy)} / ${fmt(rm.energyCap)}: no room for +${q}.`;
      case 'sp-room': return `Skill Points are ${rm.sp} / ${rm.spCap}: no room for +${q}. Spend some on the hero pages first.`;
      case 'no-funds': return `Needs ${fmt(i.cost)} ${cn}; you have ${fmt(i.balance)}. ${MC_CUR[i.currency].src}`;
      case 'no-outworld': return 'Veilstones aren’t available in this build.';
      case 'bad-balance': return `Your ${cn} balance can’t be read, so nothing can be spent.`;
      case 'unsupported': case 'mismatch': return 'This listing no longer matches this version of the game, so it can’t be bought. Nothing is charged.';
      default: return '';
    }
  }
  const mcEffect = L => L.reward ? `+${fmt(L.reward.quantity)} ${rewardName(L.reward.kind)}` : `${L.className} · ${L.rarity}`;
  function mcCard(board, L, gear) {
    const offer = gear ? 'qm:' + L.sku : L.offer, i = MC.offerInfo(save, board, offer, Date.now(), { data: D });
    const icon = gear ? gearPic(L.icon) : mcPic(L.asset), on = mcQuote && mcQuote.offer === offer;
    const state = i.why === 'sold' ? 'sold' : i.why === 'gear-limit' ? 'limit' : i.why ? 'blocked' : 'ok';
    const price = `${fmt(L.tender.price)} ${MC_CUR[L.tender.currency].icon()} <span>${esc(curName(L.tender.currency))}</span>`;
    const btn = state === 'sold' ? `<span class="mc-btn sold" aria-hidden="true">Sold out · ${price}</span>`
      : `<button class="mc-btn${state === 'ok' ? '' : ' no'}" data-mcbuy="${esc(offer)}" ${state === 'ok' ? '' : 'aria-disabled="true"'} aria-describedby="mcw-${esc(offer.replace(/[^a-z0-9]/gi, '-'))}">Buy · ${price}</button>`;
    return `<article class="mc-card ${state}${on ? ' on' : ''}" aria-label="${esc(L.name)}: ${esc(mcEffect(L))} for ${fmt(L.tender.price)} ${esc(curName(L.tender.currency))}${state === 'sold' ? ', sold out' : ''}">
      <div class="mc-ct"><img class="mc-ic${gear ? ' gear' : ''}" src="${esc(icon)}" alt="" draggable="false"><div><h3>${esc(L.name)}</h3>
        <p class="mc-eff">${esc(mcEffect(L))}</p><p class="mc-k">${gear ? `${esc(L.className)} ${esc(D.gear.slots.find(x => x.id === L.slot).name)} · 1 piece for your bag` : 'Granted immediately'}</p></div></div>
      ${btn}<p class="mc-why" id="mcw-${esc(offer.replace(/[^a-z0-9]/gi, '-'))}">${esc(mcWhy(i))}</p></article>`;
  }
  function renderMerchant() {
    const board = mcBoard(), now = Date.now(), w = MC.wallet(save), rm = MC.rooms(save, now, D);
    mcClock();
    $('mcWallet').innerHTML = Object.keys(w).map(c => `<span class="mc-coin">${MC_CUR[c].icon()}<small>${esc(curName(c))}</small><b>${fmt(w[c])}</b></span>`).join('')
      + `<span class="mc-coin mc-room"><small>Story Energy</small><b>${fmt(rm.energy)} / ${fmt(rm.energyCap)}</b></span><span class="mc-coin mc-room"><small>Skill Points</small><b>${rm.sp} / ${rm.spCap}</b></span>`;
    for (const t of document.querySelectorAll('.mc-tab')) { const on = t.dataset.stall === mcSel.stall; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; t.classList.toggle('on', on); }
    $('mcPanel').setAttribute('aria-labelledby', mcSel.stall === 'supplies' ? 'mcTabSup' : 'mcTabQm');
    const Q = MC.RULES.quartermaster, E = MC.RULES.supplies.maxEnergyFromMerchantPerDay;
    if (!board) { $('mcPanel').innerHTML = `<p class="mc-empty">${esc(mcErr)}</p>`; $('mcRule').textContent = ''; $('mcConfirm').hidden = true; return; }
    const left = board.gearBought ? 0 : Q.maxGearPurchasesPerDay;
    $('mcRule').textContent = mcSel.stall === 'supplies' ? `One purchase per listed offer. Merchant Energy today: ${board.energy || 0} / ${E}.` : `1 gear purchase allowed per day. Remaining today: ${left}.`;
    const err = mcErr ? `<p class="mc-empty warn">${esc(mcErr)}</p>` : '';
    if (mcSel.stall === 'supplies') $('mcPanel').innerHTML = err + `<div class="mc-grid">${board.supplies.map(L => mcCard(board, L, false)).join('')}</div>`;
    else $('mcPanel').innerHTML = err + (board.gear.length ? `<div class="mc-grid">${board.gear.map(L => mcCard(board, L, true)).join('')}</div>`
      : `<div class="mc-empty"><b>Nothing on the Quartermaster’s shelf today.</b><p>${esc(board.gearEmpty ? board.gearEmpty.text : '')}</p><p class="mc-k">Stock is set when the day’s board opens, so a mission you clear now shows up from the next 00:00 UTC.</p></div>`);
    $('mcNotes').innerHTML = mcSel.stall === 'supplies'
      ? '<p><b>Boosts apply immediately</b>No paid refreshes. Sold items return only if they’re stocked again on another day.</p><p><b>Earned currency only</b>Gold comes from Story, Marks from Quests, Veilstones from Outworld. Nothing here pays Gold or Veilstones back.</p>'
      : `<p><b>Story gear stays the main source</b>The Quartermaster only stocks ${esc(D.gear.rarity[0].name)} and ${esc(D.gear.rarity[Q.maxGearTier - 1].name)} class pieces that Story missions you’ve cleared already drop, for classes you have a hero of. Pieces go to your bag; equip them on the hero page as usual.</p><p><b>Earned currency only</b>Gold comes from Story. Gear can’t be sold back.</p>`;
    mcConfirmRender(board);
  }
  // The checkout review: exactly what will be spent and received, from this board's revision. Compact on purpose.
  function mcConfirmRender(board) {
    const box = $('mcConfirm');
    if (!mcQuote || !board || mcQuote.rev !== board.rev) { box.hidden = true; box.innerHTML = ''; mcQuote = null; return; }
    const i = MC.offerInfo(save, board, mcQuote.offer, Date.now(), { data: D }), L = i.listing, cn = curName(i.currency), rm = i.rooms;
    let gets = '';
    if (i.gear) gets = `<li><span>You get</span><b>1 × ${esc(L.rarity)} ${esc(L.name)}</b><small>${esc(L.className)} only · into your bag</small></li>`;
    else { const k = L.reward.kind, q = L.reward.quantity;
      const now2 = k === 'energy' ? [rm.energy, rm.energyCap] : k === 'skillPoints' ? [rm.sp, rm.spCap] : [P.marksOf(save)[k === 'heroMarks' ? 'hero' : 'pal'], null];
      gets = `<li><span>You get</span><b>+${fmt(q)} ${esc(rewardName(k))}</b><small>${fmt(now2[0])} → ${fmt(now2[0] + q)}${now2[1] ? ` of ${fmt(now2[1])}` : ''}</small></li>`; }
    box.hidden = false;
    box.innerHTML = `<h3 id="mcConfH">Confirm: ${esc(L.name)}</h3>
      <ul class="mc-q"><li><span>Stall</span><b>${mcQuote.stall === 'supplies' ? 'Town Supplies' : 'Quartermaster'}</b><small>Stock for ${esc(board.key)} (UTC)</small></li>${gets}
        <li><span>You pay</span><b>${fmt(i.cost)} ${MC_CUR[i.currency].icon()} ${esc(cn)}</b><small>${i.balance == null ? '—' : `${fmt(i.balance)} → ${fmt(i.after)}`} · ${esc(MC_CUR[i.currency].src)}</small></li></ul>
      ${i.why ? `<p class="mc-why bad">${esc(mcWhy(i))}</p>` : ''}
      <div class="mc-qb"><button class="ar-btn main" id="mcOk" ${i.why ? 'disabled' : ''}>Confirm · ${fmt(i.cost)} ${esc(cn)}</button><button class="ar-btn ghost" id="mcNo">Cancel</button></div>`;
  }
  function mcPick(offer) {
    const board = mcBoard(); if (!board) return renderMerchant();
    const i = MC.offerInfo(save, board, offer, Date.now(), { data: D });
    if (!i) { renderMerchant(); return toast('That offer changed. Here is the current stock.'); }
    if (i.why) { renderMerchant(); return toast(mcWhy(i)); } // low funds, no room or capped: said before any confirmation
    mcQuote = MC.quoteFor(board, offer); renderMerchant();
    $('mcConfirm').focus({ preventScroll: false }); $('mcConfirm').scrollIntoView({ block: 'nearest' });
  }
  const MC_FAIL = { stale: 'That offer changed since you opened it. Here is the current stock; nothing was spent.', 'new-day': 'New stock arrived at 00:00 UTC. Nothing was spent.',
    tender: 'That currency isn’t accepted here. Nothing was spent.', amount: 'That amount isn’t valid. Nothing was spent.', clock: 'The device clock can’t be read. Nothing was spent.' };
  function mcConfirmBuy() {
    if (performance.now() < mcLock || !mcQuote) return; // a double click spends once
    mcLock = performance.now() + 600;
    const q = mcQuote, now = Date.now(), base = diskSave() || save; // the latest stored save: another tab may have spent
    const o = MC.open(base, now, { data: D });
    if (!o.ok || o.changed) { mcQuote = null; if (o.ok && P.store(store, o.save)) save = o.save; renderMerchant(); return toast(MC_FAIL[o.ok ? 'new-day' : 'clock']); }
    const r = MC.buy(base, q, now, { data: D });
    if (!r.ok) { save = base; mcQuote = null; renderMerchant(); return toast(MC_FAIL[r.reason] || (r.info ? mcWhy(r.info) : 'Can’t buy that. Nothing was spent.')); }
    if (!P.store(store, r.save)) { save = base; renderMerchant(); return toast('Couldn’t save, so nothing was spent and nothing was added. Free up browser storage and try again.'); }
    save = r.save; mcQuote = null; renderMerchant();
    const got = r.granted.item ? `1 ${itemName(r.granted.item)} (in your bag)` : `+${fmt(r.granted.quantity)} ${rewardName(r.granted.kind)}`;
    $('mcLive').textContent = ''; $('mcLive').textContent = `Bought ${r.listing.name}: ${got}. Spent ${fmt(r.cost)} ${curName(r.currency)}, ${fmt(MC.balanceOf(save, r.currency))} left.`;
    toast(`${r.listing.name}: ${got} (−${fmt(r.cost)} ${curName(r.currency)}).`);
    const card = document.querySelector(`[data-mcbuy="${CSS.escape(q.offer)}"]`) || document.querySelector('.mc-card .mc-btn:not(.sold)');
    (card || $('mcTabSup')).focus({ preventScroll: true });
  }
  $('goMerchant').addEventListener('click', openMerchant);
  $('mcBack').addEventListener('click', () => { clearInterval(mcTimer); mcTimer = null; goHub(); });
  $('merchant').addEventListener('click', e => {
    const t = e.target.closest('.mc-tab'); if (t) { mcSel.stall = t.dataset.stall; mcQuote = null; renderMerchant(); return $(t.id).focus(); }
    const b = e.target.closest('[data-mcbuy]'); if (b) return mcPick(b.dataset.mcbuy);
    if (e.target.closest('#mcOk')) return mcConfirmBuy();
    if (e.target.closest('#mcNo')) { const off = mcQuote && mcQuote.offer; mcQuote = null; renderMerchant(); const c = off && document.querySelector(`[data-mcbuy="${CSS.escape(off)}"]`); return c && c.focus(); }
  });
  document.addEventListener('keydown', e => { // Esc = Back to Town from anywhere on the Merchant screen (a confirm closes first)
    if (e.key !== 'Escape' || $('merchant').hidden || e.defaultPrevented) return;
    e.preventDefault(); clearInterval(mcTimer); mcTimer = null; goHub();
  });
  $('merchant').addEventListener('keydown', e => {
    const t = e.target.closest && e.target.closest('.mc-tab');
    if (t && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); mcSel.stall = mcSel.stall === 'supplies' ? 'quartermaster' : 'supplies'; mcQuote = null; renderMerchant(); $(mcSel.stall === 'supplies' ? 'mcTabSup' : 'mcTabQm').focus(); return; }
    if (e.key === 'Escape' && mcQuote) { e.preventDefault(); e.stopPropagation(); const off = mcQuote.offer; mcQuote = null; renderMerchant(); const c = document.querySelector(`[data-mcbuy="${CSS.escape(off)}"]`); if (c) c.focus(); return; }
  });

  // ---------------- Guild Hall + Pet Hub (guild.js): phase 1, no guild backend ----------------
  // Town -> Guild -> Pet Hub. Each step adds one browser-history entry, so the browser's Back button walks the same
  // path back (Pet Hub -> Guild -> Town). Browsing never writes the save; only a confirmed Pal training does.
  const gdPic = src => (src && window.HU_GUILD_PICS && HU_GUILD_PICS[src]) || src;
  let phSel = null, phQuote = null, phTimer = 0, phLock = 0;
  const onGuildScreen = () => !$('guild').hidden || !$('pethub').hidden || !$('paltrails').hidden || !$('expeditions').hidden;
  // History entries carry this page load's id: after a reload the old entries are ignored (they act like Town), so
  // Back never jumps into a screen from before the reload. A reload always starts on Town.
  const GH_SID = Math.random().toString(36).slice(2);
  const ghAt = st => (st && st.sid === GH_SID && st.hu) || null;
  if (history.state && history.state.hu) history.replaceState(null, '');
  function openGuild(fromHistory, focusRoute) {
    phStop(); exStop();
    const G = GH.RULES, me = GH.identity();
    $('gdBg').src = gdPic(G.guild.landscape); $('gdCrest').src = gdPic(me.crest); $('gdLedger').src = gdPic(G.extras.dailyLedgerIcon);
    $('gdTitle').textContent = me.title; $('gdSub').textContent = `${me.title} / ${me.subtitle}: no guild joined yet`;
    $('gdList').innerHTML = GH.destinations().map(d => `<li class="gd-dest ${d.status}">
        ${d.icon ? `<img src="${esc(gdPic(d.icon))}" alt="" onerror="this.remove()">` : ''}<div class="gd-dt"><h4>${esc(d.title)}</h4><p>${esc(d.caption)}</p></div>
        ${d.route ? `<button class="gd-go" data-gdroute="${esc(d.route)}" aria-label="Open ${esc(d.title)}">Open ${esc(d.title)} ›</button>`
          : `<span class="gd-planned" aria-label="${esc(d.title)}: planned, not built yet">Planned</span>`}</li>`).join('');
    show('guild');
    if (!fromHistory && ghAt(history.state) !== 'guild') history.pushState({ hu: 'guild', sid: GH_SID }, '');
    const go = $('gdList').querySelector(`[data-gdroute="${focusRoute || 'pethub'}"]`) || $('gdList').querySelector('[data-gdroute]'); (go || $('gdBack')).focus({ preventScroll: true });
  }
  function openPetHub(fromHistory, focusArea) {
    const pet = GH.destinations().find(d => d.route === 'pethub');
    const sc = GH.scene();
    $('phBg').src = gdPic(sc ? sc.art : pet.backdrop); $('phIcon').src = gdPic(pet.icon);
    phScene(sc);
    if (!phSel || !D.pals.some(p => p.id === phSel)) phSel = D.pals.some(p => p.id === save.lastPal) ? save.lastPal : D.pals[0].id;
    phQuote = null; show('pethub'); renderPetHub();
    if (!fromHistory) history.pushState({ hu: 'pethub', sid: GH_SID }, '');
    // Coming back from an area (Pal Trails): focus its visible label; otherwise the current Pal.
    const fa = focusArea ? [...$('pethub').querySelectorAll(`[data-pharea="${focusArea}"]`)].find(x => x.offsetParent) : null;
    const pb = $('phPals').querySelector(`[data-phpal="${phSel}"]`);
    if (fa) fa.focus(); else if (pb) pb.focus({ preventScroll: true });
  }
  // Pet Hub interior: the clean scene with its landmark labels laid over it (same aspect-ratio box, so they stay on
  // their landmarks). Pal Yard is the Pal screen below; the other spots are reserved art, shown as Later, with no action.
  // On small screens the labels move into a list under the full scene instead of shrinking into tiny hotspots.
  function phScene(sc) {
    const fr = $('phFrame'); fr.hidden = !sc; $('phLegend').hidden = !sc; if (!sc) return;
    fr.style.aspectRatio = `${sc.w} / ${sc.h}`;
    const art = $('phSceneArt'), src = gdPic(sc.art); if (art.getAttribute('src') !== src) { fr.classList.remove('ph-noart'); art.src = src; }
    const tag = a => a.open ? '' : `<span class="ph-later">${esc(a.statusText)}</span>`;
    const item = (a, cls, style) => a.open
      ? `<button type="button" class="${cls} open" ${a.route === 'yard' ? 'data-phyard' : `data-pharea="${esc(a.route)}"`} style="--accent:${a.accent}${style}" aria-label="${esc(a.label)}: ${a.route === 'yard' ? 'your Pals, training and reaction previews' : 'co-op trail preview'}"><i aria-hidden="true"></i>${esc(a.label)}${a.route === 'yard' ? '' : '<span class="ph-later ph-new">Preview</span>'}</button>`
      : `<span class="${cls} later" style="--accent:${a.accent}${style}" role="note" aria-label="${esc(a.label)}: later, not built yet"><i aria-hidden="true"></i>${esc(a.label)}${tag(a)}</span>`;
    $('phPins').innerHTML = sc.areas.map(a => item(a, 'ph-pin', `;left:${(a.x * 100).toFixed(2)}%;top:${(a.y * 100).toFixed(2)}%`)).join('');
    $('phLegend').innerHTML = sc.areas.map(a => `<li>${item(a, 'ph-leg', '')}</li>`).join('');
  }
  function phToYard() {
    $('phYard').scrollIntoView({ block: 'start', behavior: REDUCE ? 'auto' : 'smooth' });
    const b = $('phPals').querySelector(`[data-phpal="${phSel}"]`); (b || $('phYard')).focus({ preventScroll: true });
  }
  // Back buttons walk the history we added, so the browser's own Back/Forward stay in step.
  const guildBack = () => { phStop(); exStop(); if (ghAt(history.state)) history.back(); else goHub(); };
  window.addEventListener('popstate', e => {
    const at = ghAt(e.state);
    if (!$('paltrails').hidden && at !== 'paltrails') return at === 'pethub' ? openPetHub(true, 'paltrails') : at === 'guild' ? openGuild(true, 'pethub') : goHub();
    if (!$('pethub').hidden && at === 'paltrails') return openPalTrails(true); // browser Forward
    if (!$('pethub').hidden && at !== 'pethub') return at === 'guild' ? openGuild(true, 'pethub') : goHub();
    if (!$('expeditions').hidden && at !== 'expeditions') { exStop(); return at === 'guild' ? openGuild(true, 'expeditions') : goHub(); }
    if (!$('guild').hidden && at !== 'guild') return at === 'pethub' ? openPetHub(true) : at === 'expeditions' ? openExpeditions(true) : goHub();
    if (!$('hub').hidden && at === 'guild') return openGuild(true); // browser Forward from Town
  });
  // Stop any reaction that is still playing or queued: switching Pals or leaving never leaves effects behind.
  function phStop() {
    clearTimeout(phTimer); phTimer = 0;
    const st = $('phStage');
    if (!st) return;
    const pic = st.querySelector('[data-pal-motion]'); if (pic) stopOriginalPal(pic);
    st.querySelectorAll('*').forEach(el => el.getAnimations && el.getAnimations().forEach(a => { if (!a.animationName) a.cancel(); }));
  }
  // The original two animate their painted sprites; Jakob and Sizzle retain their pose packs.
  const phCanPreview = id => !!(PM.of(id) || S.PIC[id]?.poses?.attack);
  const PH_WHY = { 'max-level': () => 'Max level: nothing left to train.', 'bad-cost': () => 'Training cost can’t be read, so nothing can be spent.',
    'no-marks': v => `Training costs ${v.cost} ${markName('pal')}; you have ${v.marks}. Pal quests on the Quest board pay them.` };
  function renderPetHub() {
    phStop();
    const v = GH.palView(save, phSel, D), active = save.lastPal === v.id, pv = phCanPreview(v.id);
    const [tName, tText] = (v.trigger.match(/^([^:]{2,30}):\s*(.*)$/) || [null, null, v.trigger]).slice(1);
    let body = '';
    if (v.trainable) {
      body = `<p class="ph-lv"><b>Pal level ${v.level} / ${v.max}</b></p>
        <p class="ph-eff">Team passive now: <b>${esc(v.effect)}</b>${v.cost != null ? `<br>At level ${v.level + 1}: <b>${esc(v.nextEffect)}</b>` : ''}</p>
        <p class="hp-note">Levels grow the team passive only; the trigger stays the same.</p>`;
      if (phQuote && phQuote.pal === v.id) body += `<div class="ph-confirm" id="phConfirm" tabindex="-1" role="group" aria-labelledby="phConfH"><h4 id="phConfH">Train ${esc(v.name)}?</h4>
          <ul><li><span>Level</span><b>${phQuote.from} → ${phQuote.to}</b></li><li><span>You pay</span><b>${phQuote.cost} ${markIcon('pal')} ${esc(markName('pal'))}</b><small>${phQuote.marks} → ${phQuote.marks - phQuote.cost}</small></li>
          <li><span>Team passive</span><b>${esc(v.nextEffect)}</b></li></ul>
          <div class="ph-qb"><button class="gd-go" id="phOk">Confirm · ${phQuote.cost} ${esc(markName('pal'))}</button><button class="gd-back" id="phNo">Cancel</button></div></div>`;
      else body += v.why === 'max-level' ? `<p class="ph-why ok">${esc(PH_WHY['max-level'](v))}</p>`
        : `<button class="gd-go ph-train${v.why ? ' no' : ''}" id="phTrain" ${v.why ? 'aria-disabled="true"' : ''} aria-describedby="phWhy">Train → Lv ${v.level + 1} · ${v.cost} ${markIcon('pal')}</button><p class="ph-why" id="phWhy">${v.why ? esc(PH_WHY[v.why](v)) : ''}</p>`;
    } else body = `<p class="hp-note">${esc(v.name)} has no team passive, so there are no training levels and nothing to spend ${esc(markName('pal'))} on. Bond ${esc(v.name)} to a hero in your squad setup (Rift Bosses → Pal); the bond fires once per battle and stops if that hero falls.</p>`;
    $('phDetail').innerHTML = `<p class="ph-kind">${esc(v.type)} · ${esc(v.label)}${active ? ' · <b>your current squad Pal</b>' : ''}</p><h3>${esc(v.name)}</h3>
      <p class="ph-ab"><b>${esc(tName || 'Trigger')}</b> ${esc(tText)}</p>${body}
      ${pv ? `<button class="gd-back ph-pv" id="phPreview" ${REDUCE ? 'aria-disabled="true"' : ''}>▶ Preview reaction</button>${REDUCE ? '<p class="hp-note">Reduced motion is on, so the reaction doesn’t play.</p>' : ''}` : '<p class="hp-note">No reaction animation for this Pal yet.</p>'}
      <p class="ph-tag">Preview only: browsing here never changes your squad’s Pal or bond.</p>`;
    $('phStage').innerHTML = `<div class="palstage ph-art">${S.svg(v.id, 'art palart')}</div><span class="ph-cos">${pv ? 'Reaction preview' : 'Pal portrait'}</span>`;
    $('phMarks').innerHTML = `${markIcon('pal')} ${esc(markName('pal'))}: <b>${P.marksOf(save).pal}</b>`;
    $('phPals').innerHTML = GH.pals(save, D).map(q => `<button class="ph-pal${q.id === v.id ? ' on' : ''}" data-phpal="${esc(q.id)}" aria-pressed="${q.id === v.id}">
        ${S.svg(q.id, 'ph-face', true)}<span><b>${esc(q.name)}</b><small>${esc(q.type)}${q.trainable ? ` · Lv ${q.level}` : ''}${save.lastPal === q.id ? ' · in squad' : ''}</small></span></button>`).join('');
  }
  function phPreview() {
    if (palMotionReduced() || !phCanPreview(phSel)) return;
    phStop();
    const def = S.PIC[phSel], pic = $('phStage').querySelector('.pic'); if (!pic) return;
    const p = D.pals.find(x => x.id === phSel), ms = palPlay(pic, def, p && p.bond && p.bond.kind === 'bubble');
    if (!def.poses?.hurt) return;
    phTimer = setTimeout(() => { if (!pic.isConnected || !def.poses?.hurt) return; const h = def.poses.hurt, el = poseEl(pic, h[0]);
      if (el) { track(el, [[0, 1], [h[1] * 2 - 0.3, 1], [h[1] * 2, 0]], h[1] * 2); track(pic.querySelector('.still'), [[0, 0], [h[1] * 2 - 0.3, 0], [h[1] * 2, 1]], h[1] * 2); } }, ms + 250);
  }
  function phAskTrain() {
    const base = diskSave() || save; save = base; // the latest stored save decides what the quote says
    const v = GH.palView(save, phSel, D);
    if (!v.trainable) { renderPetHub(); return toast(`${v.name} has no training levels.`); }
    if (v.why) { renderPetHub(); return toast(PH_WHY[v.why](v)); }
    phQuote = GH.quote(save, phSel, D); renderPetHub(); const c = $('phConfirm'); if (c) c.focus();
  }
  function phConfirmTrain() {
    if (performance.now() < phLock || !phQuote) return; // a double click trains once
    phLock = performance.now() + 600;
    const q = phQuote, base = diskSave() || save, r = GH.train(base, q, D);
    phQuote = null;
    if (!r.ok) { save = base; renderPetHub(); return toast(r.reason === 'stale' ? 'That Pal changed since you opened this (another tab?). Nothing was spent; check and try again.' : r.reason === 'no-marks' ? `Not enough ${markName('pal')}. Nothing was spent.` : r.reason === 'max-level' ? 'Already at max level.' : 'Can’t train that Pal.'); }
    if (!P.store(store, r.save)) { save = base; renderPetHub(); return toast('Couldn’t save, so nothing was spent. Free up browser storage and try again.'); }
    save = r.save; renderPetHub();
    $('phLive').textContent = ''; $('phLive').textContent = `${r.pal} trained to level ${r.level}. Spent ${r.cost} ${markName('pal')}, ${P.marksOf(save).pal} left.`;
    toast(`${r.pal} trained to level ${r.level} (−${r.cost} ${markName('pal')}).`);
    ($('phTrain') || $('phDetail').querySelector('button') || $('phBack')).focus();
  }
  $('goGuild').addEventListener('click', () => openGuild(false));
  $('gdBack').addEventListener('click', guildBack);
  $('phBack').addEventListener('click', guildBack);
  $('gdList').addEventListener('click', e => { const b = e.target.closest('[data-gdroute]'); if (!b) return; if (b.dataset.gdroute === 'pethub') openPetHub(false); else if (b.dataset.gdroute === 'expeditions') openExpeditions(false); });
  $('pethub').addEventListener('click', e => {
    const pb = e.target.closest('[data-phpal]');
    if (pb) { phSel = pb.dataset.phpal; phQuote = null; renderPetHub(); const f = $('phPals').querySelector(`[data-phpal="${phSel}"]`); if (f) f.focus(); return; }
    if (e.target.closest('[data-phyard]')) return phToYard();
    if (e.target.closest('[data-pharea="paltrails"]')) return openPalTrails(false);
    if (e.target.closest('#phPreview')) return phPreview();
    if (e.target.closest('#phTrain')) return phAskTrain();
    if (e.target.closest('#phOk')) return phConfirmTrain();
    if (e.target.closest('#phNo')) { phQuote = null; renderPetHub(); const t = $('phTrain'); if (t) t.focus(); }
  });
  $('phPals').addEventListener('keydown', e => { // arrows move between Pals (focus only; Enter/Space selects)
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const bs = [...$('phPals').querySelectorAll('[data-phpal]')], i = bs.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); e.stopPropagation(); bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length].focus();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !onGuildScreen()) return;
    if (phQuote && !$('pethub').hidden) { e.preventDefault(); phQuote = null; renderPetHub(); const t = $('phTrain'); if (t) t.focus(); return; }
    if (!$('expeditions').hidden && exMode.kind !== 'none') { e.preventDefault(); exClosePanel(); return; }
    if (!$('paltrails').hidden && ptConfirm) { e.preventDefault(); ptConfirm = false; renderPalTrails(); const f = $('ptView').querySelector('[data-ptclose]'); if (f) f.focus(); return; }
    e.preventDefault(); guildBack();
  });

  // ---------------- Expedition Map (expeditions.js): personal timed expeditions, reached from the Guild ----------------
  // Browsing (map, list, panels, Auto Send preview) never writes the save. Only Send / Send All / Claim write, each from
  // the latest stored save, and a failed write shows nothing as sent or paid.
  const exPic = src => (src && window.HU_EXP_PICS && HU_EXP_PICS[src]) || src;
  let exMode = { kind: 'none' }, exTimer = null, exSig = '', exLock = 0;
  const exHeroes = () => D.heroes.filter(d => SF.owns(save, d.id, D)).map(d => ({ id: d.id, power: heroPower(d) }));
  const exView = () => XP.view(save, Date.now(), exHeroes());
  const exDur = m => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  const exClock = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map(x => String(x).padStart(2, '0')).join(':'); };
  const exResName = (k, n) => k === 'gold' ? 'Gold' : markName(k === 'heroMarks' ? 'hero' : 'pal').replace(/s$/, n === 1 ? '' : 's');
  const exResIcon = k => k === 'gold' ? '<b class="ic gold">●</b>' : markIcon(k === 'heroMarks' ? 'hero' : 'pal');
  const exRew = (r, base) => Object.keys(base || r).map(k => `<span class="ex-res">${exResIcon(k)} <b>${fmt(r[k] || 0)}</b>${base && base[k] !== r[k] ? `<small> of ${fmt(base[k])}</small>` : ''} ${esc(exResName(k, base ? base[k] : r[k]))}</span>`).join('');
  const exPct = bps => `${Math.floor(bps / 100)}%`;
  const exHeroName = id => { const d = heroDef(id); return d ? nm(d) : id; };
  const EX_STATUS = { available: ['Available', '◆'], active: ['In progress', '⏳'], ready: ['Ready to claim', '★'], done: ['Completed today', '✓'] };
  const exStatusText = s => s.status === 'active' ? `${EX_STATUS.active[0]} · <span data-ex-left="${s.run.completesAt}">${exClock(s.left)}</span>` : EX_STATUS[s.status][0];
  const EX_WHY = { stale: 'Something changed since this preview (another tab?). Here is a fresh one; nothing was sent.', 'new-day': 'A new UTC day started. Here is a fresh preview; nothing was sent.',
    changed: 'A hero’s Power or a site changed. Here is a fresh preview; nothing was sent.', 'site-busy': 'That site isn’t available any more. Nothing was sent.', 'hero-busy': 'That hero is already away. Nothing was sent.',
    'not-owned': 'That hero isn’t in your roster. Nothing was sent.', conflict: 'Two picks clash. Nothing was sent.', clock: 'The device clock can’t be read. Nothing was changed.', empty: 'Nothing to send.' };
  function exStop() { clearInterval(exTimer); exTimer = null; }
  // ---------------- Pal Trails: local co-op prototype (src/paltrails.js) ----------------
  // Picker -> Lobby -> shared Board -> Results, all on one screen. The run lives under its own storage key, never in
  // the game save. Every action is decided on the revision this tab last showed; if another tab changed the run, the
  // action is refused and the latest state is shown. Guildmates are demo players (labelled), controlled from here.
  const PT = window.HU_PALTRAILS, PT_KEY = 'hu-paltrails-preview-v1';
  let pt = null, ptLv = 6, ptNode = null, ptActor = 'you', ptZoom = 1, ptConfirm = false, ptLast = null;
  const ptPic = src => (src && window.HU_PT_PICS && HU_PT_PICS[src]) || src;
  const ptRead = () => { try { return PT.load(localStorage.getItem(PT_KEY)); } catch (e) { return PT.fresh(); } };
  const ptWrite = s => { try { localStorage.setItem(PT_KEY, JSON.stringify(s)); return true; } catch (e) { return false; } };
  const PT_WHY = { stale: 'This run changed in another tab. Showing the latest; nothing was done.', 'no-moves': 'No moves left for that player. Moves can’t be shared or refilled.',
    'not-adjacent': 'Not reachable yet: clear a node next to it first.', 'cut-off': 'Not connected to where that player stands.', here: 'Already there.',
    locked: 'The run is closed; stars are locked.', 'not-member': 'That player isn’t in this run.', 'run-open': 'Finish your current run first.',
    'claim-first': 'Claim your chest before leaving this run.', 'no-squad': 'You need at least one owned hero to bring a squad.', 'party-size': 'Start with 1 to 3 players.',
    'not-eligible': 'Only players who cleared an objective or the boss can claim.', claimed: 'Already claimed.', 'no-boss': 'No boss win: there is no chest.',
    'bad-invite': 'That invite already changed.', 'not-lobby': 'The group already started.', 'still-active': 'Close the run first.' };
  const ptWhy = r => PT_WHY[r] || 'That can’t be done right now.';
  const ptStars = n => `<span class="pt-stars" aria-label="${n} of 3 stars">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;
  const ptChest = c => `${c.stones} ${esc(PT.RULES.rewardTypes.stones.short)} + ${c.charges} ${esc(PT.RULES.rewardTypes.charges.short)}`;
  // Your squad for a run: your last Rift Bosses lineup (owned heroes), else your five strongest owned heroes.
  function ptYou() {
    const owned = D.heroes.filter(d => SF.owns(save, d.id, D));
    let ids = (save.lastLineup || []).map(p => p.id).filter(id => owned.some(d => d.id === id)), src = 'your last Rift Bosses squad';
    if (!ids.length) { ids = owned.map(d => [d.id, heroPower(d)]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]); src = 'your five strongest heroes'; }
    return { power: Math.round(ids.reduce((t, id) => t + heroPower(heroDef(id)), 0)), squad: ids.map(id => nm(heroDef(id))), src };
  }
  // Run an action on the latest stored state, decided on the revision this tab showed.
  function ptDo(fn) {
    const latest = ptRead(), r = fn(latest, pt.rev);
    if (!r.ok) { if (r.reason === 'stale') pt = latest; renderPalTrails(); toast(ptWhy(r.reason)); return null; }
    if (!ptWrite(r.state)) { renderPalTrails(); toast('Couldn’t save the trail preview (storage full or blocked). Nothing changed.'); return null; }
    pt = r.state; return r;
  }
  function openPalTrails(fromHistory) {
    pt = ptRead(); ptNode = null; ptConfirm = false; ptLast = null; ptActor = 'you';
    const B = PT.board((pt.run && pt.run.board) || 'pal-trails-06');
    $('ptBg').src = ptPic(B && B.art) || '';
    show('paltrails'); renderPalTrails();
    if (!fromHistory) history.pushState({ hu: 'paltrails', sid: GH_SID }, '');
    $('ptTitle').focus({ preventScroll: true });
  }
  function renderPalTrails() {
    const r = pt.run, B = r ? PT.board(r.board) : null;
    if (r && !r.roster) ptActor = 'you'; else if (r && !r.roster.includes(ptActor)) ptActor = 'you';
    const step = !r ? 'Choose a Trail' : r.status === 'lobby' ? 'Group' : r.status === 'active' ? 'Board' : 'Results';
    $('ptCrumb').textContent = `Pet Hub / Pal Trails${B ? ` / Level ${B.level}: ${B.name}` : ''} / ${step}`;
    $('ptView').innerHTML = !r ? ptPicker() : r.status === 'lobby' ? ptLobby(r, B) : r.status === 'active' ? ptBoard(r, B) : ptResults(r, B);
    if (r && r.status === 'active') ptPlace();
  }
  function ptRules(B) {
    return `<ul class="pt-rules"><li>${ptStars(1)} Defeat the ${esc(B.nodes.boss.label)}.</li>
      <li>${ptStars(2)} Also clear ${B.twoStar} of ${B.objectives.length} objectives.</li>
      <li>${ptStars(3)} Boss + all ${B.required.length} objectives${B.contributors > 1 ? ` + <b>${B.contributors} different players</b>, each credited with at least one objective (the boss alone doesn’t count)` : ' (solo is fine at this level)'}.</li></ul>`;
  }
  function ptChestTable(B, hi) {
    return `<table class="pt-chest"><caption>End chest by stars <small>example amounts for review</small></caption>
      <thead><tr><th scope="col">Stars</th><th scope="col">${esc(PT.RULES.rewardTypes.stones.label)}</th><th scope="col">${esc(PT.RULES.rewardTypes.charges.label)}</th></tr></thead><tbody>
      ${[1, 2, 3].map(n => { const c = PT.chest(B, n); return `<tr${hi === n ? ' class="on"' : ''}><th scope="row">${ptStars(n)}</th><td>${c.stones}</td><td>${c.charges}</td></tr>`; }).join('')}</tbody></table>`;
  }
  const ptBuffText = (B, b) => b ? `<b>${esc(b.name)}</b>: +${b.powerPct}% Trail Power in ${esc(B.lanes.find(l => l.id === b.lane).label)} fights` : 'None today';
  function ptPicker() {
    const cat = PT.catalog(pt), c = cat.find(x => x.level === ptLv) || cat[5], B = c.board ? PT.board(c.board) : null, me = ptYou();
    const list = `<ol class="pt-levels" aria-label="Trails, level 1 to 15">${cat.map(x => `<li><button class="pt-lv${x.built ? ' built' : ''}${x.level === c.level ? ' on' : ''}" data-ptlv="${x.level}" aria-pressed="${x.level === c.level}">
        <b>Lv ${x.level}</b><span>${esc(x.name)}</span><small>${x.built ? (x.best ? ptStars(x.best) : 'Open in preview') : 'Not built yet'}</small></button></li>`).join('')}</ol>`;
    let body;
    if (!B) body = `<p class="pt-unlock">Design plan only: this map isn’t built yet. ${c.level < 6 ? 'Levels 1–5 can earn 3 stars solo.' : 'From level 6, 3 stars needs three credited players.'}</p>
      <p class="hp-note">In the full game each Trail unlocks after clearing the one before it.</p>`;
    else body = `<p class="pt-unlock">Open for review. In the full game Level ${c.level} opens after clearing Level ${c.level - 1}; levels 1–5 aren’t built yet.</p>
      <h4>Today’s Trail buff</h4><p>${ptBuffText(B, PT.buffFor(B, Date.now()))}. It changes at 00:00 UTC; a run keeps the buff it started with. Trail buffs only apply in Pal Trails.</p>
      <h4>Stars</h4>${ptRules(B)}${ptChestTable(B)}
      <p>Best result: ${c.best ? ptStars(c.best) : 'not cleared yet'}.</p>
      <p>${B.moves} moves per player for the whole run, no refills. Up to ${B.maxParty} players from your guild; you don’t need to be online together.</p>
      <p>Your squad: <b>${fmt(me.power)} Power</b> (${esc(me.src)}).</p>
      <button class="gd-go" data-ptcreate="${esc(B.id)}" ${me.power > 0 ? '' : 'aria-disabled="true"'}>Create Group ›</button>`;
    return `<div class="pt-picker">${list}<section class="pt-card" aria-labelledby="ptLvH"><p class="pt-kicker">Level ${c.level} of 15</p><h3 id="ptLvH">${esc(c.name)}</h3><p>${esc(c.idea)}.</p>${body}</section></div>`;
  }
  function ptLobby(r, B) {
    const going = r.members.filter(m => m.invite === 'host' || m.invite === 'accepted').length, max = PT.maxStars(B, going);
    const INV = { host: 'Host', open: 'Open slot', pending: 'Invite pending', accepted: 'Accepted' };
    const row = m => `<li class="pt-mem ${m.invite}"><div><b>${esc(m.name)}</b>${m.demo ? ' <span class="pt-tag">demo</span>' : ''}<small>${INV[m.invite]}${m.invite === 'open' ? '' : ` · ${fmt(m.power)} Power`}${m.squad.length ? ` · ${esc(m.squad.join(', '))}` : ''}</small></div>
      <div class="pt-acts">${!m.demo ? '' : m.invite === 'open' ? `<button class="gd-back" data-ptinv="${m.id}" data-to="pending">Invite (demo)</button>`
        : m.invite === 'pending' ? `<button class="gd-go" data-ptinv="${m.id}" data-to="accepted">Simulate accept</button><button class="gd-back" data-ptinv="${m.id}" data-to="open">Cancel</button>`
        : `<button class="gd-back" data-ptinv="${m.id}" data-to="open">Remove</button>`}</div></li>`;
    return `<section class="pt-card pt-lobby" aria-labelledby="ptLobH"><p class="pt-kicker">Level ${B.level} · ${esc(B.name)}</p><h3 id="ptLobH">Your group</h3>
      <ul class="pt-mems">${r.members.map(row).join('')}</ul>
      <p class="hp-note">Guild members only. These are demo guildmates for the preview: nobody real is invited. Pending invites drop when you start; the group is fixed after that.</p>
      <p class="pt-max">Starting with <b>${going}</b> player${going > 1 ? 's' : ''}: up to ${ptStars(max)}.${B.contributors > 1 && going < B.contributors ? ` <b>${B.contributors} players needed for 3 stars.</b>` : ''}</p>
      <p>Today’s buff: ${ptBuffText(B, PT.buffFor(B, Date.now()))}. It locks when you start.</p>
      <div class="pt-row"><button class="gd-go" data-ptstart>Start with ${going} player${going > 1 ? 's' : ''} ›</button><button class="gd-back" data-ptdisband>Leave group</button></div></section>`;
  }
  const ptName = (r, id) => (r.members.find(m => m.id === id) || { name: id }).name;
  const ptShort = (r, id) => id === 'you' ? 'You' : 'G' + (r.members.findIndex(m => m.id === id) + 1);
  const ptLane = (B, n) => B.lanes.find(l => l.id === n.lane);
  const PT_TYPE = { start: 'Start', fight: 'Fight', buff: 'Shrine', boss: 'Boss' };
  const PT_BLOCK = { 'not-adjacent': 'Blocked: not next to a cleared node yet', 'cut-off': 'Blocked: not connected', 'no-moves': 'Blocked: no moves left', here: 'Here now' };
  function ptBoard(r, B) {
    const sc = PT.score(r), out = PT.exhausted(r), shr = PT.shrines(B, r);
    const players = r.roster.map(id => { const m = r.members.find(x => x.id === id), on = id === ptActor, cr = sc.credit[id] | 0;
      return `<button class="pt-pl${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-ptactor="${id}"><b>${esc(m.name)}${m.demo ? ' <span class="pt-tag">demo</span>' : ''}</b>
        <span class="pt-mv"><b>${r.moves[id]}</b> / ${B.moves} moves left</span><small>${cr} objective${cr === 1 ? '' : 's'}${sc.boss === id ? ' + boss' : ''} · at ${esc(B.nodes[r.at[id]].label)}</small></button>`; }).join('');
    const top = `<div class="pt-sum"><span>Objectives <b>${sc.objectives} / ${sc.total}</b> (2★ at ${sc.need2})</span><span>Boss: <b>${sc.boss ? 'beaten by ' + esc(ptName(r, sc.boss)) : 'not beaten'}</b></span>
      <span>Objective contributors: <b>${sc.contributors.length} / ${sc.needContributors}</b></span><span>If closed now: ${ptStars(sc.stars)}</span><span>Best possible: ${ptStars(r.maxStars)}</span>
      <span>Buff (locked): ${r.buff ? esc(r.buff.name) + ' +' + r.buff.powerPct + '%' : 'none'}${shr ? ` · Shrines +${shr * B.shrinePct}%` : ''}</span></div>`;
    const reach = id => PT.check(B, r, ptActor, id);
    const map = `<div class="pt-mapbar"><span>Map</span><button class="gd-back pt-z" data-ptzoom="-1" aria-label="Zoom out" ${ptZoom <= 1 ? 'disabled' : ''}>−</button><b aria-live="polite">${Math.round(ptZoom * 100)}%</b><button class="gd-back pt-z" data-ptzoom="1" aria-label="Zoom in" ${ptZoom >= 2.5 ? 'disabled' : ''}>+</button><small>Drag or scroll to pan. Every node is also in the list.</small></div>
      <div class="pt-scroll" id="ptScroll" tabindex="0" aria-label="Trail map. Scroll to pan; use the node list for every action.">
        <div class="pt-map" id="ptMap" style="width:${ptZoom * 100}%">
          <img class="pt-art" src="${esc(ptPic(B.art))}" alt="" draggable="false" onerror="this.closest('.pt-map').classList.add('pt-noart')">
          <svg class="pt-lines" viewBox="0 0 ${B.canvas[0]} ${B.canvas[1]}" preserveAspectRatio="none" aria-hidden="true">${ptLines(r, B)}</svg>
          ${B.list.map(n => { const c = reach(n.id), cl = PT.isCleared(r, n.id), L = ptLane(B, n);
            return `<button class="pt-node t-${n.type}${cl ? ' cleared' : ''}${c.can && !cl ? ' reach' : ''}${ptNode === n.id ? ' sel' : ''}" data-ptnode="${n.id}" tabindex="-1" aria-hidden="true"
              style="left:${n.anchor[0] * 100}%;top:${n.anchor[1] * 100}%;--lane:${L ? L.accent : n.type === 'boss' ? '#e6acee' : '#f3ead6'}"><i>${cl && n.type !== 'start' ? '✓' : n.type === 'boss' ? '★' : n.type === 'buff' ? '◆' : n.type === 'start' ? 'GO' : '⚔'}</i><span>${esc(n.label)}</span></button>`; }).join('')}
          <div id="ptTokens"></div>
        </div></div>`;
    const lanesList = [{ id: null, label: 'Start and boss' }].concat(B.lanes).map(L => {
      const ns = B.list.filter(n => L.id ? n.lane === L.id : !n.lane);
      return `<li><h5 style="--lane:${L.accent || '#e6acee'}">${esc(L.label)}</h5><ul>${ns.map(n => { const c = reach(n.id), cl = r.cleared[n.id];
        const st = n.type === 'start' ? 'Start' : cl ? `Cleared by ${esc(ptName(r, cl.by))}` : c.can ? `Reachable · ${c.cost} move` : PT_BLOCK[c.why] || 'Blocked';
        return `<li><button class="pt-li${ptNode === n.id ? ' on' : ''}" data-ptnode="${n.id}" aria-pressed="${ptNode === n.id}"><b>${esc(n.label)}</b><small>${PT_TYPE[n.type]} · ${st}</small></button></li>`; }).join('')}</ul></li>`; }).join('');
    const foot = ptConfirm ? ptCloseConfirm(r, B, sc)
      : `<div class="pt-foot">${out ? `<p class="pt-warn">Everyone is out of moves. Close the run to lock ${ptStars(sc.stars)}${sc.stars ? '' : ' (no boss win: no chest)'}.</p>` : ''}
        <button class="gd-back" data-ptclose>${sc.boss ? 'Close run and lock stars…' : 'Abandon run…'}</button><small>Beating the boss doesn’t end the run: keep clearing objectives, then close it.</small></div>`;
    return `${top}<div class="pt-players" role="radiogroup" aria-label="Act as (demo players are controlled from this browser)">${players}</div>
      <div class="pt-board"><div class="pt-left">${map}</div><aside class="pt-side">${ptDetail(r, B)}<h4 class="pt-lh">All nodes</h4><ul class="pt-list">${lanesList}</ul></aside></div>${foot}`;
  }
  function ptLines(r, B) {
    const P = id => B.nodes[id].anchor.map((v, i) => v * B.canvas[i]), seen = new Set();
    let out = '';
    for (const [a, xs] of Object.entries(B.adj)) for (const c of xs) {
      const k = [a, c].sort().join('|'); if (seen.has(k)) continue; seen.add(k);
      const L = B.lanes.find(l => l.id === (B.nodes[a].lane || B.nodes[c].lane)), [x1, y1] = P(a), [x2, y2] = P(c);
      out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${L ? L.accent : '#fff'}"${PT.isCleared(r, a) && PT.isCleared(r, c) ? ' class="done"' : ''}/>`;
    }
    return out;
  }
  // Player tokens sit beside the node they stand on (placed after render so they can stack).
  function ptPlace() {
    const r = pt.run, B = PT.board(r.board), by = {};
    for (const id of r.roster) (by[r.at[id]] = by[r.at[id]] || []).push(id);
    $('ptTokens').innerHTML = Object.entries(by).map(([n, ids]) => ids.map((id, i) => { const [x, y] = B.nodes[n].anchor;
      return `<span class="pt-tok${id === ptActor ? ' on' : ''}" style="left:${x * 100}%;top:${y * 100}%;--i:${i}" aria-hidden="true">${ptShort(r, id)}</span>`; }).join('')).join('');
  }
  function ptDetail(r, B) {
    const last = ptLast ? `<p class="pt-last ${ptLast.cls}" role="status">${ptLast.text}</p>` : '';
    if (!ptNode) return `${last}<div class="pt-card pt-det"><h4>Pick a node</h4><p>Choose a node on the map or in the list to see whether <b>${esc(ptName(r, ptActor))}</b> can reach it, what it does, and what it costs.</p></div>`;
    const n = B.nodes[ptNode], c = PT.check(B, r, ptActor, n.id), L = ptLane(B, n), cl = r.cleared[n.id], who = esc(ptName(r, ptActor));
    let eff = '';
    if (n.type === 'buff') eff = `<p>Shrine: activating it gives <b>everyone in this run +${B.shrinePct}% Trail Power</b> for the rest of the run, and counts as an objective for whoever activates it.</p>`;
    else if (n.type === 'fight' || n.type === 'boss') { const mine = PT.trailPower(B, r, ptActor, n.id), need = B.power[n.id];
      eff = `<p>${n.type === 'boss' ? 'Boss fight' : 'Fight'}: node Power <b>${fmt(need)}</b>. ${who}’s Trail Power here <b>${fmt(mine)}</b> → <b class="${mine >= need ? 'ok' : 'bad'}">${mine >= need ? 'win expected' : 'defeat expected'}</b>.</p>
        <p class="hp-note">Prototype: fights compare Trail Power with the node’s Power. Real Trail battles aren’t built yet. A defeat spends the move and leaves the node and the player where they were.</p>`; }
    else eff = '<p>Where everyone starts. Walking through cleared nodes is free.</p>';
    const btn = n.type === 'start' && !c.can ? '' : c.can ? `<button class="gd-go" data-ptact="${n.id}">${c.kind === 'travel' ? 'Walk here (free)' : `${c.kind === 'shrine' ? 'Activate' : 'Attempt'} · 1 move (${r.moves[ptActor]} left)`}</button>`
      : `<p class="pt-blocked">${PT_BLOCK[c.why] || ptWhy(c.why)}.</p>`;
    return `${last}<div class="pt-card pt-det" id="ptDet" tabindex="-1"><p class="pt-kicker">${L ? esc(L.label) + ' · ' : ''}${PT_TYPE[n.type]}${cl ? ` · cleared by ${esc(ptName(r, cl.by))}` : ''}</p><h4>${esc(n.label)}</h4>${eff}
      <p>For <b>${who}</b>: ${c.can ? (c.cost ? `reachable, costs <b>1 move</b>.` : 'reachable, <b>free</b> to walk.') : (PT_BLOCK[c.why] || ptWhy(c.why))}</p>${btn}</div>`;
  }
  function ptCloseConfirm(r, B, sc) {
    return `<div class="pt-card pt-confirm" id="ptConf" tabindex="-1" role="group" aria-labelledby="ptConfH"><h4 id="ptConfH">${sc.boss ? `Close the run at ${sc.stars} star${sc.stars > 1 ? 's' : ''}?` : 'Abandon the run?'}</h4>
      ${sc.boss ? `<p>Locks ${ptStars(sc.stars)} for everyone. Each player who cleared an objective or the boss can claim <b>${ptChest(PT.chest(B, sc.stars))}</b> (example amounts). Nobody can move after this.</p>`
        : '<p>No boss win, so <b>no stars and no chest</b>. Nobody can move after this.</p>'}
      <div class="pt-row"><button class="gd-go" data-ptcloseok>${sc.boss ? 'Close and lock' : 'Abandon run'}</button><button class="gd-back" data-ptcloseno>Keep playing</button></div></div>`;
  }
  function ptResults(r, B) {
    const sc = r.lockedScore, got = PT.chest(B, r.lockedStars);
    const rows = r.roster.map(id => { const m = r.members.find(x => x.id === id), cr = sc.credit[id] | 0, el = PT.eligible(r, id), c = r.claims[id];
      return `<li class="pt-mem"><div><b>${esc(m.name)}</b>${m.demo ? ' <span class="pt-tag">demo</span>' : ''}<small>${cr} objective${cr === 1 ? '' : 's'}${sc.boss === id ? ' + boss' : ''}</small></div><div class="pt-acts">${
        c ? `<span class="pt-ok">Claimed ${ptChest(c)}</span>` : el ? `<button class="gd-go" data-ptclaim="${id}">${id === 'you' ? 'Claim' : 'Claim for ' + esc(m.name)} · ${ptChest(got)}</button>`
        : `<span class="pt-no">${r.lockedStars ? 'Not eligible: no objective or boss cleared' : 'No chest'}</span>`}</div></li>`; }).join('');
    const miss = r.lockedStars === 2 && sc.allRequired ? `<p class="pt-warn">All ${sc.total} objectives were cleared, but only ${sc.contributors.length} of ${sc.needContributors} players were credited with one, so 3 stars wasn’t possible.</p>` : '';
    const mine = r.claims.you, need = PT.unclaimed(r, 'you');
    return `<section class="pt-card pt-res" aria-labelledby="ptResH"><p class="pt-kicker">Level ${B.level} · ${esc(B.name)} · run locked</p>
      <h3 id="ptResH">${r.lockedStars ? 'Trail cleared' : 'Run abandoned'} ${ptStars(r.lockedStars)}</h3>
      <ul class="pt-facts"><li>Boss: <b>${sc.boss ? 'beaten by ' + esc(ptName(r, sc.boss)) : 'not beaten'}</b></li><li>Objectives: <b>${sc.objectives} / ${sc.total}</b></li>
        <li>Objective contributors: <b>${sc.contributors.map(id => esc(ptName(r, id))).join(', ') || 'none'}</b> (${sc.contributors.length} / ${sc.needContributors} needed for 3★)</li></ul>${miss}
      ${r.lockedStars ? ptChestTable(B, r.lockedStars) : '<p>No boss win, so there is no chest.</p>'}
      <h4>Personal claims</h4><ul class="pt-mems">${rows}</ul>
      <p class="hp-note">Preview: claims are recorded on this run only. Pal upgrade stones and summon charges aren’t game currencies yet, so nothing is added to your save.</p>
      ${mine ? `<p class="pt-ok" role="status">You claimed ${ptChest(mine)}.</p>` : ''}
      <div class="pt-row"><button class="gd-go" data-ptdone ${need ? 'aria-disabled="true"' : ''}>Done: back to Trails</button>${need ? '<small>Claim your chest first.</small>' : ''}</div></section>`;
  }
  $('ptBack').addEventListener('click', guildBack);
  $('paltrails').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t || !pt) return;
    const d = t.dataset, r = pt.run;
    if (d.ptlv) { ptLv = +d.ptlv; renderPalTrails(); const f = $('ptView').querySelector(`[data-ptlv="${ptLv}"]`); if (f) f.focus(); return; }
    if (d.ptcreate) { const me = ptYou(); if (ptDo((s, rev) => PT.create(s, rev, d.ptcreate, me, Date.now()))) { renderPalTrails(); $('ptLive').textContent = 'Group created.'; const f = $('ptView').querySelector('[data-ptinv]'); if (f) f.focus(); } return; }
    if (d.ptinv) { if (ptDo((s, rev) => PT.setInvite(s, rev, d.ptinv, d.to))) { renderPalTrails(); const f = $('ptView').querySelector(`[data-ptinv="${d.ptinv}"]`); if (f) f.focus(); } return; }
    if (d.ptstart != null) { if (ptDo((s, rev) => PT.start(s, rev, Date.now()))) { ptNode = null; ptLast = null; renderPalTrails(); $('ptLive').textContent = 'Run started.'; const f = $('ptView').querySelector('.pt-pl.on'); if (f) f.focus(); } return; }
    if (d.ptdisband != null) { if (ptDo((s, rev) => PT.disband(s, rev))) { renderPalTrails(); } return; }
    if (d.ptactor) { ptActor = d.ptactor; renderPalTrails(); const f = $('ptView').querySelector(`[data-ptactor="${ptActor}"]`); if (f) f.focus(); return; }
    if (d.ptzoom) { const sc = $('ptScroll'), fx = sc ? (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth : .5, fy = sc ? (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight : .5;
      ptZoom = Math.min(2.5, Math.max(1, ptZoom + 0.5 * +d.ptzoom)); renderPalTrails(); const s2 = $('ptScroll');
      if (s2) { s2.scrollLeft = fx * s2.scrollWidth - s2.clientWidth / 2; s2.scrollTop = fy * s2.scrollHeight - s2.clientHeight / 2; }
      const z = $('ptView').querySelector(`[data-ptzoom="${d.ptzoom}"]:not(:disabled)`) || $('ptView').querySelector('[data-ptzoom]:not(:disabled)'); if (z) z.focus(); return; }
    if (d.ptnode) { ptNode = d.ptnode; renderPalTrails(); const f = $('ptDet'); if (f) f.focus({ preventScroll: matchMedia('(min-width:901px)').matches }); return; }
    if (d.ptact) {
      const B = PT.board(r.board), node = B.nodes[d.ptact], who = ptName(r, ptActor), c = PT.check(B, r, ptActor, d.ptact);
      const res = ptDo((s, rev) => PT.act(s, rev, ptActor, d.ptact)); if (!res) return;
      ptLast = res.result === 'moved' ? { cls: '', text: `${esc(who)} walked to ${esc(node.label)} (free).` }
        : res.result === 'win' ? { cls: 'ok', text: node.type === 'buff' ? `${esc(who)} activated ${esc(node.label)}: everyone gets +${B.shrinePct}% Trail Power this run. 1 move spent.` : `${esc(who)} beat ${esc(node.label)} (${fmt(c.mine)} vs ${fmt(c.need)}). 1 move spent.` }
        : { cls: 'bad', text: `${esc(who)} was defeated at ${esc(node.label)} (${fmt(c.mine)} vs ${fmt(c.need)}). The move is spent; the node and ${esc(who)}’s position are unchanged.` };
      renderPalTrails(); $('ptLive').textContent = ptLast.text.replace(/<[^>]+>/g, ''); const f = $('ptDet'); if (f) f.focus({ preventScroll: true }); return; }
    if (d.ptclose != null) { ptConfirm = true; renderPalTrails(); $('ptConf').focus(); return; }
    if (d.ptcloseno != null) { ptConfirm = false; renderPalTrails(); const f = $('ptView').querySelector('[data-ptclose]'); if (f) f.focus(); return; }
    if (d.ptcloseok != null) { ptConfirm = false; const res = ptDo((s, rev) => PT.close(s, rev, ptActor)); if (res) { renderPalTrails(); $('ptLive').textContent = `Run closed: ${res.stars} stars locked.`; $('ptResH').focus && $('ptResH').setAttribute('tabindex', '-1'); $('ptResH').focus(); } return; }
    if (d.ptclaim) { if (t.getAttribute('aria-disabled') === 'true') return; const res = ptDo((s, rev) => PT.claim(s, rev, d.ptclaim)); if (res) { renderPalTrails(); toast(`${ptName(pt.run, d.ptclaim)} claimed ${res.got.stones} ${PT.RULES.rewardTypes.stones.short} + ${res.got.charges} ${PT.RULES.rewardTypes.charges.short} (preview record only).`); const f = $('ptView').querySelector('[data-ptclaim],[data-ptdone]'); if (f) f.focus(); } return; }
    if (d.ptdone != null) { if (t.getAttribute('aria-disabled') === 'true') return toast(ptWhy('claim-first')); if (ptDo((s, rev) => PT.finish(s, rev))) { ptNode = null; ptLast = null; renderPalTrails(); $('ptTitle').focus(); } return; }
  });
  // Another tab changed the run: show the latest (this tab's next action would be refused as stale anyway).
  window.addEventListener('storage', e => { if (e.key !== PT_KEY || $('paltrails').hidden) return; pt = ptRead(); renderPalTrails(); $('ptLive').textContent = 'Updated from another tab.'; });
  function openExpeditions(fromHistory) {
    phStop(); const base = diskSave(); if (base) save = base;
    const d = GH.destinations().find(x => x.route === 'expeditions');
    if (d && d.icon) $('exIcon').src = gdPic(d.icon);
    if (!$('exArt').getAttribute('src') && $('exArt').isConnected) $('exArt').src = exPic(XP.RULES.art);
    exMode = { kind: 'none' }; show('expeditions'); renderExpeditions();
    if (!fromHistory) history.pushState({ hu: 'expeditions', sid: GH_SID }, '');
    $('exBack').focus({ preventScroll: true });
    exStop(); exTimer = setInterval(exTick, 1000);
  }
  // Countdowns tick in place; when a run finishes (or the UTC day turns) the screen re-renders from the save.
  function exTick() {
    if ($('expeditions').hidden) return exStop();
    const v = exView(); if (!v.ok) return;
    const sig = v.day + '|' + v.sites.map(x => x.status).join(',');
    if (sig !== exSig) return renderExpeditions(true);
    document.querySelectorAll('#expeditions [data-ex-left]').forEach(el => { el.textContent = exClock(+el.dataset.exLeft - v.now); });
    const r = $('exRoll'); if (r) r.textContent = exClock(v.toRollover);
  }
  function renderExpeditions(keepFocus) {
    const v = exView();
    if (!v.ok) { $('exSum').textContent = 'The device clock can’t be read, so expeditions are paused. Nothing was changed.'; return; }
    exSig = v.day + '|' + v.sites.map(x => x.status).join(',');
    const n = st => v.sites.filter(x => x.status === st).length;
    $('exSum').innerHTML = `<b>${n('active')}</b> in progress · <b>${v.ready.length}</b> ready to claim · <b>${n('available')}</b> available · <b>${v.free.length}</b> of ${v.owned.length} heroes free · new daily starts in <span id="exRoll">${exClock(v.toRollover)}</span> (00:00 UTC)`;
    $('exClaimAll').textContent = v.ready.length ? `Claim All (${v.ready.length})` : 'Claim All';
    $('exClaimAll').setAttribute('aria-disabled', String(!v.ready.length));
    $('exAuto').setAttribute('aria-disabled', String(!(n('available') && v.free.length)));
    const sel = exMode.site;
    $('exPins').innerHTML = v.sites.map((x, i) => `<button class="ex-pin st-${x.status}${sel === x.id ? ' on' : ''}" type="button" data-exsite="${esc(x.id)}" style="left:${x.pin.x}%;top:${x.pin.y}%"
        aria-label="${i + 1}. ${esc(x.name)}: ${EX_STATUS[x.status][0]}"><span class="ex-num">${i + 1}</span><span class="ex-pl"><b>${esc(x.name)}</b><small><span aria-hidden="true">${EX_STATUS[x.status][1]}</span> ${exStatusText(x)}</small></span></button>`).join('');
    $('exList').innerHTML = v.sites.map((x, i) => `<li class="ex-row st-${x.status}${sel === x.id ? ' on' : ''}">
        <span class="ex-num">${i + 1}</span>
        <div class="ex-rt"><b>${esc(x.name)}</b><small>${exDur(x.minutes)} · full payout at Power ${fmt(x.targetPower)}</small><span class="ex-rr">${x.run ? exRew(x.run.reward) : exRew(x.rewards)}</span></div>
        <span class="ex-st"><span aria-hidden="true">${EX_STATUS[x.status][1]}</span> ${exStatusText(x)}${x.run ? `<small>${esc(exHeroName(x.run.hero))}</small>` : ''}</span>
        ${x.status === 'ready' ? `<button class="gd-go ex-claim" type="button" data-exclaim="${esc(x.run.id)}">Claim</button>` : `<button class="gd-back" type="button" data-exsite="${esc(x.id)}" aria-label="Open ${esc(x.name)}">Open</button>`}</li>`).join('')
      + v.orphans.map(r => `<li class="ex-row st-${r.completesAt <= v.now ? 'ready' : 'active'}"><span class="ex-num">·</span><div class="ex-rt"><b>Retired route</b><small>${esc(exHeroName(r.hero))}</small><span class="ex-rr">${exRew(r.reward)}</span></div>
        ${r.completesAt <= v.now ? `<button class="gd-go ex-claim" type="button" data-exclaim="${esc(r.id)}">Claim</button>` : `<span class="ex-st">⏳ <span data-ex-left="${r.completesAt}">${exClock(r.completesAt - v.now)}</span></span>`}</li>`).join('');
    exRenderPanel(v);
    if (keepFocus && exMode.focus) { const f = document.querySelector(exMode.focus); if (f) f.focus({ preventScroll: true }); }
  }
  function exRenderPanel(v) {
    const P2 = $('exPanel');
    if (exMode.kind === 'auto') return exRenderAuto(v);
    const x = exMode.kind === 'site' && v.sites.find(s => s.id === exMode.site);
    if (!x) {
      P2.innerHTML = `<h3 id="exPanelH">Plan an expedition</h3><p>Pick a site on the map or in the list to see its time, the Power needed for a full payout, and which heroes can go. <b>Auto Send</b> proposes a whole batch for you to check first.</p>
        <p class="hp-note">${v.owned.length ? `A weaker hero can still go: the reward scales with Power (rounded down per reward).` : 'You don’t own any heroes yet. Recruit one in the Soulforge, then come back.'}</p>`;
      return;
    }
    const idx = v.sites.indexOf(x) + 1;
    let body = `<p class="ex-kind"><span aria-hidden="true">${EX_STATUS[x.status][1]}</span> ${EX_STATUS[x.status][0]} · Site ${idx}</p><h3 id="exPanelH">${esc(x.name)}</h3><p class="ex-desc">${esc(x.description || '')}</p>
      <ul class="ex-facts"><li><span>Time</span><b>${exDur(x.minutes)}</b></li><li><span>Full payout at</span><b>Power ${fmt(x.targetPower)}</b></li><li><span>Full reward</span><b>${exRew(x.rewards)}</b></li></ul>`;
    if (x.status === 'active' || x.status === 'ready') {
      const r = x.run;
      body += `<div class="ex-run"><p><b>${esc(exHeroName(r.hero))}</b> went with Power ${fmt(r.power)} (${exPct(XP.fractionBps(r.power, r.target))} payout).</p>
        <p>Reward locked in: ${exRew(r.reward, r.base)}</p>
        ${x.status === 'active' ? `<p>Back in <b data-ex-left="${r.completesAt}">${exClock(x.left)}</b> · ${esc(new Date(r.completesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))} your time. ${esc(exHeroName(r.hero))} can still fight and train meanwhile.</p>`
          : `<button class="gd-go" type="button" id="exClaimOne" data-exclaim="${esc(r.id)}">Claim reward</button>`}</div>`;
    } else if (x.status === 'done') {
      body += `<p class="ex-run">Already run today. It opens again at 00:00 UTC, in <b data-ex-left="${v.now + v.toRollover}">${exClock(v.toRollover)}</b>.</p>`;
    } else {
      const cs = XP.candidates(v, x.id);
      if (!cs.length) body += `<p class="ex-run">${v.owned.length ? 'Every hero is out on an expedition. They come back as their runs finish.' : 'You don’t own any heroes yet.'}</p>`;
      else {
        const pick = cs.find(q => q.hero === exMode.hero) || cs[0];
        exMode.quote = pick; exMode.rev = v.rev; exMode.day = v.day;
        body += `<h4 id="exPickH">Choose a hero</h4><div class="ex-heroes" role="radiogroup" aria-labelledby="exPickH">${cs.map(q => `<button type="button" role="radio" aria-checked="${q.hero === pick.hero}" class="ex-hero${q.hero === pick.hero ? ' on' : ''}${q.full ? ' full' : ''}" data-exhero="${esc(q.hero)}" tabindex="${q.hero === pick.hero ? 0 : -1}">
            ${S.svg(q.hero, 'face', true)}<span><b>${esc(exHeroName(q.hero))}</b><small>Power ${fmt(q.power)} · ${q.full ? 'full payout' : `${exPct(q.bps)} payout`}</small></span></button>`).join('')}</div>
          <div class="ex-quote" aria-live="polite"><p>Your Power <b>${fmt(pick.power)}</b> of ${fmt(pick.target)} needed → <b>${pick.full ? '100%' : exPct(pick.bps)}</b> payout</p><p>You’d earn ${exRew(pick.reward, pick.base)}</p></div>
          <button class="gd-go ex-send" type="button" id="exSend">Send ${esc(exHeroName(pick.hero))} · ${exDur(pick.minutes)}</button>`;
      }
    }
    P2.innerHTML = body;
  }
  function exRenderAuto(v) {
    const avail = v.sites.filter(s => s.status === 'available');
    const on = exMode.off ? avail.filter(s => !exMode.off.has(s.id)).map(s => s.id) : avail.map(s => s.id);
    const plan = XP.plan(v, on);
    exMode.plan = plan; exMode.rev = v.rev; exMode.day = v.day;
    const full = plan.filter(q => q.full).length;
    $('exPanel').innerHTML = `<h3 id="exPanelH">Auto Send</h3>
      <p>A proposal, not a send: uncheck sites you want to keep for later, check the plan, then <b>Send All</b>. It fills as many sites as it can, then aims for the most full payouts, then the highest payouts overall.</p>
      ${avail.length ? `<fieldset class="ex-checks"><legend>Sites to include (${on.length} of ${avail.length})</legend>${avail.map(s => `<label><input type="checkbox" data-exchk="${esc(s.id)}" ${on.includes(s.id) ? 'checked' : ''}> ${esc(s.name)} <small>${exDur(s.minutes)}</small></label>`).join('')}</fieldset>` : '<p class="ex-run">No site is available right now.</p>'}
      ${plan.length ? `<ol class="ex-plan">${plan.map(q => { const m = v.sites.find(s => s.id === q.site); return `<li><b>${esc(m.name)}</b><span>${esc(exHeroName(q.hero))} · Power ${fmt(q.power)} / ${fmt(q.target)}</span><span>${exDur(q.minutes)} · ${q.full ? '100%' : exPct(q.bps)}</span><span class="ex-rr">${exRew(q.reward, q.base)}</span></li>`; }).join('')}</ol>
        <p class="ex-plansum"><b>${plan.length}</b> expedition${plan.length === 1 ? '' : 's'} · <b>${full}</b> at full payout</p>
        <div class="ph-qb"><button class="gd-go" type="button" id="exSendAll">Send All (${plan.length})</button><button class="gd-back" type="button" id="exAutoClose">Cancel</button></div>`
      : `<p class="ex-run">${v.free.length ? 'Nothing to plan: no site is selected.' : 'No free heroes right now.'}</p><div class="ph-qb"><button class="gd-back" type="button" id="exAutoClose">Close</button></div>`}`;
  }
  function exClosePanel() {
    const back = exMode.kind === 'site' ? `[data-exsite="${exMode.site}"]` : '#exAuto';
    exMode = { kind: 'none' }; renderExpeditions();
    const f = document.querySelector(`#exPins ${back}`) || $(back.slice(1)) || $('exBack'); if (f) f.focus({ preventScroll: true });
  }
  function exOpenSite(id, from) {
    exMode = { kind: 'site', site: id, focus: from }; renderExpeditions();
    $('exPanel').focus({ preventScroll: !matchMedia('(max-width:900px)').matches });
    if (matchMedia('(max-width:900px)').matches) $('exPanel').scrollIntoView({ block: 'start' });
  }
  // One write: Send (one quote) or Send All (the plan), re-checked in full against the latest stored save.
  function exDispatch(items) {
    if (performance.now() < exLock) return; // just sent: a double click does nothing (a repeat would be stale anyway)
    const base = diskSave() || save; save = base;
    const r = XP.dispatch(base, { rev: exMode.rev, day: exMode.day, items }, Date.now(), exHeroes());
    if (!r.ok) { toast(EX_WHY[r.reason] || 'Couldn’t send. Nothing was changed.'); renderExpeditions(); return; }
    if (!P.store(store, r.save)) { save = base; renderExpeditions(); return toast('Couldn’t save, so nothing was sent. Free up browser storage and try again.'); }
    save = r.save; exLock = performance.now() + 700;
    const msg = r.runs.length === 1 ? `${exHeroName(r.runs[0].hero)} set out for ${XP.missionOf(r.runs[0].site).name}.` : `${r.runs.length} expeditions sent.`;
    exMode = r.runs.length === 1 ? { kind: 'site', site: r.runs[0].site } : { kind: 'none' };
    renderExpeditions(); toast(msg); $('exLive').textContent = ''; $('exLive').textContent = msg;
    ($('exClaimAll').getAttribute('aria-disabled') === 'false' ? $('exClaimAll') : $('exAuto')).focus({ preventScroll: true });
  }
  function exClaim(ids) {
    if (performance.now() < exLock) return;
    const base = diskSave() || save; save = base;
    const r = XP.claim(base, ids, Date.now());
    if (!r.ok) { renderExpeditions(); return toast(r.reason === 'overflow' ? 'That reward would overflow your wallet. Nothing was paid.' : r.reason === 'not-ready' ? 'That expedition isn’t finished yet.' : 'Nothing is ready to claim.'); }
    if (!P.store(store, r.save)) { save = base; renderExpeditions(); return toast('Couldn’t save, so nothing was paid. Free up browser storage and try again.'); }
    save = r.save; exLock = performance.now() + 700;
    const got = Object.entries(r.total).filter(([, n]) => n).map(([k, n]) => `${fmt(n)} ${exResName(k, n)}`).join(', ') || 'nothing (rounded down to 0)';
    const msg = `Claimed ${r.runs.length} expedition${r.runs.length === 1 ? '' : 's'}: ${got}.`;
    renderExpeditions(); toast(msg); $('exLive').textContent = ''; $('exLive').textContent = msg;
    const f = $('exSend') || $('exAuto'); if (f) f.focus({ preventScroll: true });
  }
  $('exBack').addEventListener('click', guildBack);
  $('exAuto').addEventListener('click', () => { if ($('exAuto').getAttribute('aria-disabled') === 'true') return toast('No free hero or no available site right now.'); exMode = { kind: 'auto' }; renderExpeditions(); $('exPanel').focus({ preventScroll: !matchMedia('(max-width:900px)').matches }); if (matchMedia('(max-width:900px)').matches) $('exPanel').scrollIntoView({ block: 'start' }); });
  $('exClaimAll').addEventListener('click', () => { if ($('exClaimAll').getAttribute('aria-disabled') === 'true') return toast('Nothing is ready to claim yet.'); exClaim(null); });
  $('expeditions').addEventListener('click', e => {
    const site = e.target.closest('[data-exsite]'); if (site) return exOpenSite(site.dataset.exsite, `[data-exsite="${site.dataset.exsite}"]`);
    const cl = e.target.closest('[data-exclaim]'); if (cl) return exClaim([cl.dataset.exclaim]);
    const h = e.target.closest('[data-exhero]'); if (h) { exMode.hero = h.dataset.exhero; renderExpeditions(); const f = $('exPanel').querySelector(`[data-exhero="${exMode.hero}"]`); if (f) f.focus(); return; }
    if (e.target.closest('#exSend')) return exMode.quote && exDispatch([exMode.quote]);
    if (e.target.closest('#exSendAll')) return exMode.plan && exMode.plan.length && exDispatch(exMode.plan);
    if (e.target.closest('#exAutoClose')) return exClosePanel();
  });
  $('expeditions').addEventListener('change', e => {
    const c = e.target.closest('[data-exchk]'); if (!c) return;
    exMode.off = exMode.off || new Set(); if (c.checked) exMode.off.delete(c.dataset.exchk); else exMode.off.add(c.dataset.exchk);
    renderExpeditions(); const f = $('exPanel').querySelector(`[data-exchk="${c.dataset.exchk}"]`); if (f) f.focus();
  });
  $('expeditions').addEventListener('keydown', e => { // arrow keys move between hero choices (radio group)
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const bs = [...$('exPanel').querySelectorAll('[data-exhero]')], i = bs.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); const nx = bs[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; nx.click();
  });
  $('sfBack').addEventListener('click', () => { sfHideReveal(); show('hub'); renderHub(); });
  $('sfPulls').addEventListener('click', e => { const b = e.target.closest('[data-pull]'); if (b) doPull(b); });
  $('sfReveal').addEventListener('click', sfHideReveal);
  $('soulforge').addEventListener('keydown', e => { if (e.key === 'Escape' && !$('sfReveal').hidden) sfHideReveal(); });
  $('soulforge').addEventListener('click', e => {
    const h = e.target.closest('.sf-hero'); if (h) return openHero(h.dataset.hero);
    if (e.target.closest('#sfHeroes')) { show('heroes'); renderHeroes(); }
    if (e.target.closest('#sfStory')) openStory();
  });
  // Unlock / Star Up on the hero page: the same freshness rules as a pull
  // Also the Recruit screen's Unlock buttons (data-hero): one action, one spend path (SF.starUp, 50 shards -> 1 star)
  function doStarUp(btn) {
    if (sfBusy) return;
    const id = btn.dataset.hero || heroId, onb = !$('onboard').hidden, rer = () => (onb ? renderOnboard() : renderHero());
    const h = SF.heroSoul(save, id, D);
    if (!h.ready) return toast(h.next ? `Needs ${h.next - h.shards} more ${nm(heroDef(id))} Soul Shards.` : 'Already at maximum Soul Stars.');
    sfBusy = true;
    try {
      if (!sfFresh()) { rer(); return toast('Updated from another tab. Check the shards and try again.'); }
      const r = SF.starUp(save, id, { expectSeq: +btn.dataset.seq, data: D });
      if (!r.ok) { rer(); return toast(r.reason === 'stale' ? 'That screen was out of date. Nothing was spent.' : r.reason === 'shards' ? 'Not enough Soul Shards.' : 'Can’t do that right now.'); }
      const prev = save; save = r.save;
      if (!P.store(store, save)) { save = prev; rer(); return toast('Couldn’t save, so nothing was spent. Free up browser storage and try again.'); }
      rer(); sfBadge();
      toast(r.unlocked ? `${nm(heroDef(r.id))} unlocked at 1★! They can join your squad now.` : `${nm(heroDef(r.id))} reached ${r.star}★ Soul Stars. Prestige and gear unchanged.`);
      const b = onb ? $('obBody').querySelector('[data-recruit]:not([aria-disabled])') || $('obDone') : $('hStarUp'); if (b) b.focus();
    } finally { sfBusy = false; }
  }
  // Another tab saved: pick it up on the screens that show souls (never mid-battle).
  window.addEventListener('storage', e => {
    if (e.key !== null && e.key !== 'heros-unite-save-v1') return;
    if (running || !$('battle').hidden || !$('result').hidden || !$('squad').hidden || !$('arenaFight').hidden) return;
    const disk = diskSave(); if (!disk) return;
    save = disk;
    if (!$('armies').hidden) renderArmies(); else if (!$('armySetup').hidden || !$('armyResult').hidden) { /* keep the draft / the shown ledger */ }
    else if (!$('arenaLobby').hidden) renderArena(); else if (!$('arenaSetup').hidden) { /* keep the draft; Start/Save checks freshness */ }
    else if (!$('outworld').hidden) renderOutworld();
    else if (!$('soulforge').hidden) renderSoulforge(); else if (!$('hero').hidden) renderHero(); else if (!$('heroes').hidden) renderHeroes(); else if (!$('hub').hidden) renderHub();
    sfBadge();
  });

  // ---- Arena (Practice) ----------------------------------------------------------------------------------
  // Lobby (rivals + your saved Defense), Attack Setup / Defense draft, and the auto fight. All rules and the save
  // transitions live in arena.js; this only draws and asks. The defense, the attack team, Story's lastLineup and the
  // Rift squad are separate copies: nothing here writes another one.
  const AR_ROW = { front: 'F', middle: 'M', back: 'B' };
  const arPic = k => (window.HU_ARENA_PICS && window.HU_ARENA_PICS[k]) || `assets/arena/${k}.webp`;
  let arSel = null;   // { mode: 'attack' | 'defense', rival (the exact snapshot shown), team (a draft copy), seqAt }
  let arFight = null; // { s, match, speed, acc, last, seen, done, raf }
  let arBusy = false;
  const arTeamCopy = t => t ? { lineup: t.lineup.map(p => ({ id: p.id, row: p.row })), palId: t.palId, palBond: t.palBond || null } : null;
  const arState = () => AR.arenaOf(save);
  const palDef = id => D.pals.find(p => p.id === id);
  // Power: the same formula the squad screen shows. Your heroes read your save; a rival's read its fixed level.
  const teamPower = t => t ? t.lineup.reduce((a, p) => a + heroPower(heroDef(p.id), true), 0) : 0; // Arena/Armies: no relics
  function rivalPower(r) {
    return r.lineup.reduce((a, p) => { const d = heroDef(p.id), st = E.deriveStats(d, r.level, D, { prestige: r.prestige, slots: {} }, {});
      return a + powerOf(d, st, P.TIERS.filter(t => d[t]).length * (r.skill - 1)); }, 0);
  }
  const arFace = (id, row, cls) => `<span class="ar-f ${cls || ''}" title="${esc(nm(heroDef(id)))}${row ? `, ${row} row` : ''}"><span class="ar-fi">${S.svg(id, 'face', true)}${row ? `<b class="ar-rt">${AR_ROW[row]}</b>` : ''}</span><small>${esc(nm(heroDef(id)))}</small></span>`;
  const arPalFace = (palId, bond) => { const pd = palDef(palId); return pd ? `<span class="ar-f pal" title="${esc(nm(pd))}, Pal${bond ? `, bonded to ${esc(nm(heroDef(bond)))}` : ''}"><span class="ar-fi">${S.svg(palId, 'face', true)}</span><small>${esc(nm(pd))} · Pal${bond ? ` → ${esc(nm(heroDef(bond)))}` : ''}</small></span>` : ''; };
  const arFaces = t => E.formationOrder(t.lineup, D).map(p => arFace(p.id, p.row)).join('') + arPalFace(t.palId, palDef(t.palId) && palDef(t.palId).bond ? t.palBond : null);
  function arFresh() { // another tab changed the Arena save since this screen drew: adopt it and refuse
    const disk = diskSave(); if (!disk) return true;
    if (AR.arenaOf(disk).seq === arState().seq) return true;
    save = AR.normalize(disk); return false;
  }
  function openArena() {
    for (const [id, k] of [['arBg', 'colosseum-lobby'], ['asBg', 'colosseum-lobby'], ['arCrest', 'arena-crest'], ['asCrest', 'arena-crest'], ['afBg', 'colosseum-battle']]) { const im = $(id); if (!im.getAttribute('src')) im.src = arPic(k); }
    arSel = null; show('arenaLobby'); renderArena(); $('arBack').focus({ preventScroll: true });
  }
  function renderArena() {
    const a = arState(), src = AR.PRACTICE, rivals = src.list(save);
    $('arMode').textContent = 'Practice · NPC opponents';
    $('arRivals').innerHTML = rivals.map((r, i) => `<li class="ar-card"><small class="ar-k">Practice rival ${i + 1} · Lv ${r.level}</small><h4>${esc(r.name)}</h4>
      <div class="ar-faces">${E.formationOrder(r.lineup, D).map(p => arFace(p.id, p.row, 'sm')).join('')}</div>
      <p class="ar-pow"><span>Squad power</span><b>${fmt(rivalPower(r))}</b></p>
      <button class="ar-btn main" data-attack="${esc(r.id)}" data-ver="${r.version}" aria-label="Attack ${esc(r.name)}, power ${fmt(rivalPower(r))}">Attack</button></li>`).join('');
    $('arRefresh').hidden = src.sets < 2;
    const d = a.defense, ok = d && AR.checkTeam(save, d, D).ok;
    $('arDef').innerHTML = `<div class="ar-def-h"><div><h3 class="ar-h" id="arDefH">Your Defense Team</h3>
        <p class="ar-sub">${d ? 'Saved separately from the heroes you take into an attack. In Practice it’s a local template: nobody fights it yet.' : 'No Defense Team saved yet. Set one so it’s ready when Arena goes online.'}</p></div>
        <div class="ar-def-s">${d ? `<small>Saved defense</small><b>${fmt(teamPower(d))} power</b>` : ''}<button class="ar-btn main" id="arEditDef">${d ? 'Edit Defense' : 'Set Defense'}</button></div></div>
      ${d ? `<div class="ar-faces big">${arFaces(d)}</div>${ok ? '' : `<p class="ar-warn">${esc(AR.checkTeam(save, d, D).errors[0])}</p>`}` : '<p class="ar-empty">Empty: no heroes on defense.</p>'}`;
    $('arRules').innerHTML = `<ul><li>Both squads fight on auto, by the same rules: every ult, skill, passive and Pal works for either side. The fight is seeded, so a match always plays out the same way.</li>
      <li>Time cap ${AR.MAX_SECS}s. If both squads are still standing, it’s a <b>draw</b>: no win, no loss.</li>
      <li>Practice is free: no Energy, no attempts, and no rewards (no gold, XP, gear, shards or charges).</li>
      ${AR.NOT_IN_ARENA.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  }
  // A starting draft: a copy of the given team if it's still legal, else your last Story/Rift squad, else the first
  // legal five from your unlocked heroes. Always a fresh copy, never the saved object.
  function arPrefill(t) {
    for (const c of [t, save.lastLineup && { lineup: save.lastLineup, palId: save.lastPal, palBond: save.lastBond }]) {
      const x = arTeamCopy(c); if (x && AR.checkTeam(save, x, D).ok) return x;
    }
    const lineup = [], cap = {};
    for (const d of D.heroes) {
      if (lineup.length >= D.rules.squadSize || !SF.owns(save, d.id, D)) continue;
      const row = d.rows.find(r => (cap[r] || 0) < D.rules.rowCap); if (!row) continue;
      cap[row] = (cap[row] || 0) + 1; lineup.push({ id: d.id, row });
    }
    return { lineup, palId: D.pals[0].id, palBond: null };
  }
  function openSetup(mode, rivalId) {
    const a = arState();
    if (mode === 'attack') {
      const r = AR.PRACTICE.get(rivalId); if (!r) return renderArena();
      arSel = { mode, rival: r, team: arPrefill(a.attack), seqAt: a.seq };
    } else arSel = { mode, rival: null, team: arPrefill(a.defense), seqAt: a.seq };
    show('arenaSetup'); renderSetup(); $(mode === 'attack' ? 'asBackArena' : 'asCancel').focus({ preventScroll: true });
  }
  function arTeamErr() {
    const t = arSel.team, v = AR.checkTeam(save, t, D);
    if (!t.lineup.length) return `Pick ${D.rules.squadSize} heroes.`;
    return v.ok ? '' : v.errors[0];
  }
  function renderSetup() {
    const t = arSel.team, atk = arSel.mode === 'attack', r = arSel.rival, pal = palDef(t.palId);
    if (pal && pal.bond && !t.lineup.some(p => p.id === t.palBond)) t.palBond = t.lineup[0] ? t.lineup[0].id : null;
    if (pal && !pal.bond) t.palBond = null;
    $('asMode').textContent = atk ? 'Attack setup · Practice' : 'Defense draft · Practice';
    $('asTop').innerHTML = atk
      ? `<div class="as-opp"><div><h3 class="ar-h">Opponent defense</h3><p class="as-rn">${esc(r.name)}</p><p class="ar-sub">Lv ${r.level} · ${fmt(rivalPower(r))} power · read-only</p></div>
          <div class="ar-faces big">${arFaces(r)}</div><button class="ar-btn" id="asBackArena">Back to Arena</button></div>`
      : `<div class="as-opp"><div><h3 class="ar-h">Editing your Defense Team</h3><p class="ar-sub">This is a draft. Only <b>Save Defense</b> changes your saved defense; Cancel leaves it as it was.</p></div>
          <div class="as-defbtns"><button class="ar-btn" id="asCancel">Cancel</button></div></div>`;
    $('asPickH').textContent = atk ? 'Choose your attacking heroes' : 'Choose your defenders';
    $('asPickSub').textContent = atk ? 'Changes are for this match only. Your saved defense and your Story squad won’t change.' : 'Unlocked heroes only. A hero can be on both your defense and an attack.';
    const owned = D.heroes.filter(d => SF.owns(save, d.id, D));
    $('asRoster').innerHTML = owned.map(d => { const on = t.lineup.some(p => p.id === d.id);
      return `<button class="as-h${on ? ' on' : ''}" data-ah="${esc(d.id)}" aria-pressed="${on}" aria-label="${esc(nm(d))}, ${esc(d.role)}, rows ${d.rows.join(' or ')}${on ? ', in team' : ''}">
        <span class="ar-fi">${S.svg(d.id, 'face', true)}${on ? '<b class="as-tick" aria-hidden="true">✓</b>' : ''}</span><small>${esc(nm(d))}</small><span class="as-rows">${D.rules.rows.map(rw => `<i class="${d.rows.includes(rw) ? 'ok' : ''}">${AR_ROW[rw]}</i>`).join('')}</span></button>`; }).join('');
    const err = arTeamErr(), order = E.formationOrder(t.lineup, D);
    const slots = order.map(p => { const d = heroDef(p.id), alt = d.rows.length > 1;
      return `<span class="as-slot"><button class="as-rm" data-arm="${esc(p.id)}" aria-label="Remove ${esc(nm(d))}">${arFace(p.id, p.row, 'sm')}</button>
        <button class="as-row" data-arow="${esc(p.id)}" ${alt ? '' : 'disabled'} aria-label="${esc(nm(d))}: ${p.row} row${alt ? '. Change row' : ', only row'}">${cap(p.row)}${alt ? ' ⇄' : ''}</button></span>`; });
    while (slots.length < D.rules.squadSize) slots.push('<span class="as-slot empty"><span class="ar-fi"></span><small>Empty</small></span>');
    const bondHeroes = pal && pal.bond ? order : [];
    $('asTray').innerHTML = `<div class="as-tray-h"><h3 class="ar-h" id="asTrayH">${atk ? 'Your Attack Team' : 'Defense draft'} · ${t.lineup.length}/${D.rules.squadSize}</h3><b class="as-pow">${fmt(teamPower(t))} power</b></div>
      <div class="as-slots">${slots.join('')}</div>
      <div class="as-pal"><span class="as-pal-l">Pal</span>${D.pals.map(p => `<button class="as-palb${p.id === t.palId ? ' on' : ''}" data-apal="${esc(p.id)}" aria-pressed="${p.id === t.palId}" title="${esc(p.passive)} ${esc(p.trigger)}"><span class="ar-fi">${S.svg(p.id, 'face', true)}</span>${esc(nm(p))}</button>`).join('')}</div>
      ${bondHeroes.length ? `<div class="as-pal"><span class="as-pal-l">Bond</span>${bondHeroes.map(p => `<button class="as-bond${p.id === t.palBond ? ' on' : ''}" data-abond="${esc(p.id)}" aria-pressed="${p.id === t.palBond}">${esc(nm(heroDef(p.id)))}</button>`).join('')}</div>` : ''}
      <div class="as-go"><p class="as-err" id="asErr" role="status">${esc(err || (atk ? `Ready: ${t.lineup.length} heroes, legal rows, ${esc(nm(pal))} as Pal.` : 'Ready to save.'))}</p>
        ${atk ? `<button class="ar-btn main big" id="asStart" ${err ? 'disabled' : ''} aria-describedby="asErr">Start Battle</button>`
          : `<button class="ar-btn" id="asCancel2">Cancel</button><button class="ar-btn main big" id="asSave" ${err ? 'disabled' : ''} aria-describedby="asErr">Save Defense</button>`}</div>`;
  }
  function arToggle(id) {
    const t = arSel.team, i = t.lineup.findIndex(p => p.id === id);
    if (i >= 0) { t.lineup.splice(i, 1); return; }
    if (t.lineup.length >= D.rules.squadSize) return toast('Team is full. Tap a hero in the team to remove them.');
    const d = heroDef(id), row = d.rows.find(r => t.lineup.filter(p => p.row === r).length < D.rules.rowCap);
    if (!row) return toast(`No room for ${nm(d)}: the ${d.rows.join(' and ')} ${d.rows.length > 1 ? 'rows are' : 'row is'} full.`);
    t.lineup.push({ id, row });
  }
  function arCycleRow(id, team) {
    const t = team || arSel.team, p = t.lineup.find(x => x.id === id), d = heroDef(id);
    const opts = d.rows.filter(r => r !== p.row && t.lineup.filter(x => x.row === r).length < D.rules.rowCap);
    if (!opts.length) return toast(`${nm(d)} can’t move: the other row${d.rows.length > 2 ? 's are' : ' is'} full.`);
    const all = d.rows, next = all.slice(all.indexOf(p.row) + 1).concat(all.slice(0, all.indexOf(p.row))).find(r => opts.includes(r));
    p.row = next;
  }
  $('arenaSetup').addEventListener('click', e => {
    const q = sel => e.target.closest(sel);
    let b;
    if (q('#asTown')) { arSel = null; show('hub'); renderHub(); return; }
    if (q('#asBackArena') || q('#asCancel') || q('#asCancel2')) { const wasDef = arSel && arSel.mode === 'defense'; arSel = null; show('arenaLobby'); renderArena(); if (wasDef) toast('Defense unchanged.'); const f = $(wasDef ? 'arEditDef' : 'arBack'); if (f) f.focus(); return; }
    if (q('#asStart')) return arStart();
    if (q('#asSave')) return arSaveDefense();
    let focusSel = null;
    if ((b = q('[data-ah]'))) { arToggle(b.dataset.ah); focusSel = `[data-ah="${b.dataset.ah}"]`; }
    else if ((b = q('[data-arm]'))) { arToggle(b.dataset.arm); }
    else if ((b = q('[data-arow]'))) { arCycleRow(b.dataset.arow); focusSel = `[data-arow="${b.dataset.arow}"]`; }
    else if ((b = q('[data-apal]'))) { arSel.team.palId = b.dataset.apal; focusSel = `[data-apal="${b.dataset.apal}"]`; }
    else if ((b = q('[data-abond]'))) { arSel.team.palBond = b.dataset.abond; focusSel = `[data-abond="${b.dataset.abond}"]`; }
    else return;
    renderSetup();
    const f = focusSel && $('arenaSetup').querySelector(focusSel); if (f) f.focus({ preventScroll: true });
  });
  function arSaveDefense() {
    if (arBusy || !arSel) return; arBusy = true;
    try {
      if (!arFresh()) { arSel.seqAt = arState().seq; renderSetup(); return toast('Arena changed in another tab. Check your draft and save again.'); }
      const r = AR.saveDefense(save, arSel.team, { expectSeq: arSel.seqAt, data: D });
      if (!r.ok) { if (r.reason === 'stale') arSel.seqAt = arState().seq; renderSetup(); return toast(r.reason === 'stale' ? 'That screen was out of date. Press Save Defense again.' : (r.errors && r.errors[0]) || 'Can’t save that defense.'); }
      save = r.save; P.store(store, save); arSel = null;
      show('arenaLobby'); renderArena(); toast('Defense saved.'); const f = $('arEditDef'); if (f) f.focus();
    } finally { arBusy = false; }
  }
  function arStart() {
    if (arBusy || !arSel || arSel.mode !== 'attack') return;
    arBusy = true;
    try {
      if (!arFresh()) { arSel.seqAt = arState().seq; renderSetup(); return toast('Arena changed in another tab. Check the setup and press Start Battle again.'); }
      const live = AR.PRACTICE.get(arSel.rival.id), listed = live && AR.PRACTICE.list(save).some(x => x.id === live.id);
      if (!live || !listed || live.version !== arSel.rival.version) { // the opponent changed under the preview: show the new one, ask again
        if (!live || !listed) { arSel = null; show('arenaLobby'); renderArena(); return toast('That opponent is no longer listed. Nothing was spent.'); }
        arSel.rival = live; arSel.seqAt = arState().seq; renderSetup(); return toast('The opponent’s team changed. Check it and press Start Battle again.');
      }
      const r = AR.startMatch(save, { rivalId: arSel.rival.id, version: arSel.rival.version, team: arSel.team, expectSeq: arSel.seqAt, seed: Math.floor(cryptoRng() * 4294967295) + 1, at: Date.now() }, { data: D });
      if (!r.ok) {
        if (r.reason === 'rival-changed') { arSel.rival = r.rival; arSel.seqAt = arState().seq; renderSetup(); return toast('The opponent’s team changed. Check it and press Start Battle again.'); }
        if (r.reason === 'stale') arSel.seqAt = arState().seq;
        renderSetup(); return toast(r.reason === 'stale' ? 'That screen was out of date. Press Start Battle again.' : r.reason === 'pending' ? 'A match is still being settled.' : (r.errors && r.errors[0]) || 'Can’t start that match.');
      }
      save = r.save; P.store(store, save); // the pending match and the remembered attack team are stored before the fight draws
      arSel = null; arPlay(r.match);
    } finally { arBusy = false; }
  }

  // ---- Arena fight view ---------------------------------------------------------------------------------
  const COLS = [['back', 'middle', 'front'], ['front', 'middle', 'back']];
  // am (Armies): { series, i, results } plays round i of a started series from its frozen inputs
  function arPlay(match, am) {
    const s = AR.createMatch(am ? AM.roundOpts(am.series, am.i, D) : AR.matchOpts(match, D));
    const speed = am && arFight && arFight.am ? arFight.speed : 1;
    arFight = { s, match, am: am || null, speed, acc: 0, last: 0, seen: 0, done: false, raf: 0 };
    $('afYou').textContent = am ? `${AM.SLOTS[am.i].name} · Your attack` : 'Your attack'; $('afThem').textContent = am ? am.series.rivalName : match.rivalName;
    $('afSeries').hidden = !am; if (am) amSeriesHud(am);
    for (const side of [0, 1]) {
      const units = s.sides[side].units;
      $('afSide' + side).innerHTML = units.map(u => {
        const col = COLS[side].indexOf(u.row) + 1, same = units.filter(x => x.row === u.row), k = same.indexOf(u);
        const gr = same.length === 1 ? '1 / span 2' : String(k + 1);
        return `<div class="au" data-uid="${esc(u.uid)}" style="grid-column:${col};grid-row:${gr}" aria-label="${side ? 'Enemy' : 'Your'} ${esc(u.name)}">
          <div class="au-pic">${S.svg(u.id)}</div><div class="au-bars"><i class="hp"><b></b></i><i class="en"><b></b></i></div><span class="au-n">${esc(u.name)}</span><span class="au-fx"></span></div>`; }).join('');
    }
    $('afResult').hidden = true; document.querySelector('.af-ctrl').hidden = false; $('afSpeed').textContent = `Speed ${speed}×`;
    show('arenaFight'); arDraw(); $('afSkip').focus({ preventScroll: true });
    arFight.last = performance.now(); arFight.raf = requestAnimationFrame(arLoop);
  }
  const auEl = uid => $('afStage').querySelector(`.au[data-uid="${CSS.escape(uid)}"]`);
  function arFloat(uid, text, cls) {
    const el = auEl(uid); if (!el) return;
    const f = document.createElement('span'); f.className = 'af-fl ' + (cls || ''); f.textContent = text;
    el.querySelector('.au-fx').appendChild(f); setTimeout(() => f.remove(), REDUCE ? 400 : 900);
  }
  function arEvents() {
    const F = arFight, ev = F.s.events, skipFx = F.speed > 2;
    for (; F.seen < ev.length; F.seen++) {
      const e = ev[F.seen];
      if (e.type === 'dmg' && e.amount > 0) arFloat(e.target, fmt(e.amount) + (e.crit ? '!' : ''), e.crit ? 'crit' : '');
      else if (e.type === 'heal') arFloat(e.target, '+' + fmt(e.amount), 'heal');
      else if (e.type === 'dodge') arFloat(e.target, 'Dodge', 'miss');
      else if (e.type === 'block') arFloat(e.target, 'Block', 'miss');
      else if (e.type === 'ult') { const u = auEl(e.source); $('afCall').textContent = `${e.source.startsWith('0') ? 'Your' : 'Enemy'} ${nm(heroDef(e.source.split(':')[1]))}: ${e.name}`; if (u && !REDUCE && !skipFx) playAttack(u, e.source.split(':')[1], true); }
      else if (e.type === 'attack' && !REDUCE && !skipFx) { const u = auEl(e.source); if (u && !u.classList.contains('dead')) playAttack(u, e.source.split(':')[1], false); }
      else if (e.type === 'pal') arFloat(e.target || e.source, e.text, 'pal');
    }
  }
  function arDraw() {
    const s = arFight.s;
    for (const sd of s.sides) for (const u of sd.units) {
      const el = auEl(u.uid); if (!el) continue;
      el.querySelector('.hp b').style.width = Math.max(0, 100 * u.hp / u.maxHp) + '%';
      el.querySelector('.en b').style.width = u.energy + '%';
      el.classList.toggle('dead', !u.alive); el.classList.toggle('shield', u.shield > 0); el.classList.toggle('stun', u.stunT > 0);
    }
    $('afClock').textContent = `${Math.floor(s.time)}s / ${AR.MAX_SECS}s`;
  }
  function arLoop(ts) {
    const F = arFight; if (!F || F.done) return;
    const dt = Math.min(0.25, (ts - F.last) / 1000); F.last = ts;
    F.acc += dt * F.speed;
    while (F.acc >= AR.DT && !F.s.over) { AR.stepMatch(F.s); F.acc -= AR.DT; }
    arEvents(); arDraw();
    if (F.s.over) return arEnd();
    F.raf = requestAnimationFrame(arLoop);
  }
  function arEnd() {
    const F = arFight; if (!F || F.done) return;
    F.done = true; cancelAnimationFrame(F.raf);
    while (!F.s.over) AR.stepMatch(F.s);
    F.seen = F.s.events.length; arDraw();
    if (F.am) return amRoundEnd(F);
    // settle once, through the match id: arena.js replays the stored snapshot itself; the UI's copy is only for show
    const r = AR.settle(save, F.match.id, { data: D, at: Date.now() });
    let res = F.s.winner;
    if (r.ok) { save = r.save; P.store(store, save); res = r.result.winner; if (res !== F.s.winner) console.error('Arena replay mismatch', F.s.winner, res); }
    const word = res === 'attack' ? 'Victory' : res === 'defense' ? 'Defeat' : 'Draw';
    const alive = side => F.s.sides[side].units.filter(u => u.alive).length;
    $('afResult').innerHTML = `<h3 id="afResH" class="af-r ${res}">${word}</h3>
      <p>${res === 'draw' ? `Time ran out after ${AR.MAX_SECS}s with both squads standing. Draws don’t count as a win or a loss.` : `${res === 'attack' ? 'You beat' : 'You lost to'} <b>${esc(F.match.rivalName)}</b> in ${F.s.time.toFixed(1)}s.`}</p>
      <p class="ar-sub">Standing: you ${alive(0)}/5 · them ${alive(1)}/5. Practice: no rewards, nothing else in your save changed. ${r.ok ? 'Logged.' : 'Already logged.'}</p>
      <div class="af-rb"><button class="ar-btn" id="afAgain">Attack setup</button><button class="ar-btn main" id="afBack">Back to Arena</button></div>`;
    $('afResult').hidden = false; document.querySelector('.af-ctrl').hidden = true; $('afBack').focus({ preventScroll: true });
  }
  $('afSpeed').addEventListener('click', () => { if (!arFight) return; arFight.speed = arFight.speed >= 4 ? 1 : arFight.speed * 2; $('afSpeed').textContent = `Speed ${arFight.speed}×`; });
  $('afSkip').addEventListener('click', () => { if (arFight && !arFight.done) arEnd(); });
  $('afResult').addEventListener('click', e => {
    if (e.target.closest('#amNext')) return amNextRound();
    if (e.target.closest('#amSkipAll') || e.target.closest('#amToResult')) return amFinish();
    if (e.target.closest('#afBack')) { arFight = null; show('arenaLobby'); renderArena(); }
    else if (e.target.closest('#afAgain')) { const id = arFight.match.rivalId; arFight = null; show('arenaLobby'); renderArena();
      if (AR.PRACTICE.list(save).some(r => r.id === id)) openSetup('attack', id); }
  });
  // ---- Armies (Practice ladder) ---------------------------------------------------------------------------
  // Lobby (rung, saved defense armies, rivals), the three-squad editor (attack draft or defense draft), round-by-round
  // playback in the Arena fight view, and the series ledger. Rules and save transitions live in armies.js.
  const amPic = k => (window.HU_ARMIES_PICS && window.HU_ARMIES_PICS[k]) || `assets/armies/${k}.webp`;
  let amSel = null;  // { mode: 'attack' | 'defense', rival (snapshot shown), squads (3 draft copies), trial, active, seqAt, confirm }
  let amRun = null;  // { series (frozen at Start), i (round on screen), results (what the screen showed), entry (settled log entry) }
  let amBusy = false, amFindOpen = false;
  const amState = () => AM.armiesOf(save);
  const amArmyCopy = a => a ? a.map(arTeamCopy) : null;
  const amStd = (i, cls) => `<img class="am-std ${cls || ''}" src="${esc(amPic(AM.SLOTS[i].art))}" alt="" aria-hidden="true" draggable="false">`;
  const amRivalPow = (t, level) => rivalPower({ lineup: t.lineup, level, prestige: 1, skill: 1 });
  const amFaces = t => t && t.lineup.length ? E.formationOrder(t.lineup, D).map(p => arFace(p.id, p.row, 'sm')).join('') + arPalFace(t.palId, palDef(t.palId) && palDef(t.palId).bond ? t.palBond : null) : '<span class="am-none">Empty squad</span>';
  const amSquadHtml = (t, i, power) => `<div class="am-sq">${amStd(i)}<div class="am-sqm"><b class="am-sqn">${AM.SLOTS[i].name} squad</b><div class="ar-faces am-faces">${amFaces(t)}</div></div>
    <p class="am-sqp"><small>Power</small><b>${fmt(power != null ? power : teamPower(t))}</b></p></div>`;
  const amListFaces = l => (l || []).map(x => { const [id, row] = x.split('@'); return arFace(id, row, 'sm'); }).join('');
  const amWord = r => ({ win: 'Won', loss: 'Lost', draw: 'Draw', 'not-played': 'Not played' })[r] || r;
  function amFresh() {
    const disk = diskSave(); if (!disk) return true;
    if (AM.armiesOf(disk).seq === amState().seq) return true;
    save = disk; return false;
  }
  function amArt() {
    for (const id of ['amBg', 'ksBg', 'krBg']) { const im = $(id); if (!im.getAttribute('src')) im.src = amPic('mustering-hall'); }
    for (const id of ['amCrest', 'ksCrest', 'krCrest']) { const im = $(id); if (!im.getAttribute('src')) im.src = arPic('arena-crest'); }
    const fb = $('afBg'); if (!fb.getAttribute('src')) fb.src = arPic('colosseum-battle');
  }
  function openArmies(focusId) {
    amArt(); amSel = null; amRun = null; show('armies'); renderArmies();
    const f = $(focusId || 'amTown'); if (f) f.focus({ preventScroll: true });
  }
  function renderArmies() {
    const a = amState(), own = AM.ownedCount(save, D), need = AM.needed(), d = a.defenses, dc = d && AM.checkArmy(save, d, { data: D });
    $('amLadder').innerHTML = `<div class="am-lad"><div><small class="ar-k">Practice ladder · saved in this browser</small>
        <h3 class="ar-h" id="amLadderH">Practice rung ${a.rung + 1} <span class="am-of">of ${AM.CFG.rungs}</span></h3>
        <p class="am-win">Win 2 of up to 3 battles to move up.</p>
        <p class="ar-sub">One rung per series win. Losses and draws never move you down. This is a local practice ladder against NPC armies, not a shared rank: no Energy, attempts or rewards.</p></div>
      <div class="am-acts"><button class="ar-btn" id="amLogBtn" aria-haspopup="dialog">Series log</button><button class="ar-btn main big" id="amFindBtn" aria-expanded="${amFindOpen}" aria-controls="amFind">Find opponent</button></div></div>
      <ol class="am-rungs" aria-label="Practice rungs">${Array.from({ length: AM.CFG.rungs }, (_, i) => `<li class="${i < a.rung ? 'done' : i === a.rung ? 'now' : ''}"${i === a.rung ? ' aria-current="step"' : ''}>${i + 1}</li>`).join('')}</ol>`;
    const short = own < need;
    $('amDef').innerHTML = `<div class="ar-def-h"><div><h3 class="ar-h" id="amDefH">Your defense armies</h3>
        <p class="ar-sub">${d ? 'Three squads in a fixed order, saved separately from your attack drafts and from single Arena. In Practice nobody attacks them yet.' : 'No defense armies saved yet.'}</p>
        ${short ? `<p class="ar-warn">Armies needs ${need} unlocked heroes: 3 squads of ${AM.CFG.squadSize}, no hero twice. You have ${own}. Unlock more in the Soulforge; until then you can attack with trial teams.</p>` : ''}</div>
        <div class="ar-def-s">${d ? `<small>Total power</small><b>${fmt(d.reduce((x, t) => x + teamPower(t), 0))}</b>` : ''}<button class="ar-btn main" id="amEditDef" ${short ? 'disabled' : ''}>${d ? 'Edit defenses' : 'Set defenses'}</button></div></div>
      ${d ? `<div class="am-rows">${d.map((t, i) => amSquadHtml(t, i)).join('')}</div>${dc.ok ? '' : `<p class="ar-warn">${esc(dc.errors[0])}</p>`}` : '<p class="ar-empty">Empty: no defense squads.</p>'}`;
    $('amFind').hidden = !amFindOpen;
    $('amFind').innerHTML = amFindOpen ? `<h3 class="ar-h" id="amFindH">Practice rivals · rung ${a.rung + 1}</h3>
      <ul class="ar-rivals am-rivals">${AM.SOURCE.list(save).map(r => { const pw = r.squads.reduce((x, t) => x + amRivalPow(t, r.level), 0);
        return `<li class="ar-card"><small class="ar-k">NPC army · Lv ${r.level}</small><h4>${esc(r.name)}</h4>
          <div class="am-mini">${r.squads.map((t, i) => `<div class="am-mrow">${amStd(i, 'sm')}<span class="ar-faces">${E.formationOrder(t.lineup, D).map(p => arFace(p.id, p.row, 'sm')).join('')}</span></div>`).join('')}</div>
          <p class="ar-pow"><span>Army power</span><b>${fmt(pw)}</b></p>
          <button class="ar-btn main" data-amscout="${esc(r.id)}" aria-label="Scout ${esc(r.name)}, army power ${fmt(pw)}">Scout &amp; set up attack</button></li>`; }).join('')}</ul>` : '';
    $('amRules').innerHTML = `<ul><li>Up to three battles: your squad 1 vs their squad 1, then 2 vs 2, then 3 vs 3. The first side to two wins takes the series; a third battle that can’t change it is not played.</li>
      <li>Every battle is a fresh Arena fight under the normal Arena rules: full HP, energy and cooldowns. Nothing carries over between battles.</li>
      <li>Time cap ${AR.MAX_SECS}s per battle. A timeout is a draw and counts for neither side. Only a 2–0 or 2–1 series win moves you up, one rung.</li>
      <li>${AM.CFG.squadSize} heroes per squad. No hero and no Pal in two squads of the same army. The same hero can be on your defense and in an attack.</li>
      <li>You choose and order your attack squads after scouting; the order locks when the series starts. The defender’s order is fixed.</li>
      <li>Practice is free: no Energy, attempts, claims or rewards.</li></ul>`;
  }
  // A starting draft (always copies). Attack: last attack draft, else saved defenses, else a legal preset; trial teams
  // when fewer than the needed heroes are owned. Defense: saved defenses, else a legal preset of owned heroes.
  function amPrefill(mode, trial) {
    const a = amState(), ok = (sq, tr) => sq && AM.checkArmy(save, sq, { data: D, trial: tr }).ok;
    if (trial) return amArmyCopy(a.attack && a.attack.trial && ok(a.attack.squads, true) ? a.attack.squads : AM.TRIAL);
    const cands = mode === 'attack' ? [a.attack && a.attack.squads, a.defenses] : [a.defenses];
    for (const sq of cands.concat(AM.ARMIES.map(x => x.squads))) if (ok(sq, false)) return amArmyCopy(sq);
    return [0, 1, 2].map(() => ({ lineup: [], palId: '', palBond: null }));
  }
  function openArmySetup(mode, rivalId) {
    const a = amState(), short = AM.ownedCount(save, D) < AM.needed();
    if (mode === 'defense' && short) return toast(`Defense armies need ${AM.needed()} unlocked heroes.`);
    let rival = null;
    if (mode === 'attack') { rival = AM.SOURCE.get(save, rivalId); if (!rival) return renderArmies(); }
    const trial = mode === 'attack' && short;
    amSel = { mode, rival, squads: amPrefill(mode, trial), trial, active: 0, seqAt: a.seq, confirm: false };
    amArt(); show('armySetup'); renderArmySetup(); $('ksCancel').focus({ preventScroll: true });
  }
  function renderArmySetup() {
    const A_ = amSel, atk = A_.mode === 'attack', r = A_.rival, own = AM.ownedCount(save, D), need = AM.needed();
    A_.squads.forEach(t => { const pal = palDef(t.palId);
      if (pal && pal.bond && !t.lineup.some(p => p.id === t.palBond)) t.palBond = t.lineup[0] ? t.lineup[0].id : null;
      if (!pal || !pal.bond) t.palBond = null; });
    const c = AM.checkArmy(save, A_.squads, { data: D, trial: A_.trial });
    $('ksMode').textContent = atk ? (A_.trial ? 'Attack setup · Trial teams' : 'Attack setup · Practice') : 'Defense armies · draft';
    $('ksTop').innerHTML = (atk
      ? `<div class="ks-toph"><div><h3 class="ar-h">Choose three attacking squads</h3><p class="ar-sub">vs <b class="as-rn">${esc(r.name)}</b> · Lv ${r.level} · practice rung ${r.rung + 1}. Their order is fixed; order yours to match up. These edits are for this series only: your defenses, single Arena and Story squads don’t change.</p></div><button class="ar-btn" id="ksCancel">Cancel</button></div>`
      : `<div class="ks-toph"><div><h3 class="ar-h">Edit defense squads</h3><p class="ar-sub">A draft. Only <b>Save defenses</b> changes your saved defense; Cancel leaves it as it was. Attackers face these squads in this order.</p></div><button class="ar-btn" id="ksCancel">Cancel</button></div>`)
      + (A_.trial ? `<p class="ks-trial" role="note"><b>Trial teams.</b> You have ${own} of the ${need} heroes Armies needs, so these squads borrow heroes for Practice. Borrowed heroes fight at base level 1. Trial teams never unlock heroes, are never saved as a defense, and only work in local Practice. <button class="ar-btn" id="ksTrialReset">Reset to trial preset</button></p>` : '');
    $('ksPairs').after($('ksEdit')); // park the editor before the pairs are redrawn (innerHTML would drop it)
    $('ksPairs').innerHTML = A_.squads.map((t, i) => `<div class="ks-pair${i === A_.active ? ' on' : ''}" role="group" aria-label="${atk ? `Battle ${i + 1}` : `Squad ${i + 1}`}">
      <div class="ks-mine"><small class="ar-k">${atk ? `Battle ${i + 1} · your squad` : `Defense squad ${i + 1}`}${A_.trial ? ' · Trial team' : ''}</small>${amSquadHtml(t, i)}
        <p class="${c.per[i].length ? 'ar-warn' : 'ks-ok'}" id="ksErr${i}">${c.per[i].length ? c.per[i].map(esc).join('<br>') : 'Ready'}</p>
        <div class="ks-btns"><button class="ar-btn${i === A_.active ? ' main' : ''}" data-ksedit="${i}" aria-pressed="${i === A_.active}" aria-describedby="ksErr${i}">${i === A_.active ? 'Editing' : 'Edit squad'}</button>
          <button class="ar-btn" data-ksmove="${i}:-1" ${i ? '' : 'disabled'} aria-label="Move ${AM.SLOTS[i].name} squad up">↑</button><button class="ar-btn" data-ksmove="${i}:1" ${i < 2 ? '' : 'disabled'} aria-label="Move ${AM.SLOTS[i].name} squad down">↓</button></div></div>
      ${atk ? `<span class="ks-vs" aria-hidden="true">vs</span><div class="ks-theirs"><small class="ar-k">${esc(r.name)} · squad ${i + 1} · read-only</small>${amSquadHtml(r.squads[i], i, amRivalPow(r.squads[i], r.level))}</div>` : ''}</div>`).join('');
    const i = A_.active, t = A_.squads[i], pal = palDef(t.palId), size = AM.CFG.squadSize;
    const where = {}, palWhere = {};
    A_.squads.forEach((x, k) => { if (k === i) return; x.lineup.forEach(p => { where[p.id] = k; }); if (x.palId) palWhere[x.palId] = k; });
    const pool = D.heroes.filter(d => A_.trial || SF.owns(save, d.id, D));
    const order = E.formationOrder(t.lineup, D);
    const slots = order.map(p => { const d = heroDef(p.id), alt = d.rows.length > 1;
      return `<span class="as-slot"><button class="as-rm" data-krm="${esc(p.id)}" aria-label="Remove ${esc(nm(d))} from the ${AM.SLOTS[i].name} squad">${arFace(p.id, p.row, 'sm')}</button>
        <button class="as-row" data-krow="${esc(p.id)}" ${alt ? '' : 'disabled'} aria-label="${esc(nm(d))}: ${p.row} row${alt ? '. Change row' : ', only row'}">${cap(p.row)}${alt ? ' ⇄' : ''}</button></span>`; });
    while (slots.length < size) slots.push('<span class="as-slot empty"><span class="ar-fi"></span><small>Empty</small></span>');
    $('ksEdit').innerHTML = `<div class="as-tray-h"><h3 class="ar-h ks-eh" id="ksEditH">${amStd(i, 'sm')}Editing ${AM.SLOTS[i].name} squad · ${t.lineup.length}/${size}</h3><b class="as-pow">${fmt(teamPower(t))} power</b></div>
      <div class="as-slots ks-slots">${slots.join('')}</div>
      <div class="as-pal"><span class="as-pal-l">Pal</span>${D.pals.map(p => { const k = palWhere[p.id];
        return `<button class="as-palb${p.id === t.palId ? ' on' : ''}${k != null ? ' used' : ''}" data-kpal="${esc(p.id)}" aria-pressed="${p.id === t.palId}" title="${esc(p.passive)} ${esc(p.trigger)}"><span class="ar-fi">${S.svg(p.id, 'face', true)}</span>${esc(nm(p))}${k != null ? `<em class="ks-in">${AM.SLOTS[k].name}</em>` : ''}</button>`; }).join('')}</div>
      ${pal && pal.bond ? `<div class="as-pal"><span class="as-pal-l">Bond</span>${order.map(p => `<button class="as-bond${p.id === t.palBond ? ' on' : ''}" data-kbond="${esc(p.id)}" aria-pressed="${p.id === t.palBond}">${esc(nm(heroDef(p.id)))}</button>`).join('')}</div>` : ''}
      <h4 class="ks-ph">${A_.trial ? 'All heroes (trial)' : 'Your unlocked heroes'}</h4>
      <div class="as-roster ks-roster" role="group" aria-label="Heroes for the ${AM.SLOTS[i].name} squad">${pool.map(d => { const on = t.lineup.some(p => p.id === d.id), k = where[d.id], tr = A_.trial && !SF.owns(save, d.id, D);
        return `<button class="as-h${on ? ' on' : ''}${k != null ? ' used' : ''}" data-kh="${esc(d.id)}" aria-pressed="${on}" aria-label="${esc(nm(d))}, ${esc(d.role)}, rows ${d.rows.join(' or ')}${on ? ', in this squad' : ''}${k != null ? `, in the ${AM.SLOTS[k].name} squad` : ''}${tr ? ', trial' : ''}">
          <span class="ar-fi">${S.svg(d.id, 'face', true)}${on ? '<b class="as-tick" aria-hidden="true">✓</b>' : ''}${k != null ? `<em class="ks-in">${AM.SLOTS[k].name}</em>` : tr ? '<em class="ks-in tr">Trial</em>' : ''}</span><small>${esc(nm(d))}</small><span class="as-rows">${D.rules.rows.map(rw => `<i class="${d.rows.includes(rw) ? 'ok' : ''}">${AR_ROW[rw]}</i>`).join('')}</span></button>`; }).join('')}</div>`;
    $('ksPairs').children[i].after($('ksEdit')); // the editor sits right under the squad it edits
    const uniq = new Set(A_.squads.flatMap(x => x.lineup.map(p => p.id))).size;
    const status = c.ok ? `${uniq} unique heroes selected · ${atk ? 'Squad order locks when the series starts.' : 'Ready to save.'}` : `${uniq} unique heroes selected · ${c.errors[0]}`;
    $('ksFoot').innerHTML = A_.confirm && c.ok
      ? `<div class="as-go"><p class="as-err" id="ksStatus" role="status"><b>Lock these three squads and start?</b> Battle 1 is ${AM.SLOTS[0].name} vs their squad 1. Order can’t change once it starts.</p><button class="ar-btn" id="ksBack">Keep editing</button><button class="ar-btn main big" id="ksGo">Lock &amp; start series</button></div>`
      : `<div class="as-go"><p class="as-err" id="ksStatus" role="status">${esc(status)}</p><button class="ar-btn" id="ksCancel2">Cancel</button>${atk
        ? `<button class="ar-btn main big" id="ksStart" ${c.ok ? '' : 'disabled'} aria-describedby="ksStatus">Start Series</button>`
        : `<button class="ar-btn main big" id="ksSave" ${c.ok ? '' : 'disabled'} aria-describedby="ksStatus">Save defenses</button>`}</div>`;
  }
  function amToggle(id) {
    const t = amSel.squads[amSel.active], i = t.lineup.findIndex(p => p.id === id);
    if (i >= 0) { t.lineup.splice(i, 1); return; }
    if (t.lineup.length >= AM.CFG.squadSize) return toast(`A squad holds ${AM.CFG.squadSize}. Tap a hero in the squad to remove them.`);
    const d = heroDef(id), row = d.rows.find(r => t.lineup.filter(p => p.row === r).length < D.rules.rowCap);
    if (!row) return toast(`No room for ${nm(d)}: the ${d.rows.join(' and ')} ${d.rows.length > 1 ? 'rows are' : 'row is'} full.`);
    t.lineup.push({ id, row });
  }
  $('armySetup').addEventListener('click', e => {
    const q = sl => e.target.closest(sl);
    let b, focusSel = null;
    if (q('#ksTown')) { amSel = null; show('hub'); renderHub(); return; }
    if (q('#ksCancel') || q('#ksCancel2')) { const wasDef = amSel && amSel.mode === 'defense'; openArmies(wasDef ? 'amEditDef' : 'amFindBtn'); toast(wasDef ? 'Defenses unchanged.' : 'No series started.'); return; }
    if (!amSel) return;
    if (q('#ksStart')) { amSel.confirm = true; renderArmySetup(); const f = $('ksGo'); if (f) f.focus({ preventScroll: true }); return; }
    if (q('#ksBack')) { amSel.confirm = false; renderArmySetup(); const f = $('ksStart'); if (f) f.focus({ preventScroll: true }); return; }
    if (q('#ksGo')) return amStart();
    if (q('#ksSave')) return amSaveDefenses();
    if (q('#ksTrialReset')) { amSel.squads = amArmyCopy(AM.TRIAL); amSel.active = 0; focusSel = '#ksTrialReset'; }
    else if ((b = q('[data-ksedit]'))) { amSel.active = +b.dataset.ksedit; focusSel = `[data-ksedit="${amSel.active}"]`; }
    else if ((b = q('[data-ksmove]'))) { const [i, dir] = b.dataset.ksmove.split(':').map(Number), j = i + dir, S_ = amSel.squads;
      if (j < 0 || j > 2) return; [S_[i], S_[j]] = [S_[j], S_[i]]; amSel.active = amSel.active === i ? j : amSel.active === j ? i : amSel.active;
      focusSel = `[data-ksmove="${j}:${dir}"]`; if (j === 0 || j === 2) focusSel = `[data-ksmove="${j}:${-dir}"]`; }
    else if ((b = q('[data-kh]'))) { amToggle(b.dataset.kh); focusSel = `[data-kh="${b.dataset.kh}"]`; }
    else if ((b = q('[data-krm]'))) { amToggle(b.dataset.krm); }
    else if ((b = q('[data-krow]'))) { arCycleRow(b.dataset.krow, amSel.squads[amSel.active]); focusSel = `[data-krow="${b.dataset.krow}"]`; }
    else if ((b = q('[data-kpal]'))) { amSel.squads[amSel.active].palId = b.dataset.kpal; focusSel = `[data-kpal="${b.dataset.kpal}"]`; }
    else if ((b = q('[data-kbond]'))) { amSel.squads[amSel.active].palBond = b.dataset.kbond; focusSel = `[data-kbond="${b.dataset.kbond}"]`; }
    else return;
    amSel.confirm = false; renderArmySetup();
    const f = focusSel && $('armySetup').querySelector(focusSel); if (f) f.focus({ preventScroll: true });
  });
  function amSaveDefenses() {
    if (amBusy || !amSel || amSel.mode !== 'defense') return; amBusy = true;
    try {
      if (!amFresh()) { amSel.seqAt = amState().seq; renderArmySetup(); return toast('Armies changed in another tab. Check your draft and save again.'); }
      const r = AM.saveDefenses(save, amSel.squads, { expectSeq: amSel.seqAt, data: D });
      if (!r.ok) { if (r.reason === 'stale') amSel.seqAt = amState().seq; renderArmySetup(); return toast(r.reason === 'stale' ? 'That screen was out of date. Press Save defenses again.' : (r.errors && r.errors[0]) || 'Can’t save those defenses.'); }
      save = r.save; P.store(store, save); openArmies('amEditDef'); toast('Defenses saved.');
    } finally { amBusy = false; }
  }
  function amStart() {
    if (amBusy || !amSel || amSel.mode !== 'attack') return; amBusy = true;
    try {
      amSel.confirm = false;
      if (!amFresh()) { amSel.seqAt = amState().seq; renderArmySetup(); return toast('Armies changed in another tab. Check your squads and press Start Series again.'); }
      const live = AM.SOURCE.get(save, amSel.rival.id);
      if (!live) { openArmies('amFindBtn'); return toast('That rival is no longer listed. Nothing started.'); }
      const r = AM.startSeries(save, { rivalId: amSel.rival.id, version: amSel.rival.version, squads: amSel.squads, trial: amSel.trial, expectSeq: amSel.seqAt, seed: Math.floor(cryptoRng() * 4294967295) + 1, at: Date.now() }, { data: D });
      if (!r.ok) {
        if (r.reason === 'rival-changed') { amSel.rival = r.rival; amSel.seqAt = amState().seq; renderArmySetup(); return toast('The rival army changed. Check it and press Start Series again.'); }
        if (r.reason === 'stale') amSel.seqAt = amState().seq;
        renderArmySetup(); return toast(r.reason === 'stale' ? 'That screen was out of date. Press Start Series again.' : r.reason === 'pending' ? 'A series is still being settled.' : (r.errors && r.errors[0]) || 'Can’t start that series.');
      }
      save = r.save; P.store(store, save); // the pending series (both armies frozen) is stored before anything plays
      amSel = null; amRun = { series: r.series, i: 0, results: [], entry: null };
      arPlay(null, amRun);
    } finally { amBusy = false; }
  }
  // ---- Series playback: each round in the Arena fight view, a score between rounds, then the ledger ----
  function amScore(results) { return [results.filter(x => x === 'win').length, results.filter(x => x === 'loss').length]; }
  function amSeriesHud(am) {
    const [w, l] = amScore(am.results.slice(0, am.i));
    $('afSeries').innerHTML = `<b>Battle ${am.i + 1} of ${AM.CFG.squads}</b><span>You ${w} – ${l} ${esc(am.series.rivalName)}</span>${am.series.trial ? '<em>Trial teams</em>' : ''}<span class="af-sdots" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${am.results[k] || (k === am.i ? 'now' : '')}"></i>`).join('')}</span>`;
  }
  function amRoundEnd(F) {
    const am = F.am, res = F.s.winner === 'attack' ? 'win' : F.s.winner === 'defense' ? 'loss' : 'draw';
    am.results[am.i] = res;
    const [w, l] = amScore(am.results), done = w >= AM.CFG.winsToTake || l >= AM.CFG.winsToTake || am.i >= AM.CFG.squads - 1;
    amSeriesHud(Object.assign({}, am, { i: am.i }));
    const alive = side => F.s.sides[side].units.filter(u => u.alive).length;
    $('afResult').innerHTML = `<h3 id="afResH" class="af-r ${F.s.winner || 'draw'}">Battle ${am.i + 1}: ${amWord(res)}</h3>
      <p>${res === 'draw' ? `Time ran out after ${AR.MAX_SECS}s with both squads standing. A draw counts for neither side.` : `Your ${AM.SLOTS[am.i].name} squad ${res === 'win' ? 'beat' : 'lost to'} <b>${esc(am.series.rivalName)}</b>’s squad ${am.i + 1} in ${F.s.time.toFixed(1)}s.`}</p>
      <p class="am-score">Series: you <b>${w}</b> – <b>${l}</b> ${esc(am.series.rivalName)} · standing ${alive(0)}/${AM.CFG.squadSize} vs ${alive(1)}/${AM.CFG.squadSize}${done && am.i < AM.CFG.squads - 1 ? ' · Battle 3 not played' : ''}</p>
      <div class="af-rb">${done ? '<button class="ar-btn main" id="amToResult">See series result</button>' : '<button class="ar-btn" id="amSkipAll">Skip to series result</button><button class="ar-btn main" id="amNext">Next battle</button>'}</div>`;
    $('afResult').hidden = false; document.querySelector('.af-ctrl').hidden = true; $(done ? 'amToResult' : 'amNext').focus({ preventScroll: true });
  }
  function amNextRound() {
    const run = amRun; if (!run || run.entry || !arFight || !arFight.done || arFight.am !== run) return; // one advance per click
    run.i++; arPlay(null, run);
  }
  // Settle once by series id (armies.js replays every round from the frozen snapshot); the ledger shown is the settled one.
  function amFinish() {
    const run = amRun; if (!run) return;
    if (arFight) { cancelAnimationFrame(arFight.raf); arFight.done = true; arFight = null; }
    if (!run.entry) {
      const r = AM.settleSeries(save, run.series.id, { data: D, at: Date.now() });
      if (r.ok) { save = r.save; P.store(store, save); run.entry = r.entry; }
      else { const disk = diskSave(); if (disk) save = disk; run.entry = amState().log.find(x => x.id === run.series.id) || null; }
      if (run.entry) run.results.forEach((x, k) => { if (x && x !== run.entry.rounds[k].result) console.error('Armies replay mismatch', k, x, run.entry.rounds[k].result); });
    }
    show('armyResult'); renderArmyResult(run.entry); const f = $('krBack'); if (f) f.focus({ preventScroll: true });
  }
  function renderArmyResult(x) {
    if (!x) { $('krBody').innerHTML = '<p class="ar-empty">This series was already settled. It’s in the Series log.</p><div class="af-rb"><button class="ar-btn" id="krLog">Series log</button><button class="ar-btn main" id="krBack">Back to Armies</button></div>'; return; }
    $('krMode').textContent = x.trial ? 'Trial teams' : 'Practice ladder';
    const head = x.result === 'won' ? `Series won ${x.score}` : x.result === 'lost' ? `Series lost ${x.score}` : `No series win · ${x.score}`;
    const rung = x.moved ? `Practice rung ${x.rungBefore + 1} → <b>${x.rungAfter + 1}</b>` : x.result === 'won' ? `Top practice rung: you stay on rung ${x.rungBefore + 1}.` : `No rung change: you stay on rung ${x.rungBefore + 1}. Only a 2–0 or 2–1 series win moves you up.`;
    $('krBody').innerHTML = `<div class="kr-top"><h3 class="ar-h kr-h ${x.result}">${head}</h3><p class="kr-rung">${rung}</p><p class="ar-sub">vs ${esc(x.rivalName)} · Lv ${x.level}${x.trial ? ' · trial teams' : ''} · match ID <code>${esc(x.id)}</code></p></div>
      <div class="kr-cards">${x.rounds.map((rd, i) => `<article class="kr-card ${rd.result}" aria-label="Battle ${i + 1}: ${amWord(rd.result)}">
        <div class="kr-ch">${amStd(i)}<div><small class="ar-k">Battle ${i + 1} · ${AM.SLOTS[i].name}</small><b class="kr-res">${amWord(rd.result)}</b></div></div>
        <p class="ar-sub">${rd.result === 'not-played' ? 'Not played: the series was already decided.' : `${rd.result === 'draw' ? `Time cap reached (${rd.secs}s)` : `${rd.secs}s`} · standing ${rd.standing[0]}/${AM.CFG.squadSize} vs ${rd.standing[1]}/${AM.CFG.squadSize}`}</p>
        <div class="kr-teams"><span class="ar-faces">${amListFaces(rd.attack)}</span><i>vs</i><span class="ar-faces">${amListFaces(rd.defense)}</span></div></article>`).join('')}</div>
      <p class="ar-sub">Your saved defense armies did not change. Practice: no rewards.</p>
      <div class="af-rb"><button class="ar-btn" id="krLog" aria-haspopup="dialog">Series log</button><button class="ar-btn main" id="krBack">Back to Armies</button></div>`;
  }
  $('armyResult').addEventListener('click', e => {
    if (e.target.closest('#krBack')) return openArmies('amFindBtn');
    if (e.target.closest('#krLog')) return amOpenLog(amRun && amRun.series.id);
  });
  function amOpenLog(openId) {
    const L = amState().log, when = t => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    $('amLogBody').innerHTML = L.length ? `<ol class="ar-log am-log">${L.map(x => `<li class="${x.result}"><details${x.id === openId ? ' open' : ''}><summary><b class="ar-res">${x.result === 'won' ? 'Won' : x.result === 'lost' ? 'Lost' : 'No win'}</b>
        <span><b>vs ${esc(x.rivalName)} · ${x.score}</b> <small>${x.trial ? 'Trial teams · ' : ''}Rung ${x.rungBefore + 1}${x.moved ? ` → ${x.rungAfter + 1}` : ''} · ${esc(when(x.at))} · ID ${esc(x.id)}</small></span></summary>
        <ol class="am-lr">${x.rounds.map((rd, i) => `<li class="${rd.result}"><b>Battle ${i + 1} · ${amWord(rd.result)}</b>${rd.secs != null ? ` <small>${rd.secs}s</small>` : ''}<span class="ar-lf">${(rd.attack || []).map(v => `<span class="ar-fi">${S.svg(v.split('@')[0], 'face', true)}</span>`).join('')}<i>vs</i>${(rd.defense || []).map(v => `<span class="ar-fi">${S.svg(v.split('@')[0], 'face', true)}</span>`).join('')}</span></li>`).join('')}</ol></details></li>`).join('')}</ol>`
      : '<p class="ar-empty">No series yet. Practice series show up here.</p>';
    $('amLog').showModal(); $('amLogClose').focus();
    const o = $('amLogBody').querySelector('details[open]'); if (o) o.scrollIntoView({ block: 'nearest' });
  }
  $('amLogClose').addEventListener('click', () => $('amLog').close());
  $('amLog').addEventListener('click', e => { if (e.target === $('amLog')) $('amLog').close(); });
  $('arToArmies').addEventListener('click', () => openArmies('amFindBtn'));
  $('amToArena').addEventListener('click', openArena);
  $('amTown').addEventListener('click', () => { show('hub'); renderHub(); });
  $('armies').addEventListener('click', e => {
    const sc = e.target.closest('[data-amscout]'); if (sc) return openArmySetup('attack', sc.dataset.amscout);
    if (e.target.closest('#amEditDef')) return openArmySetup('defense');
    if (e.target.closest('#amLogBtn')) return amOpenLog(null);
    if (e.target.closest('#amFindBtn')) { amFindOpen = !amFindOpen; renderArmies(); $('amFindBtn').focus({ preventScroll: true }); if (amFindOpen) $('amFind').scrollIntoView({ block: 'nearest', behavior: REDUCE ? 'auto' : 'smooth' }); }
  });
  // ---- Lobby buttons and the log -------------------------------------------------------------------------
  $('goArena').addEventListener('click', openArena);
  $('arBack').addEventListener('click', () => { show('hub'); renderHub(); });
  $('arenaLobby').addEventListener('click', e => {
    const at = e.target.closest('[data-attack]'); if (at) return openSetup('attack', at.dataset.attack);
    if (e.target.closest('#arEditDef')) return openSetup('defense');
  });
  $('arRefresh').addEventListener('click', () => {
    if (arBusy) return; arFresh();
    const r = AR.refreshRivals(save, { expectSeq: arState().seq });
    if (r.ok) { save = r.save; P.store(store, save); toast('New practice rivals.'); }
    renderArena(); $('arRefresh').focus();
  });
  function renderLog() {
    const L = arState().log, when = t => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    $('arLogBody').innerHTML = L.length ? `<ol class="ar-log">${L.map(x => `<li class="${x.result}"><b class="ar-res">${x.result === 'win' ? 'Win' : x.result === 'loss' ? 'Loss' : 'Draw'}</b>
        <span><b>Attack vs ${esc(x.rivalName)}</b> <small>Practice · ${x.secs}s · ${esc(when(x.at))}</small><span class="ar-lf">${x.team.map(id => `<span class="ar-fi">${S.svg(id, 'face', true)}</span>`).join('')}<i>vs</i>${x.foes.map(id => `<span class="ar-fi">${S.svg(id, 'face', true)}</span>`).join('')}</span></span></li>`).join('')}</ol>`
      : '<p class="ar-empty">No matches yet. Practice results show up here; defense results will too once Arena is online.</p>';
  }
  $('arLogBtn').addEventListener('click', () => { renderLog(); $('arLog').showModal(); $('arLogClose').focus(); });
  $('arLogClose').addEventListener('click', () => $('arLog').close());
  $('arLog').addEventListener('click', e => { if (e.target === $('arLog')) $('arLog').close(); });

  // ---- Inventory: browse and inspect owned items (save.inv). Display only: no selling, buying or crafting. ----
  // Class gear stacks by exact item (class + slot + tier), filterable by class and rarity. Pre-class generic pieces
  // live in save.legacyInv: listed in their own section, never equippable or spendable (no conversion yet).
  const INV_TABS = [['all', 'All'], ['equipment', 'Equipment']]; // only categories that exist in the game
  let invTab = 'all', invSel = null, invCls = 'all', invRar = 'all';
  const invIcon = slot => { const u = window.HU_INV && HU_INV.iconUrl(slot); return u ? `<img src="${esc(u)}" alt="" draggable="false">` : `<span class="ii-emoji">${(slotDef(slot) || { icon: '?' }).icon}</span>`; };
  function invItems() {
    const order = GD.slots.map(x => x.id), cls = P.classIds();
    return Object.entries(save.inv || {}).filter(([it, n]) => n > 0 && parseItem(it))
      .map(([it, n]) => Object.assign(parseItem(it), { it, n }))
      .sort((a, b) => b.tier - a.tier || cls.indexOf(a.cls) - cls.indexOf(b.cls) || order.indexOf(a.slot) - order.indexOf(b.slot)); // best rarity first
  }
  const legacyItems = () => Object.entries(save.legacyInv || {}).filter(([, n]) => n > 0).map(([k, n]) => {
    const m = /^([a-z]+)-(\d+)$/.exec(k), sd = m && slotDef(m[1]), r = m && GD.rarity[+m[2] - 1];
    return { k, n, slot: sd ? sd.id : null, label: sd && r ? `${r.name} ${sd.name}` : k, color: r ? r.color : '#888' };
  });
  function invBonusText(slot, star) { // the actual bonus this piece gives when equipped
    const sd = slotDef(slot);
    if (sd.stat === 'atk') return `Attack +${Math.round(sd.pct * star * 100)}% (Physical or Magic, whichever the hero uses)`;
    return gearBonusText(null, slot, star);
  }
  function invTile(q, big) {
    return `<button class="itile${big ? ' big' : ''}${!big && q.it === invSel ? ' sel' : ''}" ${big ? 'tabindex="-1" aria-hidden="true"' : `data-item="${esc(q.it)}" aria-pressed="${q.it === invSel}" aria-label="${esc(itemName(q.it))}, ${esc(itemKind(q.it))}, ${esc(q.r.name)}, ${q.n}"`} style="--gc:${q.r.color}">
      ${gearImg(q)}<span class="itier">${esc(q.r.name)}</span>${q.n > 1 || big ? `<b class="iq">×${q.n}</b>` : ''}</button>`;
  }
  const chip = (attr, val, on, label, n) => `<button class="ichip${on ? ' on' : ''}" ${attr}="${esc(val)}" aria-pressed="${on}">${label}${n != null ? `<i>${n}</i>` : ''}</button>`;
  function renderInv(focus) {
    const bg = window.HU_INV && HU_INV.bgUrl(); if (bg && $('invBg').getAttribute('src') !== bg) $('invBg').src = bg;
    const all = invItems(), legacy = legacyItems();
    const items = all.filter(q => (invCls === 'all' || q.cls === invCls) && (invRar === 'all' || q.tier === +invRar));
    if (!items.some(q => q.it === invSel)) invSel = items.length ? items[0].it : null;
    $('invTabs').innerHTML = INV_TABS.map(([k, label]) => `<button role="tab" data-itab="${k}" aria-selected="${k === invTab}" class="${k === invTab ? 'on' : ''}">${label}<i>${all.length}</i></button>`).join('');
    const sum = f => all.filter(f).reduce((a, q) => a + q.n, 0);
    const filters = `<div class="inv-filters" role="group" aria-label="Filter by class">${chip('data-icls', 'all', invCls === 'all', 'All classes')}${P.classIds().map(c => chip('data-icls', c, invCls === c, esc(className(c)), sum(q => q.cls === c))).join('')}</div>
      <div class="inv-filters" role="group" aria-label="Filter by rarity">${chip('data-irar', 'all', invRar === 'all', 'All rarities')}${GD.rarity.map((r, i) => chip('data-irar', i + 1, invRar === String(i + 1), `<span style="color:${r.color}">${esc(r.name)}</span>`, sum(q => q.tier === i + 1))).join('')}</div>`;
    const legacyHtml = legacy.length ? `<section class="inv-legacy" aria-label="Legacy gear"><h3 class="hp-h">Legacy gear <small>from before class gear</small></h3>
      <p class="hp-note">These generic pieces have no class, so they can’t be equipped or traded in. They’re kept exactly as they were until a conversion plan is approved.</p>
      <div class="loot">${legacy.map(x => `<span class="bagi legacy" title="${esc(x.label)} (legacy, not equippable)"><span class="gico" style="--gc:${x.color}">${x.slot ? invIcon(x.slot) : '?'}</span><span class="gname" style="color:${x.color}">${esc(x.label)}</span><b>×${x.n}</b></span>`).join('')}</div>
      ${backupRaw() ? '<button class="trainb" id="invBackup">Download save backup (before class gear)</button>' : ''}</section>` : '';
    $('invGrid').innerHTML = filters + (items.length ? items.map(q => invTile(q)).join('')
      : `<p class="inv-empty">${all.length ? 'Nothing matches these filters.' : 'Your bag is empty. Gear drops in Story missions: each mission’s Gear Drops list shows what it pays.'}</p>`) + legacyHtml;
    const q = items.find(x => x.it === invSel);
    const wearers = q ? D.heroes.filter(h => P.classOf(h.id, D) === q.cls) : [];
    $('invDetail').innerHTML = q ? `${invTile(q, true)}
      <h3 class="inv-name" style="color:${q.r.color}">${esc(itemName(q.it))}</h3>
      <p class="inv-rar"><span class="rtag" style="--gc:${q.r.color}">${esc(q.r.name)} gear</span></p>
      <dl class="inv-facts"><dt>Class</dt><dd>${esc(className(q.cls))} (${esc(q.cd.setName)} set)</dd><dt>Slot</dt><dd>${esc(q.sd.name)}</dd><dt>Count</dt><dd>${q.n}</dd><dt>Bonus</dt><dd>${esc(invBonusText(q.slot, q.tier))}</dd></dl>
      <p class="hp-note">${esc(className(q.cls))} heroes only, at ${esc(q.r.name)} Prestige: ${wearers.map(h => `${esc(nm(h))} (${esc(prestigeName(P.gearOf(save, h.id).prestige))})`).join(', ')}. Equip it from that hero's page, on the Gear tab.</p>`
      : '<p class="hp-note">Select an item to see what it does.</p>';
    if (focus) { const b = $('invGrid').querySelector('.itile.sel'); if (b) b.focus(); }
  }
  const backupRaw = () => { try { return store && store.getItem(P.BACKUP_KEY); } catch (e) { return null; } };
  function openInv() { invTab = 'all'; invCls = 'all'; invRar = 'all'; show('inventory'); renderInv(); }
  $('navInv').addEventListener('click', openInv);

  // ---- Quests (Expedition Board) -------------------------------------------------------------------
  // Rules live in quests.js. This draws the board, claims (one save update each) and routes to the screen
  // where the work happens. Routing only opens a screen: it never starts a fight or spends anything.
  // qReturn remembers which card sent you away so Back lands on the same card, same scroll.
  let qReturn = null;
  const questPic = src => (src && window.HU_QUEST_PICS && HU_QUEST_PICS[src]) || src;
  const QENV = () => ({ campaign: SC,
    story: SC && ART && D.campaign && $('story') ? { missionIds: SC.allIds(D).filter(id => ART.chapters.some(c => id.startsWith(c.id + '-'))), kindOf: id => SC.kindOf(id, D) } : null });
  const qBoard = () => Q.board(save, Date.now(), D, QENV());
  function questBadge() {
    const n = qBoard().readyCount;
    $('qBadge').hidden = !n; $('qBadge').textContent = n;
    $('navQuests').setAttribute('aria-label', n ? `Quests, ${n} reward${n === 1 ? '' : 's'} ready to claim` : 'Quests');
  }
  const QGLYPH = { rift: '◈', forge: '⚒', training: '✦', roles: '◎', pals: '❖', map: '⚑' };
  function questReward(r) {
    if (!r) return '';
    if (r.kind === 'heroMarks' || r.kind === 'palMarks') { const k = r.wallet;
      return `<span class="q-rew" title="${esc(r.label)}: spent on ${k === 'hero' ? 'Hero' : 'Pal'} levels"><span class="q-rico mk" aria-hidden="true">${markIcon(k)}</span><span><b>${r.qty}</b> ${esc(markName(k))}</span></span>`; }
    return `<span class="q-rew">${esc(r.label)}</span>`;
  }
  function renderQuests() {
    const bg = questPic(QCFG.board); if (bg && $('qBg').getAttribute('src') !== bg) $('qBg').src = bg;
    const b = qBoard();
    $('qReady').textContent = b.readyCount ? `${b.readyCount} ready` : '';
    $('qReady').hidden = !b.readyCount;
    $('qList').innerHTML = b.rows.map(r => {
      const pct = Math.round(100 * r.shown / Math.max(1, r.need)), tier = `Tier ${r.complete ? r.tiers : r.tier + 1} of ${r.tiers}`;
      const state = r.complete ? 'Complete' : r.ready ? (r.claimable ? 'Reward ready' : 'Reward waiting') : 'In progress';
      const act = r.complete ? '<span class="q-done">Complete</span>'
        : r.ready ? `<button class="q-act claim" data-claim="${esc(r.id)}" data-tier="${r.tier}" ${r.claimable ? '' : 'aria-disabled="true"'} aria-label="Claim ${esc(r.reward ? r.reward.label : '')} for ${esc(r.title)}${r.role ? ' (' + esc(r.role) + ')' : ''}">Claim</button>`
        : `<button class="q-act q-go" data-go="${esc(r.id)}" aria-label="${esc(r.cta)}: ${esc(r.title)}${r.role ? ' (' + esc(r.role) + ')' : ''}">${esc(r.cta)}</button>`;
      return `<li class="q-row${r.ready ? ' ready' : ''}${r.complete ? ' done' : ''}" data-qid="${esc(r.id)}">
        <span class="q-ico ic-${esc(r.icon)}" aria-hidden="true"><span class="q-gl">${QGLYPH[r.icon] || '★'}</span>${r.iconUrl ? `<img src="${esc(questPic(r.iconUrl))}" alt="" draggable="false">` : ''}</span>
        <div class="q-main">
          <h3 class="q-name">${esc(r.title)}${r.role ? ` <span class="q-role">${esc(r.role)}</span>` : ''}</h3>
          <p class="q-obj">${esc(r.objective)}</p>
          <div class="q-prog"><span class="q-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${r.need}" aria-valuenow="${r.shown}" aria-label="${esc(r.title)} progress: ${fmt(r.shown)} of ${fmt(r.need)}. ${tier}. ${state}."><i style="width:${pct}%"></i></span>
            <span class="q-num">${fmt(r.shown)} / ${fmt(r.need)}</span><span class="q-tier">${tier}</span></div>
          ${r.block ? `<p class="q-block" role="note">${esc(r.block.text)}</p>` : ''}
        </div>
        <div class="q-side">${r.complete ? '' : questReward(r.reward)}${act}</div>
      </li>`;
    }).join('');
  }
  function openQuests(restore) {
    show('quests'); renderQuests();
    if (restore) {
      $('qList').scrollTop = restore.listTop || 0; window.scrollTo(0, restore.pageY || 0);
      const card = $('qList').querySelector(`[data-qid="${CSS.escape(restore.id)}"]`);
      const btn = card && card.querySelector('.q-act'); if (btn) btn.focus({ preventScroll: true }); else if (card) { card.tabIndex = -1; card.focus({ preventScroll: true }); }
    } else $('qClose').focus({ preventScroll: true });
  }
  function backToQuests() {
    const r = qReturn; qReturn = null; storyCtx = null;
    if (r.search) $('heroSearch').value = '';
    openQuests(r);
  }
  function questGo(id) {
    const r = qBoard().rows.find(x => x.id === id); if (!r) return;
    qReturn = { id, listTop: $('qList').scrollTop, pageY: window.scrollY };
    if (r.destination === 'boss') { tab = id.startsWith('pal-') ? 'pal' : 'heroes'; focusId = null; show('squad'); renderSquad(); }
    else if (r.destination === 'heroes') {
      if (r.role) { $('heroSearch').value = r.role; qReturn.search = true; }
      show('heroes'); renderHeroes();
    } else if (r.destination === 'story' && QENV().story) openStory();
    else { qReturn = null; toast('That destination is not available in this build.'); }
  }
  // A double-click must not claim two tiers in a row: after a claim, that card ignores clicks briefly.
  let qLock = { id: null, until: 0 };
  function questClaim(id, tier) {
    if (qLock.id === id && performance.now() < qLock.until) return;
    qLock = { id, until: performance.now() + 600 };
    const r = Q.claim(save, id, tier, Date.now(), D, QENV());
    if (!r.ok) {
      toast(r.reason === 'stale' ? 'Already claimed.' : r.text || (r.reason === 'not-earned' ? 'Not earned yet.' : 'Could not claim that.'));
      return renderQuests();
    }
    save = r.save; P.store(store, save);
    toast(`Claimed: ${r.reward.label}.${r.complete ? ' Track complete!' : ' Next tier unlocked.'}`);
    renderQuests();
    const card = $('qList').querySelector(`[data-qid="${CSS.escape(id)}"]`), btn = card && card.querySelector('.q-act');
    if (btn) btn.focus(); else if (card) { card.tabIndex = -1; card.focus(); }
  }
  $('qList').addEventListener('click', e => {
    const c = e.target.closest('[data-claim]');
    if (c) { if (c.getAttribute('aria-disabled') === 'true') { const r = qBoard().rows.find(x => x.id === c.dataset.claim); return toast(r && r.block ? r.block.text : 'Not ready.'); }
      return questClaim(c.dataset.claim, +c.dataset.tier); }
    const g = e.target.closest('[data-go]'); if (g) questGo(g.dataset.go);
  });
  $('quests').addEventListener('error', e => { if (e.target.tagName === 'IMG') { if (e.target.id === 'qBg') e.target.hidden = true; else e.target.remove(); } }, true);
  $('navQuests').addEventListener('click', () => { qReturn = null; openQuests(); });
  $('qClose').addEventListener('click', goHub);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('quests').hidden) goHub(); });

  // ---- Story Mode ---------------------------------------------------------------------------------
  // Map art and route share one box (aspect-ratio of the art), so nodes stay on the art at any size or zoom.
  // Rules (energy, unlocks, stars, sweep) live in campaign.js; this only draws and calls them.
  const ST_TYPE = { regular: 'Regular', 'mini-boss': 'Checkpoint', 'rift-lord': 'Rift Lord' };
  const ST_KIND_ICON = { 'mini-boss': '☠', 'rift-lord': '♛' };
  let stCh = 1, stSel = null, stLeg = 0, stZoom = null, stNote = '';
  const chArt = n => ART.chapters[n - 1];
  const mOf = mid => { const p = SC.parse(mid, D); return p && chArt(p.ch).legs.flatMap(l => l.missions)[p.m - 1]; };
  const storyPic = src => (window.HU_STORY_PICS && HU_STORY_PICS[src]) || src;
  const starRow = n => `<span class="st-stars" aria-label="${n} of 3 stars">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;
  const mmss = ms => { const t = Math.ceil(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  // Mission names: 15 and 30 come from the chapter manifest, 45 is the chapter's Rift; regular missions get a
  // stable original name from two short word lists (9 x 5: every regular mission in a chapter is named differently).
  const NAME_A = ['Quiet', 'Crooked', 'Sunken', 'Burning', 'Broken', 'Lantern', 'Thorned', 'Cold', 'Bellwater'];
  const NAME_B = ['Trail', 'Crossing', 'Watch', 'Steps', 'Ridge'];
  function missionTitle(mid) {
    const p = SC.parse(mid, D), c = chArt(p.ch);
    if (p.m === 15) return c.story.mission15;
    if (p.m === 30) return c.story.mission30;
    if (p.m === 45) return `The Rift at ${c.name}`;
    const i = p.m - 1; return `${NAME_A[(i + p.ch) % 9]} ${NAME_B[(i + 2 * p.ch) % 5]}`;
  }
  // One line of story, written from the same final wave the fight uses (never a separate description)
  function missionLine(mid) {
    const p = SC.parse(mid, D), c = chArt(p.ch), fw = SC.finalWave(mid, D), has = a => fw.some(f => f.art === a);
    if (p.m === 45) return c.story.closingObjective;
    if (p.m === 1) return c.story.opening;
    const boss = fw.find(f => f.boss);
    const lead = boss ? `${boss.name} holds this checkpoint. ` : '';
    if (has('lantern-imp')) return lead + 'A Lantern Imp keeps the last line patched up. Drop it first or the fight drags.';
    if (has('chain-wisp')) return lead + 'A Chain Wisp waits at the back, arcing lightning through your back row.';
    if (has('rift-scribe')) return lead + 'A Rift Scribe hangs back and aims its spells at your back row.';
    if (has('shardbow')) return lead + 'A Shardbow covers the far end and shoots past your front line.';
    return lead + 'Mossguards and hounds hold the way. Plain steel, no tricks.';
  }
  function chapterUnlocked(n) { return SC.isUnlocked(save, SC.id(n, 1), D); }
  function storyRefusal(r) {
    if (r.reason === 'energy') return `Not enough Energy: this costs ${r.need}, you have ${r.have}.`;
    if (r.reason === 'locked') return 'That mission is locked. Win the one before it first.';
    if (r.reason === 'stale') return 'That was already done. The screen has been refreshed.';
    if (r.reason === 'not-3-star') return 'Auto Finish unlocks after a 3-star clear of this mission.';
    return 'That is not available.';
  }
  // Energy text everywhere it shows, recomputed from the save + clock (the timer only repaints)
  let lastEnergy = null;
  // Full Refill: fill Campaign Energy to the cap, once per UTC day, for Gold (campaign.js fullRefill). Exact numbers
  // before confirming; the latest stored save decides; a failed write changes nothing.
  let rfFrom = null;
  const RF_WHY = { used: 'Already used today. It resets at 00:00 UTC.', full: 'Energy is already full.', gold: 'Not enough Gold.' };
  function renderRefill() {
    const v = SC.refillView(save, Date.now(), D), h = Math.floor(v.resetInMs / 3600000), m = Math.floor(v.resetInMs % 3600000 / 60000);
    $('rfBody').innerHTML = `<p>Fills Story Energy to the cap. Earned Gold only; separate from the Merchant’s daily Energy offers.</p>
      <ul class="rf-q"><li><span>Energy</span><b>${v.amount} → ${v.cap}</b><small>${v.gain ? `+${v.gain}` : 'already full'}</small></li>
        <li><span>Cost</span><b><b class="ic gold">●</b> ${fmt(v.price)} Gold</b><small>you have ${fmt(v.gold)}${v.gold >= v.price ? ` → ${fmt(v.gold - v.price)}` : ''}</small></li>
        <li><span>Today</span><b>${v.left} of ${v.perDay} left</b><small>resets in ${h} h ${m} min (00:00 UTC)</small></li></ul>
      ${v.ok ? '' : `<p class="rf-why" role="status">${esc(v.why === 'gold' ? `Not enough Gold: this costs ${fmt(v.price)}, you have ${fmt(v.gold)}.` : RF_WHY[v.why])}</p>`}
      <div class="rf-b"><button class="gd-go" id="rfOk" ${v.ok ? '' : 'aria-disabled="true"'}>${v.ok ? `Refill +${v.gain} for ${fmt(v.price)} Gold` : 'Refill unavailable'}</button><button class="gd-back" id="rfNo">Cancel</button></div>`;
    return v;
  }
  function openRefill(from) {
    rfFrom = from; const dl = $('rfDlg'); renderRefill();
    if (dl.showModal) { if (!dl.open) dl.showModal(); } else dl.setAttribute('open', '');
    document.body.classList.add('dlg-open');
    ($('rfOk').getAttribute('aria-disabled') ? $('rfNo') : $('rfOk')).focus();
  }
  function closeRefill() { const dl = $('rfDlg'); if (dl.open) { if (dl.close) dl.close(); else { dl.removeAttribute('open'); onRefillClosed(); } } }
  function onRefillClosed() { document.body.classList.remove('dlg-open'); const b = $(rfFrom); if (b && b.offsetParent) b.focus(); }
  let rfLock = 0;
  function doRefill() {
    if ($('rfOk').getAttribute('aria-disabled') || performance.now() < rfLock) return;
    const base = diskSave() || save, r = SC.fullRefill(base, Date.now(), D);
    if (!r.ok) { save = base; renderRefill(); return toast(RF_WHY[r.reason] || 'Can’t refill right now.'); }
    if (!P.store(store, r.save)) { renderRefill(); return toast('Couldn’t save, so nothing was spent.'); }
    save = r.save; rfLock = performance.now() + 600;
    closeRefill(); energyTick(true);
    if (!$('hub').hidden) renderHub(); if ($('stGold')) $('stGold').textContent = fmt(save.gold || 0);
    toast(`Energy refilled to ${SC.energyView(save, Date.now(), D).cap} (+${r.gained}) for ${fmt(r.price)} Gold.`);
  }
  $('hubRefill').addEventListener('click', () => openRefill('hubRefill'));
  $('stRefill').addEventListener('click', () => openRefill('stRefill'));
  $('rfClose').addEventListener('click', closeRefill);
  $('rfDlg').addEventListener('close', onRefillClosed);
  $('rfDlg').addEventListener('click', e => { if (e.target.closest('#rfOk')) doRefill(); else if (e.target.closest('#rfNo')) closeRefill(); });
  function energyTick(force) {
    const v = SC.energyView(save, Date.now(), D);
    const txt = `<b class="ic en">⚡</b> ${v.amount}/${v.cap} <i>${v.full ? 'Full' : '+1 in ' + mmss(v.nextInMs)}</i>`;
    ['hubEnergy', 'stEnergy'].forEach(id => { const el = $(id); if (el) el.innerHTML = txt; });
    if (v.amount !== lastEnergy || force) {
      lastEnergy = v.amount;
      if (!$('story').hidden) { renderStoryPanel(); renderStoryList(); if (stDlg) renderMission(); }
      if (!$('squad').hidden && storyCtx) renderStorySquad();
    }
    return v;
  }
  setInterval(() => { if (!$('hub').hidden || !$('story').hidden || (!$('squad').hidden && storyCtx)) energyTick(false); }, 1000);

  function openStory(mid) {
    stNote = ''; stDlg = null; stAsk = null; $('stDlg').hidden = true; document.body.classList.remove('dlg-open');
    const target = mid || stSel || SC.frontier(save, D), p = SC.parse(target, D);
    stCh = p.ch; stSel = target; stLeg = Math.floor((p.m - 1) / 15);
    show('story'); renderStory(true);
  }
  function setChapter(n) {
    if (n < 1 || n > ART.chapters.length) return;
    stCh = n; stNote = '';
    const fr = SC.frontier(save, D), fp = SC.parse(fr, D);
    stSel = fp.ch === n ? fr : SC.id(n, chapterUnlocked(n) ? 45 : 1);
    if (fp.ch > n) stSel = SC.id(n, 1);
    stLeg = Math.floor((SC.parse(stSel, D).m - 1) / 15);
    renderStory(true);
  }
  function renderStory(scroll) {
    const c = chArt(stCh);
    $('stTitle').innerHTML = `<small>Chapter ${stCh}</small> ${esc(c.name)}`;
    $('stPrev').disabled = stCh <= 1;
    $('stNext').disabled = stCh >= ART.chapters.length || !chapterUnlocked(stCh + 1);
    $('stNext').title = $('stNext').disabled && stCh < ART.chapters.length ? 'Win this chapter’s Rift Lord to open the next chapter' : '';
    const done45 = SC.bestOf(save, SC.id(stCh, 45)) >= 1;
    $('stStory').innerHTML = done45 ? `<b>Chapter cleared.</b> ${esc(c.story.closingObjective)}` : esc(c.story.opening);
    $('stGold').textContent = fmt(save.gold || 0);
    $('stLegs').innerHTML = c.legs.map((l, k) => {
      const a = l.missions[0].number, b = l.missions[l.missions.length - 1].number;
      const cleared = l.missions.filter(m => SC.bestOf(save, m.id) >= 1).length;
      return `<button role="tab" data-leg="${k}" aria-selected="${k === stLeg}" class="${k === stLeg ? 'on' : ''}">Leg ${k + 1} <i>${a}–${b}</i><em>${cleared}/15</em></button>`;
    }).join('');
    renderStoryMap(); renderStoryPanel(); renderStoryList(); energyTick(false);
    if (scroll) scrollToNode(stSel);
  }
  function nodeState(mid) {
    const best = SC.bestOf(save, mid);
    if (best >= 1) return 'done';
    return SC.isUnlocked(save, mid, D) ? 'current' : 'locked';
  }
  function renderStoryMap() {
    const c = chArt(stCh), W = c.artWidth, H = c.artHeight;
    if (stZoom == null) stZoom = innerWidth < 700 ? 2.2 : 1;
    $('stMap').style.setProperty('--zw', (stZoom * 100) + '%');
    $('stMap').style.aspectRatio = `${W} / ${H}`;
    const pts = path => path.map(([x, y]) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`).join(' ');
    const legState = k => { const ms = c.legs[k].missions; return ms.every(m => SC.bestOf(save, m.id) >= 1) ? 'done' : SC.isUnlocked(save, ms[0].id, D) ? 'open' : 'locked'; };
    const links = c.legs.slice(1).map((l, k) => { const a = c.legs[k].path[c.legs[k].path.length - 1], b = l.path[0];
      return `<line class="st-link ${legState(k + 1)}" x1="${a[0] * W}" y1="${a[1] * H}" x2="${b[0] * W}" y2="${b[1] * H}"/>`; }).join('');
    const legs = c.legs.map((l, k) => `<polyline class="st-leg ${legState(k)}${k === stLeg ? ' active' : ''}" points="${pts(l.path)}"/>`).join('');
    const nodes = c.legs.flatMap(l => l.missions).map(m => {
      const st = nodeState(m.id), best = SC.bestOf(save, m.id), kind = m.type;
      const label = `Mission ${m.number}: ${missionTitle(m.id)}. ${st === 'locked' ? 'Locked.' : st === 'done' ? `${best} of 3 stars.` : 'Next to play.'} Costs ${SC.costOf(m.id, D)} Energy.`;
      return `<button class="st-node ${st} t-${kind}${m.id === stSel ? ' sel' : ''}${Math.floor((m.number - 1) / 15) === stLeg ? ' inleg' : ''}" data-mid="${m.id}"
        style="left:${(m.x * 100).toFixed(3)}%;top:${(m.y * 100).toFixed(3)}%" aria-label="${esc(label)}" title="${esc(label)}"${m.id === stSel ? ' aria-current="true"' : ''}>
        <span class="n">${ST_KIND_ICON[kind] || m.number}</span>${kind !== 'regular' ? `<span class="bn">${m.number}</span>` : ''}${best ? starRow(best) : ''}</button>`;
    }).join('');
    $('stMap').innerHTML = `<img class="st-art" src="${esc(storyPic(c.art))}" alt="${esc(c.name)} map" draggable="false">
      <svg class="st-route" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${links}${legs}</svg>${nodes}`;
  }
  function scrollToNode(mid) {
    const b = $('stMap').querySelector(`[data-mid="${mid}"]`), sc = $('stScroll'); if (!b) return;
    sc.scrollLeft = Math.max(0, b.offsetLeft - sc.clientWidth / 2);
    sc.scrollTop = Math.max(0, b.offsetTop - sc.clientHeight / 2);
  }
  const p2ui = k => P2 && P2.ui[k] ? storyPic(P2.ui[k]) : '';
  const p2icon = (k, alt) => p2ui(k) ? `<img class="p2i" src="${esc(p2ui(k))}" alt="${esc(alt || '')}">` : '';
  const pct = x => `${Math.round(x * 100)}%`;
  // Enemy art by id: Phase 2 pack first, then the regional variety pack
  const foeArt = id => (P2 && P2.enemies[id]) || (VAR && VAR.enemies[id]) || null;
  let stLoot = null; // the gear tile being inspected (hover, focus or tap)
  function lootInfo(item, LT) {
    if (!item) return 'Hover, focus or tap a piece to inspect it.';
    const x = LT.picks.find(y => y.item === item), q = parseItem(item);
    const who = D.heroes.filter(h => P.classOf(h.id, D) === q.cls), ready = who.filter(h => P.gearOf(save, h.id).prestige === LT.tier);
    return `<b style="color:${q.r.color}">${esc(itemName(item))}</b>: ${esc(itemKind(item))}, ${esc(q.r.name)} gear. ${esc(invBonusText(x.slot, LT.tier))}. ${pct(x.chance)} of each piece this mission drops.
      Required class: <b>${esc(className(q.cls))}</b> (${who.map(h => esc(nm(h))).join(', ')}); ${ready.length ? `${ready.length} of them ${ready.length === 1 ? 'is' : 'are'} at ${esc(q.r.name)} Prestige now` : `none at ${esc(q.r.name)} Prestige yet`}. You don’t need them in your squad to earn it.`;
  }
  // Story map side panel: a short summary of the selected node. The full mission panel is the dialog below.
  function renderStoryPanel() {
    const mid = stSel, p = SC.parse(mid, D), m = mOf(mid), st = nodeState(mid), best = SC.bestOf(save, mid), cost = SC.costOf(mid, D);
    $('stPanel').innerHTML = `<div class="st-ph"><span class="st-badge t-${m.type}">${ST_TYPE[m.type]}</span><h3>Mission ${p.m} · ${esc(missionTitle(mid))}</h3>${best ? starRow(best) : ''}</div>
      <p class="st-enemy">${esc(missionLine(mid))}</p>
      ${st === 'locked' ? `<p class="st-lock" role="status"><b>Locked.</b> ${esc(lockWhy(mid))}</p>`
        : `<div class="st-fight"><button class="tobattle" id="stOpen">Open mission <i>⚡${cost}</i></button></div>`}
      ${stNote && !stDlg ? `<p class="st-note" role="status">${stNote}</p>` : ''}`;
  }
  function lockWhy(mid) {
    const p = SC.parse(mid, D);
    if (p.m === 1) return `Win Chapter ${p.ch - 1}’s Rift Lord (mission 45) to open this chapter.`;
    return `Win mission ${p.m - 1}${p.m - 1 === 15 || p.m - 1 === 30 ? ` (${missionTitle(SC.id(p.ch, p.m - 1))})` : ''} first. Only a win opens the next mission.`;
  }
  // ---- Mission panel (dialog) ---------------------------------------------------------------
  // Everything in it is read live from campaign.js: the final wave from SC.finalWave (built from the same
  // encounter the fight uses), rewards from SC.rewardsOf, cost and Energy from the save and the clock.
  let stDlg = null, stAsk = null; // stDlg: mission id the panel shows; stAsk: pending Auto Finish confirm { n, seq }
  function openMission(mid) {
    if (nodeState(mid) === 'locked') return;
    stDlg = mid; stAsk = null; stNote = ''; stLoot = null;
    $('stDlg').hidden = false; document.body.classList.add('dlg-open');
    renderMission();
    $('stDlgBox').focus();
  }
  function closeMission() {
    if (!stDlg) return;
    const mid = stDlg; stDlg = null; stAsk = null;
    $('stDlg').hidden = true; document.body.classList.remove('dlg-open');
    renderStory(false);
    const n = $('stMap').querySelector(`[data-mid="${mid}"]`); if (n) n.focus();
  }
  function lastLine(mid) {
    const L = save.story && save.story.last; if (!L || L.id !== mid) return '';
    const res = L.win ? 'Victory' : 'Defeat';
    const reach = L.waves ? `${L.win ? 'cleared' : 'reached'} wave ${L.wave} of ${L.waves}` : '';
    const fell = `${L.fallen} hero${L.fallen === 1 ? '' : 'es'} fell`;
    const stars = L.win ? `${L.stars}★ (best ${L.best}★)` : 'no stars';
    const got = L.win ? `+${fmt(L.gold)} gold, +${L.xp} XP${L.gear ? `, ${L.gear} gear` : ''}` : 'no rewards';
    return `<p class="md-last"><b>Last attempt:</b> ${res} · ${[reach, fell, stars, got].filter(Boolean).join(' · ')}</p>`;
  }
  function renderMission() {
    const mid = stDlg; if (!mid) return;
    const keep = document.activeElement && $('stDlg').contains(document.activeElement) ? (document.activeElement.id || document.activeElement.dataset.sweep) : null;
    const p = SC.parse(mid, D), m = mOf(mid), best = SC.bestOf(save, mid), R = SC.rewardsOf(save, mid, D);
    const v = SC.energyView(save, Date.now(), D), short = v.amount < R.cost, fw = SC.finalWave(mid, D);
    const stars = [1, 2, 3].map(i => p2ui('star-earned') ? `<img class="md-star" src="${esc(p2ui(i <= best ? 'star-earned' : 'star-empty'))}" alt="">` : `<span class="md-star">${i <= best ? '★' : '☆'}</span>`).join('');
    const foes = fw.map(f => { const P = foeArt(f.art);
      return `<li class="md-foe${f.boss ? ' boss' : ''}"${f.ability ? ` title="${esc(f.ability)}"` : ''}>${P ? `<img src="${esc(storyPic(P.portrait))}" alt="">` : ''}${f.boss ? `<span class="md-bb">${p2icon('rift-boss')}BOSS</span>` : ''}
        <b>${esc(f.name)}</b><i>Lv ${f.level}</i>${f.ability ? `<small class="md-ab">${esc(f.ability)}</small>` : ''}</li>`; }).join('');
    const LT = R.loot, rep = R.repeat, fb = R.firstBonus;
    const pieces = (n, x, each) => [n ? `${n} gear piece${n === 1 ? '' : 's'}${each || ''}` : '', x ? `<span class="st-poss">Possible loot: ${pct(x)} chance of ${n ? 'one more' : 'a gear piece'}</span>` : ''].filter(Boolean).join(' + ') || 'no gear';
    const tiles = LT.picks.map(x => { const q = parseItem(x.item);
      return `<button class="md-loot" data-loot="${x.item}" style="--gc:${q.r.color}" aria-describedby="mdLootInfo" aria-label="${esc(itemName(x.item))}, ${esc(itemKind(x.item))}, ${esc(q.r.name)}, ${pct(x.chance)}">
        ${gearImg(q)}<b>${esc(itemName(x.item))}</b><span class="md-cls">${esc(itemKind(x.item))}</span><span class="md-rar">${esc(q.r.name)}</span><i>${pct(x.chance)}</i></button>`; }).join('');
    let sweep;
    if (!SC.canSweep(save, mid)) sweep = `<p class="hp-note">Auto Finish unlocks here after you win this mission with 3 stars in a fight you play (no hero falls).</p>`;
    else {
      const opt = (n, label) => { const pl = SC.sweepPlan(save, mid, n, Date.now(), D);
        return `<button class="st-sw${stAsk && stAsk.n === n ? ' on' : ''}" data-sweep="${n}" ${pl.ok ? '' : 'disabled'} aria-label="Auto Finish ${label}: ${pl.ok ? `${pl.runs} run${pl.runs === 1 ? '' : 's'} for ${pl.cost} Energy` : 'not enough Energy'}">${label}<i>⚡${pl.ok ? pl.cost : n === 'max' ? R.cost : R.cost * n}</i></button>`; };
      const ask = stAsk && SC.sweepPlan(save, mid, stAsk.n, Date.now(), D);
      sweep = `<div class="st-swrow" role="group" aria-label="Auto Finish amount">${opt(1, 'x1')}${opt(5, 'x5')}${opt('max', 'Max')}</div>
        ${ask && ask.ok ? `<div class="st-confirm" role="group" aria-label="Confirm Auto Finish">Auto Finish <b>${ask.runs}×</b> for <b>⚡${ask.cost}</b> (you have ${ask.have}).
          Guaranteed: <b>${fmt(ask.gold)} gold</b> and <b>${ask.xp} XP</b> per hero${R.sweep.gear ? `, ${R.sweep.gear * ask.runs} gear` : ''}.${R.sweep.possible ? ` <span class="st-poss">Possible loot: ${pct(R.sweep.possible)} chance of a piece each run.</span>` : ''} Gear comes from the Gear Drops above.
          <span class="md-btns"><button class="st-sw go" id="stSwYes">Confirm</button><button class="st-sw" id="stSwNo">Cancel</button></span></div>` : ''}
        <p class="hp-note">Instant repeat with your 3-star squad: no fight, no first-clear rewards, no stars, no quest credit. Per run ⚡${R.cost} → ${fmt(R.sweep.gold)} gold, ${R.sweep.xp} XP per hero.</p>`;
    }
    $('stDlgBox').innerHTML = `<div class="md-head"><button class="md-x" id="stDlgClose" aria-label="Back to the map (Escape)">← Back</button>
        <span class="md-where">Chapter ${p.ch} · Mission ${p.m} of 45</span><span class="st-badge t-${m.type}">${ST_TYPE[m.type]}</span></div>
      <h3 id="stDlgTitle">${esc(missionTitle(mid))}</h3>
      <p class="md-story">${esc(missionLine(mid))}</p>
      <div class="md-stars" aria-label="${best ? `${best} of 3 stars earned` : 'Not cleared yet'}">${stars}<span>${best ? `Best: ${best} of 3` : 'Not cleared yet'}</span></div>
      <section class="md-wave" aria-label="Final wave">
        <h4>${p2icon('wave')}Final Wave · ${fw.length ? 3 : 0} of 3</h4>
        <p class="hp-note">The last wave of this mission. Waves 1 and 2 come first; nothing heals between them.</p>
        <ul class="md-foes">${foes}</ul>
      </section>
      <section class="md-rew" aria-label="Guaranteed rewards">
        <h4>Guaranteed Rewards <span class="hp-note">every win</span></h4>
        <p>${p2icon('gold', 'Gold')}<b>${fmt(rep.gold)} gold</b> · <b>${rep.xp} XP</b> per hero</p>
      </section>
      ${fb ? `<section class="md-rew md-first" aria-label="First clear bonus">
        <h4>First Clear Bonus <span class="hp-note">once, on your first win</span></h4>
        <p>+<b>${fmt(fb.gold)} gold</b> · +<b>${fb.xp} XP</b> per hero${fb.gear || fb.possible ? ` · +${pieces(fb.gear, fb.possible)} from the gear below` : ''}</p>
      </section>` : ''}
      <section class="md-rew md-gear" aria-label="Gear drops">
        <h4>Gear Drops${LT.cls ? ` <small>${esc(className(LT.cls))} · ${esc(classDef(LT.cls).setName)} set</small>` : ''}</h4>
        <ul class="md-gearlines">
          <li><b>Guaranteed</b>${rep.gear ? `${rep.gear} piece${rep.gear === 1 ? '' : 's'} every win` : 'none'}</li>
          <li><b>Possible</b>${rep.possible ? `<span class="st-poss">${pct(rep.possible)} chance of ${rep.gear ? 'one more' : 'a piece'} each win</span>` : 'none'}</li>
          ${fb ? `<li><b>First Clear</b>${fb.gear || fb.possible ? [fb.gear ? `+${fb.gear} piece${fb.gear === 1 ? '' : 's'}` : '', fb.possible ? `${pct(fb.possible)} chance of one more` : ''].filter(Boolean).join(' + ') + ', once' : 'no extra gear'}</li>` : ''}
        </ul>
        <p class="hp-note">Every piece is rolled separately and is one of these ${LT.picks.length}. What drops is set by the mission, not by your squad.</p>
        <div class="md-loots">${tiles}</div>
        <p class="md-lootinfo" id="mdLootInfo" role="status">${lootInfo(stLoot && LT.picks.some(x => x.item === stLoot) ? stLoot : null, LT)}</p>
      </section>
      <div class="md-go">
        <p class="md-en">${p2icon('energy', 'Energy')}Cost <b>⚡${R.cost}</b> · You have <b>${v.amount}/${v.cap}</b>${v.full ? '' : ` <i>+1 in ${mmss(v.nextInMs)}</i>`}</p>
        <button class="tobattle" id="stFight" ${short ? 'disabled' : ''}>Start Battle <i>⚡${R.cost}</i></button>
        <p class="hp-note">${short ? `<b class="bad">Not enough Energy: costs ${R.cost}, you have ${v.amount}.</b><br>` : ''}Energy is spent when the fight starts. A loss or retreat keeps it spent and pays nothing.</p>
      </div>
      ${lastLine(mid)}
      <section class="md-sweep" aria-label="Auto Finish"><h4>Auto Finish</h4>${sweep}</section>
      ${stNote ? `<p class="st-note" role="status">${stNote}</p>` : ''}`;
    if (keep) { const el = $(keep) || $('stDlgBox').querySelector(`[data-sweep="${keep}"]`); if (el && !el.disabled) el.focus(); }
  }
  function doSweep(n, seq) {
    const mid = stDlg;
    const pl = SC.sweepPlan(save, mid, n, Date.now(), D);
    // seq: the save sequence when the confirm was shown. A second click (or a stale tab) no longer matches and is refused.
    const r = SC.sweep(save, mid, n, Date.now(), Math.random, D, seq);
    stAsk = null;
    if (!r.ok) { stNote = esc(storyRefusal({ reason: r.reason, need: pl.costEach, have: pl.have })); return renderMission(); }
    save = r.save; P.store(store, save);
    const agg = {}; r.drops.forEach(it => { agg[it] = (agg[it] || 0) + 1; });
    stNote = `Auto Finish x${r.runs}: <b>−⚡${r.cost}</b>, <b>+${fmt(r.gold)} gold</b>, +${r.xp} XP per hero${chargeLine(r.charges)}${r.drops.length ? `, gear: ${Object.entries(agg).map(([it, n]) => `${esc(itemName(it))}${n > 1 ? ` ×${n}` : ''}`).join(', ')}` : ', no gear this time'}.`;
    renderMission(); energyTick(true);
    const y = $('stDlgBox').querySelector(`[data-sweep="${n}"]`); if (y && !y.disabled) y.focus(); else $('stDlgClose').focus();
  }
  let stCls = 'all'; // mission list: highlight missions that pay this class's gear
  function renderStoryList() {
    const c = chArt(stCh), l = c.legs[stLeg];
    // farming route: every mission pays one class's gear; the filter highlights the missions for one class
    const filt = `<label class="st-cf">Gear for <select id="stClass">${['all', ...P.classIds()].map(c => `<option value="${c}"${c === stCls ? ' selected' : ''}>${c === 'all' ? 'All classes' : esc(className(c))}</option>`).join('')}</select></label>`;
    $('stList').innerHTML = `<h3 class="hp-h">Leg ${stLeg + 1} missions</h3>${filt}` + l.missions.map(m => {
      const st = nodeState(m.id), best = SC.bestOf(save, m.id), lc = SC.lootOf(m.id, D).cls, off = stCls !== 'all' && lc !== stCls;
      return `<button class="st-row ${st} t-${m.type}${m.id === stSel ? ' sel' : ''}${off ? ' off' : ''}" data-mid="${m.id}"${m.id === stSel ? ' aria-current="true"' : ''}>
        <span class="st-num">${m.number}</span><span class="st-rt">${esc(missionTitle(m.id))}${m.type !== 'regular' ? ` <span class="st-badge t-${m.type}">${ST_TYPE[m.type]}</span>` : ''}${lc ? ` <span class="st-gc">${esc(className(lc))} gear</span>` : ''}</span>
        <span class="st-rs">${st === 'locked' ? '🔒' : best ? starRow(best) : '<em>Next</em>'}</span><span class="st-rc">⚡${SC.costOf(m.id, D)}</span></button>`;
    }).join('');
  }
  // Clicking a node selects it; an unlocked one also opens the mission panel, a locked one says what opens it.
  function selectMission(mid, focusList, open) {
    stSel = mid; stNote = '';
    const p = SC.parse(mid, D); stLeg = Math.floor((p.m - 1) / 15);
    renderStory(false);
    if (open && nodeState(mid) !== 'locked') return openMission(mid);
    const again = (focusList ? $('stList') : $('stMap')).querySelector(`[data-mid="${mid}"]`); if (again) again.focus();
  }
  $('goStory').addEventListener('click', () => openStory());
  $('stBack').addEventListener('click', () => (qReturn ? backToQuests() : goHub()));
  $('stPrev').addEventListener('click', () => setChapter(stCh - 1));
  $('stNext').addEventListener('click', () => setChapter(stCh + 1));
  $('stZoomIn').addEventListener('click', () => { stZoom = Math.min(3, (stZoom || 1) + 0.4); renderStoryMap(); scrollToNode(stSel); });
  $('stZoomOut').addEventListener('click', () => { stZoom = Math.max(1, (stZoom || 1) - 0.4); renderStoryMap(); scrollToNode(stSel); });
  $('stLegs').addEventListener('click', e => { const b = e.target.closest('[data-leg]'); if (!b) return; stLeg = +b.dataset.leg;
    const ms = chArt(stCh).legs[stLeg].missions, pick = ms.find(m => nodeState(m.id) === 'current') || ms[0]; selectMission(pick.id, true); scrollToNode(pick.id); });
  $('stMap').addEventListener('click', e => { const b = e.target.closest('[data-mid]'); if (b) selectMission(b.dataset.mid, false, true); });
  $('stList').addEventListener('change', e => { if (e.target.id !== 'stClass') return; stCls = e.target.value; renderStoryList(); const sel2 = $('stClass'); if (sel2) sel2.focus(); });
  $('stList').addEventListener('click', e => { const b = e.target.closest('[data-mid]'); if (b) { scrollToNode(b.dataset.mid); selectMission(b.dataset.mid, true, true); } });
  $('stPanel').addEventListener('click', e => { if (e.target.closest('#stOpen')) openMission(stSel); });
  $('stDlg').addEventListener('click', e => {
    if (e.target === $('stDlg') || e.target.closest('#stDlgClose')) return closeMission();
    if (e.target.closest('#stFight')) { const mid = stDlg; stDlg = null; $('stDlg').hidden = true; document.body.classList.remove('dlg-open');
      storyCtx = { mid, token: null }; tab = 'heroes'; focusId = null; show('squad'); renderSquad(); return; }
    if (e.target.closest('[data-loot]')) return inspect(e);
    if (e.target.closest('#stSwNo')) { stAsk = null; renderMission(); const b = $('stDlgBox').querySelector('[data-sweep]'); if (b) b.focus(); return; }
    if (e.target.closest('#stSwYes')) { if (stAsk) doSweep(stAsk.n, stAsk.seq); return; }
    const sw = e.target.closest('[data-sweep]'); if (!sw || sw.disabled) return;
    // every batch size asks first: quantity, total cost and guaranteed gold, then Confirm
    stAsk = { n: sw.dataset.sweep === 'max' ? 'max' : +sw.dataset.sweep, seq: save.story.seq }; stNote = '';
    renderMission(); const y = $('stSwYes'); if (y) y.focus();
  });
  const inspect = e => { const t = e.target.closest && e.target.closest('[data-loot]'); if (!t || !stDlg) return;
    stLoot = t.dataset.loot; const LT = SC.lootOf(stDlg, D); $('mdLootInfo').innerHTML = lootInfo(stLoot, LT);
    $('stDlgBox').querySelectorAll('[data-loot]').forEach(b => b.setAttribute('aria-pressed', b === t)); };
  $('stDlg').addEventListener('mouseover', inspect); $('stDlg').addEventListener('focusin', inspect);
  $('stDlg').addEventListener('keydown', e => { // keep Tab inside the open panel
    if (e.key !== 'Tab') return;
    const f = [...$('stDlgBox').querySelectorAll('button:not([disabled])')]; if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('story').hidden) return;
    if (stDlg) { e.preventDefault(); if (stAsk) { stAsk = null; renderMission(); $('stDlgClose').focus(); } else closeMission(); }
    else goHub();
  });

  // Team screen in Story context: the Rift tier picker is replaced by the mission
  function renderStorySquad() {
    const mid = storyCtx.mid, p = SC.parse(mid, D), cost = SC.costOf(mid, D), v = SC.energyView(save, Date.now(), D), fw = SC.finalWave(mid, D);
    $('tierInfo').innerHTML = `<b>Chapter ${p.ch} · Mission ${p.m}: ${esc(missionTitle(mid))}</b> · 3 waves. Final wave: ${fw.map(f => `${f.boss ? '<b>' : ''}${esc(f.name)}${f.boss ? '</b>' : ''}`).join(', ')}.<br>
      HP and ult energy carry from wave to wave. Costs <b>⚡${cost}</b> Energy (you have ${v.amount}), spent when the fight starts and kept if you lose or retreat.`;
    $('startBtn').textContent = `Start Battle ⚡${cost}`;
    if (v.amount < cost) { $('startBtn').disabled = true; msg(`Not enough Energy: costs ${cost}, you have ${v.amount}.${v.full ? '' : ` Next point in ${mmss(v.nextInMs)}.`}`); }
  }
  // Settle a finished Story fight once, then show the result
  function storyEnd(rep) {
    const mid = storyCtx.mid;
    // fallen: distinct deployed heroes who went down at any point (revived or not); wave reached for the record
    const res = SC.settleFight(save, storyCtx.token, { win: rep.win, fallen: B.fallen.slice(), deaths: B.heroDeaths, wave: B.wave, waves: B.waves, heroIds: B.heroes.map(h => h.id), palId: B.pal.id }, Math.random, D);
    storyCtx.token = null;
    if (!res.ok) { toast('That fight was already settled.'); return openStory(mid); }
    save = res.save; P.store(store, save);
    $('rTitle').textContent = rep.win ? 'Victory' : 'Defeat';
    $('rTitle').parentElement.classList.toggle('loss', !rep.win);
    $('rHead').textContent = rep.headline;
    $('rUnlock').hidden = !res.unlocked;
    if (res.unlocked) { const np = SC.parse(res.unlocked, D); $('rUnlock').textContent = np.m === 1 ? `Chapter ${np.ch}: ${chArt(np.ch).name} unlocked!` : `Mission ${np.m} unlocked.`; }
    $('rTipLabel').textContent = rep.win ? 'What went right' : 'What would have changed it';
    $('rTip').textContent = rep.tip;
    $('rStory').hidden = false;
    const fellNames = B.fallen.map(id => B.heroes.find(h => h.id === id)).filter(Boolean).map(h => h.name);
    const fellTxt = res.fallen ? `${res.fallen} hero${res.fallen === 1 ? '' : 'es'} fell (${esc(fellNames.join(', '))})` : 'Nobody fell';
    $('rStory').innerHTML = `<div class="r-stars">${starRow(res.stars)}</div>
      <p class="r-wave">${rep.win ? `All ${B.waves} waves cleared` : `Reached wave ${B.wave} of ${B.waves}`} · ${fellTxt}.</p>
      <p>${rep.win ? `${res.stars} star${res.stars === 1 ? '' : 's'} this time, best ${res.best}.${res.stars < 3 ? ' 3 stars needs a win where nobody falls, even if they get back up.' : ' Auto Finish is open for this mission.'}`
        : 'No stars and no rewards. The Energy for this try stays spent.'}
      ${res.prevBest > res.stars ? ` Your best here stays ${res.prevBest} star${res.prevBest === 1 ? '' : 's'}.` : ''}</p>
      ${rep.win ? `<p class="r-gold">${res.firstClear ? '<b>First clear!</b> ' : ''}<b class="ic gold">●</b> +${fmt(res.gold)} gold · +${res.xp} XP per hero${chargeLine(res.charges)} · ${res.drops.length ? `gear: ${res.drops.map(it => esc(itemName(it))).join(', ')}` : 'no gear this time'}</p>` : ''}`;
    resultDetails(rep, res);
    const nxt = res.unlocked || (rep.win && SC.nextId(mid, D));
    $('rNext').hidden = !(rep.win && nxt && SC.isUnlocked(save, nxt, D));
    $('rNext').dataset.mid = nxt || '';
    $('rMap').hidden = false;
    const cost = SC.costOf(mid, D);
    $('rSame').textContent = `Retry same seed ⚡${cost}`; $('rNew').textContent = `Retry ⚡${cost}`;
    $('rSeed').textContent = `Chapter ${SC.parse(mid, D).ch}, mission ${SC.parse(mid, D).m}. Seed ${B.seed}. Each retry spends Energy again.`;
    show('result');
    (rep.win && !$('rNext').hidden ? $('rNext') : $('rNew')).focus();
  }
  $('rMap').addEventListener('click', () => { const mid = storyCtx ? storyCtx.mid : null; storyCtx = null; openStory(mid); });
  $('rNext').addEventListener('click', () => { const mid = $('rNext').dataset.mid; storyCtx = null; openStory(mid); });
  $('invClose').addEventListener('click', () => { show('hub'); renderHub(); });
  $('invTabs').addEventListener('click', e => { const t = e.target.closest('[data-itab]'); if (t) { invTab = t.dataset.itab; renderInv(); } });
  $('invGrid').addEventListener('click', e => {
    const t = e.target.closest('[data-item]'); if (t) { invSel = t.dataset.item; renderInv(true); return; }
    const c = e.target.closest('[data-icls]'), r = e.target.closest('[data-irar]');
    if (c || r) { if (c) invCls = c.dataset.icls; else invRar = r.dataset.irar; renderInv();
      const again = $('invGrid').querySelector(c ? `[data-icls="${c.dataset.icls}"]` : `[data-irar="${r.dataset.irar}"]`); if (again) again.focus(); return; }
    if (e.target.closest('#invBackup')) { // the untouched pre-migration save, as a file the player keeps
      const raw = backupRaw(); if (!raw) return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      a.download = 'heros-unite-save-before-class-gear.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  });
  $('invGrid').addEventListener('keydown', e => { // arrow keys move the selection through the grid
    const tiles = [...$('invGrid').querySelectorAll('[data-item]')], i = tiles.findIndex(t => t === document.activeElement); if (i < 0) return;
    const cols = Math.max(1, tiles.filter(t => t.offsetTop === tiles[0].offsetTop).length);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: tiles.length - 1 }[e.key];
    if (j == null) return; e.preventDefault();
    const k = Math.max(0, Math.min(tiles.length - 1, j)); invSel = tiles[k].dataset.item; renderInv(true);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('inventory').hidden) $('invClose').click(); });
  $('heroesClose').addEventListener('click', () => { if (qReturn) return backToQuests(); show('hub'); renderHub(); });
  $('heroSearch').addEventListener('input', renderHeroes);
  $('heroGrid').addEventListener('click', e => { const b = e.target.closest('[data-hero]'); if (b) openHero(b.dataset.hero); });
  $('heroStrip').addEventListener('click', e => { const b = e.target.closest('[data-hero]'); if (b) { heroId = b.dataset.hero; renderHero(); } });
  $('hPrev').addEventListener('click', () => stepHero(-1));
  $('hNext').addEventListener('click', () => stepHero(1));
  $('heroClose').addEventListener('click', () => { show('heroes'); renderHeroes(); });
  $('heroTabs').addEventListener('click', e => { const b = e.target.closest('[data-htab]'); if (!b) return; heroTab = b.dataset.htab; renderHero(); const n = $('heroTabs').querySelector(`[data-htab="${heroTab}"]`); if (n) n.focus(); });
  function tryEquip(slot, item) {
    const r = P.equip(save, heroId, slot, D, item);
    if (r.ok) { save = r.save; P.store(store, save); toast(`Equipped ${itemName(r.item)}.`); renderHero(); return; }
    const f = P.fitFor(save, heroId, slot, D), want = f.item ? itemName(f.item) : 'gear';
    toast(r.reason === 'filled' ? `${want} is equipped.` : r.reason === 'wrong-class' ? `${itemName(item)} is ${itemKind(item)} gear. ${nm(heroDef(heroId))} can’t wear it.`
      : r.reason === 'wrong-tier' ? `${itemName(item)} needs a hero at ${parseItem(item).r.name} Prestige.` : r.reason === 'missing' ? `No ${want} yet. It drops in Story missions.` : 'That can’t be equipped.');
  }
  $('heroShow').addEventListener('click', e => {
    const sl = e.target.closest('[data-slot]'); if (sl) return tryEquip(sl.dataset.slot);
    if (e.target.closest('#hTrain')) {
      const r = P.trainHero(save, heroId, D), cost = P.heroTrainCost(P.heroProgress(save, heroId).level, D);
      if (!r.ok) return toast(r.reason === 'no-marks' ? `Training costs ${cost} ${markName('hero')}; you have ${P.marksOf(save).hero}. Claim Quest rewards to earn more.` : r.reason === 'max-level' ? 'Already at max level.' : 'Can’t train right now.');
      save = r.save; P.store(store, save); renderHero(); toast(`${nm(heroDef(heroId))} trained to level ${r.level} (−${r.cost} ${markName('hero')}).`);
      const b = $('hTrain'); if (b) b.focus(); return;
    }
    if (e.target.closest('#hStarUp')) return doStarUp(e.target.closest('#hStarUp'));
  });
  $('heroShow').addEventListener('click', e => {
    if (e.target.closest('#hTry')) { const st = $('heroShow').querySelector('.hp-stage'); if (st && !REDUCE) playAttack(st, heroId, false); }
    if (e.target.closest('#hHit')) { // the hurt frame at its real hold, same as a confirmed hit in battle
      const pic = $('heroShow').querySelector('.hp-stage .pic'), def = S.PIC[heroId], st = pic && pic.querySelector('.still');
      if (!pic || REDUCE || !def.poses || !def.poses.hurt || st.getAnimations().length) return;
      const [n, ms] = def.poses.hurt, el = poseEl(pic, n); if (!el) return;
      track(el, [[0, 1], [ms - 0.3, 1], [ms, 0]], ms); track(st, [[0, 0], [ms - 0.3, 0], [ms, 1]], ms);
    }
  });
  let glLock = 0; // one deliberate click: ignore repeats for a moment after a purchase
  $('heroTab').addEventListener('click', e => {
    if (e.target.closest('#hPrestige')) {
      const r = P.prestige(save, heroId, D);
      if (!r.ok) return toast(r.reason === 'not-full' ? 'Fill all six gear slots first.' : r.reason === 'max-prestige' ? 'Already at the highest Prestige.' : 'Can’t Prestige right now.');
      save = r.save; P.store(store, save); renderHero(); sfBadge(); toast(`${nm(heroDef(heroId))} reached ${prestigeName(r.prestige)} Prestige! All stats up. Soul Stars unchanged.`);
      const pb = $('hPrestige'); if (pb) pb.focus();
      const st = $('heroShow').querySelector('.hp-stage'); if (st && !REDUCE) { st.classList.remove('glow'); void st.offsetWidth; st.classList.add('glow'); }
      return;
    }
    const skb = e.target.closest('#skBuy'); if (skb) return buySkinClick(skb);
    if (e.target.closest('#skEarn')) return openOutworld();
    const og = e.target.closest('.gl-opt[data-glyph]');
    if (og) { glSel = { hero: heroId, id: og.dataset.glyph }; renderHero(); const b = $('heroTab').querySelector(`.gl-opt[data-glyph="${og.dataset.glyph}"]`); if (b) b.focus(); return; }
    const gb = e.target.closest('#glBuy');
    if (gb) {
      if (performance.now() < glLock) return;
      if (gb.dataset.hero !== heroId) return renderHero(); // a card left over from another hero never spends
      const r = P.buyGlyph(save, gb.dataset.hero, gb.dataset.glyph, +gb.dataset.rank, D);
      if (!r.ok) { renderHero(); const i = r.info || P.glyphInfo(save, heroId, gb.dataset.glyph, D);
        return toast(r.reason === 'stale' ? 'Already upgraded.' : i && WHY[r.reason] ? WHY[r.reason](i) : 'Can’t upgrade that.'); }
      glLock = performance.now() + 400;
      save = r.save; P.store(store, save); renderHero();
      const o = E.glyphProfile(heroDef(heroId)).options.find(x => x.id === gb.dataset.glyph);
      toast(`${o.name} is now rank ${r.rank} (−${fmt(r.cost)} Gold).`);
      const again = $('glBuy'); if (again) again.focus(); return;
    }
    const ap = e.target.closest('.aw-pt[data-awpage]');
    if (ap) { awSel.page = +ap.dataset.awpage; awSel.node = null; renderHero(); return awFocus(`.aw-pt[data-awpage="${ap.dataset.awpage}"]`); }
    const an = e.target.closest('#awNext');
    if (an) { awSel.page = +an.dataset.awpage; awSel.node = an.dataset.awnode; renderHero(); return awFocus('#awBuy') || awFocus('.aw-n.on .aw-nb'); }
    const ab = e.target.closest('.aw-nb[data-awnode]');
    if (ab) { awSel.node = ab.dataset.awnode; renderHero(); return awFocus(`.aw-nb[data-awnode="${ab.dataset.awnode}"]`); }
    const aw = e.target.closest('#awBuy'); if (aw) return buyAwClick(aw);
    const rc = e.target.closest('.rl-card[data-relic]');
    if (rc) { rlSel = { hero: heroId, id: rc.dataset.relic }; renderHero(); const b = $('heroTab').querySelector(`.rl-card[data-relic="${rc.dataset.relic}"]`); if (b) b.focus(); return; }
    const rb = e.target.closest('#rlBuy'); if (rb) return buyRelicClick(rb);
    const eq = e.target.closest('.equipb[data-slot]'); if (eq) return tryEquip(eq.dataset.slot, eq.dataset.item);
    const b = e.target.closest('[data-up]'); if (!b) return;
    tickSp();
    const r = P.upgradeSkill(save, b.dataset.up, b.dataset.tier, D);
    if (!r.ok) { toast(r.reason === 'no-points' ? 'Out of skill points. You get ' + D.skills.perDay + ' a day.' : 'That ability is maxed.'); return; }
    save = r.save; tickSp();
    const keep = b.dataset.tier; renderHero();
    const again = $('heroTab').querySelector(`[data-up][data-tier="${keep}"]`); if (again && !again.disabled) again.focus();
  });
  document.addEventListener('keydown', e => {
    if ($('hero').hidden || e.target.closest('input')) return;
    const awb = e.target.closest && e.target.closest('.aw-nodes .aw-nb, .aw-pages .aw-pt');
    if (awb && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { // move along the trail / page tabs; Enter or Space selects
      e.preventDefault(); const all = [...awb.closest('ol, .aw-pages').querySelectorAll('button')], i = all.indexOf(awb);
      const to = all[i + (e.key === 'ArrowRight' ? 1 : -1)]; if (to) to.focus(); return;
    }
    if (e.key === 'ArrowLeft') stepHero(-1); else if (e.key === 'ArrowRight') stepHero(1); else if (e.key === 'Escape') $('heroClose').click();
  });
  $('sqBack').addEventListener('click', () => { if (storyCtx) { const mid = storyCtx.mid; storyCtx = null; openStory(mid); } else if (qReturn) backToQuests(); else goHub(); });
  $('rTown').addEventListener('click', goHub);

  renderSquad();
  if (ON.needed(save, D) || (ON.recruitPending(save, D) && !SF.soulsOf(save, D).owned.length)) openOnboard(); else goHub();
  requestAnimationFrame(ts => { lastTs = ts; frame(ts); });
}
