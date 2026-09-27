/*
 * The few letters a thumbnail writes beside a part: a step's, or a changed file's. Worked
 * out here rather than in the page so a test can hold every record's letters unique
 * within a thumbnail, which eyeballing a drawing cannot.
 */

/** How many letters a name is cut to. */
export const LETTERS = 6

/** A step's letters: the last dotted part of its id, `save.flag` → `flag`, cut short. */
export const stepLetters = (id: string): string => (id.split('.').at(-1) ?? id).slice(0, LETTERS)

const WORD = /[_.-]/

/** A path's directories, and its base name without its extension, split into words. */
function partsOf(path: string): { path: string; dirs: string[]; words: string[] } {
  const dirs = path.split('/')
  const file = dirs.pop() ?? path
  const dot = file.lastIndexOf('.')
  const base = dot > 0 ? file.slice(0, dot) : file
  return { path, dirs, words: base.split(WORD).filter((w) => w !== '') }
}

/** How many words, from the front (or the back), every name has in common. */
function shared(names: readonly (readonly string[])[], back: boolean): number {
  const first = names[0] ?? []
  let n = 0
  for (;;) {
    const at = (w: readonly string[]): string | undefined => (back ? w.at(-1 - n) : w[n])
    const word = at(first)
    if (word === undefined || !names.every((w) => at(w) === word)) return n
    n += 1
  }
}

/**
 * Letters for each file a drawer's code touches, keyed by path and unique among them.
 *
 * A file is its base name without extension, less the words every file in the drawer
 * starts or ends with (`document_spec`, `document_content_spec` share `_spec`), cut to
 * six. A name those words would empty keeps them all: `document` beside
 * `document_content` stays `docume`, rather than a blank. One file shares everything with
 * itself, so a lone file is never trimmed.
 *
 * Files that still collide take the first three letters of their nearest directory that
 * no other colliding file has at that depth (`sys/docume`, `req/docume`). Those in one
 * directory take the initials of their words instead (`d`, `dc`). A number settles what
 * is left, which a name and a directory both shared can only be by accident.
 */
export function fileLetters(paths: readonly string[]): Map<string, string> {
  const files = [...new Set(paths)].map((path) => partsOf(path))
  const names = files.map((f) => f.words)
  const front = files.length > 1 ? shared(names, false) : 0
  const back = files.length > 1 ? shared(names, true) : 0
  const kept = files.map((f) => {
    const mid = f.words.slice(front, f.words.length - back)
    return { path: f.path, dirs: f.dirs, words: mid.length > 0 ? mid : f.words }
  })
  const first = new Map(kept.map((f) => [f.path, f.words.join('_').slice(0, LETTERS)]))

  const out = new Map<string, string>()
  const groups = Map.groupBy(kept, (f) => first.get(f.path) ?? '')
  for (const [letters, group] of groups) {
    if (group.length === 1) {
      out.set(group[0]?.path ?? '', letters)
      continue
    }
    for (const f of group) {
      const others = group.filter((o) => o !== f)
      const dir = f.dirs.join('/')
      if (others.some((o) => o.dirs.join('/') === dir)) {
        out.set(
          f.path,
          f.words
            .map((w) => w[0] ?? '')
            .join('')
            .slice(0, LETTERS),
        )
        continue
      }
      const depth = f.dirs.findLastIndex((d, i) => {
        const up = f.dirs.length - i
        return others.every((o) => o.dirs.at(-up) !== d)
      })
      const where = f.dirs[depth]
      out.set(f.path, where === undefined ? letters : `${where.slice(0, 3)}/${letters}`)
    }
  }
  // Whatever still collides is numbered, in the order the drawer names the files.
  const seen = new Map<string, number>()
  for (const f of files) {
    const l = out.get(f.path) ?? ''
    const n = (seen.get(l) ?? 0) + 1
    seen.set(l, n)
    if (n > 1) out.set(f.path, `${l}${n}`)
  }
  return out
}
