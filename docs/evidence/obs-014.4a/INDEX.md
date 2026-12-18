# OBS-014.4A synthetic import preview

Run `node scripts/lean-tools.mjs verify focused browser test/browser/card-transfer.spec.ts` after building the web app. Both cases open Characters, select the synthetic Beacon V3 JSON, inspect normalization warnings, confirm, edit the 17,575-unit description, save and download V3 JSON. The tests compare the edited text, source and extension, reject external requests and use isolated SQLite roots.

- [English desktop preview, 1920 × 1080](desktop-en.png)
- [Brazilian Portuguese mobile preview, 390 × 844](mobile-pt.png)

Both previews wrap within the viewport. The mobile confirmation button follows the warnings below the fold. Browser-native file controls follow the host locale.