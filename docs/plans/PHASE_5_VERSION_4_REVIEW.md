# Phase 5, step 4: review of the version 4 records

**Status: waiting for the owner, 2026-12-28.** Nothing in the app writes or reads such a record. This document asks for the approval that the [plan](PHASE_5_WORLD_STATE.md) requires before any of it is built. A [prototype](../../test/world-choices.ts) in the test folder has the exact format and rules, with [tests](../../test/world-choices.test.ts). No request was made to an AI. Written and reviewed by the same assistant.

## What it is for

The Inspector now shows what the trackers say of people, items and quests, and nothing there can be confirmed or corrected. These records keep what **the owner** decides about it, and nothing else:

| The owner says | Example |
| --- | --- |
| This is right | Ivo is at the pier |
| This is wrong, it is so | Not at the pier: at the mill |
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
| `choice` | `{"value"}`, `{"not"}`, `{"same": {"name", "owner"?}}` or `"release"`. A text has up to 500 characters |
| `created` | Later than every other decision of the story, so that the newest one is clear |

A record has about 230 bytes. It holds **no ID of a card or persona**: the app keeps a deleted card for as long as any record names its ID.

**Smaller than the plan.** The plan also had a record for changes (`world`), written by the owner or a later extraction. Step 4 does not need it, so it is left out. A later step can add it as a new `kind`.

**Not offered:** HP, MP, stamina and XP. They change with nearly every reply, so a decision would be out of date at once.

## The rules

1. **The newest decision about the same thing counts.** Undoing is one more record. Nothing is rewritten.
2. **The owner's word stays until the owner changes it.** A tracker that says something else later is shown beside it, with its message. It never replaces it, and it is never hidden.
3. **Confirmed and corrected are told apart** by whether the tracker had said it. Both are shown apart from what is only stated.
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
| **A decision about an old message that two branches share** | **Counts in both,** like the decisions about facts today |
| The message is hidden, then shown | It stops counting, then counts again |
| **The owner edits the message** | **It no longer counts there,** as the edited text is another message. The view counts it as belonging to another version |
| Backup and restore | Included, unchanged |
| The chat is deleted | All its decisions go with it |
| Exporting one chat as a file | Not included, like the facts of the memory |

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

- **Two people with exactly the same name.** The view marks the name as shared, but no decision can say which of them a tracker means. That needs a decision for each message, and nobody has needed it yet.
- **Beliefs.** Who believes what stays with the facts of the memory.
- **Correct what the AI reads.** World state is in no request, so a correction here does not change the next reply. **The screen has to say so,** or the owner will expect it to.
- **Say anything about a value no tracker ever named.** There would be no message to tie it to.

## Decisions for the owner

| | Question | Recommendation |
| --- | --- | --- |
| 1 | Approve the format above | Yes. It is small, and unread by every request and older release |
| 2 | A decision about a message that several branches share: all of them, or only the branch where it was made? | **All,** as with facts. What a message says is the same in each |
| 3 | After an edit of the message: drop the decision, or carry it to the new text? | **Drop it and show that.** The edit may be about that very value |
| 4 | Build it now? | **Try steps 1 to 3 first.** The trackers it corrects are off in the bundled preset, and nobody has used the view yet |

## If approved: small PRs

| | PR | Done when |
| --- | --- | --- |
| 4a | The format, its checks and reading it, with no button | The tests here pass with the real code, and old backups open |
| 4b | Buttons to confirm, correct, reject and undo a value | Works on both platforms in both languages. The screen says that replies do not change |
| 4c | Joining names, and undoing it | Undoing leaves the world as it was |

**Before 4b is merged:** a backup made on the phone opens in the installed 0.1.18, and one from 0.1.18 opens on the phone. **Way back:** without the new code the records stay unread, and no data has to be repaired.

## Running it

```
pnpm exec vitest run test/world-choices.test.ts
```
