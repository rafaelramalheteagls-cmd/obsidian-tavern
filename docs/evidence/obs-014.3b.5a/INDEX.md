# Iria’s fieldbook · OBS-014.3B.5A

| Locale | Desktop | Touch |
| --- | --- | --- |
| English | [1024 × 800](en-1024.png) | [320 × 800](en-320.png) |
| Português (Brasil) | [1024 × 800](pt-BR-1024.png) | [320 × 800](pt-BR-320.png) |

Run `node scripts/lean-tools.mjs verify focused browser test/browser/semantic.spec.ts` offline. Under `.tmp/verification/`, compare `fieldbook-<locale>-<width>.png` with its `-reference.png` sibling. Each committed capture represents both identical files.

The [probe test](../../../test/browser/semantic.spec.ts) compares full-page PNG bytes against independently constructed DOM and native CSS from the fixed [synthetic fixture](../../../test/css-fixture.ts) in the same Chromium shell. Only the experimental side parses message markup. The status and character grids stack at 320 px, the quest keeps its amber border and Portuguese wraps to two lines. No clipping or horizontal overflow observed. This comparison covers these three cards, not arbitrary CSS or other engines.
