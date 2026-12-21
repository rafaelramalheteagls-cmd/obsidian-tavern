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
import { restrictNetwork } from '../network.ts'
import { openWorkspaceNavigation } from './navigation.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'

function gate() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

test.beforeAll(() => restrictNetwork())
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })

test('OBS-002.2.1: empty saved profiles still offer Offline demo and Settings shortcut', async ({ page, context }) => {
  test.setTimeout(45000)
  page.setDefaultTimeout(8000)
  const dir = mkdtempSync(join(tmpdir(), 'tavern-qp-empty-'))
  const repo = new SqliteRepository(join(dir, 'empty.sqlite'), undefined, true)
  const host = await openLocal(repo, undefined, true, dir)
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  try {
    await context.route('**/*', r => (new URL(r.request().url()).origin === host.origin ? r.continue() : r.abort()))
    await context.routeWebSocket('**/*', ws => ws.close())

    await page.goto(host.link)
    const trigger = page.getByRole('button', { name: /Connection and model:/ })
    await expect(trigger).toBeVisible()
    await expect(trigger).toContainText('Offline demo')

    await trigger.click()
    const dialog = page.getByRole('dialog', { name: 'Connection and model' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('No saved provider profiles yet. Add a connection and model ID in Settings.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Offline demo/ })).toHaveAttribute('aria-pressed', 'true')

    await dialog.getByRole('button', { name: 'Manage in Settings', exact: true }).click()
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'studio')
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('OBS-002.2.1: quick profile/model selection, continuity, authorization reset, guards, EN/PT-BR and mobile', async ({ page, context }) => {
  test.setTimeout(120000)
  page.setDefaultTimeout(9000)

  const dir = mkdtempSync(join(tmpdir(), 'tavern-qp-'))
  const evidenceDir = 'test-results/obs-003/picker'
  mkdirSync(evidenceDir, { recursive: true })

  const repo = new SqliteRepository(join(dir, 'qp.sqlite'), undefined, true)
  const story = new Narrative(repo, Date.now)
  const branch = story.execute('synthetic', { op: 'create', key: 'qp-chat', title: 'Copper Ferry · Quick Picker' })
  story.execute('synthetic', { op: 'create', key: 'qp-other', title: 'Second Anchorage' })

  const frame = (content: string) =>
    'data: ' + JSON.stringify({ model: 'mock-chat', choices: [{ index: 0, delta: { content } }] }) + '\n\n'
  const end =
    'data: {"choices":[{"index":0,"finish_reason":"stop"}],"usage":{"prompt_tokens":80,"completion_tokens":32}}\n\ndata: [DONE]\n\n'

  const key = 'synthetic-' + randomUUID()
  const calls: ServerResponse[] = []
  let totalUpstreamCalls = 0
  let holdLiveStream = false
  const upstream = createServer(async (req, res) => {
    for await (const _ of req) { /* Drain synthetic request. */ }
    totalUpstreamCalls += 1
    if (holdLiveStream) {
      calls.push(res)
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end(frame(`Synthetic reply ${totalUpstreamCalls} across the misty copper river quay.`) + end)
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  const addr = upstream.address()
  if (!addr || typeof addr === 'string') throw Error('Synthetic mock address unavailable')
  const base = 'http://127.0.0.1:' + addr.port + '/v1'

  const profiles = desktopProfiles(dir)
  profiles.save({
    ...defaults(randomUUID()),
    name: 'Atlas Harbor',
    base,
    auth: 'keyless',
    model: 'mock-chat',
    contextLimit: 8192
  })
  profiles.save({
    ...defaults(randomUUID()),
    name: 'Lantern Studio · Long Horizon Connection Name',
    base,
    auth: 'keyless',
    model: 'copper/horizon-70b-instruct-alpha',
    contextLimit: 8192
  })
  profiles.save({
    ...defaults(randomUUID()),
    name: 'Draft Incomplete',
    base,
    auth: 'keyless',
    model: '',
    contextLimit: 8192
  })

  const host = await openLocal(repo, new LoopbackGateway({ base, approvedPort: addr.port, syntheticKey: key, timeoutMs: 120000 }), true, dir)
  const errors: string[] = []
  const sensitiveRequests: string[] = []
  const externalRequests: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.origin !== host.origin) externalRequests.push(url.href)
    if (/^\/api\/(access\/(enable|authorize|approve)|live\/models|connections\/test)/.test(url.pathname)) {
      sensitiveRequests.push(url.pathname)
    }
  })

  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const toolStrip = page.getByRole('navigation', { name: 'Tavern tools' })
  const trigger = () => page.getByRole('button', { name: /^(Connection and model|Conexão e modelo):/ })
  const input = page.getByRole('textbox', { name: 'Write a message…' })

  const checkLayoutFit = async () => {
    const width = page.viewportSize()!.width
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('main,.settings,.characterScroll,.feed')].every(
          el => el.scrollWidth <= el.clientWidth + 1
        )
      )
    ).toBe(true)
    expect(await page.evaluate(() => location.hash.includes('pair='))).toBe(false)
    await expect(page.locator('body')).not.toContainText('#pair=')
  }

  const shot = async (filename: string) => {
    await checkLayoutFit()
    await page.screenshot({ path: join(evidenceDir, filename), animations: 'disabled' })
  }

  try {
    await context.route('**/*', r => (new URL(r.request().url()).origin === host.origin ? r.continue() : r.abort()))
    await context.routeWebSocket('**/*', ws => ws.close())

    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await button('Copper Ferry · Quick Picker').click()
    await expect(page.locator('header h1')).toHaveText('Copper Ferry · Quick Picker')

    // Seed two demo turns + alternative so continuity (branch, alternative, scroll, draft) is verifiable.
    const longLine =
      'Cold mist gathers below the copper ferry pier while the river bell measures each lantern signal along the dark quay.'
    for (let i = 1; i <= 3; i++) {
      await input.fill(`Demo turn ${i}: ${longLine}`)
      await input.press('Enter')
      await expect(button('New alternative')).toBeVisible({ timeout: 15000 })
    }
    await button('New alternative').click()
    await expect(page.getByText('2 / 2')).toBeVisible({ timeout: 15000 })
    await button('Previous reply').click()
    await expect(page.getByText('1 / 2')).toBeVisible()

    // Scroll away from bottom and enter an unsent composer draft.
    const initialScroll = await page.locator('.feed').evaluate(el => {
      const target = Math.max(40, Math.floor((el.scrollHeight - el.clientHeight) * 0.35))
      el.scrollTop = target
      return el.scrollTop
    })
    await input.fill('Unsent lantern draft stays intact')
    const initialMessageCount = await page.locator('.tavernHeader .count').innerText()

    // Open picker from Tavern tool strip (desktop 1440x900).
    const callsBeforePicker = totalUpstreamCalls
    await expect(toolStrip.getByRole('button', { name: 'Demo', exact: true })).toBeVisible()
    await trigger().click()
    const dialog = page.getByRole('dialog', { name: 'Connection and model' })
    await expect(dialog).toBeVisible()

    // Ensure no base URL or secret metadata is exposed inside the picker dialog.
    const dialogText = await dialog.innerText()
    expect(dialogText).not.toContain('127.0.0.1')
    expect(dialogText).not.toContain(key)
    expect(dialogText).not.toContain('.dpapi')

    // Local case-insensitive search + empty search reset.
    const search = dialog.getByRole('searchbox', { name: 'Search profiles or models', exact: true })
    await expect(search).toBeFocused()
    await shot('01-picker-open-desktop-en.png')

    await search.fill('HORIZON')
    await expect(dialog.getByRole('button', { name: /Lantern Studio/ })).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Atlas Harbor/ })).toHaveCount(0)

    await search.fill('no-matching-profile-xyz')
    await expect(dialog.getByText('No matching profiles or models.')).toBeVisible()
    await dialog.getByRole('button', { name: 'Clear search', exact: true }).click()
    await expect(dialog.getByRole('button', { name: /Atlas Harbor/ })).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Draft Incomplete/ })).toBeVisible()

    // Select Lantern Studio without navigating away; a ready keyless profile is connected by default
    // without contacting the provider, and chat state stays untouched.
    await dialog.getByRole('button', { name: /Lantern Studio/ }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'tavern')
    await expect(page.locator('header h1')).toHaveText('Copper Ferry · Quick Picker')
    await expect(toolStrip.getByRole('button', { name: 'Connected', exact: true })).toBeVisible()
    await expect(trigger()).toContainText('copper/horizon-70b-instruct-alpha')
    await expect(input).toHaveValue('Unsent lantern draft stays intact')
    await expect(page.getByText('1 / 2')).toBeVisible()
    await expect(page.locator('.tavernHeader .count')).toHaveText(initialMessageCount)
    const afterSelectScroll = await page.locator('.feed').evaluate(el => el.scrollTop)
    expect(Math.abs(afterSelectScroll - initialScroll)).toBeLessThanOrEqual(3)

    // Keyboard focus must restore to trigger on close, and zero live authorization/model calls occurred.
    await expect(trigger()).toBeFocused()
    expect(sensitiveRequests).toEqual([])
    expect(externalRequests).toEqual([])
    expect(totalUpstreamCalls).toBe(callsBeforePicker)
    expect(Object.values(repo.read().sessions)).toHaveLength(2)

    // Select missing-model profile and verify clear Missing model ID warning.
    await trigger().click()
    await dialog.getByRole('button', { name: /Draft Incomplete/ }).click()
    await expect(dialog).toHaveCount(0)
    await expect(trigger()).toContainText('No model ID')
    await expect(page.getByText('Save a model ID in API Connections to use this profile.')).toBeVisible()

    // Select Atlas Harbor: connected by default, without a confirmation dialog.
    await trigger().click()
    await dialog.getByRole('button', { name: /Atlas Harbor/ }).click()
    await expect(toolStrip.getByRole('button', { name: 'Connected', exact: true })).toBeVisible()
    const atlasAccess = await page.evaluate(async () => (await (await fetch('/api/access')).json()) as { version: string; profileId: string })

    await toolStrip.getByRole('button', { name: 'Connected', exact: true }).click()
    await expect(page.locator('.shell')).toHaveAttribute('data-mode', 'studio')
    await expect(button('Selected')).toBeDisabled()
    await expect(button('Disconnect')).toBeVisible()
    await button('Back to chat').click()

    await expect(toolStrip.getByRole('button', { name: 'Connected', exact: true })).toBeVisible()
    await expect(trigger()).toContainText('Atlas Harbor')
    await expect(trigger()).toContainText('mock-chat')
    await shot('02-selected-connected-desktop-en.png')

    // Hold the real old authorization read from Back to chat. Release it only
    // after an A→B→A selection, when a profile ID check alone would accept it.
    await toolStrip.getByRole('button', { name: 'Connected', exact: true }).click()
    const captured = gate()
    const release = gate()
    await page.route('**/api/access/status', async route => {
      const response = await route.fetch()
      expect((await response.json()).scope).toBeTruthy()
      captured.resolve()
      await release.promise
      await route.fulfill({ response })
    }, { times: 1 })
    await button('Back to chat').click()
    await captured.promise

    // Switching from Atlas Harbor to Lantern Studio replaces Atlas access with Lantern's own access.
    await trigger().click()
    await dialog.getByRole('button', { name: /Lantern Studio/ }).click()
    await expect(toolStrip.getByRole('button', { name: 'Connected', exact: true })).toBeVisible()
    const lanternAccess = await page.evaluate(async () => (await (await fetch('/api/access')).json()) as { version: string; profileId: string })
    expect(lanternAccess.profileId).not.toBe(atlasAccess.profileId)
    expect(lanternAccess.version).not.toBe(atlasAccess.version)

    // Switch back to Atlas Harbor and disconnect explicitly. The held Atlas read from before A→B→A
    // passes a profile ID check, so only the read guard keeps it from reconnecting the UI.
    await trigger().click()
    await dialog.getByRole('button', { name: /Atlas Harbor/ }).click()
    await expect(toolStrip.getByRole('button', { name: 'Connected', exact: true })).toBeVisible()
    await toolStrip.getByRole('button', { name: 'Connected', exact: true }).click()
    await button('Disconnect').click()
    await expect(button('Connect')).toBeVisible()
    await button('Back to chat').click()
    await expect(toolStrip.getByRole('button', { name: 'Disconnected', exact: true })).toBeVisible()

    const oldStatus = page.waitForResponse('**/api/access/status')
    release.resolve()
    await (await oldStatus).finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await expect(toolStrip.getByRole('button', { name: 'Disconnected', exact: true })).toBeVisible()
    await expect(button('Send')).toBeDisabled()

    // Simulate delayed failed selection: Escape must not dismiss mid-flight, error stays visible, existing selection safe.
    const rejected = gate()
    await page.route('**/api/connections/select', async route => {
      await rejected.promise
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'invalid-profile' })
      })
    }, { times: 1 })
    await trigger().click()
    await dialog.getByRole('button', { name: /Offline demo/ }).click()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    rejected.resolve()
    await expect(dialog.getByRole('alert')).toContainText('no longer available')
    await expect(trigger()).toContainText('Atlas Harbor')

    // Escape closes picker and restores focus to trigger.
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger()).toBeFocused()
    expect(totalUpstreamCalls).toBe(callsBeforePicker)

    // Verify trigger stays disabled while generation is in flight, then re-enables cleanly on completion.
    await toolStrip.getByRole('button', { name: 'Disconnected', exact: true }).click()
    await button('Connect').click()
    await button('Back to chat').click()
    await expect(toolStrip.getByRole('button', { name: 'Connected', exact: true })).toBeVisible()

    holdLiveStream = true
    await input.fill('Test picker disabled during generation')
    await button('Send').click()
    await expect.poll(() => calls.length).toBe(1)
    const liveStream = calls[0]!
    liveStream.writeHead(200, { 'Content-Type': 'text/event-stream' })
    liveStream.write(frame('Mira keeps the beacon steady '))
    await expect(button('Stop')).toBeVisible()
    await expect(trigger()).toBeDisabled()

    liveStream.end(frame('across the harbor mouth.') + end)
    await expect(button('Stop')).toHaveCount(0)
    await expect(trigger()).toBeEnabled()

    // A pending per-message review owns the dialog. No profile selection or
    // provider dispatch can occur until the owner explicitly dismisses it.
    await toolStrip.getByRole('button', { name: 'Connected', exact: true }).click()
    await button('Disconnect').click()
    await page.getByText('Optional limits', { exact: true }).click()
    await page.getByLabel('Use per-message review for diagnostics').check()
    await button('Back to chat').click()
    await input.fill('Review this synthetic quay prompt without sending.')
    await button('Review prompt').click()
    const review = page.getByRole('dialog')
    await expect(review).toContainText('Waiting for authorization')
    await expect(trigger()).toBeDisabled()
    await expect(review.getByRole('button', { name: 'Authorize & send once' })).toBeEnabled()
    expect(totalUpstreamCalls).toBe(callsBeforePicker + 1)
    const dismissed = page.waitForResponse('**/api/live/dismiss')
    await review.getByRole('button', { name: 'Close', exact: true }).click()
    expect((await dismissed).ok()).toBe(true)
    await expect(trigger()).toBeEnabled()
    await expect(input).toHaveValue('Review this synthetic quay prompt without sending.')

    // Switch to PT-BR and verify mobile 390x844 picker usability + screenshots.
    await trigger().click()
    await dialog.getByRole('button', { name: 'Manage in Settings', exact: true }).click()
    await button('Language').click()
    await page.getByLabel('Interface language', { exact: true }).selectOption('pt-BR')
    await button('Taverna').click()

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(trigger()).toBeVisible()
    await shot('03-tavern-mobile-pt.png')

    await trigger().focus()
    await page.keyboard.press('Enter')
    const ptDialog = page.getByRole('dialog', { name: 'Conexão e modelo' })
    await expect(ptDialog).toBeVisible()
    await expect(ptDialog.getByRole('searchbox', { name: 'Buscar perfis ou modelos' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(ptDialog).toBeVisible()
    await expect(ptDialog.getByRole('button', { name: /Atlas Harbor/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(ptDialog.getByRole('button', { name: 'Gerenciar em Configurações', exact: true })).toBeVisible()
    await shot('04-picker-open-mobile-pt.png')

    await ptDialog.getByRole('button', { name: /Demonstração offline/ }).click()
    await expect(ptDialog).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Ferramentas da taverna' }).getByRole('button', { name: 'Demonstração', exact: true })).toBeVisible()
    await checkLayoutFit()

    expect(sensitiveRequests).toEqual([])
    expect(externalRequests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    upstream.closeAllConnections?.()
    await new Promise<void>(resolve => upstream.close(() => resolve()))
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('selection reconciles a committed profile when the access refresh fails', async ({ page, context }) => {
  const dir = mkdtempSync(join(tmpdir(), 'tavern-qp-reconcile-'))
  const repo = new SqliteRepository(join(dir, 'reconcile.sqlite'), undefined, true)
  const profiles = desktopProfiles(dir)
  const first = randomUUID()
  profiles.save({ ...defaults(first), name: 'Marsh Watch', model: 'marsh-fixture', base: 'http://127.0.0.1:41000/v1', auth: 'keyless' })
  const host = await openLocal(repo, undefined, true, dir)
  const writes: string[] = []
  const remoteAttempts: string[] = []
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.pathname === '/api/connections/select') writes.push(req.method())
    if (url.origin !== host.origin || /^\/api\/(access$|live\/|generate$|connections\/test)/.test(url.pathname)) remoteAttempts.push(url.pathname)
  })
  const evidenceDir = 'test-results/obs-003/recovery'
  mkdirSync(evidenceDir, { recursive: true })
  try {
    await context.route('**/*', r => new URL(r.request().url()).origin === host.origin ? r.continue() : r.abort())
    await context.routeWebSocket('**/*', ws => ws.close())
    await page.goto(host.link)
    const trigger = page.getByRole('button', { name: /Connection and model:/ })
    await trigger.click()
    const dialog = page.getByRole('dialog', { name: 'Connection and model' })
    await page.route('**/api/access/status', route => route.abort(), { times: 1 })
    await dialog.getByRole('button', { name: /Marsh Watch/ }).click()
    await expect(dialog.getByRole('alert')).toContainText('Profile selected. Connection status could not be verified.')
    expect(profiles.catalog().selected).toBe(first)
    const marsh = dialog.getByRole('button', { name: /Marsh Watch/ })
    const demo = dialog.getByRole('button', { name: /Offline demo/ })
    const refresh = dialog.getByRole('button', { name: 'Refresh connection status' })
    await expect(marsh).toHaveAttribute('aria-pressed', 'true')
    await expect(demo).toBeDisabled()
    await page.screenshot({ path: join(evidenceDir, '01-committed-unverified-desktop-en.png'), animations: 'disabled' })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
    await expect(page.getByRole('textbox', { name: 'Write a message…' })).toBeDisabled()
    await trigger.click()
    await page.route('**/api/connections', route => route.abort(), { times: 1 })
    await refresh.click()
    await expect(dialog.getByRole('alert')).toContainText('Profile selected. Connection status could not be verified.')
    await refresh.click()
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(trigger).toContainText('marsh-fixture')
    await expect(marsh).toBeEnabled()
    await page.screenshot({ path: join(evidenceDir, '02-reconciled-desktop-en.png'), animations: 'disabled' })

    // Same-profile selection does not write, revoke or fetch access again.
    const reads: string[] = []
    page.on('request', req => { if (req.url().endsWith('/api/access/status')) reads.push(req.method()) })
    await marsh.click()
    await expect(dialog).toHaveCount(0)
    expect(writes).toEqual(['POST'])
    expect(reads).toEqual([])

    // The server commits demo but the browser loses its response. Re-read both
    // endpoints through the same picker; no duplicate POST is needed.
    await page.route('**/api/connections/select', async route => {
      expect((await route.fetch()).ok()).toBe(true)
      await route.abort()
    }, { times: 1 })
    await trigger.click()
    await demo.click()
    await expect(dialog.getByRole('alert')).toContainText('saved selection was verified')
    await expect(demo).toHaveAttribute('aria-pressed', 'true')
    expect(profiles.catalog().selected).toBe('demo')
    await demo.click()
    const input = page.getByRole('textbox', { name: 'Write a message…' })
    await expect(input).toBeEnabled()
    await input.fill('A locally retained synthetic draft.')

    // If neither response is available, remain fail closed even with demo as
    // the last known profile. Recover in Settings with a local refresh only.
    await page.route('**/api/connections/select', route => route.abort(), { times: 1 })
    await page.route('**/api/connections', route => route.abort(), { times: 1 })
    await trigger.click()
    await marsh.click()
    await expect(dialog.getByRole('alert')).toContainText('Selection could not be confirmed.')
    await expect(demo).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Escape')
    await expect(input).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
    await trigger.click()
    await dialog.getByRole('button', { name: 'Manage in Settings' }).click()
    await page.getByRole('button', { name: 'Refresh connection status' }).click()
    await expect(page.getByText('Selection could not be confirmed.', { exact: false })).toHaveCount(0)
    await page.getByRole('button', { name: 'Back to chat' }).click()
    await expect(input).toBeEnabled()
    await expect(input).toHaveValue('A locally retained synthetic draft.')
    expect(profiles.catalog().selected).toBe('demo')
    expect(writes).toEqual(['POST', 'POST', 'POST'])
    expect(remoteAttempts).toEqual([])
  } finally {
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
