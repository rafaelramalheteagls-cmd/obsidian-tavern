# Narrative intelligence roadmap

**Status (2026-12-28): phases 1 and 2 merged. Phase 3 is open and paused: its first step is merged and shows no proven gain. Phase 4A done on 2026-12-28 ([results](PHASE_4A_RESULTS.md)), 4B postponed by the owner after its [feasibility](PHASE_4B_FEASIBILITY.md) study and [leak test](PHASE_4B_LEAK_TEST.md). Phase 5 has its [first steps](PHASE_5_WORLD_STATE.md) in the app and goes on as the [pragmatic state](PRAGMATIC_STATE.md).** [What phase 3 still lacks](PHASE_3_LONG_CAMPAIGNS.md#what-phase-3-still-lacks). The [protocol for long campaigns](PHASE_3_LONG_CAMPAIGNS.md) has its pilot done; the other parts wait. See the [consolidation of 0.1.17](CONSOLIDATION_0.1.17.md). The owner approved decisions 1 to 3 on 2026-12-24. On 2026-12-26 they waived the independent review and asked for the review below instead. On 2026-12-27 they started phase 2 and approved decision 5. The other decisions and phases are open. The main [product roadmap](../ROADMAP.md) is unchanged. The [comparison of new words](PHASE_3_DEEDS_COMPARISON.md) against the three repeated mistakes had its first 32 requests on 2026-12-28 and proved nothing; the words stay.

Background: [architecture and audit](../architecture/NARRATIVE_INTELLIGENCE.md), [World Engine](../research/WORLD_ENGINE_RESEARCH.md), [Epistemic Engine](../research/EPISTEMIC_ENGINE_RESEARCH.md).

## Review of 2026-12-26

Made by the same assistant that wrote the documents, so it is **not independent**. It compared them with `main` at `2176bcb` and with replies from real models kept in the repository.

| Finding | Change |
| --- | --- |
| The owner can now hide or remove messages on a branch. State computed from the path alone would bring them back | They give no claim and no knowledge, with a test |
| Only 20 of 45 real replies pass the strict parser as a whole | Read each tracker block by itself |
| `Present` lists people who are not there, with words around the name | Keep those words. Do not cut names by guessing |
| Place names vary in every reply | Show the place as written. No place entities in phase 1 |
| The persona can change in a chat, and two can share a name | People come from every card and persona on the path |
| Trackers in edited replies were to be ignored, which loses the scene after a typo is fixed | Read and marked as edited |
| Confirming a merge needs storage, which phase 1 does not have | Phase 1 only suggests |
| Synthetic stories with an answer key test our code, not the model | The 95% targets need real replies. Phase 1 reports how many can be read, not whether they are true |
| All six stories were due in phase 1, though most test later systems | Each story is written in the phase that first needs it |

Still true in the current code: schema 6, an empty "who knows it" becomes *everybody*, and facts are chosen without regard to the speaker.

## Starting point

**Exists:** immutable paths, facts with sources and owner decisions, a tracker parser, a budget ledger, the Inspector, backup, one host for Windows and Android.

**Missing:** entities, state over time, how and when somebody learned something, choosing context by speaker, and any measurement of these on real stories.

## Phases

Each phase is useful by itself, ships off by default and can be the last one.

| Phase | Delivers | Changes prompts? | Extra AI requests? | New stored data? |
| --- | --- | --- | --- | --- |
| 0. Research | These documents | No | No | No |
| 1. World shadow | Entities, presence and relationships over time, in the Inspector | No | No | No |
| 2. Knowledge shadow | Who knows each fact and since when, from existing records | No | No | No |
| 3. Extraction trial | Knowledge and world changes from the existing memory request | No | No, but longer answers | Version 4 records |
| 4. First prompt use | Group chats: each speaker gets only the facts they know | Opt-in | No | No |
| 5. World for the owner | Inventory, relationships and quests, confirmed by the owner | Opt-in | No | Uses phase 3 |
| 6. Continuity help | What an edit left unsupported; "why did the model say this?" | No | Only when asked | No |

### Phase 1: World shadow

- **Scope:** entity list, claims from trackers, fold along the path, an Inspector view with sources and conflicts, and a comparison of two messages or branches.
- **Also:** the stories that test it (Two Marias, Forked road, Long road) and baseline numbers for later phases.
- **Not included:** storage, confirmed merges, place entities, prompts, Simple mode, changes to the old pilot.
- **Done when:** the Shadow guarantees below pass on Windows and in the Android host tests, times are measured on the phone, and the state matches the answer key of the test stories.
- **Stop if:** trackers in real chats are too irregular to give a useful state. Then go to phase 2 and rely on facts.

#### Result of phase 1 (2026-12-26)

Implemented in `world-engine` (`claims.ts`, `world.ts`), `apps/server/src/world-shadow.ts` and the Inspector. The setting is **Story world in the Inspector**, off by default.

| Measure | Result |
| --- | --- |
| Same requests with it on and off, in all five modes and in a group | Yes, on the Windows database and on the Android database in Node |
| Writes or provider requests while reading | None, on both databases |
| Values from other branches, or from hidden and removed messages | None in the tests, which include random paths |
| Story with an answer key (Two Marias, English and Portuguese) | All expected values |
| Real replies whose scene can be read | 41 of 45 |
| Reading 5,000 messages from zero, replies of about 4,800 characters | 0.4 s on a desktop, in slices of about 8 ms except the last step (0.07 s) |
| The same on the owner's Galaxy A56, in a separate test app (2026-12-26) | 0.9 s (4 runs, 0.86 to 0.94 s). Another request waited 0.17 to 0.21 s at worst |
| A chat of 1,000 messages on the phone, in the same library | 0.34 to 0.52 s, most of it loading every chat of the library |
| The same after PR 179, in a library of 2,000 long messages (2026-12-26) | 0.19 to 0.25 s. Opening the chat took 0.1 s and another request waited 0.06 s at worst |

- **Found on the phone:** one look loaded the whole library four times. It then loaded it once (the times above), and since PR 179 it loads only the open story, in the last line of the table. With four loads the 5,000 messages took about 1.4 s and another request waited 0.4 s.
- **Also checked on the phone:** off by default, `disabled` while off, the chat identical before and after, the setting kept after a forced stop, a planted wrong change reported, and the screen in Portuguese. Fictional chats only, no provider connected.
- **Memory on the phone:** in this library of 6,000 long messages (about 29 MB of text) the app process that holds the page grew to about 2 to 2.6 GB. Opening the chat alone, without the story world, already reached the highest value, because every request loaded every chat. This was older than Phase 1. PR 179 since made opening a chat and sending a message read only their story; in the library of 2,000 messages the process then stayed at about 0.6 GB. The library of 6,000 was not tried again. What the story world adds by itself was not separated.
- **Real chats of the owner, on the phone (2026-12-26, at their request, only read):** five chats with 96 replies, the longest of 122 messages. Every reply gave values. All 96 relationship values that were compared equal the text, and the last scenes too. Of 11 warnings about a wrong step, 10 were real mistakes of the model and one was ours: a block with its fields in another order had been left out. Such blocks are now read, and a step after a lost block is no longer judged.
- **Weak point seen there:** when a model writes what somebody is doing beside the name ("Ana at the helm"), the list of people gets one more entry. Most are suggested as the same person, not all. In the longest chat, 26 entries stood for clearly fewer people.
- **Still missing:** the owner's own opinion of whether this is useful.
- **Not known:** whether the values are true in real chats, and whether models keep names steady in long ones. The owner can judge both by using it.
- **Found while testing:** a relationship also shows when the change a reply states does not lead to its number.

### Phase 2: Knowledge shadow

- **Scope:** replay of `knows`, first message at which each name appears, outdated knowledge, possible witnesses from presence, and a view by character.
- **Separate small change, if approved:** an empty "who knows it" becomes *not stated*. It alters current behavior, so it does not belong inside a shadow.
- **Done when:** on the test stories the lists of who knows are measured, by language.
- **Stop if:** the lists are too often wrong to act on. Then improve extraction before phase 4.

#### Result of phase 2 (2026-12-27)

Implemented in `memory-engine` (`knowledge.ts`), `apps/server/src/world-shadow.ts` and the Inspector, under the setting of phase 1. For any message it lists by person: the facts they are recorded as knowing and since which message, the earlier versions they knew, and facts written while they were in the scene without being recorded as knowing them.

| Measure | Result |
| --- | --- |
| Test story "The secret door", English and Portuguese, on both databases | All expected values after each of 5 turns, and again when looking back |
| Same requests with it on and off, with facts in the chat; no writes, no provider requests | Yes, on both databases |
| Branches, hidden messages, corrections by the owner | Each point shows only what was recorded there |
| Lists of a real story in English (84 messages, 61 facts, read from the phone) | 47 facts name people. At least 5 of those lists are wrong and 2 more are doubtful. 14 facts say *everybody*, and at least 2 of those tell a secret that the party swore to keep |
| Lists of a real story in Portuguese | Not measured |

- **How the real lists were judged:** the names were compared with the trackers' `Present` where a scene had them, and the text was read where they differed. The others were not read one by one, so there may be more errors. One story and one model.
- **What goes wrong:** somebody who heard it is left out (Wiz stood beside Vanir), a later discovery is not added (the party learned about Caio), a new detail keeps the names of the old one (Luna and the party "know" what only Pellin told Helena), and a secret is repeated inside a public fact. In the last case leaving the secret out would not help.
- **Group names:** "the party" and "harbor town" are listed as if they were a person.
- **Conclusion:** below the 95% target. The lists are good enough to look at and correct, not to withhold facts from a speaker. Improve the extraction (phase 3) before phase 4B.
- **On the owner's Galaxy A56 (2026-12-27), in that story of 84 messages:** about 0.04 s per look (0.06 s the first time), and another request waited 4 ms at worst. The chats of the owner were identical before and after, and the settings were put back.
- **Found on the phone and fixed:** trackers write a party between semicolons ("Helena; Kazuma, Aqua, Megumin, Darkness"), which was read as one person and gave false hints. Three or more plain names between commas are now separate people. A longer form of a name that knows the fact ("Luna at the counter") gives no hint any more.
- **Weak points left:** a reply that ends in another place counts its new people as being in the scene, and names with an action beside them are still extra people.
- **Decision 5, a separate commit:** an empty or unreadable "who knows it" is now *not stated*. On a fact that already had names, those stay. It is stored as the name `?`, which installed apps accept and show as it is. The request still carries no note for such a fact, as before. Older records keep *everybody*, which may mean either.

### Phase 3: Extraction trial

- **Scope:** knowledge and world lines in the existing memory request, strict validation, version 4 records, owner corrections.
- **Needs first:** approval of the storage and of test calls to a real provider.
- **Done when:** precision targets are met, summaries and facts are no worse than before, and backups pass in both directions with 0.1.12.
- **Stop if:** summaries get worse. Then use a separate request that the owner starts.

#### First step of phase 3 (2026-12-27): who knows a fact

No new kind of record and no real provider call. It changes the instructions of the memory request and how its answer is read, for chats with automatic memory on.

| Error of phase 2 | Change |
| --- | --- |
| Somebody who heard it is left out | The request points to the `Present` line that replies with trackers already carry |
| A later discovery is not added | The request asks for it by name. While the text of a fact stays the same, nobody who knew it is dropped |
| A new detail keeps the names of the old secret | The request asks for a fact of its own. Such a line no longer overwrites the shared secret when only some of its people know the detail |
| A secret is repeated inside a public fact | The request asks to leave it out and list it apart |
| Group names | The request asks for each person by name |

- **Tested first with written answers only.** They prove how an answer is read.
- **Cost:** the instructions are about 570 characters longer in each summary request and 110 in each review.
- **Also fixed:** with many short messages and a model without a system role, the request could pass the limit of 32,000 characters for one message.
- **Weak points:** a wrong name stays while the text of the fact is unchanged, unless the owner corrects it. A model that repeats a known secret under a longer title and with fewer names now makes a second fact.
- **Next:** see the comparison below, then decide on version 4 records (decision 6).

#### Old and new instructions with a real model (2026-12-27)

The owner approved up to 40 requests with invented stories. All 40 were sent, through the app on the phone to `glm-5.3-flash`: 32 passages, 6 reviews and 2 failed answers, both with the old instructions (one ran into the length limit, one had reasoning only) and repeated. Two stories, each in English and Portuguese, two passages of 8 messages, two runs per version. The lists and summaries were read without knowing the version.

| Measure | Old | New |
| --- | --- | --- |
| Secrets after passage 1 with the right names | 23 of 24 | 24 of 24 |
| Secrets after passage 2 with the right names | 31 of 32 | 31 of 32 |
| What went wrong | One run left out the silent witness, in both passages | One secret was written correctly, and our reader dropped the line |
| Secrets known to everybody, or group names in the lists | 0 | 0 |
| Main points kept by the summaries | 152 of 152 | 152 of 152 |

- **Conclusion:** no proven difference. The errors of the long story hardly appeared in these short, clear passages, so this test cannot show whether the new instructions prevent them. It shows no harm to the summaries: small mistakes, such as a sentence given to the wrong person, appeared with both.
- **Found in the reader, which treats both versions alike:** a `NEW` line without its message number is dropped (one answer in 32, with the new instructions). A fact with an amount in its title ("debt of 800 florins") is not updated when the amount changes: a second fact is added and the outdated one stays (4 of 16 final lists, 2 per version).
- **Limits:** one model, short passages, and only 3 reviews per version.
- **Both fixed the same day.** Read again with the fix, the 32 stored answers differ only in those 5 cases: the 4 outdated facts are gone and the dropped lines are kept. The old title stays on a fact whose amount changed. The request now also asks for titles without amounts, which was not tried with a real model.
- **On the phone (2026-12-27):** in a separate test app, with stored answers of the comparison given back in place of the provider, the dropped secret and the changed debt were saved correctly and reached the next reply. The owner's app was then updated, with the chats identical before and after. No provider was contacted.
- **Longer passages (2026-12-27): no result about the wording.** A long synthetic test story was divided as the app does, in six passages of 18,000 to 22,000 characters. The run was stopped after 6 of 40 agreed requests, all for the first passage: one usable answer (old instructions), four that spent all 8,192 tokens on reasoning without any text, and one cut at that limit whose text the test did not keep. With the short passages, 38 of 40 were usable. One model, one evening, so the rate may differ on another day.
- **Why it matters:** the memory sends its requests with the same limit and no control of reasoning. After such an answer it stops as failed, and a retry sends the same passage again.
- **Also found:** a summary of the first messages, written in a branch, can hide the longer and older ones of the main chat, because the newest summary that starts at a message wins. Reproduced with `coveringSummaries`: 16 covered messages became 4. In the test story 4 of 84 messages are covered.
- **Both fixed:** after an answer without text the memory goes on with half the passage, down to an eighth, and keeps that size until the app restarts or the connection changes. A search for facts stays within the requests the owner agreed to; automatic memory can send up to three more than offered before it gives up, and smaller passages need more requests. Summaries and fact records are now chosen by how many messages they cover, with what the owner changed first. Tested with a simulated provider only.
- **Smaller passages alone did not help (2026-12-28).** With 6 to 8 messages each (8,000 to 11,000 characters), the first passage was answered and the second failed four times out of four with reasoning only. The run stopped itself after 6 requests.
- **Low reasoning effort did.** The provider's documentation says this model always reasons and that `reasoning_effort` controls how much. With `low` set in the connection, 24 of 24 requests gave a usable answer, in 3 to 11 s instead of 20 to 53 s. The connection had been saved without this parameter, as the app does by default.
- **Old and new instructions on the long story: still no proven difference.** One run of 12 passages per version, with checks at 6 points. The new version had 15 of 18 lists of who knows a secret right and the old 13 of 18, but each version made a single mistake that then stayed. The new one left out Luna, who read the secret name on a map. The old one listed "the gathered crowd" for a secret object, in a fact about a scene that a crowd did watch, so that one is debatable. No secret was open to everybody. The summaries kept 48 of 48 main points (new) and 47 of 48 (old).
- **Limits:** one story, one model, one run per version, low effort only. The secrets were judged by a program from a key written before the answers, and the final lists were then read.
- **In the app since then:** when a model only reasons, the chat and the memory say so and offer low reasoning for the connection with one tap. A provider that does not report its reasoning still shows an empty answer, without this offer.
- **Next:** see below.

#### Baseline and next corrections (2026-12-28)

Twelve kinds of story in two languages, with answer keys, now measure precision, coverage, exposure, omission and preservation apart ([results](CONSOLIDATION_0.1.17.md#4-baseline-of-phase-3)).

- **Largest error:** facts written as known by everybody, 17 of 60 in the played story, at least 2 of them secrets.
- **Four ideas for the reader were compared.** One is done, in a narrower form: a line that calls something a secret does not give it to everybody. A secret can still come out. Two were rejected, because they made people forget, or hid public facts.
- **Next:** better instructions about `all`, which need approval for real requests, then decision 6.
- **Finished only when** long stories with a real model reach 95% precision and 90% coverage for secrets in at least two runs, none open to everybody, with no more outdated facts and no worse summaries.

### Phase 4: First prompt use

- **Step A, no change in behavior:** move the choice of memory from `planner.ts` to `prompt-engine`, with identical prompts as proof, and show in the Inspector where a request says what a character does not know ([plan](PHASE_4A_CONTEXT_EXPOSURE.md)).
- **Found while planning it (2026-12-28):** the same secret also arrives through recent messages, summaries and old passages, without a note of who knows it. Step B as written below would hide only the facts, so decide it after the counts of step A.
- **Step B, opt-in:** in group chats, leave out facts the speaker does not know and the private thoughts of others. The Inspector lists what was left out.
- **Done when:** leaks fall against the twin stories, and characters do not forget what they know.
- **Experiment only:** in normal chats, leaving out secrets that nobody in the scene knows.

Step A depends on no other phase and can be done at any time.

### Phases 5 and 6

Phase 5 has its own [audit and plan](PHASE_5_WORLD_STATE.md) since 2026-12-28. Where it differs from this document, the plan counts. On 2026-12-29 the owner corrected its direction: an engine that works by itself, with the Inspector only for looking inside. See the [approved plan](WORLD_ENGINE_ACTIVE.md).

These match items 2, 4 and 5 of "Beyond SillyTavern" in the product roadmap. Timeline, factions, conditions and world events follow only if the first three systems are used. Their detailed scope waits for the results of phases 1 to 4.

## Shadow guarantees

Each one is an automated test that must pass in every phase:

1. The request to the provider is byte-identical with Shadow on and off, for send, swipe, regenerate, continue, impersonate and group replies.
2. No provider request is made, except in phase 3 through the memory request the owner already accepted.
3. Phases 1 and 2 write nothing to the main database.
4. If the projection fails or runs late, the reply is not affected.
5. The setting is off after installing, updating or restoring.

## Validation

### Test stories

Synthetic, written for this purpose, with an answer key per message. Never private chats.

| Story | Tests |
| --- | --- |
| Borrowed lantern | Owner and holder, transfer, loss, a tracker that omits an item |
| Two Marias | Aliases, spelling errors, a renamed card |
| The secret door | Witness, whisper, being told, a lie, a late discovery; plus a twin without the secret |
| Seven days | Deadlines, a flashback, vague dates |
| Forked road | Swipe, edit, branch, rollback, late answers |
| Long road | 1,000 and 5,000 messages, for speed and drift |

Each is written in the phase that first needs it. The first five exist in English and Brazilian Portuguese, with trackers and without them.

### Layers

| Layer | Content | Runs |
| --- | --- | --- |
| Deterministic | Pure functions; the state rebuilt from zero always equals the cached one; random sequences of edits and branches | Every change |
| Integration | Real database, simulated provider, backup, deletion, late and repeated answers | Every change |
| Android | The same suite on the WebAssembly database in Node, then speed and memory on the owner's phone | Each phase |
| Real stories | Fictional stories with a real provider, like the [phone test](../evidence/phone-long-story/2026-12-24.md) | Phases 3 and 4, each run approved by the owner |

Real runs state the model, the number of attempts and the failures. One run shows behavior, not a success rate. For phase 4, compare with and without the feature on the same stories, at least 20 replies per case and model, and have the replies judged by a person who does not know which is which.

### Metrics

| Metric | How it is measured | Initial target |
| --- | --- | --- |
| Factual fidelity | Correct values among those shown as confirmed; known changes captured | 95% correct; capture reported |
| Epistemic integrity | Relations supported by their source; leak rate against the twin story | 95% supported; fewer leaks than today |
| Temporal consistency | Order and deadlines against the answer key | No wrong order shown as confirmed |
| Inventory integrity | Two holders, items back after loss, items lost by omission | 0 without a conflict shown |
| Branch isolation | Markers from other branches, or from hidden and removed messages, in the state or the prompt | 0, always |
| Total tokens | Input and output per reply, memory included | No increase in phases 1 and 2; in phase 4, within the current facts share |
| Auxiliary requests | Per 100 replies, compared with today | No increase |
| Latency | Time added between sending and the request | 5 ms desktop, 50 ms phone |
| Rebuild | Full state of 5,000 messages, from zero | 1 s desktop, 5 s phone, never blocking a reply |
| Memory use | Growth of the process with 5,000 messages | 50 MB |

Targets are starting points, not measurements. Phase 1 replaces them with a baseline, and any change is recorded with its reason.

## Risks

| Risk | Response |
| --- | --- |
| Much building with little visible value | Phases 1 and 2 are small. The owner decides after each |
| The global write becomes slow on phones | Measure in phase 1. If needed, fix the repository as a separate task before phase 3 |
| Two shadow features confuse | Retire the old pilot after phase 1, if approved |
| Results depend on one preset or model | Test without trackers and with at least two models |

## Dependencies

- Phase 3 needs phase 2's measurements, and the entity list from phase 1 for names.
- Phase 4B needs phase 2 and step 4A.
- Phase 5 needs phases 1 and 3.
- No new package, service, vector database or migration of the schema in any phase.

## Rejected plans

- **Everything at once:** no way to tell which part helps or harms.
- **Prompts first, measurement later:** wrong state would reach stories unnoticed.
- **Inventory first:** its tracker is off by default, so it would start empty.
- **New trackers in the preset:** more tokens in every reply, and the preset must stay as it is.

## Decisions needed from the owner

| | Decision | Recommendation | Needed before |
| --- | --- | --- | --- |
| 1 | Extend path-scoped records, no separate event store | **Approved 2026-12-24** | Phase 1 |
| 2 | Start with entities, presence and relationships | **Approved 2026-12-24** | Phase 1 |
| 3 | Merges of names always confirmed by the owner, except identical ones | **Approved 2026-12-24** | Phase 1 |
| 4 | Retire the old Shadow pilot and catalog once covered | Yes, separately | After phase 1 |
| 5 | Empty "who knows it" means *not stated* | **Approved 2026-12-27** | Phase 2 |
| 6 | Version 4 records in schema 6 | Yes | Phase 3 |
| 7 | Test calls to a real provider, with a limit you set | 40 requests approved and used 2026-12-27; 36 more used on 2026-12-27 and 28 for the long story. More need a new yes | Phases 3 and 4 |
| 8 | Group chats as the first use in prompts, including T02 | Yes, opt-in | Phase 4 |
| 9 | Leaving out secrets nobody in the scene knows | Experiment only | Phase 4 |

T03 numbers would be shown as the model wrote them, with no formula of our own, unless the owner prefers otherwise.
