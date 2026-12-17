# The Glass Sea · OBS-014.3B.4A

Original synthetic RPG tracker, projected by the existing semantic probe. The scenery uses only CSS gradients and text. Captures show the Shadow DOM experiment with reduced motion. No application route or real chat data.

| Locale | Desktop | Touch viewport |
| --- | --- | --- |
| English | [1024 × 800](en-1024.png) | [320 × 800](en-320.png) |
| Português (Brasil) | [1024 × 800](pt-BR-1024.png) | [320 × 800](pt-BR-320.png) |

## Offline reproduction

Use the pinned checkout dependencies and configured Chromium. The ignored scratch directory requires separately approved npm artifacts. Extract the following registry tarballs without the package prefix into `.tmp/css-probe/node_modules/<name>` after verifying SHA-512. Do not run install scripts.

- css-tree 3.1.0 MIT `0eW44TGN5SQXU1mWSkKwFstI/22X2bG1nYzZTYMAWjylYURhse752YgbE4Cx46AC+bAvI+/dYTPRk1LqSUnu6w==`
- mdn-data 2.12.2 CC0-1.0 `IEn+pegP1aManZuckezWCO+XZQDplx1366JoVhTpMpBB1sPey/SbveZQUosKiKiGYjg1wH4pMlNgXbCiYgihQA==`

The measurement script aliases source-map-js to the locked 1.3.0 and checks bundle module paths. No scratch copy of source-map-js is needed. From the repository root run

```sh
node --import tsx scripts/css-feasibility/measure.mjs
node --import tsx scripts/css-feasibility/verify.mjs
node scripts/lean-tools.mjs verify evidence docs/evidence/obs-014.3b.4a
```

Compare fresh PNGs in `.tmp/css-probe/captures` with this index. The last command checks committed PNG headers only. The second runs both adapters with the server CSP header on a routed synthetic page. It asserts the frame failure, shadow styling, hostile cases, lifecycle and a blocked positive control. [Results](../../coordination/reports/codex/OBS-014.3B.4A-report.md)
