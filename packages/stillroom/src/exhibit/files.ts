import fs from 'node:fs'
import path from 'node:path'
import type { Format } from '../experiment/model.ts'

/*
 * Every file in a take's `exhibits/` is an exhibit, named by its path there, with its format
 * from the extension. Nothing is declared: what the latest run left is what the take filed.
 * A take's `inputs/` is read the same way, so an input the agent forgot to describe is still
 * shown.
 */

export function formatOf(name: string): Format | null {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.csv') return 'csv'
  if (ext === '.jsonl' || ext === '.ndjson') return 'jsonl'
  return null
}

/** A file found under a folder: its path there, its size, and its format when it is a table. */
export interface Listed {
  readonly name: string
  readonly size: number
  readonly format: Format | null
}

/** Every file under `dir`, by its path there; hidden files are left out. */
export function filesIn(dir: string, prefix = ''): Listed[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => {
      const name = prefix === '' ? e.name : `${prefix}/${e.name}`
      const full = path.join(dir, e.name)
      if (e.isDirectory()) return filesIn(full, name)
      if (!e.isFile()) return []
      return [{ name, size: fs.statSync(full).size, format: formatOf(name) }]
    })
}

/**
 * Whether a file reads as text: no NUL byte in its first 8,000 bytes, which is the test git
 * uses. An extension list would call every format nobody listed binary.
 */
export function isText(file: string): boolean {
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(8000)
    const read = fs.readSync(fd, buf, 0, buf.length, 0)
    return !buf.subarray(0, read).includes(0)
  } finally {
    fs.closeSync(fd)
  }
}

/**
 * The file a name under `dir` addresses, or `null` when the name would leave the folder. The
 * name comes from a request or from a file the agent wrote, so it is resolved and held inside
 * before anything reads it.
 */
export function pathIn(dir: string, name: string): string | null {
  const full = path.resolve(dir, name)
  const rel = path.relative(dir, full)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return full
}
