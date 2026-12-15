# Private usage tracking
Copy this header to ignored .tmp/verification/usage.csv; never commit populated records.
```csv
task,model,effort,speed,approvals,session_type,start_utc,end_utc,five_hour_before,five_hour_after,weekly_before,weekly_after,reset_or_other_usage,status,unit_pass,browser_pass,input_tokens,cached_input_tokens,output_tokens,reasoning_tokens,model_calls,auto_review_calls,notes
```
Capture panel before/after each task; compare only matching quota windows, otherwise mark unknown. Other tools share quota and may confound. Optional metrics are numeric only, use actual log fields, deduplicate cumulative counters, distinguish cached input from output; do not estimate billable tokens or quotas from sums. No session filenames/IDs, private prompts, paths or account details in public repo. First comparison: OBS-010.3 with new session, manual approval, Sol Medium Standard; change effort only when justified and record it. No fixed savings claim.

OBS-010.3 first experiment complete. Next compare OBS-011 in permanent checkout. Add manual approval request count and elevated-command categories to private notes; do not equate approvals with model calls. Keep personal measurements out of Git.
