/**
 * The galleries for the other checkouts, held here rather than spawned.
 *
 * The counterpart to `running.ts`: that file finds a gallery, this one makes
 * sure there is one to find. Only `atelier dev` wires this up, because it is the
 * only command that stays alive long enough to be responsible for one.
 *
 * **A gallery is bound to a checkout, not to a process.** `createViteConfig`
 * derives the `atelier` specifier, the user aliases, the Tailwind `@source` set,
 * the bare-specifier fallback and `server.fs.allow` from one `dir`, so N
 * checkouts still means N servers, each keeping its own single-valued answers.
 * What they do not need is N processes. Vite's `root` is the package's own
 * `app/` and every other path comes from `dir`, so a server reads nothing from
 * the cwd it was booted in — which is what makes several of them in one heap a
 * bookkeeping question rather than an architectural one.
 *
 * `notes/2026-08/one-process.md` has the measurement that decided it, and
 * supersedes the half of `switching-checkouts.md` that spawned children.
 *
 * **Attaching is still tried first, and that is what keeps this honest.** A
 * gallery the user started in a terminal is theirs — it is reused, never
 * duplicated, and never closed here. `findRunning` confirms identity before we
 * believe a record, so "already up" cannot quietly mean another repository's
 * server.
 */
import path from 'node:path'
import { exporter } from '../lib/exporter.ts'
import type { TakePicture } from '../lib/previews.ts'
import type { OnSaved } from '../vite/plugin.ts'
import type { Hooks } from '../vite/server.ts'
import { startServer, type StartServerOptions } from '../vite/server.ts'
import { DIR } from '../lib/paths.ts'
import { portFor } from '../lib/port.ts'
import { clearRunning, findRunning, noteRunning } from '../lib/running.ts'

/** One gallery this process is holding open for a checkout that is not its own. */
type Held = { url: string; close: () => Promise<void> }

export type Galleries = {
  /** The URL of the gallery for this checkout, starting one if there is none. */
  open: (root: string) => Promise<string>
  /** Close the ones this process opened. Anything it attached to is left alone. */
  closeAll: () => Promise<void>
}

/**
 * How a gallery's pictures are taken: the one beside a save, and the library's.
 *
 * Factories rather than hooks because each has to know which gallery it belongs to:
 * it drives a browser at that gallery's URL, which is not known until its server is
 * listening. `dev` owns the browser, so it hands the recipes down and this calls them
 * once per server — the same shape, and the same reason, as the mutable `Hooks` object.
 */
export type Cameras = {
  saved: (baseUrl: string) => OnSaved | null
  card: (baseUrl: string) => TakePicture | null
}

/** The galleries for the other checkouts, each with the cameras this one's has. */
export function galleries(
  log: (line: string) => void,
  cameras: Cameras,
  built: StartServerOptions['built'] = null,
): Galleries {
  /** Only what we opened — the thing we are allowed to close. */
  const held = new Map<string, Held>()
  /** One boot per checkout, however many times the switcher is clicked. */
  const pending = new Map<string, Promise<string>>()

  async function boot(root: string, dir: string): Promise<string> {
    log(`  starting a gallery for ${root}`)

    /*
     * Every gallery can open every other one, because they all share this.
     * Under spawned children that was true by accident — each child was a whole
     * `dev` — and it is worth keeping deliberately: the switcher in a sibling's
     * chrome is the same control as the switcher in this one, and a chrome whose
     * checkout list quietly did nothing would be worse than one without it.
     */
    // The export runs in *this* checkout — the child's cwd is the sibling's root —
    // with the package that serves the sibling's gallery, which is the one here.
    const hooks: Hooks = { onOpenWorktree: (other) => api.open(other), onExport: exporter(dir) }

    // The checkout's own pinned port, so a gallery lands in the same place
    // whether this opened it or the user ran `dev` there — see `portFor`.
    const { server, port, url, pictures } = await startServer({
      dir,
      port: portFor(dir),
      hooks,
      built,
    })
    hooks.onSaved = cameras.saved(url)
    const card = cameras.card(url)
    if (card !== null) pictures.start(card, log)

    /*
     * The record is what makes this reachable from outside, and it is not
     * optional bookkeeping. `atelier read`, `shot` and `brief` all run *in* a
     * worktree and find their gallery through its record; without one written
     * here they would each boot a second server over a directory this process is
     * already serving, which is the exact duplication `running.ts` exists to
     * prevent. The resolved port, never the requested one.
     */
    noteRunning(dir, port)

    held.set(root, {
      url,
      close: async () => {
        // Cleared first, so a `dev` started in that worktree a moment later does
        // not find a record pointing at a server on its way down.
        clearRunning(dir)
        await server.close()
      },
    })

    log(`  gallery for ${root} at ${url}`)
    return url
  }

  const api: Galleries = {
    async open(root) {
      const ours = held.get(root)
      if (ours !== undefined) return ours.url

      const dir = path.join(root, DIR)

      // Someone else's gallery. Either way it is the answer, and starting a
      // second over the same directory is the thing `who-owns-the-server.md`
      // exists to prevent.
      const already = await findRunning(dir)
      if (already !== null) return already

      const inflight = pending.get(root)
      if (inflight !== undefined) return inflight

      const promise = boot(root, dir).finally(() => pending.delete(root))
      pending.set(root, promise)
      return promise
    },

    async closeAll() {
      const closing = [...held.values()].map((gallery) => gallery.close())
      held.clear()
      // Settled rather than all: one server refusing to shut down must not keep
      // the others open, and this runs on the way out of the process anyway.
      await Promise.allSettled(closing)
    },
  }

  return api
}
