# OBS-010.2 · Reviewed grammar evidence

The 16 PNGs show the running application built from `af653b073cab97b96a5377efb1ed71062a52a3ac`. The [handoff](../../coordination/reports/codex/OBS-010.2-report.md) describes the implementation and test scope. These are controlled synthetic responses from a loopback HTTP fixture. No inference, credentials, billing, or connection to a real provider was involved.

## Reproduce

Use the repository's pinned Node and pnpm and point TAVERN_CHROMIUM at local Chrome. After a frozen install, run `pnpm run build` and `pnpm run browser --reporter=list test/browser/grammar.spec.ts --workers=1`. The fixture creates temporary data roots, saves the synthetic Copper Quill connection, leaves RP on Offline demo and uses a fresh browser context per language. The dynamic port and profile suffix in the screenshots are temporary test values. The fixture checks viewport fit and pairing fragment removal before capture. Screenshots appear under `test-results/obs-010.2/` until the next browser run. Committed captures come from the repeated focused suite. Inspected PNGs contained only IHDR, IDAT and IEND chunks.

English uses Classic with synthetic free consent. Brazilian Portuguese uses Parchment with synthetic paid consent. Desktop is 1440×900 and mobile is 390×844, scale 1. The phone layout is viewport emulation, without a physical device keyboard. Consent screens scroll to expose the rest of the original draft.

| Action and observed state | English | Português (Brasil) |
| --- | --- | --- |
| Enter the fixture draft and open Writing / Escrita. Local spelling is selected by default. | [Desktop 01](01-modes-desktop-en.png) | [Desktop 05](05-modes-desktop-pt.png) |
| Choose AI grammar, Copper Quill and the explicit billing choice. No provider request yet. | [Desktop 16](16-profile-desktop-en.png) | [Desktop 15](15-profile-desktop-pt.png) |
| Review the exact excerpts, model, endpoint, expiry and estimated reservation. The protected macro remains outside the excerpts. | [Desktop 02](02-consent-desktop-en.png) | [Desktop 06](06-consent-desktop-pt.png) |
| Narrow the viewport and locate one-shot approval. | [Mobile 03](03-consent-mobile-en.png) | [Mobile 07](07-consent-mobile-pt.png) |
| Approve once. The mock returns two exact edits. Accept the first and reject the second. Check reported fixture usage and preview. | [Mobile 04](04-edits-mobile-en.png) | [Mobile 08](08-edits-mobile-pt.png) |
| Restore desktop width with those decisions intact. | [Desktop 10](10-edits-desktop-en.png) | [Desktop 09](09-edits-desktop-pt.png) |
| Apply the selection. The composer stays focused with a guarded undo. The message remains unsent. | [Desktop 12](12-applied-desktop-en.png) | [Desktop 11](11-applied-desktop-pt.png) |
| Undo and perform a separate review. Supply a nonexistent anchor in the mock response. The draft remains unchanged. | [Desktop 14](14-invalid-desktop-en.png) | [Desktop 13](13-invalid-desktop-pt.png) |

The same cases then exercise cancellation and stale input or navigation while the mock is waiting. Assertions check upstream disconnect, absence of narrative writes, unchanged repository state, unchanged RP selection and no external traffic.
