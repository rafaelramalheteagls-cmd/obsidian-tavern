# Narrative intelligence: audit and target architecture

**Status: reviewed on 2026-12-26, see the [review](../plans/NARRATIVE_INTELLIGENCE_ROADMAP.md#review-of-2026-12-26).** The audit was made on 2026-12-24 against `main` at `eb258ef` (version 0.1.12) and compared with `2176bcb` in the review. The owner approved phase 1; the rest is a proposal. No provider was called and no private chat was read.

Companions: [World Engine](../research/WORLD_ENGINE_RESEARCH.md), [Epistemic Engine](../research/EPISTEMIC_ENGINE_RESEARCH.md), [roadmap](../plans/NARRATIVE_INTELLIGENCE_ROADMAP.md).

Labels: **Exists** is in the code today. **Hypothesis** needs a measurement. **Proposal** needs approval.

## Summary

1. **Most of the foundation exists.** Fact records are already a small event log: each lists changes, names its source messages, and applies only on paths that contain them. Edits, swipes and branches need no cleanup. The new engines should extend this pattern, not add an event store beside it.
2. **Store only what cannot be recomputed.** Tracker claims can be read again from accepted replies in well under a millisecond each. Only AI extraction and owner decisions need storage.
3. **The clearest epistemic gap is in group chats.** Each reply is written by one character, yet every fact is sent to all of them with a "known by" note. This is the one place where the app can withhold a secret instead of asking the model to respect it.
4. **Start with a Shadow Mode that stores nothing.** It needs no migration, no extra request and no index file, so it can work on Android from the first version.

## 1. What exists

### Memory Engine (`packages/memory-engine`, `packages/core/src/facts.ts`)

| Part | Behavior | For the new engines |
| --- | --- | --- |
| Range summaries, record version 2 | Stand for an unbroken run of messages. The newest version of a range counts, owner versions first. | Reuse unchanged |
| Facts, record version 3 | `set` or `end` a fact over a run of messages. `factRows` replays the records on a path. | Reuse as the list of propositions |
| Owner decisions, `fact-choice` | A layer over the AI's text. A choice made on an old version is refused. | Reuse as the pattern for every owner decision |
| `knows` | `*`, or a list of names | Evolve. See the [epistemic research](../research/EPISTEMIC_ENGINE_RESEARCH.md) |
| `unsure` | A name or number the source lacks. Kept out of prompts. | Reuse |
| Word search (`passages.ts`) | Exact old passages, with no index and no AI | Reuse, also for relevance |
| Evidence, record version 1, `retrieve(actor)` | Has an audience and a filter by actor, but hosts call it with the demo actor `guide` | Good shape, unused in practice. Do not build on version 1 |

`MemoryWriter` (`apps/server/src/memory-writer.ts`) sends one request at a time, only for chats whose owner accepted the offer. A batch is one request for the summary and the facts together, one to review the facts, and sometimes one to join a chapter. It rests after a rate limit.

### Provenance, revisions and branches (`packages/core`, `chat-engine`, `database`)

Revisions are immutable with one parent each. A branch is a head and an epoch. An edit, swipe or regeneration adds a sibling. Attempts pin the configuration, preset and plan digest. **The path is the only authority on what happened**, and this proposal keeps that rule.

Since the audit, a branch can also list messages that the owner **hides** or **removes** (`Branch.omitted`). They stay on the path, but the AI does not get them. This list belongs to the branch and can change without a new message. Facts from those messages already stop counting.

### World Engine (`packages/world-engine`)

One function of about ten lines that subtracts `[spend n]` from a coin balance. `Snapshot` holds only `coins`, and the repository checks that each snapshot equals its own re-encoding. It is a fixture and a reserved package name, not a base to extend.

### Shadow pilot and catalog (`memory-shadow*.ts`, `memory-catalog.ts`)

- **Pilot:** reads location, possession and goal for one character, from a small set of sentence patterns and from T05, T06 and T15. Window of 256 replies, no group chats, off by default, never in prompts.
- **Catalog:** an optional index of revision references that nothing consumes as evidence.
- **Android:** neither runs there, because the app gives the host no `IndexFiles`.
- **Worth keeping:** the states `confirmed`, `last-known`, `possibly-stale` and `contradictory`; the stale-view check; the proof that prompts do not change.
- **Not worth extending:** the sentence patterns, which match few real sentences, and the index files.

### Nexus, OMP and trackers (`packages/core/src/omp*.ts`)

- The parser is strict and bounded: 128 KiB, 256 records. It returns records with exact spans and a verdict on the structure.
- Sixteen tracker schemas already name most of the requested systems.
- The bundled preset enables only T01 World, T02 Internal States, T03 Relationships and T13 Continuity. Inventory, quests, party, factions and NPC status are off by default.
- Chats without this preset have no trackers.
- `ProposedOmpChanges` is declared in `omp.ts` and never used.
- The Scene Dashboard shows the latest valid report, read-only, and leaves out T02.

### Prompt Engine and context budget (`packages/prompt-engine`, `apps/server/src/planner.ts`)

- `compileBound` places blocks, and `allocateBudget` enforces limits with a ledger that explains each cost and omission.
- Memory shares: summaries up to 25%, facts up to 8%, old passages up to 5%. Facts and passages use only what recent messages leave free.
- Facts go right before the newest message, so the provider's cache of the earlier prompt survives.
- These shares and choices live in `planner.ts`, in the shared host rather than in an engine package. A prompt with memory is compiled two to five times.

### Lorebook Engine, repository, hosts, Inspector and backup

| Component | What matters here |
| --- | --- |
| Lorebooks | Deterministic activation, timed effects derived from the path, a reason for every entry. No notion of who knows an entry. |
| Repository | JSON rows, schema 6, one writer. **`write()` loads, clones and validates every chat**, not only the one that changed. |
| Hosts | Windows and Android run the same `host.ts`. Android uses SQLite in WebAssembly inside a worker. |
| Inspector Pro | Canonical and projected messages, costs, comparison. Full prompts are kept in memory for the last 12 attempts only. |
| Backup | Copies every row of every table, so a new kind of record is included with no extra work. Restore runs the same validation as opening. |

## 2. Findings that shape the design

### Checked by running the code

**New data needs a new record version.** I added rows to a scratch database and opened it with the current code:

| Row added to `memories` | Current app |
| --- | --- |
| Record version 4 | Opens and ignores it |
| Version 3 with a new kind | Refuses to open (`invalid-facts`) |
| Version 3 fact with an extra field | Refuses to open (`invalid-facts`) |

Adding a field to today's facts would therefore make a newer backup impossible to restore in an installed 0.1.12. Version 4 keeps schema 6. An older app would preserve the rows but not check them, so the new reader must validate them again and skip bad ones.

**An empty "who knows it" becomes "everybody".** `readFactsReply` turns an empty field into `*`, while `nobody` and `unknown` become names of people. The first case fails open for a secret.

### Measured (Windows desktop, Node 24.24.0, synthetic data)

One chat, replies of about 3,900 characters as in the [phone test](../evidence/phone-long-story/2026-12-24.md), a facts record every 10 messages. Medians of three runs, except opening, which ran once. Times in milliseconds.

| Messages | Database | Read all | Write nothing | Add one record | Replay facts | Open the database |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 0.6 MB | 0.4 | 2 | 4 | 0.1 | 4 |
| 1,000 | 4.6 MB | 9 | 23 | 24 | 0.8 | 57 |
| 3,000 | 10.2 MB | 22 | 69 | 66 | 1.2 | 290 |

- **Replay is cheap; writes are not.** Even an empty write costs time in proportion to the whole library. Opening grew about fivefold for three times the messages, because each revision's path is walked to the root.
- **Parsing is cheap.** A reply of 5,610 characters with every tracker took 0.2 ms.
- **Full snapshots grow fast.** 500 values take 39 KB as JSON, or about 59 MB for 1,500 replies, almost six times the chat itself.
- **Limits:** one machine, one chat, few runs. Not measured on a phone. A run that included 10,000 messages was stopped before giving results.

### Read in the code, not run

- **Group chats:** `withFacts` does not receive the speaker, so facts are not filtered by who knows them. History lines are sent whole, including T02 blocks with the private thoughts of other characters. The preset rule that archives old Nexus blocks ships disabled.
- **T05 `Owner` means ownership, not who holds the item**, according to the preset. The pilot compares it with sentences such as "Mira holds the lantern", so a borrowed item can look like a contradiction.

## 3. Target architecture (proposal)

```
 accepted path (immutable revisions): the only authority
        |
        +--> tracker claims      read again when needed, never stored
        +--> version 3 facts     exist today
        +--> version 4 records   AI extraction and owner decisions, validated
                 |
                 v
        fold along the path --> narrative state at message M
                 |
        +--------+-----------------+
   World projection          Epistemic projection
   entities, places, items   who holds which version of a fact
        +--------+-----------------+
                 v
        Context Orchestrator: selects, limits and explains
                 v
        Prompt Engine: places and budgets, as today
```

In Shadow Mode the flow ends at the projections and the Inspector reads them.

### Responsibilities

| Piece | Owns | Lives in |
| --- | --- | --- |
| Memory Engine | Summaries, facts, passages, extraction requests | `memory-engine` (exists) |
| World Engine | Entities, places, items, relations: pure functions from claims to state | `world-engine` (replaces the fixture) |
| Epistemic Engine | Who holds which version of a fact, since when and how | `memory-engine` at first, because it is about facts |
| Extraction and validation | Turning trackers or an AI answer into claims, rejecting what lacks evidence | Tracker reader in `world-engine`, AI answers in `memory-engine` |
| Context Orchestrator | Which facts and state go into a prompt, for whom, within which share | `prompt-engine`, moved from `planner.ts` |
| Composition, routes, storage | Calls the engines and passes plain values between them | `apps/server`, shared with Android |

Engines still import only `core`. Shared types go there.

### Rules

1. **State is a function of the path, of the messages the owner left out of it on this branch, and of the records that apply.** A hidden or removed message gives no claim, and no knowledge. No table holds a "current state" that must be kept in step.
2. **The model proposes, code decides.** A claim needs a source message on the path, a known entity or a new one, and allowed values. Rejected claims stay visible as diagnostics.
3. **Missing is not deleted.** A tracker that omits an item says nothing about it. An item leaves only through an explicit change.
4. **Order of trust:** owner decision, then AI extraction that cites a message, then tracker. A conflict is shown, not settled silently.
5. **Caches are disposable.** A cached state is keyed by revision, omitted messages, extractor version and a counter of memory changes. The revision alone is not enough: facts can be added later for old messages, and the owner can hide one at any time. What one reply says can be cached by revision alone.

### Storage

| Data | Stored? | Why |
| --- | --- | --- |
| Tracker claims | No | Read again from the reply |
| Facts | Version 3, as today | Compatible with installed apps |
| Knowledge and world changes from the AI | Version 4 record | Cannot be recomputed without a request |
| Owner decisions on entities, state and knowledge | Version 4 record | Same layering as `fact-choice` |
| State at a message | No, memory cache only | Cheap to replay |
| Per-chat switches | Session configuration | Same path as `automaticMemory` |

### Data flow by operation

| Operation | Result |
| --- | --- |
| Regenerate, swipe | The new reply has another ID. Claims and records of the old one stop applying. |
| Edit | As today: a new sibling. AI records that covered the old text stop applying. Trackers in edited text are read and marked as edited: the owner's text is the story now, but the prose and the tracker may no longer agree. |
| Hide, remove or bring back a message | Its claims stop or start applying on that branch only. |
| Branch, rollback | The shared part of the path keeps its state. Nothing is copied. |
| Late AI answer | Saved only if the branch still contains its messages, as in `publishFacts`. |
| Delete chat | Version 4 records name source messages, so the existing deletion removes them. |

## 4. Alternatives compared

| Approach | Advantages | Limits | Verdict |
| --- | --- | --- | --- |
| Full event sourcing, with every change as an event and messages derived from them | Complete audit and replay | A second truth beside the messages, versioned forever. [Azure's guidance](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing) calls the pattern complex, costly to leave, and unnecessary for most systems | Rejected. Decision A02 had already set it aside |
| **Path-scoped change records with a derived projection** | Already proven here by facts. Safe across branches, small, fast | Needs care with late records and with cache keys | **Recommended** |
| Mutable state tables per branch | Fast reads, simple queries | Copies on branch, repair after edits, a migration, slow writes | Rejected |
| Full snapshot per reply | Direct reads | Size measured above, and cannot take in facts added later | Rejected as storage. Possible as a cache |
| Knowledge graph with validity periods, as in [Zep/Graphiti](https://arxiv.org/abs/2501.13956) | Handles outdated facts well | Built around embeddings and a graph store | Borrow the idea of closing a fact instead of deleting it |
| [Bitemporal history](https://martinfowler.com/articles/bitemporal-history.html) | Separates when something was true from when it was recorded | Fowler warns of significant complexity | Mostly unnecessary: message order and record time already exist |
| Vector search | Finds paraphrases | New dependency, model download or extra calls | Out of scope without approval |

Event-driven *processing* already exists: accepting a reply triggers memory work. No event bus is needed.

## 5. Context Orchestrator (proposal)

**Step 1, no change in behavior.** Move the shares and the choices of summaries, facts and passages from `planner.ts` to `prompt-engine`. The proof is that prompts stay identical, byte for byte, in the existing tests.

**Step 2, later and opt-in.** Give it the speaker, the scene and the projections:

| Input | Selection |
| --- | --- |
| Speaker in a group chat | Leave out facts this character is not recorded as knowing |
| Entities present in the scene | Prefer facts and state about them |
| State already visible in recent trackers | Do not send it twice |
| Space | Recent messages first, as today. New blocks share the 8% of the facts instead of adding to it |

Every choice gets a reason in the ledger, which the Inspector can show. The place right before the newest message is kept, to preserve caching.

## 6. Shadow Mode (proposal)

A single Advanced setting, off by default. When on, the Inspector shows for any message:

- entities, places, items and relations at that point, each with its source message;
- who knows which facts, and since when;
- conflicts between trackers, facts and owner decisions;
- what changed between two messages or two branches.

**Guarantees, each with a test:** the same request bytes with the mode on or off; no provider request; no write to the main database; no effect on a reply if the projection fails.

## 7. Risks

| Risk | Response |
| --- | --- |
| Wrong state is worse than none, because the model trusts it | Shadow first, evidence for each value, precision before coverage |
| Extraction worsens summaries, since the request asks for more | Compare with and without it. Keep them apart if quality drops |
| Slow writes on a phone with many chats | One record per batch, never per reply. Measure on the phone first |
| The app turns into a rigid RPG | Each system is optional. Unknown is a valid value. Nothing blocks a reply |
| Trackers differ between models and presets | Read each block by itself, work with no trackers at all, and show where a value came from |
| Two overlapping shadow features | Decide the future of the pilot and catalog (question 3) |

## 8. Dependencies

No new package, service or database. Internal order: projections before any prompt use, and the orchestrator move before any new block.

## 9. Acceptance criteria for this architecture

- One accepted path always gives the same state, on Windows and Android.
- A value from another branch, or from a message the owner hid or removed, never appears in a state or a prompt.
- A backup with version 4 records restores in the new app and opens in 0.1.12 without losing chats.
- With all new features off, prompts are byte-identical to the previous release.
- Every value shown can be traced to a message or an owner decision.

## 10. Questions for the owner

1. **Direction:** extend path-scoped records, with no separate event store? **Approved 2026-12-24.**
2. **Record version 4 in schema 6**, so that installed apps still open the data? *Recommended: yes, when storage is first needed.*
3. **Old Shadow pilot and catalog:** keep, or retire once the new Shadow Mode covers them? *Recommended: retire then, in a separate change.*

Questions about each engine are in its own document. The full list is in the [roadmap](../plans/NARRATIVE_INTELLIGENCE_ROADMAP.md#decisions-needed-from-the-owner).
