# Heros Unite

An original browser squad RPG. You pick five heroes and a pal, set your formation, and take on a rift boss. Basic attacks are automatic. You decide when each hero's ultimate fires.

No shop, no paid power, no stamina timers. v0.1 is built to answer one question: **is this fight fun enough that you want to hit Retry with a different lineup?**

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

- **Squad:** 5 heroes from a roster of 8, plus 1 of 2 pals. Rows are front, middle and back, 2 heroes max per row. Each hero only fits certain rows.
- **Ultimates** charge from attacking and from taking damage.
- **Boss (Riftlord Krylex):**
  - **Rift Ward** at 10s and 28s. The boss puts up a 3,800-point shield. Break it within 4s and the boss is staggered for 4s, taking +50% damage. If you don't, it explodes on your whole team and leaves Rift Burn behind, which hurts over time and halves healing.
  - **Crushing Slam** at 18s and 36s. The boss marks the lowest-HP hero in your middle or back row, then slams them 2.5s later. You can answer it with Knight Reaver's taunt, Paladin Jay's barrier, a heal, or by where you place people.
  - **Enrage** at 45s. The boss hits harder every second.
- **After each fight** the result screen gives you the one line that swung it, the counter you didn't use, a timeline of key moments, a damage/heal/shield meter, and XP.

## Roster

| # | Name | Role | Rows | Ultimate |
|---|---|---|---|---|
| 1 | Knight Reaver | Tank | Front | Come and Get It: the boss can only hit him for 4s, and the mark jumps onto him |
| 2 | Paladin Jay | Tank | Front, Middle | Hold the Line: a team shield worth 30% of her max HP, lasting 3s |
| 3 | Andy | Bruiser | Front, Middle | Drop the Anvil: a 4x hit, +50% against wards |
| 4 | Zora | Bruiser | Middle | Thousand Cuts: three 1.6x hits, each with a 50% crit chance |
| 5 | Bowflex | Sharpshooter | Middle, Back | Night Volley: five 0.9x arrows |
| 6 | Guston | Disruptor | Back | Evil Eye: a 1.5x hit, then the boss takes +35% damage for 6s |
| 7 | Kissamee | Healer | Back | Pond Blessing: heals everyone 25% and cleanses burn |
| 8 | Goober | Support | Middle, Back | War Beat: +35 energy to allies and +15% attack for 5s |

| Pal | Passive | Trigger |
|---|---|---|
| Henry | +8% team HP | The first time an ally drops under 30% HP, shields them |
| Sparks | +10% energy gain | +20 energy to every hero when Rift Ward goes up |

Roles: Tank, Bruiser, Sharpshooter, Mage, Healer, Support, Disruptor. No Mage yet.

## Tuning

Every number lives in **`src/data.js`**: hero stats, ult text, pals, boss timings and damage, energy rules, level curve, and auto-ult quality (`rules.autoSkill`: `'smart'` or `'basic'`). Edit it and reload, no code changes needed. Then run the sim to see what you broke.

Current key values:

| | Value |
|---|---|
| Boss HP / attack / defense | 14,000 / 225 / 20% |
| Rift Ward | 3,800 shield, 4s to break, 1,100 blast + burn |
| Crushing Slam | 1,500 damage, 2.5s windup |
| Energy | +15 per basic attack, +80 for losing 100% of your HP |
| Levels | 1–10, +3% HP and attack per level. Win 100 XP, loss 40 XP. Level n→n+1 costs 60 + 40n XP |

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
- XP and saves, including corrupt-save recovery
- a balance smoke test

```bash
node tools/sim.js 24
```

The sim plays every legal lineup (334, counting pals) under three policies: **smart** (the auto-ult logic), **basic** (fire every ult the instant it's ready) and **never**. Optional: a second argument sets hero level, and `OVR="boss.atk=250,boss.ward.amount=4000"` tries values without editing the file.

Results at v0.1, averaged over all 334 lineups:

| Hero level | Smart (auto) win | Mash win | Lineups ≥50% (smart) | Median fight |
|---|---|---|---|---|
| 1 | 58% | 44% | 198 | 40s |
| 3 | 79% | 64% | 276 | 39s |
| 5 | 92% | 83% | 311 | 37s |
| 8 | 98% | 97% | 331 | 35s |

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
src/sprites.js      placeholder SVG portraits (original, swap freely)
src/ui.js           squad select, battle board, result screen
src/style.css       styles
tests/              rule tests
tools/sim.js        balance simulator
tools/bundle.js     builds the single-file dist/heros-unite.html
```

Saves live in your browser's local storage: levels, last lineup and per-lineup records. "Reset progress" on the squad screen wipes them.
