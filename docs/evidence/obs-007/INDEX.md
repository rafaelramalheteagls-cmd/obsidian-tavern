# OBS-007 · Scene Dashboard evidence

Ten unmodified PNGs from the Windows production build in Chrome. Desktop is 1440 × 900 and mobile is 390 × 844, both at 1× as specified for OBS-007. All fixture data is synthetic. The connection label belongs to a numeric loopback SSE fixture. The mobile runs verify viewport layout only.

| Capture | Viewport and language | Reproduction state |
| --- | --- | --- |
| [Empty](01-empty-desktop-en.png) | Desktop EN | Open Session details before any accepted reply. Session metadata follows the dashboard. |
| [Valid report](02-report-desktop-en.png) | Desktop EN | Send the first fixture and open details while keeping a draft. Closing World State is expanded. Opening is available separately. |
| [Stream](03-stream-desktop-en.png) | Desktop EN | Hold the second alternative before its terminal event. The original accepted report stays visible. |
| [Older source](04-older-desktop-en.png) | Desktop EN | Accept the alternative, switch swipes twice, discard a partial and send a user-supplied report. The assistant replies out of character. Message 2 is still the source. |
| [Invalid latest reply](05-invalid-desktop-en.png) | Desktop EN | After completing trackers, receive malformed Continuity wrappers. The previous report remains labeled as older. |
| [Fork](06-fork-desktop-en.png) | Desktop EN | Fork at the accepted reply, send the eastern route fixture and reload. Expand Inventory and Quest Log, then scroll the drawer to Inventory. |
| [Original branch](07-main-mobile-en.png) | Mobile EN | Return to the original conversation after the fork. Third bell replaces Midnight. |
| [Filtered report](08-report-mobile-pt.png) | Mobile PT-BR | Hide Inventory, toggle native panels off and on again, change language and return to Tavern. |
| [Localized desktop](09-report-desktop-pt.png) | Desktop PT-BR | Resize with the drawer open. The original model field values remain intact. |
| [Older source in Portuguese](10-older-mobile-pt.png) | Mobile PT-BR | Send the Portuguese prose-only turn and reopen details. The previous source and later reply count are shown. |

## Reproduce

Use Node 24.24.0 and pnpm 11.25.0 with frozen workspace dependencies. Set TAVERN_CHROMIUM to the installed Chrome or Chromium executable. From the official task checkout run

    pnpm run build
    pnpm run browser --workers=1 --reporter=list test/browser/scene-dashboard.spec.ts

Playwright creates temporary SQLite stores and a loopback fixture per case. It writes PNGs to test-results/obs-007. The delayed-response case also simulates an unavailable branch and recovery. Source IDs are checked in the running app. Captures keep the source disclosure closed. The synthetic hostile image string in the fork is rendered as literal text. The fixture denies off-origin requests and checks drawer and document width before capture.
