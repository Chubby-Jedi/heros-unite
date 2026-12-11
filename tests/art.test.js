// Art bindings: every hero's battle animation pack is the one Mike assigned by name, and matches frames.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../src/sprites.js');
const D = require('../src/data.js');
const FR = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'art', 'frames.json'), 'utf8'));

const MAPPING = { 'Knight Reaver': 'stonekin-tank', 'Paladin Jay': 'alien-tank', Andy: 'bruiser', Zora: 'riftkin-mage',
  Bowflex: 'wild-elf-sharpshooter', Guston: 'undead-disruptor', Kissamee: 'plantfolk-healer', Goober: 'goblin-drummer', Mishi: 'mishi',
  // roster expansion: bound by id, each to its own pack (Heros-Unite-Roster-Expansion/frames.json)
  Wickett: 'wickett', Dockjaw: 'dockjaw', Alice: 'alice' };
const PAL_PACKS = { Jakob: 'jakob', Sizzle: 'sizzle' }; // bonded Pals with battle reaction art

test('each hero, found by name, is bound to the assigned pack', () => {
  for (const [name, pack] of Object.entries(MAPPING)) {
    const recs = D.heroes.filter(h => h.name === name);
    assert.equal(recs.length, 1, `exactly one hero record named ${name}`);
    assert.equal(S.PIC[recs[0].id].pack, pack, name);
    assert.equal(FR.bindings[name].id, recs[0].id, `frames.json binding for ${name}`);
    assert.equal(FR.bindings[name].pack, pack);
  }
  assert.equal(S.PIC.rift.pack, 'rift-lord', 'the boss');
  for (const pal of D.pals) {
    const want = PAL_PACKS[pal.name];
    assert.equal(S.PIC[pal.id] && S.PIC[pal.id].pack, want, `pal ${pal.id} pack`);
    if (want) { assert.equal(FR.bindings[pal.name].id, pal.id); assert.equal(FR.bindings[pal.name].pal, true); assert.ok(pal.bond, pal.id + ' is a bonded Pal'); }
  }
  assert.equal(Object.keys(PAL_PACKS).length, D.pals.filter(p => p.bond).length);
});

test('packs in use follow frames.json: action pose, attack order, holds, and the cut files exist', () => {
  for (const [id, P] of Object.entries(S.PIC)) {
    if (!P.pack) continue;
    const F = FR.heroes[P.pack];
    assert.ok(F, `${P.pack} is in frames.json`);
    if (!P.poses) continue;
    assert.equal(P.poses.action, F.actionPose, id);
    assert.deepEqual(P.poses.attack.map(f => f[0]), F.attack.filter(n => n !== 'idle'), id);
    assert.deepEqual(P.poses.attack.map(f => f[1]), F.previewAttackTimings.map(t => t.holdMs), id);
    for (const n of Object.keys(F.frames)) {
      const file = n === 'idle' ? `${P.pic}.webp` : `${P.pic}-${n}.webp`;
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'art', file)), `${id}: ${file}`);
    }
  }
});
