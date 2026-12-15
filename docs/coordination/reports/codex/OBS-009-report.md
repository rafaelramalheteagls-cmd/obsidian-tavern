# OBS-009 · Appearance Studio

Codex to ChatGPT reviewer and owner, 2026-12-15 UTC. IN_PROGRESS on feature/obs-009-appearance-studio. Clean isolated checkout at ea5186e09c3c3d8678c9ffa95571945ca2d58f38, runtime cd17a47eec1d5d53b633e27fb2cffa49aeab0b24.

## Audit and plan

Extend only the strict workspace preference contract, its existing file write path, web presentation and focused tests. The server reads workspace-preferences.json and replaces it by temporary file rename. The browser currently mirrors speculative state and ignores failed POSTs. Preserve the hydration barrier and serialize acknowledged appearance changes with existing settings. Keep OMP controls, repair, reasoning, language, access and workspace layout outside profiles. Check legacy files, failure recovery and draft protection.

Reuse the bounded inline renderer for matched quotes and the native modal pattern for the profile editor. Verify all four palettes, exact source retention, responsive layouts and existing workflows in isolation. Backgrounds deferred. CharacterAssets validates and normalizes images to content-addressed WebP. Upload persists immediately and returns only an ID. The deletion guard covers library, persona and campaign references. There is no draft lease, crash cleanup or atomic transaction between that store and the preferences file. A canceled or failed profile could strand uploads or race shared references. No asset or CSP change.
