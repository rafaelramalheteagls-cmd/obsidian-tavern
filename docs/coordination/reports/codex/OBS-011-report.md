# OBS-011 Manual Chat Memory

- Status **REVIEW_READY** · 2026-12-15 20:19 UTC
- Branch `feature/obs-011-manual-memory`
- Dispatch base `e0b1c85220f040091a20453bbca4511c7d9d9660`
- Runtime base `fba50d4efd13c697dd402b01dd4e3f8a7a66e92e`
- Verified runtime checkpoint `2b51276e1abc09af5d0faa822367b0e8ad332259`
- Final test checkpoint `f815ce1dac067f387599e66e9840d41ea8fdd36d`

Manual memory is an explicit branch-scoped save with an immutable configuration delta and an accepted anchor. Edits, toggles and clears use an atomic configuration/head/epoch check. Forks and rollback recovery branches start empty. Rollback or replacement can exclude the saved entry, and the panel supports explicit reanchoring after review.

Both planners budget one literal, required state block against the actual generation base. Impersonate, tracker repair and writing requests exclude it. Approved payloads bind the inspected configuration, memory provenance and exact request. Historical evidence uses the pinned revision and keeps memory-bearing prompt content on its source branch. Inspector copies and exports omit memory-bearing messages.

The editor discloses transmission in eligible roleplay requests and supports revert, conflict recovery, explicit clear and a local token estimate. Database schema version and dependencies are unchanged. Each memory save stores at most 8,000 UTF-16 units, and prior revisions remain in the local database and its backups after disable or clear.

## Verification

Windows, Node 24.24.0, pnpm 11.25.0, installed Chrome 159.0.8154.59 and the existing dependency tree. The full suite used the approved read-only Obsidian v0.9.9.7 reference (SHA-256 `4328945323c2bb3f31a1990d41b58578ed99a30e64fbb5e789a5397e8b5537d3`). No live provider calls.

- Focused unit and integration checks passed with 46 tests. The final lineage and Inspector privacy checkpoint repeated the affected tests with 15 passes. The focused Playwright run passed four desktop/mobile EN/PT-BR cases.
- The initial full run passed check/build and stopped during Vitest at an existing Windows hard-link assertion blocked by the sandbox. That run recorded 353 passes, one failure and zero skips. Playwright did not run in that attempt.
- Two full runs outside the sandbox passed check/build and all 354 Vitest tests. Each Playwright run recorded 68 passes and a timeout in the existing drawer keyboard probe. A focused run passed both probe tests in the sandbox. A traced reproduction outside the sandbox with the Scene Dashboard suite recorded six passes and the same timeout after the final drawer assertion. The fixture now closes the browser context before the paired server. Both probe tests passed under the same outside-sandbox permissions after that change. Existing assertions and timeouts were preserved.
- The final full run passed type checking, package boundaries and build, then passed **354 Vitest tests in 44 files and 69 serial Playwright tests**, for 423 total. There were zero failures, skips, retries or unhandled errors.
- `verify:evidence` validated eight indexed PNGs at their documented dimensions. Visual review confirmed the saved and rollback-excluded states, both localizations, readable controls and synthetic content.

The main JavaScript bundle is 532.96 kB minified, up 1.59 kB from the reported baseline. The lazy editor adds 6.21 kB JavaScript and 0.76 kB CSS minified. The existing Vite chunk-size advisory remains. Mobile evidence uses Chromium viewport emulation. Physical devices and live provider interpretation were outside the verification scope.

[Indexed captures and reproduction](../../../evidence/obs-011/INDEX.md)

Next action is independent coordinator review of the published branch. Merge requires owner approval.
