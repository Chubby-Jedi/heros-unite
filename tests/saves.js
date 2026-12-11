// Test helper (not a test file): a save as the previous build created it. Before the Soul Forge correction a brand-new
// save owned the five starters at 1 star; those saves keep them forever. Tests about other systems start from it.
const P = require('../src/progression.js');
const RULES = require('../src/soulrules.js');
const STARTERS = RULES.previewTuning.starterHeroIds;
function starterSave() {
  const s = P.newSave();
  s.souls = Object.assign({}, s.souls, { owned: STARTERS.slice(), stars: Object.fromEntries(STARTERS.map(id => [id, 1])) });
  return s;
}
module.exports = { starterSave, STARTERS };
