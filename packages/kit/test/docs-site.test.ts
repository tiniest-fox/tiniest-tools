import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { pathToFileURL } from 'node:url'
import { renderMarkdown, resolveLink } from '../src/docs-site/render.ts'
import { buildDocsSite, githubFile, isDocsSite, type DocsSite } from '../src/docs-site/site.ts'
import { toolFavicon } from '../src/ui/favicon.ts'
import { scratchDir } from '../src/scratch.ts'
import type { ToolConfig } from '../src/ui/theme.ts'

const SOURCE = githubFile('packages/tool/docs/setup.md')

const SAMPLE = `# Setting up tool

Some **bold**, *slanted* and \`inline\` text, with <b>raw</b> HTML.

## Ways it runs

| command | what |
|---|:-:|
| \`tool dev\` | serves |

- [the terms](./terms.md)
- [the README](../README.md)
- [a section](#ways-it-runs) and [elsewhere](https://example.com/x)

\`\`\`ts
const x = 'y'
\`\`\`
`

const CONFIG: ToolConfig = {
  ground: 'white',
  accent: { light: '#4f46c8', dark: '#8c86e6' },
  serif: { family: "'Serif', Georgia, serif", weight: 500 },
}

it('resolves a relative link to the file on GitHub, and leaves fragments and URLs alone', () => {
  const base = 'https://github.com/tiniest-fox/tiniest-tools/blob/main/packages/tool/'
  assert.equal(resolveLink('./terms.md', SOURCE), `${base}docs/terms.md`)
  assert.equal(resolveLink('../README.md', SOURCE), `${base}README.md`)
  assert.equal(resolveLink('#why', SOURCE), '#why')
  assert.equal(resolveLink('https://example.com', SOURCE), 'https://example.com')
  assert.equal(resolveLink('mailto:a@b.c', SOURCE), 'mailto:a@b.c')
})

it('draws headings, tables, lists, links and code, and passes no raw HTML through', () => {
  const { title, html } = renderMarkdown(SAMPLE, SOURCE)
  assert.equal(title, 'Setting up tool')
  assert.match(html, /<h1 id="setting-up-tool">Setting up tool<\/h1>/)
  assert.match(html, /<h2 id="ways-it-runs">Ways it runs<\/h2>/)
  assert.match(html, /<strong>bold<\/strong>/)
  assert.match(html, /<em>slanted<\/em>/)
  assert.match(html, /<code>inline<\/code>/)
  assert.match(html, /&lt;b&gt;raw/)
  assert.match(
    html,
    /<thead><tr><th>command<\/th><th style="text-align:center">what<\/th><\/tr><\/thead>/,
  )
  assert.match(html, /<td><code>tool dev<\/code><\/td>/)
  assert.match(html, /href="https:\/\/github\.com\/[^"]*\/packages\/tool\/docs\/terms\.md"/)
  assert.match(html, /href="https:\/\/github\.com\/[^"]*\/packages\/tool\/README\.md"/)
  assert.match(html, /href="#ways-it-runs"/)
  // The fence is coloured on the server: `const` is a keyword, `'y'` a string.
  assert.match(html, /<pre class="tf-doc-code" data-lang="ts"><code>/)
  assert.match(html, /<span class="tf-syn-keyword">const<\/span>/)
  assert.match(html, /<span class="tf-syn-string">&#39;y&#39;<\/span>/)
})

it('gives two headings of one name two anchors', () => {
  const { html } = renderMarkdown('## A\n\n## A\n', SOURCE)
  assert.match(html, /id="a"/)
  assert.match(html, /id="a-1"/)
})

it('builds a folder with the page, its theme and its faces, and no script or other origin', () => {
  const dir = scratchDir('kit-docs')
  fs.writeFileSync(path.join(dir, 'setup.md'), SAMPLE)
  const site: DocsSite = {
    name: 'tool',
    config: CONFIG,
    serif: [],
    favicon: toolFavicon(CONFIG, '<rect class="a" width="100" height="100"/>'),
    source: pathToFileURL(path.join(dir, 'setup.md')),
    github: SOURCE,
  }
  assert.ok(isDocsSite(site))
  const out = path.join(dir, 'out')
  const files = buildDocsSite(site, out)
  assert.ok(files.includes('index.html') && files.includes('site.css'))
  assert.ok(files.some((f) => f.startsWith('fonts/') && f.endsWith('.woff2')))
  for (const f of files) assert.ok(fs.existsSync(path.join(out, f)), f)

  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
  assert.match(html, /<title>Setting up tool<\/title>/)
  assert.doesNotMatch(html, /<script/i)
  // Nothing the page loads names an origin: only links (`<a href>`) may.
  for (const m of html.matchAll(/<(link|img)\b[^>]*\b(?:href|src)="([^"]*)"/g))
    assert.doesNotMatch(m[2] ?? '', /^(https?:)?\/\//, m[0])

  const css = fs.readFileSync(path.join(out, 'site.css'), 'utf8')
  assert.match(css, /--tf-color-accent: #4f46c8/)
  assert.match(css, /@media \(prefers-color-scheme: dark\)/)
  assert.match(css, /\.tf-syn-keyword/)
  assert.doesNotMatch(css, /url\((https?:)?\/\//)
})

it('refuses a module export that is not a site', () => {
  assert.equal(isDocsSite({ name: 'tool' }), false)
  assert.equal(isDocsSite(null), false)
})
