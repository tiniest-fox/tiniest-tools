import fs from 'node:fs'
import path from 'node:path'
import { GUIDE_COPIES, guide } from '../src/reference/guide.ts'

// Rewrites every copy of the format guide from the schema and the example record. A test
// fails until it is run.
const text = guide()
for (const file of GUIDE_COPIES) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
