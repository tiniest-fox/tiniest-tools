// # `stillroom restore`
//
// Brings an archived experiment back among this checkout's own, to be read and gone on with
// like any other. It stops when an experiment of that name is already here.

import path from 'node:path'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { formatReport } from '@tiniestfox/kit/report'
import { recordRef } from '../archive/record.ts'
import { findRecord, listRecords, openShelf, restoreRecord } from '../archive/shelf.ts'
import { rootOf } from '../experiment/place.ts'
import { sizeOf } from '../page/lookups.ts'

/** Restores the record a ref names, whole. */
export async function restore(argv: string[], cwd: string, open?: OpenStore): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const [ref, ...extra] = positional
  if (ref === undefined || extra.length > 0 || Object.keys(flags).length > 0) {
    throw new UsageError('usage: stillroom restore <experiment>[@<date>]')
  }
  const root = rootOf(cwd)
  const shelf = openShelf(root, { open })
  const { record } = findRecord((await listRecords(shelf)).records, ref)
  const home = await restoreRecord(root, shelf, record)
  console.log(
    formatReport([
      `restored  ${recordRef(record)}`,
      path.relative(cwd, home),
      ...record.leftOut.map(
        (one) => `left out when it was archived  ${one.path}  ${sizeOf(one.size)}`,
      ),
      `stillroom open ${record.experiment.name}`,
    ]),
  )
}
