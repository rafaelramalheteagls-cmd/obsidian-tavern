# Lean v3.7 — Adaptive execution

The owner selects the profile according to availability and the work. These profiles operate within the [agent protocol](AGENT_PROTOCOL.md).

| Profile | Model and effort | Typical scope |
| --- | --- | --- |
| Micro | Luna if available, otherwise Sol Low | Mechanical docs, i18n or fixture edits |
| Economy | Sol Low | Routine bounded work |
| Standard | Astra Medium (Sol Medium for owner-selected bounded work) | Typical implementation and verification |
| Precision | Astra Medium | Complex invariants, concurrency or difficult diagnosis |
| Critical | Astra High with concrete owner approval | Work whose specific risk justifies High |
| Hybrid | Owner-scoped design or diagnosis followed by implementation | Use when a concise contract, relevant paths and acceptance criteria are expected to save work overall |

Match security-critical tests to appropriate expertise. The coordinator defaults to Instant for routine work and uses higher effort when needed. No automatic dispatch, resume or model switches, subagents, external providers or quota evasion.

- Start a fresh session for each independent task or stage. Resume the same task when economical and authorized. Read the latest checkpoint and actual diff before resuming. Use [the workflow](LEAN_WORKFLOW.md) to hand off between implementation and verification when useful.
- Locate symbols and changed ranges first. Batch related reads, bound output, reuse prior observations and inspect local failure logs selectively. Wait appropriately instead of repeatedly polling. Before repeating a failed or identical operation, inspect the cause and change the approach when justified. Group compatible operations only within existing authorization; never broaden permissions to reduce calls. Read budgets are soft. Expand for correctness, including relevant architecture, security, tests and references.
- Reassess around 40k, 60k and 80k context and around 30 and 45 calls. Narrow subsequent reads, checkpoint at coherent boundaries or resume in a fresh session if it would save work. These are advisory checkpoints. They do not waive checks or require an arbitrary stop.
- Preserve the owner's 10% five-hour quota reserve and any owner-defined weekly floor. At a coherent checkpoint, stop PAUSED_QUOTA if continuing would risk the floor. Use observed account telemetry. If telemetry is unavailable, report that limitation without guessing. See the [private measurement guidance](OWNER_PLAYBOOK.md).
