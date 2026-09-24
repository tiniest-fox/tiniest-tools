import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compile } from 'tailwindcss'

const THEME = fileURLToPath(new URL('../src/page/theme.css', import.meta.url))
const TAILWIND = path.dirname(path.dirname(fileURLToPath(import.meta.resolve('tailwindcss'))))

/** Compile the theme as the renderer will, and return the CSS for these class names. */
async function build(candidates: string[]): Promise<string> {
  const compiler = await compile(fs.readFileSync(THEME, 'utf8'), {
    base: path.dirname(THEME),
    // oxlint-disable-next-line typescript/require-await -- the compiler's contract is async
    loadStylesheet: async (id, base) => {
      const file = id === 'tailwindcss' ? path.join(TAILWIND, 'index.css') : path.resolve(base, id)
      return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') }
    },
  })
  return compiler.build(candidates)
}

/** `--color-name: #hex` pairs in one block of the theme's source. */
function colours(block: string): Map<string, string> {
  return new Map(
    [...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [
      m[1] ?? '',
      m[2] ?? '',
    ]),
  )
}

function palettes(): { light: Map<string, string>; dark: Map<string, string> } {
  const source = fs.readFileSync(THEME, 'utf8')
  const split = source.indexOf('prefers-color-scheme: dark')
  const light = colours(source.slice(0, split))
  return { light, dark: new Map([...light, ...colours(source.slice(split))]) }
}

const channels = (hex: string): number[] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

/** WCAG 2 contrast ratio. */
function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const [r = 0, g = 0, bl = 0] = channels(hex).map((c) => {
      const v = c / 255
      return v <= 0.039_28 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].toSorted((x, y) => y - x)
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)
}

/** `color-mix(in srgb, hue p%, ground)`, which is how the theme makes a tint. */
function tint(hue: string, ground: string, share: number): string {
  const g = channels(ground)
  const mixed = channels(hue).map((c, i) => Math.round(c * share + (g[i] ?? 0) * (1 - share)))
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

function get(palette: Map<string, string>, name: string): string {
  const hex = palette.get(name)
  assert.ok(hex !== undefined, `no --color-${name}`)
  return hex
}

describe('theme', () => {
  it('compiles a utility for every kind of token', async () => {
    const css = await build([
      'bg-ground',
      'text-muted',
      'border-rule',
      'bg-coral',
      'text-coral-text',
      'bg-decision-tint',
      'text-warning',
      'bg-removed-bg',
      'font-serif',
      'font-mono',
      'text-headline',
      'text-label',
      'max-w-measure',
      'font-semibold',
    ])
    for (const rule of [
      '.bg-ground',
      '.text-muted',
      '.border-rule',
      '.bg-coral',
      '.text-coral-text',
      '.bg-decision-tint',
      '.text-warning',
      '.bg-removed-bg',
      '.font-serif',
      '.font-mono',
      '.text-headline',
      '.text-label',
      '.max-w-measure',
      '.font-semibold',
    ])
      assert.match(css, new RegExp(`\\${rule} \\{`), rule)
  })

  it("leaves nothing of Tailwind's default palette, sizes or radii", async () => {
    const css = await build(['text-zinc-500', 'bg-white', 'text-sm', 'rounded-lg'])
    for (const rule of ['.text-zinc-500', '.bg-white', '.text-sm', '.rounded-lg'])
      assert.doesNotMatch(css, new RegExp(`\\${rule} \\{`), rule)
  })

  it('keeps every text colour above 4.5:1, in light and in dark', () => {
    for (const [scheme, p] of Object.entries(palettes())) {
      const ground = get(p, 'ground')
      const pairs: [string, string, string][] = [
        ['ink', get(p, 'ink'), ground],
        ['muted', get(p, 'muted'), ground],
        ['coral-text', get(p, 'coral-text'), ground],
        ['on-coral', get(p, 'on-coral'), get(p, 'coral')],
        ['added', get(p, 'added'), get(p, 'added-bg')],
        ['removed', get(p, 'removed'), get(p, 'removed-bg')],
      ]
      for (const kind of ['decision', 'drift', 'open', 'warning', 'info'])
        pairs.push([`muted on ${kind}-tint`, get(p, 'muted'), tint(get(p, kind), ground, 0.045)])
      for (const [name, fg, bg] of pairs)
        assert.ok(contrast(fg, bg) >= 4.5, `${scheme}: ${name} is ${contrast(fg, bg).toFixed(2)}:1`)
    }
  })
})
