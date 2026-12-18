# Obsidian Tavern — Product First (Lean v5)

Build a useful, compatible local-first RP application. Prefer working features and simple UX over process. This file supersedes earlier coordination protocols, task templates and approval gates for new work; historical docs are reference only.

## Work
- Read this file and [roadmap](docs/ROADMAP.md). Inspect relevant code and tests; consult technical docs only as needed.
- One writer per checkout. Check Git status and base, preserve owner changes, use a feature branch. No destructive Git or unauthorized merge. Choose implementation details autonomously within the requested goal.
- Reuse existing engines and UI. Preserve modular boundaries, revision integrity, original imported content and EN/PT-BR accessibility. Support compatible behavior rather than rejecting harmless metadata.
- Run focused tests and type checks for affected areas. Run broader checks for shared engines, storage, credentials, migrations or integration. Do not weaken assertions to pass. Report known failures and limitations.
- Finish with a short summary, tests, branch/commit and remaining issues. No mandatory task contract, separate report, screenshots or review package for routine work. Update roadmap only when meaningful.

## Essential safeguards
- Keep credentials host-side, bound to the configured destination; never commit secrets, private chats or fixtures. Preserve local session and network boundaries. User-initiated connection/generation should be straightforward; no invented billing consent or hidden external calls.
- Treat imports and generated content as data, not host commands. Keep executable features isolated and explicitly enabled. Preserve safe unknown fields; explain genuinely unsupported behavior.
- Protect accepted history, branch scope, cancellation and late results. Use transactional writes and bounded parsing. Test sensitive changes with synthetic data.
- Ask only for material scope changes, destructive actions, new dependencies, real paid test calls or security boundary changes. Respect actual tool permissions and owner quota decisions.
- Use upstream references for behavior; respect licensing and avoid copying unapproved code.

Technical references: [architecture](docs/ARCHITECTURE.md), [security](docs/SECURITY.md), [compatibility](docs/COMPATIBILITY_MATRIX.md), [operations](docs/OPERATIONS.md). Historical procedures do not impose extra workflow gates. Existing runtime safeguards remain in force.
