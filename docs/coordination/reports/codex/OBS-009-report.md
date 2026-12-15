# OBS-009 · Appearance Studio

Codex, primary implementation engineer, to ChatGPT reviewer and owner. 2026-12-15 UTC. REVIEW_READY on `feature/obs-009-appearance-studio`.

Official runtime base `cd17a47eec1d5d53b633e27fb2cffa49aeab0b24`. Dispatch `ea5186e09c3c3d8678c9ffa95571945ca2d58f38`. The isolated checkout was clean. Verified application and test head `97046c588495af8c1db8e10fe7269340eb605a38`. The following handoff commit contains only this report and the [indexed evidence](../../../evidence/obs-009/INDEX.md).

## Owner workflow

Open **Settings → Appearance → Appearance Studio** or **Configurações → Aparência → Estúdio de aparência**. Use the native dialog's theme tiles or profile selector to preview Obsidian Classic, Midnight, Parchment or Arcane. Built-ins have no edit or delete operation. The preview uses the shared narrative renderer, code styling, player row and OMP Fields component with fictional data. The preview shows a proportional width sample. The conversation uses the actual 640, 840 or 1020 px maximum.

- **New profile** starts from current colors and reading preferences. **Duplicate** copies the selected saved version. A custom profile can be renamed or edited without changing its UUID.
- **Save** updates the library. **Apply** sets a snapshot of the selected colors and reading values. Saving a new version of the active profile does not silently apply the edit. The active label identifies the source profile. The preview may show a different saved version or draft.
- **Cancel** discards only the staged changes. Escape while editing asks before discarding. The dialog blocks closing during a pending commit. Deletion requires confirmation. Deleting the active custom profile restores Classic and default reading values.
- **Reset draft** restores Classic values in the editor. **Reset appearance** in Settings applies Classic and restores reading defaults while retaining the custom library. The pre-existing direct reading controls outside the editor still save immediately and do not edit a stored profile. **Reset workspace** retains its layout scope.
- Text controls cover narration, dialogue, italic, bold, player and speaker colors. Advanced covers background, panel, accent, border, foreground and secondary text. Each has a native picker and keyboard hex field. Color changes make no preference requests. Contrast below 4.5 against either base surface produces a warning. Low contrast for interface text, accent or secondary text blocks saving/applying. Authors may intentionally select low-contrast narrative colors after a warning. The measurement covers base colors, not every possible interaction or rendered pixel.

## Dialogue and fidelity

The web presentation parser recognizes straight double quotes `"…"`, curly `“…”`, low-opening `„…“` and double guillemets `«…»` within ordinary paragraph lines. Several pairs may occur in one line. Apostrophes and single quotes are ordinary punctuation. This is typographic styling. It makes no claim about speakers or thoughts.

The scanner walks already parsed inline runs and splits only the displayed parts, preserving punctuation, spaces, Unicode and direction. Both delimiters receive dialogue color. A complete quote takes color precedence over emphasis or strong while retaining their type style. Outside it, italic and bold take precedence over player or narration base colors. Markdown headings, lists and blockquotes retain their own structure. No pairing across lines, inline code or block boundaries. Escaped delimiters are skipped. Empty and unfinished pairs are literal. Ambiguous nesting, mismatched closers and suspicious straight-quote boundaries cause conservative fallback within a run. HTML, links, malformed markup and protocol-like input stay out of quote detection. The original limits remain 32,768 UTF-16 units, 1,024 lines and 1,024 marks shared with Markdown. Excess returns literal text.

Streaming deltas and Continue suffixes remain provisional. Accepted text is rendered again on completion. OMP coloring is limited to parser-attested prose, excluding streaming and raw modes. Tracker and diegetic records, diagnostics and dashboard provenance bypass quotation processing. No change to stored text, copy/raw operations, prompt compilation, OMP schemas, generation or history.

## Preferences, migration and exchange

The strict workspace schema accepts an optional appearance library with at most 16 custom UUIDs, unique IDs and a valid active reference. Missing library means Classic colors with the existing reading values. Loading legacy files does not write a migration or force profile defaults. The paired server still replaces the same JSON file by temporary file rename. Its only handler change preserves an existing library when a legacy full preference POST omits the new property. The explicit reset sends a defined library. Tests exercised a legacy file, later legacy write and rejection without replacing the last good file.

Profile values are a static allowlist of 12 six-digit RGB hex colors and six reading controls covering font, size, spacing, width, avatars and covers. The active custom palette is snapshotted separately. Layout, navigation, access, language, exposed reasoning, auto repair and all OMP preferences stay global. No database or account change.

The hook hydrates before exposing the workspace and validates both the local mirror and the paired response. Existing direct controls are optimistic. Profile commits publish to React and the local mirror only after verification. One queue constructs requests at execution time, preserving newer direct edits. Each operation checks the current server snapshot against the acknowledged version and verifies the POST response. A conflicting read stops the write. A failure leaves the profile draft available. Explicit retry can reconcile a previously committed identical result without a second POST. There is no automatic retry. A failed initial read requires reload to reestablish the baseline. The GET and POST are separate operations with no atomic cross-window compare-and-set. Open unsaved drafts live only in the tab.

A single version 1 JSON file contains only name, palette and reading settings. Input is bounded to 4 KiB before reading and again before strict UTF-8 decoding. Names have a 40-unit limit, restricted characters and checks for common credential prefixes. Arbitrary user-chosen names cannot be certified secret-free. Use a public display name when sharing. IDs, private application settings, local paths, conversation content and credentials are not projected into export. Schema checks reject unsupported versions, extra keys including prototype keys, unsafe colors, URLs and executable style values. Import stages a preview with a fresh identity. Duplicate names require renaming before confirmation. No automatic application or overwrite.

## Implementation checkpoints

| Commit | Scope |
| --- | --- |
| `eb5ffb6` | Bounded quotation projection in narrative-markdown, NarrativeText and OmpResponse, dialogue tests and initial audit. |
| `1dc9791` | Additive contract, legacy preference handler, appearance helpers, queue and focused tests. |
| `8acf2e6` | Lazy bilingual editor, shell palette, previews and Settings integration. |
| `97046c5` | Queue ordering, Classic surface retention, speaker color, file persistence and five additional browser cases in the existing synthetic chat harness. |

## Verification

Windows, Node 24.24.0, pnpm 11.25.0, installed Chrome via TAVERN_CHROMIUM, frozen dependencies and approved read-only TAVERN_ENGINE_REFERENCE. No live inference. The browser runner uses one worker and zero retries.

| Command | Result |
| --- | --- |
| `pnpm run check` | TypeScript and package boundaries passed. |
| `pnpm run build` | Vite 8.4.2 passed. Main index-C21KilaK.js 521.11 kB minified versus 514.46 kB (+6.65 kB, +1.29%). Gzip 156.54 kB versus 153.86 kB (+2.68 kB). Lazy editor JS 12.50 kB and CSS 5.79 kB minified. Existing 500 kB warning remains. |
| `pnpm run test --no-color test/appearance.test.ts test/dialogue.test.ts` | 10 passed in 1.46 s. |
| `pnpm run browser --reporter=list test/browser/chat-experience.spec.ts test/browser/workspace-hydration.spec.ts test/browser/shell.spec.ts --workers=1 --repeat-each 2` | 20 passed in 1.5 min, covering two runs of persistence, hydration, streaming, reader scroll, keyboard and rendering checks. |
| `pnpm run test --no-color` | 308 passed in 40 files in 13.65 s. All 298 previous cases plus 10 new. Zero failures, skips or unhandled errors. |
| `pnpm run browser --reporter=list` | 56 passed in 3.4 min, including all 51 earlier cases and five new cases. Read-only reference consolidation and Windows DPAPI passed. Zero failures, skips or retries. Combined total 364 of 364. |
| `git diff --check` and path review | Clean. No changes to dependencies, lockfile, test runner, database, security policy, generation, prompt or OMP engines. |

The first new browser probes exposed pairing being counted before the tested action and a reload check running before the shell mounted. The probes now await the actual UI. The next run caught interface accent overriding the speaker color. The CSS was corrected and all six colors checked via computed styles. A swipe test initially queried a single span before the previous three spans had been replaced. It now waits for the exact one-element list. No previous case, assertion or timeout was relaxed.

The tests capture 16 real screenshots and check focus, mobile fit, settings preservation, malformed imports, active deletion, ambiguous saves, exact clipboard and Continue content, temporary streams, swipes, literal OMP fields and branch continuity. The appearance-only fixtures observed only explicit preference writes and no external requests. The separate chat checks use synthetic in-process replies. The prior intermittent character timeout was not reproduced in the final run. Its original cause remains unknown.

## Deferred and unverified

Backgrounds deferred after asset audit. CharacterAssets validates and normalizes images to content-addressed WebP. Upload persists before a preference commit and returns only an ID. The deletion guard tracks character, persona and campaign references. There is no draft lease or atomic cleanup across asset and preference storage. Canceled drafts or failed commits could strand uploads or race shared references. No changes to the asset lifecycle or CSP.

Campaign bindings, per-NPC colors, automatic palette extraction, custom code, external fonts and additional optional geometry controls are outside this delivery. WSL was not installed and Docker and Podman were unavailable. Mobile evidence uses Chrome viewport emulation. No physical-device, Linux, other-browser, assistive-technology or provider certification.

Next action is independent ChatGPT review of the task branch and evidence. Owner approval is required before merge. No subsequent task has started.
