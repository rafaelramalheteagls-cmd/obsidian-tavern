# Consolidation of 0.1.17 (2026-12-28)

What the audit, the measurements and the new tests show before phase 3 goes on. Made by the same assistant that wrote most of the code, so it is **not an independent review**. No real provider was contacted. Phone: Galaxy A56, in a separate test app with synthetic data only.

## 1. Audit of main

`main` at `cbb50e1`, with pull requests 178 to 185 merged and all checks green.

| PR | What it did | Finding |
| --- | --- | --- |
| 178, 181 | World and knowledge in the Inspector | Nothing stored or sent, off by default. Sound |
| 179 | Open and send without reading the whole library | Holds up to 20,000 messages. Restore and import were not measured then, and hid the fault below |
| 180, 182 | Lore budget, facts, who knows a fact | Works as described. No proven gain from the new instructions |
| 183 | Android data loss | The fix is right: the storage library erased its files when it could not open them all, and no longer does |
| 184 | Low reasoning | Works. One of its tests depended on a fast machine and made `main` fail once |
| 185 | Release | Repaired that test |

**Still open:** if the file that maps the phone storage were ever lost, the app would start with an empty library and say nothing.

## 2. Integrity and speed

**New permanent tests** (branch `test/storage-integrity`):

- An app opened over a running one waits, gives up without a loss and opens once the other is gone, with the real locks of the browser.
- A save cut at 60 points of real turns always leaves a sound database with every accepted message. With the journal of SQLite turned off the test fails, so it does see damage. It simulates a killed app, not a power cut.
- A story with branches, memories, facts and choices of the owner is the same after a backup from Windows to Android and back, and the other way.

**Fault found and fixed** (branch `fix/restore-speed`): records refer to later ones, and SQLite searched whole tables for every new row while one was missing.

| | Before | After |
| --- | --- | --- |
| Restore 5,000 messages, phone | 13.4 s | 3.3 s |
| Restore 10,000 messages, phone | 148 s | 7.1 s |
| Restore 5,000 messages, computer | 33.5 s | 1.4 s |
| Import a chat of 2,000 messages into 5,000, computer | 58 s | 0.9 s |

References are now checked before the commit: all of them after a restore, those of the written rows after a change. Validation is the same.

**On the phone, with the fix** (chats of 250 messages; median of 3 after a first one, 2 for the import):

| Messages | Restore | Cold start | Open a chat | Send, without the AI | Search | Import a small chat | Memory at rest / peak |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1,000 | 0.8 s | 1.0 s | 33 ms | 288 ms | 84 ms | 0.25 s | 289 / 383 MB |
| 5,000 | 3.3 s | 2.1 s | 38 ms | 339 ms | 0.36 s | 1.7 s | 376 / 571 MB |
| 10,000 | 7.1 s | 3.7 s | 43 ms | 356 ms | 0.79 s | 3.5 s | 447 / 844 MB |
| 20,000 | 12.9 s | 6.8 s | 53 ms | 383 ms | not run | not run | 618 / 840 MB |

At 20,000, search and import were left out to spare the memory of the phone; the peak there is the restore. The phone kept at least 1.7 GB free and the owner's own app stayed open. On the computer, opening a chat takes 16 to 32 ms from 1,000 to 20,000 messages with the desktop database and 18 to 30 ms with the Android one.

**What still grows with the library:** the cold start (every record is checked), search, and importing even a small chat, which reads everything and stops the app for that time.

**Whole suite, with the three branches together:** 1,292 unit and integration tests passed, 6 skipped. Of 258 browser tests, one is skipped and one failed once: `interface-rendering`, an isolated prototype that these changes do not touch. It passed in three repeats, and the cause of that failure was not recorded.

## 3. Test stories for who knows what

`test/fixtures/epistemic-corpus.ts`: 12 kinds of story, each in English and Portuguese, with the truth after every passage, right answers and answers with one mistake: known by everybody, no evidence, names kept on a changed fact, the same fact reworded, a secret inside a public fact, a fact written twice, two people with one name, outdated knowledge, lies and suspicions, corrections, memories of the past, and a new persona. Isolation between branches has a test of its own through the app.

`node --import tsx scripts/measure-epistemic.mts` prints the tables. Terms: *precision*, of the people listed, how many know it; *coverage*, of those who know it, how many are listed; *exposed*, people listed wrongly; *omitted*, people left out; *preserved*, matters with their present text.

## 4. Baseline of phase 3

| Answers | Precision | Coverage | Preserved | Exposed | Omitted | Outdated | Untrue |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Written, right | 100% | 100% | 96% | 0 | 0 | 2 | 0 |
| Written, one mistake each | 78% | 96% | 92% | 40 | 6 | 6 | 6 |
| Real, short stories, old instructions | 100% | 99% | 100% | 0 | 2 | 0 | 0 |
| Real, short stories, present instructions | 100% | 100% | 100% | 0 | 0 | 0 | 0 |

The long real story had 15 of 18 lists right with the present instructions and 13 of 18 with the old ones ([roadmap](NARRATIVE_INTELLIGENCE_ROADMAP.md)).

- **Written answers measure our reader, not a model.** The second row says how much of a mistake gets through, not how often a model makes one.
- **The reader repairs almost nothing.** Of the kinds of mistake tried, only a fact written again under its own title is put right.
- **A right correction can be refused.** "Duarte is alive, which contradicts the list" is dropped, because the reader takes "contradicts" for somebody telling it differently.
- **Most harm comes from `all`.** In the story played on the phone, 17 of 60 facts were open to everybody. At least 2 tell a secret of the group, and one of them says that it must be kept secret. A fact for `all` is sent without a note of who knows it.
- **The measure itself was wrong at first.** Its words for a matter took other facts for it and showed 27 false exposures. Every reported error was read by hand and the words were corrected, after seeing the answers. The key of who knows what did not change.
- **Limits:** one model, invented stories, one long story. The short stories are too easy to tell versions apart.

### Ideas compared, none of them in the app

| Idea | Exposed (from 40) | Harm to right answers | On real answers | Verdict |
| --- | --- | --- | --- | --- |
| A new or changed secret for `all` keeps its former names, or *not stated* | 32 | None | No effect in the stored ones. Would meet 2 facts of the played stories | **Done, but narrower**: see below |
| Drop a new name that the passage never mentions | 34 | None | Never with the present instructions, once with the old | Wait for evidence |
| Drop who is not mentioned where a fact changes | 36 | 2 people forget what they know | Changed 2 lists: one right, one wrong | Reject |
| Hold a public fact that repeats a secret | 36 | None, but loses the public part | Never | Reject |

**Correction of the first idea (same day).** The stories had no secret that comes out, so its harm did not show. With such a story added, the idea as compared kept the old names where everybody had just heard it (4 people left out), and the request would have said that the others do not know. The reader now does less: only a line that itself says `secret` and `all` keeps the former names, or *not stated*. A `CHANGE` to `all` still opens a secret.

| Written answers with one mistake, 13 kinds of story | Before | Now |
| --- | --- | --- |
| Exposed | 40 | 36 |
| Harm to right answers | None | None |

What it does not do: a secret whose knowers are *not stated* goes to the model without a note, as one for `all` does. The gain there is an honest list, which a later answer can fill in. Secrets already stored stay as they are, and a secret written as another kind still passes, which is most of the 17 facts above.

## 5. Proposed corrections, in this order

Each is a small pull request, with the tables above before and after.

1. **Reader: no secret for everybody.** Done, as described above.
2. **Reader: accept a correction that says what it corrects.** Done on 2026-12-28. A person's fact is corrected when the sentence contradicts something written or rumored, such as a list or a report, and has no sign of somebody's word, a memory or a guess. Tried with 8 corrections and 16 claims, half in each language, written by the same assistant as the rule. Right written answers went from 96% to 100% preserved and from 2 outdated facts to 0; answers with a mistake and the stored real answers did not change. When in doubt it still refuses, so the older fact stays.
3. **Instructions: when to write `all`.** Only for what was said in public or what any stranger there would know. This is the largest error, and only a real model can show whether the words help. **Compared on 2026-12-28 with 32 requests: the present words stay** ([results](PHASE_3_EVERYBODY_COMPARISON.md#results-2026-12-28)). In two short new stories they opened no private matter to everybody, so the error has to be looked for in long stories first.
4. **After 3, decide on version 4 records** (decision 6).

### Proposal for item 3, tried and not adopted

- **Present words:** 'Who knows it: "all" only when nobody would hide it.'
- **Words to try:** 'Who knows it: "all" only when it was said or done in public, or any stranger in that place would know it. Otherwise write every person who was there and noticed it, or was told. If you are not sure, write the names.'
- **Stories:** two new invented ones, each in English and Portuguese, longer than those of 2026-12-27 and in passages of about 10,000 characters. Each mixes public events with things said in private that nobody calls a secret, which is what went wrong in the story played on the phone. The key is written before the first request.
- **Requests:** 2 versions × 2 stories × 2 languages × 2 runs × 2 passages = 32, and up to 8 for repeats: 40 at most, through the connection of the phone with low reasoning.
- **Keep the new words only if** fewer private facts are open to everybody, precision and coverage of the names are no worse, and the summaries keep as much.
- **Possible harm to look for:** public facts that now carry a list of names, so the model is told that the others do not know them.

Outside of phase 3: warn when the phone storage is empty though the app was used before; import a chat without reading the whole library.

**Phase 3 is not finished.** It needs, on long stories with a real model and at least two runs per version: 95% precision and 90% coverage for secrets, no secret open to everybody, no more outdated facts than now, and summaries that keep as much as now.
