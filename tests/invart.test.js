const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const D = require('../src/data.js');
const A = require('../src/invart.js');
const json = require('../assets/inventory/inventory-art.json');
const root = path.join(__dirname, '..');

test('inventory icons match inventory-art.json and the live gear slot ids', () => {
  assert.deepStrictEqual(A.ICONS, json.gearSlots);
  assert.strictEqual(A.BG, json.background);
  assert.deepStrictEqual(Object.keys(A.ICONS).sort(), D.gear.slots.map(s => s.id).sort());
});

test('every inventory art file exists', () => {
  for (const f of [A.BG, ...Object.values(A.ICONS)]) assert.ok(fs.existsSync(path.join(root, f)), f);
});
