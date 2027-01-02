// # A study, drawn for its record
//
// Each round as the page `atelier export` makes and each design as a small picture. A design
// that no longer draws is an answer here, not a failure: an old study's imports rot, and its
// source and notes are still worth keeping.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Browser } from 'playwright'
import { messageOf } from '@tiniestfox/kit/errors'
import type { RenderedDesign, RenderedRound } from '../archive/build.ts'
import { parseValues } from '../lib/encode.ts'
import type { Design, Round, Study } from '../lib/paths.ts'
import { savedValues } from '../lib/saved.ts'
import { startServer } from '../vite/server.ts'
import { captureRemote } from './capture.ts'
import { refuseHostLinks, roundPage } from './export.ts'
import { launch, readManifest } from './manifest.ts'
import { captureDesign, captureSpecimens } from './shot.ts'

/** The most a record's picture measures: a library card, at twice its size on screen. */
const PICTURE = { width: 640, height: 960 }

/** Where the drawing happens: one server and one browser for the whole study. */
type Studio = { browser: Browser; url: string; scratch: string }

/**
 * Draws every round. `say` hears each one start, since a study of several takes a while.
 *
 * No browser, or no server, still throws. That is this machine failing rather than the
 * study, and a record can never be given the pictures it was stored without.
 */
export async function renderStudy(
  dir: string,
  study: Study,
  say: (line: string) => void,
): Promise<RenderedRound[]> {
  // Only references so far, whose pictures are files already.
  if (study.rounds.length === 0) return []
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-render-'))
  const { server, url, host } = await startServer({ dir, port: 0, warm: 'every' })
  let browser: Browser | undefined
  const drawn: RenderedDesign[][] = []
  try {
    // Not this command's failure when it rejects — see `check`: a design that
    // needs the host fails at the render stage with the reason, the rest run.
    await host.up.catch(() => {})
    browser = await launch()
    for (const round of study.rounds) {
      say(`drawing ${round.id}`)
      // oxlint-disable-next-line eslint/no-await-in-loop -- one browser, painting one at a time
      drawn.push(await drawDesigns({ browser, url, scratch }, round))
    }
  } finally {
    await browser?.close()
    await server.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  }

  const rounds: RenderedRound[] = []
  for (const [i, round] of study.rounds.entries()) {
    const designs = drawn[i] ?? []
    say(`building ${round.id}`)
    // oxlint-disable-next-line eslint/no-await-in-loop -- builds share a cache folder
    rounds.push({ ...(await pageOf(dir, round, designs)), designs })
  }
  return rounds
}

/** The round's page, or why there is none. */
async function pageOf(
  dir: string,
  round: Round,
  designs: RenderedDesign[],
): Promise<Pick<RenderedRound, 'html' | 'missing'>> {
  if (designs.every(({ problem }) => problem !== null)) {
    return { html: null, missing: 'none of its designs renders' }
  }
  try {
    const captured = await captureRemote(dir, round, null, () => {})
    const html = await roundPage(dir, round, captured, false)
    refuseHostLinks(html)
    return { html: Buffer.from(html), missing: null }
  } catch (err) {
    return { html: null, missing: messageOf(err) }
  }
}

/** A round's designs, in order. */
async function drawDesigns(studio: Studio, round: Round): Promise<RenderedDesign[]> {
  const designs: RenderedDesign[] = []
  for (const design of round.designs) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one browser, painting one at a time
    designs.push(await drawDesign(studio, round, design))
  }
  return designs
}

/** The frame's words for a design that never drew. Everything else is drawn, if imperfectly. */
const DEAD = /(?:^|: )((?:not rendering|(?:design )?did not signal ready).*)/s

/** Why a design never drew, among everything its page said, or null. */
const deadIn = (lines: string[]): string | null =>
  lines.map((line) => DEAD.exec(line)?.[1]).find((said) => said !== undefined) ?? null

/** One design at its saved values, which is how its round's page opens it. */
async function drawDesign(
  { browser, url, scratch }: Studio,
  round: Round,
  design: Design,
): Promise<RenderedDesign> {
  const { meta, specimens, lint } = await readManifest(browser, url, design.id)
  const said = {
    title: textOf(meta['name']),
    claim: textOf(meta['claim']),
    why: textOf(meta['why']),
  }
  const dead = deadIn(lint)
  if (dead !== null) return { ...said, picture: null, problem: dead }

  const out = path.join(scratch, 'picture.png')
  const options = {
    baseUrl: url,
    designId: design.id,
    values: parseValues(savedValues(round, design.name)),
    width: 1280,
    height: 900,
    dpr: 1,
    scope: null,
    specimen: null,
    fullPage: false,
    // An injection that missed or a logged error still leaves something worth recognising.
    strict: false,
  }
  const capture = await (specimens.length > 0
    ? captureSpecimens(browser, options, specimens, out, true)
    : captureDesign(browser, { ...options, out }))
  const problem = deadIn(capture.errors)
  if (problem !== null) return { ...said, picture: null, problem }
  return { ...said, picture: await shrink(browser, fs.readFileSync(out)), problem: null }
}

/** A string, or null for anything else a design exports. */
const textOf = (raw: unknown): string | null => (typeof raw === 'string' ? raw : null)

/** A picture scaled down to fit a card, by the browser that took it. Never scaled up. */
async function shrink(browser: Browser, png: Buffer): Promise<Buffer> {
  const page = await browser.newPage({ viewport: PICTURE, deviceScaleFactor: 1 })
  try {
    await page.setContent(
      `<style>body{margin:0}img{display:block;max-width:${PICTURE.width}px;max-height:${PICTURE.height}px}</style>` +
        `<img src="data:image/png;base64,${png.toString('base64')}">`,
    )
    return await page.locator('img').screenshot()
  } finally {
    await page.close()
  }
}
