# Phase 5.0: world state, audit and plan

**Status: direction approved by the owner on 2026-12-28.** Steps 1 to 3 are merged and in the app since 0.1.19. What came after them follows the [active world engine](WORLD_ENGINE_ACTIVE.md) and the [pragmatic state](PRAGMATIC_STATE.md). Version 4 records have [a review of their own](PHASE_5_VERSION_4_REVIEW.md), which the owner has to approve before step 4 starts, and the old pilot goes only once its useful parts are replaced. When this was written nothing here was in the app. No provider was called, no campaign or preset was changed, and no storage was added. A small [prototype](../../test/world-ledger.ts) in the test folder tries the rules; the app does not import it. Made and reviewed by the same assistant, so not independently reviewed.

**Changed on 2026-12-29:** the owner asked for an engine that works by itself, not for views to operate. The [plan for the active engine](WORLD_ENGINE_ACTIVE.md) has a new order for steps 4 to 6, approved the same day.

Decided by the owner: phase 4A and its feasibility study are finished, 4B is postponed ([leak test](PHASE_4B_LEAK_TEST.md)), and phase 3 stays open and paused.

## In short

1. **Most of a world state already exists and is not shown.** Every fact record keeps what changed, when, and from which message. In eight long runs that is 95 new facts, 70 changes and 19 ends.
2. **The largest loss is at the end of things.** A fact that ends disappears. In 11 of 19 cases no remaining fact says how it ended: the repaired bridge, the paid debt, who has the knife now.
3. **Start with a view, not with storage.** The first step shows that history from today's data. It needs no new record, no request and no prompt change.
4. **Version 4 records are safe to add, but not needed yet.** They are needed once the owner decides about names and values, and only then.
5. **Objects, places and debts as fields cannot be read from today's sentences without guessing.** They need a tracker, the owner or a better extraction. That last one is a separate experiment with its own yes.

## A. Audit

| Component | Today | For phase 5 |
| --- | --- | --- |
| World Shadow (`world-engine`, `world-shadow.ts`) | People, scene and relationships from T01 and T03, computed on request, never stored | The base. Extend it, do not add another |
| Epistemic Shadow (`knowledge.ts`) | Who knows each fact, and earlier versions they knew | Stays about facts. World state must not repeat it |
| Memory Engine | Facts as sentences, with changes, sources and owner decisions | Source of the timeline. Kinds are unreliable for items, see below |
| Context Orchestrator (4A) | The only place that chooses memory for a request | The only door to a prompt later. Not touched now |
| Exposure Inspector | Shows what a request tells each character | Would also have to cover world state before that ever enters a prompt |
| Nexus, OMP | 16 trackers. World, thoughts, relationships and continuity are on by default | T05 inventory, T06 quests and others can be read when the owner has them on. We never turn them on |
| SQLite, schema 6 | Records in `memories` are never rewritten. Since PR 179 one chat is read alone | Enough. No migration |
| Backup, restore, deletion | Work on whole rows | New records are included without extra work |
| Old pilot and catalog | About 720 lines, not on Android, a second "shadow" | Retire in a separate change (decision 4, still open) |
| Coin fixture | `reduceTurn` and a snapshot for each message | Leave. Snapshots must not become world state |

### What the campaigns show

Read from the [stored answers](../../test/fixtures/campaign-answers.json), by hand where words had to be judged. Two stories by one author, one model.

| Observation | Count |
| --- | --- |
| Ended facts with no trace of how they ended | 11 of 19 (4 bridges, 3 debts, 3 wagers, 1 illness) |
| The answer names the message where a fact ended, and our reader drops it | Always. The end counts from the last message of the passage |
| Remaining facts that mix how things are with what somebody believes ("Irene still believes it lies under the altar") | At least 14 of 76, by a word search |
| Kind of the same object in different runs | Chart: 3 times *secret*, once *object*. Compass: 2 and 2 |
| Two courses at once at the end (Santa Clara and Porto Novo) | 1 of 4 ship runs |
| Titles that say the opposite of the text ("Bento dead": he is alive) | 1 |

The two courses are **a mistake the phase 3 measure did not see**: it asks whether some fact is right, not whether another contradicts it. Its result "outdated 0" for that run is therefore too good. This adds to the reasons why phase 3 is not finished.

### Decisions of PR 162

| Decision | Today |
| --- | --- |
| Extend records tied to a path, no event store | **Holds.** Phases 1, 2 and 4A needed nothing else |
| Entities, presence and relationships first | **Done** |
| The owner confirms every merge of names, except identical ones | **Holds, with one correction:** identical names are also not proof. Two known people with one name stay ambiguous |
| State is a function of path, omissions and records | **Holds.** Tried again below |
| Version 4 in schema 6 | **Holds, and is now tested** with 0.1.12, 0.1.17 and 0.1.18 |
| Missing is not deleted | **Holds** |
| Order of trust: owner, extraction, tracker | **Changed.** A quote proves that words were said, not who did it. Extraction no longer beats a tracker: a conflict is shown |
| Knowledge and world in one version 4 record, from the memory request | **Dropped for now.** Phase 3 showed no gain from more words in that request |
| "Repository write loads every chat" | **Outdated** since PR 179: a write reads one story |
| Inventory after phase 3 | **Changed.** It starts from trackers and the owner, without waiting for extraction |

## B. Model

**Entity:** person, place, item, group or matter (a debt, promise, quest, event). It has every name used for it. A name is stored as written and resolved while reading, so a wrong merge never reaches the data.

**Value:** one attribute of one entity: `at`, `held by`, `owned by`, `condition`, `owed to`, `amount`, `state`. It is text, a number, or another entity. One key has one current value, so an item cannot have two holders without a conflict.

| Asked for | How it is represented |
| --- | --- |
| Previous and current state, transition | `before`, `now`, and the change between them with `from` and `to` |
| Evidence | A source message on the path, and words that stand in it |
| Inference | A change marked `inferred`. It waits as a proposal and changes nothing |
| Confirmation | A record of the owner over the change, never a rewrite of it |
| Truth and belief | A belief names its believer and lives beside the truth. It never replaces it |
| Correction | `always`: it was so all along. Bento did not come back to life, he had never died |
| Unknown | No value. Nothing is filled in |
| Ambiguous | The change waits, with the entities it may mean |
| Over | `ended`, with how it ended. The last value stays |

| System | Attributes | Source without AI | Trap |
| --- | --- | --- | --- |
| Identities, aliases | names, kind | Cards, personas, trackers | One name for two people |
| Places, presence | `at`, `present` | T01, T12, T15 | A place is described anew each time, so it stays text |
| Conditions | `condition` | T04, T12, T15 | A mood kept forever |
| Relationships | affinity, trust, bond | T03, already done | The other direction is another value |
| Commitments | `owed by`, `owed to`, `amount`, `state` | T06 when on | "Paid" is an end, not a disappearance |
| Property, inventory | `owned by`, `held by`, quantity | T05 when on: `Owner` is ownership, not who carries it | An item left out of a list is not lost |
| Resources | `amount` | T10 when on | Sums of our own. We compare, we do not calculate |
| Quests | `state`, `objective` | T06 when on | Closing what is not mentioned |
| Events, chronology | message order, story date as written | T01, T11, T16 | Making a calendar from vague words |

## C. Transitions

```
tracker, owner or extraction
      -> change: entity, attribute, from, to, source, quote
      -> checks: source on the path? words in it? one entity? told or concluded? does "from" fit?
           all good ......... current value: stated
           cannot tell ...... proposal, changes nothing
           does not fit ..... contradictory, both shown, the earlier one stays
      -> owner: confirm, reject, say who is meant, or take that back
```

- **Undo:** a decision is undone by a newer decision. What depends on it changes by itself, because the state is computed again.
- **No conflict is settled silently.** A later value without a word on what it was before may be a change or a mistake, so it is shown as a conflict.
- **A tracker is an exception.** It states the present anew in each reply, so the newest one replaces the older one, as today. Against something the owner confirmed it only proposes. The prototype does not cover trackers.

### Regression cases, tried with the prototype

| Mistake seen | With these rules |
| --- | --- |
| The rebuilt bridge disappears | Stays: rebuilt, was down |
| A paid debt disappears | Stays: ended, paid |
| Two courses at once | One value, marked contradictory until the owner chooses |
| Key in the clock, Irene believes in the altar | Two values: the truth and her belief |
| Bento dead, then alive | A correction, not a change |
| Otto lent the money (it was Tobias) | **Caught only if the right lender was known before.** Alone, it passes: Otto's words do stand in the message |
| Rita strikes out the name (it was Celia) | **Not caught.** A single deed is not a state |
| They slept in the hut (they went back) | **Not caught here.** The tracker's place contradicts it, but only the prose of a summary says it |
| Tobias missing at his own seal | **Not a world state.** It belongs to who knows what |

The cases were written by hand as changes. They show that the rules handle them, **not that a model would write such changes**.

## D. Storage

| Data | Stored? |
| --- | --- |
| What trackers and facts say | No, read again |
| The state at a message | No, at most a disposable cache in memory |
| Decisions of the owner about names and values | Version 4, `world-choice` |
| Changes from the owner or a future extraction | Version 4, `world` |

**Are version 4 records needed?** Not for the first three steps. Yes for a decision of the owner, because a version 3 record with one more field makes every tested release refuse the database.

| Tested with the code of each release: 0.1.12, 0.1.17, 0.1.18, today | Result |
| --- | --- |
| Opens a database with version 4 rows, one of an unknown kind | Yes, rows unchanged, all facts there |
| Edits a message and opens again | Yes |
| Exports all rows and restores them into an empty database | Yes, rows unchanged |
| Deletes the chat | The rows go with it |
| A version 3 row with one more field | **Refuses to open** |

This used the repository of each release, not its backup screen, and no phone. Both belong to the step that adds the records.

**With the real chat of the app**, on the Windows database and the Android one in Node, the state was right after a swipe, a regenerated reply, an edit, a branch, hiding and showing a message, selecting an older reply, backup with restore, and deletion. No repair code was needed. 200 random histories gave the same state in any order of storage, with nothing from another branch, a hidden message or a later one.

**A new reply has no extracted changes until it is read**, like facts today. This also holds for an edited message.

**Not covered by the prototype:** trackers, and readings of overlapping messages, for which the rule of the facts (the widest reading counts) should be reused.

### Invariants

1. The same path, omissions and records always give the same state, on both platforms.
2. Nothing from another branch, a hidden message or a later message appears.
3. Every value has a message on the path or a decision of the owner.
4. A conclusion never becomes current without the owner.
5. Different names are never joined without the owner. The same name means the same entity only while nobody else is known by it.
6. A belief never changes the truth.
7. Silence changes nothing.
8. Records are added, never rewritten. Undoing is a new record.
9. A reader checks every version 4 row and leaves out what it cannot read. It never refuses to open.
10. With the feature off or on, requests are the same byte for byte, until a separate approval.
11. Records hold no ID of a card or persona. Deleting library items searches every record for such IDs and would keep the item forever.

### Migration

None: schema 6 stays. Old chats show what their facts and trackers hold and are never read again without being asked. An older app keeps the new rows and ignores them. A newer kind of change needs a new `kind`, never a new field in an existing one.

## E. Budget

Measured with `scripts/measure-world-state.mts` on the owner's Windows computer, synthetic chats, one record with 8 changes for every 20 messages.

| Messages | 200 | 1,000 | 5,000 | Budget at 5,000 |
| --- | ---: | ---: | ---: | --- |
| Rebuild the state, ms | 5 | 21 | 107 | 200 desktop, 1,000 phone |
| Write nothing, ms | 7 | 33 | 202 | |
| Write one more record, ms | 9 | 35 | 208 | 10% over an empty write |
| Records, MB (chat: 27 MB at 5,000) | 0.02 | 0.09 | 0.45 | 5% of the chat |
| A copy of the state with every reply instead, MB | 2 | 30 | **586** | Rejected |

- **Measured on a Galaxy A56 on 2026-12-28**, a fictional chat of 5,000 messages with 7 trackers in each reply, 250 records of the memory and 400 facts that changed: the whole story world, with the timeline and steps 2 and 3, is read in 0.53 to 0.78 s (desktop 0.41 to 0.45 s). Opened from the screen it shows after 1.5 s, and a list of 375 facts opens in 0.09 s.
- **Found there, and older than this phase:** the chat itself draws all 5,000 messages at once, about 880,000 elements of the page. The story world adds 15,000.
- Requests to the AI: none. Tokens: none. Time added to a reply: none, since nothing runs while one is written.

## Risks

| Risk | Response |
| --- | --- |
| Much building, little use. The owner has not yet said whether the story world is useful | The first step is small and visible. **Stop after it if it is not used** |
| Most chats have no inventory or quest tracker | Say so in the view, show nothing empty |
| Many conflicts tire the owner | Count them in the campaigns. If more than about 1 in 10 changes asks something, the rules are too strict |
| A quote looks like proof | Call it "said in message 12", never "verified" |
| Three ways to see memory: facts, knowledge, world | One place in the Inspector. Retire the old pilot |
| Facts and world disagree | Show both sources. Neither corrects the other by itself |
| Extraction harms the summaries | Not in the same request without a comparison. Off by default |

## Tests

| Layer | What |
| --- | --- |
| Pure rules | The regression cases above, damaged rows, random histories |
| Both databases | Swipe, regenerate, edit, branch, hide, rollback, backup, deletion |
| Compatibility | A database with new rows opened and restored by the last releases |
| Unchanged requests | `scripts/check-payloads.mts`, and each view on and off |
| Campaigns | Ends kept, contradictions shown, false conflicts counted, both languages |
| Phone | Speed and the screen, in the separate test app |
| Real model | Only for step 6, with its own plan, limit and yes |

## Roadmap in small PRs

Each is useful alone, off by default, and may be the last.

| | PR | Stores | Changes requests | Done when |
| --- | --- | --- | --- | --- |
| 1, merged | **Timeline of facts** in the Inspector: what changed, from which message, what ended and its last text | No | No | All 19 ends and 70 changes of the campaigns show, on both platforms |
| 2, merged | **Message of an end:** the fact is written once more right before its end, with that message as its source. Version 3 already allows this, and 0.1.12, 0.1.17 and 0.1.18 read the same facts from it | The number, inside version 3 | No | Replaying the campaigns, 12 of 19 ends name their message. The check after a summary found the other 7 and names none |
| 3, merged | **More trackers:** T05, T06, T04, T12 and T15 when on, in `world-engine` | No | No | Left out is not lost, two values in one reply are both shown. T05 names an owner and not a holder, so another owner is another entry with a note, not a conflict |
| 4 | **Decisions of the owner:** same person, confirm, correct, reject, undo ([review](PHASE_5_VERSION_4_REVIEW.md)) | **Version 4** | No | Backups pass in both directions with the last release, also on the phone |
| 5 | **Retire the old pilot** and its index | Removes an index file | No | The new view covers it |
| 6 | **Extraction experiment** for changes with fields | Only if it helps | A separate one, asked for by the owner | At least 95% right, and summaries no worse |

Use in prompts is not in this phase. It would come after step 4, through the orchestrator, and needs its own plan.

**Recommended first:** PR 1. It answers with today's data whether the owner wants a world state at all.

## Decisions for the owner

| | Decision | Recommendation |
| --- | --- | --- |
| 1 | Start PR 1, the timeline, with no storage | Yes |
| 2 | Version 4 records | Agree to the design now, decide when PR 4 starts |
| 3 | Inventory and quests from trackers and the owner first, extraction later | Yes |
| 4 | Retire the old pilot (open since phase 0) | Yes, as PR 5 |

## Running it

```
pnpm exec vitest run test/world-ledger.test.ts
node --import tsx scripts/measure-world-state.mts
```
