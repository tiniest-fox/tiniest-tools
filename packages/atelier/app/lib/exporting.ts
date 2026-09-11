import type { Values } from './controls'
import { isRecord } from './json'

/**
 * The dev server's export routes, as the chrome asks them.
 *
 * Three questions, in the order the control asks them: what a publish would do,
 * which designs would go out at values other than the ones on screen, and the
 * export itself. `src/vite/exportRoutes.ts` is the half that answers. The
 * download is not a question — it is a link the export answer carries, and the
 * browser is pointed at it.
 *
 * Each rejects with what the server said, the way `openWorktree` does: the
 * control keeps the message on screen until it is dismissed, so a generic one
 * would be the thing a person reads.
 */

/** One design the file carries, and what this browser holds for it. */
export type ExportDesign = {
  id: string
  /** The name on screen. */
  name: string
  /** The file's name, which is the name of its `saved/<slug>.json`. */
  slug: string
  /**
   * The values on screen, for a design this browser has moved — or null for
   * one it never has. Null is never sent: a design nobody touched has nothing
   * to save, and saving it would write its defaults over a decision.
   */
  values: Values | null
}

/** What the control acts on: the round on its grid, or the design alone in focus. */
export type ExportTarget = {
  /** The ref `atelier export` takes — the round's id, or the design's. */
  ref: string
  alone: boolean
  /** What the cell says, which is what Prompt says: "Round", or the design's name. */
  short: string
  title: string
  sub: string
  designs: ExportDesign[]
}

export type ExportChoice = { tweakable: boolean; sealed: boolean; r2: boolean }

export type PublishCheck = { blocked: string | null; bucket: string | null; key: string }

export type ExportAnswer = {
  file: string
  download: string | null
  url: string | null
  password: string | null
  kb: number
  /** The designs whose remote fragments are fixed at the values they were captured at. */
  fixed: string[]
}

async function ask(route: string, body: unknown): Promise<Record<string, unknown>> {
  const answer: unknown = await fetch(`/__atelier/${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((res) => res.json().catch(() => null))

  if (!isRecord(answer)) throw new Error('the gallery answered with something unreadable')
  if (answer['ok'] !== true) {
    const said = answer['error']
    throw new Error(typeof said === 'string' ? said : `${route} failed`)
  }
  return answer
}

function strings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
}

function stringOrNull(raw: unknown): string | null {
  return typeof raw === 'string' ? raw : null
}

/** Which of these designs would go out at values other than the ones on screen. */
export async function askUnsaved(designs: ExportDesign[]): Promise<string[]> {
  const values: Record<string, Values> = {}
  for (const design of designs) if (design.values !== null) values[design.id] = design.values
  if (Object.keys(values).length === 0) return []
  return strings((await ask('unsaved', { values }))['differ'])
}

/** Why a publish cannot run, or where it would land. */
export async function askPublish(ref: string): Promise<PublishCheck> {
  const answer = await ask('publish', { ref })
  return {
    blocked: stringOrNull(answer['blocked']),
    bucket: stringOrNull(answer['bucket']),
    key: typeof answer['key'] === 'string' ? answer['key'] : '',
  }
}

/** The export itself. Resolves when the file is written, or sent. */
export async function runExport(ref: string, choice: ExportChoice): Promise<ExportAnswer> {
  const answer = await ask('export', {
    ref,
    tweakable: choice.tweakable,
    // A yes rather than a value: the server generates one, as bare `--password` does.
    password: choice.sealed,
    r2: choice.r2,
  })
  return {
    file: typeof answer['file'] === 'string' ? answer['file'] : '',
    download: stringOrNull(answer['download']),
    url: stringOrNull(answer['url']),
    password: stringOrNull(answer['password']),
    kb: typeof answer['kb'] === 'number' ? answer['kb'] : 0,
    fixed: strings(answer['fixed']),
  }
}
