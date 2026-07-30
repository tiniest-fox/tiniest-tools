import fs from 'node:fs'
import path from 'node:path'
import { asList, parseArgs } from '../lib/args.js'
import { encodeValues, parseSetValue } from '../lib/encode.js'
import { discover, requireAtelierDir, resolveRef } from '../lib/paths.js'
import { startServer } from '../lib/server.js'

const DEFAULTS = { width: 1280, height: 900, theme: 'light' }

async function launch() {
  let chromium
  try {
    ;({ chromium } = await import('playwright'))
  } catch {
    throw new Error('playwright is not installed in the atelier package — run `pnpm install` there')
  }
  try {
    return await chromium.launch()
  } catch (err) {
    throw new Error(
      `could not launch Chromium (${err.message.split('\n')[0]}).\n  Try: npx playwright install chromium`,
    )
  }
}

/**
 * Renders one variant headlessly. Waits on the flag the frame sets once the
 * component has painted with real control values, so screenshots never catch a
 * half-mounted tree.
 */
export async function captureVariant(browser, { baseUrl, variantId, values, width, height, theme, fullPage, out }) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: theme,
  })

  const query = new URLSearchParams({ v: variantId, theme })
  if (values && Object.keys(values).length > 0) query.set('s', encodeValues(values))

  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto(`${baseUrl}/frame.html?${query}`, { waitUntil: 'load' })
  await page.waitForSelector('html[data-atelier-ready]', { timeout: 15_000 }).catch(() => {
    errors.push('variant did not signal ready within 15s')
  })
  await page.waitForTimeout(150) // let fonts and transitions settle

  fs.mkdirSync(path.dirname(out), { recursive: true })
  await page.screenshot({ path: out, fullPage: Boolean(fullPage) })
  await page.close()

  return { out, errors }
}

export async function shot(argv, cwd) {
  const { flags, positional } = parseArgs(argv, { booleans: ['all', 'full'] })
  const dir = requireAtelierDir(cwd)
  const projects = discover(dir)
  if (projects.length === 0) throw new Error('no variants found — run `atelier new <project>` first')

  const overrides = {}
  for (const pair of asList(flags.set)) {
    const index = String(pair).indexOf('=')
    if (index < 0) throw new Error(`--set expects key=value, got "${pair}"`)
    overrides[String(pair).slice(0, index)] = parseSetValue(String(pair).slice(index + 1))
  }

  let targets = []
  if (flags.all) {
    targets = projects.flatMap((p) => p.variants.map((v) => ({ project: p, variant: v })))
  } else if (positional[0]) {
    const found = resolveRef(projects, positional[0])
    if (!found) throw new Error(`no project or variant matching "${positional[0]}"`)
    if (found.missing) throw new Error(`"${found.missing}" is not a variant of ${found.project.id}`)
    targets = found.variant
      ? [{ project: found.project, variant: found.variant }]
      : found.project.variants.map((v) => ({ project: found.project, variant: v }))
  } else {
    const project = projects[0]
    targets = project.variants.map((v) => ({ project, variant: v }))
  }

  const width = Number(flags.width ?? DEFAULTS.width)
  const height = Number(flags.height ?? DEFAULTS.height)
  const theme = flags.theme === 'dark' ? 'dark' : 'light'

  const { server, url } = await startServer({ dir, port: 0 })
  let browser
  const results = []

  try {
    browser = await launch()
    for (const { project, variant } of targets) {
      const outDir = flags.out ? path.resolve(cwd, String(flags.out)) : path.join(project.dir, '.shots')
      const suffix = theme === 'dark' ? '.dark' : ''
      const out = path.join(outDir, `${variant.name}${suffix}.png`)
      const result = await captureVariant(browser, {
        baseUrl: url,
        variantId: variant.id,
        values: overrides,
        width,
        height,
        theme,
        fullPage: flags.full,
        out,
      })
      results.push({ variant, ...result })
    }
  } finally {
    await browser?.close()
    await server.close()
  }

  console.log()
  for (const result of results) {
    console.log(`  ${result.out}`)
    for (const error of result.errors) console.log(`      ! ${error}`)
  }
  console.log()

  return results
}
