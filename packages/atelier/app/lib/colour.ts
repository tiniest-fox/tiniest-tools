/*
 * Colour arithmetic.
 *
 * Here because every round re-derives it and gets it wrong quietly. The WCAG
 * luminance formula was hand-written for `2026-08/palette-exhibit` and shipped a
 * bug — the blue channel skipped the gamma transform, so white came out at
 * luminance 19.34 instead of 1, and every ratio on the sheet was inverted. It
 * rendered. It looked plausible. Nothing failed.
 *
 * What is in here is arithmetic with a specification behind it: the WCAG 2.2
 * relative-luminance formula, and sRGB alpha compositing, which is what the
 * browser actually does. What is deliberately *not* in here is anything with a
 * taste in it — no `lighten`/`darken`, which mean nothing without naming a colour
 * space and an amount convention; no scale generator, because a modular scale
 * breaks downward and every mature system hand-tunes the small end, so shipping
 * one would make the generated version the path of least resistance.
 *
 * **Why this lives in `app/` and reaches designs through a specifier.** It was in
 * `templates/atelier.ts` until `atelier read` needed the same arithmetic over
 * *computed* colours. Two implementations of a contrast ratio that disagree by a
 * rounding is a discrepancy nobody would ever find — and the number `read` prints
 * is one an agent acts on, not a swatch someone glances at. Moving it here also
 * takes it out of a file that is explicitly outside `tsconfig.json` and outside
 * the linter, and puts it inside both.
 *
 * Note this is aliased for a *different* reason than `atelier/inject` and
 * `atelier/tweak` beside it. Those two must resolve to the module the chrome
 * itself loaded, because the injection registry and the tweak context are shared
 * state and a second copy is silently inert. Everything here is a pure function,
 * so the requirement is only one *implementation*, never one *instance*.
 */

/** A colour taken apart: `[r, g, b, a]`, channels 0–255 and alpha 0–1. */
export type Rgba = [number, number, number, number]

/** `#abc`, `#aabbcc` and `#aabbccdd` all in. Throws on anything else. */
export function parseHex(hex: string): Rgba {
  const s = hex.trim().replace('#', '')
  // `replace` rather than spreading the string: a spread yields code points, and
  // the linter is right that that mishandles anything outside the BMP. Nothing
  // here should be outside the BMP, but the check for that is four lines below.
  const full = s.length === 3 || s.length === 4 ? s.replace(/./gu, (c) => c + c) : s
  // The character check is not redundant with the length one: "#xyz" expands to
  // a well-formed-looking "xxyyzz", and `parseInt` would hand back NaN, which
  // propagates all the way to a `background: "#NaNNaNNaN"` that renders as
  // nothing and reports nothing.
  if ((full.length !== 6 && full.length !== 8) || !/^[0-9a-f]+$/i.test(full)) {
    throw new Error(`atelier: "${hex}" is not a hex colour`)
  }
  const n = Number.parseInt(full.slice(0, 6), 16)
  const a = full.length === 8 ? Number.parseInt(full.slice(6, 8), 16) / 255 : 1
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a]
}

const hex2 = (n: number): string =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')

const toHex = (r: number, g: number, b: number): string => `#${hex2(r)}${hex2(g)}${hex2(b)}`

/** `[r, g, b, a]` back to `#rrggbb`, or `#rrggbbaa` when it is translucent. */
export function hexOf([r, g, b, a]: Rgba): string {
  return a >= 1 ? toHex(r, g, b) : `${toHex(r, g, b)}${hex2(a * 255)}`
}

/**
 * A colour as CSS wrote it, rather than as a design declared it — what
 * `getComputedStyle` hands back. `null` when it cannot be read, which the caller
 * is expected to report rather than swallow.
 *
 * The fast path covers `rgb()`/`rgba()`, which is what Chromium returns for every
 * colour written the legacy way. It is not enough on its own: modern Chromium
 * *round-trips* `oklch()`, `lab()` and `color(display-p3 …)` in their own syntax,
 * so a regex-only reader hands back `null` for a design written in modern colour
 * — and a `read` that then falls through to the ground reports a
 * wrong-but-plausible ratio, which is the exact failure class this package is
 * written against.
 *
 * So anything else goes through a canvas — but by *drawing* a pixel and reading it
 * back, not by assigning `fillStyle` and reading the string. Assigning was what
 * this did, on the belief that the 2d context normalises to legacy sRGB because
 * that is its storage. It does not: Chromium round-trips `oklch()`, `lab()` and
 * `color(display-p3 …)` in their own syntax and serialises only legacy colours to
 * `#rrggbb`. The digit-scraping fallback below then read an oklch triple as if it
 * were R/G/B, so `text-red-800` — `oklch(0.444 0.177 26.899)` — came back as
 * rgb(0, 0, 27), a near-black, and every ratio computed against it was wrong by an
 * order of magnitude while looking entirely plausible. That is the failure this
 * module exists to prevent, committed by the module itself; it went unnoticed
 * because nothing renders differently when `read` lies.
 *
 * Drawing forces the conversion through the browser rather than through arithmetic
 * written here, which is the same argument the rest of this file makes. Out-of-gamut
 * colours clip on the way, which is correct: an sRGB screen clips them too, and the
 * ratio wanted is the one a person is looking at. `transparent` and
 * `rgba(0, 0, 0, 0)` both read as alpha 0, which is what the backdrop fold treats
 * as "not a layer".
 */
export function parseComputed(css: string): Rgba | null {
  const raw = css.trim()
  if (raw === '' || raw === 'none') return null

  const legacy = /^rgba?\(/.test(raw) ? raw.match(/[\d.]+/g) : null
  if (legacy && legacy.length >= 3) {
    const [r, g, b, a] = legacy.map(Number) as [number, number, number, number?]
    return [r, g, b, a ?? 1]
  }

  return viaCanvas(raw)
}

/*
 * One context for the life of the page. Creating a canvas per colour is a
 * measurable cost on a walk that asks about several hundred, and this is only
 * ever used as a parser — nothing is drawn.
 */
let ctx: CanvasRenderingContext2D | null | undefined

function viaCanvas(css: string): Rgba | null {
  if (ctx === undefined) {
    // `willReadFrequently` because this is a parser: a walk asks about several
    // hundred colours and every one of them ends in a `getImageData`.
    ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  }
  if (ctx === null) return null

  // An unparseable value leaves `fillStyle` at whatever it was, so it is reset to
  // a sentinel first and a result equal to it is treated as a failure. Black is a
  // real colour a design might use, so the sentinel is one nobody writes.
  const SENTINEL = '#010203'
  ctx.fillStyle = SENTINEL
  ctx.fillStyle = css
  const answer = ctx.fillStyle
  if (typeof answer !== 'string') return null
  if (answer === SENTINEL && css.trim().toLowerCase() !== SENTINEL) return null

  // Legacy syntax is exact as written, so take it rather than round-tripping it
  // through a pixel — `getImageData` un-premultiplies, and that is worth avoiding
  // wherever the answer is already sRGB.
  if (answer.startsWith('#')) return parseHex(answer)
  if (answer.startsWith('rgb')) {
    const parts = answer.match(/[\d.]+/g)
    if (parts && parts.length >= 3) {
      const [r, g, b, a] = parts.map(Number) as [number, number, number, number?]
      return [r, g, b, a ?? 1]
    }
  }

  // Anything else is a modern colour space the browser will not serialise for us.
  // Clear first: `fillRect` composites, so a translucent colour drawn over the
  // last one would read back as the two of them together.
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  if (r === undefined || g === undefined || b === undefined || a === undefined) return null
  return [r, g, b, a / 255]
}

/** One channel, 0–255, gamma-expanded to linear light. */
const lin = (v: number): number => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/**
 * WCAG 2.2 relative luminance, 0 (black) to 1 (white).
 *
 * All three channels go through `lin`. That sentence is here because the bug this
 * module exists to prevent was the blue one not doing so.
 */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/**
 * WCAG 2.2 contrast ratio, 1 to 21. Order does not matter.
 *
 * Throws on a translucent input rather than quietly ignoring the alpha: the ratio
 * depends on what is behind it, so there is no answer to give. `blend` is how you
 * get the flat colour to measure.
 */
export function contrast(a: string, b: string): number {
  for (const c of [a, b]) {
    if (parseHex(c)[3] < 1) {
      throw new Error(
        `atelier: contrast("${a}", "${b}") — "${c}" is translucent, so its ratio depends on what is behind it. Flatten it with blend() first.`,
      )
    }
  }
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** The same colour at `opacity`, as an 8-digit hex — what you put in the CSS. */
export function alpha(hex: string, opacity: number): string {
  const [r, g, b, a] = parseHex(hex)
  return `${toHex(r, g, b)}${hex2(Math.max(0, Math.min(1, opacity)) * a * 255)}`
}

/**
 * `fg` at `opacity` composited over `bg`, flattened — what the browser will
 * actually show, and the thing you can measure. sRGB, non-premultiplied, which is
 * the browser's own normal blending. Any alpha already on `fg` multiplies in.
 */
export function blend(fg: string, opacity: number, bg: string): string {
  const [fr, fg_, fb, fa] = parseHex(fg)
  const [br, bg_, bb] = parseHex(bg)
  const t = Math.max(0, Math.min(1, opacity)) * fa
  return toHex(br + (fr - br) * t, bg_ + (fg_ - bg_) * t, bb + (fb - bb) * t)
}

/**
 * `t` of the way from `a` to `b` — `mix(a, b, 0)` is `a`. Sugar over `blend`, so
 * there is no colour-space choice hiding in it: this is sRGB, the same as
 * `color-mix(in srgb, …)` and the same as every hand-written hex lerp. Two distant
 * hues go muddy through the middle, which is a property of the space rather than a
 * bug — tints and shades against white or black, the common case, are unaffected.
 */
export function mix(a: string, b: string, t: number): string {
  return blend(b, t, a)
}

/**
 * Whichever ink is legible on `bg`, by measurement rather than by a lightness
 * guess. Defaults to near-black and white, and returns the *higher* ratio when
 * neither clears 4.5 — a caller that needs to know it failed should ask `contrast`
 * directly rather than have this quietly pick the least-bad one and say nothing.
 */
export function readableOn(bg: string, inks: readonly string[] = ['#000000', '#ffffff']): string {
  let best = inks[0] ?? '#000000'
  let bestRatio = 0
  for (const ink of inks) {
    const r = contrast(ink, bg)
    if (r > bestRatio) [best, bestRatio] = [ink, r]
  }
  return best
}
