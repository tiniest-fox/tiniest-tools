import fs from 'node:fs'
import path from 'node:path'
import { syncSkill } from '@tiniestfox/kit/skill'
import { UsageError } from '@tiniestfox/kit/errors'
import { TEMPLATES } from '../lib/paths.ts'

/*
 * `margin init [<dir>]` writes the authoring skill into `<dir>` — the skill directory
 * itself, not a repository root. Without one it is `.claude/skills/margin`, where Claude
 * Code looks; a host that keeps skills elsewhere names the directory. Run again, it
 * rewrites only what differs, so the copy tracks the installed version and a re-run on a
 * current copy is silent.
 */

const DEFAULT_DIR = path.join('.claude', 'skills', 'margin')

const writeSkill = (dir: string): { written: readonly string[]; removed: readonly string[] } =>
  syncSkill(path.join(TEMPLATES, 'skill'), dir)

/**
 * Every other command keeps a copy `init` wrote current, the way the other tools keep
 * theirs. It **refreshes but never creates**: `init` is how a repository opts in. The copy
 * is looked for at the default place in the working directory or any parent. Silent, so
 * `--json` output stays valid JSON.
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
  const sync = writeSkill(path.resolve(cwd, dir))
  if (sync.written.length === 0 && sync.removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of sync.written) console.log(`${dir}/${rel}  written`)
  for (const rel of sync.removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
