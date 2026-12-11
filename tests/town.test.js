// The painting and effects share their coordinate space so resizing cannot detach the portal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const file = name => path.join(__dirname, '..', name);
const html = fs.readFileSync(file('index.html'), 'utf8');

test('Cliffside Town uses the approved painting and decorative local effects', () => {
  const hub = html.match(/<section id="hub"[\s\S]*?<\/section>/)?.[0];
  assert(hub, 'Town hub is missing');
  const asset = hub.match(/class="cliff-art" src="([^"]+)"/)?.[1];
  assert.equal(asset, 'assets/town/cliffside-town.webp');
  assert.equal(fs.readFileSync(file(asset)).toString('ascii', 8, 12), 'WEBP');
  assert.match(hub, /class="cliff-motion" viewBox="0 0 1536 1024" aria-hidden="true" focusable="false"/);
  assert.doesNotMatch(hub, /<video\b/);
  const css = fs.readFileSync(file('src/town-cliffside.css'), 'utf8');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('existing game routes and wallet hooks still live in the Town markup', () => {
  const hub = html.match(/<section id="hub"[\s\S]*?<\/section>/)?.[0];
  assert(hub);
  for (const id of ['goStory', 'goArena', 'goSoul', 'goRift', 'navOutworld', 'navInv', 'navHeroes', 'navQuests', 'hubProfile', 'obBanner']) {
    const control = hub.match(new RegExp('<button\\b[^>]*\\bid="' + id + '"[^>]*>'))?.[0];
    assert(control, 'Missing Town control ' + id);
    assert.doesNotMatch(control, /\bdisabled\b/, id + ' should still be reachable');
  }
  for (const id of ['hubGold', 'hubEnergy', 'hubVeil', 'sfBadge', 'qBadge']) {
    assert(hub.includes('id="' + id + '"'), 'Missing status hook ' + id);
  }
});

test('Town opens with a player profile, not a duplicate title block', () => {
  const hub = html.match(/<section id="hub"[\s\S]*?<\/section>/)?.[0];
  assert(hub);
  assert.doesNotMatch(hub, /class="cliff-title"|<h2>Cliffside Town<\/h2>/);
  assert.match(hub, /<section id="hub" class="screen" aria-label="Town">/);
  for (const id of ['hubProfile', 'hubAvatar', 'hubName', 'hubLv']) {
    assert(hub.includes('id="' + id + '"'), 'Missing profile hook ' + id);
  }
});
