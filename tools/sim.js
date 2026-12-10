// Balance sim. Plays every legal lineup many times with different policies.
// Usage: node tools/sim.js [seedsPerLineup=40] [level=1]
const E = require('../src/engine.js');
const DATA = require('../src/data.js');
const SEEDS = +process.argv[2] || 40;
const LEVEL = +process.argv[3] || 1;
const SKILL = +process.env.SKILL || 1;
const TIER = (+process.env.TIER || 1) - 1; // TIER=3 means Krylex III // every ability at this skill level
const DT = 0.05;
// Override any number without editing data.js: OVR="boss.atk=300,boss.ward.amount=3500"
(process.env.OVR || '').split(',').filter(Boolean).forEach(kv => {
  const [path, val] = kv.split('='); const keys = path.split('.'); let o = DATA;
  keys.slice(0, -1).forEach(k => { o = o[k]; }); o[keys[keys.length - 1]] = +val;
});

// Leave heroes out of the pool: SKIP=mage,archer
if (process.env.SKIP) { const sk = process.env.SKIP.split(','); DATA.heroes = DATA.heroes.filter(h => !sk.includes(h.id)); }

function* combos(arr, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
}
function allLineups(data) {
  const out = [];
  for (const team of combos(data.heroes, data.rules.squadSize)) {
    const rec = (i, cur) => {
      if (i === team.length) {
        const lu = cur.slice();
        for (const pal of data.pals) if (E.validateLineup(lu, pal.id, data).ok) out.push({ lineup: lu, palId: pal.id });
        return;
      }
      for (const row of team[i].rows) { cur.push({ id: team[i].id, row }); rec(i + 1, cur); cur.pop(); }
    };
    rec(0, []);
  }
  return out;
}

function play(setup, seed, policy, level) {
  const levels = {}; DATA.heroes.forEach(h => { levels[h.id] = level; });
  const skillLevels = {}; DATA.heroes.forEach(h => { skillLevels[h.id] = { gray: SKILL, green: SKILL, blue: SKILL, ult: SKILL }; });
  const s = E.createBattle(Object.assign({ seed, levels, skillLevels, tier: TIER }, setup));
  while (!s.over) { if (policy !== 'never') E.autoUlts(s, policy); E.step(s, DT); s.events.length = 0; }
  return s;
}

const lineups = allLineups(DATA);
console.log(`${lineups.length} legal lineups (incl. pal), ${SEEDS} seeds each, hero level ${LEVEL}, skill level ${SKILL}, boss tier ${TIER + 1}`);
const results = {};
for (const policy of ['smart', 'basic', 'never']) {
  const per = [];
  const times = [];
  const fails = { ward: 0, slam: 0, other: 0 };
  for (const lu of lineups) {
    let w = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = play(lu, seed, policy, LEVEL);
      if (s.winner === 'heroes') w++;
      times.push(s.time);
      if (s.winner !== 'heroes') {
        const f = s.timeline.find(e => e.type === 'ward-burst' || (e.type === 'slam' && e.killed));
        fails[f ? (f.type === 'ward-burst' ? 'ward' : 'slam') : 'other']++;
      }
    }
    per.push({ key: E.lineupKey(lu.lineup, lu.palId), rate: w / SEEDS });
  }
  per.sort((a, b) => b.rate - a.rate);
  times.sort((a, b) => a - b);
  const avg = per.reduce((a, p) => a + p.rate, 0) / per.length;
  results[policy] = per;
  console.log(`\n== ${policy}: avg win ${(100 * avg).toFixed(1)}% | lineups >=50%: ${per.filter(p => p.rate >= 0.5).length} | >90%: ${per.filter(p => p.rate > 0.9).length} | median fight ${times[times.length >> 1].toFixed(1)}s | losses by ward ${fails.ward}, slam ${fails.slam}, other ${fails.other}`);
  per.slice(0, 5).forEach(p => console.log(`  ${(100 * p.rate).toFixed(0).padStart(3)}%  ${p.key}`));
}
// Average smart win rate of lineups that include each hero / pal (higher = stronger pick)
const by = {};
results.smart.forEach(p => {
  const [team, pal] = p.key.split('|');
  const ids = team.split(',').map(x => x.split('@')[0]).concat('pal:' + pal);
  ids.forEach(id => { (by[id] = by[id] || []).push(p.rate); });
});
console.log('\nAvg smart win rate when included:', Object.entries(by).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length])
  .sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v).toFixed(0)}%`).join(', '));
const noHeal = results.smart.filter(p => !p.key.includes('healer@'));
console.log(`Smart lineups WITHOUT healer: ${noHeal.filter(p => p.rate >= 0.7).length} at >=70%, best ${(100 * noHeal[0].rate).toFixed(0)}% (${noHeal[0].key})`);
