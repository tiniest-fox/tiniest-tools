import fs from 'node:fs'
import path from 'node:path'
import { packageRoot } from '@tiniestfox/kit/paths'
import { tokensCss } from '../src/view/config.ts'

// Rewrites `src/view/tokens.css` from longhand's config. A test fails until it is run.
fs.writeFileSync(path.join(packageRoot(import.meta.url), 'src', 'view', 'tokens.css'), tokensCss())
