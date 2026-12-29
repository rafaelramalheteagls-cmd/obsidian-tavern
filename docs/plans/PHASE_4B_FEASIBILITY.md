# Phase 4B: is filtering by character worth it?

2026-12-28. A measurement, not a plan. Phase 4B has not started, the app was not changed, and no filtered request was sent to anybody. No real request was made.

**Answer:** filtering facts, or facts and old passages, removes nothing (0%). Treating the summaries too removes about half. Only a separate context for each character removes most of it, and only where the story has scene trackers. That one deserves an experiment, **only in group chats**, and only after a small test shows that models really give away what they are sent.

## Review of phase 4A (PRs 204 to 206)

Made by the same assistant that wrote the code, so it is **not independent**.

| Checked | Result |
| --- | --- |
| CI | All 6 jobs passed on each pull request, and again on `main` after the merge |
| Requests unchanged | The 928 prompts and 142 memory requests of the campaigns are the recorded ones, byte for byte, also with the Inspector asked before each |
| Nothing stored, no reply changed | It works on a copy of the story. Tests compare the whole database and later requests |
| Branches and chats | A fact of a branch or of another chat is in no other report (new test) |
| Characters | Only the cards differ between speakers. Everything else goes to whoever answers (new test) |
| `exact`, `probable`, `unknown` | Correct in the code. Not all of it was protected by tests |

Ten faults were put into the code on purpose, one at a time. The tests noticed six. **No fault was found in the merged code**, but four rules had no test: an altered message is only probable, a chat that moved on gives no report, and facts or memory that did not fit are not called sent. New tests cover them, and all ten are noticed now.

`exact` means that the origin is certain. It does not mean that the memory understood the message.

## How it was measured

The eight stored runs of the long campaigns: two invented stories, each in two languages and played twice, with 928 requests. Their answer key says who knows each secret after every turn. So exposure is measured against the truth of the story, not against the records of the memory. The filters see only what the app has: records, origins and trackers.

One case is one request, one character other than the player's, and one secret this character never learned: 16,028 cases. They are not independent of each other, since the same secret stays for many turns. Read the shares as sizes, not as statistics.

| Word | Meaning |
| --- | --- |
| Proven | The message that tells it, a quotation of it, or the fact itself is in the request |
| Probable | A sentence of a summary names the matter and its state. Of 45 sentences read by hand, 44 told the secret and one was doubtful |
| Unknown | The app has no record of what the text reveals |

## What is exposed today

**Every secret reaches every request, for every character.** This is by design: one request serves the narrator and all characters. In 77% of the cases it is proven, in the others probable. A second search, by distinct words for six secrets, agrees. It missed 30 of 2,372, all one sentence that told the secret in other words.

| Part of the request | Tells the secret | It is the only part that does | Kind |
| --- | --- | --- | --- |
| Recent messages | 50% | 28% | proven |
| Summaries and chapters | 72% | 23% | probable |
| List of facts | 38% | **0%** | proven |
| Old passages | 1% | 0% | proven |
| Trackers of place and people present | 0% | 0% | proven |
| Relationship and other Nexus trackers | not in these stories; they go along with recent messages | | proven by a test |
| Lorebooks, cards, persona, preset, notes, manual memory | not in these stories; they go to whoever answers | | unknown |

- **Repetition:** 52% of the matters told in a request are in two parts or more. Units that tell a matter again take 22% of the counted tokens.
- **Versions:** 29% of the matters are told in states that differ, such as a key under the altar and later in the clock. The present state was always there too. The Inspector warns of a possibly outdated summary in 37% of the requests.
- **Blind spots of the records:** in 25% of the cases the memory has no fact about the secret yet, and in 3% it says that everybody or this character knows it. A filter can do nothing there.

When a character is asked about a secret they do not know, it was in the request 40 of 40 times. The [results of phase 4A](PHASE_4A_RESULTS.md) said 21 of 40. That count used other moments and only what the memory had recorded, so it was too low.

## What each strategy would change

| Strategy | Secrets still told | When asked | What the character knows, but loses | Tokens |
| --- | --- | --- | --- | --- |
| Today | 100% | 40 of 40 | 0% | 3,840 |
| A. Without unknown facts | **100%** | 40 of 40 | 0% | −3% |
| B. A, and without passages | **100%** | 40 of 40 | 0% | −3% |
| C1. B, and without whole summaries that cover one | 51% | 30 of 40 | **23%** | −19% |
| C2. B, and without sentences of summaries that resemble one | 54% | 30 of 40 | 3% | −10% |
| D. A context for each character | **32%** | 11 of 40 | 10% | −33% per character |

With perfect records the results are nearly the same (100, 100, 50, 54 and 31%). **Better memory would not save A, B or C.** What limits them is that the recent messages stay.

**C2 depends on a guess.** Nothing records which sentence tells which fact, so it compares words. A looser or stricter comparison leaves 52 to 63% and loses 2 to 11%. It takes away about 40% of the summary text.

**D depends on trackers.** It keeps the scenes where the character was listed as present, and the facts recorded for them or for everybody, without summaries:

| Story | Secrets still told | When asked | Lost |
| --- | --- | --- | --- |
| With a tracker of who is present | **3%** | 0 of 20 | 13% |
| Without trackers | 54% | 11 of 20 | 7% |

The rest in the first story are remarks of the narrator in a scene, such as "It is a lie".

Leaving the narrator with everything has a price: D is one more request for each character, about 2,600 tokens and the wait for it. Putting the projection inside the narrator's own request costs nothing extra, but then removes nothing.

### Risk for the story

- In 92% of the scenes with two or more characters, one knows a secret that another there does not. One filter cannot serve both.
- With A to C in a chat with a narrator, what is hidden from a character is hidden from the narrator too. They could contradict it or forget it.
- D loses a tenth of what the character should know, and the tone and order of events that summaries carry.
- Good writing was not measured. Only real replies can show it.

### What stays undetermined

- **Whether models give these secrets away.** Being in a request is not a leak. The list of facts already says who knows each one, and this may be enough.
- What lorebooks, cards, personas, presets, notes and manual memory reveal.
- Real trackers. These stories list everybody present without a mistake. Real replies do not: only 20 of 45 passed the strict parser, and some listed people who were not there.
- Real chats, other models, and stories unlike these two.

## Recommendation

| Strategy | Advice |
| --- | --- |
| A, B | **Do not build.** They change nothing |
| C | **Do not build now.** Half stays, it guesses, and the narrator loses part of the story |
| D in a chat with a narrator | **Do not build.** It needs more requests for each reply |
| D in group chats | **The only candidate.** There each character already has a request of their own, so it adds none and makes each smaller |

Before any code of phase 4B:

1. **Test whether there is a problem.** Send the moments where somebody is asked about a secret as they are today and as D would send them, and count the replies that give it away. 12 moments in both forms are 24 requests, about 77,000 tokens plus the replies. This needs the owner's yes. [Run twice](PHASE_4B_LEAK_TEST.md): 2 leaks in 10 today each time, 0 with a separate context. Its rule says stop, with one unclear answer.
2. **Stop if today's requests rarely give anything away.** Then phase 4B solves nothing that a player would notice.
3. If they do, and D helps, build D as an option for group chats: off by default, only with trackers, and with today's request wherever the list of who is present cannot be read.
4. Until then the Inspector is enough to answer "why did they know that?".

## Repeating it

```
node --import tsx scripts/capture-exposure.mts <folder outside the repository>
node --import tsx scripts/exposure-baseline.mts <folder>
node --import tsx scripts/exposure-baseline.mts <folder> 45
```

The first plays the stored answers and stops if any request differs from the record. The last prints sentences of summaries to read by hand. Each takes about a minute.
