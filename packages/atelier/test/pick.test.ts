import assert from 'node:assert/strict'
import { it } from 'node:test'
import { transformWithEsbuild } from 'vite'
import { transform } from '../src/cli/pick.ts'

const DESIGN = [
  `import { defineControls } from 'atelier'`,
  ``,
  `export const controls = defineControls({})`,
  ``,
  `export default function Card({ label, tone }: { label: string; tone: { name: string } }) {`,
  `  return <p title={tone.name}>{label}</p>`,
  `}`,
]

it('writes string knob values that hold quotes and backslashes as literals that parse', async () => {
  const label = `it's "quoted" \\ done`
  const name = `Tom's`
  const written = transform(DESIGN, {
    resolved: { label, tone: { name } },
    saved: {},
    live: [],
    from: 'round/card.tsx',
    settled: true,
    only: null,
  })

  // esbuild throws on a file that does not parse, with the line it stopped at.
  await transformWithEsbuild(written, 'picked.tsx')
  assert.match(written, /label: 'it\\'s "quoted" \\\\ done',/)
  assert.match(written, /name: 'Tom\\'s',/)
})
