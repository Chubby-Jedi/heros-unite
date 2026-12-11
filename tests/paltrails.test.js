// Pal Trails prototype (src/paltrails.js): the handoff's acceptance cases on the Level 6 board, plus the guards.
const test = require('node:test');
const a = require('node:assert/strict');
const PT = require('../src/paltrails.js');
const R = PT.RULES;
const NOW = Date.UTC(2026, 11, 11, 12);
const YOU = { power: 40000, squad: ['A', 'B', 'C', 'D', 'E'] };

// Build a started run. invites: ids to accept. power overrides per member.
function run(invites = [], you = YOU, rules = R, boardId = 'pal-trails-06') {
  let s = PT.fresh(), r = PT.create(s, s.rev, boardId, you, NOW, rules); a.ok(r.ok, r.reason); s = r.state;
  for (const id of invites) { s = PT.setInvite(s, s.rev, id, 'pending').state; s = PT.setInvite(s, s.rev, id, 'accepted').state; }
  r = PT.start(s, s.rev, NOW, rules); a.ok(r.ok, r.reason); return r.state;
}
// Do actions in order: [who, node]. Every one must succeed with the expected result (default 'win').
function play(s, steps, rules = R) {
  for (const [who, node, want = 'win'] of steps) { const r = PT.act(s, s.rev, who, node, rules); a.ok(r.ok, `${who}@${node}: ${r.reason}`); a.equal(r.result, want, `${who}@${node}`); s = r.state; }
  return s;
}
const lane = (who, l) => [[who, `${l}-1`], [who, `${l}-2`], [who, `${l}-3`]];
const closeIt = (s, who = 'you') => { const r = PT.close(s, s.rev, who); a.ok(r.ok, r.reason); return r.state; };

test('board loads from the art pack JSON: 9 objectives in 3 lanes, a boss, 5 moves, coordinates inside the art', () => {
  const B = PT.board('pal-trails-06');
  a.equal(B.level, 6); a.equal(B.moves, 5); a.equal(B.objectives.length, 9); a.equal(B.required.length, 9); a.equal(B.twoStar, 6); a.equal(B.contributors, 3);
  a.deepEqual(B.lanes.map(l => l.id), ['ridge', 'aqueduct', 'terraces']);
  for (const n of B.list) a.ok(n.anchor.every(v => v > 0 && v < 1), n.id);
  a.deepEqual(B.adj.boss.sort(), ['aqueduct-3', 'ridge-3', 'terraces-3']);
  a.deepEqual(PT.catalog(PT.fresh()).map(c => c.built), R.catalog.map(c => c.level === 6));
  a.equal(PT.catalog(PT.fresh()).length, 15);
});

test('chest: 50/75/100% of the 3-star chest, each rounded down; matches the pack example', () => {
  const B = PT.board('pal-trails-06');
  for (const st of [1, 2, 3]) a.deepEqual(PT.chest(B, st), B.chest[String(st)]);
  a.deepEqual(PT.chest(B, 0), { stones: 0, charges: 0 });
});

test('max stars shown before start: solo 1, duo 2, trio 3 at level 6', () => {
  const B = PT.board('pal-trails-06');
  a.deepEqual([1, 2, 3].map(n => PT.maxStars(B, n)), [1, 2, 3]);
});

test('Level 6: a solo boss clear awards 1 star', () => {
  let s = run();
  s = play(s, [...lane('you', 'ridge'), ['you', 'boss']]);
  a.equal(s.run.moves.you, 1);
  s = closeIt(s); a.equal(s.run.lockedStars, 1);
  const r = PT.claim(s, s.rev, 'you'); a.ok(r.ok); a.deepEqual(r.got, { stones: 9, charges: 2 });
});

test('Level 6: two players can earn 2 stars (boss + 6 of 9)', () => {
  let s = run(['g2'], YOU);
  s = play(s, [...lane('you', 'ridge'), ['you', 'boss'], ...lane('g2', 'aqueduct')]);
  s = closeIt(s); a.equal(s.run.lockedStars, 2);
  a.deepEqual(PT.claim(s, s.rev, 'g2').got, { stones: 13, charges: 3 });
});

test('Level 6: nine objectives + boss but only two credited players is NOT 3 stars; all three credited is', () => {
  // Make g3 strong enough for this case (the demo default is weaker on purpose).
  const R2 = JSON.parse(JSON.stringify(R)); R2.boards['pal-trails-06'].tuning.demoGuildmates[1].power = 40000;
  let s = run(['g2', 'g3'], YOU, R2);
  // you: ridge (3) + aqueduct-1, aqueduct-2 (2) = 5 moves; g2: aqueduct-3, terraces x3, boss = 5. g3 does nothing but the run has 3 players.
  s = play(s, [...lane('you', 'ridge'), ['you', 'aqueduct-1'], ['you', 'aqueduct-2'], ['g2', 'aqueduct-3'], ...lane('g2', 'terraces'), ['g2', 'boss']], R2);
  let sc = PT.score(s.run, R2);
  a.equal(sc.objectives, 9); a.equal(sc.contributors.length, 2); a.equal(sc.stars, 2);
  // g3 beating the boss would not help: boss credit doesn't count as an objective contributor (boss is already down here).
  s = closeIt(s); a.equal(s.run.lockedStars, 2);
  a.equal(PT.eligible(s.run, 'g3'), false, 'g3 did nothing: no claim');
  a.equal(PT.claim(s, s.rev, 'g3').reason, 'not-eligible');

  // Same party, all three credited -> 3 stars.
  s = run(['g2', 'g3'], YOU, R2);
  s = play(s, [...lane('you', 'ridge'), ...lane('g2', 'aqueduct'), ...lane('g3', 'terraces'), ['g3', 'boss']], R2);
  sc = PT.score(s.run, R2); a.deepEqual([sc.objectives, sc.contributors.length, sc.stars], [9, 3, 3]);
  s = closeIt(s, 'g2'); a.equal(s.run.lockedStars, 3);
  a.deepEqual(PT.claim(s, s.rev, 'you').got, { stones: 18, charges: 4 });
});

test('same player clearing many nodes counts once; boss-only credit is not an objective contributor', () => {
  const R2 = JSON.parse(JSON.stringify(R)); R2.boards['pal-trails-06'].tuning.demoGuildmates[1].power = 40000;
  let s = run(['g2', 'g3'], YOU, R2);
  s = play(s, [...lane('you', 'ridge'), ['you', 'aqueduct-1'], ['you', 'aqueduct-2'], ['g2', 'aqueduct-3'], ...lane('g2', 'terraces'), ['g3', 'boss']], R2);
  const sc = PT.score(s.run, R2);
  a.deepEqual(sc.contributors.sort(), ['g2', 'you']); a.equal(sc.boss, 'g3'); a.equal(sc.stars, 2);
  s = closeIt(s); a.equal(PT.eligible(s.run, 'g3'), true, 'boss credit makes g3 eligible to claim');
});

test('levels below 6 can earn 3 stars solo (contributor rule off) on a full route', () => {
  const R5 = JSON.parse(JSON.stringify(R)); const b = R5.boards['pal-trails-06']; b.level = 5; b.movesPerPlayer = 10;
  const B = PT.board('pal-trails-06', R5); a.equal(B.contributors, 1); a.equal(PT.maxStars(B, 1), 3);
  let s = run([], { power: 40000 }, R5);
  s = play(s, [...lane('you', 'ridge'), ...lane('you', 'aqueduct'), ...lane('you', 'terraces'), ['you', 'boss']], R5);
  s = PT.close(s, s.rev, 'you', R5).state; a.equal(s.run.lockedStars, 3);
});

test('moves: 1 per attempt, travel through cleared nodes free, no teleporting to isolated nodes', () => {
  let s = run(['g2']);
  const B = PT.board('pal-trails-06');
  a.equal(PT.check(B, s.run, 'you', 'ridge-2').why, 'not-adjacent');
  a.equal(PT.check(B, s.run, 'you', 'boss').why, 'not-adjacent');
  s = play(s, [['you', 'ridge-1']]); a.equal(s.run.moves.you, 4);
  // walk back to start and over to ridge-1 again: free
  s = play(s, [['you', 'start', 'moved'], ['you', 'ridge-1', 'moved']]); a.equal(s.run.moves.you, 4);
  // g2 can walk to ridge-1 (cleared, connected through start) for free
  s = play(s, [['g2', 'ridge-1', 'moved']]); a.equal(s.run.moves.g2, 5);
  a.equal(PT.check(B, s.run, 'g2', 'terraces-2').why, 'not-adjacent');
});

test('a defeat spends the move but leaves the objective and the player where they were', () => {
  let s = run(['g3']); // demo g3: 10,500 Power vs 12,000 lane-3 fights
  const B = PT.board('pal-trails-06'), [l, o1, o2] = [...B.lanes.map(x => x.id).filter(x => x !== s.run.buff.lane), s.run.buff.lane];
  s = play(s, [['g3', `${l}-1`], ['g3', `${l}-2`]]);
  const before = JSON.stringify(s.run.cleared);
  s = play(s, [['g3', `${l}-3`, 'defeat']]);
  a.equal(s.run.moves.g3, 2); a.equal(s.run.at.g3, `${l}-2`); a.equal(JSON.stringify(s.run.cleared), before);
  // two more shrines (+5% each) get g3 to 10,500 x 1.15 = 12,075: the shrine buff is real
  s = play(s, [['you', `${o1}-1`], ['you', `${o1}-2`], ['you', `${o2}-1`], ['you', `${o2}-2`]]);
  a.equal(PT.trailPower(B, s.run, 'g3', `${l}-3`), 12075);
  s = play(s, [['g3', `${l}-3`, 'win']]);
});

test('daily buff is locked at start and only helps its lane', () => {
  let s = run(['g3']);
  const B = PT.board('pal-trails-06'), buff = s.run.buff;
  a.ok(buff && buff.powerPct === 10);
  const other = B.lanes.find(l => l.id !== buff.lane).id;
  a.equal(PT.trailPower(B, s.run, 'g3', `${buff.lane}-1`), 11550);
  a.equal(PT.trailPower(B, s.run, 'g3', `${other}-1`), 10500);
  // the next day's buff differs, but the run keeps its own
  a.notEqual(PT.buffFor(B, NOW + 86400000).id, buff.id);
  a.equal(s.run.buff.id, buff.id);
});

test('a player at zero cannot act, and cannot use someone else\'s moves', () => {
  let s = run(['g2']);
  s = play(s, [...lane('you', 'ridge'), ['you', 'boss'], ['you', 'aqueduct-1']]);
  a.equal(s.run.moves.you, 0);
  const r = PT.act(s, s.rev, 'you', 'aqueduct-2'); a.equal(r.reason, 'no-moves');
  a.equal(s.run.moves.g2, 5, 'g2 untouched');
  a.equal(PT.act(s, s.rev, 'g3', 'aqueduct-2').reason, 'not-member', 'a member not in the roster can\'t act');
  // travel is still free at zero
  s = play(s, [['you', 'start', 'moved']]);
});

test('stale revision: two tabs resolving the same node, or claiming twice, apply once', () => {
  let s = run(['g2']);
  const rev = s.rev, t1 = PT.act(s, rev, 'you', 'ridge-1'), t2 = PT.act(t1.state, rev, 'g2', 'ridge-1');
  a.ok(t1.ok); a.equal(t2.reason, 'stale');
  s = t1.state;
  a.equal(PT.act(s, s.rev, 'g2', 'ridge-1').result, 'moved', 'after refreshing, the node is already cleared: g2 just walks');
  s = play(s, [['you', 'ridge-2'], ['you', 'ridge-3'], ['you', 'boss']]);
  s = closeIt(s);
  const c1 = PT.claim(s, s.rev, 'you'), c2 = PT.claim(s, s.rev, 'you'), c3 = PT.claim(c1.state, s.rev, 'you'), c4 = PT.claim(c1.state, c1.state.rev, 'you');
  a.ok(c1.ok); a.ok(c2.ok, 'same old state twice: only one of them can be stored (the UI writes on the latest)');
  a.ok(!c3.ok && ['stale', 'claimed'].includes(c3.reason)); a.equal(c4.reason, 'claimed');
});

test('reload restores the same run; moves never refill; bad stored data starts fresh', () => {
  let s = run(['g2']); s = play(s, [['you', 'ridge-1'], ['g2', 'aqueduct-1']]);
  const back = PT.load(JSON.stringify(s));
  a.deepEqual(back, s);
  for (const bad of ['{', 'null', '{"v":2}', JSON.stringify({ v: 1, rev: -1 })]) a.deepEqual(PT.load(bad), PT.fresh());
  const t = JSON.parse(JSON.stringify(s)); t.run.moves.you = 99; a.equal(PT.load(t).run, null, 'moves above the board budget: run rejected');
  const u = JSON.parse(JSON.stringify(s)); u.run.cleared['nowhere'] = { by: 'you' }; a.equal(PT.load(u).run, null);
});

test('boss win does not lock the run; closing locks stars; closing without the boss pays nothing; exhaustion', () => {
  let s = run();
  s = play(s, [...lane('you', 'ridge'), ['you', 'boss']]);
  a.equal(s.run.status, 'active');
  s = play(s, [['you', 'aqueduct-1']]); // finishing objectives after the boss is allowed
  a.ok(PT.exhausted(s.run));
  s = closeIt(s); a.equal(s.run.status, 'locked');
  a.equal(PT.act(s, s.rev, 'you', 'aqueduct-2').reason, 'locked');
  a.equal(PT.close(s, s.rev, 'you').reason, 'locked');

  let t = run(); t = play(t, [['you', 'ridge-1']]); t = closeIt(t);
  a.equal(t.run.lockedStars, 0); a.equal(PT.claim(t, t.rev, 'you').reason, 'no-boss');
  const f = PT.finish(t, t.rev); a.ok(f.ok, 'abandoning with no boss: nothing to claim, can leave');
  a.equal(f.state.run, null); a.equal(f.state.log.at(-1).stars, 0);
});

test('lobby: pending invites lapse at start; 1-3 players; claim before leaving; best result kept', () => {
  let s = PT.fresh(); s = PT.create(s, s.rev, 'pal-trails-06', YOU, NOW).state;
  a.deepEqual(s.run.members.map(m => [m.id, m.demo, m.invite]), [['you', false, 'host'], ['g2', true, 'open'], ['g3', true, 'open']]);
  s = PT.setInvite(s, s.rev, 'g2', 'pending').state;
  a.equal(PT.setInvite(s, s.rev, 'g3', 'accepted').reason, 'bad-invite', 'can\'t accept an invite that was never sent');
  a.equal(PT.setInvite(s, s.rev, 'you', 'pending').reason, 'no-slot');
  s = PT.start(s, s.rev, NOW).state;
  a.deepEqual(s.run.roster, ['you']); a.equal(s.run.maxStars, 1);
  a.equal(PT.create(s, s.rev, 'pal-trails-06', YOU, NOW).reason, 'run-open');
  s = play(s, [...lane('you', 'ridge'), ['you', 'boss']]); s = closeIt(s);
  a.equal(PT.finish(s, s.rev).reason, 'claim-first');
  a.equal(PT.create(s, s.rev, 'pal-trails-06', YOU, NOW).reason, 'claim-first');
  s = PT.claim(s, s.rev, 'you').state; s = PT.finish(s, s.rev).state;
  a.equal(s.best['pal-trails-06'], 1); a.equal(s.run, null);
  a.equal(PT.create(s, s.rev, 'pal-trails-06', { power: 0 }, NOW).reason, 'no-squad');
  a.equal(PT.create(s, s.rev, 'nope', YOU, NOW).reason, 'no-board');
});

test('module never touches the clock, storage, or the game save', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/paltrails.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  a.doesNotMatch(src, /Date\.now|localStorage|new Date\(\)|HU_PROGRESS|grantMarks|\.gold\b/);
});
