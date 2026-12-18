# OBS-014.4A.1 lorebook functional compatibility

Run `node scripts/lean-tools.mjs verify focused browser test/browser/lore-compatibility.spec.ts` after building the web app. Each EN/PT-BR desktop/mobile case imports the synthetic V2 JSON card with the embedded lorebook option checked by default, confirms and checks that exactly one pin was added, then simulates a synthetic five-entry standalone 1.19.1 book with template defaults at a 4096-token budget. Four entries are included; the fifth, with `vectorized: true`, stays unsupported and names `unmapped/vectorized`. Isolated SQLite roots, loopback only, external requests aborted.

- [English desktop import preview, 1440 × 900](desktop-en-import.png)
- [English desktop simulation, 1440 × 900](desktop-en-simulator.png)
- [Brazilian Portuguese mobile import preview, 390 × 844](mobile-pt-BR-import.png)
- [Brazilian Portuguese mobile simulation, 390 × 844](mobile-pt-BR-simulator.png)

All captures wrap within the viewport (asserted). The mobile confirmation button follows the association notice below the fold. Browser-native file controls follow the host locale.
