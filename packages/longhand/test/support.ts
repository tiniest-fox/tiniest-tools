import fs from 'node:fs'
import path from 'node:path'
import { packageRoot } from '@tiniestfox/kit/paths'
import type { Doc, Part } from '../src/read/model.ts'

export const ROOT = packageRoot(import.meta.url)

/** A fixture's text, by its name under `fixtures/`. */
export const fixture = (name: string): string =>
  fs.readFileSync(path.join(ROOT, 'fixtures', name), 'utf8')

/** A document's parts, or a failure naming what it was instead. */
export function partsOf(doc: Doc): readonly Part[] {
  if (doc.kind !== 'convention') throw new Error(`read as ${doc.kind}, not by the convention`)
  return doc.parts
}

/** The one section by this name. */
export function sectionOf(doc: Doc, name: string): Extract<Part, { t: 'section' }> {
  const s = partsOf(doc).find((p) => p.t === 'section' && p.name === name)
  if (s?.t !== 'section') throw new Error(`no section ${name}`)
  return s
}
