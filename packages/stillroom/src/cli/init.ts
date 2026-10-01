import fs from 'node:fs'
import path from 'node:path'
import { syncSkill } from '@tiniestfox/kit/skill'
import { UsageError } from '@tiniestfox/kit/errors'
import { TEMPLATES } from '../lib/paths.ts'

/*
 * `stillroom init [<dir>]` writes the authoring skill into `<dir>` — the skill directory
 * itself, not a repository root. Without one it is `.claude/skills/stillroom`, where Claude
 * Code looks and where atelier writes its own; a host that keeps skills elsewhere
 * (`.agents/skills/stillroom`) names the directory. Run again, it rewrites only what
 * differs, so the copy tracks the installed version and a re-run on a current copy is
 * silent.
 */

const DEFAULT_DIR = path.join('.claude', 'skills', 'stillroom')

export interface InitResult {
  readonly dir: string
  readonly written: readonly string[]
  readonly removed: readonly string[]
}

export function writeSkill(dir: string): InitResult {
  return { dir, ...syncSkill(path.join(TEMPLATES, 'skill'), dir) }
}

/**
 * Every other command keeps a copy `init` wrote current, the way atelier's commands keep
 * theirs: otherwise a repository keeps teaching the skill of whichever version first ran
 * `init` there, with nothing to say it has gone stale.
 *
 * It **refreshes but never creates**. Running `stillroom check` somewhere should not
 * leave a skill folder behind in a repository that never asked for one; `init` is how a
 * repository opts in. The copy is looked for at the default place in the working
 * directory or any parent, so a host that named another directory refreshes by running
 * `init` with it again. Silent, so `--json` output stays valid JSON.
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

export function init(argv: string[], cwd: string): void {
  const named = argv[0]
  if (named?.startsWith('-') === true) throw new UsageError(`init takes a directory, not ${named}`)
  const dir = named ?? DEFAULT_DIR
  const result = writeSkill(path.resolve(cwd, dir))
  if (result.written.length === 0 && result.removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of result.written) console.log(`${dir}/${rel}  written`)
  for (const rel of result.removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
