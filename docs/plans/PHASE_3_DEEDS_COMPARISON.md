# Phase 3: words against three repeated mistakes

Status: ended by the owner after the first part (2026-12-28), no words proven. The other 64 requests are not sent. The app's instructions are unchanged. Every real request needs the owner's yes.

[Both long runs](PHASE_3_LONG_CAMPAIGNS.md) repeated three mistakes of the model. This compares the present instructions with new words, which exist only in [deeds.ts](../../test/deeds.ts).

| Mistake | In the long runs | New words |
|---|---|---|
| A deed is given to the wrong person or place in a summary | 4 summaries | Say who gave, lent or paid what to whom; check each deed before naming; leave out a deed rather than misplace it. For passages and chapters |
| Somebody is missing among those who know their own secret | Tobias and his seal, 4 of 4 lodge stories | The person whose own secret it is belongs there, unless the passage shows that they do not know it |
| A fact is ended although a new state lasts | The rebuilt bridge, 4 of 4 | Write CHANGE with the new state instead of END. "A damage repaired" is no longer an example of END |

The rest of each request is identical, which a test checks. The review instruction is not compared.

## Material

- **Known requests:** the 8 exact requests whose answers had a mistake: 4 about deeds (2 passages, a chapter of each language), 2 about the seal, 2 about the bridge. They are made again by playing the campaigns with their stored answers. Each is asked 4 times with each version: 64 requests.
- **New stories:** 2 stories (a mill, a travelling company), each in English and Portuguese with the same key: 34 deeds, and secrets whose owner knows or does not know them. The new words were not made from them. Three passages and their chapter, once with each version, each version going on from its own memory: 32 requests.

Both versions are asked fresh, alternating which goes first. The known requests were chosen because they failed once, so only the difference between the versions counts, not the old answers.

## Budget and stops

| Part | Requests | Tokens, estimated |
|---|---|---|
| First: known requests, 2 times | 32 | about 100,000 |
| Rest | 64 | about 170,000 |
| **All** | **96** | **about 270,000** |

- Hard limits: 110 requests with repeats, 400,000 tokens. Each request is repeated at most once.
- It stops on a quota, permission, key or address error, changed settings, an answer over 4 minutes, or 3 failures in a row.
- **After the first 32:** it goes on only when the present words made at least one of the three mistakes in 2 or more of their answers, and the new words did not make every one of them as often or more often. Otherwise it ends there and nothing is proposed.

## Measure

- **Deeds:** every summary is read by hand without its version, and wrong deeds are written down before the versions are shown. A program marks likely ones first. It finds the four known mistakes in the stored answers. It only helps: a mistake it does not know is found by reading alone.
- **Owner of the secret, new state:** by program, from the facts in the answer.
- **New stories:** deeds told, wrong deeds, people listed rightly, wrongly or not at all, and how many facts there are at the end.

## Rule, fixed beforehand

The three mistakes are judged apart. For each, all of these:

1. The present words make it in at least 4 answers (of 16 about deeds, 8 about the seal, 8 about the bridge). Otherwise it is too rare to judge.
2. The new words make it in at least 4 answers fewer, and in at most half as many.
3. For deeds: not more wrong deeds in the new stories. For the seal: better coverage in the new stories, or full.

And for any of them, no harm in the new stories:

- deeds told at most 5 points less;
- not more people exposed, precision at most 2 points lower;
- coverage at most 2 points lower;
- at most 1 fact more per story.

Words that pass are proposed to the owner, not put into the app. When only some pass, the instruction would be one that was never tried, so it needs a short run of its own first.

## Limits

- One model, one setting, 8 known requests. A pass means fewer of these mistakes there, not none.
- No new story has something that is repaired. The third mistake is measured only with the bridge, and harm by the number of facts.
- The review after each passage may still end a repaired matter: its instruction names it as a reason.
- A pass does not finish Phase 3. The rule of the long campaigns still has to be met by a run with the new words.

## Running it

```powershell
node --import tsx scripts/compare-deeds.mts dry dist/deeds-dry.json
```

`dry` answers from the key and sends nothing. `check` prepares the requests in the test app and sends nothing. `phone <file> first` and `phone <file> all` send real requests. `read` shows the answers without their version, `score` applies the rule.

## First part, 2026-12-28

32 requests, 100,060 tokens, no failure and no repeat. glm-5.3-flash, low reasoning. Answers with the mistake:

| Mistake | Present words | New words |
|---|---|---|
| Deed given to the wrong person or place | 4 of 8 | 2 of 8 |
| Tobias missing at his own seal | 4 of 4 | 4 of 4 |
| Rebuilt bridge ended without a new fact | 3 of 4 | 2 of 4 |

- **Deeds:** all four answers about the hut (passage 64) are wrong with either version. They put the snow on the roof, a work at the lodge, on the hut of the message before it. Two also let Duarte sleep there. The message itself says only "the roof", so the story invites it. The difference comes from two single answers with the present words: Rita strikes out the name, and "both" decide what only Elsa decided. The mistake about the lender did not come back with either version.
- **Seal:** the new words changed nothing. Several answers write the fact as what Duarte and Irene saw, which Tobias indeed does not know. The secret (the seal is forged) and its discovery (they know) are one fact there. More words about the owner do not separate them.
- **Bridge:** in English the new words were followed 2 of 2 times, the present ones 1 of 2. In Portuguese every answer ends the fact, with either version.

The 16 summaries about deeds were read against their source and judged before the versions were shown. The summaries of the seal and bridge requests were not read by hand; those two are measured by program, and their fact lines were looked at afterwards. Answers and judgement: `test/fixtures/deeds-answers.json` and `deeds-answers.judged.json`.

**The condition to go on is met:** the present words make the mistakes, and the new ones make two of them less often. But the rule could then only be passed as follows:

- seal: all 4 remaining answers with the new words would have to be right, after 0 of 4;
- bridge: the present words would have to fail at least 3 times more often than the new ones in the 4 remaining answers of each, though the new ones failed 2 of 2 times in Portuguese;
- deeds: a lead of at least 2 more answers, as large as the first one.

At best the words about deeds pass alone, and those need a run of their own anyway. So the owner ended this comparison here, with nothing proposed.
