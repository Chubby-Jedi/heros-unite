// Heros Unite: all tunable numbers live here. Edit freely; the engine reads everything from this file.
// name: null means "not named yet" and the game shows the placeholder label instead.
(function (root) {
  'use strict';
  const DATA = {
    // Hero roles: one per hero. icon + colour are used on cards and filters.
    roles: [
      { id: 'Tank', icon: '🛡', color: '#5ab0e0' },
      { id: 'Bruiser', icon: '✊', color: '#e0703a' },
      { id: 'Sharpshooter', icon: '🎯', color: '#7ad05a' },
      { id: 'Mage', icon: '✨', color: '#b07aff' },
      { id: 'Healer', icon: '✚', color: '#5fd38a' },
      { id: 'Support', icon: '♪', color: '#ffc845' },
      { id: 'Disruptor', icon: '◎', color: '#ff4f9a' },
    ],
    heroes: [
      { id: 'taunt', name: 'Knight Reaver', label: 'Taunt Tank', role: 'Tank', tone: 'dark', rows: ['front'],
        hp: 2800, atk: 70, def: 0.35, aspd: 1.5,
        ult: { key: 'taunt', name: 'Come and Get It',
          text: 'For 4s the boss can only hit this hero, and an active mark jumps onto them.' } },
      { id: 'warden', name: 'Paladin Jay', label: 'Shield Tank', role: 'Tank', tone: 'colorful', rows: ['front', 'middle'],
        hp: 2400, atk: 65, def: 0.3, aspd: 1.4,
        ult: { key: 'barrier', name: 'Hold the Line',
          text: 'Shields every ally for 30% of Paladin Jay\'s max HP. Lasts 3s, so fire it during a windup.' } },
      { id: 'anvil', name: 'Andy', label: 'Bruiser', role: 'Bruiser', tone: 'weird', rows: ['front', 'middle'],
        hp: 2000, atk: 110, def: 0.25, aspd: 1.4,
        ult: { key: 'smash', name: 'Drop the Anvil', text: 'One 4x hit on the boss. +50% against Rift Ward.' } },
      { id: 'duelist', name: 'Zora', label: 'Duelist', role: 'Bruiser', tone: 'colorful', rows: ['middle'],
        hp: 1300, atk: 130, def: 0.1, aspd: 1.0,
        ult: { key: 'flurry', name: 'Thousand Cuts', text: 'Three 1.6x hits with a 50% crit chance each.' } },
      { id: 'archer', name: 'Bowflex', label: 'Archer', role: 'Sharpshooter', tone: 'dark', rows: ['middle', 'back'],
        hp: 1150, atk: 120, def: 0.08, aspd: 1.1,
        ult: { key: 'volley', name: 'Night Volley', text: 'Five 0.9x arrows. Reliable damage, no tricks.' } },
      { id: 'hexer', name: 'Guston', label: 'Hexer', role: 'Disruptor', tone: 'weird', rows: ['back'],
        hp: 1100, atk: 120, def: 0.05, aspd: 1.4,
        ult: { key: 'hex', name: 'Evil Eye', text: '1.5x hit, then the boss takes +35% damage (wards too) for 6s.' } },
      { id: 'healer', name: 'Kissamee', label: 'Healer', role: 'Healer', tone: 'colorful', rows: ['back'],
        hp: 1050, atk: 70, def: 0.05, aspd: 1.3, healsOnAttack: 0.5,
        ult: { key: 'mend', name: 'Pond Blessing', text: 'Heals every ally 25% of max HP and cleanses Rift Burn.' } },
      { id: 'drummer', name: 'Goober', label: 'Drummer', role: 'Support', tone: 'weird', rows: ['middle', 'back'],
        hp: 1400, atk: 80, def: 0.12, aspd: 1.2,
        ult: { key: 'rally', name: 'War Beat', text: '+35 energy to every other ally and +15% attack for 5s.' } },
    ],

    pals: [
      { id: 'guard', name: 'Henry', label: 'Guard Pal', hpBonus: 0.08, energyBonus: 0,
        passive: '+8% max HP for the whole team.',
        trigger: 'The first time any ally drops under 30% HP, it shields them for 25% of their max HP.' },
      { id: 'spark', name: 'Sparks', label: 'Spark Pal', hpBonus: 0, energyBonus: 0.10,
        passive: '+10% energy gain for the whole team.',
        trigger: 'When Rift Ward goes up, every hero gets +20 energy.' },
    ],

    boss: {
      id: 'rift', name: 'Riftlord Krylex', label: 'Rift Boss',
      hp: 14000, atk: 225, def: 0.2, aspd: 1.2,
      ward: { times: [10, 28], amount: 3800, duration: 4, staggerSecs: 4, staggerVuln: 0.5,
        blastDmg: 1100, burnDps: 60, burnSecs: 4 },
      mark: { times: [18, 36], windup: 2.5, slamDmg: 1500 },
      enrage: { at: 45, atkPerSec: 0.1 },
    },

    rules: {
      squadSize: 5, rowCap: 2, rows: ['front', 'middle', 'back'],
      energyPerAttack: 15, energyPerHpLost: 80,
      critChance: 0.1, critMult: 1.5, variance: 0.1,
      maxFightSecs: 120,
      autoSkill: 'smart', // 'smart' plays the mechanics; 'basic' fires every ult the moment it's ready
    },

    // Ult numbers the engine reads directly (the rest are in each hero's ult text for now).
    tuning: { hexVuln: 0.35, hexSecs: 6 },

    levels: {
      max: 10, statPerLevel: 0.03, xpWin: 100, xpLoss: 40,
      xpToNext(level) { return 60 + 40 * level; },
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.HU_DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
