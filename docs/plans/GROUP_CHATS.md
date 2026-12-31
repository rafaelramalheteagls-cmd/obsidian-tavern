# More natural group chats

**Status: approved on 2026-12-30. The four steps are built, with "Who fits" for new groups and only the first character greeting.** Item 1 of "What SillyTavern users still miss" in the [roadmap](../ROADMAP.md).

## Today

After a message of the player, every character in the round replies once, in list order ([use](../OPERATIONS.md#group-chats)). In a group of five, "Ana, are you there?" costs five requests and gets five answers. The player can ask one character, or take one out of the round. Only the first character has a greeting, and the characters never talk among themselves without being asked one by one.

## What changes for the player

**1. Who replies.** One choice in **Details → Characters in this chat**:

| Choice | What happens |
| --- | --- |
| **Who fits** | Whoever the message names replies first. The others may join in, by how talkative they are. If nobody would, one replies |
| **Everybody, in order** | As today |
| **Only when I ask** | Nobody replies by themselves. The buttons above the message field ask one |

With **Who fits**, each character has: **Only when called**, **Sometimes**, **Always**.

**2. Let them talk.** A button above the message field: **Let them talk: 3 replies**, with 3, 6 or 10. The characters go on among themselves and stop at that number.

**3. Greetings.** When a group starts: **Only the first character greets**, or **Everybody greets**.

**4. Groups from SillyTavern** come along in the folder migration, on Windows as the rest of it.

## How it works

### Who replies

- **Named:** whole words, in any case, with or without accents. Any part of a name counts, except short words such as "de", "the" or "Dr.", and the nickname of the card. "Misa" does not call "Misaka". If two characters share the name, both are called.
- **Talkative:** Only when called is 0, Sometimes is 50 and Always is 100%. A card from SillyTavern brings its own number, which is kept until the player chooses. Without one it is Sometimes.
- **Order:** the named ones as the message names them, then the others.
- **Out of the round** stays as it is: such a character replies only when asked, also when named.
- **The draw is not stored.** It comes from the id of the message and of the character, so it is the same after closing the app, on another device and in a backup. Otherwise "Continue with…" could name somebody else each time. A new message draws again. Another version of a reply keeps its speaker, as today.
- **No request to the AI to choose who speaks.** The choice is made in the app.

A name that is also a common word, such as Rosa or Hope, can call a character by mistake. Mentions such as "she" or "the captain" are not understood. The buttons are there for both.

### Let them talk

- One reply at a time. Whoever the last reply names goes next, or else a talkative one. Nobody speaks twice in a row, unless only one is left.
- **Each reply is one request.** The button says how many before the tap, and the number left shows while it runs.
- It ends at the number, at **Stop**, when the player types, leaves the chat or closes the app, at any error, at a reply that waits for a decision, and at the request limit of the connection. It never starts by itself and never goes on without end. This differs from the auto mode of SillyTavern, which runs until it is turned off.

### What is stored

- The choice of who replies and the talkativeness are new optional fields of the settings of the chat, beside the list of members and not in it: the app refuses a member with a field that it does not know, and older versions would refuse the backup.
- The greetings of the others are kept as text when the chat starts, so that a later change of a card does not change the past. Built as messages after the opening, each with its speaker, and not as a field of the settings: they can then be edited, regenerated or removed like any message. 0.1.26 opens, edits, saves and restores such a chat, but names the first character for them.
- For groups from SillyTavern, a message has to say who wrote it. Today only a reply made in the app does. This is a new optional field of a message, and the largest change here. A second one keeps the name of a speaker that has no card in the library.
- No new table. Each step is tried with the real 0.1.26: it has to open the chats and backups of the new version, or the step says plainly that it can not.

## Steps

Each one is a pull request of its own, on Windows and Android, and useful by itself.

| Step | What | Size |
| --- | --- | --- |
| 1 | Who replies, with talkativeness | Medium |
| 2 | Let them talk | Small to medium |
| 3 | Greetings of everybody | Medium |
| 4 | Groups from SillyTavern | Large |

I would release after step 2, and decide on 3 and 4 after the owner, Carol and Zack have played.

## How it is checked

- **Existing groups do not change.** Without a new choice, the speakers are the same and the requests are the same byte by byte. Chats with one character are not touched.
- Names in Portuguese and English: accents, compound names, shared names, a name inside another word, short words, a name in the message of a character.
- The same draw after reopening, in a branch and after a restore on the other system. Over many messages, Sometimes comes out near half.
- Taking replies back, editing a message, another version, Continue, a character added, removed or taken out in the middle of a round.
- Let them talk: every way of ending it, and never one request more than the button said.
- In the browser in both languages, on a phone screen and by keyboard. No real request to an AI is needed to build this. How well the replies read is for playing.

## Not in this plan

- **Joined cards.** All cards in every request make it longer and dearer, and the documents of SillyTavern warn that characters can get mixed up. Later, if somebody misses it.
- **The AI choosing who speaks:** one more request for each round.
- **What each character knows** ([phase 4B](PHASE_4B_FEASIBILITY.md)) stays paused.
- The Universal preset is not changed, and no preset is needed.

## Decisions for the owner

1. **New groups start with** "Who fits" (recommended: as in SillyTavern, and with fewer requests) or "Everybody, in order". Existing groups stay as they are either way.
2. **Greetings:** only the first character (recommended: several greetings often tell different scenes) or everybody. This is needed only for step 3.

## What was looked at

The [documents](https://docs.sillytavern.app/usage/core-concepts/groupchats/) of SillyTavern and part of its [source](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/group-chats.js), for behavior only; no code is taken. From the documents: whole words of a name call a character, talkativeness goes from 0 to 100% and is 50% for a new one, and if nobody is picked one is drawn. From the source: every member with a greeting posts it when a group starts.

**On the disk** (read for step 4, same version): `groups/<id>.json` has the name, the card files of the members, the muted ones, the order of replies and the list of its chats; `group chats/<chat>.jsonl` has one message per line, as in other chats, with the card file of the speaker in `original_avatar`. Older versions kept the metadata of the chats in the file of the group.

**Not confirmed:** the details of its draw, which this plan does not copy.
