// # The runtime, bundled
//
// The dev server serves atelier's own browser code, the chrome and the frame, as one
// module each rather than one module per file.
//
// A crowded view is mostly frames, and every frame is a whole document that loads
// its own module graph. Served file by file, that graph was some forty requests a
// frame, all but a handful the same `app/` modules in every frame, so a screenful of
// thumbnails cost hundreds of requests before a single design was asked for. Bundled,
// the runtime is one request a frame. What a frame asks for besides is still the
// browser's own business with Vite: React from the dependency cache, the stylesheets,
// the host's `atelier.ts` and the design. Those stay separate modules on purpose,
// because live reload reaches a frame through them and through the frame's own socket.
//
// Only the dev server bundles. An export is a Rollup build over the same source, and
// bundles it anyway.

import fs from 'node:fs'
import path from 'node:path'
import { build, type Plugin as EsbuildPlugin } from 'esbuild'
import type { Plugin, ViteDevServer } from 'vite'
import { APP_ROOT, CHROME_CSS, JSX_SHIM, KIT_ROOT } from '../lib/paths.ts'
import { THEME_CSS } from '../lib/theme.ts'

// ## The two bundles
//
// What each document loads, and what stays outside it for Vite.

/**
 * What a design's `atelier/…` imports and its JSX are answered with on a dev server.
 *
 * Not the frame's bundle itself, though that is where these live: see `FRAME`.
 */
export const FRAME_API = '\0atelier-runtime/api.js'

/** Where the frame's bundle leaves what a design reaches, for `FRAME_API` to hand out. */
const GLOBAL = '__atelierRuntime'

/** One document's bundle: what its page names, and what is bundled in its place. */
type Spec = {
  id: string
  page: string
  script: string
  entry: string
  /** Whether React and every other package are carried inside, or left to Vite. */
  packages: 'inside' | 'outside'
}

/**
 * The frame, carrying everything a design reaches through `atelier`.
 *
 * Carried here because they hold state the frame reads: the injection registry, the
 * tweak context, the count of remote requests in flight. A design reaching a second copy
 * would write to state nothing reads. The JSX shim is among them for the same reason: it
 * writes to that registry.
 *
 * **A design reaches them through `FRAME_API`, not by importing this bundle**, though
 * that would be one module fewer. The bundle imports the manifest, the manifest imports
 * every design, and a design importing the bundle closes the loop; Vite then marks every
 * module in it on any edit, so a design's hot update imported a fresh copy of the whole
 * runtime beside the running one. So the bundle leaves these on the window, `api` names
 * them, before the frame's own code runs, and `FRAME_API` reads them from there and
 * imports nothing.
 *
 * Packages stay outside, so React is the copy the dependency cache holds, the same one
 * every design gets: a second React in the frame and every hook throws. It is also the
 * development build, whose warnings are a design's to read.
 */
const FRAME: Spec = {
  id: '\0atelier-runtime/frame.js',
  page: '/frame.html',
  script: '/frame.tsx',
  entry: `import 'atelier-runtime:expose'
import './frame.tsx'
export * from 'atelier-runtime:api'
`,
  packages: 'outside',
}

/** The modules the frame's entry names, which exist only inside its bundle. */
export const PARTS: Record<string, string> = {
  api: `export * from './lib/inject'
export * from './lib/tweak'
export * from './lib/remote'
export * from './lib/colour'
export * from './lib/wire'
export { Fragment, jsx, jsxs, jsxDEV } from './lib/jsx-inject'
`,
  expose: `import * as api from 'atelier-runtime:api'
globalThis.${GLOBAL} = api
`,
}

/**
 * The chrome, with its own production React inside.
 *
 * The chrome's document never renders a design, and nothing in it shares a module with
 * a frame, so its React need not be the designs' copy. The development build was most of
 * what opening a crowded view cost the main thread, which the frames on it share: the
 * library renders a gated box for every design it lists, and each one paid for the
 * development build's checks and StrictMode's second pass. What that costs is React's
 * warnings about atelier's own chrome, which are for whoever changes it to turn back on.
 *
 * Its JSX skips the injection shim, which nothing in the chrome registers a rule with.
 */
const CHROME: Spec = {
  id: '\0atelier-runtime/main.js',
  page: '/index.html',
  script: '/main.tsx',
  entry: `import './main.tsx'\n`,
  packages: 'inside',
}

const SPECS = [FRAME, CHROME]

/** The bundle a served id stands for, or undefined when the id is not one. */
function specOf(id: string): Spec | undefined {
  return SPECS.find((spec) => spec.id === id)
}

/** Whether a module id is one of the bundles. */
export function isRuntime(id: string): boolean {
  return specOf(id) !== undefined
}

/**
 * The one stylesheet the frame leaves for Vite: the wireframe parts' skin.
 *
 * Everything else a bundle imports is carried in it, but this one is a design's as much
 * as the frame's, and where it lands in the cascade matters. Served on its own it arrives
 * after the design's Tailwind, so a wireframe part's own class wins a tie with a utility
 * on it, as it always has; carried in the bundle, it would land ahead of Tailwind and
 * lose.
 */
export const OUTSIDE_CSS = path.join(APP_ROOT, 'lib', 'wire.css')

/**
 * What a bundle leaves for Vite to resolve, and where its own JSX goes.
 *
 * The virtual modules stay outside, since only the plugin can answer them, and so do the
 * files a stylesheet points at, a font or an image, which Vite serves as they are. The
 * stylesheets themselves are carried, the chrome's with its theme appended as Vite
 * appended it. The kit is source here, reached through the same alias Vite uses.
 *
 * In the frame, the bundle's own JSX goes through the shim inside it, as it did served
 * file by file, and the shim's own imports of React's runtimes are left outside.
 */
function boundary(packages: Spec['packages']): EsbuildPlugin {
  return {
    name: 'atelier-runtime-boundary',
    setup(on) {
      if (packages === 'outside') {
        on.onResolve({ filter: /^react\/jsx(-dev)?-runtime$/ }, ({ importer }) =>
          path.resolve(importer) === JSX_SHIM ? { external: true } : { path: JSX_SHIM },
        )
      }
      on.onResolve({ filter: /^@tiniestfox\/kit\// }, ({ path: id, kind, resolveDir }) =>
        on.resolve(`${KIT_ROOT}/${id.slice('@tiniestfox/kit/'.length)}`, { kind, resolveDir }),
      )
      on.onResolve({ filter: /^atelier-runtime:/ }, ({ path: id }) => ({
        path: id.slice('atelier-runtime:'.length),
        namespace: 'atelier-runtime',
      }))
      on.onLoad({ filter: /.*/, namespace: 'atelier-runtime' }, ({ path: part }) => {
        const contents = PARTS[part]
        return contents === undefined ? undefined : { contents, resolveDir: APP_ROOT, loader: 'js' }
      })
      on.onResolve({ filter: /^virtual:/ }, () => ({ external: true }))
      on.onResolve({ filter: /\.css$/ }, ({ path: id, resolveDir }) => {
        const file = path.resolve(resolveDir, id)
        return file === OUTSIDE_CSS ? { path: urlOf(file), external: true } : undefined
      })
      on.onResolve({ filter: /.*/ }, ({ path: id, kind, resolveDir }) =>
        kind === 'url-token'
          ? { path: urlOf(path.resolve(resolveDir, id)), external: true }
          : undefined,
      )
      on.onLoad({ filter: /\.css$/ }, ({ path: file }) =>
        file === CHROME_CSS
          ? { contents: `${fs.readFileSync(file, 'utf8')}\n${THEME_CSS}`, loader: 'css' }
          : undefined,
      )
      if (packages === 'outside') on.onResolve({ filter: /^[^./]/ }, () => ({ external: true }))
    },
  }
}

/** The address Vite serves a file at: from its root inside `app/`, through `/@fs` outside. */
function urlOf(file: string): string {
  const inApp = path.relative(APP_ROOT, file)
  return inApp.startsWith('..') ? `/@fs${posix(file)}` : `/${posix(inApp)}`
}

/** A path in the form a URL takes. */
function posix(file: string): string {
  return file.split(path.sep).join('/')
}

/** One bundle, and the files it was made from, to watch. */
type Bundled = {
  code: string
  inputs: string[]
  /** What the entry exports: for the frame, what a design reaches through `FRAME_API`. */
  exports: string[]
}

/**
 * Bundle one entry into a single module.
 *
 * No splitting, so a dynamic import inside, the catalogue's loader or the reader's, is
 * carried in the same file rather than costing a frame another request.
 */
async function bundle({ entry, script, packages }: Spec): Promise<Bundled> {
  const name = path.basename(script, '.tsx')
  const result = await build({
    stdin: { contents: entry, resolveDir: APP_ROOT, sourcefile: `${name}.entry.ts`, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    platform: 'browser',
    jsx: 'automatic',
    outfile: path.join(APP_ROOT, `${name}.js`),
    metafile: true,
    logLevel: 'silent',
    // Only reaches a package bundled inside, which is the chrome's React.
    define: packages === 'inside' ? { 'process.env.NODE_ENV': '"production"' } : {},
    minify: packages === 'inside',
    plugins: [boundary(packages)],
  })
  const code = result.outputFiles.find((file) => file.path.endsWith('.js'))?.text ?? ''
  const css = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text ?? ''
  const exports = Object.values(result.metafile.outputs).flatMap((output) => output.exports)
  const inputs = Object.keys(result.metafile.inputs)
    .filter((input) => !input.startsWith('<stdin>'))
    .map((input) => path.resolve(process.cwd(), input))
  return { code: `${styled(css)}${code}`, inputs, exports }
}

/**
 * A statement that puts a bundle's stylesheet in the document, ahead of any other.
 *
 * Ahead, because that is where it stood when it was imported first: the frame's surface
 * came before the design's Tailwind, and the design's must still win a tie. It runs
 * before anything the bundle renders, since a module's imports are hoisted above it and
 * its body runs in order.
 */
function styled(css: string): string {
  if (css === '') return ''
  const text = JSON.stringify(css)
  return `document.head.prepend(Object.assign(document.createElement('style'), { textContent: ${text} }))\n`
}

/**
 * The module a design's `atelier` imports read, given the names the frame's bundle exports.
 *
 * Bindings read once rather than live: every one is a function or a context, set once.
 */
export function apiModule(names: readonly string[]): string {
  return `const runtime = globalThis.${GLOBAL}
if (runtime === undefined) throw new Error('atelier: a design was imported outside a frame')
export const { ${names.join(', ')} } = runtime
`
}

// ## The plugin
//
// Pointing the pages at the bundles, and rebuilding them when what they were made from
// changes.

/**
 * Serve the chrome and the frame as bundles.
 *
 * Each page's script is pointed at its bundle's id, so the page and every design that
 * imports `atelier` reach the frame's bundle at one address, and so one instance. A
 * change to any file a bundle was made from drops it and reloads the pages, which is what
 * an edit to `app/` cost when it was served file by file and the edited module was no
 * refresh boundary.
 */
export function runtimePlugin(): Plugin {
  /** Each bundle, and the files it was made from once it has been made. */
  const bundles = new Map<string, { pending: Promise<Bundled>; inputs: string[] | null }>()
  let server: ViteDevServer | null = null

  const made = (spec: Spec): Promise<Bundled> => {
    const known = bundles.get(spec.id)
    if (known !== undefined) return known.pending
    const entry: { pending: Promise<Bundled>; inputs: string[] | null } = {
      pending: bundle(spec),
      inputs: null,
    }
    // A bundle that failed keeps no inputs, so any change drops it: the edit may be its fix.
    void entry.pending.then(
      (bundled) => (entry.inputs = bundled.inputs),
      () => null,
    )
    bundles.set(spec.id, entry)
    return entry.pending
  }

  /*
   * A bundle as it stands once made: one dropped while it was being made is made again,
   * since what it read may be from before the change that dropped it.
   */
  const fresh = async (spec: Spec): Promise<Bundled> => {
    const pending = made(spec)
    const bundled = await pending
    return bundles.get(spec.id)?.pending === pending ? bundled : fresh(spec)
  }

  /*
   * A bundle not yet made, or one that failed, is dropped on a change to any file a bundle
   * could read, without waiting for it: it may have read the file before the edit. Only
   * those, because the watcher also sees the designs and Vite's own cache being written,
   * and dropping on those kept a bundle from ever being made while the server started.
   * A page is reloaded only for a bundle that was made, since no page has the others.
   */
  const drop = (file: string): void => {
    const target = path.resolve(file)
    const source = [APP_ROOT, KIT_ROOT].some(
      (root) => !path.relative(root, target).startsWith('..'),
    )
    const stale = [...bundles].filter(([, { inputs }]) =>
      inputs === null ? source : inputs.includes(target),
    )
    for (const [id] of stale) {
      bundles.delete(id)
      // The frame's names are read off its bundle, so they go with it.
      for (const gone of id === FRAME.id ? [id, FRAME_API] : [id]) {
        const graph = server?.environments.client.moduleGraph
        const mod = graph?.getModuleById(gone)
        if (mod !== undefined) graph?.invalidateModule(mod)
      }
    }
    if (stale.some(([, { inputs }]) => inputs !== null)) server?.ws.send({ type: 'full-reload' })
  }

  return {
    name: 'atelier:runtime',
    enforce: 'pre',
    apply: 'serve',

    configureServer(dev) {
      server = dev
      dev.watcher.on('change', drop)
      dev.watcher.on('add', drop)
      dev.watcher.on('unlink', drop)
    },

    transformIndexHtml: {
      order: 'pre',
      handler(html, { path: page }) {
        const served = SPECS.find((spec) => spec.page === page)
        if (served === undefined) return html
        const url = `/@id/${served.id.replace('\0', '__x00__')}`
        return html.replace(`src="${served.script}"`, `src="${url}"`)
      },
    },

    resolveId(id) {
      return id === FRAME_API ? id : specOf(id)?.id
    },

    async load(id) {
      if (id === FRAME_API) return apiModule((await fresh(FRAME)).exports)
      const spec = specOf(id)
      if (spec === undefined) return undefined
      const { code, inputs } = await fresh(spec)
      // Files outside the root, the kit's, are not watched until something asks.
      for (const input of inputs) server?.watcher.add(input)
      // No map, on purpose. Vite inlines one into every response, so it was most of what
      // each frame downloaded and parsed, several times the code it described; and the
      // bundle is unminified, so what a stack names is still readable.
      return { code, map: { mappings: '' } }
    },
  }
}
