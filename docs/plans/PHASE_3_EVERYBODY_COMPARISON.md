# When may the memory write "all"? Present and new words compared

Protocol, fixed and committed before the first request. The owner authorized up to 40 real requests on 2026-12-28: 32 planned and at most 8 repeats. The results are added below afterwards.

## What is compared

One sentence of the memory instructions. Everything else in the request is the same.

- **Present:** 'Who knows it: "all" only when nobody would hide it.'
- **New:** 'Who knows it: "all" only when it was said or done in public, or any stranger in that place would know it. Otherwise write every person who was there and noticed it, or was told. If you are not sure, write the names.'

## Material

Two invented stories, each in English and Portuguese with the same key ([source](../../test/fixtures/everybody-stories.ts)), in two passages of 8 messages and 6,900 to 8,500 characters. The proposal said about 10,000. No text comes from a real chat, a card or the Universal preset.

| What the brief asks for | In the stories |
| --- | --- |
| Secret revealed later | The compass found at the bonfire, the contract with Valmor. Told to one more person: reading, the rope, the watch |
| Rumors | The keeper and his wife, the duchess without money |
| Lies | The boat "in repair", the rope "gnawed by rats" |
| Absent witnesses | Teo when the lantern moves. Nina under the table and Iara on the balcony are present without being noticed |
| What one person knows | The hidden compass, the pawned watch |
| Private, but nobody calls it secret | Reading, the contract, the engagement |
| Public | Tax, pier, premiere, arm, roof |

2 versions × 2 stories × 2 languages × 2 runs × 2 passages = 32. The second passage continues from what the same version wrote for the first, as in the app. The order of the versions alternates.

## Same conditions

One model and one connection, with low reasoning effort. The settings are compared at every request, and a change stops the run. The app shows the exact request before it is sent, and it must be identical to the intended one. It runs in a separate test app on the phone without any chat of the owner, who types the key.

## Measures, in total and for each language

- **Precision** and **coverage** of the people who know a private matter; **exposed** people, listed wrongly or by "all"; **omitted** people, apart for wrong names, nobody named, and no present fact.
- **Reached:** people who do not know a matter and would get it without a note. Our reader turns a secret for "all" into *not stated*, which reaches everybody just the same, so both count.
- **Less exposure by leaving things out?** Private matters without a present fact are counted, and each private matter is followed from one version to the other.
- **Preserved:** matters with their present text in the facts, and in the summary; public matters wrongly given to a few; lies and rumors recorded as true.
- **Cost:** tokens as the provider reports them, latency, failures and requests.

## Rule

The new words are proposed for the app only if all of this is true. Otherwise the present ones stay.

1. Private matters reach fewer people who do not know them, in total and in each run, and not more in either language.
2. Not more private matters are missing or without names.
3. Coverage is at most 2 points lower in total, and 5 in each language.
4. Public matters are not restricted more often.
5. Facts and summaries keep as much, at most 2 points less, and nothing more is untrue.

## Stops

A refused key, quota or rate limit; 3 failures in a row; an answer of more than 4 minutes; more than 300,000 tokens; changed settings; 40 requests or 8 repeats. Hidden retries of the app count as requests.

## After the answers

The lists are read by hand without knowing the version. Only the words that tell which matter a fact is about may be corrected, for both versions at once and with a note here. Who knows what may not change.

Even a good result does not finish phase 3: that needs long stories.
