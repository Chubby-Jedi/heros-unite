// Heros Unite Guild Hall, phase 1: a separate screen off the Town's Guild Hall sign, a destination registry, and the
// Pet Hub (another way to look at and train the Pals the game already has). Pure functions; nothing here writes a save.
//
// There is no guild backend yet, so nobody is in a guild: the screen is titled "Guild Hall" and labelled as a local
// preview. No membership, members, ranks, chat, donations, rewards or guild name are stored or faked.
//
// Destinations (assets/guild/guild-layout.json): { id, title, kind, availability, icon, caption, backdrop? }. Only
// 'enabled' ones open; 'planned' ones are honest placeholders with no objectives, timers, claims or rewards. Adding a
// destination is a JSON entry (plus a route for enabled ones), never new art.
//
// Pals come from the live roster (data.js pals), never from the pack's sample ids, file names, colours or order. Their
// names, passives, triggers, bonds, levels, costs and effects are read from data.js and progression.js / engine.js.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const DEFAULT_DATA = NODE ? require('./data.js') : root.HU_DATA;
  const RULES = NODE ? require('./guildrules.js') : root.HU_GUILD_RULES;
  const P = NODE ? require('./progression.js') : root.HU_PROGRESS;
  const E = NODE ? require('./engine.js') : root.HU_ENGINE;
  const SCENE = NODE ? require('./phlayout.js') : root.HU_PETHUB_LAYOUT;

  // Routes the UI knows how to open. A destination is enabled only if the JSON says so AND a route exists for it.
  const ROUTES = { 'pet-hub': 'pethub', 'expedition-board': 'expeditions' };
  // Destinations the layout JSON still lists as planned but the game has since built. The key stays the same; the
  // title and caption describe what it is now (assets/expeditions/expedition-rules.json names its guildDestinationId).
  const ACTIVATED = { 'expedition-board': { title: 'Expedition Map', caption: 'Send heroes on timed expeditions for earned Gold and Training Marks.' } };
  const STATUS = { enabled: 'Open', planned: 'Planned' };
  function destinations(R) {
    R = R || RULES;
    return R.destinations.filter(d => d && typeof d.id === 'string' && typeof d.title === 'string').map(d => {
      const act = ACTIVATED[d.id] || null, open = (d.availability === 'enabled' || !!act) && !!ROUTES[d.id];
      return { id: d.id, title: open && act ? act.title : d.title, kind: d.kind, icon: d.icon || null, caption: (open && act ? act.caption : d.caption) || '', backdrop: d.backdrop || null,
        route: open ? ROUTES[d.id] : null, status: open ? 'enabled' : 'planned', statusText: open ? STATUS.enabled : STATUS.planned };
    });
  }
  // What the top-left shows. With no guild backend there is no real guild name to show.
  function identity(R) { R = R || RULES; return { title: R.guild.fallbackTitle, subtitle: R.guild.localPreviewLabel, crest: R.guild.crest, member: false }; }

  // ---- Pals -------------------------------------------------------------------------------------------------------
  const pct = x => `${Math.round(x * 1000) / 10}%`;
  // The team passive as the game computes it at a level (engine palAt), in words. Empty for Pals without one.
  function effectText(pal, level, data) {
    const q = E.palAt(pal, level, data || DEFAULT_DATA);
    return [q.hpBonus ? `+${pct(q.hpBonus)} max HP for the whole team` : '', q.energyBonus ? `+${pct(q.energyBonus)} energy gain for the whole team` : ''].filter(Boolean).join(', ');
  }
  // One Pal as the Pet Hub shows it. why (only for trainable Pals): null | 'max-level' | 'no-marks' | 'bad-cost'.
  function palView(save, palId, data) {
    data = data || DEFAULT_DATA;
    const p = data.pals.find(x => x.id === palId); if (!p) return null;
    const trainable = P.palTrainable(p), marks = P.marksOf(save).pal, max = data.training.pal.max;
    const v = { id: p.id, name: p.name, label: p.label, type: p.bond ? 'Bonded Pal' : 'Team Pal', passive: p.passive, trigger: p.trigger, bond: p.bond ? Object.assign({}, p.bond) : null,
      trainable, marks, level: null, max: null, cost: null, effect: '', nextEffect: '', why: null };
    if (!trainable) return v;
    const lv = P.palLevel(save, p.id, data), cost = P.palTrainCost(lv, data);
    Object.assign(v, { level: lv, max, cost, effect: effectText(p, lv, data), nextEffect: cost == null ? '' : effectText(p, lv + 1, data) });
    v.why = cost == null ? 'max-level' : !(cost > 0) ? 'bad-cost' : marks < cost ? 'no-marks' : null;
    return v;
  }
  const pals = (save, data) => (data || DEFAULT_DATA).pals.map(p => palView(save, p.id, data));

  // ---- Training: the existing one-level action, behind a quote ----------------------------------------------------------
  // quote = exactly what the confirmation showed. train() re-checks it against the save it is given (the UI passes the
  // latest stored save) and then calls P.trainPal, the same action as the squad screen's Pal tab.
  function quote(save, palId, data) {
    const v = palView(save, palId, data);
    if (!v || !v.trainable || v.why) return null;
    return { pal: v.id, from: v.level, to: v.level + 1, cost: v.cost, marks: v.marks };
  }
  function train(save, q, data) {
    data = data || DEFAULT_DATA;
    if (!q || typeof q.pal !== 'string') return { ok: false, reason: 'stale', save };
    const v = palView(save, q.pal, data);
    if (!v) return { ok: false, reason: 'no-such-pal', save };
    if (!v.trainable) return { ok: false, reason: 'nothing-to-train', save };
    if (v.level !== q.from || v.cost !== q.cost || q.to !== q.from + 1) return { ok: false, reason: 'stale', save };
    const r = P.trainPal(save, q.pal, data);
    return r.ok ? Object.assign(r, { pal: v.name }) : r;
  }

  // ---- Pet Hub interior scene (assets/guild/pet-hub-interior-layout.json) ---------------------------------------------
  // Art landmarks only. 'existing' is Pal Yard: the Pal screen below the scene. Every other status is a reserved
  // spot shown as Later: no route, no button, no rewards, unlocks or links to other modes.
  // Area -> route. 'existing' areas open; ACTIVATED_AREAS are Later in the art JSON but approved and built since
  // (Pal Trails: a local co-op prototype, src/paltrails.js). The rest stay Later.
  const SCENE_OPEN = { yard: 'yard', adventures: 'paltrails' };
  const ACTIVATED_AREAS = { adventures: true };
  const frac = v => typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1;
  function scene(L) {
    L = L || SCENE;
    const ok = L && Array.isArray(L.canvas) && L.canvas.length === 2 && L.canvas.every(n => Number.isInteger(n) && n > 0) && Array.isArray(L.areas);
    if (!ok) return null;
    const areas = L.areas.filter(a => a && typeof a.id === 'string' && typeof a.label === 'string' && Array.isArray(a.labelAnchor) && a.labelAnchor.length === 2 && a.labelAnchor.every(frac))
      .map(a => { const open = (a.status === 'existing' || !!ACTIVATED_AREAS[a.id]) && !!SCENE_OPEN[a.id];
        return { id: a.id, route: open ? SCENE_OPEN[a.id] : null, label: a.label, x: a.labelAnchor[0], y: a.labelAnchor[1], accent: /^#[0-9a-f]{6}$/i.test(a.accent || '') ? a.accent : '#c2ee92',
          open, status: open ? 'open' : 'later', statusText: open ? 'Open' : 'Later' }; });
    // Reading/focus order: Pal Yard, then other working destinations, then the reserved spots, left to right.
    areas.sort((a, b) => ((b.id === 'yard') - (a.id === 'yard')) || (b.open - a.open) || (a.x - b.x));
    return { art: L.art, w: L.canvas[0], h: L.canvas[1], areas };
  }

  const api = { RULES, ROUTES, scene, destinations, identity, effectText, palView, pals, quote, train };
  if (NODE) module.exports = api; else root.HU_GUILD = api;
})(typeof window !== 'undefined' ? window : globalThis);
