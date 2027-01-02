# Changelog

Builds are made for the owner and testers. There is no public release.

## Unreleased

## 0.1.34 (2027-01-02)

No change of the database format or of the preset. What is sent to the AI changes only when it drafts a message for your persona, and when a summary would have been left out beside a very long message.

- **Lorebooks in chats with trackers from elsewhere:** with a lorebook on, a chat imported from SillyTavern whose replies have trackers could not write any reply. It now works, and the lorebook reads the story of those replies, never their trackers. The lorebook simulator does the same.
- **Drafts stay with the persona:** a message drafted with impersonate could come with trackers, or continue the story as the narrator. The AI now reads the story without its trackers when it writes a draft, which also keeps the thoughts of others from the persona, and is told to write nobody else. Trackers that still come are taken out of the draft.
- **Memory beside a very long message:** when a long message left no room for the oldest summary, that summary was left out of the request. Now its end is sent, as much as fits.

## 0.1.33 (2027-01-01)

No change of the database format or of the preset. Chats and backups go both ways between 0.1.32 and this version.

- **No gap in the automatic memory:** with a large preset and a small context limit, the turn before the last one could reach the AI neither word for word nor as a summary. It is now summarized in time. What is sent to the AI changes only when a message would have been left out. Such a chat makes more summary requests than before. The same holds when a single long reply takes all the space, and the newest summaries stay in the prompt when not all of them fit.
- **Notice of a small context limit:** when the last messages no longer fit beside the instructions, the chat says so and offers a larger limit for the connection.

## 0.1.32 (2027-01-01)

No change of the database format or of the preset. What is sent to the AI changes only when a lorebook finds its words in the greeting, or has entries with a delay or a chance. Chats and backups go both ways between 0.1.31 and this version.

- **Story map:** the details of a chat have a map of its paths. It shows where each branch leaves the others, how it begins, how many messages it has and when it was last played. A path opens from there, at its end or where it leaves, and can be renamed (#289).
- **Lorebooks read the first message:** a word that is only in the greeting of the character now activates its lorebook entries, as in SillyTavern. The greeting counts as the first message of the chat, also for the delay of an entry. The lorebook simulator does the same (#288).
- **List of chats:** the line under a chat shows the story of the last reply, not the trackers before it.

## 0.1.31 (2026-12-31)

Fixes found in play. No change of the database format or of the preset. What is sent to the AI changes only when it drafts a message for your persona. Backups of 0.1.28 to 0.1.30 open here. A backup of this version opens in those too, unless the AI drafted a message in a chat with active lorebooks.

- **Stop keeps the text:** pressing **Stop** keeps what the AI had already written, as in SillyTavern. A stopped new version or continuation does not touch the one before, and a stopped draft stays in the message box. With only trackers written so far, nothing is kept (#285).
- **Back button (Android):** in the chat, Back now sends the app to the background, as Home does. It used to close the app and lose a reply still being written (#285).
- **Draft as your persona:** the AI now reads the same story as in a reply: the first message of the character, the card, the scenario, the lorebooks and the memory. With a preset it used to get only the chat after the greeting, so a draft could ignore the scene. The AI is also told that your persona knows only what the story has shown, and not the secrets on the card. Such a request is now about as long as a normal one. A backup with such a draft in a chat with lorebooks needs this version or a later one (#286).
- **Notice of a cut reply:** a reply the AI ended by itself, but without its trackers, no longer shows that the cutoff is ambiguous (#285).

## 0.1.30 (2026-12-31)

Undoes the change of 0.1.29. What is sent to the AI is again what 0.1.28 sends. No change of the database format or of the preset. Chats and backups go both ways between 0.1.28, 0.1.29 and this version.

- **Group chats with a preset:** in 0.1.29 the AI stopped writing the trackers of the preset, and its replies got shorter and repeated themselves. The line that says whose turn it is went back to its place, before the instructions of the preset. Now and then the AI may still write for the wrong character. Another version of the reply solves it.

## 0.1.29 (2026-12-31)

One change for group chats. No change of the database format or of the preset. What is sent to the AI changes only for replies of a group with a preset. Chats and backups go both ways between 0.1.28 and this version.

- **Group chats, whose turn it is:** the AI is now told who replies at the very end of the request, after the instructions a preset puts there. This should make it write for the wrong character less often. Only group chats change (#282).

## 0.1.28 (2026-12-31)

Two fixes for group chats. No change of the database format, of the preset or of what is sent to the AI. Chats and backups go both ways between 0.1.27 and this version.

- **Group chats, let them talk:** with a preset that writes trackers, the talk could go back and forth between two characters and leave out the others, because the trackers name everybody present. Only the story counts now (#280).
- **Greetings:** the last greeting of a group, or an imported message, no longer shows a notice that it was cut off (#280).

## 0.1.27 (2026-12-31)

Group chats and quick switches for the preset. No change of the database format or of the preset. What is sent to the AI in the chats you have stays the same until you change a setting. Chats and backups go both ways between 0.1.26 and this version, but 0.1.26 always answers with everybody in order, uses the preset without the changes kept in a chat, and shows the name of the first character beside greetings and imported messages of the others.

- **Preset switches in the chat:** the **Preset** button above the chat, now in Simple mode too, opens a list of switches, beside the chat on a computer and over it on a phone. A press counts from the next message of that chat, with **Undo**. Switches and texts changed here stay in that chat, until you press **Save these changes in the preset**. Trackers, character, world and mature modules, and those of imported SillyTavern presets, can be switched here too. Modules that exclude each other turn each other off, and one without effect says why. A press on the name opens the text. The modules of the Obsidian preset have Portuguese names. The earlier panel is under **Revisions and preview** in Advanced mode (#275).
- **Group chats, who replies:** in **Details → Characters in this chat**, a group can now answer in three ways. **Who fits:** whoever your message names replies first, and the others may join in, as you choose for each. **Everybody, in order**, as before. **Only when I ask:** your message is sent and you tap who replies. New groups start with **Who fits**; the ones you have stay as they are (#274).
- **Group chats, let them talk:** a button above the message box makes the characters go on among themselves for 3, 6 or 10 replies. Whoever the last reply names goes next. **Stop**, or writing something, ends it. Each reply is one request to the AI (#276).
- **Group chats, greetings:** when you start a group in **Characters**, choose whether only the first character greets, as before, or everybody. The greetings of the others are messages like any other: you can edit, regenerate or remove them (#277).
- **Groups from SillyTavern:** the folder import (Windows) now brings the group chats too, with who said each message, who takes part, who is out of the round and how they reply. A character that is not in the library keeps its name in the messages (#278).
- **Import from SillyTavern:** with two cards of the same name, a chat is linked to the card of its folder, and no longer to the last one imported (#278).

## 0.1.26 (2026-12-30)

Safety and small fixes. No change of the database format, of the preset or of what is sent to the AI. Chats and backups go both ways between 0.1.25 and this version.

- **Safety:** the part that reads the HTML of story cards, and one of the local server, are replaced by versions without two known faults. One could make the app hang (#271).
- **Lorebooks:** a press on a button right after opening the screen is no longer lost (#271).
- **State of the story (experimental):** the app says that the AI can miss a correction, and that it can take what is only probable as certain (#267).

**Not visible in the app**
- A new instruction for the memory was tried with a real model. It remembered more small details, 84% instead of 75%, but left more outdated lines, so it is not built in (#268 to #270).

## 0.1.25 (2026-12-30)

No change of the database format or of the preset. Chats and backups go both ways between 0.1.24 and this version.

- **Chats without a character:** the AI no longer gets the cast and lore of the sample chat. Such a chat has a narrator, also as the name on screen (#260).
- **Corrections of the story (experimental):** beside the right value, the AI is told which one was wrong, while a message that says it still goes out (#261).
- **Keyboard:** the focus comes back after adding to the story on a slow device (#259).

## 0.1.24 (2026-12-30)

No change of the database format or of the preset. Chats of 0.1.23 open as they are. 0.1.23 also opens those of this version, and keeps the new corrections without showing them.

**State of the story (experimental)**
- **Corrections:** the list of what the app remembers of the story can be confirmed, corrected, rejected or marked as no longer true, with an undo. The app never asks for it (#256).
- **Additions:** the player can add people, things, quests and relationships, and with whom a thing is, in any chat, with any preset or none, also without trackers (#257).
- Where a chat asks for it, the AI is told both, marked as said by the player.

**Chats**
- The export of one chat says that the memory, the facts and these corrections do not go along. A full backup has them (#256).

## 0.1.23 (2026-12-30)

A request of a tester on Windows. No change of the database format or of the preset. Chats of 0.1.22 open as they are, and the other way round.

**Editors**
- **Expand the editor:** the arrows in the corner of a long text field open the same text in a window as large as the screen, as in SillyTavern. It is in the editors of characters, personas, lorebooks, messages, memory, notes, regex rules and campaigns (#254).

## 0.1.22 (2026-12-30)

Two requests of a tester about branches. No change of the database format or of the preset. Chats of 0.1.21 open as they are.

**Chats**
- **Editing an older message** now changes its text where it is, as in SillyTavern: the messages after it stay and no branch is made. **Back to the original text** undoes it, and a new branch is still a choice in the same window. What the automatic memory already recorded does not change by itself; the app warns when a summary covers the message (#251).
- 0.1.21 can open such chats and their backups, but shows the original text of the corrected messages.

**Fixed**
- A new branch starts with the manual memory of the one it was made from, instead of an empty one. Branches made before stay as they were (#250).
- The SillyTavern export of a branch no longer has edits that only another branch shows, as other versions of a reply (#253).

## 0.1.21 (2026-12-30)

The state of a story can be looked at, and what is only probable is told to the AI as probable. No change of the database format or of the preset. Chats of 0.1.20 open as they are.

**State of the story** (experimental)
- **See what the app remembers**, in the details of every chat: people, things, quests and relationships, with a mark at what is probable or in conflict, and a link to the message each value comes from. Only to look at. Nothing has to be checked, and it works with the switch off (#248).
- With **Remind the AI of the state of the story** on, a change that only a tracker tells is no longer left out. The AI gets it marked "probably", beside what was known before, and is told to let nothing important depend on it (#247).

**Fixed**
- Old passages that the memory adds to a request no longer carry pieces of trackers (#245).
- A fact whose message the AI did not name is no longer tied to the last message by guess. It goes when any message it can come from is hidden (#238).
- On a slow PC, saving or opening an API key no longer stops the app or fails after 5 seconds (#233), and the remembered permission is no longer lost (#235).

**Not visible in the app**
- The engine that follows the story no longer depends on one preset inside (#232). For now only the trackers of Obsidian RP are read.
- Studies of other ways to fill the state, none of them built in (#234, #236, #237, #239 to #244), and the plan of the state (#246).

**Known limits**
- What the list says can be wrong and cannot be corrected yet. A thing that first appears in the hands of somebody who borrowed it gets that person as its owner.
- The numbers behind "probably" come from invented stories. Whether a model treats the word well was not tried.
- Without trackers the list stays empty.
- The limits of 0.1.20 still hold.

Update as described under 0.1.18.

## 0.1.20 (2026-12-29)

The app can follow the state of a story by itself. Experimental and off by default. No change of the database format, of the preset, or of what is sent to the AI while it is off. Chats of 0.1.19 open as they are.

**State of the story, per chat**
- A switch in the details of a chat: **Remind the AI of the state of the story**. The app follows what the trackers say of relationships, items and quests, and reminds the AI in a few lines of what the messages sent no longer say. It makes no extra request, and there is nothing to confirm (#223).
- Something that lasts or ends, such as a new owner, a paid debt or a death, counts only when the text of a reply tells it. What is in doubt is not told (#222).
- Nothing is told of a quest or an item that may be over (#225).

**In the Inspector, off by default**
- **Story world** now keeps the state up to date by itself while you play, and shows what was applied and what is in doubt (#220).

**Not visible in the app**
- A test with a real model of leaving old trackers out of the request. The model remembered more, but left out trackers in 3 of 12 answers, so trackers stay in the request as before (#224 to #230).

**Known limits**
- With a preset that repeats full lists in every reply, as the Obsidian preset does, the switch adds almost nothing. It helps when the AI lists only what changed or drops a line.
- The state comes from the trackers and can be wrong. Without trackers for items or quests there is nothing to follow about them.
- Not tried with a real model in long play, and the speed of the switch was measured on the computer only.
- The limits of 0.1.19 on long chats, exports and unsigned files still hold.

Update as described under 0.1.18.

## 0.1.19 (2026-12-29)

Long chats, and three experimental views that are off by default. No change of the database format, of backups, of the preset or of what is sent to the AI. Chats of 0.1.18 open as they are.

**Long chats**
- Only the part of a chat around the reader is drawn. On the owner's phone, a chat of 5,000 messages opens in 2.7 seconds instead of 15.2, and writing in it no longer lags (#214).
- **Go to the latest message** stays in view while the end of the chat is not drawn (#214).
- The app starts faster when a chat is very long: with 17,000 messages, 10,000 of them in one chat, 2.6 seconds instead of 9.7 on the owner's phone, and 1 instead of 8 on a PC. All checks of the library are still made (#218).

**In the Inspector, off by default** (Advanced mode, **Settings → Workspace**)
- **What changed:** how the facts of the automatic memory changed and which are over, with their messages (#210). New ends name their message when the AI said which (#211).
- **Stated by the trackers:** people, items and quests, when the preset has those trackers on (#212).
- **What the AI is told, by character:** which facts are in the next request, through which part, and who is recorded as knowing them (#205, #206).

**Fixed**
- A review of the memory can take away a name that was listed by mistake (#198).
- In the story world, "avó" and "avô" are two people, and "maçã" and "maca" two items.

**Not visible in the app**
- Research with invented long stories (#196, #197, #199 to #203, #207, #208), the plan of the world state (#209), and the review of records for the owner's decisions, which the app does not write yet (#213).

**Known limits**
- The browser's own Ctrl+F finds only the messages that are drawn. The app's search finds all of them. Home and End go to the end of the drawn part.
- A short pause when more messages are drawn while scrolling.
- The views show what the trackers and the memory say, which can be wrong. Nothing in them can be corrected yet.
- Exporting one chat leaves out its summaries and facts. A full backup has them.
- The Windows installer is not signed, so SmartScreen can warn. The APK is signed with the development certificate of the earlier builds.

Update as described under 0.1.18. A short [guide to try it](docs/VALIDACAO_0.1.19.md), in Portuguese.

## 0.1.18 (2026-12-28)

Stability. No new feature, no change of the database format, of backups or of the preset. Chats of 0.1.17 open as they are.

**Safer chats**
- On the phone, an earlier library that cannot be opened is never replaced by an empty one. A page explains what was found (in use, not readable now, lost, damaged, settings missing, newer version) and what can be done, in English and Portuguese. Nothing starts again unless you choose it (#192).
- A notice inside the app when a save fails, the storage is full or the last save could not be confirmed (#192).
- A save that fails, or whose undo fails, no longer leaves the database in an uncertain state, and the original error is kept (#191).

**Faster**
- Restoring 10,000 messages on the phone: from 148 to 7 seconds. Importing 2,000 messages into a chat library of 5,000 on the computer: from 58 seconds to 1 (#187).

**Memory**
- A new fact that the AI calls a secret is no longer recorded as known by everybody. Facts recorded earlier do not change (#190).
- A correction of a fact about a person is accepted when it says what it corrects. When in doubt the older fact stays (#193).

**Other**
- The Android app info shows the version. Earlier builds show 1.0.

**Not visible in the app**
- Permanent tests for locks, killed apps and backups between Windows and Android (#186), a measure of who knows what in invented stories (#188), the consolidation report (#189), and a comparison with a real model that kept the present memory instructions (#194).

**Known limits**
- The app detects a lost or damaged library but does not repair it. Chats come back from a backup or an automatic copy.
- The AI can still record who knows a fact wrongly, or miss a fact. Correct it in Memory.
- The Windows installer is not signed, so SmartScreen can warn. The APK is signed with the development certificate of the earlier builds.

### Updating

1. Save a backup in **Settings → Backup**, outside the app, and check that the file is there. Keep the AI key at hand: it is not in the backup.
2. Close the app completely. On Android: **App info → Force stop**.
3. Install over the earlier version. **Do not uninstall it**: on Android that deletes the chats.
4. Open the app and compare the number of chats and the last messages.

## 0.1.17 (2026-12-28)

- Fix for chats that could be lost when the Android app was updated while open (#183).
- Notice when a reply is ready (#176), reading a message aloud (#177), a gallery per character (#175), the look of the chat (#174).
- Low reasoning with one tap when a model writes nothing (#184), more lorebook entries per reply and better kept facts (#180).

Earlier versions are described in the [roadmap](docs/ROADMAP.md#done-recently).
