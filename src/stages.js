// Hero page stage backdrops (art: assets/hero-stages/). Keyed by hero id, mirroring
// assets/hero-stages/hero-stages.json (a test keeps the two in step). A script rather than a JSON
// fetch so the game still works opened straight from disk.
(function (root) {
  const STAGES = {
    taunt: 'assets/hero-stages/taunt.webp',
    warden: 'assets/hero-stages/warden.webp',
    anvil: 'assets/hero-stages/anvil.webp',
    duelist: 'assets/hero-stages/duelist.webp',
    archer: 'assets/hero-stages/archer.webp',
    hexer: 'assets/hero-stages/hexer.webp',
    healer: 'assets/hero-stages/healer.webp',
    drummer: 'assets/hero-stages/drummer.webp',
    mage: 'assets/hero-stages/mage.webp',
  };
  // dist/heros-unite.html inlines the files into window.HU_STAGE_PICS
  const stageUrl = id => (root.HU_STAGE_PICS && root.HU_STAGE_PICS[id]) || STAGES[id] || null;
  const api = { STAGES, stageUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HU_STAGES = api;
})(typeof window !== 'undefined' ? window : globalThis);
