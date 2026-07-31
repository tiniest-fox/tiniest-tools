import path from 'node:path'
import { parseArgs } from '../lib/args.js'
import { discover, requireAtelierDir } from '../lib/paths.js'
import { startServer } from '../lib/server.js'
import { ensureInit } from './init.js'
import { captureVariant } from './shot.js'

/** One browser for the whole session; started on the first Save, not before. */
function lazyBrowser() {
  let pending = null
  return {
    get() {
      if (!pending) {
        pending = import('playwright').then(({ chromium }) => chromium.launch())
      }
      return pending
    },
    async close() {
      if (!pending) return
      await pending.then((b) => b.close()).catch(() => {})
    },
  }
}

export async function dev(argv, cwd) {
  const { flags } = parseArgs(argv, { booleans: ['open', 'no-shot'], alias: { p: 'port' } })
  const dir = requireAtelierDir(cwd)

  // Refresh the generated helper and the skill doc on the command you run every
  // session. Both used to update only on `init`, so a repo that had already been
  // set up quietly kept an atelier.ts predating whatever the package now ships —
  // and variants written against the newer contract would not typecheck.
  // ensureInit compares contents and only writes on a difference.
  ensureInit(path.dirname(dir))

  const projects = discover(dir)

  const browser = lazyBrowser()
  const hooks = {}

  const { server, url } = await startServer({
    dir,
    port: Number(flags.port ?? 4321),
    hooks,
  })

  // Saving writes JSON immediately; the PNG is a best-effort companion so the
  // saved/ folder stays browsable without running the server.
  hooks.onSaved = flags['no-shot']
    ? null
    : async ({ variantId, values, savedDir, name }) => {
        const { out } = await captureVariant(await browser.get(), {
          baseUrl: url,
          variantId,
          values,
          width: 1280,
          height: 900,
          theme: 'light',
          fullPage: true,
          out: path.join(savedDir, `${name}.png`),
        })
        return out
      }

  const variantCount = projects.reduce(
    (n, p) => n + p.versions.reduce((m, v) => m + v.variants.length, 0),
    0,
  )

  console.log(`\n  atelier  ${url}`)
  console.log(`  watching ${path.relative(cwd, dir) || dir}`)
  console.log(
    `  ${projects.length} project${projects.length === 1 ? '' : 's'}, ${variantCount} variant${variantCount === 1 ? '' : 's'}\n`,
  )
  if (variantCount === 0) {
    console.log(`  Nothing to show yet — run \`atelier new <project>\` in another shell.\n`)
  }

  if (flags.open) {
    const { spawn } = await import('node:child_process')
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
    spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref()
  }

  const shutdown = async () => {
    await browser.close()
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  return server
}
