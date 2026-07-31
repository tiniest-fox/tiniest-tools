import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { messageOf } from '../lib/errors.ts'
import { parseValues, type Values } from '../lib/encode.ts'
import { isRecord } from '../lib/json.ts'
import { discover, findVariant, type Variant, type Version } from '../lib/paths.ts'

const VIRTUAL_ID = 'virtual:atelier-manifest'
const RESOLVED_ID = '\0' + VIRTUAL_ID
const CSS_ID = 'virtual:atelier-css'

/**
 * What a save asks for, and what it gets back.
 *
 * `onSaved` is the seam between the plugin and whatever command is running it:
 * `atelier dev` wires a headless browser in behind it, `atelier shot` does not.
 * Returning the PNG's path rather than writing it here keeps the plugin from
 * knowing that Playwright exists.
 */
export type SavePayload = { variantId: string; values: Values; savedDir: string; name: string }
export type OnSaved = (payload: SavePayload) => Promise<string | null> | string | null

export type AtelierPluginOptions = {
  dir: string
  /** Absolute path to the generated Tailwind entry — see src/vite/config.ts. */
  cssEntry: string
  onSaved: OnSaved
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
type ManifestVariant = { id: string; name: string; basename: string; preview: boolean }
type ManifestVersion = { id: string; name: string; created: number; variants: ManifestVariant[] }
type ManifestProject = {
  id: string
  month: string
  slug: string
  title: string
  created: number
  versions: ManifestVersion[]
}

/** Vite serves files outside the project root through this prefix. */
function fsUrl(abs: string): string {
  return '/@fs' + abs.split(path.sep).join('/')
}

/**
 * The newest PNG that still depicts the variant, or null.
 *
 * An image older than the design it depicts is a lie, and a quiet one — so an
 * outdated shot counts as no shot, and the caller falls back to a live frame.
 * Both the manifest and the preview route ask this, so they cannot disagree.
 */
function currentShot(version: Version, variant: Variant): { file: string; size: number } | null {
  let drawn = 0
  try {
    drawn = fs.statSync(variant.file).mtimeMs
  } catch {
    /* the variant vanished; treat every image as current */
  }

  // The user's own saved state first, the agent's review shot second.
  for (const file of [
    path.join(version.savedDir, `${variant.name}.png`),
    path.join(version.shotsDir, `${variant.name}.png`),
  ]) {
    try {
      const stat = fs.statSync(file)
      if (stat.mtimeMs >= drawn) return { file, size: stat.size }
    } catch {
      /* not there */
    }
  }
  return null
}

function buildManifest(dir: string): string {
  const projects = discover(dir)

  const meta: ManifestProject[] = projects.map((p) => ({
    id: p.id,
    month: p.month,
    slug: p.slug,
    title: p.title,
    created: p.created,
    versions: p.versions.map((ver) => ({
      id: ver.id,
      name: ver.name,
      created: ver.created,
      variants: ver.variants.map((v) => ({
        id: v.id,
        name: v.name,
        basename: v.basename,
        // Answered here so the index never has to probe and take a 404 to find
        // out. A stale `false` costs a live frame, which is always correct; a
        // stale `true` is caught by the image's own error handler.
        preview: currentShot(ver, v) !== null,
      })),
    })),
  }))

  const entries = projects
    .flatMap((p) => p.versions.flatMap((ver) => ver.variants))
    .map((v) => `  ${JSON.stringify(v.id)}: () => import(${JSON.stringify(fsUrl(v.file))}),`)
    .join('\n')

  return [
    `export const projects = ${JSON.stringify(meta, null, 2)}`,
    `export const loaders = {\n${entries}\n}`,
  ].join('\n\n')
}

/** A save request, believed only as far as it has been checked. */
type SaveRequest = { variantId: string; values: Values; shot: boolean }

async function readSaveRequest(req: IncomingMessage): Promise<SaveRequest> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    if (typeof chunk === 'string') chunks.push(Buffer.from(chunk, 'utf8'))
    else if (Buffer.isBuffer(chunk)) chunks.push(chunk)
  }

  const text = Buffer.concat(chunks).toString('utf8')
  const body: unknown = JSON.parse(text === '' ? '{}' : text)
  if (!isRecord(body)) throw new Error('save body must be an object')

  const variantId = body['variantId']
  if (typeof variantId !== 'string') throw new Error('save body needs a variantId')

  // `shot` defaults on: a save with no picture beside it is the odd case, and it
  // has to be asked for. Anything but an explicit `false` is a yes.
  return { variantId, values: parseValues(body['values']), shot: body['shot'] !== false }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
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
 * Thumbnails for the Explorations index. Rendering every card as a live iframe
 * would boot the whole app once per thumb; a PNG already exists for anything
 * that has been saved or shot, and the miss is what mounts a frame.
 */
function previewRoute(dir: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }

    const id = new URL(req.url ?? '', 'http://localhost').searchParams.get('v') ?? ''
    const found = findVariant(discover(dir), id)
    if (found === null) {
      sendMissing(res)
      return
    }

    const shot = currentShot(found.version, found.variant)
    if (shot === null) {
      sendMissing(res)
      return
    }

    res.statusCode = 200
    res.setHeader('content-type', 'image/png')
    res.setHeader('content-length', shot.size)
    // The file is rewritten in place on every save, and the URL never changes.
    res.setHeader('cache-control', 'no-cache')
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    fs.createReadStream(shot.file).pipe(res)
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
    const { variantId, values, shot } = await readSaveRequest(req)

    // Ask the thing that builds ids where this one lives, rather than rebuilding
    // the path from string surgery — a wrong path here writes the user's chosen
    // state somewhere else and still reports success.
    const found = findVariant(discover(dir), variantId)
    if (found === null) throw new Error(`unknown variant: ${variantId}`)
    const { version, variant } = found

    fs.mkdirSync(version.savedDir, { recursive: true })
    const jsonPath = path.join(version.savedDir, `${variant.name}.json`)
    const payload = { variant: variantId, savedAt: new Date().toISOString(), values }
    fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + '\n')

    let png: string | null = null
    if (shot) {
      png = await Promise.resolve(
        onSaved({ variantId, values, savedDir: version.savedDir, name: variant.name }),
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
 * Output folders live alongside variants, so saving a JSON or a PNG must not
 * look like the variant set changed.
 */
function watchVariants(dir: string, server: ViteDevServer, invalidate: () => void): void {
  const OUTPUT = new Set(['saved', '.shots', '.cache'])
  const tracked = (target: string): boolean => {
    if (!target.startsWith(dir + path.sep)) return false
    return !path
      .relative(dir, target)
      .split(path.sep)
      .some((segment) => OUTPUT.has(segment) || segment.startsWith('.'))
  }

  const isVariant = (file: string): boolean => tracked(file) && file.endsWith('.tsx')
  server.watcher.on('add', (file) => {
    if (isVariant(file)) invalidate()
  })
  server.watcher.on('unlink', (file) => {
    if (isVariant(file)) invalidate()
  })
  server.watcher.on('addDir', (d) => {
    if (tracked(d)) invalidate()
  })
  server.watcher.on('unlinkDir', (d) => {
    if (tracked(d)) invalidate()
  })
}

/**
 * Bridges the harness (which lives in the atelier package) to the host repo's
 * .atelier directory: exposes the variant manifest, keeps it live as files come
 * and go, and handles saves.
 */
export function atelierPlugin({ dir, cssEntry, onSaved }: AtelierPluginOptions): Plugin {
  return {
    name: 'atelier',
    enforce: 'pre',

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
      // The Tailwind entry is generated inside the host repo; hand back its real
      // path so Vite's CSS pipeline treats it like any other stylesheet.
      if (id === CSS_ID) return cssEntry
      return undefined
    },

    load(id) {
      return id === RESOLVED_ID ? buildManifest(dir) : undefined
    },

    configureServer(server) {
      server.watcher.add(dir)

      watchVariants(dir, server, () => {
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID)
        if (mod !== undefined) server.moduleGraph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      })

      server.middlewares.use('/__atelier/preview', previewRoute(dir))
      server.middlewares.use('/__atelier/save', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }
        // The handler owns its own failures — it answers 500 rather than
        // throwing — so nothing here is left to a rejection handler.
        void save(dir, onSaved, server, req, res)
      })
    },
  }
}
