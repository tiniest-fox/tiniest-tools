// # Where this repository archives
//
// `.experiments/stillroom.config.json`, committed, so a teammate, an agent and a new worktree
// all archive to the same place. Separate from atelier's setting, because designs and data may
// need different readers.

import fs from 'node:fs'
import path from 'node:path'
import { type Place, readPlace } from '@tiniestfox/kit/archive/place'
import { messageOf } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { isObject } from '@tiniestfox/kit/json'
import { CONFIG, EXPERIMENTS_DIR } from '../experiment/format.ts'

/** The config file, from the repository's root. */
export const CONFIG_PATH = `${EXPERIMENTS_DIR}/${CONFIG}`

/** The most a record holds, before compression, unless the config says otherwise. */
const LIMIT_MB = 100

/** Where records go, and how large one may be. */
export type ArchiveConfig = {
  /** Null when the repository names no archive. */
  place: Place | null
  /** In bytes. */
  limit: number
}

/** The keys `"archive"` may hold. */
const KNOWN = new Set(['in', 'remote', 'bucket', 'account', 'limitMB'])

/** The repository's archive setting. A key it does not know is refused by name, as in YAML. */
export function readConfig(root: string): ArchiveConfig {
  const file = path.join(root, EXPERIMENTS_DIR, CONFIG)
  const usual = LIMIT_MB * (1 << 20)
  if (!fs.existsSync(file)) return { place: null, limit: usual }
  let raw: unknown
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    throw new Error(`${CONFIG_PATH} is not JSON — ${messageOf(err)}`, { cause: err })
  }
  if (!isObject(raw)) throw new Error(`${CONFIG_PATH} must hold an object`)
  const odd = Object.keys(raw).find((key) => key !== 'archive')
  if (odd !== undefined) throw new Error(`${CONFIG_PATH}: there is no setting "${odd}"`)
  const archive = raw['archive']
  if (archive === undefined) return { place: null, limit: usual }
  if (!isObject(archive)) throw new Error(`${CONFIG_PATH}: "archive" must be an object`)
  const stray = Object.keys(archive).find((key) => !KNOWN.has(key))
  if (stray !== undefined) {
    throw new Error(`${CONFIG_PATH}: there is no setting "archive.${stray}"`)
  }
  const { limitMB = LIMIT_MB } = archive
  if (typeof limitMB !== 'number' || !(limitMB > 0)) {
    throw new Error(`${CONFIG_PATH}: "archive.limitMB" must be a number of megabytes`)
  }
  const place = readPlace(archive, CONFIG_PATH)
  // Somebody agrees to a bucket by name, and two accounts can each have one of that name.
  if (place.in === 'r2' && place.account === null) {
    throw new Error(
      `${CONFIG_PATH}: name the bucket's Cloudflare account in "archive.account", so what a person agrees to is one bucket — npx wrangler whoami lists their IDs`,
    )
  }
  return { place, limit: limitMB * (1 << 20) }
}

/**
 * What to change for git to carry the config file, or null when it already does.
 *
 * An `.experiments/.gitignore` from before there was a config hides it, and stillroom never
 * rewrites that file, so the person is told the line to add.
 */
export function ignoredConfig(root: string): string | null {
  // Asked twice, because `-v` also answers for the line that lets a file back in.
  if (git(root, ['check-ignore', '--', CONFIG_PATH]) === null) return null
  const said = git(root, ['check-ignore', '-v', '--', CONFIG_PATH]) ?? ''
  // `<file>:<line>:<pattern>`, a tab, then the path asked about.
  const [, where = '.gitignore', , pattern = ''] = /^(.*):(\d+):(.*)\t/.exec(said) ?? []
  const why = `git ignores ${CONFIG_PATH}, so teammates will not find the archive`
  if (where === `${EXPERIMENTS_DIR}/.gitignore`) return `${why} — add to ${where}:  !${CONFIG}`
  return `${why} — in ${where}, replace "${pattern}" with "/${EXPERIMENTS_DIR}/*" and "!/${CONFIG_PATH}"`
}
