# The test of a memory that also writes small details

**Status: prepared and rehearsed 2026-12-30. Nothing was sent to an AI. The 64 requests need a yes of the owner. The app is unchanged.**

The [measurement](MEMORY_DETAILS.md) showed that a lost detail was mostly never written down. This test asks whether other words in the instruction change that, before anything is built in.

## What is compared

| | |
| --- | --- |
| Today | The instruction of the app, as it is |
| New | The same, with three changes: a kind of line called `detail`, three to six of them for each passage, and "what happened only once has no place" becomes "is at most a detail" |

A detail says who knows it, like every other line. It stays when its matter is over. It comes in the same answer, so the app would send no request more.

**The stories:** four new invented ones with long replies, about 1,500 characters each, two in Portuguese and two in English. Each has two passages of four turns, 18 small details that are told once, and 5 main matters. The second passage gets what the first answer left, as in the app, and after each passage the list is checked as in the app.

**Rehearsed:** the 64 requests left a real host on this computer exactly as prepared, with invented answers, and no other did.

**The requests:** 4 stories, 2 ways, 2 runs, 2 passages, each with its check: **64 requests**, at most 75 with repeats. About 150,000 tokens go out. With the answers I expect 200,000 to 250,000 in all. Step 5 of the state took 1.16 million.

## The rules, written before any answer

The test passes only where all of them hold. Of 144 details and 40 matters for each way:

1. Today remembers less than 90%. Otherwise these stories say nothing.
2. With the new words at least 10 points more details are in the memory at the end, in its list or its summaries.
3. More in each language.
4. At least 15 points more in the list, which outlasts the summaries.
5. The main matters at most 2 fewer.
6. At most 2 more wrong lines, counted by hand without knowing the way.
7. At most 1 more private detail given to somebody who does not know it.
8. The list at most 1.75 times as long.
9. At most 1 more answer that is cut or can not be read.

| Result | Then |
| --- | --- |
| All hold | I recommend to build it in, as part of the automatic memory |
| Only 8 fails | Fewer details for each passage may be tried, in a test with new stories |
| 5, 6 or 7 fails | It is not built in as it is. A memory that is wrong costs more than one that forgets |
| 2, 3 or 4 fails | Words alone do not do it. Not tried again with these stories |

These rules judge a change of what the memory writes for every chat. The goal is clearly more than today with few mistakes, not all of the details.

It stops by itself after 3 failures in a row, an answer of more than 4 minutes, a change of the settings, a refusal of the provider, 75 requests or 450,000 tokens. An answer that came is never asked for again, also when it is bad.

## What it can not show

- **Other models.** Only GLM 5.3 Flash with the settings of the owner.
- **Very long stories.** Two passages show what is written and what survives one more, not what is left after hundreds of messages, nor how the app chooses among many details.
- **Whether a reply uses a detail,** or a story gets better.
- **Recognition is by words.** A detail told in quite different words is missed, in both ways alike.

## How it is run

```
node --import tsx scripts/detail-trial.mts rehearse dist/detail-trial.json
node --import tsx scripts/detail-trial.mts phone dist/detail-trial.json    # real requests, only with a yes
node --import tsx scripts/detail-trial.mts read dist/detail-trial.json
node --import tsx scripts/detail-trial.mts score dist/detail-trial.json
```

If it is built in, `detail` becomes a new kind of record. How older versions of the app read a backup with it has to be settled first.
