// # atelier's docs site
//
// What the kit's `kit-docs` needs to build atelier's setup page into a site: its theme, its
// serif and its mark. `pnpm docs:site` builds it into `docs/dist/`, and `docs/Dockerfile` serves
// that folder.

import { githubFile, githubFolder, type DocsSite } from '@tiniestfox/kit/docs-site'
import { LATIN, LATIN_EXT } from '@tiniestfox/kit/ui/fonts'
import { ATELIER } from '../src/lib/theme.ts'
import { FAVICON } from '../src/lib/mark.ts'

/** A Zilla Slab file the gallery's `app/faces.css` declares. */
const zilla = (file: string): URL => new URL(`../app/fonts/${file}.woff2`, import.meta.url)

/**
 * atelier's site. Zilla Slab is not variable, so the serif is the one weight the config
 * names, 500, in the latin and latin-ext subsets the gallery's own faces are cut in.
 */
export const SITE: DocsSite = {
  name: 'atelier',
  config: ATELIER,
  serif: [
    {
      family: 'Zilla Slab',
      style: 'normal',
      weight: '500',
      unicodeRange: LATIN,
      url: zilla('zilla-slab-500'),
    },
    {
      family: 'Zilla Slab',
      style: 'normal',
      weight: '500',
      unicodeRange: LATIN_EXT,
      url: zilla('zilla-slab-500-ext'),
    },
  ],
  favicon: FAVICON,
  source: new URL('./setup.md', import.meta.url),
  github: githubFile('packages/atelier/docs/setup.md'),
  repository: githubFolder('packages/atelier'),
}
