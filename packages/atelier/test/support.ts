import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { mock } from 'node:test'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { type PrivateStore, StoreError } from '@tiniestfox/kit/publish/private-store'
import { scratchDir } from '@tiniestfox/kit/scratch'
import { ensureInit } from '../src/cli/init.ts'

/**
 * A fresh directory under the OS temp dir, named for the test that asked, and deleted when
 * the test file's process ends.
 */
export function tmpDir(name: string): string {
  return scratchDir(`atelier-${name}`)
}

/**
 * A repository set up with atelier, its remote `acme/shop`, whose config names the archive
 * bucket `acme-archive` unless told otherwise.
 */
export function hostRepo(name: string, config: unknown = ARCHIVED): string {
  const root = tmpDir(name)
  execFileSync('git', ['init', '-q', root])
  execFileSync('git', ['-C', root, 'remote', 'add', 'origin', 'git@github.com:acme/shop.git'])
  execFileSync('git', ['-C', root, 'config', 'user.name', 'Ada'])
  ensureInit(root)
  fs.writeFileSync(path.join(root, '.atelier', 'atelier.config.json'), JSON.stringify(config))
  return root
}

const ARCHIVED = { archive: { bucket: 'acme-archive' } }

/** An empty repository to push to, at an address that ends in `acme/<name>.git`. */
export function bareRemote(name = 'shop'): string {
  const at = path.join(tmpDir('remote'), 'acme', `${name}.git`)
  execFileSync('git', ['init', '-q', '--bare', at])
  return at
}

/** Every ref a repository holds. */
export const refsOf = (at: string): string[] =>
  execFileSync('git', ['-C', at, 'for-each-ref', '--format=%(refname)'], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line !== '')

/** Writes a study's files, by path inside it. */
export function writeStudy(root: string, id: string, files: Record<string, string>): string {
  const home = path.join(root, '.atelier', id)
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true })
    fs.writeFileSync(path.join(home, file), text)
  }
  return home
}

/** An archive in memory. `failAfter` is how many objects it takes before the line drops. */
export function memoryStore(failAfter = Infinity): {
  objects: Map<string, Buffer>
  open: OpenStore
  opened: () => number
} {
  const objects = new Map<string, Buffer>()
  let opened = 0
  const store: PrivateStore = {
    prepare: () => Promise.resolve(),
    list: (prefix) =>
      Promise.resolve([...objects.keys()].filter((key) => key.startsWith(prefix)).toSorted()),
    get: (key) => Promise.resolve(objects.get(key) ?? null),
    put: (key, body) => {
      if (objects.size >= failAfter) {
        return Promise.reject(new StoreError('offline', 'could not reach Cloudflare'))
      }
      objects.set(key, body)
      return Promise.resolve()
    },
  }
  return {
    objects,
    open: () => {
      opened += 1
      return store
    },
    opened: () => opened,
  }
}

/** Runs a command and answers with what it printed. */
export async function printed(run: () => Promise<void>): Promise<string> {
  const lines: string[] = []
  const log = mock.method(console, 'log', (...said: unknown[]) => {
    lines.push(said.map(String).join(' '))
  })
  try {
    await run()
  } finally {
    log.mock.restore()
  }
  return lines.join('\n')
}
