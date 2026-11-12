// # A tool's favicon
//
// The two-tone rule each tool's mark is coloured by, and the tag that embeds it.

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { faviconLink, toolFavicon } from '../src/ui/favicon.ts'
import type { ToolConfig } from '../src/ui/theme.ts'

const IRIS: ToolConfig = {
  ground: 'white',
  accent: { light: '#4f46c8', dark: '#8c86e6' },
  serif: { family: "'Literata', Georgia, serif", weight: 500 },
}

/** The SVG a favicon link carries, decoded back out of its `href`. */
function embedded(link: string): string {
  const href =
    /^<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,([^"]+)">$/.exec(link)
  assert.ok(href?.[1] !== undefined, link)
  return decodeURIComponent(href[1])
}

describe('a tool favicon', () => {
  it('fills the main shape with the accent and the second with its tint, and follows the OS into dark', () => {
    const svg = toolFavicon(IRIS, '<rect class="a" width="10" height="10"/>')
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 100 100"/)
    assert.ok(svg.includes('<rect class="a" width="10" height="10"/></svg>'))
    // The study's values: light's tint is 55% to white, dark's second tone halfway to paper.
    assert.ok(svg.includes('.a{fill:#4f46c8}.b{fill:#b0ace6}'), svg)
    assert.ok(
      svg.includes('@media(prefers-color-scheme:dark){.a{fill:#8c86e6}.b{fill:#c2beed}}'),
      svg,
    )
  })

  it('embeds the SVG whole, so the page links nothing, and no quote in it ends the attribute', () => {
    const svg = '<svg><style>.a{fill:#000}</style><path d="M0 0H1" class="a"/></svg>'
    const link = faviconLink(svg)
    assert.equal(embedded(link), svg)
    assert.equal(link.split('"').length, 7)
  })
})
