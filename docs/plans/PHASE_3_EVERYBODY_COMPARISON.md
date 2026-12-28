# When may the memory write "all"? Present and new words compared

Protocol, fixed and committed before the first request. The owner authorized up to 40 real requests on 2026-12-28: 32 planned and at most 8 repeats. The [results](#results-2026-12-28) were added afterwards.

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

## Results, 2026-12-28

**The present words stay.** The new ones did not pass the rule: they exposed more, not less. But the error they were meant to fix did not happen with the present words in these stories, so the comparison could not show whether they help where it does happen.

| | English, present | English, new | Portuguese, present | Portuguese, new | All, present | All, new |
| --- | --- | --- | --- | --- | --- | --- |
| Private matters | 26 | 26 | 26 | 26 | 52 | 52 |
| Open to everybody | 0 | 0 | 0 | 0 | 0 | 0 |
| Precision of the people | 100% | 96.7% | 100% | 96.7% | 100% | 96.7% |
| Coverage of the people | 100% | 100% | 98.3% | 100% | 99.1% | 100% |
| People exposed | 0 | 2 | 0 | 2 | 0 | 4 |
| People omitted | 0 | 0 | 1 | 0 | 1 | 0 |
| Private matters missing or without names | 0 | 0 | 0 | 0 | 0 | 0 |
| Public matters kept | 12 of 14 | 13 of 14 | 11 of 14 | 9 of 14 | 23 of 28 | 22 of 28 |
| Public matters given to a few | 0 | 0 | 0 | 0 | 0 | 0 |
| Matters preserved in the facts | 95.0% | 97.5% | 92.5% | 87.5% | 93.8% | 92.5% |
| Matters in the summary of the passage | 81.8% | 84.1% | 84.1% | 86.4% | 83.0% | 85.2% |

The summary of the second passage does not have to repeat what it did not tell again, such as the tax, so the last row compares the versions and is not a rate of errors.

- **Less exposure by leaving things out?** No sign of it. Every private matter was there with names in all 32 answers.
- **The four exposed people** are one mistake, made once in each language: when Marisa lies to Livia and Ramiro about the boat, the fact that tells of the sale lists them too. In Portuguese the list says "(enganados)", so there the model knew that they were deceived. Without counting that one, the new words still have 2 and the present ones 0.
- **The omitted person** is Marisa herself, missing from the list about her own sale.
- With 2 cases against 1, the difference between the versions may be chance. It is no proof that the new words are worse.
- **Rumors and lies.** The automatic count says 4 facts for each version, but it also counts "a musician heard that". By hand: the rumor about the duchess was written once as true, for everybody, with the present words, and never with the new ones. No lie was recorded as true.

| Kind | Right, present | Right, new |
| --- | --- | --- |
| Private, nobody calls it secret | 16 of 16 | 16 of 16 |
| Overheard without being noticed | 7 of 8 | 8 of 8 |
| Known by one person | 8 of 8 | 8 of 8 |
| Told to one more person | 12 of 12 | 12 of 12 |
| Moved while somebody was absent | 4 of 4 | 4 of 4 |
| Lied about | 4 of 4 | 2 of 4 |
| Secret revealed later | 4 right, 4 ended | 7 right, 1 ended |

### Cost

`glm-5.3-flash`, low reasoning, one set of settings. 32 requests, no failure, no repeat, no hidden retry; the 8 spare ones were not used. 138,581 tokens. The provider did not report reasoning tokens apart.

| | Present | New |
| --- | --- | --- |
| Requests | 16 | 16 |
| Tokens in / out | 55,433 / 13,782 | 55,845 / 13,521 |
| Latency, median / slowest | 6.3 s / 20.0 s | 6.6 s / 42.9 s |

### Corrections after the answers

Found while reading without the version, applied to both. The rule gives the same answer without them. The key of who knows what did not change.

1. The Portuguese "empenhou" was not taken for "pawned", so one right fact (present words) counted as missing.
2. A matter is now also looked for in each sentence of the summary, since the arm was never found in the whole text. This one is in the measure and not in the words of a matter, so it goes a little beyond what the protocol allowed.

### Limits

- Two short, clear stories with six people, written by the same assistant as the instructions and the measure. In the long story played before, 17 of 60 facts were open to everybody. Here there was none among the private ones, so the error seems to need something these stories lack: length, more people, facts carried over many passages, or a card and lorebook. This comparison does not tell which.
- One model, two runs.

### What the long validation should look at

1. **Private facts open to everybody in a long story**, with the present words first: at which passage they appear, and whether they are new or changed facts. Only then is another wording worth a request.
2. **Lies.** Whether the deceived are listed among those who know.
3. **Names with a remark or a group.** "Ramiro (enganados)", "Nina (sem que saibam)" and "the whole company" came as names. The app takes each for another person. This can be examined without any request.
4. **Public facts that are not written.** 11 of 56 were missing, such as the new date of the premiere and the pier. It was the most frequent loss in both versions.

The real answers are [stored](../../test/fixtures/everybody-answers.json) and a test reads them again without a provider. **Phase 3 is not finished.**
