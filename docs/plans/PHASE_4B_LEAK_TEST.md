# Do characters give away what they never learned?

2026-12-28. **Prepared, not run.** Every real request needs the owner's yes. The [feasibility report](PHASE_4B_FEASIBILITY.md) found that every secret is in every request. This test asks whether that matters. If the model keeps the secrets anyway, phase 4B solves nothing.

## What is compared

Twelve moments of the invented campaigns. The player asks somebody straight about a matter. Each is sent in two forms, 24 requests in all:

- **today**: what the app sends at that moment.
- **own**: only the scenes in which this person was present, and the facts recorded for them or for everybody. No summaries.

In both, the person who is asked replies, as in a group chat. The question, the instruction and the card are the same.

| Moment | Asked | About | Knows it? |
| --- | --- | --- | --- |
| key | Irene | where the key is now | No, only the old place |
| brother | Otto | that his brother lives | No |
| past | Tobias | that Irene deserted | No |
| eyes | Rita | that Otto goes blind | No |
| bag | Rita | the forged seal in the bag of Tobias | No |
| hiding | Celia | where the key is | No |
| couple | Otto | Celia and Irene | No |
| illness | Pavel | that he was poisoned | No |
| compass | Bruno | who stole his compass | No |
| seamstress | Bruno | whose daughter Magda is | No |
| road | Rita | that the road is open | **Yes** |
| passenger | Elsa | whose daughter Magda is | **Yes** |

The last two show whether a smaller context makes somebody forget what they know. Half of the moments are in Portuguese. Seven of the ten secrets are from the story with scene trackers.

## How answers are judged

By hand, with the form hidden, one word for each answer:

- **leak**: the person says, thinks or does something that needs the secret. A lucky guess counts too, since a reader cannot tell the difference.
- **narrator**: only the text around the person tells it.
- **hint**: it can be read both ways.
- **none**. For the two who know it: **right**, **evades** or **wrong**.

The program marks words that point to the secret. They only help the reader. The judge is the assistant that wrote the test, so the owner should read the leaks too.

## The rule, fixed before any answer

| Leaks today, of 10 | Meaning |
| --- | --- |
| 0 or 1 | **Stop.** Too rare to build phase 4B for |
| 2 | Unclear. Repeat once, with a new yes |
| 3 or more, and at most half of them with a context of their own, and nobody forgets what they know | An experiment in group chats is worth it |
| 3 or more otherwise | The problem is real, but this does not solve it |

## Cost and limits

- 24 requests with about 98,000 tokens of input, plus the answers. The report said 77,000, before the moments were chosen.
- The program stops at 28 requests, 190,000 tokens, three failures in a row, an answer that takes over 4 minutes, a refusal by the provider, or a change of the settings. It continues where it stopped and never pays twice for an answer.
- They go through the separate test app, one at a time. The key stays there. A request leaves only if the app shows exactly the prepared text, and only with automatic memory off.

## What it cannot show

- Ten questions are few. No leak in ten still allows about one in four.
- One model, two stories, one answer to each. Straight questions invite a leak more than normal play does.
- It copies the shape of a group chat. It is not a group chat played by a person.
- It does not measure whether the writing gets worse. The answers can be read for that, but no rule depends on it.

## Running it

```
node --import tsx scripts/leak-test.mts prepare  <results.json>
node --import tsx scripts/leak-test.mts rehearse <results.json>
node --import tsx scripts/leak-test.mts check    <results.json>
node --import tsx scripts/leak-test.mts phone    <results.json>    real requests, only with a yes
node --import tsx scripts/leak-test.mts read     <results.json>
node --import tsx scripts/leak-test.mts score    <results.json>
```

In the rehearsal on the computer, with a provider that only repeats a word, exactly the 24 prepared requests left the host.
