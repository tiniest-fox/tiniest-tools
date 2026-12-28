// # The stylesheet every design is styled from
//
// Tailwind v4 infers what to scan from the entry stylesheet's location, and ours lives in
// the package. So an entry is generated next to the designs instead, naming by absolute
// path what Tailwind reads for class names: the designs, and the host's own source.
//
// Tailwind builds only the classes it finds in those files, and says nothing about a file
// it skipped: the design renders, unstyled wherever its classes were used nowhere else.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import tailwind from '@tailwindcss/vite'
import type { Plugin } from 'vite'
import type { UserConfig } from '../lib/hostConfig.ts'
import { hostRoot } from '../lib/paths.ts'

/** What can hold a class name. */
const SCANNED = ['tsx', 'ts', 'jsx', 'js', 'css']
const SCAN_GLOB = `**/*.{${SCANNED.join(',')}}`

/**
 * Folders under `.atelier` that hold output or packages, never a design's source.
 *
 * `saved/` is left to its files' extension: a study may be called `saved`.
 */
const isOutput = (name: string): boolean => name.startsWith('.') || name === 'node_modules'

/** Whether a file under `.atelier` is one Tailwind reads. */
function isScanned(dir: string, file: string): boolean {
  if (!file.startsWith(dir + path.sep)) return false
  const folders = path.relative(dir, file).split(path.sep).slice(0, -1)
  return SCANNED.includes(path.extname(file).slice(1)) && !folders.some(isOutput)
}

/** Every file under `.atelier` that Tailwind reads, sorted so the same set writes the same entry. */
function scannedFiles(dir: string): string[] {
  const found: string[] = []
  // Links are followed, as a design's import follows them; `above` stops one that loops.
  const walk = (folder: string, above: readonly string[]): void => {
    const real = fs.realpathSync(folder)
    if (above.includes(real)) return
    for (const name of fs.readdirSync(folder)) {
      const at = path.join(folder, name)
      // Undefined for a dangling link, or a file deleted since the folder was read.
      const stat = fs.statSync(at, { throwIfNoEntry: false })
      if (stat?.isDirectory() === true) {
        if (!isOutput(name)) walkIfThere(at, [...above, real])
      } else if (stat?.isFile() === true && isScanned(dir, at)) found.push(at)
    }
  }
  // A folder may go while the walk is on its way to it: a live gallery walks mid-edit.
  const walkIfThere = (folder: string, above: readonly string[]): void => {
    try {
      walk(folder, above)
    } catch (err) {
      if (fs.existsSync(folder)) throw err
    }
  }
  walkIfThere(dir, [])
  return found.toSorted()
}

/**
 * The design files as Tailwind sources, each named on its own.
 *
 * **One glob over the directory looks like the same thing, and loses designs.** Tailwind
 * walks a glob from the folder it starts in and stays out of every folder below that git
 * ignores, so `.atelier/*` or `.atelier/20*` in a `.gitignore` left every study unread. A
 * file named outright is read whatever git thinks of it. A glob per folder is read too,
 * but each one walks everything beneath it again.
 *
 * Naming files also keeps out `saved/*.json` and `.shots/*.png`, which are output: a save
 * that rewrote a file Tailwind watches would regenerate the stylesheet and reload the page.
 * `.cache/` matters most, since Vite's pre-bundled JavaScript there changes by itself.
 *
 * A brace in a path would be read as alternatives, so it is matched by `?` instead.
 */
function designSources(dir: string): string[] {
  return scannedFiles(dir).map(
    (file) => `@source ${JSON.stringify(file.replaceAll(/[{}]/g, '?'))};`,
  )
}

/**
 * Every directory the host repo has opted into, as a Tailwind source.
 *
 * Tailwind never follows imports — candidates come from filesystem globs and
 * from nothing else, so a class name that lives in a host file a design imports
 * live is invisible unless that file is inside a `@source`. Which is how a round
 * against a repo with its own `@theme` renders as a wireframe: the tokens are
 * present, the utilities that use them were never generated, and nothing says so.
 *
 * The alias map is the right thing to key this on because it is already the
 * declared boundary between a mockup and the repo it is describing — see
 * `importSpecifier`. Nothing is scanned unless the host asked for it by naming
 * an alias, and what gets scanned is what the round is allowed to import.
 *
 * A glob rather than a bare directory, because the bare form takes every file
 * regardless of extension. It stays out of folders git ignores below the one the
 * alias names, which is wanted here, unlike for the designs: an alias pointing
 * somewhere broad (`{"@": "."}` is legal and someone will write it) would
 * otherwise read the host's build output. `node_modules` is excluded by hand all
 * the same, for a repo whose `.gitignore` does not name it; walking every
 * dependency is a dev server that takes a minute to start for no visible reason.
 */
function hostSources(dir: string, userConfig: UserConfig): string[] {
  const root = hostRoot(dir)
  const dirs = new Set(
    Object.values(userConfig.alias)
      .map((value) => path.resolve(root, value))
      .filter((p) => fs.existsSync(p) && fs.statSync(p).isDirectory()),
  )
  return [...dirs].flatMap((p) => [
    `@source not ${JSON.stringify(`${p}/**/node_modules/**`)};`,
    `@source ${JSON.stringify(`${p}/${SCAN_GLOB}`)};`,
  ])
}

/** Where the generated entry is written. */
const entryFile = (dir: string): string => path.join(dir, '.cache', 'entry.css')

/** The entry's text, for the files there are now. */
function entryCss(dir: string, userConfig: UserConfig): string {
  const extra = userConfig.css
    .map((p) => path.resolve(hostRoot(dir), p))
    .filter((p) => fs.existsSync(p))
    .map((p) => `@import ${JSON.stringify(p)};`)

  return [
    '/* Generated by atelier. Edit nothing here — it is rewritten on every `atelier dev`. */',
    /*
     * The host's stylesheets come first, ahead of Tailwind's own import, and the
     * reason is not the one it looks like.
     *
     * The rule is about the *flattened* output. An import with a bare or path
     * specifier is inlined and disappears; only `@import url(...)` survives into
     * the CSS the browser gets, and it is illegal there unless it precedes every
     * other statement. A host stylesheet that opens with a webfont import — which
     * is where a webfont import is required to be — was landing after Tailwind's
     * whole expansion, so the font was dropped with an error nobody reads and the
     * design rendered in a fallback face.
     *
     * Cost of this order: a host stylesheet usually imports Tailwind itself, so
     * the tree holds two. They are not deduplicated, but the damage stops at a
     * repeated preflight — the second `@tailwind utilities` is discarded and
     * `@theme` blocks merge into one `:root`.
     */
    ...extra,
    '@import "tailwindcss";',
    // For a host that aliases `.atelier` itself, and so sends it through `hostSources`.
    `@source not ${JSON.stringify(`${dir}/.cache/**`)};`,
    ...designSources(dir),
    ...hostSources(dir, userConfig),
    /*
     * `dark:` keys off a class rather than Tailwind v4's default
     * prefers-color-scheme, because the gallery cannot switch that media query
     * — nothing but the OS or DevTools can — so a design keyed on it has no
     * dark state you can actually look at.
     *
     * The class is the *design's* to set, not the harness's: dark mode is a
     * knob like any other, so a design that has one puts `.dark` on its own
     * root and the descendant match below does the rest.
     */
    '@custom-variant dark (&:where(.dark, .dark *));',
    '',
  ].join('\n')
}

/**
 * Write the entry, and say where it is.
 *
 * Left alone when it already says the same, because a running gallery watches it: every
 * `shot` or `check` beside that gallery comes through here, and a rewrite would restyle
 * every open page.
 */
export function writeEntryCss(dir: string, userConfig: UserConfig): string {
  const file = entryFile(dir)
  const css = entryCss(dir, userConfig)
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== css) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, css)
  }
  return file
}

/** Whether a module id is the entry, whatever query Vite put on it. */
const isEntry = (dir: string, id: string): boolean =>
  id.split('?')[0] === entryFile(dir).split(path.sep).join('/')

/**
 * Tailwind's plugins, compiling the entry afresh whenever its text changes.
 *
 * Tailwind keeps one compiler per module id, and takes a new list of sources only when the
 * file's modified time has moved past the one it noted. A request that loaded the old text
 * just before a rewrite notes the new time beside the old sources, and every later request
 * is then answered from those, so a round added at that moment stays unstyled until a
 * restart. Naming the text in the id gives each list of sources a compiler of its own.
 */
export function tailwindPlugins(dir: string): Plugin[] {
  const plugins = tailwind()
  for (const plugin of plugins) {
    const hook = plugin.transform
    if (typeof hook !== 'object') continue
    const { handler } = hook
    plugin.transform = {
      ...hook,
      handler(code, id, options) {
        if (!isEntry(dir, id)) return handler.call(this, code, id, options)
        const text = createHash('sha256').update(code).digest('hex').slice(0, 12)
        return handler.call(this, code, `${id}${id.includes('?') ? '&' : '?'}text=${text}`, options)
      },
    }
  }
  return plugins
}

/** How long new files are let settle before a stylesheet no page asked for is rewritten. */
const SETTLE = 100

/**
 * Keeps the entry naming every design file while a server runs.
 *
 * A file made after the server started is in no source yet. Its arrival marks the
 * stylesheet stale, and the next request for it writes the entry afresh first, so a page
 * reloading for a new round is styled on that load. A page already open asks for nothing,
 * so the entry is also rewritten once the files settle, and Vite, which watches it, sends
 * the page the result.
 */
export function entryCssPlugin(dir: string, userConfig: UserConfig): Plugin {
  const file = entryFile(dir)
  let pending: NodeJS.Timeout | undefined

  return {
    name: 'atelier:entry-css',
    enforce: 'pre',

    load(id) {
      if (!isEntry(dir, id)) return undefined
      return fs.readFileSync(writeEntryCss(dir, userConfig), 'utf8')
    },

    configureServer(server) {
      const moved = (changed: string): void => {
        if (!isScanned(dir, changed)) return
        for (const mod of server.moduleGraph.getModulesByFile(file) ?? []) {
          server.moduleGraph.invalidateModule(mod)
        }
        clearTimeout(pending)
        pending = setTimeout(() => writeEntryCss(dir, userConfig), SETTLE)
      }
      server.watcher.on('add', moved)
      server.watcher.on('unlink', moved)
    },

    // A server closing: writing after it would bring back a folder its owner has deleted.
    buildEnd() {
      clearTimeout(pending)
    },
  }
}
