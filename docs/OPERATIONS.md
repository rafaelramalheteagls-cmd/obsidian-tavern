# Operating Obsidian Tavern

Setup, launch and maintenance below are for Windows x64. The sections about using the app also apply to the [Android app](ANDROID.md), except where they mention folders, PowerShell or DPAPI.

## Setup

Use PowerShell in the private checkout. A working Node and npm installation is needed for bootstrap. Bootstrap downloads the two pinned tools to an ignored workspace directory. The frozen installation uses the public npm registry, with dependency scripts disabled. No global runtime or system security settings need to change.

```powershell
.\tavern.cmd bootstrap
.\tavern.cmd install --frozen-lockfile
.\tavern.cmd check
.\tavern.cmd run build
.\tavern.cmd test
```

To repeat the install from a populated project store without a registry, use `.\tavern.cmd install --offline --frozen-lockfile`. Rebuild after changing the web source. The server serves the built local files. Before running browser tests select an installed Chromium-based browser, for example the Chrome executable used in verification.

```powershell
$env:TAVERN_CHROMIUM = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
.\tavern.cmd run browser
.\tavern.cmd start
```

If using Playwright-managed Chromium, install that browser during setup and leave `TAVERN_CHROMIUM` unset. The tests use fresh profiles. They never attach to a personal browser. Use the [dependency inventory](DEPENDENCIES.md) and `.\tavern.cmd run licenses` to inspect the installed Windows packages.

## Windows installer

`pnpm package:windows` builds `dist/windows/ObsidianTavern-Setup-<version>.exe` from this checkout. It needs Windows x64, the pinned Node version and Inno Setup 6 (`winget install JRSoftware.InnoSetup`). The script bundles the server, copies Node and the native image library, compiles the small launcher with the C# compiler included in Windows, starts the packaged server once to check it, and then builds the installer. `--stage` stops before the installer.

- The app installs for the current user only, in `%LOCALAPPDATA%\Programs\Obsidian Tavern`, with no administrator prompt.
- Chats, characters, settings and encrypted keys live in `%LOCALAPPDATA%\Obsidian Tavern\data`. Updating and uninstalling keep them. The `.data` folder of a checkout is separate and is never read. Set `TAVERN_HOME` to use another folder.
- The shortcut starts the server without a console and opens a paired window in Edge, or Chrome if Edge is missing, with a browser profile of its own. Opening the shortcut again brings the window forward. Closing the window stops the server, including a reply in progress. Opening the shortcut while the server is still stopping starts the app again as soon as it has stopped.
- If the app cannot start, a message points to `launcher.log` in the data parent folder.
- A window left open for more than 12 hours loses its local session. Close it and open the app again.
- The installer is not signed, so Windows SmartScreen can warn about it.

## Launch from a checkout

After setup, double-click **Start Tavern.cmd**. It switches to this checkout, explicitly uses `.data`, rebuilds the local UI and calls `tavern.cmd start open`. No shell variables are needed. It does not use the Phase 1.2 preview. Auto-open hands the link to Windows through standard input and never prints it, even on launch failure. Use a trusted default browser. Close other Tavern services first because loopback cookies can be shared across ports. When done, stop generation, revoke any authorization you do not want retained, press Ctrl+C in the launch window and wait for exit. Closing the tab alone leaves the service running.

From PowerShell in `E:\Obsidian-Tavern` run `.\tavern.cmd start open`. The server prints a numeric loopback address with an ephemeral port. Windows opens the private pairing link in the default browser. Look for “Local browser paired.” If the handler fails, stop with Ctrl+C and run `.\tavern.cmd start` to open the printed private link manually. A bare local address works only in a paired browser. Never share the fragment. Stop the service before starting another instance on its data root.

The prepared BeaverNet chat is separate from the default data and the earlier NVIDIA validations. See the [Phase 1.2 report](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_1_2_REPORT.md) for its PowerShell commands and exact reviewed messages. Launch and inspection do not contact a provider.

## First session

Pair within ten minutes. Only the manual `start` command prints a private URL. Do not share it or capture it in diagnostics. The one-use code is carried in a fragment and removed during pairing. A browser refresh uses the local session cookie. Restart the service to pair again after expiry or losing the session. Only one local service may own a data root. The port is chosen dynamically on numeric loopback.

A new install has no chats. The welcome guide can open an example story, connect an AI, or bring data from SillyTavern (Windows only for now) or a backup; the empty chat page offers the example and the characters again. The example is an ordinary chat with a starter character, written in advance, with two versions of its last reply and a branch: it can be edited, continued with an AI or deleted.

**Writing shortcuts.** The buttons above the message field put marks for an action, speech or an out-of-character note around the selected text or the cursor. **Quick replies** are your own texts there: one press adds the text to the message, or sends it when **Send right away** is on and the field is empty. `{{user}}` and `{{char}}` become the names. On a phone, without quick replies, the bar shows only while you write. **Settings → Appearance** hides it.

**A persona per character.** In the persona button of a chat, **Always start new chats with … as …** sets who you are in the next chats with that character. It comes before the default persona; chats that exist stay as they are, and New chat shows it under the character.

**New chat** lists your characters, last used first; press one to start with its first message. A character whose card has other greetings also shows **Choose the first message**, which lists them all to start from the one you want. When you have personas, **Your persona** chooses who you play in this chat, or nobody; **Default** follows the usual rules. With an empty library it offers the starter characters, and the chosen one joins the library. **Options** holds an optional chat name and, when a preset is set for new chats, **Start without a preset**. A new session in a campaign also needs a character, unless the campaign has a default one. Older chats without a character keep their original scene.

Type a message and press Enter to send; Shift+Enter adds a line. On a phone or tablet, Enter adds a line and the arrow button sends; Ctrl+Enter also sends on a physical keyboard. While no AI is connected nothing answers: the message stays in the box and the page offers **Connect an AI**. Reading, editing, choosing versions and branching work without a connection. Prompt shows the last accepted request when still available for this selection, otherwise a next-turn preview. Counts are estimates.

The round button by the message box shows your persona. Press it to choose another, or nobody; **Change persona** in Session details does the same. The change starts with your next message, and sent messages keep the persona they had. If you edited the persona in use, press it in the list to bring its new version to the chat.

Press the picture of a character, or its name at the top of the chat, to read its card; **See card** in Session details does the same. **Edit character** opens the editor. A chat keeps the version of the card it began with, so after an edit the card offers **Use the new version in this chat**.

**Gallery.** A character can keep up to 60 other pictures. **Add pictures** is on the card and in the editor, under Identity, and takes several files at once. Press a picture to see it larger. **Use as photo** makes it the picture of the character; the one before goes to the gallery. From the card, the chat you are in shows the new photo at once, also on the replies already there, if it was using the latest version; other chats keep theirs. In the editor the choice waits for **Save character**. A copy of the character starts with the same gallery, and backups carry it. An exported card carries only the photo. The AI never sees these pictures.

Use Stop to cancel a reply. A sent user turn remains saved. Inspect and accept or discard the private candidate first. The arrows switch without generation. Continue extends the selected answer. **Regenerate with a request** (the speech bubble) asks what should change, such as "shorter", and writes another version with it. The request is for that version only: it does not enter the chat, the next replies or the memory. **Draft as** your persona puts text in the composer. Only sending it creates a user turn. Text you have not sent stays with its chat and branch, also after closing the app; it is kept on this device, in `drafts.json`, outside the chats and the backups. To fix a message you sent, press **Edit**, correct it and choose **Save and send**: the AI replies to the new text. Editing an earlier message continues in a separate branch and keeps the messages after it in the current one. Whenever a chat ends with your message, **Get the reply to the last message** asks for the answer.

When a story no longer fits in the context limit of the connection, chats with a preset leave the oldest messages out of the prompt. The two latest exchanges stay, or only the last one when both do not fit. If that is still too much, the message is not sent: the chat says how much space it needs and offers a larger limit, and your text stays in the box. Raise the limit only if the model accepts it; longer prompts can cost more. Rollback preserves a recovery branch.

## API Connections

**Settings** shows one part at a time: Connections, Generation, Model Profiles, Appearance, Workspace, Interface mode, Language, Backup and Advanced. On a phone it opens on the list of parts. Generation and Advanced edit the connection chosen in Connections, and unsaved edits are kept while moving between parts. Simple mode leaves out Generation, Model Profiles and Advanced.

Open **API Connections** from the sidebar and choose a provider, or enter a display name, the canonical base URL and its authentication type. Enter a key when required and choose **Save connection**. Confirm the exact destination when saving a new key. The model list loads right after, when the provider offers one: use the suggested model, pick another or type a model ID. Renew session rotates a still-valid cookie and CSRF token for another 12 hours. After expiry restart and pair again.

When the list has more than one model, **Sort models by** offers the provider's order or the name. When the provider publishes prices, as OpenRouter does, each model shows its price in US$ per million tokens (input / output) and the list can also be sorted by lowest price: free models first, then the lowest input price. Models without a fixed token price, such as automatic routers, go last. The choice is remembered on this device.

To change the model from the chat, open **Connection and model** in the top bar and choose one from the list, or type its ID in the search box. Opening it reads the models of the connection in use with one GET, when that connection is connected and allows discovery; the list is kept until the page closes. The price beside a model is an estimate for 100 replies: the context estimate of the open chat (16,000 tokens when it is not known) and 1,000 tokens per reply, at the prices the provider lists. Caching discounts and extra reasoning are not counted. Only the model changes. The context and response limits of the connection stay, and a model profile bound to the connection is removed because it describes one model.

**Fetch models** reads the list again and needs **Allow discovery after approval**. **Test connection** checks the HTTP response from that same models endpoint and discards its body. Each action performs one GET. A successful test establishes the endpoint responded and does not establish inference access or model capabilities. A provider without a models endpoint can still use a manually supplied model ID. Selecting a profile makes no provider request; saving one makes only the model-list request described above.

Use **Save credential**, **Replace credential** or **Delete credential** beside the masked key input. Confirm the saved destination. Required authentication needs a protected credential. Optional uses it when present. Keyless omits authorization and still allows an old record to be deleted. Windows DPAPI retains the encrypted record across restarts, separately from live consent. The status reflects record presence. Delete the old record before saving a different base URL. Use 8–1,024 printable ASCII characters without spaces.

The optional advanced recovery tool is `.\scripts\credential.ps1 -Action set -ProfileId <uuid>` or `-Action delete`. Use the same Windows account and private data root as the saved connection, and verify the destination in the script's local confirmation. The application can read the existing encrypted format after a restart.

**Connected** means the device has your permission to send when you act. A selected profile with a model and its key is connected by default, also after a restart. You can open API Connections from the chat header status. Connection and restoration make no provider request. **Send** starts a chat request. **Stop** cancels an in-flight attempt. A submitted user turn can remain if the assistant reply fails. There are no automatic retries.

Keep secrets out of names, model IDs and paths. These are visible metadata. Backups exclude `connections.json` and encrypted `*.dpapi` files. On a new machine recreate profiles and provision afresh under the intended account. Deleting a file does not revoke a provider key.

## Backup from the app

**Settings → Backup** works the same in the Windows app and on the phone. **Save a backup** writes one ZIP with every chat and branch, characters, personas, lorebooks, presets, images, model profiles and interface settings. API keys and connections are never in it, so connect the AI again on a new device. The file is not encrypted.

**Restore a backup** shows what the file holds and asks before replacing everything in the app. The whole file is sent and checked first, and the library changes in one transaction: a damaged, incomplete or incompatible backup leaves the current data as it was. Model profiles already on the device stay, because its connections can use them. The welcome guide also offers the restore.

**When the library does not open or save.** A notice at the top of the app says when the storage is busy or full, when the last action may not have been saved, when the database looks damaged, and when the app must restart. On Windows, restarting means closing and opening the app, not reloading the page. On the phone, a page in place of the app says what happened before anything is changed:

- **In use** or **could not be read now**: close the app completely or restart the phone. No data was changed.
- **Not found** or **cannot be opened safely**: do not uninstall the app or clear its data. Restart the phone first. **Start empty and open Backup** starts a new library and leaves the old files on the phone, but the app cannot repair or read them. Chats come back only from a backup or an automatic copy, up to the moment it was made.
- **Settings and images are missing**: the chats open; connect the AI again. Images come back only from a backup.
- **From a newer version**: install the newest version over this one.

**Automatic copies.** While the app is open and no reply is in progress, it makes one copy a day when something changed, in the same format as a saved backup. On Windows the copies go to `Obsidian Tavern Backups` in your user folder. On the phone they stay inside the app, where uninstalling deletes them, until you choose a folder on the Android screen; the copies already made move there. If some cannot move, Backup says how many are still inside the app and offers **Try to move again**. **Settings → Backup** can turn them off, change the folder, copy now and restore from the list. Each file is read back and checked before it gets its name.

- It keeps the newest copy of each of the last 7 days that have one, one for each of the 4 weeks before them, and the last 3 made before a restore. If the library suddenly shrinks to less than half, the fullest copy also stays. Only files made by this installation are removed.
- Restoring, from the list or from a file, first copies what is there now. If that copy fails, nothing is replaced. Turning the automatic copies off also turns this one off.
- A failed copy is shown in Settings, and on Home after a week without one.
- The copies are not encrypted, stay on the same device and keep deleted chats until they are removed. The app sends them nowhere, but a sync service will if you choose a folder it watches.

`automatic-backup.json` in the data folder holds the choice and the last copy. The launcher names the usual folder in `TAVERN_BACKUP_ROOT`; with `TAVERN_HOME`, or without the launcher, copies go beside the data. The development server makes none. On Android the app keeps access only to the chosen folder and touches only files named like its copies. After reinstalling, choose the same folder again to see the copies in it.

The ZIP holds `manifest.json`, `data/*.json` with the stored records and `images/<id>.webp`. The records carry the database schema; older records are converted while restoring, in the same transaction and by the same code that updates a database, and a backup from a newer app is refused with `backup-version`. When the schema changes, add the conversion to `convertRecords` and a sample of the previous format beside `test/fixtures/backup-schema-6.json`.

## Everyday chat

- **Conversation list.** Each chat shows its character, the beginning of the last message and when it was. The chat with the newest message comes first, and its branches stay under it. The options (⋯) pin a chat to the top, rename it, start another like it or delete it. A branch can have a name of its own. Selecting the title above a chat also renames it.
- **New chat like this** (list or Details) starts over with the latest card of the character, and the same persona, scenario of the chat, preset, model, lorebooks and automatic memory setting. The story, its summaries, manual memory and author's note stay in the old chat.
- **Versions of the last reply.** Drag a finger sideways over it, or press the left and right arrow keys while the message field is empty. This never asks the AI for a new version.
- **Edit an older message.** **Save edit** changes its text where it is: the messages after it stay, no branch is made, and the AI gets the new text from then on. Other branches keep theirs. The original stays stored: **Back to the original text** in the edit window brings it back. To go on from there another way, choose **Send in a new branch** (or **Save in a new branch**). What the automatic memory already recorded does not change by itself; the app warns when a summary covers the message. Version 0.1.21 and earlier show the original text of such a message and keep the correction.
- **Expand the editor** (the arrows in the corner of a long text field, such as the description of a character, a lorebook entry or a message) opens the same text in a window as large as the screen. **Done**, Escape or Back returns to the field with what you wrote; saving works as before.
- **Hide from the AI** (menu of a message) keeps a message on the screen, dimmed, and leaves it out of requests, lore matching and new summaries. **Show to the AI** undoes it.
- **Delete message** takes out only that message. **Details → Bring back** returns the deleted messages of the branch. Deleting the newest message moves the chat back, and the old end stays in the list as “Recovery”. The text stays in the database until the chat is deleted.
- Facts recorded from a hidden or deleted message leave the prompt too. So do those of its passage for which the memory did not say the message, shown as “somewhere in messages 1 to 8”. An earlier version does not take the place of such a fact, because nobody can tell whether it still holds. Showing the message again brings them back. A summary that already tells what it says does not change; the app warns about it, and the summary can be edited in Memory.
- **Show the time of each message**, with the reading options in Settings, is off by default.

## Search messages and export a chat

**Search library → Message text** finds words in the messages of all chats, of the open chat, or of archived campaigns. All words must be in the message; case and Latin accents do not count. It reads the visible path of each branch, so replaced replies are not found, and shows the newest 50 results. Choosing one opens the chat at that message.

**Manual memory in branches.** A new branch starts with a copy of the manual memory of the one it was made from, also when editing an older message in a new branch. After that each branch has its own text. Branches made before 0.1.22 stay as they were.

**Details → Export this chat** saves the open branch as a text file or as a SillyTavern chat (`.jsonl`). The SillyTavern file keeps the other replies of the AI as swipes. An edit goes along only where the open branch shows it. The SillyTavern file also has the author's note and the scenario of the chat. Neither file has other prompts, settings or connections. To keep everything, use the backup.

## Group chats

In **Characters**, select two to 16 characters and choose **Start group chat**; the first one selected replies first. An existing chat becomes a group under **Details → Characters in this chat → Add**. The same list changes the order, takes a character out of the round and removes it. With one character left, the chat is a normal chat again. Replies already written keep their speaker.

**Details → Characters in this chat → Who replies** has three choices:

- **Who fits**, the start of a new group. Whoever your message names replies first, in the order you named them. Any word of the name counts, or the nickname of the card, with or without capitals and accents, but not short words such as "de" or "Dr.". The others may join in: **Only when called**, **Sometimes** or **Always**, for each one. A card from SillyTavern brings its own number. If nobody would reply, one does. The app chooses by itself, without a request to the AI. "She" or "the captain" call nobody, and a name that is also a common word can call by mistake; the buttons above the message box are there for that.
- **Everybody, in order.** Each character in the round replies once, in list order. Groups from before this choice stay so.
- **Only when I ask.** Your message is sent and nobody replies until you tap a character above the message box.

Older versions of the app open such a group and use the list order.

**Let them talk**, above the message field, makes the characters go on among themselves for 3, 6 or 10 replies. Whoever the last message names goes next, or else a talkative one; nobody speaks twice in a row, and a character out of the round is left out. Each reply is one request to the AI, so the number on the button is the most it costs, besides the summaries of the automatic memory. It ends at that number, at **Stop**, at an error or a reply that waits for your decision, and when you write something, open another screen or close the app. What you write stays in the field, and the reply under way is finished. A connection that reviews every request does not have it, and one with a limit of requests offers only the numbers that still fit.

Each reply is a separate request to the AI. **Stop** ends the round; **Continue with…** goes on from where it stopped. The buttons above the message box ask one character for a reply, also one outside the round. Regenerate, New alternative and Continue keep the character that wrote the reply.

Each request has only the card of the character that replies. The chat history names who said each line, and a short instruction tells the AI whom to write as. If the reply starts with the character's own name, the name is removed; if it goes on to write a line for another character or for you, it is cut there. Replies with tracker blocks are not cut. Lorebook filters and `{{char}}` follow the character that replies.

**Greetings**, beside **Start group chat** in **Characters**, chooses who greets: **Only the first character**, the one you selected first, or **Everybody**, in the order you selected them. A character without a first message stays silent. The greetings of the others are messages of the chat: they can be edited, regenerated, hidden or removed, they go to the AI with the history, and a later change of a card does not change them. They ask for no reply, so nobody is waited for until you write. **New chat like this** greets the same way, with the cards as they are then.

**Groups from SillyTavern** come with the folder import, on Windows, one chat here for each group chat there. Import the characters in the same run, as the card files say who is who. Each message keeps who said it. The order of replies comes along (its pooled order becomes **Who fits**), and muted members stay out of the round; if all were muted, the chat replies only when asked. A character without a card in the library keeps its name in the messages, but takes no part; add it later in **Details → Characters in this chat**. A group has up to 16 characters here. A group without a chat brings nothing, and the result says so. Its joined cards, the time of its auto mode and its picture do not come along. In 0.1.26 and earlier these chats open, but may show the wrong name beside a message.

Not available yet: joined cards. Shadow memory evidence and its catalog skip group chats. The lorebook simulator uses the character that started the chat.

## Translating messages

With an AI connected, every message and the opening greeting have a **Translate** button. It shows the message in the language of the app, or in the one you choose in **Settings → Language → Translate messages into**. **Hide translation** brings the original back. Each translation is one extra request to the connected AI, sent only when you tap, and it counts toward your request limits. While it runs, the same button stops it; a provider may still charge for a stopped request.

A translation is only for reading. It is never saved in the chat, copied, edited or sent to the AI, which keeps reading the original. The app keeps it until it closes or reloads, so going back and forth costs nothing more. Trackers and other structured blocks of a preset stay in their original language. The look that preset or card rules give a message stays too. When a rule changes the story text itself, the translation shows without that look. A refused or cut translation is not shown. One message is translated at a time, and on a local server your next message to the story goes first.

## Automatic memory

When a chat nearly fills the context of its model, the app offers once to summarize its oldest messages. The offer says how many messages and extra requests that takes now. Until you accept, nothing extra is sent. On a phone the offer waits until the keyboard is closed. **Details → Automatic memory** changes the choice later, for all branches of the chat.

Summaries are written after a reply, one request at a time, by the connected AI and only through that connection. They start when the messages fill 80% of the space that the preset, character and other instructions leave for them, and stop when the remaining messages take about half of it. The last two turns stay word for word, and more of them where they fit. When the instructions leave too little room even for two turns and your next message, those that will not fit are summarized too, so that the AI gets every message whole or as a summary. Such a chat needs a summary after almost every reply, and the app then suggests a larger context limit for the connection, once for each limit. The chat keeps every message. On a server without HTTPS, such as a local one, your next message interrupts the summary, which starts over after the reply. When the provider refuses a request because there were too many, the memory waits about a minute, or as long as the provider says up to five minutes, and then goes on by itself. It goes on sooner when a message of yours is answered and the next one may not fit beside the messages that have no summary yet. After three refusals of its own in a row it stops until the next reply or a retry. A message of yours that was refused stays in the chat with a button to retry it.

In a very long story the summaries themselves fill their share of the prompt: a quarter of it, or less when a large preset leaves little room. The oldest are then joined into a **chapter**, with one more request each time. A chapter that is joined again is written from the first summaries inside it, where they fit in one request. Summaries you edited, pinned or turned off are never joined, and a chapter that is not shorter than its summaries is dropped. The number of requests in the offer includes the chapters expected now, so it is approximate.

Where the connection allows answers of 2,048 tokens and the request fits, the same request also keeps a list of **facts**: who has which object, open promises and dangers, secrets and who knows them, lasting injuries and changes between people. A second, short request then compares the list with the new summary and corrects what is outdated, so each summary takes two requests; the offer counts both. If that review fails, the list stays as it was and the summary is kept.

**See memory → Facts** lists them by kind, with who knows each one and a link to its message. The list can be wrong or out of date, so check it: a fact with a name or number that its messages do not have asks whether it is right. **Change** edits a fact, pins it or ends it; ended facts can be restored below the list. Your text stays until you change it: when the story moves on, the screen shows what the AI suggests, to use or to ignore. Going back to an earlier message takes back what came after it. While the chat uses summaries, each reply also gets the facts, up to 8% of the prompt and without an extra request: pinned ones first, then those that share words with the last messages, then the newest. Each goes as a note with the number of its message and who knows it, and the AI is told that later messages count more. A fact that asks whether it is right waits for your answer, and facts from a summary that is off are not sent. The prompt inspector shows what went (`context/story-facts`).

A chat summarized before there were facts, or through a connection with short answers, lacks them for those messages. **Facts → Look for facts** reads these messages again, oldest first. The screen first says how many extra requests that takes at most, and nothing is sent until you tap. It runs in the background while you write; new summaries and, on a local server, your messages go first. **Stop** ends it, and what was read stays. It never makes more requests than the number you accepted, and it ends when the app closes or the connection changes; tap again to go on. A passage the AI refuses is skipped and can be tried again with **Continue**. Facts that later messages already have are joined with them and compared once with the later summaries. Your summaries and corrections do not change, and messages under a summary that is off are not read.

Turning a summary or chapter off keeps its facts in your library and leaves them out of replies, new summaries, reviews and searches for older facts. A fact that those messages changed or ended counts as it was before them. Turning it back on makes those facts available again; what the story said about them meanwhile updates the same facts. If a summary, review or search is already using that passage, the app stops the job and discards its pending answer. It cannot recall a request the provider already received. You can resume a stopped search from **Facts**.

With every reply, the app also looks in the summarized messages for uncommon words of your message and sends up to three exact passages. This makes no extra request. It finds words, not meanings: "boat" does not find "ship".

A refused, cut or failed summary is not saved. The app shows a notice and tries again after the next reply or with **Try again**. Turning memory off or changing the connection stops the current summary; a provider may still charge for a request already sent. Summaries are not written while a limit of requests or tokens is set for the connection.

**See memory** opens the memory of the chat. **Summaries** shows what each summary says, which messages it covers and a way to open them. A chapter also shows the summaries it joins. In Advanced mode you can also correct it. **Edit** changes the text, and automatic summaries never replace your version. **Redo with AI** makes one request, also under a request limit, and shows the new text beside the saved one; nothing changes until you save it. **Send to the AI** keeps a summary first when space is short (pinned), or turns it off, which leaves out its messages too. Changes apply to every branch that has the same messages, and need memory to be on.

## Notice when a reply is ready

**Settings → Interface mode → When a reply is ready** tells you that a reply ended, or failed, while you were doing something else. There is nothing while you are looking at the app, and nothing when you stop the reply yourself. A round of a group chat tells once, after its last reply.

- **Phone:** a notification, on unless you turn it off. Press it to go back to the chat; opening the app removes it. It says only "Reply ready" or "The reply failed", never a part of the story, because a locked screen shows it. Android must allow notifications for Obsidian Tavern.
- **Computer:** a short sound, off until you turn it on. A failed reply has a lower sound.

## Listen to a message

**Listen** reads one message aloud with a voice of the device. On a computer it is a button of the message; on a phone it is under **…**. The same button stops it, and so do another message, another chat or leaving the chat.

It reads only the story: no Obsidian panels, code or formatting marks. When the translation is on the screen, it reads the translation. The language comes from the text. Nothing is sent to the internet or to the AI, and online voices are not offered.

**Settings → Interface mode → Listen to messages** has the voice of each language, a button to try it, and the speed. When the device has no voice for a language, the app says so; add one in the speech settings of Windows or Android.

## Look of the chat

**Details → Message style and image**, or **Settings → Appearance**, changes how the chat looks. Nothing here goes to the AI.

- **Message style:** *Lines* is the usual one. *Bubbles* puts your messages on the right and the others on the left. *Document* reads as one text, without pictures. It is the same in all chats.
- **Background image:** a PNG, JPEG or WebP image up to 32 MiB, the same in all chats or only in one. A chat can also have no image while the others do. **Soften the image** sets how much of the page color covers it, so that the text stays readable.

**New chat like this** keeps the image of the chat. Backups carry the images. An image that nothing uses any more is deleted.

## Scenario of one chat

**Details → Change scenario**, or the card of the character in the chat, gives one chat its own scenario (up to 16,000 characters) in place of the one of the card, in all its branches. It counts from the next reply on; the greeting and other messages already in the chat stay. The card and other chats with the character do not change. In a group it takes the place of the scenario of every member. `{{user}}` and `{{char}}` become the names, and lorebook entries that look at the scenario see this text. **Use the scenario of the card again** removes it. **New chat like this** keeps it. SillyTavern chats bring theirs when imported, and an exported SillyTavern file carries it.

## Author's note

**Details → Author's note** holds a short direction (up to 4,000 characters) that goes with every reply of one chat, in all its branches. **Messages after the note** sets its place: with 4, it goes before the last 4 messages; with 0, after the last one. `{{user}}` and `{{char}}` become the names in use. **Use this note** turns it off without deleting it. Closing the details saves the note; to remove it, empty it and choose **Remove note**. Drafts of your own message do not receive it. The note is never cut to fit: if the context is too small, the app says so before sending.

**The Obsidian preset** comes with the app. The first time a version that has it opens, it joins the library and becomes the preset of new chats, unless you already chose a preset or none. Existing chats do not change. If you delete it, it stays deleted until the app brings a new version of it or you restore a backup. The preset is private and is not in the repository: put its file at `bundled/obsidian-preset.json` before you build. A build without the file prints a warning and has no preset.

**Presets.** The SillyTavern folder import also brings the chat presets (`OpenAI Settings`) with their regex rules and your global rules. A single file can be imported in the Preset editor. Nothing changes in your chats until you choose a preset. Parts this app cannot send yet, such as prompts with `{{random}}`, are saved switched off, and the result lists them. Temperature and other generation values are not applied.

Importing a SillyTavern chat brings its note. Notes set to appear every few messages, or outside the chat, are placed inside the chat for every reply, and the import says so.

## Lorebooks in a chat

Open a chat, then **Session details → Lorebooks in this chat**, and check the books this chat uses. One press saves the choice and lets the AI get the entries whose keywords come up. The list also shows in Simple mode once you have a lorebook, and **Create, import or edit** opens the lorebook screen. When you edit a book, the chats that used its latest version use the new one from the next message on, and the screen says how many. A chat keeps its version when you chose an older one in Bindings, or when a reply is not finished; the list says so, and turning the book off and on takes the latest. Order, older versions and limits are in **Lorebooks → Bindings**.

A character can bring its own lorebooks: **Open editor → Lorebook → Lorebooks for new chats**. A book imported with a card is already on there. New chats with the character start with those books on, in their latest version, and **New chat** names them under the character; **Options → Start with the character's lorebooks** leaves them out of one chat. A group chat starts with the books of all its members, so each of them can know what those books say. Chats you already have do not change.

## Lorebook filters

In the lorebook editor, **Advanced activation → Who it applies to** limits an entry to some characters, character tags or personas. **Any of these** needs one match among the items with that rule, **Required** must always match, and **Excluded** leaves the entry out. Without a filter the entry works in every chat. The activation preview and the prompt inspector say when an entry was left out by its filter.

The placements **Start of author's note** and **End of author's note** put an entry beside the chat's note. In a chat without a note it goes before the last 4 messages; with the note turned off it is left out.

## Delete library items

Characters, personas, lorebooks and presets have **Delete** next to **Archive** (characters also in the batch bar). Archive hides an item and can be undone; Delete asks first and cannot. An item that no chat uses is erased with all its revisions and the images only it used. When a chat still names one of its revisions, the item leaves the library but those records stay stored, hidden, so the chat keeps working; they are erased by a later deletion, of items or of the chats that used them, once nothing uses them. Campaign defaults, the default persona and the lorebooks attached to characters let go of a deleted item, so new chats never use it.

## Delete chats

**Delete** in the options (⋯) of a chat in the conversation list, or **Delete session** in its campaign, erases the chat after a confirmation: all its branches, messages, alternatives, author's note, memory and settings. It cannot be undone. Library items stay, except those already deleted that only this chat still used. A chat with a reply in progress has to wait for it. If the open chat is deleted, the next one opens; after the last one, the chat page is empty. A backup made earlier still has the chat, and restoring it brings the chat back.

## Database, backup and recovery

The commands below work on a checkout.

The default local file is `.data\stories.sqlite` in this checkout. Keep private files, backups and temporary roots out of version control. Set `TAVERN_DATA_ROOT` in the launching shell to choose a different local, owner-restricted directory. Do not use a network share. Stop the running server with Ctrl+C before maintenance. Confirm the source data root is correct and contains the expected database.

```powershell
$env:TAVERN_DATA_ROOT = Join-Path $PWD '.data'
$backup = Join-Path $PWD '.data\before-upgrade.sqlite'
.\tavern.cmd start backup $backup
$env:TAVERN_DATA_ROOT = Join-Path $PWD '.data\restored-check'
.\tavern.cmd start restore $backup
.\tavern.cmd start
```

Choose a new filename and unused restore root each time. The backup also saves `model-profiles.json` and `workspace-preferences.json` beside the database file, as `<backup>.model-profiles.json` and `<backup>.workspace-preferences.json`; restore copies them into the new root when present. Keep them with the database file. Credentials are never copied. Backups contain private data and are unencrypted. Move protected copies to independent storage under the owner's control. The backup command creates a consistent SQLite snapshot and verifies it. Restore verifies the source, refuses to overwrite an existing destination and verifies the new file. Pair with the restored service, inspect the expected chat, selected reply and branch, then decide which root to keep. Stop it before switching. Retain the original until recovery is confirmed.

An empty root initializes schema version 6. Older versions are migrated in one transaction, which adds the missing library, campaign, preset and lorebook tables and places existing conversations in **Chats without a campaign**. Startup checks foreign keys, SQLite integrity, revision ancestry and snapshot consistency. Future or unrecognized schemas are refused. Before any later migration, make and rehearse a verified backup using the matching application version. If startup reports a lock, check for another running server. If integrity fails, preserve the database and any sidecars, stop writes and restore into an unused directory. Do not delete locks, bypass checks or lower system protections. A crashed generation is marked interrupted on reopen. No provider request is replayed.

## Test environment notes

### Story world in the Inspector (experimental)

Off by default. In Advanced mode, turn it on in **Settings → Workspace**; it then appears in the Inspector's overview, on Windows and Android. It shows the place, the people and the relationships that the World and Relationship trackers of a chat describe, with the message each came from, at any message, and what changed since another message or branch.

It also lists who knows each fact of the automatic memory and, under **What changed**, how those facts changed and which are over, with their messages. A fact that is over keeps its last text there. New ends name their message when the answer of the AI did; older ones, and those found by the check after a summary, only say between which messages. The memory often does not say how something ended.

**Stated by the trackers** lists people, items and quests, when the preset of the chat has the Status, Inventory, Quests, Party or NPC trackers on. It shows what they last said and before, with the messages. Nothing there is confirmed by you. What a reply leaves out stays in the list, two values in one reply are both shown, and an item with another owner is listed apart, because it may be another one.

Names count as the same only without regard to capitals and spaces: "avó" and "avô" are two people.

It reads the replies again each time it is opened. It changes no prompt, makes no request and saves nothing. A chat whose preset has no such trackers shows only the names of its cards and personas. Messages you hid or removed do not count. Names that look alike are pointed out, never joined. Trackers can be wrong, and being listed in a scene does not prove that somebody is there.

### State of the story, per chat (experimental)

Off by default. In the details of a chat, under **State of the story**, turn on **Remind the AI of the state of the story**. Neither Advanced mode nor the Inspector is needed. The app then follows relationships, items and quests from the trackers of the accepted replies, and adds a few lines to a request about what still holds and the messages sent no longer say. It makes no request of its own and asks nothing.

A lasting change, such as a new owner, counts only when the text of a reply tells it. Where only a tracker says so, the AI gets it marked as probable, beside what was known before. What the text speaks against, and what is over, is left out. **See what the app remembers**, below the switch, lists it in any chat, with a link to the message each value comes from. You never have to open it, and opening it changes and sends nothing. If something is wrong, open its line: **It is right** and **Not that** settle a doubt, **Correct** takes your text, **No longer true** makes it unknown from now on, and **Undo** takes your last decision back. A correction stays when the AI repeats the same mistake, until the story tells something new. **Add to the story** and **Add something** take what no reply said, such as with whom a thing is now. That works with any preset, with none, and without trackers. The app does not notice by itself when something you added stops being true, unless trackers say so: change it there. Where the switch is on, the AI gets what you corrected or added with the next message, as a note it can still ignore, so do not write a secret there. Editing the message a correction is about drops it, and the list says so. A full backup has the corrections; the export of one chat does not. If the reading is not ready in 1.5 seconds, the request goes out without it. With full lists of trackers in every reply there is seldom anything to add. The trackers can be wrong, and so can the state.

### What the AI is told, in the Inspector (experimental)

Off by default, in the same place: **Settings → Workspace**, in Advanced mode. For the next request it lists which facts of the automatic memory are in it, through which part (the list of facts, a summary or the messages), and who is recorded as knowing each. **Who replies** chooses the character. It also points to summaries that may be out of date and shows what fills the request.

It explains a request and changes nothing in it. A character recorded as not knowing a fact can still use it, because the same AI reads the whole request.

### Long chats

Only a part of a long chat is drawn, and more appears as you scroll. **Go to the latest message** leads back to the end. The search of the app finds every message; the browser's Ctrl+F finds only what is drawn. **Export** of one chat has its messages, their other versions and the author's note, without summaries and facts: use a backup to keep those.

### Shadow memory catalog (experimental)

The opt-in catalog keeps references only, not transcripts. It keeps up to 32 branches, removing stale checkpoints first and then retaining the most recently verified branches (ties use ascending branch ID). When an inspection detects that a branch has lost its eligible character binding or no longer exists, it removes the old record from an existing catalog. Changing the selected configuration rechecks the scope; archiving a campaign does not delete its canonical history. Deleting a chat discards the whole derived catalog, which is built again when next used. A single branch cannot be deleted.

An append checks new canonical revisions against the in-process verified prefix. An on-disk checkpoint is not a certificate: a change to an earlier reference can persist until an explicit Inspector check compares the full scope. A localized inconsistency repairs only the affected branch; recognized physical/schema damage can recreate the derived SQLite. Unknown versions are not replaced automatically. None of these repair paths modifies the canonical database. There is no FTS consumer or automatic prompt use.

The manual cleanup tries both independent stores and reports which succeeded. A Windows file lock can leave one store or some of its SQLite auxiliary files in place; release the lock and retry. Turning Shadow or the catalog off stops new work but does not delete files. Fixed derived paths reject hardlinks and symlinks on inspection, not a guarantee against concurrent replacement by another process with local write access.

Vitest uses per-file temporary roots and a Node network guard. Playwright uses isolated contexts with same-origin routing. Both need working loopback sockets. If a restricted runner returns `EACCES` for `127.0.0.1`, use an authorized local PowerShell session with normal loopback access and retain all test guards. No real endpoints or credentials are part of these commands.


## Owner-controlled sessions

**Connected** permits the supported user-initiated chat operations with the saved model's per-request limits. To set your own limits, choose **Disconnect**, open **Optional limits** and connect again: they can cap the number of requests, cumulative estimated tokens, lifetime or allowed operations. The token allowance counts estimated input plus the full output reservation before each request. Failed or cancelled operations are not refunded. Local limits cannot guarantee a spending cap. Choose free access only if you have confirmed its terms with the provider. The application does not verify prices or eligibility.

Access without limits comes back after a restart while the profile and its key stay the same. Access with your own limits lasts for the app session only, and the app does not replace it with unlimited access: connect again. **Disconnect** revokes permission, also for the next start. Profile selection, saved settings changes and credential replacement or deletion can require reconnecting. Choose **No AI connected** to stop using any connection. Keep live-access files out of backups.

For diagnostics, choose **Use per-message review for diagnostics** under **Optional limits** on the selected disconnected profile. Review the exact messages, model and destination before authorizing a single send. The review expires after two minutes. Under **Generation**, enable **Show provider-exposed reasoning during streaming** only if you want to inspect the transient text during a request. The preference stores a boolean and the text is cleared when the request ends.

Only check parameters the provider supports. Unchecked options are omitted. Custom options are restricted to Min P and repetition penalty. Keep the default stream terminator unless you have verified compatibility. Select the literal inline filter your provider uses. Exposed textual fields can be shown temporarily by consent. Unsupported formats may look like ordinary text. Review partial responses before accepting. A partial can be resumed only by a deliberate request with matching profile and permission. Resolve candidates before leaving the session. Unsent drafts are temporary.

## Disposable practice

The practice commands are the only ones that use scripted replies in place of an AI. Run `.\tavern.cmd start practice` for the [manual checklist](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_1_3_MANUAL_CHECKLIST.md). The application uses `.data\phase-1.3-practice` only. The local fixture was prepared in this checkout. In a fresh checkout initialize it once with `.\tavern.cmd start prepare-practice` after building. Preparation refuses existing directories. Use the in-app credential controls for this environment. The optional recovery script selects the same practice root with `-Practice`.

To reset only practice, revoke access, remove its local credential in API Connections, stop Tavern, and verify the exact practice folder contains `practice-v1`. Rename **only** `.data\phase-1.3-practice` to a unique private archive name under `.data` in Explorer. Prepare a new practice folder as above. Keep old private copies protected. Never reset the parent, the normal database, `beaver-preview` or `nim-validation`. No reservation files are required for ordinary use.


## Character library backup

This is about the database commands above. The backup in Settings already includes the images.

Character records, saved revisions and collection memberships are included in the SQLite backup. Character images live separately in `character-assets\` under the same data root. Stop Tavern before backing up these files. Keep the database backup and its matching image folder together in private storage. Restore into an unused root, copy the matching image folder into that root and verify the saved character art and history before retiring the source. A v1 database opens with an empty Character Library after migration. Existing chats retain their original character behavior.

Upload local PNG, JPEG or WebP still images up to 32 MiB and 8192 × 8192. The host normalizes them to WebP and stores no source filename. Removal from the editor changes the next revision. Files still used by any saved revision are retained. The editor can delete an unused upload while it still has that upload in view.


## Persona defaults and backup

With several versions of the same persona, give each a **Second name** in its editor. It shows next to the name in every list, never reaches the AI and does not create a revision. Personas imported from SillyTavern start with the title they had there.

Choose a global persona in **Personas**. The current revision is bound when you create a chat. Editing or clearing the default affects future chats. Archiving a persona clears its global assignment and preserves already bound chats. Restore brings the persona back to the library without selecting it again. Persona records and default selection are part of SQLite backups. Keep the shared local image folder with the database backup to restore avatars.


## Campaigns and sessions

Use **Campaigns** to create a campaign, select its optional character and persona defaults, and start sessions with an opening greeting or an empty conversation. Existing conversations appear in **Chats without a campaign** after migration. You can move a session by editing its campaign. This keeps the existing story, branches and message revisions. Archived campaigns remain readable. Restore a campaign to continue generating or editing inside it.

Use **Edit session** to pin another character or persona revision. The session retains its original opening and prior configuration history. Session details identify the configuration that produced the selected reply. **Use preferred profile** performs the standard connection selection and clears any in-session live grant. Simply opening a session leaves the active connection unchanged.

Backups include campaigns, sessions and configurations. Include the shared image folder for campaign covers. Connection permission is never part of a backup.
