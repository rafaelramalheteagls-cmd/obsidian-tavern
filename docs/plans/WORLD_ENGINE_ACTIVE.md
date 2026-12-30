# World Engine: from a view to an active engine

**Status: approved by the owner on 2026-12-29.** Steps 1 to 3 are built: the rules are in [active.ts](../../packages/world-engine/src/active.ts) with [tests](../../packages/world-engine/active.test.ts), and [the engine](../../apps/server/src/world-engine.ts) follows the open chats. [What a prompt is told](../../packages/world-engine/src/telling.ts) is experimental and off, with a switch in each chat. No request was made to an AI, and no preset or campaign was changed. Written and reviewed by the same assistant.

Since P0 of the same day, the rules that belong to the trackers are outside the engine: see the [evidence boundary](../architecture/EVIDENCE_BOUNDARY.md).

Since 2026-12-30 what waits is no longer always silent: a change that only a tracker tells is told *as probable*. See the [pragmatic state](PRAGMATIC_STATE.md), which replaces what is said here about doubts in a prompt.

It replaces the order of steps 4 to 6 of the [Phase 5 plan](PHASE_5_WORLD_STATE.md). The audit, the invariants and the storage tests there still hold.

## What was wrong

Steps 1 to 3 were built as views of the Inspector, and step 4 as buttons to confirm what the views show. That makes the owner operate the engine. The goal is the opposite: **the story keeps its own state, the player only plays.** The Inspector stays as a way to look inside, and nothing may depend on it.

## In short

1. **The parts exist.** Reading trackers, following a branch and choosing what enters a prompt are built and tested. What is missing is the rule for what may change by itself, and the way into the prompt.
2. **The engine speaks only when the prompt has lost something.** What can still be read in the messages sent is not told twice. In a short chat it adds nothing, and the request stays as it is today.
3. **A repeated tracker is no proof.** A model copies its last tracker, with its mistakes. Changes that matter need a second witness: the text of the story itself.
4. **What is in doubt is not told to the AI,** and nobody is interrupted. It waits until a later reply settles it.
5. **With the preset as it is, sending the state may gain little.** The preset tells the model to repeat its full lists in every reply, also for people who are away. So the last reply usually has everything already. The state helps where a model drops a line, where a tracker is off, and where old trackers are taken out. Step 1 counts how often a line is dropped, before anything is sent.
6. **The clearest gain is space.** Trackers are 48% of the text of real replies, and old ones stay in every request. With an engine that holds the state, old ones need not be sent.
7. **The limit today is the source.** Of the trackers about the world, the bundled preset has only place, people present and relationships on. For items and quests the owner has to turn trackers on, and no real reply with them has been measured.

## What can be reused

| Part | From | Use |
| --- | --- | --- |
| `readWorld` (trackers to claims) | #178, #212 | As it is. It reads each block alone and leaves out damaged ones |
| `projectWorld`, `projectStates` | #178, #212 | Names, accents, silence and contradictions stay. The newest value no longer wins always: the rule below decides |
| Contract of each old message, hidden messages, edits | #178 | As it is |
| Reading one story instead of the library | #179 | As it is. It makes the engine affordable on a phone |
| Timeline of facts, message of an end | #210, #211 | How paid debts and finished matters are known without trackers |
| `orchestrate` and the origin of each part | #204 to #206 | **The only door into a prompt.** The world becomes one more source |
| Exposure view | #206 | Has to list what the world adds, before that is ever sent |
| Version 4 records | #213, #216 | Only for corrections by the owner. **No longer needed for the engine to work** |
| Ledger prototype | #209 | Its conflicts and corrections. Replaced by the new prototype for trackers |
| Architecture of #162 | #162 | Holds: state is a function of the path, no event store, "the model proposes, code decides" |

## One turn

```
player writes ──> orchestrator: state at this point ── what matters and is no longer in the messages sent
                        │
                  prompt engine ──> model ──> reply ──> player accepts it
                                                             │
                              world engine reads its trackers and its text, in the background
                                                             │
                       clear ──> applied      in doubt ──> waits, told to nobody      silence ──> nothing changes
```

- **Only accepted replies count.** A rejected reply is not on the path. What the player writes is an intention: it chooses what is looked up, and changes nothing.
- **A reply accepted before its end changes nothing.** Its trackers may be missing or half written. The app already keeps why a reply ended.
- **Thoughts (T02) never become state.**
- **A failure of the engine never costs a reply.** The request then goes out without it, and the Inspector says why.

## Contract of a transition

```ts
type Transition={
  id:string                  // message / kind / name / attribute: the same reading gives the same id
  entity:string; attribute:string
  from?:string; to:string    // `from` is what the engine knew, not what the tracker claims
  message:string; place:number
  result:'applied'|'waits'; why?:Why
  ends?:true}                // paid, completed, dead, used up
```

| Kept apart | How |
| --- | --- |
| State of the story | A value that was applied, with its message |
| Belief | Stays in the facts of the memory, with who believes it. Never a value here |
| Inference | A value that no reply states. The engine makes none |
| Proposal, conflict | Waits beside the value, with the reason |
| Confirmed by the owner | A version 4 record, later and optional |

## What is applied by itself

| | Examples | Applied when | Otherwise |
| --- | --- | --- | --- |
| **First value** | Ivo is at the pier | Always, unless the name is shared or the text says it did not happen | Waits |
| **Moves all the time** | Place, condition, activity, availability, objective, progress | The newest reply counts, unless the text says it did not happen | Waits |
| **Numbers of a relationship** | Affinity, trust | The old number and the stated step give the new one, and the step is at most 20, the limit of the preset | Waits |
| **Lasts** | Owner, role, rank, bond, quantity | A sentence of the story tells that it happened | Waits |
| **Ends** | Paid, completed, dead, lost, 0 | A sentence of the story tells it | Waits |
| **After its end** | A paid debt that is open again | Never at once | Waits |
| **Two values in one reply** | Ivo at the mill and at the inn | Never | Waits |
| **A name that two cards share** | Two Ivos | Never | Waits |
| **The same thing with two owners in one reply** | Ana's rope and Rui's rope | As two things, if nothing was known of it or the text tells how the other one got theirs | Waits, with everything else that is said of it |

**How a doubt ends, without the player**
- A later reply is back at the known value: the doubt was a slip and is dropped.
- A later reply says the new value again **and its text tells it**: applied.
- Neither: it goes on waiting. It is never applied because of time or repetition alone.

**What counts as told** (since step 3, [evidence.ts](../../packages/world-engine/src/evidence.ts)). Names in the text prove nothing. A sentence has to have the plain form of a narrated event, in English or Portuguese: who does it comes first, then the verb, then the thing. Speech, questions, refusals, wishes, attempts, conditions, dreams and reports do not count, and neither does what is only lent, held out or handed over to look at. It works with fixed words and forms, so it misses much. What it misses waits.

**Not in the prototype:** the scene (place and people present), which `projectWorld` already follows, facts of the memory, and the owner's corrections.

**On 44 real replies** the text names 130 of the 143 people listed as present. All 13 others are the player, whom the text calls "you". So the player's name is not looked for. These replies come from single tests with few characters, not from long stories.

## Provenance, persistence, repetition

**The state is kept, but not as a second copy.** It is computed from accepted messages, which are already stored for good. A stored copy could disagree with them after every swipe, edit or hidden message.

| Data | Stored? |
| --- | --- |
| Accepted replies with their trackers | Already, for ever |
| State at a message | In memory, for the open chat. Thrown away at any time |
| Corrections by the owner | Version 4, when that step comes |
| What was told to the AI in a request | With the request, like the other parts of the memory: the lines, their messages and the version of the rules |

- **Idempotent:** the same path gives the same state and the same transition IDs, however often it is read.
- **New rules read old chats better,** as nothing wrong was stored. The version of the rules is part of the cache key.
- **If the first reading ever takes more than 1 s on the phone,** a disposable file with the last state per chat is the next step. Not before.

| When | What happens |
| --- | --- |
| Regenerate | The request gets the state **before** the reply that is replaced |
| Swipe | The state of the chosen version. The part before it is shared and not read again |
| Edit | The edited text counts, marked as edited. What came only from the old text is gone |
| Branch, rollback, hide, show | The state of that path. Nothing is copied or repaired |
| Restore, other device | Computed again from the messages |

## Into the prompt

The orchestrator gets one more source. It asks for lines, and the engine never sees the prompt.

1. **Leave out what is still visible:** every value stated in a message that goes out word for word.
2. **Leave out what is in doubt,** private notes and anything over. An end is told by the facts of the memory.
3. **In this order:** what the player just named, people present and their relationships, their belongings, open quests.
4. **Within the room.** At most 3% of the prompt and 600 tokens. With the memory on, it shares the room of the facts and does not add to it. It never pushes out the last exchanges and never blocks a reply.
5. **Place:** right before the newest message, like the facts, so that the start of the prompt stays the same and providers can reuse it.

Example of what the prototype gives: `[message 2] Lantern: owner Ana; quantity 1; condition Good`.

It works **without the automatic memory**. Today the orchestrator returns early in that case, so this has to change in a refactoring that leaves requests the same.

**Group chats:** one model reads everything, as the [leak test](PHASE_4B_LEAK_TEST.md) showed, and Phase 4B is paused. The block is the same for all speakers and has only what trackers already told that model. It is no protection of secrets, and the exposure view has to say what it adds.

## Old trackers

| 44 real replies | |
| --- | --- |
| Part of the text that is trackers | 48% |
| Tokens of a reply, half of them at most | 1,391 with, 743 without |
| Relationships that only repeat "unchanged" | 35 of 39 |

| Turns that fit beside a preset of 6,000 tokens and a reply of 2,000 | All trackers, as today | Only in the last 3 replies, with 400 tokens of state |
| --- | ---: | ---: |
| 16,000 tokens | 5 | 7 |
| 32,000 tokens | 17 | **29** |
| 64,000 tokens | 40 | 72 |

**Corrected on 2026-12-29:** the bundled preset takes about 13,500 tokens, not 6,000. Counted with requests of the app, 32,000 tokens hold 10 turns today and 13 to 15 without old trackers, and 24,000 gain nothing. See the [test plan](OLD_TRACKERS_TEST.md).

This is arithmetic, not an experiment. Three things can go wrong, so it is a step of its own with its own switch:
- The model may forget the format when it sees fewer examples.
- What the engine does not read, such as thoughts and T13, would be lost from the prompt.
- Changing an old message in the prompt with every turn costs the provider's reuse of the start. So the border moves in blocks, every ten replies or so.

Stored messages never change.

## What each responsibility rests on

| | Today, with the preset as it is | With more trackers on | Without trackers |
| --- | --- | --- | --- |
| Place, presence | Yes, T01 | | Not from the engine |
| Relationships | Yes, T03 | | Facts of the memory |
| Condition, status | No | T04, T15 | Facts |
| Items, owners | No | T05. It names an owner, not who carries it | Facts, whose kind is unreliable |
| Quests | No | T06 | Facts |
| Money, resources | No | T10, not read by the engine yet | No |
| Debts, promises | No | T06 in part | Facts, with their end |
| Events, order | Order of messages | T11, T16, not read by the engine yet | Summaries |

So with the default preset the first active version covers **place, presence and relationships**. Anything wider needs one of three sources: trackers the owner turns on, which cost tokens in every reply; the existing memory request, whose words may only change after an experiment; or the native preset.

## Cost

| | Windows, measured with the prototype |
| --- | --- |
| Reading one new reply | 0.1 ms |
| Reading 5,000 messages from zero, eight items in every reply | 0.24 s |
| Applying the rules to them | 0.45 s, all at once and not optimized |
| Requests to the AI | None |

The phone took 0.5 to 0.8 s for a chat of 5,000 messages in the Inspector. The active engine reads the chat once in the background when it opens and then only the new reply. **Budget:** at most 50 ms added to a request with the chat open, 1 s for the first one on the phone, 1% more memory use at 5,000 messages. To be measured in step 1.

One set of shared packages serves Windows and Android, as today. No new table, dependency or service.

**Step 1 as built,** 5,000 messages with eight items, two people and two relationships in every reply. On the owner's computer with `scripts/measure-world-engine.mts`, and on the owner's phone (Galaxy A56) in a separate test app with invented chats:

| | Computer | Phone |
| --- | --- | --- |
| First reading, in the background | 0.6 s | 0.7 to 0.8 s |
| One more reply | 3 ms | 8 ms |
| Kept in memory | 1.1 MB | Not measured |

With 1,000 messages the phone takes 0.15 to 0.17 s. While it reads, small requests of the app take up to 5 ms, against 3 ms at rest, and opening the chat takes as long as with the engine off (0.22 to 0.27 s). The first version took 1.6 s there, over the budget of 1 s. A third of that was the shortest wait a browser allows between two slices, and most of the rest was working out the same names again.

It reads what the app has just read for the page, so it asks the database for nothing. The last 64 replies can be taken back; a branch from further back is read from zero.

It runs for chats that turned on the state of the story (step 3), and for all chats while **Story world in the Inspector** is on. Both are off by default.

**Step 3 as built:** a switch in the details of each chat, off by default, saved with the settings of that chat. It does not need the Inspector or its setting.

- **Before a request** the app waits until the world of the chat is read, 1.5 s at most. Later, or after an error, the request goes out without it.
- **What is told** follows the rules above. Nothing is told of a quest or thing that a tracker closed while the text does not say so. Notes are never told, because they can hold what only one character knows. Thoughts are never read.
- **Kept with each reply:** the lines that were sent, the messages that said them, and the version of the rules. The Inspector shows them, and the exposure view counts them.
- **Completing trackers and writing for the player** go without it.
- It is no protection of secrets. In a group every speaker gets the same lines, from trackers the same model wrote.

**How often it is right.** With `scripts/measure-world-evidence.mts` and `scripts/measure-world-told.mts`, on invented replies in two languages. In each of them a tracker claims a change, and more than half of the claims are false on purpose. Real trackers are wrong less often, so these numbers are for comparing rules, not a forecast.

| 34 changes no rule was written for, 19 of them false | Names were enough | Now |
| --- | ---: | ---: |
| Applied | 34 | 13 |
| Right among them (precision) | 15 (44%) | 9 (69%) |
| True changes that were applied (coverage) | 15 of 15 | 9 of 15 |
| False ones stopped | 0 of 19 | 15 of 19 |
| Wrong in a request long after, if the tracker repeats its mistake for ever | 19 | 4 |
| Wrong in a request long after, if the tracker sees its mistake in the next reply | Not measured | 0 |

The rules were changed three times, each time because a set of new sentences failed (first runs: 71%, 81% and 46% precision). On those 136 changes only one mistake is left, which shows how well rules learn their own examples and nothing more. The table is the first run of the fourth set, and no rule was changed after it. **The goal of 95% is not reached.** The four mistakes: a report read aloud after a sentence that says so, two things given on or hung up again in the next words, and "a coin" taken for the lucky one.

In 112 stored texts (48 answers of a real model, the rest invented stories) 681 claims nobody made were tried. None was taken.

| Ten requests at the end of a story of 60 replies, ten things with owners | Full lists in every reply, as the preset asks | Only what changed |
| --- | ---: | ---: |
| Owners that the request no longer has, without the state | 0 of 100 | 79 of 100 |
| Told again (recovered) | 0 | 79 |
| Told although still visible | 0 | 0 |
| Told wrong | 0 | 0 |
| Tokens more in each request | 0 | 218 |

**So with the preset as it is, step 3 adds nothing while the model keeps to the full lists.** It helps where a model lists only what changed, or drops a line. That is what step 6 and a native preset need.

| Cost on the owner's computer, 5,000 messages | Before | Now |
| --- | ---: | ---: |
| First reading, in the background | 0.6 s | 0.9 s |
| One more reply | 3 ms | 4 ms |
| Kept in memory | 1.1 MB | 2.5 MB |
| Asking for the lines, 60 replies | | 1 ms |

The phone was not measured again. By the same proportion it would take 1.1 to 1.2 s for the first reading of 5,000 messages, a little over the budget of 1 s, in the background.

**Step 2 as built:** `orchestrate` can be given a source for the world. It names the messages that go out word for word and the room, and gets lines with their messages back. Where old messages are left out anyway, one more may give way, and then it asks again. Since step 3 a message also counts as not sent when a rule of the preset took a record out of it that no newer message sent still lists.

## The owner's part

- **Nothing to confirm in normal play.** No question, badge or dialog for a doubt.
- **One switch for each chat,** in plain words, such as "Keep track of the story world". No Inspector and no Advanced mode needed.
- **A correction** is made when the player notices a mistake, from the message itself. It needs the version 4 records and comes after the engine has shown what it gets wrong.
- Editing the reply already corrects the state today, as the edited text counts.

## Steps

Each is one small PR, or two, and may be the last. Requests stay the same byte for byte except where the table says so.

| | Step | Requests | Done when |
| --- | --- | --- | --- |
| 1 | **The engine runs.** The rules move to `world-engine`. The state follows accepted replies in the background, kept in memory. The Inspector only shows it | Same | Read from zero equals read step by step, for random edits, swipes and branches, on both databases. Budget kept on the phone. Counted: changes applied, waiting and settled, and **values that still hold but are in no message sent** |
| 2 | **A door for the world** in the orchestrator, also without memory. Nothing uses it | Same | All 928 prompts and 142 memory requests are the same |
| 3 | **The state enters the prompt,** if the count of step 1 shows that something is lost. By a switch for each chat, off by default. The exposure view lists its lines | Only with the switch on, and only when something is no longer visible | Same requests when off, and when there is nothing to tell. Never a value of another path, in doubt, or over |
| 4 | **Experiment with a real model,** with and without the state. Needs its own plan, limit and **the owner's yes** | Only there | The criteria below |
| 5 | **On by default** for new chats, if step 4 passes. Existing chats keep their setting | New chats | The owner has played with it |
| 6 | (Closed on 2026-12-29, the test said stop) **Old trackers leave the prompt,** with a switch of its own and an experiment of its own | Only with the switch on | More turns fit, the format holds, no more mistakes than before |
| 7 | **Corrections** by the owner, from the message | Only what is told | Backups pass in both directions, as reviewed |
| 8 | **More sources:** T10 and T11, then debts and promises from the memory request | An experiment | Precision of at least 95% |

**If almost nothing is lost,** step 3 is built together with step 6, and step 4 compares today's prompt with one that has the state in place of old trackers. The state alone would then prove nothing. This is the case with the preset as it is, so there is a [plan for that test](OLD_TRACKERS_TEST.md). Its first part, without requests, says that the state alone cannot replace old trackers, and that leaving out only repeated records loses nothing. Both together meet its four conditions. Its first 24 real requests were unclear, because the test texts had a fault. The corrected repetition said stop: the new form remembered more, but left out trackers in 3 of 12 answers. So old trackers stay, and step 6 is closed in this form.

**The count needs long stories with trackers.** Those in the test folder are invented, and invented replies drop only what their writer chose. The engine can show the count in the Inspector for the owner's own chats, on their device, as numbers without text. Whether to look and to share the numbers is up to the owner.

**Recommended first:** steps 1 and 2. They make the engine run by itself and change no request.

The old shadow pilot goes after step 1 covers what it shows, as already agreed.

## Towards Obsidian RP Native

Obsidian RP Universal has to work in SillyTavern, where nothing remembers for it. So each reply repeats the full lists, and that stays: **the preset is not changed.**

A native preset is a separate one. It can let the engine remember:

| | Universal | Native |
| --- | --- | --- |
| Who holds the state | The last reply | The engine |
| What a reply carries | All lists, every time | Only what changed, or nothing |
| What the prompt carries | Every old tracker | The state that matters now |
| What the player sees | Trackers inside the reply | The same panels, drawn from the state |

The transition above is already the shape of such a change. The order: step 6 shows that the engine can stand in for old trackers, then a short format for changes is tried with real models, then the preset is written. Responsibilities move one tracker at a time, starting with T03, where 35 of 39 records say that nothing changed.

## How success is measured

| | Now | Goal, step 4 |
| --- | --- | --- |
| Applied changes that are right, against an answer key | Not known | 95% |
| Changes that a careful reader sees and the engine applies | Not known | Reported, no goal yet |
| Values told that are wrong | | At most 2%, and none from another branch |
| Mistakes of continuity about things no longer visible | To be measured without the state | At least a third fewer |
| Mistakes that the state itself causes | | Fewer than it prevents, by a wide margin |
| Tokens of the block | 0 | At most 600 |
| Changes that end up waiting | Not known | Under 10%. More means that the rules are too strict |
| Questions to the player | | None |
| Requests added | | None |

If step 4 does not reach the goals, the state stays out of the prompt, and steps 1 and 2 cost the owner nothing.

## Risks

| Risk | Response |
| --- | --- |
| A wrong value is worse than none, as the model trusts it | Only clear values are told. Doubts are left out. Off until measured |
| The model copies a wrong state back into its tracker, which seems to confirm it | For what lasts or ends, only the text of the story settles a doubt. Places and conditions follow the newest tracker, so there a mistake can last until the next change |
| Freedom of the story | The block says how things were at a message, not how they must be. The next reply may change all of it |
| Words such as "paid" are recognized in English and Portuguese only | In other languages an end is an ordinary change that needs the text. Nothing is lost |
| Quest titles and items are often reworded | They become another entry. Counted in step 1. Never joined by guessing |
| The text of a tracker is written by a model and could contain instructions | It goes in as short data with a limit, in the frame that the facts already have |
| Much is built before the benefit is known | Step 4 comes as early as possible and can end it |

## Decisions for the owner

| | Decision | Recommendation |
| --- | --- | --- |
| 1 | The rules for what is applied by itself | Yes |
| 2 | State computed from the messages and kept in memory, instead of a stored copy | Yes |
| 3 | Start with steps 1 and 2, which change no request | Yes |
| 4 | Corrections and version 4 records after the engine, no longer before | Yes |
| 5 | The experiment of step 4 | Decide when its plan is ready |

## Running it

```
pnpm exec vitest run packages/world-engine test/world-engine.test.ts test/world-told.test.ts
node --import tsx scripts/measure-world-evidence.mts
node --expose-gc --import tsx scripts/measure-world-told.mts
node --expose-gc --import tsx scripts/measure-world-engine.mts
```
