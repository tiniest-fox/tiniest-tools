import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { FONT_FILES, type FontFile } from '@tiniestfox/kit/ui/fonts'
import { build } from 'esbuild'
import { PAGE_DIST, PKG_ROOT } from '../src/lib/paths.ts'

/*
 * Bundles the page `review` serves into `dist/page/`: one script (React, react-dom and the
 * page) and one stylesheet with the typefaces inlined. This runs when the package is built
 * and before the tests, never when a page is opened, so a margin install needs no
 * esbuild. The same shape as walkdown's `scripts/bundle-page.ts`.
 */

const PAGE = path.join(PKG_ROOT, 'src', 'page')
const require = createRequire(import.meta.url)

/*
 * The faces as woff2 data URLs. Instrument Sans and Monaspace Neon are the kit's, as
 * `fonts.css` declares them. Literata is margin's serif, as it is stillroom's: the latin subset
 * as a variable font, so the one weight the page sets and any other are one file.
 *
 * `block`, where the kit's stylesheet swaps: every face is already in the file, so there is
 * nothing to wait for but decoding, and a swap would flash the fallback first.
 */
const FACES: readonly FontFile[] = [
  {
    family: 'Literata',
    style: 'normal',
    weight: '200 900',
    unicodeRange: null,
    url: pathToFileURL(
      require.resolve('@fontsource-variable/literata/files/literata-latin-wght-normal.woff2'),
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

fs.rmSync(PAGE_DIST, { recursive: true, force: true })
fs.mkdirSync(PAGE_DIST, { recursive: true })
await build({
  entryPoints: [path.join(PAGE, 'main.tsx')],
  outfile: path.join(PAGE_DIST, 'page.js'),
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
const css = await build({
  entryPoints: [path.join(PAGE, 'page.css')],
  bundle: true,
  minify: true,
  write: false,
  logLevel: 'warning',
})
const styles = css.outputFiles.map((f) => f.text).join('')
fs.writeFileSync(path.join(PAGE_DIST, 'page.css'), `${fontFaces()}\n${styles}`)
