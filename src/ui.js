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
  const REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ROW_X = { front: 50, middle: 35, back: 20 };
  const MELEE = { taunt: 1, warden: 1, anvil: 1, duelist: 1 };
  const SHOT = { archer: 'arrow', hexer: 'orb', healer: 'leaf', drummer: 'note' };
  const SHOTS = {
    arrow: '<svg viewBox="0 0 40 40"><path d="M2 20 L34 20" stroke="#e9d8b4" stroke-width="3"/><path d="M40 20 L30 14 L30 26Z" fill="#cfd8cf"/><path d="M2 20 l-2 -5 M2 20 l-2 5" stroke="#8fe07a" stroke-width="3"/></svg>',
    orb: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#9b5de5" opacity=".35"/><circle cx="20" cy="20" r="9" fill="#c9a8ff"/><circle cx="17" cy="17" r="3" fill="#fff"/></svg>',
    leaf: '<svg viewBox="0 0 40 40"><path d="M6 30 Q8 6 34 6 Q32 30 6 30Z" fill="#8fe07a"/><path d="M6 30 L30 10" stroke="#4f9a40" stroke-width="2"/></svg>',
    note: '<svg viewBox="0 0 40 40"><path d="M10 20 Q20 6 30 20 Q20 34 10 20Z" fill="none" stroke="#ffc845" stroke-width="3"/><path d="M4 20 Q20 -4 36 20 Q20 44 4 20Z" fill="none" stroke="#ffc845" stroke-width="2" opacity=".5"/></svg>',
    anvil: '<svg viewBox="0 0 40 40"><path d="M4 12 L36 12 L36 16 Q30 17 28 21 L28 27 L33 32 L9 32 L14 27 L14 21 Q12 17 4 16Z" fill="#6f7680"/><rect x="4" y="12" width="32" height="2" fill="#fff" opacity=".3"/></svg>',
    shard: '<svg viewBox="0 0 40 40"><path d="M20 2 L30 20 L20 38 L12 18Z" fill="#bfe6ff" opacity=".9"/></svg>',
  };
  const WARD_CRACKS = '<svg viewBox="0 0 100 100" class="cracks"><path d="M50 8 L44 30 L56 42 L46 60 M56 42 L74 48 L82 66 M44 30 L24 36 L16 54 M46 60 L40 80 M74 48 L88 38" stroke="#fff" stroke-width="2" fill="none"/></svg>';
  const RETICLE = '<svg viewBox="0 0 50 50"><circle cx="25" cy="25" r="20" fill="none" stroke="#ff4f9a" stroke-width="3" stroke-dasharray="8 5"/><circle cx="25" cy="25" r="4" fill="#ff4f9a"/><path d="M25 0v10M25 40v10M0 25h10M40 25h10" stroke="#ff4f9a" stroke-width="3"/></svg>';

  function startBattle(seed) {
    const v = E.validateLineup(sel.lineup, sel.palId, D);
    if (!v.ok) { show('squad'); renderSquad(); return msg(v.errors[0]); }
    save.lastLineup = sel.lineup.map(p => ({ id: p.id, row: p.row })); save.lastPal = sel.palId;
    P.store(store, save);
    B = E.createBattle({ lineup: sel.lineup, palId: sel.palId, levels: P.levelsOf(save), seed });
    show('battle');
    buildArena();
    running = true; paused = false; acc = 0;
    $('pauseBtn').textContent = 'Pause'; $('battle').classList.remove('paused');
    render();
  }

  function heroPlacement() {
    const out = {};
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
    const lanes = D.rules.rows.filter(r => B.heroes.some(h => h.row === r))
      .map(r => `<span class="lane" style="left:${ROW_X[r] - 4}%;bottom:1%">${cap(r)}</span>`).join('');
    const heroes = B.heroes.map(h => {
      const p = pos[h.slot];
      return `<div class="unit hero${p.far ? ' far' : ''}" id="u${h.slot}" data-slot="${h.slot}" style="left:${p.x}%;bottom:${p.y}%;z-index:${p.far ? 10 : 20}" title="${esc(h.name)}: ${esc(h.ult.name)}">
        <span class="ukey">${h.slot + 1}</span>
        <div class="mark">${RETICLE}<span class="mt"></span></div>
        <div class="uhp"><i class="f"></i><i class="sh"></i></div><div class="uen"><i></i></div>
        <div class="body"><div class="idle" style="animation-delay:-${(h.slot * 0.47).toFixed(2)}s">
          <span class="aura buff"></span><span class="aura taunt"></span>${S.svg(h.id)}<span class="aura bubble"></span><span class="aura burn"></span>
        </div></div></div>`;
    }).join('');
    const boss = `<div class="unit boss" id="uBoss" style="left:80%;bottom:3%">
        <div class="body"><div class="idle">${S.svg('rift')}<div class="ward">${WARD_CRACKS}</div><div class="stars">✦ ✧ ✦</div></div></div></div>`;
    $('units').innerHTML = lanes + heroes + boss;
    $('fx').innerHTML = '';
    $('bossHud').innerHTML = `<div class="bname">${esc(B.boss.name)}<span class="chips" id="bChips"></span></div>
      <div class="bar hp"><i class="f" id="bHp"></i><span class="t" id="bHpT"></span></div>
      <div class="bar ward" id="bWard" hidden><i id="bWardI"></i><span class="t" id="bWardT"></span></div>
      <div class="next" id="bNext"></div>`;
    $('herobar').innerHTML = B.heroes.map(h => `
      <button class="hb" id="hb${h.slot}" data-slot="${h.slot}" aria-label="Fire ${esc(h.ult.name)} (key ${h.slot + 1})">
        <span class="key">${h.slot + 1}</span>${S.svg(h.id)}
        <span class="hn">${esc(h.name)}</span>
        <span class="bars"><span class="bar hp"><i class="f"></i><i class="sh"></i><span class="t"></span></span><span class="bar en"><i class="f"></i></span></span>
        <span class="hu"><span>${esc(h.ult.name)}</span><span class="rdy"></span></span>
        <span class="chips"></span>
      </button>`).join('');
    refs = {
      arena: $('arena'), boss: $('uBoss'), bossBody: $('uBoss').querySelector('.body'), cracks: $('uBoss').querySelector('.cracks'),
      heroes: B.heroes.map(h => {
        const u = $('u' + h.slot), c = $('hb' + h.slot);
        return { u, body: u.querySelector('.body'), uhp: u.querySelector('.uhp .f'), ush: u.querySelector('.uhp .sh'), uen: u.querySelector('.uen i'), mt: u.querySelector('.mt'),
          c, hp: c.querySelector('.hp .f'), sh: c.querySelector('.hp .sh'), hpT: c.querySelector('.hp .t'), en: c.querySelector('.en .f'), rdy: c.querySelector('.rdy'), chips: c.querySelector('.chips') };
      }),
    };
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
      return;
    }
    drain(); render();
  }

  // ---- Visual effects (Web Animations; purely cosmetic) -----------------------------------
  const unitEl = id => id === 'boss' ? refs.boss : refs.heroes[B.heroes.findIndex(h => h.id === id)]?.u;
  const bodyOf = id => id === 'boss' ? refs.bossBody : refs.heroes[B.heroes.findIndex(h => h.id === id)]?.body;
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
  function lunge(id, dist, ms) { anim(bodyOf(id), [{ transform: 'translateX(0)' }, { transform: `translateX(${dist}%)` }, { transform: 'translateX(0)' }], ms || 300); }
  function flash(id) {
    const el = bodyOf(id); if (!el) return;
    anim(el, [{ filter: 'brightness(2.2)', transform: 'translateX(-3%)' }, { filter: 'brightness(1)', transform: 'translateX(0)' }], 220);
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
    const c = centerOf(id, id === 'boss' ? 0.25 : 0.1); if (!c) return;
    const f = spawn('', 'fl ' + (cls || ''), c.x + (Math.random() * 30 - 15), c.y);
    f.textContent = text; setTimeout(() => f.remove(), 950);
  }

  function ultFx(h) {
    const me = centerOf(h.id), bc = centerOf('boss', 0.5);
    anim(bodyOf(h.id), [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-18%) scale(1.08)' }, { transform: 'translateY(0) scale(1)' }], 380);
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
      case 'rally': if (me) { for (let i = 0; i < 3; i++) setTimeout(() => ring(me.x, me.y, '#ffc845', me.w * (1.6 + i * 0.6), 700), dur(i * 140)); } break;
    }
  }

  function drain() {
    for (const ev of B.events) {
      switch (ev.type) {
        case 'attack':
          if (ev.source === 'boss') {
            lunge('boss', -10, 320);
            const t = centerOf(ev.target); if (t) setTimeout(() => slash(t.x, t.y, t.w * 0.9, '#ff4f9a'), dur(140));
          } else if (MELEE[ev.source]) {
            lunge(ev.source, 45, 300);
            const bc = centerOf('boss'); if (bc) setTimeout(() => slash(bc.x - bc.w * 0.15, bc.y + 10, bc.w * 0.35, '#fff3c4'), dur(150));
          } else shoot(SHOT[ev.source] || 'orb', ev.source, 'boss');
          break;
        case 'dmg':
          if (ev.target !== 'boss') flash(ev.target);
          if (ev.target === 'boss' && ev.kind === 'hit' && !ev.crit) break;
          if (ev.absorbed) floater(ev.target, `(${fmt(ev.absorbed)})`, 'abs');
          if (ev.amount) floater(ev.target, '-' + fmt(ev.amount) + (ev.crit ? '!' : ''), ev.crit ? 'crit' : ev.kind);
          break;
        case 'heal': floater(ev.target, '+' + fmt(ev.amount), 'heal'); break;
        case 'ult': { const h = B.heroes.find(x => x.id === ev.source); floater(h.id, h.ult.name, 'ultn'); ultFx(h); break; }
        case 'death': { const c = centerOf(ev.target); if (c) burst(c.x, c.y, '#ffffff', c.w, 500); break; }
        case 'pal': { const c = centerOf(ev.target); if (c) ring(c.x, c.y, '#8fd3ff', c.w * 1.5, 600); floater(ev.target, nm(B.pal), 'abs'); break; }
        case 'fx': {
          const bc = centerOf('boss');
          if (ev.fx === 'ward-up' && bc) ring(bc.x, bc.y, '#8fd3ff', bc.w * 1.1, 700);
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
            lunge('boss', -45, 420);
            if (t) setTimeout(() => { burst(t.x, t.y + t.w * 0.2, '#ff4f9a', t.w * 1.8, 560); ring(t.x, t.y + t.w * 0.3, '#ff4f9a', t.w * 2, 600); shake(16); }, dur(200));
          } else if (ev.fx === 'enrage' && bc) { ring(bc.x, bc.y, '#ff2d55', bc.w * 1.4, 900); shake(6); }
          break;
        }
      }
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
    if (b.ward) { bar($('bWardI'), b.ward.hp / b.ward.max); $('bWardT').textContent = `Rift Ward ${fmt(b.ward.hp)} · ${Math.max(0, b.ward.left).toFixed(1)}s left`; }
    const bu = refs.boss.classList;
    bu.toggle('warded', !!b.ward); bu.toggle('staggered', b.staggerT > 0); bu.toggle('hexed', b.hexT > 0); bu.toggle('enraged', b.enraged);
    if (b.ward && refs.cracks) refs.cracks.style.opacity = (1 - b.ward.hp / b.ward.max).toFixed(2);
    const chips = [];
    if (b.staggerT > 0) chips.push(`<span class="st good">Staggered +${Math.round(100 * BD.ward.staggerVuln)}% dmg ${b.staggerT.toFixed(1)}s</span>`);
    if (b.hexT > 0) chips.push(`<span class="st good">Hexed +${Math.round(100 * D.tuning.hexVuln)}% ${b.hexT.toFixed(1)}s</span>`);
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
    if (b.ward) { co.className = 'callout warn'; co.textContent = `Rift Ward: break ${fmt(b.ward.hp)} in ${Math.max(0, b.ward.left).toFixed(1)}s or it explodes. Burst now!`; }
    else if (marked) { co.className = 'callout warn'; co.textContent = `${marked.name} is MARKED: Crushing Slam in ${Math.max(0, b.mark.left).toFixed(1)}s. Taunt, shield or heal!`; }
    else if (b.staggerT > 0) { co.className = 'callout good'; co.textContent = `Ward broken! +${Math.round(100 * BD.ward.staggerVuln)}% damage for ${b.staggerT.toFixed(1)}s.`; }
    else if (b.enraged) { co.className = 'callout warn'; co.textContent = 'Enraged: it hits harder every second. Finish it!'; }
    else if (paused) { co.className = 'callout plain'; co.textContent = 'Paused. You can still fire ults.'; }
    else if (B.time < 2) { co.className = 'callout plain'; co.textContent = 'Fight! Save damage ults for the Rift Ward.'; }
    else co.className = 'callout';

    B.heroes.forEach((h, i) => {
      const r = refs.heroes[i], c = r.c, u = r.u;
      const hpF = h.hp / h.maxHp, shF = Math.min(1 - hpF, h.shield / h.maxHp);
      bar(r.hp, hpF); bar(r.uhp, hpF);
      r.sh.style.left = r.ush.style.left = Math.min(100, 100 * hpF) + '%';
      bar(r.sh, shF); bar(r.ush, shF);
      r.hpT.textContent = h.alive ? `${fmt(h.hp)} / ${fmt(h.maxHp)}` : 'Down';
      bar(r.en, h.energy / 100); bar(r.uen, h.energy / 100);
      const ready = h.alive && h.energy >= 100, isMarked = !!(marked && marked === h);
      c.classList.toggle('ready', ready); u.classList.toggle('ready', ready);
      c.classList.toggle('down', !h.alive); u.classList.toggle('dead', !h.alive);
      c.classList.toggle('marked', isMarked); u.classList.toggle('marked', isMarked);
      if (isMarked) r.mt.textContent = `MARKED ${Math.max(0, b.mark.left).toFixed(1)}s`;
      u.classList.toggle('show-bubble', h.shield > 0); u.classList.toggle('show-taunt', h.tauntT > 0);
      u.classList.toggle('show-burn', h.burnT > 0); u.classList.toggle('show-buff', h.buffT > 0);
      r.rdy.textContent = !h.alive ? 'Down' : ready ? 'READY' : `${Math.floor(h.energy)}/100`;
      const st = [];
      if (isMarked) st.push(`<span class="st bad">◎ Marked</span>`);
      if (h.tauntT > 0) st.push('<span class="st info">Taunting</span>');
      if (h.shield > 0) st.push(`<span class="st info">Shield ${fmt(h.shield)}</span>`);
      if (h.burnT > 0) st.push('<span class="st bad">Burn</span>');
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
      if (B.over) { running = false; setTimeout(endBattle, 900); }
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
    if (!B.over || !$('result').hidden || $('battle').hidden) return;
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
