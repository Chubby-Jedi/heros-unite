// Heros Unite interface: squad select, battle board, result screen. All rules live in engine.js.
{
  const D = window.HU_DATA, E = window.HU_ENGINE, P = window.HU_PROGRESS, S = window.HU_SPRITES;
  const STEP = 0.05;
  const $ = id => document.getElementById(id);
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const heroDef = id => D.heroes.find(h => h.id === id);
  const nm = E.nameOf;
  let store = null;
  try { store = window.localStorage; } catch (e) { store = null; }

  // ---- State -------------------------------------------------------------------
  let save = P.load(store);
  const sel = { lineup: [], palId: D.pals[0].id };
  if (save.lastLineup && E.validateLineup(save.lastLineup, save.lastPal, D).ok) {
    sel.lineup = save.lastLineup.map(p => ({ id: p.id, row: p.row }));
    sel.palId = save.lastPal;
  }
  let B = null, refs = null, running = false, paused = false, speed = 1, auto = false, acc = 0, lastTs = 0, resetArmed = false;

  function show(id) {
    ['squad', 'battle', 'result'].forEach(s => { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
  }

  let toastT = 0;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---- Squad select ----------------------------------------------------------------
  const inRow = r => sel.lineup.filter(p => p.row === r).length;

  function toggleHero(id) {
    const i = sel.lineup.findIndex(p => p.id === id);
    if (i >= 0) { sel.lineup.splice(i, 1); return renderSquad(); }
    if (sel.lineup.length >= D.rules.squadSize) return msg(`Squad is full. Remove someone first.`);
    const d = heroDef(id);
    const row = d.rows.find(r => inRow(r) < D.rules.rowCap);
    if (!row) return msg(`No room for ${nm(d)}: the ${d.rows.join(' and ')} ${d.rows.length > 1 ? 'rows are' : 'row is'} full. Move someone first.`);
    sel.lineup.push({ id, row });
    renderSquad();
  }

  function moveHero(id, row) {
    const p = sel.lineup.find(x => x.id === id);
    if (!p || inRow(row) >= D.rules.rowCap || !heroDef(id).rows.includes(row)) return;
    p.row = row; renderSquad();
  }

  function msg(t) { $('sqErr').textContent = t; }

  function renderSquad() {
    msg('');
    $('roster').innerHTML = D.heroes.map(d => {
      const placed = sel.lineup.find(p => p.id === d.id);
      const pr = P.heroProgress(save, d.id);
      const need = pr.level >= D.levels.max ? 0 : D.levels.xpToNext(pr.level);
      return `<button class="hc${placed ? ' in' : ''}" data-id="${esc(d.id)}" aria-pressed="${!!placed}">
        <span class="state">${placed ? 'In squad · ' + cap(placed.row) : 'Add'}</span>
        ${S.svg(d.id)}
        <span class="nm">${esc(nm(d))}<span class="lv">Lv ${pr.level}</span></span>
        <span class="xpbar" title="XP"><i style="width:${need ? Math.round(100 * pr.xp / need) : 100}%"></i></span>
        <span class="meta">${esc(d.role)} · ${d.rows.map(cap).join(' or ')}</span>
        <span class="ult"><b>${esc(d.ult.name)}.</b> ${esc(d.ult.text)}</span>
      </button>`;
    }).join('');

    $('rows').innerHTML = D.rules.rows.map(r => {
      const here = sel.lineup.filter(p => p.row === r);
      const chips = here.map(p => {
        const d = heroDef(p.id);
        const moves = d.rows.filter(o => o !== r).map(o =>
          `<button data-move="${esc(p.id)}" data-row="${o}" ${inRow(o) >= D.rules.rowCap ? 'disabled title="That row is full"' : ''}>To ${cap(o)}</button>`).join('');
        return `<div class="chip">${S.svg(p.id)}<span class="cn">${esc(nm(d))}</span>${moves}<button data-remove="${esc(p.id)}" aria-label="Remove ${esc(nm(d))}">Remove</button></div>`;
      }).join('');
      const empties = Array.from({ length: D.rules.rowCap - here.length }, () => '<div class="empty">Empty</div>').join('');
      return `<div class="rowbox"><div class="rl">${cap(r)}<span>${here.length}/${D.rules.rowCap}</span></div>${chips}${empties}</div>`;
    }).join('');

    $('palPick').innerHTML = D.pals.map(p => `<button class="pal${sel.palId === p.id ? ' on' : ''}" data-pal="${esc(p.id)}" aria-pressed="${sel.palId === p.id}">
      ${S.svg(p.id)}<b>${esc(nm(p))}</b>${esc(p.passive)} ${esc(p.trigger)}</button>`).join('');

    const v = E.validateLineup(sel.lineup, sel.palId, D);
    $('startBtn').disabled = !v.ok;
    if (!v.ok && sel.lineup.length) msg(v.errors[0]);
    else if (!sel.lineup.length) msg('Click heroes on the left to add them.');
    const rec = v.ok && save.records[E.lineupKey(sel.lineup, sel.palId, D)];
    $('lineupRec').textContent = rec ? `This exact lineup: ${rec.w} won, ${rec.l} lost${rec.best != null ? `, best ${rec.best.toFixed(1)}s` : ''}.` : v.ok ? 'New lineup: no record yet.' : '';
    const tot = Object.values(save.records).reduce((a, r) => [a[0] + r.w, a[1] + r.l], [0, 0]);
    $('sqMeta').textContent = `Record ${tot[0]} won, ${tot[1]} lost`;
  }

  $('roster').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) toggleHero(b.dataset.id); });
  $('rows').addEventListener('click', e => {
    const m = e.target.closest('[data-move]'); if (m) return moveHero(m.dataset.move, m.dataset.row);
    const r = e.target.closest('[data-remove]'); if (r) toggleHero(r.dataset.remove);
  });
  $('palPick').addEventListener('click', e => { const b = e.target.closest('[data-pal]'); if (b) { sel.palId = b.dataset.pal; renderSquad(); } });
  $('startBtn').addEventListener('click', () => startBattle());
  $('resetBtn').addEventListener('click', () => {
    if (!resetArmed) { resetArmed = true; $('resetBtn').textContent = 'Click again to wipe levels and records'; setTimeout(() => { resetArmed = false; $('resetBtn').textContent = 'Reset progress'; }, 3000); return; }
    resetArmed = false; save = P.newSave(); P.store(store, save); $('resetBtn').textContent = 'Progress reset'; renderSquad();
  });

  // ---- Battle -------------------------------------------------------------------------
  function startBattle(seed) {
    const v = E.validateLineup(sel.lineup, sel.palId, D);
    if (!v.ok) { show('squad'); renderSquad(); return msg(v.errors[0]); }
    save.lastLineup = sel.lineup.map(p => ({ id: p.id, row: p.row })); save.lastPal = sel.palId;
    P.store(store, save);
    B = E.createBattle({ lineup: sel.lineup, palId: sel.palId, levels: P.levelsOf(save), seed });
    buildBoard();
    running = true; paused = false; acc = 0;
    $('pauseBtn').textContent = 'Pause'; $('battle').classList.remove('paused');
    show('battle');
    render();
  }

  function buildBoard() {
    $('bossCard').innerHTML = `${S.svg('rift')}
      <div><div class="bname">${esc(B.boss.name)}<span class="chips" id="bChips"></span></div>
      <div class="bar hp"><i class="f" id="bHp"></i><span class="t" id="bHpT"></span></div>
      <div class="bar ward" id="bWard" hidden><i id="bWardI"></i><span class="t" id="bWardT"></span></div>
      <div class="next" id="bNext"></div></div>`;
    $('formation').innerHTML = D.rules.rows.map(r => {
      const hs = B.heroes.filter(h => h.row === r);
      if (!hs.length) return '';
      return `<div class="frow"><div class="lab">${cap(r)}</div><div class="cards">${hs.map(h => `
        <button class="hero" id="h${h.slot}" data-slot="${h.slot}" aria-label="Fire ${esc(h.ult.name)} (key ${h.slot + 1})">
          <span class="key">${h.slot + 1}</span>${S.svg(h.id)}
          <div><div class="hn">${esc(h.name)}<span class="lv">Lv ${h.level}</span></div>
            <div class="bar hp"><i class="f"></i><i class="sh"></i><span class="t"></span></div>
            <div class="bar en"><i class="f"></i></div>
            <div class="hu"><span>${esc(h.ult.name)}</span><span class="rdy"></span></div>
            <div class="chips" style="margin-top:4px"></div></div>
        </button>`).join('')}</div></div>`;
    }).join('');
    refs = { boss: $('bossCard'), heroes: B.heroes.map(h => {
      const c = $('h' + h.slot);
      return { c, hp: c.querySelector('.hp .f'), sh: c.querySelector('.hp .sh'), hpT: c.querySelector('.hp .t'),
        en: c.querySelector('.en .f'), rdy: c.querySelector('.rdy'), chips: c.querySelector('.chips') };
    }) };
  }

  $('formation').addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (b) fire(+b.dataset.slot); });

  function fire(slot) {
    if (!B || !running) return;
    const h = B.heroes[slot];
    const r = E.useUlt(B, slot);
    if (!r.ok) {
      if (r.reason === 'not-enough-energy') toast(`${h.name} isn't ready: ${Math.floor(h.energy)}/100 energy.`);
      else if (r.reason === 'hero-down') toast(`${h.name} is down and can't act.`);
      return;
    }
    drain(); render();
  }

  function floater(host, text, cls) {
    if (!host) return;
    const f = document.createElement('span'); f.className = 'fl ' + (cls || ''); f.textContent = text;
    host.appendChild(f); setTimeout(() => f.remove(), 950);
  }

  function drain() {
    for (const ev of B.events) {
      const host = ev.target === 'boss' ? refs.boss : ev.target != null ? refs.heroes[B.heroes.findIndex(h => h.id === ev.target)]?.c : null;
      if (ev.type === 'dmg') {
        if (ev.target === 'boss' && ev.kind === 'hit' && !ev.crit) continue; // keep the boss readable
        if (ev.absorbed) floater(host, `(${fmt(ev.absorbed)})`, 'abs');
        if (ev.amount) floater(host, '-' + fmt(ev.amount) + (ev.crit ? '!' : ''), ev.crit ? 'crit' : ev.kind);
      } else if (ev.type === 'heal') floater(host, '+' + fmt(ev.amount), 'heal');
      else if (ev.type === 'ult') floater(refs.heroes[B.heroes.findIndex(h => h.id === ev.source)].c, ev.text.split(': ')[1], 'ultn');
    }
    B.events.length = 0;
  }

  function bar(el, frac) { el.style.width = Math.max(0, Math.min(100, 100 * frac)) + '%'; }

  function render() {
    const b = B.boss, BD = D.boss;
    $('clock').textContent = B.time.toFixed(1) + 's';
    bar($('bHp'), b.hp / b.maxHp);
    $('bHpT').textContent = `${fmt(b.hp)} / ${fmt(b.maxHp)}`;
    $('bWard').hidden = !b.ward;
    refs.boss.classList.toggle('ward-up', !!b.ward);
    if (b.ward) { bar($('bWardI'), b.ward.hp / b.ward.max); $('bWardT').textContent = `Rift Ward ${fmt(b.ward.hp)} · ${Math.max(0, b.ward.left).toFixed(1)}s left`; }
    const chips = [];
    if (b.staggerT > 0) chips.push(`<span class="st good">Staggered +${Math.round(100 * BD.ward.staggerVuln)}% dmg ${b.staggerT.toFixed(1)}s</span>`);
    if (b.hexT > 0) chips.push(`<span class="st good">Hexed +${Math.round(100 * D.tuning.hexVuln)}% dmg ${b.hexT.toFixed(1)}s</span>`);
    if (b.enraged) chips.push('<span class="st bad">Enraged</span>');
    $('bChips').innerHTML = chips.join('');
    const nextWard = BD.ward.times[B.nextWard], nextMark = BD.mark.times[B.nextMark];
    const nexts = [];
    if (nextWard != null) nexts.push(`Rift Ward in ${(nextWard - B.time).toFixed(1)}s`);
    if (nextMark != null) nexts.push(`Slam mark in ${(nextMark - B.time).toFixed(1)}s`);
    if (!b.enraged) nexts.push(`Enrage in ${(BD.enrage.at - B.time).toFixed(1)}s`);
    $('bNext').textContent = 'Coming up: ' + nexts.join(' · ');

    const co = $('callout');
    const marked = b.mark && B.heroes.find(h => h.id === b.mark.target);
    if (b.ward) { co.className = 'callout warn'; co.textContent = `Rift Ward: break ${fmt(b.ward.hp)} shield in ${Math.max(0, b.ward.left).toFixed(1)}s or it explodes on your team. Burst now!`; }
    else if (marked) { co.className = 'callout warn'; co.textContent = `${marked.name} is MARKED: Crushing Slam in ${Math.max(0, b.mark.left).toFixed(1)}s. Taunt it, shield it, or heal them up!`; }
    else if (b.staggerT > 0) { co.className = 'callout good'; co.textContent = `Ward broken! The boss takes +${Math.round(100 * BD.ward.staggerVuln)}% damage for ${b.staggerT.toFixed(1)}s.`; }
    else if (b.enraged) { co.className = 'callout warn'; co.textContent = 'Enraged: the boss hits harder every second. Finish it!'; }
    else if (paused) { co.className = 'callout'; co.textContent = 'Paused. You can still fire ults.'; }
    else { co.className = 'callout'; co.textContent = B.time < 1 ? 'Fight! Save your damage ults for the Rift Ward.' : ''; }

    B.heroes.forEach((h, i) => {
      const r = refs.heroes[i], c = r.c;
      bar(r.hp, h.hp / h.maxHp);
      r.sh.style.left = Math.min(100, 100 * h.hp / h.maxHp) + '%';
      bar(r.sh, Math.min(1 - h.hp / h.maxHp, h.shield / h.maxHp));
      r.hpT.textContent = h.alive ? `${fmt(h.hp)} / ${fmt(h.maxHp)}` : 'Down';
      bar(r.en, h.energy / 100);
      const ready = h.alive && h.energy >= 100;
      c.classList.toggle('ready', ready);
      c.classList.toggle('down', !h.alive);
      c.classList.toggle('marked', !!(marked && marked === h));
      r.rdy.textContent = !h.alive ? 'Down' : ready ? 'READY' : `${Math.floor(h.energy)}/100`;
      const st = [];
      if (marked === h) st.push(`<span class="st bad">◎ MARKED ${Math.max(0, b.mark.left).toFixed(1)}s</span>`);
      if (h.tauntT > 0) st.push(`<span class="st info">Taunting ${h.tauntT.toFixed(1)}s</span>`);
      if (h.shield > 0) st.push(`<span class="st info">Shield ${fmt(h.shield)}</span>`);
      if (h.burnT > 0) st.push(`<span class="st bad">Rift Burn</span>`);
      if (h.buffT > 0) st.push(`<span class="st good">+15% atk</span>`);
      r.chips.innerHTML = st.join('');
    });
  }

  function frame(ts) {
    const dt = Math.min(0.1, (ts - lastTs) / 1000); lastTs = ts;
    if (running && !paused) {
      acc += dt * speed;
      while (acc >= STEP && !B.over) {
        if (auto) E.autoUlts(B);
        E.step(B, STEP);
        acc -= STEP;
      }
      drain(); render();
      if (B.over) endBattle();
    }
    requestAnimationFrame(frame);
  }

  $('speedSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    speed = +b.dataset.s;
    $('speedSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('autoBtn').addEventListener('click', () => {
    auto = !auto;
    $('autoBtn').classList.toggle('on', auto); $('autoBtn').setAttribute('aria-pressed', auto);
    $('autoBtn').textContent = `Auto ults: ${auto ? 'on' : 'off'}`;
  });
  function togglePause() {
    if (!running) return;
    paused = !paused;
    $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
    $('battle').classList.toggle('paused', paused);
    render();
  }
  $('pauseBtn').addEventListener('click', togglePause);
  $('quitBtn').addEventListener('click', () => { running = false; show('squad'); renderSquad(); });

  document.addEventListener('keydown', e => {
    if ($('battle').hidden) return;
    if (e.key >= '1' && e.key <= '5') { e.preventDefault(); fire(+e.key - 1); }
    else if (e.key === ' ') { e.preventDefault(); togglePause(); }
  });

  // ---- Result ----------------------------------------------------------------------------
  function endBattle() {
    running = false;
    const rep = E.analyze(B);
    const key = E.lineupKey(sel.lineup, sel.palId, D);
    const res = P.applyResult(save, { heroIds: B.heroes.map(h => h.id), win: rep.win, key, time: B.time }, D);
    save = res.save; P.store(store, save);

    $('rTitle').textContent = rep.win ? 'Victory' : 'Defeat';
    $('rTitle').parentElement.classList.toggle('loss', !rep.win);
    $('rHead').textContent = rep.headline;
    $('rTipLabel').textContent = rep.win ? 'What went right' : 'What would have changed it';
    $('rTip').textContent = rep.tip;

    const keep = ['ward-broken', 'ward-burst', 'mark-moved', 'slam', 'pal', 'enrage', 'death', 'end'];
    let deaths = 0;
    const tl = B.timeline.filter(e => keep.includes(e.type) && (e.type !== 'death' || deaths++ < 2)).slice(0, 7);
    $('rTl').innerHTML = tl.map(e => `<li class="${e.good ? 'good' : e.bad || e.type === 'death' ? 'bad' : ''}">
      <span class="tt">${e.t.toFixed(1)}s</span><span class="mk" aria-hidden="true">${e.good ? '+' : e.bad || e.type === 'death' ? '!' : '·'}</span><span>${esc(e.text)}</span></li>`).join('');

    const max = Math.max(1, ...rep.meter.map(m => m.dmg + m.heal + m.shield));
    $('rMeter').innerHTML = rep.meter.map(m => `<div class="mrow"><span class="mn">${esc(m.name)}</span>
      <span class="mbar"><i style="width:${100 * m.dmg / max}%"></i><i style="width:${100 * m.heal / max}%"></i><i style="width:${100 * m.shield / max}%"></i></span>
      <span class="mv">${fmt(m.dmg)} dmg${m.heal ? ` · ${fmt(m.heal)} heal` : ''}${m.shield ? ` · ${fmt(m.shield)} shield` : ''} · ${m.ults} ult${m.ults === 1 ? '' : 's'}</span></div>`).join('');

    $('rXp').innerHTML = res.gains.map(g => `<div class="xrow"><span>${esc(nm(heroDef(g.id)))}</span>
      <span>+${g.xp} XP ${g.to > g.from ? `<span class="up">Lv ${g.from} → ${g.to}!</span>` : `<span class="meta">Lv ${g.to} · ${g.xpNow}/${g.xpNeed}</span>`}</span></div>`).join('');
    $('rSeed').textContent = `Seed ${B.seed}. "Retry same seed" replays the same dice rolls. If anyone leveled up, their stats changed, so it won't be an exact replay.`;
    show('result');
    $('rSame').focus();
  }

  $('rSame').addEventListener('click', () => startBattle(B.seed));
  $('rNew').addEventListener('click', () => startBattle());
  $('rChange').addEventListener('click', () => { show('squad'); renderSquad(); });

  renderSquad();
  requestAnimationFrame(ts => { lastTs = ts; frame(ts); });
}
