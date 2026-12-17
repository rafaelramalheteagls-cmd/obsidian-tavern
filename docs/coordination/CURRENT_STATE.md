# Current state — 2026-12-17 UTC
Official runtime: OBS-013.2 and OBS-013.2.1 merged via PR #17 at 4b8859279582d210cf703143164b9d64c21607ee. Last reported Windows baseline: 386 Vitest + 73 Playwright = 459 passes, zero reported failures/skips/retries/unhandled. Coordinator review was static; tests were not independently rerun. Verify actual refs.
Latest handoff: [OBS-013.2 Lorebook Studio](tasks/OBS-013.2.md) REVIEW_READY on feature/obs-013.2-lorebook-studio. Tested checkpoint 65ad720bd855da7bea9261926d98ef9eefa60355. The offline regression passed 381 Vitest and 73 Playwright tests with zero failures, skips, retries or reported unhandled errors. [Report](reports/codex/OBS-013.2-report.md) · [EN/PT-BR desktop and mobile captures](../evidence/obs-013.2/INDEX.md).
Review corrections: OBS-013.2.1 REVIEW_READY on the same local branch at tested checkpoint 32efdab473d54c029010f407e5e2e0d0b74410aa. The offline regression passed 386 Vitest and 73 Playwright tests with zero failures, skips, retries or reported unhandled errors. [Report](reports/codex/OBS-013.2.1-report.md) · [EN/PT-BR desktop and mobile captures](../evidence/obs-013.2.1/INDEX.md).
Architecture: paired local Node/Fastify + React/TS, SQLite, immutable configuration/branch/revision lineage. Studio schema 6 stores normalized inert lorebooks with stable entry IDs, immutable revisions, archive and restore, reviewed exchange and extraction, and exact character/session pins. Existing World Info adapter supports standalone ST 1.19.1 and bare V2/V3 with 256 KiB, 32 levels, 24,000 nodes, and 1,024 entries. Prompt behavior, embedded cards and manual-memory lineage are preserved.
OBS-012 main JS 533.46 kB minified; synthetic long chat responsiveness improved, physical devices and real providers unverified. Windows hard-link sandbox preflight and fixture cleanup retained. Full final regression required.
Lean v3.5 Adaptive merged via PR #18 at ceed9ccb5b18cee743ba84d1c91b2bbae00d4a9d. Local validation: 386 Vitest + 73 Playwright = 459 passes, zero reported failures, skips or flaky results. Coordinator review was static. The earlier intermittent New alternative failure did not recur; its exact cause remains unconfirmed.

[OBS-013.3A](reports/codex/OBS-013.3A-report.md) merged at 10820fce5776ea77de9f3a2e8eecb27c810a7f0e. Reported baseline 405 Vitest and 73 Playwright.

[OBS-013.3B.1 Lorebook Simulator](tasks/OBS-013.3B.1.md) AUTHORIZED on feature/obs-013.3b1-lorebook-simulator. Precision. Read-only Studio simulation only. Runtime integration and B.2 require separate authorization.

REVIEW_READY · [B.1 report](reports/codex/OBS-013.3B.1-report.md) · [EN/PT-BR evidence](../evidence/obs-013.3b1/INDEX.md). Tested tree committed as 9d414b43db6cfa4b03299f9fa52432746587be29. Full offline verification passed 409 Vitest and 77 Playwright with zero failures, skips, retries or flaky results. Independent coordinator review next.

B.1 merged at c4f89a96daa2606bb86d3a8569897d1764139e54. [B.2 runtime integration](tasks/OBS-013.3B.2.md) AUTHORIZED on feature/obs-013.3b2-lorebook-runtime, Precision.

B.2 REVIEW_READY · [Runtime report](reports/codex/OBS-013.3B.2-report.md) · [EN/PT-BR evidence](../evidence/obs-013.3b2/INDEX.md). Tested implementation 535c3af1f9b411bfb7a6f015c813d329a56b9b3d. Offline verification passed 420 Vitest and 81 Playwright with zero failures, skips, retries or flaky results. Independent coordinator review next. Runtime lore defaults off and requires explicit consent to the saved session pins.

OBS-013.3B.2 merged via PR #21 at 819477ebc326f3491170df17cd02bdc43a317d7a. Reported baseline 420 Vitest and 81 Playwright passes. This delivers the basic approved OBS-013.4 scope. Advanced lore rules, inheritance and unsupported placements remain deferred.

[OBS-014.1 Regex Compatibility Foundation](tasks/OBS-014.1.md) REVIEW_READY on feature/obs-014.1-regex-foundation, Precision. [Report](reports/codex/OBS-014.1-report.md). Clean tested commit 73642dc6306a6506bfe97a6935e5ec6339e2167f passed 428 Vitest and 81 Playwright tests with zero failures, skips or retries. Structural projection only. Independent ChatGPT coordinator review next under AGENT_PROTOCOL. Display and Studio (OBS-014.2) and prompt transformations (OBS-014.3) remain separately gated.

OBS-014.1 merged via PR #22 at 8a9412c5a56e6a54965fc4589ca3647f85cb1dab. Reported baseline 428 Vitest and 81 Playwright passes.

[OBS-014.2A Isolated Regex Execution Engine](tasks/OBS-014.2A.md) REVIEW_READY on feature/obs-014.2a-regex-execution-engine, Precision. [Report](reports/codex/OBS-014.2A-report.md). Clean tested SHA 52ad929755ddb817dacadc549bc03be0e922f2e9 passed 440 Vitest and 81 Playwright tests with zero failures, skips or retries. Host-only synthetic verification. No display integration, activation or prompt changes. Independent coordinator review next.

OBS-014.2A merged via PR #23 at 9d305bd820e7c4118e5cab809d937295848b8e35. Reported baseline 440 Vitest and 81 Playwright passes.

[OBS-014.2A.1 Regex Compatibility Expansion](tasks/OBS-014.2A.1.md) REVIEW_READY on feature/obs-014.2a1-regex-compatibility-expansion, Precision. [Report](reports/codex/OBS-014.2A.1-report.md). Clean tested commit 9f51f25447183b9856ba2fe33f05d8beff4bc173 passed 447 Vitest and 81 Playwright tests with zero failures, skips or retries. Isolated synthetic verification only. The intervening main commit bfda070 changed README.md only. Independent coordinator review next.
