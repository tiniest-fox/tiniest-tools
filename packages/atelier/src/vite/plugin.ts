import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import type { Connect, Plugin, ViteDevServer, WebSocketClient } from 'vite'
import { messageOf } from '@tiniestfox/kit/errors'
import { parseValues, type Values } from '../lib/encode.ts'
import type { ExportReport, ExportRequest } from '../lib/exporter.ts'
import { isObject } from '@tiniestfox/kit/json'
import { nearestTsconfig, type Entry, type Survey } from '../lib/catalogue.ts'
import { readUserConfig, type HostAddress } from '../lib/hostConfig.ts'
import type { HostServer } from '../lib/hostServer.ts'
import {
  addNotes,
  type NewNote,
  noteLines,
  type NotesHome,
  readNotes,
  stampOf,
  toldNotes,
  writeNotes,
  type NoteState,
} from '../lib/notes.ts'
import { FRAME_API, isRuntime } from './runtime.ts'
import {
  currentDay,
  discover,
  CHROME_CSS,
  findDesign,
  notesFile,
  withProof,
  COLOUR_RUNTIME,
  hostRoot,
  INJECT_RUNTIME,
  JSX_SHIM,
  PROOF,
  REMOTE_RUNTIME,
  TWEAK_RUNTIME,
  WIRE_RUNTIME,
  type Design,
  type Round,
  type Study,
} from '../lib/paths.ts'
import { picturesOf, type Picture, type Shot } from '../lib/previews.ts'
import type { Surveys } from '../lib/surveys.ts'
import { THEME_CSS } from '../lib/theme.ts'
import { listWorktrees, liveWorktrees } from '../lib/worktrees.ts'
import { mountArchiveRoutes } from './archiveRoutes.ts'
import { mountExportRoutes } from './exportRoutes.ts'
import { readBody, refuseForeign, sendJson, sendText } from './http.ts'
import { mountInspirationRoutes, noteHome, refuseMoved, setChanged } from './inspirationRoutes.ts'

const VIRTUAL_ID = 'virtual:atelier-manifest'
const RESOLVED_ID = '\0' + VIRTUAL_ID
const CSS_ID = 'virtual:atelier-css'
const INJECT_ID = 'atelier/inject'
const TWEAK_ID = 'atelier/tweak'
const COLOUR_ID = 'atelier/colour'
const WIRE_ID = 'atelier/wire'
const REMOTE_ID = 'atelier/remote'
const JSX_ID = 'react/jsx-runtime'
const JSX_DEV_ID = 'react/jsx-dev-runtime'
/** What a design's `atelier` re-exports: on a dev server, all of them the frame's bundle. */
const RUNTIME_IDS = new Set([INJECT_ID, TWEAK_ID, COLOUR_ID, WIRE_ID, REMOTE_ID])

/**
 * What a save asks for, and what it gets back.
 *
 * `onSaved` is the seam between the plugin and whatever command is running it:
 * `atelier dev` wires a headless browser in behind it, `atelier shot` does not.
 * Returning the PNG's path rather than writing it here keeps the plugin from
 * knowing that Playwright exists.
 */
export type SavePayload = { designId: string; values: Values; savedDir: string; name: string }
export type OnSaved = (payload: SavePayload) => Promise<string | null> | string | null

/**
 * Give me the URL of the gallery for this checkout, starting one if it has to.
 *
 * The same seam as `onSaved`, for the same reason and against a heavier
 * dependency: `atelier dev` answers this by attaching to a running gallery or
 * spawning one, and no other command answers it at all. Null is "this server
 * cannot open galleries" rather than a failure — an `export` build and `shot`'s
 * ephemeral server both have nothing to spawn *from*.
 */
export type OpenWorktree = (root: string) => Promise<string> | null

/**
 * Export this ref, as `atelier export` would in this gallery's checkout.
 *
 * The third hook of the same kind, and the heaviest: `atelier dev` answers it
 * by forking the CLI, and no other command answers it at all. Null is "this
 * server cannot export" — a server booted by `shot`, `brief` or the capture
 * pass must not start builds, and an export inside an export is the capture
 * pass's own server being asked.
 */
export type RunExport = (request: ExportRequest) => Promise<ExportReport> | null

/**
 * A round's remote fragments, fixed at export.
 *
 * `fragments` is keyed exactly as `app/lib/remote.tsx` keys a request — the
 * component and its props, keys sorted — so the built page finds by the same
 * string it would have fetched by. `css` is every configured stylesheet in
 * order, with its `url()`s already data URIs, so it can be one `<style>`.
 * `address` is where they were fetched from, once the port was looked up — null
 * when no design needed it, which is also when the build never reads it.
 */
export type RemoteCaptured = {
  fragments: Record<string, string>
  css: string
  address: HostAddress | null
}

/** A round came on screen, named by its id: what the next start prepares follows from it. */
export type OnOpened = (roundId: string) => void

export type AtelierPluginOptions = {
  dir: string
  /** Absolute path to the generated Tailwind entry — see src/vite/config.ts. */
  cssEntry: string
  onSaved: OnSaved
  openWorktree: OpenWorktree
  runExport: RunExport
  /**
   * The host's component server, as far as this plugin needs it — see `HostServer`.
   *
   * `address` is where it is, once its port has been looked up: the manifest
   * carries the origin and the routes forward to it. `up` is when it is ready to
   * be asked, and the `/__atelier/remote` route awaits it before forwarding
   * anything, so a frame that renders before a slow Rails boot has finished
   * waits rather than failing. Whoever starts that server owns both promises;
   * `startServer` hands them in, the same way `onSaved` arrives. A build mounts
   * no routes and passes the address its capture pass looked up, with nothing
   * to wait for.
   */
  host: Pick<HostServer, 'address' | 'up'>
  /**
   * What `atelier export` captured from the host, for a build that has no host.
   *
   * Passed only by an export of a repo with `remoteComponent` configured, after
   * its capture pass; the dev server never has one. `RemoteComponent` reads it
   * off the manifest and looks up instead of fetching — see `RemoteCaptured`.
   */
  captured?: RemoteCaptured | null
  /**
   * One round, or every round in the repo when omitted. Only `atelier export`
   * passes it, and the reason is that **a build is whole-program where the dev
   * server is not**.
   *
   * The gallery imports each design lazily and catches (`app/main.tsx`), so a
   * round that has rotted against today's `atelier.ts` breaks its own frame and
   * nothing else — the behaviour `.atelier/CLAUDE.md` describes and wants. Rollup
   * resolves every one of those dynamic imports statically, so the same rot fails
   * the *entire* build. One round importing a `Sheet` that no
   * longer exists would, on its own, make every export in this repo impossible.
   *
   * Scoping is the fix, and it is the honest one: exporting a round that no longer
   * runs now fails loudly, naming the file and the symbol, rather than producing a
   * healthy-looking artifact of a design that does not run.
   */
  only?: Round | null
  /**
   * One design inside that round, by id — a standalone export.
   *
   * Narrower than `only` for the same reason `only` exists at all. A build
   * inlines every dynamic import it can see, so a file holding one design would
   * otherwise carry the code of every sibling in its round: never executed,
   * never reachable, and paid for on every open. Scoping the manifest is what
   * keeps the artifact the size of the thing it shows.
   *
   * It also narrows the failure the same way: a sibling that has rotted against
   * today's `atelier.ts` no longer takes down the export of a design that runs.
   */
  onlyDesign?: string | null
  /**
   * Answer a design's `atelier` imports and its JSX with the frame's shared runtime in a
   * build too, as a dev server always does.
   *
   * Only a built gallery's round builds pass it. A round there is built without the
   * runtime and runs inside a frame that already carries it, so a second copy built into
   * the round would hold a registry and a tweak context nothing reads — see `src/built/`.
   */
  sharedRuntime?: boolean
  /**
   * The server's catalogue. Absent in a build, which has none: an export bundles one round,
   * and a catalogue is a live read of a source tree that an exported file has nothing behind.
   */
  surveys?: Surveys | undefined
  /**
   * Whether an edit to the host's source resurveys from here. Not under a built gallery,
   * which asks for its own once a burst of edits settles, and would survey each edit twice.
   */
  resurveys?: boolean
  /** Makes the archive's store. Absent, the real one; a test hands in its own. */
  openStore?: OpenStore | undefined
  /** Somebody opened a round in the gallery. Absent in a build, which nobody opens. */
  onOpened?: OnOpened | undefined
}

/**
 * The manifest as the viewer sees it. Deliberately a subset of what `discover`
 * returns: absolute paths stay in Node.
 *
 * This shape is declared a second time, as `virtual:atelier-manifest` in
 * app/env.d.ts, because the two sides cannot import from each other — one is
 * bundled for a browser and one is not. If you change a field here, change it
 * there; the frame's own lint pass will not catch a rename.
 */
type ManifestDesign = { id: string; name: string; basename: string; preview: Picture | null }
type ManifestRound = { id: string; name: string; created: number; designs: ManifestDesign[] }
export type ManifestStudy = {
  id: string
  month: string
  slug: string
  title: string
  created: number
  rounds: ManifestRound[]
  /**
   * It has references to show. Never true in an export, which holds nothing of the set.
   *
   * Whether rather than how many: a page of a built gallery reloads when this list changes, and
   * one more reference is no reason to.
   */
  inspiration: boolean
  /**
   * The proof directory rather than a study. Carried as a field rather than left
   * for the chrome to infer from the id, because a magic string in the browser
   * is a second definition of what the proof is.
   */
  proof: boolean
}

/** Vite serves files outside the study root through this prefix. */
function fsUrl(abs: string): string {
  return '/@fs' + normalizeId(abs)
}

/** Posix form, so an id string-matches whatever Vite made of the same file. */
function normalizeId(abs: string): string {
  return abs.split(path.sep).join('/')
}

/**
 * Ids this must never answer, whatever the host has installed.
 *
 * Every one of them is already pinned to the copy the harness renders with —
 * `reactAlias` in config.ts for the first three, the plugin below for the two JSX
 * runtimes, and `resolve.alias` for `atelier` itself. Resolving any of them out of
 * the host's `node_modules` would hand a design a *second* React, and the failure
 * is the one this whole area exists to prevent: every hook throws, and the stack
 * blames the component rather than the resolution.
 */
const PINNED = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
])

/** A package name, rather than a path, a virtual id, or a URL. */
function isBareSpecifier(id: string): boolean {
  if (id.startsWith('\0') || id.startsWith('.') || id.startsWith('/')) return false
  return !path.isAbsolute(id) && !/^\w+:/.test(id)
}

/**
 * A real path inside `root`, to stand in as the importer asking a question.
 *
 * It has to *exist*, and that is the whole subtlety: Vite resolves a bare id from
 * the importer's directory only when the importer is a real file, and silently
 * falls back to the study root when it is not. The study root here is inside
 * the atelier package, so an invented path resolves against atelier's own
 * dependencies and finds nothing — which looks exactly like the package being
 * missing.
 *
 * Any child of `root` will do, because only its dirname is read. Sorted so the
 * choice is stable between runs rather than dependent on directory order.
 */
function probeIn(root: string): string[] {
  try {
    const entries = fs.readdirSync(root).toSorted()
    const named = entries.find((entry) => entry === 'package.json') ?? entries[0]
    return named === undefined ? [] : [path.join(root, named)]
  } catch {
    return []
  }
}

/**
 * Lets a design import the host repo's own dependencies.
 *
 * A round lives in `.atelier/`, so Node resolves its bare imports by walking up
 * from there — and in a monorepo the app's dependencies are not up there. They are
 * in the package that declared them, `client/node_modules`, which nothing above
 * `.atelier` can see. So `import { QueryClientProvider } from '@tanstack/react-query'`
 * in a design simply does not resolve, and a design that needs the host's own
 * provider to render cannot be written at all.
 *
 * The alias map already names the directories the round is designing against, which
 * makes them the right resolution context: whatever `client/src` can import, a round
 * pointed at `client/src` should be able to import too.
 *
 * Two things make this safe to leave on:
 *
 *   - It is a *normal* plugin, so `vite:resolve` has already run and returned
 *     nothing. Anything that resolves today still resolves the same way; this only
 *     catches what would otherwise be an error.
 *   - It answers by asking Vite to resolve again from the host's directory rather
 *     than resolving itself, so exports maps, browser fields and conditions are
 *     handled by the resolver that would have handled them. `skipSelf` stops that
 *     re-entering here.
 */
export function hostModulesPlugin(roots: string[]): Plugin {
  const probes = roots.flatMap(probeIn)

  return {
    name: 'atelier:host-modules',

    async resolveId(id, importer, options) {
      if (importer === undefined) return undefined
      if (!isBareSpecifier(id)) return undefined
      if (PINNED.has(id) || id === 'atelier' || id.startsWith('atelier/')) return undefined
      // Nothing under .atelier is asking, so this is the host's own graph resolving
      // its own neighbours — which works from where it already is.
      if (normalizeId(importer).split('/').includes('node_modules')) return undefined

      for (const probe of probes) {
        // Sequential on purpose, so the first alias that can supply the package
        // wins. Resolving from every root at once would mean picking between
        // several answers to "which copy", which is the question a monorepo makes
        // expensive to get wrong.
        // oxlint-disable-next-line eslint/no-await-in-loop -- first match must win
        const resolved = await this.resolve(id, probe, { ...options, skipSelf: true })
        if (resolved !== null) return resolved
      }
      return undefined
    },
  }
}

/**
 * Should this `react/jsx-runtime` import be answered with the injection shim?
 *
 * Only for host-repo code: the designs under `.atelier/`, and whatever they
 * import live out of the host's own source. Four things have to hold, and the
 * second is the one that is easy to miss and expensive to get wrong.
 *
 *   1. There is an importer. A bare entry resolution is not a host file.
 *   2. This is not the dependency scanner. During prebundling, esbuild resolves
 *      bare ids through the plugin container with `scan: true`; answering it
 *      would bundle a *second copy* of the registry into a dep chunk, so
 *      `inject()` would write to the source graph's copy while the dep chunk
 *      read its own empty one. Silent, total, and it reports no error anywhere.
 *   3. The importer is not the runtime itself, which has to reach the real
 *      `react/jsx-runtime` or this recurses. React's exports map has no deep
 *      path, so an importer check is the only mechanism available.
 *
 *      This used to exclude all of `app/`, on the theory that it kept a shim bug
 *      from taking the gallery down. That reason only ever covered the gallery's
 *      own document — a design renders in an iframe, so a design rendering
 *      chrome components could not have hurt the real gallery either way — and
 *      the exclusion had a cost that only this repo pays: atelier could not
 *      design atelier. Every other host's code sits outside this package and was
 *      never excluded. So the boundary is now the two runtime files, and the
 *      chrome's own JSX goes through `resolve()` like everything else. It is
 *      inert until a design registers a rule, and no rule is ever registered in
 *      the chrome's realm, because the chrome reads `controls` and `meta` and
 *      never renders a design.
 *   4. The importer is not a dependency. Prebundled deps have their runtime
 *      import frozen at prebundle time and are not reachable regardless; this
 *      keeps the un-prebundled ones consistent with them rather than randomly
 *      injectable.
 *
 * `scan` is passed at runtime but is absent from the public hook type, hence the
 * widening to `unknown` rather than a property read.
 */
function shouldShim(importer: string | undefined, options: unknown): boolean {
  if (importer === undefined) return false
  if (isObject(options) && options['scan'] === true) return false
  const file = normalizeId(importer.split('?')[0] ?? importer)
  if (file === normalizeId(JSX_SHIM) || file === normalizeId(INJECT_RUNTIME)) return false
  // The dev server's bundled runtime carries the shim inside it, and what is left for
  // Vite to resolve is the shim's own import of the real runtime — see `runtime.ts`.
  if (isRuntime(file)) return false
  return !file.split('/').includes('node_modules')
}

/**
 * The manifest module, for a dev server over the whole repo or a build over one
 * round.
 *
 * `served` decides how a design is named to the bundler and there is no form that
 * suits both. `/@fs/…` exists because Vite blocks bare absolute paths outside the
 * study root in dev; Rollup has no such route and cannot resolve one, so a build
 * gets the plain path instead.
 */
/** What an export narrows the manifest to, and what it carries — see `AtelierPluginOptions`. */
type Scope = { only: Round | null; onlyDesign: string | null; captured: RemoteCaptured | null }

/**
 * The studies as the chrome lists them, narrowed to what an export holds.
 *
 * Its own function because a built gallery hands the same list to its chrome as data,
 * where the dev server and an export hand it over as a module.
 */
export function manifestStudies(
  dir: string,
  { only, onlyDesign }: Pick<Scope, 'only' | 'onlyDesign'>,
  served: boolean,
): ManifestStudy[] {
  // The study is carried beside its surviving rounds rather than rebuilt with
  // them swapped in — a `Study` holds more than this needs, and a copy with one
  // field replaced is a second definition of what a study is.
  // The proof is in the gallery and nowhere else. An export builds one round, so
  // the `only` filter below already drops it — which is the right outcome and
  // worth saying rather than leaving to be re-derived: a self-contained file
  // handed to someone else has no business carrying a scratch look at a
  // component only this checkout has.
  const studies = scoped(dir, only)

  return studies.map(({ study: p, rounds }) => ({
    id: p.id,
    month: p.month,
    slug: p.slug,
    title: p.title,
    // Its newest round's day. A reference's counts only where there is no round, so that
    // gathering one more neither moves a study in the library nor says when in an export.
    created: rounds.reduce((day, one) => Math.max(day, one.created), 0) || p.created,
    inspiration: served && p.references.length > 0,
    proof: p.id === PROOF,
    rounds: rounds.map((ver) => {
      // Answered here so the index never has to probe and take a 404 to find
      // out. A stale null costs a live frame, which is always correct; a
      // stale picture is caught by the image's own error handler.
      //
      // Always null for a build. The PNG behind it is served by a dev-server
      // route that an exported file has nothing behind, and `Thumb` answers a
      // null by rendering the design live instead — which is what an export
      // wants anyway. A picture of the defaults, taken whenever someone last
      // ran `atelier shot`, is exactly the stale artifact this command exists
      // to stop shipping.
      const pictures = served ? picturesOf(dir, ver) : null
      return {
        id: ver.id,
        name: ver.name,
        created: ver.created,
        designs: designsIn(ver, onlyDesign).map((v) => ({
          id: v.id,
          name: v.name,
          basename: v.basename,
          preview: pictureTold(pictures?.get(v.id)),
        })),
      }
    }),
  }))
}

/** A picture as a page is told of it, without where its file is. */
function pictureTold(shot: Shot | undefined): Picture | null {
  return shot === undefined ? null : { version: shot.version, page: shot.page }
}

// ## Pictures, reaching open pages

/** What open pages are told of pictures: each design's, or null for one that has lost it. */
type PicturesTold = Record<string, Picture | null>

/** The message they are told by, over Vite's socket, and ask to be told by. */
const PICTURES = 'atelier:pictures'

/** Every design's picture in these rounds. */
function picturesIn(dir: string, rounds: readonly Round[]): PicturesTold {
  return Object.fromEntries(
    rounds.flatMap((round) => {
      const pictures = picturesOf(dir, round)
      return round.designs.map(({ id }) => [id, pictureTold(pictures.get(id))])
    }),
  )
}

/**
 * Tell a live gallery's open pages which pictures a round has now, without reloading them.
 *
 * A built gallery's pages hear the same from its stream, which carries the whole list.
 */
export function tellPictures(server: ViteDevServer, dir: string, round: Round): void {
  // For a page loaded after this, whose manifest was written before it.
  const manifest = server.moduleGraph.getModuleById(RESOLVED_ID)
  if (manifest !== undefined) server.moduleGraph.invalidateModule(manifest)
  server.ws.send(PICTURES, picturesIn(dir, [round]))
}

/** Answer a page that asks, which may have read its manifest just before a picture landed. */
function answerPictures(dir: string, server: ViteDevServer): void {
  server.ws.on(PICTURES, (_data: unknown, client: WebSocketClient) => {
    client.send(
      PICTURES,
      picturesIn(
        dir,
        withProof(dir, discover(dir)).flatMap(({ rounds }) => rounds),
      ),
    )
  })
}

/** A round came on screen. */
async function openedRoute(
  onOpened: OnOpened,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const { round } = await readBody(req, 'opened')
    if (typeof round !== 'string') throw new Error('opened body needs a round')
    onOpened(round)
    sendJson(res, 200, { ok: true })
  } catch (err) {
    sendJson(res, 400, { ok: false, error: messageOf(err) })
  }
}

/**
 * Every study with the rounds that survive the scope.
 *
 * One left with none is dropped, unless it is the whole gallery being listed and the study has
 * references: gathering those comes before its first round.
 */
function scoped(dir: string, only: Round | null): Array<{ study: Study; rounds: Round[] }> {
  return withProof(dir, discover(dir))
    .map((study) => ({
      study,
      rounds: only === null ? study.rounds : study.rounds.filter((ver) => ver.id === only.id),
    }))
    .filter(
      ({ study, rounds }) => rounds.length > 0 || (only === null && study.references.length > 0),
    )
}

/**
 * A round's designs, narrowed to one for a standalone export.
 *
 * Applied at both places a round's designs are read rather than by rebuilding
 * the round around a shorter list — same reasoning as the study above, and it
 * keeps the two readings from ever disagreeing about what the file holds.
 */
function designsIn(ver: Round, onlyDesign: string | null): Design[] {
  return onlyDesign === null ? ver.designs : ver.designs.filter((v) => v.id === onlyDesign)
}

/**
 * One loader line: a design or a component, by the name its bundler can resolve.
 *
 * `/@fs/…` exists because Vite blocks bare absolute paths outside the study root
 * in dev; Rollup has no such route and cannot resolve one, so a build gets the
 * plain path instead.
 */
export function loaderLine(id: string, file: string, served: boolean): string {
  const specifier = served ? fsUrl(file) : normalizeId(file)
  return `  ${JSON.stringify(id)}: () => import(${JSON.stringify(specifier)}),`
}

async function buildManifest(
  dir: string,
  { only, onlyDesign, captured }: Scope,
  host: Host,
  served: boolean,
  surveys: Surveys | undefined,
): Promise<string> {
  const meta = manifestStudies(dir, { only, onlyDesign }, served)

  const entries = scoped(dir, only)
    .flatMap((entry) => entry.rounds.flatMap((ver) => designsIn(ver, onlyDesign)))
    .map((v) => loaderLine(v.id, v.file, served))
    .join('\n')

  return [
    `export const studies = ${JSON.stringify(meta, null, 2)}`,
    `export const loaders = {\n${entries}\n}`,
    // Read together, so a page told the catalogue is coming is one that was sent none.
    `export const surveying = ${surveys?.pending() ?? false}`,
    ...catalogueSource(dir, surveys?.found() ?? null, true),
    wrapperSource(dir, served),
    await remoteSource(host, captured),
  ].join('\n\n')
}

type Host = AtelierPluginOptions['host']

/**
 * What `RemoteComponent` needs to know in the browser, or `null` — the ordinary case.
 *
 * The endpoint itself stays on this side: the frame POSTs to `/__atelier/remote` and
 * the route forwards, so the browser never learns where the host server is except as
 * an *origin* for the fragment's root-relative URLs and for the stylesheets. Both
 * arrive absolute, resolved once the port was looked up, so the runtime does no
 * path maths.
 *
 * Waits on the address and not on `up`: the manifest is what every design loads
 * through, and a gallery that went blank for a minute while Rails booted would
 * be the hang `dev` prints its banner early to avoid. A lookup that failed is
 * carried as its reason rather than thrown — the manifest still has to build for
 * every design that renders no `RemoteComponent`, and the one that does throws
 * the reason into its own frame, where a render failure is reported.
 */
async function remoteSource(host: Host, captured: RemoteCaptured | null): Promise<string> {
  const fixed = `export const captured = ${JSON.stringify(captured)}`
  return `export const remote = ${JSON.stringify(await remoteValue(host))}\n${fixed}`
}

/** What `remoteSource` says about the host, as a value — a built gallery sends it as data. */
export type Remote = { origin: string; stylesheets: string[] } | { failed: string } | null

/** The host's origin and stylesheets once its port is known, or why it could not be. */
export async function remoteValue(host: Host): Promise<Remote> {
  try {
    const address = await host.address
    return address === null
      ? null
      : { origin: new URL(address.url).origin, stylesheets: address.stylesheets }
  } catch (err) {
    return { failed: messageOf(err) }
  }
}

/**
 * The catalogue's three exports, or nothing at all.
 *
 * `entries` is data — ids, names and derived knobs — and is what the chrome lists and
 * builds a panel from. The two loader maps are the live imports: the component itself,
 * and its preview if one exists beside it.
 *
 * **A preview is optional and its absence is not an error.** An entry with no preview
 * renders from derived values alone and says so; one with a preview renders what its
 * author chose. That is the whole ladder in two maps.
 */
/**
 * The host's wrapper, as a lazy import — or `null`, which is the ordinary case.
 *
 * Lazy on purpose and not merely for weight: the wrapper is browser code, importing the
 * host's providers and very often its CSS, and the config that names it is read in **Node**
 * to build the Vite config itself (see `readUserConfig` in `src/vite/config.ts`). That is
 * why the config declares a *path* rather than exporting a component — a module Node had
 * to evaluate to learn the include paths would be evaluating a router to read an array.
 *
 * Missing on disk is an error rather than a shrug: the host said it was there, and a
 * wrapper that silently fails to load is a catalogue where nothing renders for a reason
 * nothing on screen explains.
 */
export function wrapperSource(dir: string, served: boolean): string {
  const config = readUserConfig(dir)
  const declared = config.catalogue?.wrapper ?? null
  if (declared === null) return 'export const wrapperLoader = null'

  const abs = path.resolve(hostRoot(dir), declared)
  if (!fs.existsSync(abs)) {
    throw new Error(
      `atelier.config.json names a catalogue wrapper that is not there:\n  ${declared}\n` +
        `  looked at ${abs}`,
    )
  }
  const specifier = served ? fsUrl(abs) : normalizeId(abs)
  return `export const wrapperLoader = () => import(${JSON.stringify(specifier)})`
}

/**
 * The catalogue as module source: its entries, and a loader for each component, preview
 * and fixture.
 *
 * `served` names each file as `loaderLine` does; a built gallery's catalogue build passes
 * false.
 */
export function catalogueSource(dir: string, found: Survey | null, served: boolean): string[] {
  if (found === null)
    return [
      'export const catalogue = []',
      'export const entryLoaders = {}',
      'export const previewLoaders = {}',
      'export const fixtureLoaders = {}',
    ]

  const root = hostRoot(dir)
  const loader = (id: string, abs: string): string => loaderLine(id, abs, served)

  const components = found.entries
    .map((entry) => loader(entry.id, path.resolve(root, entry.file)))
    .join('\n')
  const previews = found.entries
    .map((entry) => {
      const file = previewOf(root, entry)
      return file === null ? null : loader(entry.id, file)
    })
    .filter((line): line is string => line !== null)
    .join('\n')

  /*
   * Keyed by the fixture's own file rather than by entry, because that is the shape of the
   * thing: one fixture file feeds every component whose props it happens to fit, and which
   * ones those are is the checker's answer rather than a location's. A map per entry would
   * import the same module once per component that matched it.
   */
  const fixtures = found.fixtures.map((rel) => loader(rel, path.resolve(root, rel))).join('\n')

  return [
    `export const catalogue = ${JSON.stringify(catalogueEntries(dir, found), null, 2)}`,
    `export const entryLoaders = {\n${components}\n}`,
    `export const previewLoaders = {\n${previews}\n}`,
    `export const fixtureLoaders = {\n${fixtures}\n}`,
  ]
}

/** A component's preview beside it, `Chip.preview.tsx`, or null when it has none. */
function previewOf(root: string, entry: Entry): string | null {
  const candidate = path.resolve(root, entry.file).replace(/\.tsx$/, '.preview.tsx')
  return fs.existsSync(candidate) ? candidate : null
}

/** What the chrome lists for the catalogue: each entry, and whether a preview sits beside it. */
export function catalogueEntries(
  dir: string,
  found: Survey | null,
): Array<Entry & { preview: boolean }> {
  if (found === null) return []
  const root = hostRoot(dir)
  return found.entries.map((entry) => ({ ...entry, preview: previewOf(root, entry) !== null }))
}

/** A save request, believed only as far as it has been checked. */
type SaveRequest = { designId: string; values: Values; shot: boolean }

async function readSaveRequest(req: IncomingMessage): Promise<SaveRequest> {
  const body = await readBody(req, 'save')

  const designId = body['designId']
  if (typeof designId !== 'string') throw new Error('save body needs a designId')

  // `shot` defaults on: a save with no picture beside it is the odd case, and it
  // has to be asked for. Anything but an explicit `false` is a yes.
  return { designId, values: parseValues(body['values']), shot: body['shot'] !== false }
}

/**
 * A real 404, not `next()`. The app is served with `appType: 'mpa'`, so falling
 * through hands the request to the HTML fallback: an `<img>` would receive
 * `index.html` with a 200 and fail as a broken image rather than as a miss the
 * card can recover from.
 */
function sendMissing(res: ServerResponse): void {
  res.statusCode = 404
  res.setHeader('content-type', 'text/plain')
  res.end('no preview')
}

/**
 * Thumbnails for the collection. Rendering every card as a live iframe
 * would boot the whole app once per thumb; a PNG already exists for anything
 * that has been saved or shot, and the miss is what mounts a frame.
 */
function previewRoute(dir: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }

    const id = new URL(req.url ?? '', 'http://localhost').searchParams.get('d') ?? ''
    const found = findDesign(withProof(dir, discover(dir)), id)
    if (found === null) {
      sendMissing(res)
      return
    }

    const shot = picturesOf(dir, found.round).get(id)
    let picture: Buffer
    try {
      if (shot === undefined) throw new Error('no picture')
      // Read whole, since the background may replace the file while it is being sent.
      picture = fs.readFileSync(shot.file)
    } catch {
      sendMissing(res)
      return
    }

    res.statusCode = 200
    res.setHeader('content-type', 'image/png')
    res.setHeader('content-length', picture.length)
    // Whatever version was asked for, this is the picture as it stands.
    res.setHeader('cache-control', 'no-cache')
    res.end(req.method === 'HEAD' ? undefined : picture)
  }
}

async function save(
  dir: string,
  onSaved: OnSaved,
  server: ViteDevServer,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const { designId, values, shot } = await readSaveRequest(req)

    // Ask the thing that builds ids where this one lives, rather than rebuilding
    // the path from string surgery — a wrong path here writes the user's chosen
    // state somewhere else and still reports success.
    // `discover` alone, so a proof cannot be saved. The chrome draws no panel
    // for one, so nothing reaches here anyway — but a route that would happily
    // write a decision into a directory defined as deletable is a capability
    // waiting for the next caller, not a dead branch.
    const found = findDesign(discover(dir), designId)
    if (found === null) throw new Error(`unknown design: ${designId}`)
    const { round, design } = found

    fs.mkdirSync(round.savedDir, { recursive: true })
    const jsonPath = path.join(round.savedDir, `${design.name}.json`)
    const payload = { design: designId, savedAt: new Date().toISOString(), values }
    fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + '\n')

    let png: string | null = null
    if (shot) {
      png = await Promise.resolve(
        onSaved({ designId, values, savedDir: round.savedDir, name: design.name }),
      ).catch((err: unknown) => {
        server.config.logger.warn(`atelier: screenshot skipped — ${messageOf(err)}`)
        return null
      })
    }

    sendJson(res, 200, {
      ok: true,
      json: path.relative(path.dirname(dir), jsonPath),
      png: png === null ? null : path.relative(path.dirname(dir), png),
    })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * A review pass, appended to `notes.md`.
 *
 * The chrome's half of `atelier note`, and deliberately the same file rather than a
 * store of its own. `notes.md` is described in `src/cli/note.ts` as the cheapest
 * thing in the tool and the only one surviving a context clear, and that is true
 * because a decision and the thing that prompted it sit in one list in the order
 * they were said. A pins file beside it would be a second record to reconcile, and
 * the reconciliation is exactly what nobody would do.
 *
 * **Lines arrive formatted.** `pinLine` in `app/lib/pin.ts` builds what goes on the
 * clipboard and what goes in the file, so the two cannot drift — this adds the
 * bullet and the day, which is what `atelier note` adds, and nothing else. A
 * formatter here would be a second opinion about the same string.
 *
 * Each line names its own design and is resolved to its own round, so a pass that
 * walked two rounds lands in both files rather than being flattened into one.
 */
async function noteRoute(dir: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readBody(req, 'note')
    const lines = body['lines']
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new Error('note body needs a non-empty `lines` array')
    }

    // `discover` alone, so a pin cannot write into the proof — the same guard
    // `save` states above, and for the same reason: `.atelier/proof/` is defined
    // as deletable, and a route that would append a decision to it is a capability
    // waiting for its next caller.
    const studies = discover(dir)
    const written = new Map<NotesHome, NewNote[]>()

    for (const line of lines) {
      if (!isObject(line)) throw new Error('every line must be an object')
      const designId = line['designId']
      const text = line['text']
      if (typeof designId !== 'string' || typeof text !== 'string' || text.trim() === '') {
        throw new Error('every line needs a designId and non-empty text')
      }
      const home = noteHome(studies, designId)
      if (typeof line['picture'] === 'string') refuseMoved(studies, designId, line['picture'])
      /*
       * The anchor rides in the sibling rather than in the sentence.
       *
       * It is machine data with no business in prose — a JSON blob in the middle of
       * a line somebody reads — and leaving it out entirely would mean a written pin
       * could never be drawn back onto the design, which is most of what anchoring
       * is for. `src/lib/notes.ts` argues the split.
       */
      const state = {
        ...(line['anchor'] === undefined ? {} : { anchor: line['anchor'] }),
        designId,
        specimen: typeof line['specimen'] === 'string' ? line['specimen'] : null,
      }
      written.set(home, [...(written.get(home) ?? []), { text, state }])
    }

    /*
     * Every line resolved before anything is written, so a pass with one bad
     * design in it fails whole rather than leaving half of itself on disk. The
     * chrome clears the pass on success, and a partial write would clear the words
     * that never landed.
     */
    for (const [home, notes] of written) addNotes(home, notes)

    sendJson(res, 200, {
      ok: true,
      files: [...written.keys()].map((home) => path.relative(path.dirname(dir), notesFile(home))),
    })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * A round's notes, with everything known about each one.
 *
 * The chrome could only ever *write* here before, which was an odd asymmetry: the
 * user puts words into a file they cannot read back in the tool, and only `atelier
 * brief` — that is, the agent — ever sees them. This is the other half.
 *
 * Read fresh per request. The file has two authors, `atelier note` on one side and
 * the chrome on the other, so anything cached would be a copy that goes wrong the
 * moment an agent writes a line while the panel is open.
 */
async function notesRoute(dir: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const asked = await readBody(req, 'notes')
    const designId = asked['designId']
    if (typeof designId !== 'string') throw new Error('notes body needs a designId')
    const found = findDesign(discover(dir), designId)
    if (found === null) throw new Error(`unknown design: ${designId}`)

    sendJson(res, 200, {
      ok: true,
      round: found.round.id,
      notes: toldNotes(found.round),
    })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * Mark a note dealt with, or put it back.
 *
 * **The one mutable thing about a written note**, and it never touches `notes.md`:
 * the words stay exactly as they were appended and this writes a sibling. The actor
 * is carried because an agent ticking its own work is making a claim, and a claim
 * you can see is one you can check — `notes/2026-08/a-note-that-can-be-done.md`.
 *
 * The stamp is rewritten on every mark rather than trusted from before, so a tick
 * always describes the line that is there now.
 */
async function addressedRoute(
  dir: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const asked = await readBody(req, 'addressed')
    const designId = asked['designId']
    const index = asked['index']
    if (typeof designId !== 'string' || typeof index !== 'number') {
      throw new Error('addressed body needs a designId and an index')
    }
    const home = noteHome(discover(dir), designId)

    const lines = noteLines(home)
    const line = lines[index]
    if (line === undefined) throw new Error(`no note at ${index}`)

    const state = readNotes(home)
    const entry: NoteState = { ...state[String(index)], stamp: stampOf(line) }
    if (asked['addressed'] === false) delete entry.addressed
    else {
      entry.addressed = {
        by: asked['by'] === 'agent' ? 'agent' : 'you',
        day: currentDay(),
      }
    }
    state[String(index)] = entry
    writeNotes(home, state)

    sendJson(res, 200, { ok: true, addressed: entry.addressed ?? null })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

/**
 * The other checkouts, and where their galleries are.
 *
 * Read fresh per request rather than cached at boot, because both halves of the
 * answer move under a long-lived server: worktrees are added and removed, and a
 * gallery is started or stopped in a terminal this process cannot see.
 */
async function worktreesRoute(dir: string, res: ServerResponse): Promise<void> {
  try {
    const worktrees = await liveWorktrees(dir)
    sendJson(res, 200, {
      worktrees: worktrees.map((wt) => ({
        root: wt.root,
        branch: wt.branch,
        current: wt.current,
        // What that checkout has waiting in `.atelier/proof/`. Sent because it is
        // one of the two reasons a row is on this list at all, and a row that
        // cannot say why it is here is a row you have to visit to find out.
        proofs: wt.proofs,
        url: wt.url,
      })),
    })
  } catch (err) {
    sendJson(res, 500, { error: messageOf(err) })
  }
}

/**
 * Send the browser to the gallery for another checkout, starting it if it is
 * not up.
 *
 * **A redirect, because the switcher's rows are links.** The row's `href` is
 * this address, and a link's address is a GET: the click opens a new tab, that
 * tab asks here, and whatever waiting a boot costs happens there — the gallery
 * you clicked in never blocks, and cmd-click and middle-click work because the
 * browser is doing the opening rather than a script. It also answers a question
 * a URL in the `href` could not: the list of checkouts is allowed to be stale,
 * and a stale row pointing here still attaches to whatever is actually running.
 *
 * **The requested path is checked against the list, never trusted.** Anything
 * that can reach a dev server on localhost can send a GET, and the hook behind
 * this starts a process — so the only paths reachable through it are the
 * checkouts this repository already has, each of which already holds an
 * `.atelier/`. A path that is not one of them is a 404 rather than an error,
 * because from the caller's side there is nothing there. `refuseForeign` runs
 * before this, so the request has already been shown to be the gallery's own.
 *
 * `listWorktrees` and not `switchable`: which rows the switcher *offers* is a
 * display decision that moves as work lands, and a page held open across that
 * change should still be able to open the row it is showing. What is checked
 * here is the thing that has to be true — that the path is a checkout of this
 * repository — and that does not move.
 *
 * Failures are a sentence rather than JSON: the reader is a person in a tab
 * that shows nothing else.
 */
async function openRoute(
  dir: string,
  openWorktree: OpenWorktree,
  root: string,
  res: ServerResponse,
): Promise<void> {
  try {
    if (root === '') throw new Error('open needs a root: /__atelier/open?root=<checkout>')

    const known = listWorktrees(dir).find((wt) => wt.root === root)
    if (known === undefined) {
      sendText(res, 404, `not a worktree of this repository: ${root}`)
      return
    }

    const pending = openWorktree(known.root)
    if (pending === null) {
      throw new Error('this gallery cannot start another — run `atelier dev` in that worktree')
    }

    // 302 and not 301: the browser may cache a permanent redirect, and where a
    // checkout's gallery is can change between one click and the next.
    res.statusCode = 302
    res.setHeader('location', await pending)
    res.end()
  } catch (err) {
    sendText(res, 500, messageOf(err))
  }
}

/**
 * Why a design will not load, in the words of whatever refused it.
 *
 * The frame already knows that a module failed, and knows nothing else: a 500 on
 * a dynamic import reaches the importer as *"Failed to fetch dynamically
 * imported module"* and no more, because the browser will not hand a script's
 * error body to the script that asked for it. The sentence worth reading —
 * which import, from which file, at which line — has only ever existed on this
 * side. It went to the terminal, and it went into Vite's error overlay, which is
 * off here because a broken cell was painting itself over the whole gallery.
 *
 * So the frame asks instead. `transformRequest` re-runs the pipeline for that
 * one module and throws whatever the plugin threw, which is where the missing
 * specifier and its line number are.
 *
 * **A routine question, not an emergency.** `.atelier/CLAUDE.md` says a round
 * reaching into live code is expected to stop rendering once the app moves far
 * enough, and calls that the price of it having been accurate on the day it was
 * made. This route exists so that a round which has reached that day can say so
 * in the cell, rather than the gallery going dark over it.
 *
 * **It answers about the design's own module and no further.** A design that
 * transforms cleanly while something it imports does not is reported as no
 * reason at all, and the frame keeps the browser's wording. Following the
 * import graph to find the real culprit is a build, and the answer would arrive
 * long after the person had read the terminal.
 */
async function whyRoute(
  dir: string,
  server: ViteDevServer,
  id: string,
  res: ServerResponse,
): Promise<void> {
  const found = findDesign(withProof(dir, discover(dir)), id)
  if (found === null) {
    sendJson(res, 404, { ok: false, error: `no such design: ${id}` })
    return
  }

  try {
    await server.transformRequest(fsUrl(found.design.file))
    // It transforms now. Either the file was fixed between the frame's failure
    // and this question, or what broke was never this module.
    sendJson(res, 200, { ok: true, reason: null })
  } catch (err) {
    // A 200 carrying the bad news, because the *asking* worked. A 500 here would
    // make the frame fall back to the browser's wording, which is the wording
    // this route exists to replace.
    sendJson(res, 200, { ok: true, reason: messageOf(err) })
  }
}

/**
 * Output folders live alongside designs, so saving a JSON or a PNG must not
 * look like the design set changed.
 *
 * Nor may a reference: the set tells open pages about itself (see `inspirationRoutes.ts`), and a
 * reload would lose the person's place each time the agent finds another. Only a study gaining
 * its first or losing its last is news here, since that is when the library lists it differently.
 */
function watchDesigns(dir: string, server: ViteDevServer, invalidate: () => void): void {
  const OUTPUT = new Set(['saved', '.shots', '.cache'])
  const tracked = (target: string): boolean => {
    if (!target.startsWith(dir + path.sep)) return false
    return !path
      .relative(dir, target)
      .split(path.sep)
      .some((segment) => OUTPUT.has(segment) || segment.startsWith('.'))
  }

  const isDesign = (file: string): boolean => tracked(file) && file.endsWith('.tsx')
  server.watcher.on('add', (file) => {
    if (isDesign(file)) invalidate()
  })
  server.watcher.on('unlink', (file) => {
    if (isDesign(file)) invalidate()
  })

  const withSets = (): string =>
    discover(dir)
      .filter(({ references }) => references.length > 0)
      .map(({ id }) => id)
      .toSorted()
      .join('\n')
  let listed = withSets()
  const onFolder = (folder: string): void => {
    if (!tracked(folder)) return
    if (setChanged(dir, folder) === null) {
      invalidate()
      return
    }
    const now = withSets()
    if (now === listed) return
    listed = now
    invalidate()
  }
  server.watcher.on('addDir', onFolder)
  server.watcher.on('unlinkDir', onFolder)
}

/**
 * The catalogue, reaching pages as its surveys finish.
 *
 * A page opened during the first survey is served without one, and its manifest says so. Its
 * chrome then asks here, over Vite's socket, to be told when there is a catalogue to load
 * again for. **Asked for rather than announced**, because a page may have read its manifest
 * and not yet be listening when the survey finishes, and would keep the empty one. Only the
 * chrome asks, so a frame some command has opened alone is never reloaded under it.
 *
 * A document whose own address is in the catalogue waits for the first survey instead: it
 * has nothing to draw without one, and a frame drawn early reports an entry that does not
 * exist.
 */
function serveCatalogue(
  dir: string,
  server: ViteDevServer,
  surveys: Surveys,
  { invalidate, rebuild }: { invalidate: () => void; rebuild: () => void },
): void {
  const source = (): string => catalogueSource(dir, surveys.found(), true).join('\n')
  let first = surveys.pending()
  let served = source()
  surveys.onFinished(() => {
    const now = source()
    // A survey can land seconds after the edit that asked for it, by when a page is in use
    // again: one that changed nothing the catalogue says is no reason to reload it.
    if (now !== served) (first ? invalidate : rebuild)()
    first = false
    served = now
  })

  const tell = async (client: WebSocketClient): Promise<void> => {
    await surveys.first
    if (surveys.found() === null) return
    // Again, for a manifest still being written when the survey finished.
    invalidate()
    client.send('atelier:surveyed')
  }
  server.ws.on('atelier:surveying', (_data: unknown, client: WebSocketClient) => {
    void tell(client)
  })

  const hold = async (next: () => void): Promise<void> => {
    await surveys.first
    next()
  }
  server.middlewares.use((req, _res, next) => {
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost')
    const page = pathname === '/' || pathname.endsWith('.html')
    if (!surveys.pending() || !page || !searchParams.has('cat')) {
      next()
      return
    }
    void hold(next)
  })
}

/**
 * The host's own source, watched so the catalogue stops going stale under you.
 *
 * **Everything the survey decided is frozen until the next one** — the entries, their
 * knobs, which fixture values a prop can reach — because its result is held. Only
 * a fixture's *value* escapes that, since the chrome imports the real module and Vite
 * serves the new one. So editing a fixture's text updates the render, and adding an export
 * to the same file does nothing at all, including after a full page reload.
 *
 * That asymmetry is what makes it worth watching: the failure reads as the tool ignoring
 * you rather than as a cache, and there is nothing on screen to suggest a restart.
 *
 * Debounced because one save is several events and an editor may touch a directory at
 * once, and because a walk of a large client takes seconds. That cost is also why this is
 * not the design watcher: a design changes on every keystroke and must stay cheap, where
 * host source does not.
 *
 * With no `resurvey`, the source is watched and nothing more, for a built gallery, which
 * hears each edit off this same watcher and asks for its own.
 */
function watchCatalogue(dir: string, server: ViteDevServer, resurvey: (() => void) | null): void {
  const config = readUserConfig(dir)
  if (config.catalogue === null) return
  const root = hostRoot(dir)

  /*
   * Watched wider than the include paths, because two of the things that matter are
   * outside them: a `*.fixtures.ts` may sit anywhere in the TypeScript project, and the
   * wrapper is wherever the config says. The tsconfig's directory is the boundary the
   * survey itself uses, so it is the one to watch.
   */
  const tsconfig = nearestTsconfig(root, config.catalogue.include)
  const watched =
    tsconfig === null
      ? path.resolve(root, config.catalogue.include[0] ?? '.')
      : path.dirname(tsconfig)
  server.watcher.add(watched)
  if (resurvey === null) return

  const matters = (file: string): boolean => {
    if (!file.startsWith(watched + path.sep)) return false
    const rel = path.relative(watched, file)
    if (rel.split(path.sep).some((s) => s === 'node_modules' || s.startsWith('.'))) return false
    return /\.tsx?$/.test(file)
  }

  let pending: NodeJS.Timeout | null = null
  const bump = (file: string): void => {
    if (!matters(file)) return
    if (pending !== null) clearTimeout(pending)
    pending = setTimeout(resurvey, 250)
  }

  server.watcher.on('add', bump)
  server.watcher.on('unlink', bump)
  // `change` too, and it is the case the other watcher does not need: a design's *content*
  // is loaded live, where a props type or a fixture's export list is read at survey time.
  server.watcher.on('change', bump)
}

/**
 * Wait for the host's boot, and say why it failed if it did, else null.
 *
 * Only for the message: the host is asked either way, since one that was slow, or that
 * somebody started by hand, answers after its boot was given up on.
 */
const cameUp = (host: Host): Promise<string | null> => host.up.then(() => null, messageOf)

/** What a host that did not come up, and still does not answer, is reported as. */
const notUp = (url: string, why: string): string =>
  `the remote component server at ${url} did not come up — ${why}`

/**
 * One `RemoteComponent` render: `{ component, props }` in, an HTML fragment out.
 *
 * The body is checked and re-serialised rather than piped through, so what reaches
 * the host is exactly the JSON the wire contract names — a frame cannot smuggle a
 * header or a different shape past this by being the thing that sent it. Node's
 * `fetch` sets `Host` from the URL, which is what Rails' host authorization wants
 * to see; forwarding the browser's would name this server's port instead.
 *
 * **Every failure is a 502 with a sentence that names `url`.** The frame throws
 * that body into its boundary, so `check`, `shot` and `read` all report the render
 * stage with the address in it — the one thing a person needs to fix a server that
 * is down, on the wrong port, or answering a 500. A host's own error page is HTML
 * pages long, so it is quoted as its first line of text rather than forwarded.
 */
async function remoteRoute(host: Host, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const fail = (status: number, reason: string): void => {
    res.statusCode = status
    res.setHeader('content-type', 'text/plain; charset=utf-8')
    res.end(reason)
  }
  // The lookup's failure is the whole answer: it names the command and quotes
  // what it printed, and there is no URL to put beside it.
  let remote: HostAddress | null
  try {
    remote = await host.address
  } catch (err) {
    fail(502, messageOf(err))
    return
  }
  if (remote === null) {
    fail(
      500,
      'RemoteComponent needs "remoteComponent" in .atelier/atelier.config.json — { "url": "http://localhost:3000/…", "command": "…", "stylesheets": ["/assets/…"] }, or "url": "http://localhost:{port}/…" with a "port" command that prints it',
    )
    return
  }

  let body: Record<string, unknown>
  try {
    body = await readBody(req, 'remote')
  } catch (err) {
    fail(400, messageOf(err))
    return
  }
  const component = body['component']
  const props = body['props'] ?? {}
  if (typeof component !== 'string' || !isObject(props)) {
    fail(400, 'remote body needs a `component` string and a `props` object')
    return
  }

  const down = await cameUp(host)

  // The body read is inside the `try` with the fetch: the timeout covers both,
  // and a host restarted mid-answer resets the connection during the read.
  let answer: Response
  let html: string
  try {
    answer = await fetch(remote.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/html' },
      body: JSON.stringify({ component, props }),
      // Long enough for a cold Rails render, short enough that a hung host fails
      // the command instead of hanging `check` on its first knob for ever.
      signal: AbortSignal.timeout(15_000),
    })
    html = await answer.text()
  } catch (err) {
    const why = `could not reach the remote component server at ${remote.url} — ${messageOf(err)}`
    fail(502, down === null ? why : notUp(remote.url, down))
    return
  }

  if (!answer.ok) {
    fail(502, `${remote.url} answered ${answer.status} for ${component}: ${firstLineOf(html)}`)
    return
  }
  res.statusCode = 200
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(html)
}

/**
 * Where the frame asks for anything the host serves by path — the same string
 * `app/lib/remote.tsx` rewrites a fragment's `/assets/…` to. Connect strips the
 * prefix, so `req.url` inside the route is the path on the host.
 */
export const REMOTE_ASSETS = '/__atelier/remote/asset'

/**
 * One GET forwarded to the host's origin, body and type unchanged — except that a
 * stylesheet has its root-relative `url(/…)` pointed back through here, because
 * those resolve against *this* origin once the sheet is served from it. Relative
 * ones need nothing: they resolve against the sheet's own path, which is already
 * under the prefix. `@import` is left alone; a host's compiled stylesheet has
 * already flattened its imports.
 */
async function remoteAssetRoute(
  host: Host,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const fail = (status: number, reason: string): void => {
    res.statusCode = status
    res.setHeader('content-type', 'text/plain; charset=utf-8')
    res.end(reason)
  }
  let remote: HostAddress | null
  try {
    remote = await host.address
  } catch (err) {
    fail(502, messageOf(err))
    return
  }
  if (remote === null) {
    fail(404, 'no remoteComponent configured')
    return
  }
  /*
   * The host's origin and nothing else. The path is resolved as a URL reference,
   * and a reference is allowed to name a host — `//other/x`, and `/\other/x`,
   * which the parser reads the same way — so a forward that took the result on
   * trust would fetch from wherever a fragment pointed it. Compared after
   * resolving rather than filtered before, so every spelling is one check.
   */
  const origin = new URL(remote.url).origin
  const target = new URL(req.url ?? '/', origin)
  if (target.origin !== origin) {
    fail(404, `not on the remote component server: ${req.url ?? '/'}`)
    return
  }
  const down = await cameUp(host)

  // The body read sits inside the `try` with the fetch, as in `remoteRoute`.
  let answer: Response
  let body: Buffer
  try {
    answer = await fetch(target, { signal: AbortSignal.timeout(15_000) })
    body = req.method === 'HEAD' ? Buffer.alloc(0) : Buffer.from(await answer.arrayBuffer())
  } catch (err) {
    const why = `could not fetch ${target.href} from the remote component server — ${messageOf(err)}`
    fail(502, down === null ? why : notUp(remote.url, down))
    return
  }
  const type = answer.headers.get('content-type') ?? 'application/octet-stream'
  res.statusCode = answer.status
  res.setHeader('content-type', type)
  res.setHeader('cache-control', 'no-store')
  if (type.startsWith('text/css')) {
    res.end(body.toString('utf8').replace(/url\((\s*['"]?)\/(?!\/)/g, `url($1${REMOTE_ASSETS}/`))
    return
  }
  res.end(body)
}

/** What an error page escapes, put back so a quoted value reads as it was sent. */
const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', '#39': "'" }

/** The first line of text in a body that may be a whole HTML error page. */
function firstLineOf(body: string): string {
  const text = body
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(quot|amp|lt|gt|#39);/g, (_m, name: string) => ENTITIES[name] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 240 ? `${text.slice(0, 240)}…` : text
}

/**
 * The `/__atelier/*` surface, mounted in one place.
 *
 * Its own function because `configureServer` had grown past what the lint rule
 * allows in one body, and that is a fair reading of it: the watcher wiring it
 * still holds and the routes below are two different jobs that happened to
 * share a hook.
 */
function mountRoutes(
  server: ViteDevServer,
  dir: string,
  {
    onSaved,
    openWorktree,
    runExport,
    host,
    openStore,
    onOpened,
  }: Pick<
    AtelierPluginOptions,
    'onSaved' | 'openWorktree' | 'runExport' | 'host' | 'openStore' | 'onOpened'
  >,
): void {
  /*
   * Which `.atelier` this server is serving, for anything deciding whether to
   * attach to it rather than boot its own.
   *
   * Identity rather than liveness, and that is the whole point of the route:
   * the record under `.cache/` that names this port is a hint, a crash strands
   * it, and the OS reuses ports freely. Answering "something is listening" is
   * not enough — attaching to another repo's gallery would read the wrong
   * designs and report them confidently.
   */
  server.middlewares.use('/__atelier/whoami', (_req, res) => {
    res.statusCode = 200
    res.setHeader('content-type', 'application/json')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify({ atelier: true, dir }))
  })
  /*
   * The other checkouts of this repository, and a way into them.
   *
   * A gallery is bound to one checkout — see `src/lib/worktrees.ts` — so the
   * chrome switches between galleries rather than merging them, and these two
   * routes are the whole of what it needs: which checkouts there are, and a
   * way across to the one you picked.
   */
  server.middlewares.use('/__atelier/worktrees', (req, res, next) => {
    if (req.method !== 'GET') {
      next()
      return
    }
    void worktreesRoute(dir, res)
  })
  // A GET, because it is the switcher's `href`. `?root=`, read the way `why`
  // below reads `?d=`. Guarded, because an address that starts a process is
  // reachable by anything that can make the browser navigate — and a pasted or
  // bookmarked copy of it is refused for the same reason, by design.
  server.middlewares.use('/__atelier/open', (req, res, next) => {
    if (req.method !== 'GET') {
      next()
      return
    }
    if (refuseForeign(req, res)) return
    const root = new URL(req.url ?? '', 'http://localhost').searchParams.get('root') ?? ''
    void openRoute(dir, openWorktree, root, res)
  })
  // What the frame cannot see for itself — see `whyRoute`. `?d=`, the same
  // spelling the preview route uses for the same thing.
  server.middlewares.use('/__atelier/why', (req, res, next) => {
    if (req.method !== 'GET') {
      next()
      return
    }
    const id = new URL(req.url ?? '', 'http://localhost').searchParams.get('d') ?? ''
    void whyRoute(dir, server, id, res)
  })
  /*
   * The user's own words, reaching the record without an agent retyping them.
   *
   * The one route here that writes something a person wrote. Everything else
   * the chrome sends is state it was handed — values it rendered, a checkout it
   * was told about — and this is the gap `notes/2026-08/field-survey.md` named:
   * `notes.md` was writable only through the CLI, so what the user said reached
   * it second-hand or not at all.
   */
  server.middlewares.use('/__atelier/note', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    // Answers its own failures with a 500 body, like `save` and `open`.
    void noteRoute(dir, req, res)
  })
  /*
   * Reading the record, and marking a line dealt with.
   *
   * The pair that turns `notes.md` from a sink into a surface. Both POST, even
   * the read: it takes a design id in a body rather than a query, which keeps
   * the ref-resolving identical to every other route here and avoids a second
   * spelling of the same lookup.
   */
  server.middlewares.use('/__atelier/notes', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    void notesRoute(dir, req, res)
  })
  server.middlewares.use('/__atelier/addressed', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    void addressedRoute(dir, req, res)
  })
  server.middlewares.use('/__atelier/preview', previewRoute(dir))
  // What the person looks at, so the next start has it ready — see `src/lib/activity.ts`.
  server.middlewares.use('/__atelier/opened', (req, res, next) => {
    if (req.method !== 'POST' || onOpened === undefined) {
      next()
      return
    }
    if (refuseForeign(req, res)) return
    void openedRoute(onOpened, req, res)
  })
  /*
   * A component rendered by the host's own server, for `RemoteComponent`.
   *
   * Forwarded from here rather than fetched by the frame, because the frame's
   * origin is this server on whatever port it got — ephemeral for `check` and
   * `shot` — and a host endpoint that had to allow every one of those with CORS
   * would be an endpoint written for atelier rather than an ordinary route.
   */
  server.middlewares.use('/__atelier/remote', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    // Answers its own failures, like `save`: a 502 naming the host is the message
    // the frame throws, so a down server reads as *this URL did not answer*.
    void remoteRoute(host, req, res)
  })
  /*
   * The host's stylesheets, fonts and images, for the same frame.
   *
   * Through here rather than straight from the host, and the reason is the font:
   * a browser loads a cross-origin stylesheet and image without asking, but a
   * `@font-face` source is fetched under CORS, so a stylesheet loaded from the
   * host's origin renders in the fallback face unless the host sends
   * `Access-Control-Allow-Origin` — which is the header the forwarding route
   * exists to spare it. Same origin as the frame, and nothing is asked of the host.
   */
  server.middlewares.use(REMOTE_ASSETS, (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }
    void remoteAssetRoute(host, req, res)
  })
  server.middlewares.use('/__atelier/save', (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    // The handler owns its own failures — it answers 500 rather than
    // throwing — so nothing here is left to a rejection handler.
    void save(dir, onSaved, server, req, res)
  })
  // The round as a file, from the chrome — see `exportRoutes.ts`.
  mountExportRoutes(server, dir, runExport)
  // The studies kept in the archive, for the library — see `archiveRoutes.ts`.
  mountArchiveRoutes(server, dir, openStore)
  // A study's references, for its inspiration screen — see `inspirationRoutes.ts`.
  mountInspirationRoutes(server, dir)
}

/**
 * Bridges the harness (which lives in the atelier package) to the host repo's
 * .atelier directory: exposes the design manifest, keeps it live as files come
 * and go, and handles saves.
 */
export function atelierPlugin({
  dir,
  cssEntry,
  onSaved,
  openWorktree,
  runExport,
  host,
  captured = null,
  only = null,
  onlyDesign = null,
  sharedRuntime = false,
  surveys,
  resurveys = true,
  openStore,
  onOpened,
}: AtelierPluginOptions): Plugin {
  // Which of the two import forms the manifest may use. Read off the resolved
  // config rather than inferred from `only`, because they answer different
  // questions and nothing guarantees they stay in step.
  let served = true

  return {
    name: 'atelier',
    enforce: 'pre',

    configResolved(config) {
      served = config.command === 'serve'
    },

    resolveId(id, importer, options) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
      // The Tailwind entry is generated inside the host repo; hand back its real
      // path so Vite's CSS pipeline treats it like any other stylesheet.
      if (id === CSS_ID) return cssEntry
      // What a design's `import … from 'atelier'` re-exports. Must land on the
      // same module the shim registers into, or `inject()` writes to a registry
      // nothing reads and every rule silently no-ops.
      // A dev server answers every one of them, and the shim, with the frame's bundle,
      // which carries them all as one module — see `runtime.ts`. The reasons below are
      // why a build still needs each answered with its own file.
      if (
        (served || sharedRuntime) &&
        (RUNTIME_IDS.has(id) ||
          ((id === JSX_ID || id === JSX_DEV_ID) && shouldShim(importer, options)))
      ) {
        return FRAME_API
      }
      if (id === INJECT_ID) return normalizeId(INJECT_RUNTIME)
      // Same rule for the same reason: a second copy of this module has its own
      // context, so `useTweak` would find no binding and every write would throw.
      if (id === TWEAK_ID) return normalizeId(TWEAK_RUNTIME)
      // Not for that reason — the colour maths is pure, so a second copy would
      // work fine. It is aliased so there is one *implementation*: `atelier read`
      // measures contrast over computed colours and prints the number, and an
      // arithmetic that disagrees with the design's by a rounding is a
      // discrepancy nobody would ever find.
      if (id === COLOUR_ID) return normalizeId(COLOUR_RUNTIME)
      // Weaker again — the wireframe parts are stateless, so a second copy would
      // render the same. It is aliased so the *stylesheet* it imports resolves,
      // since the vendored borders and font sit relative to that file.
      if (id === WIRE_ID) return normalizeId(WIRE_RUNTIME)
      // The strong reason again — see `REMOTE_RUNTIME`: the frame waits on this
      // module's count of requests in flight, and a second copy would count its own.
      if (id === REMOTE_ID) return normalizeId(REMOTE_RUNTIME)
      if (id === JSX_ID || id === JSX_DEV_ID) {
        return shouldShim(importer, options) ? normalizeId(JSX_SHIM) : undefined
      }
      return undefined
    },

    // The chrome's colours and faces are derived from atelier's config by the kit, so
    // they are written here rather than into the file. Appended, because an `@import`
    // has to stay first, and custom properties do not care where they are declared.
    transform(code, id) {
      if (normalizeId(id.split('?')[0] ?? id) !== normalizeId(CHROME_CSS)) return undefined
      return { code: `${code}\n${THEME_CSS}`, map: null }
    },

    async load(id) {
      if (id !== RESOLVED_ID) return undefined
      return buildManifest(dir, { only, onlyDesign, captured }, host, served, surveys)
    },

    configureServer(server) {
      server.watcher.add(dir)

      const invalidate = (): void => {
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID)
        if (mod !== undefined) server.moduleGraph.invalidateModule(mod)
      }
      const rebuild = (): void => {
        invalidate()
        server.ws.send({ type: 'full-reload' })
      }

      watchDesigns(dir, server, rebuild)
      answerPictures(dir, server)

      if (surveys !== undefined) {
        serveCatalogue(dir, server, surveys, { invalidate, rebuild })
        watchCatalogue(dir, server, resurveys ? surveys.resurvey : null)
      }

      mountRoutes(server, dir, { onSaved, openWorktree, runExport, host, openStore, onOpened })
    },
  }
}
