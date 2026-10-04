import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { blend, contrast } from '../src/ui/colour.ts'
import { FONT_FILES } from '../src/ui/fonts.ts'
import {
  GRAPHITE,
  HUES,
  properties,
  TEXT_CONTRAST,
  themeCss,
  tokensFor,
  type Scheme,
  type Tokens,
  type ToolConfig,
} from '../src/ui/theme.ts'

const KIT = path.resolve(import.meta.dirname, '..')

/* The two configs the design-language study drew. They live in each tool; these are copies. */
const PLUM: ToolConfig = {
  ground: 'paper',
  accent: { light: '#6d2f56', dark: '#a9548a' },
  serif: { family: "'Zilla Slab', Rockwell, Georgia, serif", weight: 500 },
}
const CORAL: ToolConfig = {
  ground: 'white',
  accent: { light: '#ff8a65', dark: '#ff8a65' },
  serif: { family: "'Fraunces', Georgia, serif", weight: 500 },
}
/* A third tool nobody has written, to show a config is all it takes. */
const TEAL: ToolConfig = {
  ground: 'white',
  accent: { light: '#0f766e', dark: '#2dd4bf' },
  serif: { family: "'Lora', Georgia, serif", weight: 600 },
  additions: { highlight: { light: '#fde047', dark: '#a16207' } },
}

const SCHEMES: readonly Scheme[] = ['light', 'dark']

describe('colour', () => {
  it('measures black on white at 21:1, in either order', () => {
    assert.equal(contrast('#000000', '#ffffff'), 21)
    assert.equal(contrast('#ffffff', '#000000'), 21)
  })

  it('composites like the browser', () => {
    assert.equal(blend('#000000', 0.5, '#ffffff'), '#808080')
    assert.equal(blend('#ff000080', 1, '#ffffff'), '#ff7f7f')
  })

  it('refuses a translucent colour rather than measuring it', () => {
    assert.throws(() => contrast('#00000080', '#ffffff'), /translucent/)
  })
})

describe('tokensFor', () => {
  /*
   * What the final strip of the design-language study measured. The light hue text shades
   * and coral's text shade are the ones 2-ui-prototype recorded by hand; the rest came out
   * of the same `unify()` this ports, and are pinned so that a change to the arithmetic, to
   * the ramp or to a fill shows up here as a change to the design.
   */
  it('derives the study’s shades for paper + plum', () => {
    const light = tokensFor(PLUM, 'light')
    assert.equal(light.ground, '#f7f6f3')
    assert.equal(light.raised, '#ffffff')
    assert.equal(light.accentHover, '#592747')
    assert.equal(light.onAccent, '#ffffff')
    assert.equal(light.accentText, '#6d2f56')
    assert.deepEqual(light.hues.risk, {
      fill: '#f59e0b',
      tint: '#f7f2ea',
      hover: '#f7f0e3',
      wash: '#f7ebd7',
      text: '#956007',
    })
    const dark = tokensFor(PLUM, 'dark')
    assert.equal(dark.ground, '#131312')
    assert.equal(dark.raised, '#161617')
    assert.equal(dark.accentHover, '#b8739f')
    assert.equal(dark.accentText, '#b26797')
    assert.equal(dark.hues.risk.tint, '#1c1a13')
  })

  it('derives the study’s shades for white + coral', () => {
    const light = tokensFor(CORAL, 'light')
    assert.equal(light.ground, '#ffffff')
    assert.equal(light.raised, '#f9f9f9')
    assert.equal(light.accentHover, '#d17153')
    assert.equal(light.onAccent, '#000000')
    assert.equal(light.accentText, '#a85b43')
    assert.equal(light.hues.tradeoff.tint, '#faf8ff')
    assert.equal(light.hues.tradeoff.hover, '#f7f4fe')
    const dark = tokensFor(CORAL, 'dark')
    assert.equal(dark.ground, '#0a0a0b')
    assert.equal(dark.accentHover, '#ff9f81')
    // Coral clears 4.5:1 on both dark grounds, so its text shade is itself.
    assert.equal(dark.accentText, '#ff8a65')
    assert.equal(dark.hues.breaking.hover, '#1b1114')
  })

  it('solves the hue text shades the study recorded, the same under either config', () => {
    const recorded = {
      tradeoff: '#754dcf',
      open: '#0a7854',
      risk: '#956007',
      breaking: '#c4193f',
      measured: '#2e65c0',
    }
    for (const config of [PLUM, CORAL, TEAL]) {
      const t = tokensFor(config, 'light')
      for (const h of HUES) assert.equal(t.hues[h].text, recorded[h], h)
    }
    // In dark every fill already clears, so each text shade is its fill.
    const dark = tokensFor(PLUM, 'dark')
    for (const h of HUES) assert.equal(dark.hues[h].text, dark.hues[h].fill, h)
  })

  it('clears 4.5:1 for every text shade on both grounds and every tint over them', () => {
    for (const config of [PLUM, CORAL, TEAL]) {
      for (const scheme of SCHEMES) assert.deepEqual(unreadable(tokensFor(config, scheme)), [])
    }
  })
})

/** Every text shade in `t` that fails the bar, with what it fails on. */
function unreadable(t: Tokens): string[] {
  const grounds = [GRAPHITE[t.scheme].paper, GRAPHITE[t.scheme].white]
  const pairs: [string, string, string][] = HUES.flatMap((h) => {
    const { fill, text } = t.hues[h]
    const under = grounds.flatMap((g) => [g, ...[0.04, 0.07, 0.12].map((o) => blend(fill, o, g))])
    return under.map((bg): [string, string, string] => [h, text, bg])
  })
  pairs.push(
    ...[...grounds, t.raised].map((bg): [string, string, string] => ['accent', t.accentText, bg]),
  )
  pairs.push(['muted', t.muted, t.ground], ['on-accent', t.onAccent, t.accent])
  pairs.push(['code', t.code, t.codeBg])
  return pairs
    .filter(([, fg, bg]) => contrast(fg, bg) < TEXT_CONTRAST)
    .map(([name, fg, bg]) => `${t.scheme} ${name} ${fg} on ${bg}`)
}

const names = (c: ToolConfig): string[] => [...properties(c, 'light').keys()]
const sorted = (xs: string[]): string[] => xs.toSorted((a, b) => a.localeCompare(b))

describe('properties', () => {
  it('names every property the same way for every config, so a rule reads any of them', () => {
    assert.deepEqual(names(CORAL), names(PLUM))
    assert.deepEqual(sorted(names(TEAL)), sorted([...names(PLUM), '--tf-color-highlight']))
    for (const name of names(PLUM)) assert.match(name, /^--tf-(color|font)-[a-z0-9-]+$/)
  })

  it('re-themes a third tool from its config alone', () => {
    const light = properties(TEAL, 'light')
    const plum = properties(PLUM, 'light')
    assert.equal(light.get('--tf-color-ground'), '#ffffff')
    assert.equal(light.get('--tf-color-accent'), '#0f766e')
    assert.equal(light.get('--tf-color-on-accent'), '#ffffff')
    assert.equal(light.get('--tf-color-highlight'), '#fde047')
    assert.equal(light.get('--tf-font-serif'), "'Lora', Georgia, serif")
    assert.equal(light.get('--tf-font-weight-serif'), '600')
    // What a config does not choose is the same as everyone else's.
    for (const name of ['--tf-color-ink', '--tf-color-muted', '--tf-font-body', '--tf-font-mono']) {
      assert.equal(light.get(name), plum.get(name), name)
    }
    assert.equal(properties(TEAL, 'dark').get('--tf-color-highlight'), '#a16207')
  })

  it('makes the warning the risk hue', () => {
    const p = properties(PLUM, 'light')
    assert.equal(p.get('--tf-color-warn-tint'), p.get('--tf-color-risk-tint'))
    assert.equal(p.get('--tf-color-warn-text'), p.get('--tf-color-risk-text'))
  })

  it('sets plain code darker and on a lighter ground than the tradeoff text and wash', () => {
    // The overview study's mix: text 45% toward ink, ground the wash at 40% over sunk.
    const plum = properties(PLUM, 'light')
    assert.equal(plum.get('--tf-color-code'), '#452f76')
    assert.equal(plum.get('--tf-color-code-bg'), '#eeecf2')
    assert.equal(properties(CORAL, 'light').get('--tf-color-code-bg'), '#f1eff6')
    for (const config of [PLUM, CORAL, TEAL]) {
      const t = tokensFor(config, 'light')
      assert.ok(contrast(t.code, '#ffffff') > contrast(t.hues.tradeoff.text, '#ffffff'))
      assert.ok(contrast(t.codeBg, '#000000') > contrast(t.hues.tradeoff.wash, '#000000'))
    }
  })

  it('refuses an addition that would shadow a shared colour', () => {
    const clash: ToolConfig = {
      ...CORAL,
      additions: { ink: { light: '#000000', dark: '#ffffff' } },
    }
    assert.throws(() => properties(clash, 'light'), /already a shared colour/)
  })
})

describe('themeCss', () => {
  it('sets light on the selector and dark under the system’s preference', () => {
    const css = themeCss(CORAL)
    assert.match(css, /^:root \{\n {2}--tf-color-ground: #ffffff;/)
    assert.match(
      css,
      /@media \(prefers-color-scheme: dark\) \{\n {2}:root \{\n {4}--tf-color-ground: #0a0a0b;/,
    )
    assert.match(themeCss(CORAL, '.tf-root'), /^\.tf-root \{/)
  })
})

describe('fonts', () => {
  it('lists the files fonts.css declares, and each is in the kit', () => {
    const css = fs.readFileSync(path.join(KIT, 'src', 'ui', 'fonts.css'), 'utf8')
    const declared = [...css.matchAll(/url\(\.\/fonts\/([^)]+)\)/g)].map((m) => m[1] ?? '')
    const listed = FONT_FILES.map((f) => path.basename(fileURLToPath(f.url)))
    assert.deepEqual(sorted(listed), sorted(declared))
    for (const f of FONT_FILES) assert.ok(fs.existsSync(f.url), fileURLToPath(f.url))
  })
})

describe('exports', () => {
  it('points every ./ui export at a file that exists', () => {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(KIT, 'package.json'), 'utf8'))
    assert.ok(typeof pkg === 'object' && pkg !== null && 'exports' in pkg)
    const exports = pkg.exports
    assert.ok(typeof exports === 'object' && exports !== null)
    const ui = Object.entries(exports).filter(([key]) => key.startsWith('./ui/'))
    assert.ok(ui.length > 0)
    for (const [key, target] of ui) {
      assert.equal(typeof target, 'string', key)
      const file = path.join(KIT, String(target).replace('/*', ''))
      assert.ok(fs.existsSync(file), `${key} → ${String(target)}`)
    }
  })
})
