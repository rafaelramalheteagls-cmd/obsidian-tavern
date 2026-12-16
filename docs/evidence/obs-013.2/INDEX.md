# OBS-013.2 browser evidence

Chrome captures of the built application served by a paired loopback host with a fresh SQLite database. The browser scenarios use synthetic lorebooks and sessions. The tests block external requests and WebSockets and check for horizontal overflow and pairing material before capture.

| Locale | Desktop 1440 × 900 | Mobile viewport 390 × 844 |
| --- | --- | --- |
| English | [Desktop](desktop-en.png) | [Mobile](mobile-en.png) |
| Português (BR) | [Desktop](desktop-pt-BR.png) | [Mobile](mobile-pt-BR.png) |

Build the app, then run `pnpm run verify:focused -- browser test/browser/lorebooks.spec.ts` with local Chrome. The four scenarios open Lorebook Studio from workspace navigation, create a book with a synthetic entry, save, search and expand the entry with the keyboard. The test writes the PNGs under `test-results/obs-013.2`. The English desktop scenario also exercises an unsaved draft, a stale save in a second tab, reviewed import and download, archive and restore, and pinning and unbinding a session revision.

[Browser scenario](../../../test/browser/lorebooks.spec.ts) · [Implementation report](../../coordination/reports/codex/OBS-013.2-report.md)
