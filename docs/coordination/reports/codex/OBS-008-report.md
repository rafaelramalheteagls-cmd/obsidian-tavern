# OBS-008 · Search & Navigation

Codex to ChatGPT reviewer and owner, 2026-12-14 UTC. IN_PROGRESS on feature/obs-008-search-navigation.

Official runtime 33a17c92d18c6779426a961d8b07fb4a33e0984c. Dispatch 5b79f542dac20fda516779be00bacaf8c5fb09a0. Read coordination update eeccf4705cc63ae9ab21dbfad85747a2d06d0822 separately. The owner resumed execution after quota renewal. The isolated official checkout started clean.

## Audit and plan

Use four independent paired GETs. Characters and personas return head IDs and revision numbers, names, tags, avatar references and descriptions capped by the server at 360 UTF-16 units. Characters also have kinds and collection IDs mapped to saved names. Engine returns preset heads and optional format. Chronicles returns campaign descriptions and archive status, sessions with configuration IDs and exact branch membership. Project only required fields. Ignore greetings, historical definitions and provider preferences. The existing chats list lacks campaign IDs and archive flags. Keep it for the sidebar and existing conversation refresh. Explicit sessions/resume checks branch ownership and updates lastOpened only for active campaigns.

Plan a bounded metadata matcher, lazy search dialog and scoped integration with App and existing Studio destinations. Test exact duplicates, archived items, failed and stale reads, guard behavior, branch continuity, multilingual desktop and narrow layouts with synthetic data. Preserve the 293 unit and 46 browser cases and compare the main build against 511.97 kB.
