/*
 * Colour arithmetic.
 *
 * Here because every round re-derives it and gets it wrong quietly. The WCAG
 * luminance formula was hand-written for `2026-08/palette-exhibit` and shipped a
 * bug — the blue channel skipped the gamma transform, so white came out at
 * luminance 19.34 instead of 1, and every ratio on the sheet was inverted. It
 * rendered. It looked plausible. Nothing failed.
 *
 * The arithmetic has a specification behind it: the WCAG 2.2
 * relative-luminance formula, and sRGB alpha compositing, which is what the
 * browser actually does. What is deliberately *not* in it is anything with a
 * taste in it — no `lighten`/`darken`, which mean nothing without naming a colour
 * space and an amount convention; no scale generator, because a modular scale
 * breaks downward and every mature system hand-tunes the small end, so shipping
 * one would make the generated version the path of least resistance.
 *
 * **Why designs reach it through `app/` and a specifier.** It was in
 * `templates/atelier.ts` until `atelier read` needed the same arithmetic over
 * *computed* colours. Two implementations of a contrast ratio that disagree by a
 * rounding is a discrepancy nobody would ever find — and the number `read` prints
 * is one an agent acts on, not a swatch someone glances at. It moved here for that,
 * which also took it out of a file that is explicitly outside `tsconfig.json` and
 * outside the linter; the arithmetic has since moved again, into the kit, for the
 * same reason one level up.
 *
 * Note this is aliased for a *different* reason than `atelier/inject` and
 * `atelier/tweak` beside it. Those two must resolve to the module the chrome
 * itself loaded, because the injection registry and the tweak context are shared
 * state and a second copy is silently inert. Everything here is a pure function,
 * so the requirement is only one *implementation*, never one *instance*.
 */

/*
 * The arithmetic itself is the kit's, because the kit derives every tool's shades with it
 * and a second implementation is exactly the discrepancy described above. What stays here
 * is reading a colour off the page, which only a browser can do.
 */
import { parseHex, type Rgba } from '@tiniestfox/kit/ui/colour'

export {
  alpha,
  blend,
  contrast,
  hexOf,
  luminance,
  mix,
  parseHex,
  readableOn,
  type Rgba,
} from '@tiniestfox/kit/ui/colour'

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
