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
//
// The same line divides failures. A design its own folder breaks is marked in the cache, and
// left alone until the folder changes. One that anything else may have broken, the app's code,
// a package, the host server, is marked nowhere and keeps the picture it had: it is taken again
// when what it reads changes, and by the next start.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { byActivity, cardRound, drawnFrom, drawsRound, noteOpened } from './activity.ts'
import { discover, type Design, type Round } from './paths.ts'
import { readsOf } from './reads.ts'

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
 * Takes a design's picture as a library card shows it. `broken` when the design's page said it
 * failed, and null when nothing came of it and nothing said why, which is no word on the design.
 * Throws only when no picture can be taken at all: there is no browser.
 */
export type TakePicture = (designId: string) => Promise<Buffer | 'broken' | null>

/** What came of readying a round: `moved` when what is served is not what is on disk yet. */
export type Prepared = 'ready' | 'failed' | 'moved'

/** What the queue needs of the gallery it takes pictures of. */
export type Served = {
  /** Resolves once nothing somebody is likelier to want is still being prepared. */
  rested: () => Promise<void>
  /** Make a round drawable, behind anything a person asked for; `afresh`, whatever it has. */
  prepare: (roundId: string, afresh: boolean) => Promise<Prepared>
  /** The source files it has read for a round so far, absolute, the one at fault included. */
  reads: (round: Round) => readonly string[]
  /** A round's pictures are not what they were: tell the open pages. */
  told: (round: Round) => void
  /** The host's own server, which a design may draw components of. */
  host: HostWatch
}

/** What the queue asks of the host server. */
export type HostWatch = {
  /** Resolves once it has answered, or nothing is left to wait for. Never rejects. */
  settled: Promise<void>
  /** Whether it answers now, or null where the config names none. */
  answers: () => Promise<boolean | null>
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
type Job = { round: Round; design: Design; afresh: boolean }

/**
 * Why a design is passed over, and the fingerprint its folder had: any other is a new design.
 *
 * - `report`: its folder moved and the watcher has yet to say so, which is what ends it.
 * - `host`: it draws the host's components, and the host has neither answered nor given up.
 * - `cause`: it failed for something outside its folder, and waits for that to change.
 */
type Hold = { print: string } & ({ on: 'report' | 'host' } | ({ on: 'cause' } & Cause))

/** What a failed design read, as it was when the design failed. */
type Cause = {
  paths: string[]
  look: string
  /** Whether the host answered, or null for a design that asks nothing of it. */
  up: boolean | null
}

/**
 * When a path last changed in any way, or null for nothing there. Not when it was written, which
 * a file moved into place, or copied with its dates, brings with it from before.
 */
const changedAt = (file: string): number | null =>
  fs.statSync(file, { throwIfNoEntry: false })?.ctimeMs ?? null

/** When each path last changed, as one string that moves when any of them does. */
const lookOf = (paths: readonly string[]): string =>
  paths.map((file) => changedAt(file) ?? '-').join(' ')

/** How long after a page's last request was answered the next picture waits. */
const QUIET = 2000
/** And after an edit: longer than a built gallery takes to notice one, `SETTLE_BUILT`. */
const SETTLED = 3000
/** How long a burst of edits is gathered before pages are told which pictures it retired. */
const GATHER = 150
/** How often what a failed design read is looked at again. */
const WATCH = 3000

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
  /** Designs passed over for now, and what each waits for. */
  private readonly held = new Map<string, Hold>()
  /** Designs whose cause has changed since they failed, so the last build is no answer. */
  private readonly afresh = new Set<string>()
  /** The host has answered, or given up. */
  private hosted = false
  private watching: NodeJS.Timeout | undefined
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
    void this.hostSettles()
    void this.drain()
  }

  /** What waited for the host's boot is taken once that is over, however it went. */
  private async hostSettles(): Promise<void> {
    await this.served.host.settled
    this.hosted = true
    this.release((hold) => hold.on === 'host')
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
    clearTimeout(this.watching)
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
      for (const { id } of round.designs) this.held.delete(id)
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
          return { round, design, afresh: this.afresh.delete(id) }
        }
      }
    }

    for (const { round, designs } of jobs) {
      const pictures = picturesOf(this.dir, round)
      const print = fingerprint(round)
      const design = designs.find(
        (one) =>
          !pictures.has(one.id) &&
          this.held.get(one.id)?.print !== print &&
          !fs.existsSync(ownFile(this.dir, round, one, print, 'failed')),
      )
      if (design !== undefined) return { round, design, afresh: false }
    }
    return null
  }

  /** Take one, and keep it only if its round stood still throughout. */
  private async one(job: Job, take: TakePicture): Promise<void> {
    const { round, design } = job
    const print = fingerprint(round)
    const current = { round, moved: false }
    this.current = current

    // Only asked while the host boots: after that, one that is down is a failure like any other.
    const booting = (): boolean => !this.hosted
    if (booting() && (await readsOf(this.dir, round, [design])).host && booting()) {
      this.held.set(design.id, { on: 'host', print })
      return
    }
    const began = Date.now()
    // From before the picture, so a host that comes up during it counts as a change.
    const up = this.hosted ? await this.served.host.answers() : null

    const prepared = await this.served.prepare(round.id, job.afresh)
    if (prepared === 'moved') {
      // Served from before an edit nobody has reported yet. The report is what brings it back.
      if (!current.moved) this.held.set(design.id, { on: 'report', print })
      return
    }
    const picture = prepared === 'failed' ? 'broken' : await this.taken(design, take)
    const still = (): boolean => !this.closed && !current.moved && fingerprint(round) === print
    if (!still()) return
    if (picture instanceof Buffer) {
      this.held.delete(design.id)
      keep(this.dir, job, print, picture)
      this.served.told(round)
      return
    }

    // A build is of the whole round, so any of its designs can be why it failed.
    const suspects = prepared === 'failed' ? round.designs : [design]
    const reads = await readsOf(this.dir, round, suspects, this.served.reads(round))
    if (!still()) return
    // One that changed while the picture was being taken has changed since it failed, perhaps.
    // Not one dated ahead of the clock, which would never stop looking new.
    const since = reads.paths.some((file) => {
      const at = changedAt(file) ?? 0
      return at >= began && at <= Date.now()
    })
    // Broken by its folder only if nothing else could have done it. The folder a picture was
    // once taken of has not, whatever is wrong with it now.
    const drawn = fs.existsSync(ownFile(this.dir, round, design, print, 'png'))
    if (picture === 'broken' && !reads.outside && !reads.host && !drawn && !since) {
      this.held.delete(design.id)
      keep(this.dir, job, print, null)
      this.served.told(round)
      return
    }
    this.held.set(design.id, {
      on: 'cause',
      print,
      paths: reads.paths,
      look: since ? '' : lookOf(reads.paths),
      up: reads.host ? up : null,
    })
    this.watch()
  }

  /** The browser's answer for one design, its requests told apart from a person's. */
  private async taken(design: Design, take: TakePicture): Promise<Buffer | 'broken' | null> {
    if (this.closed) return null
    this.taking = true
    try {
      // Once more before it counts as broken: a design that brings in a package nothing had
      // loaded makes a live gallery reload every page, this one included.
      const first = await take(design.id)
      return first instanceof Buffer ? first : await take(design.id)
    } finally {
      this.taking = false
    }
  }

  // ### Coming back to what failed

  /** Take the designs held for one reason again, ahead of what is only missing. */
  private release(ready: (hold: Hold) => boolean): void {
    const freed = [...this.held].filter(([, hold]) => ready(hold))
    if (freed.length === 0) return
    for (const [id, hold] of freed) {
      this.held.delete(id)
      if (hold.on === 'cause') this.afresh.add(id)
      if (!this.again.includes(id)) this.again.push(id)
    }
    // Whoever is putting it right may not have finished.
    this.holdOff(QUIET)
    void this.drain()
  }

  /**
   * Look again at what each failed design read, for as long as any is held for it.
   *
   * Looked at rather than left to the server's watcher, which follows only the files a module
   * was made from: never a file that is missing, nor whether the host answers.
   */
  private watch(): void {
    if (this.watching !== undefined || this.closed) return
    this.watching = setTimeout(() => {
      void this.lookAgain().finally(() => {
        this.watching = undefined
        if ([...this.held.values()].some((hold) => hold.on === 'cause')) this.watch()
      })
    }, WATCH)
    // Never what keeps a process alive.
    this.watching.unref()
  }

  private async lookAgain(): Promise<void> {
    const holds = [...this.held.values()].filter((hold) => hold.on === 'cause')
    const up = holds.some((hold) => hold.up !== null) ? await this.served.host.answers() : null
    if (this.closed) return
    const moved = new Set<Hold>()
    for (const hold of holds) {
      if (lookOf(hold.paths) !== hold.look || (hold.up === false && up === true)) moved.add(hold)
      // Going down puts nothing right, and is what coming back is told by.
      else if (hold.up !== null) hold.up = up
    }
    this.release((hold) => moved.has(hold))
  }
}
