import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, describe, it, mock } from 'node:test'
import { auditPage, DESK, probe, readProbe, showLeaves } from '../src/audit/audit.ts'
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

const hop = (from: string, to: string, d: string, head = false): string =>
  `<path data-hop data-from="${from}" data-to="${to}" d="${d}" fill="none" stroke="#000"${head ? ' marker-end="url(#head)"' : ''}/>`

/** The marker a hop's `head` names, as `Wires` defines it. */
const HEAD =
  '<defs><marker id="head" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z"/></marker></defs>'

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

  it('overlapping-labels: two hop labels drawn into each other', async () => {
    const two = (x: number) =>
      `<div data-figure="flow"><div data-map style="position:relative;width:420px;height:400px;overflow:hidden;background:#fff">${label(40, 40)}${label(x, 40)}</div></div>`
    assert.deepEqual(await found(two(60)), ['overlapping-labels'])
    assert.deepEqual(await found(two(200)), [])
  })

  it('cropped-step: a step box past the side of a map that does not pan across', async () => {
    const at = (x: number, pans: boolean) =>
      `<div data-figure="flow"><div data-map${pans ? ' data-pans' : ''} style="position:relative;width:420px;height:400px;overflow:hidden;background:#fff">${station('b', x, 40)}</div></div>`
    assert.deepEqual(await found(at(320, false)), ['cropped-step'])
    assert.deepEqual(await found(at(320, true)), [])
    assert.deepEqual(await found(at(100, false)), [])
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

  it('crossed-label: a hop drawn through a fainter hop’s label, and not through its own', async () => {
    const faded = label(100, 60).replace('style="', 'style="opacity:0.3;')
    const through = (from: string, y: number, over = faded) =>
      map(hop(from, 'd', `M 20 ${y} L 400 ${y}`), over)
    assert.deepEqual(await found(through('c', 68)), ['crossed-label'])
    assert.deepEqual(await found(through('c', 200)), [])
    // A label in ink covers the wire, as on the bar a fork's labels share.
    assert.deepEqual(await found(through('c', 68, label(100, 60))), [])
    // `label` names the hop a → b.
    assert.deepEqual(await found(through('a', 68).replace('data-to="d"', 'data-to="b"')), [])
  })

  it('stacked-arrowheads: two heads drawn on the same spot', async () => {
    const two = (end: number) =>
      map(
        HEAD +
          hop('a', 'c', 'M 20 20 L 200 200', true) +
          hop('b', 'c', `M 380 20 L ${end} 200`, true),
        '',
      )
    assert.deepEqual(await found(two(202)), ['stacked-arrowheads'])
    assert.deepEqual(await found(two(260)), [])
  })

  it('stacked-arrowheads: not a join, whose hops end together under the one head the map draws', async () => {
    // As a record's flow draws two guards that both lead to one step.
    const join = map(
      HEAD + hop('a', 'c', 'M 20 20 L 200 200', true) + hop('b', 'c', 'M 380 20 L 200 200'),
      '',
    )
    assert.deepEqual(await found(join), [])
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

/** A flow's steps as claims, with nothing of their own. */
const stepClaims = (ids: string[]) =>
  ids.map((id) => ({ id, title: `Step ${id}`, line: 'Its part.' }))

function recordWithDefect(): { repo: string; file: string; out: string } {
  const { repo, commit } = fixtureRepo()
  const record = minimalRecord(commit)
  const a = record.claims[0]?.claims?.[0]
  if (a === undefined) throw new Error('the minimal record has no one.a')
  // A caption is markdown and draws its link; a heading draws backtick code only, so its bold
  // shows as punctuation.
  a.body = [
    { type: 'image', src: 'shot.png', alt: 'A shot', caption: 'see [the PR](https://x.invalid)' },
    { type: 'table', columns: ['**a**'], rows: [['1']] },
  ]
  const dir = tmpDir('audit')
  const file = writeRecord(dir, record)
  fs.writeFileSync(path.join(file, 'one', 'shot.png'), PNG)
  return { repo, file, out: path.join(dir, 'out') }
}

describe('audit', () => {
  it(
    'opens pages two deep by their addresses, shoots every figure there, and reports a defect without failing',
    { skip },
    async () => {
      const { repo, file, out } = recordWithDefect()
      const html = path.join(out, 'page.html')
      const { result: payload } = await quietly(() =>
        Promise.resolve(buildPage({ record: file, repo, out: html })),
      )
      const report = await auditPage(
        html,
        buildView(payload.record, payload.hunks, payload.payloads),
        out,
      )
      assert.deepEqual(
        report.shots.map((s) => path.basename(s.file)),
        ['02-one.a-1-image.png', '02-one.a-2-table.png'],
      )
      for (const s of report.shots) assert.ok(fs.statSync(s.file).size > 0)
      assert.deepEqual(
        report.defects.map((d) => [d.kind, d.page, d.figure?.n, path.basename(d.shot ?? '')]),
        [['literal-markdown', 'one.a', 2, '02-one.a-2-table.png']],
      )
    },
  )

  it(
    'finds a four-way fork held at its station size and panned, its labels clear of each other',
    { skip },
    async () => {
      const { repo, commit } = fixtureRepo()
      const outcomes = ['exact', 'near', 'insufficient', 'no_match']
      const rules = [
        'applicability ≥ 0.45',
        'answerable ≥ 0.70',
        'partially ≥ 0.30',
        'partially < 0.30',
      ]
      const record = {
        ...minimalRecord(commit),
        body: [
          {
            type: 'flow',
            steps: [
              'score',
              { label: 'which route?' },
              ...outcomes.map((name) => ({ label: name })),
            ],
            hops: [
              { from: 'score', to: 'which route?' },
              ...outcomes.map((to, i) => ({ from: 'which route?', to, label: rules[i] })),
            ],
            lenses: outcomes.map((name) => ({ name, steps: ['score', 'which route?', name] })),
          },
        ],
        claims: [...minimalRecord(commit).claims, { id: 'score', title: 'Scores', line: 'All.' }],
      }
      const dir = tmpDir('audit-wide')
      const file = writeRecord(dir, record)
      const out = path.join(dir, 'out')
      const html = path.join(out, 'page.html')
      const { result: payload } = await quietly(() =>
        Promise.resolve(buildPage({ record: file, repo, out: html })),
      )
      const report = await auditPage(
        html,
        buildView(payload.record, payload.hunks, payload.payloads),
        out,
      )
      assert.ok(report.shots.some((s) => s.page === 'r' && s.type === 'flow'))
      assert.deepEqual(report.defects, [])
      // Too wide for its pane at 168px a station, so it pans rather than shrinking, and a
      // panning map's cut-off stations are not reported.
      if (browser === null) throw new Error('unreachable: the test is skipped')
      const tab = await browser.newPage({ viewport: DESK })
      try {
        await tab.goto(pathToFileURL(html).href)
        await tab.locator('[data-map]').waitFor()
        assert.equal(await tab.locator('[data-map][data-pans]').count(), 1)
      } finally {
        await tab.close()
      }
    },
  )

  it('shoots a flow under each lens after the first', { skip }, async () => {
    const { repo, commit } = fixtureRepo()
    const record = {
      ...minimalRecord(commit),
      body: [
        {
          type: 'flow',
          steps: ['a', 'b', 'c'],
          hops: [
            { from: 'a', to: 'b', label: 'fits' },
            { from: 'b', to: 'c' },
            { from: 'a', to: 'c', label: 'too big' },
          ],
          lenses: [
            { name: 'fits', steps: ['a', 'b', 'c'], payload: 'payloads/fits.yaml' },
            { name: 'too big', steps: ['a', 'c'] },
          ],
        },
      ],
      claims: ['a', 'b', 'c'].map((id) => ({ id, title: `Step ${id}`, line: 'Its part.' })),
    }
    const dir = tmpDir('audit-lens')
    const file = writeRecord(dir, record)
    fs.mkdirSync(path.join(file, 'payloads'))
    fs.writeFileSync(
      path.join(file, 'payloads', 'fits.yaml'),
      'input: { data: { n: 0 } }\nstages:\n  - { step: a, data: { n: 1 } }\n  - { step: b }\n  - { step: c, data: { n: 2 } }\n',
    )
    const out = path.join(dir, 'out')
    const html = path.join(out, 'page.html')
    const { result: payload } = await quietly(() =>
      Promise.resolve(buildPage({ record: file, repo, out: html })),
    )
    const report = await auditPage(
      html,
      buildView(payload.record, payload.hunks, payload.payloads),
      out,
    )
    assert.deepEqual(
      report.shots.filter((s) => s.page === 'r').map((s) => s.state),
      [null, 'lens too big'],
    )
    for (const s of report.shots) assert.ok(fs.statSync(s.file).size > 0)
  })

  it(
    'finds no defect in a lit wire past a faded label, or in a loop read round',
    { skip },
    async () => {
      const { repo, commit } = fixtureRepo()
      // Shaped as a fork seen once: under one lens, the lit `differs` wire runs along the bar
      // the faded `equal` label sits on.
      const fork = {
        id: 'fork',
        title: 'A fork',
        line: 'Where it forks.',
        body: [
          {
            type: 'flow',
            steps: ['f.size', 'f.lf', 'f.compare', 'f.drop'],
            hops: [
              { from: 'f.size', to: 'f.compare', label: 'fits' },
              { from: 'f.size', to: 'f.lf', label: 'too big' },
              { from: 'f.compare', to: 'f.drop', label: 'equal' },
              { from: 'f.compare', to: 'f.lf', label: 'differs' },
            ],
            lenses: [
              { name: 'untouched', steps: ['f.size', 'f.compare', 'f.drop'] },
              {
                name: 'edited',
                steps: ['f.size', 'f.compare', 'f.lf'],
                // Lit by both ends, `too big` would be taken too: two ways out of `f.size`.
                hops: [
                  { from: 'f.size', to: 'f.compare' },
                  { from: 'f.compare', to: 'f.lf' },
                ],
              },
            ],
          },
        ],
        claims: stepClaims(['f.size', 'f.lf', 'f.compare', 'f.drop']),
      }
      // Shaped as a loop seen once: with no lenses, a payload that goes round the loop.
      const loop = {
        id: 'loop',
        title: 'A loop',
        line: 'Where it loops.',
        body: [
          {
            type: 'flow',
            steps: ['l.a', 'l.b', 'l.c', 'l.d'],
            hops: [
              { from: 'l.a', to: 'l.b' },
              { from: 'l.b', to: 'l.c' },
              { from: 'l.c', to: 'l.d' },
              { from: 'l.d', to: 'l.b', label: 'again' },
            ],
            payload: 'payloads/run.yaml',
          },
        ],
        claims: stepClaims(['l.a', 'l.b', 'l.c', 'l.d']),
      }
      const dir = tmpDir('audit-wires')
      const file = writeRecord(dir, { ...minimalRecord(commit), claims: [fork, loop] })
      fs.mkdirSync(path.join(file, 'loop', 'payloads'))
      fs.writeFileSync(
        path.join(file, 'loop', 'payloads', 'run.yaml'),
        'stages:\n  - { step: l.a, data: { n: 0 } }\n  - { step: l.b, data: { n: 1 } }\n  - { step: l.c }\n  - { step: l.d }\n  - { step: l.b, data: { n: 2 } }\n',
      )
      const out = path.join(dir, 'out')
      const html = path.join(out, 'page.html')
      const { result: payload } = await quietly(() =>
        Promise.resolve(buildPage({ record: file, repo, out: html })),
      )
      const report = await auditPage(
        html,
        buildView(payload.record, payload.hunks, payload.payloads),
        out,
      )
      // The states the defects were drawn in, so the test cannot pass by not reaching them.
      const states = report.shots.map((s) => `${s.page} ${s.state ?? ''}`)
      assert.ok(states.includes('fork lens edited'), states.join('\n'))
      assert.ok(states.includes('loop '), states.join('\n'))
      assert.deepEqual(
        report.defects.map((d) => `${d.kind} ${d.page} ${d.state ?? ''}`),
        [],
      )
    },
  )

  it('shows a leaf whose row has a glossary mark at its centre', { skip }, async () => {
    const { repo, commit } = fixtureRepo()
    // A line that is one marked phrase, long enough to wrap, so the row's centre is on the
    // mark. A click there hovers the mark, whose card once held the click up, or lands on it
    // and opens the glossary page instead of the leaf.
    const phrase = Array.from(
      { length: 6 },
      () => 'every version of the text it went through',
    ).join(' then ')
    const record = {
      ...minimalRecord(commit),
      claims: [{ id: 'leaf', title: 'A leaf', line: phrase, body: ['What it shows.'] }],
    }
    const dir = tmpDir('audit-term')
    const file = writeRecord(dir, record)
    fs.writeFileSync(
      path.join(file, 'glossary.yaml'),
      `- term: ${phrase}\n  definition: The versions a document's text went through.\n`,
    )
    const html = path.join(dir, 'out', 'page.html')
    await quietly(() => Promise.resolve(buildPage({ record: file, repo, out: html })))
    if (browser === null) throw new Error('unreachable: the test is skipped')
    const tab = await browser.newPage({ viewport: DESK })
    try {
      await tab.goto(pathToFileURL(html).href)
      const b = await tab.locator('[data-row="leaf"] > button').boundingBox()
      assert.ok(b !== null)
      // The test's premise, so it cannot pass by the mark having moved off the centre.
      const centre = `${b.x + b.width / 2}, ${b.y + b.height / 2}`
      const onMark = await tab.evaluate(
        `document.elementFromPoint(${centre})?.closest('[data-term]') != null`,
      )
      assert.equal(onMark, true, 'the row’s centre is not on a mark')
      await showLeaves(tab, 'main')
      assert.equal(
        await tab.locator('[data-row="leaf"] [data-shown]').textContent(),
        'What it shows.',
      )
      assert.equal(await tab.evaluate('location.hash'), '')
    } finally {
      await tab.close()
    }
  })

  it('exits 0 when it finds a defect, and says so', { skip }, async () => {
    const { repo, file, out } = recordWithDefect()
    const { printed } = await quietly(() => audit([file, '--repo', repo, '--out', out]))
    assert.match(printed, /: 1 warning\b/)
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

  it('exits non-zero with the install hint when no browser launches', () => {
    const { repo, file, out } = recordWithDefect()
    const run = () =>
      execFileSync(
        process.execPath,
        [path.join(PKG_ROOT, 'bin', 'walkdown.ts'), 'audit', file, '--repo', repo, '--out', out],
        {
          encoding: 'utf8',
          stdio: 'pipe',
          // A named browser that is not there, so an installed Chrome is not found instead.
          // Playwright leaves its profile and artifacts folders in the temp dir when a launch
          // fails, so the child gets a temp dir this file deletes.
          env: {
            ...process.env,
            TINIESTFOX_BROWSER: path.join(tmpDir('no-browsers'), 'chrome'),
            TMPDIR: tmpDir('no-browsers-tmp'),
          },
        },
      )
    assert.throws(run, (err: unknown) => {
      assert.ok(err instanceof Error)
      assert.equal(Reflect.get(err, 'status'), 1)
      assert.match(
        String(Reflect.get(err, 'stderr')),
        /could not launch a browser[\s\S]*npx playwright install chromium/,
      )
      return true
    })
  })
})
