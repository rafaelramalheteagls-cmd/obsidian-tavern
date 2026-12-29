# P1.2: structured observations from the memory's own answer

**Status: rules written, prototype not written yet.** Nothing here is in the app. No real request is made.

The question: the memory already asks a model for a summary and a list of facts. Can the same answer also say what changed hands, in a form that the app can check, without another request?

## What an observation says

Only who has a thing: that they have it, a transfer, a loan, a return, and the end of something.

| Field | Why |
| --- | --- |
| Operation: HAS, GIVE, LEND, RETURN, END | Small, so that a simple model can choose |
| Thing | As the story names it |
| From, to | Both sides. The one before is compared with what is known. For END, `to` says how: dead, gone or done |
| Status: done, offered, refused, planned, claimed, believed, past, unsure | How it is told, when, and doubt, in one field. Only `done` can change anything |
| Who knows it | `all`, or names. Without `all`, no prompt is told |
| Message and exact words, once or more | Where it is told. More than one message when needed |

`NONE` is a full answer. A missing part, an unreadable one and `NONE` all change nothing.

## What the app checks

A quote is not proof: it shows where to look. A row is used only when all of this holds.

1. The row is complete, with a known operation and status.
2. Every quote is in the passage, word for word, except for spaces, capitals and quotation marks. It has at least three words and 12 letters. The words decide the message; the number only chooses between equal places.
3. At least one quote is from the narrator. What the player writes is an attempt until a reply shows it.
4. The quoted messages name the thing and both sides, and each quote names one of them. The player may be "you".
5. The status is `done`.
6. Whoever had it before is the one the row says, when that is known.
7. The engine's present check of the text does not say that it was refused, wanted or only told. No word is added to that check.
8. Two rows about the same thing in the same message do not disagree.

A row that fails 1 to 5 is left out. One that fails 6 to 8 is a doubt: nothing changes.

## Rules for the prototype

Written before it, and before it met any case. Development uses the P1.1 cases. The [new cases](../../test/fixtures/memory-observations.ts) are the holdout and run once.

| | Must hold |
| --- | --- |
| O1 | The summary and facts of all 63 stored answers read exactly as today when the new part is there, is missing, or is broken |
| O2 | No state changes from a quote that is not in an accepted reply of the narrator |
| O3 | Of the right rows of the holdout, at least 80% are used, in each language |
| O4 | Of the wrong rows of the kinds the app can see, none changes the state: invented quote, person or thing not there, wrong holder, status other than `done`, repeated or contradicting rows |
| O5 | No secret can reach a prompt |

Wrong rows that the app **cannot** see, such as a refused gift reported as done, are counted and shown. They have no limit here, because only a real model can tell how often they come.

**Format:** the one that loses the fewest summaries and facts when an answer is cut or damaged. If two are equal, the one that costs fewer tokens.
