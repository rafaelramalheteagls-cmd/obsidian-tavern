# OBS-008 · Search & Navigation

Codex, primary implementation engineer, to ChatGPT reviewer and owner. 2026-12-15 UTC (2026-12-14 local). REVIEW_READY on `feature/obs-008-search-navigation`.

Official runtime base `33a17c92d18c6779426a961d8b07fb4a33e0984c`. Task dispatch `5b79f542dac20fda516779be00bacaf8c5fb09a0`. Read coordination update `eeccf4705cc63ae9ab21dbfad85747a2d06d0822` separately. The isolated task checkout started clean after owner authorization. Tested implementation head `d2c7c6fc8a5792dc5a3e57309eb5b54d7efa0263`. The final report and evidence commit adds documentation only.

## What changed

Tavern tools and Studio navigation now open **Search library** or **Buscar na biblioteca**. The native dialog focuses the query, allows keyboard traversal and Enter selection, and returns focus to the opener on Escape. It keeps the underlying chat mounted. The English and Brazilian Portuguese layouts use the same controls, wrap long labels and isolate bidirectional names. Text is React-escaped and avatars use existing local asset URLs. There is no global hotkey.

### Data audit and matching

Four independent paired GETs load on open. Each produces an in-memory projection for that dialog. Typing, changing filters and paging make no catalog requests. Refresh starts new reads. Retry reads only failed sources. Per-source versions invalidate late replies on refresh or close. The dialog identifies pending and failed sources and reserves the no-match message for a complete response.

| Existing API | Searchable saved metadata and identity |
| --- | --- |
| `/api/characters` | Name, tags, collection names resolved by ID, kind and translated kind, description preview, stable character ID and current revision ID. |
| `/api/personas` | Name, tags, description preview, stable persona ID and current revision ID. Both description previews stop at 360 UTF-16 units on the server. |
| `/api/engine` | Saved preset name, optional format, stable ID and current revision ID. The three revisioned categories display the saved revision number. |
| `/api/chronicles` | Campaign titles and descriptions, session titles, branch names and standard localized aliases, parent labels and IDs. Session and branch availability follows the campaign. Configuration ID is used for validation. |

The chats list lacks complete campaign and archive metadata. It stays in the existing sidebar and conversation refresh. Search never requests individual chat histories. It ignores unused data in the standard responses, including greetings and provider preferences. It does not search card definitions, prompts, private notes, reasoning or message text. No persisted query, shared metadata cache, index or server change.

All terms must occur as literal substrings across the selected fields. The query is capped at 120 UTF-16 units. Matching normalizes whitespace, Unicode decomposition and lowercase, folds Latin accents, sharp S and final sigma, and retains non-Latin marks. Original display text remains intact. Results sort by normalized name, kind and ID. Eight-character ID prefixes expand on same-category collisions. Category and active/archived filters precede explicit pagination at 24 results per page.

### Exact navigation and safety

- Character, persona and preset selections read the existing editor by ID and revision. A mismatched head, ID or archive state fails visibly. An unavailable item does not fall back to a title match. Opening a preset in Module Manager never applies it. Historical revisions remain accessible through existing editor history.
- Campaigns open by ID. Before chat navigation, Chronicles is reread to check campaign, archive status, session configuration and branch membership. Session results explicitly resume the main branch (session ID). Branch results resume the named branch by its own ID. The current session and branch are marked separately.
- Only an explicit conversation selection calls `POST /api/sessions/resume`. Existing bookkeeping updates active recents. Archived sessions stay read-only with unchanged recents. The selected branch response is checked before the sequenced chat refresh. A failed follow-up read can leave the active session's recency updated. No automatic retry.
- Search and dismissal preserve branch, draft and reading position. Switching branches requires confirmation for an unsent draft and clears it only after successful refresh. Dirty editor confirmation includes same-route replacement. Leaving Settings through a result asks for confirmation because edits can be local. Browser Back restores the prior route, without promising an editor navigation stack.
- Generation, pending reviews, unresolved candidates, connection synchronization, preset writes or recovery and loading a branch block search. Resume uses the existing refresh sequencing. The Scene Dashboard test switches between contradictory accepted reports on main and fork and verifies that navigation adds no generation.

### Checkpoints and files

| Commit | Files and purpose |
| --- | --- |
| `510634b` | `apps/web/src/library-search.ts`, `test/library-search.test.ts` and initial audit. Five matcher and projection cases include 506 colliding prefixes. |
| `dadbb77` | Lazy `LibrarySearch.tsx`, `library-search.css`, `icons.tsx`, `style.css` and `main.tsx` in the web app. `CharacterLibrary.tsx`, `PersonaWorkspace.tsx` and `EngineWorkspace.tsx` accept a verified editor. Existing Chronicles handles campaign selection. |
| `31bef70` | Four new cases in `test/browser/library-search.spec.ts`, one new branch isolation case in `scene-dashboard.spec.ts`, guard assertions there and in `quick-presets.spec.ts`. |
| `368e3b0` | Main-branch hint, localized kind matching, stable dialog placement and an additional unverified-save assertion in `quick-generation.spec.ts`. |
| `d2c7c6f` | Keep a single keyboard-accessible search entry per workspace in `main.tsx` to preserve the Tavern drawer tab order. |

## Offline verification

Windows, Node 24.24.0, pnpm 11.25.0, frozen dependencies, installed Chrome via `TAVERN_CHROMIUM` and the approved read-only consolidation fixture via `TAVERN_ENGINE_REFERENCE`. Browser configuration uses one worker with zero retries.

| Command | Result |
| --- | --- |
| `pnpm run check` | TypeScript and package boundaries passed. |
| `pnpm run build` | Vite 8.4.2 passed. Main `index-BJEnJe5p.js` 514.46 kB minified (+2.49 kB, +0.49% from 511.97), 153.86 kB gzip (+0.73 from 153.13). Separate lazy search JS 9.72 kB and CSS 2.47 kB. Existing 500 kB warning remains. |
| `pnpm run test --no-color test/library-search.test.ts` | 5 passed. |
| `pnpm run test --no-color` | 298 passed in 38 files, 13.28 s. All 293 previous cases plus five new. No skips, failures or unhandled errors. |
| `pnpm run browser --reporter=list test/browser/library-search.spec.ts test/browser/scene-dashboard.spec.ts --workers=1 --repeat-each 2 -g 'finds exact\|explicit resume\|isolates failed\|paginates hundreds\|library branch\|withholds stale'` | 12 passed in 29.2 s, covering two runs each of six navigation and stale-response probes. |
| `pnpm run browser --reporter=list test/browser/characters.spec.ts --repeat-each 2` | 2 passed in 11.3 s during investigation of the first full run. |
| `pnpm run browser --reporter=list test/browser/library-search.spec.ts test/browser/scene-dashboard.spec.ts test/browser/shell-probes.spec.ts --workers=1 --repeat-each 2 -g 'drawer keyboard\|finds exact\|explicit resume\|isolates failed\|paginates hundreds\|library branch\|withholds stale'` | After the drawer change, 14 passed in 30.9 s with no skips or retries. |
| `pnpm run browser --reporter=list` | Final run passed 51 in 2.6 min, including all 46 previous cases, five new cases, read-only reference consolidation and Windows DPAPI. Zero failures, skips or retries. Combined total 349 of 349. |
| `git diff --check` and protected paths comparison against dispatch | Clean. Existing assertions retained. Server, packages, API client, dependency files, runner configuration and lockfile unchanged. |

### Investigation of the first browser run

The first full run passed 49 of 51 in 3.4 minutes. The original drawer probe reached Language instead of Close after its keyboard walk. A duplicate entry in the Tavern drawer added a tab stop. The final UI keeps the Tavern toolbar button and the Studio navigation button, including its mobile drawer. The original keyboard assertion is unchanged.

The character case timed out at 45 s with the final duplicate heading already visible in the failure snapshot. The exact waiting point was not established. Two isolated repetitions passed unchanged, and the case passed in 3.0 s in the subsequent full run. No timeout extension, automatic retry or change to that test.

## Evidence and limitations

[12 actual desktop and mobile screenshots with reproduction steps](../../../evidence/obs-008/INDEX.md) cover EN and PT-BR, duplicate and revision selection, filters, a synthetic failed source, empty results, RTL text and pagination. The browser fixture added 240 characters and 120 personas with one tag. All 360 matched, 24 rows mounted, and the persona filter returned 120. The two final focused runs measured 392 and 365 ms to open the dialog and complete reads, then 23 and 13 ms to fill the query and verify results, including Playwright overhead. The complete final run measured 407 and 12 ms respectively. These are local observations. Each dialog stores the four projections until dismissal and scans them linearly per query. Much larger libraries may incur higher load, CPU and memory costs.

Search tests recorded zero off-origin or inference requests, four catalog reads on a fresh open and no per-keystroke reads. A simulated failed Personas request recovered with just that GET. Tests rejected stale results after refresh and reopen and a changed character head. Closing preserved the draft and scroll. The navigation fixture observed zero writes across editor and campaign visits, and only three explicit resume calls across the accepted fork, main session and archived session selections. Branch records, session configurations and default persona were preserved.

The catalog is a snapshot. Reopen or refresh to see changes from other tabs. Selection checks reduce stale navigation but do not make multiple API calls atomic. Search targets saved heads only. Entering focus mode intentionally hides workspace controls until focus mode is exited. Linux was unavailable on this host (no installed WSL environment, Docker or Podman). Mobile verification used Chrome viewports. Physical devices, other browsers and external providers were not tested. No live inference or reference edits.

No outstanding implementation blocker. Next action is independent ChatGPT review of this task diff and evidence. Owner approval is required before merge. No main update or subsequent task.
