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
