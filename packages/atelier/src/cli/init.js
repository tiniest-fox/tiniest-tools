import fs from 'node:fs'
import path from 'node:path'
import { atelierDir, DIR, TEMPLATES } from '../lib/paths.js'

const GITIGNORE_LINE = `${DIR}/`

function ensureGitignore(root, notes) {
  const file = path.join(root, '.gitignore')
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null

  if (existing !== null) {
    const lines = existing.split('\n').map((l) => l.trim())
    if (lines.includes(GITIGNORE_LINE) || lines.includes(DIR)) return
    const sep = existing.endsWith('\n') || existing === '' ? '' : '\n'
    fs.appendFileSync(file, `${sep}\n# atelier design explorations\n${GITIGNORE_LINE}\n`)
    notes.push(`.gitignore     + ${GITIGNORE_LINE}`)
    return
  }

  fs.writeFileSync(file, `# atelier design explorations\n${GITIGNORE_LINE}\n`)
  notes.push(`.gitignore     created`)
}

function ensureSkill(root, notes) {
  const dest = path.join(root, '.claude', 'skills', 'atelier', 'SKILL.md')
  const source = path.join(TEMPLATES, 'SKILL.md')
  const next = fs.readFileSync(source, 'utf8')

  if (fs.existsSync(dest) && fs.readFileSync(dest, 'utf8') === next) return

  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const existed = fs.existsSync(dest)
  fs.writeFileSync(dest, next)
  notes.push(`${path.relative(root, dest)}  ${existed ? 'updated' : 'created'}`)
}

/**
 * The host repo's tsconfig usually scopes itself to src/, but if it sweeps the
 * whole tree it will try to typecheck variants. Say so rather than editing it.
 */
function warnTsconfig(root, notes) {
  const file = path.join(root, 'tsconfig.json')
  if (!fs.existsSync(file)) return
  let config
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, ''))
  } catch {
    return
  }
  const include = config.include
  const exclude = config.exclude ?? []
  if (exclude.some((e) => e.includes(DIR))) return

  const sweeps = !include || include.some((p) => p === '.' || p.startsWith('**') || p === './')
  if (sweeps) {
    notes.push(`note: tsconfig.json has no narrow "include" — add "${DIR}" to its "exclude" to keep variants out of \`tsc\``)
  }
}

/** Idempotent. Safe to call from every command. */
export function ensureInit(cwd = process.cwd()) {
  const dir = atelierDir(cwd)
  const notes = []
  const created = !fs.existsSync(dir)

  fs.mkdirSync(dir, { recursive: true })
  if (created) notes.push(`${DIR}/        created`)

  // Both are generated: kept in step with the package rather than with the repo,
  // so a stale copy heals on the next command.
  for (const [name, source] of [
    ['atelier.ts', 'atelier.ts'],
    // Read by an agent working in here. Says that explorations are dated scratch
    // and must not be refactored to track the app — the one instinct most likely
    // to quietly destroy the record of why something was decided.
    ['CLAUDE.md', 'scratch-CLAUDE.md'],
  ]) {
    const dest = path.join(dir, name)
    const next = fs.readFileSync(path.join(TEMPLATES, source), 'utf8')
    if (fs.existsSync(dest) && fs.readFileSync(dest, 'utf8') === next) continue
    const existed = fs.existsSync(dest)
    fs.writeFileSync(dest, next)
    if (!created) notes.push(`${DIR}/${name}  ${existed ? 'updated' : 'created'}`)
  }

  ensureGitignore(cwd, notes)
  ensureSkill(cwd, notes)
  warnTsconfig(cwd, notes)

  return { dir, notes }
}

export async function init(argv, cwd) {
  const { dir, notes } = ensureInit(cwd)
  console.log(`\n  atelier ready in ${path.relative(cwd, dir) || dir}\n`)
  for (const note of notes) console.log(`    ${note}`)
  console.log(`\n  Next:  atelier new <project-name>\n`)
}
