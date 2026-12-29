// # `stillroom history`
//
// What the archive holds for this repository, as text. Bare, it lists every record; with a ref
// it prints one. All of it comes from the archive, so it works in a checkout that has never had
// the experiment.

import type { Listing, OpenStore, Shelf } from '@tiniestfox/kit/archive/shelf'
import { asBoolean, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import {
  diagnostics,
  fields,
  formatReport,
  heading,
  json,
  list,
  section,
  table,
} from '@tiniestfox/kit/report'
import { totalOf } from '../archive/contents.ts'
import { type ExperimentRecord, recordRef } from '../archive/record.ts'
import { findRecord, listRecords, openShelf } from '../archive/shelf.ts'
import type { SegmentTone } from '../experiment/model.ts'
import { rootOf } from '../experiment/place.ts'
import { sizeOf } from '../page/lookups.ts'
import { named } from './named.ts'

/** Lists the archive, or tells one record. */
export async function history(argv: string[], cwd: string, open?: OpenStore): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const [ref, ...extra] = positional
  if (extra.length > 0 || Object.keys(flags).some((flag) => flag !== 'json')) {
    throw new UsageError('usage: stillroom history [<experiment>[@<date>]] [--json]')
  }
  const shelf = openShelf(rootOf(cwd), { open })
  const listing = await listRecords(shelf)
  const asJson = asBoolean(flags['json'])
  if (ref === undefined) {
    console.log(asJson ? json(listing) : formatReport(listed(shelf, listing)))
    return
  }
  const { record, others } = findRecord(listing.records, ref)
  console.log(asJson ? json(record) : formatReport(told(record, others)))
}

/** An archived time to the minute. */
const minute = (archived: string): string => archived.slice(0, 16).replace('T', ' ')

/** How far a stage had got, in words. */
export const STOOD: Record<SegmentTone, string> = {
  kept: 'has a kept take',
  running: 'a run had not finished',
  failed: 'its latest run failed',
  takes: 'takes, none kept',
  unrun: 'not started',
}

/** How many stages keep a take, of how many. */
const progress = ({ stages }: ExperimentRecord): string =>
  `${stages.filter(({ tone }) => tone === 'kept').length} of ${stages.length}`

/** Every record, a row each, then any that could not be read. */
function listed(
  { place, repository }: Shelf,
  { records, unreadable }: Listing<ExperimentRecord>,
): string[] {
  return [
    heading(
      repository.owner === null ? repository.name : `${repository.owner}/${repository.name}`,
      `${records.length} archived`,
      place,
    ),
    '',
    ...(records.length === 0
      ? ['nothing archived yet — stillroom archive <experiment> stores one']
      : table(
          ['record', 'archived (UTC)', 'by', 'stages kept', 'title'],
          records.map((record) => [
            recordRef(record),
            minute(record.archived),
            record.by,
            progress(record),
            record.experiment.title,
          ]),
        )),
    ...(unreadable.length === 0
      ? []
      : [
          '',
          ...diagnostics(
            unreadable.map(({ at, why }) => ({ level: 'warning', where: at, message: why })),
          ),
        ]),
  ]
}

/** One record: how far each stage had got, and every file it holds or went without. */
function told(record: ExperimentRecord, others: ExperimentRecord[]): string[] {
  const { experiment, archived, by, commit, stages, files, leftOut } = record
  const ref = recordRef(record)
  return [
    heading(experiment.title, ref),
    '',
    ...fields([
      ['archived', `${minute(archived)} UTC by ${by}`],
      ['commit', commit ?? 'none'],
    ]),
    ...section(
      'stages',
      [],
      stages.length === 0
        ? ['none yet']
        : table(
            ['stage', 'stood', 'title'],
            stages.map(({ id, tone, title }) => [id, STOOD[tone], title]),
          ),
    ),
    ...section('files', [`${files.length}`, sizeOf(totalOf(files))], named(files)),
    ...(leftOut.length === 0 ? [] : section('left out', ['not in the archive'], named(leftOut))),
    ...(others.length === 0
      ? []
      : section('other records of this experiment', [], list(others.map(recordRef)))),
    '',
    `stillroom restore ${ref}  ·  stillroom open lists it, to read without restoring`,
  ]
}
