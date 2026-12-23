# Conversation and narrative state model

**Recommended model v1.** Store immutable message revisions with a single narrative parent, separate derivation links and mutable branch head pointers. Following only narrative parents yields one chronological path. This permits shared prefixes without merging incompatible futures. A swipe index is a presentation property. A revision ID is identity.

## Logical records

| Record | Key data and constraints |
| --- | --- |
| Conversation, participant, asset revision | Stable opaque IDs, schema version, role and immutable links to card, persona, preset and lore versions. Names are labels. A root sentinel owns the initial snapshot. All references must remain in scope. |
| Branch | ID, conversation, fork revision, optional source branch, active head, monotonically increasing epoch. Every head change increments epoch, even when returning to a previous ID. |
| Turn and revision | Turn ID groups alternatives for one logical slot. Revision ID, conversation, turn, narrative parent, optional derived-from revision, kind, speaker ID, role, canonical text, created time, snapshot ID, generation provenance. Sibling alternatives share the same parent and slot. An edit or continuation retains the replaced revision as provenance only. |
| Attempt and candidate | Operation ID, idempotency key and command digest, branch, expected head and epoch, state base, target, pinned inputs, mode, status and terminal reason. Each choice has a distinct candidate ID. Text buffers and provisional effects are isolated. Committed candidate IDs are unique. |
| Draft | Owner, branch, base revision, epoch, kind, text and retention status. Impersonation and interrupted material are excluded from all history and retrieval queries. |
| Snapshot and delta | Revision or root, base snapshot, schema and reducer versions, validated fact set or reconstructible delta chain, content digest and source references. Include world clock, relations, inventories, active quests, actor knowledge, lore timers and any durable variable state. |
| Memory and evidence | Immutable version, kind, audience, source revision set, covered range and path digest, dependency versions, status and derivation job ID. Never infer eligibility solely from a conversation ID, timestamp or embedding similarity. |
| Import record and output job | Source digest, format and adapter version, original protected bytes when safe, unknown fields and diagnostics. Separate durable work queue with unique purpose, input digest, branch, epoch and status. |

Index revisions by conversation/parent and turn, snapshots by revision, attempts by operation and branch/status, and memory evidence in both directions. Use composite references to reject cross-conversation parents. Only previously sealed ancestors can be parents. Enforce root reachability, acyclicity, same-parent alternatives and head-to-snapshot consistency in the transaction. Schema migration version, conversation format, reducer version, provider contract and import adapter version evolve independently.

## Operations and bases

Let `H` denote the captured head and `P` the narrative parent of the target `T`. A replacement of a non-head turn first forks at that point, preserving the old future. A stale command never invents a fork.

| Operation | Prompt and state basis | Durable effect on success |
| --- | --- | --- |
| Send / normal | Explicitly send user text as a new child of H once. Use the resulting user revision as reply base. For a greeting-only action use H. | Append one assistant child on acceptance. Failure leaves any already-sent user turn intact. |
| Generate alternative / regenerate | Use history and state through P, excluding T, its consequences, its memories and other alternatives. Capture H as the write guard. | Add a sibling in T's slot. Regenerate may select a complete valid result under an explicit replacement policy. A failed attempt leaves T selected. |
| Select swipe | Select a sealed sibling sharing P and the slot, or explicitly accept an eligible pending candidate with fresh guards. | Switch head and snapshot atomically. Selecting an existing sibling performs no inference. Never reuse the old suffix automatically. |
| Continue | Give the model T as a locked prefix once, with its current perspective. Materialize the revised complete text from prefix and suffix. | Create a replacement sibling with parent P and provenance T. Recompute effects of the complete turn from P exactly once. Preserve T. Missing prefix or ambiguous structured continuation blocks promotion. |
| Edit | Validate author and target. Use P and the full edited text. Fork for any earlier target. | Seal a replacement sibling with newly validated effects. Keep previous descendants on the prior path. If effects cannot be reconstructed, require reconciliation before continuing that branch. |
| Branch / rollback | Resolve a reachable sealed revision and its matching snapshot, including selected alternative when explicitly requested. | Fork creates a fresh pointer. Rollback saves the old tip as a recovery branch and advances the original pointer's epoch to select the ancestor. Neither mutates old records. |
| Impersonate | Use the current path and persona perspective. | Produce only an editable draft. Explicit send rechecks the base and enters the user path. |
| Discard / cancel | Address a run or unaccepted choice. | Terminal status plus removal or quarantine of partial material. Zero changes to the narrative head, world, timers or memory. |

## Commit and recovery protocol

1. **Capture.** In a short transaction validate head, epoch, author and intent. Reserve the operation ID and capture input revisions, generation base and policy. Duplicate IDs with equal command digest resolve to the existing operation. Different contents under the same key are conflicts.
2. **Prepare privately.** Network, tokenization and model parsing occur outside write locks. A run moves from reserved to running to ready, or to a terminal failed, cancelled, interrupted, stale or discarded status. A ready candidate is invisible to canonical readers. Only complete validated output is eligible for normal promotion. Partial text requires the separate explicit workflow below.
3. **Publish once.** In one write transaction recheck operation status, candidate identity, required asset versions, branch, expected head and epoch. Validate delta preconditions and apply to the operation-specific base. Insert revision, snapshot and evidence, conditionally update the branch where both guards still match, mark acceptance and enqueue derivations. Require exactly one changed branch row. On any failure roll back the whole transaction and record a separate terminal outcome. No asynchronous callback writes facts directly.
4. **Resolve races.** Cancellation and acceptance are mutually exclusive conditional state changes. If cancellation wins, all later chunks and completions are ignored. If acceptance committed first, report already accepted and offer explicit rollback. Two alternatives can be retained as independently sealed revisions only through deliberate acceptance or a checked save-to-branch action. A losing run cannot switch the live branch.
5. **Recover.** On start mark abandoned in-flight work interrupted, reconcile accepted operation receipts and resume only idempotent derived jobs. Never resubmit an ambiguous provider call automatically. Reload the stored head and verify snapshot digest. Stop writes and recover from a consistent backup on failed integrity checks.

## Erasing chats and library items

Revisions are immutable in normal use, and no edit or rollback removes one. The owner can erase in two ways, each in one write transaction that verifies the whole database before the commit and rolls back on any failure:

- **A chat**, with all its branches: revisions, snapshots, attempts, candidates, jobs, memories, session configurations and the receipts that would replay them. It is refused while a reply is running. There is no partial deletion of one branch.
- **A library item** (character, persona, lorebook or preset). If no chat pins one of its revisions, it is erased. Otherwise it is hidden and stays stored for those chats, and is erased with the last of them.

Images are removed when no stored revision uses them. Derived indexes are discarded and rebuilt. Backups made earlier are not changed.

## World and memory rules

**State.** Separate objective facts from who knows each fact. Use stable entity IDs, directional relationship keys, bounded numeric domains, units and explicit unknown values. An absent tracker in a partial observation cannot erase a previous fact. Deletion requires an explicit validated operation. Reject contradictory updates, invalid references and duplicate effects. A model's structured output is an untrusted proposal. Keep validation diagnostics distinct from prose. Baseline Phase 1 can exercise this with one synthetic typed fact.

**Retrieval.** Build the allowed set from the captured path through the operation's state base and appropriate audience. Every source of a summary, retrieved fact or vector result must be on that path. Require matching range digest, policy, asset and reducer versions. A memory with any unsupported source is ineligible. For Continue, permit T only as declared prefix context and exclude old T effects from the reduction base. Exclude drafts, reasoning, discarded candidates and private facts outside the speaker's knowledge.

**Summaries of old messages.** A range summary (memory record version 2) covers one unbroken run of whole turns and lists every message in it. It applies only where the history contains exactly those messages, starting from the beginning and without gaps, so edits, alternatives, rollbacks and forks need no cleanup. Records are never changed: an edit, a pin or turning a summary off saves a new version of the same range, and the newest version counts. Only the owner replaces a version the owner made, and where ranges of different length start at the same message, the owner's goes first. A summary that is off (`use: never`) leaves the prompt together with its messages, except in requests that read the original messages: drafts for the user, tracker repairs, and prompts too small for any summary. The last four turns are always sent word for word. Summaries take at most a quarter of the prompt, the oldest leaving first and pinned ones (`use: always`) last, and a prompt that would only fit without them is sent without them. Lorebooks and prompt regex rules still read the original messages. A finished summary is saved if the branch still contains its messages, even when the chat has moved on. A chapter is an ordinary summary whose range is the union of consecutive summaries, so no record changes: the newest of the ranges that start at a message counts, and a branch that leaves a chapter midway uses the summaries inside it again. Only summaries the owner has not edited, pinned or turned off are joined, and never the newest one. Nothing applies unless `automaticMemory` is `true` in the session configuration; `false` means the owner declined or turned it off, and absent means not asked yet.

**Facts.** A facts record (memory record version 3) lists what one unbroken run of messages changed in the facts of the story: `set` a fact or `end` one. The facts at a message are the changes of the records on its path, in order, so edits, alternatives, rollbacks and forks need no cleanup, and joining summaries into chapters never rewrites a fact. A fact has a kind, a title that names the matter, one sentence, who knows it (`*` for everybody) and its source message; `unsure` marks a name or number that the source does not have. Records are never changed: a review saves a corrected version of the same run, and the newest counts. The model's answer is an untrusted proposal: unreadable lines are left out, a fact without a line stays, and a review needs words of the summary or a newer fact as proof for each correction. What the owner decides about a fact (its text, a pin, or that it is over) is a separate version 3 record of kind `fact-choice` with one source message. It lies over the AI's version and never changes it, so later passages still update that version and the difference is shown as a suggestion. A decision made on an older version is refused as stale. Prompts do not read facts yet.

**Word search.** With each prompt that uses summaries, the newest user message is compared with the messages they stand for on the captured path. Uncommon shared words select up to three exact passages, at most 5% of the prompt, placed right before the newest message (`context/old-passages`). There is no index to go stale. Messages under a summary that is off are never searched, and a prompt that does not fit is sent without passages first.

**Invalidation.** Pointer changes immediately change read eligibility. Key caches by base/path digest, audience, policy and input versions. Reject a stale job at publication even if its embedding arrived after rollback. Queue recomputation for affected ranges. Preserve still-valid prefix evidence and sibling branch results independently. An index may lag, so recheck ancestry and permissions after retrieval and before prompt assembly. Never depend on background deletion for correctness.

**Worked invariant.** At U the purse contains 10. Reply A spends 3, producing 7, and a summary cites A. Regenerating from U offers B, which spends 2. During preview the active balance remains 7. Selecting B yields 8 and excludes A's summary. Continuing B to spend 1 more yields a replacement C computed as 10 minus 3, or 7. Rolling back to U restores 10. An old A job completing now cannot publish on U. Returning to B after a detour still rejects a pending write from B's earlier epoch.

## Persistence and migrations

Use an application-owned local SQLite file, foreign keys enabled and verified per connection, single writer, bounded busy handling and consistent backup before migrations. Pin a build with the [SQLite WAL reset fix](https://www.sqlite.org/wal.html) before enabling WAL. Account for sidecars and checkpointing. Use an online backup or closed database snapshot, never a live main-file-only copy. See [foreign keys](https://www.sqlite.org/foreignkeys.html).

Apply ordered migrations transactionally after a restore rehearsal. Check row counts, foreign keys, reachability, snapshot digests and representative projections. Preserve the original on failure. Refuse writes to unknown newer schemas. Version old reducers or migrate their snapshots with recorded provenance. Treat imported historical state as unverified until reconciled. Retention and garbage collection remain open and must honor branch, provenance, backup and evidence references.

## Interrupted and length-limited output

When retention permits, quarantine bounded, safe visible text in a private candidate with reason, attempt, branch, head, epoch, prefix and state base. Clear it on discard. Never promote automatically, retain provider reasoning or apply proposed effects. Cancellation is terminal. A missing or stale base prevents acceptance and continuation.

- **Discard** removes the private material without moving a branch.
- **Edit** changes only the retained text after validation. It cannot rewrite a sealed prefix.
- **Accept partial text** requires an explicit command and the ordinary lineage, epoch, validation, receipt and transactional publication checks. Recompute the complete authorized turn from its original state base.
- **Continue from partial text** starts a new guarded attempt using the retained prefix exactly once. Keep the prefix out of ordinary retrieval. Treat the result as a private candidate until explicit selection. Apply effects once from the original parent. A repeated interruption must not double the prefix or publish provisional changes.
