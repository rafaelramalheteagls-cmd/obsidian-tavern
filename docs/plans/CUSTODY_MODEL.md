# Who owns it, who has it: a proposal

**Status: proposal, 2026-12-30. Nothing is built, stored or changed.** It extends the internal contract of the [evidence boundary](../architecture/EVIDENCE_BOUNDARY.md) and the version 4 records that the owner [approved as a concept](PHASE_5_VERSION_4_REVIEW.md) and put off.

## The gap

The engine knows one relation between a person and a thing: `owner`. A loan therefore has only two readings, and both are wrong: the thing changes its owner, or nothing happened. The study of 2026-12-30 showed the first ("gives it to him to polish"), and F0 took 4 loans for gifts. In [the trial of passages](EVIDENCE_RECALL.md) the state named the right owner and could not say who had the thing.

## What has to be told apart

| | Meaning | In the contract today | Proposal |
| --- | --- | --- | --- |
| **Ownership** | Whose it is | `owner`, lasting | Stays. Changes only by gift, sale, inheritance and the like, told as done |
| **Custody** | Who has it now | Missing | `holder`, moving. A person, a place or nobody |
| **Place** | Where it is | `location` of a person only | `place` of a thing, moving. A thing with a holder is where the holder is, and that is not stored twice |
| **Loan** | Custody that ends, while ownership stays | Missing | Not a value of its own: `holder` differs from `owner`, with the message that began it |
| **Duty to return** | To whom, until when or on what condition | Missing | `due`, an open matter with the words of the story. Ends by a return or by being waived. A date that has passed ends nothing |
| **Unknown** | The story says that nobody knows | The same as silence | An explicit `unknown`, with its message. Silence stays "no observation" and never becomes `unknown` |
| **Out of date** | It was so, and nobody has said it since | Told with its message number | Not a value but a way to read it: the last known value, its message and how long ago. No limit after which it is dropped |
| **Claim** | Somebody says it | `modality: claim`, which changes nothing | Stays out of the state. Kept, if at all, as: who says it, about what, in which message |
| **Belief** | Somebody holds it to be so | `modality: belief`, which changes nothing | The same. Belongs to who knows what, in the memory, not in the world |

## What each event may change

| The story tells, as done | `owner` | `holder` | `due` |
| --- | --- | --- | --- |
| Gives for good, sells, bequeaths | New | New, if handed over | Ends |
| Lends, lets use, leaves in care | Same | New | Opens, if the story says so |
| Hands over, and nothing says why | **Same** | New | Nothing |
| Gives back | **Same** | The one who gets it | Ends |
| "Keep it" after a loan | New only if it is meant for good, else same | Same | Ends or changes |
| Pawns, leaves as a pledge | Same | New | Opens |
| Steals, takes, loses, finds | Same | New, or `unknown` | Nothing |
| Promises, offers, plans | Same | Same | Nothing. At most an open matter |
| Says, lies, believes, dreams | Same | Same | Same |

Three rules follow:

1. **In doubt, only custody changes.** Calling a gift a loan is corrected by the next scene. Calling a loan a gift loses the owner.
2. **A return never invents an owner.** If nobody said whose it is, the owner stays without a value.
3. **Changes of one event count together or not at all.** A new holder without the end of the old custody would put one thing in two hands.

## Examples

| Text | `owner` | `holder` | Else |
| --- | --- | --- | --- |
| "Only until your own coat is dry", says Lorcan | Lorcan | Juno | due: until her coat is dry |
| Tamsin wants to return the bow. "Hold on to it until your own is rehaired" | Lorcan | Tamsin | due: changed |
| Nobody can say who left the doll. Sefa puts it in the cupboard | `unknown` | Sefa | |
| "The deed is in my name", says Lorcan | no value | no value | claim of Lorcan |

## Fitting it in

- **The contract.** `holder`, `place` and `due` are attributes, and `attribute` is a word already. New are the explicit `unknown` and the group of rule 3. Both ask for version 2 of the contract, which is part of the type, so that no old source can be read by the new rules by mistake.
- **The trackers of Obsidian.** The inventory has one field, `Owner`, and models use it for both. It goes on as `owner`, under the rules of today. **It must not be read as `holder`,** and no preset has to change.
- **Version 4 records.** A thing is known there by its name *and its owner*, so a gift makes it another thing, and the list of what can be decided has no `owner`. Before they are ever stored:
  - A thing is known by its name and the message that first told of it. The owner becomes something one can decide about.
  - `owner` can be confirmed, corrected and held. `holder`, `place` and `due` can not be held: they change all the time.
  - Two things with one name stay two when their first messages differ, and need the owner of the app to join them.
- **Prompt.** One line, such as `Oilskin: owner Lorcan; with Juno since message 212`. A value without a recent message says so. Claims and beliefs are never told as state.
- **Branches.** Everything is worked out from the accepted path, as now. No new storage.

## What is missing

**Nothing today can fill these fields reliably.** Trackers have no `holder`. Word rules, notes in the answer of the memory and F0 all failed. The model of ownership is not the hard part; reading it is. So:

1. Do not build it now. It would be an empty field in every chat.
2. If a source passes one day, start with `holder` alone, shown only in the Inspector, on new scenes.
3. `due`, claims and beliefs come after that, each with its own proof.
4. Storage only with a yes of the owner, after a test of backup, restore and older versions of the app.
