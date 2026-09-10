import type { Browser, Page } from 'playwright'
import { encodeValues, parseValues } from '../lib/encode.ts'
import { readUserConfig, type RemoteConfig } from '../lib/hostConfig.ts'
import type { Design, Round } from '../lib/paths.ts'
import { findRunning } from '../lib/running.ts'
import { REMOTE_ASSETS, type RemoteCaptured } from '../vite/plugin.ts'
import { startServer } from '../vite/server.ts'
import { savedValues } from './brief.ts'
import { launch } from './manifest.ts'

/**
 * What `atelier export` fetches from the host before it builds, so the file it
 * emits can show a `RemoteComponent` with no server to ask.
 *
 * A design is rendered live in the reader's browser by every export mode, and a
 * design whose HTML comes from the host's server has nothing to render against
 * once the file is on a disk. So the HTML is fetched *here*, at the values the
 * file will open on — each design's saved values, or its defaults — and carried
 * inside the file with its stylesheets, fonts and images folded in.
 *
 * **The designs decide what is captured, not a scan of their source.** Each one
 * is opened on a dev server exactly as the export will open it, and what the
 * runtime put on screen is read back off the page. A host component that renders
 * a `RemoteComponent` three imports deep is caught the same way as one written in
 * the design file, and a design that renders none costs one page load.
 *
 * `remote` names the designs that showed a fragment. That is what `--tweakable`
 * refuses on: a panel would move knobs the file has no HTML for.
 */
export type Capture = RemoteCaptured & { remote: Design[] }

type Shown = { key: string; html: string }

declare const window: {
  __atelierErrors?: string[]
  __atelierFragments?: () => Shown[]
}

/** Null when the repo configures no host — the ordinary case, and no page is opened. */
export async function captureRemote(
  dir: string,
  round: Round,
  design: Design | null,
): Promise<Capture | null> {
  const config = readUserConfig(dir).remoteComponent
  if (config === null) return null

  const targets = design === null ? round.designs : [design]
  const running = await findRunning(dir)
  const booted = running === null ? await startServer({ dir, port: 0 }) : null
  const baseUrl = running ?? booted?.url ?? ''

  let browser: Browser | undefined
  try {
    // As `check` does: a gallery already running has its host up; one booted here
    // may still be starting, and a page opened first would time out on it.
    await booted?.host.up
    browser = await launch()
    const fragments: Record<string, string> = {}
    const remote: Design[] = []
    for (const target of targets) {
      // oxlint-disable-next-line eslint/no-await-in-loop
      const shown = await captureDesign(browser, baseUrl, round, target)
      if (shown.length === 0) continue
      remote.push(target)
      for (const { key, html } of shown) fragments[key] = html
    }
    if (remote.length === 0) return { fragments: {}, css: '', remote }

    const embed = embedder(baseUrl)
    const css = await captureStylesheets(config, baseUrl, embed)
    const inlined = await Promise.all(
      Object.entries(fragments).map(
        async ([key, html]) => [key, await embedInHtml(html, embed)] as const,
      ),
    )
    return { fragments: Object.fromEntries(inlined), css, remote }
  } finally {
    await browser?.close()
    await booted?.server.close()
  }
}

/**
 * One design at every set of values its export renders it at.
 *
 * Two, when it has a save. A design's export opens straight on the saved values —
 * they ride in the file as `?s=` would have — but a round's export mounts each
 * frame at the design's *defaults* and hands it the saved values a moment later,
 * over the same handshake the gallery uses. That first render asks for the
 * defaults' fragment, and a file that lacks it shows a design that is not
 * rendering, briefly, then throws — so both keys are captured. A design with no
 * save opens on its defaults everywhere and costs one page.
 */
async function captureDesign(
  browser: Browser,
  baseUrl: string,
  round: Round,
  design: Design,
): Promise<Shown[]> {
  const saved = parseValues(savedValues(round, design.name))
  const seeds = Object.keys(saved).length === 0 ? [''] : ['', `&s=${encodeValues(saved)}`]
  const shown: Shown[] = []
  for (const seed of seeds) {
    // oxlint-disable-next-line eslint/no-await-in-loop
    shown.push(...(await capturePage(browser, baseUrl, design, seed)))
  }
  return shown
}

/**
 * The frame alone, as a design export ships it, at the values `seed` names.
 * There is no parent: `?s=` goes through `reconcile` exactly as the handshake
 * does, so both land on the same props and the same key.
 *
 * A design that never becomes ready, or reports itself not rendering, stops the
 * export rather than being carried as a blank: the file would open on a stack
 * trace where the design should be, which is a picture of nothing.
 */
async function capturePage(
  browser: Browser,
  baseUrl: string,
  design: Design,
  seed: string,
): Promise<Shown[]> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  try {
    await page.goto(`${baseUrl}/frame.html?d=${encodeURIComponent(design.id)}${seed}`, {
      waitUntil: 'load',
    })
    const ready = await page
      .waitForSelector('html[data-atelier-ready]', { timeout: 15_000 })
      .then(() => true)
      .catch(() => false)
    const found = await readPage(page)
    const fatal = found.errors.filter((line) => line.startsWith('not rendering'))
    if (!ready || fatal.length > 0) {
      const lines = fatal.length > 0 ? fatal : ['did not signal ready within 15s']
      throw new Error(
        `cannot export ${design.id} — it is not rendering at the values the file would open on:\n${lines.map((line) => `  ${line}`).join('\n')}`,
      )
    }
    return found.shown
  } finally {
    await page.close()
  }
}

function readPage(page: Page): Promise<{ errors: string[]; shown: Shown[] }> {
  return page
    .evaluate(() => ({
      errors: window.__atelierErrors ?? [],
      shown: window.__atelierFragments?.() ?? [],
    }))
    .catch(() => ({ errors: [], shown: [] }))
}

/** A URL under the dev server's forward to the host, as a fragment or a stylesheet names one. */
const forwarded = (ref: string): boolean => ref.startsWith(`${REMOTE_ASSETS}/`)

/**
 * A fetch of one asset as a data URI, remembered — a fragment repeats its icon,
 * and a stylesheet its font, and each is fetched once.
 *
 * Everything the host serves is fetched through the dev server's forward rather
 * than from the host, for the same reason the browser does: it is the one address
 * both a fragment and a stylesheet already carry. A URL anywhere else — a CDN
 * font — is fetched from where it is.
 *
 * An asset the host cannot serve stops the export. It would be a broken image or
 * a fallback face in a file that cannot be fixed after it is sent, and the path
 * in the message is what fixes it.
 */
type Embed = (url: string) => Promise<string>

function embedder(baseUrl: string): Embed {
  const fetched = new Map<string, Promise<string>>()
  return (url) => {
    const absolute = forwarded(url) ? `${baseUrl}${url}` : url
    let held = fetched.get(absolute)
    if (held === undefined) {
      held = dataUri(absolute)
      fetched.set(absolute, held)
    }
    return held
  }
}

async function dataUri(url: string): Promise<string> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!answer.ok) throw new Error(`could not embed ${url}: the host answered ${answer.status}`)
  const type = answer.headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream'
  const bytes = Buffer.from(await answer.arrayBuffer())
  return `data:${type};base64,${bytes.toString('base64')}`
}

/**
 * The configured stylesheets, in order, as one text with every `url()` embedded.
 *
 * Fetched through the forward, which is what rewrites a sheet's root-relative
 * `url(/…)` to the forward's prefix as it passes — so every reference below is
 * either that prefix, a relative path against the sheet's own URL, or absolute.
 * `@import` is left as the forward leaves it: a host's compiled sheet has already
 * flattened its imports, and one it has not is a request that leaves the file.
 */
async function captureStylesheets(
  config: RemoteConfig,
  baseUrl: string,
  embed: Embed,
): Promise<string> {
  const origin = new URL(config.url).origin
  const sheets = await Promise.all(
    config.stylesheets.map(async (href) => {
      const url = new URL(href)
      const from =
        url.origin === origin ? `${baseUrl}${REMOTE_ASSETS}${url.pathname}${url.search}` : href
      const answer = await fetch(from, { signal: AbortSignal.timeout(15_000) })
      if (!answer.ok) {
        throw new Error(`could not fetch stylesheet ${href}: the host answered ${answer.status}`)
      }
      return embedInCss(await answer.text(), from, embed)
    }),
  )
  return sheets.join('\n')
}

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g

/** A `url()` that is already inline, or a reference into the sheet itself. */
const inert = (ref: string): boolean => ref.startsWith('data:') || ref.startsWith('#')

async function embedInCss(css: string, sheetUrl: string, embed: Embed): Promise<string> {
  const refs = new Map<string, string>()
  for (const match of css.matchAll(CSS_URL)) {
    const ref = match[2] ?? ''
    if (inert(ref) || refs.has(ref)) continue
    refs.set(ref, forwarded(ref) ? ref : new URL(ref, sheetUrl).href)
  }
  const inline = await resolveAll(refs, embed)
  return css.replace(CSS_URL, (whole, _quote: string, ref: string) => {
    const data = inline.get(ref)
    return data === undefined ? whole : `url(${data})`
  })
}

async function resolveAll(refs: Map<string, string>, embed: Embed): Promise<Map<string, string>> {
  const pairs = await Promise.all(
    [...refs].map(async ([ref, url]) => [ref, await embed(url)] as const),
  )
  return new Map(pairs)
}

/**
 * Where a fragment names a resource — the same places `absolutise` in
 * `app/lib/remote.tsx` rewrote, and only references it rewrote: anything under
 * the forward's prefix. An `<a href>` is left alone. It was rewritten too, so a
 * link into the host resolves somewhere in the gallery, but a link is a page to
 * go to rather than a thing to draw, and a page cannot be embedded in a file.
 */
const ATTR = /(\s)(src|poster|href|srcset|style)=(["'])(.*?)\3/g
const TAG = /<(\w+)((?:\s+[^\s=>]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g

/** An attribute's references into the forward, as the browser would read them. */
function refsIn(name: string, value: string): string[] {
  const raw = value.replace(/&amp;/g, '&')
  if (name === 'srcset') {
    return raw
      .split(',')
      .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
      .filter(forwarded)
  }
  if (name === 'style') {
    return [...raw.matchAll(CSS_URL)].map((match) => match[2] ?? '').filter(forwarded)
  }
  return forwarded(raw) ? [raw] : []
}

function attributesOf(html: string): { tag: string; name: string; value: string }[] {
  const found: { tag: string; name: string; value: string }[] = []
  for (const tagMatch of html.matchAll(TAG)) {
    const tag = (tagMatch[1] ?? '').toLowerCase()
    for (const attr of (tagMatch[2] ?? '').matchAll(ATTR)) {
      found.push({ tag, name: attr[2] ?? '', value: attr[4] ?? '' })
    }
  }
  return found
}

const LINK_TAGS = new Set(['a', 'area'])

async function embedInHtml(html: string, embed: Embed): Promise<string> {
  const refs = new Map<string, string>()
  for (const { tag, name, value } of attributesOf(html)) {
    if (name === 'href' && LINK_TAGS.has(tag)) continue
    for (const ref of refsIn(name, value)) refs.set(ref, ref)
  }
  if (refs.size === 0) return html
  const inline = await resolveAll(refs, embed)
  // Longest first, so `/x.svg?v=2` is not half-replaced by `/x.svg`.
  const ordered = [...inline].toSorted(([a], [b]) => b.length - a.length)
  return html.replace(TAG, (tag: string, name: string) => {
    if (LINK_TAGS.has(name.toLowerCase())) return tag
    let out = tag
    for (const [ref, data] of ordered) {
      out = out.replaceAll(ref.replace(/&/g, '&amp;'), data).replaceAll(ref, data)
    }
    return out
  })
}
