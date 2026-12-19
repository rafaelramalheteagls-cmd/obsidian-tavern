# Android app plan

Decision (2026-12-19): ship Tavern as an installable Android app that runs entirely on the phone, for online providers (OpenRouter, NVIDIA NIM, OpenAI-compatible endpoints such as BeaverAI, Anthropic, Gemini). No Termux, no computer left on, no remote server. The goal is the same features as Windows; anything that cannot work on Android is listed explicitly below instead of silently dropped.

## Why this is feasible

The client already talks to the host through one seam: `apps/web/src/api.ts` (`api()` for JSON requests and `stream()` for NDJSON generation streams). The domain logic lives mostly in platform-free packages (`contracts`, `core`, `chat-engine`, `prompt-engine`, `lore-engine`, `compatibility`, `provider-gateway`). `packages/database` is fully synchronous, which a WebAssembly SQLite in a worker can serve without making the repository async.

What ties the host to Node and Windows today (`apps/server`, about 6,000 lines in 46 files):

| Concern | Desktop today | Android target |
|---|---|---|
| Transport | Fastify on 127.0.0.1, pairing link, cookie + CSRF | In-app dispatcher: `api()`/`stream()` call route handlers directly; no open port |
| Storage | `node:sqlite` (`DatabaseSync`), JSON files via `node:fs` | WASM SQLite on OPFS in a dedicated worker (synchronous access handles); a small file-store interface for JSON documents |
| Credentials | Windows DPAPI through PowerShell (`vault.ts`, `access.ts`) | Android Keystore through a native plugin; same "bound to destination" rule |
| Provider calls | Node `fetch` | Native HTTP through the app shell (avoids browser CORS limits), still only to the configured destination |
| Regex display isolation | Restricted child Node process with `--permission` and a 2 s deadline | Dedicated worker with no network or storage access, terminated at the deadline |
| Images | `sharp` (card PNG decode/encode, avatars) | Canvas / `createImageBitmap` in the app, same size and format limits |
| Hashing / IDs | `node:crypto` (`createHash`, `randomUUID`, `randomBytes`) | Web Crypto (`crypto.subtle`, `crypto.randomUUID`, `getRandomValues`) |

## Stages

1. **Host interfaces (no visible change).** Introduce interfaces for storage, file store, credential vault, outbound HTTP, regex sandbox, image codec and crypto. Move the route handlers out of Fastify registration into framework-free handlers (`(session, body) → reply | stream`). The Fastify server becomes the Windows adapter of those handlers. New domain logic goes into the engine packages, not into `apps/server`.
2. **Android proof of concept.** App shell (Capacitor, pending dependency approval) with the existing React UI, an in-app dispatcher and the Android adapters. Scope: connect OpenRouter or NIM, chat with streaming, characters with card import, lorebooks, personas. Validated on a real device.
3. **Parity.** The remaining features in Settings, Inspector, Regex Studio, memory and Studio panels; backup export/import between phone and PC; device tests in CI where possible.

## Known differences

- SillyTavern migration: pick a `.zip` of the `data/default-user` folder instead of a folder.
- Local model backends (Ollama, KoboldCpp, LM Studio, llama.cpp) on the phone are out of scope; they can still be reached on the local network later if wanted.
- Phone and PC keep separate libraries until a sync feature exists; backup files move data between them.

## Dependencies to approve before stage 2

Capacitor (app shell, Android project, native HTTP), a WASM SQLite build with OPFS support, and a Keystore plugin. Versions will be pinned and recorded in [DEPENDENCIES.md](DEPENDENCIES.md) when approved.
