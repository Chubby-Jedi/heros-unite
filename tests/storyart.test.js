// The art pack's route manifest agrees with the campaign rules and its generated copy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = require('../src/data.js');
const C = require('../src/campaign.js');
const ART = require('../src/storyart.js');
const root = path.join(__dirname, '..');
const KIND = { regular: 'normal', 'mini-boss': ['mini1', 'mini2'], 'rift-lord': 'lord' };

test('src/storyart.js is generated from the current campaign-art.json', () => {
  assert.deepEqual(ART, JSON.parse(fs.readFileSync(path.join(root, 'assets/story/campaign-art.json'), 'utf8')));
});
test('20 chapters in order, 3 legs of 15, ids and types match the campaign rules', () => {
  assert.equal(ART.chapters.length, D.campaign.chapters);
  ART.chapters.forEach((ch, i) => {
    assert.equal(ch.number, i + 1);
    assert.equal(ch.legs.length, 3);
    const ms = ch.legs.flatMap(l => l.missions);
    assert.equal(ms.length, D.campaign.missions, ch.id);
    ch.legs.forEach((l, k) => { assert.deepEqual(l.missions.map(m => m.number), Array.from({ length: 15 }, (_, j) => k * 15 + j + 1)); assert.ok(l.path.length >= 2); });
    ms.forEach((m, j) => {
      assert.equal(m.id, C.id(i + 1, j + 1));
      const want = KIND[m.type]; const kind = C.kindOf(m.id, D);
      assert.ok(Array.isArray(want) ? want.includes(kind) : want === kind, `${m.id} ${m.type} vs ${kind}`);
      assert.ok(m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1, m.id);
    });
    assert.ok(ch.story && ch.story.opening && ch.story.mission15 && ch.story.mission30 && ch.story.closingObjective, ch.id);
  });
});
test('every map image exists at its relative path, one per chapter, all different', () => {
  const arts = ART.chapters.map(c => c.art);
  assert.equal(new Set(arts).size, 20);
  for (const a of arts) { assert.ok(!a.startsWith('/') && !/^https?:/.test(a), a); assert.ok(fs.existsSync(path.join(root, a)), a); }
});
