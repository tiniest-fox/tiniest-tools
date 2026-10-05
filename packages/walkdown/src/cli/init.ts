import fs from 'node:fs'
import path from 'node:path'
import { type SharedSkillSync, syncPseudoSkill, syncSkill } from '@tiniestfox/kit/skill'
import { UsageError } from '@tiniestfox/kit/errors'
import { TEMPLATES } from '../lib/paths.ts'

/*
 * `walkdown init [<dir>]` writes the authoring skill into `<dir>` — the skill directory
 * itself, not a repository root. Without one it is `.claude/skills/walkdown`, where Claude
 * Code looks and where atelier writes its own; a host that keeps skills elsewhere
 * (`.agents/skills/walkdown`) names the directory. Beside it goes the kit's `pseudo` skill,
 * the notation a sketch is written in, which the walkdown skill points to rather than
 * restating. Run again, it rewrites only what differs, so the copies track the installed
 * version and a re-run on current copies is silent.
 */

const DEFAULT_DIR = path.join('.claude', 'skills', 'walkdown')

export interface InitResult {
  readonly dir: string
  readonly written: readonly string[]
  readonly removed: readonly string[]
  /** The `pseudo` skill, written beside the walkdown skill's directory. */
  readonly pseudo: SharedSkillSync
}

export function writeSkill(dir: string): InitResult {
  return { dir, ...syncSkill(path.join(TEMPLATES, 'skill'), dir), pseudo: syncPseudoSkill(dir) }
}

/**
 * Every other command keeps a copy `init` wrote current, the way atelier's commands keep
 * theirs: otherwise a repository keeps teaching the skill of whichever version first ran
 * `init` there, with nothing to say it has gone stale.
 *
 * It **refreshes but never creates**. Running `walkdown reference` somewhere should not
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
  report(dir, result)
  report(path.join(path.dirname(dir), 'pseudo'), result.pseudo)
}

/** What one skill's sync changed, each path as the directory was named. */
function report(dir: string, sync: { written: readonly string[]; removed: readonly string[] }) {
  if (sync.written.length === 0 && sync.removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of sync.written) console.log(`${dir}/${rel}  written`)
  for (const rel of sync.removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
