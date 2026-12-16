# OBS-013.2.1 — Lorebook Studio save protection

| Viewport | English | Português (Brasil) |
| --- | --- | --- |
| Desktop, 1440 × 900 | [Desktop EN](desktop-en.png) | [Desktop PT-BR](desktop-pt-BR.png) |
| Mobile emulation, 390 × 844 | [Mobile EN](mobile-en.png) | [Mobile PT-BR](mobile-pt-BR.png) |

Build the app with `pnpm run build`. Set `TAVERN_CHROMIUM` to local Chrome and run `pnpm run verify:focused -- browser test/browser/lorebooks.spec.ts`. Each paired loopback scenario previews a synthetic standalone import and checks for the unsupported placement diagnostic before confirmation. It then attempts to replace that placement and verifies the localized alert, focus, viewport width, and absence of pairing material. Captures are written to `test-results/obs-013.2.1`.
