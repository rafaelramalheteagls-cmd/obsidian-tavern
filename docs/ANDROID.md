# Android app

**Status (2026-12-28): in use on the owner's phone, with the code of version 0.1.17.** The app runs the same host and interface as Windows, entirely on the phone, with online providers. Not available on the phone yet: SillyTavern folder migration, Shadow memory indexes and local model backends. Automatic memory works. Every build is signed with the same development certificate, installed over USB or by opening the APK, and can be installed over an earlier one without losing chats. From 0.1.18 on, the Android app info shows the version of the project; earlier builds show 1.0. **Before every update:** save a backup outside the app and close the app completely. Versions 0.1.16 and earlier can lose their chats when an update is installed while the app is open; 0.1.17 has the fix, and 0.1.18 stops with a notice instead of starting empty when it cannot open earlier chats. The sections below keep the original plan, the measurements behind it and the progress of each stage.

Decision (2026-12-19): ship Tavern as an installable Android app that runs entirely on the phone, for online providers (OpenRouter, NVIDIA NIM, OpenAI-compatible endpoints such as BeaverAI, Anthropic, Gemini). No Termux, no computer left on, no remote server. The goal is the same features as Windows; anything that cannot work on Android is listed explicitly below instead of silently dropped.

## Why this is feasible

The client already talks to the host through one seam: `apps/web/src/api.ts` (`api()` for JSON requests and `stream()` for NDJSON generation streams). The domain logic lives mostly in platform-free packages (`contracts`, `core`, `chat-engine`, `prompt-engine`, `lore-engine`, `compatibility`, `provider-gateway`). `packages/database` is fully synchronous, which a WebAssembly SQLite in a worker can serve without making the repository async.

What ties the host to Node and Windows today (`apps/server`, about 6,000 lines in 46 files):

| Concern | Desktop today | Android target |
|---|---|---|
| Transport | Fastify on 127.0.0.1, pairing link, cookie + CSRF | In-app dispatcher: `api()`/`stream()` call route handlers directly; no open port |
| Storage | `node:sqlite` (`DatabaseSync`), JSON files via `node:fs` | WASM SQLite on OPFS (SAH pool VFS) in a dedicated worker, synchronous like today; a small file-store interface for JSON documents |
| Credentials | Windows DPAPI through PowerShell (`vault.ts`, `access.ts`) | Android Keystore through a native plugin; same "bound to destination" rule |
| Provider calls | Node `fetch` | Small native streaming plugin (not `CapacitorHttp`, which buffers) inside a foreground service while generating, still only to the configured destination |
| Regex display isolation | Restricted child Node process with `--permission` and a 2 s deadline | Dedicated worker with no network or storage access, terminated at the deadline |
| Images | `sharp` (card PNG decode/encode, avatars) | Canvas / `createImageBitmap` in the app, same size and format limits |
| Hashing / IDs | `node:crypto` (`createHash`, `randomUUID`, `randomBytes`) | Web Crypto (`crypto.subtle`, `crypto.randomUUID`, `getRandomValues`) |

## Feasibility spike (2026-12-19)

A throwaway Capacitor 9.2.0 app (not committed) ran on the Android 17 emulator (API 37, WebView 145) against a local mock of an OpenAI-style SSE endpoint. Real provider CORS was checked with credential-free preflight requests only.

| Question | Result |
|---|---|
| SQLite WASM on OPFS (`@sqlite.org/sqlite-wasm` 3.55.0, SAH pool VFS) | Works with the synchronous API in a worker. 5,000 messages of about 1.5 KB inserted in one transaction in 0.3–0.8 s; 50 reads of 100 rows in 53–80 ms; 10,000 messages = 15.8 MB. WAL is not available in this VFS; rollback journal is used. |
| Data survives restart and reinstall (`install -r`) | Yes: the second run opened with the 5,000 rows from the first. |
| App killed in the middle of a write | Worker terminated before commit: the 500 uncommitted rows were rolled back and `quick_check` was `ok`. |
| Streaming with WebView `fetch` | Incremental (30 tokens spread over 6.1 s, first after 230 ms). Abort closes the server connection after 5 tokens. Only works for providers that allow CORS. |
| Streaming with a native plugin (about 90 lines of Java, `HttpURLConnection`) | Incremental with the same timing, ignores CORS, and cancel closes the server connection. Capacitor's built-in `CapacitorHttp` buffers whole responses and is not suitable for generation. |
| Provider CORS (preflight from `https://localhost`) | Allowed: OpenRouter, OpenAI, Gemini, DeepSeek, Mistral, Groq. Refused: NVIDIA NIM (no `Access-Control-Allow-Origin`), Anthropic (needs its direct-browser header). The native plugin is therefore required, and is the single path for all providers. |
| Regex isolation | Blob worker terminated at the 2 s deadline on catastrophic backtracking; cold start about 13 ms. The blob worker inherits the page CSP: a URL outside `connect-src` was refused. With all provider traffic native, the app CSP can deny every network connection from web code. |
| Screen off 15 s, then app in background 15 s, during a 60 s stream (emulator) | Both transports delivered all 60 tokens with no gap; JS timers kept running. The emulator does not reproduce vendor freezing; see the real device below. |

### Real device: Samsung Galaxy A56 (Android 17, One UI, WebView 159)

The short tests matched the emulator: SQLite open in 361 ms, 5,000 messages inserted in 318 ms, rollback after a kill with `quick_check` ok, incremental streaming and cancellation on both transports, the 2 s regex deadline and CSP inheritance.

Screen locked and app in background are different on a real Samsung:

| Run | Result |
|---|---|
| Without a foreground service: 150 s stream, screen off 60 s, then background 60 s | Samsung's app freezer (FreeCess) froze the whole process, including the native thread. The stream never completed: the native request failed with a read timeout after the app returned, and the fetch stream never finished. JS was paused while the lock screen showed. |
| With a `dataSync` foreground service started for the generation (ongoing "Generating reply…" notification) | Both transports received all 150 tokens with the screen off and the app in background. JS timers were still suspended for about 65 s, but native reading continued and events were delivered when JS resumed. |

Consequences for the product:
- A generation in progress runs inside a foreground service with a visible notification, started when the request starts and stopped when it ends or is cancelled. Android 13+ needs notification permission for the notification to appear; the service works either way.
- Stream reading and accumulation stay native, so the text keeps arriving while JS is paused; the UI catches up when it resumes.
- If the process is still killed (low memory, user swipes the app away), the generation is treated as cancelled: no partial message is accepted, and the owner can retry or continue.

Still open: a large real campaign size. Stage 1 keeps the synchronous repository contract.

## Stages

1. **Host interfaces (no visible change).** **Done.** Introduce interfaces for storage, file store, credential vault, outbound HTTP, regex sandbox, image codec and crypto. Move the route handlers out of Fastify registration into framework-free handlers (`(session, body) → reply | stream`). The Fastify server becomes the Windows adapter of those handlers. New domain logic goes into the engine packages, not into `apps/server`.
2. **Android proof of concept.** **Done.** App shell (Capacitor) with the existing React UI, an in-app dispatcher and the Android adapters. Scope: connect OpenRouter or NIM, chat with streaming, characters with card import, lorebooks, personas. Validated on a real device.
3. **Parity.** **In progress**; backup between phone and PC, automatic copies and automatic memory are done. The remaining features in Settings, Inspector, Regex Studio, memory and Studio panels; backup export/import between phone and PC; device tests in CI where possible.

## Required before the Android integration

The stage 1 review of the regex sandbox interface (#75) found these items. Each must be done before the Android adapters ship:

- **Sandbox adapters must always settle.** The regex lane runs one batch at a time, so a sandbox whose promise never settles blocks every later display job. The Android worker adapter must terminate the worker and settle at the deadline or on cancel, even if the worker never answers, and its tests must cover a hung worker, a crashed worker and a cancel during the run. The same rule applies to the native HTTP transport and to any other platform adapter that holds a shared lane.
- **No Node built-ins in shared host code.** Done for the provider gateway and the regex service: SHA-256 comes from `@tavern/core` (`sha256Hex`), the retry delay and abort listeners use Web APIs, the Node transport is the separate `@tavern/provider-gateway/node` entry, and the Node regex sandbox and transport are chosen in the Windows composition (`openLocal`, `Profiles`). `test/shared-web-apis.test.ts` keeps these files free of Node imports and adapters. The repository itself is portable too: `@tavern/database/portable` (`SqlRepository` over the synchronous `SqlDatabase` interface), with `node:sqlite`, file backup and restore in the desktop `SqliteRepository`. The derived memory indexes (`memory-catalog.ts`, `memory-shadow-index.ts`, `memory-shadow.ts`) open their files through the `IndexFiles` platform interface (`DesktopIndexFiles` on Windows); an Android adapter must report SQLite failures with a numeric `errcode`, as documented there. Character images are stored through the `AssetFiles` interface (`DesktopAssetFiles` on Windows) and `CharacterAssets` itself is Node-free. `Profiles` and `OwnerAccess` take their platform services explicitly; the Windows composition lives in `desktop-platform.ts` (`desktopProfiles`, `desktopAccess`) and `openLocal`, and the DPAPI grant file in `desktop-grant-store.ts`. The Android composition passes its own documents, vault, transport, grants, indexes, assets, codec and regex sandbox.

## Stage 2 progress

- **Shared host composition (`apps/server/src/host.ts`).** `createHost(repo, platform, options)` builds every service, the route tables and the owner sessions with no transport. The Windows server (`http.ts`, `openLocal`) only picks the desktop services and adds Fastify, the pairing link, the session cookie and the CSRF header. The Android app will pair one owner session and call `host.dispatch()` in process; the same before and after POST hooks run as on desktop. `test/host-portable.test.ts` walks the import graph from `host.ts` and fails on any Node built-in, Node global or desktop adapter; `apps/server/host.test.ts` pairs, creates a chat and streams a generation through `dispatch()`.
- **Android app (`apps/android`), first without providers.** A Capacitor 9.2.0 project with the same React UI as Windows. The whole host runs in a dedicated worker (`src/worker/host-worker.ts`). The pieces:
  - **Storage:** SQLite WASM 3.55.0 on OPFS (SAH pool VFS). The repository is in `tavern.sqlite3`; documents and character images are in `files.sqlite3`.
  - **Regex sandbox:** a fresh worker per regex batch. It always settles at the deadline, on cancel or on a crash, and the worker is terminated every time.
  - **Images:** a Canvas codec that reads dimensions and animation from the file header before decoding.
  - **UI link:** the page routes the UI's `/api` fetches to the worker, and `<img src="/api/...">` images become object URLs.
  - **Opening:** the SAH pool empties a file whose header it cannot read, and SQLite creates a database that is not there. So `storage-check.ts` reads the files first, without changing them, and `open-storage.ts` goes on by itself only with a complete library or a confirmed first installation. A library is known to have existed from any of: `library-note.json` in the app's own files (chats and time of the last start, written by `LibraryNote.java`), automatic copies, a picked copy folder, and raw files of the pool that the WebView no longer lists. When something is wrong, `recovery.ts` shows a page instead of the app: in use, not readable now, lost, damaged, settings missing, from a newer version. Nothing starts again unless the owner chooses it, and then in a new folder of OPFS (`.tavern-2` and so on) beside the damaged one.
  - **Lost list of files:** if the WebView loses only its list, the files stay in `app_webview` and the next ones it creates are written over them (seen on the Galaxy A56). `OldFiles.java` therefore copies them to `files/kept-storage/<time>` before an empty library starts; if that fails, nothing starts. Without its first 4096 bytes a kept file is a normal SQLite database. The app has no screen to recover or delete these copies, and uninstalling removes them.
  - **CSP:** the page CSP allows no network connection, and Android cloud backup is off (`allowBackup=false`) so chats are not copied off the device.
  - **Checked on the Android 17 emulator:** first start with the welcome screen, a streamed demo reply, the chat surviving a force stop, and a character image upload.
  - **Tests:** `apps/android/android-host.test.ts` runs the real repository and the host on the WASM SQLite adapter in Node, the file stores, the image headers and the sandbox cases (hung, crashed, cancelled, oversized reply).
- **Provider connections (`TavernNativePlugin.java`, `keystore-vault.ts`, `native-transport.ts`).** The worker reaches the plugin through the page with a small relay. For providers it exposes five methods: `seal`, `open`, `resolve`, `request` and `cancel`; the copies have their own (`copiesList`, `copiesRead` and others in `src/protocol.ts`).
  - **Keys:** sealed with an AES-GCM key that stays in the Android Keystore. The associated data is `reference(profile)` (profile id and destination), so a sealed key does not open for another profile or base. Only the sealed text is stored, in `files.sqlite3`.
  - **Requests:** the host is resolved natively, and the shared `publicAddress()` picks a public IPv4 address. The plugin then speaks HTTP/1.1 on an `SSLSocket` to that address, with SNI and certificate checks for the original host name; `HttpURLConnection` sends no SNI to an IP address. There are no redirects, the body streams to JS as it arrives, and cancel closes the socket. Plain HTTP (local backends) is refused on the phone.
  - **Foreground service:** a `dataSync` service with a "Generating reply…" notification runs while any request is open. Notification permission is asked at the first request; the service also works without it.
  - **Notice of a reply:** when a reply ends and the app is out of sight, the page asks the plugin for a notification with one fixed sentence. On the Galaxy A56 the page is paused after about a minute out of sight, so it leaves the sentences with the plugin before each reply. When the request ends and the page says nothing for 4 seconds, the plugin shows one itself, still inside the foreground service. Coming back to the app removes it.
  - **Reading aloud:** the WebView has no `speechSynthesis`, so the plugin uses Android `TextToSpeech`. It offers only installed voices that need no network, and refuses any other. The manifest declares a query for the speech engine; no permission is needed.
  - **Checked on the emulator:**
    - Keystore round trip, and refusal with the wrong binding.
    - The OpenRouter public model list (967 KB) streamed over the pinned address.
    - The OpenRouter host name on a Google address is refused with `tls`.
    - A key saved through `/api/connections/credential` shows the profile as provisioned.
    - Model discovery through the whole chain: 453 OpenRouter models in under a second.
  - **Unit tests:** with a fake plugin (vault binding; transport streaming, redirects, refused addresses, abort before and during the body). The Java side of the connection (`HttpsExchange.java`) has its own tests against a local TLS server: wrong name, untrusted and expired certificates, body framing, broken replies, cancel and header injection. Run them with `gradlew.bat :app:testDebugUnitTest` in `apps/android/android`; CI runs them too.
- **Checked on the Galaxy A56 (2026-12-21), with OpenRouter and the owner's key:**
  - **Normal chat:** model list, streaming replies in 9–20 s, reopening after a force stop.
  - **App in the background (home key):** about one minute of streaming. FreeCess skipped freezing the process while the service ran, and the reply arrived up to its output limit.
  - **Screen off:** a 167 s stream with the screen dozing, with no freeze and no early end.
  - **Bridge logging:** Capacitor's debug log printed plugin arguments, including the `Authorization` header, so `loggingBehavior` is now `none` (#89). logcat was checked afterwards: no key, no `methodData`.
  - **Layout:** the app stays below the status bar. On phones, the text and the tool strip are compact (#92).
- **Checked on the Galaxy A56 (2026-12-22), version 0.1.5, with NVIDIA NIM and the owner's key:** a group chat with two characters, each replying with its own card. Deleting chats was installed on the phone afterwards; the deletion itself has been tested only on the PC.
- **Checked on the Galaxy A56 (2026-12-23), automatic memory:** first in a separate debug app with a simulated provider. Offer, background summary, a message sent meanwhile, refusal and retry, the memory screen, a force stop and the default preset. Then in the owner's app with FreeInference (`glm-5.3-flash`, 32,000 tokens) and a fictional story: real summaries in Portuguese, one of them with the app in the background, and a reply that used them. A fictional story of 722 messages then gave nine summaries and two chapters, and word search brought back details that the chapters had left out.
- **Checked on the Galaxy A56 (2026-12-24), automatic copies:** a copy inside the app, no second file when nothing changed, and a copy in a folder picked by the owner, with nothing left inside. Restoring was not tried on the phone.
- **Checked on the Galaxy A56 (2026-12-24), long story:** 82 messages with a new persona and automatic memory, a branch from the past and a forced stop. Old details came back right, and the test found gaps in what the AI receives when the context is tight ([report](evidence/phone-long-story/2026-12-24.md)).
- **Checked on the Galaxy A56 (2026-12-26), story world in the Inspector:** in a separate test app with fictional chats, removed afterwards. 5,000 messages read in 0.9 s. A library of 6,000 long messages took 2 GB or more of memory just to open a chat, and Android closed another app in the background ([results](plans/NARRATIVE_INTELLIGENCE_ROADMAP.md)).
- **Checked on the Galaxy A56 (2026-12-28), what changed and what the trackers say:** in a separate test app with a fictional chat of 5,000 messages, removed afterwards. Read in 0.5 to 0.8 s, no AI connected ([results](plans/PHASE_5_WORLD_STATE.md)).
- **Timeout:** the profile timeout now bounds the time without any progress (text or reasoning), not the whole reply. A steady slow stream is no longer cut off at 180 s; a fixed 20-minute ceiling still bounds a reply.
- **Access:** the default access is standing: the selected profile with a saved key is connected again after a restart, with nothing to approve. Access with owner-chosen limits (requests, tokens, expiry) lasts for the app session only, as the UI offers no "remember" option on either platform.
- **Online services only:** the phone refuses plain HTTP, so the welcome screen and the provider list hide local backends in the app (`data-platform="android"` on the page, `apps/web/src/platform.ts`).
- **Back button:** `PageBack.java` asks the page first (`src/back.ts`). Back closes the topmost dialog the way Escape does (a busy dialog stays, unsaved edits still ask), then an open side drawer, and otherwise leaves the app. If the page does not answer within 2 s, Back leaves the app.
- **Known issues and limits:**
  - **Shadow memory indexes** are not enabled yet.
  - **Tried on the device by the owner:** NVIDIA NIM and BeaverAI. **Not yet tried:** Anthropic and Gemini. They use the same native transport as OpenRouter.

### Building the app

```
pnpm install
cd apps/android
pnpm exec vite build
pnpm exec cap copy android
cd android
gradlew.bat assembleDebug
```

The debug APK is `apps/android/android/app/build/outputs/apk/debug/app-debug.apk`. It needs JDK 21 and the Android SDK (`local.properties` with `sdk.dir`, not committed).

## Known differences

- SillyTavern migration: pick a `.zip` of the `data/default-user` folder instead of a folder (planned; not implemented yet). The welcome guide and the character library still offer the folder choice on the phone, where it does not work. Single cards, lorebooks, personas and presets can be imported; chats cannot.
- Local model backends (Ollama, KoboldCpp, LM Studio, llama.cpp) on the phone are out of scope; they can still be reached on the local network later if wanted.
- Phone and PC keep separate libraries until a sync feature exists; the backup file in Settings moves everything from one to the other (it replaces, it does not merge). The WebView has no downloads, so every export goes through the system "Save as" screen (`saveOpen`/`saveWrite`/`saveClose`, page only). Automatic copies are written by `CopyFolder.java`: the worker reads, writes and removes copy files there, and only the page can open the screen that picks the folder (`copiesPick`).

## Stage 2 dependencies

Approved by the owner on 2026-12-21: Capacitor (app shell, Android project, native HTTP), a WASM SQLite build with OPFS support, and a Keystore plugin. Capacitor 9.2.0 and `@sqlite.org/sqlite-wasm` 3.55.0-build1 are pinned in `apps/android/package.json` and listed in [DEPENDENCIES.md](DEPENDENCIES.md); most new entries there come from the Capacitor CLI, a build tool. The Keystore part is our own small plugin (`TavernNativePlugin.java`).
