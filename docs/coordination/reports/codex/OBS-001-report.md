# OBS-001 · Phase 3.9.2 Cross-platform Stability

- **State** — REVIEW_READY, pending independent ChatGPT review and owner merge approval.
- **Handoff** — Codex to ChatGPT coordinator and owner, 2026-12-14 UTC.
- **Authorized branch** — `fix/phase-3.9.2`

## Baseline and isolation

| Evidence | Revision |
| --- | --- |
| Local validated main | `a8f1f1fa12cd77f58d9a9e53f4ceea38c2e3381e` |
| Original public snapshot | `c6bc4a0d977a7dafb18e699062af7fd0e1e600d0` |
| Shared Git tree of those two commits | `cf924f70d1d8f6d29242845e384bd8deccf08972` |
| Official task base, also official main at fetch | `743cc9cc8c3bb2c7cc16bcd777b392e148431420` |
| Stream handling and shutdown | `7a802d28f318cd58df07737fa575fa1285160e20` |
| Vault platform checks and startup verification | `33360a2f5efbbd3c938128edb2902c719250d75f` |

The official delta from the public snapshot consisted of coordination documents. The isolated checkout used the exact task base without joining the two histories. The owner checkout, its untracked materials, and all separate reference installations were preserved. The experimental repository supplied no code. Node 24.24.0 and pnpm 11.25.0 were used with the existing frozen lockfile. The offline store lacked registry metadata for the supply-chain check. A regular frozen install retrieved the missing metadata and passed the policy check without changing dependency versions.

## Findings and changes

1. **Confirmed cancellation classification defect.** A controlled response write reported backpressure. The existing cancel endpoint persisted `cancelled`, but aborting the pending drain promise entered the generic error path, yielding `{"type":"end","status":"failed"}` on a still-connected client. The fix uses the durable cancellation status, stops progress writes on abort, and ends a writable response with one terminal event. A disconnect removes the drain wait without publishing a reply. A connected client that does not drain within the existing five-second bound has its socket closed. The tests assert the saved cancellation, zero assistant publication, one user turn and no remaining drain listener. A normal stream asserts exactly one accepted terminal.
2. **Confirmed duplicate shutdown defect.** Two concurrent `openLocal.close()` calls on a disposable SQLite repository produced one fulfillment and one `ERR_INVALID_STATE`. This came from closing the database twice. Shutdown now shares one promise. The regression also calls close again after completion and confirms one repository close.
3. **Historical Web Streams exception remains unconfirmed on official source.** The Windows baseline emitted no unhandled stream exceptions. An isolated Node probe exercised 200 `Readable.toWeb` cancellation, error and close interleavings with zero uncaught exceptions. The production Gateway is covered with mocked HTTPS normal completion, explicit abort, timeout and upstream body disconnect. Each emits one normalized terminal outcome and closes its source once. These results do not establish the origin of the historical Linux controller exception. The Gateway adapter and response limits were left in place.
4. **No confirmed preference hydration defect.** Holding the initial preference GET showed that the shell with editable controls does not mount during hydration. The browser regression holds the GET, checks that the language control is absent, releases the saved preferences, edits language, and verifies that the change persists after reload alongside the previously saved width. No client implementation changed.
5. **Credential coverage is platform-specific.** The host explicitly rejects DPAPI work before starting a subprocess on non-Windows platforms. No alternative vault or plaintext storage was introduced. Only the three assertions that require actual Windows DPAPI are platform-gated. The two Vitest cases cover PowerShell provisioning and the paired credential API, and one browser case covers the paired credential workflow and restart. All three ran on Windows.
6. **Default launch stays local.** A smoke of the real command-line entry point in a disposable data root confirmed numeric loopback, protected session, one-use pairing and CSP. The HTTP regression checks requests with hostile Host or Origin and CSRF requirements. No hosted mode, LAN listener, bypass, response budget or authorization change was introduced.

Application source changes are limited to `apps/server/src/http.ts` and `apps/server/src/vault.ts`. Tests changed in `apps/server/{http,transport,credentials,profiles}.test.ts` and `test/browser/{credentials,workspace-hydration}.spec.ts`. The TypeScript target and dependency lockfile were preserved. No application UI changed, so new visual review captures were outside this task.

## Verification

Tests were run with loopback-only fixtures. The original profile and local data were outside the test roots. The reference preset was read during the existing offline consolidation checks and is excluded from the patch.

| Check | Result |
| --- | --- |
| Official Windows baseline | 261 Vitest and 22 Playwright passed. Zero failures or skips. |
| Windows static checks | `node node_modules/typescript/bin/tsc --noEmit` and `node scripts/boundaries.mjs` passed. |
| Production build | `node node_modules/vite/bin/vite.js build apps/web` passed. |
| Full Windows Vitest | `node node_modules/vitest/vitest.mjs run --no-color` passed 269 tests in 35 files. Zero failures, skips or unhandled errors. |
| Full Windows Playwright | `node node_modules/@playwright/test/cli.js test --reporter=list` passed 23 tests with one worker. Zero failures or skips. |
| CLI startup smoke | `node --import tsx --import ./test/child-guard.ts apps/server/src/main.ts` passed with a fresh data root. Numeric loopback, authenticated session, one-use pairing and CSP verified. |
| Linux | Unexecuted. WSL is unavailable and no local Docker or Podman runtime was found. Windows results establish no Linux pass. |

## Review

Review the two implementation checkpoints against the exact task base. The report commit on the task branch adds only this handoff. Linux validation and attribution of the historical Linux controller exception remain open. Independent review and the owner's merge approval are pending. No main write, experimental integration or live call was performed.
