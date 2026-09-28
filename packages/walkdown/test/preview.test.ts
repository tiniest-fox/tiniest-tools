import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadRecord } from '../src/record/load.ts'
import { fileLetters } from '../src/view/letters.ts'
import type { Row, View } from '../src/view/model.ts'
import { buildView, previewName, previewTiles } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import {
  FIXTURE_78,
  page,
  tmpDir,
  topPage,
  writeRecord,
  ZERO_SHA,
  FIXTURE_BASE,
} from './support.ts'

const viewOf = (folder: string): View => {
  const loaded = loadRecord(folder)
  assert.ok(loaded.ok, JSON.stringify(loaded))
  return buildView(loaded.record, null, Object.fromEntries(loaded.payloads))
}

/** Every row the view draws: on a page, and as a step of a flow. */
function everyRow(view: View): Row[] {
  return view.pages.flatMap((p) => [
    ...p.rows,
    ...p.body.flatMap((b) => (b.kind === 'flow' ? b.flow.steps.flatMap((s) => s.row ?? []) : [])),
  ])
}

/** A row on a page, by the page's id; null for the top page. */
const rowOn = (view: View, pageId: string | null, id: string): Row => {
  const p = pageId === null ? topPage(view) : page(view, pageId)
  const found = everyRow({ ...view, pages: [p] }).find((r) => r.id === id)
  assert.ok(found, `no row ${id} on ${pageId}`)
  return found
}

const t = { type: 'table', columns: ['a', 'b'], rows: [['1', '2']] }
const shift = { type: 'shift', before: 'was', after: 'is' }
const excerpt = { type: 'excerpt', src: 'captured', where: 'a.txt:1', text: 'x' }
const ba = {
  type: 'before-after',
  before: { where: 'a', text: 'x' },
  after: { where: 'b', text: 'y' },
}

/** A record whose one claim holds `body` and `code`, drawn as a row on the top page. */
function holding(body: unknown[], code?: string[]): View {
  const record = {
    walkdown: 1,
    id: 'r',
    slug: 'r',
    base: FIXTURE_BASE,
    head: ZERO_SHA,
    prs: ['https://github.com/owner/repo/pull/1'],
    motivation: 'Why it was made.',
    before: 'How it was.',
    after: 'How it is.',
    title: 'A change',
    line: 'What it does.',
    claims: [
      {
        id: 'c',
        title: 'A claim',
        line: 'Why.',
        body,
        ...(code === undefined ? {} : { code }),
        claims: [
          { id: 'c.a', title: 'A', line: 'a.' },
          { id: 'c.b', title: 'B', line: 'b.' },
        ],
      },
    ],
  }
  return viewOf(writeRecord(tmpDir('preview'), record))
}

describe('a row’s preview', () => {
  it('leads with the highest-ranked figure, the rest in the order the page draws them', () => {
    const view = holding([t, excerpt, shift, ba], ['a.txt#1'])
    const row = rowOn(view, null, 'c')
    assert.deepEqual(row.preview.map(previewName), [
      'before-after',
      'table',
      'excerpt',
      'shift',
      'code',
    ])
  })

  it('ranks a flow over every figure, and code over an excerpt, image or table', () => {
    const flow = { type: 'flow', steps: ['c.a', 'c.b'] }
    assert.deepEqual(rowOn(holding([t, flow]), null, 'c').preview.map(previewName), [
      'flow',
      'table',
    ])
    const coded = holding([t, excerpt], ['a.txt#1'])
    assert.equal(previewName(rowOn(coded, null, 'c').preview[0] ?? assert.fail()), 'code')
  })

  it('draws three figures whole, and from four a `+n` in the third one’s place', () => {
    const three = previewTiles(rowOn(holding([t, t, t]), null, 'c').preview)
    assert.equal(three.tiles.length, 2)
    assert.equal(three.more, 0)
    const five = previewTiles(rowOn(holding([t, t, t, t, t]), null, 'c').preview)
    assert.equal(five.tiles.length, 1)
    assert.equal(five.more, 3)
  })

  it('is printed by `read` as the tiles the page draws, `+n` and all', () => {
    const text = renderText(holding([t, excerpt, shift, ba]))
    assert.match(text, /\n {8}preview: before-after · table · \+2\n/)
    assert.match(renderText(holding([t, shift])), /\n {8}preview: shift · table\n/)
  })

  it('is empty for a leaf, which has no figure to draw', () => {
    const leaf = rowOn(holding([t]), 'c', 'c.a')
    assert.deepEqual(leaf.preview, [])
    assert.doesNotMatch(renderText(holding([])), /preview:/)
  })

  it('gives #78’s rows the leads their figures rank', () => {
    const view = viewOf(FIXTURE_78)
    const lead = (pageId: string | null, id: string): string =>
      previewName(rowOn(view, pageId, id).preview[0] ?? assert.fail(`${id} has no preview`))
    assert.equal(lead(null, 'change-1'), 'flow')
    // A flow outranks the table beside it.
    assert.equal(lead(null, 'walkthrough'), 'flow')
    assert.equal(lead('step', 'step.notes'), 'code')
    // A step of a page's flow, drawn as a row there too.
    assert.equal(lead('change-1', 'plan'), 'excerpt')
  })
})

describe('file letters', () => {
  it('drop the words every file shares, and keep a name those words would empty', () => {
    const l = fileLetters(['app/a/document_spec.rb', 'app/b/document_content_spec.rb'])
    assert.equal(l.get('app/a/document_spec.rb'), 'docume')
    assert.equal(l.get('app/b/document_content_spec.rb'), 'conten')
  })

  it('never trim a lone file', () => {
    assert.equal(fileLetters(['src/workflow/prompt.ts']).get('src/workflow/prompt.ts'), 'prompt')
  })

  it('prefix a colliding file’s nearest differing directory, or its initials in one directory', () => {
    const l = fileLetters([
      'spec/system/admin/documents_spec.rb',
      'spec/requests/admin/documents_spec.rb',
      'spec/models/document_spec.rb',
      'spec/models/document_content_spec.rb',
    ])
    assert.deepEqual([...l.values()], ['sys/docume', 'req/docume', 'd', 'dc'])
  })

  it('are unique within every thumbnail of #78', () => {
    for (const folder of [FIXTURE_78]) {
      const code = everyRow(viewOf(folder)).flatMap((row) =>
        row.preview.flatMap((p) => (p.type === 'code' ? [{ row: row.id, files: p.files }] : [])),
      )
      for (const { row, files } of code) {
        const letters = files.map((f) => f.letters)
        assert.equal(new Set(letters).size, letters.length, `${row}: ${letters.join(', ')}`)
        assert.ok(
          letters.every((x) => x !== ''),
          row,
        )
      }
      assert.ok(code.length > 0, folder)
    }
  })
})
