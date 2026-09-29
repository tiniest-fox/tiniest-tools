import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import type { Browser, Page } from 'playwright'
import { launchChromium } from '../src/browser.ts'

const KIT = path.resolve(import.meta.dirname, '..')

/** dom.ts as a classic script that puts its exports on `window.kitDom`. */
function domScript(): string {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-dom-'))
  const tsc = path.join(KIT, 'node_modules', '.bin', 'tsc')
  execFileSync(tsc, ['-p', path.join(KIT, 'tsconfig.build.json'), '--outDir', out])
  const js = fs.readFileSync(path.join(out, 'dom.js'), 'utf8')
  const names = [...js.matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1])
  return `${js.replaceAll(/^export /gm, '')}\nwindow.kitDom = { ${names.join(', ')} }`
}

const PAGE = `<!doctype html><body style="margin:0;font:16px/20px monospace">
  <div id="clear" style="background:rgba(0,0,0,0)">clear</div>
  <div id="modern" style="background:rgb(0 0 0 / 0%)">modern</div>
  <div id="solid" style="background:#fff">solid</div>
  <div id="faded" style="opacity:.5"><span id="inner" style="opacity:.5">faint</span></div>
  <div id="texts"> <b>one</b> <script>var x</script><i>two</i> </div>
  <div id="ellipsis" style="width:40px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">a long line</div>
  <div id="scrollx" style="width:40px;height:20px;overflow-x:auto;overflow-y:hidden">a<br>b<br>c</div>
  <div id="under" style="position:absolute;top:300px;left:0;width:100px;height:20px">under</div>
  <div id="cover" style="position:absolute;top:300px;left:0;width:100px;height:20px;background:#000"></div>
</body>`

/** Expressions evaluated in the page, over its elements by id. */
const byId = (id: string): string => `document.getElementById('${id}')`
const q = (id: string): string => `kitDom.paints(${byId(id)})`
const kind = (id: string, axis: string): string => `kitDom.clipKind(${byId(id)}, '${axis}')`
const over = (id: string): string => `kitDom.above(${byId(id)}, 10, 310).map((e) => e.id)`

const browser: Browser | null = await launchChromium(() => import('playwright'), 'kit').catch(
  () => null,
)
const skip = browser === null ? 'no browser launches: npx playwright install chromium' : false

describe('dom, in a browser', { skip }, () => {
  let page: Page
  before(async () => {
    if (browser === null) return
    page = await browser.newPage()
    await page.setContent(PAGE)
    await page.addScriptTag({ content: domScript() })
  })
  after(() => browser?.close())

  /** What an expression evaluates to in the page, unchecked: the assertions are the check. */
  const ask = async (fn: string): Promise<unknown> => {
    const value: unknown = await page.evaluate(fn)
    return value
  }

  it('paints only what puts colour on screen, whatever syntax the colour is in', async () => {
    assert.deepEqual(await ask(`[${q('clear')}, ${q('modern')}, ${q('solid')}]`), [
      false,
      false,
      true,
    ])
  })

  it('multiplies opacity to the root, or up to a stop', async () => {
    const inner = `document.getElementById('inner')`
    assert.equal(await ask(`kitDom.opacityThrough(${inner})`), 0.25)
    assert.equal(
      await ask(`kitDom.opacityThrough(${inner}, document.getElementById('faded'))`),
      0.5,
    )
  })

  it('finds the text a person could read, and skips blanks and scripts', async () => {
    const texts = `kitDom.textNodesIn(document.getElementById('texts')).map((t) => t.data)`
    assert.deepEqual(await ask(texts), ['one', 'two'])
  })

  it('reads intent off the CSS, on the axis that overflows', async () => {
    assert.deepEqual(
      await ask(`[${kind('ellipsis', 'x')}, ${kind('scrollx', 'x')}, ${kind('scrollx', 'y')}]`),
      ['ellipsis', 'scroll', 'hidden'],
    )
  })

  it('names what is stacked over an element at a point, and nothing over one on top', async () => {
    assert.deepEqual(await ask(over('under')), ['cover'])
    assert.deepEqual(await ask(over('cover')), [])
  })
})
