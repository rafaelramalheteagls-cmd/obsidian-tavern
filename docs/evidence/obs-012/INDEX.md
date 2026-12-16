# OBS-012 browser evidence

The captures show accepted narrative and structured history after the chat rendering change. They come from the built application on paired loopback with isolated synthetic fixtures.

| Viewport | English narrative | Português (Brasil), structured response |
| --- | --- | --- |
| 1440 × 900 | [Desktop](desktop-en.png) | [Desktop](desktop-pt-br.png) |
| 390 × 844 | [Mobile viewport](mobile-en.png) | [Mobile viewport](mobile-pt-br.png) |

Use the pinned Node and pnpm, set TAVERN_CHROMIUM to local Chrome, build the app, and run the Playwright spec below. The captures come from test-results/obs-006. In desktop English, desktop Portuguese, mobile English and mobile Portuguese order, the source files are 03-narrative-desktop-en.png, 07-omp-desktop-pt.png, 11-narrative-mobile-en.png and 08-omp-mobile-pt.png. The spec checks horizontal fit, exact source copy, Continue and swipe behavior, and localization. The shell probes exercise Tab, Escape, inert backgrounds and focus restoration. The appearance suite checks foreground contrast against both dialogue surfaces.

```powershell
pnpm run build
pnpm run verify:focused -- browser test/browser/chat-experience.spec.ts test/browser/shell-probes.spec.ts
```

## Startup and responsiveness reproduction

Build the task checkpoint and run the browser probe from the repository root using pinned Node 24.24.0 and Chrome 159.0.8154.59.

```powershell
pnpm run build
node --import tsx --import ./test/child-guard.ts scripts/benchmark-browser.mts > .tmp/obs012-browser.json
```

The dispatch SHA predates the probe. To measure that source, copy the same probe from the task checkpoint into .tmp in a checkout at the dispatch SHA and run it there with the same arguments. The two folders are at the same depth, so its relative imports work in either location. Reuse the pinned dependency tree. For the unminified comparison, build each revision separately with both Vite minify and cssMinify set to false and an ignored output directory.

```powershell
node --input-type=module -e "import {resolve} from 'node:path'; import {build} from 'vite'; await build({root:'apps/web',build:{minify:false,cssMinify:false,outDir:resolve('.tmp/obs012-unminified'),emptyOutDir:true}})"
```

[Measurements with individual samples and complete JS/CSS asset inventories](measurements.json)
