import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { hunksOf } from '../src/git/hunks.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { readEmbedded } from '../src/record/embed.ts'
import { termsOf } from '@tiniestfox/kit/glossary'
import { loadRecord } from '../src/record/load.ts'
import type { BodyBlock, FlowView, OutlineNode, View } from '../src/view/model.ts'
import { buildView, FEW_PAGES, fileTree, lensPasses } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseClaim } from './support.ts'
import {
  at,
  FIXTURE_78,
  FIXTURE_DECISION,
  FIXTURE_GALLERY,
  FIXTURE_INVENTED,
  fixtureRepo,
  minimalRecord,
  page,
  topPage,
  tmpDir,
  writeRecord,
  ZERO_SHA,
  flat,
} from './support.ts'

const viewOf = (file: string): View => {
  const loaded = loadRecord(file)
  assert.ok(loaded.ok)
  const tables = Object.fromEntries(loaded.tables)
  const data = Object.fromEntries(loaded.data)
  return buildView(loaded.record, null, Object.fromEntries(loaded.payloads), undefined, {
    tables,
    data,
  })
}

const view78 = () => viewOf(FIXTURE_78)
const invented = () => viewOf(FIXTURE_INVENTED)

const TITLE_78 = "Open each step's prompt on its own instruction, not the trak's opening message"

/** The flow on a page, or a failure when it has none. */
function flowOn(view: View, id: string): FlowView {
  const block = page(view, id).body.find((b) => b.kind === 'flow')
  assert.ok(block?.kind === 'flow', `no flow on ${id}`)
  return block.flow
}

/** A block's kind, and a figure's type: `markdown`, `flow`, `table`. */
const kindOf = (b: BodyBlock): string => (b.kind === 'figure' ? b.figure.type : b.kind)

/** A chain `l1 > l2 > … > l<depth>`, each the only supporting claim of the one before. */
function chain(depth: number, n = 1): LooseClaim {
  return {
    id: `l${n}`,
    title: `Level ${n}`,
    line: `Why level ${n}.`,
    ...(n < depth ? { claims: [chain(depth, n + 1)] } : {}),
  }
}

/** What `read` prints, laid flat: see `flat`. */
const read = (view: View): string => flat(renderText(view))

describe('the fixtures', () => {
  // Captured from each fixture's single YAML file before it became a folder; #78's three
  // bold Before./After. pairs have since moved into `shift` figures. The gallery and
  // decision fixtures were written as folders.
  it('read the same as a folder as they did as one YAML file', () => {
    for (const folder of [FIXTURE_78, FIXTURE_INVENTED, FIXTURE_GALLERY, FIXTURE_DECISION]) {
      const golden = path.join(PKG_ROOT, 'test', 'read', `${path.basename(folder)}.txt`)
      assert.equal(renderText(viewOf(folder)), fs.readFileSync(golden, 'utf8'), folder)
    }
  })
})

describe('the view model', () => {
  it('builds the header from the record, linking the commits where a PR is on GitHub', () => {
    const repo = 'https://github.com/tiniest-fox/orkestra-ts/commit/'
    assert.deepEqual(view78().header, {
      slug: 'orkestra-ts-78',
      kind: 'diff',
      change: 'bug fix',
      base: {
        sha: '17fa58df4bba015d4eb5a03a710c8cb39464051a',
        short: '17fa58d',
        url: `${repo}17fa58df4bba015d4eb5a03a710c8cb39464051a`,
      },
      head: {
        sha: '291b2ffe9919e661da2b06ae1240ef0555499e7d',
        short: '291b2ff',
        url: `${repo}291b2ffe9919e661da2b06ae1240ef0555499e7d`,
      },
      prs: [{ url: 'https://github.com/tiniest-fox/orkestra-ts/pull/78', label: '#78' }],
      motivation:
        'In quiet-emerald-capybara the trak opened on a question, and the ui-prototype step answered the question instead of doing its own job.',
      before:
        "A step's prompt opened on the trak's opening message; its instruction sat about 1,900 words down.",
      after:
        "A step's prompt opens on `# This step` and its instruction; the opening message follows as where the work started.",
    })
    const header = invented().header
    assert.ok(header !== null)
    assert.equal(header.change, null)
    assert.deepEqual(
      header.prs.map((p) => p.label),
      ['#91', '#93'],
    )
    assert.equal(header.head.url, null)
  })

  it('keeps a diff record’s why, before and after with no pull request', () => {
    const loaded = loadRecord(writeRecord(tmpDir('no-pr'), { ...minimalRecord(ZERO_SHA), prs: [] }))
    assert.ok(loaded.ok)
    const header = buildView(loaded.record, null, {}).header
    assert.ok(header !== null)
    assert.deepEqual(
      [header.kind, header.prs, header.before, header.after, header.head.url],
      ['diff', [], 'How it was.', 'How it is.', null],
    )
  })

  it('heads a snapshot with its commit and its why alone', () => {
    const { base: _b, before: _be, after: _a, ...snapshot } = minimalRecord(ZERO_SHA)
    const loaded = loadRecord(writeRecord(tmpDir('snapshot'), snapshot))
    assert.ok(loaded.ok)
    const view = buildView(loaded.record, null, {})
    assert.deepEqual(view.header, {
      slug: 'r',
      kind: 'snapshot',
      change: null,
      base: null,
      head: {
        sha: ZERO_SHA,
        short: '0000000',
        url: `https://github.com/owner/repo/commit/${ZERO_SHA}`,
      },
      prs: [{ url: 'https://github.com/owner/repo/pull/1', label: '#1' }],
      motivation: 'Why it was made.',
      before: null,
      after: null,
    })
    const text = read(view)
    assert.ok(text.includes(`Kind           snapshot\nCommit         ${ZERO_SHA}\n`), text)
    assert.ok(text.includes('Why     Why it was made.\n'))
    assert.ok(!text.includes('Before'))
  })

  it('has no header for a page built before records had one, and still builds', () => {
    const loaded = loadRecord(writeRecord(tmpDir('old'), minimalRecord(ZERO_SHA)))
    assert.ok(loaded.ok)
    const { slug: _s, motivation: _m, before: _b, after: _a, ...old } = loaded.record
    // What `build` embedded before the header: the page reads it without the schema.
    const embedded = readEmbedded(JSON.parse(JSON.stringify({ record: old, hunks: [] })))
    assert.ok(embedded !== null)
    const view = buildView(embedded.record, embedded.hunks, embedded.payloads)
    assert.equal(view.header, null)
    // With no header the commit rides on the report's first line.
    assert.ok(read(view).includes(`walkdown · head ${ZERO_SHA}\n`))
  })

  it('draws #78’s top page as the headline shift, three rows that open pages and a leaf', () => {
    const top = at(view78().pages, 0)
    assert.equal(top.kind, 'top')
    assert.equal(top.address, 'orkestra-ts-78')
    assert.deepEqual(top.body.map(kindOf), ['shift'])
    const first = at(top.body, 0)
    assert.ok(
      first.kind === 'figure' &&
        first.figure.type === 'shift' &&
        first.figure.before.includes('about 1,900 words down'),
    )
    assert.equal(top.flowed, false)
    assert.deepEqual(
      top.rows.map((r) => r.opens),
      ['change-1', 'change-2', 'walkthrough', null],
    )
    assert.equal(at(top.rows, 3).id, 'i.client')
  })

  it('opens each change and the walkthrough on a Rail, with the surfaces claim outside it', () => {
    const view = view78()
    for (const [id, steps, outside] of [
      ['change-1', ['plan', 'step'], ['change-1.surfaces']],
      ['change-2', ['created', 'intent', 'names', 'names.break'], ['change-2.surfaces']],
      ['walkthrough', ['m.first', 'm.composer', 'm.later', 'm.words'], []],
    ] as const) {
      const flow = flowOn(view, id)
      assert.equal(flow.shape, 'rail', id)
      assert.deepEqual(
        flow.steps.map((s) => [s.id, s.n]),
        steps.map((s, i) => [s, i + 1]),
        id,
      )
      assert.deepEqual(
        page(view, id).rows.map((r) => r.id),
        outside,
        id,
      )
      assert.equal(page(view, id).flowed, true)
    }
    assert.deepEqual(page(view, 'walkthrough').body.map(kindOf), ['markdown', 'table', 'flow'])
  })

  it('keeps every block of #78 that has a page: four markdown, five tables, sixteen excerpts, four before-afters, three shifts, three flows', () => {
    const counts = new Map<string, number>()
    for (const p of view78().pages)
      for (const b of p.body) counts.set(kindOf(b), (counts.get(kindOf(b)) ?? 0) + 1)
    assert.deepEqual(Object.fromEntries(counts), {
      shift: 3,
      markdown: 4,
      table: 5,
      excerpt: 16,
      'before-after': 4,
      flow: 3,
    })
    // One page per claim that is not a leaf: the central claim and twenty-three below it.
    assert.equal(view78().pages.length, 24)
  })

  it('opens the surfaces claim on its exposes table and the change’s headline', () => {
    for (const id of ['change-1.surfaces', 'change-2.surfaces']) {
      const body = page(view78(), id).body
      assert.deepEqual(body.map(kindOf), ['table', 'shift'], id)
    }
    const names = at(page(view78(), 'names').body, 0)
    assert.ok(names.kind === 'figure' && names.figure.type === 'table')
    assert.equal(names.figure.caption, 'The headings, and which one each is not.')
  })

  it('puts a page under its parent in the claim tree, and carries the row that opens it', () => {
    const step = page(view78(), 'step')
    assert.equal(step.kind, 'claim')
    assert.equal(step.level, 2)
    assert.deepEqual(
      step.trail.map((l) => l.page),
      ['orkestra-ts-78', 'change-1'],
    )
    assert.equal(page(view78(), 'change-1').trail.at(-1)?.title, TITLE_78)
    assert.deepEqual(step.row?.claims, [
      { kind: 'tradeoff', count: 1 },
      { kind: 'open', count: 1 },
      { kind: 'risk', count: 1 },
      { kind: 'plain', count: 5 },
    ])
    assert.deepEqual(
      step.rows.map((r) => [r.id, r.claims.length, r.files]),
      [
        ['step.lead', 4, 2],
        ['step.notes', 1, 2],
        ['i.words', 0, 0],
      ],
    )
    assert.equal(at(view78().pages, 0).row, null)
  })

  it('walks prev and next through the flow’s steps, then the rows outside it', () => {
    const view = view78()
    assert.equal(page(view, 'plan').prev, null)
    assert.equal(page(view, 'step').next?.page, 'change-1.surfaces')
    assert.equal(page(view, 'change-1.surfaces').prev?.page, 'step')
    assert.equal(page(view, 'm.later').next?.page, 'm.words')
    assert.equal(page(view, 'm.words').next, null)
  })

  it('draws a typed claim as a row among its siblings, in the order written', () => {
    const lead = page(view78(), 'step.lead')
    assert.deepEqual(
      lead.rows.map((r) => [r.id, r.kind]),
      [
        ['d.order', 'tradeoff'],
        ['dr.title', null],
        ['o.lands', 'open'],
        ['w.shape', 'risk'],
      ],
    )
    const measured = page(view78(), 'm.words')
    assert.equal(measured.claimKind, 'measured')
    assert.equal(measured.row?.kind, 'measured')
  })

  it('shows a leaf’s markdown in place, and gives a leaf no page', () => {
    const view = view78()
    const leaf = at(page(view, 'step.lead').rows, 0)
    assert.equal(leaf.opens, null)
    assert.ok(
      leaf.shows?.startsWith('Move the instruction to line 1') === true,
      leaf.shows ?? 'null',
    )
    assert.ok(!view.pages.some((p) => p.id === 'd.order'))
    // One hunk or one supporting claim is enough to give a claim a page.
    const opens = page(view, 'step').rows.map((r) => [r.id, r.opens])
    assert.deepEqual(opens, [
      ['step.lead', 'step.lead'],
      ['step.notes', 'step.notes'],
      ['i.words', null],
    ])
    // A leaf of a title and a line has nothing to show.
    const inert = page(invented(), 'route.decide').rows.find((r) => r.id === 'd.skip')
    assert.deepEqual([inert?.opens, inert?.shows], [null, null])
  })

  it('draws a claim with no line as its title alone: a typed row that opens nothing', () => {
    const view = viewOf(
      writeRecord(tmpDir('bare'), {
        ...minimalRecord(ZERO_SHA),
        claims: [
          { id: 'bare', kind: 'risk', title: 'A title alone' },
          { id: 'said', title: 'Said more', body: ['Shown in place.'] },
        ],
      }),
    )
    const [bare, said] = topPage(view).rows
    assert.deepEqual([bare?.line, bare?.kind, bare?.opens, bare?.shows], [null, 'risk', null, null])
    assert.deepEqual([said?.line, said?.shows], [null, 'Shown in place.'])
    const text = read(view)
    assert.ok(text.includes('\n  · ▲ RISK · bare  A title alone\n'), text)
    assert.ok(text.includes('\n  · said  Said more  ⌄ shows in place\n'), text)
  })

  it('gives a page to every claim below the central one that is not a leaf, at any depth', () => {
    const loaded = loadRecord(
      writeRecord(tmpDir('deep'), { ...minimalRecord(ZERO_SHA), claims: [chain(7)] }),
    )
    assert.ok(loaded.ok)
    const view = buildView(loaded.record, null, Object.fromEntries(loaded.payloads))
    assert.deepEqual(
      view.pages.map((p) => [p.id, p.level, p.trail.at(-1)?.page ?? null]),
      [
        ['r', 0, null],
        ['l1', 1, 'r'],
        ['l2', 2, 'l1'],
        ['l3', 3, 'l2'],
        ['l4', 4, 'l3'],
        ['l5', 5, 'l4'],
        ['l6', 6, 'l5'],
      ],
    )
    assert.equal(at(page(view, 'l6').rows, 0).opens, null)
  })

  it('folds code by file with counts over the lines shown, numbered per column', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(
      writeRecord(tmpDir('files'), {
        ...minimalRecord(commit),
        claims: [
          { id: 'x', title: 'X', line: 'x', code: ['a.txt#2:3-5', 'new.txt#1', 'a.txt#9'] },
          { id: 'y', title: 'Y', line: 'y', code: ['a.txt#1'] },
        ],
      }),
    )
    assert.ok(loaded.ok)
    const view = buildView(
      loaded.record,
      hunksOf(repo, commit).hunks,
      Object.fromEntries(loaded.payloads),
    )
    const x = page(view, 'x')
    assert.deepEqual(
      x.files.map((f) => [f.path, f.counts]),
      [
        ['a.txt', { added: 1, removed: 1 }],
        ['new.txt', { added: 2, removed: 0 }],
      ],
    )
    assert.equal(x.row?.files, 2)
    const [sliced, missing] = at(x.files, 0).hunks
    assert.equal(missing?.state, 'missing')
    assert.ok(sliced?.state === 'read')
    assert.deepEqual(
      sliced.runs.flat().map((l) => [l.kind, l.old, l.new]),
      [
        ['context', 30, 30],
        ['removed', 31, null],
        ['added', null, 31],
      ],
    )
    const whole = at(page(view, 'y').files, 0).hunks[0]
    assert.ok(whole?.state === 'read')
    assert.deepEqual(
      whole.runs.flat().map((l) => [l.old, l.new]),
      [
        [2, 2],
        [3, 3],
        [4, 4],
        [5, null],
        [null, 5],
        [6, 6],
        [7, 7],
        [8, 8],
      ],
    )
    const bare = buildView(loaded.record, null, Object.fromEntries(loaded.payloads))
    assert.deepEqual(page(bare, 'x').files.at(0), {
      path: 'a.txt',
      counts: undefined,
      hunks: [
        { state: 'unread', ref: 'a.txt#2:3-5' },
        { state: 'unread', ref: 'a.txt#9' },
      ],
    })
  })
})

describe('the view model, on a branching flow', () => {
  it('puts steps in reading order by rank, the branch that ends soonest first, and numbers them', () => {
    const flow = flowOn(invented(), 'route')
    assert.equal(flow.shape, 'split')
    // `questions` only loops back, so its branch never ends and is read after the others.
    assert.deepEqual(
      flow.steps.map((s) => [s.n, s.id, s.rank]),
      [
        [1, 'route.turn', 0],
        [2, 'route.parse', 1],
        [3, 'route.artifact', 2],
        [4, 'route.stuck', 2],
        [5, 'route.questions', 2],
        [6, 'route.decide', 3],
        [7, 'route.answer', 3],
        [8, 'route.gate', 4],
        [9, 'route.next', 5],
      ],
    )
  })

  it('reads an outcome a fork reaches at once before the branch that goes on', () => {
    const view = viewOf(
      writeRecord(tmpDir('soonest'), {
        ...minimalRecord(ZERO_SHA),
        body: [
          {
            type: 'flow',
            steps: ['a', { label: 'q1' }, { label: 'q2' }, { label: 'out1' }, { label: 'out2' }],
            hops: [
              { from: 'a', to: 'q1' },
              { from: 'q1', to: 'q2', label: 'no' },
              { from: 'q1', to: 'out1', label: 'yes' },
              { from: 'q2', to: 'out2' },
            ],
          },
        ],
        claims: [...minimalRecord(ZERO_SHA).claims, { id: 'a', title: 'A', line: 'A.' }],
      }),
    )
    const block = topPage(view).body.find((b) => b.kind === 'flow')
    assert.ok(block?.kind === 'flow')
    assert.deepEqual(
      block.flow.steps.map((s) => s.id),
      ['a', 'q1', 'out1', 'q2', 'out2'],
    )
  })

  it('marks the hop back to an earlier step as a loop, and gives the steps no hops', () => {
    const flow = flowOn(invented(), 'route')
    assert.deepEqual(
      flow.hops.filter((h) => h.back).map((h) => [h.from, h.to, h.label]),
      [['route.answer', 'route.turn', 'next turn']],
    )
    // Hop labels are the map's: a step carries neither its hops out nor the branch into it.
    for (const s of flow.steps) assert.ok(!('next' in s) && !('branch' in s), s.id)
  })

  it('reads a looping lens as one list: steps it reaches again are back-lines, with notes', () => {
    const flow = flowOn(invented(), 'route')
    const questions = flow.lenses.find((l) => l.name === 'questions')
    assert.ok(questions !== undefined)
    const runs = lensPasses(flow, questions)
    // The first run is only what it reaches: `route.artifact` waits for the second.
    assert.deepEqual(
      runs.map((r) => r.steps.map((x) => [x.step.id, x.again])),
      [
        [
          ['route.turn', false],
          ['route.parse', false],
          ['route.questions', false],
          ['route.answer', false],
        ],
        [
          ['route.turn', true],
          ['route.parse', true],
          ['route.artifact', false],
          ['route.gate', false],
          ['route.next', false],
        ],
      ],
    )
    assert.equal(
      questions.again.get('route.turn'),
      'Resumes `s-41a` with the two answers as its prompt, instead of starting a session.',
    )
    // A lens that never loops is one run of every step it lights, none of them again.
    const artifact = flow.lenses.find((l) => l.name === 'artifact')
    assert.ok(artifact !== undefined)
    const one = lensPasses(flow, artifact)
    assert.equal(one.length, 1)
    assert.deepEqual(
      one[0]?.steps.filter((x) => x.again),
      [],
    )
  })

  it('draws a fork that joins again as Split, with the claim outside it after', () => {
    const view = invented()
    const gate = flowOn(view, 'route.gate')
    assert.equal(gate.shape, 'split')
    assert.deepEqual(
      gate.steps.map((s) => [s.id, s.n]),
      [
        ['the filed document', null],
        ['gate.checks', 1],
        ['gate.approve', 2],
        ['gate.back', 3],
        ['gate.close', 4],
      ],
    )
    assert.equal(gate.numbered, 4)
    assert.deepEqual(
      page(view, 'route.gate').rows.map((r) => r.id),
      ['gate.audit', 'dr.gate'],
    )
  })

  it('walks prev and next in reading order, past the loop and the leaves, then through the rows outside', () => {
    const view = invented()
    assert.equal(page(view, 'route.answer').prev?.page, 'route.decide')
    assert.equal(page(view, 'route.answer').next?.page, 'route.gate')
    assert.equal(page(view, 'route.gate').next?.page, 'route.log')
    assert.equal(page(view, 'route.log').next, null)
  })
})

/** A hop out of a fan's start, `v = 1`. */
const out = (to: string, label?: string) => ({
  from: 'v = 1',
  to,
  ...(label === undefined ? {} : { label }),
})

describe('the view model, on a fan and label steps', () => {
  it('draws a start with a hop to every other step as a fan, readers in the order written', () => {
    const fan = flowOn(invented(), 'readers')
    assert.equal(fan.shape, 'fan')
    assert.deepEqual(
      fan.steps.map((s) => s.id),
      ["envelope.type = 'stuck'", 'readers.hold', 'readers.view', 'readers.notify', 'readers.log'],
    )
    assert.deepEqual(fan.steps[0]?.label, {
      text: "envelope.type = 'stuck'",
      where: 'src/envelope.ts:40',
      claim: null,
      opens: null,
    })
    assert.equal(fan.steps.find((s) => s.id === 'readers.notify')?.row?.kind, 'breaking')
  })

  it('keeps a flow a map when a hop into a reader is labelled or a reader goes further', () => {
    const shape = (hops: { from: string; to: string; label?: string }[]) => {
      const folder = writeRecord(tmpDir('fan'), {
        ...minimalRecord(ZERO_SHA),
        claims: [
          {
            id: 'f',
            title: 'F',
            line: 'F.',
            body: [{ type: 'flow', steps: [{ label: 'v = 1' }, 'a', 'b'], hops }],
            claims: ['a', 'b'].map((id) => ({ id, title: id, line: id })),
          },
        ],
      })
      return flowOn(viewOf(folder), 'f').shape
    }
    assert.equal(shape([out('a'), out('b')]), 'fan')
    assert.equal(shape([out('a', 'yes'), out('b')]), 'split')
    assert.equal(shape([out('a'), out('b'), { from: 'a', to: 'b' }]), 'split')
    assert.equal(shape([out('a'), { from: 'a', to: 'b' }]), 'rail')
  })

  it('puts a label’s claim in the flow, in reading order, and opens it from the label', () => {
    const view = invented()
    const flow = flowOn(view, 'envelope')
    assert.equal(flow.shape, 'rail')
    assert.deepEqual(flow.steps[0]?.label, {
      text: 'the agent’s output',
      where: null,
      claim: 'envelope.read',
      opens: 'envelope.read',
    })
    assert.deepEqual(
      flow.steps.map((s) => s.n),
      [null, 1],
    )
    assert.deepEqual(page(view, 'envelope').rows, [])
    assert.equal(page(view, 'envelope.read').row?.id, 'envelope.read')
  })
})

describe('the view model, on spans', () => {
  it('gives each span its steps in reading order and its depth, outermost first', () => {
    const flow = flowOn(invented(), 'route.answer')
    assert.deepEqual(
      flow.spans.map((sp) => [sp.name, sp.line, sp.depth, sp.steps.length]),
      [
        ['the answer', 'written, then taken up by the next turn', 0, 3],
        ['one transaction', 'both or neither', 1, 2],
      ],
    )
    assert.deepEqual(flow.spans[1]?.steps, ['w.record', 'w.queue'])
  })

  it('draws a fan with spans as Split, and makes the first of two spans over the same steps the outer', () => {
    const folder = writeRecord(tmpDir('spans'), {
      ...minimalRecord(ZERO_SHA),
      claims: [
        {
          id: 'f',
          title: 'F',
          line: 'F.',
          body: [
            {
              type: 'flow',
              steps: [{ label: 'v = 1' }, 'a', 'b'],
              hops: [out('a'), out('b')],
              spans: [
                { name: 'second', steps: ['b', 'a'] },
                { name: 'first', steps: ['a', 'b'] },
              ],
            },
          ],
          claims: ['a', 'b'].map((id) => ({ id, title: id, line: id })),
        },
      ],
    })
    const flow = flowOn(viewOf(folder), 'f')
    assert.equal(flow.shape, 'split')
    assert.deepEqual(
      flow.spans.map((sp) => [sp.name, sp.depth, sp.steps]),
      [
        ['second', 0, ['a', 'b']],
        ['first', 1, ['a', 'b']],
      ],
    )
  })
})

/** An outline as lines, `depth:page`, with a section as `depth:— heading` before its node. */
const outlineLines = (n: OutlineNode, depth = 0): string[] => [
  ...(n.section === null ? [] : [`${depth}:— ${n.section}`]),
  `${depth}:${n.page}`,
  ...n.children.flatMap((c) => outlineLines(c, depth + 1)),
]

const outlinePages = (n: OutlineNode): string[] => [n.page, ...n.children.flatMap(outlinePages)]

describe('the outline, sections and context', () => {
  it('builds the outline from the pages alone, leaves out, the top page’s sections among them', () => {
    assert.deepEqual(outlineLines(invented().outline), [
      '0:orkestra-ts-91',
      '1:envelope',
      '2:envelope.read',
      '1:route',
      '2:route.turn',
      '2:route.decide',
      '2:route.answer',
      '2:route.gate',
      '2:route.log',
      // `stored`, the first row under it, is a leaf; the heading labels the next with a page.
      '1:— What stays and what breaks',
      '1:readers',
    ])
    const pages = new Set(invented().pages.map((p) => p.id))
    assert.deepEqual(new Set(outlinePages(invented().outline)), pages)
  })

  it('stands the outline beside the page only past a few pages', () => {
    // #91 has eight pages under its top page, #78 nineteen.
    assert.equal(invented().pages.length - 1 <= FEW_PAGES, true)
    assert.equal(invented().outlineStands, false)
    assert.equal(view78().pages.length - 1 > FEW_PAGES, true)
    assert.equal(view78().outlineStands, true)
  })

  it('heads a page’s rows by its sections, and carries where each claim runs', () => {
    const view = invented()
    assert.deepEqual(topPage(view).sections, [
      { heading: 'What stays and what breaks', first: 'stored' },
    ])
    const route = page(view, 'route')
    assert.deepEqual(route.sections, [{ heading: 'On every hop', first: 'route.log' }])
    assert.deepEqual(route.context, [
      'a step finishing a turn',
      'choosing where the step goes next',
    ])
    assert.deepEqual(at(topPage(view).rows, 1).context, route.context)
    assert.deepEqual(topPage(view).context, ['a step finishing a turn'])
    assert.deepEqual(page(view, 'envelope').context, [])
  })

  it('heads the first row of a section, past the flow steps listed under it', () => {
    const folder = writeRecord(tmpDir('sections'), {
      ...minimalRecord(ZERO_SHA),
      claims: [
        {
          id: 'f',
          title: 'A flow',
          line: 'Steps.',
          body: [{ type: 'flow', steps: ['a', 'b'] }],
          sections: [{ heading: 'Outside', at: 1 }],
          claims: ['a', 'b', 'c'].map((id) => ({ id, title: id, line: id })),
        },
      ],
    })
    const f = page(viewOf(folder), 'f')
    assert.deepEqual(
      f.rows.map((r) => r.id),
      ['c'],
    )
    assert.deepEqual(f.sections, [{ heading: 'Outside', first: 'c' }])
  })
})

describe('read', () => {
  it('prints the header on the top page: the slug over the title, the facts and rows under its line', () => {
    const text = read(view78())
    assert.ok(
      text.includes(
        `TOP PAGE orkestra-ts-78  ·  [orkestra-ts-78] · level 0\norkestra-ts-78\n${TITLE_78}\n`,
      ),
      text,
    )
    assert.ok(
      text.includes(
        '\n\nKind           diff\nChange         bug fix\nCommits        17fa58df4bba015d4eb5a03a710c8cb39464051a..291b2ffe9919e661da2b06ae1240ef0555499e7d\nPull requests  #78 <https://github.com/tiniest-fox/orkestra-ts/pull/78>\n\nWhy     In quiet-emerald-capybara',
      ),
      text,
    )
    assert.ok(text.includes('\nBefore  A step'))
    assert.ok(text.includes('\nAfter   A step'))
    // The commit is printed once, in the header, not again over the questions.
    assert.ok(!text.includes('\ncommit 291b2ff'))
  })

  it('opens a span before its first step, bars every line inside it, and closes it after its last', () => {
    const text = read(invented())
    assert.ok(
      text.includes(
        '  START → step 1\n  ┌ span the answer · written, then taken up by the next turn\n  │ ┌ span one transaction · both or neither\n  │ │ Step 1 of 3  w.record  ',
      ),
      text,
    )
    assert.ok(text.includes('  │ └ end of one transaction\n  │ Step 3 of 3  w.resume'))
    assert.ok(text.includes('  │   → END\n  └ end of the answer\n'))
    // A blank line of a leaf's markdown inside a box keeps its bar and no trailing space.
    assert.ok(text.includes('\n  │ │\n  │ │       **What it costs.**'))
  })

  it('prints every page with its level, its neighbours and its trail down the claim tree', () => {
    const text = read(view78())
    const headers = text.split('\n').filter((l) => /^(TOP PAGE|PAGE|GLOSSARY|FILES) /.test(l))
    assert.equal(at(headers, 0), 'TOP PAGE orkestra-ts-78  ·  [orkestra-ts-78] · level 0')
    assert.ok(
      text.includes(
        'PAGE intent  ·  [intent] · level 2 · ← previous [created] · next → [names]\ntrail: orkestra-ts-78 › change-2 › intent\n',
      ),
    )
    // 24 claim pages, then the files page: #78 has no glossary.
    assert.equal(headers.length, 25)
    assert.equal(
      headers.at(-1),
      'FILES  ·  [files] · 10 files · only the files the record’s hunk ids name: pass --repo for every file the commit changed',
    )
    assert.ok(
      text.includes('QUESTIONS  ·  what this record promised to answer · never on the page'),
    )
    for (const gone of ['Stage ', 'What it exposes', 'Figure\n'])
      assert.ok(!text.includes(gone), gone)
  })

  it('prints the top page’s markdown, then its rows, with a leaf’s markdown under its row', () => {
    const text = read(view78())
    const top = text.slice(0, text.indexOf('\nPAGE '))
    assert.ok(top.includes("Shift\n  before\n    A step's prompt opened on `# The request`"), top)
    assert.ok(!text.includes('**Before.**') && !text.includes('**After.**'))
    assert.ok(top.includes('Claims · 4\n  · change-1  The step prompt opens'), top)
    assert.ok(
      top.includes(
        '  · i.client  The client is unchanged — Nothing in this change reaches the UI.  ⌄ shows in place\n        It already draws',
      ),
      top,
    )
  })

  it('prints a Rail flow’s steps, and the claim outside it', () => {
    const text = read(view78())
    assert.ok(
      text.includes(
        'Flow · 2 steps · a straight line, drawn as Rail\n  START → step 1\n  Step 1 of 2  plan  The instruction is written into the plan',
      ),
      text,
    )
    assert.ok(
      text.includes('(⇄ 1 tradeoff · ○ 1 open · ▲ 1 risk · 5 plain claims)  → opens [step]'),
    )
    assert.ok(text.includes('Not in the flow · 1\n  · change-1.surfaces  '))
    assert.ok(
      text.includes(
        'Table\n  | heading | where | what it holds | not to be confused with |\n  |---|---|---|---|\n',
      ),
    )
    assert.ok(
      text.includes(
        'Before and after\n  how: Template text laid around the captured values; the middle of the before is elided.\n  before · step prompt for entry 4, rendered from step.md at the parent commit\n    # The request\n',
      ),
    )
  })

  it('prints a fan’s start and its readers, unnumbered, and a label step', () => {
    const text = read(invented())
    assert.ok(
      text.includes(
        "Flow · a fan from one step to 4 readers · 2 lenses, drawn as Fan\n  Lens every reader (picked on open) · readers readers.hold, readers.view, readers.notify, readers.log · END at the foot of the stem\n  Lens what broke · readers readers.notify · END at the foot of the stem\n  From  envelope.type = 'stuck' · src/envelope.ts:40\n  · readers.hold  The hold stops the trak",
      ),
      text,
    )
    assert.ok(text.includes('  · ✕ BREAKING · readers.notify  The notifier'))
    assert.ok(
      text.includes(
        'Flow · 1 step · 1 label · a straight line, drawn as Rail\n  START → the agent’s output\n  Label  the agent’s output  → opens [envelope.read]\n  Step 1 of 1  envelope.none',
      ),
    )
    assert.ok(text.includes('  Label  the filed document\n  Step 1 of 4  gate.checks'), text)
  })

  it('prints a Split flow’s order, then its hops and labels as the map draws them', () => {
    const text = read(invented())
    assert.ok(text.includes('Flow · 9 steps · 1 span · 3 lenses · branching, drawn as Split'))
    // The steps carry no hops and no branch: those are the map's.
    assert.ok(text.includes('  │ Step 2 of 9  route.parse  The envelope is checked'))
    assert.ok(text.includes('  Step 5 of 9  route.questions  Questions stop'))
    assert.ok(!text.includes('via questions') && !text.includes('back to step'))
    assert.ok(
      text.includes(
        '  Map · its hops\n    step 1 → step 2\n    step 2 → step 3  artifact\n    step 2 → step 5  questions\n',
      ),
      text,
    )
    assert.ok(text.includes('    step 7 ↺ step 1  next turn\n'))
    assert.ok(text.includes('    step 6 → step 8  skip\n'))
    assert.ok(text.includes('Not in the flow · 2\n── On every hop\n  · route.log  '))
  })

  it('prints a looping lens’s payload as one list, a step reached again a back-line with its note', () => {
    const text = read(invented())
    const questions = text.slice(text.indexOf('Payload · lens questions'))
    const lines = questions.split('\n').filter((l) => /^ {2}(Step|START|END|OUT)/.test(l))
    assert.deepEqual(lines.slice(0, 11), [
      '  START',
      '  Step 1  route.turn',
      '  Step 2  route.parse',
      '  Step 5  route.questions',
      '  Step 7  route.answer',
      '  Step 1  route.turn  ↑',
      '  Step 2  route.parse  ↑',
      '  Step 3  route.artifact',
      '  Step 8  route.gate',
      '  Step 9  route.next',
      '  END',
    ])
    assert.ok(
      questions.includes(
        '  Step 1  route.turn  ↑\n    note: Resumes `s-41a` with the two answers as its prompt, instead of starting a session.\n    payload · after step 1 · `resumed`\n',
      ),
    )
    // No pass is named anywhere.
    assert.ok(!/pass \d/.test(text) && !text.includes('passes'))
  })

  it('prints a typed claim’s kind on its row and over its page', () => {
    const text = read(view78())
    assert.ok(
      text.includes(
        '  · ○ OPEN · o.lands  Whether a late step now stops re-answering the opening message — ',
      ),
    )
    assert.ok(text.includes('  Step 4 of 4  ✕ BREAKING · names.break  Anything that reads'))
    assert.ok(
      text.includes(
        '[m.later] · level 2 · ← previous [m.composer] · next → [m.words]\ntrail: orkestra-ts-78 › walkthrough › m.later\n',
      ),
      text,
    )
    assert.ok(text.includes('\n≡ MEASURED\nThe instruction moved to word 1 in all three prompts\n'))
  })

  it('prints a list in a line, a caption, a `how` or a cell as its source, hung under its lead', () => {
    const folder = writeRecord(tmpDir('lists'), {
      ...minimalRecord(ZERO_SHA),
      claims: [
        {
          id: 'l',
          title: 'Lists',
          line: 'Two readers:\n\n- `a`\n- `b`\n',
          body: [
            {
              type: 'table',
              columns: ['input', 'outcome'],
              rows: [['`x`', '- saved\n- logged']],
              caption: 'Both:\n\n- one\n- two',
            },
            {
              type: 'excerpt',
              src: 'captured',
              where: 'log',
              text: 'x',
              how: 'From:\n\n- a run',
            },
          ],
          claims: [{ id: 'l.a', title: 'A', line: 'First:\n\n- one\n- two', body: ['A.'] }],
        },
      ],
    })
    const text = read(viewOf(folder))
    assert.ok(text.includes('\nLists\nTwo readers:\n\n- `a`\n- `b`\n'), text)
    assert.ok(text.includes('  | `x` | - saved<br>- logged |\n  Both:\n\n  - one\n  - two\n'), text)
    assert.ok(text.includes('  how: From:\n\n       - a run\n'), text)
    assert.ok(text.includes('  · l.a  A  ⌄ shows in place\n    — First:\n\n      - one\n'), text)
    // The row keeps its evidence and its click on its own line, above the line it hangs.
    assert.ok(text.includes('  · l  Lists  (1 plain claim)  → opens [l]\n    — Two readers:\n'))
  })

  it('prints a reference as its words and the page a click on it opens', () => {
    const record = minimalRecord(ZERO_SHA)
    const folder = writeRecord(tmpDir('refs'), {
      ...record,
      line: 'Starts at [the first claim](#one).',
      claims: [
        {
          id: 'one',
          title: 'Claim one',
          line: 'Beside [the risk](#one.r) and [the top](#r).',
          body: [
            'Across to [step b](#two.a), not `[code](#two)`; [gone](#gone) opens nothing.',
            { type: 'table', columns: ['a'], rows: [['[two](#two)']] },
          ],
          claims: [{ id: 'one.r', kind: 'risk', title: 'A risk', line: 'Where.', body: ['How.'] }],
        },
        ...record.claims.slice(1),
      ],
    })
    const text = read(viewOf(folder))
    assert.ok(text.includes('\nStarts at the first claim [→ one].\n'), text)
    // A leaf has no page, so a reference to it opens the page its row is on.
    assert.ok(text.includes('Beside the risk [→ one] and the top [→ r].'), text)
    assert.ok(
      text.includes('Across to step b [→ two.a], not `[code](#two)`; gone opens nothing.'),
      text,
    )
    assert.ok(text.includes('  | two [→ two] |'), text)
    // What the page's card says about a reference before it is opened.
    assert.deepEqual(viewOf(folder).refs.get('one.r'), {
      page: 'one',
      kind: 'risk',
      title: 'A risk',
      line: 'Where.',
    })
  })

  it('prints folded files by id without a repository, and their counts and numbered lines with one', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(writeRecord(tmpDir('read'), minimalRecord(commit)))
    assert.ok(loaded.ok)
    const bare = read(buildView(loaded.record, null, Object.fromEntries(loaded.payloads)))
    assert.ok(bare.includes('Files · 1, folded\n  a.txt\n    a.txt#2:1-3\n'), bare)
    const withCode = read(
      buildView(loaded.record, hunksOf(repo, commit).hunks, Object.fromEntries(loaded.payloads)),
    )
    assert.ok(
      withCode.includes(
        'Files · 1, folded\n  a.txt  +1 −1\n    a.txt#1  @@ -2,7 +2,7 @@ a line 1\n      2 2   a line 2\n',
      ),
      withCode,
    )
    assert.ok(withCode.includes('      5    -a line 5\n        5  +a line 5 changed\n'), withCode)
    assert.match(
      withCode,
      /^ {4}a\.txt#2:1-3 {2}@@ -28,7 \+28,7 @@.*\n {6}28 28 {2} a line 28\n {6}29 29 {2} a line 29\n {6}30 30 {2} a line 30\n/m,
    )
  })
})

describe('the glossary and the files', () => {
  it('matches a term in any case, as a whole word, the longest first, and a code span only whole', () => {
    const terms = termsOf([
      { term: 'key' },
      { term: 'storage key', aliases: ['raw_key'] },
      { term: 'source sync' },
    ])
    const found = (text: string) =>
      terms.find(text).map((h) => [text.slice(h.index, h.index + h.length), h.entry])
    assert.deepEqual(found('A Storage Key, a key, keys and a monkey.'), [
      ['Storage Key', 1],
      ['key', 0],
    ])
    assert.deepEqual(found('On source\nsync, raw_key.'), [
      ['source\nsync', 2],
      ['raw_key', 1],
    ])
    assert.equal(terms.whole('raw_key'), 1)
    assert.equal(terms.whole('raw_key = nil'), null)
  })

  it('lists each term with the claims whose prose uses it, never in code or a link’s words', () => {
    const loaded = loadRecord(FIXTURE_INVENTED)
    assert.ok(loaded.ok)
    const view = buildView(loaded.record, null, Object.fromEntries(loaded.payloads))
    const term = (word: string) => view.glossary.find((t) => t.term === word)
    // `TurnFinished` is a code span whose whole text is the term; the one claim holding it.
    assert.deepEqual(
      term('TurnFinished')?.usedIn.map((l) => l.page),
      ['stored'],
    )
    assert.deepEqual(term('hold')?.usedIn, [
      {
        page: 'route',
        title: 'The envelope routes the step: to the gate, to a person, or to a hold',
      },
      { page: 'readers', title: 'Four things read a `stuck` envelope, and one of them breaks' },
      { page: 'readers.hold', title: 'The hold stops the trak' },
    ])
    assert.deepEqual(term('finishing gate')?.aliases, ['gate'])
  })

  it('lists every file the commit changed, a file no claim shows untagged, folded as `tree` folds it', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(writeRecord(tmpDir('files'), minimalRecord(commit)))
    assert.ok(loaded.ok)
    const hunks = hunksOf(repo, commit).hunks
    const all = buildView(loaded.record, hunks, {}).files
    assert.equal(all.complete, true)
    assert.deepEqual(all.files, [
      { path: 'a.txt', claims: ['one.a', 'two.a'] },
      { path: 'gone.txt', claims: [] },
      { path: 'new.txt', claims: [] },
      { path: 'src/b.txt', claims: [] },
    ])
    // A built page's hunks are only the named ones; the files it embeds are all of them.
    const named = buildView(
      loaded.record,
      hunks.filter((h) => h.file === 'a.txt'),
      {},
      ['a.txt', 'src/b.txt'],
    ).files
    assert.deepEqual(
      named.files.map((f) => f.path),
      ['a.txt', 'src/b.txt'],
    )
    const bare = buildView(loaded.record, null, {}).files
    assert.equal(bare.complete, false)
    assert.deepEqual(
      bare.files.map((f) => f.path),
      ['a.txt'],
    )
    const tree = fileTree([
      { path: 'app/controllers/admin/a.rb', claims: [] },
      { path: 'app/models/b.rb', claims: [] },
      { path: 'c.md', claims: [] },
    ])
    assert.deepEqual(
      tree.dirs.map((d) => [d.name, d.dirs.map((x) => x.name)]),
      [['app', ['controllers/admin', 'models']]],
    )
    assert.deepEqual(
      tree.files.map((f) => f.name),
      ['c.md'],
    )
  })

  it('prints the glossary and the files last, and lists both in the outline', () => {
    const { repo, commit } = fixtureRepo()
    const loaded = loadRecord(writeRecord(tmpDir('files'), minimalRecord(commit)))
    assert.ok(loaded.ok)
    const text = read(buildView(loaded.record, hunksOf(repo, commit).hunks, {}))
    assert.ok(text.includes('  two\n    two.a\n────\nfiles · 4\n'), text)
    assert.ok(
      text.endsWith(
        [
          'FILES  ·  [files] · 4 files · every file the commit changed',
          '⌂',
          '├── src/',
          '│   └── b.txt',
          '├── a.txt  → one.a, two.a',
          '├── gone.txt',
          '└── new.txt',
        ].join('\n'),
      ),
      text,
    )
  })
})
