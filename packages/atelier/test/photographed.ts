// # Galleries that take pictures
//
// Running galleries for the tests of the library's pictures, sharing one browser, and what
// each has on disk.

import { after, before } from 'node:test'
import type { Browser } from 'playwright'
import { launch } from '../src/cli/manifest.ts'
import { captureCard } from '../src/cli/shot.ts'
import { discover } from '../src/lib/paths.ts'
import { picturesOf } from '../src/lib/previews.ts'
import { startServer, type Started } from '../src/vite/server.ts'

/** A running gallery, with the designs it took pictures of and the rounds it built, in turn. */
type Running = Started & { taken: string[]; said: string[]; built: string[] }

/** What a file of picture tests starts its galleries with. */
type Photographed = {
  chromium: () => Browser
  /** Start a gallery that takes pictures as `atelier dev` does. */
  gallery: (dir: string, mode: 'live' | 'built') => Promise<Running>
  /** Close one before the end, as a restart does: two over one folder take each other's pictures. */
  shut: (one: Started) => Promise<void>
  /** Every gallery to close at the end: a test adds any it started for itself. */
  opened: Started[]
}

/** One browser for a test file, and the galleries it opens, all closed behind it. */
export function photographed(): Photographed {
  let browser: Browser | undefined
  const opened: Started[] = []
  before(async () => {
    browser = await launch()
  })
  after(async () => {
    await Promise.all(opened.map((one) => one.server.close()))
    await browser?.close()
  })
  const chromium = (): Browser => {
    if (browser === undefined) throw new Error('never launched')
    return browser
  }
  const gallery = async (dir: string, mode: 'live' | 'built'): Promise<Running> => {
    const built: string[] = []
    const log = (line: string): void => void built.push(/built (\S+)/.exec(line)?.[1] ?? line)
    const started = await startServer({ dir, port: 0, built: mode === 'built' ? { log } : null })
    opened.push(started)
    const taken: string[] = []
    const said: string[] = []
    started.pictures.start(
      async (id) => {
        const picture = await captureCard(chromium(), started.url, id)
        taken.push(id)
        return picture
      },
      (line) => said.push(line),
    )
    return { ...started, taken, said, built }
  }
  const shut = async (one: Started): Promise<void> => {
    const at = opened.findIndex(({ server }) => server === one.server)
    if (at >= 0) opened.splice(at, 1)
    await one.server.close()
  }
  return { chromium, gallery, shut, opened }
}

/** Every study's picture's version, by study, for those that have one. */
export function pictured(dir: string): Record<string, string> {
  return Object.fromEntries(
    discover(dir).flatMap((study) =>
      study.rounds.flatMap((round) =>
        [...picturesOf(dir, round).values()].map(({ version }) => [study.slug, version]),
      ),
    ),
  )
}

/** How many studies have a picture. */
export const count = (dir: string): number => Object.keys(pictured(dir)).length

/** Long enough for something to have happened that should not. */
export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))
