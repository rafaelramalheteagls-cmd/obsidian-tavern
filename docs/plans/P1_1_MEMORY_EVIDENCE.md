# P1.1: can the facts of the memory be evidence for the world engine?

**Status: criteria and cases of 2026-12-29, written before the reader.** A measurement of the [proposal for P1](P1_MEMORY_FACTS_SOURCE.md). Offline: no request to an AI, no change of the app.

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
- **Holdout:** 58 in each language, 29 of which happened. Run once, when the reader is finished.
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
