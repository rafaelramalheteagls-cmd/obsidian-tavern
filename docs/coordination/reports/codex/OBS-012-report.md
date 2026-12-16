# OBS-012 Final Polish

**REVIEW_READY** · 2026-12-16 UTC

- Branch feature/obs-012-final-polish
- Dispatch 23977f21d3363ea7d678f0a1f99b9b35130dbd0f
- Runtime base 66c1f8bff6068dbe71ee6b854eb07c2ca9814483
- Verified runtime checkpoint b085d95b61f235d896cd509a316312a71332a70c

## Measured change

Draft typing rebuilt every accepted message row. The baseline showed about 10 ms extra per keystroke at 1,000 messages. The chat now reuses the rendered history while its rendering inputs remain stable. The composer stays controlled and message actions dispatch through the current committed handlers, including their branch guards.

Windows 10.0.26300 x64, Ryzen 5 5600X, 12 logical CPUs, 23.9 GiB RAM, Node 24.24.0, pnpm 11.25.0 and headless Chrome 159.0.8154.59. Measurements use the production build through the normal paired Fastify routes and offline demo gateway. Desktop is 1920 × 1080 and mobile is a 390 × 844 desktop Chrome viewport. Each cell reports the median [min–max] of three fresh host/browser rounds. Composer results use the median of five key events per round.

| Timing, ms | Desktop before → after | Mobile viewport before → after |
| --- | --- | --- |
| New host process to listening | 1646.2 [1560.7–1715.2] → 1565.4 [1520.1–1586.8] | 1517.0 [1511.9–1749.0] → 1502.3 [1476.9–1598.4] |
| First navigation and pairing to composer | 522.7 [450.1–780.5] → 470.6 [431.1–521.2] | 415.3 [354.5–464.4] → 441.8 [437.6–478.8] |
| Paired reload to composer | 766.9 [630.5–873.8] → 840.2 [679.3–865.6] | 829.3 [792.5–854.9] → 848.7 [812.7–994.7] |
| Switch to 1,000 messages | 366.4 [354.5–425.1] → 340.4 [325.5–406.7] | 354.8 [353.9–364.6] → 353.6 [341.2–354.0] |
| Composer, empty session | 16.7 [16.1–17.1] → 18.6 [18.4–18.9] | 18.8 [18.6–18.8] → 18.5 [18.2–18.9] |
| **Composer, 1,000 messages** | **27.1 [26.5–29.0] → 9.1 [8.3–17.9]** | **26.9 [25.3–27.6] → 7.2 [7.0–7.9]** |
| Open Session Details | 217.8 [211.8–220.4] → 196.3 [192.2–267.6] | 212.0 [210.3–215.5] → 200.1 [192.5–200.8] |
| Navigate to Characters | 136.8 [130.7–137.0] → 123.3 [119.3–131.3] | 139.8 [136.4–146.8] → 135.3 [134.7–140.5] |

The second post-change probe reproduced the long-session input result at 9.8 ms [7.5–11.3] desktop and 8.7 ms [6.6–9.1] mobile viewport. Input timing runs from the input event to the second animation-frame callback. Session timing verifies 1,000 rendered rows. Panel and Characters timing covers the visible drawer and route heading. Browser timings exclude browser process launch. The paired reload keeps live processes and session state. Playwright request interception disables the HTTP cache for both navigations. OS file caches were left intact. Startup, session and navigation figures are local observations across a small sample.

| Memory, MiB | Desktop before → after | Mobile viewport before → after |
| --- | --- | --- |
| Host RSS at ready | 189.0 [188.7–189.7] → 189.0 [188.8–190.0] | 189.8 [186.4–190.1] → 189.3 [189.1–190.0] |
| Host working set after chat load | 198.3 [197.5–198.6] → 198.4 [198.2–198.5] | 198.5 [197.6–199.2] → 198.4 [198.3–198.8] |
| Chrome main process working set | 123.9 [123.8–123.9] → 124.3 [124.0–124.5] | 123.9 [123.7–124.5] → 123.9 [123.9–123.9] |
| Chrome process working sets summed | 590.1 [589.6–594.1] → 570.0 [568.3–570.6] | 592.7 [587.2–594.9] → 567.3 [566.7–571.3] |
| Chat renderer JS heap used | 44.2 [44.2–44.4] → 24.7 [24.1–25.2] | 44.2 [44.0–44.3] → 24.4 [24.1–24.6] |

Loaded memory was sampled with the long chat displayed. Summed working sets can count shared pages multiple times. JS heap snapshots vary with garbage collection.

| Bundle, bytes | Unminified before → after | Minified before → after | Gzip before → after |
| --- | ---: | ---: | ---: |
| Main JS | 1,127,222 → 1,127,466 | 532,966 → 533,458 | 158,972 → 159,087 |
| Main CSS | 81,278 → 81,278 | 65,486 → 65,486 | 15,130 → 15,130 |
| Scene Dashboard JS / CSS | 9,957 / 1,419 → 9,957 / 1,419 | 6,069 / 1,346 → 6,069 / 1,346 | 2,520 / 595 → 2,523 / 595 |
| Manual Memory JS / CSS | 10,537 / 889 → 10,537 / 889 | 6,219 / 764 → 6,219 / 764 | 2,755 / 361 → 2,757 / 361 |

Gzip uses Node zlib level 9 on the minified assets. The lazy layout and Vite's 500 kB advisory remain. Large-history initial rendering and further bundle work are deferred. Physical Android, Linux and live providers were outside this run.

[Indexed captures, reproduction and all asset sizes](../../../evidence/obs-012/INDEX.md)

## Verification and handoff

The sandbox preflight reproduced Windows EPERM for a synthetic hard link. The existing character-asset assertion still checks that linked assets are rejected. The drawer fixture still closes its browser context before draining the paired server. The final command used the approved read-only Obsidian v0.9.9.7 reference, SHA-256 4328945323c2bb3f31a1990d41b58578ed99a30e64fbb5e789a5397e8b5537d3, with a narrowly approved launch and existing offline network guards.

- Focused check/build passed. The chat experience, shell, OMP and manual-memory browser probes passed 20/20 with zero failures, skips or retries.
- Final pnpm run verify:full passed type checking, package boundaries and build at the clean runtime checkpoint. Vitest passed 354 tests in 44 files, and serial Playwright passed 69 tests. Total: 423 passed, zero failures, skips, retries or unhandled errors. The full suite ran once.
- Evidence verification passed for four PNGs. Visual review confirmed readable history and controls in both locales and synthetic-only content. The test suite covered focus restoration, viewport fit, contrast, IME, scroll, exact raw copying and OMP.

Next action is independent coordinator review of the task branch and evidence. Merge remains an owner decision.
