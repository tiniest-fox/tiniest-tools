/**
 * `atelier export`, run for a gallery rather than by a person.
 *
 * Both halves of one seam, kept in one file so the message shape is written
 * once. `exporter` is the parent: it forks the CLI and reads the result back.
 * `report` is the child: it hands the result over, and does nothing when there
 * is nobody to hand it to.
 *
 * **A child process, not a call.** The obvious build is to call `exportRound`
 * inside the dev server, and it breaks in two ways that nothing would notice.
 * Vite sets `NODE_ENV=development` in the process that serves the gallery, and a
 * build run in that process bundles development React — 1268 KB against 790 KB
 * for the same round, measured. And `process.cwd()` names the checkout `dev` was
 * started in, where the gallery asking may be a sibling checkout the worktree
 * switcher opened. So the export is the CLI itself, started in the gallery's own
 * checkout with the variable removed: the file is the one `atelier export` writes
 * there, and the run lands in that checkout's `.atelier/.log` like any other.
 *
 * **The result comes back over IPC, never out of the printed lines.** What the
 * command prints is what a refactor is free to change; a message is a promise
 * only this file makes.
 */
import { fork, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isObject } from '@tiniestfox/kit/json'
import { hostRoot } from './paths.ts'

/**
 * The flags a gallery may ask for. `password` is a yes rather than a value: the
 * CLI's bare `--password` generates one, and a gallery shows what was generated.
 */
export type ExportRequest = { ref: string; tweakable: boolean; password: boolean; r2: boolean }

/**
 * What the child says when it is done — the same facts `atelier export` prints,
 * in a shape nothing has to parse. `file` is absolute; `url` is where a publish
 * landed, or null when nothing was sent.
 */
export type ExportReport =
  | {
      ok: true
      file: string
      kb: number
      password: string | null
      url: string | null
      /** The designs whose remote fragments are fixed at the values they were captured at. */
      fixed: string[]
    }
  | { ok: false; error: string }

export type OnExport = (request: ExportRequest) => Promise<ExportReport>

/**
 * The CLI entry, resolved from this module's own location rather than written
 * out. A checkout runs `bin/atelier.ts` and the published package runs
 * `dist/bin/atelier.js`; `tsc` rewrites import specifiers on the way to `dist/`,
 * not a path in a string, so the extension is taken from this file's own.
 */
const HERE = fileURLToPath(import.meta.url)
const ENTRY = path.resolve(path.dirname(HERE), '..', '..', 'bin', `atelier${path.extname(HERE)}`)

/** Enough of the child's stderr to say why it died, and no more. */
const TAIL_LINES = 20

/**
 * Hand the result to whoever forked this process, if anyone did.
 *
 * `process.send` exists only under an IPC channel, so a person running the CLI
 * pays nothing here. The channel is what keeps a forked child alive, so it is
 * hung up once the message is through — the command has said everything it has
 * to say. Settles after the message has left, which is what lets the failure
 * path exit without losing it.
 */
export function report(message: ExportReport): Promise<void> {
  if (process.send === undefined) return Promise.resolve()
  return new Promise((resolve) => {
    const sent = process.send?.(message, () => {
      process.disconnect?.()
      resolve()
    })
    if (sent === undefined) resolve()
  })
}

function parseReport(raw: unknown): ExportReport | null {
  if (!isObject(raw)) return null
  if (raw['ok'] === false) {
    return typeof raw['error'] === 'string' ? { ok: false, error: raw['error'] } : null
  }
  const { file, kb, password, url, fixed } = raw
  if (raw['ok'] !== true || typeof file !== 'string' || typeof kb !== 'number') return null
  if (password !== null && typeof password !== 'string') return null
  if (url !== null && typeof url !== 'string') return null
  if (!Array.isArray(fixed) || !fixed.every((name) => typeof name === 'string')) return null
  return { ok: true, file, kb, password, url, fixed }
}

function argsFor({ ref, tweakable, password, r2 }: ExportRequest): string[] {
  // The ref first, so a bare `--password` has nothing after it to swallow.
  const args = ['export', ref]
  if (tweakable) args.push('--tweakable')
  if (password) args.push('--password')
  if (r2) args.push('--r2')
  return args
}

/**
 * The child's stderr, passed through as it arrives and kept as a tail.
 *
 * Through, because it is the CLI's own output — its failure line, Vite's build
 * warnings — and the person watching the terminal that runs the gallery should
 * see what running the command there would have shown. Kept, for the one case
 * where the child did not report: killed, or dead before the CLI's own catch
 * could send anything.
 */
function tailOf(child: ChildProcess): () => string {
  const lines: string[] = []
  child.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk)
    for (const line of chunk.toString().split('\n')) {
      if (line.trim() !== '') lines.push(line)
    }
    while (lines.length > TAIL_LINES) lines.shift()
  })
  return () => lines.join('\n')
}

/**
 * Settles with whatever the child reported, or with an account of how it died.
 *
 * `close` rather than `exit`: the report rides a pipe, and `exit` can fire
 * with the last message still in it. `error` is `fork` failing outright —
 * no entry to run — which is not followed by either.
 */
function outcome(child: ChildProcess): Promise<ExportReport> {
  const tail = tailOf(child)
  return new Promise((resolve) => {
    let reported: ExportReport | null = null
    child.on('message', (raw: unknown) => {
      reported ??= parseReport(raw)
    })
    child.once('error', (err) => {
      resolve({ ok: false, error: `could not start atelier export: ${err.message}` })
    })
    child.once('close', (code, signal) => {
      if (reported !== null) {
        resolve(reported)
        return
      }
      const how = signal !== null ? `was killed by ${signal}` : `exited with ${code ?? 'no code'}`
      const said = tail()
      resolve({
        ok: false,
        error: `atelier export ${how} without reporting${said === '' ? '' : `\n${said}`}`,
      })
    })
  })
}

/**
 * The export hook for one gallery — `Hooks.onExport`, filled by `atelier dev`
 * for its own checkout and for every sibling it holds.
 *
 * **One at a time per checkout.** Two builds share `.atelier/.cache` and must be
 * serial (`bundle.ts`), and nobody asked for a queue, so a second request while
 * one is running is refused with a sentence rather than lined up behind it. An
 * export started from a terminal at the same time is a separate process and is
 * not seen.
 *
 * The child's output goes where `dev`'s does: it is the CLI's own, and the
 * person watching the terminal that runs the gallery sees what they would have
 * seen running the command there. Stderr passes through a tap on the way, for
 * the failure the report cannot carry — see `tailOf`.
 */
export function exporter(dir: string): OnExport {
  const cwd = hostRoot(dir)
  let running = false

  return async (request) => {
    if (running) {
      throw new Error('an export is already running for this checkout — wait for it to finish')
    }
    running = true
    try {
      // Vite set it to `development` in this process, and a child that inherits
      // it builds development React — see the header. The CLI leaves it unset.
      const env = { ...process.env }
      delete env['NODE_ENV']

      const child = fork(ENTRY, argsFor(request), {
        cwd,
        env,
        // Not this process's: an `--inspect` here would hand the child the same
        // port and kill it on the way in.
        execArgv: [],
        stdio: ['ignore', 'inherit', 'pipe', 'ipc'],
      })
      return await outcome(child)
    } finally {
      running = false
    }
  }
}
