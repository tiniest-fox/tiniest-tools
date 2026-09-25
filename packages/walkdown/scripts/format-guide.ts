import fs from 'node:fs'
import path from 'node:path'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { guide } from '../src/reference/guide.ts'

// Rewrites FORMAT.md from the schema and the example record. A test fails until it is run.
fs.writeFileSync(path.join(PKG_ROOT, 'FORMAT.md'), guide())
