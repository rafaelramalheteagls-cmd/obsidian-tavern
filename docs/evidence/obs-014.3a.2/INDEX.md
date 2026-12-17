# OBS-014.3A.2 · Local display

| Chromium | English warning | English result | Portuguese warning | Portuguese result |
| --- | --- | --- | --- | --- |
| Desktop 1440 × 900 | [Off](desktop-en-warning.png) | [On](desktop-en-result.png) | [Off](desktop-pt-BR-warning.png) | [On](desktop-pt-BR-result.png) |
| Mobile 390 × 844 | [Off](mobile-en-warning.png) | [On](mobile-en-result.png) | [Off](mobile-pt-BR-warning.png) | [On](mobile-pt-BR-result.png) |

Run `node scripts/lean-tools.mjs verify quick` then `node scripts/lean-tools.mjs verify focused browser test/browser/local-display.spec.ts`. Find the eight captures in `test-results/obs-014.3a.2/`.

In the synthetic offline Harbor session, open Regex display under the accepted reply. The first capture shows the original and risk warning. Allow local display and select Show transformed. The second capture shows literal markup. The test then switches back and forth without another worker request and revokes consent.

Reviewed the warning, actions, wrapping and synthetic content in all eight views. The surrounding navigation scrolls horizontally and the feed is centered on the selected controls.
