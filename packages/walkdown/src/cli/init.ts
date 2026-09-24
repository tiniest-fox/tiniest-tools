import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from '../lib/errors.ts'
import { TEMPLATES } from '../lib/paths.ts'

/*
 * `walkdown init <dir>` writes the authoring skill into `<dir>` — the skill directory
 * itself, not a repository root, because this tool assumes nothing about where a host
 * keeps its skills (`.claude/skills/walkdown` and `.agents/skills/walkdown` are both
 * common). Run again, it rewrites only what differs, so the copy tracks the installed
 * version and a re-run on a current copy is silent.
 */

/** Every file under `dir`, as a `/`-joined path relative to it. */
function filesUnder(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) return filesUnder(path.join(dir, entry.name), rel)
    return entry.isFile() ? [rel] : []
  })
}

/** Writes only what differs. Returns what it touched. */
function syncTree(sourceDir: string, destDir: string, shipped: readonly string[]): string[] {
  const written: string[] = []
  for (const rel of shipped) {
    const dest = path.join(destDir, rel)
    const next = fs.readFileSync(path.join(sourceDir, rel), 'utf8')
    if (fs.existsSync(dest) && fs.readFileSync(dest, 'utf8') === next) continue
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, next)
    written.push(rel)
  }
  return written
}

/*
 * A reference this package has stopped shipping is deleted rather than left behind:
 * nothing else would remove it, and a stale reference is still found by an agent reading
 * the directory. Only `references/` is swept. The top level of the skill directory is
 * somewhere a host might keep a file of its own, and deleting that is the worse failure.
 */
function pruneReferences(destDir: string, shipped: ReadonlySet<string>): string[] {
  const dir = path.join(destDir, 'references')
  if (!fs.existsSync(dir)) return []
  const gone: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || shipped.has(`references/${entry.name}`)) continue
    fs.rmSync(path.join(dir, entry.name))
    gone.push(`references/${entry.name}`)
  }
  return gone
}

export interface InitResult {
  readonly dir: string
  readonly written: readonly string[]
  readonly removed: readonly string[]
}

export function writeSkill(dir: string): InitResult {
  const sourceDir = path.join(TEMPLATES, 'skill')
  const shipped = filesUnder(sourceDir)
  const written = syncTree(sourceDir, dir, shipped)
  const removed = pruneReferences(dir, new Set(shipped))
  return { dir, written, removed }
}

export function init(argv: string[]): void {
  const dir = argv[0]
  if (dir === undefined || dir.startsWith('-')) {
    throw new UsageError(
      'walkdown init <dir> — the directory the skill is written into, e.g. .claude/skills/walkdown',
    )
  }
  const result = writeSkill(path.resolve(dir))
  if (result.written.length === 0 && result.removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of result.written) console.log(`${dir}/${rel}  written`)
  for (const rel of result.removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
