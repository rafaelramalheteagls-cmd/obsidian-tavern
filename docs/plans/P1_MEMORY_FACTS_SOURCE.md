# P1: facts of the memory as a source of the world engine

**Status: proposal of 2026-12-29, measured the same day and [not confirmed](P1_1_MEMORY_EVIDENCE.md). Not to be built in this form.** Point 5 below, trackers first, is replaced by the order of sources found there. It builds on the [evidence boundary](../architecture/EVIDENCE_BOUNDARY.md).

## Recommendation

**Measure first, without an AI and without touching the engine.** The memory already pays for a request that lists facts, so a second source would cost no new request. But a fact is a free sentence, not a value, and most sentences are not about something the engine can hold. Only build the source if the measurement below passes.

## What the memory has today

`factsRequest` asks for a summary and facts in one answer, only in chats with the automatic memory on. A fact has a kind, a title, a text, who knows it, and the message it comes from.

| Useful | Not enough |
| --- | --- |
| Names its message, so the original text can be checked | No owner, place or state as a field: "Tobias gave Duarte half of a torn banknote" |
| Exists with every preset | Comes some replies later, in batches |
| Follows branches, edits and hidden messages | The kind is unreliable: the same thing is an `object` in one run and a `secret` in another |
| `unsure` marks names the source lacks | Sometimes names the wrong doer |

**A first look at stored answers** of the long campaigns: of 89 new facts that a simple pattern could read, 15 are objects and 12 promises. I read the 15 objects:

| What the sentence says | Count |
| --- | ---: |
| Who has something now | 5 |
| Where something is hidden | 6 |
| An offer that was refused | 2 |
| A course of the ship, which is no object | 2 |

So about a third could give an owner. The two refused offers are the trap: they name the thing and both people. This is a look, not a measurement.

## Design, if it passes

1. **A fact points, the message proves.** The source reads a fact, takes who and what from it, and gives an observation for the message the fact names. Its authority is `witness`, so nothing counts unless the narrator of that message tells it. A summary is never a source, and neither is a fact without its message.
2. **Secrets stay secret.** A fact that not everybody knows gives `audience: doubtful` and is never told to a prompt by the world engine.
3. **Only what the engine already has:** the owner of an item, and the end of a person or an item. No places, promises, bonds or numbers at first.
4. **Not a fact of the world:** what somebody claims, believes, plans or offers gets that modality, or is left out. When the sentence is unclear, it is left out.
5. **Trackers first.** Where a reply has trackers for the same value, they count and the fact is ignored.
6. **Late facts.** A fact arrives after its message was read. The list of facts of a message becomes part of what a kept state depends on, so that only the path from that message on is read again. A fact from another branch, or one the owner corrected, ended or hid, is not used.
7. **Its own switch,** off by default. Without the automatic memory it does nothing, and it never starts a request.

## Alternatives

| | Why not first |
| --- | --- |
| Ask the memory for fields (owner, item) in the same request | Best data, but it changes a prompt that took many tests, and needs real requests. Next step if sentences are not enough |
| Read the story text directly, without facts | Works in every chat, also without the memory. But then the engine has to find who and what by itself, which is where errors come from |
| Treat facts like trackers | A fact can name the wrong doer. That would become the state |

## Measurement before any code of the engine

Offline, with answers that are already stored, and new invented sentences in English and Portuguese. Right answers are written down before the reader is run, and the hard cases are kept apart until the end: offers, refusals, loans, lies, plans, dreams, two people with one name.

| | Go on only if |
| --- | --- |
| Changes that would be applied and are right | At least 95%, in each language |
| Offers, claims, plans or lies applied | 0 |
| Secrets that could reach a prompt | 0 |
| Real changes found | Reported, no limit. Below 20% the source is not worth its code |
| Requests to an AI | 0 |

The rules for the text reached 9 right and 4 wrong changes in 34 hard cases before. So the 95% may well fail. **Then P1 stops there,** and the choice is between fields in the memory request, with its own approval, or a native preset.

## Risks

- Reading more often: every batch of facts makes part of a chat be read again. To be measured on the phone.
- A wrong fact and a wrong reading of the text can agree with each other.
- It helps only chats with the automatic memory on. The others stay without state.

## Small steps

1. The measurement, with its cases and a report. No change of the app.
2. The source with tests, connected to nothing.
3. The switch, late facts and the check on the phone.
