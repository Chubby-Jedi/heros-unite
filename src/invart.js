// Inventory art (assets/inventory/), mirroring assets/inventory/inventory-art.json (a test keeps
// them in step). Icons are keyed by the live gear slot ids and reused for every rarity: rarity
// borders, stars and stack counts are drawn by the UI, not baked into the pictures.
(function (root) {
  const BG = 'assets/inventory/inventory-room.webp';
  const ICONS = {
    weapon: 'assets/inventory/icons/weapon.png',
    helm: 'assets/inventory/icons/helm.png',
    armor: 'assets/inventory/icons/armor.png',
    charm: 'assets/inventory/icons/charm.png',
    gloves: 'assets/inventory/icons/gloves.png',
    boots: 'assets/inventory/icons/boots.png',
  };
  // dist/heros-unite.html inlines the files into window.HU_INV_PICS (keyed by path)
  const url = p => (p && root.HU_INV_PICS && root.HU_INV_PICS[p]) || p || null;
  const api = { BG, ICONS, bgUrl: () => url(BG), iconUrl: slot => url(ICONS[slot]) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HU_INV = api;
})(typeof window !== 'undefined' ? window : globalThis);
