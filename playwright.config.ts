import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './test/browser', workers: 1, retries: 0, timeout: 30000,
  use: {
    headless: true, serviceWorkers: 'block', locale: 'en-US',
    // Partial raster re-rasterizes only invalidated tile areas, which can shift anti-aliasing by one level
    // and break the exact native-CSS screenshot comparison in semantic.spec.ts. Full raster is deterministic.
    launchOptions: { args: ['--disable-background-networking', '--disable-partial-raster', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
      ...(process.env.TAVERN_CHROMIUM ? { executablePath: process.env.TAVERN_CHROMIUM } : {}) }
  }
})
