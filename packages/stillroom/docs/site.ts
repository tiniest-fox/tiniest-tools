// # stillroom's docs site
//
// What the kit's `kit-docs` needs to build stillroom's setup page into a site: its theme, its
// serif and its mark. `pnpm docs:site` builds it into `docs/dist/`, and `docs/Dockerfile` serves
// that folder.

import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { githubFile, githubFolder, type DocsSite } from '@tiniestfox/kit/docs-site'
import { FAVICON, STILLROOM } from '../src/page/config.ts'

const require = createRequire(import.meta.url)

/** stillroom's site: the serif is Literata's latin subset, a variable font, as the tool's page sets it. */
export const SITE: DocsSite = {
  name: 'stillroom',
  config: STILLROOM,
  serif: [
    {
      family: 'Literata',
      style: 'normal',
      weight: '200 900',
      unicodeRange: null,
      url: pathToFileURL(
        require.resolve('@fontsource-variable/literata/files/literata-latin-wght-normal.woff2'),
      ),
    },
  ],
  favicon: FAVICON,
  source: new URL('./setup.md', import.meta.url),
  github: githubFile('packages/stillroom/docs/setup.md'),
  repository: githubFolder('packages/stillroom'),
}
