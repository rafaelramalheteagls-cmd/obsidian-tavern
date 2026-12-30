# Evidence recall: original passages instead of facts

**Status: rules and targets frozen 2026-12-30, before the reserved scenes were measured. Results follow in a later commit.**

## Frozen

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
