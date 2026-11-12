import fs from 'node:fs'
import { dataUrl, mimeOf } from '@tiniestfox/kit/data-url'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import type { Sealed } from '@tiniestfox/kit/ui/sealed'
import path from 'node:path'
import type { Hunk } from '../git/resolve.ts'
import { PKG_ROOT } from '../lib/paths.ts'
import { FAVICON } from '../page/config.ts'
import type { Embedded } from '../record/embed.ts'
import { EMBED_FORMAT, EMBED_ID, EMBED_INDEX, EMBED_LIVE, EMBED_SEALED } from '../record/embed.ts'
import type { Listing } from '../record/listing.ts'
import type { Block, Claim, Walkdown } from '../record/schema.ts'
import { FORMAT_VERSION } from '../record/vocabulary.ts'
import { everyClaim, guideFiles, hunkRefsOf, parseHunkRef } from '../record/walk.ts'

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
 * The hunks and source files the record names, in the diff's order, each whole: a slice
 * is applied in the browser. A claim's code, a snippet and a flow step's code all name
 * them, and so do the lines a guide chooses. Code nobody points at stays out of the page.
 */
export function namedHunks(record: Walkdown, hunks: readonly Hunk[]): Hunk[] {
  const named = new Set(
    everyClaim(record).flatMap(({ claim }) =>
      hunkRefsOf(claim).map(({ raw }) => parseHunkRef(raw).id),
    ),
  )
  // A guide's file with no lines chosen is drawn whole: every hunk of it, or for a snapshot
  // the file, which is one hunk whose id is its path.
  const whole = new Set(
    guideFiles(record).flatMap((g) => (g.file.lines === undefined ? [g.file.path] : [])),
  )
  return hunks.filter((h) => named.has(h.id) || whole.has(h.file))
}

/**
 * The record with the file of every image and gallery shot read into its `src` as a data
 * URL, so the page is still one file after the record's folder is gone. `check` has
 * already found each file; `dir` is the record folder, which the loader made every `src` relative to.
 */
export function embedImages(record: Walkdown, dir: string): Walkdown {
  const embed = (src: string): string => {
    const file = path.resolve(dir, src)
    return dataUrl(fs.readFileSync(file), mimeOf(file))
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
  return documentOf(
    {
      title: escapeText(embedded.record.title),
      head: '',
      mark: null,
      json: embedJson(embedded),
    },
    assets,
  )
}

/**
 * The page `walkdown serve` serves: the built page's script and stylesheet, the last good
 * record, or `null` before one has passed, and the mark that turns its live mode on.
 */
export function renderLivePage(embedded: Embedded | null, assets: PageAssets): string {
  return documentOf(
    {
      title: escapeText(embedded?.record.title ?? 'walkdown'),
      head: '',
      mark: EMBED_LIVE,
      json: embedded === null ? 'null' : embedJson(embedded),
    },
    assets,
  )
}

/**
 * The index `walkdown serve` serves over a folder of records: the same script and
 * stylesheet, with the listing in place of a record. Every `<` escaped, as a record's is.
 */
export function renderIndexPage(listing: Listing, assets: PageAssets): string {
  return documentOf(
    {
      title: escapeText(`walkdown · ${listing.folder}`),
      head: '',
      mark: EMBED_INDEX,
      json: JSON.stringify(listing).replaceAll('<', '\\u003c'),
    },
    assets,
  )
}

/**
 * The page with its record sealed: the same script and stylesheet, and in place of the
 * record the ciphertext the page's gate opens with the record's `head` SHA.
 *
 * Only the record is sealed, so the page's own code stays readable and a reader can see
 * what it runs before they unlock it. Everything naming the change is in the record, and
 * the title is the tool's name until it is open — a tab or a link unfurler reading
 * the change's headline would hand back for free what the seal was put there to withhold.
 * `noindex` for the same reason: an index of a sealed page is an index of its address.
 */
export function renderSealedPage(sealed: Sealed, assets: PageAssets): string {
  return documentOf(
    {
      title: 'walkdown',
      head: '<meta name="robots" content="noindex, nofollow">\n',
      mark: EMBED_SEALED,
      // Base64 and JSON punctuation only: nothing in it can end the element.
      json: JSON.stringify(sealed),
    },
    assets,
  )
}

interface Parts {
  /** Already escaped. */
  readonly title: string
  readonly head: string
  /** The attribute that says how the page reads its JSON element, if not as a built page. */
  readonly mark: typeof EMBED_SEALED | typeof EMBED_LIVE | typeof EMBED_INDEX | null
  readonly json: string
}

function documentOf({ title, head, mark, json }: Parts, assets: PageAssets): string {
  // A bundler already escapes `</script` in strings; this keeps it true of any bundle.
  const script = assets.script.replaceAll('</script', '<\\/script')
  const style = assets.style.replaceAll('</style', '<\\/style')
  const attrs = `${EMBED_FORMAT}="${FORMAT_VERSION}"${mark === null ? '' : ` ${mark}`}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="walkdown">
${head}<title>${title}</title>
${faviconLink(FAVICON)}
<style>${style}</style>
</head>
<body>
<div id="walkdown"></div>
<script type="application/json" id="${EMBED_ID}" ${attrs}>${json}</script>
<script>${script}</script>
</body>
</html>
`
}
