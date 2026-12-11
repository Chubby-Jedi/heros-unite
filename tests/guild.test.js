// Guild Hall + Pet Hub phase 1 (src/guild.js): destinations, identity, and Pal inspect/train through the existing action.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const GD = require('../src/guild.js');
const P = require('../src/progression.js');
const D = require('../src/data.js');
const { starterSave } = require('./saves.js');

const root = path.join(__dirname, '..');
const withMarks = (n, s) => Object.assign(s || P.newSave(), { marks: { hero: 0, pal: n } });

test('destinations: Pet Hub and Expedition Map are open; the rest are Planned with no route', () => {
  const ds = GD.destinations();
  assert.deepStrictEqual(ds.map(d => d.id), ['pet-hub', 'expedition-board', 'training-yard', 'rift-beacon']);
  const open = ds.filter(d => d.status === 'enabled');
  assert.deepStrictEqual(open.map(d => [d.id, d.route, d.title]), [['pet-hub', 'pethub', 'Pet Hub'], ['expedition-board', 'expeditions', 'Expedition Map']]);
  for (const d of ds.filter(d => d.status === 'planned')) { assert.strictEqual(d.route, null); assert.strictEqual(d.statusText, 'Planned'); }
});

test('destinations: an "enabled" entry without a known route stays Planned', () => {
  const R = JSON.parse(JSON.stringify(GD.RULES));
  R.destinations[2].availability = 'enabled'; // Training Yard: no screen yet
  assert.strictEqual(GD.destinations(R)[2].status, 'planned');
});

test('identity: generic title, no fake guild name, not a member', () => {
  const me = GD.identity();
  assert.strictEqual(me.title, 'Guild Hall');
  assert.strictEqual(me.member, false);
  assert.ok(!('exampleName' in GD.RULES.guild), 'the mock name is stripped from the generated rules');
  const src = ['index.html', 'src/guild.js', 'src/ui.js', 'src/guildrules.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  assert.ok(!/Skybridge/.test(src), 'the mock guild name must not reach the game');
});

test('pals: all four live Pals, typed from data.js (Henry/Sparks Team, Jakob/Sizzle Bonded)', () => {
  const v = GD.pals(P.newSave());
  assert.deepStrictEqual(v.map(p => [p.id, p.name, p.type, p.trainable]),
    D.pals.map(p => [p.id, p.name, p.bond ? 'Bonded Pal' : 'Team Pal', !!p.growth]));
  assert.deepStrictEqual(v.map(p => p.name), ['Henry', 'Sparks', 'Jakob', 'Sizzle']);
  for (const p of v.filter(p => !p.trainable)) { assert.strictEqual(p.level, null); assert.strictEqual(p.cost, null); assert.strictEqual(p.why, null); }
});

test('palView: effects come from the engine at the current and next level', () => {
  const s = withMarks(5); s.palLevels = { guard: 3 };
  const v = GD.palView(s, 'guard');
  assert.strictEqual(v.level, 3); assert.strictEqual(v.cost, D.training.pal.costs[3]);
  assert.match(v.effect, /max HP/); assert.notStrictEqual(v.effect, v.nextEffect);
  assert.strictEqual(GD.palView(s, 'nope'), null);
});

test('train: real training through P.trainPal spends exactly the quoted Marks and raises one level', () => {
  const s = withMarks(3, starterSave());
  const q = GD.quote(s, 'spark');
  assert.deepStrictEqual(q, { pal: 'spark', from: 1, to: 2, cost: D.training.pal.costs[1], marks: 3 });
  const r = GD.train(s, q);
  assert.ok(r.ok);
  assert.strictEqual(P.palLevel(r.save, 'spark'), 2);
  assert.strictEqual(P.marksOf(r.save).pal, 3 - q.cost);
  assert.strictEqual(r.pal, 'Sparks');
  assert.strictEqual(P.palLevel(s, 'spark'), 1, 'input save is not mutated');
  // matches the squad screen's action exactly
  assert.deepStrictEqual(r.save, P.trainPal(s, 'spark').save);
});

test('train: bonded Pals, wrong ids, max level and short funds are refused with nothing spent', () => {
  const s = withMarks(1);
  assert.strictEqual(GD.quote(s, 'jakob'), null);
  assert.strictEqual(GD.train(s, { pal: 'jakob', from: 1, to: 2, cost: 1 }).reason, 'nothing-to-train');
  assert.strictEqual(GD.train(s, { pal: 'sizzle', from: 1, to: 2, cost: 1 }).reason, 'nothing-to-train');
  assert.strictEqual(GD.train(s, { pal: 'ghost', from: 1, to: 2, cost: 1 }).reason, 'no-such-pal');
  assert.strictEqual(GD.train(s, null).reason, 'stale');
  const maxed = withMarks(99); maxed.palLevels = { guard: D.training.pal.max };
  assert.strictEqual(GD.palView(maxed, 'guard').why, 'max-level');
  assert.strictEqual(GD.quote(maxed, 'guard'), null);
  const poor = withMarks(0);
  assert.strictEqual(GD.palView(poor, 'guard').why, 'no-marks');
  assert.strictEqual(GD.quote(poor, 'guard'), null);
  assert.strictEqual(GD.train(poor, { pal: 'guard', from: 1, to: 2, cost: 1 }).reason, 'no-marks');
});

test('train: a quote is single-use against the save it was made for (double purchase / other tab)', () => {
  const s = withMarks(10);
  const q = GD.quote(s, 'guard');
  const r1 = GD.train(s, q); assert.ok(r1.ok);
  const r2 = GD.train(r1.save, q); // the same click again, against the updated save
  assert.strictEqual(r2.ok, false); assert.strictEqual(r2.reason, 'stale');
  assert.strictEqual(P.palLevel(r2.save, 'guard'), 2);
  assert.strictEqual(P.marksOf(r2.save).pal, 10 - q.cost);
  // a quote whose price no longer matches is refused too
  assert.strictEqual(GD.train(s, Object.assign({}, q, { cost: q.cost + 1 })).reason, 'stale');
});

test('train: never touches lastPal, lastBond, lineup or anything but marks and palLevels', () => {
  const s = withMarks(5, starterSave()); s.lastPal = 'jakob'; s.lastBond = 'jay'; s.lastLineup = ['jay'];
  const r = GD.train(s, GD.quote(s, 'guard'));
  const a = Object.assign({}, s, { marks: null, palLevels: null }), b = Object.assign({}, r.save, { marks: null, palLevels: null });
  assert.deepStrictEqual(b, a);
});

test('old, empty and odd saves read safely', () => {
  for (const s of [P.newSave(), starterSave(), Object.assign(P.newSave(), { marks: undefined, palLevels: undefined }), Object.assign(P.newSave(), { marks: { pal: -4 }, palLevels: { guard: 'x', spark: 99 } })]) {
    const v = GD.pals(s);
    assert.strictEqual(v.length, 4);
    for (const p of v.filter(p => p.trainable)) { assert.ok(p.level >= 1 && p.level <= D.training.pal.max); assert.ok(p.marks >= 0); }
  }
});

test('the browse/preview code paths never write the save; only the confirm does', () => {
  const ui = fs.readFileSync(path.join(root, 'src/ui.js'), 'utf8');
  const a = ui.indexOf('// ---------------- Guild Hall + Pet Hub'), b = ui.indexOf("$('goGuild').addEventListener");
  const block = ui.slice(a, b);
  assert.ok(a > 0 && b > a);
  const stores = block.match(/P\.store\(/g) || [];
  assert.strictEqual(stores.length, 1, 'exactly one save write, in the training confirm');
  const confirm = block.slice(block.indexOf('function phConfirmTrain'));
  assert.ok(/P\.store\(/.test(confirm));
  assert.ok(!/(lastPal|lastBond|sel\.palId|sel\.bond)\s*=(?!=)/.test(block), 'never changes the active Pal or bond');
});

test('Town: the Cliffside Guild Hall landmark is live and keeps its place in the painting', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sign = /<button[^>]*id="goGuild"[^>]*>([\s\S]*?)<\/button>/.exec(html);
  assert.ok(sign); assert.match(sign[0], /cliff-link cliff-guild/); assert.match(sign[1], /<span class="cliff-label">Guild Hall<\/span>/);
  assert.ok(!/disabled/.test(sign[0]));
  assert.match(fs.readFileSync(path.join(root, 'src/town-cliffside.css'), 'utf8'), /\.cliff-guild\{--mark-x:72%;--mark-y:23\.7%;/);
});

test('guild art: every path the layout names exists', () => {
  const R = GD.RULES, files = [R.guild.crest, R.guild.landscape, R.extras.dailyLedgerIcon].concat(...R.destinations.map(d => [d.icon, d.backdrop].filter(Boolean)));
  for (const f of files) assert.ok(fs.existsSync(path.join(root, f)), f);
});

test('Pet Hub interior scene: Pal Yard and Pal Trails open; the rest are Later with no route', () => {
  const G = require('../src/guild.js'), L = require('../src/phlayout.js');
  const sc = G.scene();
  assert.equal(sc.art, 'assets/guild/pet-hub-interior.webp');
  assert.deepEqual([sc.w, sc.h], [1536, 1024]);
  assert.deepEqual(sc.areas.map(a => [a.id, a.status, a.route]), [['yard', 'open', 'yard'], ['adventures', 'open', 'paltrails'], ['supplies', 'later', null], ['summoning', 'later', null]]);
  assert.deepEqual(sc.areas.map(a => a.label), ['Pal Yard', 'Pal Trails', 'Pal Supplies', 'Summoning Grove']);
  for (const a of sc.areas) { const src = L.areas.find(x => x.id === a.id); assert.deepEqual([a.x, a.y], src.labelAnchor); }
  // the Guild destination list is unchanged by the scene
  assert.deepEqual(G.destinations().map(d => d.title), ['Pet Hub', 'Expedition Map', 'Training Yard', 'Rift Beacon']);
});
test('Pet Hub scene: bad layout data is refused or filtered, never opens a Later area', () => {
  const G = require('../src/guild.js');
  assert.equal(G.scene({ canvas: [0, 1], areas: [] }), null);
  assert.equal(G.scene({ canvas: [1536, 1024] }), null);
  const sc = G.scene({ art: 'x.webp', canvas: [1536, 1024], areas: [
    { id: 'yard', label: 'Pal Yard', labelAnchor: [0.3, 0.8], status: 'existing', accent: 'red;x:1' },
    { id: 'summoning', label: 'Summoning Grove', labelAnchor: [0.8, 0.7], status: 'existing' },
    { id: 'bad', label: 'Off canvas', labelAnchor: [1.4, 0.2], status: 'later' },
    { id: 'nolabel', labelAnchor: [0.2, 0.2] }, null] });
  assert.deepEqual(sc.areas.map(a => [a.id, a.open]), [['yard', true], ['summoning', false]]);
  assert.equal(sc.areas[0].accent, '#c2ee92');
});
