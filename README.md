# Heros Unite

An original browser squad RPG. You pick five heroes and a pal, set your formation, and take on a rift boss. Basic attacks are automatic. You decide when each hero's ultimate fires.

Earned currency only, no paid power, no stamina timers. v0.1 is built to answer one question: **is this fight fun enough that you want to hit Retry with a different lineup?**

## Play it

- **Locally:** open `index.html` in a browser. There's no build step, no server and no install.
- **One file:** run `node tools/bundle.js`, then open `dist/heros-unite.html`. It's a single self-contained file you can pass around.

## Controls

| Action | Mouse | Keyboard |
|---|---|---|
| Open the boss fight | Town screen: "Rift Bosses" (everything else in town is locked for now) | |
| Add or remove a hero | Click their portrait (or a portrait in the team bar to remove) | |
| Move a hero to another row | Click the row tag under them in the team bar (⇄ means they have another row) | |
| Filter by role | Role chips above the portraits | |
| Fire an ultimate | Click a hero card that says READY | `1`–`5` (front to back) |
| Pause or resume (you can fire while paused) | Pause button | `Space` |
| Speed | 0.5× / 1× / 2× | |
| Let the game time ults for you | "Auto" button | |

## The fight

- **Squad:** 5 heroes from a roster of 9, plus 1 of 2 pals. Rows are front, middle and back, 2 heroes max per row. Each hero only fits certain rows.
- **Four abilities per hero.** Gray (basic attack), green (short cooldown) and blue (medium cooldown) all cast themselves. Green and blue each have their own animation and effect, and some wait a few seconds for a good moment (Sanctuary waits for the ward, Blink of Doubt for a slam). Purple is the ultimate: it charges from attacking and taking damage, and it's the one you fire (or let Auto fire).
- **Skill levels.** All four abilities level up separately, 1 to 100, for 1 skill point each. You get 24 points a day (1 an hour), banked up to 24, so check in once a day and spend them. New saves start with 24. Each level adds +2% to that ability's damage, healing and shields, and +1% to its buffs, debuffs and energy. Hover the ability to see its current numbers; press + to level it.
- **Stats.** Every hero has Intelligence, Agility, Strength, Health, Physical attack, Magic attack, Armor, Magic defense, Armor penetration, Magic penetration, Dodge and Crit hit chance. Hover a hero on the picker to see their stat sheet and abilities.
  - Strength gives +40 Health, Agility +1 Armor, Intelligence +1 Magic defense. The hero's **main stat** also gives +2 attack (for their damage type) and, for Agility and Intelligence mains, +0.5 Armor or Magic penetration.
  - Damage taken = raw x 600 / (600 + defense). Physical hits use Armor minus the attacker's Armor penetration; magic hits use Magic defense minus Magic penetration. So 600 defense halves damage.
  - Dodge only works against physical hits: chance = Dodge / (Dodge + 1000), max 40%.
- **Boss (Riftlord Krylex):**
  - **Claw** (basic attack, physical) hits your front row first.
  - **Rift Bolt** every 8s from 6s: magic damage on a random back-row hero.
  - **Rift Ward** at 10s and 28s. The boss puts up a 4,200-point shield. Break it within 4s and the boss is staggered for 4s, taking +50% damage. If you don't, it explodes on your whole team (magic damage) and leaves Rift Burn behind, which hurts over time and halves healing.
  - **Crushing Slam** at 18s and 36s. The boss marks the lowest-HP hero in your middle or back row, then slams them 2.5s later (physical, can't be dodged). You can answer it with Knight Reaver's taunt, Paladin Jay's barrier, a heal, or by where you place people.
  - **Enrage** at 45s. The boss hits harder every second.
- **Tiers I to V.** Beat a tier to unlock the next; pick it next to "To battle!". Each tier scales the boss's HP, ward, damage and defenses, adds a twist, and pays more XP:

  | Tier | HP / damage | Armor & Magic defense | Twist | XP | Tuned for (smart Auto ~55%) |
  |---|---|---|---|---|---|
  | I | x1 / x1 | 150 | none | x1 | Hero level 1, skills 1 |
  | II | x1.23 / x1.05 | 210 | Rift Bolt hits two heroes | x1.5 | Hero level 3, skills 10 |
  | III | x1.55 / x1.31 | 290 | Rift Ward lasts 3.5s | x2 | Hero level 5, skills 25 |
  | IV | x2 / x1.7 | 390 | Slam winds up in 2s, bolts hit two | x2.5 | Hero level 8, skills 50 |
  | V | x2.83 / x2.41 | 510 | Ward 3.5s, slam 2s, bolts hit three, enrage at 40s | x3 | Hero level 10, skills 100 |

  Records are kept per lineup per tier.
- **After each fight** the result screen gives you the one line that swung it, the counter you didn't use, a timeline of key moments, a damage/heal/shield meter, and XP.

## Roster

| # | Name | Role / special | Main stat · damage | Rows | Gray · Green · Blue · **Ult** |
|---|---|---|---|---|---|
| 1 | Knight Reaver | Tank / Taunter | Str · physical | Front | Reaver Cleave · Iron Hide · Skull Bash · **Come and Get It** |
| 2 | Paladin Jay | Tank / Protector | Str · magic | Front, Middle | Hex Shield Bash · Hex Ward · Sanctuary · **Hold the Line** |
| 3 | Andy | Bruiser / Ward Breaker | Str · physical | Front, Middle | Hammer Time · Ringing Blow · Temper · **Drop the Anvil** |
| 4 | Zora | Bruiser / Duelist | Agi · physical | Middle | Riposte · Feint · Pinning Lunge · **Thousand Cuts** |
| 5 | Bowflex | Sharpshooter / Piercer | Agi · physical | Middle, Back | Quiet Shot · Split Arrow · Rift Piercer · **Night Volley** |
| 6 | Guston | Disruptor / Hexer | Int · magic | Back | Stare · Unblinking · Blink of Doubt · **Evil Eye** |
| 7 | Kissamee | Healer / Cleanser | Int · magic | Back | Lily Pad Toss · Ribbit Remedy · Cleansing Rain · **Pond Blessing** |
| 8 | Goober | Support / Energizer | Int · magic | Middle, Back | Bonk · Drumroll · Battle Rhythm · **War Beat** |
| 9 | Mishi | Mage / Tidecaller | Int · magic | Middle, Back | Trident Flick · Riptide Orb · Coral Bulwark · **Abyssal Tide** |
| 10 | Wickett | Healer / Lightkeeper | Int · magic | Back | Lantern Spark · Warm Glow · Beacon Ward · **Keep the Light** (+ Spare Wick) |
| 11 | Dockjaw | Tank / Interceptor | Str · physical | Front | Crate Cracker · Brace Up · Hatch Slam · **Hatch Guard** (+ Hard Shell) |
| 12 | Alice | Disruptor / Puppeteer | Int · magic | Middle | Snip · Tangled Thread · Curtain Call · **Pull the Strings** (+ Loose Thread) |

**Roster expansion (Wickett, Dockjaw, Alice):** four upgradeable tiers like everyone else. Each ultimate carries a secondary passive (Spare Wick, Hard Shell, Loose Thread), described in the ultimate's tooltip rather than as a fifth slot. Numbers are tuning defaults. Green/blue: Warm Glow heals the lowest HP % ally for 1x Magic attack (waits up to 4s for someone under 80%); Beacon Ward shields the lowest back-row ally for 8% of Wickett's max HP for 4s; Brace Up is +15% Armor for 4s; Hatch Slam is 0.9x physical plus a 10% Weaken on the target's next attack; Tangled Thread takes 12% Magic defense (not Armor) for 4s, sharing the shred cap with Unblinking; Curtain Call is 0.85x magic and makes the target's next basic within 4s come 0.5s late, once (not on control-immune foes, not alongside Loose Thread). `tests/kits.test.js` covers them. Keep the Light marks the most hurt ally and heals 20% of their max HP after the next enemy hit that takes HP and doesn't kill them. Hatch Guard moves the first single-target enemy hit aimed at a back-row ally onto Dockjaw, at 80% damage through his own defenses. Pull the Strings marks the non-boss enemy with the strongest basic attack. Its next basic attack hits the nearest other enemy at 60% instead. With no valid target the ult refuses and keeps its energy (always the case against Krylex). The hooks live in `src/engine.js` (`hatchFor`, `keepLight`, `stringsTarget`, `pouncePal`, `bubblePal`), and `tests/roster.test.js` covers them.

**Mishi's kit** is built around the **Undertow**: the boss is stunned for a moment, then for 3s takes +30% magic damage and -30% physical damage. That makes her great with magic teams and awkward with physical ones.
- **Riptide Orb** (green): a whirlpool that bursts three times as it rolls at the boss. The last burst starts the Undertow.
- **Coral Bulwark** (blue): a shell on the front-liner taking hits. It blocks the next 2 Claws outright, and each block gives Mishi energy and slows the boss. Then it shatters for damage based on her Health and starts the Undertow.
- **Abyssal Tide** (ult): a big hit plus the Undertow, then 6s where control effects last 50% longer, and the Rift Ward, its explosion and Rift Bolts are 15% weaker. Auto fires it as soon as it's ready, because it's an uptime effect.

What each ability does (with live numbers) is on the picker: hover or tap an ability. Full text lives in `src/data.js`.

| Pal | Passive | Trigger |
|---|---|---|
| Henry | +8% team HP | The first time an ally drops under 30% HP, shields them |
| Sparks | +10% energy gain | +20 energy to every hero when Rift Ward goes up |
| Jakob | none (bonds with one hero) | Once per battle: +12% on the bonded hero's first hit that does damage |
| Sizzle | none (bonds with one hero) | Once per battle: absorbs 30% of the first enemy magic hit that reaches the bonded hero's HP (max 8% of their max HP) |

**Bonded Pals:** pick Jakob or Sizzle on the squad screen's Pal tab, then pick the hero they bond with (the default is the front-most hero). A Story mission's three waves count as one battle, and the bond stops if that hero falls. They have no passive, so Pal Training Marks can't be spent on them. They appear on the battlefield only when their bond fires. **▶ Preview** on the Pal tab plays their reaction frames.

Roles: Tank, Bruiser, Sharpshooter, Mage, Healer, Support, Disruptor.

## Player profile

Click or press Enter on the portrait in the top-left of town. The profile shows your name, avatar and frame over the Town Overlook banner. Below that are Highest hero level, Missions cleared, Stars earned and Current chapter (the chapter of the next playable Story mission). It is cosmetic only: no stats, purchases, energy, unlocks or quests are involved. Choices live in `save.profile` (`{ v: 1, name, avatar, frame }`, written only once you change something). A save without it shows Chubbyjedi, follows the squad leader's headshot (Knight Reaver with no lineup) and uses the Town-Forged frame. Names are trimmed, 1 to 24 characters, any Unicode except control characters. The avatar is `leader` or a hero id; the frame is `town-forged`, `riftglass` or `trail-laurels`. Invalid stored values fall back one field at a time. The helpers are `profileOf` / `setProfile` / `checkName` in `src/progression.js`, plus `profileProgress` in `src/campaign.js`. Art is in `assets/profile/`, and `tests/profile.test.js` covers it.

## Soulforge, Soul Stars and Prestige

- **Pull Charges** come only from Story: +1 for each mission's first win (any star rating) and +1 for every 3 repeat wins, Auto Finish runs included. Progress toward the next charge is saved. Losses pay nothing. Nothing is sold.
- **Soulforge** (town): Pull 1 costs 1 charge, Pull 10 costs 10 and is ten independent pulls. Each pull gives one random hero's Soul Shards: 1–5 60%, 6–10 28%, 11–20 9%, 21–29 2.9%, exactly 30 0.1% (average 6.19). The hero is picked evenly from every selectable hero below 6★, owned or locked. No Pals, gear, gold or whole heroes. No guarantees or rerolls.
- **Soul Stars** (gold ★ under the name): 50 shards unlock a hero at 1★; then 75 / 100 / 150 / 200 / 300 for 2★–6★, each spending that hero's own shards. Extra shards are kept. Star stat bonus is a tuning knob, 0 by default (`soulStatBonusPerStar`).
- **Prestige** (coloured border plus label: Common, Uncommon, Rare, Epic, Legendary, Mythic) comes only from class gear: fill all six slots, then Prestige on the Gear tab. Prestige never gives a star; Star Up never touches gear or Prestige.
- A truly new save owns **no** heroes (see Onboarding below). Only a save the game really wrote counts as an old one: saves from before the Soulforge update keep every hero they could already field, at 1★, free, and their old gear rank becomes Prestige with the same stats. Saves that already own heroes are never relocked. Empty, unparseable or junk storage is a new player.
- Rules and odds live in `assets/soulforge/soulforge-rules.json`; run `node tools/soulforge.js` after editing it.

## Arena (Practice)

- Town: the Arena sign at the colosseum opens the Arena; the Soulforge sign sits on the old Forge building.
- **Practice only for now.** Opponents are 9 fixed NPC squads in 3 sets (Lv 1, 3, 5), each with a stable id and version. Refresh Rivals rotates the set. Practice is free and pays nothing: no Energy, gold, XP, gear, shards or charges.
- **Your Defense Team** is a saved template, edited as a draft with Save Defense / Cancel. In Practice nobody fights it.
- **Attack Setup**: tap Attack on a rival to see their defenders, pick five unlocked heroes (squad row rules), a Pal and bond, then Start Battle. The attack team is remembered separately; Story and Rift squads are never touched.
- **The fight** (`src/arena.js`): both squads on auto, seeded and reproducible, stats from the same path as Story/Rift. Every ult, skill, passive and Pal works for either side. Boss-only mechanics (wards, slam marks, bolts, burn) don't exist in a squad fight; the in-game "How Practice fights work" panel lists what that changes. 90 s time cap, then a draw.
- A started match is stored with a match id and snapshot; it settles exactly once (a reload mid-fight settles it on load) and goes into the local Battle log.
- Real PvP needs a backend (accounts, server-owned defense snapshots, matchmaking, server-side resolution, rank, attempts). The opponent source is one object (`PRACTICE` in arena.js) so a server source can replace it.

## Armies (Practice)

The **Armies** tab inside the Arena runs a best-of-three series: three squads of 4 a side (`src/armies.js`, `CFG.squadSize`;
the global 5-hero cap is untouched). Battle *n* is your squad *n* vs their squad *n*, each a fresh Arena fight under the same
symmetric rules. First to two wins takes the series and an undecided third battle is shown as **Not played**. A 90s timeout
is a draw for neither side. Only a 2–0 or 2–1 win moves you up, one rung, once per series.

- **Squads:** no hero and no Pal twice in one army; normal rows, row caps, ownership and Pal bonds apply. The same hero can
  defend and attack.
- **Defenses:** three ordered squads, changed only by *Edit defenses → Save* (Cancel keeps them).
- **Attacks:** scout a rival, then pick and order your squads against theirs. *Start Series* (confirmed) locks the order and
  freezes deep copies of both armies.
- **Settling:** the series settles once by its id by replaying every round from that snapshot. A page closed mid-series
  settles on the next load.
- **Trial teams:** with fewer than 12 unlocked heroes you can attack with labeled trial teams. Borrowed heroes fight at
  base level 1. They never unlock anyone, are never saved as a defense and only work in local Practice.
- **Practice ladder:** 10 local rungs vs NPC armies, kept in this browser. It is not a shared rank, and it has no Energy,
  attempts, claims or rewards.

Art: `assets/armies/` (mustering hall backdrop, three slot standards; inlined by the single-file build).

## Relics

The **Relics** tab on each hero's page holds three relics, upgraded with Gold from rank 0 to 5.

- **Signature Relic** (slot 1, unlocks at Lv 3): tied to one of that hero's real ults and only usable by them. Each one
  tweaks a single number on that ult, for example Mishi's Pearl tide lasting longer or Jay's Hexglass shield. If the ult
  changes, the relic shows as unavailable and does nothing.
- **Class Relics** (Lore at Lv 5, Emblem at Lv 7): shared by every hero of the same live role, with ranks kept per hero.
  They give the wearer a small stat boost, applied last on top of the final stats.
- **Cost per rank:** 100 / 225 / 450 / 750 / 1,100 Gold (2,625 to max one relic). No bulk upgrades, no respec, no drops
  or purchases, no new currency.
- **Where they work:** Story (every wave) and the standalone Rift. They're off in Arena, Armies and PvP, so Stats shows a
  separate PvE power when relics change it. Ranks are locked in when a battle starts.
- Relics never give Soul Stars or change the Prestige border. Pals and bosses have none.
- Rules live in `assets/relics/relic-rules.json`; run `node tools/relics.js` after editing it. Saves keep only the ranks
  you've bought (`save.relics[heroId][relicId]`).

## Outworld and Skins

**Outworld** (the Veilstone button in the town's bottom bar) holds three ranked bosses (`src/outworld.js`, fight in `src/engine.js`):

| Boss | Battlefield | Only these heroes | Mechanic |
|---|---|---|---|
| The Glass Archivist | Prismatic Archive | Strength | **Fracture Guard**: break the barrier (any damage type) inside 4s, or **Verdict** hits the whole party |
| The Anchorback | The Wreckfield | Agility | **Anchor Slam**: press **Brace** (B) in the last 0.9s and the party takes half |
| The Stormkite | Thunder Shelf | Intelligence | **Static Dive** marks two heroes; the first damaging ult that lands cancels it and grounds the boss |

- **Lineups:** exactly five different owned heroes whose data `main` matches. There are no rows and no Pal. The fight runs in
  stable hero-id order, so the picked order only sets the display and the 1–5 keys.
- **Live roster today:** 4 Strength, 2 Agility, 6 Intelligence heroes. Only the Stormkite can be fought. The other two stay locked
  until the roster has five heroes of their attribute.
- **Ranks:** each boss keeps its own best rank, and the fight on offer is best + 1. HP and attack grow by 8% / 4.5% of base per rank
  up to rank 25, then a quarter as fast. Defense and attack speed stay the same. The time limit is 90s.
- **Rewards:** a real win at the rank on offer pays `min(50, 12 + 2 × (rank − 1))` Veilstones and moves that boss up one rank,
  in one save update. Losses, timeouts, giving up or reloading cost nothing and change nothing. Each attempt has an id and an
  expected rank, so a repeat or a stale tab can't pay twice. A tie at the same instant goes to the boss (the engine's
  existing rule). The daily reserve in the rules file is off and isn't built.
- **Skins** (hero page → Skins): every owned hero has their Default Skin at level 0. Levels 1–10 cost 6, 10, 14, 20, 28, 38, 50,
  65, 82, 100 Veilstones, and each level adds 0.5% to one stat (5% at level 10), applied after every other stat source. Only the
  equipped skin counts. Skins work in Outworld, Story and the Rift, never Arena or Armies.
- Nothing is sold. Relics keep their Story/Rift scope (off in Outworld). Rules and tuning live in
  `assets/outworld/outworld-rules.json`; run `node tools/outworld.js` after editing it.
- Dev only: `index.html?dev=outworld` adds a practice toggle that fights any boss with any five owned heroes. It has no attempt,
  no rank and no rewards.

## Town Merchant

The **Merchant** sign in town opens one screen with two stalls. It takes only currencies you earn in play: Gold (Story),
Hero and Pal Training Marks (Quests) and Veilstones (Outworld). No cash, gems, ads, bundles or paid refreshes.

- **New stock every day at 00:00 UTC.** The countdown runs to the next UTC midnight, wherever you are. The first time you
  open the Merchant on a UTC day, that day's stock is drawn from a seeded shuffle (a per-save seed made once, a separate
  stream per stall and slot) and saved. Reloading, switching tabs, clearing missions, earning Gold or recruiting a hero
  never changes it; only funds and caps update. Sold cards stay visible as Sold Out. Setting the device clock back keeps
  the stock you already have and refills nothing. This is a local save on the device clock, so it isn't server-enforced.
- **Town Supplies:** one offer per slot (Energy draft, training bundle and Skill Point pack for Gold; a Hero Marks swap, a Pal
  Marks swap and a Veilstone swap), each buyable once a day. Rewards land immediately: Story Energy (its regen timer keeps
  running, never above 500), Training Marks, or Skill Points (never above 24). If the full amount won't fit, nothing is
  charged. Merchant Energy is capped at 50 a day across all slots. Nothing pays Gold or Veilstones, and nothing pays back
  the currency it costs.
- **Quartermaster:** up to six different existing class pieces (Common or Uncommon), drawn only from what Story missions you've
  cleared can drop, for classes you have a hero of. One gear purchase a day in total; after it, the other offers stay listed as
  "Daily gear limit reached". A bought piece goes to your bag (equip it as usual). Story stays the main gear source. With
  nothing cleared the stall says "Clear a Story mission to open this stall." Gear can't be sold back.
- **Buying:** pick an offer, check the confirmation (stall, day, exact reward, cost, balance before and after), confirm. The
  game re-reads the stored save first, refuses a stale or changed offer (and shows the current stock), spends once, grants
  once and writes both together. If the save can't be written, nothing is spent.
- Prices and rewards are first-playtest numbers in `assets/merchant/merchant-rules.json`; run `node tools/merchant.js`
  after editing it.

## Awakening

Hero page → **Awakening** (it replaces the old Runes placeholder). Every hero has one 20-node path over 5 pages:

| Page | Name | Hero level | Nodes | Gold |
|---|---|---|---|---|
| 1 | Foundation | 5 | 3 stat | 360 |
| 2 | Resonance | 6 | 3 stat | 550 |
| 3 | Instinct | 7 | 3 stat + passive (node 10) | 1,410 |
| 4 | Refinement | 9 | 5 stat | 2,100 |
| 5 | Mastery | 10 | 4 stat + passive (node 20) | 3,400 |

- **Strict order.** Only the next node can be learned, on an owned hero at the page's level, for its Gold. You can look at any
  page; a hero opens on their first unfinished page. Each buy checks ownership, level, the full prefix, a stale or duplicate
  request, the cost and your Gold, and writes the node and the debit in one save. After a buy, focus stays put and the page
  doesn't flip. Whole track: 7,820 Gold.
- **Stat nodes:** +1% each (18 per hero; two stats reach +5%, two reach +4%). They add up, never compound, and apply after gear,
  Glyphs, Relics and Skins, before the Pal.
- **Passives** (node 10 and node 20) tweak one of the hero's own abilities: e.g. Bowflex's **Night Mark** makes the next Night
  Volley's first two arrows hit the Piercer target harder; Goober's **Encore Clock** cuts allies' skill cooldowns on his ult. A
  green floater shows when one fires. If a hero's live ability no longer matches what a passive was written for, that passive
  shows as unavailable and does nothing.
- **Power:** learned passives add a display-only +6% / +10% to the hero's PvE Power. That number never reaches a fight.
- **Where it counts:** Story, the Rift and Outworld. Never Arena or Armies (or their practice).
- **Old saves:** no earlier Awakening ever shipped, but `legacyNodeMap` in the rules file migrates a v1 block once: old passives
  stay learned, an old +3% node becomes its +1% node plus a 2-point legacy credit (same total), nothing is refunded or charged,
  and the missing earlier nodes are still required in order. The old block is kept untouched as `awakening.legacyV1`.
- Rules live in `assets/awakening/awakening-rules.json`; run `node tools/awakening.js` after editing it. Art: `assets/awakening/`.

## Guild Hall (phase 1)
The Town's **Guild Hall** sign (same spot and label as before) opens a separate Guild screen. There is no guild backend yet, so nobody is in a guild: the screen is titled "Guild Hall" and marked as a local preview. No guild names, members, ranks, chat, donations, rewards or timers.
- **Destinations** come from `assets/guild/guild-layout.json`. Only **Pet Hub** opens; Expedition Board, Training Yard and Rift Beacon are shown as *Planned* with no objectives or rewards. A destination opens only if the JSON enables it and `src/guild.js` has a route for it.
- **Pet Hub** lists the live Pals from `data.js`. Henry and Sparks are Team Pals: their level, current and next team passive, and a **Train** button that opens a confirm quote and then runs the same `trainPal` action as the squad screen's Pal tab (same costs, same save). Jakob and Sizzle are Bonded Pals: they don't train, so nothing there spends Pal Training Marks; they have a reaction preview instead.
- Browsing and previewing never write the save or change your squad's Pal or bond; equipping and bonding stay in the squad setup.
- Navigation: Back to Town / Back to Guild, Esc, and the browser's Back and Forward all walk Town ⇄ Guild ⇄ Pet Hub. A reload starts on Town.
- Regenerate the rules after editing the JSON: `node tools/guild.js` (the pack's sample guild name is stripped).

## Onboarding (proposed)

A brand-new save owns no hero, so the first screen is a **Prologue**: one fight (the first Story mission's waves) with five
**loaned** starters at level 1 (Knight Reaver, Andy, Bowflex, Kissamee, Goober). Nothing of the save is used and nothing is
earned besides the grant: no XP, Gold, Story progress, records or Pull Charges.

- The first real win pays **50 Soul Shards** to each of the five, once per save (`save.onboarding`). Losses, timeouts, giving up
  and stale attempts pay nothing; you can retry as often as you like until you win.
- The **Recruit** screen then unlocks each hero with the normal Soul Forge action (50 shards → 1★). Nothing unlocks on its own.
  The town shows a banner until all five are recruited, then "To Story" starts the regular game.
- Any save that already owns a hero never sees the prologue. "Reset progress" now leads a player here.

## Tuning

Every number lives in **`src/data.js`**: hero core and base stats, ability text and numbers, stat rules, pals, boss timings and damage, energy rules, level curve, and auto-ult behaviour (`rules.autoSkill`: `'basic'`, the default, fires every ult the instant it's ready; `'smart'` holds damage ults for the ward and saves defensive ults for the mark). Edit it and reload, no code changes needed. Then run the sim to see what you broke.

Current key values:

| | Value |
|---|---|
| Boss HP / Physical attack / Magic attack | 20,000 / 270 / 360 |
| Boss Armor / Magic defense | 150 / 150 |
| Rift Bolt | 360 magic, every 8s from 6s, back row |
| Rift Ward | 4,200 shield, 4s to break, 1,100 magic blast + burn |
| Crushing Slam | 1,600 physical, can't be dodged, 2.5s windup |
| Energy | +15 per basic attack, +80 for losing 100% of your HP |
| Skill points | 24 a day, bank of 24, 1 per level, abilities max at level 100 |
| Levels | 1–10, +3% to every stat per level. Win 100 XP, loss 40 XP. Level n→n+1 costs 60 + 40n XP |

## Tests and balance

```bash
npm test
```

That runs the rule tests (Node's built-in runner, nothing to install). They cover:
- lineup validation
- formation order
- same-seed replays
- rejected ults (no energy, hero down, bad slot, battle over)
- ward break and explosion
- taunt and barrier versus the slam
- levels and pals
- stat derivation, and physical vs magic damage hitting different defenses
- green and blue skills casting themselves (and Cleansing Rain answering a ward explosion)
- boss tiers: scaling, twists, unlocks, tier XP
- skill points: daily refill, the 24 cap, clock changes; skill upgrades and their effect on damage
- XP and saves, including corrupt-save recovery
- a balance smoke test

```bash
node tools/sim.js 24
```

The sim plays every legal lineup (808 with Mishi, counting pals; `SKIP=mage` leaves heroes out) under three policies: **smart** (the auto-ult logic), **basic** (fire every ult the instant it's ready) and **never**. Optional: a second argument sets hero level, `SKILL=25` sets every ability's skill level, `TIER=3` fights Krylex III, and `OVR="boss.patk=250,boss.ward.amount=4000"` tries values without editing the file.

Results with stats + 4 abilities, averaged over all 334 lineups (24 seeds each):

| Hero level | Smart (auto) win | Mash win | Lineups ≥50% (smart) | Median fight |
|---|---|---|---|---|
| 1 | 56% | 48% | 186 | 42s |
| 3 | 74% | 67% | 257 | 42s |
| 5 | 89% | 81% | 302 | 40s |
| 8 | 98% | 94% | 333 | 36s |

Each tier was calibrated so smart Auto wins about 55% at the checkpoint in the tier table (sim: II 55%, III 55%, IV 54%, V 55%; mashing ults 39-48%). Showing up a tier early mostly loses: Tier II at level 1 is about 10%.

Hero pick strength at level 1 (avg smart win of lineups including them): Kissamee 66%, Zora 66%, Paladin Jay 60%, Goober 55%, Guston 52%, Andy 50%, Bowflex 50%, Knight Reaver 49%.

With Mishi in the pool (808 lineups, 4 seeds): Tier I smart 61% / mash 50%, Tier IV (L8, skills 50) 64% / 55%, Tier V (L10, skills 100) 60% / 52%. Teams including Mishi: 64%, 71%, 64%, so she sits mid-pack. The old heroes' numbers are unchanged (`SKIP=mage` gives the same results as before). The Undertow pushes magic heroes up and physical heroes down.

Never using ults wins 0% at level 1.

## Deploy to GitHub Pages

1. Create a GitHub repo (e.g. `heros-unite`). Public is required for free Pages hosting on personal accounts.
2. Push this folder to the `main` branch.
3. On GitHub, go to **Settings → Pages → Build and deployment**. Pick **Deploy from a branch**, then branch `main`, folder `/ (root)`, and click Save.
4. After a minute or two the game is live at `https://<your-username>.github.io/heros-unite/`.

All paths are relative, so it works from that subfolder. This was tested by simulating that exact URL layout in a headless browser.

## Project layout

```
index.html          the game page
portraits.html      naming sheet with every portrait
src/data.js         all tunable numbers and text
src/engine.js       combat rules: no DOM, runs in browser and Node
src/progression.js  XP, levels, records, save/load
src/awakening.js    Awakening track, purchases and v1 migration (rules in src/awrules.js, generated)
src/onboarding.js   proposed new-player prologue and one-time shard grant
src/merchant.js     Town Merchant daily boards, quotes and purchases (rules in src/mrules.js, generated)
src/guild.js        Guild Hall destinations and Pet Hub Pal views/training (rules in src/guildrules.js, generated)
assets/art/         painted art: <pic>.webp full-body fighters (560x760) and <pic>-face.webp portraits (192px)
src/sprites.js      picks the painted art when it exists; the old SVG drawings stay as a fallback
src/ui.js           squad select, battle board, result screen
src/style.css       styles
tests/              rule tests
tools/sim.js        balance simulator
tools/bundle.js     builds the single-file dist/heros-unite.html
tools/cutout.py     cuts a new render off its background into assets/art
```

**Art:** each hero points at a picture in `PIC` in `src/sprites.js`. `assets/art/<pic>.webp` is the full-body fighter (560x760, feet at the bottom, facing right) and `<pic>-face.webp` is the square portrait. To give a hero a different picture, change its `pic`. New renders on a flat light background can be cut out with `python3 tools/cutout.py <image> <pic>` (needs Pillow and numpy). The boss is mirrored in battle (`flip`).

**Movement:** heroes walk in, melee heroes march up to the boss and fight from there, and ranged heroes step into their shots. Ults each have their own move: leaps, charges, jumps and casts. The boss lunges at whoever it claws and leaps onto the hero it slams. Hits knock heroes back, and the winners celebrate. Hits flash the target red. Ults dim the arena and drop the skill's name in at the top.

**Weapon layers (2.5D):** `tools/rig.py` cuts the weapon arm, shield or spell hand out of each full-body picture, using the polygons and pivots in `assets/art/rig.json`. It writes two files: `<pic>-arm.webp` (the moving part) and `<pic>-base.webp` (the picture with the hole repainted). In battle the part swings, bashes or lifts around its pivot with a CSS perspective, so the swing has some depth. The body leans and turns with it. `PIC[...].parts` in `src/sprites.js` sets the motion for each hero, and `PART_MOVES` in `src/ui.js` holds the keyframes. The repaint behind a weapon is a guess, so it shows only mid-swing. Elbows and legs don't bend: that needs art drawn as separate pieces, or pose frames.

**Pose frames:** a hero can instead have drawn frames: `<pic>-windup.webp`, `<pic>-strike.webp` and `<pic>-hit.webp`. Any of them is optional. To turn them on, list them in `PIC[...].poses` in `src/sprites.js`. Attacks then flip from the still picture to the wind-up, then the strike, then back. A hit flips to the hit frame unless the hero is mid-attack. Cut each frame with `python3 tools/cutout.py <pose image> <slug> pose <name> <idle source image>`. It uses the idle picture's scale and lines up the feet, so the frames swap in place. That only works if the pose was drawn at the same zoom as the idle picture. Pose frames are 960x900: the 560x760 picture plus room on each side and on top, so a reaching arm or spell isn't cut off. Pictures that already have a transparent background keep their own transparency; the cutter only clears the faint haze and loose specks.

**Eight-pose pack (Goober, Mishi):** `assets/art/frames.json` describes each hero's frames: idle, anticipation, windup, release, strike or cast, followthrough, settle and hurt. Every frame is 768x512 with the foot origin at (384, 498). `python3 tools/poses.py <pic> <idle.png> <pose>=<file.png> ...` gives all of a hero's frames one shared scale and pins the foot origin to the same canvas point. Nothing is trimmed or centred per frame. Writes `<pic>.webp` (the idle) and `<pic>-<pose>.webp`.

In battle, `posePlay` in `src/ui.js` plays the frames on the Web Animations clock, not the combat tick. The hit still lands when it always did: the frames before the strike share the wind-up window, the strike or cast starts on the hit, and followthrough and settle share the recovery. The pack's suggested holds (55/85/50/65/75/75 ms) only set how that time is split. The hurt frame (120 ms) plays only when damage lands, and never over an attack. Pose frames are decoded when the battle starts. `eight(action, similar)` in `src/sprites.js` turns a hero onto the pack.

**Hero pages:** the town's Heroes button opens a roster: every hero's portrait, level, power and four skill levels, plus total power and a search box. Click a hero for their page. The left tabs are the ways to make a hero stronger. **Skills** levels abilities with skill points; **Stats** shows the stat sheet at the current level. **Gear** is live (below). **Glyphs, Relics, Awakening and Skins** are live (see their sections). The right side shows the hero's art with an **▶ Attack** preview, their level/XP and power. A strip along the bottom switches heroes; ←/→ also switch and Esc goes back. Battles never happen on these pages.

**Gear and Prestige:** six slots sit around the hero on their page: Weapon, Helm and Armor on the left, Charm, Gloves and Boots on the right. A slot shows a green **+** when the piece is in your bag; click it to equip. When all six are filled, a **Prestige** button appears. It gives the hero +1 star (up to 6), all stats +10%, and empties the slots. The next set is a rarer tier (Common → Uncommon → Rare → Epic → Legendary → Mythic) with bigger bonuses. Each piece gives a % of one stat times the star (Weapon: the hero's attack, Helm: health, Armor: armor, Charm: magic defense), or flat crit or dodge (Gloves, Boots). The star bonus is bigger than a full set, so Prestige is always a step up. Every piece is **class gear**. There are seven class sets (Tank, Bruiser, Mage, Sharpshooter, Healer, Support and Disruptor) from `assets/class-gear/class-gear-art.json`, and a hero only wears their own class's pieces. Pieces drop only in **Story missions**: each mission's Gear Drops list shows the exact class, slot, rarity and chance. Standalone Rift fights pay XP, and Quests pay Training Marks. Gear and stars feed the real battle stats. Numbers live in `data.gear`; logic is in `src/progression.js` (`equip`, `prestige`, `migrateGear`) and `src/campaign.js` (`lootOf`). The Gear tab lists the set, the bonuses and your bag.

**Hero ↔ pack binding:** `PACK` in `src/sprites.js` and `bindings` in `assets/art/frames.json` record Mike's explicit mapping: Knight Reaver → stonekin-tank, Paladin Jay → alien-tank, Andy → bruiser, Zora → riftkin-mage, Bowflex → wild-elf-sharpshooter, Guston → undead-disruptor, Kissamee → plantfolk-healer, Goober → goblin-drummer, Mishi → mishi, and the boss → rift-lord. Wickett, Dockjaw, Alice, Jakob and Sizzle are each bound by id to their own pack. These were cut with `tools/poses.py` from the handoff's individual frames; the atlases aren't used. The older Pals have no pack. `tests/art.test.js` checks the mapping by hero name, and checks every pack in use against frames.json (action pose, attack order, holds, files). Heroes whose pack PNGs haven't arrived yet keep the cut-out weapon layer.

**Auto mode, body motion (everyone) and blend:** the battle dock has two toggles, saved in localStorage under `hu.animlab`. **Auto: Instant** (the default) fires every ult the moment it's ready. **Auto: Smart** holds damage ults for the Rift Ward and saves shields for the slam. That's the sim's 'smart' policy, which wins roughly 10 points more often. **Blend** is described below. Motion B below is now the standard for every fighter: casters (Mishi, Guston, Kissamee, and Zora a bit larger) use the restrained cast, Goober and Andy the strike dip, Knight Reaver and Paladin Jay a shield shove, Bowflex a recoil, and the boss a mirrored shove. Hit-stop only plays for heroes on pose frames (Goober 60 ms, Knight Reaver 40 ms).
- **Motion:** A is the plain frame swap. B adds a body motion (`MOTION` in `src/ui.js`) on the render clock. It's a weight shift back into the wind-up, forward at release, then a smooth settle. Mishi's is restrained; Goober dips into the strike and rebounds. The pivot is the feet, and the body is exactly at rest at the start and end. Only the `.pic` layer moves: the unit's combat position, hit timing, cooldowns and damage are untouched. Goober also has a 60 ms visual hit-stop: the strike frame and his body hold still for 60 ms, and the frames after it play that much later. Combat isn't paused.
- **Blend:** Off (default) cuts frames crisply. On cross-fades for 24 ms, but only between frame pairs whose silhouettes overlap at least 72% (`tools/pose_similarity.py`), and never into the strike or cast frame.
- There's no camera shake on basic attacks. Packs wired so far: Goober, Mishi, the tiefling (duelist) and the stone tank (taunt). `frames.json` also lists the remaining packs and which game picture each one belongs to (`gameSlug`).

Run `python3 tools/rig.py [pic...]` after changing rig.json, and run it for a picture again after replacing it.

Saves live in your browser's local storage: levels, last lineup and per-lineup records. "Reset progress" on the squad screen wipes them; the next load is a new player and starts at the Onboarding prologue.
