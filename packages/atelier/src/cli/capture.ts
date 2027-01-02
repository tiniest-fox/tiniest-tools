import type { Browser, Page } from 'playwright'
import { dataUrl } from '@tiniestfox/kit/data-url'
import { encodeValues, parseValues } from '../lib/encode.ts'
import { readUserConfig, type HostAddress } from '../lib/hostConfig.ts'
import { hostAddress } from '../lib/hostServer.ts'
import type { Design, Round } from '../lib/paths.ts'
import { findRunning } from '../lib/running.ts'
import { REMOTE_ASSETS, type RemoteCaptured } from '../vite/plugin.ts'
import { startServer } from '../vite/server.ts'
import { savedValues } from '../lib/saved.ts'
import { messageOf } from '@tiniestfox/kit/errors'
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

/**
 * Null when the repo configures no host — the ordinary case, and no page is opened.
 *
 * `found` is called with the designs that showed a fragment before anything is
 * fetched and embedded, so a caller that will refuse on them refuses before the
 * expensive half.
 */
export async function captureRemote(
  dir: string,
  round: Round,
  design: Design | null,
  found: (remote: Design[]) => void,
): Promise<Capture | null> {
  const config = readUserConfig(dir).remoteComponent
  if (config === null) return null

  const targets = design === null ? round.designs : [design]
  const running = await findRunning(dir)
  const booted = running === null ? await startServer({ dir, port: 0, warm: 'every' }) : null
  const baseUrl = running ?? booted?.url ?? ''
  // A gallery already running looked the port up in its own process; the fetches
  // below need the same answer here, and running the command again in the same
  // checkout is how it is had. A server booted here has already run it.
  const address = booted === null ? hostAddress(dir) : booted.host.address
  address.catch(() => {})

  let browser: Browser | undefined
  try {
    // As `check` does: a gallery already running has its host up; one booted here
    // may still be starting, and a page opened first would time out on it. A host
    // that did not come up — or a port that could not be looked up — is not the
    // export's failure yet: only a design that renders a `RemoteComponent` fails
    // on it, and it fails below, by not rendering, naming itself.
    await booted?.host.up.catch(() => {})
    browser = await launch()
    const fragments = new Map<string, { html: string; design: Design }>()
    const remote: Design[] = []
    for (const target of targets) {
      // oxlint-disable-next-line eslint/no-await-in-loop
      const shown = await captureDesign(browser, baseUrl, round, target)
      if (shown.length === 0) continue
      remote.push(target)
      for (const { key, html } of shown) fragments.set(key, { html, design: target })
    }
    found(remote)
    if (remote.length === 0) return { fragments: {}, css: '', remote, address: null }

    // A server booted here rendered every fragment through this address, so a
    // rejection would already have stopped a page above. Attached to a running
    // gallery it is this process's own lookup, which can still reject — or answer
    // differently — after that gallery's lookup rendered the pages.
    const host = await address
    if (host === null) return { fragments: {}, css: '', remote, address: null }
    const origin = new URL(host.url).origin
    const embed = embedder(baseUrl, origin)
    const css = await captureStylesheets(host, baseUrl, embed)
    const inlined = await Promise.all(
      [...fragments].map(async ([key, { html, design: of }]) => {
        const embedded = await embedInHtml(html, origin, embed).catch((err: unknown) => {
          // The design is known here and nowhere below: a reference a linked
          // sheet names is three fetches away from the fragment that linked it.
          throw new Error(`cannot export ${of.id}: ${messageOf(err)}`, { cause: err })
        })
        // The backstop. Everything under the forward's prefix was embedded or
        // pointed at the host above, so anything still there is a spelling this
        // pass does not know — and a file with a link into the dev server is a
        // file that breaks the moment it leaves this machine.
        const left = leftover(embedded)
        if (left !== null) {
          throw new Error(
            `cannot export ${of.id}: a reference to the host was not embedded — ${left}`,
          )
        }
        return [key, embedded] as const
      }),
    )
    return { fragments: Object.fromEntries(inlined), css, remote, address: host }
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
type Embed = (url: string, depth?: number) => Promise<string>

/**
 * How far a stylesheet may name a stylesheet that names a stylesheet. A sheet a
 * fragment links with `<link>` is embedded with its own `url()`s embedded, and
 * that recursion has to end somewhere a sheet that imports itself cannot reach.
 */
const NESTED = 3

function embedder(baseUrl: string, origin: string): Embed {
  const fetched = new Map<string, Promise<string>>()
  const through = `${baseUrl}${REMOTE_ASSETS}`
  const embed: Embed = (url, depth = 0) => {
    const absolute = forwarded(url) ? `${baseUrl}${url}` : url
    // What a failure is named by: the host's own address for anything fetched
    // through the forward, since the dev server's port is ephemeral and means
    // nothing to the person who has to add the file to the host.
    const named = absolute.startsWith(`${through}/`)
      ? `${origin}${absolute.slice(through.length)}`
      : absolute
    // Keyed with the depth: a cycle of sheets would otherwise wait on its own
    // pending promise for ever, where a deeper copy simply stops at `NESTED`.
    const at = `${depth}:${absolute}`
    let held = fetched.get(at)
    if (held === undefined) {
      held = dataUri(absolute, named, depth, embed)
      fetched.set(at, held)
    }
    return held
  }
  return embed
}

async function dataUri(url: string, named: string, depth: number, embed: Embed): Promise<string> {
  let answer: Response
  try {
    answer = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  } catch (err) {
    throw new Error(`could not embed ${named} — ${messageOf(err)}`, { cause: err })
  }
  if (!answer.ok) throw new Error(`could not embed ${named} — the host answered ${answer.status}`)
  const type = answer.headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream'
  let bytes = Buffer.from(await answer.arrayBuffer())
  // A stylesheet names fonts and images of its own, and those have to travel too.
  if (type === 'text/css' && depth < NESTED) {
    bytes = Buffer.from(await embedInCss(bytes.toString('utf8'), url, embed, depth + 1), 'utf8')
  }
  return dataUrl(bytes, type)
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
  host: HostAddress,
  baseUrl: string,
  embed: Embed,
): Promise<string> {
  const origin = new URL(host.url).origin
  const sheets = await Promise.all(
    host.stylesheets.map(async (href) => {
      const url = new URL(href)
      const from =
        url.origin === origin ? `${baseUrl}${REMOTE_ASSETS}${url.pathname}${url.search}` : href
      const answer = await fetch(from, { signal: AbortSignal.timeout(15_000) })
      if (!answer.ok) {
        throw new Error(`could not fetch stylesheet ${href}: the host answered ${answer.status}`)
      }
      const embedded = await embedInCss(await answer.text(), from, embed)
      const left = leftover(embedded)
      if (left !== null) {
        throw new Error(`cannot export: stylesheet ${href} still names the host — ${left}`)
      }
      return embedded
    }),
  )
  return sheets.join('\n')
}

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g

/** A `url()` that is already inline, or a reference into the sheet itself. */
const inert = (ref: string): boolean => ref.startsWith('data:') || ref.startsWith('#')

async function embedInCss(css: string, sheetUrl: string, embed: Embed, depth = 0): Promise<string> {
  const refs = new Map<string, string>()
  for (const match of css.matchAll(CSS_URL)) {
    const ref = match[2] ?? ''
    if (inert(ref) || refs.has(ref)) continue
    refs.set(ref, forwarded(ref) ? ref : new URL(ref, sheetUrl).href)
  }
  const inline = await resolveAll(refs, embed, depth)
  return css.replace(CSS_URL, (whole, _quote: string, ref: string) => {
    const data = inline.get(ref)
    return data === undefined ? whole : `url(${data})`
  })
}

async function resolveAll(
  refs: Map<string, string>,
  embed: Embed,
  depth = 0,
): Promise<Map<string, string>> {
  const pairs = await Promise.all(
    [...refs].map(async ([ref, url]) => [ref, await embed(url, depth)] as const),
  )
  return new Map(pairs)
}

/**
 * Every reference into the forward a fragment can carry, wherever it is spelled.
 *
 * A scan of the text rather than of the attributes the runtime rewrote, because
 * the runtime's rewrite is not the only way a forward reference reaches a
 * fragment. `absolutise` serialises the DOM back to markup, and a quote inside a
 * `style` attribute comes back as `&quot;`; a `<style>` element holds CSS in text
 * rather than in an attribute; a `<link>`ed sheet names its own images. A
 * reference ends at a quote, whitespace, a bracket, a tag or an entity spelling a
 * quote — and `&amp;` inside a query string is put back before the fetch. It never
 * ends in a comma: `srcset` separates its candidates with one, a candidate with no
 * descriptor puts it straight after the URL, and the `srcset` rule strips it.
 */
const FORWARD = new RegExp(
  `${REMOTE_ASSETS}/(?:(?!&quot;|&#39;|&#34;)[^"'\\s)<>])*(?:(?!&quot;|&#39;|&#34;)[^"'\\s)<>,])`,
  'g',
)

/** The one reference left as a reference — the address of a page, not a resource. */
const LINK = /(<(?:a|area)\b[^>]*>)/gi
const HREF = /(\shref=)("[^"]*"|'[^']*')/i

const decoded = (ref: string): string => ref.replaceAll('&amp;', '&')

/** The first forward reference still in `text`, or null when it is clean. */
function leftover(text: string): string | null {
  FORWARD.lastIndex = 0
  const match = FORWARD.exec(text)
  return match === null ? null : decoded(match[0])
}

/**
 * Every forward reference in the fragment replaced by the asset itself, and the
 * one kind that cannot be — the `href` of an `<a>` or `<area>` — pointed back at
 * the host's own origin. A link is a page to go to rather than a thing to draw,
 * and a page cannot be embedded in a file; what it can do is name where the page
 * is instead of a dev server that is not there.
 */
async function embedInHtml(html: string, origin: string, embed: Embed): Promise<string> {
  // The link's `href` first, in place, so that by the time the scan runs there is
  // no forward reference left in it to embed — the rest of the start tag, a
  // `style` before or after it, is then embedded like any other text.
  const linked = html
    .split(LINK)
    .map((part, i) =>
      i % 2 === 0
        ? part
        : part.replace(
            HREF,
            (_whole, name: string, value: string) =>
              name + value.replace(`${REMOTE_ASSETS}/`, `${origin}/`),
          ),
    )
    .join('')
  const refs = new Map<string, string>()
  for (const match of linked.matchAll(FORWARD)) refs.set(match[0], decoded(match[0]))
  const inline = await resolveAll(refs, embed)
  return linked.replace(FORWARD, (ref) => inline.get(ref) ?? ref)
}
