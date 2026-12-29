// # `atelier restore`
//
// Brings an archived study back among this checkout's own, to be opened and continued like
// any other. It stops when that study is already here.

import path from 'node:path'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import {
  findRecord,
  listRecords,
  openShelf,
  recordRef,
  restoreRecord,
  studyRef,
} from '../archive/shelf.ts'
import { requireAtelierDir } from '../lib/paths.ts'
import { missingFrom } from './archive.ts'

/** Restores the record a ref names, whole. */
export async function restore(argv: string[], cwd: string, open?: OpenStore): Promise<void> {
  const { positional } = parseArgs(argv, {})
  const ref = positional[0]
  if (ref === undefined) throw new UsageError('usage: atelier restore <study>[@<date>]')

  const dir = requireAtelierDir(cwd)
  const shelf = openShelf(dir, open)
  const { records } = await listRecords(shelf)
  const { record, round } = findRecord(records, ref)
  if (round !== null) {
    throw new Error(
      `"${ref}" names one round, and a study comes back whole — atelier restore ${recordRef(record)}`,
    )
  }
  const home = await restoreRecord(dir, shelf, record)

  console.log(`\n  restored ${recordRef(record)}\n  ${path.relative(cwd, home)}`)
  for (const line of missingFrom(record)) console.log(`  ! when it was archived, ${line}`)
  console.log(`  Look at it:  atelier dev  →  ?p=${studyRef(record)}\n`)
}
