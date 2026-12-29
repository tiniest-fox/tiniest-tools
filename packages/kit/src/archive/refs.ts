// # Records on hidden git refs
//
// A record is one commit with no parent, on a ref of its own that no branch, tag or pull
// request shows. A second ref beside it holds only the manifest, so a list never downloads
// whole records. Refs are created and never moved.
//
// Everything is written straight to git's object store: the branch, the index and the
// working files are never involved.

import { StoreError } from '../publish/private-store.ts'
import { type ArchivingTool, type Built, MANIFEST } from './record.ts'
import { gist, localGit, remoteFailure, runGit, unasking } from './run-git.ts'
import { eachOf, type RecordStore, TakenError } from './store.ts'

// ## Names
//
// On a remote, `refs/<tool>/records/<address>` and `refs/<tool>/manifests/<address>`. In a
// clone, its own records are the same two under `refs/<tool>/local/`, and a remote's are
// `refs/<tool>/fetched/<commit>`. So neither is ever taken for the other, and a copy named by
// its commit cannot be out of date. These names are as permanent as the records on them.

/** What a tool's refs on a remote start with. */
const sharedRoot = ({ name }: ArchivingTool): string => `refs/${name}/`
/** What a clone's own records start with. */
const localRoot = ({ name }: ArchivingTool): string => `refs/${name}/local/`
/** What a clone's copies of a remote's records start with. */
const fetchedRoot = ({ name }: ArchivingTool): string => `refs/${name}/fetched/`

/** The two refs of a record: all of it, and its manifest alone. */
const KINDS = ['records', 'manifests'] as const
/** Which of the two a ref is. */
type Kind = (typeof KINDS)[number]

/** An address as part of a ref's name. A record's name can hold what git forbids there. */
const encoded = (at: string): string =>
  at
    .split('/')
    .map((name) =>
      name.replace(/[^\p{L}\p{N}\p{M}_-]/gu, (one) =>
        [...Buffer.from(one)]
          .map((byte) => `%${byte.toString(16).padStart(2, '0').toUpperCase()}`)
          .join(''),
      ),
    )
    .join('/')

/** The address in a ref's name, or the name itself when nothing here wrote it. */
function decoded(name: string): string {
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

/** One ref, and the commit it is on. */
type Ref = { name: string; commit: string }

/** A record's refs, whichever of the two are there. */
type Pair = Partial<Record<Kind, Ref>>

/** `<commit> <ref>` lines, as both `for-each-ref` and `ls-remote` answer. */
const refsIn = (out: Buffer): Ref[] =>
  out
    .toString('utf8')
    .split('\n')
    .flatMap((line) => {
      const [, commit, name] = /^([0-9a-f]{40,64})\s+(.+)$/.exec(line) ?? []
      return commit === undefined || name === undefined ? [] : [{ name, commit }]
    })

// ## The store

/** Where the refs are: what differs between this clone and a remote. */
type Side = {
  /** What its refs' names start with, before the kind. */
  root: string
  prepare: () => Promise<void>
  /** The refs that are one of these names, or under one as a folder. */
  look: (under: string[]) => Promise<Ref[]>
  /** Makes sure these commits can be read here. */
  bring: (refs: Ref[]) => Promise<void>
  /**
   * Creates all of these refs or none. One already on the same commit is left as it is, and
   * one on another refuses them all.
   */
  create: (refs: Ref[]) => Promise<void>
}

/** Records on one side's refs. */
function refStore(cwd: string, tool: ArchivingTool, side: Side): RecordStore {
  const seen = new Map<string, Pair>()

  const look = async (prefix: string): Promise<[string, Pair][]> => {
    const roots = KINDS.map((kind) => `${side.root}${kind}/`)
    // Without its last slash, since a prefix can be one record's address, which is a ref itself.
    const under = roots.map((root) => `${root}${encoded(prefix)}`.replace(/\/$/, ''))
    const refs = await side.look(under)
    for (const at of seen.keys()) if (at.startsWith(prefix)) seen.delete(at)
    for (const ref of refs) {
      const kind = KINDS.find((_, i) => ref.name.startsWith(roots[i] ?? ref.name))
      if (kind === undefined) continue
      const at = `${decoded(ref.name.slice(`${side.root}${kind}/`.length))}/`
      seen.set(at, { ...seen.get(at), [kind]: ref })
    }
    return [...seen].filter(([at]) => at.startsWith(prefix))
  }

  return {
    prepare: side.prepare,

    async list(prefix) {
      const found = await look(prefix)
      // In one go, or a long history would cost a trip to the remote for each record.
      await side.bring(found.flatMap(([, { manifests }]) => manifests ?? []))
      const keys = found.flatMap(([at, { records, manifests }]) => {
        const manifest = manifests === undefined ? [] : [`${at}${MANIFEST}`]
        // The ref was created with everything on it, so one part stands for the rest.
        return records === undefined ? manifest : manifest.concat(`${at}${tool.core}`)
      })
      return keys.toSorted()
    },

    async get(at, part) {
      if (!seen.has(at)) await look(at)
      const { records, manifests } = seen.get(at) ?? {}
      const ref = part === MANIFEST ? manifests : records
      if (ref === undefined) return null
      await side.bring([ref])
      const said = await runGit(cwd, ['cat-file', 'blob', `${ref.commit}:${part}`])
      if (said.ok) return said.out
      // A ref with no manifest on it is not the tool's. Empty, it is reported as unreadable
      // beside the others; null would say it had been removed.
      return part === MANIFEST ? Buffer.alloc(0) : null
    },

    async add(at, built) {
      await side.prepare()
      const commits = await commitsOf(cwd, tool, at, built)
      const name = encoded(at.replace(/\/$/, ''))
      await side.create(
        KINDS.map((kind) => ({ name: `${side.root}${kind}/${name}`, commit: commits[kind] })),
      )
      seen.delete(at)
    },
  }
}

// ## Writing one

/**
 * A record's two commits: all of it, and its manifest.
 *
 * Signed as the tool, at the time the record says. The same record is then the same commit
 * whoever copies it, and nobody's email goes to a remote; who archived it is in the manifest.
 */
async function commitsOf(
  cwd: string,
  tool: ArchivingTool,
  at: string,
  { record, parts, manifest }: Built,
): Promise<Record<Kind, string>> {
  const files = new Map<string, string>()
  await eachOf([...parts, manifest], async (part) => {
    files.set(part.at, idIn(await localGit(cwd, ['hash-object', '-w', '--stdin'], part.body)))
  })
  const who = { NAME: tool.name, EMAIL: `${tool.name}@localhost` }
  const when = `@${Math.floor(Date.parse(record.archived) / 1000)} +0000`
  const env = {
    GIT_AUTHOR_NAME: who.NAME,
    GIT_AUTHOR_EMAIL: who.EMAIL,
    GIT_AUTHOR_DATE: when,
    GIT_COMMITTER_NAME: who.NAME,
    GIT_COMMITTER_EMAIL: who.EMAIL,
    GIT_COMMITTER_DATE: when,
  }
  const commit = async (held: Map<string, string>): Promise<string> => {
    const tree = await treeOf(cwd, held)
    const input = `${tool.name}: ${at.replace(/\/$/, '')}\n`
    const said = await runGit(cwd, ['commit-tree', '--no-gpg-sign', tree], { input, env })
    if (!said.ok) throw new StoreError('refused', `git commit-tree failed — ${gist(said.err)}`)
    return idIn(said.out)
  }
  const alone = new Map([...files].filter(([part]) => part === manifest.at))
  return { records: await commit(files), manifests: await commit(alone) }
}

/** The object git says it wrote. */
const idIn = (out: Buffer): string => out.toString('utf8').trim()

/** Files as a tree object, a folder at a time. */
async function treeOf(cwd: string, files: Map<string, string>): Promise<string> {
  const folders = new Map<string, Map<string, string>>()
  const entries: string[] = []
  for (const [file, blob] of files) {
    const cut = file.indexOf('/')
    if (cut < 0) entries.push(`100644 blob ${blob}\t${file}`)
    else {
      const folder = folders.get(file.slice(0, cut)) ?? new Map<string, string>()
      folders.set(file.slice(0, cut), folder.set(file.slice(cut + 1), blob))
    }
  }
  await eachOf([...folders], async ([name, held]) => {
    entries.push(`040000 tree ${await treeOf(cwd, held)}\t${name}`)
  })
  return idIn(await localGit(cwd, ['mktree', '-z'], entries.map((entry) => `${entry}\0`).join('')))
}

// ## In this clone

/** The refs under these names in this clone. */
const refsHere = async (cwd: string, under: string[]): Promise<Ref[]> =>
  refsIn(await localGit(cwd, ['for-each-ref', '--format=%(objectname) %(refname)', ...under]))

/** Records kept in this clone and sent nowhere. Its worktrees share them. */
export const localStore = (cwd: string, tool: ArchivingTool): RecordStore =>
  refStore(cwd, tool, {
    root: localRoot(tool),
    prepare: () => Promise.resolve(),
    look: (under) => refsHere(cwd, under),
    bring: () => Promise.resolve(),
    async create(refs) {
      const held = await refsHere(
        cwd,
        refs.map(({ name }) => name),
      )
      const here = new Map(held.map(({ name, commit }) => [name, commit]))
      // Another one here fails in `create`, which is where a race would show up too.
      const lines = refs
        .filter(({ name, commit }) => here.get(name) !== commit)
        .map(({ name, commit }) => `create ${name} ${commit}\n`)
        .join('')
      const said = await runGit(cwd, ['update-ref', '--stdin'], { input: lines })
      if (said.ok) return
      if (/already exists/.test(said.err)) throw new TakenError()
      throw new StoreError('refused', `git could not write the record — ${gist(said.err)}`)
    },
  })

// ## On a remote

/** A remote to read from and push to, and the one repository both addresses are. */
export type Remote = { fetch: string; push: string; repository: string }

/** Long enough for a slow host to answer a question. */
const ASKING = 60_000
/** Long enough to move a large record on a slow line. */
const MOVING = 600_000

/** Records on a remote's refs. `refusal` is why nothing may be pushed there yet, or null. */
export function remoteStore(
  cwd: string,
  remote: Remote,
  refusal: string | null,
  tool: ArchivingTool,
): RecordStore {
  const env = unasking(cwd)
  const { repository } = remote

  const ask = async (patterns: string[]): Promise<Ref[]> => {
    const said = await runGit(cwd, ['ls-remote', '--', remote.fetch, ...patterns], {
      env,
      patience: ASKING,
    })
    if (!said.ok) throw remoteFailure(said, repository, tool.name)
    return refsIn(said.out)
  }

  let ready: Promise<void> | undefined
  const check = async (): Promise<void> => {
    if (refusal !== null) throw new StoreError('refused', refusal)
    // Matches nothing: the answer wanted is whether it answers.
    await ask([`${sharedRoot(tool)}none`])
  }

  return refStore(cwd, tool, {
    root: sharedRoot(tool),
    prepare: () => (ready ??= check()),

    async look(under) {
      const found = await ask(under.flatMap((name) => [name, `${name}/*`]))
      // Git matches a pattern against the end of a name, so it can answer with more.
      return found.filter(({ name }) => under.some((at) => `${name}/`.startsWith(`${at}/`)))
    },

    bring: bringer(cwd, remote, env, tool),

    async create(refs) {
      // The hook `--no-verify` skips is there to test code, and there is none in this.
      const flags = '--porcelain --atomic --no-signed --no-follow-tags --no-verify'
      // No `+`, so a ref that is there is refused by the remote itself.
      const specs = refs.map(({ name, commit }) => `${commit}:${name}`)
      const said = await runGit(
        cwd,
        ['push', ...flags.split(' '), '--recurse-submodules=no', '--', remote.push, ...specs],
        { env, patience: MOVING },
      )
      if (said.ok) return
      const answer = said.out.toString('utf8')
      if (/\[rejected\]/.test(answer)) throw new TakenError()
      // Both refs are refused together, and one of them may say only that the other was.
      const reasons = [...answer.matchAll(/\[remote rejected\] \((.+)\)/g)].map(([, why]) => why)
      const why = reasons.find((one) => one !== undefined && !/atomic/.test(one)) ?? reasons[0]
      throw why === undefined
        ? remoteFailure(said, repository, tool.name)
        : new StoreError('refused', `${repository} refused the record — ${why}`)
    },
  })
}

/**
 * Fetches commits a remote has into this clone, each one once.
 *
 * Asked for together where they are needed together, and shared between callers, since a
 * page asks for every picture of a record at the same moment.
 */
function bringer(
  cwd: string,
  remote: Remote,
  env: Record<string, string>,
  tool: ArchivingTool,
): (refs: Ref[]) => Promise<void> {
  const fetched = fetchedRoot(tool)
  const coming = new Map<string, Promise<void>>()

  const missing = async (refs: Ref[]): Promise<Ref[]> => {
    const here = new Map((await refsHere(cwd, [fetched])).map((ref) => [ref.name, ref.commit]))
    return refs.filter(({ commit }) => here.get(`${fetched}${commit}`) !== commit)
  }

  const fetchAll = async (refs: Ref[]): Promise<void> => {
    const wanted = await missing(refs)
    if (wanted.length === 0) return
    // Nothing here is a reason to tidy the person's repository while they wait.
    const quiet = '-c gc.auto=0 -c maintenance.auto=false fetch --quiet --stdin'
    const only = '--no-tags --no-prune --no-write-fetch-head --no-recurse-submodules'
    const said = await runGit(cwd, [...quiet.split(' '), ...only.split(' '), '--', remote.fetch], {
      input: wanted.map(({ name, commit }) => `${name}:${fetched}${commit}\n`).join(''),
      env,
      patience: MOVING,
    })
    // Asked again rather than believed: another process may have fetched the same ones first,
    // which git reports as a failure, and a ref replaced since the listing as a success.
    if ((await missing(wanted)).length === 0) return
    throw said.ok
      ? new StoreError('refused', `${remote.repository} changed while it was being read`)
      : remoteFailure(said, remote.repository, tool.name)
  }

  return async (refs) => {
    const fresh = refs.filter(({ commit }) => !coming.has(commit))
    if (fresh.length > 0) {
      const all = fetchAll(fresh)
      for (const { commit } of fresh) {
        coming.set(
          commit,
          all.catch((err: unknown) => {
            coming.delete(commit)
            throw err
          }),
        )
      }
    }
    await Promise.all(refs.map(({ commit }) => coming.get(commit) ?? Promise.resolve()))
  }
}
