# OBS-010.1 · Local spelling evidence

Source and tests at `de6141642e83bd26f43e855547515d7d62104df1`. These are native browser screenshots captured by Playwright from the built application at device scale 1. Each case pairs with an isolated loopback instance using synthetic stories and a fake gateway. The worker reads the actual local dictionary files. No personal installation, provider grant or model is needed.

## Reproduce

Use the pinned Windows toolchain, frozen lockfile and TAVERN_CHROMIUM pointing to the local Chrome executable. Run `pnpm run build`, then `pnpm run browser --reporter=list test/browser/chat-experience.spec.ts --workers=1 -g "local spelling"`. The suite writes PNGs to `test-results/obs-010.1/` and checks horizontal fit and removal of the pairing fragment. A new Playwright run clears test-results. The committed images come from the repeated focused run. Only IHDR, IDAT and IEND chunks were present.

| Screenshot | Viewport / theme | State and steps |
| --- | --- | --- |
| [01 · English review](01-review-desktop-en.png) | 1440×900 Classic | In Copper Log, type the two-error knight and lantern example from the first spelling case, including emoji, Markdown and a macro. Open Spelling by keyboard, check US English, reset choices and accept all pending suggestions. The macro stays untouched. |
| [02 · Ignore once](02-ignore-mobile-en.png) | 390×844 Classic | Apply, undo, reopen the same draft on mobile, check again and ignore the first word. One occurrence remains available and Apply is disabled until a correction is selected. |
| [03 · Portuguese review](03-review-desktop-pt.png) | 1440×900 Parchment | In Lantern Dispatch, apply Parchment and change the interface to PT-BR. Enter “O viajnte ouviu o coracao da floresta.” Select Ortografia, Verificar ortografia and Aceitar todas as pendentes. |
| [04 · Portuguese review on mobile](04-review-mobile-pt.png) | 390×844 Parchment | Resize the preceding review. The previews stack. Scroll inside the dialog for lower controls and the notices under the second word. Apply remains reachable. |
| [05 · Unsent correction](05-undo-mobile-pt.png) | 390×844 Parchment | Apply to the draft. The corrected sentence remains in the focused composer. Undo is available until a new edit or context change. |
| [06 · Missing local asset](06-unavailable-desktop-en.png) | 1440×900 Classic | Check “The lantren.” with the test intercepting the first US dictionary request and returning HTTP 503. The check fails visibly and waits for explicit action. |

Mobile captures emulate viewport width and height. A physical touch keyboard and assistive technology were not tested. The [handoff](../../coordination/reports/codex/OBS-010.1-report.md) contains the engine and regression results.
