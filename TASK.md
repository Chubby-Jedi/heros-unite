# TASK: Bring README.md's roster wording in line with src/data.js

## Goal
README.md describes the hero roster in several places. Some of that text was written before Mishi (the Mage) was added and is now out of date. Make the README match the game data. Change nothing else.

## Scope

**You may edit:**
- `README.md`: only the stale roster and role wording.
- `RESULT.md`: create it.

**Do not touch:**
- any file under `src/`, `tests/`, `tools/`, `assets/` or `dist/`;
- `index.html`, `package.json`, `portraits.html`, or `TASK.md` itself.

No code changes, no asset changes, and no gameplay or balance changes. That includes stat numbers, abilities, sim results and tier tables, even ones that look wrong. If you think a number is wrong, write it in RESULT.md under "Not changed" instead of fixing it.

## Source of truth
`src/data.js`. Read it with Node so you aren't guessing from the text:

```bash
node -e "const D=require('./src/data.js'); console.log(D.heroes.length, 'heroes'); for (const h of D.heroes) console.log(h.id, '|', h.name, '|', h.role, '|', h.special, '|', h.rows.join('/')); console.log('pals:', D.pals.map(p=>p.name).join(', ')); console.log('roles:', D.roles.map(r=>r.id).join(', '))"
```

## What to check in README.md
1. **Roster count.** Find every place that states how many heroes there are, for example "a roster of 8" in the Squad bullet near the top. It must match `D.heroes.length`.
2. **Roster table** (the `## Roster` section). It needs one row per hero in `D.heroes`, with:
   - the same name;
   - the same role and special;
   - the same row eligibility.

   Report missing rows or mismatches. Add a missing hero's row only if you can fill every column from `src/data.js` (name, role/special, main stat and damage type, rows, and the four ability names with the ult in bold). Otherwise list it in RESULT.md.
3. **Roles line** ("Roles: ..." under the table). The list must match the roles the heroes actually use. Remove claims that are no longer true, such as "No Mage yet." if a hero has role `Mage`.
4. **Pal count.** Any count of pals must match `D.pals.length`.
5. **Other stale roster claims.** Anything else that counts heroes or says a role is missing.
   - Leave historical notes about sim runs alone if they describe what was measured at the time, such as "808 lineups with Mishi".
   - Leave the "Hero pick strength" line alone even if it omits a hero; note it in RESULT.md instead.

Keep the README's existing tone and formatting. Make the smallest edit that makes each sentence true.

## Verify before you finish
```bash
npm test
```
All tests must still pass. You changed no code, so they should.

```bash
git status --short
```
Only `README.md` and `RESULT.md` may show as changed or new.

```bash
git diff README.md
```
Read it back: every changed line should be roster or role wording.

## RESULT.md format
```markdown
# RESULT

## Source data (from src/data.js)
- Heroes: N: name (role, rows), ...
- Pals: N: ...
- Roles in use: ...

## README checks
| README location (section / line) | README said | data.js says | Action |
|---|---|---|---|
| ... | ... | ... | fixed / already correct |

## Not changed (outside scope or needs a decision)
- ...

## Verification
- npm test: X passed, Y failed
- git status: (paste)
```

## When done
Commit only `README.md` and `RESULT.md` on a new branch named `docs/readme-roster` with the message `README: roster count and roles match data.js`. **Do not push** and do not open a pull request. Mike reviews it first.
