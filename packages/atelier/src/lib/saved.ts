import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '@tiniestfox/kit/json'
import type { Round } from './paths.ts'

/**
 * What the user settled on, tolerant of both shapes ever written to disk.
 *
 * One reader of the envelope, so nothing that reads a save can disagree about
 * what one is: `atelier brief` prints these, `atelier export` bakes them into the
 * file it emits, the capture pass renders at them, and the dev server compares
 * what is on screen against them before an export is offered.
 */
export function savedValues(round: Round, name: string): Record<string, unknown> | null {
  const file = path.join(round.savedDir, `${name}.json`)
  if (!fs.existsSync(file)) return null
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(parsed)) return null
  // Saves written before the envelope existed are a bare values object. Both
  // shapes are on disk, and an old round is exactly the one needing a brief.
  const values = parsed['values']
  return isObject(values) ? values : parsed
}
