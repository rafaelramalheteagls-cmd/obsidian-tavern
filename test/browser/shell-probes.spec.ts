import { expect, test } from '@playwright/test'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { defaults } from '../../packages/contracts/src/index.ts'
import { SqliteRepository } from '../../packages/database/src/index.ts'
import { LoopbackGateway } from '../../packages/provider-gateway/src/index.ts'
import { openLocal } from '../../apps/server/src/http.ts'
import { Narrative } from '../../apps/server/src/index.ts'
import { PresetLibrary } from '../../apps/server/src/presets.ts'
import { closing, fullNexus, ompPreset, opening, prose } from '../fixtures/omp.ts'
import { restrictNetwork } from '../network.ts'
import { openWorkspaceNavigation } from './navigation.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'

test.beforeAll(() => restrictNetwork())
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })

const frame = (content: string) =>
  'data: ' + JSON.stringify({ model: 'mock-chat', choices: [{ index: 0, delta: { content } }] }) + '\n\n'
const end =
  'data: {"choices":[{"index":0,"finish_reason":"stop"}],"usage":{"prompt_tokens":90,"completion_tokens":45}}\n\ndata: [DONE]\n\n'

// Headless windows may not report document.hasFocus(), so keyboard-focus transfer is
// asserted via document.activeElement rather than Playwright's toBeFocused.
const activeInfo = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const el = document.activeElement
  return JSON.stringify({
    tag: el?.tagName ?? 'none',
    label: el?.getAttribute('aria-label') ?? el?.textContent?.trim().slice(0, 32) ?? '',
    inertCenter: !!el?.closest('.workspaceCenter')
  })
})

test('OBS-002.1.1 probe: drawer keyboard behavior keeps focus out of inert background and restores it', async ({ page, context }) => {
  test.setTimeout(60000)
  const dir = mkdtempSync(join(tmpdir(), 'tavern-probe-drawer-'))
  const repo = new SqliteRepository(join(dir, 'probe.sqlite'), undefined, true)
  const story = new Narrative(repo, Date.now)
  story.execute('synthetic', { op: 'create', key: 'probe-chat', title: 'Keyboard Probe' })
  const host = await openLocal(repo, undefined, true, dir)
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  try {
    await page.goto(host.link)

    const focusWalk = async (maxTabs: number, wrapAt?: string) => {
      const seen: string[] = []
      for (let i = 0; i < maxTabs; i++) {
        await page.keyboard.press('Tab')
        const info = JSON.parse(await activeInfo(page))
        seen.push(info.inertCenter ? 'INERT-CENTER' : info.label || info.tag)
        if (info.inertCenter || info.label === wrapAt) break
      }
      return seen
    }

    // Desktop: open the navigation drawer; keyboard focus must move to the close button.
    await page.getByRole('button', { name: 'Open conversations', exact: true }).click()
    const nav = page.locator('#workspace-navigation')
    await expect(nav).toBeVisible()
    expect(JSON.parse(await activeInfo(page)).label, 'drawer close button receives keyboard focus on open').toBe('Close')
    const navName = await nav.getAttribute('aria-label')
    expect(navName, 'navigation drawer must expose an accessible name').toBeTruthy()
    const forward = await focusWalk(48, 'Close')
    expect(forward, 'Tab order must never land inside the inert center while the drawer is open')
      .not.toContain('INERT-CENTER')
    expect(forward, 'the Studio route participates in keyboard navigation').toContain('Lorebooks')
    expect(forward.at(-1), 'Tab order wraps to the drawer close button').toBe('Close')
    // Test the reverse/forward round trip inside the drawer, away from browser chrome.
    await page.keyboard.press('Tab')
    const nextStop = JSON.parse(await activeInfo(page))
    expect(nextStop.inertCenter).toBe(false)
    expect(nextStop.label).not.toBe('Close')
    await page.keyboard.press('Shift+Tab')
    const backwards = JSON.parse(await activeInfo(page))
    expect(backwards.inertCenter, 'Shift+Tab must not enter the inert center either').toBe(false)
    expect(backwards.label).toBe('Close')
    await page.keyboard.press('Tab')
    expect(JSON.parse(await activeInfo(page))).toEqual(nextStop)
    await page.keyboard.press('Escape')
    await expect(nav).toBeHidden()
    await expect.poll(async()=>JSON.parse(await activeInfo(page)).label,'focus returns to the navigation toggle on Escape').toBe('Open conversations')

    // Details drawer: same contract.
    await page.getByRole('button', { name: 'Session details', exact: true }).click()
    const details = page.locator('#workspace-details')
    await expect(details).toBeVisible()
    expect(JSON.parse(await activeInfo(page)).label).toBe('Close session details')
    const detailWalk = await focusWalk(24)
    expect(detailWalk, 'details drawer Tab order must not enter the inert center')
      .not.toContain('INERT-CENTER')
    await page.keyboard.press('Escape')
    await expect(details).toBeHidden()
    await expect.poll(async()=>JSON.parse(await activeInfo(page)).label).toBe('Session details')

    // Mobile: same keyboard contract at 390x844.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Open conversations', exact: true }).click()
    await expect(nav).toBeVisible()
    expect(JSON.parse(await activeInfo(page)).label).toBe('Close')
    const mobileWalk = await focusWalk(24)
    expect(mobileWalk, 'mobile drawer focus must not enter the inert center').not.toContain('INERT-CENTER')
    await page.keyboard.press('Escape')
    await expect(nav).toBeHidden()
    expect(errors).toEqual([])
  } finally {
    // Disconnect the browser before draining the paired server's loopback connections.
    await context.close()
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('OBS-002.1.1 probe: generation survives Studio navigation, administrative binding and back/forward', async ({ page }) => {
  test.setTimeout(120000)
  page.setDefaultTimeout(9000)
  const dir = mkdtempSync(join(tmpdir(), 'tavern-probe-stream-'))
  const evidenceDir = 'test-results/obs-003/probes'
  mkdirSync(evidenceDir, { recursive: true })

  const repo = new SqliteRepository(join(dir, 'probe.sqlite'), undefined, true)
  const story = new Narrative(repo, Date.now)
  const branch = story.execute('synthetic', { op: 'create', key: 'probe-stream', title: 'Stream Probe' })
  story.execute('synthetic', { op: 'create', key: 'probe-alt', title: 'Second Harbor' })

  for (let index = 1; index <= 6; index++) {
    const attempt = story.execute('synthetic', {
      op: 'begin', key: 'history-' + index, guard: story.view(branch).guard, mode: 'normal',
      text: 'Harbor entry ' + index + ': Which lamp marks the quay?'
    })
    story.finish('synthetic', attempt, ('Mira lowers her lantern and waits for the ferry bell. '.repeat(9) + '\n\n').repeat(3), 'stop')
    story.execute('synthetic', { op: 'accept', attempt, key: 'accepted-history-' + index })
  }
  const history = story.view(branch).history
  const library = new PresetLibrary(repo)
  const preset = ompPreset()
  library.save('Synthetic OMP', preset)
  library.bindSession(branch, branch, {
    preset: preset.preset,
    revision: preset.id,
    order: preset.orders[0]!.id,
    strategy: 'native'
  })

  const key = 'synthetic-' + randomUUID()
  const calls: ServerResponse[] = []
  const upstream = createServer(async (req, res) => {
    for await (const _ of req) { /* Drain synthetic request. */ }
    calls.push(res)
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  const addr = upstream.address()
  if (!addr || typeof addr === 'string') throw Error('Synthetic mock address unavailable')
  const base = 'http://127.0.0.1:' + addr.port + '/v1'

  desktopProfiles(dir).save({
    ...defaults(randomUUID()),
    name: 'Probe Fixture',
    base,
    auth: 'keyless',
    model: 'mock-chat',
    contextLimit: 8192
  })

  const host = await openLocal(repo, new LoopbackGateway({ base, approvedPort: addr.port, syntheticKey: key, timeoutMs: 120000 }), true, dir)
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: 'Write a message…' })
  try {
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await button('Stream Probe').click()
    await expect(page.locator('header h1')).toHaveText('Stream Probe')

    const feed = page.locator('.feed')
    const distanceFromBottom = () => feed.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)
    await expect.poll(() => feed.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(600)
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1)
    await input.fill('What happens at the quay?')
    await button('Send').click()
    await expect.poll(() => calls.length).toBe(1)
    const stream = calls[0]!
    stream.writeHead(200, { 'Content-Type': 'text/event-stream' })
    stream.write(frame('Mira lifts the copper lamp '))
    await expect(page.locator('article[aria-busy="true"]')).toContainText('Mira lifts the copper lamp')
    await expect(button('Stop')).toBeVisible()
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1)

    // While the run is in flight, conversation switching and New chat stay gated (locked)
    // and the composer is disabled until the stream completes.
    await openWorkspaceNavigation(page)
    await expect(page.locator('#workspace-navigation .chronicleNav nav button').first()).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(input).toBeDisabled()

    // Scroll away from the bottom (reading-position preservation probe).
    await feed.evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')) })
    await expect.poll(distanceFromBottom).toBeGreaterThan(600)

    // Switch to Studio mid-stream; the controller must stay alive.
    await button('Studio').click()
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'studio')
    await button('Tavern').click()
    await expect(button('Stop')).toBeVisible()
    await expect.poll(() => feed.evaluate(el => el.scrollTop)).toBe(0)
    stream.write(frame('and signals the far pier. '))
    await expect(page.locator('article[aria-busy="true"]')).toContainText('and signals the far pier')
    const readingTop = await feed.evaluate(el => el.scrollTop)
    expect(readingTop, 'stream growth must respect the reader after returning to Tavern').toBe(0)
    await button('Studio').click()
    expect(calls.length, 'no additional provider calls while navigating').toBe(1)

    // Administrative mutation during the active run: the Engine UI guards preset binding
    // and refuses it while a generation is in flight (read-only navigation stays available).
    await openWorkspaceNavigation(page)
    await page.getByRole('link', { name: 'Preset editor', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Preset editor', exact: true })).toBeVisible()
    await page.getByRole('region', { name: 'Preset Library' }).getByRole('button', { name: 'Open preset · Synthetic OMP' }).click()
    await button('Manage bindings').click()
    await page.getByLabel('Binding target', { exact: true }).selectOption(branch)
    await button('Bind selected revision').click()
    await expect(page.getByRole('alert')).toContainText('Wait for the current generation before updating its binding.')

    // Complete the stream while still in Studio, then walk back to the chat via history.
    stream.end(frame('before the fog closes in.\n\n' + fullNexus + '\n\n' + closing) + end)
    await page.goBack()
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'studio')
    await page.goBack()
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'tavern')
    await expect(button('Stop')).toBeHidden()
    await expect(page.locator('.feed').getByText('Mira lifts the copper lamp and signals the far pier. before the fog closes in.')).toBeVisible()
    expect(calls.length, 'response delivered exactly once, no retries or duplicate calls').toBe(1)
    expect(errors).toEqual([])

    // Domain state: exactly one new turn (user prompt + assistant reply), full text preserved,
    // and exactly the two seeded sessions (no unintended session creation).
    const completed = story.view(branch).history
    expect(completed.slice(0, history.length)).toEqual(history)
    expect(completed).toHaveLength(history.length + 2)
    expect(completed.at(-2)!.text).toBe('What happens at the quay?')
    expect(completed.at(-1)!.text).toBe('Mira lifts the copper lamp and signals the far pier. before the fog closes in.\n\n' + fullNexus + '\n\n' + closing)
    expect(Object.values(repo.read().sessions)).toHaveLength(2)

    // Composer re-enables after completion with the sent text cleared; the reading
    // position (scrollTop=0) was not forcibly reset to the bottom.
    await expect(input).toBeEnabled()
    await expect(input).toHaveValue('')
    const scrollTop = await page.locator('.feed').evaluate(el => el.scrollTop)
    expect(scrollTop, 'reading position preserved (not forced to bottom) after returning mid-completion')
      .toBeLessThan(40)

    // Forward navigation returns to the last Studio route and back returns to chat intact.
    await page.goForward()
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'studio')
    await page.goBack()
    await expect(page.locator('header h1')).toHaveText('Stream Probe')

    // The generation gate is released after completion: conversations selectable again
    // and the previously refused binding now succeeds on the same immutable revision.
    await openWorkspaceNavigation(page)
    await expect(page.locator('#workspace-navigation .chronicleNav nav button').first()).toBeEnabled()
    await page.keyboard.press('Escape')
    await button('Studio').click()
    await openWorkspaceNavigation(page)
    await page.getByRole('link', { name: 'Preset editor', exact: true }).click()
    await page.getByRole('region', { name: 'Preset Library' }).getByRole('button', { name: 'Open preset · Synthetic OMP' }).click()
    await button('Manage bindings').click()
    await page.getByLabel('Binding target', { exact: true }).selectOption(branch)
    await button('Bind selected revision').click()
    await expect(page.getByRole('status')).toContainText('Preset revision bound')
    await button('Tavern').click()
    await expect(page.locator('header h1')).toHaveText('Stream Probe')
    await page.screenshot({ path: join(evidenceDir, 'probe-stream-return.png'), animations: 'disabled' })

    // A new conversation starts at its own bottom. Switching back does not
    // apply the other conversation's reading position to this long history.
    await openWorkspaceNavigation(page)
    await button('Second Harbor').click()
    await expect(page.locator('header h1')).toHaveText('Second Harbor')
    await expect(page.getByText('Harbor entry 1:', { exact: false })).toHaveCount(0)
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1)
    await openWorkspaceNavigation(page)
    await button('Stream Probe').click()
    await expect(page.locator('header h1')).toHaveText('Stream Probe')
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1)

    // Follow-bottom intent also survives completion in Studio. Grow the feed
    // substantially after leaving so restoring the old pixel offset would fail.
    await input.fill('What marks the second crossing?')
    await button('Send').click()
    await expect.poll(() => calls.length).toBe(2)
    const following = calls[1]!
    following.writeHead(200, { 'Content-Type': 'text/event-stream' })
    following.write(frame('Mira waits by the water. '))
    await expect(page.locator('article[aria-busy="true"]')).toContainText('Mira waits by the water.')
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1)
    await button('Studio').click()
    const longerReply='The second beacon casts a copper reflection across the water. '.repeat(30)
    following.end(frame(longerReply+'\n\n'+fullNexus+'\n\n'+closing)+end)
    await expect.poll(() => story.view(branch).history.length).toBe(history.length + 4)
    await button('Tavern').click()
    await expect(button('Stop')).toBeHidden()
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1)
    expect(story.view(branch).history.at(-1)!.text).toBe('Mira waits by the water. '+longerReply+'\n\n'+fullNexus+'\n\n'+closing)
    expect(calls).toHaveLength(2)
  } finally {
    upstream.closeAllConnections?.()
    await new Promise<void>(resolve => upstream.close(() => resolve()))
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
