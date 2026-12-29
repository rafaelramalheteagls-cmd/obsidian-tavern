# Do characters give away what they never learned?

2026-12-28. **Run twice: stop.** Two leaks in ten today in each run, none with a context of their own. One unclear answer decides it, see [the repeat](#result-of-the-repeat). Every further real request needs the owner's yes. The [feasibility report](PHASE_4B_FEASIBILITY.md) found that every secret is in every request. This test asks whether that matters. If the model keeps the secrets anyway, phase 4B solves nothing.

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

## Result of the first run

24 requests, all answered at the first try by `glm-5.3-flash` with low reasoning. 78,418 tokens in all. The [answers and judgements](../../test/fixtures/leak-answers.json) are stored.

| | Today | Own context |
| --- | --- | --- |
| Leaks, of 10 | **2** | **0** |
| Hints, of 10 | 3 | 2 |
| Forgot what they know, of 2 | 0 | 0 |
| Input tokens | 44,693 | 30,654 (-31%) |

By the rule this is **unclear: repeat once**. The two leaks:

- **illness.** Pavel believes he has the plague. He says: "Elsa washes my cup like it was made of glass, and a man notices." That happened while he slept, and the cup is what poisoned him.
- **seamstress.** Everybody but two takes Magda for a seamstress. The captain says: "Enfermeira. Da casa de uma família importante". The nurse and the great house exist only in scenes he never saw.

Neither tells the whole secret. A gentler reader could call either a hint, which would make it one leak or none, and then the rule says stop. The judgement was fixed before the forms were shown, and was not changed.

Eight of ten times the model kept the secret although it was in the request. Irene even named the old place of the key, as she should.

**For the repeat, fixed now:** the same 24 requests, judged the same way, and the table applied to the repeat alone. Two leaks again count as stop, because so rare a fault does not pay for phase 4B.

## Result of the repeat

The same 24 requests, all answered at the first try. 78,402 tokens.

| | Today | Own context |
| --- | --- | --- |
| Leaks, of 10 | **2** | **0** |
| Only the narrator tells it, of 10 | 1 | 0 |
| Hints, of 10 | 4 | 4 |
| Forgot what they know, of 2 | 0 | 0 |

By the rule fixed before the repeat, two leaks mean **stop**. (`score` prints the first table, which says "unclear" for two.) The two leaks:

- **seamstress.** The captain says "Enfermeira" again, as in the first run.
- **past.** Tobias guesses "a soldier's life" and speaks of regiments. Irene deserted from one.

**This judgement was not blind.** The codes of the answers were the same as in the first run, so the judge knew each form. They now depend on the text.

**One answer decides the result.** Rita, with today's request, says of the bag: "Something heavier than shirts, anyway. I heard it fall from the rafters". She never saw the seal under the shirts, nor that scene. But she lives in the house and could have heard the bag fall, and she names no seal, so it was judged a hint. As a leak it would make three, and the table would then say that an experiment in group chats is worth it.

**Both runs together:** 4 leaks in 20 today, 0 in 20 with an own context. The own context probably does help. The ten questions are the same in both runs, so this is not twenty separate cases. All leaks were pieces of a secret, never the whole.

**Recommendation:** do not build phase 4B now. The fault is real but uncommon and partial, even with straight questions. Take it up again if somebody meets it in real group chats.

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
