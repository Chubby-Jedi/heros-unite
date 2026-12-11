// Inline the CSS and scripts into one standalone HTML file: dist/heros-unite.html
// Handy for sharing a single file. GitHub Pages serves the normal multi-file version.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g,
  (_, f) => `<style>\n${fs.readFileSync(path.join(root, f), 'utf8')}\n</style>`);
// Painted art becomes data URIs so the single file still has pictures
const artDir = path.join(root, 'assets', 'art');
const pics = {};
if (fs.existsSync(artDir)) for (const f of fs.readdirSync(artDir)) if (f.endsWith('.webp')) {
  pics[f.replace(/\.webp$/, '')] = 'data:image/webp;base64,' + fs.readFileSync(path.join(artDir, f)).toString('base64');
}
// Inline the Town painting. Its SVG/CSS motion is already self-contained.
html = html.replace(/src="(assets\/town\/[^"]+\.webp)"/g,
  (_, f) => `src="data:image/webp;base64,${fs.readFileSync(path.join(root, f)).toString('base64')}"`);
// Hero page stages: inlined too, keyed by hero id
const stageDir = path.join(root, 'assets', 'hero-stages');
const stages = {};
if (fs.existsSync(stageDir)) for (const f of fs.readdirSync(stageDir)) if (f.endsWith('.webp')) {
  stages[f.replace(/\.webp$/, '')] = 'data:image/webp;base64,' + fs.readFileSync(path.join(stageDir, f)).toString('base64');
}
// Inventory art: inlined, keyed by its path in src/invart.js
const invPics = {};
const invDir = path.join(root, 'assets', 'inventory');
const walk = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
for (const f of walk(invDir)) { const m = f.match(/\.(png|webp)$/); if (m) invPics[path.relative(root, f).split(path.sep).join('/')] = `data:image/${m[1]};base64,` + fs.readFileSync(f).toString('base64'); }
// Story maps: inlined, keyed by their path in campaign-art.json
const storyPics = {};
for (const f of walk(path.join(root, 'assets', 'story'))) { const m = /\.(webp|png)$/.exec(f); if (m) storyPics[path.relative(root, f).split(path.sep).join('/')] = `data:image/${m[1]};base64,` + fs.readFileSync(f).toString('base64'); }
const questPics = {};
for (const f of walk(path.join(root, 'assets', 'quests'))) { const m = /\.(webp|png)$/.exec(f); if (m) questPics[path.relative(root, f).split(path.sep).join('/')] = `data:image/${m[1]};base64,` + fs.readFileSync(f).toString('base64'); }
// Class gear icons and quest currency icons: inlined, keyed by their path in class-gear-art.json
const gearPics = {};
for (const dir of ['class-gear', 'quest-currencies']) for (const f of walk(path.join(root, 'assets', dir))) { const m = /\.(webp|png)$/.exec(f); if (m) gearPics[path.relative(root, f).split(path.sep).join('/')] = `data:image/${m[1]};base64,` + fs.readFileSync(f).toString('base64'); }
// Glyph art: inlined, keyed by its path in hero-glyphs.json
const glyphPics = {};
const profilePics = {};
for (const f of walk(path.join(root, 'assets', 'profile'))) { const m = /\.(webp|png)$/.exec(f); if (m) profilePics[path.relative(root, f).split(path.sep).join('/')] = `data:image/${m[1]};base64,` + fs.readFileSync(f).toString('base64'); }
for (const f of walk(path.join(root, 'assets', 'glyphs'))) { const m = /\.(webp|png)$/.exec(f); if (m) glyphPics[path.relative(root, f).split(path.sep).join('/')] = `data:image/${m[1]};base64,` + fs.readFileSync(f).toString('base64'); }
// Soulforge art: inlined, keyed like soulforge-rules.json "assets" (backdrop, charge, singleShard, featuredShardStack)
const soulRules = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'soulforge', 'soulforge-rules.json'), 'utf8'));
const soulPics = {};
for (const [k, f] of Object.entries(soulRules.assets || {})) if (fs.existsSync(path.join(root, f))) soulPics[k] = 'data:image/webp;base64,' + fs.readFileSync(path.join(root, f)).toString('base64');
// Arena art: inlined, keyed by file name (colosseum-lobby, colosseum-battle, arena-crest)
const arenaPics = {};
for (const f of walk(path.join(root, 'assets', 'arena'))) { const m = /([^/\\]+)\.webp$/.exec(f); if (m) arenaPics[m[1]] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Relic art: inlined, keyed by its path in relic-rules.json (icons + archive backdrop)
const relicPics = {};
for (const f of walk(path.join(root, 'assets', 'relics'))) { if (/\.webp$/.test(f)) relicPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Armies art: mustering hall + the three slot standards, keyed by file name
const armiesPics = {};
for (const f of walk(path.join(root, 'assets', 'armies'))) { const m = /([^/\\]+)\.webp$/.exec(f); if (m) armiesPics[m[1]] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Outworld art: boss cutouts, battlefields, selector cards and the Veilstone, keyed by path in outworld-rules.json
const owPics = {};
for (const f of walk(path.join(root, 'assets', 'outworld'))) { if (/\.webp$/.test(f)) owPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Merchant art: hall backdrop, brass crest and supply icons, keyed by path in merchant-rules.json
const mcPics = {};
for (const f of walk(path.join(root, 'assets', 'merchant'))) { if (/\.webp$/.test(f)) mcPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Awakening art: constellation backdrop, passive and stat icons, keyed by path in awakening-rules.json
const awPics = {};
for (const f of walk(path.join(root, 'assets', 'awakening'))) { if (/\.webp$/.test(f)) awPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Expedition Map art, keyed by path in expedition-rules.json (set from JS)
const ptPics = {};
for (const f of walk(path.join(root, 'assets', 'paltrails'))) { if (/\.webp$/.test(f)) ptPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
const expPics = {};
for (const f of walk(path.join(root, 'assets', 'expeditions'))) { if (/\.webp$/.test(f)) expPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
// Guild Hall art: skyhold, crest, destination icons, Pet Hub garden, keyed by path in guild-layout.json (set from JS)
const guildPics = {};
for (const f of walk(path.join(root, 'assets', 'guild'))) { if (/\.webp$/.test(f)) guildPics[path.relative(root, f).split(path.sep).join('/')] = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64'); }
html = html.replace(/src="(assets\/(?:soulforge|arena|armies|outworld|merchant)\/[^"]+\.webp)"/g,
  (_, f) => `src="data:image/webp;base64,${fs.readFileSync(path.join(root, f)).toString('base64')}"`);
html = html.replace(/<script src=/, () => `<script>window.HU_SOUL_PICS=${JSON.stringify(soulPics)};window.HU_ARENA_PICS=${JSON.stringify(arenaPics)};window.HU_ARMIES_PICS=${JSON.stringify(armiesPics)};window.HU_RELIC_PICS=${JSON.stringify(relicPics)};window.HU_OW_PICS=${JSON.stringify(owPics)};window.HU_AW_PICS=${JSON.stringify(awPics)};window.HU_GUILD_PICS=${JSON.stringify(guildPics)};window.HU_EXP_PICS=${JSON.stringify(expPics)};window.HU_PT_PICS=${JSON.stringify(ptPics)};window.HU_MERCHANT_PICS=${JSON.stringify(mcPics)};window.HU_PROFILE_PICS=${JSON.stringify(profilePics)};window.HU_GLYPH_PICS=${JSON.stringify(glyphPics)};window.HU_GEAR_PICS=${JSON.stringify(gearPics)};window.HU_PICS=${JSON.stringify(pics)};window.HU_STAGE_PICS=${JSON.stringify(stages)};window.HU_INV_PICS=${JSON.stringify(invPics)};window.HU_STORY_PICS=${JSON.stringify(storyPics)};window.HU_QUEST_PICS=${JSON.stringify(questPics)};</script>\n<script src=`);
html = html.replace(/<script src="([^"]+)"><\/script>/g,
  (_, f) => `<script>\n${fs.readFileSync(path.join(root, f), 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'heros-unite.html'), html);
console.log('wrote dist/heros-unite.html', (html.length / 1024).toFixed(0) + ' KB');
