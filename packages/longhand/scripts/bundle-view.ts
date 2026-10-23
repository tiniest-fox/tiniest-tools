import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { packageRoot } from '@tiniestfox/kit/paths'
import { FONT_FILES, type FontFile } from '@tiniestfox/kit/ui/fonts'
import { build } from 'esbuild'

/*
 * Bundles the view's stylesheet into `dist/view.css`, the one file a host imports beside
 * `longhand/view`: longhand's tokens, the kit's base and controls, the view's rules, and the
 * typefaces inlined. The same shape as stillroom's `scripts/bundle-page.ts`. The components
 * themselves are compiled by `tsc` and point at the vendored kit, so a host's bundler
 * resolves React once, its own.
 */

const ROOT = packageRoot(import.meta.url)
const require = createRequire(import.meta.url)

/*
 * The faces as woff2 data URLs. Instrument Sans and Monaspace Neon are the kit's, as
 * `fonts.css` declares them. Fraunces is longhand's serif, as the study drew it: the latin
 * subset as a variable font with its optical-size axis.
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

const result = await build({
  entryPoints: [path.join(ROOT, 'src', 'view', 'style.css')],
  bundle: true,
  minify: true,
  write: false,
  outfile: 'view.css',
  logLevel: 'warning',
})
const css = result.outputFiles.map((f) => f.text).join('')
fs.writeFileSync(path.join(ROOT, 'dist', 'view.css'), `${fontFaces()}\n${css}`)
