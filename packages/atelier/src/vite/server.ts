import type { IncomingMessage, ServerResponse } from 'node:http'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import type { ViteDevServer } from 'vite'
import { answers, hostServer, type HostServer } from '../lib/hostServer.ts'
import { likelyRounds } from '../lib/activity.ts'
import type { Round } from '../lib/paths.ts'
import { previews, type HostWatch, type Previews } from '../lib/previews.ts'
import { surveys } from '../lib/surveys.ts'
import { builtGallery, type Gallery } from '../built/gallery.ts'
import { builtConfig } from '../built/serve.ts'
import { BUILT_URL } from '../built/shared.ts'
import { createViteConfig, type Warm } from './config.ts'
import type { OnExport } from '../lib/exporter.ts'
import { type OnSaved, type OpenWorktree, tellPictures } from './plugin.ts'

/**
 * Mutable on purpose. `atelier dev` cannot build its save hook until the server
 * has told it which port it got — the hook drives a browser at that URL — so the
 * plugin is handed this object rather than the function, and reads it per save.
 *
 * `onOpenWorktree` is here for the weaker version of the same reason: it is only
 * `dev` that can start another gallery, and an absent hook has to read as "not
 * available on this server" at request time rather than at boot.
 *
 * `onExport` for the same reason as that one: only `dev` may start a build, and
 * a server booted by `shot`, `brief` or an export's own capture pass answers
 * "cannot" rather than exporting from inside an export.
 */
export type Hooks = {
  onSaved?: OnSaved | null
  onOpenWorktree?: OpenWorktree | null
  onExport?: OnExport | null
}

/**
 * `port` has no default on purpose. The two answers are miles apart — `dev` wants
 * the port pinned to this checkout, `shot` and `read` want an ephemeral 0 that
 * cannot collide with it — and a default here would be one of them silently
 * standing in for the other.
 */
export type StartServerOptions = {
  dir: string
  port: number
  hooks?: Hooks
  /**
   * Serve the gallery built rather than live — `atelier dev --built`, for a gallery
   * reached through a slow proxy; see `src/built/`. `log` is where each round's build is
   * reported. Absent, the dev server serves modules and hot-updates as it always has.
   */
  built?: { log: (line: string) => void } | null
  /** Makes the archive's store. Absent, the real one; a test hands in its own. */
  openStore?: OpenStore
  /** Which designs a live server prepares. Absent, a gallery's answer: the likely ones. */
  warm?: Warm
}

export type Started = {
  server: ViteDevServer
  port: number
  url: string
  /**
   * The host repo's own rendering server, when the config names one. Brought up
   * alongside this server and stopped when this one closes. A command that is
   * about to open a page waits on `host.up` first; `dev` does not, because the
   * gallery is usable while a Rails app boots behind it.
   */
  host: HostServer
  /** The library's preview pictures. Only `atelier dev` starts taking them. */
  pictures: Previews
}

/** What the pictures ask of the host server: when its boot is over, and if it answers now. */
function hostWatch(host: HostServer): HostWatch {
  return {
    settled: Promise.allSettled([host.up]).then(() => undefined),
    answers: async () => {
      // A lookup that failed is no address either, and only a restart makes another.
      const address = await host.address.catch(() => null)
      return address === null ? null : answers(address.url)
    },
  }
}

/** Every file a live server has read for a round's designs, through its graph of modules. */
function served(server: ViteDevServer, round: Round): string[] {
  const { moduleGraph } = server.environments.client
  const files = round.designs.map(({ file }) => file)
  const seen = new Set(
    files.flatMap((file) => Array.from(moduleGraph.getModulesByFile(file) ?? [])),
  )
  // A set yields what is added to it while it is read, so this reaches every module once.
  for (const module of seen) for (const one of module.importedModules) seen.add(one)
  return [...seen].flatMap(({ file }) => file ?? [])
}

/**
 * The preview pictures of a server's gallery, live or built, and what the server tells them.
 *
 * Every request but the pictures' own holds the next one off, since a page is loading and a
 * picture drawn beside it takes the machine from it. The gallery's own routes are left out,
 * which an open page asks for by itself, except the built files, which are what a page is.
 */
function picturesFor(
  dir: string,
  server: ViteDevServer,
  gallery: Gallery | null,
  host: HostServer,
): Previews {
  let warmed: Promise<unknown> | null = null
  const pictures = previews(
    dir,
    gallery === null
      ? {
          // The warm-up's own transforms, joined rather than repeated. One that fails is its
          // frame's to report.
          rested: async () => {
            warmed ??= Promise.allSettled(
              likelyRounds(dir)
                .flatMap((round) => round.designs)
                .map(({ file }) => server.transformRequest(`/@fs${file}`)),
            )
            await warmed
          },
          prepare: () => Promise.resolve('ready'),
          reads: (round) => served(server, round),
          told: (round) => tellPictures(server, dir, round),
          host: hostWatch(host),
        }
      : {
          rested: gallery.rested,
          prepare: gallery.prepare,
          reads: (round) => gallery.reads(round.id),
          told: gallery.refresh,
          host: hostWatch(host),
        },
  )
  server.httpServer?.on('request', (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/'
    if (url.startsWith('/__atelier/') && !url.startsWith(`${BUILT_URL}/units/`)) return
    res.once('close', pictures.visited())
  })
  for (const event of ['add', 'change', 'unlink']) server.watcher.on(event, pictures.changed)
  return pictures
}

/** Boots the harness against a host repo's .atelier directory. */
export async function startServer({
  dir,
  port,
  hooks = {},
  built = null,
  openStore,
  warm = 'likely',
}: StartServerOptions): Promise<Started> {
  const { createServer } = await import('vite')

  // Before Vite, so the host's boot overlaps with ours rather than following it.
  const host = hostServer(dir)
  // Beside everything else, and never waited for: it lands in the pages when it finishes.
  const catalogue = surveys(dir)

  // Made once there is a server to make them of, and only asked for by its pages.
  let pictures: Previews | null = null

  const config = createViteConfig({
    dir,
    port,
    onSaved: (payload) => hooks.onSaved?.(payload) ?? null,
    openWorktree: (root) => hooks.onOpenWorktree?.(root) ?? null,
    runExport: (request) => hooks.onExport?.(request) ?? null,
    host,
    surveys: catalogue,
    resurveys: built === null,
    openStore,
    onOpened: (round) => pictures?.opened(round),
    warm,
  })

  /*
   * Its watcher is the server's, which already follows the designs and the catalogue, and
   * is told about every file a round's build read once it has read it.
   */
  let watching: ViteDevServer | null = null
  const gallery =
    built === null
      ? null
      : builtGallery(dir, { host, surveys: catalogue }, built.log, (files) =>
          watching?.watcher.add([...files]),
        )

  let server: ViteDevServer
  try {
    server = await createServer(gallery === null ? config : builtConfig(config, dir, gallery))
    watching = server
    // The library is served once the shared code is built; the rounds follow behind it.
    await gallery?.ready
    pictures = picturesFor(dir, server, gallery, host)
    await server.listen()
  } catch (err) {
    gallery?.close()
    catalogue.close()
    host.stop()
    throw err
  }
  // `server.close()` is what every caller ends with, and closing the socket is
  // the last thing it does. Nothing here restarts a server — there is no config
  // file for Vite to watch — so the first close is the only one.
  server.httpServer?.once('close', () => host.stop())
  const taken = pictures
  const close = server.close.bind(server)
  server.close = async () => {
    /*
     * Adding a file to a closed watcher opens it again, and a request still being answered
     * as the server goes down does exactly that — a design whose import is missing is the
     * usual one. The watcher then outlives the server and the command never exits.
     */
    server.watcher.add = () => server.watcher
    taken.close()
    // The event streams first: an open one holds the socket's `close` until the browser
    // hangs up, and every built page holds one.
    gallery?.close()
    // Before the socket, which holds open any page still waiting on the first survey.
    catalogue.close()
    await close()
  }

  const address = server.httpServer?.address()
  const resolvedPort = typeof address === 'object' && address !== null ? address.port : port

  return { server, port: resolvedPort, url: `http://localhost:${resolvedPort}`, host, pictures }
}
