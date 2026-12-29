// # `atelier history`
//
// What the archive holds for this repository. Bare, it lists every record; with a ref it
// prints one as text; `--open` fetches a round's page. All of it comes from the archive, so
// it works in a checkout that has never had the study.

import fs from 'node:fs'
import path from 'node:path'
import { stampOf } from '@tiniestfox/kit/archive/record'
import type { Listing, OpenStore, Shelf } from '@tiniestfox/kit/archive/shelf'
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
import type {
  RecordedDesign,
  RecordedInspiration,
  RecordedRound,
  StudyRecord,
} from '../archive/record.ts'
import { findRecord, listRecords, openShelf, readPart, recordRef } from '../archive/shelf.ts'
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
const outcome = ({ settled, chosen, rounds }: StudyRecord): string => {
  if (rounds.length === 0) return 'references only'
  return settled ? `settled${chosen.length === 0 ? '' : ` on ${chosen.join(', ')}`}` : 'not settled'
}

/** Every record, a row each, then any that could not be read. */
function listed(
  { place, repository }: Shelf,
  { records, unreadable }: Listing<StudyRecord>,
): string[] {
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
  const { study, commit, archived, by, rounds, inspiration } = record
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
  if (only === null && inspiration !== null) lines.push(...inspirationSection(inspiration))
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

/** The references: what each was, what was said about it, and whether it was approved. */
function inspirationSection({ references, notes }: RecordedInspiration): string[] {
  const body = references.flatMap((one) => {
    const by = one.approval?.by === 'agent' ? ', recorded by the agent' : ''
    const rows: [string, string][] = []
    if (one.line !== null) rows.push(['look at', one.line])
    if (one.url !== null) rows.push(['link', one.url])
    if (one.problem !== null) rows.push(['picture', `none — ${one.problem}`])
    for (const note of one.notes) rows.push(['note', note])
    return [
      '',
      heading(
        `${one.n}  ${one.name}`,
        one.approval?.approved === true ? `approved${by}` : `not approved${by}`,
        one.addedBy === 'you' ? 'added by the person' : null,
      ),
      ...fields(rows, WIDTH - 8).map((line) => `  ${line}`),
    ]
  })
  if (notes.length > 0) body.push('', 'notes', ...list(notes, WIDTH - 6))
  return section('inspiration', ['its pictures are in the source'], body)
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
  if (record.rounds.length === 0) {
    const ref = recordRef(record)
    throw new Error(
      `${ref} has only references, so it has no page — read them with atelier history ${ref}, or see their pictures with atelier restore ${ref}`,
    )
  }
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
