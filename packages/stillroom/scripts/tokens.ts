import fs from 'node:fs'
import path from 'node:path'
import { tokensCss } from '../src/page/config.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'

// Rewrites `src/page/tokens.css` from stillroom's config. A test fails until it is run.
fs.writeFileSync(path.join(PKG_ROOT, 'src', 'page', 'tokens.css'), tokensCss())
