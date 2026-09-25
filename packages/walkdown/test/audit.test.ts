import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { after, describe, it, mock } from 'node:test'
import { auditPage, DESK, probe, readProbe } from '../src/audit/audit.ts'
import type { DefectKind } from '../src/audit/defects.ts'
import { launch } from '../src/audit/launch.ts'
import { audit } from '../src/cli/audit.ts'
import { buildPage } from '../src/cli/build.ts'
import { PKG_ROOT } from '../src/lib/paths.ts'
import { buildView } from '../src/view/model.ts'
import { fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

/*
 * Each detector on a small page carrying its defect, and on the same page without it. The
 * pages are hand-drawn with the hooks the real page has (`data-map`, `data-station`,
 * `data-hop`, `data-figure`), so a detector is tested on what it measures rather than on
 * whatever the renderer happens to draw today. They need a browser, and skip without one.
 */

const browser = await launch().catch(() => null)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false
after(async () => {
  await browser?.close()
})

async function found(body: string): Promise<DefectKind[]> {
  if (browser === null) throw new Error('unreachable: the test is skipped')
  const tab = await browser.newPage({ viewport: DESK })
  try {
    // `setContent` is not a navigation, so an init script would never run here.
    await tab.setContent(`<!doctype html><body style="margin:0"><main>${body}</main></body>`)
    await tab.addScriptTag({ content: readProbe() })
    return (await probe(tab, 'main')).map((f) => f.kind)
  } finally {
    await tab.close()
  }
}

const box = (x: number, y: number, w: number, h: number): string =>
  `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`

/** A map window, its hops and labels first and its stations over them, as `Wires` draws. */
const map = (under: string, stations: string): string =>
  `<div data-figure="flow"><div data-map style="position:relative;width:420px;height:400px;overflow:hidden;background:#fff">
    <svg width="1" height="1" style="position:absolute;left:0;top:0;overflow:visible;pointer-events:none">${under}</svg>
    ${stations}
  </div></div>`

const station = (id: string, x: number, y: number): string =>
  `<button data-station="${id}" style="${box(x, y, 160, 60)};background:#fff;border:1px solid #000"></button>`

const hop = (from: string, to: string, d: string): string =>
  `<path data-hop data-from="${from}" data-to="${to}" d="${d}" fill="none" stroke="#000"/>`

const label = (x: number, y: number): string =>
  `<span data-hop-label data-from="a" data-to="b" style="position:absolute;left:${x}px;top:${y}px;pointer-events:none;background:#fff;font:12px monospace">again</span>`

const captioned = (caption: string) =>
  `<div data-figure="table"><figure><table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table><figcaption>${caption}</figcaption></figure></div>`
const headed = (a: string, b: string) =>
  `<table><thead><tr><th>${a}</th><th>${b}</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>`
const side = (text: string) =>
  `<div data-figure="before-after"><div data-figure-side="after" style="width:240px;font:13px monospace"><div style="white-space:pre-wrap">${text}</div></div></div>`
const cut = (style: string) =>
  `<div style="width:120px;white-space:nowrap;${style}">a line of text far too long for its box</div>`

describe('audit detectors', { skip }, () => {
  it('hidden-label: a hop label under a step box', async () => {
    const labelled = (x: number, y: number) =>
      `<div data-figure="flow"><div data-map style="position:relative;width:420px;height:400px;overflow:hidden;background:#fff">${label(x, y)}${station('b', 40, 40)}</div></div>`
    assert.deepEqual(await found(labelled(60, 60)), ['hidden-label'])
    assert.deepEqual(await found(labelled(260, 260)), [])
  })

  it('hidden-edge: a hop routed behind a step box', async () => {
    assert.deepEqual(
      await found(map(hop('a', 'c', 'M 20 150 L 400 150'), station('b', 120, 120))),
      ['hidden-edge'],
    )
    assert.deepEqual(
      await found(map(hop('a', 'c', 'M 20 300 L 400 300'), station('b', 120, 120))),
      [],
    )
  })

  it('stacked-arrowheads: two hops ending on the same spot', async () => {
    const two = (end: number) =>
      map(hop('a', 'c', 'M 20 20 L 200 200') + hop('b', 'c', `M 380 20 L ${end} 200`), '')
    assert.deepEqual(await found(two(202)), ['stacked-arrowheads'])
    assert.deepEqual(await found(two(260)), [])
  })

  it('literal-markdown: a caption showing its backticks, and not the same caption rendered', async () => {
    assert.deepEqual(await found(captioned('the `raw_bytes` column')), ['literal-markdown'])
    assert.deepEqual(await found(captioned('the <code>raw_bytes</code> column')), [])
    // A before-after draws its source's punctuation on purpose.
    assert.deepEqual(
      await found(
        '<div data-figure="before-after"><div data-figure-side="before"><div>a `b` c</div></div></div>',
      ),
      [],
    )
  })

  it('empty-header: a header row with nothing in it', async () => {
    assert.deepEqual(await found(headed('', ' ')), ['empty-header'])
    assert.deepEqual(await found(headed('a', '')), [])
  })

  it('wrapped-code: a line of code drawn on two rows', async () => {
    const long = 'return false unless changes_to_save.keys.intersect?(%w[raw_bytes raw_key])'
    assert.deepEqual(await found(side(long)), ['wrapped-code'])
    assert.deepEqual(await found(side('return false')), [])
    const pre = (wrap: string) =>
      `<pre style="width:240px;white-space:${wrap};overflow-x:auto;font:13px monospace">short\n${long}\nshort</pre>`
    assert.deepEqual(await found(pre('pre-wrap')), ['wrapped-code'])
    // One that scrolls instead does not wrap, and scrolling is not cutting off.
    assert.deepEqual(await found(pre('pre')), [])
  })

  it('clipped-text: text cut off where nothing scrolls, and not where an ellipsis or a scroll says so', async () => {
    assert.deepEqual(await found(cut('overflow:hidden')), ['clipped-text'])
    assert.deepEqual(await found(cut('overflow:hidden;text-overflow:ellipsis')), [])
    assert.deepEqual(await found(cut('overflow-x:auto')), [])
  })
})

// `build` prints what `check` prints, and `audit` its report; these read the result.
async function quietly<T>(f: () => Promise<T>): Promise<{ result: T; printed: string }> {
  const lines: string[] = []
  const log = mock.method(console, 'log', (...args: unknown[]) => lines.push(args.join(' ')))
  try {
    return { result: await f(), printed: lines.join('\n') }
  } finally {
    log.mock.restore()
  }
}

/** A 1×1 PNG, for an image figure whose caption carries a link written as markdown. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

function recordWithDefect(): { repo: string; file: string; out: string } {
  const { repo, commit } = fixtureRepo()
  const record = minimalRecord(commit)
  const a = record.claims[0]?.claims?.[0]
  if (a === undefined) throw new Error('the minimal record has no one.a')
  a.body = [
    { type: 'image', src: 'shot.png', alt: 'A shot', caption: 'see [the PR](https://x.invalid)' },
    { type: 'table', columns: ['a'], rows: [['1']] },
  ]
  const dir = tmpDir('audit')
  const file = writeRecord(dir, record)
  fs.writeFileSync(path.join(file, 'one', 'shot.png'), PNG)
  return { repo, file, out: path.join(dir, 'out') }
}

describe('audit', () => {
  it(
    'opens drawers two deep, shoots every figure there, and reports a defect without failing',
    { skip },
    async () => {
      const { repo, file, out } = recordWithDefect()
      const html = path.join(out, 'page.html')
      const { result: payload } = await quietly(() =>
        Promise.resolve(buildPage({ record: file, repo, out: html })),
      )
      const report = await auditPage(html, buildView(payload.record, payload.hunks), out)
      assert.deepEqual(
        report.shots.map((s) => path.basename(s.file)),
        ['02-one.a-1-image.png', '02-one.a-2-table.png'],
      )
      for (const s of report.shots) assert.ok(fs.statSync(s.file).size > 0)
      assert.deepEqual(
        report.defects.map((d) => [d.kind, d.page, d.figure?.n, path.basename(d.shot ?? '')]),
        [['literal-markdown', 'one.a', 1, '02-one.a-1-image.png']],
      )
    },
  )

  it('exits 0 when it finds a defect, and says so', { skip }, async () => {
    const { repo, file, out } = recordWithDefect()
    const { printed } = await quietly(() => audit([file, '--repo', repo, '--out', out]))
    assert.match(printed, /1 defect\b/)
    assert.match(printed, /literal-markdown/)
  })

  it('refuses a record that does not check, before any browser', async () => {
    const { repo, file, out } = recordWithDefect()
    fs.rmSync(path.join(file, 'one', 'shot.png'))
    await assert.rejects(
      quietly(() => audit([file, '--repo', repo, '--out', out])),
      /does not check/,
    )
  })

  it('exits non-zero with the install hint when Chromium is missing', () => {
    const { repo, file, out } = recordWithDefect()
    const run = () =>
      execFileSync(
        process.execPath,
        [path.join(PKG_ROOT, 'bin', 'walkdown.ts'), 'audit', file, '--repo', repo, '--out', out],
        {
          encoding: 'utf8',
          stdio: 'pipe',
          env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: tmpDir('no-browsers') },
        },
      )
    assert.throws(run, (err: unknown) => {
      assert.ok(err instanceof Error)
      assert.equal(Reflect.get(err, 'status'), 1)
      assert.match(
        String(Reflect.get(err, 'stderr')),
        /could not launch Chromium[\s\S]*npx playwright install chromium/,
      )
      return true
    })
  })
})
