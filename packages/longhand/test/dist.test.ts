import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { diffDoc } from '../src/read/diff.ts'
import { readFile } from '../src/read/file.ts'
import { fixture, ROOT } from './support.ts'

/*
 * A scratch host, as Orkestra would be: longhand installed from its built `dist/` under
 * `node_modules`, beside its runtime dependencies and React, and no kit anywhere. The host
 * draws a model with `longhand/view` and reads `longhand/view.css`. Run after `pnpm build`,
 * as `verify` runs it.
 */

const host = fs.mkdtempSync(path.join(os.tmpdir(), 'longhand-host-'))
after(() => fs.rmSync(host, { recursive: true, force: true }))

/** A dependency linked into the host from where longhand's own install has it. */
function link(name: string): void {
  const to = path.join(host, 'node_modules', name)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.symlinkSync(fs.realpathSync(path.join(ROOT, 'node_modules', name)), to)
}

function install(): void {
  const pkg = path.join(host, 'node_modules', '@tiniestfox', 'longhand')
  fs.mkdirSync(pkg, { recursive: true })
  fs.cpSync(path.join(ROOT, 'dist'), path.join(pkg, 'dist'), { recursive: true })
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(pkg, 'package.json'))
  for (const name of ['react', 'react-dom', 'react-markdown', 'remark-gfm', 'lucide-react'])
    link(name)
}

// The host's own script.
const SCRIPT = `
import fs from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DiffView, DocView } from '@tiniestfox/longhand/view'
const { doc, diff } = JSON.parse(fs.readFileSync('models.json', 'utf8'))
process.stdout.write(renderToStaticMarkup(createElement(DocView, { doc })))
process.stdout.write('\\n----\\n')
process.stdout.write(renderToStaticMarkup(createElement(DiffView, { diff })))
process.stdout.write('\\n----\\n')
process.stdout.write(renderToStaticMarkup(createElement(DocView, { doc, path: false })))
process.stdout.write('\\n----\\n')
process.stdout.write(renderToStaticMarkup(createElement(DiffView, { diff, base: 'main @ abc1234', path: false })))
`

describe('longhand/view from the built package', () => {
  install()
  const now = fixture('overlay.ts')
  const was = now.replace('pushed down', 'moved down')
  fs.writeFileSync(
    path.join(host, 'models.json'),
    JSON.stringify({ doc: readFile('overlay.ts', now), diff: diffDoc('overlay.ts', was, now) }),
  )
  fs.writeFileSync(path.join(host, 'host.mjs'), SCRIPT)

  it('has no kit source to reach', () => {
    assert.ok(!fs.existsSync(path.join(host, 'node_modules', '@tiniestfox', 'kit')))
  })

  it('draws a document and a change', () => {
    const out = execFileSync(process.execPath, ['host.mjs'], { cwd: host, encoding: 'utf8' })
    const [doc = '', diff = '', bare = '', against = ''] = out.split('\n----\n')
    assert.match(doc, /<h1 class="lh-title">The annotated overlay<\/h1>/)
    assert.match(doc, /class="lh-h2" id="layout"/)
    assert.match(doc, /class="lh-note" data-kind="line"/)
    assert.match(diff, /class="lh-ch" data-k="swap"/)
    // A host that names the file itself leaves the path line out; a change keeps its base.
    assert.match(doc, /<div class="lh-file">overlay\.ts<\/div>/)
    assert.doesNotMatch(bare, /lh-file/)
    assert.match(against, /<div class="lh-file">against main @ abc1234<\/div>/)
  })

  it('ships one stylesheet with the tokens, the view and the faces in it', () => {
    const css = fs.readFileSync(
      path.join(host, 'node_modules/@tiniestfox/longhand/dist/view.css'),
      'utf8',
    )
    assert.ok(css.includes('--tf-color-ground'))
    assert.ok(css.includes('.lh-code'))
    assert.ok(css.includes('.tf-syn-keyword'))
    assert.ok(css.includes("font-family:'Fraunces'"))
    assert.ok(!css.includes('@import'))
  })
})
