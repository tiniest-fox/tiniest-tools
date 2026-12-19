// # A tool's docs site
//
// One tool's setup page, built into a folder a static server can serve as it is: the
// page's markdown as HTML, one stylesheet, the faces and the mark. The folder is the whole
// site, and each tool's `docs/Dockerfile` copies it into a server of its own.
//
// Themed from the tool's `ToolConfig` like every screen the tool draws, so the page is in
// its ground, accent and serif, and follows the system between light and dark. It carries
// no script and loads nothing from another origin: every face is a file beside the page,
// and the favicon is embedded in its head.

import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '../json.ts'
import { faviconLink } from '../ui/favicon.ts'
import { FONT_FILES, type FontFile } from '../ui/fonts.ts'
import { themeCss, type ToolConfig } from '../ui/theme.ts'
import { escapeHtml, renderMarkdown } from './render.ts'

/** Where this repository's files are read on GitHub, on `main`. */
const BLOB = 'https://github.com/tiniest-fox/tiniest-tools/blob/main/'

/**
 * A file of this repository on GitHub, by its path from the root.
 *
 * `main`, not the commit a site was built from: a reader following a link wants the file
 * as it is now, and a site is rebuilt whenever it is deployed.
 */
export const githubFile = (repoPath: string): string => BLOB + repoPath

/** What a tool hands the builder: everything about its site that is not the kit's. */
export interface DocsSite {
  /** The tool's name, as the page's header sets it. */
  readonly name: string
  readonly config: ToolConfig
  /** The files of the tool's serif, at the weight its config names. */
  readonly serif: readonly FontFile[]
  /** The tool's favicon, as a whole SVG. */
  readonly favicon: string
  /** The page's markdown on disk. */
  readonly source: URL
  /** Where that markdown is read on GitHub (`githubFile`), which relative links resolve against. */
  readonly github: string
}

/**
 * Whether a value is a `DocsSite`, for the command that imports one from a tool's module.
 * The config and the faces are taken on trust past their shape: a tool's own module wrote
 * them, and its type-check is what holds them to their types.
 */
export function isDocsSite(value: unknown): value is DocsSite {
  return (
    isObject(value) &&
    typeof value['name'] === 'string' &&
    isObject(value['config']) &&
    Array.isArray(value['serif']) &&
    typeof value['favicon'] === 'string' &&
    value['source'] instanceof URL &&
    typeof value['github'] === 'string'
  )
}

/** The prose rules, the page's own, beside the shared base every tool's UI loads. */
const PAGE_CSS = new URL('./page.css', import.meta.url)
const BASE_CSS = new URL('../ui/base.css', import.meta.url)

/** A face's file name in the site's `fonts/`. */
const fontName = (face: FontFile): string => path.basename(face.url.pathname)

/**
 * One `@font-face` rule. `swap`, as the kit's `fonts.css` has it: the faces are separate
 * files here, so text shows at once in the fallback rather than waiting on them.
 */
function fontFace(face: FontFile): string {
  const range = face.unicodeRange === null ? '' : `\n  unicode-range: ${face.unicodeRange};`
  return `@font-face {
  font-family: '${face.family}';
  font-style: ${face.style};
  font-weight: ${face.weight};
  font-display: swap;
  src: url(fonts/${fontName(face)}) format('woff2');${range}
}`
}

/** The site's one stylesheet: faces, the tool's theme, the shared base, then the prose. */
function stylesheet(site: DocsSite, faces: readonly FontFile[]): string {
  return [
    `/* ${site.name}'s docs site, built by the kit's \`kit-docs\`. Generated; never edited. */`,
    ...faces.map(fontFace),
    themeCss(site.config),
    fs.readFileSync(BASE_CSS, 'utf8'),
    fs.readFileSync(PAGE_CSS, 'utf8'),
  ].join('\n\n')
}

/** The page: the head, a header naming the tool, the markdown, and a footer naming its source. */
function page(site: DocsSite, title: string, body: string): string {
  const name = escapeHtml(site.name)
  const source = escapeHtml(site.github)
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
${faviconLink(site.favicon)}
<link rel="stylesheet" href="site.css">
</head>
<body class="tf-root tf-doc-page">
<header class="tf-doc-head"><img src="favicon.svg" alt="" width="20" height="20"><span>${name}</span></header>
<main class="tf-doc">
${body}
</main>
<footer class="tf-doc-foot">This page is <a href="${source}">${name}'s docs/setup.md</a>, built to HTML.</footer>
</body>
</html>
`
}

/**
 * Builds a tool's site into `out`, emptied first, and returns the files written.
 *
 * The page is titled by the markdown's first `#` heading, and by the tool's name when it
 * has none.
 */
export function buildDocsSite(site: DocsSite, out: string): string[] {
  const { title, html } = renderMarkdown(fs.readFileSync(site.source, 'utf8'), site.github)
  const faces = [...site.serif, ...FONT_FILES]
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(path.join(out, 'fonts'), { recursive: true })
  const written: string[] = []
  const write = (rel: string, data: string | Buffer): void => {
    fs.writeFileSync(path.join(out, rel), data)
    written.push(rel)
  }
  write('index.html', page(site, title ?? site.name, html))
  write('site.css', stylesheet(site, faces))
  write('favicon.svg', site.favicon)
  for (const face of faces) write(`fonts/${fontName(face)}`, fs.readFileSync(face.url))
  return written
}
