import path from 'node:path'
import type { Browser } from 'playwright'
import { asString, parseArgs } from '../lib/args.ts'
import { discover, requireAtelierDir } from '../lib/paths.ts'
import type { Hooks } from '../vite/server.ts'
import { startServer } from '../vite/server.ts'
import { ensureInit } from './init.ts'
import { captureVariant } from './shot.ts'

/** One browser for the whole session; started on the first Save, not before. */
function lazyBrowser(): { get: () => Promise<Browser>; close: () => Promise<void> } {
  let pending: Promise<Browser> | null = null
  return {
    get() {
      pending ??= import('playwright').then(({ chromium }) => chromium.launch())
      return pending
    },
    async close() {
      if (pending === null) return
      await pending.then((b) => b.close()).catch(() => {})
    },
  }
}

export async function dev(argv: string[], cwd: string): Promise<void> {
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
  const hooks: Hooks = {}

  const { server, url } = await startServer({
    dir,
    port: Number(asString(flags['port']) ?? 4321),
    hooks,
  })

  // Saving writes JSON immediately; the PNG is a best-effort companion so the
  // saved/ folder stays browsable without running the server.
  hooks.onSaved =
    flags['no-shot'] === true
      ? null
      : async ({ variantId, values, savedDir, name }) => {
          const { out } = await captureVariant(await browser.get(), {
            baseUrl: url,
            variantId,
            values,
            width: 1280,
            height: 900,
            // Retina, unlike `shot`'s default: this is the record of what the
            // user chose and they are the one who looks at it. The agent's own
            // shots are priced by the pixel and default to 1.
            dpr: 2,
            scope: null,
            theme: 'light',
            fullPage: true,
            // The user asked for this picture of the thing they are looking at.
            strict: false,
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

  if (flags['open'] === true) {
    const { spawn } = await import('node:child_process')
    const opener =
      process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
    spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref()
  }

  // The signal handlers cannot be async themselves — Node ignores what they
  // return — so the shutdown is started and the process is left to exit inside
  // it once the browser and the server have actually closed.
  const shutdown = async (): Promise<void> => {
    await browser.close()
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}
