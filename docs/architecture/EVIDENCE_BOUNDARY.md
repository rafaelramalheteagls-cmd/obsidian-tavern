# Evidence boundary: the world engine without a preset

**Status: built in P0, 2026-12-29.** A refactoring. With the bundled preset the state, what waits and what a prompt is told are the same as before. It follows the study *Competitive Narrative Engine Intelligence* of the same day, which the owner approved as a reference.

## In short

- The world engine takes **observations**: what a source says that one accepted message states. It does not know who wrote them or in what format.
- The trackers of Obsidian RP are **the first source**, and the only one today. Everything the engine knew about them moved there.
- **No observations, no change.** A chat with a common preset, or without one, has an empty state and sends the same requests as with the engine off.
- It is internal. There is no public format, no new storage, no new request to an AI, and no preset was changed.

```
accepted messages ──> source: trackers of Obsidian RP ──┐
                      (later: facts of the memory, ...) ├──> observations ──> world engine ──> orchestrator ──> prompt
the host adds: message, place, configuration, cut ──────┘        no source can write to the state
```

## The contract

[observations.ts](../../packages/world-engine/src/observations.ts), version 1. The version is part of the type, so a source written for other rules does not compile.

| Asked for | Field | Note |
| --- | --- | --- |
| Stable identity | `WorldTransition.id`: message, thing, value | As before. The same path gives the same IDs, so an observation needs none of its own |
| Revision | `ActiveReply.id`, `place` | From the host, never from a source |
| Historical configuration | `configuration` | The one the reply was written with. Kept with each transition |
| Kind of source, version | `source` | Kept with each transition, as `omp/1` |
| Entity and attribute | `subject`, `attribute` | By names as written. The engine and the host decide who they are |
| Operation and value | `value`, `ends` | Only "is now". A `remove` would allow silence to delete something |
| Evidence | `span`, `prose` | Where the message says it, and the text that has to tell it |
| Modality | `modality` | Only a `fact` can change the state. A claim, a belief or an intention never does |
| Authority | `source.authority` | `keeper`: was asked to keep this state in every reply. `witness`: nothing counts unless the text tells it |
| Time | `time` | `lasting`, `moving`, `passing` |
| Audience | `audience` | Only "perhaps not for everybody", which is never told to a prompt. Who knows what stays in the memory |
| Validation | `result`, `why` of the transition; `waits` of the value | As before: applied, or waiting with a reason |
| Numbers | `number.scale` | The source states the limits. Without them a number is a text that has to be told |

`claim`, `belief`, `intention` and `witness` have no source yet. They are in the contract, with tests, because the next source needs the engine to refuse them from the first day.

## Audit

What the engine knew about the preset, and where it is now.

| Before | What it was | Now |
| --- | --- | --- |
| `active.ts`: step of at most 20, range 0 to 100 | Scale of T03 | `omp-source.ts`, stated with each number |
| `active.ts`: order T04, T15, T12, T05, T06 | Which tracker counts for one person | `rank` |
| `active.ts`: names of fields that move or can end, words for "paid" or "dead" | Fields and values of trackers | `time`, `ends` |
| `active.ts`: `role` of T12 is a role in the party | T12 | The source names it |
| `active.ts`: `proseOf`, which removes `obs_` blocks | Format | `omp-source.ts` |
| `telling.ts`: never tells notes, activity, availability | Fields of trackers | `audience`, `time` |
| `evidence.ts` | Only shared a file with the trackers for `nameKey` | `names.ts`. Its rules are about language and stay |
| `world-engine.ts` (host): `readWorld`, `contractReader` | Reading trackers | [world-sources.ts](../../apps/server/src/world-sources.ts) |

A test reads the files of the engine and fails if one of them names a tracker again.

**Universal rules, which stay in the engine:** what lasts or ends has to be told by the text; what is over does not come back by itself; two values in one reply decide nothing; a shared name decides nothing; one thing with two owners does not become two without a reason; silence changes nothing; a cut reply proves nothing.

**What still knows the trackers, on purpose**

| Where | Why it stays |
| --- | --- |
| `claims.ts`, `world.ts`, `states.ts` | The view "what the trackers say" of the Inspector. Diagnosis of this one source |
| `changedMessages` in `planner.ts` | Finds records that a rule of the preset cut out of a request. Without such records every message counts as whole, so other presets are not affected |
| `shadow.ts` of the memory, `runtime-lore.ts` | The old memory shadow and the lore search. Neither feeds the world engine, and both work without a contract |
| `omp-history.ts` | Finds the contract each reply was written with. Used by the page and by the source |

## When a chat changes its preset

- **A reply the app generated** is read by the preset it was written with, for ever. Changing the preset does not read it again in another way. Tested with four changes in a row.
- **An edited reply** is read like the reply it came from.
- **An imported reply** has no record of its preset. It is read by the preset the chat has now, as before. So changing the preset of an imported chat can hide its trackers or make them readable. The state is never invented, but it can come and go. A possible fix is below.

### A future fix for imported replies

Not built, and import works as before. An imported reply could keep its own small note of **how to read it**, not the preset itself:

1. **At import,** if the file or the chosen preset has a known contract, save its version and list of trackers once for the import, and let each reply point to it. Both are data the app already uses for its own replies.
2. **When nothing is known,** save "unknown". Such replies go on being read by the preset of the chat, as today, and the Inspector can say so.
3. **Older chats** stay "unknown". Guessing from the text would be a guess kept for ever. The owner could choose a preset for them once, by hand.
4. **An edit** keeps the note of the reply it came from.

It needs a new optional field in the stored data, so also a check of backup, restore and older versions of the app, and a decision whether the display follows the note too.

## How it was checked

| | Result |
| --- | --- |
| Engine before and after, 272,275 invented replies in four random runs, with damage, cuts, edits and undo | Same values, doubts, counters, order of transitions and lines for the prompt. 2,507,441 observations |
| Requests with the engine off | 928 prompts and 142 requests of the memory, byte for byte the same |
| Four kinds of chat, on the databases of Windows and Android: Obsidian RP, a common preset, another preset with trackers of its own, no preset | All five ways to ask for a reply work, with the same number of requests. Only the first one adds text. The others send exactly the same with the switch on or off |
| Step by step against from zero | Same after reply, swipe, regenerate, continue, impersonate, branch, edit, hide, show and change of preset |
| Backup and restore | Same state, computed again |
| Late reading, source that fails, shared name | The path of now counts; the reply goes out; nothing is guessed |
| Another source with another scale, only in tests | Works without a change of the engine |
| App on an Android emulator, 0.1.20 against this version, chats of 40, 1,000 and 200 messages | Same report of the story world |
| Speed, 5,000 messages from zero | 394 ms before, 395 ms after |

All tests: 1,513 passed, 6 skipped. The random comparison can be repeated with `node --import tsx scripts/compare-world-engine.mts`: it takes the old engine from the history of the repository, uses the same seeds and gives the same totals, in under a minute. It is not part of the automatic checks, as those load the repository without its history, and it stops being useful once the engine is meant to behave differently.

## Limits

- **Other presets gain independence, not state.** Until a second source exists, their world stays empty.
- "Another preset" was tested with an invented file in the format of SillyTavern, not with a published one.
- On the emulator the report was compared, not the text of a request: without a connection the bundled preset does not fit the default limit. The requests are covered by the tests on the Android database.
- Not tried on a real phone or with a real model.
- The rules for the text know English and Portuguese only, and [miss or mistake some changes](../plans/WORLD_ENGINE_ACTIVE.md).
- Two sources that disagree in one reply leave a doubt. Which one should count is a question for P1.

Next: facts of the memory as a source were [measured and not confirmed](../plans/P1_1_MEMORY_EVIDENCE.md).
