// # The server
//
// What `serve` runs over a checkout: the page, the checkout's files, one file's model in
// either mode, and an event for each settled burst of saves. **Every route only reads**:
// longhand edits nothing, so anything but GET and HEAD is refused.
//
// Nothing is kept between requests. An event carries the paths a burst touched and nothing
// rebuilt, because only the open file needs a model and a burst can touch hundreds of files:
// the page reads the tree again, and the open file when the burst touched it.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { channel, SETTLE, watchSettled } from '@tiniestfox/kit/live'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { diffDoc } from '../read/diff.ts'
import { readFile } from '../read/file.ts'
import { FAVICON } from '../view/config.ts'
import { baseOf, baseText, filesIn, treeOf, Unreadable, workingText } from './checkout.ts'
import { EVENTS, type Model, type Saved } from './wire.ts'

/** What the server needs to know about the checkout it serves. */
export interface ShellOptions {
  /** The top of the work tree. */
  readonly root: string
  /** Diff mode measures from the merge base of `HEAD` with this ref. */
  readonly ref: string
  /** Where the bundled `page.js` and `page.css` are. */
  readonly pageDir: string
  /** How long the checkout must be quiet before a burst of saves is sent, in ms. */
  readonly settle?: number
}

/** A running server, and how to stop what it watches. */
export interface Shell {
  readonly server: http.Server
  /** Stops watching and ends every open event stream; the server is the caller's to close. */
  readonly close: () => void
}

// ## What a burst names
//
// Which changed paths are worth an event, and which are noise.

/** The paths under `.git` that move the merge base. */
const GIT_KEPT = /^\.git\/(HEAD$|refs\/|packed-refs$)/

/**
 * Whether a burst may name `file` and still matter. Dependencies never do.
 *
 * Of `.git`, only what moves the merge base does — `HEAD`, a ref, the packed refs — so a commit
 * on `main` redraws the diff; the object store changes on every fetch and says nothing a page
 * shows. In a linked worktree `.git` is a file and the refs live in the main checkout, so there
 * a moved base shows on the next save instead.
 */
export function ignored(file: string): boolean {
  if (file.startsWith('.git/')) return !GIT_KEPT.test(file)
  return file.split('/').includes('node_modules')
}

// ## Routes
//
// What each path the page asks for answers with.

/** The page's HTML, which loads the bundled script and stylesheet into an empty root. */
const shellHtml = (name: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name.replaceAll(/[<>&"]/g, '')} · longhand</title>
${faviconLink(FAVICON)}
<link rel="stylesheet" href="/page.css">
</head>
<body class="tf-root">
<div id="root"></div>
<script src="/page.js"></script>
</body>
</html>
`

/** One file's model, in the mode the query asks for. */
function modelOf(options: ShellOptions, q: URLSearchParams): Model {
  const file = q.get('path') ?? ''
  // Only a file the checkout lists, so no path reaches outside it or into what git ignores.
  const listed = filesIn(options.root).includes(file)
  if (q.get('mode') !== 'diff') {
    const text = listed ? workingText(options.root, file) : null
    if (text === null) throw new Unreadable(404, `no file ${file} in the working tree`)
    return { mode: 'working', doc: readFile(file, text) }
  }
  const base = baseOf(options.root, options.ref)
  if (base === null)
    throw new Unreadable(409, `HEAD shares no history with ${options.ref}, so there is no diff`)
  const was = baseText(options.root, base, file)
  const now = listed ? workingText(options.root, file) : null
  if (was === null && now === null)
    throw new Unreadable(404, `no file ${file} in the working tree or at ${options.ref}`)
  return {
    mode: 'diff',
    diff: diffDoc(file, was, now),
    against: `${base.ref} @ ${base.sha.slice(0, 7)}`,
  }
}

/** A bundled file of the page, which `pnpm bundle` must have written. */
function asset(options: ShellOptions, file: string): string {
  const full = path.join(options.pageDir, file)
  if (!fs.existsSync(full))
    throw new Unreadable(500, `${full} is missing: run \`pnpm bundle\` in packages/longhand`)
  return fs.readFileSync(full, 'utf8')
}

/** The content type of every API answer and every error. */
const JSON_TYPE = 'application/json; charset=utf-8'

/** What a path answers with, or an `Unreadable` saying why it has none. */
function answer(options: ShellOptions, url: URL): { type: string; body: string } {
  switch (url.pathname) {
    case '/':
      return { type: 'text/html; charset=utf-8', body: shellHtml(path.basename(options.root)) }
    case '/page.js':
      return { type: 'text/javascript; charset=utf-8', body: asset(options, 'page.js') }
    case '/page.css':
      return { type: 'text/css; charset=utf-8', body: asset(options, 'page.css') }
    case '/api/tree':
      return { type: JSON_TYPE, body: JSON.stringify(treeOf(options.root, options.ref)) }
    case '/api/file':
      return { type: JSON_TYPE, body: JSON.stringify(modelOf(options, url.searchParams)) }
    default:
      throw new Unreadable(404, `nothing at ${url.pathname}`)
  }
}

// ## The shell
//
// The server and its watcher, started together and stopped together.

/** The server over a checkout, and the watcher that sends its saves. */
export function createShell(options: ShellOptions): Shell {
  const events = channel<Saved>()
  // The files as the last burst left them, so a burst that deletes one still names it.
  let known = new Set(filesIn(options.root))
  const watch = watchSettled({
    folder: options.root,
    settle: options.settle ?? SETTLE,
    ignore: ignored,
    onBurst: (paths) => {
      const now = new Set(filesIn(options.root))
      // A build's output and an editor's swap files are not the checkout's: a burst of only
      // those draws nothing new, so it sends nothing.
      const named = paths.filter((p) => now.has(p) || known.has(p) || p.startsWith('.git/'))
      known = now
      if (paths.length > 0 && named.length === 0) return
      events.publish({ paths: named, at: Date.now() })
    },
    // A watcher that stops leaves the page as it was; a reload still reads it fresh.
    onError: () => undefined,
  })

  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD', 'content-type': JSON_TYPE })
      res.end(JSON.stringify({ error: 'longhand only reads' }))
      return
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname === EVENTS) {
      events.add(req, res)
      return
    }
    try {
      const { type, body } = answer(options, url)
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (err) {
      const status = err instanceof Unreadable ? err.status : 500
      res.writeHead(status, { 'content-type': JSON_TYPE, 'cache-control': 'no-store' })
      res.end(JSON.stringify({ error: messageOf(err) }))
    }
  })

  return {
    server,
    close: () => {
      watch.close()
      events.close()
    },
  }
}
