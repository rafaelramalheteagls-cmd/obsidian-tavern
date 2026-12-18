# OBS-014.3C · Actual chat

| Chromium viewport | English | Português |
| --- | --- | --- |
| 1440 × 900 | [Desktop](desktop-en.png) | [Desktop](desktop-pt-BR.png) |
| 390 × 844 | [Mobile](mobile-en.png) | [Mobile](mobile-pt-BR.png) |

The same chat fixture sends a synthetic turn through the local mock gateway, waits for acceptance, then enables HTML and CSS in Session details. Mobile is a narrow desktop Chromium viewport. Reproduce after build with `node scripts/lean-tools.mjs verify focused browser test/browser/chat-experience.spec.ts`. Captures go to `test-results/obs-014.3c`.

## Try it locally

Use the pinned offline setup with the configured Chromium executable in TAVERN_CHROMIUM. From PowerShell run the following to pause on the completed, unstyled reply in an isolated test session.

```powershell
node scripts/lean-tools.mjs verify quick
$env:CHAT_PANEL_MANUAL='1'
try { pnpm exec playwright test test/browser/chat-experience.spec.ts -g "chat panel consent and fallback en desktop" --headed --timeout=0 }
finally { Remove-Item Env:CHAT_PANEL_MANUAL }
```

1. In the upper right, open **Session details → Story panels · Experimental**. Select **Enable panels**, then **Allow passive HTML**. This example contains inline styles and stays literal until CSS is allowed.
2. Select **Allow filtered CSS** and close the drawer. Check the harbor card, **Show original** and **Return to story**. Compare **Raw Response** in the message menu.
3. Revoke CSS, then regrant it. Disable panels to clear both permissions. Collapse the section, close the drawer and resume Playwright to finish. The fixture has one queued reply. Use the automated lifecycle case for Stop, Regenerate, swipe and branch changes.
4. Substitute `pt-BR mobile` for `en desktop` to try **Detalhes da sessão → Painéis da história · Experimental**.
