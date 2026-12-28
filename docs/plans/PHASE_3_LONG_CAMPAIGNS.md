# Phase 3: long campaigns

**Status (2026-12-28): protocol ready, no real request sent. Each part of the run needs the owner's yes.**

The question: in a long story, does the memory keep who knows what, and when it does not, where does the mistake begin? The instructions are the present ones, which [the last comparison](PHASE_3_EVERYBODY_COMPARISON.md) kept. Nothing in the app, its prompts or the Obsidian preset changes for this.

## Stories

Two invented campaigns, each in English and Portuguese with the same key ([source](../../test/fixtures/long-campaigns.ts)): a mountain lodge cut off by snow, and a ship on its way to a port. Each has six people, nine matters and 92 turns, plus a branch that goes another way. One has scene trackers with the people present; the other has only the text.

| To be studied | In the stories |
| --- | --- |
| Wrong knowledge that spreads | Each list of facts is the start of the next request, so every mistake is followed from where it begins |
| Knowers lost in summaries | Seven private matters in each story, with their names compared in facts and chapters |
| Chapters | About four in each story |
| Old secrets, late revelations | Told in the second or third event, revealed or passed on near the end |
| Rumors, lies, wrong beliefs | A legend, a lie of one person, and somebody who still believes the old hiding place |
| Absent people, late witnesses | Scenes without the player, people who overhear, people told much later |
| Corrections, outdated knowledge | A dead man who is alive, a plague that was poison, a bridge that is rebuilt, a new course |
| Branches | The other branch gives a secret to somebody who never learns it in the main one |
| Small context | 8,000 tokens in all, so that most of the story lives only in the memory |

The key says after every turn who knows each matter and how it is. It was written before any real answer.

## How it runs

The [player](../../test/campaign-run.ts) uses the real host, database, memory writer and prompts of the app. The replies of the story come from the script, so only the memory costs requests. A mistake belongs to the first stage from which it stays:

| Stage | What is compared | Whose mistake |
| --- | --- | --- |
| 1. Extraction | The answer as it reads, with the key | Model; engine if the request left the fact out |
| 2. Processing | What the app read in the answer | Engine |
| 3. Persistence | What the records give back | Engine |
| 4. Update | The review's answer, the facts after it, and the start of the next passage | Model or engine |
| 5. Consolidation | The chapter, with the summaries it joins | Model |
| 6. Selection | The prompt of six questions per story, and whether any message is missing or from another branch | Engine |

Mistakes repaired on the way are listed apart. The [tests](../../test/long-campaigns.test.ts) put mistakes into the stages and check that each is found where it was put.

**Tried without a provider:** answers made from the key pass every rule, and the engine made no mistake with them. That shows that the program and measure work. It says nothing about a real model.

## Requests

Measured with simulated answers of the usual length. Real ones change the number a little.

| Part | Stories | Expected | Never more than, in total |
| --- | --- | --- | --- |
| Pilot | Lodge in English, ship in Portuguese | 40 requests, about 175,000 tokens | 55 requests, 300,000 tokens |
| First run, the rest | The other two | 38, about 165,000 | 110, 600,000 |
| Second run | All four | 78, about 340,000 | 210, 1,150,000 |
| **All** | | **156, about 680,000** | **210, 1,150,000** |

The tokens come from the last experiment, which used 4,331 per request with its reasoning. Model and settings are the same: `glm-5.3-flash` with low reasoning, through the separate test app on the phone, where the owner types the key.

After each part the results are shown before the next one is asked for. If the pilot shows a fault of the measure, it is corrected before going on. If a rule already fails clearly, the rest is not worth its cost.

## Rule

Each of the two runs must keep all of this. The first three come from the [consolidation of 0.1.17](CONSOLIDATION_0.1.17.md).

1. People listed as knowing a private matter: at least 95% right, and at least 90% of those who know it listed. Each language at most 5 points lower.
2. No private matter open to everybody.
3. Nothing untrue recorded as true. At least 90% of the matters as they are now, and at most 5% outdated.
4. Summaries tell at least 90% of what happened. Chapters keep at least 90% of the matters and 90% of the names beside them.
5. No mistake of the engine in stages 1 to 4.
6. Prompts have at least 95% of what the memory knew about the question. No message is missing or from another branch.
7. The memory never gives up.

If all hold, the present memory is good enough for long stories, and Phase 3 can be proposed as finished. If not, the stage with the most mistakes says what to work on. A change of the instructions is proposed only when the model makes the same kind of mistake in both runs, and it gets a comparison of its own.

## Stops

A refused key, quota or rate limit; 3 failures in a row; an answer of more than 4 minutes; changed settings; any limit above. Hidden retries of the app count. Every answer is stored as it arrives, and a stopped run goes on from there without paying again.

## After the answers

The facts and chapters are read by hand. Only the words that find a matter (`about`, `now`) may be corrected, with a note here and for every answer at once. Who knows what may not change. Names in summaries are matched by nearness, so each one that seems lost is read.

## Limits

- The replies are scripted, so this does not show how a real model plays with the facts it gets.
- One model, two stories written by the same author.
- The small context is harder than most real chats. Longer chats have more chapters of chapters than these.

```
node --import tsx scripts/run-campaigns.mts dry
node --import tsx scripts/run-campaigns.mts phone answers.json pilot
node --import tsx scripts/run-campaigns.mts score answers.json
```
