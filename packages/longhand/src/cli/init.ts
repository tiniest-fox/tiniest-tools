// # `longhand init`
//
// `longhand init [<dir>]` writes the skill into `<dir>`, the skill directory itself;
// `.claude/skills/longhand` without one. Run again, it rewrites only what differs, so the copy
// tracks the installed version.

import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from '@tiniestfox/kit/errors'
import { syncSkill, type SkillSync } from '@tiniestfox/kit/skill'
import { TEMPLATES } from '../paths.ts'

/** Where the skill goes when no directory is named, from the repository's root. */
const DEFAULT_DIR = path.join('.claude', 'skills', 'longhand')

/** The shipped skill written into a directory, only what differs. */
const writeSkill = (dir: string): SkillSync => syncSkill(path.join(TEMPLATES, 'skill'), dir)

/**
 * Every other command keeps a copy `init` wrote current, as the other tools do, so a
 * repository never teaches the convention of whichever version first ran `init` there. It
 * refreshes but never creates: `init` is how a repository opts in. Silent, so `--json` output
 * stays JSON.
 */
export function refreshSkill(cwd: string): void {
  let dir = path.resolve(cwd)
  for (;;) {
    const skill = path.join(dir, DEFAULT_DIR)
    if (fs.existsSync(path.join(skill, 'SKILL.md'))) {
      writeSkill(skill)
      return
    }
    const parent = path.dirname(dir)
    if (parent === dir) return
    dir = parent
  }
}

/** The command: the skill written, and each file it wrote or removed. */
export function init(argv: string[], cwd: string): void {
  const named = argv[0]
  if (named?.startsWith('-') === true) throw new UsageError(`init takes a directory, not ${named}`)
  const dir = named ?? DEFAULT_DIR
  const { written, removed } = writeSkill(path.resolve(cwd, dir))
  if (written.length === 0 && removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of written) console.log(`${dir}/${rel}  written`)
  for (const rel of removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
