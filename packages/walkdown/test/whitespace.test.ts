import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after as afterAll, describe, it, mock } from 'node:test'
import { DESK } from '../src/audit/audit.ts'
import { launch } from '../src/audit/launch.ts'
import { buildPage } from '../src/cli/build.ts'
import { checkRecord } from '../src/cli/check.ts'
import { loadRecord } from '../src/record/load.ts'
import { formatProblem } from '../src/record/problems.ts'
import type { BodyBlock } from '../src/view/model.ts'
import { buildView } from '../src/view/model.ts'
import { renderText } from '../src/view/text.ts'
import type { Run } from '../src/view/whitespace.ts'
import { showPair, showText } from '../src/view/whitespace.ts'
import {
  fixtureRepo,
  minimalRecord,
  tmpDir,
  topPage,
  writeRecord,
  ZERO_SHA,
  inPage,
} from './support.ts'

/** A line of runs as `read` would print it, a changed stretch in `⟦ ⟧`. */
const drawn = (runs: readonly Run[]): string =>
  runs.map((r) => (r.changed ? `⟦${r.text}⟧` : r.text)).join('')

describe('whitespace shown', () => {
  it('draws every invisible character as a glyph, and counts UTF-8 bytes', () => {
    const shown = showText('a b\tc d​e\u0000é\r\n')
    assert.deepEqual(shown.lines.map(drawn), ['a·b→c⍽d⟨U+200B⟩e␀é␍␊'])
    assert.equal(shown.bytes, 17)
    assert.deepEqual(
      shown.lines[0]?.map((r) => r.glyph),
      [false, true, false, true, false, true, false, true, false, true, false, true],
    )
  })

  it('ends every line but the last on ␊, and draws no empty line after a final newline', () => {
    assert.deepEqual(showText('one\ntwo\n').lines.map(drawn), ['one␊', 'two␊'])
    assert.deepEqual(showText('one\n\ntwo').lines.map(drawn), ['one␊', '␊', 'two'])
    assert.deepEqual(showText('').lines, [[]])
  })

  it('marks the one character a CRLF adds, and nothing on the side without it', () => {
    const [before, after] = showPair('First\nSecond', 'First\r\nSecond')
    assert.deepEqual([before.bytes, after.bytes], [12, 13])
    assert.deepEqual(before.lines.map(drawn), ['First␊', 'Second'])
    assert.deepEqual(after.lines.map(drawn), ['First⟦␍⟧␊', 'Second'])
    assert.deepEqual(after.lines[0], [
      { text: 'First', glyph: false, changed: false },
      { text: '␍', glyph: true, changed: true },
      { text: '␊', glyph: true, changed: false },
    ])
  })

  it('marks what each side has that the other lacks, in the middle of a line', () => {
    const [before, after] = showPair('a  b', 'a\tb')
    assert.deepEqual(before.lines.map(drawn), ['a⟦··⟧b'])
    assert.deepEqual(after.lines.map(drawn), ['a⟦→⟧b'])
  })
})

/*
 * The loader turns a claim file's CRLF into `\n` before the YAML is read, so a `\r`
 * reaches a figure only as a double-quoted escape. These go through the folder, the way
 * an author's record does, rather than handing the view a record it could never load.
 */
const FENCE = [
  '```yaml before-after',
  'whitespace: shown',
  'before:',
  '  text: "First\\nSecond"',
  '  where: the file as saved',
  'after:',
  '  text: "First\\r\\nSecond"',
  '  where: the file as sent',
  '```',
  '',
  '```yaml excerpt',
  'whitespace: shown',
  'src: captured',
  'where: the header',
  'text: "Key:\\tvalue\\r\\n"',
  '```',
  '',
].join('\n')

/** The minimal record with the two figures in its central claim's body. */
function withFigures(commit: string): string {
  const folder = writeRecord(tmpDir('whitespace'), minimalRecord(commit))
  const index = path.join(folder, 'index.md')
  fs.appendFileSync(index, `\n${FENCE}`)
  return folder
}

const figures = (folder: string): BodyBlock[] => {
  const loaded = loadRecord(folder)
  assert.ok(loaded.ok)
  return topPage(buildView(loaded.record, null, Object.fromEntries(loaded.payloads))).body.filter(
    (b) => b.kind === 'figure',
  )
}

describe('whitespace shown, through the loader', () => {
  it('checks, and keeps a `\\r` written as an escape', () => {
    const folder = withFigures(ZERO_SHA)
    assert.deepEqual(checkRecord(folder).problems.map(formatProblem), [])
    const [ba, excerpt] = figures(folder)
    assert.ok(ba?.kind === 'figure' && ba.shown !== null)
    assert.deepEqual(
      ba.shown.map((s) => [s.bytes, s.lines.map(drawn)]),
      [
        [12, ['First␊', 'Second']],
        [13, ['First⟦␍⟧␊', 'Second']],
      ],
    )
    assert.ok(excerpt?.kind === 'figure' && excerpt.shown !== null)
    assert.deepEqual(excerpt.shown[0]?.lines.map(drawn), ['Key:→value␍␊'])
  })

  it('loses a `\\r` written raw into a block scalar: the file’s line endings are read as `\\n`', () => {
    const folder = writeRecord(tmpDir('whitespace'), minimalRecord(ZERO_SHA))
    const raw = [
      '```yaml excerpt',
      'whitespace: shown',
      'src: captured',
      'where: w',
      'text: |-',
      '  First',
      '  Second',
      '```',
      '',
    ].join('\r\n')
    fs.appendFileSync(path.join(folder, 'index.md'), `\r\n${raw}`)
    const [excerpt] = figures(folder)
    assert.ok(excerpt?.kind === 'figure' && excerpt.shown !== null)
    assert.deepEqual(excerpt.shown[0]?.lines.map(drawn), ['First␊', 'Second'])
  })

  it('reads out the same glyphs, byte counts and marks', () => {
    const loaded = loadRecord(withFigures(ZERO_SHA))
    assert.ok(loaded.ok)
    const text = renderText(buildView(loaded.record, null, Object.fromEntries(loaded.payloads)))
    assert.ok(
      text.includes(
        inPage(
          [
            'Before and after · whitespace shown, what differs in ⟦ ⟧',
            '  before · the file as saved · 12 B',
            '    First␊',
            '    Second',
            '  after · the file as sent · 13 B',
            '    First⟦␍⟧␊',
            '    Second',
            '',
            'Excerpt · as written · the header · whitespace shown · 12 B',
            '    Key:→value␍␊',
          ].join('\n'),
        ),
      ),
      text,
    )
  })

  it('refuses any value but `shown`', () => {
    const folder = writeRecord(tmpDir('whitespace'), minimalRecord(ZERO_SHA))
    fs.appendFileSync(
      path.join(folder, 'index.md'),
      '\n```yaml excerpt\nwhitespace: hidden\nsrc: captured\nwhere: w\ntext: x\n```\n',
    )
    const checked = checkRecord(folder)
    assert.equal(checked.ok, false)
    assert.match(checked.problems.map(formatProblem).join('\n'), /index\.md:\d+ +whitespace/)
  })
})

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
afterAll(async () => {
  await browser?.close()
})

describe('whitespace shown, on the built page', { skip }, () => {
  it('draws the marked ␍ and each side’s bytes, as `read` prints them', async () => {
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const { repo, commit } = fixtureRepo()
    const folder = withFigures(commit)
    const html = path.join(tmpDir('whitespace-page'), 'page.html')
    const log = mock.method(console, 'log', () => undefined)
    try {
      buildPage({ record: folder, repo, out: html })
    } finally {
      log.mock.restore()
    }
    const tab = await browser.newPage({ viewport: DESK })
    try {
      await tab.goto(pathToFileURL(html).href)
      const figure = tab.locator('[data-figure="before-after"]')
      await figure.waitFor()
      const side = (label: string) => figure.locator(`[data-figure-side="${label}"]`)
      assert.deepEqual(await side('before').locator('> div').allInnerTexts(), ['First␊', 'Second'])
      assert.deepEqual(await side('after').locator('> div').allInnerTexts(), ['First␍␊', 'Second'])
      assert.deepEqual(await side('after').locator('mark[data-changed]').allInnerTexts(), ['␍'])
      assert.equal(await side('before').locator('mark').count(), 0)
      assert.deepEqual(await figure.locator('[data-bytes]').allInnerTexts(), [' · 12 B', ' · 13 B'])
      const excerpt = tab.locator('[data-figure="excerpt"]')
      assert.equal(await excerpt.locator('pre').innerText(), 'Key:→value␍␊')
      assert.equal(await excerpt.locator('[data-bytes]').innerText(), ' · 12 B')
    } finally {
      await tab.close()
    }
  })
})
