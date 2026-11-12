import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, mock } from 'node:test'
import { build, buildPage } from '../src/cli/build.ts'
import { hunksOf } from '../src/git/hunks.ts'
import { readAssets } from '../src/html/page.ts'
import { validate } from '../src/record/load.ts'
import { EMBED_FORMAT, EMBED_ID, readEmbedded } from '../src/record/embed.ts'
import { UsageError } from '@tiniestfox/kit/errors'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { FAVICON } from '../src/page/config.ts'
import { fixtureRepo, minimalRecord, tmpDir, writeRecord } from './support.ts'

/** The JSON element's attributes and text, taken back out of a built page. */
function embedded(html: string): { attrs: string; json: string } {
  const m = new RegExp(
    `<script type="application/json" id="${EMBED_ID}" ([^>]*)>(.*?)</script>`,
    's',
  ).exec(html)
  if (m?.[1] === undefined || m[2] === undefined) throw new Error('no embedded element')
  return { attrs: m[1], json: m[2] }
}

function built(edit: (r: ReturnType<typeof minimalRecord>) => void = () => {}) {
  const { repo, commit } = fixtureRepo()
  const record = minimalRecord(commit)
  edit(record)
  const dir = tmpDir('build')
  const file = writeRecord(dir, record)
  const out = path.join(dir, 'out', 'page.html')
  return { repo, commit, file, out, dir }
}

// `build` prints what `check` prints; the tests read the result, not stdout.
const quietly = <T>(f: () => T): T => {
  const log = mock.method(console, 'log', () => {})
  try {
    return f()
  } finally {
    log.mock.restore()
  }
}

describe('build', () => {
  it('writes one page whose embedded JSON parses back to the checked record and the named hunks', () => {
    const { repo, commit, file, out } = built()
    quietly(() => build([file, '--repo', repo, '--out', out]))
    const html = fs.readFileSync(out, 'utf8')
    const { attrs, json } = embedded(html)
    assert.equal(attrs, `${EMBED_FORMAT}="1"`)

    const raw: unknown = JSON.parse(json)
    const payload = readEmbedded(raw)
    assert.ok(payload !== null)
    assert.deepEqual(validate(payload.record), payload.record)
    // `a.txt#1` whole and `a.txt#2` whole, though the record slices the second.
    const all = hunksOf(repo, commit).hunks
    assert.deepEqual(
      payload.hunks,
      all.filter((h) => h.id === 'a.txt#1' || h.id === 'a.txt#2'),
    )
    assert.ok(all.length > payload.hunks.length)
  })

  it('builds a record whose flow loops, inside a span, under a lens', () => {
    const { repo, file, out } = built((r) => {
      r.body = [
        {
          type: 'flow',
          steps: ['one', 'two'],
          hops: [
            { from: 'one', to: 'two' },
            { from: 'two', to: 'one', label: 'again' },
          ],
          spans: [{ name: 's', steps: ['one', 'two'] }],
          lenses: [{ name: 'l', steps: ['one', 'two'] }],
        },
      ]
    })
    quietly(() => build([file, '--repo', repo, '--out', out]))
    assert.ok(fs.existsSync(out))
    assert.equal(process.exitCode ?? 0, 0)
  })

  it('inlines the script and stylesheet, and links nothing', () => {
    const { repo, file, out } = built()
    quietly(() => build([file, '--repo', repo, '--out', out]))
    const html = fs.readFileSync(out, 'utf8')
    const assets = readAssets()
    assert.ok(html.includes(assets.style.slice(0, 200)))
    assert.ok(html.includes(assets.script.slice(0, 200)))
    assert.match(assets.style, /font-family:'Fraunces'/)
    assert.match(assets.style, /font-family:'Instrument Sans'/)
    assert.match(assets.style, /font-family:'Monaspace Neon'/)
    assert.doesNotMatch(html, /(src|href)=["']?https?:|url\(["']?https?:/)
  })

  it('carries walkdown’s favicon embedded in its head, so a page opened from disk shows it', () => {
    const { repo, file, out } = built()
    quietly(() => build([file, '--repo', repo, '--out', out]))
    const html = fs.readFileSync(out, 'utf8')
    const head = html.slice(0, html.indexOf('</head>'))
    assert.ok(head.includes(faviconLink(FAVICON)))
    assert.equal(html.split('rel="icon"').length, 2)
  })

  it('keeps `</script` in a record from ending the embedded JSON early', () => {
    const { repo, file, out } = built((r) => {
      r.title = 'Ends </script><!-- here'
    })
    quietly(() => build([file, '--repo', repo, '--out', out]))
    const html = fs.readFileSync(out, 'utf8')
    const raw: unknown = JSON.parse(embedded(html).json)
    assert.equal(readEmbedded(raw)?.record.title, 'Ends </script><!-- here')
    assert.match(html, /<title>Ends &lt;\/script&gt;&lt;!-- here<\/title>/)
  })

  it('embeds an image written relative to a nested claim’s file, so the page still shows it after the record’s folder is gone', () => {
    const { repo, file, out, dir } = built((r) => {
      const a = r.claims[0]?.claims?.[0]
      if (a !== undefined) a.body = [{ type: 'image', src: 'shots/shot.png', alt: 'A shot' }]
    })
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    fs.mkdirSync(path.join(file, 'one', 'shots'))
    fs.writeFileSync(path.join(file, 'one', 'shots', 'shot.png'), bytes)
    const page = path.join(tmpDir('elsewhere'), 'page.html')
    quietly(() => build([file, '--repo', repo, '--out', page]))
    fs.rmSync(dir, { recursive: true })
    assert.ok(!fs.existsSync(out))
    const raw: unknown = JSON.parse(embedded(fs.readFileSync(page, 'utf8')).json)
    const block = readEmbedded(raw)?.record.claims[0]?.claims?.[0]?.body?.[0]
    assert.ok(typeof block === 'object' && block.type === 'image')
    assert.equal(block.src, `data:image/png;base64,${bytes.toString('base64')}`)
  })

  it('embeds every shot of a gallery, so the page still shows them after the record’s folder is gone', () => {
    const { repo, file, dir } = built((r) => {
      const one = r.claims[0]
      if (one === undefined) return
      one.body = [
        {
          type: 'gallery',
          groups: [
            { name: 'Wide', shots: [{ label: 'a', src: 'shots/a.png', alt: 'A' }] },
            { name: 'Narrow', shots: [{ label: 'b', src: 'shots/b.webp', alt: 'B' }] },
          ],
        },
      ]
    })
    const bytes = { a: Buffer.from([0x89, 0x50, 1]), b: Buffer.from([0x52, 0x49, 2]) }
    fs.mkdirSync(path.join(file, 'one', 'shots'))
    fs.writeFileSync(path.join(file, 'one', 'shots', 'a.png'), bytes.a)
    fs.writeFileSync(path.join(file, 'one', 'shots', 'b.webp'), bytes.b)
    const page = path.join(tmpDir('elsewhere'), 'page.html')
    quietly(() => build([file, '--repo', repo, '--out', page]))
    fs.rmSync(dir, { recursive: true })
    const raw: unknown = JSON.parse(embedded(fs.readFileSync(page, 'utf8')).json)
    const block = readEmbedded(raw)?.record.claims[0]?.body?.[0]
    assert.ok(typeof block === 'object' && block.type === 'gallery')
    assert.deepEqual(
      block.groups.flatMap((g) => g.shots.map((s) => s.src)),
      [
        `data:image/png;base64,${bytes.a.toString('base64')}`,
        `data:image/webp;base64,${bytes.b.toString('base64')}`,
      ],
    )
  })

  it('names the usage when a flag is missing, and writes nothing', () => {
    const { repo, file, out } = built()
    assert.throws(() => build([file, '--repo', repo]), UsageError)
    assert.throws(() => build([file, '--out', out]), UsageError)
    assert.throws(() => build(['--repo', repo, '--out', out]), /walkdown build <record>/)
    assert.equal(fs.existsSync(out), false)
  })

  it('refuses a record `check --repo` reports errors for, and writes nothing', () => {
    const { repo, file, out } = built((r) => {
      r.claims[0]?.claims?.[0]?.code?.push('a.txt#9')
    })
    assert.throws(
      () => quietly(() => build([file, '--repo', repo, '--out', out])),
      /does not check; nothing built/,
    )
    assert.equal(fs.existsSync(out), false)
  })

  it('says how to bundle the page when it is missing, and writes nothing', () => {
    const { repo, file, out, dir } = built()
    assert.throws(
      () => buildPage({ record: file, repo, out, assets: path.join(dir, 'no-bundle') }),
      /the page is not bundled: .*page\.js is missing\. Run `pnpm bundle`/,
    )
    assert.equal(fs.existsSync(out), false)
  })
})

describe('the embedded reader', () => {
  it('refuses what is not a record of this format', () => {
    const { commit } = fixtureRepo()
    const record = minimalRecord(commit)
    assert.ok(readEmbedded({ record, hunks: [] }) !== null)
    assert.equal(readEmbedded({ record: { ...record, walkdown: 2 }, hunks: [] }), null)
    assert.equal(readEmbedded({ record, hunks: [{ id: 'a' }] }), null)
    assert.equal(readEmbedded([]), null)
  })

  it('reads a page built before payloads as having none, and refuses a payload with no stages', () => {
    const { commit } = fixtureRepo()
    const record = minimalRecord(commit)
    assert.deepEqual(readEmbedded({ record, hunks: [] })?.payloads, {})
    const payloads = { 'f/p.yaml': { stages: [{ step: 'a' }] } }
    assert.deepEqual(readEmbedded({ record, hunks: [], payloads })?.payloads, payloads)
    assert.equal(readEmbedded({ record, hunks: [], payloads: { 'f/p.yaml': {} } }), null)
  })
})
