# OBS-010.3 writing tools evidence

Windows Chrome captures of the built app with isolated temporary workspaces and a synthetic loopback provider. Desktop captures use 1440 × 900. Mobile captures use 390 × 844 with device scale factor 1. English uses Classic. Brazilian Portuguese uses Parchment.

| View | English desktop | English mobile | PT-BR desktop | PT-BR mobile |
| --- | --- | --- | --- | --- |
| Writing modes | [PNG](en-1440-modes.png) | [PNG](en-390-modes.png) | [PNG](pt-br-1440-modes.png) | [PNG](pt-br-390-modes.png) |
| Failed dictionary save | [PNG](en-1440-dictionary-error.png) | [PNG](en-390-dictionary-error.png) | [PNG](pt-br-1440-dictionary-error.png) | [PNG](pt-br-390-dictionary-error.png) |
| Acknowledged dictionary save | [PNG](en-1440-dictionary.png) | [PNG](en-390-dictionary.png) | [PNG](pt-br-1440-dictionary.png) | [PNG](pt-br-390-dictionary.png) |
| Learning request review | [PNG](en-1440-learning-review.png) | [PNG](en-390-learning-review.png) | [PNG](pt-br-1440-learning-review.png) | [PNG](pt-br-390-learning-review.png) |
| Learning explanation and preview | [PNG](en-1440-learning-result.png) | [PNG](en-390-learning-result.png) | [PNG](pt-br-1440-learning-result.png) | [PNG](pt-br-390-learning-result.png) |
| Applied draft | [PNG](en-1440-applied.png) | [PNG](en-390-applied.png) | [PNG](pt-br-1440-applied.png) | [PNG](pt-br-390-applied.png) |
| Restored draft after undo | [PNG](en-1440-undone.png) | [PNG](en-390-undone.png) | [PNG](pt-br-1440-undone.png) | [PNG](pt-br-390-undone.png) |
| Natural writing block preview | [PNG](en-1440-natural-result.png) | [PNG](en-390-natural-result.png) | [PNG](pt-br-1440-natural-result.png) | [PNG](pt-br-390-natural-result.png) |
| Translation block preview | [PNG](en-1440-translation-result.png) | [PNG](en-390-translation-result.png) | [PNG](pt-br-1440-translation-result.png) | [PNG](pt-br-390-translation-result.png) |
| Invalid response | [PNG](en-1440-invalid-response.png) | [PNG](en-390-invalid-response.png) | [PNG](pt-br-1440-invalid-response.png) | [PNG](pt-br-390-invalid-response.png) |

## Reproduction

1. Use the pinned local toolchain and set `TAVERN_CHROMIUM` to the installed Chromium-compatible browser. Run `pnpm run build`, then `pnpm run verify:focused -- browser test/browser/advanced-writing.spec.ts`.
2. The spec creates a new paired loopback host for each language, blocks external browser requests, and saves captures to `test-results/obs-010.3`. The synthetic draft contains an explicit protected name, punctuation, and a macro.
3. Follow the screenshots in table order. Open Writing Assistant and save a protected word. The first POST fails by fixture design. The acknowledged save is checked across a legacy preferences write and a page reload. Learning changes the explanation language to invalidate its first review, then previews an accepted correction from a fresh review. Apply and undo remain in the composer.
4. Open Exact request body in the review to see the serialized bytes that the synthetic provider receives. Natural writing and translation preview accepted blocks with the original protected name restored. The final fixture omits the required marker and triggers an error while preserving the draft. The spec compares the full reviewed body with the provider request and checks the narrative repository for changes.

The status, test totals and scope limits are recorded in the [handoff report](../../coordination/reports/codex/OBS-010.3-report.md).
