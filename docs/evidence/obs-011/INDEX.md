# OBS-011 Manual Memory UI evidence

These are browser captures of the running Tavern with synthetic data and the offline demo gateway. The saved view shows enabled memory anchored to the accepted reply, with a warning that Continue and Regenerate use a base before that anchor. The excluded view shows the same saved text after rolling back before its anchor, with explicit reanchoring available.

| Browser viewport | Language | Saved | Excluded after rollback |
| --- | --- | --- | --- |
| 1440 × 1000 | English | [Saved](desktop-en-saved.png) | [Excluded](desktop-en-excluded.png) |
| 1440 × 1000 | Português (Brasil) | [Salva](desktop-pt-br-saved.png) | [Excluída](desktop-pt-br-excluded.png) |
| 390 × 844 | English | [Saved](mobile-en-saved.png) | [Excluded](mobile-en-excluded.png) |
| 390 × 844 | Português (Brasil) | [Salva](mobile-pt-br-saved.png) | [Excluída](mobile-pt-br-excluded.png) |

To reproduce, run `pnpm run build` and `pnpm run verify:focused -- browser test/browser/manual-memory.spec.ts` with the pinned toolchain and local Chromium. The spec starts an isolated paired loopback server, configures the language, saves the note, reloads, rolls back and captures each viewport. It verifies the absence of horizontal overflow and writes PNGs under `test-results/obs-011/`.
