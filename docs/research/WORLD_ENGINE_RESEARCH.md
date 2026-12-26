# World Engine research

**Status: reviewed on 2026-12-26.** The owner approved entities, presence and relationships for phase 1. The rest is a proposal. The audit, measurements and storage rules are in the [architecture document](../architecture/NARRATIVE_INTELLIGENCE.md).

**Goal:** the app can say who exists, where they are, what they carry and what is pending, with a source message for each answer. It is a notebook with evidence, not a rule system. It never rolls dice, forbids an action or blocks a reply.

## 1. What exists

| Source | Gives today | Limits |
| --- | --- | --- |
| `world-engine` | A coin balance used by tests and the demo | No world state |
| Trackers T01–T16 | Structured records inside accepted replies | Depend on the preset. Only T01, T02, T03 and T13 are on by default |
| Facts | `object`, `promise`, `threat`, `secret`, `person`, `bond` as sentences | Text, not fields. Only with automatic memory on |
| Scene Dashboard | The latest valid report | No history, no merging, no conflicts |
| Shadow pilot | Location, possession and goals of one character | Few sentence patterns, no groups, not on Android |
| Cards and persona | Stable identity of the main cast | Names only in text elsewhere |

The [phone test](../evidence/phone-long-story/2026-12-24.md) shows where this falls short: a boat named both "Andorinha" and "Andorinho", days until a deadline counted wrongly, and a character who no longer remembered somebody he had recognized earlier.

### What real replies look like

The repository keeps 45 distinct replies from real models, written for synthetic test stories with trackers ([first set](../evidence/multi-model-live-validation/results.json), [second set](../evidence/phase-3.9/experiments.json)). Read on 2026-12-26 with the trackers the default preset leaves on:

| Reading | Replies |
| --- | ---: |
| The whole reply passes the strict parser | 20 of 45 |
| The scene can be read, block by block | 41 of 45 |
| A relationship can be read, block by block | 39 of 45 |

- **Read block by block.** Demanding a perfect reply would lose half of the scenes.
- **`Present` is a sentence, not a list of names.** It held "Hent at the east landing", "ferryman approaching (unseen)" and "Hent visible across the river", who is not there. The words around a name must be kept and shown.
- **Places are described anew each time.** One ferry inn and its landings had 15 spellings in the 34 replies of the first set. Exact matching cannot turn them into place entities, so phase 1 shows the place as written.

All replies come from one short story, so this says little about names in long chats, and nothing about whether the values are true.

## 2. Model (proposal)

One generic shape instead of nine table designs:

- **Entity:** ID, kind (`person`, `place`, `item`, `group`, `quest`), name, aliases.
- **Claim:** entity, attribute, value (text, number or another entity), source message, origin (`owner`, `extracted`, `tracker`).
- **State at a message:** the claims on the path folded in order, with the current value, the previous one and any conflict.

Each system below is a small set of attributes over this shape, plus a view.

| System | Attributes | Source with no AI request | First version | Trap to avoid |
| --- | --- | --- | --- | --- |
| Entity Registry | name, alias, kind | Cards, persona, names in T01, T03 and facts | List with sources and merge suggestions | Merging two people with similar names |
| Location and Presence | `at`, `present` | T01 `Location` and `Present`; T12, T15 if on | Current scene and last known place, as written | Listed does not mean there, and there does not mean aware |
| Timeline | order, story date as written | Message order, T01 `Date` and `Time`; T11, T16 if on | Events in story order | Inventing a calendar from vague text |
| Inventory | `owned by`, `held by`, quantity | T05 if on; `object` facts | Items with owner and holder kept apart | A missing item read as lost |
| Relationships | directed pair, affinity, trust, bond | T03 | Current values and their history | Treating the reverse direction as equal |
| Quests | state, objective | T06 if on; `promise` facts | Open and closed | Closing one because it was not mentioned |
| Factions | standing, role | T09, T14 if on | List with changes | Mixing personal and faction standing |
| Conditions | condition of a person | T04, T15 if on; `person` facts | Lasting conditions only | Keeping a passing mood forever |
| World Events | event, consequence | T16 if on; summaries | Links to messages | Copying the summary |

### Entity resolution

| Approach | Advantages | Limits | Verdict |
| --- | --- | --- | --- |
| Exact name, ignoring case and accents | Predictable | Misses nicknames and titles | Automatic |
| Close spelling (Andorinha, Andorinho) | Catches model typos | Would also join Mario and Maria | Suggestion only |
| AI extraction names the entity | Understands "the ferryman" | Can be wrong | Proposal, checked against the known list |
| Embeddings | Handles paraphrase | New dependency, weak on proper names | Rejected |

The owner confirms a merge or an alias. The decision is a record tied to a message, so it holds on every branch that contains that message, and it can be undone. Cards and personas keep their own IDs, so a renamed card stays the same person.

The persona can change in the middle of a chat, so "the user" can be several people. An owner may also keep two personas with the same name, and a tracker cannot tell them apart: the entity is then marked as shared.

**In phase 1 nothing is stored**, so a merge is only suggested. Confirming one comes with version 4 records.

### Three kinds of time

| Time | Meaning | Use |
| --- | --- | --- |
| Message order | When the story told it | Authority for what replaces what |
| Story time | The date in the fiction, often vague | Kept as written. Compared only when both dates are clear |
| Record time | When the app saved it | Chooses between versions of one record |

A flashback is told late and happened early, so the latest message is not always the current state. **Hypothesis:** few claims need this, and showing the conflict is enough at first.

### Validation of a claim

1. The source message is on the path.
2. The entity is known, or is recorded as new.
3. The value has the right type and range.
4. The name or number appears in the source, the same test facts use for `unsure`. This is for AI extraction; a tracker is its own source.
   For relationships, the change a tracker states must lead from the previous number to the new one. If not, the mismatch is shown.
5. A change of owner or holder names both sides, or is marked incomplete.
6. A conflict with an owner decision becomes a suggestion, not a change.

An item cannot have two holders at once in the projection. If two sources say so, the state is `contradictory` and both are listed.

## 3. Optional by design

- Each chat turns systems on separately, and a campaign can set defaults. All start off.
- In Simple mode, one switch at most: "Keep track of the world". Separate systems appear in Advanced.
- A system without data shows nothing, not an empty form.
- Trackers stay as they are. The engine reads them and never rewrites a reply.
- When prompts come later, state is sent as dated notes the story may contradict, as facts are today.

## 4. Extraction options

| Option | Extra requests | Coverage | Verdict |
| --- | --- | --- | --- |
| Read the trackers already in replies | None | Chats with trackers | First |
| Add lines to the existing summary-and-facts request | None, but a longer answer | Chats with automatic memory | Second, after a comparison |
| A request after each reply | One per reply | Best | Rejected as a default: the brief forbids it, and it would compete with the owner's messages for the provider's limit |
| A request the owner starts, "update the world now" | One per use | Good | Later, optional |
| Sentence patterns, as in the pilot | None | Low, per language | Rejected as a main source |

## 5. Rejected alternatives

- **One table per system:** nine migrations, and the slow global write would run more often.
- **A deterministic simulator with rules:** makes the Tavern a rigid RPG and fights the prose.
- **Letting the model edit state through tool calls:** direct change without review, and not every provider supports tools.
- **Replacing trackers with engine output:** breaks the preset and existing chats.

## 6. Risks

| Risk | Response |
| --- | --- |
| Trackers off by default leave most systems empty | Say so in the view. Do not turn trackers on by ourselves |
| More trackers cost tokens in every reply | Show the cost before suggesting them |
| Wrong merges spread | Exact match only, owner confirms the rest, always reversible |
| T05 `Owner` read as holder | Two attributes from the start |
| Work grows with story length | Replay is cheap in the measurements. Confirm on the phone |

## 7. Dependencies

The accepted path, the OMP parser, facts and session configuration. No new package. Prompt use depends on the orchestrator move described in the architecture.

## 8. Acceptance criteria

Initial targets, to be adjusted after the first baseline:

| Measure | Target |
| --- | --- |
| Same path and records give the same state, on both platforms | Always |
| Values from another branch in the state | 0 |
| Correct among values shown as confirmed | At least 95% |
| Items with two holders and no conflict shown | 0 |
| Items removed only because a tracker left them out | 0 |
| Automatic merges of different entities | 0 in the test stories |
| Known changes that were captured | Reported, with no target at first |

## 9. Questions for the owner

1. **First systems:** entities, presence and relationships, since the default preset already gives their data? **Approved 2026-12-24.** *Inventory comes next, with its tracker or with extraction.*
2. **Merges:** always confirmed by you, except for identical names? **Approved 2026-12-24.**
3. **Numbers for relationships:** show T03 affinity and trust as the model wrote them, with no formula of our own? *Recommended: yes.*
