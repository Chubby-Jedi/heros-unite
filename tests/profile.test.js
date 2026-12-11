// Player profile: cosmetic name/avatar/frame on the save, and the campaign numbers it shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/data.js');
const P = require('../src/progression.js');
const C = require('../src/campaign.js');

const mem = init => { const m = { [P.KEY]: init == null ? null : JSON.stringify(init) }; return { getItem: k => m[k] == null ? null : m[k], setItem: (k, v) => { m[k] = v; }, m }; };

test('old saves and fresh saves: Chubbyjedi, follow the squad leader, Town-Forged', () => {
  assert.deepEqual(P.profileOf(P.newSave()), { name: 'Chubbyjedi', avatar: 'leader', frame: 'town-forged' });
  const old = P.load(mem({ heroes: { taunt: { level: 4, xp: 0 } }, lastLineup: null, gearV: 2 }));
  assert.deepEqual(P.profileOf(old), { name: 'Chubbyjedi', avatar: 'leader', frame: 'town-forged' });
  assert.equal(old.profile, undefined, 'loading adds nothing: the field appears only once something is chosen');
});

test('invalid stored choices fall back one field at a time', () => {
  const s = Object.assign(P.newSave(), { profile: { v: 1, name: '  ', avatar: 'jakob', frame: 'gold-vip' } });
  assert.deepEqual(P.profileOf(s), { name: 'Chubbyjedi', avatar: 'leader', frame: 'town-forged' }, 'a Pal is not a hero avatar');
  const t = Object.assign(P.newSave(), { profile: { v: 1, name: 'Mike', avatar: 'alice', frame: 7 } });
  assert.deepEqual(P.profileOf(t), { name: 'Mike', avatar: 'alice', frame: 'town-forged' });
  assert.deepEqual(P.profileOf(Object.assign(P.newSave(), { profile: 'junk' })).name, 'Chubbyjedi');
});

test('names: trimmed, 1 to 24 characters (counted as characters, not bytes), Unicode yes, control characters no', () => {
  assert.deepEqual(P.checkName('  Unsupervised Chubby  '), { ok: true, name: 'Unsupervised Chubby' });
  assert.equal(P.checkName('').reason, 'empty'); assert.equal(P.checkName('   ').reason, 'empty');
  assert.ok(P.checkName('x'.repeat(24)).ok); assert.equal(P.checkName('x'.repeat(25)).reason, 'too-long');
  assert.ok(P.checkName('🦀'.repeat(24)).ok, '24 emoji are 24 characters'); assert.ok(P.checkName('Zoë Ångström 魔法').ok);
  assert.ok(P.checkName('<b>GnomeRhea</b>').ok, 'markup is just text (the UI sets textContent / escapes)');
  for (const bad of ['a\u0000b', 'tab\there', 'new\nline', 'a\u007fb', 'a b']) assert.equal(P.checkName(bad).reason, 'bad-chars', JSON.stringify(bad));
  assert.equal(P.checkName(42).reason, 'not-text');
});

test('setProfile changes only save.profile, keeps stable ids, refuses unknown ones, and survives store/load', () => {
  const base = Object.assign(P.newSave(), { lastLineup: [{ id: 'taunt', row: 'front' }], gold: 77, sp: 3 });
  let r = P.setProfile(base, { name: ' Chubby BeefTax ', avatar: 'dockjaw', frame: 'riftglass' });
  assert.ok(r.ok); assert.deepEqual(r.save.profile, { v: 1, name: 'Chubby BeefTax', avatar: 'dockjaw', frame: 'riftglass' });
  const { profile, ...rest } = r.save; assert.deepEqual(rest, base, 'nothing else moved');
  assert.equal(base.profile, undefined, 'input not mutated');
  assert.equal(P.setProfile(r.save, { avatar: 'jakob' }).reason, 'no-such-avatar');
  assert.equal(P.setProfile(r.save, { frame: 'vip-gold' }).reason, 'no-such-frame');
  assert.equal(P.setProfile(r.save, { name: '' }).reason, 'empty');
  r = P.setProfile(r.save, { avatar: 'leader' }); assert.equal(r.save.profile.name, 'Chubby BeefTax', 'other fields kept');
  const st = mem(null); P.store(st, r.save);
  assert.deepEqual(P.profileOf(P.load(st)), { name: 'Chubby BeefTax', avatar: 'leader', frame: 'riftglass' });
  // a pre-class-gear save still migrates and keeps its profile
  const mig = P.load(mem({ heroes: {}, profile: { v: 1, name: 'GnomeRhea', avatar: 'taunt', frame: 'trail-laurels' } }));
  assert.deepEqual(P.profileOf(mig), { name: 'GnomeRhea', avatar: 'taunt', frame: 'trail-laurels' });
});

test('campaign numbers: missions with 1+ stars, best stars once per mission, chapter of the next playable mission', () => {
  const g = best => C.profileProgress(Object.assign(P.newSave(), best === undefined ? {} : { story: { v: 1, best } }), D, 1000);
  assert.deepEqual(g(undefined), { cleared: 0, stars: 0, chapter: 1 }, 'no story yet');
  assert.deepEqual(g({ 'ch01-m01': 3, 'ch01-m02': 1, 'ch01-m03': 0, 'bogus': 3, 'ch99-m01': 3, 'ch01-m04': 'x' }), { cleared: 2, stars: 4, chapter: 1 });
  const ch1 = {}; for (let m = 1; m <= 45; m++) ch1[C.id(1, m)] = 2;
  assert.deepEqual(g(ch1), { cleared: 45, stars: 90, chapter: 2 }, 'chapter 1 done: chapter 2 is next');
  const all = {}; for (const id of C.allIds(D)) all[id] = 3;
  assert.deepEqual(g(all), { cleared: 900, stars: 2700, chapter: 20 }, 'everything done: the final chapter');
  const gap = { 'ch03-m10': 3 }; assert.equal(g(gap).chapter, 1, 'a stray later clear does not skip the unlock rule');
});
