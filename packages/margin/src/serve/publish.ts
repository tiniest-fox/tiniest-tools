import fs from 'node:fs'
import path from 'node:path'
import { seal } from '@tiniestfox/kit/seal'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import type { Sealed } from '@tiniestfox/kit/ui/sealed'
import { FAVICON } from '../page/config.ts'
import { PUBLISHED_ID, PUBLISHED_SEALED, type Published, type Review } from '../record/model.ts'

/*
 * The page `publish` puts on R2: the bundled script and stylesheet inlined, and the review
 * sealed in one JSON element, so the file is the whole page and reads nothing from anywhere.
 * The same shape as walkdown's built page (`walkdown/src/html/page.ts`).
 *
 * It is a snapshot of one head, checked once, here: the page cannot ask whether the record
 * still matches, so a stale record is refused rather than published to say nothing.
 */

export interface PageAssets {
  readonly script: string
  readonly style: string
}

/** The bundled page from `dir`, or an error that says how to make it, or make it again. */
export function readAssets(dir: string): PageAssets {
  const read = (name: string): string => {
    const file = path.join(dir, name)
    if (!fs.existsSync(file))
      throw new Error(`the page is not bundled: ${file} is missing. Run \`pnpm bundle\``)
    return fs.readFileSync(file, 'utf8')
  }
  const script = read('page.js')
  /*
   * Existing is not enough: a bundle made before the page could read a published review only
   * mounts the served page, which asks R2 for `/progress.json` and fails on its HTML 404. The
   * bundler keeps the element's id as a string literal, so a bundle without it is one of those.
   */
  if (!script.includes(PUBLISHED_ID))
    throw new Error(
      `the page bundled in ${dir} cannot open a published review; it predates \`publish\`. Run \`pnpm bundle\``,
    )
  return { script, style: read('page.css') }
}

/**
 * What the page embeds: the review without the publisher. `viewer` and `own` say who is
 * reading, which on a published page is whoever the link reached, so the publisher's login
 * would be wrong for every reader — and is not theirs to hand out.
 */
export function publishedOf(review: Review, at: Date): Published {
  if (!review.freshness.fresh) {
    const why = review.freshness.reasons.map((r) => `  ${r.where}  ${r.message}`).join('\n')
    throw new Error(
      `the record for #${review.pr.number} no longer describes its head, so there is nothing to publish; regenerate and push it first:\n${why}`,
    )
  }
  return { review: { ...review, viewer: '', own: false }, at: at.toISOString() }
}

/**
 * Sealed under the full SHA of the head the record was written at, which the author posts
 * beside the link: anyone who can see the pull request can open the page, and a link alone
 * opens nothing. It is 160 bits nobody guesses, and no revocation short of publishing again.
 */
export async function sealPublished(published: Published): Promise<Sealed> {
  return seal(JSON.stringify(published), published.review.record.head)
}

/**
 * The page, as one string of HTML. Only the review is sealed, so a reader can see the code
 * the page runs before unlocking it. The title is the tool's name until it is open, and the
 * page asks not to be indexed: a tab or a link unfurler reading the change's title would hand
 * back what the seal withholds.
 */
export function renderSealedPage(sealed: Sealed, assets: PageAssets): string {
  // A bundler already escapes `</script` in strings; this keeps it true of any bundle.
  const script = assets.script.replaceAll('</script', '<\\/script')
  const style = assets.style.replaceAll('</style', '<\\/style')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="margin">
<meta name="robots" content="noindex, nofollow">
<title>margin</title>
${faviconLink(FAVICON)}
<style>${style}</style>
</head>
<body class="tf-root">
<div id="root"></div>
<script type="application/json" id="${PUBLISHED_ID}" ${PUBLISHED_SEALED}>${JSON.stringify(sealed)}</script>
<script>${script}</script>
</body>
</html>
`
}
