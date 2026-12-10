# TASK: Check README.md's hero count and roles against src/data.js

**You may edit only `README.md`.** Don't touch any other file, and don't create new ones.

1. Get the real roster:
   ```bash
   node -e "const D=require('./src/data.js'); console.log(D.heroes.length, 'heroes'); for (const h of D.heroes) console.log(h.name, '|', h.role)"
   ```
2. In README.md, fix only wording that disagrees with that output:
   - any stated hero count, for example "a roster of 8";
   - the `## Roster` table's names and roles (add a missing hero's row only if you can fill every column from `src/data.js`);
   - the "Roles:" line under the table, including claims like "No Mage yet."

   Leave sim results, numbers and historical notes alone.
3. Check your work:
   - `git status --short` must show only `README.md` as changed;
   - `npm test` must still pass.
4. Don't commit or push. Reply with:
   - each line you changed (before → after);
   - anything that looked wrong but was out of scope.
