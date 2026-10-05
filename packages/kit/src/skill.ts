import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/*
 * A tool ships its authoring skill as a directory of text and writes it into a host
 * repository. Run again, it rewrites only what differs, so the copy tracks the installed
 * version and a re-run on a current copy writes nothing. Where the copy goes and when it is
 * refreshed are the tool's to decide: this only makes one directory match another.
 */

/** Every file under `dir`, as a `/`-joined path relative to it. */
export function filesUnder(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) return filesUnder(path.join(dir, entry.name), rel)
    return entry.isFile() ? [rel] : []
  })
}

/** Writes only what differs. Returns what it touched. */
export function syncTree(sourceDir: string, destDir: string, shipped: readonly string[]): string[] {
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
 * A reference the tool has stopped shipping is deleted rather than left behind: nothing
 * else would ever remove it, and a stale reference is still found by an agent reading the
 * directory, which is the worst state a draft can be in.
 *
 * Only `references/` is swept. The top level of the skill directory is somewhere a host
 * might keep a file of its own, and deleting that to tidy up after ourselves is a worse
 * failure than the stale file this avoids.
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

export interface SkillSync {
  /** Paths relative to the skill directory, `/`-joined. */
  readonly written: readonly string[]
  readonly removed: readonly string[]
}

/** Makes `destDir` hold what `sourceDir` ships. */
export function syncSkill(sourceDir: string, destDir: string): SkillSync {
  const shipped = filesUnder(sourceDir)
  const written = syncTree(sourceDir, destDir, shipped)
  const removed = pruneReferences(destDir, new Set(shipped))
  return { written, removed }
}

/*
 * Skills the kit ships for more than one tool, under `src/skills/`. A tool's build copies
 * them into its `dist/kit/` with the kit's other files that are not TypeScript (`vendor.ts`),
 * so they sit beside this file's compiled copy as they sit beside it here.
 */
const KIT_SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'skills')

export interface SharedSkillSync extends SkillSync {
  /** Where the shared skill was written. */
  readonly dir: string
}

/**
 * Writes the `pseudo` skill, the one notation a tool's pages draw pseudo-code in, beside a
 * tool's own skill directory: `.claude/skills/pseudo` next to `.claude/skills/walkdown`. Each
 * tool that draws pseudo installs it, and the last to run wins, which is harmless while the
 * tools release together.
 */
export function syncPseudoSkill(toolSkillDir: string): SharedSkillSync {
  const dir = path.join(path.dirname(path.resolve(toolSkillDir)), 'pseudo')
  return { dir, ...syncSkill(path.join(KIT_SKILLS, 'pseudo'), dir) }
}
