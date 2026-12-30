# F0: fault-tolerant admission and grounding

**Status: rules frozen, reserved scenes not run yet.** Nothing here is in the app, no prompt changes, and no model is asked.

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
