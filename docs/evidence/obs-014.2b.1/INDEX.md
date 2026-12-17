# OBS-014.2B.1 · Saving Regex Studio rules

| Chromium view | English | Português (Brasil) |
| --- | --- | --- |
| Unsaved draft · 390 × 844 | [Mobile](draft-mobile-en.png) | [Mobile](draft-mobile-pt-BR.png) |
| Reopened revision · 1440 × 900 | [Desktop](saved-desktop-en.png) | [Desktop](saved-desktop-pt-BR.png) |

Run `node scripts/lean-tools.mjs verify quick`, then `node scripts/lean-tools.mjs verify focused browser test/browser/regex-persistence.spec.ts` with the pinned offline setup. The test writes captures to `test-results/obs-014.2b.1/`.

Open the synthetic native preset in Obsidian Engine → Regex Studio. Add a rule, expand the editors, correct rejected flags, duplicate the rule, edit the copy and move it up. The mobile capture shows revision 1 before saving. Save rules, reload and reopen the preset. The desktop capture shows revision 2 with the saved order and literal replacement text. The sidebar title belongs to the offline demo.

Manually checked both languages for readable labels, accessible control placement, the draft and saved states and absence of private content. Browser assertions also cover rejected writes, duplicate focus, deletion confirmation, stale recovery and read-only history.

Regenerated and inspected all four captures for the Standard follow-up. The same spec also imports a synthetic rule, edits three successive unsaved copies, deletes their draft ancestors, then saves and reloads the final copy. The stored row is checked against the original unknown metadata and the accumulated edits.
