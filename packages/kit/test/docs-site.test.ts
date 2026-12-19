import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { pathToFileURL } from 'node:url'
import { markdownForSite, renderMarkdown, resolveLink } from '../src/docs-site/render.ts'
import {
  buildDocsSite,
  githubFile,
  githubFolder,
  isDocsSite,
  type DocsSite,
} from '../src/docs-site/site.ts'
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

it('writes the markdown with relative links sent to GitHub and the opening under the title', () => {
  const md = markdownForSite(SAMPLE, SOURCE, '[tool on GitHub](https://example.com/tool)')
  assert.ok(md.startsWith('# Setting up tool\n\n[tool on GitHub](https://example.com/tool)\n\n'))
  assert.match(md, /\[the terms\]\(https:\/\/github\.com\/[^)]*\/packages\/tool\/docs\/terms\.md\)/)
  assert.match(md, /\[the README\]\(https:\/\/github\.com\/[^)]*\/packages\/tool\/README\.md\)/)
  assert.match(md, /\[a section\]\(#ways-it-runs\)/)
  // Everything else is the author's, byte for byte.
  assert.ok(md.includes('with <b>raw</b> HTML.'))
  assert.ok(md.includes("```ts\nconst x = 'y'\n```"))
  // A link whose text spells its own path keeps its text; a page with no title gets the opening first.
  assert.equal(
    markdownForSite('[./a.md](./a.md)\n', SOURCE, 'O'),
    `O\n\n[./a.md](${resolveLink('./a.md', SOURCE)})\n`,
  )
})

/** A site built from `markdown` into a scratch folder, and the files it wrote. */
function build(
  markdown: string,
  name = 'kit-docs',
  config = CONFIG,
): { out: string; files: string[] } {
  const dir = scratchDir(name)
  fs.writeFileSync(path.join(dir, 'setup.md'), markdown)
  const site: DocsSite = {
    name: 'tool',
    config,
    serif: [],
    favicon: toolFavicon(config, '<rect class="a" width="100" height="100"/>'),
    source: pathToFileURL(path.join(dir, 'setup.md')),
    github: SOURCE,
    repository: githubFolder('packages/tool'),
  }
  assert.ok(isDocsSite(site))
  const out = path.join(dir, 'out')
  return { out, files: buildDocsSite(site, out) }
}

it('builds a folder with the page, its theme and its faces, and no script or other origin', () => {
  const { out, files } = build(SAMPLE)
  assert.ok(files.includes('index.html') && files.includes('index.md'))
  assert.ok(files.some((f) => f.startsWith('fonts/') && f.endsWith('.woff2')))
  for (const f of files) assert.ok(fs.existsSync(path.join(out, f)), f)

  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
  assert.match(html, /<title>Setting up tool<\/title>/)
  assert.match(html, /<link rel="alternate" type="text\/markdown" href="index\.md"/)
  const repo = 'https://github.com/tiniest-fox/tiniest-tools/tree/main/packages/tool'
  assert.ok(html.includes(`<a class="tf-doc-repo" href="${repo}">`))
  assert.ok(fs.readFileSync(path.join(out, 'index.md'), 'utf8').includes(`(${repo})`))
  assert.doesNotMatch(html, /<script/i)
  // Nothing the page loads names an origin: only links (`<a href>`) may.
  for (const m of html.matchAll(/<(link|img)\b[^>]*\b(?:href|src)="([^"]*)"/g))
    assert.doesNotMatch(m[2] ?? '', /^(https?:)?\/\//, m[0])

  const cssName = files.find((f) => /^site\.[0-9a-f]{10}\.css$/.test(f))
  assert.ok(cssName !== undefined, 'the stylesheet is named by its hash')
  assert.ok(html.includes(`href="${cssName}"`))
  const css = fs.readFileSync(path.join(out, cssName), 'utf8')
  assert.match(css, /--tf-color-accent: #4f46c8/)
  assert.match(css, /@media \(prefers-color-scheme: dark\)/)
  assert.match(css, /\.tf-syn-keyword/)
  assert.doesNotMatch(css, /url\((https?:)?\/\//)
})

/** The stylesheet's name among a site's files. */
const stylesheetOf = (files: string[]): string | undefined =>
  files.find((f) => f.startsWith('site.'))

it('names the stylesheet, mark and faces by their content, so a changed one has a new address', () => {
  const a = build(SAMPLE, 'kit-docs-a').files
  const b = build(SAMPLE, 'kit-docs-b').files
  assert.deepEqual(a, b)
  for (const file of a.filter((f) => !f.startsWith('index.')))
    assert.match(file, /\.[0-9a-f]{10}\.[a-z0-9]+$/, file)
  // The theme is in the stylesheet, so another accent is another name.
  const other = build(SAMPLE, 'kit-docs-c', {
    ...CONFIG,
    accent: { light: '#000000', dark: '#ffffff' },
  }).files
  assert.notEqual(stylesheetOf(other), stylesheetOf(a))
})

it('refuses a module export that is not a site', () => {
  assert.equal(isDocsSite({ name: 'tool' }), false)
  assert.equal(isDocsSite(null), false)
})
