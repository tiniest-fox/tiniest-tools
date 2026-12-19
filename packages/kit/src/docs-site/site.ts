// # A tool's docs site
//
// One tool's setup page, built into a folder a static server can serve as it is: the
// page's markdown as HTML and again as markdown, one stylesheet, the faces and the mark. The
// folder is the whole site, and each tool's `docs/Dockerfile` copies it into a server of its
// own, which runs the kit's `nginx.conf`.
//
// The two copies of the page say the same thing, because both are drawn from the one
// `setup.md`: each opens with the tool's folder on GitHub, and each sends a relative link to
// the file it names there. `index.md` is for an agent, which the HTML's head points to and
// which the server returns at `/` to a request that asks for markdown.
//
// Everything but the two pages is named by a hash of its content. A docs site sits behind
// Cloudflare, which caches a stylesheet or a mark by its address for hours; at a fixed name,
// a deploy could be answered by an earlier build's copy, or by another tool's if the same
// name was fetched while another container answered the domain. A hashed name is a new
// address whenever the content changes, so it can be cached for good.
//
// Themed from the tool's `ToolConfig` like every screen the tool draws, so the page is in
// its ground, accent and serif, and follows the system between light and dark. It carries
// no script and loads nothing from another origin: every face is a file beside the page,
// and the favicon is embedded in its head.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '../json.ts'
import { faviconLink } from '../ui/favicon.ts'
import { FONT_FILES, type FontFile } from '../ui/fonts.ts'
import { themeCss, type ToolConfig } from '../ui/theme.ts'
import { escapeHtml, markdownForSite, renderMarkdown } from './render.ts'

/** Where this repository's files and folders are read on GitHub, on `main`. */
const BLOB = 'https://github.com/tiniest-fox/tiniest-tools/blob/main/'
const TREE = 'https://github.com/tiniest-fox/tiniest-tools/tree/main/'

/**
 * A file of this repository on GitHub, by its path from the root.
 *
 * `main`, not the commit a site was built from: a reader following a link wants the file
 * as it is now, and a site is rebuilt whenever it is deployed.
 */
export const githubFile = (repoPath: string): string => BLOB + repoPath

/** A folder of this repository on GitHub, by its path from the root, on `main` as `githubFile` is. */
export const githubFolder = (repoPath: string): string => TREE + repoPath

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
  /** The tool's folder on GitHub (`githubFolder`), which both copies of the page open with. */
  readonly repository: string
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
    typeof value['github'] === 'string' &&
    typeof value['repository'] === 'string'
  )
}

/** The prose rules, the page's own, beside the shared base every tool's UI loads. */
const PAGE_CSS = new URL('./page.css', import.meta.url)
const BASE_CSS = new URL('../ui/base.css', import.meta.url)

/** A file's content as the short hash its name carries. Ten hex digits: a name, not a seal. */
const hashOf = (data: string | Buffer): string =>
  createHash('sha256').update(data).digest('hex').slice(0, 10)

/** `name.ext` as `name.<hash>.ext`. */
function hashed(file: string, data: string | Buffer): string {
  const ext = path.extname(file)
  return `${file.slice(0, file.length - ext.length)}.${hashOf(data)}${ext}`
}

/** A face as it ships: its bytes, and its file name in the site's `fonts/`, hashed. */
interface Face {
  readonly face: FontFile
  readonly data: Buffer
  readonly name: string
}

/** A face read from its package and named for the site. */
function faceOf(face: FontFile): Face {
  const data = fs.readFileSync(face.url)
  return { face, data, name: hashed(path.basename(face.url.pathname), data) }
}

/**
 * One `@font-face` rule. `swap`, as the kit's `fonts.css` has it: the faces are separate
 * files here, so text shows at once in the fallback rather than waiting on them.
 */
function fontFace({ face, name }: Face): string {
  const range = face.unicodeRange === null ? '' : `\n  unicode-range: ${face.unicodeRange};`
  return `@font-face {
  font-family: '${face.family}';
  font-style: ${face.style};
  font-weight: ${face.weight};
  font-display: swap;
  src: url(fonts/${name}) format('woff2');${range}
}`
}

/** The site's one stylesheet: faces, the tool's theme, the shared base, then the prose. */
function stylesheet(site: DocsSite, faces: readonly Face[]): string {
  return [
    `/* ${site.name}'s docs site, built by the kit's \`kit-docs\`. Generated; never edited. */`,
    ...faces.map(fontFace),
    themeCss(site.config),
    fs.readFileSync(BASE_CSS, 'utf8'),
    fs.readFileSync(PAGE_CSS, 'utf8'),
  ].join('\n\n')
}

/** The names the page loads its stylesheet and its mark by. */
interface Assets {
  readonly css: string
  readonly mark: string
}

/**
 * The page: the head, a header naming the tool and linking its folder on GitHub, the
 * markdown, and a footer naming its source.
 */
function page(site: DocsSite, title: string, body: string, assets: Assets): string {
  const name = escapeHtml(site.name)
  const source = escapeHtml(site.github)
  const repo = escapeHtml(site.repository)
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
${faviconLink(site.favicon)}
<link rel="stylesheet" href="${assets.css}">
<link rel="alternate" type="text/markdown" href="index.md" title="This page as markdown">
</head>
<body class="tf-root tf-doc-page">
<header class="tf-doc-head"><img src="${assets.mark}" alt="" width="20" height="20"><span>${name}</span><a class="tf-doc-repo" href="${repo}">${name} on GitHub</a></header>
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
  const markdown = fs.readFileSync(site.source, 'utf8')
  const { title, html } = renderMarkdown(markdown, site.github)
  const faces = [...site.serif, ...FONT_FILES].map(faceOf)
  const css = stylesheet(site, faces)
  const assets: Assets = { css: hashed('site.css', css), mark: hashed('mark.svg', site.favicon) }
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(path.join(out, 'fonts'), { recursive: true })
  const written: string[] = []
  const write = (rel: string, data: string | Buffer): void => {
    fs.writeFileSync(path.join(out, rel), data)
    written.push(rel)
  }
  write('index.html', page(site, title ?? site.name, html, assets))
  write(
    'index.md',
    markdownForSite(markdown, site.github, `[${site.name} on GitHub](${site.repository})`),
  )
  write(assets.css, css)
  write(assets.mark, site.favicon)
  for (const face of faces) write(`fonts/${face.name}`, face.data)
  return written
}

// ## Deploying a site
//
// How any tool's site is built, run and put on a subdomain such as `stillroom.tiniestfox.com`.
// None of it is on the pages themselves: their reader is installing the tool, not hosting
// its docs.
//
// `pnpm docs:site` in a tool's package builds its site into `docs/dist/`. The tool's
// `docs/Dockerfile` builds the same folder and serves it with nginx on port 80, by the kit's
// `nginx.conf`: markdown or HTML at `/` by the request's `Accept`, the two pages never held
// by a shared cache, and every hashed file cached for good. The Dockerfile's context is the
// repository root, because the builder is the kit's; the root's `.dockerignore` keeps
// dependencies and the local-only folders out of it.
//
// ```bash
// docker build -f packages/stillroom/docs/Dockerfile -t stillroom-docs .
// docker run --rm -p 8080:80 stillroom-docs   # the page at http://localhost:8080
// curl -H 'Accept: text/markdown' http://localhost:8080/   # the page as markdown
// ```
//
// In Dokploy, one application per tool deploys it straight from this repository: build type
// **Dockerfile**, Dockerfile path `packages/<tool>/docs/Dockerfile`, build context `.`, and a
// domain on container port 80. Each deploy is a whole new site; nothing needs purging from
// Cloudflare after it, because the pages are never cached there and every other file has a
// new name when its content changes.
