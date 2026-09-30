import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { properties, type Scheme } from '@tiniestfox/kit/ui/theme'
import { compile } from 'tailwindcss'
import { WALKDOWN, tokensCss } from '../src/page/config.ts'

const THEME = fileURLToPath(new URL('../src/page/theme.css', import.meta.url))
const TAILWIND = path.dirname(path.dirname(fileURLToPath(import.meta.resolve('tailwindcss'))))

/** Compile the theme as the renderer will, and return the CSS for these class names. */
async function build(candidates: string[]): Promise<string> {
  const compiler = await compile(fs.readFileSync(THEME, 'utf8'), {
    base: path.dirname(THEME),
    // oxlint-disable-next-line typescript/require-await -- the compiler's contract is async
    loadStylesheet: async (id, base) => {
      const file =
        id === 'tailwindcss'
          ? path.join(TAILWIND, 'index.css')
          : id.startsWith('.')
            ? path.resolve(base, id)
            : fileURLToPath(import.meta.resolve(id))
      return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') }
    },
  })
  return compiler.build(candidates)
}

/*
 * Each scheme's palette as the page resolves it: every `--color-name: var(--tf-color-x)`
 * in the theme, looked up in what the kit derives from walkdown's config. A token the
 * theme mixes rather than maps is worked out by the test that needs it.
 */
function palettes(): { light: Map<string, string>; dark: Map<string, string> } {
  const source = fs.readFileSync(THEME, 'utf8')
  const mapped = [...source.matchAll(/--color-([\w-]+):\s*var\((--tf-color-[\w-]+)\);/g)]
  const palette = (scheme: Scheme): Map<string, string> => {
    const tf = properties(WALKDOWN, scheme)
    return new Map(mapped.map((m) => [m[1] ?? '', tf.get(m[2] ?? '') ?? `unset ${m[2]}`]))
  }
  return { light: palette('light'), dark: palette('dark') }
}

const PAGE = path.dirname(THEME)

/*
 * The class names in the components' `className` attributes and in their written-out
 * class maps. Tailwind's own scanner is not a dependency, and a regex over our own files
 * is enough: each class is written whole, which is also what Tailwind needs to find it.
 */
function componentClasses(): string[] {
  const literals: string[] = []
  for (const file of fs.readdirSync(PAGE).filter((f) => f.endsWith('.tsx'))) {
    const source = fs.readFileSync(path.join(PAGE, file), 'utf8')
    for (const m of source.matchAll(/className="([^"]*)"/g)) literals.push(m[1] ?? '')
    for (const m of source.matchAll(/className=\{`([^`]*)`\}/g)) {
      const body = m[1] ?? ''
      literals.push(body.replaceAll(/\$\{[^}]*\}/g, ' '))
      for (const q of body.matchAll(/'([^']*)'/g)) literals.push(q[1] ?? '')
    }
    for (const m of source.matchAll(/: '((?:hover:)?(?:text|bg)-[a-z-]+)',?/g))
      literals.push(m[1] ?? '')
  }
  const out = new Set(
    literals.flatMap((l) => l.split(/\s+/)).filter((c) => c !== '' && !c.includes("'")),
  )
  return [...out]
}

/** A class name as it appears in a selector: `@xl:mt-0` is `.\@xl\:mt-0`. */
const escape = (c: string): string => c.replaceAll(/[^\w-]/g, (ch) => `\\${ch}`)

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
  it('is checked in as generated: run `pnpm tokens` when this fails', () => {
    assert.equal(fs.readFileSync(path.join(PAGE, 'tokens.css'), 'utf8'), tokensCss())
  })

  it('maps every colour onto a shared token, with no value of its own', () => {
    const source = fs.readFileSync(THEME, 'utf8')
    assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b/i)
    for (const [scheme, p] of Object.entries(palettes()))
      for (const [name, hex] of p) assert.match(hex, /^#[0-9a-f]{6}$/, `${scheme}: --color-${name}`)
  })

  it('compiles a utility for every kind of token', async () => {
    const css = await build([
      'bg-ground',
      'text-muted',
      'border-rule',
      'bg-coral',
      'bg-coral-hover',
      'text-coral-text',
      'bg-tradeoff-tint',
      'bg-breaking-hover',
      'text-risk',
      'bg-removed-bg',
      'bg-shift-tint',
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
      '.bg-coral-hover',
      '.text-coral-text',
      '.bg-tradeoff-tint',
      '.bg-breaking-hover',
      '.text-risk',
      '.bg-removed-bg',
      '.bg-shift-tint',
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

  it('compiles every class the page components use', async () => {
    const candidates = componentClasses()
    assert.ok(candidates.length > 40, `found only ${candidates.length} classes`)
    const css = await build(candidates)
    const missing = candidates.filter((c) => !css.includes(`.${escape(c)}`))
    assert.deepEqual(missing, [], 'a class the theme does not define compiles to nothing')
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
        ['code-ink on code-tint', get(p, 'code-ink'), get(p, 'code-tint')],
      ]
      // Muted is the palest text a typed row carries, and 7% the deepest tint under it.
      for (const kind of ['tradeoff', 'open', 'risk', 'breaking', 'measured']) {
        pairs.push([`muted on ${kind}-tint`, get(p, 'muted'), tint(get(p, kind), ground, 0.04)])
        pairs.push([`muted on ${kind}-hover`, get(p, 'muted'), tint(get(p, kind), ground, 0.07)])
      }
      // A shift's After panel: its label is muted and its text ink, on 6% sand.
      const shift = tint(get(p, 'sand'), ground, 0.06)
      pairs.push(['ink on shift-tint', get(p, 'ink'), shift])
      pairs.push(['muted on shift-tint', get(p, 'muted'), shift])
      // A gallery's full-screen view: its caption is the sheet's ink at 80%.
      const faded = tint(get(p, 'on-sheet'), get(p, 'sheet'), 0.8)
      pairs.push(['on-sheet at 80% on sheet', faded, get(p, 'sheet')])
      // Code's syntax hues, on every ground a code line takes: plain, lit, and either tint.
      for (const hue of ['keyword', 'string', 'constant', 'tag', 'name', 'call', 'comment'])
        for (const bg of ['ground', 'raised', 'added-bg', 'removed-bg'])
          pairs.push([`syntax-${hue} on ${bg}`, get(p, `syntax-${hue}`), get(p, bg)])
      for (const [name, fg, bg] of pairs)
        assert.ok(contrast(fg, bg) >= 4.5, `${scheme}: ${name} is ${contrast(fg, bg).toFixed(2)}:1`)
    }
  })
})
