'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../src/data.js');
const { build, bossTerms } = require('../tools/luau-export.js');

test('Luau export lists every hero once with its id, name and core stats', () => {
  const out = build();
  for (const h of D.heroes) {
    assert.strictEqual(out.split(`id = "${h.id}",`).length - 1, 1, h.id);
    assert.ok(out.includes(`name = "${h.name}",`), h.id + ' name');
    assert.ok(out.includes(`str = ${h.core.str},`), h.id + ' str');
  }
  assert.ok(out.trimEnd().endsWith('return HeroData'));
});

test('xpToNext is exported as the same formula', () => {
  const m = build().match(/return (\d+) \+ (\d+) \* level/);
  for (let l = 0; l <= D.levels.max; l++) assert.strictEqual(+m[1] + +m[2] * l, D.levels.xpToNext(l));
});

test('boss-only wording is flagged, plain abilities are not', () => {
  assert.ok(bossTerms('Removes Rift Burn from everyone').length);
  assert.deepStrictEqual(bossTerms('Two arrows at 0.7x each.'), []);
});
