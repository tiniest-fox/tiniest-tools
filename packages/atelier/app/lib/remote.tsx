/**
 * `RemoteComponent` — a component whose HTML the host's own server renders.
 *
 * A design is a React function of its props, and everything atelier does to a
 * design — the panel, the sweep, the picture, the read — assumes the markup is
 * on screen when React commits. A Rails ViewComponent has no React form, so this
 * is the one element in a design that breaks that assumption on purpose: it
 * POSTs `{ component, props }` to `/__atelier/remote`, the dev server forwards
 * that to the endpoint named in `.atelier/atelier.config.json`, and the fragment
 * that comes back is put on screen as-is.
 *
 *   <RemoteComponent component="Admin::ButtonComponent" props={{ size, label }} />
 *
 * **The count of what is still in flight is the feature**, more than the fetch.
 * `app/frame.tsx` holds `data-atelier-ready` until `settled()` resolves, and
 * `atelier check` awaits `__atelierSettle` after every knob it sets, so nothing
 * photographs, reads or fingerprints the design while an answer is on its way.
 * A request is counted from the *layout* effect that starts it, never a passive
 * one: `__atelierSet` returns when `flushSync` does, and a passive effect is not
 * guaranteed to have run by then — the sweep would measure a design with nothing
 * pending and call every knob dead.
 *
 * NOTE — like `./tweak.ts`, this module's consumers are design files in other
 * repositories, reached through `atelier/remote` and re-exported by
 * `.atelier/atelier.ts`. It is not free to change shape the way the rest of
 * `app/lib` is, and it is in `knip.json`'s `entry` array because nothing in this
 * repo imports it: the Vite plugin answers a specifier with it.
 */
import { useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { flushSync } from 'react-dom'
import { captured, remote } from 'virtual:atelier-manifest'

export type RemoteComponentProps = {
  /** Whatever the host endpoint keys on — opaque to atelier. `Admin::ButtonComponent`. */
  component: string
  /** Exactly what the endpoint receives. Nothing is added on the design's behalf. */
  props?: Record<string, unknown>
}

/* ── in flight ──────────────────────────────────────────────────────────── */

let pending = 0
let waiting: (() => void)[] = []

/** One more thing on its way. Returns the function that says it has arrived, idempotent. */
function begin(): () => void {
  pending++
  let done = false
  return () => {
    if (done) return
    done = true
    pending--
    if (pending > 0) return
    const woken = waiting
    waiting = []
    for (const wake of woken) wake()
  }
}

/**
 * Resolves once nothing is in flight — at once when nothing is.
 *
 * Read by the frame, and parked on `window` as `__atelierSettle` for `atelier
 * check`. The DOM is current when this resolves: a response is committed with
 * `flushSync` *before* its request is counted done, so a caller can measure the
 * moment it wakes with nothing else to wait for.
 */
export function settled(): Promise<void> {
  if (pending === 0) return Promise.resolve()
  return new Promise((resolve) => {
    waiting.push(resolve)
  })
}

/* ── what has been shown ────────────────────────────────────────────────── */

/** Every fragment this document has put on screen, by `remoteKey`. */
const seen = new Map<string, string>()

/**
 * The fragments, for `atelier export`'s capture pass.
 *
 * An export has no server behind it, so the HTML a design would fetch has to be
 * fetched *now*, at the values the file will open on, and carried inside it.
 * The pass renders each design on a dev server, waits for `settled()`, reads
 * this, and hands what it read to the build as `captured` — the same key on both
 * sides is what makes the lookup below a match rather than a guess. The HTML is
 * as it went on screen: root-relative URLs already pointed through the forward,
 * which is the one prefix the export knows to fetch and embed.
 */
export function fragments(): { key: string; html: string }[] {
  return [...seen].map(([key, html]) => ({ key, html }))
}

/* ── stylesheets ────────────────────────────────────────────────────────── */

/**
 * Where the dev server forwards a GET to the host by path — see `remoteAssetRoute`
 * in `src/vite/plugin.ts`, which owns the same string. Everything the host serves
 * comes through it, so the browser never talks to the host at all: a fragment's
 * `/assets/mark.svg` becomes `/__atelier/remote/asset/assets/mark.svg`, and the
 * font a stylesheet names loads same-origin, which a cross-origin font does not
 * without a header the host would have to be taught to send.
 */
const ASSETS = '/__atelier/remote/asset'

/**
 * A stylesheet the host serves is loaded through the dev server; one served from
 * anywhere else — a CDN — is loaded from there, since the forward only knows the
 * host's origin and a CDN already answers fonts with the CORS header.
 */
function through(href: string, origin: string): string {
  const url = new URL(href)
  return url.origin === origin ? `${ASSETS}${url.pathname}${url.search}` : href
}

let stylesheets: Promise<void> | null = null

/**
 * The host's stylesheets, once per document, on the first render that needs them.
 *
 * On first render rather than at boot, so a React-only design pays nothing and a
 * round with no remote design in it never touches the host. Counted as in flight
 * for the same reason a request is: a fragment on screen before its stylesheet
 * is a picture of unstyled markup, which is exactly the kind of wrong that looks
 * like a finding.
 *
 * A stylesheet that fails to load is an error, not a degraded render.
 * `notes/2026-07/silent-failure.md` is a design that kept rendering after a
 * contract change and was reviewed for a week in that state; a missing sheet
 * would repeat it.
 */
function loadStylesheets(origin: string, hrefs: string[]): Promise<void> {
  if (captured !== null) {
    // Exported: the sheets were fetched at capture, fonts and images folded in
    // as data URIs, and travel as one `<style>` — a `<link>` has nowhere to point.
    const style = document.createElement('style')
    style.dataset['atelierStylesheet'] = 'captured'
    style.textContent = captured.css
    stylesheets ??= Promise.resolve(document.head.append(style))
    return stylesheets
  }
  stylesheets ??= Promise.all(
    hrefs.map(
      (href) =>
        new Promise<void>((resolve, reject) => {
          const link = document.createElement('link')
          link.rel = 'stylesheet'
          link.href = through(href, origin)
          link.dataset['atelierStylesheet'] = href
          link.addEventListener('load', () => resolve())
          link.addEventListener('error', () =>
            reject(new Error(`RemoteComponent: stylesheet ${href} failed to load`)),
          )
          document.head.append(link)
        }),
    ),
  ).then(() => undefined)
  return stylesheets
}

/* ── the fragment ───────────────────────────────────────────────────────── */

/** A root-relative URL, and not a protocol-relative one. */
const rootRelative = (value: string): boolean => value.startsWith('/') && !value.startsWith('//')

/**
 * Root-relative URLs in the fragment, pointed at the host — through the forward.
 *
 * A Rails `image_tag` emits `/assets/mark-abc123.svg`, which is right on every
 * page the host serves and wrong here, where `/assets/…` is the dev server's.
 * Rewriting them is what lets the host endpoint stay an ordinary route instead
 * of one that knows it is being rendered somewhere else.
 *
 * `src`, `href`, `poster`, `srcset`, `url()` in an inline `style` and in a
 * `<style>` element — the places markup names a resource. `data-*` is left
 * alone: what a host's own
 * script would do with it is out of scope, since scripts in a fragment do not run.
 */
export function absolutise(html: string): string {
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  for (const el of tpl.content.querySelectorAll('*')) {
    for (const name of ['src', 'href', 'poster']) {
      const value = el.getAttribute(name)
      if (value !== null && rootRelative(value)) el.setAttribute(name, ASSETS + value)
    }
    const srcset = el.getAttribute('srcset')
    if (srcset !== null) {
      el.setAttribute(
        'srcset',
        srcset
          .split(',')
          .map((candidate) => {
            const [url = '', ...rest] = candidate.trim().split(/\s+/)
            return [rootRelative(url) ? ASSETS + url : url, ...rest].join(' ')
          })
          .join(', '),
      )
    }
    const style = el.getAttribute('style')
    if (style !== null && style.includes('url(')) {
      el.setAttribute('style', throughUrls(style))
    }
    // A `<style>` element holds CSS as text, and its `url(/…)` is as root-relative
    // as one in an attribute. The rewrite is the one the forward applies to a
    // stylesheet it serves, so the two spellings of a host sheet agree.
    if (el instanceof HTMLStyleElement && el.textContent.includes('url(')) {
      el.textContent = throughUrls(el.textContent)
    }
  }
  return tpl.innerHTML
}

/** Root-relative `url()`s in a run of CSS, pointed through the forward. */
function throughUrls(css: string): string {
  return css.replace(/url\((\s*['"]?)\/(?!\/)/g, `url($1${ASSETS}/`)
}

/**
 * One request's identity: the component and its props, with the keys sorted.
 *
 * Sorted because the same props can be spelled in two orders by two renders,
 * and the key is what says "already showing this" — and what an export capture
 * will look a fragment up by, which is the same question from a file.
 */
export function remoteKey(component: string, props: Record<string, unknown>): string {
  return JSON.stringify({ component, props }, (_key, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  )
}

/**
 * The fragment for one key, ready to put on screen.
 *
 * Served, it is fetched and its URLs pointed through the forward. Exported, it is
 * looked up in what the capture pass recorded, already rewritten and with every
 * asset embedded — and a miss throws rather than showing nothing, because a key
 * the pass never saw is a design rendering at values the file was not built for,
 * and a blank where a component should be is the failure `notes/2026-07/
 * silent-failure.md` exists to stop.
 */
async function render(
  key: string,
  component: string,
  props: Record<string, unknown>,
): Promise<string> {
  if (captured !== null) {
    const html = captured.fragments[key]
    if (html === undefined) {
      throw new Error(
        `RemoteComponent "${component}": no fragment was captured for these props when this file was exported`,
      )
    }
    return html
  }
  const response = await fetch('/__atelier/remote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ component, props }),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`RemoteComponent "${component}": ${text}`)
  return absolutise(text)
}

type Shown = { key: string; html: string }

const toError = (reason: unknown): Error =>
  reason instanceof Error ? reason : new Error(String(reason))

/**
 * The previous fragment stays on screen while the next is on its way, so a knob
 * turn does not blank the gallery for a round trip. Responses that are not for
 * the newest key are dropped rather than shown: a slow answer for an earlier
 * value would otherwise land *after* the current one and overwrite it.
 *
 * A failure is thrown from render, into the frame's boundary, rather than drawn
 * here — that is the channel `check`, `shot` and `read` all report the render
 * stage from, and the message carries the URL the route put in it.
 */
const NO_PROPS: Record<string, unknown> = {}

export function RemoteComponent({
  component,
  props = NO_PROPS,
}: RemoteComponentProps): ReactElement {
  const [shown, setShown] = useState<Shown | null>(null)
  const [failure, setFailure] = useState<Error | null>(null)
  const newest = useRef('')
  const key = remoteKey(component, props)

  useLayoutEffect(() => {
    if (shown?.key === key) return undefined
    newest.current = key
    if (remote === null) {
      setFailure(
        new Error(
          'RemoteComponent needs "remoteComponent" in .atelier/atelier.config.json — { "url", "port", "command", "stylesheets" } — and there is none',
        ),
      )
      return undefined
    }
    // The port lookup failed when the server started, and this is the one place
    // it is reported: a design that never renders one of these is unaffected.
    if ('failed' in remote) {
      setFailure(new Error(`RemoteComponent: ${remote.failed}`))
      return undefined
    }
    const { origin, stylesheets: hrefs } = remote
    const done = begin()
    let live = true
    /*
     * Both in flight at once, but the request's failure is the one reported when
     * both fail: a host that is down loses the stylesheet *and* the render, and
     * the `<link>` errors first — so the sentence that names the endpoint would
     * otherwise lose to one about a stylesheet, which is not what is wrong.
     */
    void Promise.allSettled([render(key, component, props), loadStylesheets(origin, hrefs)])
      .then(([rendered, styled]) => {
        const failed = [rendered, styled].find((it) => it.status === 'rejected')
        if (failed !== undefined) throw toError(failed.reason)
        // Committed synchronously *before* `done`, so `settled()` wakes to a DOM
        // that already holds this answer — see the note on it above.
        if (live && newest.current === key && rendered.status === 'fulfilled') {
          seen.set(key, rendered.value)
          flushSync(() => setShown({ key, html: rendered.value }))
        }
      })
      .catch((err: unknown) => {
        // Committed the same way a success is, and for the same reader: the
        // sweep measures the moment `settled()` wakes, and a failure still on
        // React's queue then reads as a fragment that did not change — a dead
        // knob, with the sentence naming the URL never reaching anyone.
        if (live) flushSync(() => setFailure(toError(err)))
      })
      .finally(done)
    return () => {
      live = false
    }
    // `shown` is deliberately not a dependency: it is the thing this effect sets.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key])

  if (failure !== null) throw failure
  return (
    <div data-atelier-remote={component} dangerouslySetInnerHTML={{ __html: shown?.html ?? '' }} />
  )
}
