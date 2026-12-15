# OBS-008 · Search & Navigation evidence

These are full application viewports from the Windows Chrome offline tests. Desktop is 1440 × 900 and mobile is 390 × 844, both at device scale 1. Mobile refers to viewport emulation. The four cases in [library-search.spec.ts](../../../test/browser/library-search.spec.ts) run against temporary loopback servers and synthetic data. They reject off-origin requests, check horizontal fit, and exclude pairing fragments and the private fixture marker before capture. All twelve PNGs contain only IHDR, IDAT and IEND chunks.

## Reproduce

1. Use the pinned environment and frozen dependencies from the [implementation report](../../coordination/reports/codex/OBS-008-report.md). Set `TAVERN_CHROMIUM` to the installed Chrome executable if necessary.
2. Run `pnpm run build`, then `pnpm run browser --workers=1 --reporter=list test/browser/library-search.spec.ts`.
3. Review `test-results/obs-008/` before running another browser suite. The harness recreates each library with fresh IDs. Short IDs, tie order and timestamps can vary. No owner database or provider is needed.

## Desktop and mobile captures

| File | What to check |
| --- | --- |
| [01 · EN desktop](01-duplicates-desktop-en.png) | Search for IRIS and vale with extra whitespace. Two characters and a persona share a name. Check IDs, labels and saved revisions. |
| [02 · EN desktop](02-editor-desktop-en.png) | Filter by the collection and tag with `farois guia`. Open the second character at revision 2. |
| [03 · EN desktop](03-preset-desktop-en.png) | Open the revised Tidal charts preset in Module Manager without applying it to a session. |
| [04 · EN desktop](04-branches-desktop-en.png) | Filter Moonrise to branches. Check the current main branch, other main branch and fork with a draft behind the dialog. |
| [05 · EN desktop](05-partial-desktop-en.png) | Abort the first Personas read in the fixture. The other sources still return two matches. Retry restores the third. |
| [06 · EN desktop](06-empty-desktop-en.png) | After recovery, search for a phrase found only in story text. Expect a complete zero-result state. |
| [07 · EN desktop](07-large-desktop-en.png) | Search VIGIAS. Page one contains 24 of 360 matches. Navigate forward with Enter and back. |
| [08 · EN mobile](08-large-mobile-en.png) | Select Personas. Verify the 120-match total and paging controls. |
| [09 · PT-BR mobile](09-rtl-mobile-pt.png) | Switch language in Settings. Search for ميناء and check the long Arabic name wraps. |
| [10 · PT-BR mobile](10-filter-mobile-pt.png) | Filter iris to Personagens. Compare the two saved characters. |
| [11 · PT-BR desktop](11-filter-desktop-pt.png) | Widen the same filtered view. Category and query remain in place. |
| [12 · PT-BR mobile](12-editor-mobile-pt.png) | Narrow the view and select the exact revision 2 character. Open search from the Studio drawer and dismiss with Escape to verify focus return. |
