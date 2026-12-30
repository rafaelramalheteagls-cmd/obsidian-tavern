# World Engine: a pragmatic state

**Status: approved by the owner on 2026-12-30. Steps 1 to 4 are built, see [step 1](#step-1-the-result), [step 2](#step-2-the-list), [step 3](#step-3-corrections) and [step 4](#step-4-adding).** Steps 5 and 6 need their own yes. It carries out the decision of the owner of the same day: absolute semantic proof is no longer the condition for every piece of help. No request was sent to an AI, and no preset or campaign was changed. Written and reviewed by the same assistant.

## In short

1. **The engine stays.** It already has what is hard to build: state per path, undo, sources, and one door into the prompt. No second engine, no new database, no required request.
2. **Its fault is the opposite of what we feared.** It keeps silent about 13 to 17% of what it knows. In our two invented stories with an answer key, the value it kept silent about was right 98% of the time.
3. **So doubt gets a voice.** Every value has one of four conditions: confirmed, probable, in conflict, unknown. What is probable is told to the AI *as probable*, next to the last settled value. It never replaces a confirmed one.
4. **The player may correct, and never has to.** One quiet list in the details of the chat, with the origin of each value and an undo.
5. **A correction also works without trackers.** It is the first source of state that needs no preset.
6. **The first step needs no storage.** Corrections do, and that needs a separate yes.

## Audit

| Part | Today | Verdict |
| --- | --- | --- |
| **World engine** (`active.ts`) | Applies clear changes. The rest waits beside the old value | Keep. A waiting value is never told, however likely it is |
| **Evidence boundary** (`observations.ts`) | One contract for every source: fact, claim, belief or intention; keeper or witness; how long it lasts; doubtful audience | Keep. It already tells apart what the owner asks to tell apart |
| **Word rules** (`evidence.ts`) | Decide whether the text tells a change | Keep frozen. Their "no" is weak evidence: see below |
| **State into the prompt** (`telling.ts`) | Only what the messages sent no longer say. At most 3% and 600 tokens | Keep. Learns to say "probably" |
| **Memory** | Summaries, facts and old passages. Facts can be edited, ended, pinned and restored | Keep. Its corrections are the model for those of the state |
| **Epistemic engine** | Facts say who knows them. Its view is only for diagnosis, and filtering by character is paused | Keep as it is. The state gets no knowledge of its own |
| **Orchestrator** | The only door. Failures never cost a reply | Keep |
| **[Custody model](CUSTODY_MODEL.md)** | Owner, holder, place and duty to return, on paper | No source fills them. The player can |
| **[Version 4 records](PHASE_5_VERSION_4_REVIEW.md)** | Format for corrections, with a prototype | Reuse, with the changes below. One statement there is out of date: since step 3 the state *is* sent, so a correction can now reach the AI |
| **[F0](F0_ADMISSION.md)**, [P1.1](P1_1_MEMORY_EVIDENCE.md), [P1.2](P1_2_STRUCTURED_OBSERVATIONS.md) | Negative | Stay so. No fact of the memory becomes state |
| **[Evidence recall](EVIDENCE_RECALL.md)** | Targets missed | The search stays. Lesson kept: not knowing who may know something is a reason for silence |

**Other apps,** from the study of the owner: Marinara and Pyre let a player edit and lock single values, and that was the most useful part. All the others that were tried also stored false changes as true. In VELLUM a corrected mistake came back with the next answer. So we take the correction, and not the authority they give to a model.

### What waits today

Measured with [measure-world-doubts.mts](../../scripts/measure-world-doubts.mts). "Right" is by the answer key, which was written before any state was computed.

| | Values known | In doubt, so not told | Newer value right among those |
| --- | ---: | ---: | ---: |
| Two invented stories, after each of 60 replies | 2,680 | 349 (13%) | 344 (99%) |
| After 48 stored replies of GLM 5.3 Flash to them | 2,688 | 452 (17%) | 442 (98%) |
| 170 invented changes, most of them false on purpose | 170 | 126 | 24 (19%) |

- **Example.** Maud gives Corin the sextant in the third reply. The word rules do not see it. At the end, 27 replies later, the trackers say Corin, and the engine still holds Maud and tells nothing.
- **Why it never heals.** Repetition is no proof, which is right. But it was treated as if it meant nothing at all.
- **The last row is the warning.** How good "probable" is depends on how often trackers are wrong. In the 48 real replies they named the known owner 206 of 212 times. Four of the six others repeated a mistake that we had planted.
- **The "no" of the word rules is weak:** where it spoke against a value in the real replies, the value was right 100 of 104 times.
- **Relationships wait without reason.** A bond such as "good friend" exists only in the tracker. A text seldom says it in such words, so it waits for ever.

These numbers count one long doubt many times: there are only 33 different doubts in the real replies, 27 of them right. There are two stories, both invented by me, with trackers that are wrong only where I planned it. They show that the fault exists, **not how often a real story has it.**

## Four conditions

Worked out from the messages each time and never stored. **No percentage,** and nothing the model says about its own certainty.

| | When | The AI is told | The player sees |
| --- | --- | --- | --- |
| **Confirmed** | The player said so, or the text of an accepted reply tells it | As today | The value |
| **Probable** | A tracker says it, and nothing speaks against it | A first value as today. A change: "probably", with the settled value | The value. A change has a small "probable" |
| **In conflict** | Two values in one reply, the text denies it, a jump in a number, something that was over, a name two people share, or a tracker repeats what the player corrected | Nothing at first. A value the player corrected is told as corrected | Both values |
| **Unknown** | Never said, or the player said "not that" | Nothing | Nothing, or "unknown" after a rejection |

**Settled** means confirmed, or the first value a tracker gave. The first one is not proven either, but nothing else is known.

Five things stay separate, because one mark can not hold them:

| | Values | Where |
| --- | --- | --- |
| Authority | Player, text of the story, tracker, other source | New: kept with each value |
| Modality | Fact, claim, belief, intention | In the contract. Only a fact can change the state |
| Time | Lasts, moves, passes. Last said in message N | In the contract. Old is **not** a condition: a sword unseen for 200 messages is still a sword |
| Audience | For all, doubtful | In the contract. Doubtful is never told, not even as probable |
| Certainty | The four conditions | New |

### What a line looks like

```
[message 2] Brass sextant: owner Maud. Since message 6 probably with Corin
[message 40] Pell → Corin: bond probably Good friend
[message 31] Letter of passage: owner Corin (corrected by the player)
```

An owner in doubt is told as **who has it**. That stays true whether it was given or only lent, and calling a loan a gift is the most common mistake in the study, ours included. Such a line costs 24 to 29 tokens and shares the room of today.

## Who wins

```
player's word ──────> confirmed, until the story moves on
text tells it ──────> confirmed
tracker alone ──────> first value or moving value: probable, taken
                      change of something lasting, or an end: probable, BESIDE the settled value
two that disagree ──> in conflict, nothing replaced
silence ────────────> nothing changes
```

| Case | Result |
| --- | --- |
| Probable against confirmed | The confirmed value stays. Both are told, marked |
| Text tells the probable value later | Confirmed |
| Tracker goes back to the old value | The doubt is dropped, as today |
| Tracker repeats what the player corrected | The correction stays, and is told again as long as a message sent says otherwise |
| Something new after a correction | The story goes on: the new value counts by the same rules |
| Probably dead, paid, lost | Told as probable. **Nothing follows from it:** belongings, quests and relationships stay |
| Probably two owners of one thing | One thing in conflict, never two things |
| Claim, belief, plan | Not state. Stays in the memory, with who says it |
| Memory and state disagree | Neither changes the other. The list shows both |
| Swipe, edit, branch, late reply | Worked out again for the path, as today |

## Ownership and the rest

| | From trackers | From the player |
| --- | --- | --- |
| Owner | Yes. A change in doubt is told as "with", see above | Yes |
| Who has it, and where it is | No tracker says it, and `Owner` must not be read as it | Yes: "with Juno" |
| Loan | No | Owner and holder differ. No type of its own |
| Duty to return | Facts of the memory ("Promises and debts") | There, as today. Not twice |
| Return | A tracker back at the old owner drops the doubt | Yes |
| Relationships | Numbers as today. **The newest bond counts, as probable,** because only trackers name it | Bond yes, numbers no |
| Condition, quantity, place, quests, roles | As today, plus probable | Yes, but not HP, MP and the like |

## For the player

In the details of the chat, below the switch that exists: **"What the app remembers of the story"**. The same on the PC and the phone.

- People, things, quests and relationships, one line each. A mark only where a change is probable or in conflict.
- One tap opens a line: **where it comes from,** with a link to the message, and what can be done.

| Button | Means |
| --- | --- |
| **It is right** | The probable value becomes confirmed |
| **Correct** | Write what it is |
| **Not that** | Reject the reading. The settled value counts again |
| **No longer true** | Out of date. Unknown from here on |
| **Undo** | Takes the last decision back |
| **Add** | Something the app does not know. Works in any chat, with any preset |

- **Nothing asks.** No window, no counter on the chat, no message after a reply. Who never opens the list loses nothing but the corrections.
- The screen says that the AI gets a correction with the next message, as a note and not as a rule. A model can ignore it.
- Facts of the memory stay in their own list at first, with a link between the two.
- The Inspector stays for diagnosis.

## Storage

- **Steps 1 and 2: none.**
- **Step 3:** decisions of the player, as version 4 records among the records of the memory. No new table. About 230 bytes each. Reading 1,000 of them costs 0.05 s. The releases 0.1.12, 0.1.17 and 0.1.18 were shown to keep and restore them in the format of the review. That has to be repeated with the changes.
- Changes to the approved format, which is why it needs another yes:

| | Why |
| --- | --- |
| A thing is known by its name and the message that first told of it, no longer by its owner | A gift must not make it another thing |
| `owner`, `holder`, `place` and `bond` can be decided | They could not be |
| "No longer true" | New button |
| "Add" belongs to the newest message | There is no message that said it |
| "Hold for ever" and joining names are left out | Not needed yet. Both can come later |

- A decision counts where its message is on the path. An edit of that message drops it, and the list says so. Export of one chat does not take it along; a full backup does.

## Cost

| | Today, measured on the PC | Expected |
| --- | --- | --- |
| Requests to an AI | None | None |
| Tokens | At most 3% and 600 | The same limit |
| Reading 5,000 messages, in the background | 0.6 to 0.9 s. Phone: 0.7 to 0.8 s | The same. One more field per value |
| One more reply | 3 to 4 ms. Phone: 8 ms | The same |
| Memory for such a chat | 1 to 3 MB | Under 10% more |

Windows and Android share this code and both databases have the same records. No new dependency.

## Steps

One small PR each, none merged without a yes.

| | What | Storage | Done when |
| --- | --- | --- | --- |
| **1** | Conditions in the engine, probable changes in the prompt. Only in chats that have the state on, which is off by default | None | See below |
| **2** | The list with origins, only to read | None | Both languages, phone and PC, keyboard and screen reader |
| **3** | Decisions: right, correct, not that, no longer true, undo. **Needs a yes for the format** | Version 4 | Backup and restore between phone and PC, and with 0.1.20 |
| **4** | Add, and who has a thing. State without trackers | Version 4 | Works with a common preset and with none |
| **5** | Small real test: with and without probable lines. **Needs a yes for the requests** | None | Rules written before it |
| **6** | State on by default, only if 5 is good | None | Decision of the owner |

I recommend an installer after step 2 or 3, so that the owner tries it in real play before step 5.

**On hold, with everything kept:** second blind reading, new word rules, new formats of observations, a local language model, the native preset, filtering by character.

## When it is good enough

**Without exception,** by tests:
- Chats with the state off send byte for byte the same.
- A probable value never replaces a confirmed one, and nothing follows from it.
- No claim, belief or plan becomes state. Nothing with a doubtful audience is told.
- Step by step gives the same as from zero, after swipe, edit, branch, hiding and undo.
- Undoing a decision gives exactly the state before it.
- A failure costs no reply.

**As a goal,** on two new stories, one in each language, written and frozen before the first run:

| | Goal |
| --- | --- |
| Lines told as sure that are wrong | No more than today |
| Lines told as probable that are right, where 1 in 20 changes in the trackers is wrong | At least 80% |
| Known values that can be told | More than today by at least 8 points |
| Wrong probable lines in one request | At most 1 |

If probable lines miss 80%, they stay in the list for the player and out of the prompt. The word rules are not extended to save them.

**Not promised:** that the state is always true, that a model follows it, or that stories get better. Only step 5 and real play can show the last one.

## Step 1: the result

Built on 2026-12-30 in [active.ts](../../packages/world-engine/src/active.ts) and [telling.ts](../../packages/world-engine/src/telling.ts). Two new stories of 18 replies, their key, the kinds of false claims and the goals were [committed](../../test/probable-trial.ts) before the engine was changed. No rule was changed after the first run.

| 1 in 20 changes in the trackers is false, 100 runs | English | Portuguese | Goal |
| --- | ---: | ---: | ---: |
| Known values that can be told: before | 75.8% | 82.7% | |
| Now | **93.1%** | **94.7%** | 8 points more: met |
| Told as probable, and right | **98.5%** | **98.8%** | 80%: met |
| Requests with at most one wrong probable value | 99.9%, most 2 | 99.9%, most 2 | 99%: met |
| Told as sure, and wrong | 216 of 54,550 | 371 of 59,100 | No more than before: the same numbers with the old engine |

With 1 in 5 changes false, 94% of the probable values are still right, and 93 to 97% of the requests have at most one wrong.

- **"At most one" was made exact before the first run:** in 99 of 100 requests.
- **Why these numbers are kind.** Most values are repeated many times, and a false claim is rare by design. The same author wrote stories, key and mistakes. Real trackers may be wrong more often, and in other ways.
- **One mistake stays, and the engine is sure of it:** a thing that first appears in the hands of somebody who borrowed it gets the borrower as its owner. The old engine did the same. The player can correct it from step 3.
- **What the text seems to deny stays silent:** 5 to 7% of the values, nearly all of them right. The fixed words are too weak for that "no". Kept as planned.
- **Where most claims are false it helps nobody.** Of the 170 older changes, false on purpose in 107 cases, 78 are now told as probable, and 15 of those happened. Before, all 78 were silent. So trackers that are often wrong make the state worse, and the switch stays off by default.
- **The end of something** is told only when the player names it, or for a person who is there, and then without the rest.
- **Whether a model treats "probably" well is not known.** That is step 5. The block says that nothing important should depend on it alone.

```
node --import tsx scripts/measure-probable-state.mts
```

## Step 2: the list

Built on 2026-12-30: a button in the details of every chat, below the switch, [StoryList.tsx](../../apps/web/src/StoryList.tsx) and [story-list.ts](../../apps/server/src/story-list.ts). It only reads. It works with the state off, and then says that the AI is not reminded.

- People, things, quests and relationships, the ones that changed last first, at most 300. What is over is folded away.
- A mark only at what is probable or in conflict. An opened line has every value, the message it comes from, and why it is not sure.
- **Left out:** the scene, notes and what holds only for a moment. Notes may give a secret away. The list says so.
- **Not yet:** the link to the facts of the memory. The plan has it; it comes with the decisions of step 3, where both are needed.
- Tested on both databases, in both languages, on the sizes of a PC and a phone, and by keyboard. Not yet on a real phone or with a screen reader.

## Step 3: corrections

Built on 2026-12-30: [story-choices.ts](../../packages/core/src/story-choices.ts) (format), [active.ts](../../packages/world-engine/src/active.ts) (rules) and [the list](../../apps/web/src/StoryList.tsx) (buttons).

**What is different from the plan above**
- **A thing is known by its name at the message the decision is about.** The message that first told of it is not needed: a decision is applied right after its message is read, when it is clear which thing the name means.
- **Undo names the decision it takes back.** So there is never a doubt about which one, and the state is exactly what it was.
- **"No longer true" belongs to the reply before the newest one** where that is possible. Otherwise writing the newest reply again would bring the value back.
- **The same mistake counts again when the text tells that it happened.** The first format ignored it until something else came. A lantern can come back to the person it was wrongly given to.
- **A correction is told to the AI also while the wrong message is still sent,** until a reply says the right value.
- **Left for later:** the link to the facts of the memory. `holder`, `place` and adding belong to step 4. Who owns one of two things with the same name can not be decided.

**Checked**
- On both databases: swipes, edits and going back to the old text, branches, hidden messages, an outdated screen, deletion, backup.
- Step by step is the same as from zero, and taking a reply back takes its decisions back.
- Requests are byte for byte the same with corrections while the switch is off. The numbers of step 1 did not change.
- A backup with corrections was restored, continued and backed up by the code of 0.1.12, 0.1.17, 0.1.18, 0.1.20 and 0.1.23, and restored again: the list was the same each time. An older app keeps them without showing them.
- 1,000 corrections in 2,500 replies: 0.04 s more on the PC.

**Not checked:** a real phone, a screen reader, and whether a model follows a correction. The last one is step 5.

## Step 4: adding

Built on 2026-12-30. **Add to the story** makes a new person, thing, quest or relationship, and **Add something** gives an entry a value it does not have. It needs one reply in the chat, and no trackers.

- **With whom a thing is** (`holder`) is a value of its own beside the owner, so a loan is no gift. Only the player says it. When the text tells a new owner, it is dropped, because it was said of the time before.
- **It is told to the AI as added by the player,** in every request while the switch is on, whatever the scene is about, because no message has it. It comes last and shares the room of the state. When a reply says the same, it is treated like everything else. What is over is not told.
- **No new kind of record.** It is a `story-choice` with a value where there was nothing.
- **It belongs to the reply before the newest one,** not to the newest one as planned: writing the newest reply again would have taken it away without a word.
- **What is in the list already is corrected, not added.** The form says so.
- **Without trackers nothing updates it.** The app does not read changes out of the text by itself: the earlier studies missed their goals. The player changes it, and the message it counts from is shown to the AI.

**Checked** on both databases, with a preset, with none and in a group; in EN on a desktop size and PT-BR on a mobile one. Requests with the switch off are the same, byte for byte. **Not checked:** a real phone, and whether a model uses such a line well (step 5). The link to the facts of the memory is still missing.

## A first look with a real model

On 2026-12-30 the owner asked for a small test with the AI set up on their phone (GLM 5.3 Flash, their default preset, 0.1.24). The chats were invented. This is not step 5: 14 requests, few answers per case.

| Case | Without the line | With the line |
|---|---|---|
| Added: with whom a thing is | invented another answer (1 of 1) | used it (1 of 1) |
| Corrected: "Casados" to "Irmãos", the wrong tracker still in the request | "husband" (1 of 1) | "husband" once, then "brother" 3 times (3 of 4) |
| The same, told as "Irmãos, not Casados" | | "brother" (3 of 3) |
| Added, but newer text says otherwise | right (1 of 1) | followed the newer text (1 of 1) |
| Added, nothing to do with the scene | | stayed out (1 of 1) |

- **A correction now also names what was wrong**, while a message that says so goes out: at most the newest two values, and none that is long. It was right each time, but so was the old wording in the repeat. That it is better is not shown.
- In one answer the model wrote the correction into its own memory tracker as a "correction of the player". The words of a note can come back in a tracker.

## Risks

| Risk | What is done |
| --- | --- |
| **A model takes "probably" as certain,** and a mistake of a tracker becomes the story | The settled value stands beside it. Step 5 before it is on by default. Small models are the more likely to do it |
| Trackers of a real story are wrong more often than in ours | The goals are tested with more mistakes too. The switch is off by default |
| Without trackers there is little state | There is only what the player adds, and nothing updates it. The memory goes on helping there |
| The bundled preset has things and quests off | The first step mostly brings bonds there. We do not change the preset |
| The list becomes a spreadsheet | No task, no counter, few lines. If real play shows it is not used, it stays small |
| A correction tells the AI a secret | The screen says that the AI reads it. One narrator knows everything already |
| Things with one name | Stay in conflict until told apart |

## Decisions for the owner

1. Decided on 2026-12-30: this direction and step 1.
2. Decided on 2026-12-30: corrections are kept with the records of the memory, and step 3.
3. Done on 2026-12-30: [step 5](STATE_TRIAL.md#the-result), the real test. The state helped in 19 of 24 scenes and none was right without it, but the model takes "probably" as certain and followed 3 of 6 corrections. By its rules step 6 is not recommended.
4. Decided on 2026-12-30: "probably" stays in the prompt. The goal of the owner is that the AI remembers more details, not that it is never wrong. Without "probably" the AI is told 76 and 83% of what is known in the two invented stories, with it 93 and 95%. The list says that the AI may take it as certain. The change that took it out was [closed without a merge](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/pull/266).

## Run the measurement

```
node --import tsx scripts/measure-world-doubts.mts --read
```
