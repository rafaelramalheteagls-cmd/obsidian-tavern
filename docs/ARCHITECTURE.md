# Architecture recommendation

**Approved architecture.** Use a local modular monolith with one application service and one SQLite writer per data root. The same use cases serve a local web client, a desktop shell and a headless test driver. Keep distribution and operating-system concerns outside the generation loop. The package table defines allowed boundaries. Only packages needed by the current slice are created.

**Assumptions.** A single local owner can have multiple windows. Local disk is available, network may be absent, and a model can run locally or remotely. Sharing, cloud sync, public hosting, concurrent writers on a network share and arbitrary extensions require a separate design. See [decision log](DECISIONS.md) for stack alternatives.

## Approved pnpm workspace

An arrow in the dependency column means a permitted **direct internal import**. Absence forbids an import. Contracts are serialized application boundaries. Domain types are internal and mapped explicitly. External libraries remain subject to the boundary rules.

| Path | Responsibility | May import |
| --- | --- | --- |
| `apps/web` | React views, localized composer, alternatives, render-only stream state, accessibility | `contracts` |
| `apps/server` | Composition root, Fastify boundary, authenticated loopback sessions, transactions, egress, vault and stream lifecycle. Also exports a headless application factory without starting a listener. | `contracts`, `core`, all engines, `provider-gateway`, `compatibility`, `database` |
| `apps/android` | Capacitor app: runs the shared host (`apps/server/src/host.ts`) in a worker with Android adapters for storage, keys, provider requests and images. See [Android](ANDROID.md) | the shared host files, `apps/web` entry, `contracts`, `core`, `database/portable`, `provider-gateway`, `compatibility` |
| `packages/contracts` | Versioned DTOs, Zod input/output schemas, error codes and event vocabulary, no domain persistence objects | none |
| `packages/core` | IDs, immutable revision and state values, generation intents, errors, deterministic time/random interfaces and ports for storage, generation and counting | none |
| `packages/chat-engine` | Derive valid operation, base, candidate, draft and commit plan. Check revision preconditions and promotion policy. | `core` |
| `packages/character-engine` | Resolve versioned card, greeting, persona, participant identities and speaker facts | `core` |
| `packages/lore-engine` | Select scan sources, evaluate activations with bounded recursion, produce placement blocks and proposed timer changes | `core` |
| `packages/memory-engine` | Validate source lineage, rank allowed memories, plan invalidations and summary jobs | `core` |
| `packages/world-engine` | Validate typed deltas, reduce a base snapshot, enforce actor knowledge and compute a state digest. Keeps the state of the story from [observations](architecture/EVIDENCE_BOUNDARY.md), whatever preset they come from | `core` |
| `packages/prompt-engine` | Resolve ordered modules over supplied projections, evaluate safe macros, place blocks, budget and trace. `orchestrator.ts` chooses the summaries, facts and old passages; ranking and search come from the caller | `core` |
| `packages/provider-gateway` | Implement generation and counting ports, adapter registry, capability validation, rate queue and normalized events. Receive restricted transport and secret resolver from host. | `core` |
| `packages/compatibility` | Decode foreign data into staged domain values and diagnostics, preserve provenance, project exports. Receive bounded bytes from host. | `core` |
| `packages/database` | Implement repository and transaction ports, migrations, compare-and-swap, outbox and backup | `core` |

**Boundary rules.** Sibling engines exchange values through the application service. No engine accesses a framework, DOM, filesystem, clock, random global, database driver, HTTP stack or provider SDK. Adapter implementations may use their own infrastructure. The browser client never imports the server to reach around the process boundary. Test package exports and the import graph in CI, including type-only imports, transitive browser bundles and forbidden deep paths. Keep test drivers in the owning package or a host-side integration suite. An empty directory per future package provides no useful guarantee.

## Execution path

1. An authenticated client submits a versioned command with request ID, branch ID, expected head and epoch, intent, target if applicable, and profile reference. The service validates it, maps localized errors by code and deduplicates retries. It owns the authoritative snapshot. In normal mode an explicitly sent user message is committed once, independently of the reply.
2. Chat resolves history, trigger and state base. Character resolves actor and persona. World projects only facts visible to that actor. Memory selects eligible evidence. Lore scans this frozen input and returns provisional effects. Prompt consumes the projections, model budget and preset revision. See [Prompt engine](PROMPT_ENGINE.md).
3. The gateway validates the final provider projection, reserves an attempt and opens the stream outside any write transaction. The UI receives only sanitized, ordered progress for that run. A disconnect aborts the interactive attempt by default. A reopened window reloads durable state.
4. Chat and World validate a completed candidate against the captured base. A server-side transaction publishes one eligible revision, snapshot and branch change together. An outbox records any follow-up work in the same transaction. [Data model](DATA_MODEL.md) defines why unselected content remains invisible.
5. Workers claim durable jobs idempotently. Derived memories require a second lineage check at publication and retrieval. Failure leaves accepted text intact. The UI can rebuild from the branch query without trusting a client cache.

For a test, construct the service with a deterministic clock, token counter, seed, in-memory repositories and a scripted gateway. Swap in temporary SQLite for transaction tests. No browser, actual provider or personal data is needed.

## Reading large libraries

`read()` parses every record of every chat and `write()` also validates all of them. A request about one chat uses `storyState` (`readStory`), once, and passes the result on; it changes the chat with `writeStoryState` (`writeStory`). A list of chats uses `overviewState` (`readOverview`), which has only the newest message of each branch.

A story write runs the same transaction and the same validation over every record of its story. It cannot change another story: only loaded rows are updated, and a new row whose id is taken elsewhere fails the insert and undoes everything. Receipts belong to no story, so a change that looks for a repeated operation names the receipts it needs. Creating chats, campaigns, imports, backup and opening the database still read and validate the whole library. `apps/server/library-reads.test.ts` and `apps/android/android-host.test.ts` lock the number of full reads and compare story writes with whole-library writes.

Every repository transaction goes through `packages/database/src/transaction.ts`, one at a time for each connection. SQLite's row-by-row foreign key checks are off only during story writes and restores, which check their references before the commit. Reads go through it too: a read outside a transaction would show, after a failed rollback, what was never saved. An error means that nothing was saved. The one exception is a COMMIT that fails and leaves no transaction to undo: SQLite cannot tell whether the save was finished, so the owner is told to look before repeating (`save-unconfirmed`, `commitUnconfirmed`); if the checks cannot be turned on again after a commit, the write still counts as saved. The next write tries to repair the connection, and is refused with `database-unsafe` if it cannot. `apps/android/storage-integrity.test.ts` fails a restore at every single statement on both SQLite builds and compares the references with the foreign keys of the released schema.

Measured on the desktop on 2026-12-26 with 20 synthetic chats, 6,000 messages and about 29 MB of text (`node --expose-gc --import tsx scripts/benchmark-library.mts node`, or `wasm` for the Android adapter). Median of three runs; the heap is the peak above the resting level. Not yet measured on a phone.

| Request | Full reads | Node: time, heap | WASM: time, heap |
|---|---|---|---|
| Open a chat (list, chat, budget) | 5 -> 0 | 527 -> 26 ms, 193 -> 10 MB | 720 -> 26 ms, 225 -> 19 MB |
| Open it from Campaigns, the extra write | 1 -> 0 | 412 -> 21 ms, 133 -> 9 MB | 389 -> 19 ms, 131 -> 13 MB |
| Send a message (about 895 ms are the scripted reply) | 7 -> 0 | 2637 -> 1061 ms, 260 -> 46 MB | 2784 -> 1006 ms, 299 -> 65 MB |

## Drawing long chats

The whole history reaches the page, but only a part of it is drawn (`apps/web/src/chat-span.ts`): the newest 40 messages at first, 8 more whenever the reader gets near an end, and at most 100, unless a message on the far side has the focus or text is selected. The reader's message stays where it is while a part is added or removed. Going to a message draws the part around it. Buttons at both ends do the same for the keyboard and screen readers. While the newest message is not drawn, a button that stays in view leads back to it. Code that looks for a message in the page must expect that it is not there.

Measured on the desktop on 2026-12-28 at phone size with the processor slowed four times, synthetic replies with seven trackers (`node --import tsx scripts/benchmark-chat.mts`). One run each.

| | 200 messages | 1,000 messages | 5,000 messages |
|---|---|---|---|
| Open the chat | 2.9 -> 1.5 s | 12.1 -> 1.7 s | 155 -> 2.5 s |
| Elements in the page | 39,997 -> 8,223 | 198,797 -> 8,223 | not measured -> 8,223 |
| A key in the message field, median | 37 -> 27 ms | 107 -> 33 ms | not measured -> 41 ms |
| Page blocked while a reply arrives | 3.1 -> 0.8 s | 13.2 -> 0.9 s | not measured -> 1.4 s |
| Scrolling, median frame | 17 -> 17 ms | 50 -> 17 ms | not measured -> 17 ms |
| Scrolling, slowest frame | 50 -> 233 ms | 67 -> 233 ms | not measured -> 317 ms |

The slowest frame is worse: it is the moment when more messages are drawn.

Measured on a Galaxy A56 on the same day, in the app itself, with imported synthetic chats and touch gestures. One run each, except opening the 200 messages after the change (three runs, 2.3 to 2.5 s).

| | 200 messages | 1,000 messages | 5,000 messages |
|---|---|---|---|
| Open the app at the chat | 2.8 -> 2.4 s | 4.8 -> 2.5 s | 15.2 -> 2.7 s |
| Elements in the page | 38,122 -> 7,881 | 189,322 -> 7,881 | 945,322 -> 7,881 |
| A key in the message field, median | 43 -> 21 ms | 130 -> 22 ms | 588 -> 20 ms |
| Scrolling, median frame | 8 -> 8 ms | 8 -> 8 ms | 17 -> 8 ms |
| Scrolling, slowest frame | 75 -> 50 ms | 25 -> 42 ms | 117 -> 42 ms |

Fast flings and slow drags through 63 loads, up and down, never turned back or stopped at one. The slowest frame there took 83 ms.

## Deployment, interfaces and failure boundaries

- **Web.** Serve static assets and a versioned API at the same loopback origin. A one-use local bootstrap establishes a short-lived session. Check Host and Origin, CSRF and session on mutations. Stream a bounded response to a generation command and accept an independent idempotent cancel command. Read views by branch and epoch. Return a conflict with current revision IDs on stale input. Do not silently replay a generation.
- **Desktop.** The installed Windows app is a small launcher (`packaging/windows`) that starts the packaged local service without a console and opens a paired window in Edge or Chrome, with its own browser profile. Closing the window stops the service. A second start brings the open window forward. Electron is not used.
- **Android.** The page and the shared host run inside the app, with no open port. The page sends its requests to the host worker, and a native plugin seals keys and makes the provider requests.
- **Storage.** Use a separate application data root per profile and a temporary root per test. Keep untrusted assets outside static roots and reference them by digest. Use an exclusive owner lock, short writer transactions and consistent backups. Missing vault access disables the affected profile while reading and export remain available. [Security](SECURITY.md) defines trust boundaries.
- **Localization.** Put user-facing strings in English source catalogs keyed by stable IDs. Map typed errors to parameterized messages at the edge. Use locale-aware plural, date, number and direction formatting. Persist UTC instants, original text, Unicode names and explicit story language independently of UI locale. Never translate prompt text, serialized enum values or imported keys implicitly. Exercise a second locale and RTL layout with synthetic content.
- **Observability.** Restrict ordinary diagnostics to locally scoped run IDs, coarse timings, counters, version IDs and reason codes. Keep detailed prompt inspection local and on demand. Network egress is limited to approved profiles and explicit actions. No automatic telemetry.

**Settled per platform.** Windows uses `node:sqlite`, DPAPI for keys and the packaged local service. Android uses SQLite in WebAssembly on the browser's private file system, the Android Keystore and a native plugin. The host reaches them through the interfaces in `apps/server/src/platform.ts`, including `BackupFolder` for [automatic copies](OPERATIONS.md#backup-from-the-app). Background requests exist only for automatic memory, after the owner accepts it for a chat.

See [deployment modes](SECURITY.md) for the default Local Only service and the future authenticated LAN option. The web interface is responsive and is the same on Windows and Android.
