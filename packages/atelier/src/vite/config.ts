import { createRequire } from 'node:module'
import path from 'node:path'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import react from '@vitejs/plugin-react'
import type { Alias, InlineConfig } from 'vite'
import { readUserConfig, type UserConfig } from '../lib/hostConfig.ts'
import type { HostServer } from '../lib/hostServer.ts'
import { likelyRounds } from '../lib/activity.ts'
import { componentFiles } from '../lib/catalogue.ts'
import { isPreview } from '../lib/previews.ts'
import type { Surveys } from '../lib/surveys.ts'
import {
  APP_ROOT,
  discover,
  hostRoot,
  KIT_ROOT,
  PKG_ROOT,
  withProof,
  type Round,
} from '../lib/paths.ts'
import { entryCssPlugin, tailwindPlugins, writeEntryCss } from './entryCss.ts'
import {
  atelierPlugin,
  hostModulesPlugin,
  type OnOpened,
  type OnSaved,
  type OpenWorktree,
  type RunExport,
  type RemoteCaptured,
} from './plugin.ts'
import { runtimePlugin } from './runtime.ts'

const require = createRequire(import.meta.url)

/**
 * Design files live in the host repo, so bare `react` imports inside them would
 * resolve against the host's node_modules — a second React instance, and every
 * hook throws. Pin every React entry point to the copy the harness renders with.
 *
 * The two JSX runtimes are deliberately absent, and adding them back disables
 * injection everywhere without a word. `resolve.alias` runs *before* user
 * `enforce: 'pre'` plugins, so an entry here would make the shim branch in
 * src/vite/plugin.ts unreachable. The plugin owns those two ids instead; the
 * shim it points at imports the real runtime from inside this package, which
 * pins it to the same React copy just as firmly as an alias would.
 */
function reactAlias(): Alias[] {
  const ids = ['react', 'react-dom', 'react-dom/client']
  return ids.map((id) => ({
    find: new RegExp(`^${id.replace('/', '\\/')}$`),
    replacement: require.resolve(id),
  }))
}

/**
 * Every file the dev server transforms before anyone asks: the chrome's two pages, the
 * designs somebody is likely to open, and the catalogue's components and wrapper.
 *
 * This is how a cold start loads each frame once. A frame imports its design through
 * `virtual:atelier-manifest`, so nothing a design imports is known from the chrome's pages
 * alone, and each library found later, when a frame asked for it, re-ran the optimizer.
 * A changed optimizer reloads every open page, so a cold gallery loaded each frame three
 * or four times over. Warming these files finds their libraries while the optimizer is
 * still holding its first result for the crawl to end, so it bundles them all at once.
 *
 * **Only the likely designs, though warming them all would find every library.** Warming
 * competes with the page it is for: over a few dozen studies it kept the first screen waiting
 * seconds, and made no round any quicker to open. What that gives up is the older study that
 * imports a package nothing else has loaded yet, which reloads the open pages once when it is
 * first drawn. A command that opens one design and leaves has no first screen to protect, and
 * that reload would land on the page it is reading, so it warms every design.
 *
 * **Warm-up, not `optimizeDeps.entries`, though entries look like the direct answer.**
 * Entries feed one esbuild scan, and Vite drops that whole scan when any file in it fails
 * to parse or imports a package that is not installed; the reloads come back for every
 * frame. A round that has stopped compiling is a routine state for a gallery to be in,
 * so it must not cost the rest of the library. Warm-up transforms each file on its own,
 * and a broken one fails alone.
 *
 * **Paths are passed as they are, unescaped.** Vite globs any that look like a pattern, a
 * route group's `(marketing)` or a `[slug]` directory, and its glob still finds the file
 * by its literal name; escaped, the same path matched nothing.
 *
 * Read once, when the config is made. A design added while the server runs is found when
 * a frame first asks for it, at one reload per new library rather than one per frame.
 */
function warmupFiles(dir: string, userConfig: UserConfig, warm: Warm): string[] {
  const rounds =
    warm === 'likely'
      ? likelyRounds(dir)
      : withProof(dir, discover(dir)).flatMap((study) => study.rounds)
  const designs = rounds.flatMap((round) => round.designs.map((design) => design.file))
  const catalogue = userConfig.catalogue
  const components =
    catalogue === null
      ? []
      : [
          ...componentFiles(hostRoot(dir), catalogue.include, catalogue.exclude),
          ...(catalogue.wrapper === null ? [] : [path.resolve(hostRoot(dir), catalogue.wrapper)]),
        ]
  return [
    path.join(APP_ROOT, 'index.html'),
    path.join(APP_ROOT, 'frame.html'),
    ...designs,
    ...components,
  ]
}

/**
 * Which designs a live server transforms ahead: the likely ones for a gallery, every one for a
 * command that opens designs by name — see `warmupFiles`.
 */
export type Warm = 'likely' | 'every'

/** What a server hands the plugin, or what a build stands in for one with. */
export type HostLink = Pick<HostServer, 'address' | 'up'>

export type ViteConfigOptions = {
  dir: string
  port: number
  onSaved: OnSaved
  openWorktree: OpenWorktree
  runExport: RunExport
  /** The host's component server, its address and when it answers — see `AtelierPluginOptions`. */
  host: HostLink
  /** An export's captured remote fragments — see `AtelierPluginOptions`. A server has none. */
  captured?: RemoteCaptured | null
  /** One round, for an export build. Null serves the whole repo — see `AtelierPluginOptions`. */
  only?: Round | null
  /** One design inside it, for a standalone export — see `AtelierPluginOptions`. */
  onlyDesign?: string | null
  /** A built gallery's round build, which leaves the runtime to the frame — see `AtelierPluginOptions`. */
  sharedRuntime?: boolean
  /** The server's catalogue — see `AtelierPluginOptions`. A build has none. */
  surveys?: Surveys
  /** See `AtelierPluginOptions`. */
  resurveys?: boolean
  /** See `AtelierPluginOptions`. */
  openStore?: OpenStore | undefined
  /** See `AtelierPluginOptions`. */
  onOpened?: OnOpened
  /** See `Warm`. */
  warm?: Warm
}

export function createViteConfig({
  dir,
  port,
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
  warm = 'likely',
}: ViteConfigOptions): InlineConfig {
  const userConfig = readUserConfig(dir)
  const entryCss = writeEntryCss(dir, userConfig)

  const userAlias: Alias[] = Object.entries(userConfig.alias).map(([find, replacement]) => ({
    find,
    replacement: path.resolve(hostRoot(dir), replacement),
  }))

  /*
   * The directories a bare specifier gets a second chance from — see
   * `hostModulesPlugin`. The alias targets, plus the host root for the common case
   * where the repo is not a monorepo and declared its dependencies at the top.
   */
  const hostRoots = [...new Set([...userAlias.map((entry) => entry.replacement), hostRoot(dir)])]

  return {
    configFile: false,
    root: APP_ROOT,
    // Vite treats the app dir as the study, so it would look for a .env and a
    // cache dir in the package. Keep all writable state inside the host repo.
    cacheDir: path.join(dir, '.cache', 'vite'),
    envFile: false,
    clearScreen: false,
    appType: 'mpa',
    plugins: [
      // Ahead of `atelierPlugin`, whose reload has to find the stylesheet already stale.
      entryCssPlugin(dir, userConfig),
      atelierPlugin({
        dir,
        cssEntry: entryCss,
        onSaved,
        openWorktree,
        runExport,
        host,
        captured,
        only,
        onlyDesign,
        sharedRuntime,
        surveys,
        resurveys,
        openStore,
        onOpened,
      }),
      // The chrome and the frame as one module each, on a dev server — see `runtime.ts`.
      runtimePlugin(),
      // No `enforce`, deliberately: it must run after `vite:resolve` has failed.
      hostModulesPlugin(hostRoots),
      // The dep cache lives under .atelier, which the React plugin would
      // otherwise run Babel over.
      react({ exclude: [/[\\/]\.cache[\\/]/] }),
      tailwindPlugins(dir),
    ],
    resolve: {
      alias: [
        // Designs sit at whatever depth .atelier happens to nest them at, so a
        // bare specifier saves the import line from counting directory levels —
        // `../../atelier` today, `../../../atelier` once rounds are a directory.
        // The relative form keeps working; this is an addition, not a swap.
        { find: /^atelier$/, replacement: path.join(dir, 'atelier.ts') },
        // `app/` imports the kit by name; see `KIT_ROOT` for why that needs saying here.
        { find: /^@tiniestfox\/kit\/(.*)$/, replacement: `${KIT_ROOT}/$1` },
        ...userAlias,
        ...reactAlias(),
      ],
    },
    server: {
      port,
      strictPort: false,
      /*
       * A design that fails to load is one broken cell, not a broken gallery.
       *
       * Vite pushes a transform error to *every* connected client over HMR, so a
       * single design whose import has rotted paints its splash over the chrome
       * — on the library, on other studies, on rounds that have nothing to do
       * with it — and it comes back on navigation because the page never stops
       * being a client. That is exactly backwards here. `.atelier/CLAUDE.md`
       * says a round reaching into live code is *expected* to stop rendering
       * once the app moves far enough, so this is a routine state for a gallery
       * to be in and not an emergency to blank the screen for.
       *
       * Nothing is lost by turning it off, because the frame already reports it
       * where it belongs: a design whose module fails sets a failure on its own
       * sink and posts it up to the chrome, so the broken specimen says it is
       * broken and everything beside it stays usable. The server still logs the
       * error to the terminal, which is where the person who can fix it is.
       */
      hmr: { overlay: false },
      /*
       * The pictures taken in the background are output, and not seeing them land matters:
       * while any design has an import that does not resolve, Vite takes each new file for
       * the one it was missing, and reloads every open page.
       */
      watch: { ignored: [(file: string) => isPreview(dir, file)] },
      warmup: { clientFiles: warmupFiles(dir, userConfig, warm) },
      fs: {
        // Designs, the harness, and the package's node_modules all sit outside root.
        allow: [APP_ROOT, PKG_ROOT, KIT_ROOT, dir, hostRoot(dir)],
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
    },
  }
}
