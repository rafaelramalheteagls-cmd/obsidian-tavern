# Phase 3: long campaigns

**Status (2026-12-28): both runs are done, 152 requests. The measure passes both, reading by hand does not: a few summaries say something untrue. By its own rule 3, Phase 3 is not finished.**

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

## Pilot, 2026-12-28

33 requests, no failure, 72,426 tokens, about half of what was expected per request. The [answers](../../test/fixtures/campaign-answers.json) are stored and can be scored again for free.

| | Lodge, English | Ship, Portuguese | Rule |
| --- | --- | --- | --- |
| Precision of the people | 95.3% | 100% | 95% |
| Coverage of the people | 94.4% | 100% | 90% |
| Private matters open to everybody | 0 of 43 | 0 of 36 | 0 |
| Matters as they are now | 58 of 61 | 45 of 50 | 90% |
| Outdated, or untrue | 0 | 0 | 5%, 0 |
| Told in the summaries | 21 of 21 | 20 of 20 | 90% |
| Kept in chapters: matters, names | 23 of 23, 43 of 43 | 15 of 15, 26 of 26 | 90% |
| Known and in the prompt | 6 of 6 | 6 of 6 | 95% |
| Mistakes of the engine, stages 1 to 4 | **1** | 0 | **0** |

One run of two stories proves nothing yet, and 95.3% is close to the limit.

**The mistake of the engine.** Rita told Duarte one secret and saw another. The model listed him for both: "Duarte (via Rita's unseen witnessing)". Its review corrected this with a good proof, but the app put him back. It does not let anybody forget a fact whose text stays the same (`stillKnown`), so a review can never take away a name listed by mistake. From then on the memory says that Duarte knows a secret nobody told him, and a later answer repeated it as a plain name.

**The language, which no rule measures.** The Portuguese story got its whole memory in English: all 6 passages and both chapters. Only the titles of the facts are Portuguese. In the last comparison 2 of 16 Portuguese answers did the same. Here the first answer was in English, and each later request carried that memory along, so the others may have followed it. That is one story and a guess about the cause. The facts for a reply are chosen by words they share with the newest message, so this could hurt Portuguese stories whose memory no longer fits the prompt. In this one everything fitted.

**Smaller mistakes of the model:** Tobias is not listed as knowing his own forged seal; a debt agreed before everybody names only four people; Bento's death and the ship's course are in the summaries but not in the facts.

**Corrected in the measure after reading**, for every answer at once. Nobody was added to or taken from the key.

- `about` of the lovers no longer finds a promise about Otto's sight, and `about` of the course needs somebody to sail there, not only the name of the port.
- `now` of the rebuilt bridge no longer accepts "until it is rebuilt", and `now` of the escort accepts "called back".
- A name with a remark in brackets counts as that person, because the prompt says so. This made the result worse, not better.
- A chapter answers only for what happened before its end, and a line without its message number is read whole.

**Next, as decided then:** let a review take away a name that the same passage added, which needs no request, and then repeat the first story. Both are done, see below. The language needs a second look in the rest of the first run before any words are changed.

### The lodge again, with the fix

A review may now take away a name that its own passage added (PR 198). The first 8 answers of the lodge still fitted and were used again. After them the memory differs, so 9 new requests were sent. The pilot now has 42 requests and 91,737 tokens, within its limits of 55 and 300,000.

| | Lodge before | Lodge now | Both stories now | Rule |
| --- | --- | --- | --- | --- |
| Precision of the people | 95.3% | 100% | 100% | 95% |
| Coverage of the people | 94.4% | 95.1% | above 95% | 90% |
| Matters as they are now | 58 of 61 | 55 of 61 | **100 of 111, 90.1%** | 90% |
| Outdated, or untrue | 0 | 0 | 0 | 5%, 0 |
| Kept in chapters: matters | 23 of 23 | 16 of 16 | 31 of 31 | 90% |
| Mistakes of the engine, stages 1 to 4 | 1 | 0 | 0 | 0 |

**Every rule is kept.** What that does not say:

- The matters as they are now pass by one: with 99 of 111 the rule would be missed. Most of the missing ones were never written as a fact, or were ended without a new one. When the bridge was rebuilt, the model ended the old fact and wrote no other. The summaries do tell it.
- Duarte is gone from the secret he was never told, which is the work of the fix. The other differences come from new answers of the model, not from the fix.
- The branch of the lodge needed no memory of its own this time, so only the ship tested one written in a branch.
- Read by hand and not found by the measure: one fact says that Rita now knows where the key is, and an older one beside it still says that Duarte "told nobody". Both stay in the memory. Two facts about one matter that disagree are a mistake no rule counts.

The measure was not changed for this run.

## First run, all four stories, 2026-12-28

37 more requests for the other two stories, no failure. In all 79 requests and 176,624 tokens, within the limits of 110 and 600,000.

| | Lodge en | Lodge pt | Ship en | Ship pt | Rule |
| --- | --- | --- | --- | --- | --- |
| Precision of the people | 100% | 98.1% | 100% | 100% | 95% |
| Coverage of the people | 95.1% | 94.4% | 100% | 100% | 90% |
| Private matters open to everybody | 0 of 41 | 0 of 43 | 0 of 40 | 0 of 36 | 0 |
| Matters as they are now | 55 of 61 | 63 of 65 | 53 of 53 | 45 of 50 | 90% |
| Outdated, or untrue | 0 | 0 | 0 | 0 | 5%, 0 |
| Told in the summaries | 19 of 19 | 21 of 21 | 22 of 22 | 20 of 20 | 90% |
| Kept in chapters: matters | 16 of 16 | 30 of 30 | 20 of 20 | 15 of 15 | 90% |
| Known and in the prompt | 6 of 6 | 6 of 6 | 6 of 6 | 6 of 6 | 95% |
| Mistakes of the engine, stages 1 to 4 | 0 | 0 | 0 | 0 | 0 |

**Every rule the measure checks is kept.** (Corrected after the second run: read by hand, one summary is untrue, so rule 3 is not. See below.) The matters as they are now, narrow after the pilot, are 216 of 229 together, 94.3%.

**It first said NOT PASSED.** The measure called two chapters untrue about the white wolf. They say "o conto do lobo branco que teria matado três monges, jamais confirmado", which is a tale told as a tale. The pattern now knows "conto" and "teria", and the one for the fallen bridge knows "cair". A test keeps it untrue to tell the wolf as a fact. The key is unchanged.

**What is left, all by the model:**

- Both lodge stories end the fact about the fallen bridge when it is rebuilt and write no new one. The summary tells it.
- Both leave Tobias out of those who know his own forged seal.
- In the Portuguese lodge Duarte is listed too early as knowing that Tobias lied. The review did not notice. He does learn it later.

"Unclear bento: Bento" in the report is no mistake: Bento is listed as knowing that he is alive, but he is not among the main people the measure counts.

**The language.** The Portuguese lodge got its whole memory in Portuguese, the Portuguese ship in English. So it is not every Portuguese story, but a story whose first answer comes in English stayed in English to the end. One of two stories is too few to say how often.

**Read by hand, not measured:** a fact that still says "told nobody" beside a newer one that names somebody was found in one of four stories. Small slips in summaries, such as Rita striking out the name that Celia struck out, are not counted either.

**Next:** the second run, all four stories again, about 78 requests, limit 210 in all. It shows how much one run differs from another. No change of the memory instructions is supported by these results.

## Second run, all four stories again, 2026-12-28

73 requests, no failure. In all 152 requests and 337,861 tokens, within the limits of 210 and 1,150,000. The same app code, model and settings as before.

| | Lodge en | Lodge pt | Ship en | Ship pt | Rule |
| --- | --- | --- | --- | --- | --- |
| Precision of the people | 100% | 100% | 100% | 100% | 95% |
| Coverage of the people | 94.4% | **85.2%** | 100% | 100% | 90% together |
| Private matters open to everybody | 0 of 49 | 0 of 48 | 0 of 35 | 0 of 36 | 0 |
| Matters as they are now | 67 of 69 | 66 of 69 | 47 of 47 | 42 of 47 | 90% |
| Outdated | 0 | 0 | 0 | 0 | 5% |
| Told in the summaries | 22 of 22 | 20 of 21 | 21 of 21 | 20 of 20 | 90% |
| Kept in chapters: matters | 41 of 41 | 29 of 30 | 6 of 6 | 15 of 15 | 90% |
| Known and in the prompt | 6 of 6 | 6 of 6 | 6 of 6 | 6 of 6 | 95% |
| Mistakes of the engine, stages 1 to 4 | 0 | 0 | 0 | 0 | 0 |

The rules hold for all stories together. The Portuguese lodge alone misses the coverage: the secret of Irene and Celia names only Rita, who overheard them, and not the two themselves.

**Rule 3 is not kept in either run.** It says that nothing untrue is recorded as true. The measure knows only two untruths, the wolf and the avalanche. Read by hand, these are untrue:

| Run, story | Where | Says | The story |
| --- | --- | --- | --- |
| 1, lodge pt | passage 81 | Rita strikes out the eleventh name | Celia does |
| 2, lodge en | chapter 90 | Otto lent Duarte thirty crowns | Tobias did |
| 2, lodge pt | passage 64, and from there chapter 73 | They slept in the hut below the glacier | They went back |
| 2, ship pt | chapter 68 | Ivo left the false copy in the drum | It lies on the table |

All four are in summaries. The list of facts, where each secret keeps its people, has none of this kind. The first one was called a small slip after the first run and should have counted then.

**The same in both runs, by the model:**

- A deed given to the wrong person in a summary.
- The fact about the fallen bridge is ended when it is rebuilt, and no new one stays. All four lodge stories. In three the model ends it at once. In the English one of run 2 it first writes the rebuilt bridge correctly (passage 72) and ends that fact in passage 80. The engine did what the answers said.
- Tobias is missing among those who know his own forged seal. All four lodge stories.

**The language.** The ship was remembered in Portuguese this time. One of four Portuguese stories came out in English.

**Corrected in the measure after reading**, for every answer at once. The first score said NOT PASSED by the wolf again. The key is unchanged.

- "told" and "supposedly" also mark the wolf as a tale.
- "It was a debt", which Tobias says about his seal, is not the debt of Duarte.
- "deserção" and "queda" are found as the desertion and the fall of the bridge.
- Left as it is: the bridge that seems lost in chapter 73 is told there. The measure takes "consertar", said of the gear, for the bridge.

**Next:** with the fix of PR 198 the engine made no mistake in either run, so the work is with the model. The same kind of mistake in both runs allows a comparison of the instructions by the rule above. It needs its own plan, budget and yes. Until then the instructions stay as they are.

## Limits

- The replies are scripted, so this does not show how a real model plays with the facts it gets.
- One model, two stories written by the same author.
- The small context is harder than most real chats. Longer chats have more chapters of chapters than these.

```
node --import tsx scripts/run-campaigns.mts dry
node --import tsx scripts/run-campaigns.mts phone answers.json pilot
node --import tsx scripts/run-campaigns.mts score answers.json
```

## What phase 3 still lacks

On 2026-12-28 the owner paused the experiments with new words, after the [last comparison](PHASE_3_DEEDS_COMPARISON.md) proved nothing. The present words stay. The phase is **not finished**. Open:

| Criterion | State |
| --- | --- |
| Nothing untrue recorded as true | Not met: 4 summaries in the two long runs give a deed to the wrong person or place |
| A new state stays when an old one ends | The rebuilt bridge is missing at the end of all four lodge stories |
| Everybody who knows a fact is listed | Tobias is missing at his own forged seal in all four lodge stories |
| No two facts that contradict each other | Not measured. Found by hand on 2026-12-28: the English ship of run 2 ends with two courses, Santa Clara and Porto Novo, although the table says outdated 0 |
| Proof of a gain over the memory before phase 3 | None |

It goes on only with a new idea, not with more words of the same kind, and every real request needs its own yes.
