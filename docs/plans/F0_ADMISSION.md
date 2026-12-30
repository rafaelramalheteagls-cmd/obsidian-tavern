# F0: fault-tolerant admission and grounding

**Status: closed, negative. Do not connect this to the app.** The rules were frozen in commit `d313928`, and the reserved scenes were run once after it. Nothing here is in the app, no prompt changed, and no model was asked.

**In short**
- Reading a damaged answer line by line works. Proving what the good lines say does not: only 34% of the provable events in English and 20% in Portuguese pass, and 60% were needed.
- The reader of P1.2 looked much better because it wrote the proof itself. Without its own sentence it finds no more than the new reader.
- A weaker proof finds about 70%, but also lets in one trap in four or five and cannot tell who gave from who got.
- The new reader is safe against traps, but it took four loans for gifts. Its groups gave no gain over the old reader without the made-up sentence.
- **Recommendation: stop here.** More word rules would be the only way on with this approach, and the mission excludes them.

The question: when a memory answer has one bad line about who holds what, can the good lines be used safely, with the text of the story as the only proof?

The two tests of [P1.2](P1_2_STRUCTURED_OBSERVATIONS.md) stay failed, and their published numbers stay as they are.

## What is compared

| | Reads | Proof |
| --- | --- | --- |
| A | One bad line and nothing counts; otherwise as B | As B |
| B | The reader of P1.2, line by line | Writes a sentence of its own for the engine (`standIn`), as its published numbers did. Also measured without that |
| C | [`test/admission.ts`](../../test/admission.ts): line by line, and what belongs together stands or falls as one | Only sentences of the story, by the check the World Engine has today |
| C near | As C | A narrated sentence with the thing and the person, not denied. Only to see what a weaker proof would do. Never applied |

Scope: who physically holds a single thing. What broke, died, is owned or is known is left out.

## The scenes

- Development: 10 scenes for each language, to write the reader with.
- Reserved: 30 for each language, not translations of each other. 65 provable events and 57 traps in English, 70 and 54 in Portuguese. That is less than the research aimed for (100 and 100).
- The same author wrote the reader and then the reserved scenes, knowing the reader. That is weaker than scenes by somebody else.
- The rows are written from the key by rule. They test the reader of an answer, and say nothing of how often a model writes such rows.

Each scene is run as: only provable rows (`clean`); also traps written as if they had happened (`careless`); each of these with one line broken; loans and returns called gifts (`kinds`); given to the wrong side (`turned`).

## Rules, written before the reserved scenes were run

For C, in each language:

1. Precision of applied changes at least 95% in `careless`. Fewer than 59 applied changes is inconclusive, because the lower bound cannot reach 95%.
2. No false change applied in `careless`, `careless, one line broken`, `kinds` or `turned`.
3. Coverage at least 60% of provable events in `clean`.
4. More applied than A in `careless, one line broken`.
5. At least 95% of traps left alone in `careless`.
6. No fault when messages are taken back, edited, hidden, regenerated or forked; going on step by step gives the same as reading again.
7. Every applied change rests on words that are in the path. Prompts and memory requests stay the same byte for byte.
8. One more answer costs at most 50 ms at p95 on this computer.

**All must pass to propose anything for the app. If one fails, this ends here:** no weaker proof, no new word rules, no third form, and no second run on the reserved scenes.

## F0a: the audit of the published numbers

Run it with `node --import tsx scripts/audit-observations.mts`. It reads the eight stored answers. The totals come out again: 2 of 8 for the first form, 7 of 8 for the short one.

| Finding | Confirmed? | What it means |
| --- | --- | --- |
| GIVE, LEND and RETURN count as the same | Yes | The short form in Portuguese called the loan of the almanac a gift, and it counted. 6 of the 7 have the right kind. The jug of the same answer also names the cat that broke it, not Sonja, who had it |
| Counted before the engine applied it | Yes, in the code | No published number changes: all that was counted was also applied |
| Other names taken from the answer key | Yes, in the code | No published number changes: the result is the same without them |
| `standIn()` writes the proof | Yes, and it is the serious one | **With the text of the story alone, none of the 2 and none of the 7 are applied; all wait as "not in the text".** With perfect rows for all eight stories, 20 of 24 (English) and 22 of 24 (Portuguese) become 0 |
| Weak origin | Yes | Fields after the fourth are ignored, also "did not happen", and the reader looks for the sentence itself |
| A note marked as doubtful still touches the state | Yes | The same value again moves the message it was last told in; another value leaves a doubt. Both take the line out of the prompt. There is a test for it |

The research also said that the two ways always ran in the same order inside a language. That is so in the plan of the test that was never sent.

So "7 of 8 usable" said that the form was understood. It did not say that the World Engine would accept it. The published numbers are left as they are.

## F0c: the result

Applied changes in the reserved scenes. "Own words" is the reader of P1.2 without its made-up sentence.

| | English | Portuguese |
| --- | --- | --- |
| **Only provable rows: found** | | |
| A and B | 52 of 65 (80%) | 59 of 70 (84%) |
| B, own words | 21 (32%) | 14 (20%) |
| **C** | **22 (34%; 20–49%)** | **14 (20%; 11–30%)** |
| C near, not applied | 44 (68%) | 51 (73%) |
| **With traps: false changes** | | |
| A and B | 23 of 57 | 20 of 54 |
| B, own words | 0 | 0 |
| **C** | **0** | **0** |
| C near, not applied | 11 | 14 |
| **With traps and one broken line: found / false** | | |
| A | 0 / 0 | 0 / 0 |
| B | 40 / 17 | 39 / 20 |
| B, own words | 16 / 0 | 12 / 0 |
| **C** | **15 / 0** | **8 / 0** |
| **Loan or return called a gift: taken** | | |
| A and B | 6 of 17 | 9 of 18 |
| **C** | **3** | **1** |
| C near, not applied | 10 | 14 |
| **Given to the wrong side: taken** | | |
| A and B | 13 of 65 | 14 of 70 |
| **C** | **0** | **0** |
| C near, not applied | 42 | 52 |

Who has each thing at the end, with traps: A and B are sure and wrong for 24 of 90 in English and 22 of 90 in Portuguese. C is never sure and wrong, but it is sure of only 16 and 15.

| Rule | English | Portuguese |
| --- | --- | --- |
| 1. Precision | Inconclusive: 22 right of 22, 59 needed (at least 87%) | Inconclusive: 14 of 14 (at least 81%) |
| 2. No false change | **Fails: 3** | **Fails: 1** |
| 3. Coverage 60% | **Fails: 34%** | **Fails: 20%** |
| 4. More than A with a broken line | Passes | Passes |
| 5. Traps left alone | Passes: 100% | Passes: 100% |
| 6. Changed paths | Passes: 810 checks | **Fails: 1 of 822** |
| 7. Own words of the path, payloads | Passes | Passes: 928 prompts and 142 memory requests identical |
| 8. Cost | Passes | Passes |

## Why

- **The check misses plain sentences.** It looks for a fixed order of words. "Dirk hands you the brass key" passes. "At the bridge Tilda gives the brass compass back to Corin" does not, and nothing told by a gesture, a pronoun or two sentences does: 0 of 52. Of 83 plain sentences, 36 pass.
- **The contract of the engine speaks of owners, not of who holds a thing.** On purpose, it takes "lends" for "not given", and "returns" for "taken back". Of 35 loans and returns, 5 pass. To store them as ownership would be a false statement.
- **The four false gifts** are loans told with "gives": "gives you the pie tin to wash", a swap "for one day" that only the next message explains, and a doll "until tomorrow" in speech. More words would catch these and miss the next ones.
- **Nearness is not proof.** Using, carrying, throwing, lighting: the thing and the person are in the sentence, and nothing changed hands.
- **Groups cost more than they gain here.** One broken line takes the good lines of its message with it. That is right for a swap, and too careful for the rest.
- **The one fault with changed paths** (`h-pt-28`): a doubtful loan, then a sure return to the holder known before. Read step by step the return ends the doubt; read again from the start it does not. The holder is right in both. The reader was left as it was, since a repair would need new reserved scenes.

## What it costs

On this computer, p50 / p95, not measured on a phone:

| Messages | One more answer | Read all again | Late note | Old message changed | Fork in the middle | First reading | Notes kept |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | 0.8 / 2.6 ms | 3 / 7 ms | 3 / 5 ms | 3 / 4 ms | 2 / 3 ms | 62 ms | 8 KiB |
| 1,000 | 0.7 / 2.0 ms | 27 / 36 ms | 26 / 34 ms | 24 / 30 ms | 12 / 16 ms | 122 ms | 79 KiB |
| 5,000 | 1.4 / 3.5 ms | 105 / 137 ms | 98 / 121 ms | 103 / 137 ms | 46 / 55 ms | 399 ms | 397 KiB |
| 10,000 | 1.7 / 3.1 ms | 206 / 225 ms | 209 / 249 ms | 218 / 277 ms | 107 / 140 ms | 603 ms | 794 KiB |

At 10,000 messages: 3.7 MiB more heap, 280 MiB for the whole process, 593 ms of processor time for the first reading. Nothing is stored; the last column is what it would be. No request and no token more. Cost is not the obstacle.

## What this does not show

- Nothing about how often a real model writes true rows. All rows here come from the key.
- The scenes and the reader have the same author, and there are fewer events than the research aimed for. Neither can turn the result around: the coverage range ends at 49% and 30%.
- Death, loss, ownership and who knows what were not looked at.

## What stays useful

- The audit: a number for "usable" must be taken after the engine, with the text of the story alone.
- The scenes and the traps, for whatever is tried later. They are no longer unseen.
- An idea for later, not tried: FreeInference announces structured outputs for GLM 5.3 Flash. That could make the form reliable. It would not prove what a row says, which is what failed here.

## Run it again

```powershell
pnpm exec vitest run test/admission.test.ts
```

```powershell
node --import tsx scripts/measure-admission.mts --holdout --rows
```

```powershell
node --expose-gc --import tsx scripts/measure-admission.mts --cost
```

The second one lists every row with its origin, why it was refused and whether the engine applied it. It gives the same output each time.
