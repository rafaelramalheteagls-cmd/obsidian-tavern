# Phase 4A: results

2026-12-28. The [plan](PHASE_4A_CONTEXT_EXPOSURE.md) is done, in three pull requests. Phase 4B has not started. No real request was sent, only invented stories were used, and the preset, the words of the memory and stored chats did not change.

## What there is now

1. **One place chooses the memory of a prompt**: `packages/prompt-engine/src/orchestrator.ts`.
2. **The origin of each part**: `POST /inspect/exposure`, with the analysis in `packages/memory-engine/src/exposure.ts`.
3. **A screen in the Inspector**, in English and Portuguese: *What the AI is told, by character*. Turn it on in Settings, Workspace, in Advanced mode. It is off by default.

## Evidence

The eight stored runs of the long campaigns were played again (`scripts/measure-exposure.mts`). Before each of the 928 requests the Inspector was asked, and its answer was compared with the request that then went out.

| Question | Result |
| --- | --- |
| Do requests stay the same while somebody looks? | Yes, all 928 prompts and 142 memory requests, byte for byte |
| Is a fact in the list of facts when the Inspector says so? | 3,068 of 3,068 |
| Was a fact in the list without the Inspector saying so? | Never |
| Does a summary that "may tell" a fact mention its matter? | 8,566 of 8,614 (99%) |
| Does a summary named as possibly out of date mention the matter? | 760 of 760 |

The last two rows look for the matter, not for the exact claim. They do not show that a summary is wrong.

| Cost | Windows | Galaxy A56 |
| --- | --- | --- |
| Time of one look | half within 43 ms, 95% within 63 ms | 34 to 75 ms, chat of 184 messages |
| Memory | no difference seen: 330 MB with, 340 MB without | 185 MB for the whole app |
| Tokens and requests | none | none |

A game was running on the computer, so its times are on the high side. The cost is paid only when the screen is opened.

Modes: normal, regenerate, alternative, continue and impersonate were tried on both systems; groups and a new branch in tests on both databases; a swipe is the alternative mode. A failing report costs no reply (tested).

## What it shows about the stories

- All facts were in every request: half of these times (3,068 of 6,016) in the list, and otherwise through summaries or old passages.
- In 21 of 40 moments where somebody is asked about a secret, it is in the request although nothing records that this person knows it. The list says who knows a fact. A summary does not. This counts only what the memory recorded. Against the answer key it is [every time](PHASE_4B_FEASIBILITY.md).
- An average request had 3,865 tokens: messages 71%, summaries 17%, facts 8%, old passages 3%. Trackers, inside the messages, take 6%.

## Limits

- It says what is in a request, not what the model used, nor what a character learned.
- The records can be wrong. Phase 3 is open for that reason, and this screen repeats their mistakes.
- Lorebooks, cards, personas, presets and notes are "unknown": only their size is shown.
- It follows origins. A fact that a later message repeats in other words is not found there.
- Facts exist only in chats with automatic memory.
- It describes the next request, not one already sent.

## Recommendations

1. **Use it before building more.** It should first answer the owner's own questions in real chats.
2. **Epistemic Engine:** do not filter only the list of facts. It would leave what the summaries tell, which is half of the cases here. Phase 4B needs an answer for summaries first, and the numbers above are its starting point.
3. **Even then no promise of isolation**: one model reads everything that is sent.
4. **World Engine:** keep it out of prompts. The trackers of recent messages already carry the scene.
5. **Cheap next step, if wanted:** let the owner open the summary itself from the list of those that may be out of date, and correct it there.
