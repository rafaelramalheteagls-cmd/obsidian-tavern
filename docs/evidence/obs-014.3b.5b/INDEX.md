# Night watch · OBS-014.3B.5B

| Locale | Desktop | Touch |
| --- | --- | --- |
| English | [1024 × 800](watch-en-1024.png) | [320 × 800](watch-en-320.png) |
| Português (Brasil) | [1024 × 800](watch-pt-BR-1024.png) | [320 × 800](watch-pt-BR-320.png) |

Run `node scripts/lean-tools.mjs verify focused browser test/browser/semantic.spec.ts`. Compare each full-page PNG under `.tmp/verification/` with its `-reference.png` sibling. Each link represents both identical captures.

The [test](../../../test/browser/semantic.spec.ts) renders the [synthetic message](../../../test/css-fixture.ts) through the experimental shadow adapter, then rebuilds each panel from trusted nodes and native CSS in the same shell. The Markdown beat is shared and its bold text checked separately. Focus and disclosure are tested before capture. The two-column sheet stacks on touch. Both 84% and 56% fills, crew scores, cargo columns and quest markers match. See also the [original fieldbook](../obs-014.3b.5a/INDEX.md).
