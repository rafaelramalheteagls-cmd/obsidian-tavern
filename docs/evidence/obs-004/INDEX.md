# OBS-004 visual evidence

Actual captures from the Windows Chrome browser tests against the production build. The fixtures use synthetic stories, isolated data and a local HTTP peer. English and Brazilian Portuguese captures use 1440 × 900 on desktop and 390 × 844 on mobile. Synthetic story and connection names keep their original spelling when the interface language changes.

| Capture | Workflow |
| --- | --- |
| [Dirty editor · desktop EN](01-dirty-desktop-en.png) | A local edit before explicit save |
| [Saved and disconnected · desktop EN](02-saved-reconnect-desktop-en.png) | The same branch and draft with the reconnect notice |
| [Pinned model · desktop EN](03-model-and-unsupported-desktop-en.png) | Session and preset hints, with Top P unavailable for the pinned model |
| [Recovery · desktop EN](04-recovery-desktop-en.png) | Save committed, access refresh unavailable, explicit refresh offered |
| [Unsupported sampling · mobile EN](05-unsupported-mobile-en.png) | Connection without enabled sampling parameters |
| [Demo · mobile PT-BR](06-demo-mobile-pt.png) | Read-only explanation with no fabricated controls |
| [Dirty editor · mobile PT-BR](07-dirty-mobile-pt.png) | Local decimal edit with save available |
| [Saved defaults · desktop PT-BR](08-saved-desktop-pt.png) | Reopened editor with save and restore disabled until a change |

## Reproduce

Use the pinned Node and pnpm versions with the frozen dependencies in the task checkout. On Windows set TAVERN_CHROMIUM to the installed Chrome or Chromium executable. Run:

    pnpm run build
    pnpm run browser --workers=1 test/browser/quick-generation.spec.ts

The spec writes the images to test-results/obs-004 and checks fit at both viewport widths. The fourth test switches to PT-BR and uses keyboard activation and Escape. The dialog scrolls vertically on mobile when the form exceeds the viewport. The reference consolidation test runs separately from image capture. No screenshot includes private reference data.
