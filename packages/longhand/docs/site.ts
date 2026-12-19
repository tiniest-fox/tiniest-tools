// # longhand's docs site
//
// What the kit's `kit-docs` needs to build longhand's setup page into a site: its theme, its
// serif and its mark. `pnpm docs:site` builds it into `docs/dist/`, and `docs/Dockerfile` serves
// that folder.

import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { githubFile, githubFolder, type DocsSite } from '@tiniestfox/kit/docs-site'
import { FAVICON, LONGHAND } from '../src/view/config.ts'

const require = createRequire(import.meta.url)

/** longhand's site: the serif is Fraunces's latin subset, a variable font, as the tool's page sets it. */
export const SITE: DocsSite = {
  name: 'longhand',
  config: LONGHAND,
  serif: [
    {
      family: 'Fraunces',
      style: 'normal',
      weight: '100 900',
      unicodeRange: null,
      url: pathToFileURL(
        require.resolve('@fontsource-variable/fraunces/files/fraunces-latin-opsz-normal.woff2'),
      ),
    },
  ],
  favicon: FAVICON,
  source: new URL('./setup.md', import.meta.url),
  github: githubFile('packages/longhand/docs/setup.md'),
  repository: githubFolder('packages/longhand'),
}
