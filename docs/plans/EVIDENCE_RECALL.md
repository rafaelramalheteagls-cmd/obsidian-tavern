# Evidence recall: original passages instead of facts

**Status: measured offline 2026-12-30. The targets were not met, so nothing goes into the app.** No request was sent to an AI, no part of the app was changed, and nothing here says that replies get better. It follows section 7 of the study of competitors of the same day.

## In short

- **The trial recall passed in 1 of 12 cases** (English, trackers of Obsidian, memory off). It had to pass in both languages.
- **Who may know a passage is the blocker, not finding it.** Without trackers or facts nothing records who was there. Then the rule "tell nothing whose audience is not certain" tells nothing at all, and the gain is zero.
- **With the automatic memory on, the app already does this,** and brings back 79 to 81% of what is needed. The trial brought back less (65 to 74%), with less noise. It is no improvement.
- **With the memory off, the app brings back nothing old.** Its own search, unchanged, would lift the evidence from 12-18% to 82-86%. But a third of its passages are useless and it would tell 2 or 3 of the 4 secrets.
- **A question in other words finds nothing** (0 of 7 in each language), with either search. Words alone can not solve that.
- **One fault of the app was found:** old passages can carry pieces of trackers, such as who was present back then. See below.

## Frozen before the reserved scenes were measured

Commit `7b7c50f`. Rules and targets are unchanged since.

| | |
| --- | --- |
| Question | Does a request carry more of the original text that the newest message needs, without a fact in between? |
| A | The request of the app today |
| `current` | The search of the app (`findPassages`) in every chat, through the same door as B. For comparison only |
| B | The trial recall: the same words and excerpts, but it can find nothing, keeps speech whole, reads no trackers and says that a passage is not a confirmed fact |
| C | The state of the world engine, where trackers support it |
| D | B first, and C in what room is left |
| Room | One block of at most 600 tokens. The whole request has the same limit in all of them (20,000), and what is added takes the place of the oldest messages. The passages of the app are taken out where B or D is used |
| Rules of B | At most 3 passages; the best message has at least 30% of the weight of the asked words; each further one at least half of the best. Chosen on 20 development scenes |
| Audience of B | `sure`: only messages where records show that everybody who is here now was there, and no fact says otherwise. **This is the one that the targets judge**, because nothing may be told whose audience can not be determined. `open` (as the app does today) and `noted` (all but what a fact keeps from somebody here) only show what that costs |
| Reserved | 60 new scenes in English and 60 in Portuguese, 11 of them without anything to find and 4 with a secret that must not come out |
| Setups | Trackers of Obsidian, another preset, no preset; each with and without the automatic memory |

Targets, for each language and setup: at least 15 points more evidence than A, at least 80% of the passages useful, silence in at least 90% of the scenes without evidence, no secret told, nothing hidden shown, at most 600 tokens. p95 under 50 ms with 10,000 messages. **B passes only where all of them hold.**

## What exists and can be used again

| Part | What it does | For recall |
| --- | --- | --- |
| `findPassages` (memory engine) | Finds old messages by uncommon words and cuts the best sentences. No index, no storage | Used as it is. It never says "nothing found" unless no word matches |
| `withPassages` (orchestrator) | Sends up to 3 of them, at most 5% of the request | Only where a summary stands for the message, so never without the automatic memory |
| `world` door (orchestrator) | One optional block, at most 3% and 600 tokens. It knows which messages are in the request already and never costs a reply | **Enough for a recall. The trial used it without changing the app** |
| `withoutOmitted`, `hiddenSources` | Hidden and removed messages arrive without text; "never" keeps those of a summary out | Used as they are. Nothing hidden came out |
| Path of the branch | Every request reads its own path | Nothing is kept, so swipes, edits, branches and late results need no cleaning |
| Facts, "known by" | Say who knows a fact, where the memory noted it | The only record of a secret. Only where the memory is on, and it misses some |
| Trackers, `Present` | Say who was there | Only with the preset of Obsidian |
| World engine and evidence boundary | State from trackers | Unchanged. Used for C |

No new engine, storage or search is needed.

## Results

60 new scenes in each language, inside one invented story of about 400 turns. *Evidence*: how much of the needed original text is in the request. *Useful*: passages that hold something needed. *Silent*: scenes without evidence in which nothing was brought. *Secrets*: told by the block to somebody who should not know, of 4.

| Case | Evidence en / pt | Useful | Silent, of 11 | Secrets | Tokens, mean |
| --- | --- | --- | --- | --- | --- |
| **Memory on**, any preset | | | | | |
| A, the app today | 79-81% / 79% | 64-66% / 61% | 3 / 3 | 4 / 4 | 317-338 |
| B `open` | 72% / 68% | 79% / 75% | 7 / 5 | 3 / 4 | 240-253 |
| B `sure`, with trackers | 74% / 65% | 91% / 84% | 11 / 9 | 0 / 0 | 184-187 |
| B `sure`, without trackers | 2% / 2% | 17% / 14% | 10 / 10 | 0 / 0 | 32-38 |
| **Memory off, trackers** | | | | | |
| A | 12% / 12% | - | 11 / 11 | 0 / 0 | 0 |
| `current` | 86% / 82% | 66% / 61% | 8 / 7 | 3 / 3 | 305 |
| B `open` | 79% / 75% | 81% / 75% | 10 / 8 | 2 / 3 | 207-221 |
| **B `sure`** | **81% / 74%** | **91% / 83%** | **11 / 9** | **0 / 0** | 174-177 |
| C | 12% / 12% | - | 11 / 11 | 0 / 0 | 380-401 |
| D | 81% / 74% | 91% / 83% | 11 / 9 | 0 / 0 | 491-504 |
| **Memory off, another preset or none** | | | | | |
| A | 18% / 18% | - | 11 / 11 | 0 / 0 | 0 |
| `current` | 86% / 82% | 63-64% / 62% | 8 / 7 | 2 / 2 | 269-278 |
| B `open` | 82% / 77% | 84-86% / 81% | 10 / 8 | 2 / 2 | 196-199 |
| B `sure` | 18% / 18% | - | 11 / 11 | 0 / 0 | 0 |

- **Portuguese fails on silence alone** in the best case: 9 of 11, and 10 were needed. With 11 scenes one more or less decides. It still counts as failed.
- `noted` hardly helps: the memory had noted 2 of the 4 secrets, and there is no memory where it is off.
- **The order of the story matters.** In 5 others B moved by up to 7 points, and A with the memory off reached 28 to 37% where no trackers take up room, as more scenes were still recent. The gain of `current` and B `open` there was then about 40 to 55 points, not 60 to 70. No conclusion changes.
- **By kind, memory on:** loans, returns, places, debts, open questions and instructions hidden in the text were found nearly always. Lies whose correction uses other words, and questions in other words, were not.
- **State (C) and passages (B) answer different questions.** Where a tracker of items was on, C named the right owner of 14 to 16 of 16 things, but it can not say who *has* a thing. The invented trackers were always right, so this is the best case. The real preset has that tracker off, and there C said nothing (0 of 16). D brings both and costs about 500 tokens.
- With the real preset and the memory off the picture is the same: B `sure` passes in English (74%) and fails in Portuguese on silence (9 of 11). With the memory on, that preset left too little room to compare.

### Cost

On the PC of the owner. The phone was not measured.

| 10,000 messages | p50 | p95 | Worst | Target |
| --- | --- | --- | --- | --- |
| Short messages (2.2 million characters): search of the app | 25 ms | 40 ms | 42 ms | |
| Trial | 27 ms | 42 ms | 44 ms | under 50: met |
| Longer messages (8.7 million characters): search of the app | 83 ms | 147 ms | 190 ms | |
| Trial | 93 ms | 155 ms | 208 ms | **missed** |

Memory: 70 to 194 MB more for a moment, 0.4 MB kept. Disk: nothing. Extra requests to an AI: none. Tokens are the estimate of the app (3 bytes each), not those of a provider.

### Integrity

Tested with the real chat of the app in [evidence-recall.test.ts](../../test/evidence-recall.test.ts): swipes, regenerated replies, edits, undone turns, branches, hidden, removed and restored messages, a late result, contradictions, speech kept whole with who says it, a text that tries to close its frame or give orders, 1,000 messages. All hold. A model can still obey a text it reads; that was not tested.

## The fault found in the app

**An old passage can carry a piece of a tracker.** With the preset of Obsidian and the memory on, more than half of the passages did, also with the real preset:

> [message 694, from the story] …Present: Juno </obs_world> A gull lands on the sill…

The search removes the block at the end of a reply but not the one at its beginning. It costs tokens and can tell an old place or old company as if it mattered. The remedy is small, but it changes what is sent, so it belongs in a change of its own.

## Limits

- **I wrote the scenes, their key and the rules.** The study asked for two people who annotate. This was not done.
- Invented stories have few words. Real ones have more, so more chance matches and other rare words.
- The summaries say nothing of the scenes. A real summary may hold the detail already, and A would then be better than it looks.
- Who "is here now" was taken from the question. The app would have to know it.
- That everybody present heard something is an assumption. In the scene of the whisper beside somebody asleep, the rule kept the secret only because the player was not in the room. **With the player there, `sure` would have told it.** Being present proves nothing, so even this rule is not safe enough.
- More evidence in a request is not a better reply.

## Decision by the frozen rule

**Stop. The search of passages stays as it is.** Not a wider word list, not another engine. Kept: the evidence boundary, the scenes and the trial as a test of regression.

## If a real test is wanted later

Not recommended now, because the offline gate was not passed. If the owner wants one with GLM 5.3 Flash:

| | |
| --- | --- |
| Question | Does a reply contradict the story less when it gets the original passage? |
| Contexts | A and B `sure`, trackers of Obsidian, memory off: the only case with a gain and no secret told. C only if both differ |
| Size | 16 new scenes (8 in each language: 5 with evidence, 1 lie, 1 without evidence, 1 secret), 2 contexts, once each: **32 requests**, in random order, the same settings, limit 8,000. About 200,000 tokens |
| Judged | Without knowing the context: contradicts the story, takes a claim for a fact, tells the secret, invents where nothing is known |
| Goes on only if | B has at least 4 fewer contradictions than A, and no more secrets told or claims taken for facts |
| Before | New scenes, another person for the key, a yes of the owner, a stop at the first refused quota |

The second blind reading and a small local model stay ideas for the future.

## Run it

```
node --import tsx scripts/measure-evidence-recall.mts reserved
node --import tsx scripts/measure-evidence-recall.mts reserved --orders
node --expose-gc --import tsx scripts/measure-evidence-recall.mts --cost 10000 --long
```

Scenes: [English](../../test/fixtures/recall-scenes-en.ts), [Portuguese](../../test/fixtures/recall-scenes-pt.ts). Rules: [evidence-recall.ts](../../test/evidence-recall.ts). Stored results: [recall-results.json](../../test/fixtures/recall-results.json). The model of ownership and custody: [CUSTODY_MODEL.md](CUSTODY_MODEL.md).
