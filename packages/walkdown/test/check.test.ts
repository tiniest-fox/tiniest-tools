import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { checkRecord } from '../src/cli/check.ts'
import { loadRecord } from '../src/record/load.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { LooseClaim, LooseRecord } from './support.ts'
import {
  at,
  FIXTURE_78,
  FIXTURE_DECISION,
  FIXTURE_GALLERY,
  FIXTURE_INVENTED,
  minimalRecord,
  tmpDir,
  writeRecord,
  ZERO_SHA,
} from './support.ts'

const messages = (folder: string): string[] => {
  const checked = checkRecord(folder)
  return checked.problems.filter((p) => p.level === 'error').map(formatProblem)
}

const withRecord = (edit: (r: LooseRecord) => void): string => {
  const record = minimalRecord(ZERO_SHA)
  edit(record)
  return writeRecord(tmpDir('check'), record)
}

/** A file of the record, rewritten by hand: what the folder writer would never lay out. */
const rewrite = (folder: string, file: string, text: string): string => {
  fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true })
  fs.writeFileSync(path.join(folder, file), text)
  return folder
}

/** The minimal record with `one.r.md` replaced by `body` under its header. */
const withBody = (body: string): string =>
  rewrite(
    writeRecord(tmpDir('check'), minimalRecord(ZERO_SHA)),
    'one/one.r.md',
    `---\ntitle: A risk\nline: Where.\n---\n\n${body}`,
  )

/** A claim whose body is a flow over steps `a`, `b`, `c` and whose `d` sits outside it. */
function flowing(flow: Record<string, unknown>): LooseClaim {
  return {
    id: 'f',
    title: 'A flow',
    line: 'Steps.',
    body: ['Some words first.', { type: 'flow', ...flow }],
    claims: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, line: id })),
  }
}

const withFlow = (flow: Record<string, unknown>): string[] =>
  messages(withRecord((r) => r.claims.push(flowing(flow))))

/** A gallery's shot, labelled and described by its letter. */
const shot = (src: string, label: string) => ({ label, src, alt: `${label}, drawn` })

describe('check', () => {
  it('accepts the #78 fixture, the invented branching record, the gallery and the decision', () => {
    for (const folder of [FIXTURE_78, FIXTURE_INVENTED, FIXTURE_GALLERY, FIXTURE_DECISION]) {
      const checked = checkRecord(folder)
      assert.equal(checked.ok, true, folder)
      assert.deepEqual(checked.problems, [], folder)
    }
  })

  it('accepts a claim with a title and no line, the central claim included', () => {
    const folder = withRecord((r) => {
      delete r.line
      r.claims.push({ id: 'bare', kind: 'risk', title: 'A title alone' })
    })
    assert.deepEqual(messages(folder), [])
  })

  it('accepts the minimal record, and takes its root id from the folder however it is named', () => {
    const folder = withRecord(() => {})
    assert.deepEqual(messages(folder), [])
    for (const named of [`${folder}/`, path.relative(process.cwd(), folder)]) {
      const loaded = loadRecord(named)
      assert.ok(loaded.ok)
      assert.equal(loaded.record.id, 'r')
    }
  })

  it('names every field the old format had as not a field here, at its line in its file', () => {
    const folder = withRecord((r) => {
      Object.assign(r, { kind: 'flow', axes: { provider: ['claude'] } })
      r.claims[0] = Object.assign(
        { id: 'one', title: 'One', line: 'One.' },
        {
          detail: [{ type: 'prose', text: 'x' }],
          figure: { type: 'table', columns: ['a'], rows: [] },
          hunks: ['a.txt#1'],
          edges: [['x', 'y']],
          when: { provider: 'claude' },
          items: [{ id: 'one.a', title: 'A' }],
        },
      )
    })
    assert.deepEqual(messages(folder).toSorted(), [
      'index.md:11  kind: not a field here',
      'index.md:14  axes: not a field here',
      'one.md:12  hunks: not a field here',
      'one.md:14  edges: not a field here',
      'one.md:17  when: not a field here',
      'one.md:19  items: not a field here',
      'one.md:4  detail: not a field here',
      'one.md:7  figure: not a field here',
    ])
  })

  it('names `read`, `tag` and `marks` as unknown fields at their lines inside a fence', () => {
    const side = { text: 'x', where: 'y' }
    const folder = withRecord((r) => {
      at(r.claims, 1).body = [
        { type: 'excerpt', src: 'captured', where: 'y', text: 'x', read: ['x'], tag: 'before' },
        { type: 'before-after', before: side, after: side, marks: [] },
      ]
    })
    assert.deepEqual(messages(folder).toSorted(), [
      'two/index.md:12  read: not a field here',
      'two/index.md:14  tag: not a field here',
      'two/index.md:24  marks: not a field here',
    ])
  })

  it('refuses a fence whose second word names no figure, and one that says its own `type`', () => {
    assert.deepEqual(messages(withBody('Words.\n\n```yaml tabel\ncolumns: [a]\nrows: []\n```\n')), [
      'one/one.r.md:8  `yaml tabel` names no figure. A figure fence is `yaml` and one of before-after, shift, excerpt, cases, sketch, snippet, table, compare, atlas, image, gallery, flow, walkthrough, guide; a fence of plain `yaml` is prose',
    ])
    assert.deepEqual(
      messages(withBody('```yaml table\ntype: table\ncolumns: [a]\nrows: []\n```\n')),
      [
        'one/one.r.md:7  type: not a field here: the fence names the figure, ```` ```yaml flow ````',
      ],
    )
    assert.deepEqual(messages(withBody('```yaml table extra\ncolumns: [a]\nrows: []\n```\n')), [
      'one/one.r.md:6  a figure fence is `yaml table` and nothing after it',
    ])
  })

  it('refuses a figure fence nothing closes, naming the fence it needs', () => {
    assert.deepEqual(messages(withBody('````yaml table\ncolumns: [a]\nrows: []\n```\n')), [
      'one/one.r.md:6  the `yaml table` fence is never closed: end it with a line of ````',
    ])
  })

  it('reads a plain `yaml` fence, an indented one and one in a list or a quote as prose', () => {
    const prose = [
      '```yaml\nnot: a figure\n```',
      '  ```yaml table\n  columns: [a]\n  ```',
      '- ```yaml table\n  columns: [a]\n  ```',
      '> ```yaml table\n> columns: [a]\n> ```',
      '````markdown\n```yaml table\ncolumns: [a]\n```\n````',
    ]
    for (const text of prose) {
      const loaded = loadRecord(withBody(`${text}\n`))
      assert.ok(loaded.ok, text)
      assert.deepEqual(at(at(loaded.record.claims, 0).claims ?? [], 1).body, [text])
    }
  })

  it('reads a figure that quotes a fence when it opens on a longer one', () => {
    const loaded = loadRecord(
      withBody(
        [
          'Before.',
          '',
          '````yaml excerpt',
          'src: captured',
          'where: x',
          'text: |-',
          '  ```ts',
          '  a',
          '  ```',
          '````',
          'After.',
        ].join('\n'),
      ),
    )
    assert.ok(loaded.ok)
    assert.deepEqual(at(at(loaded.record.claims, 0).claims ?? [], 1).body, [
      'Before.',
      { type: 'excerpt', src: 'captured', where: 'x', text: '```ts\na\n```' },
      'After.',
    ])
  })

  it('names a mistake inside a flow’s fence at its line', () => {
    assert.deepEqual(withFlow({ steps: ['a', 'one', 'b', 'a'] }), [
      'f/index.md:16  steps[1]: "one" is not one of this claim\'s supporting claims',
      'f/index.md:18  steps[3]: "a" is already a step',
    ])
  })

  it('accepts every figure in a body, a string as markdown, and an image beside its file', () => {
    const side = { text: 'x', where: 'y' }
    const record = minimalRecord(ZERO_SHA)
    at(at(record.claims, 0).claims ?? [], 0).body = [
      'Markdown **here**.',
      { type: 'before-after', before: side, after: side, how: 'h' },
      { type: 'excerpt', src: 'derived', where: 'y', text: 'x' },
      { type: 'table', columns: ['a'], rows: [['x']], caption: 'c' },
      { type: 'image', src: 'shots/a.png', alt: 'a picture' },
      { type: 'shift', before: 'It was `x`.', after: 'It is `y`.' },
    ]
    const folder = writeRecord(tmpDir('check'), record)
    rewrite(folder, 'one/shots/a.png', 'png')
    assert.deepEqual(messages(folder), [])
    const loaded = loadRecord(folder)
    assert.ok(loaded.ok)
    // Relative to the record folder once loaded, which `build` reads it from.
    const image = at(at(at(loaded.record.claims, 0).claims ?? [], 0).body ?? [], 4)
    assert.ok(typeof image === 'object' && image.type === 'image')
    assert.equal(image.src, 'one/shots/a.png')
  })

  it('refuses the old notes, a kind that is not one, and a typed central claim', () => {
    const folder = withRecord((r) => {
      r.notes = [{ id: 'd', kind: 'decision', on: [], title: 't', body: 'b' }]
      at(r.claims, 1).kind = 'decision'
      Object.assign(r, { kind: 'risk' })
    })
    assert.deepEqual(messages(folder).toSorted(), [
      'index.md:11  kind: not a field here',
      'index.md:14  notes: not a field here',
      'two/index.md:2  kind: Invalid option: expected one of "tradeoff"|"open"|"risk"|"breaking"|"measured"',
    ])
  })

  it('accepts every kind on a claim at any depth, with whatever a plain claim holds', () => {
    const folder = withRecord((r) => {
      at(r.claims, 0).kind = 'tradeoff'
      at(r.claims, 1).kind = 'measured'
      at(r.claims, 1).body = ['What was run.', { type: 'table', columns: ['a'], rows: [['1']] }]
      for (const [i, kind] of ['open', 'breaking'].entries())
        at(r.claims, 1).claims?.push({ id: `k${i}`, kind, title: kind, line: kind })
    })
    assert.deepEqual(messages(folder), [])
  })

  it('refuses a before-after whose sides are bare text', () => {
    const folder = withRecord((r) => {
      at(r.claims, 0).body = [{ type: 'before-after', before: 'x', after: 'y', where: 'z' }]
    })
    const got = messages(folder)
    assert.ok(got.includes('one/index.md:12  where: not a field here'), got.join('\n'))
    assert.ok(
      got.some((m) => m.startsWith('one/index.md:10  before:')),
      got.join('\n'),
    )
  })

  it('reads a shift whose panels are `>-` markdown, and refuses one missing a panel or holding more', () => {
    const ok = withBody(
      '```yaml shift\nbefore: >-\n  Opened on `# The request`.\nafter: >-\n  Opens on\n  `# This step`.\n```\n',
    )
    assert.deepEqual(messages(ok), [])
    const loaded = loadRecord(ok)
    assert.ok(loaded.ok)
    const shift = at(at(at(loaded.record.claims, 0).claims ?? [], 1).body ?? [], 0)
    assert.deepEqual(shift, {
      type: 'shift',
      before: 'Opened on `# The request`.',
      after: 'Opens on `# This step`.',
    })
    assert.deepEqual(
      messages(withBody('Words.\n\n```yaml shift\nbefore: It was.\nhow: Read.\n```\n')),
      [
        'one/one.r.md:9  after: Invalid input: expected string, received undefined',
        'one/one.r.md:10  how: not a field here',
      ],
    )
  })

  it('refuses a duplicate id, a missing image and a backwards slice, each at its file', () => {
    const dup = withRecord((r) => {
      at(at(r.claims, 1).claims ?? [], 0).id = 'one.a'
      at(at(r.claims, 1).claims ?? [], 0).code = ['a.txt#2:5-3']
    })
    assert.deepEqual(messages(dup), [
      'two/one.a.md:1  "one.a" is also the id of one/one.a.md',
      'two/one.a.md:5  code[0]: "a.txt#2:5-3" slices backwards at 5-3',
    ])
    const image = withRecord((r) => {
      at(r.claims, 0).body = [{ type: 'image', src: 'missing.png', alt: 'a picture' }]
    })
    assert.deepEqual(messages(image), [
      'one/index.md:10  src: no file at missing.png (relative to this file)',
    ])
  })

  it('reads a gallery’s shots relative to the record folder, and places a missing one at its own line', () => {
    const gallery = {
      type: 'gallery',
      groups: [
        { name: 'Wide', caption: 'At 1440.', shots: [shot('shots/a.png', 'a')] },
        { name: 'Narrow', shots: [shot('shots/b.png', 'b'), shot('shots/c.png', 'c')] },
      ],
    }
    const folder = withRecord((r) => {
      at(r.claims, 0).body = [gallery]
    })
    for (const f of ['a', 'b', 'c']) rewrite(folder, `one/shots/${f}.png`, 'png')
    assert.deepEqual(messages(folder), [])
    const loaded = loadRecord(folder)
    assert.ok(loaded.ok)
    const block = at(at(loaded.record.claims, 0).body ?? [], 0)
    assert.ok(typeof block === 'object' && block.type === 'gallery')
    assert.deepEqual(
      block.groups.flatMap((g) => g.shots.map((s) => s.src)),
      ['one/shots/a.png', 'one/shots/b.png', 'one/shots/c.png'],
    )
    fs.rmSync(path.join(folder, 'one', 'shots', 'c.png'))
    assert.deepEqual(messages(folder), [
      'one/index.md:23  groups[1].shots[1].src: no file at shots/c.png (relative to this file)',
    ])
  })

  it('refuses a gallery with no groups, a group with no shots and a shot with no label', () => {
    const folder = withBody(
      '```yaml gallery\ngroups:\n  - name: Empty\n    shots: []\n  - name: Unlabelled\n    shots:\n      - { src: a.png, alt: A shot }\n```\n\n```yaml gallery\ngroups: []\n```\n',
    )
    assert.deepEqual(messages(folder), [
      'one/one.r.md:9  groups[0].shots: Too small: expected array to have >=1 items',
      'one/one.r.md:12  groups[1].shots[0].label: Invalid input: expected string, received undefined',
      'one/one.r.md:16  groups: Too small: expected array to have >=1 items',
    ])
  })

  it('names what is wrong with a header: none, never closed, or not YAML', () => {
    const folder = withRecord(() => {})
    assert.deepEqual(messages(rewrite(folder, 'one/one.a.md', 'title: x\n')), [
      'one/one.a.md:1  a claim file opens with its header: a `---` line, its fields, and `---`',
    ])
    assert.deepEqual(messages(rewrite(folder, 'one/one.a.md', '---\ntitle: x\n')), [
      'one/one.a.md:1  the header is never closed: end it with a `---` line',
    ])
    const got = messages(rewrite(folder, 'one/one.a.md', '---\ntitle: x\nline: [y\n---\n'))
    assert.equal(got.length, 1)
    assert.match(at(got, 0), /^one\/one\.a\.md:\d+ {2}not YAML: /)
  })
})

describe('check, on the header', () => {
  it('refuses a record with no motivation, a PR that is not a link, and a kind that is not one', () => {
    assert.deepEqual(
      messages(
        withRecord((r) => {
          delete r.motivation
          r.prs = ['#5043']
          r.change = 'bugfix'
        }),
      ),
      [
        'index.md:7  prs[0]: a link, `https://github.com/owner/repo/pull/5043`',
        'index.md:8  change: Invalid option: expected one of "fix"|"feature"|"refactor"',
        'index.md:2  motivation: Invalid input: expected string, received undefined',
      ],
    )
  })

  it('refuses a diff record without its before or after, and a snapshot with either', () => {
    assert.deepEqual(
      messages(
        withRecord((r) => {
          delete r.after
        }),
      ),
      ['index.md:1  a record with a `base` says what was so `after` the change'],
    )
    assert.deepEqual(
      messages(
        withRecord((r) => {
          delete r.base
          r.change = 'fix'
        }),
      ),
      [
        'index.md:9  before: only a record with a `base` has one: a snapshot describes code, not a change',
        'index.md:10  after: only a record with a `base` has one: a snapshot describes code, not a change',
        'index.md:7  change: only a record with a `base` has one: a snapshot describes code, not a change',
      ],
    )
  })

  it('takes a snapshot with its motivation alone, and no pull request', () => {
    assert.deepEqual(
      messages(
        withRecord((r) => {
          delete r.base
          delete r.before
          delete r.after
          delete r.prs
        }),
      ),
      [],
    )
  })

  it('refuses a slug that is not lowercase words, and a base that is its head', () => {
    assert.deepEqual(
      messages(
        withRecord((r) => {
          r.slug = 'My Record'
          r.base = r.head
        }),
      ),
      ['index.md:3  slug: lowercase words joined by `-`, `walkdown-anchors`'],
    )
    assert.deepEqual(
      messages(
        withRecord((r) => {
          r.base = r.head
        }),
      ),
      [
        'index.md:4  base: the same commit as `head`, so the diff is empty: leave it out for a snapshot',
      ],
    )
  })

  it('refuses a reference in the header that names no claim, at its field', () => {
    assert.deepEqual(
      messages(
        withRecord((r) => {
          r.motivation = 'Because of [claim one](#one).'
          r.before = 'See [nothing](#gone).'
        }),
      ),
      [
        'index.md:9  before: "[nothing](#gone)" names no claim in this record: "gone" is not a claim\'s id',
      ],
    )
  })

  it('refuses the header’s fields in a supporting claim', () => {
    assert.deepEqual(
      messages(
        withRecord((r) => {
          Object.assign(at(r.claims, 0), { motivation: 'Why.' })
        }),
      ),
      ["one/index.md:2  motivation: the record's own field: it goes in the root index.md"],
    )
  })
})

describe('check, on the folder', () => {
  it('refuses a path that is not a folder, and a folder with no index.md', () => {
    const dir = tmpDir('check')
    fs.writeFileSync(path.join(dir, 'record.yaml'), 'walkdown: 1\n')
    assert.deepEqual(messages(path.join(dir, 'record.yaml')), [
      `${path.join(dir, 'record.yaml')} is not a folder: a record is a folder whose index.md is the central claim`,
    ])
    assert.deepEqual(messages(dir), [`no index.md in ${dir}: it holds the central claim`])
  })

  it('names a listed claim with no file, at its line in the list', () => {
    const folder = withRecord(() => {})
    fs.rmSync(path.join(folder, 'one', 'one.r.md'))
    assert.deepEqual(messages(folder), [
      'one/index.md:6  claims[1]: no one.r.md or one.r/ beside this file',
    ])
  })

  it('names a claim file nothing lists, and a folder with an index.md nothing lists', () => {
    const folder = withRecord(() => {})
    rewrite(folder, 'one/stray.md', '---\ntitle: s\nline: s\n---\n')
    rewrite(folder, 'strays/index.md', '---\ntitle: s\nline: s\nclaims: [x]\n---\n')
    rewrite(folder, 'one/pictures/a.png', 'png')
    assert.deepEqual(messages(folder), [
      'one/stray.md:1  not listed in the claims of one/index.md',
      'strays/index.md:1  not listed in the claims of index.md',
    ])
  })

  it('refuses a claim that is both a file and a folder', () => {
    const folder = withRecord(() => {})
    rewrite(folder, 'one.md', '---\ntitle: s\nline: s\n---\n')
    assert.deepEqual(messages(folder), [
      'index.md:14  claims[0]: both one.md and one/ are here: a claim is a file or a folder, not both',
    ])
  })

  it('refuses a folder that lists no claims, and a file that lists some', () => {
    const empty = withRecord(() => {})
    rewrite(empty, 'two/index.md', '---\ntitle: t\nline: t\nclaims: []\n---\n')
    fs.rmSync(path.join(empty, 'two', 'two.a.md'))
    assert.deepEqual(messages(empty), [
      'two/index.md:1  a folder is a claim with supporting claims, and this index.md lists none: with none, make it two.md',
    ])
    const leaf = withRecord(() => {})
    rewrite(leaf, 'one/one.a.md', '---\ntitle: t\nline: t\nclaims: [x]\n---\n')
    assert.deepEqual(messages(leaf), [
      "one/one.a.md:4  claims: only a folder's index.md lists claims: make this one.a/index.md, with its claims beside it",
    ])
  })

  it('refuses a record’s own field, or an `id`, outside the root index.md', () => {
    const folder = withRecord(() => {})
    rewrite(folder, 'one/one.a.md', '---\nhead: abc\nid: one.a\ntitle: t\nline: t\n---\n')
    assert.deepEqual(messages(folder), [
      "one/one.a.md:2  head: the record's own field: it goes in the root index.md",
      'one/one.a.md:3  id: not a field here: the file or folder name is the id',
    ])
  })

  it('refuses `index` as an id, an id that is not a file name, and a claim listed twice', () => {
    const folder = withRecord(() => {})
    rewrite(
      folder,
      'two/index.md',
      '---\ntitle: t\nline: t\nclaims: [two.a, index, ../one, two.a]\n---\n',
    )
    assert.deepEqual(messages(folder), [
      'two/index.md:4  claims[1]: `index` is the name of a folder’s own file; no claim can be called that',
      'two/index.md:4  claims[2]: "../one" cannot be a file name: an id has no slash and does not start with a dot',
      'two/index.md:4  claims[3]: "two.a" is already listed, at claims[0]',
    ])
  })

  it('refuses `glossary` and `files` as ids: they are the addresses of the page’s own pages', () => {
    const folder = withRecord(() => {})
    rewrite(
      folder,
      'two/index.md',
      '---\ntitle: t\nline: t\nclaims: [two.a, glossary, files]\n---\n',
    )
    assert.deepEqual(messages(folder), [
      "two/index.md:4  claims[1]: `#glossary` is the address of the page's own glossary page; no claim can be called that",
      "two/index.md:4  claims[2]: `#files` is the address of the page's own files page; no claim can be called that",
    ])
  })
})

describe('check, on sections and context', () => {
  it('accepts sections over rows and context on any claim, the central claim included', () => {
    const folder = withRecord((r) => {
      r.context = ['a sync', 'a check']
      r.sections = [{ heading: 'Second', at: 1 }]
      const one = at(r.claims, 0)
      one.context = ['a sync']
      one.sections = [{ heading: 'Risks', at: 1 }]
    })
    assert.deepEqual(messages(folder), [])
    const loaded = loadRecord(folder)
    assert.ok(loaded.ok)
    assert.deepEqual(loaded.record.context, ['a sync', 'a check'])
    assert.deepEqual(loaded.record.sections, [{ heading: 'Second', at: 1 }])
    assert.deepEqual(at(loaded.record.claims, 0).sections, [{ heading: 'Risks', at: 1 }])
  })

  it('refuses a section with no row under it, at the marker, flow steps being no rows', () => {
    const folder = withRecord((r) => {
      r.sections = [
        { heading: 'Empty', at: 0 },
        { heading: 'Also first', at: 0 },
        { heading: 'Last', at: 3 },
      ]
      r.claims.push({
        ...flowing({ steps: ['a', 'b'] }),
        sections: [
          { heading: 'Steps', at: 0 },
          { heading: 'Rest', at: 2 },
        ],
      })
    })
    assert.deepEqual(messages(folder), [
      'index.md:14  claims[0]: section "Empty" heads no row: no claim is listed under it',
      'index.md:19  claims[5]: section "Last" heads no row: no claim is listed under it',
      'f/index.md:5  claims[0]: section "Steps" heads no row: the claims under it are drawn in the body, as flow steps, annotations or atlas entries, not as rows',
    ])
  })

  it('refuses context that is not a list of words, and an empty section', () => {
    const folder = withRecord(() => {})
    rewrite(
      folder,
      'two/index.md',
      '---\ncontext: a sync\ntitle: t\nline: t\nclaims: [two.a, section: ""]\n---\n',
    )
    const said = messages(folder)
    assert.ok(
      said.some((m) => m.startsWith('two/index.md:2  context: ')),
      said.join('\n'),
    )
    assert.ok(
      said.some((m) => m.startsWith('two/index.md:5  claims[1]')),
      said.join('\n'),
    )
  })
})

const warnings = (folder: string): string[] =>
  checkRecord(folder)
    .problems.filter((p) => p.level === 'warning')
    .map(formatProblem)

describe('check, on the glossary', () => {
  it('reads glossary.yaml into the record, and accepts terms the prose uses', () => {
    const folder = withRecord((r) => {
      r.line = 'A `manual_edit` flag, set on Source Sync.'
    })
    rewrite(
      folder,
      'glossary.yaml',
      '- term: manual_edit\n  definition: A flag.\n- term: source sync\n  aliases: [re-sync]\n  definition: Reading a document again.\n',
    )
    assert.deepEqual(messages(folder), [])
    assert.deepEqual(warnings(folder), [])
    const loaded = loadRecord(folder)
    assert.ok(loaded.ok)
    assert.deepEqual(loaded.record.glossary, [
      { term: 'manual_edit', definition: 'A flag.' },
      { term: 'source sync', aliases: ['re-sync'], definition: 'Reading a document again.' },
    ])
  })

  it('refuses a word two terms claim, at the second, in any case', () => {
    const folder = withRecord((r) => {
      r.line = 'The gate and the hold.'
    })
    rewrite(
      folder,
      'glossary.yaml',
      '- term: gate\n  definition: One.\n- term: hold\n  aliases: [Gate]\n  definition: Two.\n',
    )
    assert.deepEqual(messages(folder), [
      'glossary.yaml:4  [1].aliases[0]: "Gate" is already claimed by the term "gate"',
    ])
  })

  it('warns about a term the prose never uses, a word inside a longer one being no use', () => {
    const folder = withRecord((r) => {
      r.line = 'The keys are sorted, and `the key` is code.'
    })
    rewrite(folder, 'glossary.yaml', '- term: key\n  definition: A key.\n')
    assert.deepEqual(messages(folder), [])
    assert.deepEqual(warnings(folder), [
      'glossary.yaml:1  [0].term: "key" is never used in the record\'s prose: correct its words or aliases, or take it out',
    ])
  })

  it('refuses a glossary that is not a list of terms, and a definition naming no claim', () => {
    const folder = withRecord(() => {})
    rewrite(folder, 'glossary.yaml', '- term: A change\n  meaning: x\n')
    assert.ok(
      messages(folder).some((m) => m.startsWith('glossary.yaml:2  [0].meaning: not a field here')),
      messages(folder).join('\n'),
    )
    rewrite(folder, 'glossary.yaml', '- term: A change\n  definition: See [it](#nope).\n')
    assert.deepEqual(messages(folder), [
      'glossary.yaml:2  [0].definition: "[it](#nope)" names no claim in this record: "nope" is not a claim\'s id',
    ])
  })
})

describe('check, on a flow', () => {
  it('accepts a flow with no hops, a fork, a join and a loop', () => {
    assert.deepEqual(withFlow({ steps: ['a', 'b', 'c'] }), [])
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c', 'd'],
        hops: [
          { from: 'a', to: 'b', label: 'yes' },
          { from: 'a', to: 'c', label: 'no' },
          { from: 'b', to: 'd' },
          { from: 'c', to: 'd' },
          { from: 'd', to: 'a', label: 'again' },
        ],
        lenses: [
          { name: 'yes', steps: ['a', 'b', 'd'] },
          { name: 'no', steps: ['a', 'c', 'd'] },
        ],
      }),
      [],
    )
  })

  it('refuses fewer than two steps', () => {
    const got = withFlow({ steps: ['a'] })
    assert.equal(got.length, 1)
    assert.match(at(got, 0), /^f\/index\.md:\d+ {2}steps: Too small/)
  })

  it('refuses a hop end that is not a step, a hop to itself, and a hop written twice', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b'],
        hops: [
          { from: 'a', to: 'd' },
          { from: 'a', to: 'b' },
          { from: 'b', to: 'b' },
          { from: 'a', to: 'b' },
        ],
      }),
      [
        'f/index.md:19  hops[0].to: "d" is not a step of this flow',
        'f/index.md:22  hops[2]: a hop from "b" to itself',
        'f/index.md:24  hops[3]: the hop from "a" to "b" is written twice',
      ],
    )
  })

  it('refuses a step no walk from the start reaches', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c'],
        hops: [
          { from: 'a', to: 'b' },
          { from: 'c', to: 'b' },
        ],
      }),
      ['f/index.md:18  hops: no hop from the start, "a", reaches "c"'],
    )
  })

  it('accepts label steps, one of which opens a claim that is not a leaf', () => {
    const folder = withRecord((r) => {
      const f = flowing({
        steps: [{ label: 'v = 1', where: 'a.ts:1', claim: 'd' }, 'a', 'b', { label: 'done' }],
      })
      const d = f.claims?.[3]
      if (d !== undefined) d.body = ['More than a leaf.', { type: 'flow', steps: ['e', 'g'] }]
      if (d !== undefined) d.claims = ['e', 'g'].map((id) => ({ id, title: id, line: id }))
      r.claims.push(f)
    })
    assert.deepEqual(messages(folder), [])
  })

  it('refuses a label used twice, and a label’s claim that is a step, a leaf or not here', () => {
    assert.deepEqual(
      withFlow({
        steps: [
          'a',
          { label: 'a' },
          'b',
          { label: 'x', claim: 'b' },
          { label: 'y', claim: 'c' },
          { label: 'z', claim: 'nope' },
        ],
      }),
      [
        'f/index.md:16  steps[1]: "a" is already a step',
        'f/index.md:19  steps[3].claim: "b" is already in this flow',
        'f/index.md:21  steps[4].claim: "c" is a leaf, so it has no page to open',
        'f/index.md:23  steps[5].claim: "nope" is not one of this claim\'s supporting claims',
      ],
    )
  })

  it('accepts spans that nest, share a first or last step, or sit apart', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c', 'd'],
        spans: [
          { name: 'outer', line: 'held', steps: ['a', 'b', 'c'] },
          { name: 'inner', steps: ['b', 'c'] },
          { name: 'last', steps: ['d'] },
        ],
      }),
      [],
    )
  })

  it('refuses a span step that is not a step, one named twice, and a name used twice', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c'],
        spans: [
          { name: 's', steps: ['a', 'd'] },
          { name: 's', steps: ['b', 'b'] },
        ],
      }),
      [
        'f/index.md:22  spans[0].steps[1]: "d" is not a step of this flow',
        'f/index.md:23  spans[1].name: "s" is already a span of this flow',
        'f/index.md:26  spans[1].steps[1]: "b" is already in this span',
      ],
    )
  })

  it('refuses a span with a gap in reading order, or one holding one side of a fork', () => {
    assert.deepEqual(
      withFlow({ steps: ['a', 'b', 'c'], spans: [{ name: 's', steps: ['a', 'c'] }] }),
      [
        'f/index.md:20  spans[0].steps: "b" comes between the steps of the span "s" in reading order, so the span has to hold it too',
      ],
    )
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c', 'd'],
        hops: [
          { from: 'a', to: 'b', label: 'yes' },
          { from: 'a', to: 'c', label: 'no' },
          { from: 'b', to: 'd' },
          { from: 'c', to: 'd' },
        ],
        spans: [{ name: 'yes', steps: ['a', 'b'] }],
        lenses: [{ name: 'yes', steps: ['a', 'b', 'd'] }],
      }),
      [
        'f/index.md:32  spans[0].steps: "c" is drawn beside the steps of the span "yes" on the map, so the span has to hold it too',
      ],
    )
  })

  it('refuses spans that partly overlap', () => {
    assert.deepEqual(
      withFlow({
        steps: ['a', 'b', 'c'],
        spans: [
          { name: 'one', steps: ['a', 'b'] },
          { name: 'two', steps: ['b', 'c'] },
        ],
      }),
      [
        'f/index.md:23  spans[1]: the span "two" partly overlaps "one": one has to hold the other whole, or they share no step',
      ],
    )
  })

  it('refuses two flows on one claim', () => {
    const folder = withRecord((r) => {
      const f = flowing({ steps: ['a', 'b'] })
      f.body?.push({ type: 'flow', steps: ['c', 'd'] })
      r.claims.push(f)
    })
    assert.deepEqual(messages(folder), [
      "f/index.md:19  a claim has at most one flow or walkthrough, and the flow at line 13 is this one's",
    ])
  })

  it('accepts a reference to any claim, and refuses one naming no claim, where it is written', () => {
    assert.deepEqual(
      messages(
        withBody(
          'See [the other branch](#two.a) and [the top](#r).\n\nThen [nothing](#gone), but not `[code](#gone)`.\n\n```yaml table\ncolumns: [a]\nrows: [["[cell](#nope)"]]\n```\n',
        ),
      ),
      [
        'one/one.r.md:8  "[nothing](#gone)" names no claim in this record: "gone" is not a claim\'s id',
        'one/one.r.md:12  rows[0][0]: "[cell](#nope)" names no claim in this record: "nope" is not a claim\'s id',
      ],
    )
  })

  it('refuses a reference naming no claim in a gallery’s group or shot caption, at its line', () => {
    const folder = withBody(
      '```yaml gallery\ngroups:\n  - name: Wide\n    caption: See [the top](#r) and [this](#gone).\n    shots:\n      - label: a\n        src: a.png\n        alt: A shot\n        caption: Then [that](#nope).\n```\n',
    )
    rewrite(folder, 'one/a.png', 'png')
    assert.deepEqual(messages(folder), [
      'one/one.r.md:9  groups[0].caption: "[this](#gone)" names no claim in this record: "gone" is not a claim\'s id',
      'one/one.r.md:14  groups[0].shots[0].caption: "[that](#nope)" names no claim in this record: "nope" is not a claim\'s id',
    ])
  })
})

describe('check, on the forms a flow may not take', () => {
  /** A fork at `a` that rejoins at `d`, and a loop back from `d`. */
  const forked = {
    steps: ['a', 'b', 'c', 'd'],
    hops: [
      { from: 'a', to: 'b', label: 'yes' },
      { from: 'a', to: 'c', label: 'no' },
      { from: 'b', to: 'd' },
      { from: 'c', to: 'd' },
      { from: 'd', to: 'a', label: 'again' },
    ],
  }
  const sides = [
    { name: 'yes', steps: ['a', 'b', 'd'] },
    { name: 'no', steps: ['a', 'c', 'd'] },
  ]
  const fan = {
    steps: ['a', 'b', 'c'],
    hops: [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
    ],
  }

  it('refuses a flow that forks with no lenses, as an error at its hops', () => {
    const got = withFlow({ ...forked })
    assert.equal(got.length, 1)
    assert.match(
      at(got, 0),
      /^f\/index\.md:\d+ {2}hops: "a" forks, and a flow that forks has `lenses`/,
    )
    // The central claim's flow is held to the same rule.
    const folder = withRecord((r) => {
      r.body = [{ type: 'flow', ...forked }]
      r.claims.push(...['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, line: id })))
    })
    assert.match(at(messages(folder), 0), /^index\.md:\d+ {2}hops: "a" forks/)
  })

  it('accepts a fan, a loop and a straight line with no lenses, and warns of nothing', () => {
    const loop = {
      steps: ['a', 'b', 'c'],
      hops: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'a', label: 'again' },
      ],
    }
    for (const flow of [fan, loop, { steps: ['a', 'b', 'c'] }, { ...forked, lenses: sides }]) {
      const folder = withRecord((r) => r.claims.push(flowing(flow)))
      assert.deepEqual(messages(folder), [], JSON.stringify(flow))
      assert.deepEqual(warnings(folder), [], JSON.stringify(flow))
    }
  })

  it('refuses step code beside a payload, on the flow or on any lens', () => {
    const code = { a: { lines: ['a.txt#1'] } }
    const payload = 'stages:\n  - step: a\n  - step: b\n'
    const own = withRecord((r) =>
      r.claims.push(flowing({ steps: ['a', 'b'], payload: 'payloads/p.yaml', code })),
    )
    rewrite(own, 'f/payloads/p.yaml', payload)
    const lensed = withRecord((r) =>
      r.claims.push(
        flowing({
          ...forked,
          lenses: [{ ...sides[0], payload: 'payloads/p.yaml' }, sides[1]],
          code,
        }),
      ),
    )
    rewrite(lensed, 'f/payloads/p.yaml', payload)
    for (const folder of [own, lensed]) {
      const got = messages(folder)
      assert.equal(got.length, 1)
      assert.match(at(got, 0), /^f\/index\.md:\d+ {2}code: this flow has step code and a payload/)
    }
    // Code alone, or a payload alone, is a flow.
    assert.deepEqual(withFlow({ steps: ['a', 'b'], code }), [])
  })

  it('refuses a lens that takes both ways out of a fork', () => {
    const got = withFlow({
      ...forked,
      hops: forked.hops.slice(0, 4),
      lenses: [{ name: 'all', steps: ['a', 'b', 'c', 'd'] }],
    })
    assert.deepEqual(got.length, 1)
    assert.match(
      at(got, 0),
      /lenses\[0\]\.steps: the lens "all" takes "b" and "c" out of "a": a lens takes one way out of a fork/,
    )
    // Listed as hops, the two ways are refused there.
    const listed = withFlow({
      ...forked,
      hops: forked.hops.slice(0, 4),
      lenses: [
        {
          name: 'all',
          steps: ['a', 'b', 'c', 'd'],
          hops: [
            { from: 'a', to: 'b' },
            { from: 'a', to: 'c' },
          ],
        },
      ],
    })
    assert.match(at(listed, 0), /lenses\[0\]\.hops: the lens "all" takes "b" and "c"/)
    // A lens round a loop may go the other way on its next run, and a fan's lens is no fork.
    assert.deepEqual(
      withFlow({ ...forked, lenses: [{ name: 'all', steps: ['a', 'b', 'c', 'd'] }] }),
      [],
    )
    assert.deepEqual(withFlow({ ...fan, lenses: [{ name: 'both', steps: ['b', 'c'] }] }), [])
  })

  it('refuses a payload taking both ways out of a fork on one run, and takes one per run', () => {
    const lensed = (stages: string) => {
      const folder = withRecord((r) =>
        r.claims.push(
          flowing({
            ...forked,
            lenses: [{ name: 'round', steps: ['a', 'b', 'c', 'd'], payload: 'payloads/p.yaml' }],
          }),
        ),
      )
      return messages(
        rewrite(
          folder,
          'f/payloads/p.yaml',
          `stages:\n${stages
            .split(' ')
            .map((id) => `  - step: ${id}\n`)
            .join('')}`,
        ),
      )
    }
    assert.deepEqual(lensed('a b c'), [
      'f/payloads/p.yaml:4  stages[2].step: "b" and "c" both follow the same stage at "a": a payload takes one way out of a fork on each run, so give the other way its own lens',
    ])
    assert.deepEqual(lensed('a b d a c d'), [])
  })

  it('takes a fan’s payload to every reader, with or without a stage at its start', () => {
    const fanned = (stages: string, lens: boolean) => {
      const payload = 'payloads/p.yaml'
      const flow = lens
        ? { ...fan, lenses: [{ name: 'both', steps: ['b', 'c'], payload }] }
        : { ...fan, payload }
      const folder = withRecord((r) => r.claims.push(flowing(flow)))
      const body = stages
        .split(' ')
        .map((id) => `  - step: ${id}\n`)
        .join('')
      return messages(rewrite(folder, 'f/payloads/p.yaml', `stages:\n${body}`))
    }
    for (const lens of [false, true]) {
      assert.deepEqual(fanned('a b c', lens), [], `start staged, lens ${lens}`)
      assert.deepEqual(fanned('b c', lens), [], `readers only, lens ${lens}`)
    }
  })

  it('takes a note on a step the payload reaches again, and refuses one anywhere else', () => {
    const noted = (again: Record<string, string>, payload: boolean) => {
      const folder = withRecord((r) =>
        r.claims.push(
          flowing({
            ...forked,
            lenses: [
              {
                name: 'round',
                steps: ['a', 'b', 'c', 'd'],
                ...(payload ? { payload: 'payloads/p.yaml' } : {}),
                again,
              },
            ],
          }),
        ),
      )
      const stages = ['a', 'b', 'd', 'a', 'c', 'd'].map((id) => `  - step: ${id}\n`).join('')
      return messages(rewrite(folder, 'f/payloads/p.yaml', `stages:\n${stages}`))
    }
    assert.deepEqual(noted({ a: 'Reads the answers this time.' }, true), [])
    const got = noted({ b: 'Only once.', a: 'Again.' }, true)
    assert.equal(got.length, 1)
    assert.match(
      at(got, 0),
      /lenses\[0\]\.again\.b: the payload of "round" reaches "b" once: a note is for a step its payload reaches again round a loop/,
    )
    assert.match(
      at(noted({ a: 'Again.' }, false), 0),
      /lenses\[0\]\.again: the lens "round" has no payload/,
    )
  })
})
