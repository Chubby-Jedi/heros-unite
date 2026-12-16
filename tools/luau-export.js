#!/usr/bin/env node
// Exports the hero data in src/data.js as a Roblox ModuleScript (Luau) for the Roblox version of Heros Unite.
// Usage: node tools/luau-export.js [out.luau]   (default: dist/HeroData.luau)
// Output is generated: change src/data.js and re-run instead of hand-editing the .luau file.
'use strict';
const fs = require('fs');
const path = require('path');
const D = require('../src/data.js');

// Ability text that leans on the web game's boss fight (Riftlord Krylex). These still need a squad-fight meaning in Roblox.
const BOSS_TERMS = ['Rift Ward', 'Rift Bolt', 'Rift Burn', 'Crushing Slam', 'slam', 'mark', 'Claw', 'Undertow', 'boss', 'ward'];
const bossTerms = text => BOSS_TERMS.filter(t => new RegExp(`\\b${t}`, t === t.toLowerCase() ? 'i' : '').test(text || ''));

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in', 'local',
  'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', 'continue', 'type', 'export']);
const key = k => (IDENT.test(k) && !RESERVED.has(k) ? k : `[${str(k)}]`);
const str = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';

function lua(v, ind) {
  const pad = '\t'.repeat(ind + 1), end = '\t'.repeat(ind);
  if (v === null || v === undefined) return 'nil';
  if (typeof v === 'string') return str(v);
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('non-finite number'); return String(v); }
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'function') throw new Error('functions must be handled by the caller');
  if (Array.isArray(v)) {
    if (!v.length) return '{}';
    if (v.every(x => typeof x !== 'object' || x === null)) return '{ ' + v.map(x => lua(x, ind)).join(', ') + ' }';
    return '{\n' + v.map(x => pad + lua(x, ind + 1) + ',').join('\n') + '\n' + end + '}';
  }
  const ks = Object.keys(v).filter(k => v[k] !== null && v[k] !== undefined && typeof v[k] !== 'function');
  if (!ks.length) return '{}';
  return '{\n' + ks.map(k => `${pad}${key(k)} = ${lua(v[k], ind + 1)},`).join('\n') + '\n' + end + '}';
}

function heroOut(h) {
  const o = JSON.parse(JSON.stringify(h));
  for (const slot of ['gray', 'green', 'blue', 'ult', 'passive']) {
    if (!o[slot]) continue;
    const terms = bossTerms(o[slot].text);
    if (terms.length) o[slot].bossTerms = [...new Set(terms.map(t => t.toLowerCase()))];
  }
  return o;
}

function build() {
  const L = D.levels;
  // The web game's xpToNext is a function; check it is still the linear formula before writing it as Luau.
  const a = L.xpToNext(0), b = L.xpToNext(1) - a;
  for (let i = 0; i <= L.max; i++) if (L.xpToNext(i) !== a + b * i) throw new Error('levels.xpToNext is no longer linear: update tools/luau-export.js');

  const out = [];
    out.push('-- HeroData: GENERATED from Heros Unite src/data.js by tools/luau-export.js. Do not hand-edit; re-run the tool.');
  out.push('-- Stats: each hero has three CORE stats (str/agi/int) plus a BASE; statRules turns core stats into the rest,');
  out.push('-- then every stat is multiplied by (1 + levels.statPerLevel * (level - 1)).');
  out.push('-- Abilities: gray = basic attack, green = short cooldown, blue = medium cooldown, ult = energy ultimate.');
  out.push('-- bossTerms: this ability was written for the web game\'s Rift boss fight (wards, slams, marks, burn, bolts)');
  out.push('-- and needs a squad-vs-squad meaning before the Roblox engine can use it as written.');
  out.push('-- Damage taken = raw * K / (K + defense), K = statRules.defenseK.');
  out.push('');
  out.push('local HeroData = {}');
  out.push('');
  out.push('HeroData.roles = ' + lua(D.roles, 0));
  out.push('');
  out.push('HeroData.statRules = ' + lua(D.statRules, 0));
  out.push('');
  out.push('HeroData.statList = ' + lua(D.statList, 0));
  out.push('');
  out.push('HeroData.levels = ' + lua({ max: L.max, statPerLevel: L.statPerLevel, xpWin: L.xpWin, xpLoss: L.xpLoss }, 0));
  out.push(`function HeroData.levels.xpToNext(level)\n\treturn ${a} + ${b} * level\nend`);
  out.push('');
  out.push('HeroData.heroes = ' + lua(D.heroes.map(heroOut), 0));
  out.push('');
  out.push('HeroData.byId = {}');
  out.push('for _, h in ipairs(HeroData.heroes) do\n\tHeroData.byId[h.id] = h\nend');
  out.push('');
  out.push('return HeroData');
  return out.join('\n') + '\n';
}

if (require.main === module) {
  const file = process.argv[2] || path.join(__dirname, '..', 'dist', 'HeroData.luau');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, build());
  console.log('wrote', file, D.heroes.length, 'heroes');
}
module.exports = { build, bossTerms };
