// Full Refill (src/campaign.js refillView / fullRefill): fill Campaign Energy to the cap, once per UTC day, for Gold.
const test = require('node:test');
const a = require('node:assert/strict');
const D = require('../src/data.js');
const C = require('../src/campaign.js');
const P = require('../src/progression.js');
const DAY = 86400000, T = Date.UTC(2026, 11, 11, 12), CAP = D.campaign.energy.cap, R = D.campaign.energy.fullRefill;
const at = (amount, gold, now = T) => { const s = C.normalize(P.newSave(), now, D); s.gold = gold; s.story.energy = { amount, at: now }; return s; };

test('config: fills to the 500 cap for 1,000 Gold, once a day', () => {
  a.equal(CAP, 500); a.deepEqual(R, { currency: 'gold', price: 1000, perDay: 1 });
});
test('fills to the cap from any amount: the gain is whatever is missing, the price is fixed', () => {
  for (const amt of [0, 37, 250, 499]) {
    const r = C.fullRefill(at(amt, 5000), T, D);
    a.ok(r.ok); a.equal(r.gained, CAP - amt); a.equal(r.price, 1000);
    a.equal(r.save.story.energy.amount, CAP); a.equal(r.save.gold, 4000);
    a.equal(C.energyView(r.save, T, D).amount, CAP);
  }
});
test('refused (nothing changes) when full, short of Gold, or already used today', () => {
  const full = at(CAP, 5000), r1 = C.fullRefill(full, T, D);
  a.equal(r1.ok, false); a.equal(r1.reason, 'full'); a.equal(r1.save, full);
  const poor = at(10, 999), r2 = C.fullRefill(poor, T, D);
  a.equal(r2.reason, 'gold'); a.equal(r2.save.gold, 999);
  const once = C.fullRefill(at(10, 5000), T, D).save;
  once.story.energy = { amount: 20, at: T + 1000 };
  const r3 = C.fullRefill(once, T + 2000, D);
  a.equal(r3.reason, 'used'); a.equal(C.refillView(once, T + 2000, D).left, 0);
});
test('a new UTC day allows the next refill; a clock set back does not', () => {
  const s = C.fullRefill(at(10, 5000), T, D).save;
  s.story.energy = { amount: 100, at: T };
  const next = Date.UTC(2026, 11, 12, 0, 0, 1);
  a.ok(C.fullRefill(s, next, D).ok, 'after 00:00 UTC');
  a.equal(C.fullRefill(s, T - DAY, D).reason, 'used', 'clock moved back a day');
  const v = C.refillView(s, T, D); a.equal(v.resetInMs, Date.UTC(2026, 11, 12) - T);
});
test('regen is unchanged: the refill sits at the cap, and the timer restarts on the next spend', () => {
  const s = C.fullRefill(at(100, 5000), T, D).save;
  a.equal(C.energyView(s, T + 10 * 60000, D).amount, CAP);
  a.deepEqual(C.reconcile(s.story.energy, T + 60000, D), { amount: CAP, at: T + 60000 });
});
test('the refill record survives normalize; junk is dropped', () => {
  const s = C.fullRefill(at(10, 5000), T, D).save;
  a.deepEqual(C.normalize(s, T, D).story.refill, { day: '2026-12-11', n: 1 });
  for (const bad of [{ day: 'x', n: 1 }, { day: '2026-12-11', n: 0 }, 'nope']) { const t = JSON.parse(JSON.stringify(s)); t.story.refill = bad; a.equal(C.normalize(t, T, D).story.refill, undefined); }
});
test('the Merchant energy offers and their daily limit are untouched', () => {
  const R2 = require('../src/mrules.js');
  a.equal(R2.supplies.maxEnergyFromMerchantPerDay, 50);
  a.deepEqual(R2.supplies.catalog.filter(o => o.reward.kind === 'energy').map(o => [o.id, o.tender.price, o.reward.quantity]),
    [['spark-draft', 320, 20], ['trail-draft', 550, 30], ['camp-refill', 15, 15], ['trail-companion', 14, 15], ['rift-tonic', 12, 25]]);
});
