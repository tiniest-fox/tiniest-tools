/**
 * # What a picked design draws, for every shape a specimen sheet is written in
 *
 * `pick` rewrites a design's source into a final whose knobs are frozen. The
 * rewrite is textual, so the only claim worth testing is behavioural: run the
 * final the way the gallery does — no `controls` export, so every `render` and
 * the default export are handed `{}` — and see whether it still draws the chosen
 * values. Each design here is a shape the rewrite has met in a real round and
 * written a final that threw or drew nothing.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { it } from 'node:test'
import { Script } from 'node:vm'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithEsbuild } from 'vite'
import { transform } from '../src/cli/pick.ts'

const nodeRequire = createRequire(import.meta.url)

/**
 * The parts of `atelier` a design calls at module scope, as the template writes
 * them — `defineSpecimens` returns its second argument and ignores the first.
 */
const ATELIER = {
  defineControls: (controls: unknown) => controls,
  defineMeta: (meta: unknown) => meta,
  defineSpecimens: (_controls: unknown, specimens: unknown) => specimens,
}

/**
 * A sibling file a design imports its sheet helper from, which `pick` cannot
 * read or rewrite — the case a default export has to be fed for itself.
 */
const SHARED = {
  boards: (Board: (props: Record<string, unknown>) => ReactNode) => ({
    a: { name: 'a', render: (v: Record<string, unknown>) => createElement(Board, v) },
    b: { name: 'b', render: (v: Record<string, unknown>) => createElement(Board, v) },
  }),
}

/** What a loaded final exports that the gallery draws. */
type Module = {
  specimens?: Record<string, { render: (v: unknown) => ReactNode }>
  default?: (props: Record<string, unknown>) => ReactNode
}

/** Picks `source` at `{ line: 'tight' }` and evaluates the final it writes. */
async function picked(
  source: string,
  only: string | null = null,
): Promise<{ written: string; mod: Module }> {
  const written = transform(source.split('\n'), {
    resolved: { line: 'tight' },
    saved: { line: 'tight' },
    live: [],
    from: 'shapes/v1/knobs.tsx',
    settled: true,
    only,
  })
  const { code } = await transformWithEsbuild(written, 'knobs.tsx', {
    format: 'cjs',
    jsx: 'automatic',
  })
  const module: { exports: Module } = { exports: {} }
  const require = (id: string): unknown =>
    id === 'atelier' ? ATELIER : id === './shared' ? SHARED : nodeRequire(id)
  try {
    new Script(code).runInNewContext({ require, module, exports: module.exports })
  } catch (error) {
    throw new Error(`the final did not load: ${String(error)}\n\n${written}`, { cause: error })
  }
  return { written, mod: module.exports }
}

/** Every specimen drawn as the gallery draws it, by key. */
function drawn(mod: Module, written: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, specimen] of Object.entries(mod.specimens ?? {})) {
    try {
      out[key] = renderToStaticMarkup(specimen.render({}))
    } catch (error) {
      throw new Error(`specimen ${key} threw: ${String(error)}\n\n${written}`, { cause: error })
    }
  }
  return out
}

/** Asserts every specimen drew the chosen `tight`, and that there were some. */
async function drawsChosen(source: string): Promise<void> {
  const { written, mod } = await picked(source)
  const sheet = drawn(mod, written)
  assert.ok(Object.keys(sheet).length > 0, `no specimens in the final:\n\n${written}`)
  for (const [key, markup] of Object.entries(sheet)) {
    assert.match(markup, /line=tight/, `specimen ${key} drew ${markup}\n\n${written}`)
  }
}

const HEAD = [
  `import { defineControls, defineMeta, defineSpecimens } from 'atelier'`,
  ``,
  `export const meta = defineMeta({ name: 'Knobs', summary: 'one knob' })`,
  ``,
  `export const controls = defineControls({`,
  `  line: { type: 'enum', options: { tight: 'tight', loose: 'loose' }, default: 'loose' },`,
  `})`,
  ``,
  `type V = { line: string }`,
  // `.trim()` is the colour helper that threw in list-tags: undefined has none.
  `const Box = ({ v, s }: { v: V; s: string }) => <p>{s} line={v.line.trim()}</p>`,
  ``,
].join('\n')

it('control: an untyped `render: (v) =>` in a literal sheet draws the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `export const specimens = defineSpecimens(controls, {`,
        `  a: { name: 'a', render: (v) => <Box v={v} s="a" /> },`,
        `  b: { name: 'b', render: (v) => <Box v={v} s="b" /> },`,
        `})`,
      ].join('\n'),
  )
})

it('a typed `render: (v: V) =>` draws the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `export const specimens = defineSpecimens(controls, {`,
        `  a: { name: 'a', render: (v: V) => <Box v={v} s="a" /> },`,
        `  b: { name: 'b', render: (v: V) => <Box v={v} s="b" /> },`,
        `})`,
      ].join('\n'),
  )
})

it('a render whose parameter the formatter broke onto its own line draws the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `export const specimens = defineSpecimens(controls, {`,
        `  a: {`,
        `    name: 'a',`,
        `    render: (`,
        `      v: V,`,
        `    ) => <Box v={v} s="a" />,`,
        `  },`,
        `})`,
      ].join('\n'),
  )
})

it('a destructured `render: ({ line }) =>` draws the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `export const specimens = defineSpecimens(controls, {`,
        `  a: { name: 'a', render: ({ line }) => <Box v={{ line }} s="a" /> },`,
        `  b: { name: 'b', render: ({ line }: V) => <Box v={{ line }} s="b" /> },`,
        `})`,
      ].join('\n'),
  )
})

it('a `render(v) {}` method draws the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `export const specimens = defineSpecimens(controls, {`,
        `  a: {`,
        `    name: 'a',`,
        `    render(v: V) {`,
        `      return <Box v={v} s="a" />`,
        `    },`,
        `  },`,
        `})`,
      ].join('\n'),
  )
})

it('specimens built by a helper call draw the chosen values, and the final does not read `controls`', async () => {
  // The repro from the hand-off note, verbatim in shape.
  await drawsChosen(
    HEAD +
      [
        `const sheetOf = (render: (v: V, s: string) => React.ReactNode) =>`,
        `  Object.fromEntries(['a', 'b'].map((s) => [s, { name: s, render: (v: V) => render(v, s) }]))`,
        ``,
        `export const specimens = defineSpecimens(`,
        `  controls,`,
        `  sheetOf((v, s) => <Box v={v} s={s} />),`,
        `)`,
      ].join('\n'),
  )
})

it('a helper call on one line, `defineSpecimens(controls, specimensFor(controls, draw))`, draws the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `const specimensFor = (_c: unknown, draw: (v: V, s: string) => React.ReactNode) => ({`,
        `  a: { name: 'a', render: (v: V) => draw(v, 'a') },`,
        `  b: { name: 'b', render: (v: V) => draw(v, 'b') },`,
        `})`,
        `const draw = (v: V, s: string) => <Box v={v} s={s} />`,
        ``,
        `export const specimens = defineSpecimens(controls, specimensFor(controls, draw))`,
      ].join('\n'),
  )
})

it('specimens spread from helpers, `{ ...desk("a"), ...phone("b") }`, draw the chosen values', async () => {
  await drawsChosen(
    HEAD +
      [
        `const desk = (s: string) => ({ [s]: { name: s, render: (v: V) => <Box v={v} s={s} /> } })`,
        `const phone = (s: string) => ({ [s]: { name: s, render: (v: V) => <Box v={v} s={s} /> } })`,
        ``,
        `export const specimens = defineSpecimens(controls, {`,
        `  ...desk('a'),`,
        `  ...phone('b'),`,
        `})`,
      ].join('\n'),
  )
})

it('specimens built from the default export by an imported helper draw the chosen values', async () => {
  // declared-actions, check-comparison: the sheet hands each board to `Design`,
  // so `Design` itself has to read the chosen values, since nothing in this file
  // can rewrite what `boards` passes it.
  const { written, mod } = await picked(
    [
      `import { defineControls, defineMeta, defineSpecimens } from 'atelier'`,
      `import { boards } from './shared'`,
      ``,
      `export const meta = defineMeta({ name: 'Knobs', summary: 'one knob' })`,
      ``,
      `export const controls = defineControls({`,
      `  line: { type: 'enum', options: { tight: 'tight', loose: 'loose' }, default: 'loose' },`,
      `})`,
      ``,
      `type P = { line: string }`,
      ``,
      `export default function Design(p: P) {`,
      `  return <p>line={p.line.trim()}</p>`,
      `}`,
      ``,
      `export const specimens = defineSpecimens(controls, boards(Design))`,
    ].join('\n'),
  )
  const sheet = drawn(mod, written)
  for (const [key, markup] of Object.entries(sheet)) {
    assert.match(markup, /line=tight/, `specimen ${key} drew ${markup}\n\n${written}`)
  }
  const Design = mod.default
  assert.ok(Design !== undefined, `no default export in the final:\n\n${written}`)
  assert.match(renderToStaticMarkup(createElement(Design, {})), /line=tight/, written)
})

it('a sheet built from the manifest itself keeps reading it, unexported, and draws the chosen values', async () => {
  // A helper that walks `controls` builds what it built before only if it still
  // has `controls` to walk; handing it `{}` would build an empty sheet.
  const { written, mod } = await picked(
    HEAD +
      [
        `export const specimens = defineSpecimens(`,
        `  controls,`,
        `  Object.fromEntries(`,
        `    Object.keys(controls.line.options).map((s) => [`,
        `      s,`,
        `      { name: s, scopes: [`,
        `        'line',`,
        `      ], render: (v: V) => <Box v={v} s={s} /> },`,
        `    ]),`,
        `  ),`,
        `)`,
      ].join('\n'),
  )
  assert.doesNotMatch(written, /export const controls/)
  const sheet = drawn(mod, written)
  assert.deepEqual(Object.keys(sheet), ['tight', 'loose'])
  for (const markup of Object.values(sheet)) assert.match(markup, /line=tight/)
  for (const specimen of Object.values(mod.specimens ?? {})) assert.ok(!('scopes' in specimen))
})

it('`--specimen` keeps one member of a sheet a helper built', async () => {
  const { written, mod } = await picked(
    HEAD +
      [
        `const desk = (s: string) => ({ [s]: { name: s, render: (v: V) => <Box v={v} s={s} /> } })`,
        ``,
        `export const specimens = defineSpecimens(controls, { ...desk('a'), ...desk('b') })`,
      ].join('\n'),
    'b',
  )
  assert.deepEqual(Object.keys(drawn(mod, written)), ['b'])
})

it('a default export it cannot wrap is refused by its line, before anything is written', () => {
  assert.throws(
    () =>
      transform(
        (
          HEAD +
          [
            `export default (v: V) => <Box v={v} s="d" />`,
            ``,
            `export const specimens = defineSpecimens(controls, {`,
            `  a: { name: 'a', render: (v: V) => <Box v={v} s="a" /> },`,
            `})`,
          ].join('\n')
        ).split('\n'),
        {
          resolved: { line: 'tight' },
          saved: { line: 'tight' },
          live: [],
          from: 'shapes/v1/knobs.tsx',
          settled: true,
          only: null,
        },
      ),
    /:11 exports its default/,
  )
})
