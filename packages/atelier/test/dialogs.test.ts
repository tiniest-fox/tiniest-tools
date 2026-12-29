// # Dialogs over a website, against a real browser
//
// Small pages standing in for the ways a site covers itself, and for the ordinary ones that only
// look as though they do. What matters is that neither kind is mistaken for the other.

import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, describe, it } from 'node:test'
import type { Browser } from 'playwright'
import { listen } from '@tiniestfox/kit/listen'
import { clearDialogs, sentElsewhere } from '../src/cli/dialogs.ts'
import { launch } from '../src/cli/manifest.ts'
import { captureWebsite } from '../src/cli/website.ts'
import { pictureOf } from '../src/lib/picture.ts'

let browser: Browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser.close()
})

const STORY = `<main>${'<p>A long story about the town and its river.</p>'.repeat(80)}</main>`
const BOX = 'position:fixed;top:200px;left:400px;width:600px;height:400px;background:#fff'
const SHADE = 'position:fixed;inset:0;background:rgba(0,0,0,.6)'
const LOCKED = '<style>html,body{overflow:hidden;height:100%}</style>'

/** What clearing a page did: whether `#it` is still shown, how tall it is and what is left. */
async function cleared(html: string): Promise<{ shown: boolean; height: number; left: unknown }> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  try {
    await page.setContent(html)
    const { left } = await clearDialogs(page)
    const height = Number(await page.evaluate('document.documentElement.scrollHeight'))
    return { shown: await page.locator('#it').isVisible(), height, left }
  } finally {
    await page.close()
  }
}

/** Pages with something over them, which has to go and let the page scroll. */
const COVERED: Record<string, string> = {
  'a login dialog with a backdrop beside it': `${LOCKED}${STORY}<div style="${SHADE}"></div>
    <div id="it" role="dialog" style="${BOX}">Log in to go on <img alt=""></div>`,
  'a modal in the flow of a layer that is not fixed': `${LOCKED}
    <div style="height:100vh;overflow:hidden">${STORY}</div>
    <div style="position:relative;z-index:3;margin-top:-100vh;height:100vh;background:#0008">
    <div id="it" role="dialog" aria-modal="true" style="height:400px">Sign up</div></div>`,
  'a consent wall in a frame': `${LOCKED}${STORY}<div id="sp_message_container_1" style="${SHADE}">
    <iframe id="it" src="about:blank" style="width:100%;height:100%"></iframe></div>`,
  'a cookie banner with no role': `${LOCKED}${STORY}<div id="it" style="${BOX}">
    We use cookies. <button>Accept all</button><footer>Read more</footer></div>`,
  'a consent dialog in a shadow root': `${LOCKED}${STORY}<div><template shadowrootmode="open">
    <div style="${SHADE}"><section id="it">Your consent <button>Agree</button></section></div>
    </template></div>`,
}

describe('a covered page', { concurrency: true }, () => {
  for (const [what, html] of Object.entries(COVERED)) {
    it(`is cleared of ${what}`, async () => {
      // A shadow root in markup is only read when a page is parsed from the start.
      const { shown, height, left } = await cleared(`<!doctype html><body>${html}</body>`)
      assert.equal(shown, false)
      assert.equal(left, null)
      if (!what.includes('in the flow')) assert.ok(height > 2000, `only ${height} tall`)
    })
  }

  it('is said to be covered by a layer nothing explains', async () => {
    const { shown, left } = await cleared(
      `${LOCKED}${STORY}<div id="it" style="${SHADE}">Win a boat today</div>`,
    )
    assert.equal(shown, true)
    assert.equal(left, 'a layer over the page that says “Win a boat today”')
  })

  it('is said to be covered by a dialog that always comes back', async () => {
    const { left } = await cleared(`${STORY}<script>
      const put = () => { document.querySelector('[role=dialog]')?.remove()
        document.body.insertAdjacentHTML('beforeend',
          '<div role="dialog" style="${BOX}">Log in</div>') }
      put(); new MutationObserver((all) => {
        if (all.some((one) => one.target.role === 'dialog')) put()
      }).observe(document.body, { attributes: true, subtree: true })
    </script>`)
    assert.equal(left, 'a dialog that keeps coming back')
  })
})

/** Pages with nothing over them, whose `#it` has to stay where it is. */
const ORDINARY: Record<string, string> = {
  'a fixed header': `<header id="it" style="position:fixed;top:0;width:100%;height:80px;
    z-index:99">Shop <a>Sign in</a></header>${STORY}`,
  'a fixed menu with a cookie settings link': `<nav id="it" style="position:fixed;left:0;top:0;
    width:300px;height:100vh;z-index:99">Home <a>User Agreement</a> <a>Privacy</a>
    <a class="cookie-settings">Cookies</a></nav>${STORY}`,
  'words about cookies in the page': `<div id="it">We bake cookies. <button>Accept</button></div>
    ${STORY}`,
  'a whole app in a fixed layer': `${LOCKED}<div id="it" style="position:fixed;inset:0;
    overflow:auto;z-index:20">${STORY}<footer>Cookies <a>Accept</a></footer></div>`,
  'a tall fixed hero the page scrolls over': `<div id="it" style="position:fixed;inset:0;
    z-index:0">Spring</div><div style="position:relative;margin-top:100vh">${STORY}</div>`,
  'a dialog that is not open': `${STORY}<div role="dialog" style="display:none">Log in</div>
    <p id="it">The end</p>`,
}

describe('an ordinary page', { concurrency: true }, () => {
  for (const [what, html] of Object.entries(ORDINARY)) {
    it(`keeps ${what}`, async () => {
      const { shown, left } = await cleared(html)
      assert.deepEqual({ shown, left }, { shown: true, left: null })
    })
  }
})

it('knows a sign-in page from the page asked for', () => {
  const login = 'https://a.example/accounts/login/?next=%2Fshop'
  assert.match(sentElsewhere('https://a.example/shop', login) ?? '', /a\.example\/accounts\/login/)
  assert.match(sentElsewhere('https://a.example/', 'https://consent.a.example/m') ?? '', /consent/)
  assert.equal(sentElsewhere(login, login), null)
  assert.equal(sentElsewhere('https://a.example/', 'https://a.example/signing-day'), null)
})

describe('a capture', { concurrency: true }, () => {
  /** Captures one page served for real, which is what gives it an address. */
  const captured = async (html: string): ReturnType<typeof captureWebsite> => {
    const server = http.createServer((_, res) => {
      res.setHeader('content-type', 'text/html')
      res.end(`<!doctype html><body>${html}</body>`)
    })
    const port = await listen(server, 0, 0)
    try {
      return await captureWebsite(browser, `http://127.0.0.1:${port}/`, null)
    } finally {
      server.close()
    }
  }

  it('reaches the bottom of a page a dialog was holding still', async () => {
    const taken = await captured(COVERED['a login dialog with a backdrop beside it'] ?? '')
    assert.ok(taken.picture !== null)
    assert.equal(taken.covered, null)
    assert.ok((pictureOf(taken.picture)?.height ?? 0) > 2000)
  })

  it('says what is over a picture it could not clear', async () => {
    const taken = await captured(`${LOCKED}${STORY}<div style="${SHADE}">Win a boat today</div>`)
    assert.ok(taken.picture !== null)
    assert.match(taken.covered ?? '', /Win a boat/)
  })

  it('starts from the top of a page that moves itself', async () => {
    const taken = await captured(`<div style="height:60px;background:#f00"></div>${STORY}
      <script>addEventListener('scroll', () => setTimeout(() => {
        if (scrollY === 0 && !window.moved) { window.moved = true; scrollTo(0, 500) }
      }, 50))</script>`)
    assert.ok(taken.picture !== null)
    const page = await browser.newPage()
    await page.setContent(`<img src="data:image/jpeg;base64,${taken.picture.toString('base64')}">`)
    const red = await page.evaluate(`(async () => {
      const img = document.querySelector('img'); await img.decode()
      const at = new OffscreenCanvas(1, 1).getContext('2d')
      at.drawImage(img, -700, -30); return at.getImageData(0, 0, 1, 1).data[0] > 200
        && at.getImageData(0, 0, 1, 1).data[1] < 60 })()`)
    await page.close()
    assert.equal(red, true)
  })
})
