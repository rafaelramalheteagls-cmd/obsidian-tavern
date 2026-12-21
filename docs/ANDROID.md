# Android app plan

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

Still open: a large real campaign size; Keystore plugin choice. Stage 1 keeps the synchronous repository contract.

## Stages

1. **Host interfaces (no visible change).** Introduce interfaces for storage, file store, credential vault, outbound HTTP, regex sandbox, image codec and crypto. Move the route handlers out of Fastify registration into framework-free handlers (`(session, body) → reply | stream`). The Fastify server becomes the Windows adapter of those handlers. New domain logic goes into the engine packages, not into `apps/server`.
2. **Android proof of concept.** App shell (Capacitor, approved for the spike; product use still needs approval) with the existing React UI, an in-app dispatcher and the Android adapters. Scope: connect OpenRouter or NIM, chat with streaming, characters with card import, lorebooks, personas. Validated on a real device.
3. **Parity.** The remaining features in Settings, Inspector, Regex Studio, memory and Studio panels; backup export/import between phone and PC; device tests in CI where possible.

## Required before the Android integration

The stage 1 review of the regex sandbox interface (#75) found these items. Each must be done before the Android adapters ship:

- **Sandbox adapters must always settle.** The regex lane runs one batch at a time, so a sandbox whose promise never settles blocks every later display job. The Android worker adapter must terminate the worker and settle at the deadline or on cancel, even if the worker never answers, and its tests must cover a hung worker, a crashed worker and a cancel during the run. The same rule applies to the native HTTP transport and to any other platform adapter that holds a shared lane.
- **No Node built-ins in shared host code.** Done for the provider gateway and the regex service: SHA-256 comes from `@tavern/core` (`sha256Hex`), the retry delay and abort listeners use Web APIs, the Node transport is the separate `@tavern/provider-gateway/node` entry, and the Node regex sandbox and transport are chosen in the Windows composition (`openLocal`, `Profiles`). `test/shared-web-apis.test.ts` keeps these files free of Node imports and adapters. The repository itself is portable too: `@tavern/database/portable` (`SqlRepository` over the synchronous `SqlDatabase` interface), with `node:sqlite`, file backup and restore in the desktop `SqliteRepository`. The derived memory indexes (`memory-catalog.ts`, `memory-shadow-index.ts`, `memory-shadow.ts`) open their files through the `IndexFiles` platform interface (`DesktopIndexFiles` on Windows); an Android adapter must report SQLite failures with a numeric `errcode`, as documented there. Character images are stored through the `AssetFiles` interface (`DesktopAssetFiles` on Windows) and `CharacterAssets` itself is Node-free. `Profiles` and `OwnerAccess` take their platform services explicitly; the Windows composition lives in `desktop-platform.ts` (`desktopProfiles`, `desktopAccess`) and `openLocal`, and the DPAPI grant file in `desktop-grant-store.ts`. The Android composition passes its own documents, vault, transport, grants, indexes, assets, codec and regex sandbox.

## Stage 2 progress

- **Shared host composition (`apps/server/src/host.ts`).** `createHost(repo, platform, options)` builds every service, the route tables and the owner sessions with no transport. The Windows server (`http.ts`, `openLocal`) only picks the desktop services and adds Fastify, the pairing link, the session cookie and the CSRF header. The Android app will pair one owner session and call `host.dispatch()` in process; the same before and after POST hooks run as on desktop. `test/host-portable.test.ts` walks the import graph from `host.ts` and fails on any Node built-in, Node global or desktop adapter; `apps/server/host.test.ts` pairs, creates a chat and streams a generation through `dispatch()`.
- Next: the Android project (Capacitor), the in-app transport behind `apps/web/src/api.ts`, and the Android adapters (OPFS SQLite repository, Keystore vault, native streaming transport with the foreground service, worker regex sandbox, Canvas image codec).

## Known differences

- SillyTavern migration: pick a `.zip` of the `data/default-user` folder instead of a folder.
- Local model backends (Ollama, KoboldCpp, LM Studio, llama.cpp) on the phone are out of scope; they can still be reached on the local network later if wanted.
- Phone and PC keep separate libraries until a sync feature exists; backup files move data between them.

## Stage 2 dependencies

Approved by the owner on 2026-12-21: Capacitor (app shell, Android project, native HTTP), a WASM SQLite build with OPFS support, and a Keystore plugin. Versions will be pinned and recorded in [DEPENDENCIES.md](DEPENDENCIES.md) when they are added.
