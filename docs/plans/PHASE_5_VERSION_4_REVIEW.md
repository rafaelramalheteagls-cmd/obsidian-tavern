# Phase 5, step 4: review of the version 4 records

**Status: format approved as a concept on 2026-12-28; storage put off by the owner on 2026-12-29.** Nothing in the app writes or reads such a record. A changed format, `story-choice`, was built on 2026-12-30: see [step 3](PRAGMATIC_STATE.md#step-3-corrections). This is the second version of the review: the owner asked for a story to be able to go on after a confirmation. A [prototype](../../test/world-choices.ts) in the test folder has the exact format and rules, with [tests](../../test/world-choices.test.ts). No request was made to an AI. Written and reviewed by the same assistant.

**What changed since the first version**
- Confirming, correcting and holding a value are three different things. Before, every decision held for ever, so a character who left the pier stayed in conflict with it.
- Holding is refused for what a story changes all the time.
- Accents tell names apart. The view joined "avó" and "avô"; that was a fault in the app and is fixed.
- The limits of exporting one chat, of branches and of equal names are written down.

## What it is for

The Inspector now shows what the trackers say of people, items and quests, and nothing there can be confirmed or corrected. These records keep what **the owner** decides about it, and nothing else:

| The owner says | Example |
| --- | --- |
| This is right (confirm) | Ivo is at the pier |
| This is wrong, it was so (correct) | In that reply he was not at the pier, but at the mill |
| This stays so (hold) | Ivo is a sergeant, whatever a tracker says |
| This is wrong | Not at the pier. Where he is stays open |
| These two names are one | "The ferryman" is Ivo. Ana's rope is the one that Rui has now |
| I take that back | Any of the above |

No tracker, no AI and no rule ever writes one.

## The record

```json
{
  "id": "…", "version": 4, "kind": "world-choice",
  "story": "…", "sources": ["the message that said it"],
  "about": {"kind": "person", "name": "Ivo", "attribute": "location"},
  "choice": {"value": "the mill"},
  "created": 1798500000000
}
```

| Field | Rule |
| --- | --- |
| `sources` | Exactly one message. The decision counts where the history has it and it is not hidden |
| `about.kind` | `person`, `item` or `quest` |
| `about.name`, `about.owner` | As the tracker writes them, up to 120 characters. `owner` only for an item |
| `about.attribute` | One word of a fixed list of our own, not a field of a tracker. Without it, the decision is about who or what this is |
| `choice` | `{"value"}` (confirm or correct), `{"hold"}`, `{"not"}`, `{"same": {"name", "owner"?}}` or `"release"`. A text has up to 500 characters |
| `created` | Later than every other decision of the story, so that the newest one is clear |

A record has about 230 bytes. It holds **no ID of a card or persona**: the app keeps a deleted card for as long as any record names its ID.

**Smaller than the plan.** The plan also had a record for changes (`world`), written by the owner or a later extraction. Step 4 does not need it, so it is left out. A later step can add it as a new `kind`.

**Which decisions are possible**

| | Confirm, correct, reject | Hold |
| --- | --- | --- |
| Role, party role, rank, level, category, rarity, notes, reward | Yes | Yes |
| Condition, location, activity, availability, quantity, state of a quest, objective, progress | Yes | **No.** It would only collect conflicts |
| HP, MP, stamina, XP | No. They change with nearly every reply | No |

Both tables are part of the format: a record that holds a location is not readable.

## The rules

1. **The newest decision about the same thing counts.** Undoing is one more record. Nothing is rewritten.
2. **Three decisions about a value, and how each ends:**

| | What it says | A later reply says something new | A later reply repeats what was corrected | Ends |
| --- | --- | --- | --- | --- |
| **Confirm** | The tracker was right in that reply | The new value counts. The view says what had been confirmed | | When the story moves on |
| **Correct** | It was something else in that reply | The new value counts | The correction stays, and the view says that the mistake was repeated | When the story moves on |
| **Hold** | It is so until I let go | The held value counts, and the new one is shown beside it | | Only when the owner lets go |

   A correction outlives the same mistake because the AI never learns of the correction, so it will often repeat it. After anything new, going back to the old place is news, not a mistake.
3. **Confirmed, corrected, held and only stated are told apart** in the view.
4. **What was called wrong stays wrong,** and the view says when a later reply repeats it.
5. **Names are joined while reading.** The data keeps every name as written, so a wrong join leaves no trace once it is taken back. Two names that point at each other join nothing.
6. **Another writing of a name is another name** until the owner says so. Only capitals and spaces do not count. Accents do: "avó" and "avô" are two people.

## What happens to a decision

Tried with the real chat of the app, on the Windows database and the Android one in Node.

| When | Result |
| --- | --- |
| Another reply is chosen, or the reply is regenerated | A decision about that reply waits with it, and counts again when it is chosen again |
| A branch from after the message | It has the decision |
| A branch from before the message | It does not |
| **A decision about an old message that two branches share** | **Counts in both.** See below |
| The message is hidden, then shown | It stops counting, then counts again |
| **The owner edits the message** | **It no longer counts there,** as the edited text is another message. The view counts it as belonging to another version |
| Backup and restore | Included, unchanged |
| The chat is deleted | All its decisions go with it |
| Exporting one chat as a file | **Not included.** See below |

### Branches

A decision belongs to a message, and every branch that has the message has the decision, also when it was made in only one of them. For confirming and correcting this is right: the message says the same in each, and each branch moves on by itself. It is what facts do today.

**Holding is different,** because it is about what comes after. A value held at an old message would also hold in branches the owner is not looking at. So a hold belongs to the newest message on screen, not to the one that stated the value. Branches made earlier do not get it; branches made later do. The button has to say so.

### Exporting one chat

The file of one chat has its opening, its messages, their other versions and the author's note, as SillyTavern reads them. It leaves out the summaries, the facts, the owner's decisions about facts and, later, these records. Importing it makes a new chat whose messages have new IDs, so a decision would have nothing to belong to.

**To move a story with its decisions, use a full backup.** Before 4b, the export has to say what it leaves out. A format of our own that takes them along is possible, but nobody has asked for it.

## Names

| Case | Today | With these records |
| --- | --- | --- |
| Capitals, extra spaces, the two ways to store one accent | The same name | |
| **"avó" and "avô", "maçã" and "maca", "José" and "Jose"** | **Different names.** People are pointed out as alike | The owner can join them |
| "Ivo" and "Ivo Reed", a letter more or less | Different, pointed out as alike | The owner can join them |
| Two cards or personas with one name | One entry, marked as shared by two | **Cannot be told apart.** Joining it with another name is refused |
| Two people with one name that only trackers know | One entry, with no mark. Two values in one reply are the only sign | **Cannot be told apart** |

Two ways to tell equal names apart were looked at:

- **A decision for each message** ("here, Ivo is the smith"). It is exact, but in a scene with both it asks the owner again with every reply. Left out.
- **Another name in the story** ("Ivo the smith"). The tracker then writes two names, and nothing has to be stored. **Recommended,** and the view should suggest it.

## Other releases

The backup code and the database code of each release, with a library that has these records:

| | 0.1.12 | 0.1.17 | 0.1.18 | Today |
| --- | --- | --- | --- | --- |
| Restores a backup made with them | Yes | Yes | Yes | Yes |
| Opens it again, records unchanged | Yes | Yes | Yes | Yes |
| Its own backup, restored in the new app, is the same library | Yes | Yes | Yes | Yes |
| Deleting the chat there removes them | Yes | Yes | Yes | Yes |

An older app keeps the decisions without showing them. **Not tested:** the installed apps and their screens, and a phone. Both belong to the step itself.

**A newer app after this one:** a record with an unknown field or kind is left alone and counted, and changes nothing. The app never refuses to open because of one.

## Checks when saving and reading

- **Saving:** a new record must pass every rule of the format, its story must have the message, and the chat must be where the screen saw it. Otherwise nothing is saved.
- **Opening the app:** no check beyond today's, that the message exists. A strict check there is what makes older releases refuse new version 3 fields.
- **Reading:** each record is checked. What cannot be read is left out and counted.
- **Requests to the AI:** every part of the app that prepares one picks records by their version and never picks 4. A story whose memory is in the requests sent exactly the same with these records and without them.

## Cost

Measured on the owner's computer with a chat of 5,000 messages, while other work was running. The times therefore vary by some 20%.

| | |
| --- | --- |
| Saving one decision | 0.50 to 0.56 s, against 0.43 to 0.60 s for a write that changes nothing |
| Reading the story with 1,000 decisions | No difference that can be measured |
| Applying 1,000 decisions | 0.05 s |
| Size of 1,000 decisions | 0.23 MB |

The time is what the app takes today to save anything in such a long chat. It has to be measured on the phone in the step itself.

## What it cannot do

- **Tell two people with exactly the same name apart.** See Names.
- **Know whether a new value is news or another mistake.** Only the exact mistake that was corrected is recognized. A new mistake ends a correction, and the owner has to correct it again.
- **Beliefs.** Who believes what stays with the facts of the memory.
- **Correct what the AI reads.** World state is in no request, so a correction here does not change the next reply. **The screen has to say so,** or the owner will expect it to.
- **Say anything about a value no tracker ever named.** There would be no message to tie it to.

## Decisions for the owner

| | Question | Recommendation |
| --- | --- | --- |
| 1 | The format | Approved as a concept on 2026-12-28. **This version changes it,** so it needs another yes before 4a |
| 2 | A decision about a message that branches share | Decided: it counts in all. **New: a hold belongs to the newest message on screen** |
| 3 | After an edit of the message | Decided: the decision is dropped, and the view says so |
| 4 | When to build it | Decided: after the owner has tried steps 1 to 3 |
| 5 | Is holding needed at all? | **Build 4b without it.** Confirming and correcting cover what the trackers get wrong. Add it only if the owner misses it |

## When it is built: small PRs

| | PR | Done when |
| --- | --- | --- |
| 4a | The format, its checks and reading it, with no button | The tests here pass with the real code, and old backups open |
| 4b | Buttons to confirm, correct, reject and undo a value. The export says what it leaves out | Works on both platforms in both languages. The screen says that replies do not change |
| 4c | Joining names, and undoing it. A name that two cards share is refused | Undoing leaves the world as it was |

**Before 4b is merged:** a backup made on the phone opens in the installed 0.1.18, and one from 0.1.18 opens on the phone. **Way back:** without the new code the records stay unread, and no data has to be repaired.

## Running it

```
pnpm exec vitest run test/world-choices.test.ts
```
