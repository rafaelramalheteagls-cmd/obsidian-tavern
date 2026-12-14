# OBS-003 visual evidence

Actual Playwright captures of the production web build on Windows Chromium. The tests use fresh data roots, synthetic conversations and loopback fixtures. Desktop captures are 1440 × 900 and mobile captures are 390 × 844. PT-BR screenshots retain the original synthetic English conversation and profile names.

## Tavern and Studio

| Capture | State |
| --- | --- |
| [Tavern · desktop EN](shell/01-tavern-desktop-en.png) | Narrative, tool strip and shell switch |
| [Conversations drawer · desktop EN](shell/02-tavern-nav-drawer-desktop-en.png) | Drawer opened with focus on Close |
| [Details drawer · desktop EN](shell/03-tavern-details-drawer-desktop-en.png) | Current synthetic session and branch data |
| [Studio · desktop EN](shell/04-studio-engine-desktop-en.png) | Engine workspace |
| [Return to Tavern · desktop EN](shell/05-tavern-return-desktop-en.png) | Same conversation, selected swipe, reading position and unsent draft |
| [Tavern · mobile EN](shell/09-tavern-mobile-en.png) | Narrow narrative and composer |
| [Tavern · desktop PT-BR](shell/10-tavern-desktop-pt.png) | Localized toolbar and composer |
| [Tavern · mobile PT-BR](shell/06-tavern-mobile-pt.png) | Localized narrative workspace |
| [Conversations drawer · mobile PT-BR](shell/07-tavern-nav-drawer-mobile-pt.png) | Localized drawer with focus on Fechar |
| [Details drawer · mobile PT-BR](shell/11-tavern-details-drawer-mobile-pt.png) | Localized session details |
| [Studio · mobile PT-BR](shell/08-studio-mobile-pt.png) | Narrow Studio workspace |
| [Stream return · desktop EN](probes/probe-stream-return.png) | Long synthetic history after a generation completed across a Studio visit |

## Quick Connection

| Capture | State |
| --- | --- |
| [Picker · desktop EN](picker/01-picker-open-desktop-en.png) | Saved profile/model pairs, local search and demo option |
| [Connected fixture · desktop EN](picker/02-selected-connected-desktop-en.png) | Synthetic loopback connection explicitly authorized in Settings |
| [Selected pair · mobile PT-BR](picker/03-tavern-mobile-pt.png) | Selected connection on the localized Tavern strip |
| [Picker · mobile PT-BR](picker/04-picker-open-mobile-pt.png) | Localized picker with focus inside the dialog |
| [Status unavailable · desktop EN](recovery/01-committed-unverified-desktop-en.png) | Profile saved, status unverified, selection actions blocked |
| [Status recovered · desktop EN](recovery/02-reconciled-desktop-en.png) | Catalog and status rechecked, selected profile disconnected |

## Reproduce

Use the repository-pinned Node and pnpm versions and the installed frozen dependencies. On Windows, set `TAVERN_CHROMIUM` to the local Chromium or Chrome executable. Run from the task checkout.

```powershell
pnpm run build
pnpm run browser --workers=1 test/browser/shell.spec.ts test/browser/shell-probes.spec.ts test/browser/quick-connection.spec.ts
```

The tests write to `test-results/obs-003/`. The shell test creates the Tavern and Studio states, visits Studio during a synthetic stream, and switches locale and viewport. The stream probe seeds long history, releases each synthetic stream at a controlled step and verifies the narrative on return. The picker tests simulate a failed local status read and recover through the application. The published captures were selected from these output folders. The private reference consolidation test is separate from screenshot production.
