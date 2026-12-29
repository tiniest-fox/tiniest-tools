// # Making a record
//
// Everything a record holds, gathered before any of it is sent. How a round is rendered is
// handed in, because rendering is a command's work and this folder is also read by the
// gallery.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git } from '@tiniestfox/kit/git'
import { referencesOf, setHome } from '../lib/inspiration.ts'
import { noteLines, type NotesHome, pickedFrom } from '../lib/notes.ts'
import { currentDay, hostRoot, type Round, type Study } from '../lib/paths.ts'
import { savedValues } from '../lib/saved.ts'
import { fingerprintOf, hashFiles, pack } from './contents.ts'
import {
  FORMAT,
  MANIFEST,
  pageFor,
  pictureFor,
  SOURCE,
  type RecordedInspiration,
  type RecordedRound,
  type Repository,
  type StudyRecord,
} from './record.ts'

/** One design as it was drawn, or why it was not. */
export type RenderedDesign = {
  title: string | null
  claim: string | null
  why: string | null
  picture: Buffer | null
  problem: string | null
}

/** One round as it was drawn: its page or why there is none, and each design in order. */
export type RenderedRound = {
  html: Buffer | null
  missing: string | null
  designs: RenderedDesign[]
}

/** Draws every round of a study, answering for one that does not render. */
export type Render = (study: Study) => Promise<RenderedRound[]>

/** One object to store, by its path inside the record. */
export type Part = { at: string; body: Buffer; type: string }

/** A record ready to send: its manifest, and what the manifest names. */
export type Built = { record: StudyRecord; parts: Part[]; manifest: Part }

const HTML = 'text/html; charset=utf-8'

/** Gathers one study's record. The study's own files are only read. */
export async function buildRecord(
  dir: string,
  study: Study,
  repository: Repository,
  render: Render,
): Promise<Built> {
  const files = hashFiles(study.dir)
  const inspiration = recordedSet(study)
  const source = await sourceOf(study, Object.keys(files))
  const drawn = await render(study)
  // Drawing takes long enough for somebody to save a design meanwhile, and a record whose
  // pages and source disagree can never be put right.
  if (fingerprintOf(hashFiles(study.dir)) !== fingerprintOf(files)) {
    throw new Error(`${study.id} changed while it was being archived — run it again`)
  }

  const parts: Part[] = [{ at: SOURCE, body: source, type: 'application/gzip' }]
  const rounds = study.rounds.map((round, i) => recorded(round, drawn[i], parts))
  const settled = study.rounds.find((round) => round.final)
  const record: StudyRecord = {
    format: FORMAT,
    study: { month: study.month, slug: study.slug, title: study.title },
    repository,
    commit: git(hostRoot(dir), ['rev-parse', 'HEAD']),
    archived: new Date().toISOString(),
    by: author(hostRoot(dir)),
    settled: settled !== undefined,
    chosen: settled === undefined ? [] : pickedFrom(settled),
    rounds,
    inspiration,
    source: SOURCE,
    files,
    fingerprint: fingerprintOf(files),
  }
  const manifest: Part = {
    at: MANIFEST,
    body: Buffer.from(`${JSON.stringify(record, null, 2)}\n`),
    type: 'application/json',
  }
  return { record, parts, manifest }
}

/** The study's files as one compressed archive. */
async function sourceOf(study: Study, files: string[]): Promise<Buffer> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-archive-'))
  try {
    const out = path.join(scratch, SOURCE)
    await pack(study.dir, files, out, scratch)
    return fs.readFileSync(out)
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

/** One round's entry in the manifest, putting its page and pictures among the parts. */
function recorded(round: Round, drawn: RenderedRound | undefined, parts: Part[]): RecordedRound {
  const html = drawn?.html ?? null
  if (html !== null) parts.push({ at: pageFor(round.name), body: html, type: HTML })

  return {
    name: round.name,
    day: round.created === 0 ? null : currentDay(new Date(round.created)),
    notes: notesIn(round),
    html: html === null ? null : pageFor(round.name),
    missing: html === null ? (drawn?.missing ?? 'it was not rendered') : null,
    designs: round.designs.map((design, i) => {
      const seen = drawn?.designs[i]
      const picture = seen?.picture ?? null
      const at = pictureFor(round.name, design.name)
      if (picture !== null) parts.push({ at, body: picture, type: 'image/png' })
      return {
        name: design.name,
        title: seen?.title ?? design.name,
        claim: seen?.claim ?? null,
        why: seen?.why ?? null,
        saved: savedValues(round, design.name),
        picture: picture === null ? null : at,
        problem: seen?.problem ?? null,
      }
    }),
  }
}

/** The notes a folder keeps, without their bullets. */
const notesIn = (home: NotesHome): string[] =>
  noteLines(home).map((line) => line.replace(/^- /, ''))

/** The study's references, for a manifest that can be read without unpacking the pictures. */
function recordedSet(study: Study): RecordedInspiration | null {
  if (study.references.length === 0) return null
  const references = referencesOf(study).map((one) => ({
    n: one.n,
    name: one.name,
    url: one.url,
    line: one.line,
    addedBy: one.addedBy,
    day: one.day,
    approval: one.approval,
    notes: notesIn(one),
    picture:
      one.picture === null
        ? null
        : path.relative(study.dir, one.picture.file).split(path.sep).join('/'),
    problem: one.problem,
  }))
  return { references, notes: notesIn(setHome(study)) }
}

/** Who is archiving, as they sign their commits, or as they log in to this machine. */
export function author(root: string): string {
  const name = git(root, ['config', 'user.name'])
  return name === null || name === '' ? os.userInfo().username : name
}
