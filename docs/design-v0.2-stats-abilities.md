# Heros Unite v0.2 pitch: stats + 4 abilities

Status: **approved and built** (Dec 2026). Mike's calls: all four abilities are automatic except the ult; add Armor penetration, Dodge and Crit hit chance (12 stats total); I name the abilities and he renames what he doesn't like. Final tuned numbers live in `src/data.js` and the README, not here. Below is the original pitch.

Changes from the pitch while building:
- Main stat feeds whichever damage type the hero deals (Paladin Jay: Strength into Magic attack).
- Agility mains also get +0.5 Armor penetration, matching Intelligence mains and Magic penetration.
- Dodge works against physical hits only: chance = Dodge / (Dodge + 1000), max 40%.
- Guston's Unblinking cuts both Armor and Magic defense by 25%, so physical teams benefit too.
- Kissamee's Pond Blessing heals 18% (was 25%); her basic-attack heal is 0.2x (was 0.5x).
- Boss: 20,000 HP, 270 physical / 360 magic attack, ward 4,200. Bigger wards made smart Auto lose to mashing, so the ward stays breakable and the boss got tougher elsewhere.
- Skill levels (upgrading each ability separately) are not in yet. Abilities already grow with hero level through the stats they scale from.

## 1. Stats

Every hero shows the same 9 stats, in this order:

| Stat | What it does |
|---|---|
| Intelligence | Core stat. +1 Magic defense per point. If it's the hero's main stat: +2 Magic attack and +0.5 Magic penetration per point |
| Agility | Core stat. +1 Armor per point. If it's the hero's main stat: +2 Physical attack per point |
| Strength | Core stat. +40 Health per point. If it's the hero's main stat: +2 to whichever attack the hero uses |
| Health | Hit points |
| Physical attack | Power of physical abilities |
| Magic attack | Power of magic abilities |
| Armor | Cuts physical damage taken |
| Magic defense | Cuts magic damage taken |
| Magic penetration | Ignores that much of the target's Magic defense |

**Rules**

- Each hero has one **main stat** (Str, Agi or Int) and one **damage type** (physical or magic). Usually they match, but not always: Paladin Jay is a Strength tank who hits with magic.
- Damage taken = raw damage × 600 / (600 + defense). Defense is Armor for physical hits. For magic hits it's Magic defense minus the attacker's Magic penetration, never below 0.
  - So 600 defense halves damage and 1,200 cuts it by two thirds. Defense keeps helping but tails off, so it can't make anyone immune.
- Levels raise the three core stats. Each hero has their own growth rate, and the derived stats follow from those.
- Gear (planned for later) adds to any of the 9 directly. That's why all 9 need to exist now.

**Hole in the list:** physical has no penetration stat. My fix is to keep your 9 stats and let some abilities shred or ignore Armor (Bowflex's blue skill below). The alternative is adding a 10th stat, "Armor penetration". I'd skip it: abilities that cut Armor give the Disruptor and Sharpshooter roles a job, while a 10th stat just adds a bigger number.

## 2. The boss needs both damage types

If Krylex only dealt physical damage, Magic defense would be a stat nobody cares about. So:

| Krylex attack | Type | Who it pressures |
|---|---|---|
| Claw (basic attack) | Physical | Front row |
| **Rift Bolt** (new: every ~8s, hits a random back-row hero) | Magic | Back row, which finally has something to fear |
| Crushing Slam (mark) | Physical | Marked hero |
| Ward Burst + burn | Magic | Everyone |

This gives the two tanks different jobs. Knight Reaver has heavy Armor and soaks the Claw and the Slam. Paladin Jay has heavy Magic defense, and his blue skill protects the team from the Ward Burst.

## 3. Four abilities per hero

| Tier | Colour | How it fires |
|---|---|---|
| Common | Gray | Basic attack, every swing (the animation you already have) |
| Uncommon | Green | Short cooldown, 5 to 8s. **Casts itself** |
| Rare | Blue | Medium cooldown, 14 to 18s. **Casts itself** |
| Ultimate | Purple | Energy. You time it, or Auto does |

**Recommendation:** green and blue always cast themselves, and only the ult is yours to time.

- Why: 5 heroes × 3 buttons is 15 things to watch in a 40-second fight. That's busywork, not strategy. The strategy moves to picking which kits go together.
- Tradeoff: you lose some manual skill ceiling. If it feels too passive after playing, a later toggle can let you hold a blue skill.

`×` means a multiple of the hero's attack for that damage type.

### Knight Reaver: Tank · Strength · Physical
- **Gray, Reaver Cleave:** 1.0× physical.
- **Green, Iron Hide (7s):** +30% Armor for 4s, +10 energy.
- **Blue, Skull Bash (16s):** 1.4× physical, and the boss's next attack deals 40% less.
- **Purple, Come and Get It:** unchanged.

### Paladin Jay: Tank · Strength · Magic
- **Gray, Shield Bash:** 0.9× magic.
- **Green, Hex Ward (8s):** shields the lowest-HP ally for 8% of Jay's max Health.
- **Blue, Sanctuary (18s):** all allies +25% Magic defense for 5s. Cast it right before a Ward Burst.
- **Purple, Hold the Line:** unchanged.

### Andy: Bruiser · Strength · Physical
- **Gray, Hammer Time:** 1.0× physical.
- **Green, Ringing Blow (6s):** 1.3× physical.
- **Blue, Temper (15s):** heals himself for 10% max Health, +20% Physical attack for 6s.
- **Purple, Drop the Anvil:** unchanged.

### Zora: Bruiser · Agility · Physical
- **Gray, Riposte:** 1.0× physical, +10% crit chance.
- **Green, Feint (5s):** her next 2 basic attacks always crit.
- **Blue, Pinning Lunge (14s):** 2.0× physical, +50% against the Rift Ward. Her job is breaking wards.
- **Purple, Thousand Cuts:** unchanged.

### Bowflex: Sharpshooter · Agility · Physical
- **Gray, Quiet Shot:** 1.0× physical.
- **Green, Split Arrow (6s):** 2 arrows at 0.7× each.
- **Blue, Rift Piercer (16s):** 1.8× physical that ignores 50% of Armor.
- **Purple, Night Volley:** unchanged.

### Guston: Disruptor · Intelligence · Magic
- **Gray, Stare:** 1.0× magic.
- **Green, Unblinking (8s):** boss −15% Magic defense for 6s. Stacks with his ult.
- **Blue, Blink of Doubt (18s):** if a Slam is winding up, it's delayed by 1.5s; otherwise the boss is stunned for 1s. This is real counterplay against the boss's big moves, which fits the Disruptor role.
- **Purple, Evil Eye:** unchanged.

### Kissamee: Healer · Intelligence · Magic
- **Gray, Lily Pad Toss:** 0.7× magic plus a small heal on the lowest-HP ally (what she does now).
- **Green, Ribbit Remedy (7s):** heals the lowest-HP ally for 1.5× magic.
- **Blue, Cleansing Rain (18s):** removes burn from everyone and heals all for 0.6×.
- **Purple, Pond Blessing:** unchanged.
- Her current healing gets split across the new skills rather than added on top. She's already the strongest hero.

### Goober: Support · Intelligence · Magic
- **Gray, Bonk:** 0.8× magic.
- **Green, Drumroll (6s):** +10 energy to the ally closest to READY.
- **Blue, Battle Rhythm (16s):** all allies +15% attack speed for 5s.
- **Purple, War Beat:** unchanged.

**Mage:** nobody yet. Guston is the closest, but his kit is about debuffs and interrupts, not raw magic damage. The first new hero you design should be a Mage: low Health, highest Magic attack, uses Magic penetration.

## 4. What it looks like

- **Picker info panel:** the 9-stat list (styled like your screenshot) plus 4 framed ability icons in gray, green, blue and purple. Hovering an icon shows what it does.
- **Battle cards:** two small cooldown rings (green and blue) on each portrait, so you can see Sanctuary is 2s away when the ward goes up.
- **Result screen:** the damage meter splits physical and magic damage, and the tips can point at stats ("Bolts took out your back row: Magic defense or Sanctuary would have helped").

## 5. Build order (each step is a separate push)

1. **Engine stats:** 9 stats, damage types, defense formula, boss Rift Bolt. Ults unchanged. Re-run the balance sim so the win rates land back where they are now.
2. **Green and blue abilities:** all 16, auto-cast. Update the smart Auto so it knows Sanctuary is coming. Run the sim again and nerf Kissamee.
3. **UI:** stat sheet, ability icons, cooldown rings, result-screen split.

## 6. Decisions needed

1. **Green and blue always cast themselves:** yes or no? (I recommend yes.)
2. **No Armor penetration stat:** OK to cover it with abilities instead?
3. **Ability names:** do you want to name them, like you did the heroes? Everything above is a placeholder.
