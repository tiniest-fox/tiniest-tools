#!/usr/bin/env node
// # kit-docs
//
// Builds a tool's docs site: its setup page as static HTML, themed from its config.

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildDocsSite, isDocsSite } from '../src/docs-site/site.ts'
import { messageOf } from '../src/errors.ts'

/*
 * `kit-docs <site> <out>`: run by a tool's `docs:site` script. `<site>` is the tool's module
 * exporting `SITE`, a `DocsSite`; `<out>` is the folder its site is built into.
 */
const [entry, out] = process.argv.slice(2)
if (entry === undefined || out === undefined) {
  console.error(
    '\n  kit-docs <site> <out> — a module exporting SITE, and the folder to build into\n',
  )
  process.exit(1)
}
try {
  const mod: unknown = await import(pathToFileURL(path.resolve(entry)).href)
  const site: unknown = typeof mod === 'object' && mod !== null ? Reflect.get(mod, 'SITE') : null
  if (!isDocsSite(site)) throw new Error(`${entry} exports no SITE a docs site can be built from`)
  const files = buildDocsSite(site, path.resolve(out))
  console.log(`kit-docs: ${site.name}'s site written to ${out}, ${files.length} files`)
} catch (err) {
  console.error(`\n  kit-docs: ${messageOf(err)}\n`)
  process.exit(1)
}
