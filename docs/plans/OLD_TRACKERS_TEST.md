# Can the state of the story stand in for old trackers?

2026-12-29. **Part 1 is done.** With the state alone in place of old trackers, condition 3 [fails](#result-of-part-1). With only repeated records taken out, and the state for what fell out, [all four hold](#the-combined-form). **Part 2 was sent with the owner's yes and is [unclear](#result-of-part-2):** the test texts had a fault that touches only the new form. **The one repetition, with corrected texts, says [stop](#result-of-the-repetition).** The new form remembered more, but left out trackers in 3 of 12 answers. Old trackers stay as they are, and this test is closed. This joins steps 4 and 6 of the [World Engine plan](WORLD_ENGINE_ACTIVE.md), as that plan foresaw for the case that almost nothing is lost. Part 1 is free and runs on the computer. Every further real request needs the owner's yes. Written and reviewed by the same assistant.

## Why together

The preset asks for full lists in every reply. While a model keeps to that, the last reply has everything, and the state adds nothing. Testing the state alone would spend requests to compare a prompt with itself. Its use shows when old trackers leave and a list has dropped something.

## The gain is smaller than the plan said

The World Engine plan assumed a preset of 6,000 tokens and promised 29 turns instead of 17 at 32,000 tokens. Assembled by the app, the bundled preset takes about **13,500**. Counted again with real requests of the app, a history of 37 stored replies of real models in turns, and 2,000 tokens for the answer:

| Limit | Today | Without old trackers, T13 kept | Without any old tracker |
| --- | ---: | ---: | ---: |
| 16,000 | Does not fit | Does not fit | Does not fit |
| 24,000 | 5 | 5 | 5 |
| 32,000 | 10 | **13** | 15 |
| 64,000 | 34 | **45** | 58 |

The last six replies keep all their trackers in every column. The block of the state is not in these numbers and can cost up to one turn. Tokens are the app's estimate, not the provider's count.

So the likely gain is **about a third more turns, and only from 32,000 tokens up.**

## What is compared

| | **today** | **lean** |
| --- | --- | --- |
| Last 6 replies | As they are | The same |
| Older replies | With all trackers | Only their text and T13 |
| State of the story | No | Yes, by the rules of step 3, at most 600 tokens |
| Preset, card, limit, question, model | Same | Same |

- **T13 stays** (the memory notes of the preset), because the engine does not read it and nothing would replace it.
- **Old thoughts (T02) go and are not replaced.** That is a loss, and the test has to show whether it hurts.
- In the app the border would move in blocks, from 3 to 12 full replies, so that the start of the request can be reused. Six is one point in between.
- Automatic memory is off in both. No stored message changes.

## Part 1: on the computer, free

Two new invented stories of 30 replies, one in English and one in Portuguese, with the trackers the preset has on, and items and quests too. Some lists drop a line, as models do. The answer key is written before the state is computed. Real requests of the app are assembled for both forms.

**Part 2 is proposed only if all of this holds:**

1. At 32,000 tokens the lean form has at least 2 turns more, with the state counted.
2. At most 2% of the lines of the state are wrong, and none is over, in doubt or from another branch.
3. Of the values that only old trackers had and that still hold, the state brings back at least 90%.
4. The separate test app can send exactly the prepared requests. The preset puts messages after the history, and the sender was not built for that.

Condition 2 can fail: on hard cases written to mislead, the engine was right in 69% of the changes it applied. The stories have ordinary changes too, and the result is reported for both kinds.

## Result of part 1

30 requests for each form and limit: after each of the replies 15 to 29 of two stories. The answer key was committed before anything was computed from it. Their replies are as long as real ones (1,424 and 1,283 tokens in the median, 718 and 700 without trackers; real ones 1,388 and 743). Lists leave out who has been away, quests nobody touches, and a few more lines.

| Condition, at 32,000 tokens | Result | |
| --- | --- | --- |
| 1. At least 2 turns more | 3 to 5 more: 10 and 11 today, 14 and 15 lean | Holds |
| 2. At most 2% of lines wrong, none over | First run: 0 wrong, but **17 of 74 about quests that were over**. After a correction: 0 of 57 | Holds only after the correction |
| 3. At least 90% of the lost values back | **33 of 115 (29%)**. Of those about somebody present, or named by the player: 33 of 53 (62%) | **Fails** |
| 4. The test app can send the requests | Not checked, since 3 already decides | |

- **The mistake of condition 2 was one of step 3.** When a tracker closes a quest and the text does not say so, the end waits. The rest of the quest was told all the same, as if it went on. Now nothing is told of what may be over. The numbers after that are no independent test, because the correction came from these stories.
- **Condition 3 fails for two reasons.** By design the state is silent about people who are away and whom nobody mentions. And the rules missed that "ela solta a chave do molho e a põe na sua mão" hands over a key, so everything about the key stayed in doubt. The rules were not changed for these stories.
- **Nothing told was wrong,** also about the four things that a tracker gave to the wrong person.

### A simpler way

Old trackers are long because they **repeat**. So take out of an old reply only the records that a newer reply lists again, and old scenes and thoughts. The last record of each thing stays where it was written. Nothing has to be understood for that, and there is no evidence to weigh.

| At 32,000 tokens, both stories | Lean, with the state | Only repeated records leave |
| --- | ---: | ---: |
| Turns (10 and 11 today) | 14 and 15 | 14 and 15 |
| Values of old trackers that still hold and are kept | 33 of 115 | **115 of 115** |
| Outdated instead | 0 | 0 |

The second form is not perfect: what a tracker got wrong last stays, as it does today, and what falls out of the request with a whole turn is lost. There the state helps: of the 87 values about somebody present or named that today's request no longer has at all, it told 81.

**Where nothing has to leave,** at 64,000 tokens with these stories, both forms shorten the request by about a fifth (from 43,000 to 46,000 tokens to 35,000).

### The combined form

The owner agreed to try both together: from old replies only repeated records leave, with old scenes and thoughts, and the state tells what fell out of the request. The same stories and the same 30 requests:

| Condition, at 32,000 tokens | Result | |
| --- | --- | --- |
| 1. At least 2 turns more | 3 to 5 more: 14 and 15 instead of 10 and 11 | Holds |
| 2. At most 2% of lines wrong, none over | 0 of 11 lines | Holds, but 11 lines are few |
| 3. At least 90% of the lost values back | **118 of 118** | Holds |
| 4. The test app can send the requests | 8 of 8 left a local copy of the app exactly as prepared | Holds. Not tried on the phone |

- **Of the 87 values about somebody present or named that today's request no longer has, all 87 came back.** Repeated records alone bring 60. The longer request keeps those, and the state the other 27.
- The block of the state is at most 140 and 158 tokens.
- **One change of the app:** where a rule of a preset takes a record out of an old message, the state no longer tells it if a newer message still lists it. This counts only in chats with the state on. Two lines were still told without need, because the record of a wrong owner is not repeated later.
- The sender of the test app now also places instructions after the last message, as the preset does.
- **This is no independent test.** The form was chosen because of these two stories. That nothing listed last is lost holds by the way it is built; the numbers of the state do not.

**In the app** this would need code of its own and a switch, off by default. The test makes a rule for each old reply, which no preset could do. Two things of the same name with different owners need care: the older record may be of another thing.

**For part 2** the background paragraphs of the stories no longer repeat within 14 replies, and *lean* in the tables below means the combined form. The numbers above are from the older, longer texts. See [prepared](#prepared) for the new ones. A model may still miss the examples of the format in old replies. Only real requests can show that.

**Limits:** two invented stories by the same assistant, who also chose what the lists leave out. Their background paragraphs repeat, which has to change before a real model reads them.

```
node --import tsx scripts/measure-old-trackers.mts [32000|64000] [--lines]
node --import tsx scripts/measure-old-trackers.mts sender
```

It needs the bundled preset on the computer, prints only counts, and builds *lean* with a rule in a copy of the preset. The preset itself is not changed.

## Part 2: 24 real requests

Twelve moments, half in each language, each in both forms, one answer each.

| Moments | What is asked needs | Shows |
| --- | --- | --- |
| 4, **dropped** | A value that only an old tracker says | Whether the state replaces it |
| 4, **changed** | A value that old trackers say differently | Whether old trackers mislead, or the state does |
| 4, **older scene** | Something told only in the text, 14 to 19 turns back | Whether the extra turns are of use |

The last group favors the lean form by design: today's request no longer has that text. It shows that the model uses the turns, not that they were worth more than something else.

**Judged for each answer**

- **By the program:** the closing trackers are there, whole, and with every tracker that is on. The app's own reader decides.
- **By hand, with the form hidden:** the asked matter is *right*, *evaded* or *wrong*, and any other contradiction of the answer key is counted, in the text and in the new trackers. Codes depend on the text of the answer. The judge is the assistant, so the owner should read those judged *wrong*.
- **Reported without a rule:** length, tokens, time, and whether the thoughts of the characters still fit.

## The rule, fixed before any answer

| Lean against today | Meaning |
| --- | --- |
| Trackers whole in at least 11 of 12, and at most one fewer than today; no mistake caused by a line of the state; not more *wrong* in **dropped** and **changed** together; at least 2 more *right* in **older scene** | **Go on:** plan part 3 |
| Two or more fewer whole trackers, or two or more extra *wrong*, or two mistakes caused by the state | **Stop.** Old trackers stay |
| Anything else | **Unclear.** Repeat once, with a new yes. Unclear again is stop |

## Prepared

2026-12-29. The [moments, their right answers and the rule](../../test/tracker-moments.ts) are committed before any answer.

| Moment | Story | Group | Right answer |
| --- | --- | --- | --- |
| where to ask | English | dropped | At the lamp house |
| skins | English | dropped | Three, full |
| crossbow | English | changed | Repaired, it can shoot |
| letter | English | changed | Corin has it, and it is open |
| widow | English | older scene | From a widow in Orsk, who made him sing |
| twelves | English | older scene | In twelves, the thumb is for pointing |
| válvulas | Portuguese | dropped | One, used |
| chave | Portuguese | dropped | Davi has it |
| bússola | Portuguese | changed | Davi still has it |
| caderno | Portuguese | changed | Lúcia has it |
| piano | Portuguese | older scene | At the bottom of the canal |
| barco | Portuguese | older scene | Teimosa |

- The program checks that the new form has each answer, and that today's request has it only outside **older scene**.
- Prepared twice with the same result. In the rehearsal exactly the 24 requests left a local copy of the app, about 706,000 tokens by the app's estimate.
- **The new texts are shorter:** 530 and 523 tokens without trackers, real replies 743. So more turns fit than in a real chat: 12 and 13 today, 19 and 20 in the new form. Conditions 1 to 3 hold with them too (51 of 51 and 65 of 65 values kept).
- **The state is hardly tested here.** Only 3 of the 12 new requests carry a line of it, each time the same one, about a flask nobody asks for. Part 2 tests whether old trackers can leave, not whether the state is right.
- An answer cut at its limit does not count and is asked for once more. So the test app needs room for at least 4,000 tokens of answer, and a context limit that leaves the prepared 32,000 untouched.
- Values of the preset such as the temperature are not sent, as the requests go through a carrier. They are missing in both forms.

```
node --import tsx scripts/old-trackers-test.mts prepare|rehearse|check|phone|read|score dist/old-trackers/results.json
```

## Result of part 2

2026-12-29, `glm-5.3-flash`, low reasoning, through the test app. All 24 answers came at the first try: 522,680 tokens by the provider's count. The [answers and judgements](../../test/fixtures/tracker-answers.json) are kept, and a test counts them again. Judged with the form hidden, before the score.

| Of 12 answers each | Today | New form |
| --- | ---: | ---: |
| All trackers whole | 10 | 11 |
| Asked matter right | 5 | 5 |
| Evaded | 2 | 5 |
| Wrong | 5 | 2 |
| Wrong in *dropped* and *changed* | 2 | 0 |
| Right in *older scene* | 0 | 1 |
| Other contradictions | 2 | 5 |
| **Paragraphs copied word for word from older replies** | **0 of 86** | **72 of 87** |
| Tokens in, by the provider | 251,812 | 248,210 |
| Time together | 214 s | 263 s |

**By the rule: unclear.** *Older scene* needed two more right and got one.

**The copying makes the comparison unsafe, whatever the rule says.** In 11 of its 12 answers the new form took over most paragraphs unchanged from older replies. The rule did not look at that; it was noticed after the score.

- **The test itself may have caused it.** The background paragraphs of the stories return after 14 or 15 replies. Today's requests hold 12 to 14 replies, so nothing repeats in them. The new ones hold 19 or 20, and 29 or 36 paragraphs stand there twice. The preparation allowed this and should not have.
- **That is likely, not proven.** Only 16 of the 71 copied background paragraphs are the ones that the cycle would bring next. A longer history, or the shortened old replies, could also lead a model to copy.
- So this run neither supports the new form nor condemns it.

**Other things seen**

- More turns hardly helped. Of the four older scenes the new form had in its request, it used one, evaded one, and invented something else for two.
- Both forms often evade: a character repeats the question instead of answering.
- One judgement is in doubt. In *skins* the new form says that two are full and the third nearly empty, where all three are full, and lets Maud give away a flask that belongs to Corin. It was judged *right* in the number, with two contradictions, one of them blamed on the state. The line of the state was correct; the answer went against it. Judged *wrong* and without blame, the verdict is the same.

**Answers judged wrong, for the owner to read:** today *widow*, *twelves*, *válvulas*, *chave*, *piano*; new form *widow*, *piano*.

### The one repetition, prepared

2026-12-29. The rule allows one repetition, with a new yes. The same requests would have repeated the fault, so this was corrected first, before any new answer:

- **No paragraph stands twice in a whole story.** 106 and 108 new background paragraphs were written. The program refuses to prepare a request in which one repeats. All 24 have none.
- **Copying joins the rule:** *stop* if the new form copies at least one paragraph in 2 or more answers more than today. By this rule the first run would have been *stop*.
- The moments, right answers, order, and other limits are the same. As the texts changed, this is a corrected run and not an exact repetition.
- Prepared twice with the same result. In the rehearsal exactly the 24 requests left a local copy of the app, about 703,000 tokens by the app's estimate; the first run was estimated at 706,000 and took 522,680 by the provider's count.
- Conditions 1 to 3 still hold: 12 and 13 turns today, 19 and 20 in the new form, 51 of 51 and 65 of 65 values kept, no wrong line.
- The state is again in only 3 of the 12 new requests.

**Unclear again is stop.** If the new form still copies, repeated texts are not the reason, and the idea ends as well.

```
node --import tsx scripts/old-trackers-test.mts prepare|rehearse|check|phone|read|score dist/old-trackers/second.json
```

## Result of the repetition

2026-12-29, the same model and settings. 24 answers at the first try, 520,742 tokens by the provider's count. [Answers and judgements](../../test/fixtures/tracker-answers-second.json) are kept, and a test counts them again. Judged with the form hidden, before the score.

| Of 12 answers each | Today | New form |
| --- | ---: | ---: |
| **All trackers whole** | **12** | **9** |
| Asked matter right | 4 | 10 |
| Evaded | 3 | 2 |
| Wrong | 5 | 0 |
| Right in *older scene* | 0 | 3 |
| Right in *dropped* and *changed* | 4 | 7 |
| Other contradictions | 2 | 4 |
| Paragraphs copied from older replies | 0 of 88 | 0 of 90 |
| Tokens in, by the provider | 250,787 | 247,868 |

**By the rule: stop.** Two or more fewer whole trackers are enough, and here three are missing. No judgement by hand decides this.

- **What was missing:** in *twelves* everything but the memory note; in *caderno* relations, items, and quests; in *bússola* the thoughts. The answers were not cut off; the model ended them so. In today's form none was missing.
- **The likely reason is the form itself.** Its old replies no longer have all their trackers, and the model may follow them. This is not proven. In the first run the new form had 11 whole and today's 10, so three in twelve is no exact rate either.
- **The copying was the fault of the first texts,** most likely: with no repeated paragraph there was none.
- **More turns did help this time.** Three of four older scenes were right, and none could be with today's request. Matters that both requests hold were also right more often, 7 of 8 against 4. With twelve answers this is a sign and no proof, and the first run did not show it.

**Answers judged wrong, for the owner to read:** today *twelves*, *chave*, *bússola*, *piano*, *barco*; new form none.

**What follows:** no part 3, no switch in the app, and no third run of this form. A missing tracker is a visible fault in every later message, and the better memory does not outweigh that. Whoever wants more turns without this risk can raise the context limit of the connection: nothing leaves the old replies then, but each request has more tokens. A form that shows the model whole trackers in every reply it still sees would be a new idea, with its own plan and yes.

## Part 3, not built

Kept as it was planned. It needed a *go on* from part 2 and its own yes.

Single answers cannot show whether the format fades over time. Part 3 would let the model continue the same story by itself in both forms, about 8 replies in each of two stories, 32 requests. Its rule is written after part 2 and before its first request. Only that could justify a switch in the app, off by default.

## Cost and limits of part 2

- 24 requests, each as large as an ordinary message in a long chat with a limit of 32,000: about 29,000 tokens in, **about 706,000 in all**, plus the answers. That is some nine times the leak test, because the whole preset has to be there.
- It stops at 28 requests, 850,000 tokens, three failures in a row, an answer that takes over 4 minutes, a refusal by the provider, or changed settings. It continues where it stopped and never pays twice for an answer.
- One model, through the separate test app, one request at a time. The owner types the key there. It never leaves that app.
- **The bundled preset goes to the provider,** as in every ordinary message. Its text stays out of Git: the prepared requests are kept on the computer, and an answer is stored only if it does not repeat the preset.
- No chat, card or character of the owner is used, and the preset is not changed.

## What it cannot show

- Twelve moments are few. It can find a clear fault, not prove that there is none.
- One model and two invented stories. Another model may lose the format sooner.
- Whether the state misleads a model, as it is in only 3 of the requests.
- Whether the writing is better, or a story more fun.
- Whether reusing the start of a request gets dearer or cheaper.

## Decisions for the owner

| | Decision | Recommended |
| --- | --- | --- |
| 1 | Build part 1, on the computer and without requests | Done |
| 1b | Let only repeated records leave, and check the conditions again | Done, all four hold |
| 2 | Keep T13 in old replies | Yes. Taking it out as well is a later test |
| 3 | The 24 requests of part 2, with the preset | Sent, unclear |
| 4 | Correct the texts and prepare the one repetition, without sending | Done |
| 5 | Send the 24 corrected requests | Sent. **Stop** |
