const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const D = require('../src/data.js');
const { STAGES, stageUrl } = require('../src/stages.js');
const json = require('../assets/hero-stages/hero-stages.json');
const root = path.join(__dirname, '..');

test('hero stage map matches hero-stages.json, keyed by real hero ids', () => {
  assert.deepStrictEqual(Object.keys(STAGES).sort(), Object.keys(json).sort());
  for (const [id, v] of Object.entries(json)) {
    const h = D.heroes.find(x => x.id === id);
    assert.ok(h, `${id} is a hero id`);
    assert.strictEqual(h.name, v.hero, `${id} is ${v.hero}`);
    assert.strictEqual(STAGES[id], v.asset);
  }
});

// The roster-expansion heroes have no painted stage yet: their page shows the gradient fallback.
const PENDING = ['wickett', 'dockjaw', 'alice'];
test('every hero has a stage (or is a listed pending one on the gradient) and every stage file exists', () => {
  for (const id of PENDING) { assert.ok(D.heroes.some(h => h.id === id), id); assert.strictEqual(stageUrl(id), null, id + ' falls back'); }
  for (const h of D.heroes.filter(x => !PENDING.includes(x.id))) {
    assert.ok(STAGES[h.id], `${h.id} has a stage`);
    assert.ok(fs.existsSync(path.join(root, stageUrl(h.id))), `${stageUrl(h.id)} exists`);
  }
});

test('pals have no stage (gradient fallback)', () => {
  for (const p of D.pals) assert.strictEqual(stageUrl(p.id), null);
});
