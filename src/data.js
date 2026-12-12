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
    // Stats. Each hero lists their three CORE stats (str/agi/int) and a BASE for everything else.
    // The engine adds the core stats on top (see "statRules" below), then levels multiply everything.
    // main: which core stat feeds their attack. dmg: 'phys' or 'magic' (which attack and which defense it hits).
    // Abilities: gray = basic attack, green = short cooldown, blue = medium cooldown, ult = energy (you time it).
    // Green and blue cast themselves. Some wait briefly for a good moment ("waits for"), never longer than hold seconds.
    heroes: [
      { id: 'taunt', name: 'Knight Reaver', label: 'Taunt Tank', role: 'Tank', special: 'Taunter', tone: 'dark', rows: ['front'],
        main: 'str', dmg: 'phys', aspd: 1.5,
        core: { str: 35, agi: 20, int: 12 },
        base: { hp: 1800, patk: 0, matk: 0, armor: 303, mdef: 138, apen: 0, mpen: 0, dodge: 0, crit: 10 },
        gray: { name: 'Reaver Cleave', text: 'Big overhead swing. 1x physical.' },
        green: { key: 'ironhide', name: 'Iron Hide', cd: 7, text: '+30% Armor for 4s and +10 energy.', up: 0.3, secs: 4, energy: 10 },
        blue: { key: 'skullbash', name: 'Skull Bash', cd: 16, text: '1.4x physical shield bash. The boss\'s next attack deals 60% less.', mult: 1.4, weaken: 0.6 },
        ult: { key: 'taunt', name: 'Come and Get It',
          text: 'For 4s the boss can only hit this hero, and an active mark jumps onto them.' } },
      { id: 'warden', name: 'Paladin Jay', label: 'Shield Tank', role: 'Tank', special: 'Protector', tone: 'colorful', rows: ['front', 'middle'],
        main: 'str', dmg: 'magic', aspd: 1.4,
        core: { str: 32, agi: 14, int: 22 },
        base: { hp: 1120, patk: 0, matk: 1, armor: 186, mdef: 308, apen: 0, mpen: 0, dodge: 0, crit: 10 },
        gray: { name: 'Hex Shield Bash', text: 'Shoves the enchanted shield forward. 0.9x magic.', mult: 0.9 },
        green: { key: 'hexward', name: 'Hex Ward', cd: 8, text: 'Shields the lowest-HP ally for 8% of Paladin Jay\'s max HP (5s). Waits for someone under 90%.', pct: 0.08, secs: 5, hold: 4 },
        blue: { key: 'sanctuary', name: 'Sanctuary', cd: 18, text: 'All allies +25% Magic defense for 5s. Waits for the Rift Ward to go up.', up: 0.25, secs: 5, hold: 8 },
        ult: { key: 'barrier', name: 'Hold the Line',
          text: 'Shields every ally for 30% of Paladin Jay\'s max HP. Lasts 3s, so fire it during a windup.' } },
      { id: 'anvil', name: 'Andy', label: 'Bruiser', role: 'Bruiser', special: 'Ward Breaker', tone: 'weird', rows: ['front', 'middle'],
        main: 'str', dmg: 'phys', aspd: 1.4,
        core: { str: 40, agi: 16, int: 8 },
        base: { hp: 400, patk: 30, matk: 0, armor: 184, mdef: 82, apen: 0, mpen: 0, dodge: 100, crit: 10 },
        gray: { name: 'Hammer Time', text: 'Two-handed hammer swing. 1x physical.' },
        green: { key: 'ringing', name: 'Ringing Blow', cd: 6, text: '1.3x physical.', mult: 1.3 },
        blue: { key: 'temper', name: 'Temper', cd: 15, text: 'Heals herself for 10% max HP and gets +20% Physical attack for 6s.', pct: 0.1, up: 0.2, secs: 6 },
        ult: { key: 'smash', name: 'Drop the Anvil', text: 'One 4x hit on the boss. +50% against Rift Ward.' } },
      { id: 'duelist', name: 'Zora', label: 'Duelist', role: 'Bruiser', special: 'Duelist', tone: 'colorful', rows: ['middle'],
        main: 'agi', dmg: 'phys', aspd: 1.0,
        core: { str: 18, agi: 50, int: 12 },
        base: { hp: 580, patk: 30, matk: 0, armor: 17, mdef: 38, apen: 15, mpen: 0, dodge: 250, crit: 15 },
        gray: { name: 'Riposte', text: 'Quick rapier thrust. 1x physical, 15% crit chance.' },
        green: { key: 'feint', name: 'Feint', cd: 5, text: 'Her next 2 basic attacks always crit.', count: 2 },
        blue: { key: 'lunge', name: 'Pinning Lunge', cd: 14, text: '1.7x physical, +50% against Rift Ward. Waits for the ward.', mult: 1.7, wardMult: 1.5, hold: 6 },
        ult: { key: 'flurry', name: 'Thousand Cuts', text: 'Three 1.6x hits with a 50% crit chance each.' } },
      { id: 'archer', name: 'Bowflex', label: 'Archer', role: 'Sharpshooter', special: 'Piercer', tone: 'dark', rows: ['middle', 'back'],
        main: 'agi', dmg: 'phys', aspd: 1.1,
        core: { str: 15, agi: 48, int: 18 },
        base: { hp: 550, patk: 24, matk: 0, armor: 4, mdef: 42, apen: 36, mpen: 0, dodge: 60, crit: 15 },
        gray: { name: 'Quiet Shot', text: 'One arrow. 1x physical.' },
        green: { key: 'split', name: 'Split Arrow', cd: 6, text: 'Two arrows at 0.7x each.', mult: 0.7, count: 2 },
        blue: { key: 'piercer', name: 'Rift Piercer', cd: 16, text: '1.8x physical that ignores half the boss\'s Armor.', mult: 1.8, ignore: 0.5 },
        ult: { key: 'volley', name: 'Night Volley', text: 'Five 0.9x arrows. Reliable damage, no tricks.' } },
      { id: 'hexer', name: 'Guston', label: 'Hexer', role: 'Disruptor', special: 'Hexer', tone: 'weird', rows: ['back'],
        main: 'int', dmg: 'magic', aspd: 1.4,
        core: { str: 14, agi: 12, int: 50 },
        base: { hp: 540, patk: 0, matk: 40, armor: 20, mdef: 70, apen: 0, mpen: 25, dodge: 0, crit: 10 },
        gray: { name: 'Stare', text: 'A bolt of pure judgment. 1x magic.' },
        green: { key: 'unblink', name: 'Unblinking', cd: 8, text: 'Boss -25% Armor and Magic defense for 6s.', down: 0.25, secs: 6 },
        blue: { key: 'blink', name: 'Blink of Doubt', cd: 18, text: 'Delays an incoming Crushing Slam by 1.5s. With no slam coming, stuns the boss for 1s. Waits for a mark.', delay: 1.5, stun: 1, hold: 8 },
        ult: { key: 'hex', name: 'Evil Eye', text: '1.5x hit, then the boss takes +35% damage (wards too) for 6s.' } },
      { id: 'healer', name: 'Kissamee', label: 'Healer', role: 'Healer', special: 'Cleanser', tone: 'colorful', rows: ['back'],
        main: 'int', dmg: 'magic', aspd: 1.3, healsOnAttack: 0.2,
        core: { str: 14, agi: 10, int: 35 },
        base: { hp: 490, patk: 0, matk: 0, armor: 22, mdef: 75, apen: 0, mpen: 0, dodge: 0, crit: 10 },
        gray: { name: 'Lily Pad Toss', text: '0.7x magic, and heals the lowest-HP ally for 0.2x.', mult: 0.7 },
        green: { key: 'remedy', name: 'Ribbit Remedy', cd: 7, text: 'Heals the lowest-HP ally for 1.5x Magic attack. Waits for someone under 80%.', mult: 1.5, hold: 5 },
        blue: { key: 'rain', name: 'Cleansing Rain', cd: 18, text: 'Removes Rift Burn from everyone and heals all for 0.6x. Waits for 2+ burning allies.', mult: 0.6, hold: 8 },
        ult: { key: 'mend', name: 'Pond Blessing', pct: 0.18, text: 'Heals every ally 18% of max HP and cleanses Rift Burn.' } },
      { id: 'drummer', name: 'Goober', label: 'Drummer', role: 'Support', special: 'Energizer', tone: 'weird', rows: ['middle', 'back'],
        main: 'int', dmg: 'magic', aspd: 1.2,
        core: { str: 20, agi: 30, int: 28 },
        base: { hp: 600, patk: 0, matk: 24, armor: 52, mdef: 62, apen: 0, mpen: 0, dodge: 80, crit: 10 },
        gray: { name: 'Bonk', text: 'Drumstick to the face. 0.8x magic.', mult: 0.8 },
        green: { key: 'drumroll', name: 'Drumroll', cd: 6, text: '+10 energy to the ally closest to READY.', energy: 10 },
        blue: { key: 'rhythm', name: 'Battle Rhythm', cd: 16, text: 'All allies attack 15% faster for 5s.', up: 0.15, secs: 5 },
        ult: { key: 'rally', name: 'War Beat', text: '+35 energy to every other ally and +15% attack for 5s.' } },
      { id: 'mage', name: 'Mishi', label: 'Tide Mage', role: 'Mage', special: 'Tidecaller', tone: 'colorful', rows: ['middle', 'back'],
        main: 'int', dmg: 'magic', aspd: 1.4,
        core: { str: 16, agi: 12, int: 46 },
        base: { hp: 560, patk: 0, matk: 30, armor: 24, mdef: 72, apen: 0, mpen: 20, dodge: 0, crit: 10 },
        gray: { name: 'Trident Flick', text: 'A splash of tidewater off the trident. 1x magic.' },
        green: { key: 'riptide', name: 'Riptide Orb', cd: 9, mult: 0.45, pulses: 3, gap: 0.4,
          text: 'Rolls a whirlpool at the boss that bursts three times on the way (0.45x magic each). The last burst drags the boss into the Undertow.' },
        blue: { key: 'coral', name: 'Coral Bulwark', cd: 18, hits: 2, secs: 10, energy: 10, slow: 0.25, slowSecs: 3, burst: 0.4,
          text: 'Grows a coral shell on the front-line ally taking hits. It blocks the next 2 Claws or Rift Bolts outright; each block gives Mishi +10 energy and slows the boss\'s attacks 25% for 3s. On the second block (or after 10s) it shatters for 0.4x Mishi\'s max HP as magic damage and starts the Undertow.' },
        ult: { key: 'tide', name: 'Abyssal Tide', mult: 2, secs: 6, longer: 0.5, weaker: 0.15,
          text: '2x magic hit and the Undertow. For 10s the field floods: every Undertow, stun and slam delay lasts 50% longer, and the Rift Ward, its explosion and Rift Bolts are 20% weaker (a ward already up loses 20% of what\'s left).' } },

      // ---- Roster expansion (MOVESETS.md). Four upgradeable tiers like everyone else; each ultimate carries a
      // secondary passive (shown in the ultimate's tooltip, not a fifth slot). Every number is a tuning default.
      { id: 'wickett', name: 'Wickett', label: 'Lantern Healer', role: 'Healer', special: 'Lightkeeper', tone: 'weird', rows: ['back'],
        main: 'int', dmg: 'magic', aspd: 1.3,
        core: { str: 15, agi: 10, int: 38 },
        base: { hp: 520, patk: 0, matk: 8, armor: 24, mdef: 80, apen: 0, mpen: 0, dodge: 0, crit: 10 },
        gray: { name: 'Lantern Spark', text: 'A modest lantern-light bolt. 0.8x magic.', mult: 0.8 },
        green: { key: 'warmglow', name: 'Warm Glow', cd: 8, mult: 1, hold: 4,
          text: 'Heals the ally with the lowest HP % for 1x Magic attack. Waits for someone under 80%.' },
        blue: { key: 'beaconward', name: 'Beacon Ward', cd: 16, pct: 0.08, secs: 4,
          text: 'Shields the lowest-HP back-row ally for 8% of Wickett\'s max HP (4s). No one in the back row: the lowest-HP ally.' },
        ult: { key: 'light', name: 'Keep the Light', secs: 5, pct: 0.2,
          text: 'Marks the ally with the lowest HP % for 5s. After the next enemy hit that actually takes HP from them, heals them for 20% of their max HP if they survived. No heal on a lethal or fully absorbed hit. Cast it before the blow.' },
        passive: { key: 'sparewick', name: 'Spare Wick', pct: 0.05,
          text: 'Once per battle: if Keep the Light runs out unused and its target is alive, they are soothed for 5% of max HP.' } },
      { id: 'dockjaw', name: 'Dockjaw', label: 'Hatch Tank', role: 'Tank', special: 'Interceptor', tone: 'weird', rows: ['front'],
        main: 'str', dmg: 'phys', aspd: 1.5,
        core: { str: 36, agi: 18, int: 10 },
        base: { hp: 1700, patk: 12, matk: 0, armor: 290, mdef: 120, apen: 0, mpen: 0, dodge: 0, crit: 10 },
        gray: { name: 'Crate Cracker', text: 'One big claw hit. 1x physical.' },
        green: { key: 'braceup', name: 'Brace Up', cd: 8, up: 0.15, secs: 4, text: '+15% Armor for 4s.' },
        blue: { key: 'hatchslam', name: 'Hatch Slam', cd: 16, mult: 0.9, weaken: 0.1,
          text: '0.9x physical on his target. Its next attack deals 10% less.' },
        ult: { key: 'hatch', name: 'Hatch Guard', secs: 4, taken: 0.8, rows: ['back'],
          text: 'For 4s, the first single-target enemy hit aimed at a back-row ally hits Dockjaw instead, through his defenses, at 80% damage. Area hits and burns don\'t count, and a weak hit can spend it before the big one.' },
        passive: { key: 'hardshell', name: 'Hard Shell', physCut: 0.1,
          text: 'While a Hatch Guard charge is waiting, he takes 10% less physical damage. Ends when the charge is used or runs out.' } },
      { id: 'alice', name: 'Alice', label: 'String Disruptor', role: 'Disruptor', special: 'Puppeteer', tone: 'dark', rows: ['middle'],
        main: 'int', dmg: 'magic', aspd: 1.3,
        core: { str: 14, agi: 18, int: 44 },
        base: { hp: 560, patk: 0, matk: 28, armor: 20, mdef: 66, apen: 0, mpen: 20, dodge: 60, crit: 10 },
        gray: { name: 'Snip', text: 'A red thread snaps at the target. 0.9x magic.', mult: 0.9 },
        green: { key: 'tangledthread', name: 'Tangled Thread', cd: 8, down: 0.12, secs: 4,
          text: 'Her target loses 12% Magic defense for 4s (Armor untouched). Doesn\'t stack with itself.' },
        blue: { key: 'curtaincall', name: 'Curtain Call', cd: 16, mult: 0.85, delay: 0.5, secs: 4,
          text: '0.85x magic on her target. Unless it can\'t be controlled, its next basic attack within 4s comes 0.5s late (once; not with Loose Thread).' },
        ult: { key: 'strings', name: 'Pull the Strings', secs: 5, mult: 0.6,
          text: 'Marks the enemy with the strongest basic attack for 5s (not bosses). Its next single-target basic attack hits the nearest other enemy instead, at 60% damage, and your hero takes none. Needs a valid target, or no energy is spent.' },
        passive: { key: 'loosethread', name: 'Loose Thread', slow: 0.15, secs: 3,
          text: 'After a redirect, the marked enemy\'s next basic attack winds up 15% slower (that one attack, within 3s).' } },
    ],

    // How core stats turn into the rest. Damage taken = raw x K / (K + defense), so 600 defense halves it.
    statRules: { hpPerStr: 40, armorPerAgi: 1, mdefPerInt: 1, atkPerMain: 2, penPerMain: 0.5, defenseK: 600, dodgeK: 1000, dodgeCap: 0.4 },
    // Display order for the stat sheet
    statList: [
      ['int', 'Intelligence'], ['agi', 'Agility'], ['str', 'Strength'], ['hp', 'Health'],
      ['patk', 'Physical attack'], ['matk', 'Magic attack'], ['armor', 'Armor'], ['mdef', 'Magic defense'],
      ['apen', 'Armor penetration'], ['mpen', 'Magic penetration'], ['dodge', 'Dodge'], ['crit', 'Crit hit chance'],
    ],

    pals: [
      // growth: added to the passive per Pal level above 1 (Pal Training Marks, see training.pal). Triggers don't grow.
      { id: 'guard', name: 'Henry', label: 'Guard Pal', hpBonus: 0.08, energyBonus: 0, growth: { hpBonus: 0.005 },
        passive: '+8% max HP for the whole team.',
        trigger: 'The first time any ally drops under 30% HP, it shields them for 25% of their max HP.' },
      { id: 'spark', name: 'Sparks', label: 'Spark Pal', hpBonus: 0, energyBonus: 0.10, growth: { energyBonus: 0.005 },
        passive: '+10% energy gain for the whole team.',
        trigger: 'When Rift Ward goes up, every hero gets +20 energy.' },
      // Bonded Pals (MOVESETS.md): no team passive, one once-per-battle effect on the hero they're bonded to.
      // bond.kind names the engine hook. No growth: Pal levels have nothing to grow, so training is closed for them.
      { id: 'jakob', name: 'Jakob', label: 'Ember Pal', hpBonus: 0, energyBonus: 0, bond: { kind: 'pounce', bonus: 0.12 },
        passive: 'No team passive. Bonds with one hero.',
        trigger: 'Ember Pounce: once per battle, the bonded hero\'s first hit that does damage deals +12%.' },
      { id: 'sizzle', name: 'Sizzle', label: 'Bubble Pal', hpBonus: 0, energyBonus: 0, bond: { kind: 'bubble', pct: 0.3, cap: 0.08 },
        passive: 'No team passive. Bonds with one hero.',
        trigger: 'Bubble Guard: once per battle, absorbs 30% of the first enemy magic hit that would reach the bonded hero\'s HP (up to 8% of their max HP).' },
    ],

    boss: {
      id: 'rift', name: 'Riftlord Krylex', label: 'Rift Boss',
      hp: 20000, patk: 270, matk: 360, armor: 150, mdef: 150, aspd: 1.2, // Claw = physical basic attack
      ward: { times: [10, 28], amount: 4200, duration: 4, staggerSecs: 4, staggerVuln: 0.5,
        blastDmg: 1100, burnDps: 60, burnSecs: 4 }, // blast is magic
      mark: { times: [18, 36], windup: 2.5, slamDmg: 1600 }, // physical, can't be dodged
      enrage: { at: 45, atkPerSec: 0.1 },
      bolt: { first: 6, every: 8, mult: 1, targets: 1 }, // Rift Bolt: magic, Magic attack x mult, hits random back-row heroes
      // Difficulty tiers. Beat one to unlock the next. hp scales HP and ward size; dmg scales every hit;
      // def is added to Armor and Magic defense. Anything else listed overrides that mechanic. xp multiplies XP.
      tiers: [
        { name: 'I', hp: 1, dmg: 1, def: 0, xp: 1, twist: 'The original fight.' },
        { name: 'II', hp: 1.23, dmg: 1.05, def: 60, xp: 1.5, twist: 'Rift Bolt hits two heroes.', bolt: { targets: 2 } },
        { name: 'III', hp: 1.55, dmg: 1.31, def: 140, xp: 2, twist: 'Rift Ward only lasts 3.5s.', ward: { duration: 3.5 } },
        { name: 'IV', hp: 2, dmg: 1.7, def: 240, xp: 2.5, twist: 'Crushing Slam winds up in 2s. Rift Bolt hits two.', mark: { windup: 2 }, bolt: { targets: 2 } },
        { name: 'V', hp: 2.83, dmg: 2.41, def: 360, xp: 3, twist: 'Ward lasts 3.5s, slam winds up in 2s, bolts hit three, enrage at 40s.',
          ward: { duration: 3.5 }, mark: { windup: 2 }, bolt: { targets: 3 }, enrage: { at: 40 } },
      ],
    },

    rules: {
      squadSize: 5, rowCap: 2, rows: ['front', 'middle', 'back'],
      energyPerAttack: 15, energyPerHpLost: 80,
      critChance: 0.1, critMult: 1.5, variance: 0.1,
      maxFightSecs: 120,
      autoHold: 1, // smart Auto fires a damage ult early if it expects to recharge before the next ward (x this factor)
      autoSkill: 'basic', // Auto button: 'basic' fires every ult the moment it's ready; 'smart' holds some for the ward or mark
    },

    // Ult numbers the engine reads directly (the rest are in each hero's ult text for now).
    // Undertow (Mishi): boss stunned for stun seconds, then for secs takes +magicVuln magic damage and -physDown physical.
    tuning: { hexVuln: 0.35, hexSecs: 6, undertow: { stun: 0.3, secs: 3, magicVuln: 0.3, physDown: 0.3 } },

    // Skill levels: every ability (gray, green, blue, ult) levels up separately with skill points.
    // Points come back over time: perDay per day, banked up to cap. Each level costs costPerLevel.
    // powerPerLevel: damage, healing and shields per level. buffPerLevel: buffs, debuffs, energy and timings per level.
    skills: { max: 100, perDay: 24, cap: 24, startPoints: 24, costPerLevel: 1, powerPerLevel: 0.02, buffPerLevel: 0.01,
      caps: { weaken: 0.9, shred: 0.6, hexVuln: 1, underVuln: 0.5, slow: 0.4, tideWeaker: 0.3, tideLonger: 0.75 } },

    // Gear: six slots around each hero. Fill all six to Prestige: the hero's Prestige tier (portrait border) goes up one,
    // the slots empty, and the next set is a rarer tier with bigger bonuses. Prestige is gear only: it never touches Soul
    // Stars (src/soulforge.js), and Soul Stars never change it. Every piece is class gear (class-gear-art.json) from Story and limited Merchant stock:
    // Story missions drop it; the Merchant's Quartermaster re-sells a few Common/Uncommon pieces those cleared missions already
    // drop, for earned Gold, one a day (src/merchant.js). Never crafted or paid by quests; standalone Rift fights pay XP only.
    gear: {
      maxPrestige: 6,
      prestigeBonus: 0.1, // every Prestige tier above Common: all stats +10% (more than a full set adds, so Prestige is always a step up)
      rarity: [ // index = Prestige tier - 1 (also the item tier: a tier-3 piece is Rare and fits a Rare-Prestige hero)
        { name: 'Common', color: '#b8b8c0' }, { name: 'Uncommon', color: '#4ac23a' }, { name: 'Rare', color: '#3a8af0' },
        { name: 'Epic', color: '#c05af0' }, { name: 'Legendary', color: '#ff9a2a' }, { name: 'Mythic', color: '#ff3a4a' },
      ],
      // pct: +this x Prestige tier of the stat. add: flat + this x tier. atk = the hero's own attack stat.
      slots: [
        { id: 'weapon', name: 'Weapon', icon: '⚔', side: 'left', stat: 'atk', pct: 0.04 },
        { id: 'helm', name: 'Helm', icon: '⛑', side: 'left', stat: 'hp', pct: 0.04 },
        { id: 'armor', name: 'Armor', icon: '🛡', side: 'left', stat: 'armor', pct: 0.05 },
        { id: 'charm', name: 'Charm', icon: '🔮', side: 'right', stat: 'mdef', pct: 0.05 },
        { id: 'gloves', name: 'Gloves', icon: '🧤', side: 'right', stat: 'crit', add: 1.5 },
        { id: 'boots', name: 'Boots', icon: '🥾', side: 'right', stat: 'dodge', add: 30 },
      ],
    },
    // Training Marks (Quest rewards; names and icons in class-gear-art.json). Provisional numbers, edit freely.
    // costs[L] = marks to go from level L to L+1 (index 0 unused). Hero levels use the normal XP path and stop at
    // levels.max; Pal levels stop at pal.max. Nothing else spends marks and nothing but Quest claims grants them.
    training: {
      hero: { costs: [0, 1, 1, 2, 2, 3, 3, 4, 4, 5] },
      pal: { max: 10, costs: [0, 1, 1, 1, 2, 2, 2, 3, 3, 3] },
    },
    levels: {
      max: 10, statPerLevel: 0.03, xpWin: 100, xpLoss: 40, // statPerLevel: every stat +3% per level
      xpToNext(level) { return 60 + 40 * level; },
    },

    // ---- Player profile: cosmetic only (name, avatar, frame). Never touches stats, energy, unlocks or rewards.
    // hole: the frame's transparent centre as a share of its width (the portrait is drawn a little larger, under it).
    profile: {
      defaultName: 'Chubbyjedi', defaultFrame: 'town-forged', nameMax: 24,
      frames: [
        { id: 'town-forged', name: 'Town-Forged', art: 'assets/profile/frame-town-forged.webp', hole: 0.72 },
        { id: 'riftglass', name: 'Riftglass', art: 'assets/profile/frame-riftglass.webp', hole: 0.66 },
        { id: 'trail-laurels', name: 'Trail Laurels', art: 'assets/profile/frame-trail-laurels.webp', hole: 0.66 },
      ],
    },

    // ---- Story Mode (src/campaign.js). Every number here is a provisional v1 value: edit freely. ----
    campaign: {
      chapters: 20, missions: 45,
      bossAt: { 15: 'mini1', 30: 'mini2', 45: 'lord' }, // every other mission is a regular fight
      // Cost to try (manual run or each Auto Finish run): a regular fight costs base + floor((chapter-1)/everyChapters);
      // mini-bosses and the Rift Lord cost exactly bossMult x the regular cost of their chapter. Ch1 5/10/10, ch20 9/18/18.
      energy: { start: 50, cap: 500, regenMs: 180000, cost: { base: 5, everyChapters: 4, bossMult: 2 },
        // Full Refill: an explicit refill that fills Energy to the cap (never a fixed small amount). Earned Gold only,
        // once per UTC day, separate from the Merchant's daily Energy limit. Regen, rewards and Merchant offers are unchanged.
        fullRefill: { currency: 'gold', price: 1000, perDay: 1 } },
      starsByDeaths: [3, 2, 1], // index = distinct heroes who fell in a won run (last entry covers more); a loss is 0
      // Gold per win (also per Auto Finish run): base + perChapter*(chapter-1) + perStep*floor((mission-1)/everyMissions),
      // x bossMult on missions 15/30/45. A first clear pays firstClearMult x that again, once. Losses pay no gold.
      // Mission loot: which class items ('<class>:<slot>:<tier>') a Story win can drop. Each gear piece the win rolls (the
      // existing whole + fractional counts in rewards) is one pick from three weighted slots; the item tier comes from the
      // chapter band. One resolver (campaign.lootOf) feeds the panel, played wins and Auto Finish. Tunable.
      loot: {
        bands: [{ lastChapter: 4, tier: 1 }, { lastChapter: 8, tier: 2 }, { lastChapter: 12, tier: 3 },
          { lastChapter: 16, tier: 4 }, { lastChapter: 19, tier: 5 }, { lastChapter: 20, tier: 6 }],
        slots: ['weapon', 'helm', 'armor', 'charm', 'gloves', 'boots'],
        // Class gear: table t = (mission - 1 + chapterShift x (chapter - 1)) mod 14 is class floor(t / 2) (class-gear-art.json
        // order) and slot group t mod 2; within a group the 50/30/20 weights rotate every 14 missions and every chapter.
        groups: [[0, 2, 4], [1, 3, 5]], // weapon/armor/gloves, helm/charm/boots
        chapterShift: 3,
        weights: [50, 30, 20],
        overrides: {}, // 'chNN-mNN': { tier, picks: [[classId, slot, weight], ...] } for missions that need a hand-set table
        // (the variety pack's expedition/riftforged slot pictures are superseded by class gear art and no longer shown)
      },
      sweepMax: 50, // Auto Finish: most runs one batch (Max) settles at once
      gold: { base: 25, perChapter: 20, perStep: 2, everyMissions: 5, bossMult: 2, firstClearMult: 1 },
      // Rewards reuse hero XP and the gear drop rules. 'repeat' is paid on every win (and per sweep run);
      // 'first' is paid once, on the first win of that mission, on top of repeat. Never paid by a sweep.
      // drops: whole part = guaranteed gear pieces, fraction = chance of one more ("possible loot"). Gold is above.
      rewards: {
        repeat: { normal: { xp: 6, drops: 0.3 }, mini1: { xp: 15, drops: 1 }, mini2: { xp: 15, drops: 1 }, lord: { xp: 25, drops: 2 } },
        first: { normal: { xp: 10, drops: 0 }, mini1: { xp: 40, drops: 1 }, mini2: { xp: 40, drops: 1 }, lord: { xp: 80, drops: 3 } },
        loss: { xp: 4 },
      },
      // Difficulty: chapter c uses scale = 1 + perChapter*(c-1); inside a chapter each mission adds perMission.
      // hp/dmg multiply the template; def adds to Armor and Magic defense.
      curve: { hp: { perChapter: 0.11, perMission: 0.012 }, dmg: { perChapter: 0.085, perMission: 0.008 }, def: { perChapter: 14, perMission: 0.6 } },
      // Encounter templates: multipliers on the Krylex stat block plus which of the existing mechanics run.
      // A mechanic with no times / first: never is switched off. Names are placeholders, not story characters.
      // ---- Three waves, one run (Phase 2). Every mission is exactly 3 waves fought in order with no healing between.
      // Regular enemies: stats are unit x role multiplier x the chapter/mission curve above x the wave's step.
      // Art ids match assets/story/story-phase2-art.json. All of this is provisional v1 tuning.
      waves: {
        waveSecs: 75, transitionSecs: 2, // per-wave time limit; pause between waves (skippable)
        unit: { hp: 1700, atk: 180, def: 60 },
        waveStep: [0.85, 1, 1.1], // opening, tougher second wave, finale
        enrage: { at: 40, atkPerSec: 0.06 }, // regular enemies, counted from the start of their wave
        roster: {
          mossguard: { name: 'Mossguard', hp: 1.8, atk: 0.6, aspd: 1.7, dmg: 'phys', targets: 'front', def: 1.6 },
          'thorn-hound': { name: 'Thorn Hound', hp: 0.9, atk: 0.85, aspd: 1.0, dmg: 'phys', targets: 'front', def: 0.8 },
          'rift-scribe': { name: 'Rift Scribe', hp: 0.7, atk: 1.0, aspd: 1.8, dmg: 'magic', targets: 'back', def: 0.8 },
          shardbow: { name: 'Shardbow', hp: 0.7, atk: 0.9, aspd: 1.4, dmg: 'phys', targets: 'back', def: 0.7 },
          'chain-wisp': { name: 'Chain Wisp', hp: 0.75, atk: 0.6, aspd: 1.6, dmg: 'magic', targets: 'back', def: 0.9, bolt: { first: 5, every: 9, mult: 0.7, targets: 2 } },
          'lantern-imp': { name: 'Lantern Imp', hp: 0.7, atk: 0.4, aspd: 1.8, dmg: 'magic', targets: 'back', def: 0.8, heal: { every: 7, pct: 0.12 } },
          // Regional enemies (assets/story/variety). `ability` is the shipped behaviour in plain words, built only from
          // fields the engine runs: targets (front / back / lowest), bolt, heal, guard (a breakable shield), mark (a
          // telegraphed heavy hit, hit = x its attack). Proposed behaviours the engine can't do yet are listed in
          // docs/story-waves.md as not shipped, never shown as tooltips.
          'bramble-bulwark': { name: 'Bramble Bulwark', hp: 1.8, atk: 0.55, aspd: 1.8, dmg: 'phys', targets: 'front', def: 1.6,
            guard: { when: 'every', first: 6, every: 14, pct: 0.14, secs: 4 }, ability: 'Bark Brace: every 14s raises a guard that soaks hits for 4s.' },
          reedneedle: { name: 'Reedneedle', hp: 0.7, atk: 0.8, aspd: 1.5, dmg: 'phys', targets: 'back', def: 0.7,
            bolt: { first: 7, every: 10, mult: 0.35, targets: 2 }, ability: 'Volley: shoots the back row; every 10s darts two back-row heroes.' },
          'spore-mender': { name: 'Spore Mender', hp: 0.75, atk: 0.4, aspd: 1.8, dmg: 'magic', targets: 'back', def: 0.8,
            heal: { every: 7, pct: 0.1 }, ability: 'Mend: every 7s heals its most hurt ally for 10%.' },
          'bog-mouth': { name: 'Bog Mouth', hp: 1.2, atk: 1.15, aspd: 2.5, dmg: 'phys', targets: 'front', def: 1.0, ability: 'Snap: slow, heavy bites on the front row.' },
          'drift-lantern': { name: 'Drift Lantern', hp: 0.75, atk: 0.8, aspd: 1.6, dmg: 'magic', targets: 'front', def: 0.9, ability: 'Douse: magic bursts on the front row.' },
          'mire-warden': { name: 'Mire Warden', hp: 1.8, atk: 0.6, aspd: 1.7, dmg: 'phys', targets: 'front', def: 1.5,
            guard: { when: 'half', pct: 0.2, secs: 5 }, ability: 'Stand Fast: below half HP, raises a guard for 5s.' },
          kilnback: { name: 'Kilnback', hp: 1.7, atk: 0.6, aspd: 1.7, dmg: 'phys', targets: 'front', def: 1.7,
            guard: { when: 'start', pct: 0.35, secs: 9 }, ability: 'Banked Heat: starts the wave behind a guard that fades after 9s.' },
          rivetspark: { name: 'Rivetspark', hp: 0.7, atk: 1.25, aspd: 2.2, dmg: 'phys', targets: 'back', def: 0.7, ability: 'Hot Rivet: slow, hard shots at the back row.' },
          'clinker-jack': { name: 'Clinker Jack', hp: 1.1, atk: 0.9, aspd: 1.5, dmg: 'phys', targets: 'front', def: 1.0,
            mark: { times: [9, 26], windup: 2.5, hit: 2.6 }, ability: 'Flare Leap: marks a back-row hero, then leaps on them 2.5s later. Taunt or shield it.' },
          'brine-bastion': { name: 'Brine Bastion', hp: 1.8, atk: 0.55, aspd: 1.8, dmg: 'phys', targets: 'front', def: 1.6,
            guard: { when: 'every', first: 8, every: 16, pct: 0.2, secs: 5 }, ability: 'Breakwater: every 16s raises a guard that soaks hits for 5s.' },
          'kelp-caller': { name: 'Kelp Caller', hp: 0.75, atk: 0.4, aspd: 1.9, dmg: 'magic', targets: 'back', def: 0.8,
            heal: { every: 9, pct: 0.16 }, ability: 'Pearl Chant: every 9s heals its most hurt ally for 16%.' },
          'undertow-ray': { name: 'Undertow Ray', hp: 0.8, atk: 0.85, aspd: 1.6, dmg: 'magic', targets: 'back', def: 0.8, ability: 'Undertow: magic strikes on the back row.' },
          'chain-kite': { name: 'Chain Kite', hp: 0.7, atk: 0.7, aspd: 1.5, dmg: 'phys', targets: 'back', def: 0.7,
            bolt: { first: 7, every: 10, mult: 1.1, targets: 1 }, ability: 'Downburst: every 10s a heavy strike on one back-row hero.' },
          cloudhorn: { name: 'Cloudhorn', hp: 1.7, atk: 0.6, aspd: 1.7, dmg: 'phys', targets: 'front', def: 1.5,
            guard: { when: 'every', first: 5, every: 12, pct: 0.18, secs: 3 }, ability: 'Gust Guard: every 12s a short guard (3s). Hold burst until it drops.' },
          'thunder-herald': { name: 'Thunder Herald', hp: 0.75, atk: 0.6, aspd: 1.7, dmg: 'magic', targets: 'back', def: 0.9,
            bolt: { first: 5, every: 9, mult: 0.7, targets: 2 }, ability: 'Static Mark: every 9s bolts two back-row heroes.' },
          rimeshell: { name: 'Rimeshell', hp: 1.8, atk: 0.6, aspd: 1.7, dmg: 'phys', targets: 'front', def: 1.6,
            guard: { when: 'half', pct: 0.3, secs: 6 }, ability: 'Ice Plating: below half HP, raises a guard for 6s.' },
          driftfang: { name: 'Driftfang', hp: 0.9, atk: 0.8, aspd: 1.1, dmg: 'phys', targets: 'front', def: 0.8,
            mark: { times: [7, 22], windup: 2, hit: 2.2 }, ability: 'Pounce: marks a back-row hero and lunges 2s later. Taunt or shield it.' },
          'pale-glass': { name: 'Pale Glass', hp: 0.7, atk: 0.95, aspd: 1.8, dmg: 'magic', targets: 'lowest', def: 0.8, ability: 'Cold Refraction: always hits the hero with the lowest HP.' },
          bellbone: { name: 'Bellbone', hp: 1.3, atk: 1.5, aspd: 2.7, dmg: 'phys', targets: 'front', def: 1.1, ability: 'Clapper: very slow, very heavy hits on the front row.' },
          'wax-scribe': { name: 'Wax Scribe', hp: 0.75, atk: 0.4, aspd: 1.9, dmg: 'magic', targets: 'back', def: 0.8,
            guard: { when: 'every', first: 6, every: 10, pct: 0.15, secs: 5, ally: true }, ability: 'Wax Seal: every 10s shields its most hurt ally for 5s.' },
          dialkeeper: { name: 'Dialkeeper', hp: 0.8, atk: 0.6, aspd: 1.7, dmg: 'magic', targets: 'back', def: 0.9,
            bolt: { first: 8, every: 11, mult: 0.8, targets: 1 }, ability: 'Missed Beat: every 11s a timed bolt at one back-row hero.' },
          'null-shell': { name: 'Null Shell', hp: 1.7, atk: 0.6, aspd: 1.7, dmg: 'phys', targets: 'front', def: 1.6,
            guard: { when: 'every', first: 4, every: 15, pct: 0.25, secs: 5 }, ability: 'Null Shield: every 15s a breakable barrier for 5s.' },
          'prism-leech': { name: 'Prism Leech', hp: 0.7, atk: 1.05, aspd: 1.8, dmg: 'magic', targets: 'back', def: 0.8, ability: 'Prism Pulse: strong magic hits on the back row.' },
          'threshold-weaver': { name: 'Threshold Weaver', hp: 0.8, atk: 0.5, aspd: 1.8, dmg: 'magic', targets: 'back', def: 0.9,
            bolt: { first: 7, every: 10, mult: 0.45, targets: 3 }, ability: 'Fracture Line: every 10s a bolt through three heroes from the back.' },
        },
        // Regional families. Each chapter uses one (story art: campaign-variety.json chapterFamily). Templates below use
        // role tokens: T = the family's frontline, D / E = its two damage dealers (the same one if it has only one),
        // S = its support, b1 b2 b3 = base enemies (mossguard, thorn-hound, shardbow). An escort family lends its D to a
        // late-chapter wave now and then. support counts toward the one-healer-per-wave rule when it heals or shields.
        families: {
          bloom: { name: 'Briarwild', T: 'bramble-bulwark', D: 'reedneedle', E: 'thorn-hound', S: 'spore-mender', escort: 'storm' },
          mire: { name: 'Lantern Marsh', T: 'mire-warden', D: 'bog-mouth', E: 'shardbow', S: 'drift-lantern', escort: 'tide' },
          forge: { name: 'Cinderworks', T: 'kilnback', D: 'rivetspark', E: 'clinker-jack', S: 'lantern-imp', escort: 'crypt' },
          tide: { name: 'Tidebound', T: 'brine-bastion', D: 'undertow-ray', E: 'thorn-hound', S: 'kelp-caller', escort: 'mire' },
          storm: { name: 'Highwind', T: 'cloudhorn', D: 'chain-kite', E: 'thunder-herald', S: 'lantern-imp', escort: 'forge' },
          frost: { name: 'Rimeglass', T: 'rimeshell', D: 'driftfang', E: 'pale-glass', S: 'chain-wisp', escort: 'rift' },
          crypt: { name: 'Clockcrypt', T: 'bellbone', D: 'dialkeeper', E: 'rift-scribe', S: 'wax-scribe', escort: 'frost' },
          rift: { name: 'Riftborn', T: 'null-shell', D: 'prism-leech', E: 'threshold-weaver', S: 'lantern-imp', escort: 'bloom' },
        },
        chapterFamily: ['bloom', 'bloom', 'forge', 'tide', 'mire', 'storm', 'storm', 'crypt', 'forge', 'frost',
          'tide', 'bloom', 'tide', 'storm', 'forge', 'frost', 'crypt', 'rift', 'rift', 'rift'],
        templates: { // per kind: several authored wave sets; a mission picks one by its id (and leg), so it never changes
          normal: [
            [['T'], ['T', 'D'], ['T', 'E', 'S']],
            [['D', 'b2'], ['T', 'S', 'E'], ['T', 'D', 'E']],
            [['T', 'b1'], ['D', 'E', 'S'], ['T', 'T', 'D']],
            [['b2', 'E'], ['T', 'D', 'b3'], ['T', 'D', 'S']],
            [['E', 'b1'], ['T', 'E', 'b3'], ['b1', 'D', 'S']],
          ],
          mini1: [[['T', 'D'], ['T', 'S', 'E'], ['T', 'BOSS', 'D']], [['b2', 'E'], ['T', 'D', 'S'], ['T', 'BOSS', 'E']]],
          mini2: [[['T', 'E'], ['D', 'E', 'b2'], ['T', 'BOSS', 'D']], [['D', 'b1'], ['T', 'E', 'S'], ['b1', 'BOSS', 'E']]],
          lord: [[['T', 'D'], ['T', 'E', 'S'], ['T', 'BOSS', 'S']], [['T', 'E'], ['D', 'E', 'S'], ['T', 'BOSS', 'D']]],
        },
        escort: { fromChapter: 13, every: 3 }, // late chapters: 1 normal mission in 3 adds the escort family's D to wave 2
        earlyCalm: 5, // chapters 1-5: at most one bolt-caster (crowd pressure) per wave
        // The named boss in wave 3 of missions 15 / 30 / 45: the Krylex-scale stat block from `templates` below,
        // with hp x bossHp (the adds and two earlier waves take the rest of the fight).
        bosses: { mini1: { id: 'briar-gatekeeper', name: 'Briar Gatekeeper', bossHp: 0.7 },
          mini2: { id: 'shardblade', name: 'Shardblade', bossHp: 0.7 },
          lord: { id: 'krylex', name: 'Riftlord Krylex', bossHp: 0.65 } },
        // One Rift Lord per chapter (mission 45), in chapter order. `art` is an enemy id from story-phase2-art.json:
        // every lord but the last borrows Krylex's art as a placeholder until its own art exists. Names are provisional.
        lords: [
          { id: 'thornwail', name: 'Thornwail, the Drowned Bell', art: 'krylex' },
          { id: 'sallowmere', name: 'Sallowmere the Rootwalker', art: 'krylex' },
          { id: 'gravax', name: 'Gravax Seam-Splitter', art: 'krylex' },
          { id: 'sluice-korr', name: 'Korr of the Sluice', art: 'krylex' },
          { id: 'wickmother', name: 'Wickmother Ossa', art: 'krylex' },
          { id: 'siltrex', name: 'Siltrex, the Glass Gale', art: 'krylex' },
          { id: 'brontal', name: 'Brontal Stormstrider', art: 'krylex' },
          { id: 'tolling-knight', name: 'The Tolling Knight', art: 'krylex' },
          { id: 'vosk', name: 'Cinderline Vosk', art: 'krylex' },
          { id: 'rimehollow', name: 'The Rimehollow Queen', art: 'krylex' },
          { id: 'abbot-brine', name: 'Abbot Brine', art: 'krylex' },
          { id: 'pallix', name: 'Mycelord Pallix', art: 'krylex' },
          { id: 'zeth', name: 'Orrery-King Zeth', art: 'krylex' },
          { id: 'halvos', name: 'Halvos Linkbreaker', art: 'krylex' },
          { id: 'ember-grafter', name: 'The Ember Grafter', art: 'krylex' },
          { id: 'saline-twin', name: 'Saline, Twice Reflected', art: 'krylex' },
          { id: 'ticking-marrow', name: 'Ticking Marrow', art: 'krylex' },
          { id: 'ilvra', name: 'Ilvra Cometheart', art: 'krylex' },
          { id: 'castellan-riven', name: 'Castellan Riven', art: 'krylex' },
          { id: 'krylex', name: 'Riftlord Krylex', art: 'krylex' },
        ],
        // How many enemies a wave holds: [min, max] for waves 1, 2, 3, from chapter `from` on (the boss counts as one).
        // The count is fixed per mission (hash of the mission id). Chapter 1 missions 1-5 keep their fixed opening sets.
        sizes: [
          { from: 1, w: [[1, 2], [2, 3], [2, 3]] },
          { from: 3, w: [[1, 3], [2, 3], [3, 4]] },
          { from: 7, w: [[2, 3], [2, 4], [3, 5]] },
          { from: 13, w: [[2, 4], [3, 5], [3, 5]] },
        ],
        // Extra enemies when a wave is bigger than its template (at most one Lantern Imp per wave)
        fill: ['thorn-hound', 'mossguard', 'shardbow', 'rift-scribe', 'thorn-hound', 'chain-wisp', 'lantern-imp'],
        // Wave sets (enemy ids; 'BOSS' = the named boss). Regular missions pick a set from a fixed hash of the mission id,
        // so a mission always has the same waves. 'opening' covers chapter 1 missions 1-5.
        sets: {
          opening: [[['thorn-hound'], ['mossguard', 'thorn-hound'], ['mossguard', 'shardbow']],
            [['mossguard'], ['thorn-hound', 'shardbow'], ['mossguard', 'rift-scribe']]],
          normal: [
            [['thorn-hound', 'mossguard'], ['mossguard', 'shardbow', 'rift-scribe'], ['mossguard', 'thorn-hound', 'lantern-imp']],
            [['mossguard', 'shardbow'], ['thorn-hound', 'thorn-hound', 'chain-wisp'], ['mossguard', 'rift-scribe', 'shardbow']],
            [['thorn-hound', 'thorn-hound'], ['mossguard', 'chain-wisp', 'shardbow'], ['mossguard', 'mossguard', 'rift-scribe']],
            [['mossguard', 'rift-scribe'], ['thorn-hound', 'shardbow', 'lantern-imp'], ['mossguard', 'thorn-hound', 'chain-wisp']],
          ],
          mini1: [[['thorn-hound', 'mossguard'], ['mossguard', 'lantern-imp', 'chain-wisp'], ['mossguard', 'BOSS', 'shardbow']]],
          mini2: [[['mossguard', 'shardbow'], ['thorn-hound', 'rift-scribe', 'thorn-hound'], ['thorn-hound', 'BOSS', 'rift-scribe']]],
          lord: [[['mossguard', 'thorn-hound'], ['mossguard', 'chain-wisp', 'lantern-imp'], ['mossguard', 'BOSS', 'lantern-imp']]],
        },
      },
      templates: {
        normal: { label: 'Rift skirmish', hp: 0.4, dmg: 0.62, aspd: 1.2, ward: { times: [] }, mark: { times: [] },
          bolt: { first: 9, every: 11, mult: 0.8, targets: 1 }, enrage: { at: 50, atkPerSec: 0.08 },
          twist: 'A straight fight: claws and the odd Rift Bolt.' },
        mini1: { label: 'Ward Keeper', hp: 0.8, dmg: 0.9, aspd: 1.2, ward: { times: [8, 22], amountMult: 1.25, duration: 4 }, mark: { times: [] },
          bolt: { first: 7, every: 9, mult: 0.9, targets: 1 }, enrage: { at: 45, atkPerSec: 0.1 },
          twist: 'Checkpoint: raises a Rift Ward twice. Save damage ults to break it.' },
        mini2: { label: 'Slam Brute', hp: 0.8, dmg: 0.95, aspd: 1.3, ward: { times: [] }, mark: { times: [9, 19, 29], windup: 2, slamMult: 0.85 },
          bolt: { first: 6, every: 8, mult: 0.9, targets: 1 }, enrage: { at: 45, atkPerSec: 0.1 },
          twist: 'Checkpoint: three Crushing Slams. Shield or taunt before each lands.' },
        lord: { label: 'Rift Lord', hp: 0.72, dmg: 0.82, aspd: 1.2, ward: { times: [10, 28], amountMult: 0.7 }, mark: { times: [18, 36] },
          bolt: { first: 6, every: 8, mult: 1, targets: 1 }, enrage: { at: 45, atkPerSec: 0.1 },
          twist: 'Chapter finale: Rift Wards, Crushing Slams and Rift Bolts together.' },
      },
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.HU_DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
