# Current state
- Last integrated: OBS-014.4A, PR #42, fd0877fdf1a4ec2bc0844e22868f11bbf1d59131. [Report](reports/codex/OBS-014.4A-report.md): 594 unit + 122 browser passes reported, no independent rerun. Manual import/RP validation pending; unsupported lorebook rules/null roles may prevent activation; duplicate PNG payload selection and preset export limitations remain.
- OBS-014.3C experimental chat panels default off; D.2 independent OS isolation deferred, no general production approval. [Report](reports/codex/OBS-014.3C-report.md).
- Active: OBS-014.4A.1 (Lean v4 pilot, Claude Code solo), base 33d20b4, branch feature/obs-014.4a.1-lorebook-compatibility, tested f1cf1bf. BLOCKED on full-run gate: Vitest 603/603, Playwright 121/126 with semantic failures also seen on base and moving timing failures. [Report](reports/codex/OBS-014.4A.1-report.md). Next: triage browser failures, rerun full, review.
- Lean v4 pilot dispatched for OBS-014.4A.1 only. OBS-014.4B Personas not yet authorized.
- OpenBot paused; Gemini frozen; OpenCode reserve. No runtime work dispatched.
- [Historical state before compaction](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/fd0877fdf1a4ec2bc0844e22868f11bbf1d59131/docs/coordination/CURRENT_STATE.md).
