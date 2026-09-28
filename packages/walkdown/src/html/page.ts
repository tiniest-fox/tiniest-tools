import fs from 'node:fs'
import path from 'node:path'
import type { Hunk } from '../git/resolve.ts'
import { PKG_ROOT } from '../lib/paths.ts'
import type { Embedded } from '../record/embed.ts'
import { EMBED_FORMAT, EMBED_ID } from '../record/embed.ts'
import type { Block, Claim, Walkdown } from '../record/schema.ts'
import { FORMAT_VERSION } from '../record/vocabulary.ts'
import { everyClaim, hunkRefsOf, parseHunkRef } from '../record/walk.ts'

/*
 * One self-contained page: the bundled stylesheet and script inlined, and the record with
 * its hunks as JSON. The browser builds the view from that JSON, so nothing here renders.
 */

/** Where the package build leaves the page's script and stylesheet. */
export const PAGE_ASSETS = path.join(PKG_ROOT, 'dist', 'page')

export interface PageAssets {
  readonly script: string
  readonly style: string
}

/** The bundled page, or an error that says how to make it. */
export function readAssets(dir: string = PAGE_ASSETS): PageAssets {
  const read = (name: string): string => {
    const file = path.join(dir, name)
    if (!fs.existsSync(file)) {
      throw new Error(`the page is not bundled: ${file} is missing. Run \`pnpm bundle\``)
    }
    return fs.readFileSync(file, 'utf8')
  }
  return { script: read('page.js'), style: read('page.css') }
}

/**
 * The hunks the record names, in the commit's order, each whole: a slice is applied in
 * the browser. A claim's code, a snippet and a flow step's code all name hunks. Code
 * nobody points at stays out of the page.
 */
export function namedHunks(record: Walkdown, hunks: readonly Hunk[]): Hunk[] {
  const named = new Set(
    everyClaim(record).flatMap(({ claim }) =>
      hunkRefsOf(claim).map(({ raw }) => parseHunkRef(raw).id),
    ),
  )
  return hunks.filter((h) => named.has(h.id))
}

const MIME: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

/**
 * The record with the file of every image and gallery shot read into its `src` as a data
 * URL, so the page is still one file after the record's folder is gone. `check` has
 * already found each file; `dir` is the record folder, which the loader made every `src` relative to.
 */
export function embedImages(record: Walkdown, dir: string): Walkdown {
  const embed = (src: string): string => {
    const file = path.resolve(dir, src)
    const mime = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`
  }
  const block = (b: Block): Block => {
    if (typeof b === 'string') return b
    if (b.type === 'image') return { ...b, src: embed(b.src) }
    if (b.type !== 'gallery') return b
    const groups = b.groups.map((g) => ({
      ...g,
      shots: g.shots.map((s) => ({ ...s, src: embed(s.src) })),
    }))
    return { ...b, groups }
  }
  const claim = <C extends Claim>(c: C): C => ({
    ...c,
    ...(c.body === undefined ? {} : { body: c.body.map(block) }),
    ...(c.claims === undefined ? {} : { claims: c.claims.map(claim) }),
  })
  return claim(record)
}

/*
 * `</script` or `<!--` in a record's text would end the JSON element early. JSON reads
 * `<` as `<`, so escaping every `<` changes nothing the browser parses back.
 */
export const embedJson = (embedded: Embedded): string =>
  JSON.stringify(embedded).replaceAll('<', '\\u003c')

const escapeText = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** The page, as one string of HTML. */
export function renderPage(embedded: Embedded, assets: PageAssets): string {
  // A bundler already escapes `</script` in strings; this keeps it true of any bundle.
  const script = assets.script.replaceAll('</script', '<\\/script')
  const style = assets.style.replaceAll('</style', '<\\/style')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="walkdown">
<title>${escapeText(embedded.record.title)}</title>
<style>${style}</style>
</head>
<body>
<div id="walkdown"></div>
<script type="application/json" id="${EMBED_ID}" ${EMBED_FORMAT}="${FORMAT_VERSION}">${embedJson(embedded)}</script>
<script>${script}</script>
</body>
</html>
`
}
