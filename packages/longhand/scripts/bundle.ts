import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { FONT_FILES, type FontFile } from '@tiniestfox/kit/ui/fonts'
import { build } from 'esbuild'
import { PAGE_DIST, PKG_ROOT as ROOT } from '../src/paths.ts'

/*
 * Bundles the two things `tsc` does not make:
 *
 * - `dist/view.css`, the one stylesheet a host imports beside `longhand/view`: longhand's
 *   tokens, the kit's base and controls, the view's rules, and the typefaces inlined. The
 *   components themselves are compiled by `tsc` and point at the vendored kit, so a host's
 *   bundler resolves React once, its own.
 * - `dist/page/`, the browser `serve` serves: one script (React, react-dom, the shell and the
 *   view) and one stylesheet, the faces inlined. It is bundled here, never when a page is
 *   opened, so an install needs no esbuild. The same shape as stillroom's
 *   `scripts/bundle-page.ts`.
 */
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

/** A stylesheet and every `@import` under it as one file, the faces first. */
async function styles(entry: string): Promise<string> {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    outfile: 'out.css',
    logLevel: 'warning',
  })
  return `${fontFaces()}\n${result.outputFiles.map((f) => f.text).join('')}`
}

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true })
fs.writeFileSync(
  path.join(ROOT, 'dist', 'view.css'),
  await styles(path.join(ROOT, 'src', 'view', 'style.css')),
)

fs.rmSync(PAGE_DIST, { recursive: true, force: true })
fs.mkdirSync(PAGE_DIST, { recursive: true })
await build({
  entryPoints: [path.join(ROOT, 'src', 'page', 'main.tsx')],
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
fs.writeFileSync(
  path.join(PAGE_DIST, 'page.css'),
  await styles(path.join(ROOT, 'src', 'page', 'page.css')),
)
