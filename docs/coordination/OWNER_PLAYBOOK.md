# Owner playbook — Lean v3.7

## Local setup

Select the development project and an available [profile](LEAN_ADAPTIVE.md) in Desktop, verifying the actual app settings. The Standard profile uses Standard speed. Use workspace-write and scoped approvals. Prefer Approve for me / auto-review when available and owner-selected; retain all actual approval boundaries. Reuse the pinned Node version, cached pnpm JavaScript entry, existing dependencies and local store.

In ignored `.tools/lean-local.json`, set absolute local paths for `pnpmEntry` (cached JavaScript entry), `chromium` and `engineReference` (approved read-only engine fixture). Keep pinned local references under `.tools/references/`. Diagnose missing prerequisites within the authorized operation or report a blocker. See [the local workflow](LEAN_WORKFLOW.md) for validation.

## Private measurement

Compare the next three comparable tasks against the private v3.6 observations using private local Codex Monitor data and before/after account snapshots. Test whether scoped profiles, narrower reads and fewer repeated calls reduce effort while retaining acceptance outcomes. Treat improvements as hypotheses. Record complexity, model/effort/speed, approval mode, fresh/resumed, times, test outcomes, rework, cache and observed call/poll/retry/approval counts. Distinguish model calls and approvals. Use actual numeric fields and deduplicate cumulative counters.

Store private records in ignored `.tmp/verification/usage.csv` or an owner-managed private location. Suggested CSV header:

```csv
task,model,effort,speed,approvals,session_type,start_utc,end_utc,five_hour_before,five_hour_after,weekly_before,weekly_after,window_reset_or_shared_activity,status,unit_pass,browser_pass,input_tokens,cached_input_tokens,output_tokens,reasoning_tokens,max_context,model_calls,auto_review_calls,notes
```

Compare percentage-point changes only in matching windows without confounding shared activity. Mark missing metrics unknown. Account limits are shared telemetry. Token counts do not yield a per-task quota or billing conversion. Keep local paths, session IDs, monitor exports, prompts and account data private. The owner may set a weekly floor at dispatch.
