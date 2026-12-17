# Obsidian Tavern — agent instructions

Start with [CURRENT_STATE](docs/coordination/CURRENT_STATE.md) and the active task. Apply the repository and authorization rules in [AGENT_PROTOCOL v3.6](docs/coordination/AGENT_PROTOCOL.md), the owner-selected [adaptive profile](docs/coordination/LEAN_ADAPTIVE.md), and the [local verification workflow](docs/coordination/LEAN_WORKFLOW.md).

## Product invariants

- Keep deterministic headless domain engines, approved [package boundaries](docs/ARCHITECTURE.md) and Chat Completion transport. Write technical text and code in English, localize the UI and preserve authorized content bytes. Require owner approval for new dependencies.
- Keep stored credentials host-only and use only the existing paired vault entry. Never log keys, headers, private prompts, reasoning, chats or raw provider errors. Default to synthetic providers and isolated temporary roots. Real discovery/inference, paid fallback, LAN exposure and security relaxation require explicit scoped approval. Follow [SECURITY](docs/SECURITY.md).
- Only accepted, validated revisions may affect state. Guard head/epoch, ancestry/audience, alternatives and late results. Imports stay inert until separately authorized. Preserve safe unknowns and report losses. Follow the [compatibility matrix](docs/COMPATIBILITY_MATRIX.md) and [test strategy](docs/TEST_STRATEGY.md).
- Keep the UI accessible with sensible defaults and avoid unnecessary everyday friction.
- Record stack decisions in [DECISIONS](docs/DECISIONS.md).
