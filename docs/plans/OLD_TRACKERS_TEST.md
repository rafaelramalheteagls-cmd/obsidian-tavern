# Can the state of the story stand in for old trackers?

2026-12-29. **A plan only. Nothing was sent to an AI, and the app is not changed.** It joins steps 4 and 6 of the [World Engine plan](WORLD_ENGINE_ACTIVE.md), as that plan foresaw for the case that almost nothing is lost. Part 1 is free and runs on the computer. Every real request needs the owner's yes. Written and reviewed by the same assistant.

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

## Part 2: 24 real requests

Twelve moments, half in each language, each in both forms, one answer each.

| Moments | What is asked needs | Shows |
| --- | --- | --- |
| 4, **dropped** | A value that only an old tracker says | Whether the state replaces it |
| 4, **changed** | A value that old trackers say differently | Whether old trackers mislead, or the state does |
| 4, **older scene** | Something told only in the text, 11 or 12 turns back | Whether the extra turns are of use |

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

## Part 3, only after part 2 and with its own yes

Single answers cannot show whether the format fades over time. Part 3 would let the model continue the same story by itself in both forms, about 8 replies in each of two stories, 32 requests. Its rule is written after part 2 and before its first request. Only that could justify a switch in the app, off by default.

## Cost and limits of part 2

- 24 requests, each as large as an ordinary message in a long chat with a limit of 32,000: about 29,000 tokens in, **about 700,000 in all**, plus the answers. That is some nine times the leak test, because the whole preset has to be there.
- It stops at 28 requests, 850,000 tokens, three failures in a row, an answer that takes over 4 minutes, a refusal by the provider, or changed settings. It continues where it stopped and never pays twice for an answer.
- One model, through the separate test app, one request at a time. The owner types the key there. It never leaves that app.
- **The bundled preset goes to the provider,** as in every ordinary message. Its text stays out of Git: the prepared requests are kept on the computer, and an answer is stored only if it does not repeat the preset.
- No chat, card or character of the owner is used, and the preset is not changed.

## What it cannot show

- Twelve moments are few. It can find a clear fault, not prove that there is none.
- One model and two invented stories. Another model may lose the format sooner.
- Whether the writing is better, or a story more fun.
- Whether reusing the start of a request gets dearer or cheaper.

## Decisions for the owner

| | Decision | Recommended |
| --- | --- | --- |
| 1 | Build part 1, on the computer and without requests | Yes. It may already end the matter |
| 2 | Keep T13 in old replies | Yes. Taking it out as well is a later test |
| 3 | The 24 requests of part 2, with the preset | Decide after part 1 |
