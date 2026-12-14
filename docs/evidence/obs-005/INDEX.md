# OBS-005 visual evidence

Actual captures from the Windows Chrome browser tests on the production build. The scenarios use fresh data roots, synthetic presets and an offline Gateway fixture. The captures use 1440 × 900 on desktop and 390 × 844 on mobile. Synthetic preset and module names retain their original spelling when the interface language changes.

| Capture | State |
| --- | --- |
| [Module groups · desktop EN](01-groups-desktop-en.png) | Current binding, prospective revision and ordered category rows |
| [Module filter · desktop EN](02-filter-desktop-en.png) | Search and disabled status filtering over 103 uncategorized rows |
| [Activation · desktop EN](03-attested-preview-desktop-en.png) | Engine trace for conflict suppression in the selected draft |
| [Saved revision · desktop EN](04-revision-saved-desktop-en.png) | Revision 2 saved while the session remains pinned to revision 1 |
| [Applied binding · desktop EN](05-applied-desktop-en.png) | Revision 2 applied to the current session's second scope |
| [Binding recovery · desktop EN](06-bind-recovery-desktop-en.png) | Lost binding response, unverified session state and refresh action |
| [Historical revision · desktop PT-BR](07-historical-desktop-pt.png) | Previously pinned revision available for inspection, with edits disabled |
| [Historical revision · mobile PT-BR](08-historical-mobile-pt.png) | Localized historical state and read-only module controls |
| [Dirty modules · mobile PT-BR](09-dirty-mobile-pt.png) | Module search and pending enable change in the current draft |
| [Unavailable binding · mobile EN](10-unavailable-mobile-en.png) | Test fixture reports the bound scope unavailable, with an explicit recovery path |

## Reproduce

Use Node 24.24.0, pnpm 11.25.0 and the frozen workspace dependencies. Set TAVERN_CHROMIUM to local Chrome or Chromium. From the task checkout, run:

    pnpm run build
    pnpm run browser --workers=1 test/browser/quick-presets.spec.ts

The tests write to test-results/obs-005. The normal dialog scrolls vertically on mobile. The recovery and unavailable states use controlled responses from the local test harness. The authorized reference consolidation ran separately from screenshot production. No original preset or private fixture is included.
