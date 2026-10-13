import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after as afterAll, describe, it } from 'node:test'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord, codeOf } from '../src/cli/check.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { coverage } from '../src/record/coverage.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { GuideView, View } from '../src/view/model.ts'
import { buildView, fileFoot, guideWords, totalsWords } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { LooseClaim, LooseRecord } from './support.ts'
import {
  FIXTURE_GUIDE,
  FIXTURE_GUIDE_SNAPSHOT,
  fixtureRepo,
  minimalRecord,
  tmpDir,
  topPage,
  writeRecord,
} from './support.ts'

/*
 * The guide: a real change of this repository and a snapshot of it in the fixtures, read
 * against this checkout; what opens in place and what `check` refuses, in records written
 * here against the fixture repository, whose second commit adds, changes and deletes a file.
 */

const REPO = path.resolve(PKG_ROOT, '..', '..')

/** A record checked as `check --repo` checks it, and its view with the commit's code read. */
function readWith(folder: string, repo: string): { view: View; problems: string[] } {
  const checked = checkRecord(folder)
  assert.ok(checked.ok, checked.problems.map(formatProblem).join('\n'))
  const code = codeOf(repo, checked.record)
  const view = buildView(
    checked.record,
    [...code.hunks, ...code.sources],
    Object.fromEntries(checked.payloads),
  )
  return {
    view,
    problems: coverage(checked.record, checked.sources, code).map(formatProblem),
  }
}

function guideOf(view: View): GuideView {
  const guide = topPage(view).guide
  assert.ok(guide !== null, 'the top page has no guide')
  return guide
}

const fence = (yaml: string): string => `\`\`\`yaml guide\n${yaml}\n\`\`\``

/** A leaf with a line, so its row opens in place onto it. */
const leaf = (id: string, kind?: string): LooseClaim => ({
  id,
  ...(kind === undefined ? {} : { kind }),
  title: `Claim ${id}`,
  line: `Why ${id}.`,
})

/**
 * A change record over the fixture repository with one concept: a claim that opens in place,
 * one with a claim outside its figures, and every file of the diff, `new.txt` whole.
 */
function oneConcept(head: string, edit: (r: LooseRecord) => void = () => undefined): LooseRecord {
  const record: LooseRecord = {
    ...minimalRecord(head),
    claims: [
      leaf('whole', 'risk'),
      {
        id: 'c',
        title: 'The one concept',
        line: 'Everything the change does.',
        claims: [
          leaf('c.leaf'),
          {
            id: 'c.page',
            title: 'Has a claim of its own',
            line: 'So a page.',
            claims: [leaf('c.page.sub')],
          },
        ],
      },
    ],
    body: [
      fence(
        [
          'concepts:',
          '  - claim: c',
          '    files:',
          '      - path: a.txt',
          '        says: Two lines change.',
          '        lines: ["a.txt#1:4-5", "a.txt#2:4-5"]',
          '      - path: new.txt',
          '        says: New.',
          '      - path: gone.txt',
          '        says: Deleted.',
          '      - path: src/b.txt',
          '        says: One line more.',
        ].join('\n'),
      ),
    ],
  }
  edit(record)
  return record
}

function written(record: LooseRecord): string {
  return writeRecord(tmpDir('guide'), record)
}

describe('the guide fixtures', () => {
  for (const [name, folder] of [
    ['guide', FIXTURE_GUIDE],
    ['guide-snapshot', FIXTURE_GUIDE_SNAPSHOT],
  ] as const) {
    it(`${name} checks clean against this repository, and reads as its golden`, () => {
      const { view, problems } = readWith(folder, REPO)
      assert.deepEqual(problems, [])
      const golden = path.join(PKG_ROOT, 'test', 'read', `${name}.txt`)
      assert.equal(renderText(view), fs.readFileSync(golden, 'utf8'))
    })
  }

  it('prints every concept, file, sentence and chosen line in the page’s order', () => {
    const text = renderText(readWith(FIXTURE_GUIDE, REPO).view)
    const order = [
      'Guide · 6 concepts · 38 files · +276 −157',
      'Whole change · 2',
      'Tabs · Changes · 38 files, up on arrival · Ideas · 14',
      '14 new · 13 changed · 11 deleted',
      '01  s.append  One command adds a note · flow 1 · 3 files · +81',
      'note.ts  new  +25',
      'New. The `note` command; it reads its arguments itself and takes `-` for stdin.',
      'opens onto, whole, in a frame that scrolls',
      'all 25 changed lines shown',
      "20 + /** The take's latest run by number, from its `runs/` folders. */",
      '⋯ 1 line',
      '24 of 44 changed lines shown',
      '02  s.read  The loader reads them and refuses an edit · flow 2 · 4 files · +70 −4',
      '⋯ 73 lines',
      'notes.md  deleted  −15',
      'Ideas · 14, by kind, each tagged with where the guide lists it',
    ]
    let at = 0
    for (const line of order) {
      const found = text.indexOf(line, at)
      assert.ok(found >= 0, `"${line}" is missing, or out of the page's order`)
      at = found
    }
  })

  it('gives a concept and a claim opened in place no page, and points their addresses at the top page', () => {
    const { view } = readWith(FIXTURE_GUIDE, REPO)
    assert.deepEqual(
      view.pages.map((p) => p.id),
      ['guide', 'w.edit'],
    )
    assert.equal(view.refs.get('s.read')?.page, 'guide')
    assert.equal(view.refs.get('a.stamp')?.page, 'guide')
    assert.equal(view.refs.get('a.stamp.run')?.page, 'guide')
    assert.equal(view.refs.get('w.edit.clock')?.page, 'w.edit')
    assert.equal(view.outlineStands, true)
    assert.deepEqual(
      view.outline.children.map((n) => [n.page, n.concept]),
      [
        ['w.edit', false],
        ['s.append', true],
        ['s.read', true],
        ['s.page', true],
        ['s.moved', true],
        ['s.skill', true],
        ['s.tests', true],
      ],
    )
    // A file is shown by its concept on the files page, whichever lines the guide chose.
    assert.deepEqual(view.files.files.find((f) => f.path.endsWith('experiment/load.ts'))?.claims, [
      's.read',
      'r.order',
    ])
    // As a flow step, a concept scrolls: it opens no page.
    const flow = topPage(view).body.find((b) => b.kind === 'flow')
    assert.ok(flow?.kind === 'flow')
    assert.deepEqual(
      flow.flow.steps.map((s) => [s.row?.opens, s.row?.concept]),
      [
        [null, 1],
        [null, 2],
        [null, 3],
      ],
    )
  })

  it('draws a snapshot with no status, tally or count, under its own two labels', () => {
    const guide = guideOf(readWith(FIXTURE_GUIDE_SNAPSHOT, REPO).view)
    assert.deepEqual(guideWords(guide), { tab: 'Code', whole: 'Whole guide' })
    assert.equal(guide.diff, false)
    assert.equal(guide.tally, null)
    assert.equal(totalsWords(guide.totals), '4 files chosen · 82 of 1,076 lines')
    const all = guide.concepts.flatMap((c) => c.files)
    assert.deepEqual(
      all.map((f) => [f.status, f.counts]),
      all.map(() => [null, null]),
    )
    assert.deepEqual(
      guide.concepts.map((c) => c.counts),
      [null, null],
    )
    // Plain code: every line is the file's own, none added or removed.
    assert.ok(
      all.every((f) => (f.parts ?? []).every((p) => p.lines.every((l) => l.kind === 'context'))),
    )
    const whole = all.find((f) => f.path.endsWith('cli/note.ts'))
    assert.ok(whole !== undefined)
    assert.equal(whole.whole, true)
    assert.equal(fileFoot(whole, false), 'all 25 lines shown')
    const chosen = all.find((f) => f.path.endsWith('experiment/note.ts'))
    assert.ok(chosen !== undefined)
    assert.deepEqual(
      chosen.parts?.map((p) => p.gap),
      [null, 1],
    )
    assert.equal(fileFoot(chosen, false), '24 of 44 lines shown')
  })
})

/** A claim whose snippet draws `sub` beside its lines, and nothing else under it. */
const annotated = (sub: LooseClaim): LooseClaim => ({
  id: 'c.leaf',
  title: 'Annotated',
  line: 'Why.',
  claims: [sub],
  body: [{ type: 'snippet', code: ['a.txt#1'], annotations: [{ lines: 4, claim: sub.id }] }],
})

describe('a guide’s rows', () => {
  const { repo, commit } = fixtureRepo()

  it('opens a claim in place when nothing under it needs a page, and its page when something does', () => {
    const guide = guideOf(readWith(written(oneConcept(commit)), repo).view)
    const [inPlace, paged] = guide.concepts[0]?.rows ?? []
    assert.ok(inPlace !== undefined && paged !== undefined)
    assert.equal(inPlace.row.opens, null)
    assert.deepEqual(inPlace.opened, { body: [], files: [], figure: null })
    assert.equal(paged.row.opens, 'c.page')
    assert.equal(paged.opened, null)
    // The claim outside the concepts is the whole-change block's, and opens in place too.
    assert.deepEqual(
      guide.whole.map((g) => [g.row.id, g.row.kind, g.opened !== null]),
      [['whole', 'risk', true]],
    )
    // Every claim but the concept is among the ideas, a page claim's own claim included.
    assert.deepEqual(
      guide.ideas.map((i) => [i.row.id, i.concept, i.opened !== null]),
      [
        ['whole', null, true],
        ['c.leaf', 1, true],
        ['c.page', 1, false],
        ['c.page.sub', 1, true],
      ],
    )
  })

  it('gives a claim in a concept its own page under the concept, which is not a page', () => {
    const { view } = readWith(written(oneConcept(commit)), repo)
    assert.deepEqual(
      view.pages.map((p) => [p.id, p.level, p.trail.map((l) => l.page)]),
      [
        ['r', 0, []],
        ['c.page', 2, ['r', 'c']],
      ],
    )
    assert.deepEqual(topPage(view).rows, [])
    // One concept and one page: too few to stand an outline beside.
    assert.equal(view.outlineStands, false)
  })

  it('opens a claim whose figure draws its claims in place, and one drawing a claim with a page not', () => {
    const withSub = (sub: LooseClaim): GuideView =>
      guideOf(
        readWith(
          written(
            oneConcept(commit, (r) => {
              const concept = r.claims[1]
              if (concept !== undefined) concept.claims = [annotated(sub)]
            }),
          ),
          repo,
        ).view,
      )
    const drawn = withSub(leaf('c.sub')).concepts[0]?.rows[0]
    assert.ok(drawn !== undefined)
    assert.equal(drawn.opened?.figure, 'annotated code')
    assert.deepEqual(drawn.inside, ['c.sub'])
    const deep = withSub({ ...leaf('c.sub'), code: ['a.txt#2'] }).concepts[0]?.rows[0]
    assert.ok(deep !== undefined)
    assert.equal(deep.opened, null)
    assert.equal(deep.row.opens, 'c.leaf')
  })

  it('reads each file’s status and counts from the diff, and what its chosen lines leave out', () => {
    const guide = guideOf(readWith(written(oneConcept(commit)), repo).view)
    assert.equal(totalsWords(guide.totals), '4 files · +5 −5')
    assert.deepEqual(guide.tally, { added: 1, modified: 2, deleted: 1 })
    const files = new Map(guide.concepts.flatMap((c) => c.files).map((f) => [f.path, f]))
    assert.deepEqual(
      [...files.values()].map((f) => [f.path, f.status, f.counts, f.whole, fileFoot(f, true)]),
      [
        ['a.txt', 'modified', { added: 2, removed: 2 }, false, 'all 4 changed lines shown'],
        ['new.txt', 'added', { added: 2, removed: 0 }, true, 'all 2 changed lines shown'],
        ['gone.txt', 'deleted', { added: 0, removed: 3 }, true, 'all 3 changed lines shown'],
        ['src/b.txt', 'modified', { added: 1, removed: 0 }, true, 'all 1 changed line shown'],
      ],
    )
    // Between two hunks: the rest of the first, the file between them, the start of the second.
    assert.deepEqual(
      files.get('a.txt')?.parts?.map((p) => [p.hunk, p.gap, p.lines.map((l) => l.new ?? l.old)]),
      [
        ['a.txt#1', null, [5, 5]],
        ['a.txt#2', 25, [31, 31]],
      ],
    )
    // A deleted file's lines are numbered as the old file had them.
    assert.deepEqual(
      files.get('gone.txt')?.parts?.flatMap((p) => p.lines.map((l) => [l.kind, l.old])),
      [
        ['removed', 1],
        ['removed', 2],
        ['removed', 3],
      ],
    )
  })

  it('leaves the code unread without the repository, and says so', () => {
    const checked = checkRecord(written(oneConcept(commit)))
    assert.ok(checked.ok)
    const view = buildView(checked.record, null, {})
    const file = guideOf(view).concepts[0]?.files[0]
    assert.deepEqual(
      [file?.status, file?.counts, file?.parts, file?.shown],
      [null, null, null, null],
    )
    assert.equal(totalsWords(guideOf(view).totals), '4 files')
    assert.match(renderText(view), /opens onto a\.txt#1:4-5, a\.txt#2:4-5: not read, pass --repo/)
    assert.match(renderText(view), /opens onto every hunk: not read, pass --repo/)
  })
})

describe('check, on a guide', () => {
  const { repo, commit } = fixtureRepo()
  const problems = (edit: (r: LooseRecord) => void): string[] => {
    const folder = written(oneConcept(commit, edit))
    const checked = checkRecord(folder)
    const found = checked.problems.map(formatProblem)
    if (!checked.ok) return found
    return [
      ...found,
      ...coverage(checked.record, checked.sources, codeOf(repo, checked.record)).map(formatProblem),
    ]
  }
  const guide = (files: string): string => fence(`concepts:\n  - claim: c\n    files:\n${files}`)
  const ALL = [
    '      - { path: a.txt, says: s }',
    '      - { path: new.txt, says: s }',
    '      - { path: gone.txt, says: s }',
    '      - { path: src/b.txt, says: s }',
  ].join('\n')

  it('accepts the record the other tests bend', () => {
    assert.deepEqual(
      problems(() => undefined),
      [],
    )
  })

  it('refuses a file listed twice, in one concept or in two', () => {
    assert.match(
      problems((r) => {
        r.body = [guide(`${ALL}\n      - { path: a.txt, says: again }`)]
      }).join('\n'),
      /a\.txt is already listed in this concept: a file belongs to one concept, once/,
    )
    assert.match(
      problems((r) => {
        r.claims.push({ id: 'd', title: 'Another concept' })
        r.body = [
          `${guide(ALL).slice(0, -4)}\n  - claim: d\n    files:\n      - { path: a.txt, says: again }\n\`\`\``,
        ]
      }).join('\n'),
      /a\.txt is already listed under "c": a file belongs to one concept, once/,
    )
  })

  it('refuses a guide off the central claim, a second one, and one that is not last', () => {
    assert.match(
      problems((r) => {
        const concept = r.claims[1]
        const paged = concept?.claims?.[1]
        if (paged !== undefined) paged.body = [guide(ALL)]
      }).join('\n'),
      /only the central claim has a guide/,
    )
    assert.match(
      problems((r) => {
        r.body = [guide(ALL), guide(ALL)]
      }).join('\n'),
      /a record has one guide, and the one at line \d+ is it/,
    )
    assert.match(
      problems((r) => {
        r.body = [guide(ALL), 'Prose after it.']
      }).join('\n'),
      /the guide is drawn last, under everything else in the body: move its fence to the end/,
    )
  })

  it('refuses a concept with a body, code or a kind, and one that is no supporting claim', () => {
    const said = (edit: (c: LooseClaim) => void): string =>
      problems((r) => {
        const concept = r.claims[1]
        if (concept !== undefined) edit(concept)
      }).join('\n')
    assert.match(
      said((c) => {
        c.body = ['Prose.']
      }),
      /"c" is a concept of the guide, which has no page to draw a body on/,
    )
    assert.match(
      said((c) => {
        c.code = ['a.txt#1']
      }),
      /"c" is a concept of the guide, whose files the guide lists: leave `code` out/,
    )
    assert.match(
      said((c) => {
        c.kind = 'risk'
      }),
      /"c" is a concept of the guide, a heading and not a risk/,
    )
    assert.match(
      problems((r) => {
        r.body = [guide(ALL).replace('claim: c', 'claim: c.leaf')]
      }).join('\n'),
      /"c\.leaf" is not one of this claim's supporting claims/,
    )
  })

  it('refuses lines of another file, of the wrong kind, or out of the file’s order', () => {
    const lines = (list: string): string =>
      problems((r) => {
        r.body = [
          guide(
            ALL.replace('{ path: a.txt, says: s }', `{ path: a.txt, says: s, lines: ${list} }`),
          ),
        ]
      }).join('\n')
    assert.match(
      lines('["new.txt#1"]'),
      /"new\.txt#1" is not in a\.txt: a file's lines are its own/,
    )
    assert.match(
      lines('["a.txt:1-2"]'),
      /"a\.txt:1-2" is a source reference: in a record with a `base`/,
    )
    assert.match(lines('["a.txt#2", "a.txt#1"]'), /"a\.txt#1" does not come after "a\.txt#2"/)
    assert.match(lines('["a.txt#1:1-3", "a.txt#1:4-5"]'), /lines that touch as one reference/)
    const snapshot = problems((r) => {
      delete r.base
      delete r.before
      delete r.after
      r.body = [guide('      - { path: a.txt, says: s, lines: ["a.txt#1"] }')]
    }).join('\n')
    assert.match(snapshot, /"a\.txt#1" is a hunk id, and a snapshot has no diff/)
  })

  it('refuses a section marker beside a guide', () => {
    assert.match(
      problems((r) => {
        r.sections = [{ heading: 'Risks', at: 0 }]
      }).join('\n'),
      /section "Risks" heads no row: with a guide, the concepts are the top page's sections/,
    )
  })

  it('refuses a file the diff does not change, and warns of a changed file in no concept', () => {
    assert.match(
      problems((r) => {
        r.body = [guide(`${ALL}\n      - { path: nowhere.txt, says: s }`)]
      }).join('\n'),
      /nowhere\.txt is not a file this diff changes/,
    )
    const short = problems((r) => {
      r.body = [guide('      - { path: a.txt, says: s }\n      - { path: new.txt, says: s }')]
    })
    // One warning names the files left out; their hunks are uncovered as any unnamed hunk is.
    assert.deepEqual(
      short.filter((p) => p.includes('concept')).map((p) => p.replace(/^.*?(?=\d+ changed)/, '')),
      ['2 changed files are in no concept of the guide: gone.txt, src/b.txt'],
    )
    // A listed file's hunks are all accounted for, whichever lines were chosen.
    assert.ok(!problems(() => undefined).some((p) => p.includes('uncovered')))
  })

  it('refuses a snapshot’s file that is not at the commit', () => {
    const found = problems((r) => {
      delete r.base
      delete r.before
      delete r.after
      r.body = [guide('      - { path: gone.txt, says: s }')]
    })
    assert.match(found.join('\n'), /no text file gone\.txt at this commit/)
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

describe('the guide, built', () => {
  it('embeds what the diff did to each file, and only the hunks the guide shows', () => {
    const html = path.join(tmpDir('guide-built'), 'page.html')
    const embedded = buildPage({ record: FIXTURE_GUIDE, repo: REPO, out: html })
    assert.equal(Object.keys(embedded.facts ?? {}).length, 38)
    assert.deepEqual(embedded.facts?.['packages/stillroom/src/cli/note.ts'], {
      status: 'added',
      added: 25,
      removed: 0,
    })
    const ids = new Set(embedded.hunks.map((h) => h.id))
    // A file with lines chosen embeds the hunks they are from; one with none, every hunk.
    assert.ok(!ids.has('packages/stillroom/src/experiment/load.ts#1'))
    assert.ok(ids.has('packages/stillroom/src/experiment/load.ts#5'))
    assert.ok(ids.has('packages/stillroom/test/routes.test.ts#4'))
  })

  it(
    'shows no code at rest, opens one thing at a time, and scrolls to a concept from the flow',
    { skip },
    async () => {
      const html = path.join(tmpDir('guide-page'), 'page.html')
      buildPage({ record: FIXTURE_GUIDE, repo: REPO, out: html })
      assert.ok(browser !== null)
      const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      await tab.goto(pathToFileURL(html).href)
      const guide = tab.locator('[data-guide]')
      await guide.waitFor()
      const open = guide.locator('[data-open="true"]')
      assert.equal(await open.count(), 0)
      assert.equal(await guide.locator('[data-figure], [data-code], pre').count(), 0)
      assert.equal(await guide.locator('[data-totals]').textContent(), '38 files · +276 −157')

      await guide.locator('[data-guide-row="a.stamp"] [data-guide-opens]').click()
      await guide.locator('[data-guide-row="a.stamp"] [data-figure="snippet"]').waitFor()
      await guide.locator('[data-guide-file$="cli/note.ts"] [data-guide-opens]').click()
      await guide.locator('[data-guide-file$="cli/note.ts"] [data-foot]').waitFor()
      assert.equal(await open.count(), 1)
      assert.equal(
        await guide.locator('[data-guide-file$="cli/note.ts"] [data-foot]').textContent(),
        'all 25 changed lines shown',
      )
      assert.equal(
        await guide
          .locator('[data-guide-file$="cli/note.ts"] [data-frame]')
          .getAttribute('data-whole'),
        'true',
      )

      // A page claim's row leaves the guide on the first click.
      await guide.locator('[data-guide-row="w.edit"] [data-row="w.edit"] button').click()
      await tab.locator('main [data-page="w.edit"]').waitFor()
      assert.match((await tab.locator('[data-trail]').textContent()) ?? '', /^guide›w\.edit/)

      // A flow step that is a concept scrolls the top page to it.
      await tab.goBack()
      await guide.waitFor()
      await tab.locator('[data-figure="flow"] [data-row="s.page"] button').click()
      await tab.waitForFunction(
        '(document.querySelector(\'[data-concept="s.page"]\')?.getBoundingClientRect().top ?? 9999) < 600',
      )
      assert.equal(new URL(tab.url()).hash, '#s.page')

      // The ideas tab lists every claim, and a tag goes back to the claim's concept.
      await guide.locator('[data-guide-tab="ideas"]').click()
      assert.equal(await guide.locator('[data-guide-ideas] [data-guide-row]').count(), 14)
      await guide.locator('[data-guide-row="r.order"] [data-idea-concept]').click()
      await guide.locator('[data-concept="s.read"]').waitFor()
      assert.equal(await open.count(), 0)
    },
  )
})
