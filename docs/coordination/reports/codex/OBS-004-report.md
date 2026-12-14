# OBS-004 · Quick Generation Parameters

- **State** — IN_PROGRESS.
- **Handoff** — Codex to ChatGPT reviewer and owner, 2026-12-14 UTC.
- **Branch** — `feature/obs-004-quick-generation`.
- **Official dispatch** — `0f4bc9d74e6009179305690b9c9dc4209d110e52`.
- **Runtime base** — `2a5cd76bd93d644cfb2d09e112fcb87360f77d24`, the OBS-003 merge. The dispatch changes coordination files only.

The owner checkout and its untracked materials are outside the task checkout. The planned changes are limited to the Tavern toolbar and editor, the existing Studio save entry point, a shared frontend helper, focused browser tests, and sanitized evidence. Acceptance includes the original Windows suite, ordered access and recovery probes, exact loopback payload comparisons, and bilingual desktop and mobile evidence.

## Audited parameter semantics

| Saved setting | Existing contract |
| --- | --- |
| Temperature | Required saved number, 0–2 inclusive. Sent when enabled and supported. |
| Top P | Required saved number, 0–1 inclusive. Sent when enabled and supported. |
| Context limit | Integer, 512–2,000,000. |
| Response limit | Integer, 1–131,072. The context must exceed the response limit by more than 128. |
| Streaming | Boolean saved preference. A pinned model may prevent streaming. |

Model capabilities can narrow context, output and sampling, and session configuration can supply output or temperature. The planner resolves eligible sampling in order from session override, saved connection, matching scoped model override, model default, then opted-in preset fallback. Only parameters supported by both the connection and a pinned model can enter the request. Optional fields preserve absence, and zero is an explicit number. The panel edits saved values and directs users to the existing Prompt Inspector for compiled values. The Studio model section is linked for the immutable bindings.
