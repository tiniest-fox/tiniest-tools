import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { FONT_FILES, type FontFile } from '@tiniestfox/kit/ui/fonts'
import { build } from 'esbuild'
import { PKG_ROOT } from '../src/lib/paths.ts'

/*
 * Bundles the page into `dist/page/`: one script (React, react-dom and the page) and one
 * stylesheet with the three typefaces inlined, and beside them the probe `walkdown audit`
 * runs inside a built page. `walkdown build` inlines both into every
 * page it writes. This runs when the package is built and before the tests, never when a
 * page is built, so a walkdown install needs neither esbuild nor Tailwind.
 */

const OUT = path.join(PKG_ROOT, 'dist', 'page')
const PAGE = path.join(PKG_ROOT, 'src', 'page')
const require = createRequire(import.meta.url)

/*
 * The faces, each as a woff2 data URL. Instrument Sans and Monaspace Neon are the kit's,
 * the shared faces, taken as `fonts.css` declares them, subsets and weights included.
 * Fraunces is walkdown's own serif: the latin subset as a variable font, so every weight
 * the page sets is one file, keeping the optical-size axis the studies drew.
 *
 * `block`, where the kit's stylesheet swaps: every face is already in the file, so there
 * is nothing to wait for but decoding, and a swap would flash the fallback first.
 */
const FACES: readonly FontFile[] = [
  {
    family: 'Fraunces',
    style: 'normal',
    weight: '100 900',
    unicodeRange: null,
    url: pathToFileURL(
      require.resolve('@fontsource-variable/fraunces/files/fraunces-latin-opsz-normal.woff2'),
    ),
  },
  ...FONT_FILES,
]

function fontFaces(): string {
  return FACES.map(({ family, style, weight, unicodeRange, url }) => {
    const data = fs.readFileSync(url).toString('base64')
    const range = unicodeRange === null ? '' : `;unicode-range:${unicodeRange}`
    return `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${data}) format('woff2')${range}}`
  }).join('\n')
}

async function bundleScript(entry: string, out: string): Promise<void> {
  await build({
    entryPoints: [entry],
    outfile: path.join(OUT, out),
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    jsx: 'automatic',
    // Without it React ships its development build, or throws on `process` in a browser.
    define: { 'process.env.NODE_ENV': '"production"' },
    legalComments: 'none',
    logLevel: 'warning',
  })
}

function bundleStyle(): void {
  const cli = path.join(
    path.dirname(require.resolve('@tailwindcss/cli/package.json')),
    'dist/index.mjs',
  )
  // `--cwd` is what limits Tailwind's class scan to the components; see bundle.css.
  const args = [cli, '--cwd', PAGE, '-i', 'bundle.css', '--minify', '--silent']
  const css = execFileSync(process.execPath, args, { encoding: 'utf8' })
  fs.writeFileSync(path.join(OUT, 'page.css'), `${fontFaces()}\n${css}`)
}

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
await bundleScript(path.join(PAGE, 'main.tsx'), 'page.js')
// `walkdown audit` injects this into the page it opened; no built page carries it.
await bundleScript(path.join(PKG_ROOT, 'src', 'audit', 'probe.ts'), 'audit.js')
bundleStyle()
