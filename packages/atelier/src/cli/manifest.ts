import type { Browser, Page } from 'playwright'
import { launchChromium } from '@tiniestfox/kit/browser'
import { isObject } from '@tiniestfox/kit/json'

/** One knob, flattened out of the manifest for reading rather than rendering. */
export type Knob = {
  type: string
  default: unknown
  /** A state knob — where you were standing rather than a decision. */
  state: boolean
  /**
   * Option name → what the component receives, for a control that has options.
   * `pick` needs it to keep a live knob's *name* in state while handing the
   * component the value, the way the frame does.
   */
  options: Record<string, unknown> | null
  /** A palette that also admits a colour it does not hold. */
  free: boolean
}

/** One injection rule, as the design registered it and as it actually landed. */
export type Injection = { label: string; hits: number }

export type DesignManifest = {
  meta: Record<string, unknown>
  /** Scopes arrive dotted — `heading.size` — which is also how `--set` names them. */
  knobs: Record<string, Knob>
  /**
   * The specimens this design produces, when it produces more than one. Empty
   * for the ordinary case of a design that is one widget — which is most of
   * them. A widget is the scale; a specimen is one exhibit of it.
   */
  specimens: string[]
  /** Specimen name → the scopes it claims. Empty for a set that declares none. */
  scopes: Record<string, string[]>
  /**
   * What this design changes inside components it does not own. In the brief
   * because it is otherwise invisible: the round's `.tsx` files are what a
   * cleared session is trying not to read, and a swap is not a knob.
   */
  injections: Injection[]
  lint: string[]
}

// The import is written here, not in the kit, so that it resolves atelier's own Playwright.
// A browser other than Playwright's own is named on stderr, where it never mixes into a
// command's output.
export function launch(): Promise<Browser> {
  return launchChromium(
    () => import('playwright'),
    'atelier',
    (line) => console.error(line),
  )
}

declare const window: {
  __atelierManifest?: unknown
  __atelierLint?: string[]
  __atelierErrors?: string[]
  __atelierInject?: unknown
  __atelierResolve?: (values: Record<string, unknown>) => unknown
}

/**
 * Everything the page says about itself going wrong, collected from the moment it
 * opens.
 *
 * `pageerror` was already watched everywhere; **`console` was watched nowhere**,
 * which is a real hole rather than a tidy-up. React reports a missing `key`, an
 * invalid prop, a hydration mismatch and a failed `useEffect` through
 * `console.error` and nothing else — none of it throws, so none of it reached any
 * command, and a design could log a stack trace on every render while every tool
 * called it fine.
 *
 * **Errors only.** `app/frame.tsx` writes its own manifest lint out through
 * `console.warn`, so watching warnings would mean the harness reporting itself.
 *
 * Attached before navigation, because a message logged during module evaluation is
 * gone by the time a listener added afterwards could hear it.
 */
export type Watched = { console: string[]; thrown: string[] }

export function watchPage(page: Page): Watched {
  const found: Watched = { console: [], thrown: [] }
  page.on('pageerror', (err) => found.thrown.push(err.message))
  page.on('console', (message) => {
    if (message.type() === 'error') found.console.push(readable(message.text()))
  })
  return found
}

/**
 * A console error as something you can act on.
 *
 * Two things make one unreadable and neither is the message. React's development
 * build logs through `console.error` with a format string, so the text arrives as
 * `"%o\n\n%s\n\n%s\n TypeError: …"` — the placeholders are console's punctuation
 * rather than anything the design said. And most of the length is the stack.
 *
 * So this **drops the noise and keeps the rest**, rather than keeping one line and
 * dropping the rest. An earlier version took the first non-placeholder line, which
 * worked only because it matched the shape React happens to emit: a `console.error`
 * whose message runs to two lines lost the second for no reason anyone could state.
 *
 * The stack is not wasted on the way out — the innermost frame naming a real file
 * becomes `(foundry.tsx:652)`, which is the difference between a report you can
 * open and one you have to investigate.
 */
export function readable(text: string): string {
  const message = text
    .split('\n')
    .map((line) => line.trim())
    // `%o`, `%s`, `%d`, `%i`, `%f`, `%c` and any run of them.
    .filter((line) => line !== '' && !/^(?:%[osdifc]\s*)+$/.test(line))
    // Stack frames and React's component stack, which the position below replaces.
    .filter((line) => !/^(?:at|in)\s/.test(line))
    .join(' ')

  // The first frame naming a real file — the design, rather than React or the
  // harness. The `@fs` prefix and any query string are Vite's, not the author's.
  const frame = /(?:\/)([\w.-]+\.(?:tsx|ts|jsx|js)):(\d+):\d+/.exec(text)
  const where = frame === null ? '' : `  (${frame[1]}:${frame[2]})`

  return `${(message === '' ? text.trim() : message).slice(0, 200)}${where}`
}

/** Run in the page: whether the frame has painted, or reported that it cannot. */
const READY_OR_DEAD = `
  document.documentElement.hasAttribute('data-atelier-ready') ||
  (window.__atelierErrors ?? []).some((line) => line.startsWith('not rendering'))
`

/**
 * Reads a design's `meta` and `controls` by loading it in the browser.
 *
 * Importing the module from Node would be lighter and does not work: the config
 * pins React to the package's CJS copies, and Vite's SSR runner inlines them and
 * dies on `module is not defined`. Rendering it is also the honest way round —
 * these are the values the viewer itself has, so a brief cannot claim a knob the
 * gallery does not show.
 */
export async function readManifest(
  browser: Browser,
  baseUrl: string,
  designId: string,
): Promise<DesignManifest> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const failures: string[] = []
  page.on('pageerror', (err) => failures.push(err.message))

  try {
    await page.goto(`${baseUrl}/frame.html?d=${encodeURIComponent(designId)}`, {
      waitUntil: 'load',
    })
    // A design that failed to load has said so and will never be ready, so its report ends
    // the wait too: a study of old rounds is mostly these, at fifteen seconds each.
    await page.waitForFunction(READY_OR_DEAD, undefined, { timeout: 15_000 }).catch(() => {
      failures.push('design did not signal ready within 15s')
    })

    const empty: { manifest: unknown; inject: unknown; lint: string[] } = {
      manifest: undefined,
      inject: undefined,
      lint: [],
    }
    const raw = await page
      .evaluate(() => ({
        manifest: window.__atelierManifest,
        inject: window.__atelierInject,
        // A design that fails to import never signals ready, and the boundary
        // swallows the reason — so without these a broken round briefs as
        // "timed out", which says nothing about what to fix.
        lint: [...(window.__atelierErrors ?? []), ...(window.__atelierLint ?? [])],
      }))
      .catch(() => empty)

    const manifest = isObject(raw.manifest) ? raw.manifest : {}
    return {
      meta: isObject(manifest['meta']) ? manifest['meta'] : {},
      knobs: flatten(manifest['controls']),
      specimens: Array.isArray(manifest['specimens'])
        ? manifest['specimens'].filter((name) => typeof name === 'string')
        : [],
      scopes: scopesOf(manifest['scopes']),
      injections: injectionsOf(raw.inject),
      lint: [...raw.lint, ...failures],
    }
  } finally {
    await page.close()
  }
}

/**
 * What the component actually receives, given a set of saved values.
 *
 * Not derivable from `readManifest`: an enum's saved value is the option's
 * *name* and the design is handed what that name maps to, so turning one into
 * the other needs the options — and the rule for reading them differs between
 * `enum` and `color`. `app/lib/controls.ts` owns that rule and `src/` may not
 * import across the seam, so the frame parks the answer on `window` the same way
 * it parks the manifest and the resolved frame.
 */
export async function readResolved(
  browser: Browser,
  baseUrl: string,
  designId: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  try {
    await page.goto(`${baseUrl}/frame.html?d=${encodeURIComponent(designId)}`, {
      waitUntil: 'load',
    })
    await page.waitForSelector('html[data-atelier-ready]', { timeout: 15_000 }).catch(() => {})
    const raw = await page.evaluate((sent) => window.__atelierResolve?.(sent) ?? null, values)
    if (!isObject(raw)) throw new Error('the frame did not resolve the saved values')
    return raw
  } finally {
    await page.close()
  }
}

function scopesOf(raw: unknown): Record<string, string[]> {
  if (!isObject(raw)) return {}
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) out[key] = value.filter((name) => typeof name === 'string')
  }
  return out
}

/**
 * The manifest is one level deep, so this is too: a root entry is a control if
 * it names a `type`, and a scope otherwise.
 */
function flatten(controls: unknown): Record<string, Knob> {
  if (!isObject(controls)) return {}
  const knobs: Record<string, Knob> = {}

  for (const [key, entry] of Object.entries(controls)) {
    if (!isObject(entry)) continue
    if (typeof entry['type'] === 'string') {
      knobs[key] = knobOf(entry)
      continue
    }
    for (const [inner, control] of Object.entries(entry)) {
      if (isObject(control) && typeof control['type'] === 'string') {
        knobs[`${key}.${inner}`] = knobOf(control)
      }
    }
  }

  return knobs
}

function knobOf(control: Record<string, unknown>): Knob {
  const type = String(control['type'])
  const declared = control['default']
  // Only `enum` and `color` carry options; anything else naming some is not a
  // control shape the manifest admits, so the key is read on those two alone —
  // the same rule `optionsOf` in `app/lib/controls.ts` applies.
  const raw = type === 'enum' || type === 'color' ? control['options'] : undefined
  const options = isObject(raw) ? raw : null
  const shared = { type, state: control['state'] === true, options, free: control['free'] === true }
  if (declared !== undefined) return { ...shared, default: declared }

  // An enum may leave `default` off, in which case the panel takes the first
  // option — so that is what the design is actually running with.
  const first = options === null ? undefined : Object.keys(options)[0]
  return { ...shared, default: first ?? null }
}

/** The report the frame parked, believed only as far as it has been checked. */
function injectionsOf(raw: unknown): Injection[] {
  if (!isObject(raw)) return []
  const registered = raw['registered']
  if (!Array.isArray(registered)) return []
  const fired = isObject(raw['fired']) ? raw['fired'] : {}
  return registered
    .filter((label): label is string => typeof label === 'string')
    .map((label) => ({ label, hits: typeof fired[label] === 'number' ? fired[label] : 0 }))
}
