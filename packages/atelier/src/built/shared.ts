// # The shared code, built once
//
// What every page of a built gallery loads before anything of a round's: the chrome, and
// the frame with React and atelier's runtime inside it. Built when the server starts, into
// files whose names carry their content's hash, so the browser keeps each for good and asks
// the server for none of them twice.
//
// A round's build leaves all of this out and reaches it on the window instead, which is
// what keeps a round's build to its own designs and lets a frame share one copy of React
// with every design it draws — see `unit.ts`.

import crypto from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { build, type Plugin as EsbuildPlugin } from 'esbuild'
import { APP_ROOT, CHROME_CSS, JSX_SHIM, KIT_ROOT } from '../lib/paths.ts'
import { THEME_CSS } from '../lib/theme.ts'
import { OUTSIDE_CSS, PARTS } from '../vite/runtime.ts'

// ## Where it lands
//
// On disk under the gallery's cache, and at one address on the server.

/** The address every built file is served under. */
export const BUILT_URL = '/__atelier/built'

/** The folder every built file is written under, inside the gallery's cache. */
export function builtDir(dir: string): string {
  return path.join(dir, '.cache', 'built')
}

/** Where on the window the frame leaves React's modules for a round's designs to read. */
export const SHARED_GLOBAL = '__atelierShared'

/**
 * The React modules a design may import, which the frame carries and a round leaves out.
 *
 * Every one a design or a package it uses can name: a second copy of any of them is a
 * second React, and every hook throws.
 */
export const SHARED_MODULES = [
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
] as const

/** What the shared build produced, as the server and the rounds' builds need it. */
export type Shared = {
  /** The chrome's script and stylesheet, as addresses. */
  chrome: { js: string; css: string | null }
  /** The frame's document, which every frame on the page loads by the same address. */
  frame: string
  /** What the frame's runtime offers a design through `atelier`, by name. */
  api: string[]
  /** What each of `SHARED_MODULES` exports, by name, for a round to import from. */
  modules: Record<string, string[]>
}

// ## The build

/** The frame's entry: the runtime and React on the window first, then the frame itself. */
const FRAME_ENTRY = `import 'atelier-runtime:expose'
import 'atelier-built:shared'
import './frame.tsx'
export * from 'atelier-runtime:api'
`

/** The module that leaves React's modules on the window, before any design is imported. */
const SHARED_EXPOSE = `${SHARED_MODULES.map((id, i) => `import * as m${i} from '${id}'`).join('\n')}
globalThis.${SHARED_GLOBAL} = { ${SHARED_MODULES.map((id, i) => `'${id}': m${i}`).join(', ')} }
`

/**
 * What `virtual:atelier-manifest` is in each document of a built gallery.
 *
 * Not the dev server's generated module: a built document is built once and the round
 * list changes under it, so each reads the gallery's state at run time instead.
 */
const MANIFEST: Record<'chrome' | 'frame', string> = {
  chrome: path.join(APP_ROOT, 'built', 'chrome.ts'),
  frame: path.join(APP_ROOT, 'built', 'frame.ts'),
}

/** The files a stylesheet points at, copied beside the bundles under their own hashes. */
const FILES = ['.woff2', '.woff', '.ttf', '.otf', '.png', '.jpg', '.gif', '.webp']

/**
 * The files a stylesheet points at that are written into it instead, as the dev server
 * writes in any asset under its inline limit: the wireframe skin's drawings are a few
 * hundred bytes each, and a request apiece costs a round trip behind a proxy.
 */
const INLINED = ['.svg']

/**
 * What a built document resolves differently from the dev server's bundles.
 *
 * The manifest is the document's own run-time module; the Tailwind entry is nothing,
 * since a round's stylesheet arrives with the round; the wireframe skin is built as a
 * stylesheet of its own, so the frame can put a round's stylesheet ahead of it. In the
 * frame, the app's own JSX goes through the injection shim, as on the dev server.
 */
function boundary(which: 'chrome' | 'frame'): EsbuildPlugin {
  return {
    name: 'atelier-built-boundary',
    setup(on) {
      if (which === 'frame') {
        on.onResolve({ filter: /^react\/jsx(-dev)?-runtime$/ }, ({ importer, namespace }) =>
          namespace === 'file' && path.resolve(importer) !== JSX_SHIM
            ? { path: JSX_SHIM }
            : undefined,
        )
      }
      on.onResolve({ filter: /^@tiniestfox\/kit\// }, ({ path: id, kind, resolveDir }) =>
        on.resolve(`${KIT_ROOT}/${id.slice('@tiniestfox/kit/'.length)}`, { kind, resolveDir }),
      )
      on.onResolve({ filter: /^atelier-(runtime|built):/ }, ({ path: id }) => ({
        path: id,
        namespace: 'atelier-built',
      }))
      on.onLoad({ filter: /.*/, namespace: 'atelier-built' }, ({ path: id }) => {
        const contents =
          id === 'atelier-built:shared'
            ? SHARED_EXPOSE
            : id === 'atelier-built:frame'
              ? FRAME_ENTRY
              : PARTS[id.slice('atelier-runtime:'.length)]
        return contents === undefined ? undefined : { contents, resolveDir: APP_ROOT, loader: 'js' }
      })
      on.onResolve({ filter: /^virtual:atelier-manifest$/ }, () => ({ path: MANIFEST[which] }))
      on.onResolve({ filter: /^virtual:atelier-css$/ }, () => ({
        path: 'nothing',
        namespace: 'atelier-empty',
      }))
      on.onResolve({ filter: /\.css$/ }, ({ path: id, resolveDir, kind }) =>
        kind === 'import-statement' && path.resolve(resolveDir, id) === OUTSIDE_CSS
          ? { path: 'nothing', namespace: 'atelier-empty' }
          : undefined,
      )
      on.onLoad({ filter: /.*/, namespace: 'atelier-empty' }, () => ({
        contents: '',
        loader: 'js',
      }))
      on.onLoad({ filter: /\.css$/ }, ({ path: file }) =>
        file === CHROME_CSS
          ? { contents: `${fs.readFileSync(file, 'utf8')}\n${THEME_CSS}`, loader: 'css' }
          : undefined,
      )
    },
  }
}

/** One document's build, its outputs named for what they hold. */
async function bundle(
  which: 'chrome' | 'frame',
  entryPoints: Array<{ in: string; out: string }>,
  outdir: string,
): Promise<Record<string, { file: string; css: string | null; exports: string[] }>> {
  const result = await build({
    entryPoints,
    bundle: true,
    write: true,
    outdir,
    entryNames: '[name]-[hash]',
    assetNames: '[name]-[hash]',
    publicPath: `${BUILT_URL}/shared/`,
    format: 'esm',
    target: 'es2022',
    platform: 'browser',
    jsx: 'automatic',
    metafile: true,
    logLevel: 'silent',
    absWorkingDir: APP_ROOT,
    loader: {
      ...Object.fromEntries(FILES.map((ext) => [ext, 'file'])),
      ...Object.fromEntries(INLINED.map((ext) => [ext, 'dataurl'])),
    },
    /*
     * The chrome's React is the production build, as on the dev server. The frame's is
     * the development build there too, because a design's warnings are a design's to
     * read; so it is here, with whitespace gone and names kept, so a stack still reads.
     */
    define: { 'process.env.NODE_ENV': which === 'chrome' ? '"production"' : '"development"' },
    minify: which === 'chrome',
    minifyWhitespace: true,
    minifySyntax: true,
    plugins: [boundary(which)],
  })
  const found: Record<string, { file: string; css: string | null; exports: string[] }> = {}
  for (const [file, output] of Object.entries(result.metafile.outputs)) {
    if (output.entryPoint === undefined) continue
    // `out` names each entry, so the name is the file's up to its hash.
    const name = path.basename(file).replace(/-[^-]*$/, '')
    found[name] = {
      file: path.basename(file),
      css: output.cssBundle === undefined ? null : path.basename(output.cssBundle),
      exports: output.exports,
    }
  }
  return found
}

/**
 * The frame's document, with its stylesheets in the order the dev server's land in.
 *
 * The frame's surface first and the wireframe skin last, with a round's stylesheet put
 * between them as the frame loads: a design's utilities win a tie with the surface, and a
 * wireframe part's own class wins a tie with a utility on it.
 *
 * Both are written into the document rather than linked. They are small, every frame
 * needs both, and the document is fetched once and kept, so a link to each is only two
 * more round trips before the first frame can draw.
 */
function frameDocument(
  outdir: string,
  js: string,
  css: string | null,
  wire: string | null,
): string {
  const at = (file: string): string => `${BUILT_URL}/shared/${file}`
  const inline = (file: string, mark: string): string =>
    `<style${mark}>\n${fs.readFileSync(path.join(outdir, file), 'utf8').replaceAll('</', '<\\/')}\n</style>`
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<title>atelier frame</title>',
    css === null ? '' : inline(css, ''),
    wire === null ? '' : inline(wire, ' data-atelier-wire'),
    `<script type="module" src="${at(js)}"></script>`,
    '</head>',
    '<body><div id="root"></div></body>',
    '</html>',
    '',
  ].join('\n')
}

/** A short hash of some text, for a file name. */
export function hashOf(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 10)
}

/**
 * What each shared module exports, read off the copy the frame carries.
 *
 * A round imports them by name from the window, so it needs the names when it is built;
 * Node's own copy is the same package the frame bundles.
 */
function moduleNames(): Record<string, string[]> {
  const require = createRequire(path.join(APP_ROOT, 'frame.tsx'))
  const names: Record<string, string[]> = {}
  for (const id of SHARED_MODULES) {
    const loaded: unknown = require(id)
    names[id] =
      typeof loaded === 'object' && loaded !== null
        ? Object.keys(loaded).filter((key) => /^[A-Za-z_$][\w$]*$/.test(key) && key !== 'default')
        : []
  }
  return names
}

/** Build the chrome and the frame into the gallery's cache, and say where each landed. */
export async function buildShared(dir: string): Promise<Shared> {
  const outdir = path.join(builtDir(dir), 'shared')
  fs.rmSync(outdir, { recursive: true, force: true })

  const [chrome, frame] = await Promise.all([
    bundle('chrome', [{ in: path.join(APP_ROOT, 'main.tsx'), out: 'main' }], outdir),
    bundle(
      'frame',
      [
        { in: 'atelier-built:frame', out: 'frame' },
        { in: OUTSIDE_CSS, out: 'wire' },
      ],
      outdir,
    ),
  ])
  const main = chrome['main']
  const doc = frame['frame']
  const wire = frame['wire']
  if (main === undefined || doc === undefined) throw new Error('the shared build produced no entry')

  const html = frameDocument(outdir, doc.file, doc.css, wire?.file ?? null)
  const named = `frame-${hashOf(html)}.html`
  fs.writeFileSync(path.join(outdir, named), html)

  return {
    chrome: {
      js: `${BUILT_URL}/shared/${main.file}`,
      css: main.css === null ? null : `${BUILT_URL}/shared/${main.css}`,
    },
    frame: `${BUILT_URL}/shared/${named}`,
    api: doc.exports,
    modules: moduleNames(),
  }
}
