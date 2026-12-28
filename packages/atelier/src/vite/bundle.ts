import fs from 'node:fs'
import { dataUrl, mimeOf } from '@tiniestfox/kit/data-url'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import os from 'node:os'
import path from 'node:path'
import { build, type InlineConfig, type Rollup } from 'vite'
import type { Design, Round } from '../lib/paths.ts'
import { FAVICON } from '../lib/mark.ts'
import { APP_ROOT } from '../lib/paths.ts'
import { createViteConfig, type HostLink } from './config.ts'
import type { RemoteCaptured } from './plugin.ts'

/**
 * The gallery, built to strings that need no server.
 *
 * `atelier dev` is the only other thing that renders a round, and it has Vite
 * underneath it serving modules over HTTP. An export has to survive being opened
 * off a disk with the network unplugged, and that rules out almost everything the
 * dev server does for free:
 *
 * - **Nothing may stay on disk beside the file.** Vite emits `<script type="module"
 *   src="./assets/…">`, and an external module script is blocked by CORS from a
 *   `file://` document — measured, in both Chromium and WebKit. So every asset is
 *   inlined and there is exactly one file. That is not a preference about tidiness;
 *   a directory build simply does not run.
 * - **Two documents, two bundles.** The chrome and a design frame are separate
 *   documents — that is what gives a design a real viewport, so its width media
 *   queries fire honestly — and a document in an iframe cannot borrow the parent's
 *   JavaScript realm. So React is built twice, once into each. Roughly 200 KB of
 *   the total, paid once, and the alternative is designs that answer the window's
 *   width instead of their own.
 *
 * Each entry is built on its own with `inlineDynamicImports`, which is what
 * collapses the chunk graph into a single script. Vite's normal output splits into
 * chunks that import each other by relative URL, and those imports fail from
 * `file://` for the same reason the entry script does — inlining the chunks
 * separately would leave the import statements between them pointing at nothing.
 */
export type Bundled = {
  /** The whole gallery as one HTML document, everything inlined. */
  chrome: string
  /** The frame document, likewise — embedded in the above and served as a blob. */
  frame: string
}

type Emitted = { html: string; assets: Map<string, Rollup.OutputAsset | Rollup.OutputChunk> }

/** One entry, built alone so its chunk graph collapses to a single script. */
async function buildEntry(base: InlineConfig, entry: string): Promise<Emitted> {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-export-'))
  // A dev server booted earlier in this process — `pick` rendering, an export capturing —
  // leaves this at `development`, and a build that finds it set bundles development React.
  const env = process.env['NODE_ENV']
  delete process.env['NODE_ENV']

  try {
    const result = await build({
      ...base,
      // Relative, so nothing resolves against a server root that will not exist.
      base: './',
      logLevel: 'error',
      build: {
        outDir,
        emptyOutDir: true,
        // The export is read once by a person, not parsed by a tool, and every
        // byte is inlined into a file someone may open over a phone connection.
        assetsInlineLimit: 0,
        rollupOptions: {
          input: path.join(APP_ROOT, entry),
          output: { inlineDynamicImports: true },
        },
      },
    })

    const outputs = Array.isArray(result) ? result : [result]
    const items = outputs.flatMap((out) => ('output' in out ? out.output : []))
    const assets = new Map<string, Rollup.OutputAsset | Rollup.OutputChunk>()
    let html = ''

    for (const item of items) {
      if (item.fileName.endsWith('.html')) html = item.type === 'asset' ? String(item.source) : ''
      else assets.set(item.fileName, item)
    }

    if (html === '') throw new Error(`${entry} produced no HTML`)
    return { html, assets }
  } finally {
    if (env === undefined) delete process.env['NODE_ENV']
    else process.env['NODE_ENV'] = env
    fs.rmSync(outDir, { recursive: true, force: true })
  }
}

const textOf = (item: Rollup.OutputAsset | Rollup.OutputChunk): string =>
  item.type === 'chunk' ? item.code : String(item.source)

const bytesOf = (item: Rollup.OutputAsset | Rollup.OutputChunk): Buffer =>
  item.type === 'chunk'
    ? Buffer.from(item.code, 'utf8')
    : Buffer.isBuffer(item.source)
      ? item.source
      : Buffer.from(String(item.source), 'utf8')

/**
 * Every `url(...)` in a stylesheet, as a data URI.
 *
 * Fonts are the reason this exists rather than a nicety: the chrome's typefaces
 * are the export's only claim to looking like atelier on a machine that has never
 * run it, and a `url()` pointing at `./assets/` resolves to nothing once the file
 * has been moved anywhere. `app/faces.css` and the kit's `ui/fonts.css` already
 * hand-pick only the cuts the chrome asks for, so what gets embedded is what was
 * already the smallest set someone was willing to ship.
 */
function inlineCssUrls(css: string, assets: Emitted['assets']): string {
  return css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (whole, ref: string) => {
    const name = ref.replace(/^\.?\//, '').split('?')[0] ?? ''
    const asset = assets.get(name) ?? assets.get(`assets/${name}`)
    if (asset === undefined) return whole
    return `url(${dataUrl(bytesOf(asset), mimeOf(name))})`
  })
}

/**
 * The emitted HTML with every external reference folded into it.
 *
 * Deliberately a rewrite of the tags Vite wrote rather than a template of our
 * own: whatever Vite decides to emit — a preload it thinks is worth having, a
 * second stylesheet — arrives here as a tag to be inlined rather than as a
 * feature this function has to have been taught.
 */
function inlineAll(emitted: Emitted): string {
  let html = emitted.html

  // Preloads name a module that is about to be inlined, so they point at a file
  // that will not be there. Dropping them is the whole handling they need.
  html = html.replace(/\s*<link[^>]+rel="modulepreload"[^>]*>/g, '')

  html = html.replace(/<script[^>]+src="\.?\/?([^"]+)"[^>]*><\/script>/g, (whole, name: string) => {
    const asset = emitted.assets.get(name)
    if (asset === undefined) return whole
    // `type="module"` is kept: an *inline* module runs from file:// where an
    // external one does not, and the code Vite emitted is a module either way.
    return `<script type="module">\n${textOf(asset)}\n</script>`
  })

  html = html.replace(
    /<link[^>]+rel="stylesheet"[^>]+href="\.?\/?([^"]+)"[^>]*>/g,
    (whole, name: string) => {
      const asset = emitted.assets.get(name)
      if (asset === undefined) return whole
      return `<style>\n${inlineCssUrls(textOf(asset), emitted.assets)}\n</style>`
    },
  )

  // The linked icons name files beside the page, and a dead href is a request that
  // leaves it — the one thing an export must never do. The favicon comes back
  // embedded, by `ownTab`, on the documents that get a tab of their own.
  html = html.replace(/\s*<link[^>]+rel="(icon|apple-touch-icon)"[^>]*>/g, '')

  return html
}

/**
 * The document with atelier's favicon embedded in its head.
 *
 * Only for a document that is opened as a page: a round's chrome, and a design
 * exported on its own. A round's frame is only ever drawn inside the chrome, where
 * an icon would be bytes nothing shows.
 */
function ownTab(html: string): string {
  if (!html.includes('</head>'))
    throw new Error('the built document has no head to put its icon in')
  return html.replace('</head>', `${faviconLink(FAVICON)}\n</head>`)
}

/**
 * A build has no host server: the capture pass already asked it for everything
 * the file will show, and looked its port up to do so. The manifest still wants
 * the address, so the built runtime knows a host is configured rather than
 * reporting that none is; `up` has nothing to wait for.
 */
const standIn = (captured: RemoteCaptured | null): HostLink => ({
  address: Promise.resolve(captured?.address ?? null),
  up: Promise.resolve('none'),
})

export async function bundleGallery(
  dir: string,
  only: Round,
  captured: RemoteCaptured | null,
): Promise<Bundled> {
  // Neither is ever called: both belong to dev-server middlewares, and a built
  // document has no server behind it. Saving is the one thing an export cannot
  // do, whichever mode it is in, and an export holds one round of one checkout —
  // there is no second gallery for it to reach.
  const base = createViteConfig({
    dir,
    port: 0,
    onSaved: () => null,
    openWorktree: () => null,
    runExport: () => null,
    host: standIn(captured),
    captured,
    only,
  })

  // Serial. They share a Tailwind entry and a cache directory, and the second
  // build reading a half-written one is a failure nobody would enjoy diagnosing.
  const chrome = await buildEntry(base, 'index.html')
  const frame = await buildEntry(base, 'frame.html')

  return { chrome: ownTab(inlineAll(chrome)), frame: inlineAll(frame) }
}

/**
 * One design, with no gallery around it.
 *
 * The frame document alone, which is already the design and nothing else: it
 * renders one design into its own page, and every handshake in it is guarded by
 * `parent === window`, so it stands up with no chrome above it. What a standalone
 * export adds is which design and at what values, and `app/frame.tsx` reads both
 * off `window.__atelierStandalone`.
 *
 * Half the size of a round's export and none of the second bundle: there is one
 * document rather than two, so React is built once rather than twice.
 */
export async function bundleDesign(
  dir: string,
  round: Round,
  design: Design,
  captured: RemoteCaptured | null,
): Promise<string> {
  const base = createViteConfig({
    dir,
    port: 0,
    onSaved: () => null,
    openWorktree: () => null,
    runExport: () => null,
    host: standIn(captured),
    captured,
    only: round,
    onlyDesign: design.id,
  })

  return ownTab(inlineAll(await buildEntry(base, 'frame.html')))
}
