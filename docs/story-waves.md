# Story Mode: waves, stars, Energy and Auto Finish (Phase 2)

Status: v1 rules. Numbers live in `src/data.js` → `campaign` and are tuning, not final economy.

## Missions and waves

- 20 chapters × 45 missions, ids `ch01-m01` … `ch20-m45`. Missions 15 and 30 are checkpoints
  (mini-bosses), 45 is the chapter's Rift Lord. Map positions come from `assets/story/campaign-art.json`;
  battlefields, enemy art and mission-panel icons come from `assets/story/story-phase2-art.json`.
  Everything is looked up by id (chapter id, enemy id, icon key), never by display name or list position.
- Every mission is exactly 3 waves, fought in order in one battle (`campaign.encounter(mid)`).
  Waves come from a small set of reusable templates (`campaign.waves.sets`) chosen by a fixed hash of
  the mission id, so a mission always has the same waves. Stats scale by chapter and mission.
  These are templates, not 2,700 hand-balanced fights.
- Wave 1 is a steady opener (×0.85), wave 2 is tougher (×1.0), wave 3 is the finale (×1.1).
  On missions 15/30/45 the named boss is only in wave 3.
- Wave size varies: each wave's enemy count comes from a [min, max] band that grows with the chapter
  (`campaign.waves.sizes`, 1–2 early up to 3–5 late; the boss counts as one), fixed per mission. Extra enemies
  come from `waves.fill` (at most one Lantern Imp per wave). A wave keeps its template's stat budget, so five
  enemies are each weaker than two. Chapter 1 missions 1–5 keep their fixed opening waves.
- Every chapter has its own Rift Lord (`waves.lords`, one per chapter, provisional names). Until their art
  exists they all use Krylex's art; chapter 20's lord is Riftlord Krylex himself.
- The mission panel's "Final Wave · 3 of 3" portraits come from `campaign.finalWave(mid)`, which reads
  wave 3 of the same `encounter(mid)` object the engine fights. The preview can't drift from the fight.

## Between waves

When the last foe of wave 1 or 2 falls:

- **Carries over:** hero HP, shields, ult energy, skill cooldowns, hero buffs and debuffs, and who is down.
  Nothing heals and nobody is revived for free.
- **Ends:** everything that lived on the enemies: Rift Ward, slam marks, hex, stagger, stun, undertow,
  slows. Delayed hits still in flight (for example Riptide pulses) fizzle.
- **Pause:** a `transitionSecs` pause (2s). Nothing ticks: no cooldowns, no regen, no enemy timers.
  Ults can't be fired during the pause (`between-waves`). The player can skip it with the
  "Next wave" button or Enter. The combat Auto toggle keeps running ults in the new wave; it has nothing
  to do with Auto Finish.
- **Wave clock:** enemy mechanics (ward and slam times, bolts, heals, enrage) count from the start of
  their own wave (`waveT`). Each wave has its own time limit (`waveSecs`, 75s). The battle clock
  (`time`) keeps running across waves.

## Who the heroes hit

All heroes focus one foe: a foe with a Rift Ward up (break it or it explodes), otherwise a healing add
(Lantern Imp), otherwise the first standing non-boss foe, otherwise the boss.
Enemies pick hero targets by their own rule (front, back, or bolt targets).

## Ending

- **Win:** the last foe of wave 3 falls while at least one hero is standing.
- **Loss:** every hero is down, a wave times out, or the player retreats/forfeits.
- **Mutual KO:** if the last foe and the last hero fall on the same step, it is a loss. A full wipe is
  never a win.
- No result is shown or paid before wave 3 ends. There are no per-wave rewards.

## Stars

Counted from the distinct deployed heroes who went down at any point in the attempt, even if revived:
0 → 3★, 1 → 2★, 2 or more → 1★. Pals don't count, and the same hero going down twice counts once.
Losses give 0★. Only a win unlocks the next mission. Best stars never go down.

## Energy and Gold

- Cost: regular `5 + floor((chapter − 1) / 4)`; checkpoints and Rift Lords ×2 (chapter 1: 5/10/10,
  chapter 20: 9/18/18). Auto Finish costs the same per run.
- Energy: cap 500, +1 every 3 minutes (also while the game is closed). It is charged once, when a valid
  fight starts. A loss, retreat or refresh keeps it spent and pays nothing.
- Gold per win: `25 + 20 × (chapter − 1) + 2 × floor((mission − 1) / 5)`, ×2 on mission 15/30/45.
  A first clear pays that again once (`firstClearMult`, 1). The panel, settlement and Auto Finish all call
  `campaign.goldFor`. Losses pay 0.

## Auto Finish

Only on missions with 3 earned stars from a played win. Each run costs the mission's Energy and pays the
repeat rewards of a played win (Gold, XP, the same gear roll). It never pays first-clear extras, never
changes stars or unlocks, and never counts toward quests. x1, x5 and Max (as many as Energy allows, up to
`sweepMax`, 50); every batch shows quantity, total cost and guaranteed Gold before Confirm. Each settle
checks the save's sequence number, so a double click or a second tab can't pay twice.

## Interrupted fights

A paid fight is recorded as `story.pending`. If the page is closed or refreshed mid-fight, the next load
marks it abandoned: the Energy stays spent, nothing is paid, nothing is charged twice.

## Regional enemies (campaign variety add-on)

Each chapter belongs to one of eight families (`waves.chapterFamily`, same as campaign-variety.json). Missions are
built from authored role templates (`waves.templates`: several per kind) filled with the family's frontline (T),
damage dealers (D, E), support (S) and a few base enemies. The template is picked from the mission id and leg, so a
mission's lineup never changes between replays, Auto Finish or the panel. From chapter 13, one normal mission in three
adds the neighbouring family's damage dealer to wave 2. Caps: one healer or shield-caster per wave; chapters 1-5 at
most one bolt-caster per wave. Chapter 1 missions 1-5 keep the gentle opening sets. Mini-bosses and Rift Lords keep
their names and mechanics; only their escorts change by region.

### What each enemy really does (shipped)

All 24 new enemies use static art (a portrait and a full-body cutout) with the existing lunge/fade motion.

| Enemy | Family | Shipped behaviour (engine field) |
|---|---|---|
| Bramble Bulwark | Briarwild | Guard every 14s, 4s (guard) |
| Reedneedle | Briarwild | Shoots back row; bolt on 2 back-row heroes every 10s (targets back, bolt) |
| Spore Mender | Briarwild | Heals most hurt ally 10% every 7s (heal) |
| Bog Mouth | Lantern Marsh | Slow heavy hits on the front row (stats) |
| Drift Lantern | Lantern Marsh | Magic hits on the front row (stats) |
| Mire Warden | Lantern Marsh | Guard once below half HP, 5s (guard) |
| Kilnback | Cinderworks | Starts each wave behind a guard, 9s (guard) |
| Rivetspark | Cinderworks | Slow hard shots at the back row (targets back) |
| Clinker Jack | Cinderworks | Marks a back-row hero, heavy hit 2.5s later (mark) |
| Brine Bastion | Tidebound | Guard every 16s, 5s (guard) |
| Kelp Caller | Tidebound | Heals most hurt ally 16% every 9s (heal) |
| Undertow Ray | Tidebound | Magic hits on the back row (targets back) |
| Chain Kite | Highwind | Heavy bolt on one back-row hero every 10s (bolt) |
| Cloudhorn | Highwind | Short guard every 12s, 3s (guard) |
| Thunder Herald | Highwind | Bolts two back-row heroes every 9s (bolt) |
| Rimeshell | Rimeglass | Guard once below half HP, 6s (guard) |
| Driftfang | Rimeglass | Marks a back-row hero, lunges 2s later (mark) |
| Pale Glass | Rimeglass | Always hits the lowest-HP hero (targets lowest) |
| Bellbone | Clockcrypt | Very slow, very heavy front-row hits (stats) |
| Wax Scribe | Clockcrypt | Shields its most hurt ally every 10s (guard, ally) |
| Dialkeeper | Clockcrypt | Bolt on one back-row hero every 11s (bolt) |
| Null Shell | Riftborn | Barrier every 15s, 5s (guard) |
| Prism Leech | Riftborn | Strong magic hits on the back row (stats) |
| Threshold Weaver | Riftborn | Bolt through three heroes every 10s (bolt) |

New engine pieces, story-only: `guard` (a breakable shield on a foe; self or most hurt ally; at start, below half HP,
or on a timer) and `targets: 'lowest'`. Marks, bolts and heals already existed. The Rift (Krylex) fight has none of
these and plays exactly as before (252 seeded fights, same result hash).

**Not shipped** (proposed in campaign-variety.json, no engine support yet, never shown as tooltips): protecting the
ally behind (Bramble Bulwark, Brine Bastion), slows on heroes (Drift Lantern, Undertow Ray, Dialkeeper), interruptible
channels (Kelp Caller), magic-defence debuffs (Prism Leech), row-wide debuffs (Threshold Weaver), shielding right
before a big hit (Cloudhorn: shipped as a timed guard instead).

## Mission loot (class gear)

Story missions are the main source of new gear (Story and limited Merchant stock: the Quartermaster re-sells a few Common/Uncommon pieces your cleared missions already drop, one a day). Quests pay Training Marks, and standalone Rift fights pay XP only.

`campaign.lootOf(mid)` returns one frozen table per mission. Its tier comes from the chapter band: 1-4 Common, 5-8
Uncommon, 9-12 Rare, 13-16 Epic, 17-19 Legendary, 20 Mythic. Items are class gear, `'<class>:<slot>:<tier>'`
(e.g. `bruiser:weapon:1`), using the seven classes in `assets/class-gear/class-gear-art.json`. A hero's class is the
class whose `role` matches the hero's live `data.js` role.

**Regular tables.** Each one is a single class and one slot group: weapon/armor/gloves or helm/charm/boots. The weights
are 50/30/20.

- Table index: `t = (mission - 1 + 3 x (chapter - 1)) mod 14`.
- Class: number `floor(t / 2)`. Slot group: `t mod 2`.
- Which slot gets the 50% weight rotates every 14 missions and every chapter.

So any 14 missions in a row cover all 42 class/slot pairs at that chapter's tier. In chapter 1 that's missions 1-14.

**Overrides.** `loot.overrides['chNN-mNN'] = { star, picks: [[classId, slot, weight], ...] }` replaces a table. An entry
with an unknown class or slot drops nothing.

**Rolling.** The existing counts decide how many pieces a win gives: whole pieces, plus a chance of one more, plus the
first clear's own count once. Each piece is one weighted pick from the table. The panel, played wins and every Auto
Finish run use the same table. Drops never depend on who is in the squad.

**Filtering.** The mission list's "Gear for" filter highlights the missions that pay a chosen class.

**Equipping.** `progression.equip` enforces class, slot and tier, and the UI only offers matching pieces.

**Farming.** The tier follows the chapter, so a hero who prestiges has to farm the chapters of that band for their
next set. Auto Finish on a 3-star mission makes this quick.

## Training Marks (Quest rewards)

Quest claims pay **Hero Training Marks** (combat, gear, ability-training and Story tracks) or **Pal Training Marks**
(the two Pal tracks). Nothing else is paid: no gear, Energy, Gold or skill points. Names and icons come from
class-gear-art.json; amounts are in `quest-tracks.json`. All numbers are provisional.

- **Hero marks.** `trainHero` buys one level through the normal XP path. Costs are `data.training.hero.costs[level]`
  (1,1,2,2,3,3,4,4,5), and it stops at level 10.
- **Pal marks.** `trainPal` buys one Pal level, up to `training.pal.max` (10). Costs are 1,1,1,2,2,2,3,3,3. Each level
  adds `pal.growth` to the passive: Henry +0.5% team HP, Sparks +0.5% energy gain. Triggers don't change.

Balances can't go negative, and a test checks that one tier's payout can't buy the next Squad Drills tier.

## Save migration (class gear)

`progression.load` handles saves from before class gear (`gearV < 2`):

1. It copies the raw save once to `heros-unite-save-v1-backup-before-class-gear` and never overwrites that copy.
2. `migrateGear` binds each equipped generic piece to the wearer's class, at the same slot and tier, so stats are
   unchanged.
3. It moves loose generic stock to `save.legacyInv`. That stock is shown as a labeled legacy section in Inventory and
   can't be equipped or spent.

Everything else is untouched. The save key is unchanged, and running the migration again does nothing. Inventory
offers the backup as a download.
