// Heros Unite Pal Trails: LOCAL PROTOTYPE of the co-op trail board (Guild -> Pet Hub -> Pal Trails). Pure functions.
//
// This is a reviewable preview, not the production mode. There is no guild backend, so guildmates are DEMO players
// the person at this browser controls, labelled as demo everywhere; no real invite is sent or claimed. Production
// needs server-side guild membership, shared run state and server-decided rewards (see the handoff); nothing here is
// meant to be trusted by a server.
//
// The preview keeps its own state under its own storage key (ui.js), never inside the game save: Pal upgrade stones
// and summon charges are not game currencies yet, so a claim is RECORDED on the run and credits nothing.
//
// Rules (assets/paltrails/*.json, prototype tuning):
// - 1 to 3 players, roster fixed at start. Each player has their own moves (movesPerPlayer); no pool, no refill.
// - Attempting an uncleared node (fight, shrine or boss) costs the acting player 1 move. A win clears it, credits the
//   player and moves them there; a defeat spends the move and changes nothing else. Walking through cleared nodes is
//   free. Only uncleared nodes next to the player's cleared area can be attempted (no teleporting).
// - Fights compare Trail Power with the node's Power (prototype stand-in for real Trail battles). Trail Power is the
//   player's squad Power + shrine bonuses (each activated shrine: +shrinePowerPct for everyone this run) + the daily
//   buff on its lane. The daily buff is locked when the run starts.
// - Stars: 1 = boss beaten; 2 = also twoStarObjectiveCount objectives; 3 = boss + every required objective and, from
//   level threeContributorsFromLevel, that many distinct objective contributors (boss credit alone doesn't count).
// - The run stays open after the boss so objectives can be finished; Close locks the stars. Closing without the boss
//   pays nothing. Each eligible player (cleared an objective or the boss) claims their own chest once.
// - Every action names the state revision it was decided on; a different revision is refused (another tab acted),
//   so a node is resolved and a chest claimed at most once.
(function (root) {
  'use strict';
  const NODE = typeof module !== 'undefined' && module.exports;
  const RULES = NODE ? require('./ptrules.js') : root.HU_PALTRAIL_RULES;
  const V = 1, KEEP_LOG = 10;

  const dayKey = now => new Date(now).toISOString().slice(0, 10);
  const dayIndex = now => Math.floor(now / 86400000);
  const isInt = n => Number.isSafeInteger(n);

  // ---- Boards -----------------------------------------------------------------------------------------------------
  function board(id, R) {
    R = R || RULES;
    const b = R.boards[id]; if (!b || !b.tuning) return null;
    const nodes = {}; for (const n of b.nodes) nodes[n.id] = n;
    const adj = {}; for (const n of b.nodes) adj[n.id] = [];
    for (const [a, c] of b.edges) if (adj[a] && adj[c]) { adj[a].push(c); adj[c].push(a); }
    const objectives = b.nodes.filter(n => n.type === 'fight' || n.type === 'buff').map(n => n.id);
    const required = b.nodes.filter(n => n.requiredForThreeStars).map(n => n.id);
    return { id: b.id, level: b.level, name: b.name, art: b.art, canvas: b.canvas, lanes: b.lanes, nodes, list: b.nodes, adj,
      objectives, required, moves: b.movesPerPlayer, minParty: b.minParty, maxParty: b.maxParty, twoStar: b.twoStarObjectiveCount,
      contributors: b.level >= R.threeContributorsFromLevel ? b.threeStarMinimumObjectiveContributors : 1,
      power: b.tuning.nodePower, shrinePct: b.tuning.shrinePowerPct, buffs: b.tuning.dailyBuffs, demo: b.tuning.demoGuildmates,
      chest: b.starRewardExample };
  }
  // The buff a run started today would lock in.
  const buffFor = (B, now) => B.buffs.length ? B.buffs[((dayIndex(now) % B.buffs.length) + B.buffs.length) % B.buffs.length] : null;
  // Rewards for a star tier: starPercent of the 3-star chest, each rounded down on its own.
  function chest(B, stars, R) {
    R = R || RULES;
    if (!stars) return { stones: 0, charges: 0 };
    const full = B.chest['3'], pct = R.starPercent[String(stars)];
    return { stones: Math.floor(full.stones * pct / 100), charges: Math.floor(full.charges * pct / 100) };
  }
  // Best stars a roster of n can reach on paper (enough moves for objectives + boss; contributors from level 6).
  function maxStars(B, n) {
    const total = n * B.moves;
    if (total < 4) return 0;
    const obj = Math.min(B.objectives.length, total - 1);
    if (obj >= B.required.length && n >= B.contributors) return 3;
    if (obj >= B.twoStar) return 2;
    return 1;
  }
  // The 15-level picker: only levels with a board are playable in this preview.
  function catalog(state, R) {
    R = R || RULES;
    return R.catalog.map(c => {
      const B = c.board ? board(c.board, R) : null;
      return { level: c.level, name: c.name, idea: c.idea, board: B ? B.id : null, built: !!B,
        best: (state && state.best && state.best[c.board]) | 0,
        soloThree: c.level < R.threeContributorsFromLevel };
    });
  }

  // ---- State ------------------------------------------------------------------------------------------------------
  const fresh = () => ({ v: V, rev: 0, seq: 0, best: {}, run: null, log: [] });
  // Any stored value -> a usable state. Anything unreadable starts over (this is preview state, not the game save).
  function load(raw, R) {
    let s; try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return fresh(); }
    if (!s || s.v !== V || !isInt(s.rev) || s.rev < 0) return fresh();
    const out = { v: V, rev: s.rev, seq: isInt(s.seq) && s.seq >= 0 ? s.seq : 0, best: {}, run: null, log: Array.isArray(s.log) ? s.log.slice(-KEEP_LOG) : [] };
    if (s.best && typeof s.best === 'object') for (const [k, v] of Object.entries(s.best)) if ((R || RULES).boards[k] && isInt(v) && v >= 0 && v <= 3) out.best[k] = v;
    out.run = s.run && validRun(s.run, R) ? s.run : null;
    return out;
  }
  function validRun(r, R) {
    const B = board(r.board, R); if (!B) return false;
    if (!['lobby', 'active', 'locked'].includes(r.status) || !Array.isArray(r.members) || !r.members.length || r.members[0].id !== 'you') return false;
    if (r.status === 'lobby') return true;
    if (!Array.isArray(r.roster) || !r.roster.length || r.roster[0] !== 'you') return false;
    for (const id of r.roster) {
      if (!r.members.some(m => m.id === id) || !isInt(r.moves[id]) || r.moves[id] < 0 || r.moves[id] > B.moves || !B.nodes[r.at[id]]) return false;
      if (!isInt(r.power[id]) || r.power[id] < 0) return false;
    }
    for (const [n, c] of Object.entries(r.cleared || {})) if (!B.nodes[n] || n === 'start' || !r.roster.includes(c.by)) return false;
    return true;
  }
  const clone = s => JSON.parse(JSON.stringify(s));
  const refuse = reason => ({ ok: false, reason });
  // Every action: decided on revision `rev` of state `s`; returns a NEW state (rev + 1) or a refusal. Never mutates s.
  function begin(s, rev) {
    if (!s || s.rev !== rev) return { err: refuse('stale') };
    const n = clone(s); n.rev += 1; return { n };
  }
  const member = (r, id) => r.members.find(m => m.id === id);

  // ---- Lobby ------------------------------------------------------------------------------------------------------
  // you: { power, squad: [names] } for the player at this browser.
  function create(s, rev, boardId, you, now, R) {
    const B = board(boardId, R); if (!B) return refuse('no-board');
    if (s && s.run && s.run.status !== 'locked') return refuse('run-open');
    if (s && s.run && s.run.status === 'locked' && unclaimed(s.run, 'you', R)) return refuse('claim-first');
    if (!you || !isInt(you.power) || you.power <= 0) return refuse('no-squad');
    const { n, err } = begin(s, rev); if (err) return err;
    if (n.run) archive(n);
    n.seq += 1;
    n.run = { id: `pt${n.seq}`, board: B.id, level: B.level, status: 'lobby', day: dayKey(now),
      members: [{ id: 'you', name: 'You', demo: false, invite: 'host', power: you.power, squad: (you.squad || []).slice(0, 5) }]
        .concat(B.demo.slice(0, B.maxParty - 1).map(d => ({ id: d.id, name: d.name, demo: true, invite: 'open', power: d.power, squad: [] }))) };
    return { ok: true, state: n };
  }
  // Demo invite slots: open -> pending (invite) -> accepted (demo accept); cancel returns to open.
  function setInvite(s, rev, id, to) {
    const r = s && s.run; if (!r || r.status !== 'lobby') return refuse('not-lobby');
    const m = member(r, id); if (!m || !m.demo) return refuse('no-slot');
    const from = { pending: ['open'], accepted: ['pending'], open: ['pending', 'accepted'] }[to];
    if (!from || !from.includes(m.invite)) return refuse('bad-invite');
    const { n, err } = begin(s, rev); if (err) return err;
    member(n.run, id).invite = to; return { ok: true, state: n };
  }
  function start(s, rev, now, R) {
    const r = s && s.run; if (!r || r.status !== 'lobby') return refuse('not-lobby');
    const B = board(r.board, R);
    const roster = r.members.filter(m => m.invite === 'host' || m.invite === 'accepted').map(m => m.id);
    if (roster.length < B.minParty || roster.length > B.maxParty) return refuse('party-size');
    const { n, err } = begin(s, rev); if (err) return err;
    const x = n.run, buff = buffFor(B, now);
    x.status = 'active'; x.roster = roster; x.members = x.members.filter(m => roster.includes(m.id)); // pending invites lapse
    x.moves = {}; x.at = {}; x.power = {};
    for (const id of roster) { x.moves[id] = B.moves; x.at[id] = 'start'; x.power[id] = member(x, id).power; }
    x.buff = buff ? { id: buff.id, name: buff.name, lane: buff.lane, powerPct: buff.powerPct } : null; // locked for the run
    x.startedDay = dayKey(now); x.cleared = {}; x.log = []; x.maxStars = maxStars(B, roster.length); x.claims = {};
    return { ok: true, state: n };
  }

  // ---- Board ------------------------------------------------------------------------------------------------------
  const isCleared = (r, id) => id === 'start' || !!(r.cleared && r.cleared[id]);
  // Nodes a player can walk to for free: the cleared area connected to where they stand.
  function area(B, r, who) {
    const seen = new Set([r.at[who]]), q = [r.at[who]];
    while (q.length) { const c = q.shift(); for (const x of B.adj[c]) if (!seen.has(x) && isCleared(r, x)) { seen.add(x); q.push(x); } }
    return seen;
  }
  function shrines(B, r) { return Object.keys(r.cleared || {}).filter(id => B.nodes[id].type === 'buff').length; }
  // Trail Power of a player against a node, in whole points.
  function trailPower(B, r, who, nodeId) {
    const node = B.nodes[nodeId];
    const pct = 100 + shrines(B, r) * B.shrinePct + (r.buff && node && r.buff.lane === node.lane ? r.buff.powerPct : 0);
    return Math.floor(r.power[who] * pct / 100);
  }
  // What a player can do at a node right now, and why not.
  function check(B, r, who, nodeId) {
    const node = B.nodes[nodeId];
    if (!node) return { can: false, why: 'no-node' };
    if (!r || r.status !== 'active') return { can: false, why: r && r.status === 'locked' ? 'locked' : 'not-active' };
    if (!r.roster.includes(who)) return { can: false, why: 'not-member' };
    const here = area(B, r, who);
    if (isCleared(r, nodeId)) return here.has(nodeId) ? { can: r.at[who] !== nodeId, kind: 'travel', cost: 0, why: r.at[who] === nodeId ? 'here' : null } : { can: false, why: 'cut-off', cost: 0 };
    const next = B.adj[nodeId].some(x => here.has(x));
    const base = { kind: node.type === 'buff' ? 'shrine' : node.type === 'boss' ? 'boss' : 'fight', cost: 1 };
    if (!next) return Object.assign(base, { can: false, why: 'not-adjacent' });
    if (r.moves[who] < 1) return Object.assign(base, { can: false, why: 'no-moves' });
    if (base.kind === 'shrine') return Object.assign(base, { can: true, why: null, win: true });
    const mine = trailPower(B, r, who, nodeId), need = B.power[nodeId];
    return Object.assign(base, { can: true, why: null, mine, need, win: mine >= need });
  }
  // A player acts on a node: walk there (cleared) or attempt it (uncleared, 1 move).
  function act(s, rev, who, nodeId, R) {
    const r = s && s.run; if (!r) return refuse('no-run');
    const B = board(r.board, R), c = check(B, r, who, nodeId);
    if (!c.can) return refuse(c.why || 'blocked');
    const { n, err } = begin(s, rev); if (err) return err;
    const x = n.run; n.seq += 1;
    if (c.kind === 'travel') { x.at[who] = nodeId; return { ok: true, state: n, result: 'moved' }; }
    x.moves[who] -= 1;
    const result = c.win ? 'win' : 'defeat';
    if (c.win) { x.cleared[nodeId] = { by: who, seq: n.seq }; x.at[who] = nodeId; }
    x.log.push({ seq: n.seq, who, node: nodeId, result, mine: c.mine || null, need: c.need || null });
    return { ok: true, state: n, result };
  }

  // ---- Score, close, claim ----------------------------------------------------------------------------------------
  function score(r, R) {
    const B = board(r.board, R), cl = r.cleared || {};
    const done = B.objectives.filter(id => cl[id]);
    const boss = cl.boss ? cl.boss.by : null;
    const credit = {}; for (const id of done) credit[cl[id].by] = (credit[cl[id].by] || 0) + 1;
    const contributors = Object.keys(credit);
    const allReq = B.required.every(id => cl[id]);
    let stars = 0;
    if (boss) { stars = 1; if (done.length >= B.twoStar) stars = 2; if (allReq && contributors.length >= B.contributors) stars = 3; }
    return { stars, boss, objectives: done.length, total: B.objectives.length, need2: B.twoStar, credit, contributors, needContributors: B.contributors, allRequired: allReq };
  }
  // A player with no move left and nothing free to do, or the whole party out of moves: the run should be closed.
  function exhausted(r, R) {
    if (!r || r.status !== 'active') return false;
    return r.roster.every(id => r.moves[id] === 0);
  }
  function close(s, rev, who, R) {
    const r = s && s.run; if (!r || r.status !== 'active') return refuse(r && r.status === 'locked' ? 'locked' : 'not-active');
    if (!r.roster.includes(who)) return refuse('not-member');
    const { n, err } = begin(s, rev); if (err) return err;
    const sc = score(n.run, R);
    n.run.status = 'locked'; n.run.lockedStars = sc.stars; n.run.lockedScore = sc; n.run.closedBy = who;
    if (sc.stars > (n.best[n.run.board] | 0)) n.best[n.run.board] = sc.stars;
    return { ok: true, state: n, stars: sc.stars };
  }
  function eligible(r, who) {
    const sc = r.lockedScore; if (!sc || !r.lockedStars) return false;
    return (sc.credit[who] | 0) > 0 || sc.boss === who;
  }
  function unclaimed(r, who) { return r.status === 'locked' && eligible(r, who) && !r.claims[who]; }
  // One personal claim per eligible player. Recorded on the run only (preview: credits no game currency).
  function claim(s, rev, who, R) {
    const r = s && s.run; if (!r || r.status !== 'locked') return refuse('not-locked');
    if (!r.roster.includes(who)) return refuse('not-member');
    if (!r.lockedStars) return refuse('no-boss');
    if (!eligible(r, who)) return refuse('not-eligible');
    if (r.claims[who]) return refuse('claimed');
    const { n, err } = begin(s, rev); if (err) return err;
    const B = board(r.board, R), got = chest(B, n.run.lockedStars, R);
    n.run.claims[who] = got;
    return { ok: true, state: n, got };
  }
  // Leave a locked run (after claiming, or with nothing to claim): it goes to the short log.
  function finish(s, rev, R) {
    const r = s && s.run; if (!r) return refuse('no-run');
    if (r.status === 'active') return refuse('still-active');
    if (r.status === 'locked' && unclaimed(r, 'you')) return refuse('claim-first');
    const { n, err } = begin(s, rev); if (err) return err;
    archive(n); return { ok: true, state: n };
  }
  // Leave a lobby that never started (nothing was spent).
  function disband(s, rev) {
    const r = s && s.run; if (!r || r.status !== 'lobby') return refuse('not-lobby');
    const { n, err } = begin(s, rev); if (err) return err;
    n.run = null; return { ok: true, state: n };
  }
  function archive(n) {
    const r = n.run; if (!r) return;
    if (r.status === 'locked') n.log.push({ id: r.id, board: r.board, stars: r.lockedStars | 0, objectives: r.lockedScore ? r.lockedScore.objectives : 0, players: r.roster.length, claimed: Object.keys(r.claims) });
    n.log = n.log.slice(-KEEP_LOG); n.run = null;
  }

  const api = { V, RULES, KEEP_LOG, dayKey, board, buffFor, chest, maxStars, catalog, fresh, load, create, setInvite, start, area, isCleared,
    trailPower, shrines, check, act, score, exhausted, close, eligible, unclaimed, claim, finish, disband };
  if (NODE) module.exports = api; else root.HU_PALTRAILS = api;
})(typeof window !== 'undefined' ? window : globalThis);
