# The test of a memory that also writes small details

**Status: done 2026-12-30. By the rules it did not pass, so the new words are not built in. The app is unchanged.** [The result](#the-result).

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

## The result

67 requests, 187,107 tokens, 63 of 64 answers. One request timed out and was sent again. The provider failed three times on the very last check, and the test stopped as planned. The app leaves the list as it is when a check fails, so that play counts like that. This was decided before anything was judged.

| Of 144 details, 8 plays for each way | Today | New words | Needed | |
| --- | --- | --- | --- | --- |
| In the memory at the end | 108 (75%) | 121 (84%) | 10 points more | **missed: 9.0** |
| English, Portuguese | 52, 56 | 60, 61 | more in each | met |
| In the list, which outlasts the summaries | 42 (29%) | 72 (50%) | 15 points more | met: 20.8 |
| Main matters, of 40 | 40 | 40 | at most 2 fewer | met |
| Wrong lines | 4 of 72 | 11 of 112 | at most 2 more | **missed: 7** |
| Private details told to others | 2 | 1 | at most 1 more | met |
| Length of the list, tokens | 3,674 | 5,819 | at most 1.75 times | met: 1.58 |
| Cut or unreadable answers | 0 | 0 | at most 1 more | met |

- **More is remembered, and it lasts better.** Details of the first passage show it most: 60 of 86 with the words of today, 69 with the new ones.
- **The wrong lines are mostly outdated, not invented.** Of the 11, 8 were true once and no longer at the end, such as "the boat comes on Sunday" after it came. 3 were false. Today: 1 outdated and 3 false.
- **Only 4 of the 11 are lines of the kind `detail`.** The others are ordinary facts that were not brought up to date. 4 of them are in a single play. Whether more to write makes the model less careful, or that was chance, 8 plays can not say.
- **It costs little:** 9% more written, and no request more.

**About the judging:** the lists were read without the way, but the new words make longer lists, so the way could often be guessed. An outdated line was counted as wrong, in both ways alike. If only false ones counted, both would have 3, and the test would still fail by the first miss.

**What follows, by the plan:** not built in as it is, and not tried again with these stories. What I would change, in a test of its own with new stories and the same rules:

1. A detail is written as what was so then, in the past tense. Then it can not get outdated.
2. The changes of the old facts come first, and the instruction says so once more right before the details.
3. Three runs instead of two, so that a single play weighs less: 96 requests, about 280,000 tokens.

The answers are kept in `test/fixtures/detail-trial-answers.json`, and a test repeats the count.
