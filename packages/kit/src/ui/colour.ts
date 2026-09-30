/*
 * Colour arithmetic: the WCAG 2.2 relative-luminance formula and sRGB alpha compositing,
 * which is what the browser does. Nothing with a taste in it — no `lighten`, no scale
 * generator — because those mean nothing without naming a colour space and an amount.
 *
 * One implementation for every tool. The kit derives each tool's shades with it, atelier
 * hands it to designs and measures computed colours with it in `atelier read`, and two
 * contrast ratios that disagree by a rounding is a discrepancy nobody would ever find. The
 * formula was once hand-written with the blue channel skipping the gamma transform, which
 * put white at luminance 19.34 and inverted every ratio on the sheet while it rendered
 * plausibly; see atelier's `app/lib/colour.ts` for that history.
 */

/** A colour taken apart: `[r, g, b, a]`, channels 0–255 and alpha 0–1. */
export type Rgba = [number, number, number, number]

/** `#abc`, `#aabbcc` and `#aabbccdd` all in. Throws on anything else. */
export function parseHex(hex: string): Rgba {
  const s = hex.trim().replace('#', '')
  // `replace` rather than spreading the string: a spread yields code points, and the
  // linter is right that that mishandles anything outside the BMP.
  const full = s.length === 3 || s.length === 4 ? s.replace(/./gu, (c) => c + c) : s
  // The character check is not redundant with the length one: "#xyz" expands to a
  // well-formed-looking "xxyyzz", and `parseInt` would hand back NaN, which propagates to
  // a `background: "#NaNNaNNaN"` that renders as nothing and reports nothing.
  if ((full.length !== 6 && full.length !== 8) || !/^[0-9a-f]+$/i.test(full)) {
    throw new Error(`"${hex}" is not a hex colour`)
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

/** One channel, 0–255, gamma-expanded to linear light. */
const lin = (v: number): number => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** WCAG 2.2 relative luminance, 0 (black) to 1 (white). All three channels go through `lin`. */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/**
 * WCAG 2.2 contrast ratio, 1 to 21. Order does not matter.
 *
 * Throws on a translucent input rather than quietly ignoring the alpha: the ratio depends
 * on what is behind it, so there is no answer to give. `blend` is how you get the flat
 * colour to measure.
 */
export function contrast(a: string, b: string): number {
  for (const c of [a, b]) {
    if (parseHex(c)[3] < 1) {
      throw new Error(
        `contrast("${a}", "${b}") — "${c}" is translucent, so its ratio depends on what is behind it. Flatten it with blend() first.`,
      )
    }
  }
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** The same colour at `opacity`, as an 8-digit hex — what you put in the CSS. */
export function alpha(hex: string, opacity: number): string {
  const [r, g, b, a] = parseHex(hex)
  return `${toHex(r, g, b)}${hex2(Math.max(0, Math.min(1, opacity)) * a * 255)}`
}

/**
 * `fg` at `opacity` composited over `bg`, flattened — what the browser will actually show,
 * and the thing you can measure. sRGB, non-premultiplied, which is the browser's own normal
 * blending. Any alpha already on `fg` multiplies in.
 */
export function blend(fg: string, opacity: number, bg: string): string {
  const [fr, fg_, fb, fa] = parseHex(fg)
  const [br, bg_, bb] = parseHex(bg)
  const t = Math.max(0, Math.min(1, opacity)) * fa
  return toHex(br + (fr - br) * t, bg_ + (fg_ - bg_) * t, bb + (fb - bb) * t)
}

/**
 * `t` of the way from `a` to `b` — `mix(a, b, 0)` is `a`. Sugar over `blend`, so there is
 * no colour-space choice hiding in it: this is sRGB, the same as `color-mix(in srgb, …)`.
 * Two distant hues go muddy through the middle, which is a property of the space rather
 * than a bug; tints and shades against white or black are unaffected.
 */
export function mix(a: string, b: string, t: number): string {
  return blend(b, t, a)
}

/**
 * Whichever ink is legible on `bg`, by measurement rather than by a lightness guess.
 * Defaults to black and white, and returns the *higher* ratio when neither clears 4.5 — a
 * caller that needs to know it failed should ask `contrast` directly.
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
