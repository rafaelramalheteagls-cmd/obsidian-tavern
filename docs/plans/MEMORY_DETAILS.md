# Where the automatic memory loses small details

**Status: measured offline 2026-12-30. The app is unchanged, and no request was sent to an AI.**

The goal of the owner, 2026-12-30: no chase for 100%. The state of the story stays optional, like the automatic memory. What counts is that more details are remembered in play.

## In short

- **What is lost was never written down, or was dropped when the memory rewrote itself.** Of 141 details, 15 were never written (11%) and 12 were dropped later (9%).
- **Nothing was lost for space, and nothing by the choice of facts.** Whatever the memory still had at the end was in the request.
- **Asked in the words of the story, 139 of 141 are in the request:** the search in the old messages makes up for the rest.
- **Asked in other words, 115 of 141 are.** That is nearly the memory alone. The search finds 8.
- **A better search is not the way.** Two ways to choose more passages brought back at most 1 more of 141, at up to five times the tokens.

So the next step is what the memory is asked to write.

## How it was measured

36 small details of the two invented campaigns of [Phase 3](PHASE_3_LONG_CAMPAIGNS.md), such as "five points on the crown" or "behind the oil cans", in English and Portuguese. The 152 answers that GLM 5.3 Flash gave there, in two runs, go through the real app again: 8 stories of 184 messages. At the end each detail is asked for twice, in words of its message and in others, with the 32,000 tokens and 8,192 for the reply that the owner uses. 3 of the 144 were still sent word for word and do not count.

```
node --import tsx scripts/measure-memory-details.mts list
```

| Of 141 | Written down | Still there at the end | Asked in the same words | Asked in other words |
| --- | --- | --- | --- | --- |
| All | 126 (89%) | 114 (81%) | 139 (99%) | 115 (82%) |
| English, 71 | 65 | 58 | 70 | 59 |
| Portuguese, 70 | 61 | 56 | 69 | 56 |
| Numbers, 44 | 43 | 38 | 43 | 38 |
| Places, 28 | 27 | 26 | 28 | 27 |
| How something looks or what it is, 37 | 32 | 29 | 36 | 29 |
| What somebody did or why, 32 | 24 | 21 | 32 | 21 |

- **Facts hold 74 of them, summaries 109.** Facts leave when a matter is over, which is right for a debt. The detail then lives in the summary alone.
- **Never written, for example:** the coat without buttons, what the forged seal was used for, how Otto recognized the deserter. The instruction forbids "what happened only once and has no effect", and the model follows it.
- **Lost later:** the crest on the ring, water for five days, the oath on the cat of the ship.

## Ways to choose old passages, tried beside the app

In the request, of 141. *Long replies*: each moment stands in the middle of about six paragraphs of ordinary text.

| | Same words | Other words | Tokens, other words |
| --- | --- | --- | --- |
| Short replies: today | 140 | 115 | 117 |
| Six passages instead of three | 140 | 115 | 191 |
| Today and the messages of the best three facts | 140 | 116 | 308 |
| Long replies: today | 133 | 115 | 74 |
| Six passages | 133 | 115 | 82 |
| Today and the messages of the best three facts | 133 | 116 | 387 |

The first row differs by one from the table above, because the trial searches every old message and the app only those that a summary stands for.

## What it can not show

- **Real stories lose more.** These replies are short, about 400 characters, with one event at a time. In the long story on the phone, with long replies, the 41 steps never reached a summary and a fact was left out for space. In this measurement a story had only 7 to 12 facts, so space was never short.
- **In play nobody asks.** The question names the matter. A reply that should have used a detail by itself is not measured.
- **Other models,** and whether a story gets better.
- **The recognition is by words.** The details were chosen first. After the first look the words for four of them were corrected, some questions were written again, and memories in English of a Portuguese story were counted. No detail was added or taken out.

## What I propose next

1. **Ask the memory for a few small exact details,** in the same answer and without a request more: numbers, places, how something looks, how somebody found out. They stay when the matter is over and when summaries are joined.
2. **Test it before it is built in,** with new invented stories that have long replies: the instruction of today against the new one. The number of requests is said before, and it needs a yes. [Prepared](MEMORY_DETAILS_TRIAL.md) on the same day.
3. **Rules before the answers:** clearly more details than today, no more false ones, and the facts and summaries as good as before.
4. **Then one place for both switches:** the state of the story as an addition to the automatic memory.
