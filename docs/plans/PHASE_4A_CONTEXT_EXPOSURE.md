# Phase 4A: what a character should not know, and where the request says it

Plan only. It changes no prompt, filters nothing and sends no extra request. Phase 4B, leaving things out, is not part of it.

## What was measured

`test/context-exposure.test.ts` puts a word of its own in each component. Ana and Helena know them all. Rui, who answers in the group chat, knows none.

| Component | Reaches the request of Rui? | Says who knows it? | Source in the Inspector |
| --- | --- | --- | --- |
| Recent messages | Yes, whole | No | `history`, by message |
| Trackers and Nexus in recent messages | Yes, inside the message | Only through `Present` | `history`, not told apart |
| Greeting of another character | Yes | No | `history` / opening |
| Summaries and chapters | Yes | No | `state` / automatic-memory |
| Facts | Yes | **Yes**, unless `all` or not stated | `state` / story-facts |
| Passages of old messages | Yes | No | `state` / old-passages |
| Lorebook entries | Yes, when a key matches, whoever knows it | No | `lorebook`, by entry |
| Own character card | Yes, also what the author says the character ignores | No | `character` |
| Preset instructions | Yes | Not applicable: rules, not story | `modules`, `protocol` |
| Cards of the other members | No | | |
| Private notes of a card | No | | |
| Trackers of messages that a summary replaced | No | | |

**Main finding:** a fact carries "(known by: Ana, Helena)", while the message it came from, the summary and an old passage tell the same secret in the same request with no note. Leaving out facts alone, as phase 4B was planned, would therefore hide little: a recent secret still arrives through the messages.

One request serves the narrator and the character, so these texts are sent on purpose. The app cannot promise that a model ignores what it reads.

## Proposal: exposure in the Inspector (Pro)

For one person at a time, the speaker by default:

> **Rui** may not know 3 things that this request says.
> *Ana hid the map in the chest.* Known by Ana, Helena since message 14. Sent in: facts (with a note), message 14, summary 2.

- **By origin, not by similar words.** A fact keeps the message it came from. The app knows which messages are sent, which ones a summary stands for and where a passage was taken, so it can follow the origin exactly.
- **Honest words.** "This request includes the message where it was said", never "Rui knows it" or "leaked". A summary may have left the secret out, so it reads "may say it".
- **No guess where nothing is known.** Lorebook, card and preset have no list of who knows them. They show only their size and "who knows this is not recorded".
- **`all` and *not stated* are listed apart**, because phase 3 shows that `all` is often wrong.

## Steps

| Step | Change | Proof |
| --- | --- | --- |
| 1 | The plan also reports the origin of its memory blocks: facts by ID, passages by message, summaries by the messages they cover | Requests identical byte for byte on both planners |
| 2 | A pure function in `memory-engine`: facts, people and those origins in, exposures out | Unit tests, and the table above as an integration test on both databases |
| 3 | A section in the Inspector, Advanced mode only, EN and PT-BR, keyboard and screen reader | Browser test; Simple mode unchanged |
| 4 | Use it on the long story and count, by component, how often a secret arrives without a note | Numbers for the decision on 4B |

Moving the choice of memory from `planner.ts` to `prompt-engine`, the former "step A", comes before step 1 with the same proof. **Done on 2026-12-28** (`orchestrator.ts`):

- 2,271 calls of `plan()` in the unit tests, 696 of them with memory, were made by the old and the new code and compared whole, with trace, budget and digest. None differed. This comparison was temporary.
- `test/payloads.test.ts` keeps the hashes of the requests before the change: normal, continue, regenerate, swipe, impersonate, another speaker and a branch, with and without a group or a preset. `scripts/check-payloads.mts` does the same for 1,070 requests of the long campaigns.
- What stays in the planners: the parts of preset, card, persona and lore, and which old messages leave when there is no room.

**Limits:** it sees only secrets that the memory noted, so its result is a lower bound. Facts have one origin even when told several times. Text typed by the owner in the newest message has no list yet.

**Not included:** any filter, new records, requests to an AI, or changes to the bundled preset.
