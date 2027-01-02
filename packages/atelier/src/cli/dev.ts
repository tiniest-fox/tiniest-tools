import path from 'node:path'
import type { Browser } from 'playwright'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { messageOf } from '@tiniestfox/kit/errors'
import { exporter } from '../lib/exporter.ts'
import { readUserConfig, type HostAddress } from '../lib/hostConfig.ts'
import type { HostStatus } from '../lib/hostServer.ts'
import { galleries } from './galleries.ts'
import { openInBrowser } from './open.ts'
import { launch } from './manifest.ts'
import { discover, requireAtelierDir } from '../lib/paths.ts'
import { portFor } from '../lib/port.ts'
import { clearRunning, findRunning, noteRunning } from '../lib/running.ts'
import { switchable } from '../lib/worktrees.ts'
import type { TakePicture } from '../lib/previews.ts'
import type { OnSaved } from '../vite/plugin.ts'
import type { Hooks } from '../vite/server.ts'
import { startServer } from '../vite/server.ts'
import { captureCard, captureDesign } from './shot.ts'

/** What became of the host server, once known. Silent when nothing is configured. */
function hostLine(dir: string, address: HostAddress | null, status: HostStatus): string {
  const config = readUserConfig(dir).remoteComponent
  if (config === null || address === null) return ''
  const said: Record<HostStatus, string> = {
    none: '',
    reused: `${address.url}  already running`,
    started: `${address.url}  started \`${config.command ?? ''}\``,
    unreachable: `nothing answers at ${address.url} and no command is configured`,
  }
  return said[status] === '' ? '' : `  host server  ${said[status]}\n`
}

/** One browser for the whole session; started for the first picture, not before. */
function lazyBrowser(): { get: () => Promise<Browser>; close: () => Promise<void> } {
  let pending: Promise<Browser> | null = null
  return {
    get() {
      pending ??= launch()
      return pending
    },
    async close() {
      if (pending === null) return
      await pending.then((b) => b.close()).catch(() => {})
    },
  }
}

export async function dev(argv: string[], cwd: string): Promise<void> {
  const { flags } = parseArgs(argv, {
    booleans: ['open', 'no-shot', 'built'],
    alias: { p: 'port' },
  })
  const dir = requireAtelierDir(cwd)

  // Before anything that can take a while, so whoever started this can tell it from a hang.
  console.log(`\n  atelier  starting for ${path.relative(cwd, dir) || dir}`)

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

  /*
   * The picture that goes beside a saved JSON — written for whichever gallery
   * the save came from.
   *
   * A function of the base URL rather than a closure over this server's, because
   * `galleries` now builds one of these per sibling checkout and holds those
   * servers in this process. A save made in a sibling's chrome has to photograph
   * *that* gallery; a hook that captured this URL would quietly shoot the wrong
   * checkout's design and file it under the right name.
   *
   * Saving writes the JSON immediately; the PNG is a best-effort companion so
   * the saved/ folder stays browsable without running the server.
   */
  const savedHook = (baseUrl: string): OnSaved | null =>
    flags['no-shot'] === true
      ? null
      : async ({ designId, values, savedDir, name }) => {
          const { out, notes } = await captureDesign(await browser.get(), {
            baseUrl,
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
          /*
           * To the terminal, because the chrome has nowhere to put it: the save
           * route answers with a path and the toast draws that, and widening the
           * hook to carry prose is a bigger change than the one thing there is to
           * say. Which is this: a design taller than the `--full` ceiling is cut
           * at it, and a PNG beside the saved JSON that stops short without
           * saying so is the same silent crop `atelier shot` now announces.
           */
          for (const note of notes) console.log(`  ${name}: ${note}`)
          return out
        }

  /** The library's pictures, taken of whichever gallery they are for, as a save's is. */
  const cardHook = (baseUrl: string): TakePicture | null =>
    flags['no-shot'] === true
      ? null
      : async (designId) => captureCard(await browser.get(), baseUrl, designId)

  /*
   * The Worktree cell's other half.
   *
   * A gallery is bound to one *checkout*, not one directory — the aliases, the
   * Tailwind sources and the bare-specifier fallback all come from it, so a
   * design that imports the branch's components only renders truthfully under a
   * server booted in that branch's worktree. So the chrome switches between
   * galleries rather than merging them, and this is what it switches *to*: an
   * existing one where there is one, a server held here where there is not.
   */
  /*
   * Built rather than live: for a gallery reached through a proxy, where every request
   * costs a round trip — see `src/built/`. A sibling opened from it is built too, since it
   * is reached the same way.
   */
  const built = flags['built'] === true ? { log: (line: string) => console.log(line) } : null

  const sisters = galleries(
    (line) => console.log(line),
    { saved: savedHook, card: cardHook },
    built,
  )

  const hooks: Hooks = { onOpenWorktree: (root) => sisters.open(root), onExport: exporter(dir) }

  // Pinned to the checkout rather than to whoever booted first — see `portFor`.
  // `--port` still wins, because there is no way for this to know that something
  // else on the machine wants the port it picked.
  const wanted = Number(asString(flags['port']) ?? portFor(dir))

  const { server, url, port, host, pictures } = await startServer({
    dir,
    port: wanted,
    hooks,
    built,
  })

  hooks.onSaved = savedHook(url)
  const card = cardHook(url)
  if (card !== null) pictures.start(card, (line) => console.log(line))

  // Not awaited: the gallery is usable while a Rails app boots behind it, and a
  // banner that waited a minute to print its URL would read as a hang. The line
  // lands when the host answers, under whatever else has been printed by then.
  void Promise.all([host.address, host.up]).then(
    ([address, status]) => console.log(hostLine(dir, address, status)),
    (err: unknown) => console.log(`  host server  ${messageOf(err)}\n`),
  )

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
  if (built !== null) {
    console.log(
      `  built — recent rounds build in the background, others when opened, and again once edits settle`,
    )
  }
  // Worth a line now that the port is meant to be the same every time: a bump
  // means something else took this checkout's port, and the next `dev` here will
  // ask for the pinned one again and may well land somewhere else again.
  if (port !== wanted) {
    console.log(`  ${wanted} is this checkout's port and was taken — using ${port} this time`)
  }
  console.log(
    `  ${studies.length} stud${studies.length === 1 ? 'y' : 'ies'}, ${designCount} design${designCount === 1 ? '' : 's'}\n`,
  )
  if (designCount === 0) {
    console.log(`  Nothing to show yet — run \`atelier new <study>\` in another shell.\n`)
  }

  // Only when there is a choice to make. The cell is hidden in the chrome under
  // the same condition — both read `switchable`, so the banner and the header
  // agree about which checkouts are worth looking at, not merely about how many
  // exist.
  const others = switchable(dir).filter((wt) => !wt.current)
  if (others.length > 0) {
    console.log(`  other checkouts: ${others.map((wt) => wt.branch).join(', ')}`)
    console.log(`  the Worktree cell opens one, starting its gallery if it has none\n`)
  }

  if (flags['open'] === true) {
    openInBrowser(url)
  }

  // The signal handlers cannot be async themselves — Node ignores what they
  // return — so the shutdown is started and the process is left to exit inside
  // it once the browser and the server have actually closed.
  const shutdown = async (): Promise<void> => {
    // First, so a `dev` started a moment later does not find a record pointing at
    // a server on its way down. A crash still strands it, which is why the probe
    // confirms identity rather than trusting the file.
    clearRunning(dir)
    // Only the ones this process opened. A gallery it merely attached to
    // belongs to whoever ran it and outlives this one.
    //
    // Awaited, unlike the kill it replaces. A signalled child was fire-and-
    // forget — the parent exited without waiting, and anything slow to die was
    // re-parented to init and became unkillable by every later `dev`, since
    // `closeAll` only ever knew what the current process had spawned. These are
    // servers in this heap, so closing them is something this process can
    // actually finish.
    await sisters.closeAll()
    await browser.close()
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}
