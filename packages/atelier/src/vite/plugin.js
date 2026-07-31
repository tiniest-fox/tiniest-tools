import fs from 'node:fs'
import path from 'node:path'
import { discover, findVariant } from '../lib/paths.js'

const VIRTUAL_ID = 'virtual:atelier-manifest'
const RESOLVED_ID = '\0' + VIRTUAL_ID
const CSS_ID = 'virtual:atelier-css'

/** Vite serves files outside the project root through this prefix. */
function fsUrl(abs) {
  return '/@fs' + abs.split(path.sep).join('/')
}

/**
 * The newest PNG that still depicts the variant, or null.
 *
 * An image older than the design it depicts is a lie, and a quiet one — so an
 * outdated shot counts as no shot, and the caller falls back to a live frame.
 * Both the manifest and the preview route ask this, so they cannot disagree.
 */
function currentShot(version, variant) {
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

function buildManifest(dir) {
  const projects = discover(dir)

  const meta = projects.map((p) => ({
    id: p.id,
    month: p.month,
    slug: p.slug,
    title: p.title,
    updated: p.updated,
    versions: p.versions.map((ver) => ({
      id: ver.id,
      name: ver.name,
      updated: ver.updated,
      variants: ver.variants.map((v) => ({
        id: v.id,
        name: v.name,
        basename: v.basename,
        // Answered here so the index never has to probe and take a 404 to find
        // out. A stale `false` costs a live frame, which is always correct; a
        // stale `true` is caught by the image's own error handler.
        preview: Boolean(currentShot(ver, v)),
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

async function readJsonBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

function sendJson(res, status, body) {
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
function sendMissing(res) {
  res.statusCode = 404
  res.setHeader('content-type', 'text/plain')
  res.end('no preview')
}

/**
 * Bridges the harness (which lives in the atelier package) to the host repo's
 * .atelier directory: exposes the variant manifest, keeps it live as files come
 * and go, and handles saves.
 */
export function atelierPlugin({ dir, cssEntry, onSaved }) {
  let server

  const invalidate = () => {
    if (!server) return
    const mod = server.moduleGraph.getModuleById(RESOLVED_ID)
    if (mod) server.moduleGraph.invalidateModule(mod)
    server.ws.send({ type: 'full-reload' })
  }

  return {
    name: 'atelier',
    enforce: 'pre',

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
      // The Tailwind entry is generated inside the host repo; hand back its real
      // path so Vite's CSS pipeline treats it like any other stylesheet.
      if (id === CSS_ID) return cssEntry
    },

    load(id) {
      if (id === RESOLVED_ID) return buildManifest(dir)
    },

    configureServer(_server) {
      server = _server
      server.watcher.add(dir)

      // Output folders live alongside variants, so saving a JSON or a PNG must
      // not look like the variant set changed.
      const OUTPUT = new Set(['saved', '.shots', '.cache'])
      const tracked = (target) => {
        if (!target.startsWith(dir + path.sep)) return false
        return !path
          .relative(dir, target)
          .split(path.sep)
          .some((segment) => OUTPUT.has(segment) || segment.startsWith('.'))
      }

      const isVariant = (file) => tracked(file) && file.endsWith('.tsx')
      server.watcher.on('add', (file) => isVariant(file) && invalidate())
      server.watcher.on('unlink', (file) => isVariant(file) && invalidate())
      server.watcher.on('addDir', (d) => tracked(d) && invalidate())
      server.watcher.on('unlinkDir', (d) => tracked(d) && invalidate())

      // Thumbnails for the Explorations index. Rendering every card as a live
      // iframe would boot the whole app once per thumb; a PNG already exists for
      // anything that has been saved or shot, and the miss is what mounts a frame.
      server.middlewares.use('/__atelier/preview', (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()

        const id = new URL(req.url, 'http://localhost').searchParams.get('v') ?? ''
        const found = findVariant(discover(dir), id)
        if (!found) return sendMissing(res)

        const shot = currentShot(found.version, found.variant)
        if (!shot) return sendMissing(res)

        res.statusCode = 200
        res.setHeader('content-type', 'image/png')
        res.setHeader('content-length', shot.size)
        // The file is rewritten in place on every save, and the URL never changes.
        res.setHeader('cache-control', 'no-cache')
        if (req.method === 'HEAD') return res.end()
        fs.createReadStream(shot.file).pipe(res)
      })

      server.middlewares.use('/__atelier/save', async (req, res, next) => {
        if (req.method !== 'POST') return next()
        try {
          const { variantId, values, shot = true } = await readJsonBody(req)

          // Ask the thing that builds ids where this one lives, rather than
          // rebuilding the path from string surgery — a wrong path here writes
          // the user's chosen state somewhere else and still reports success.
          const found = findVariant(discover(dir), String(variantId))
          if (!found) throw new Error(`unknown variant: ${variantId}`)
          const { version, variant } = found
          const name = variant.name

          const savedDir = version.savedDir
          fs.mkdirSync(savedDir, { recursive: true })

          const jsonPath = path.join(savedDir, `${name}.json`)
          const payload = {
            variant: variantId,
            savedAt: new Date().toISOString(),
            values,
          }
          fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + '\n')

          let png = null
          if (shot && onSaved) {
            png = await Promise.resolve(onSaved({ variantId, values, savedDir, name })).catch((err) => {
              server.config.logger.warn(`atelier: screenshot skipped — ${err.message}`)
              return null
            })
          }

          sendJson(res, 200, {
            ok: true,
            json: path.relative(path.dirname(dir), jsonPath),
            png: png ? path.relative(path.dirname(dir), png) : null,
          })
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err.message })
        }
      })
    },
  }
}
