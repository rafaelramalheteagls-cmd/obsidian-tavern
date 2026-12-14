# OBS-006 visual evidence

Actual captures from Windows Chrome against the running production build. Tests use isolated data, synthetic stories and an offline gateway. Desktop captures are 1440 × 900 and mobile captures are 390 × 844. Synthetic narrative text retains its original language when the interface locale changes.

| Capture | State |
| --- | --- |
| [Composer · desktop EN](01-composer-desktop-en.png) | A multiline local draft and the send shortcut |
| [Stream · desktop EN](02-streaming-desktop-en.png) | An unfinished emphasis delimiter remains literal while writing |
| [Narrative · desktop EN](03-narrative-desktop-en.png) | Settled heading, dialogue, emphasis, quotation and lists |
| [Message actions · desktop EN](04-actions-desktop-en.png) | Compact header with the separate message actions expanded |
| [Continue · desktop EN](05-continue-desktop-en.png) | Accepted formatted prefix and inline streamed continuation |
| [OMP · desktop EN](06-omp-desktop-en.png) | Formatted prose alongside literal OMP fields |
| [OMP · desktop PT-BR](07-omp-desktop-pt.png) | Localized native panels and preserved synthetic field values |
| [OMP · mobile PT-BR](08-omp-mobile-pt.png) | Responsive native cards and rich prose |
| [Message actions · mobile PT-BR](09-actions-mobile-pt.png) | Localized controls and keyboard focus |
| [Composer · mobile PT-BR](10-composer-mobile-pt.png) | Three-line draft with controls still available |
| [Narrative · mobile EN](11-narrative-mobile-en.png) | Readable narrow Markdown layout |

## Reproduce

Use Node 24.24.0, pnpm 11.25.0 and the frozen workspace dependencies. Set TAVERN_CHROMIUM to local Chrome or Chromium. From the task checkout, run:

    pnpm run build
    pnpm run browser --workers=1 test/browser/chat-experience.spec.ts

The tests write to test-results/obs-006. The screenshot fixtures are independent of the existing read-only reference-consolidation runs. Mobile evidence is a Chrome viewport run on Windows.
