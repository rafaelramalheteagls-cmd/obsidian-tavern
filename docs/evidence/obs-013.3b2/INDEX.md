# OBS-013.3B.2 runtime lore evidence

These eight unedited Chromium captures come from the final focused run of [the browser test](../../../test/browser/runtime-lore.spec.ts). The fixture uses an isolated SQLite database, loopback pairing, synthetic content and the offline demo. Revision and entry IDs vary by run.

| Locale and viewport | Saved pins and consent | Compiled prompt and exclusion |
| --- | --- | --- |
| EN desktop 1440 × 900 | [Consent](desktop-en-consent.png) | [Inspector](desktop-en-inspection.png) |
| PT-BR desktop 1440 × 900 | [Consent](desktop-pt-BR-consent.png) | [Inspector](desktop-pt-BR-inspection.png) |
| EN touch 390 × 844 | [Consent](mobile-en-consent.png) | [Inspector](mobile-en-inspection.png) |
| PT-BR touch 390 × 844 | [Consent](mobile-pt-BR-consent.png) | [Inspector](mobile-pt-BR-inspection.png) |

Run `node scripts/lean-tools.mjs verify quick` and then `node scripts/lean-tools.mjs verify focused browser test/browser/runtime-lore.spec.ts` with the approved local configuration. Images appear under `test-results/obs-013.3b2/`.

1. Open Studio and choose the Port session in Bindings. Confirm the saved revision, enable, disable and re-enable by keyboard. Capture the enabled status and exact ID.
2. Reopen the workspace, inspect the prompt and expand the first entry. Capture its final position, budget, revision and entry ID alongside the unsupported placement.
3. Send an offline message. Check the accepted attempt's stored pin and both the overview and history reports. The images show previews. They do not establish external provider receipt.

All eight captures were reviewed. Mobile uses Chromium emulation. No physical device or screen reader testing.
