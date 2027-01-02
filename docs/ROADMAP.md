# Product roadmap

## Direction

Make Tavern better than SillyTavern for long stories while staying easy for people who have never used a roleplay frontend. Design rule: **simple by default, deep on demand**. A Simple mode shows chat, characters, connection and the preset editor; Advanced mode exposes quick presets and modules, lorebook rules and the Inspector. Nothing advanced is removed, only revealed when needed.

The groups below are priorities, not gates. Each change still ships with its own focused acceptance criteria.

Success measures: time from download to first message under 5 minutes; new users connect a provider without help; SillyTavern migration completes without failures; the same features on Windows and Android.

## Now — First ten minutes (new users)
1. **Android app, everything on the phone** for online providers, without Termux or a computer left on ([status](ANDROID.md)). In use on the owner's phone. Still open: SillyTavern migration from a `.zip` (postponed by the owner; until then the welcome guide on the phone offers single cards), memory indexes, a signed release build and tests on other devices.
2. **Guided first run** (done): language, then open an example story, connect an AI, import from SillyTavern or restore a backup.
3. **Connection wizard** (done): provider cards, the model list loading after save, and a plain "Connection works" check (the free models request) with a one-click suggested model per provider (free or low-cost first, only when the provider lists it).
4. **Starter characters** (done), ready to chat (four original characters in EN and PT-BR, offered in an empty library and behind "Starter characters"; one click adds and opens a chat, each with its own scene and portrait), plus "Create from a description": the connected AI drafts the character in the interface language and the owner reviews it in the editor before saving.
5. **Simple and Advanced modes**, Simple by default. First version in: fresh installs start Simple (chat, characters, personas, connection, the preset editor and settings); the Settings choice brings back the Inspector, parameters, model profiles and lorebooks. Settings in Simple show interface mode, connections, appearance, workspace and language; generation parameters, response handling, model profiles and session tools appear in Advanced.
6. **Plain language**, first pass in: Chronicles is now Campaigns (and "chat" for a single conversation), Obsidian Engine is Preset editor, Lorebook Studio is Lorebooks. Campaigns, presets, lorebooks, personas and Nexus/OMP have a short explanation, and empty lists say the next step. EN and PT-BR together. Still open: revisions, bindings and Inspector vocabulary.
7. **One-click Windows install and launch**, first version in: a per-user installer of about 34 MB, a shortcut that opens a paired app window with no terminal, and data kept across updates and uninstall ([details](OPERATIONS.md#windows-installer)). Still open: code signing, a project license, public downloads and automatic updates.

Rule for all new work: domain logic goes into the engine packages, not `apps/server`, so each feature works on both platforms.

## Next — What SillyTavern users still miss
1. Group chat follow-ups (creating a group, list order, asking one character, leaving one out of the round, replies by mention or talkativeness, letting the characters talk for a chosen number of replies, greetings of everybody, and SillyTavern group migration are done): joined cards. [Plan](plans/GROUP_CHATS.md).
2. Lorebooks without technical steps. Done: turning one on inside the chat, new chats start with the books of their character, and chats follow later edits of a book.
3. Lorebook gaps (character, tag and persona filters and the author's-note positions are done): outlet positions, SillyTavern tag ids resolved to names on migration, joined-buffer (cross-message) matching and per-swipe probability rerolls.
4. Preset and regex follow-ups (Chat Completion presets with their own and the global regex rules, card instructions, example dialogue and card regex rules are done): `{{random}}`/`{{pick}}`/`{{roll}}` and chat macros, sampler values from the preset, card regex rules in groups and in chats without a preset, and text-completion presets. CHARX import.
5. Text-completion backends with instruct templates for local models.
6. Quick replies. (Message search and chat export are done.)
7. Native adapter follow-ups: image input, tool use, Gemini safety settings and explicit thinking controls per model.

## Then — Beyond SillyTavern
1. **Automatic memory in prompts:** source-linked summaries the owner can review or turn off, separate from the Shadow pilot below.
   - Stage 1, done: a summary linked to its messages takes their place in the prompt, off by default ([rules](DATA_MODEL.md#world-and-memory-rules)).
   - Stage 2, done: summaries are written in the background shortly before the context fills, after the owner accepts a one-time offer ([use](OPERATIONS.md#automatic-memory)).
   - Stage 3, done: a memory screen to read, edit, redo, pin and turn off summaries.
   - Stage 4, done: chapters join the oldest summaries of very long stories, and word search brings back exact passages.
   - Stage 5, done: a list of facts beside the summaries, so that details survive the chapters: a screen to correct, pin and end them, sending them to the AI as dated notes, and reading them from older chats on request. Next: [more small details](plans/MEMORY_DETAILS.md). What is lost today was mostly never written down. Asking for small details was [tested](plans/MEMORY_DETAILS_TRIAL.md#the-result): 84% remembered instead of 75%, but with more outdated lines, so it is not built in yet.
2. **World Engine:** inventory, relationships and quests kept up to date by itself from accepted replies, without asking the player. The Inspector is only for looking inside. [Plan](plans/WORLD_ENGINE_ACTIVE.md), approved on 2026-12-29. Steps 1 to 3 are built: a chat can have the AI reminded of the state of the story, experimental and off by default. The engine no longer depends on a preset: it takes [observations](architecture/EVIDENCE_BOUNDARY.md), and the trackers of Obsidian RP are the first source. Facts of the memory as a second one were [measured offline and not confirmed](plans/P1_1_MEMORY_EVIDENCE.md): their sentences are not turned into changes. Notes that the model could add to the memory's own answer were [tried offline](plans/P1_2_STRUCTURED_OBSERVATIONS.md), and a [real test](plans/P1_2_STRUCTURED_OBSERVATIONS.md#the-result) stopped after its first four answers: the model noticed every event but followed the form in only one of them, so the notes are not built in. A [shorter form](plans/P1_2_STRUCTURED_OBSERVATIONS.md#step-6-a-second-shorter-form) did better, with 7 of 8 events usable, but one of its four answers left out a field, so by the rules written before this way is closed. A later study of using the good lines of a damaged memory answer ended negative and is not in the app: the text check proves 34% (English) and 20% (Portuguese) of what changed hands. [F0](plans/F0_ADMISSION.md). A test of a second reading that never sees the first one is [prepared](plans/BLIND_VERIFICATION.md), and nothing of it was sent. Bringing back [original passages](plans/EVIDENCE_RECALL.md) instead of facts was measured offline on 2026-12-30 and missed its targets, so the search of old passages stays as it is. Next, by the approved plan of a [pragmatic state](plans/PRAGMATIC_STATE.md): what is only probable is told as probable (step 1) and the player has a list to look at (step 2), which can be corrected (step 3) and added to, also without trackers (step 4), all built. The [real test](plans/STATE_TRIAL.md#the-result) (step 5) is done: the state helps, but a model takes "probably" as certain, so it stays off by default.
3. **Story map:** a visual tree of branches with one-click return to any choice. Built: chat details → Story map.
4. **Continuity repair:** editing the past flags later summaries and knowledge that are no longer supported.
5. **"Why did the model say this?"** in plain language, on top of Inspector Pro.
6. **Automatic context:** one short-to-long memory control instead of manual budgets.

## Later — Platform
- Automatic updates for the Windows app (pairs with Now 7).
- Sync between phone and PC libraries.
- Extensions only if sandboxed and explicitly permitted.
- Creator tools, Laboratory integration and release.

Known limitations: the browser test of the story world in the Inspector failed once in CI without a known cause, and CI now prints what the page showed; when several browser tests run at once, the one of the preset look can fail because its regex rules miss their two seconds. Hybrid message rendering remains experimental. Persona lorebook references are retained for later integration; persona Author's Note placement falls back to the prompt with a warning.

## Done recently
- **Memory:** background summaries (#136), chapters and word search (#138), facts to review (#141), facts in replies (#142) and from older chats (#143). Turned-off summaries stay out of every memory request (#145, #146).
- **Everyday use:** translate a message with one tap (#139), more room for the chat on phones and the preset editor in Simple mode (#148), changing the model from the chat with an estimated cost (#149), Settings one part at a time (#150). In 0.1.16: a chat list with faces, dates, names and pins, hiding or deleting a single message, versions by swipe or arrow keys, message times and starting another chat like this one. In 0.1.17: a notice when a reply is ready (#176), reading a message aloud (#177), a gallery per character (#175), the look of the chat (#174) and low reasoning with one tap when a model writes nothing (#184).
- **Automatic copies:** restoring backups of earlier formats (#151), daily copies on Windows (#152) and on Android (#153).
- **Chats:** group chats (#114), deleting chats (#118), author's note (#112), message search and chat export (#111).
- **Library:** backup, restore and deletion of characters, personas, lorebooks and presets (#109); lorebook filters and author's-note positions (#113).
- **SillyTavern migration:** chat presets with their regex rules and the global ones (#124). Regex rules that change the prompt now run (#127). One lasting permission (#128) covers a preset's display rules, HTML and CSS. Card instructions replace the preset's Main Prompt and Post-History Instructions where allowed, example dialogue is sent in blocks, and regex rules inside a card run once allowed.
- **First use:** Simple and Advanced modes (#99, #100), connection wizard (#101), starter characters (#102, #107), character from a description (#103), plainer names (#104).
- **Default preset:** the Obsidian preset comes with the app as the preset of new chats (#130), and its replies show the preset's own cards, as in SillyTavern, once its display is allowed (#133). Chats with a preset drop their oldest turns from the prompt when the context is full, and new connections start with 32,000 tokens of context and 8,192 for the reply.
- **Platforms:** Android app (#85, #86, #93) with a phone layout (#92); Windows installer (#105). Current version: 0.1.33 ([changes](../CHANGELOG.md)).
- **Long chats:** in 0.1.19, only a part of a long chat is drawn, so 5,000 messages open in 3 seconds on the phone instead of 15 (#214).
- **Story world (experimental):** the Inspector shows how the facts of a story changed (#210, #211), what the trackers say of people, items and quests (#212), and what the AI is told, by character (#206). Off by default.
- **Reliability:** in 0.1.18, the phone never replaces a library it cannot open with an empty one (#192), a failed save or its undo cannot harm the database (#191), and restoring 10,000 messages on the phone takes 7 seconds instead of 148 (#187). Chats no longer lost when the Android app is updated while open (#183), replies that were pending when the app closed (#96), long replies with lore and unsent drafts (#95), story panels on slow starts (#115).
- **Writing with less effort:** quick replies and marks above the message field, a new version of a reply that follows a request, a persona per character, and a scenario for one chat only.
- **Notice of a reply:** a notification on the phone and an optional sound on the computer, when a reply ends and the app is not in front.
- **Listening:** a message read aloud with a voice of the device, without internet or AI, with the voice and speed in Settings.
- **Look of the chat:** a background image for all chats or for one, and messages as lines, bubbles or a document. A character keeps a gallery of pictures, and any of them can become its photo.
- **Everyday friction (#169):** unsent text stays with each chat after the app closes; a card that cannot be imported names the part that does not fit; copies that could not leave the app are shown with a retry.
- Migration validated against a real SillyTavern 1.19.1 folder (431 files, no failures, idempotent re-import). Chats in numbered folders now link by speaker name (PR #63).
- GitHub Actions CI on Windows: type check, unit tests and build (PR #61), plus the browser tests and the Android connection tests (#126).
- First split of `http.ts` and `main.tsx` into route and panel modules (PR #62). Localized built-in campaign title and refreshed README (PR #60).
- Long campaign context profile (PR #58): opt-in session override that drops only the oldest complete turns while protecting greeting, current input, Continue prefix, recent turns, character/persona, manual memory, active lore and instructions; oversized protected plans block without dispatch; Inspector shows the history decision in EN/PT-BR.
- Card identity placeholders (PR #57): user/char placeholders resolved in authorized card fields and openings in both planners, without running macros over card content or rewriting history or originals.
- Context budget diagnostics (PR #56): reports whether context capacity, an input ceiling or output reservation blocked generation; imported card descriptions are projected literally within the per-message limit.
- Import and lore stabilization (PR #55): non-repairable historical OMP skipped only for lore matching, legacy embedded lore metadata preserved, UTF-8 persona TXT import with descriptions up to 32,768 units.
- Lorebook Engine A.2 (PR #54): configurable session budget (tokens or share of available context, with cap), regex keys in a linear-time matcher, secondary logic, recursion with per-entry controls and step limits, probability, inclusion groups, sticky/cooldown/delay from accepted path history, generation triggers, extra scan sources, example and depth positions in both planners, advanced-rule editing and per-entry runtime status in the Studio.

## Shadow memory pilot (R&D-009.1, PR #50)

This pilot is separate from the automatic memory above, which does go to prompts. Shadow mode is off by default. The local Inspector shows narrative evidence with unverified character knowledge. The pilot never adds evidence to prompts.

Accepted limits include a window of 256 assistant revisions per branch and support for individual characters only. The pilot has no embeddings or long-term consolidation. Free-form prose filters cannot guarantee confidentiality.

R&D-015 adds a separate, opt-in persistent catalog of canonical revision references for single-character sessions. It does not change evidence retrieval, the 256-revision window, manual memory or provider payloads. The catalog can be verified or rebuilt from the Inspector, and is deleted by the Shadow index cleanup. Character-scoped projections, incremental FTS updates and automatic prompt use are not implemented.

Performance limit: canonical scanning yields between pages, but SQLite publication during a full build or rebuild is synchronous and can delay concurrent requests. The first background enqueue without a verified prefix may also require a full scan. An exploratory Windows run recorded an approximately 8.7 s publication stall; follow-up runs did not reproduce it, and the cause is undetermined.

## Automatic memory follow-ups

Found in a [long story on the phone](evidence/phone-long-story/2026-12-24.md) with a large preset and 32,000 tokens of context:
- **M01, M02** — Fixed and played on the phone: recent messages were left out of the prompt, and memory wrote after almost every reply.
- **M03** — Fixed and played on the phone: a text about another matter no longer replaces a fact under its old title; it becomes a fact of its own.
- **M04** — Fixed: **New chat** offers the persona.
- **M05** — Reduced and played on the phone: a chapter that is joined again starts from the first summaries, and facts also note who somebody is and whom they have met. A long story still loses small details, because a chapter has a fixed length.
- **M06** — Fixed in the code, not yet played with a real provider: when the provider refuses a request because there were too many, memory waits and leaves the next ones to the owner's messages. In a simulation with a large preset, up to three messages sent during the wait left no message out of the prompt. While the provider keeps refusing memory's requests, old messages can still be left out.

Found in a second long story on the phone (2026-12-26, 36 exchanges with a 67-entry lorebook):
- **L01** — Fixed and played on the phone: only two or three lorebook entries fit in a reply. The default lore budget is now 10% of the input space, at most 4,096 tokens, instead of 512 tokens. A chat with its own budget keeps it.
- **M07** — Fixed and played on the phone (10 exchanges): a character's wrong recollection rewrote a correct fact. The instructions now say that telling the past differently changes nothing, and a fact about a person refuses a text that only reports a contradicting claim. A wrong text that does not say so can still pass.
- **M08** — Fixed and played on the phone, in one question and one short passage: the right fact existed but did not reach the AI, for two reasons. It waited for the owner's confirmation, because "thirty-four" in the story had become "34" and looked invented; numbers written as words in English and Portuguese now count. And the words of the last long replies outweighed the question: the newest message of the user now counts six times as much when facts are chosen. A question that shares no words with its fact can still miss it, and facts already held back stay so until they change or the owner confirms them in **Memory**.

## Shadow pilot follow-ups

Non-blocking:
- **N01** — Discard delayed Inspector context checks after history changes and cancel pending checks when a report is replaced. A stale result can appear until the next check.
- **N02** — Remove orphaned revision references when rebuilding the derived SQLite index after logical corruption. Canonical history remains the source of evidence.

Use focused acceptance criteria for each change, not phase gates. Keep technical references where useful. Historical plans and evidence remain available at [pre-v5 main](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).
