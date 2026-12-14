# OBS-006 · Chat Experience

- **State** — REVIEW_READY, pending independent review and owner merge approval.
- **Handoff** — Codex to ChatGPT reviewer and owner, 2026-12-14 UTC.
- **Branch** — feature/obs-006-chat-experience.
- **Official runtime base** — 7cd0d007a39f932df36199f0774724dbcdd5c4c0.
- **Official dispatch** — 41bbf460a5b19524b3745ac46646e4887925c1d1.
- **Verified implementation head** — 6fa23842184999e5f9df40ede116348ece04312e.
- **Recorded main bundle baseline** — 504.70 kB minified.

The dispatch changes coordination documents only. The isolated official checkout protects the owner installation and its untracked material. The TavernStudio and ecosystem briefs provide context. This slice uses original frontend code and synthetic fixtures.

## Narrative and control audit

The Tavern has distinct display paths for greetings, accepted user and assistant messages, the pending user turn, streamed assistant text, plain and structured Continue, and proposed or partial responses. OMP presentation owns its structure and takes spans from the existing parser. Tracker, diegetic, pending structured, raw, and diagnostic paths stay separate. Composer text, copy, raw source and narrative commands use stored strings.

The current branch, alternative, recovery and authorization guards are implemented in App. That remains the action owner. The composer retains Enter to send or review, Shift+Enter for a line break and IME protection. Reading position is tracked separately from following the bottom.

## Planned files and checks

A bounded narrative parser and shared React renderer, contextual message controls, the App and stylesheet, the existing OMP prose branch, focused offline tests, and evidence. Verify real generated DOM, raw copy, OMP structure, accepted ancestry, pending-stream behavior and resize, alongside every existing Windows test. Keep the server, API transport, contracts, lockfile and reference projects outside the change.

## Presentation and behavior

- narrative-markdown.ts and NarrativeText.tsx create only React text, paragraphs, emphasis, strong, code, blockquotes, flat lists and headings. Plain lines and literal fragments retain spacing. Fully quoted paragraphs get dialogue styling, and emphasis marks action through typography. Speaker names come from the existing message metadata.
- Ordinary greetings, accepted messages, pending user turns and unstructured candidates share the renderer. OmpResponse.tsx supplies only parser-attested prose spans. Tracker values, diegetic text, unparsed structure and structural diagnostics use their prior rendering paths. Raw mode and the Raw Response dialog show the original string. The copy action reads the stored revision text rather than the rendered DOM.
- The current stream renders incomplete prose as text. A completed OMP prose span can use Markdown once the parser has moved on to later structure. For plain Continue, the accepted formatted prefix stays visible once and the streamed suffix is appended literally until completion. The accepted result is then formatted from its own stored revision.
- MessageActions.tsx keeps copy and edit in the header and groups Raw Response, Branch here and Roll back here in a contextual disclosure. Escape restores its trigger, and closing the raw dialog returns focus there. Tail generation, swipe controls, repair and partial recovery continue to use the existing commands and guards. Selecting another swipe keeps an unsent draft in the same conversation.
- The composer expands with multiline input up to its existing viewport cap. Enter, Shift+Enter and IME composition retain their existing behavior. Scroll restoration uses the OBS-003 reading-versus-follow state and responds to content, composer and viewport resizes.

## Markdown subset and limits

The supported syntax is conservative. Column-start hash headings, paragraph and ordinary line breaks, single-level emphasis/strong with asterisks or underscores, matched backtick inline code, complete backtick fences, flat unordered and numbered lists, and block quotations. Numbered items preserve the explicit ordinary numeric value when rendered. Heading levels are constrained within the message hierarchy. Font, size, line spacing and reading width honor workspace preferences.

Links, images, raw HTML and protocol-like tags do not create markup or URL-bearing elements. Recognizable HTML and link lines are literal, including their punctuation. Text containing an OMP-like tag outside a parser-projected span also stays literal. Unclosed fences and unmatched delimiters remain visible. The renderer preserves Unicode and uses automatic writing direction. It does not interpret nested Markdown, tables, alternate fence syntax, inline link destinations or HTML attributes. Original bytes and line endings remain available through raw and copy. Parsing is bounded at 32,768 UTF-16 code units, 1,024 lines and 1,024 formatting marks. Above a bound, the entire message uses literal text.

## Offline evidence

The new browser fixtures exercised the production app, real persistence and the existing OMP/Chat Engine with a local synthetic gateway. Browser and worker traffic were restricted to numeric loopback. A hostile fixture contained a protocol URL, scripts, an iframe, remote and data images and an unfinished fence. The prose subtree contained zero executable or URL-bearing elements, with zero external requests. The browser verified clipboard arguments and raw dialog text against the exact accepted source.

The continuity fixture exercised a cancelled and an accepted Continue, Studio return, resize, following the bottom, selection of prior and next replies, and impersonation through the composer. Fork and rollback preserved the original branch. The structured fixture verified partial block withholding, bold and emphasis in prose only, exact literal tracker and diegetic fields, and raw rendering when native OMP was disabled. The original OMP and Phase 1.3 cases continue to exercise native/immersive presentation, repair, partial recovery and authorization.

## Verification

Windows used Node 24.24.0, pnpm 11.25.0 and installed Chrome. The full suite set TAVERN_CHROMIUM to installed Chrome and TAVERN_ENGINE_REFERENCE to the approved read-only reference fixture. The reference was used only by the existing consolidation test. OBS-006 fixtures and captures used synthetic data.

| Checkpoint or command | Result |
| --- | --- |
| Initial implementation 123d7aeb5f6ecb81305981de4dddba38fad4eeec | TypeScript, boundaries, build and 13 parser tests passed. The first targeted browser run passed 7 of 10. Two branch-path selectors needed to open the new disclosure, and the RTL locator needed to select the user row now that the greeting is also directional. All original action and text assertions were preserved. |
| Verification checkpoint d65a01c46f1035e51fd6684128b716893cde2a57 | Targeted browser rerun passed 10 tests in 31.8s. The new cancellation fixture waits for the Stop response before releasing further output. The OMP and reliability cases open the message disclosure for their original Raw Response assertions. |
| Loopback fixture checkpoint 6fa23842184999e5f9df40ede116348ece04312e | The first full browser run passed 41 cases and timed out waiting for completion after partial text in the timer-driven interactive fixture. The fixture now releases the next chunk after the browser observes the prior phase. Its original assertions stayed intact. The updated case passed three consecutive runs in 18.3s. |
| pnpm run check | TypeScript and package boundaries passed. |
| pnpm run build | Passed. Main JS was 511.02 kB minified and 152.80 kB gzip. The confirmed OBS-005 baseline was 504.70 kB minified and 150.31 kB gzip, a change of +6.32 kB minified (+1.25%) and +2.49 kB gzip. Vite still reports its existing chunk-size warning. This is bundle size evidence. |
| pnpm run browser --workers=1 --repeat-each 3 --reporter=list test/browser/chat-experience.spec.ts test/browser/shell-probes.spec.ts | 15 passed in 30.6s with one worker. Zero failures, skips or retries. |
| pnpm run test --no-color | 282 passed in 36 files in 11.80s. Zero failures, skips or unhandled errors. |
| pnpm run browser --reporter=list | 42 passed in 2.6m with one worker, including the approved read-only reference consolidation and Windows DPAPI checks. Zero failures, skips or retries. |
| git diff --check and protected-file compare | Clean. Server, packages, API transport, dependencies, lockfile and Playwright configuration match the dispatch. |

[Eleven running-app captures and reproduction steps](../../../evidence/obs-006/INDEX.md) cover desktop and mobile in EN and PT-BR. The handoff commit adds this report and the captures to validated task head 6fa23842184999e5f9df40ede116348ece04312e.

## Limits and review

The subset favors predictable literal output for constructs outside the supported grammar. Streaming text can reflow once when its accepted representation formats. The bundle comparison does not measure browser latency. Linux remains unverified because WSL, Docker and Podman were unavailable. The mobile runs used Chrome viewports, and no physical device or external provider was exercised. Independent ChatGPT review and the owner's merge approval are pending.
