# Changelog

Builds are made for the owner and testers. There is no public release.

## 0.1.19 (2026-12-29)

Long chats, and three experimental views that are off by default. No change of the database format, of backups, of the preset or of what is sent to the AI. Chats of 0.1.18 open as they are.

**Long chats**
- Only the part of a chat around the reader is drawn. On the owner's phone, a chat of 5,000 messages opens in 2.7 seconds instead of 15.2, and writing in it no longer lags (#214).
- **Go to the latest message** stays in view while the end of the chat is not drawn (#214).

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
- Starting the app checks the whole library, and a very long chat makes this slow: about 9 seconds on the owner's phone when one chat has 10,000 messages, 3 seconds with 5,000 and 1.5 seconds with 1,000. Changing chats after that takes less than a second. This is not new in this version.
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
