// # Pictures of studies
//
// The picture a design is shown by where it is not drawn live: on its study's card, and for
// the moment a built gallery takes to build a round somebody opened.
//
// A picture the person saved or `atelier shot` took comes first. Behind those is the gallery's
// own, taken in the background and kept in the cache, so the library fills in with nobody
// clicking and a restart finds it filled. Every picture is retired by any change to its
// round's folder, and by nothing outside it: work on the app leaves old studies alone, at the
// price that a card may show a component's old look until its study is opened, which takes the
// picture again.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { byActivity, cardRound, drawnFrom, drawsRound, noteOpened } from './activity.ts'
import { discover, type Design, type Round } from './paths.ts'

// ## Which picture is current

/** A picture as the chrome is told of it. Declared again in `app/env.d.ts`. */
export type Picture = {
  /** Changes whenever the picture does, so its address does too. */
  version: string
  /**
   * The gallery's own, of the whole page a card shows. A saved one is cropped to a widget, and
   * may stand for its design on an opened round, where this never does.
   */
  page: boolean
}

/** A current picture, and its file. */
export type Shot = Picture & { file: string }

/** How many designs a card has room for, so how many of a round need a picture. */
const ON_CARD = 3

/** Each round folder's content, hashed once for as long as its files look the same. */
const hashed = new Map<string, { look: string; print: string }>()

/**
 * What a round is drawn from, as a hash of its files' names and content.
 *
 * Content rather than times, since a checkout writes every file afresh and changes none.
 */
export function fingerprint(round: Round): string {
  const files = drawnFrom(round)
  const look = files.map((one) => `${one.relative}:${one.size}:${one.written}`).join('\n')
  const known = hashed.get(round.dir)
  if (known?.look === look) return known.print
  const hash = createHash('sha256')
  for (const { file, relative, size } of files) {
    hash.update(`${relative}\0${size}\0`)
    try {
      hash.update(fs.readFileSync(file))
    } catch {
      // Gone since it was listed: its name and size alone make this hash like no other.
    }
  }
  const print = hash.digest('hex').slice(0, 16)
  hashed.set(round.dir, { look, print })
  return print
}

/** Where the gallery's own pictures are, a folder a round. */
const previewsDir = (dir: string): string => path.join(dir, '.cache', 'previews')

/** Whether a path is in that folder, or is it. */
export const isPreview = (dir: string, file: string): boolean =>
  !path.relative(previewsDir(dir), file).startsWith('..')

/** One round's pictures. */
const folderOf = (dir: string, round: Round): string =>
  path.join(previewsDir(dir), round.id.replaceAll('/', '~'))

/** The picture of a design at one fingerprint, or the note that it did not render. */
const ownFile = (
  dir: string,
  round: Round,
  design: Design,
  print: string,
  kind: 'png' | 'failed',
) => path.join(folderOf(dir, round), `${design.name}-${print}.${kind}`)

/** A picture's version: its file's own, since one is taken again under the same name. */
const versionOf = (stat: fs.Stats): string => `${Math.round(stat.mtimeMs)}-${stat.size}`

/**
 * The pictures of a round's designs that still depict it, by design id.
 *
 * The manifest, the route that serves one and the queue below all ask this, so they cannot
 * disagree. A saved picture and a shot have nothing but their time to say what they were taken
 * of, so each has to be newer than everything in the folder.
 */
export function picturesOf(dir: string, round: Round): Map<string, Shot> {
  const found = new Map<string, Shot>()
  const kept = [round.savedDir, round.shotsDir].filter((folder) => fs.existsSync(folder))
  const own = fs.existsSync(folderOf(dir, round))
  if (kept.length === 0 && !own) return found

  const newest = drawnFrom(round).reduce((at, one) => Math.max(at, one.written), 0)
  const print = own ? fingerprint(round) : ''
  for (const design of round.designs) {
    const places = [
      ...kept.map((folder) => ({ file: path.join(folder, `${design.name}.png`), page: false })),
      ...(own ? [{ file: ownFile(dir, round, design, print, 'png'), page: true }] : []),
    ]
    for (const { file, page } of places) {
      const stat = fs.statSync(file, { throwIfNoEntry: false })
      if (stat === undefined || (!page && stat.mtimeMs < newest)) continue
      found.set(design.id, { file, page, version: versionOf(stat) })
      break
    }
  }
  return found
}

/** Keep a picture, or that there is none to be had, in place of whatever was kept before. */
function keep(dir: string, { round, design }: Job, print: string, picture: Buffer | null): void {
  const folder = folderOf(dir, round)
  fs.mkdirSync(folder, { recursive: true })
  for (const name of fs.readdirSync(folder)) {
    // A name's hash is fixed in length, so `card-two` is never taken for one of `card`'s.
    if (name.replace(/-[0-9a-f]{16}\.(png|failed)(\.part)?$/, '') === design.name) {
      fs.rmSync(path.join(folder, name), { force: true })
    }
  }
  const file = ownFile(dir, round, design, print, picture === null ? 'failed' : 'png')
  // Moved into place whole, so a process killed part way leaves no half of a picture.
  fs.writeFileSync(`${file}.part`, picture ?? '')
  fs.renameSync(`${file}.part`, file)
}

/** Remove the pictures of every round no card shows any more. */
function sweep(dir: string): void {
  const shown = new Set(
    discover(dir).flatMap((study) => {
      const round = cardRound(study)
      return round === null ? [] : [folderOf(dir, round)]
    }),
  )
  if (!fs.existsSync(previewsDir(dir))) return
  for (const name of fs.readdirSync(previewsDir(dir))) {
    const folder = path.join(previewsDir(dir), name)
    if (!shown.has(folder)) fs.rmSync(folder, { recursive: true, force: true })
  }
}

// ## Taking them in the background

/**
 * Takes a design's picture as a library card shows it, or null when it does not render.
 * Throws only when no picture can be taken at all: there is no browser.
 */
export type TakePicture = (designId: string) => Promise<Buffer | null>

/** What came of readying a round: `moved` when what is served is not what is on disk yet. */
export type Prepared = 'ready' | 'failed' | 'moved'

/** What the queue needs of the gallery it takes pictures of. */
export type Served = {
  /** Resolves once nothing somebody is likelier to want is still being prepared. */
  rested: () => Promise<void>
  /** Make a round drawable, behind anything a person asked for. */
  prepare: (roundId: string) => Promise<Prepared>
  /** A round's pictures are not what they were: tell the open pages. */
  told: (round: Round) => void
}

/** The gallery's pictures, and what keeps them current. */
export type Previews = {
  /** Begin taking what is missing. Before this, opens are remembered and nothing is taken. */
  readonly start: (take: TakePicture, log: (line: string) => void) => void
  /** Somebody opened a round: remember it, and take its pictures again, next. */
  readonly opened: (roundId: string) => void
  /** A page asked for something: hold off until it is answered, which the result is told. */
  readonly visited: () => () => void
  /** A file changed, absolute. */
  readonly changed: (file: string) => void
  readonly close: () => void
}

/** One picture to take. */
type Job = { round: Round; design: Design }

/** How long after a page's last request was answered the next picture waits. */
const QUIET = 2000
/** And after an edit: longer than a built gallery takes to notice one, `SETTLE_BUILT`. */
const SETTLED = 3000
/** How long a burst of edits is gathered before pages are told which pictures it retired. */
const GATHER = 150

/** The background pictures of one gallery. */
export function previews(dir: string, served: Served): Previews {
  return new Queue(dir, served)
}

/**
 * One picture at a time, with whatever a person is doing always going first.
 *
 * What is missing is asked of the disk before each picture rather than listed once, so an edit
 * or a new study part way through needs no bookkeeping.
 */
class Queue implements Previews {
  private take: TakePicture | null = null
  private log: (line: string) => void = () => {}
  private running = false
  private closed = false
  /** When to hold off until. */
  private until = 0
  /**
   * Requests not answered yet. A cold server can hold a page's for seconds on end, when going
   * by when they arrived would take the page for finished with.
   */
  private unanswered = 0
  /** Designs to take again though they have a picture, next first. */
  private again: string[] = []
  /** Designs passed over until their folder's change is noticed, at the fingerprint they had. */
  private readonly passed = new Map<string, string>()
  /** The round being pictured, and whether it changed while it was. */
  private current: { round: Round; moved: boolean } | null = null
  /** A picture is being taken, so the requests arriving are its own. */
  private taking = false
  private touched = new Set<string>()
  private gathering: NodeJS.Timeout | undefined
  private readonly dir: string
  private readonly served: Served

  constructor(dir: string, served: Served) {
    this.dir = dir
    this.served = served
  }

  readonly start = (take: TakePicture, log: (line: string) => void): void => {
    this.take = take
    this.log = log
    this.holdOff(QUIET)
    sweep(this.dir)
    void this.drain()
  }

  readonly opened = (roundId: string): void => {
    const study = discover(this.dir).find(({ rounds }) => rounds.some(({ id }) => id === roundId))
    if (study === undefined) return
    noteOpened(this.dir, study.id)
    this.holdOff(QUIET)
    const round = cardRound(study)
    if (round?.id !== roundId) return
    const ids = round.designs.slice(0, ON_CARD).map(({ id }) => id)
    this.again = [...ids, ...this.again.filter((id) => !ids.includes(id))]
    void this.drain()
  }

  readonly visited = (): (() => void) => {
    // The page a picture is being taken of, which is nobody waiting.
    if (this.taking) return () => {}
    this.unanswered += 1
    return () => {
      this.unanswered -= 1
      this.holdOff(QUIET)
    }
  }

  readonly changed = (file: string): void => {
    const inside = path.relative(this.dir, file).split(path.sep)
    // The gallery's own output, which a picture is, must not hold the next one off.
    if (inside[0] !== '..' && inside.some((part) => part.startsWith('.'))) return
    this.holdOff(SETTLED)
    if (this.current !== null && drawsRound(this.current.round, file)) this.current.moved = true
    this.touched.add(file)
    clearTimeout(this.gathering)
    this.gathering = setTimeout(() => this.retire(), GATHER)
  }

  close(): void {
    this.closed = true
    clearTimeout(this.gathering)
  }

  private holdOff(ms: number): void {
    this.until = Math.max(this.until, Date.now() + ms)
  }

  /** The rounds a burst of edits touched have new pictures to take, and pages to tell. */
  private retire(): void {
    const files = [...this.touched]
    this.touched = new Set()
    for (const study of discover(this.dir)) {
      const round = cardRound(study)
      if (round === null || !files.some((file) => drawsRound(round, file))) continue
      for (const { id } of round.designs) this.passed.delete(id)
      this.served.told(round)
    }
    void this.drain()
  }

  /** Resolves once nobody has asked for a page, or edited anything, for a moment. */
  private async quiet(): Promise<void> {
    while (!this.closed && (this.unanswered > 0 || Date.now() < this.until)) {
      const wait = Math.max(this.until - Date.now(), GATHER)
      // oxlint-disable-next-line eslint/no-await-in-loop -- held off again while it waited
      await new Promise<void>((resolve) => {
        // Never what keeps a process alive: a closed gallery leaves this to lapse.
        setTimeout(resolve, wait).unref()
      })
    }
  }

  private async drain(): Promise<void> {
    if (this.take === null || this.running) return
    this.running = true
    try {
      for (;;) {
        // Before as well as after: a live gallery's answer is work of its own, which would
        // otherwise run beside the first page's.
        // oxlint-disable-next-line eslint/no-await-in-loop -- one picture at a time, on purpose
        await this.quiet()
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        await this.served.rested()
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        await this.quiet()
        const job = this.closed ? null : this.next()
        if (job === null) return
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        await this.one(job, this.take)
      }
    } catch (err) {
      // Said once and given up on: what stopped one picture, no browser, stops them all.
      this.take = null
      if (!this.closed) {
        const [reason] = messageOf(err).split('\n')
        this.log(`  no preview pictures this time — ${reason ?? 'no reason given'}`)
      }
    } finally {
      this.running = false
      this.current = null
      this.taking = false
    }
  }

  /** The next picture: an opened round's, then whatever a card lacks, likeliest study first. */
  private next(): Job | null {
    const studies = byActivity(this.dir)
    const jobs = studies.flatMap((study) => {
      const round = cardRound(study)
      return round === null ? [] : [{ round, designs: round.designs.slice(0, ON_CARD) }]
    })

    for (let id = this.again.shift(); id !== undefined; id = this.again.shift()) {
      for (const { round, designs } of jobs) {
        const design = designs.find((one) => one.id === id)
        // One the person saved stands, whatever the app has done since.
        if (design !== undefined && picturesOf(this.dir, round).get(id)?.page !== false) {
          return { round, design }
        }
      }
    }

    for (const { round, designs } of jobs) {
      const pictures = picturesOf(this.dir, round)
      const print = fingerprint(round)
      const design = designs.find(
        (one) =>
          !pictures.has(one.id) &&
          this.passed.get(one.id) !== print &&
          !fs.existsSync(ownFile(this.dir, round, one, print, 'failed')),
      )
      if (design !== undefined) return { round, design }
    }
    return null
  }

  /** Take one, and keep it only if its round stood still throughout. */
  private async one(job: Job, take: TakePicture): Promise<void> {
    const { round, design } = job
    const print = fingerprint(round)
    const current = { round, moved: false }
    this.current = current

    const prepared = await this.served.prepare(round.id)
    if (prepared === 'moved') {
      // Served from before an edit nobody has reported yet. The report is what brings it back.
      if (!current.moved) this.passed.set(design.id, print)
      return
    }
    let picture: Buffer | null = null
    if (prepared === 'ready' && !this.closed) {
      this.taking = true
      // Once more before it counts as broken: a design that brings in a package nothing had
      // loaded makes a live gallery reload every page, this one included.
      picture = (await take(design.id)) ?? (await take(design.id))
      this.taking = false
    }
    if (this.closed || current.moved || fingerprint(round) !== print) return
    keep(this.dir, job, print, picture)
    this.served.told(round)
  }
}
