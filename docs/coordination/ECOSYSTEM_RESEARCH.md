# Ecosystem research — 2026-12-14
Coordinator's prior public documentation research, not an independent code audit, benchmark reproduction or license clearance. Links are research leads; revalidate exact revision, license, security and actual implementation before any adoption. No code copying or external services authorized. Not all are SillyTavern forks.
| Reference | Idea to evaluate | Candidate phase |
| --- | --- | --- |
| https://github.com/yantrikos/chronicler | Audience-filtered knowledge, fact versus inference provenance; shared narrator still may infer secrets | Memory/World |
| https://github.com/Arczium/ST-Message-Chunker | Chunk-based history retention to stabilize cache prefix; measure provider-specific effects, preserve complete turns and budget | Context optimization |
| https://github.com/lambdadb/SillyMemory | Hybrid retrieval, reranking without extra generative calls; benchmark claims not independently reproduced, external service not assumed acceptable | Memory |
| https://github.com/Amakurai/dsh-liketavern | BM25 and reversible narrative state deltas; evaluate against accepted branch lineage | World/Memory |
| https://github.com/I-Sereya-I/Lumiverse | Reusable activation profiles and explicit precedence, immutable revision adaptation | Future preset UX |
| https://github.com/NemoVonNirgend/NemoPresetExt | Prompt grouping and navigation | Future polish |
| https://github.com/Cless-Aurion/Prompt-Modules | Reusable modules, explicit revisions and structural safeguards | Future preset UX |
| https://github.com/Pasta-Devs/Marinara-Engine | Optional specialized agents, prefer deterministic or OMP-derived updates first | World/Memory |
| https://github.com/platberlitz/Neconyan | Mobile packaging without Termux; verify platform approach later | Desktop/mobile |
| https://github.com/SillyBunnyTeam/SillyBunny | Onboarding and interface organization; no Bun migration planned | Polish |
## Proposed research gates, not current tasks
Evaluate cache-aware retention before full memory implementation with offline deterministic fixtures and separate authorization for any live comparison. Measure token budget, prefix stability, retrieval accuracy, narrative continuity and latency; no guaranteed cache benefit. Memory records should carry accepted branch/turn provenance, fact/inference status, audience, temporal validity and retrieval budget. Never treat unaccepted alternatives or unverified tracker claims as canonical. Consider local textual retrieval before optional embeddings or auxiliary inference; no new external dependency without approval. Reusable module profiles need explicit precedence and immutable revision semantics. Bundle warning (504.70 kB minified) motivates measured performance audit, not arbitrary chunk splitting. No additions to OBS-006 scope.