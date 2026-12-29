// # Dialogs over a website
//
// Finds the consent, cookie and login dialogs a site puts over its page, and takes them out of
// the picture. They are hidden, never answered: nothing is accepted, refused or signed in to on
// anybody's behalf. Whatever will not go is named, so a spoiled picture is never called clean.

import type { Page } from 'playwright'

/** An element's style: a part of the page's own globals, which this package's types leave out. */
type Style = {
  position: string
  zIndex: string
  overflowY: string
  setProperty: (name: string, value: string, priority: string) => void
}
/** An element of the page. */
type Element = {
  id: string
  innerText?: string
  style: Style
  shadowRoot: Root | null
  parentElement: Element | null
  getRootNode: () => { host?: Element }
  getAttribute: (name: string) => string | null
  matches: (selector: string) => boolean
  querySelector: (selector: string) => Element | null
  querySelectorAll: (selector: string) => Iterable<Element>
  getBoundingClientRect: () => { width: number; height: number }
}
/** What can be asked what is on top at a point: the document, or a shadow root. */
type Root = { elementFromPoint: (x: number, y: number) => Element | null }
declare const document: Root & { documentElement: Element; body: Element }
declare const window: {
  innerWidth: number
  innerHeight: number
  getComputedStyle: (element: Element) => Style
}

/** What came of clearing a page: whether anything went, and what still covers it, if anything. */
export type Cleared = { cleared: boolean; left: string | null }

/** How many times a page is looked at. One dialog often waits behind another. */
const LOOKS = 6

/**
 * Clears a page's dialogs, and answers with whether any went and what would not.
 *
 * It looks at the window as it is scrolled now, which for a picture has to be the top.
 */
export async function clearDialogs(page: Page): Promise<Cleared> {
  let cleared = false
  for (let look = 0; look < LOOKS; look++) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- each look is at what the last one left
    const found = await page.evaluateHandle(findDialogs, cleared)
    // oxlint-disable-next-line eslint/no-await-in-loop -- as above
    const { hidden, left } = await page.evaluate(hide, found)
    if (hidden === 0) return { cleared, left }
    cleared = true
  }
  return { cleared, left: 'a dialog that keeps coming back' }
}

/** An address without its query, which often names the page that was asked for. */
function placeOf(address: string): string {
  const { hostname, pathname } = new URL(address)
  return `${hostname}${pathname}`
}

/**
 * What an address says when a site sent the visitor to sign in, or to answer for cookies, instead
 * of to the page asked for. Null when it did not, or when that page is what was asked for.
 */
export function sentElsewhere(asked: string, reached: string): string | null {
  const gate =
    /^consent\.|\/(?:consent|collectconsent|log-?in|sign-?in|sign-?up|authwall|checkpoint)(?:[/.]|$)/i
  const isGate = (address: string): boolean => gate.test(placeOf(address))
  return isGate(reached) && !isGate(asked)
    ? `the site sent it to ${placeOf(reached)} instead of the page`
    : null
}

// ## In the page
//
// These run in the site's own page, so everything each one uses is inside it.

/* oxlint-disable unicorn/consistent-function-scoping -- the page is sent each function alone, without what is outside it */

/** What one look found: what to hide, and what covers the page that is not known to be a dialog. */
type Found = { going: Element[]; left: string | null }

/**
 * Looks once over the window for what a dialog put there.
 *
 * It asks what is really on top at a grid of points, so a dialog that is in the page and not
 * shown is never mistaken for one that is.
 */
function findDialogs(cleared: boolean): Found {
  const DIALOG = '[role=dialog],[role=alertdialog],[aria-modal=true],dialog[open]'
  const MEDIA = 'img,video,canvas,picture'
  const NAMED =
    /cookie|consent|gdpr|onetrust|didomi|usercentrics|cybot|sp_message|truste|qc-cmp|fc-dialog/i
  const ABOUT = /cookie|consent|einwillig|privacy|datenschutz|confidentialit|privacidad/i
  // Whole words, so a sidebar's "User Agreement" is not an answer to anything.
  const ANSWER =
    /\b(?:accept|agree|allow|reject|decline|got it|ok|okay)\b|akzeptier|zustimm|ablehn|accepter|refuser|aceptar|rechazar|accett|rifiut|accepteer|weiger/i
  const [across, down] = [16, 12]
  const points = across * down

  const parentOf = (one: Element): Element | null =>
    one.parentElement ?? one.getRootNode().host ?? null
  const textOf = (one: Element): string => (one.innerText ?? '').trim()
  const areaOf = (one: Element): number => {
    const { width, height } = one.getBoundingClientRect()
    return width * height
  }
  const isPage = (one: Element): boolean =>
    one === document.body ||
    one === document.documentElement ||
    one.querySelector('main,[role=main]') !== null
  const zOf = (one: Element): number => Number(window.getComputedStyle(one).zIndex) || 0
  const isLayer = (one: Element): boolean => {
    const { position } = window.getComputedStyle(one)
    return position === 'fixed' || (position === 'absolute' && zOf(one) >= 10)
  }
  const topAt = (x: number, y: number): Element | null => {
    let found = document.elementFromPoint(x, y)
    while (found?.shadowRoot) {
      const inner = found.shadowRoot.elementFromPoint(x, y)
      if (inner === null || inner === found) break
      found = inner
    }
    return found
  }
  const isNamed = (one: Element): boolean =>
    NAMED.test(`${one.id} ${one.getAttribute('class')} ${one.getAttribute('src')}`)
  const asksConsent = (one: Element): boolean => {
    const text = textOf(one)
    // Longer than any banner: an app that keeps its whole page in a fixed layer.
    if (text.length > 4000) return false
    // What it holds has to fill it, since a fixed menu often has a cookie settings link.
    const fills = [...one.querySelectorAll('[id],[class],iframe')].slice(0, 40)
    if (isNamed(one) || fills.some((at) => isNamed(at) && areaOf(at) > areaOf(one) / 2)) return true
    const buttons = [...one.querySelectorAll('button,a,[role=button],input')]
    return (
      ABOUT.test(text) && buttons.some((at) => textOf(at).length < 60 && ANSWER.test(textOf(at)))
    )
  }

  // What each point is under: the dialog there if there is one, else the outermost loose layer.
  const dialogs = new Set<Element>()
  const layers = new Map<Element, number>()
  for (let i = 0; i < points; i++) {
    const x = (((i % across) + 0.5) / across) * window.innerWidth
    const y = ((Math.floor(i / across) + 0.5) / down) * window.innerHeight
    let dialog: Element | null = null
    let layer: Element | null = null
    let floats = false
    for (let at = topAt(x, y); at !== null && !isPage(at); at = parentOf(at)) {
      const loose = isLayer(at)
      // One that says it is modal is over the page, however it was put there.
      floats ||= loose || at.matches('[aria-modal=true]')
      if (loose) layer = at
      if (at.matches(DIALOG) || (loose && asksConsent(at))) dialog = at
    }
    if (dialog !== null && floats) dialogs.add(dialog)
    else if (layer !== null) layers.set(layer, (layers.get(layer) ?? 0) + 1)
  }

  // A dialog's own wrappers go with it: they hold the backdrop, and nothing else to see.
  const mediaIn = (one: Element): number => [...one.querySelectorAll(MEDIA)].length
  const wrapped = (dialog: Element): Element => {
    let whole = dialog
    for (let at = parentOf(dialog); at !== null && !isPage(at); at = parentOf(at)) {
      if (textOf(at).length > textOf(dialog).length + 20 || mediaIn(at) > mediaIn(dialog)) break
      whole = at
    }
    return whole
  }
  const going = [...dialogs].map(wrapped)

  // A backdrop is only one once its dialog has gone and it is all there is to see.
  const covering = [...layers].toSorted(([, a], [, b]) => b - a)
  const isBackdrop = ([at, under]: [Element, number]): boolean =>
    under > points * 0.8 && textOf(at) === '' && mediaIn(at) === 0
  if (cleared) going.push(...covering.filter(isBackdrop).map(([at]) => at))

  // Anything else over a third of the window, with more of the page outside it than in it, is
  // probably in the way. A page that scrolls beneath a low layer is a backdrop of its own design.
  const held = [document.documentElement, document.body].some(
    (one) => window.getComputedStyle(one).overflowY === 'hidden',
  )
  const over = covering.find(
    ([at, under]) =>
      under > points / 3 &&
      (held || zOf(at) >= 10) &&
      textOf(at) !== '' &&
      textOf(document.body).length > textOf(at).length * 2,
  )
  const says = over === undefined ? '' : textOf(over[0]).replaceAll(/\s+/g, ' ')
  const left = `a layer over the page that says “${says.slice(0, 60)}${says.length > 60 ? '…' : ''}”`
  return { going, left: over === undefined ? null : left }
}

/** Hides what a look found, and lets the page scroll again. */
function hide({ going, left }: Found): { hidden: number; left: string | null } {
  for (const one of going) one.style.setProperty('display', 'none', 'important')
  if (going.length > 0) {
    // The page is usually held still behind a dialog, which would cut the picture to one screen.
    for (const one of [document.documentElement, document.body]) {
      one.style.setProperty('overflow', 'visible', 'important')
      one.style.setProperty('position', 'static', 'important')
      one.style.setProperty('height', 'auto', 'important')
      one.style.setProperty('max-height', 'none', 'important')
    }
  }
  return { hidden: going.length, left }
}
/* oxlint-enable unicorn/consistent-function-scoping */
