// # `atelier history`
//
// What the archive holds for this repository. Bare, it lists every record; with a ref it
// prints one as text; `--open` fetches a round's page. All of it comes from the archive, so
// it works in a checkout that has never had the study.

import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from '@tiniestfox/kit/args'
import {
  diagnostics,
  fields,
  formatReport,
  heading,
  json,
  list,
  section,
  table,
  WIDTH,
  wrap,
} from '@tiniestfox/kit/report'
import type { RecordedDesign, RecordedRound, StudyRecord } from '../archive/record.ts'
import { stampOf } from '../archive/record.ts'
import {
  findRecord,
  listRecords,
  openShelf,
  readPart,
  recordRef,
  type Listing,
  type OpenStore,
  type Shelf,
} from '../archive/shelf.ts'
import { requireAtelierDir } from '../lib/paths.ts'
import { openInBrowser } from './open.ts'

/** Lists the archive, tells one record, or opens a page of it. */
export async function history(argv: string[], cwd: string, open?: OpenStore): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json', 'open'] })
  const dir = requireAtelierDir(cwd)
  const shelf = openShelf(dir, open)
  const listing = await listRecords(shelf)

  const ref = positional[0]
  if (ref === undefined) {
    if (flags['open'] === true)
      throw new Error('--open needs a record: atelier history <study> --open')
    console.log(flags['json'] === true ? json(listing) : formatReport(listed(shelf, listing)))
    return
  }

  const { record, round, others } = findRecord(listing.records, ref)
  if (flags['open'] === true) {
    const file = await fetchPage(dir, shelf, record, round)
    openInBrowser(file)
    console.log(`\n  ${recordRef(record)}\n  ${path.relative(cwd, file)}\n`)
    return
  }
  console.log(flags['json'] === true ? json(record) : formatReport(told(record, round, others)))
}

// ## The list

/** An archived time to the minute. */
const day = (archived: string): string => archived.slice(0, 16).replace('T', ' ')

/** Whether a record settled anything, and on what. */
const outcome = ({ settled, chosen }: StudyRecord): string =>
  settled ? `settled${chosen.length === 0 ? '' : ` on ${chosen.join(', ')}`}` : 'not settled'

/** Every record, a row each, then any that could not be read. */
function listed({ place, repository }: Shelf, { records, unreadable }: Listing): string[] {
  const lines = [
    heading(
      repository.owner === null ? repository.name : `${repository.owner}/${repository.name}`,
      `${records.length} archived`,
      place,
    ),
    '',
    ...(records.length === 0
      ? [
          'nothing archived yet — picking a design archives its study, and so does',
          'atelier archive <study>',
        ]
      : table(
          ['record', 'archived (UTC)', 'by', 'outcome'],
          records.map((record) => [
            recordRef(record),
            day(record.archived),
            record.by,
            outcome(record),
          ]),
        )),
  ]
  if (unreadable.length > 0) {
    lines.push(
      '',
      ...diagnostics(
        unreadable.map(({ at, why }) => ({ level: 'warning', where: at, message: why })),
      ),
    )
  }
  return lines
}

// ## One record

/** A record as text: what was tried, what was said about it and what was chosen. */
function told(record: StudyRecord, only: string | null, others: StudyRecord[]): string[] {
  const { study, commit, archived, by, rounds } = record
  const ref = recordRef(record)
  const lines = [
    heading(study.title, ref),
    '',
    ...fields([
      ['archived', `${day(archived)} UTC by ${by}`],
      ['outcome', outcome(record)],
      ['commit', commit ?? 'none'],
    ]),
  ]
  for (const round of rounds) {
    if (only === null || round.name === only) lines.push(...roundSection(round))
  }
  if (others.length > 0) {
    const rows = others.map((one) => `${recordRef(one)}  ${outcome(one)}`)
    lines.push(...section('other records of this study', [], list(rows)))
  }
  lines.push('', `atelier history ${ref} --open  ·  atelier restore ${ref}`)
  return lines
}

/** One round: its designs, then its notes. */
function roundSection(round: RecordedRound): string[] {
  const body = round.designs.flatMap(designLines)
  if (round.notes.length > 0) body.push('', 'notes', ...list(round.notes, WIDTH - 6))
  return section(
    round.name,
    [round.day, round.missing === null ? null : 'its page is missing, its source is kept'],
    body,
  )
}

/** One design: what it claimed, and what was saved for it. */
function designLines(design: RecordedDesign): string[] {
  const rows: [string, string][] = []
  if (design.saved !== null) rows.push(['saved', JSON.stringify(design.saved)])
  if (design.problem !== null) rows.push(['broken', design.problem])
  const said = [design.claim, design.why].filter((text) => text !== null)
  return [
    '',
    heading(design.title, design.name),
    ...[...said.flatMap((text) => wrap(text, WIDTH - 8)), ...fields(rows, WIDTH - 8)].map(
      (line) => `  ${line}`,
    ),
  ]
}

// ## A page

/** Fetches one round's page into the cache: the round named, else the final, else the last. */
async function fetchPage(
  dir: string,
  shelf: Shelf,
  record: StudyRecord,
  name: string | null,
): Promise<string> {
  const round =
    name === null
      ? record.rounds.findLast(({ html }) => html !== null)
      : record.rounds.find((one) => one.name === name)
  if (round === undefined || round.html === null) {
    throw new Error(
      `${recordRef(record)} has no page${name === null ? '' : ` for ${name}`} — ` +
        `${round?.missing ?? 'none of its rounds rendered'}\n  its source and notes are kept: atelier restore ${recordRef(record)}`,
    )
  }
  const page = await readPart(shelf, record, round.html)
  const { month, slug } = record.study
  const file = path.join(
    dir,
    '.cache',
    'history',
    `${month}-${slug}-${stampOf(record.archived)}-${round.name}.html`,
  )
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, page)
  return file
}
