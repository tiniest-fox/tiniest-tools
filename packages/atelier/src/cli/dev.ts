import path from 'node:path'
import type { Browser } from 'playwright'
import { asString, parseArgs } from '../lib/args.ts'
import { discover, requireAtelierDir } from '../lib/paths.ts'
import { clearRunning, findRunning, noteRunning } from '../lib/running.ts'
import type { Hooks } from '../vite/server.ts'
import { startServer } from '../vite/server.ts'
import { captureDesign } from './shot.ts'

/** One browser for the whole session; started on the first Save, not before. */
function lazyBrowser(): { get: () => Promise<Browser>; close: () => Promise<void> } {
  let pending: Promise<Browser> | null = null
  return {
    get() {
      pending ??= import('playwright').then(({ chromium }) => chromium.launch())
      return pending
    },
    async close() {
      if (pending === null) return
      await pending.then((b) => b.close()).catch(() => {})
    },
  }
}

export async function dev(argv: string[], cwd: string): Promise<void> {
  const { flags } = parseArgs(argv, { booleans: ['open', 'no-shot'], alias: { p: 'port' } })
  const dir = requireAtelierDir(cwd)

  /*
   * Running already? Say where, and stop.
   *
   * This is the whole of what makes `dev` idempotent, and it dissolves an
   * ownership question rather than managing one: the user runs `atelier dev`, the
   * agent runs `atelier dev`, and whichever is second is simply told where the
   * first one is. Nothing has to decide who owns the server, and no lifecycle has
   * to be coordinated.
   *
   * Exits *successfully*, because it did what was asked — there is a gallery at
   * that URL. Failing here would make the agent's reflexive `atelier dev` an error
   * to handle rather than a no-op.
   */
  const already = await findRunning(dir)
  if (already !== null) {
    console.log(`\n  atelier  ${already}`)
    console.log(`  already running — this is that gallery, not a second one\n`)
    return
  }

  const studies = discover(dir)

  const browser = lazyBrowser()
  const hooks: Hooks = {}

  const { server, url, port } = await startServer({
    dir,
    port: Number(asString(flags['port']) ?? 4321),
    hooks,
  })

  // Saving writes JSON immediately; the PNG is a best-effort companion so the
  // saved/ folder stays browsable without running the server.
  hooks.onSaved =
    flags['no-shot'] === true
      ? null
      : async ({ designId, values, savedDir, name }) => {
          const { out } = await captureDesign(await browser.get(), {
            baseUrl: url,
            designId,
            values,
            width: 1280,
            height: 900,
            // Retina, unlike `shot`'s default: this is the record of what the
            // user chose and they are the one who looks at it. The agent's own
            // shots are priced by the pixel and default to 1.
            dpr: 2,
            scope: null,
            // The design, not one of its widgets: this is the picture beside the
            // user's saved JSON, and what they chose was the design.
            specimen: null,
            fullPage: true,
            // The user asked for this picture of the thing they are looking at.
            strict: false,
            out: path.join(savedDir, `${name}.png`),
          })
          return out
        }

  // The *resolved* port, which `startServer` reads off the listening socket. The
  // requested one is not the same thing — `strictPort` is false, so a busy 4321
  // silently becomes 4322, and a record naming 4321 would send the next process
  // to whatever else is there.
  noteRunning(dir, port)

  const designCount = studies.reduce(
    (n, p) => n + p.rounds.reduce((m, v) => m + v.designs.length, 0),
    0,
  )

  console.log(`\n  atelier  ${url}`)
  console.log(`  watching ${path.relative(cwd, dir) || dir}`)
  console.log(
    `  ${studies.length} stud${studies.length === 1 ? 'y' : 'ies'}, ${designCount} design${designCount === 1 ? '' : 's'}\n`,
  )
  if (designCount === 0) {
    console.log(`  Nothing to show yet — run \`atelier new <study>\` in another shell.\n`)
  }

  if (flags['open'] === true) {
    const { spawn } = await import('node:child_process')
    const opener =
      process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
    spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref()
  }

  // The signal handlers cannot be async themselves — Node ignores what they
  // return — so the shutdown is started and the process is left to exit inside
  // it once the browser and the server have actually closed.
  const shutdown = async (): Promise<void> => {
    // First, so a `dev` started a moment later does not find a record pointing at
    // a server on its way down. A crash still strands it, which is why the probe
    // confirms identity rather than trusting the file.
    clearRunning(dir)
    await browser.close()
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}
