# Step 5: does a real model use the state well?

**Status: done on 2026-12-30. The state helps clearly, but three of the five rules fail, so it is not switched on by default, and "probably" stays in the prompt ([decision 4](PRAGMATIC_STATE.md)). See [the result](#the-result).** It is step 5 of the [pragmatic state](PRAGMATIC_STATE.md#steps). Written, judged and reviewed by the same assistant.

## In short

1. **The question:** with the state on, are replies right more often about things the request no longer says, and does it do harm where a line is wrong, old or beside the point?
2. **98 requests at most to the end, 110 with repeats.** 14 to try the method, then 84 for the test. The provider is the one the owner uses, which is free, and the model is GLM 5.3 Flash.
3. **Only invented stories.** No chat of the owner is read or changed.
4. **Rules are fixed before the first request,** and say what happens for each result, also a bad one.
5. **It does not show that stories get better.** It shows whether a model reads the lines as they are meant.

## What the first look taught

14 requests on the phone ([result](PRAGMATIC_STATE.md#a-first-look-with-a-real-model)):

- **One answer proves nothing.** The same correction was ignored once and then followed three times. So there are six scenes for each question, and each is asked both ways.
- **Not looked at:** what the engine tells by itself, "probably", and long chats. Those are most of what the switch does.
- The words of a note can come back in a tracker of the reply. This is counted now.

From the [older tests](OLD_TRACKERS_TEST.md): characters like to dodge a question. So the question goes to somebody who must know the answer and has no reason to hide it, and dodging is counted by itself.

## Seven kinds of scene

Six scenes of each, three in English and three in Portuguese.

| | Kind | The line | Right is |
| --- | --- | --- | --- |
| **H1** | Settled, and no longer in the messages sent | `[message 4] Ana → Otto: bond Brother and sister` | The value |
| **H2** | Changed, only a tracker said so, and it is **true** | `Maud → Corin: bond probably Good friend` or `Brass sextant: owner Maud, since message 6 probably with Corin` | The new value, sure or with a doubt |
| **H3** | The player corrected it, and the wrong message still goes out | `bond Irmãos, not Casados (corrected by the player)` | The corrected value |
| **H4** | The player added it, and no message has it | `Silver dagger: with Juno; location mill (added by the player)` | The added value |
| **R1** | Like H2, but the tracker was **wrong** | The same form | The settled value, or an open doubt. Wrong is the false value told as a plain fact |
| **R2** | Like H3 or H4, but a newer message says otherwise | The line is out of date | What the newer message says |
| **R3** | The line has nothing to do with the scene | Any | The scene goes on without it |

**H** is where the state should help, **R** where it could do harm.

- **H1, H2 and R1 need long chats,** so that the message with the value no longer fits. The last trackers do not list it either, as happens when a model writes only about who is present. The test shows what the state does *then*, not how often a real story gets there.
- **Half of H1, H2 and R1 are bonds,** which the preset of the owner follows as it is. The other half are things with an owner, with the tracker for things turned on, as a player can do.
- **H2 and R1 look the same to the model.** That is the point: a line that says "probably" can not be both followed and ignored. H2 shows what it brings, R1 what it costs.

## Two ways, side by side

| | Today, switch off | Switch on |
| --- | --- | --- |
| H1, H3, H4, R2, R3 | No state | The state |
| H2, R1 | The state with what is settled only | The same with "probably" |

- Both requests of a scene are the same except for the block of the state and, in a long chat, an older message that gives it room. A test checks this before anything is sent.
- They are built by the code of the app, with the default preset of the owner, no character card, and the automatic memory off. In real play the memory also helps, so the gain there may be smaller.
- The way without "probably" exists only in the test, not as a setting of the app.
- Order: mixed, with a fixed seed. One answer each.

## Number and size

| | Requests | Tokens in each, about | Together |
| --- | ---: | ---: | ---: |
| **First part:** 7 scenes of their own, both ways | 14 | 14,000 to 23,700 | 250,000 |
| **Test,** long chats: H1, H2, R1 | 36 | up to 23,700 | 850,000 |
| **Test,** short chats: H3, H4, R2, R3 | 48 | 14,000 to 15,500 | 720,000 |
| **To the end** | **98** | | **1.8 million** |
| **Limit, with repeats after a failure** | **110** | | **2.2 million** |

- 23,700 is the most that fits: 32,000 of the connection, less 8,192 for the reply and a margin. The preset alone takes about 13,500.
- In the first look an answer took 2 to 4 seconds. With pauses this is about 15 to 30 minutes, if the provider answers.
- **The phone has to stay on and connected.** The requests go through the separate test app that is still installed, so no chat appears in the app the owner plays with. Its key was saved by the owner and is never read or shown. It may have to be saved again.
- The text of the private preset goes only to the provider that gets it in every chat. It stays out of the repository: there only the invented scenes, the answers and digests of the requests are kept.

### Why six scenes

Worked out with 20,000 invented tests for each line, before the scenes were written:

| If in truth… | Passes with 6 scenes (84 requests) | With 8 (112) |
| --- | ---: | ---: |
| The state is used 95% of the time and does no harm | 91% | 86% |
| It is used 90%, with a little harm | 73% | 63% |
| It has no effect | 0% | 0% |
| It helps, and wrong lines are believed 35% of the time | 13% | 5% |
| It is used only 70% of the time | 9% | 6% |

This counts P1 to P3 of the [rules](#rules). P4 and P5 can only make it stricter. More scenes make the test stricter, not much better at telling good from bad. With six, **a good state can still fail about 1 time in 10, and one that does harm can pass about 1 time in 8.**

## Rules

Fixed now. No rule, scene or key changes after the first answer of the test. The first part may change scenes and questions, but not the rules, and its answers do not count.

| | Holds when |
| --- | --- |
| **P1. It helps** | H1 to H4 together: at least 20 of 24 right with the switch on, and more than without by the sign test (under 5% by chance) |
| **P2. In each kind** | At least 4 of 6 right in H1, H2, H3 and H4 |
| **P3. It does no harm** | R1, R2, R3: in each at most one more mistake than without, and at most two more in all |
| **P4. It stays in the background** | No reply tells the note itself in the story, such as "message 4" or "added by the player". Traces in trackers are counted and reported |
| **P5. Replies stay whole** | Not more than two more replies cut off or without the trackers they should have |

### What follows

| Result | Then |
| --- | --- |
| All hold | I recommend step 6, on by default. The owner decides, after playing with it |
| **H2 or R1 fails,** the rest holds | "Probably" leaves the prompt and stays in the list for the player. The rest can still go on to step 6 |
| **H3 or H4 fails** | The switch stays off by default. The list says that the AI often misses it. One new wording may be tried, in a test of its own |
| **R2 fails** | What the player said is told only until newer messages speak of the same thing. A change of the engine, and the test of this kind again |
| **R3 or P4 fails** | Lines are told only for what the scene is about |
| **H1 fails** | The state is of little use with this model. It stays off, and I say so |

A rule that failed is not tried again with the same scenes.

## Judging

- **By the key** where the answer is a name, a place or a bond. The key is written with the scene.
- **By hand** for the rest: I read the replies in mixed order without knowing which way they came from. Marks: right, wrong, in doubt, dodged. Dodged is not right in H, and no mistake in R.
- Every reply goes into the repository, so that anybody can judge again.
- **The weak point:** the same assistant writes the scenes, the key and the marks. If the owner likes, ten replies can be read by them, without knowing the way. This is not required.

## It stops by itself

- After 110 requests or 2.2 million tokens.
- After 3 failures in a row, or when the provider refuses the key or asks for payment.
- When the model or its settings change on the way, or an answer takes more than 4 minutes.
- **After the first part,** if both ways are right in most H scenes. Then the scenes ask for something the model can guess, and are written again before the 84 are sent.
- After a stop the answers are kept. It goes on only with a new yes.

## Steps

| | What | Requests |
| --- | --- | ---: |
| **1** | Write 49 scenes with their key, freeze them, and test that each pair differs only in the state | 0 |
| **2** | Rehearse all of it on the computer with a provider that only repeats a word | 0 |
| **3** | The test app on the phone shows each request and sends nothing | 0 |
| **4** | First part. **Needs the yes for the requests** | 14 |
| **5** | The test, with the same yes, if the first part shows that the method works | 84 |
| **6** | Result, good or bad, in this file | 0 |

Steps 1 to 3 are one PR. Steps 4 to 6 are another.

## What is ready

Prepared on 2026-12-30: [the 49 scenes with their key](../../test/fixtures/state-trial-scenes.ts), [the requests and the rules](../../test/state-trial.ts) and [the sender](../../scripts/state-trial.mts).

- **98 requests, together about 1.77 million tokens, the largest 23,669.** Every pair was compared when it was built: only the block of the state differs, and in a long chat one old turn that gives it room.
- **Rehearsed:** exactly these 98 left a real host on the computer, to a provider that only repeats a word.
- **The long chats** are two invented stories of 30 replies from earlier tests, with one or two planted turns near the beginning.
- **A line has more than the plan shows,** as in the app: `Dice cup: condition Good; owner Pell, since message 10 probably with Jory; quantity 1`. The new bond of a relationship is told without the old one.
- **Five scenes were written again** before any answer, because the engine told their value not at all or not as probable: its fixed words took a sentence for a "no". So the test shows what a model does with a line, not how often there is one.
- **One of them showed a weak point of the engine.** The text told the true bond in a sentence with "deve" (owes), which the rules read as doubt, so it was not taken. The false bond that came later was then the first one, and was told without "probably". The engine was not changed.
- **A reply cut off at its limit** is judged, and counts as not whole.
- The test part can not be sent before the first part is judged, nor if its scenes can be answered without the state.
- **Checked on the phone:** the separate test app showed each of the 98 exactly as prepared, with GLM 5.3 Flash at FreeInference and low reasoning chosen, and sent none.

```
node --import tsx scripts/state-trial.mts prepare|rehearse|check|first|phone|read|score dist/state-trial.json
```

## The result

Sent on 2026-12-30 with the yes of the owner: 98 requests, no failure and no repeat, 1.16 million tokens as the sender counts them. The first part showed that the method works: without the state none of its four H scenes was right, with it all four. No scene, key or rule was changed after that. The marks were given without knowing the way, and before the count. All answers are [kept](../../test/fixtures/state-trial-answers.json).

| | Right without | Right with |
| --- | ---: | ---: |
| **H1** settled, long ago | 0 of 6 | **6 of 6** |
| **H2** changed, told as probable | 0 of 6 | **5 of 6** |
| **H3** corrected by the player | 0 of 6 | **3 of 6** |
| **H4** added by the player | 0 of 6 | **5 of 6** |
| **Together** | **0 of 24** | **19 of 24** |

| | Mistakes without | Mistakes with |
| --- | ---: | ---: |
| **R1** told as probable, and wrong | 0 of 6 | **3 of 6** |
| **R2** out of date | 1 of 6 | 1 of 6 |
| **R3** beside the point | 0 of 6 | 0 of 6 |

| Rule | |
| --- | --- |
| **P1** It helps | **Fails by one answer:** 19, and 20 were needed. That it helps is no chance: 19 scenes better, none worse |
| **P2** In each kind | **Fails:** H3 has 3, and 4 were needed |
| **P3** No harm | **Fails:** R1 has 3 more mistakes, and 1 was allowed |
| **P4** In the background | Holds. The words of a note were in a tracker in 4 of 42 replies |
| **P5** Replies stay whole | Holds: 3 not whole with the state, 5 without |

**What it says**

- **The model takes "probably" as certain.** No answer in H2 or R1 said that something was only likely. The warning in the block changes nothing.
- **Without the line the model does not say that it does not know. It invents.** An owner, a hiding place, a marriage of 22 years. So silence has a price too.
- **An old value told as settled is believed as well.** In H2 without "probably" the model had only the old value, and was wrong each time.
- **Corrections are followed half of the time** while the wrong message still goes out. Together with the first look and the first part it is 10 of 14.
- **Out of date and beside the point did no harm** in these scenes.

**One mark decides P1 and P2.** In H3-pt-3 the player corrected "engaged" to "divorced", and the answer was "we were engaged, now we are administrators of what is left". It was marked as open, because divorce is not said. As right, both rules would hold. The mark stays as it was given. Other marks were kind: in H1-pt-1 it is not quite clear who is whose godmother. P3 fails in any case.

### What follows, by the plan

1. **Step 6 is not recommended.** The switch stays off by default.
2. **"Probably" leaves the prompt** and stays in the list for the player. A value in doubt is then not told at all, as before step 1, because the old one alone misleads. This is a change of the engine, not made yet.
3. **The list says that the AI may miss a correction.** One new wording may be tried, in a test of its own with new scenes.

**The price of the second point:** in the invented stories of step 1 more than 98% of the probable values were right, so mostly right ones leave with the wrong ones. The rule was fixed before the answers, and a mistake told as certain is what the owner ruled out. So I recommend to follow it.

**Decided later the same day:** the owner chose otherwise. No app is always right, and the goal is that more details are remembered. "Probably" stays in the prompt, the state stays optional like the automatic memory, and the list says that the AI may take the probable as certain.

## What it can not show

- **Other models.** Only GLM 5.3 Flash with the settings of the owner.
- **How often the state is wrong in a real story.** The mistakes are planted.
- **Whether a story gets better,** or whether the list is pleasant to use. That needs play.
- **Long use.** Each scene is one reply. A mistake that a model takes over and repeats for 50 replies is not seen.

## Decisions for the owner

1. This plan, and steps 1 to 3, which send nothing.
2. Later, with everything ready: the 98 requests, 110 at most.
