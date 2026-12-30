import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { build } from 'vite'

const fixture = new URL('../../apps/web/prototypes/interface-rendering/', import.meta.url)
const locales = [
  { lang: 'en', title: 'Station survey', progress: 'Survey progress', table: 'Field readings', note: 'Operator note' },
  { lang: 'pt-BR', title: 'Levantamento da estação', progress: 'Progresso do levantamento',
    table: 'Registros de campo', note: 'Nota da operação' },
] as const
const viewports = [
  { device: 'desktop', width: 1440, height: 900 },
  { device: 'mobile', width: 390, height: 844 },
] as const

let bundle: string
test.beforeAll(async () => {
  // A test that ran before in this process can have started a development server, which leaves this set to development.
  // React then would not draw the page.
  const mode = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  const result = await build({
    root: fileURLToPath(new URL('../../apps/web/', import.meta.url)),
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('preview.tsx', fixture)),
        name: 'InterfaceRenderingPreview',
        formats: ['iife'],
      },
    },
  })
  if (mode === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = mode
  if (!Array.isArray(result)) throw new Error('Expected an in-memory prototype build')
  const chunks = result.flatMap(output => output.output).filter(item => item.type === 'chunk')
  const entry = chunks[0]
  if (!entry || chunks.length !== 1) throw new Error('Expected one self-contained prototype bundle')
  bundle = entry.code
})

for (const labels of locales) {
  for (const { device, width, height } of viewports) {
    test(`inert interface on ${device} in ${labels.lang}`, async ({ page }, info) => {
      const requests: string[] = []
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.context().route('**/*', route => {
        requests.push(route.request().resourceType())
        return route.abort()
      })
      await page.setViewportSize({ width, height })
      await page.evaluate(lang => { document.documentElement.lang = lang }, labels.lang)
      await page.addStyleTag({ path: fileURLToPath(new URL('preview.css', fixture)) })
      await page.addScriptTag({ content: bundle })

      const preview = page.getByRole('main')
      await expect(preview.getByRole('heading', { name: labels.title })).toBeVisible()
      const progress = preview.getByRole('progressbar', { name: labels.progress })
      await expect(progress).toHaveAttribute('value', '3')
      await expect(progress).toHaveAttribute('max', '4')
      const table = preview.getByRole('table', { name: labels.table })
      await expect(table.getByRole('columnheader')).toHaveCount(2)
      await expect(table.getByRole('rowheader', { name: 'N-02' })).toBeVisible()

      const literal = preview.locator('code')
      await expect(literal).toBeHidden()
      await page.keyboard.press('Tab')
      await expect(preview.getByText(labels.note, { exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(literal).toBeVisible()
      await expect(literal).toHaveText('<status>sensor offline</status>')
      await expect(preview.locator('status, script, iframe, a, form, input, img, [onclick], [style]')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await expect(preview.locator('.survey-panels')).toHaveCSS(
        'grid-template-columns', device === 'mobile' ? /^\S+$/ : /^\S+ \S+$/,
      )

      await page.screenshot({ path: info.outputPath(`${device}-${labels.lang}.png`) })
      expect(page.url()).toBe('about:blank')
      expect(requests).toEqual([])
      expect(errors).toEqual([])
    })
  }
}
