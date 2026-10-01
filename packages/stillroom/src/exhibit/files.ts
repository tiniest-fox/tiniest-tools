import fs from 'node:fs'
import path from 'node:path'
import type { ExhibitFile, Format } from '../experiment/model.ts'

/*
 * Every file in a take's `exhibits/` is an exhibit, named by its path there, with its format
 * from the extension. Nothing is declared: what the latest run left is what the take filed.
 */

export function formatOf(name: string): Format | null {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.csv') return 'csv'
  if (ext === '.jsonl' || ext === '.ndjson') return 'jsonl'
  return null
}

export function exhibitsIn(dir: string, prefix = ''): ExhibitFile[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => {
      const name = prefix === '' ? e.name : `${prefix}/${e.name}`
      const full = path.join(dir, e.name)
      if (e.isDirectory()) return exhibitsIn(full, name)
      if (!e.isFile()) return []
      return [{ name, size: fs.statSync(full).size, format: formatOf(name) }]
    })
}

/**
 * The file an exhibit name addresses, or `null` when the name would leave the folder. The
 * name comes from a request, so it is resolved and held inside before anything reads it.
 */
export function exhibitPath(exhibitsDir: string, name: string): string | null {
  const full = path.resolve(exhibitsDir, name)
  const rel = path.relative(exhibitsDir, full)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return full
}
