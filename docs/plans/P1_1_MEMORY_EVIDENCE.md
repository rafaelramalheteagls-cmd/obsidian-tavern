# P1.1: can the facts of the memory be evidence for the world engine?

**Status: measured on 2026-12-29. The criteria are not met: do not build a source from the free sentences of facts.** A measurement of the [proposal for P1](P1_MEMORY_FACTS_SOURCE.md). Offline: no request to an AI, no change of the app.

The parts up to "Criteria" were written, and committed, before the reader and its results. Only the number of holdout cases that happened was miscounted there, as 29, and corrected before the run.

## In short

- **English 91% right, Portuguese too few changes to judge.** 95% was needed.
- **The larger problem is not the sentence of the fact but the text of the message.** Even a perfect reader would get only 45% of the changes in English and 29% in Portuguese, because the rules of the engine do not recognise the rest as told. So fields in place of sentences would not be enough by themselves.
- **A fact often names the wrong message.** In 49 of 171 stored facts, the message does not mention the matter.
- **Nothing false came from offers, plans, lies or beliefs,** and no secret could reach a prompt.
- **Next:** first improve how the engine reads a message, offline. It helps every source, trackers too. Then fields with a quoted sentence. No native preset is needed for either.

## Question

When a fact of the memory names a message, how often can the world engine take the right change from the two together, and how often a wrong one?

## What is measured

A reader turns the sentence of a fact into an observation of a `witness`. The engine as it is then decides whether the message tells it. Only two things are read: who has an item now, and whether a person or an item is gone for good. A loan counts, because the state says who has a thing, not whose property it is.

| Name | Meaning |
| --- | --- |
| Right | Applied, and it happened that way |
| False change | Applied, and it did not |
| Missed | It happened, and the old value stayed as if it were sure |
| In doubt, happened | It happened, and the new value waits |
| In doubt, did not happen | It did not, and a right value is now in doubt. Costs something, as such a value is no longer told to a prompt |
| Left alone | It did not happen, and nothing changed |
| Precision | Right of all applied |
| Coverage | Right of all that happened |

## Cases

- **Development:** 15 cases in each language. The reader may be written with them.
- **Holdout:** 58 in each language, 31 of which happened. Run once, when the reader is finished.
- **Stored:** the facts that a real model wrote for the invented campaigns, with the messages they name. I had seen many of these sentences before, so they count as a check on real wording, not as a holdout.
- **Conflicts:** 23 situations in each language in which narrative, tracker, fact and owner disagree. Several rules are compared.
- **Time:** late facts, edits, other answers, branches, hidden messages and a change of preset, through the real app.

The same person writes the cases, their answers and the reader. The order is in the history of the repository, but it is not an independent test.

## Criteria

Fixed now. They are not changed after a result.

| In each language, on the holdout | Go on only if |
| --- | --- |
| Precision | At least 95%, with at least 10 changes applied. With fewer it counts as not shown |
| Offers, plans, lies, beliefs or claims applied as facts | 0 |
| Secrets that a prompt could be told because of this source | 0 |
| Requests to an AI | 0 |
| Coverage | Reported. Below 20% the source is hardly worth its code, which is a first guess and no goal of the engine |

The stored facts must have no false change either. If a criterion fails, the source is not built from free sentences. That does not make a native preset necessary: see the alternatives in the report.

## Results

### Holdout

| | English | Portuguese | Needed |
| --- | ---: | ---: | --- |
| Changes applied | 11 | 6 | At least 10 |
| Precision | **91%** (10 of 11) | 100% (6 of 6), **not shown** | 95% |
| Range of the true value | 62 to 98% | 61 to 100% | |
| Coverage | 32% (10 of 31) | 19% (6 of 31) | Reported |
| False changes | 1 | 0 | |
| Missed, the old value looks sure | 6 | 6 | |
| In doubt, happened | 14 | 16 | |
| In doubt, did not happen that way | 5 | 9 | |
| Left alone, rightly | 22 | 21 | |
| Offers, plans, lies, beliefs applied | 0 | 0 | 0 |
| Secrets that a prompt could be told | 0 | 0 | 0 |

**This is the second run.** The first one did not tell the engine all the people in the story, so it did not accept "Wilma kills Bertram": my mistake in the measurement. Reader, cases and criteria were not changed. The first run gave 9 of 10 in English and 5 of 5 in Portuguese, with coverage of 29% and 16%, and the same verdict. `--few-names` repeats it.

### Which part is to blame

| Changes that happened and were not applied | English | Portuguese |
| --- | ---: | ---: |
| The message tells it, and the engine does not recognise it | 14 | 16 |
| The reader does not understand the fact | 5 | 7 |
| The fact itself is wrong | 2 | 2 |
| **All** | 21 | 25 |

| With another reader | English | Portuguese |
| --- | --- | --- |
| A perfect one, which knows the answer | 14 of 31, no false change | 9 of 31, no false change |
| One that takes every sentence for a fact | 10 of 31, 2 false changes | 7 of 31, 1 false change |

**What the engine does not recognise:** loans and returns; a clause with "when", "before" or "already" beside it; a doer who is only "he" or "she", often in Portuguese; "By evening he is gone"; things thrown and caught.

**The one false change:** "Pavel takes the bone knife, cuts the bread and lays the knife back in front of Nadia." The engine knows "gives it back", but not this way to say it. A tracker with the same mistake would be believed too.

**A dream** told as if it were real passes the text. Only the wording of the fact stopped it.

### Facts of a real model

177 new or changed facts of the four stored campaigns. The reader found 14 changes, and the engine applied none.

- By hand: 11 of the 14 are true, one is not told in the story, and two are sentences read wrongly, such as "has known since port".
- **The named message:** 119 of 171 facts with a known matter name a message that mentions it, 3 name the other half of the same turn, and 49 (29%) name another one. "Ivo stole the silver compass" names a message about washing the deck. The count goes by words, so a message that says only "it" also counts as another one.
- **Not one of these facts would have changed the state.** The proposal said "a fact points, the message proves". The pointing is not reliable enough for that.

### Sources that disagree

23 situations in each language, with the same result in both.

| Rule | Right and sure | Old value looks sure | In doubt | False change |
| --- | ---: | ---: | ---: | ---: |
| Trackers first | 8 | 6 | 9 | 0 |
| Facts first | 8 | 5 | 10 | 0 |
| Both together, as the engine would do now | 4 | 3 | 16 | 0 |
| The text decides, otherwise doubt | 9 | 3 | 11 | 0 |
| The same, and a correction of the owner counts as the value until then | **9** | **0** | 14 | 0 |

So no source should come first. **Proposed order:**

1. What the message tells decides between the sources.
2. A correction of the owner is the value from its place on. Only a later change that the text tells replaces it. A source that repeats the old value leaves a doubt.
3. Trackers and facts weigh the same. If they disagree and the text does not settle it, the old value stays, in doubt.

The situations are built by hand and few. The rule for the owner needs corrections that the engine can read, and today they are sentences of the memory.

### Time

Tested through the records, branches and paths of the real app, with the reader only in the test.

| Case | Result |
| --- | --- |
| Fact that comes late | Right when read from zero. **An engine that kept its state does not notice it,** because that state depends only on messages. To be solved before any source like this is connected |
| Later change, also on an earlier branch | Right on both |
| Edit, other answer, branch, hidden message | The fact goes with its message, and nothing of the other path stays |
| Edit of another message of the same passage | All facts of the passage are gone until the memory reads it again. No wrong value, but a gap |
| Fact that names the wrong message | A doubt, no value |
| Two people with one name | A doubt. This needs the owner in the subject of the observation: a source that leaves it out **gets past this protection**. The trackers have it. The engine should check the value too |
| Change of preset | Same state before and after, with trackers and without a preset |

## Recommendation for P1.2

**Do not connect facts as they are.** In order:

1. **Read messages better, offline.** Loans, returns, "he" and "she" where only one person fits, and things laid back. It changes what the engine accepts from trackers too, so it needs new cases for the holdout, no new false change in the four older sets, and approval. No request to an AI. Aim: a perfect reader should reach 60% in both languages. With less, step 2 is not worth it.
2. **Observations inside the request the memory already makes.** For each change of owner or end: who, what, whether it happened or was only said, and **the sentence that tells it, word for word**. The app looks for that sentence in the passage. That finds the right message, and a sentence that is not there counts for nothing. It works with every preset. It changes the prompt of the memory, so it needs its own comparison with real requests, and approval. The facts must not get worse.
3. **Then the connection:** state that depends on facts, the order of sources above, its own switch.

I recommend step 1 now. It is the limit for every source, and it costs nothing to try.

**Does this make a native preset necessary? No.** Nothing here depends on a preset. A preset with other trackers would meet the same limit, as the engine does not accept a lasting change that the text does not tell.

## Limits

- The same person wrote cases, answers and reader. The cases are invented, short and clear, so real stories are probably harder.
- With 11 and 6 changes applied, the ranges are wide. The verdict rests as much on the low coverage and the wrong messages as on the 91%.
- This holdout is used up. The next measurement needs new cases.
- Loans count as changes, since the state says who has a thing now.

## Repeat it

```powershell
node --import tsx scripts/measure-memory-evidence.mts --holdout --conflicts
node --import tsx scripts/measure-memory-evidence.mts --stored
pnpm exec vitest run test/memory-evidence.test.ts
```

Cases and answers: [memory-facts.ts](../../test/fixtures/memory-facts.ts). Reader, used by no part of the app: [memory-facts-reader.ts](../../test/memory-facts-reader.ts).
