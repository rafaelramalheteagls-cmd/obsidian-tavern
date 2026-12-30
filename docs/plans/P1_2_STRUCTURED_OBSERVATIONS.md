# P1.2: structured observations from the memory's own answer

**Status: closed. Two forms were tried with a real model, and neither was followed in all of the first four answers ([first](#the-result), [second](#the-result-of-the-second-form)).** By the rules written before, both tests stopped there, and there is no third form. Nothing here is in the app, and its prompts are unchanged.

**In short**
- Most wrong references come from the app, not from the model: when a line has no message number, the app writes the last message.
- Text lines after the facts are the form to try. They cost least and leave the facts of today untouched.
- The app can stop invented quotes, wrong people and wrong holders. It cannot stop a model that quotes a real sentence and misunderstands it. How often that happens needs a real test.
- **Recommendation:** ask for the small test below, and tell no prompt anything from these notes until it is done.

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
4. The quoted messages name the thing and whoever gets it, and each quote names the thing or one side. The player may be "you". If the text leaves out who had it before, that must be the one already known to have it. *(Changed during development: first both sides had to be named, and most thefts and prizes were lost.)*
5. The status is `done`.
6. Whoever had it before is the one the row says, when that is known.
7. The engine's present check of the quoted words does not say that it was refused, wanted or only told. No word is added to that check. *(Changed during development: first it read the whole message, and it is not asked about loans, because it takes "lends" for a denial.)*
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

Rules 4 and 7 were changed with the P1.1 cases only. O1 to O5 were not changed, and the holdout ran after the prototype was committed.

## Step 1: the 49 facts with the wrong message

All 49 were read by hand, by one reader, beside the invented stories.

| What is wrong | Facts |
| --- | --- |
| Only the reference: one message of the story tells it, and another is named | 36 |
| The evidence is spread over several messages or passages | 10 |
| Who knows it: a secret of two people, given to "all" | 1 |
| Ambiguous sentence | 1 |
| Nothing: the message tells it in other words, and counting words missed it | 1 |
| Invented | 0 |

Some sentences also add a small conclusion, such as "Nadia believes nobody else knows". None rests on a conclusion alone.

**Where the wrong number comes from**

| | Of the 49 | Of all 171 facts, right by words |
| --- | --- | --- |
| The line has no number, and the app takes the last message | 32 | 14 of 46 |
| The number is outside the passage, and the app takes the last message | 3 | 0 of 3 |
| The model wrote the last message | 10 | 12 of 22 |
| The model wrote another number | 4 | 93 of 100 |

- So 35 of 49 are filled in by the app as if they were known. The place is the end of `readFactsReply`.
- When the model names a message other than the last one, it is nearly always right.
- A changed fact is rewritten as a whole sentence, so parts of it come from older messages. One number cannot say that.

The app was not changed. It should one day keep "not stated" apart from "the last message". This matters today, too: the message decides whether a fact goes when a message is hidden, where it stands in the timeline, which facts are chosen for a prompt, and which of two counts as newer in a review.

## Step 3: the form of the answer

63 stored answers of a real model, each with two invented events, damaged in the same ways. What is left of the **facts**:

| Damage | A: text lines | B: JSON | B, mended by the app |
| --- | --- | --- | --- |
| None, or a code fence around it | 100% | 100% | 100% |
| Cut at 95 / 85 / 70 / 50% | 100 / 87 / 56 / 16% | 0% | 100 / 99 / 71 / 32% |
| A quotation mark not escaped | 92% | 5% | 30% |
| A line break inside a fact | 92% | 5% | 30% |
| A comma too many | 100% | 0% | 100% |
| **Tokens of the answer, estimated (today 518)** | **591** | **714** | 714 |

- **A is chosen.** Mended JSON survives cuts better, but a quotation mark inside a sentence, common in stories, costs it most facts. None of the 63 answers was cut.
- A row that was cut never counts, and with A the facts before it stay.
- B would also replace the format that works today, so every fact would be at risk for the sake of the events.

**C, a format enforced by the provider,** has the size of B and prevents most damage except cuts. It cannot be required:

- OpenRouter says that support [belongs to each provider of a model](https://openrouter.ai/docs/guides/features/structured-outputs), and that a request without it fails.
- Z.ai documents [a JSON mode](https://docs.z.ai/guides/capabilities/struct-output) for GLM. A fixed schema was not found there.
- NVIDIA documents it for [its own server software](https://docs.nvidia.com/nim/large-language-models/1.14.0/structured-generation.html). For the free hosted models it was not found.
- The app has no support for it today. It could be added later as an option, with the same checks: a valid form proves nothing about the story.

These pages were read through a search on 2026-12-29, not tried.

## Step 4: results without a model

The rows are written by hand, so this shows what the app can check. It does **not** show how often a model is right.

| | English | Portuguese |
| --- | --- | --- |
| Development, right rows used | 29 of 34 | 26 of 34 |
| Holdout, right rows used | 9 of 10 | 9 of 10 |
| Holdout, wrong rows that can be seen: false changes | 0 of 10 | 0 of 10 |
| Holdout, wrong rows that cannot be seen: false changes | 4 of 5 | 4 of 5 |
| Development, wrong rows with a real quote: false changes | 6 of 8 | 6 of 8 |

| Rule | Result |
| --- | --- |
| O1 | Holds: 63 of 63, in eight variants |
| O2 | Holds in all cases and tests |
| O3 | Holds: 90% in each language. With ten cases the true rate may be 60 to 98% |
| O4 | Holds: 0 of 20 |
| O5 | **Fails.** A secret that the model reports as known to `all` could reach a prompt, once in each language |

- **What gets through:** a lie, an offer, a dream or a later refusal reported as `done`, with a real quote.
- **O5** cannot be repaired by a check, because the app does not know who noticed. The safe answer is that no prompt is told anything from these notes at first, whatever they say about who knows it.
- **Missed:** "hands him the token", where only another message says who "he" is.
- For comparison, the engine's own words for giving and taking confirm 14 of 31 (English) and 9 of 31 (Portuguese) events in the P1.1 holdout, even for a perfect reader.

[Tests](../../test/observations.test.ts) with the real engine cover broken and cut answers, loans and returns, events that come twice or late, swipes, branches, edits, hidden messages, evidence in two messages, and trackers that disagree. Against trackers, wrong notes gave 2 false changes in 16 cases per language, both with a real quote that says nothing of the thing.

**Limits**
- The engine believes a witness only through its own words. The prototype adds a sentence that stands for "the quote was checked". A real version needs a third kind of source in the evidence boundary, which is a change to the engine.
- That sentence also loses one right return in each language.
- Paths are lists of messages here. Real records and branches were tried in P1.1.

## Step 5: a real test, stopped after the first four answers

**Status (2026-12-29):** sent with the owner's yes, and stopped by its own rule: one of the four development answers followed the form, and all four had to. The 48 requests of the test were not sent. See [the result](#the-result).

**Question:** does the present model fill in these lines correctly, and do summary and facts stay as good?

**Two ways, side by side:** the memory request of today, and the same request with the new part. Same model and settings as before: `glm-5.3-flash`, low reasoning, in the separate test app, with invented stories. The owner enters the key.

**Stories:** [six new passages](../../test/fixtures/observation-stories.ts), each told in English and Portuguese, with 20 events and 19 traps in each language: offers, refusals, lies, dreams, plans, borrowed things, secrets. One passage has no event. Two more passages are for development only. All of them and their key are committed before the first request.

| | Requests | Tokens |
| --- | --- | --- |
| Development: does the model follow the form? 4 passages, only the new way | 4 | about 10,000 |
| Test: 12 passages, 2 ways, 2 runs | 48 | about 130,000 |
| **Expected** | **52** | **about 140,000** |
| **Never more than, repeats included** | **60** | **260,000** |

The prepared requests have about 107,000 tokens by the app's estimate, and an answer about 600. The passages are shorter than those of the campaigns, so this is less than first planned. The limits stay. The instruction may change after the four development requests and never after that.

| Measure | Must hold in the new way |
| --- | --- |
| False changes | At most 1 in all, and no false death or loss |
| Coverage | At least half of the events, in each language |
| Reference | At least 90% of the used rows rest on the right message |
| Secrets | None marked as known to all |
| Facts | Share of right facts at most 5 points below today's |
| Summaries | No more wrong statements than today, read without knowing which way wrote them |
| Unfinished answers | No more than today |
| State | After each passage, no old value that looks sure where the event was reported |
| Tokens of the answer | At most 35% more |
| Time | Median at most 30% longer |

- **If the four development answers do not follow the form,** the test stops there.
- **If a rule fails,** the notes are not built in. It does not follow that a preset of our own is needed.
- **If all hold,** the next step is a plan for a hidden trial in the app, not a prompt change. Even 68 used rows without a mistake, the most that can be expected, would still allow a true error rate of up to 5%.
- Only one model is tested. Others need their own test.

### What is ready

- **The new request** is the one of the app with "three parts" for "two parts", and the new instruction at its end. Passage and known facts are the same, and which way goes first takes turns.
- **The ceiling:** an answer that is always right covers 17 of 20 events in each language. The other three are lost to the engine's present words, such as "lies by the mirror" read as a lie. So a coverage of 85% would be perfect here.
- **The judge** finds false changes, coverage, references, secrets and state by the key. Facts, summaries and rows about things outside the key are judged by hand, without the new part and without the name of the way. The reader is the assistant that wrote the stories, so this is not independent.
- **The sender** stops at 60 requests or 260,000 tokens, after three failures in a row, when a setting changes, or when the provider refuses. It does not start the test unless all four development answers follow the form.
- **Rehearsed** with a local copy of the app and a provider that only repeats a word: exactly the 52 prepared requests left, and no other.
- **Shown first:** the test app on the phone showed all 52 requests as prepared, before any was sent.

`node --import tsx scripts/observations-test.mts prepare|rehearse|check|develop|phone|form|read|score dist/observations/results.json`

### The result

**The notes, asked for like this, are not built in.** The rule and the way of counting are those written before the first request.

| Answer | Rows | Well formed | Follows the form | What went wrong |
| --- | --- | --- | --- | --- |
| Mill, English | 3 | 2 | No | The end of the jug says `broken`, which is not one of the words asked for, and names the wrong holder |
| Mill, Portuguese | 3 | 0 | No | No row says who knows it, and the message number comes after the words. A loan is written as a gift |
| Toll house, English | 2 | 1 | No | The status `promised` is not one of those asked for. A theft is `HAS` |
| Toll house, Portuguese | 1 | 1 | **Yes** | |
| **Together** | **9** | **4** | **1 of 4** | |

- **The model noticed what happened.** All 8 events of the four passages have a row, and no trap was written as done: the promised seal is there, marked as a promise.
- **It did not keep to the form.** Eight fields in a fixed order, with fixed words, were too much for this model after a summary and facts.
- **A looser reader would not save it.** The host could use 2 of the 9 rows. The two other well-formed ones quote only what somebody said ("You sift better than I do. Keep it."), and those words name neither the thing nor a person, so they prove nothing.
- **Four answers are few.** They say that this form fails with this model. They do not say how often its content is right, nor anything about summaries, facts or time: those rules were never reached.
- **Used:** 9 requests of 60 and 16,282 tokens of 260,000 as the sender counts them. The first five were refused by the provider with 503 before they reached the model.

The answers are in [observation-answers.json](../../test/fixtures/observation-answers.json), and a test counts them again.

## Step 6: a second, shorter form

The owner asked for one more try with a much simpler request. It is prepared here without sending anything.

```
EVENTS:
GIVE | brass sieve | Sonja | 2
TALK | toll seal | Jonas | 4
```

| | First form | Second form |
| --- | --- | --- |
| Fields in a line | 8 or more | 4: what, thing, person, message number |
| Doubt | One of 8 fixed words | One word, `TALK`, for whatever was only offered, promised, refused, planned, claimed or dreamed |
| Proof | The model copies words | The model gives the number, and the app takes the sentences with the thing or the person from that message |
| Who had it before | Asked | Not asked, except for `GONE` |
| Who knows it | Asked | Not asked. Every row counts as one that no prompt is told, which is what O5 led to |
| Deaths and finished matters | Asked | Not asked |

**What the app checks:** the message exists, is an accepted one of the narrator, and names the thing or the person. The other of the two is in it or in one of the two messages before. The player may be "you". Then the same check of the engine as before, on those sentences. A fifth field and what follows it do not count.

**What gets weaker:** without copied words, an invented event is only stopped when its message does not name the thing and the person. `TALK` is all that keeps an offer apart from a gift.

**Rules without a model,** written before the holdout met this form. Development used the P1.1 cases only: 29 and 26 of 34 right rows used, the same as with the first form. The holdout is the one of Step 4, so it is new for this reader but not for its writer.

| | Must hold |
| --- | --- |
| S1 | The summary and facts of all 63 stored answers read as today, with the new part there, missing or broken |
| S2 | No state changes from a message of the player, or from one that was not accepted |
| S3 | At least 80% of the right rows of the holdout are used, in each language |
| S4 | Wrong rows of the holdout that the first form stopped: how many get through now is counted and shown |

If S1, S2 or S3 fails, no real test is proposed.

**Rules for the real test:** those of Step 5, with the same passages, whose 48 requests were never sent. Two things differ. The rule about secrets is gone, because the form cannot say that everybody knows. And if a rule fails, **or the four development answers do not all follow the form, this way of asking is closed**: no third form.

### Results without a model

| Rule | Result |
| --- | --- |
| S1 | Holds: 63 of 63, in eight variants |
| S2 | Holds in the tests |
| S3 | Holds: 9 of 10 in each language, as before. With ten cases the true rate may be 60 to 98% |
| S4 | 2 of 10 get through in each language. The first form let none through |

- **The two of S4:** an old tale that somebody tells is taken for something that happens now, which is a real loss. The other is a true gift, which the first form refused because its quote was too short.
- **Wrong rows that nothing can see:** 4 of 5 in each language, as before. They are a lie, a gift refused in the next message, and a transfer the wrong way round. The fourth is a true event whose secrecy was reported wrongly, which this form cannot report at all.
- **The ceiling:** an answer that is always right covers 17 of 20 events in English and 18 in Portuguese, without a false change.
- **Size, estimated:** two events take 23 tokens instead of 72, and the instruction 195 instead of 243.

These results allow the test to be proposed. They do not say how well a model does.

### The real test of the second form

- **52 requests:** 4 for the form and 48 for the test, about 130,000 tokens with the answers. Never more than 60 requests or 260,000 tokens, counted anew.
- **Rehearsed** with a local copy of the app and a provider that only repeats a word: exactly the 52 prepared requests left, and no other. Together they have the hash `274648c935cd1671`.
- **The stops** are those of Step 5. The owner said yes, and the phone showed all 52 as prepared before any was sent.

`node --import tsx scripts/observations-test.mts prepare|rehearse|check|develop|phone|form|read|score dist/simple/results.json`

The sender now asks in the second form. The answers to the first one are kept, and are still counted in the first form.

### The result of the second form

**Three of the four development answers followed the form, and all four had to.** So the test stopped, its 48 requests were not sent, and this way of asking is closed.

| Answer | Rows | Can be read | Follows the form | Events used |
| --- | --- | --- | --- | --- |
| Mill, English | 3 | 2 | No: `GONE \| blue jug \| 8` does not say who had it | 2 of 3 |
| Mill, Portuguese | 3 | 3 | Yes | 3 of 3 |
| Toll house, English | 2 | 2 | Yes | 1 of 1 |
| Toll house, Portuguese | 1 | 1 | Yes | 1 of 1 |
| **Together** | **9** | **8** | **3 of 4** | **7 of 8** |

- **Much better than the first form:** 7 of 8 events could be used instead of 2, all from the right message and with no false change. The promised seal is `TALK` once and left out once.
- **What was still wrong:** the missing field. A loan is once more written as a gift, and the holder of the broken jug is "the cat".
- **It was close, and the rule still holds.** A reader that did not need the missing field would have let the test go on. Changing that after seeing the answer would mean choosing the rule by the result.
- **What four answers do not show:** false changes in the passages with the hard traps, and what happens to summaries, facts and time. All of that belonged to the 48 requests.
- **Used:** 4 requests of 60 and 6,433 tokens of 260,000.

Opening it again would be a new decision of the owner, with rules of its own.

## Repeat it

`node --import tsx scripts/measure-observations.mts --holdout --forms --sources`, and with `--simple` for the second form
