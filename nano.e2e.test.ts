// Exercise GitHub Pages style paths and the published host's default sandbox.
import { expect, test } from 'bun:test'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'

function serve(dir: string, prefix = '/') {
  const root = resolve(import.meta.dir, dir)
  return Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname
    const file = resolve(root, path.slice(prefix.length) || 'index.html')
    if (!path.startsWith(prefix) || !file.startsWith(root + sep) || !await Bun.file(file).exists())
      return new Response(null, { status: 404 })
    return new Response(Bun.file(file), { headers: { 'Access-Control-Allow-Origin': '*' } })
  } })
}

test('Actions imports the published view in Nano without forwarding app state', async () => {
  const host = serve('node_modules/@pritzlaff/nano-app/app')
  const site = serve('dist', '/project/')
  const base = site.url.href + 'project/'
  const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' })
  try {
    const page = await browser.newPage()
    const errors: string[] = []
    page.on('pageerror', err => errors.push(err.message))
    await page.route('https://**/*', route => route.abort())
    page.setDefaultTimeout(10_000)
    await page.goto(base + '?private=test#secret')
    const deployment = await Bun.file('dist/nano.json').json()
    const pods = Object.keys(deployment.pods)
    const pod = pods[0]
    if (pod === 'book' || pod === 'graph') await page.locator('.sidebar').getByText('Alice').click()
    if (pod === 'head') await page.locator('#portLabel', { hasText: 'Disconnected' }).waitFor()
    await page.locator('.nano-actions summary').click()
    const link = page.locator('#open-nano')
    await link.click({ trial: true })
    const target = new URL((await link.getAttribute('href'))!)
    expect(target.searchParams.get('src')).toBe(base + 'nano.json')
    expect(target.href).not.toContain('secret')
    await page.goto(host.url.href + '#/p/workspace')
    await page.evaluate(() => localStorage.clear())
    await page.goto(host.url.href + target.search + target.hash)
    const dialog = page.getByRole('dialog', { name: 'Import components' })
    await dialog.getByRole('radio', { name: /^Sandboxed/ }).waitFor()
    expect(await dialog.getByRole('radio', { name: /^Sandboxed/ }).isChecked()).toBe(true)
    await dialog.getByRole('button', { name: 'Import', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    for (const name of pods) {
      const tag = { head: 'mychain-checkpoint', book: 'mychain-contacts', graph: 'mychain-contact-graph' }[name]
      if (!tag) throw Error('Missing expected view')
      await page.locator('workspace-dock#workspace nano-explorer').getByText(name, { exact: true }).first().dblclick()
      const component = page.frameLocator('#nano-sandbox-layer iframe:visible').last().locator(tag)
      if (name === 'book') await component.getByRole('searchbox').waitFor()
      else await component.getByText(name === 'graph' ? 'No contacts shared yet.' : 'Waiting for a checkpoint').waitFor()
    }
    expect(errors).toEqual([])
  } finally { await browser.close(); site.stop(true); host.stop(true) }
}, 60_000)
