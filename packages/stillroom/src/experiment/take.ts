import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from '@tiniestfox/kit/errors'
import { parse as parseYaml } from 'yaml'
import { FILES, KEPT, NAME, TAKE_OWN, type TakeAddress } from './format.ts'
import { ensureIgnored, experimentsDir, foldersIn } from './place.ts'

/*
 * `take` scaffolds an attempt: a new folder in a phase, holding a copy of the source take's
 * code, `pipeline.yaml`, inputs, lenses, `files.yaml`, `gold.yaml` and `overview.yaml`, and a
 * fresh `take.yaml` that records where it came from. What belongs to the attempt that wrote
 * it — its notes, its exhibits, its runs — is left behind, so a new take starts with nothing it
 * did not do. The agent then edits the copy and runs it.
 */

export interface Scaffolded {
  readonly dir: string
  /** `<phase>/<take>` it was copied from, or `null` for an empty start. */
  readonly from: string | null
  readonly copied: readonly string[]
}

/** When the take was created, from its `take.yaml`, for finding a phase's newest. */
function createdOf(takeDir: string): string {
  const file = path.join(takeDir, FILES.take)
  if (!fs.existsSync(file)) return ''
  const value: unknown = parseYaml(fs.readFileSync(file, 'utf8'))
  if (typeof value !== 'object' || value === null || !('created' in value)) return ''
  return typeof value.created === 'string' ? value.created : ''
}

/** The phase's newest take, the default source: by `created`, then by name. */
function newestIn(phaseDir: string): string | null {
  const takes = foldersIn(phaseDir).map((t) => ({
    t,
    created: createdOf(path.join(phaseDir, t)),
  }))
  const sorted = takes.toSorted(
    (a, b) => a.created.localeCompare(b.created) || a.t.localeCompare(b.t),
  )
  return sorted.at(-1)?.t ?? null
}

/** `--from` names a take in the same phase, or `<phase>/<take>` in another. */
function sourceOf(expDir: string, at: TakeAddress, from: string | undefined): string | null {
  if (from === undefined) {
    const newest = newestIn(path.join(expDir, at.phase))
    return newest === null ? null : `${at.phase}/${newest}`
  }
  const parts = from.split('/')
  const rel = parts.length === 1 ? `${at.phase}/${from}` : from
  if (parts.length > 2 || !parts.every((p) => NAME.test(p))) {
    throw new UsageError(`--from takes <take> or <phase>/<take>, not ${from}`)
  }
  if (!fs.existsSync(path.join(expDir, rel))) {
    throw new UsageError(`--from: no take ${at.experiment}/${rel}`)
  }
  return rel
}

function copyForward(from: string, to: string, rel = ''): string[] {
  return fs.readdirSync(path.join(from, rel), { withFileTypes: true }).flatMap((e) => {
    const name = rel === '' ? e.name : `${rel}/${e.name}`
    if (rel === '' && TAKE_OWN.some((own) => own === e.name)) return []
    if (e.isDirectory()) {
      fs.mkdirSync(path.join(to, name), { recursive: true })
      return copyForward(from, to, name)
    }
    if (!e.isFile()) return []
    fs.copyFileSync(path.join(from, name), path.join(to, name))
    // A copy is otherwise as new as the moment it was made, in whatever order the folder
    // listed, and `check` compares `files.yaml`'s time with its files' to find a stale note.
    const { atime, mtime } = fs.statSync(path.join(from, name))
    fs.utimesSync(path.join(to, name), atime, mtime)
    return [name]
  })
}

/**
 * Only what a pipeline cannot say: what it reads comes from `pipeline.yaml`, and on how much
 * from its latest run. `from` is written so the page marks each file's change against the take
 * it was copied from, which is not always the one before it in the phase.
 */
function takeYaml(at: TakeAddress, from: string | null, now: Date): string {
  return [
    `created: ${now.toISOString()}`,
    ...(from === null ? [] : [`from: ${from}`]),
    `# reads come from ${FILES.pipeline}, and the run kind from \`stillroom run\``,
    '# intent: what this take tries, compared with the take it came from, in a sentence; write it now, before it runs',
    '# verdict: once it has run, how it compares with the take it came from and the kept take',
    '# measure: {label: flagged, kind: pass, value: 6, of: 128}   # kind: yield, pass, labels or score',
    '',
  ].join('\n')
}

export function scaffoldTake(
  root: string,
  at: TakeAddress,
  options: { readonly from?: string | undefined; readonly now?: Date },
): Scaffolded {
  const expDir = path.join(experimentsDir(root), at.experiment)
  const dir = path.join(expDir, at.phase, at.take)
  if (fs.existsSync(dir))
    throw new UsageError(`${at.experiment}/${at.phase}/${at.take} already exists`)
  if (at.take === KEPT)
    throw new UsageError(
      `${KEPT} is reserved: an overview or Results card writes <phase>/${KEPT} for the phase's kept take`,
    )
  const from = sourceOf(expDir, at, options.from)
  ensureIgnored(root)
  fs.mkdirSync(dir, { recursive: true })
  const copied = from === null ? [] : copyForward(path.join(expDir, from), dir)
  fs.writeFileSync(path.join(dir, FILES.take), takeYaml(at, from, options.now ?? new Date()))
  return { dir, from, copied }
}
