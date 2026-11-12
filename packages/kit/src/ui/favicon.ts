// # A tool's favicon
//
// The icon a browser tab shows for a tool's page, and the tag that puts it in the page's
// head. Every page head a tool writes — served, published, exported, or a sealed page's
// gate — takes the tag from here, so a page that travels as one file keeps its icon and a
// new page cannot forget it.
//
// The icon is embedded as a `data:` URL rather than linked: a published page is opened
// over `file://` or from a host that serves nothing beside it, and an `href` to a file
// would be a request that leaves the page and finds nothing. Percent-encoded rather than
// base64, because SVG is text and comes out smaller that way — and because it keeps this
// module pure, so it is checked under both the Node and the browser lib like the rest of
// `ui/`'s `.ts`.
//
// The colours are written into the SVG, never read from `--tf-*`: a favicon is its own
// document and cannot see the page's CSS. A media query is the one hook it gets to follow
// the OS theme.

import { mix } from './colour.ts'
import { GRAPHITE, type ToolConfig } from './theme.ts'

/*
 * The two-tone rule the tool-favicons study settled
 * (`.atelier/2026-11/tool-favicons/2026-11-12-final/`). The main shape is the accent in
 * both schemes. The second tone is the accent's tint toward white in light, and in dark the
 * accent mixed halfway to paper: a tint toward white on a dark tab strip would glare.
 * atelier's mark is not drawn by this rule — its dark main shape is paper — and supplies
 * its whole SVG instead.
 */
const LIGHT_TINT = 0.55
const DARK_SOFT = 0.5

/**
 * A mark drawn in its tool's accent, as a whole favicon SVG.
 *
 * `body` is the mark's shapes on a 100×100 grid, filled by class: `a` for the main tone,
 * `b` for the second. No tile behind it, as atelier's has none — a tab strip, a bookmark
 * bar and a history list each draw their own ground, and a tile would sit on all three.
 */
export function toolFavicon(config: ToolConfig, body: string): string {
  const { light, dark } = config.accent
  const style =
    `.a{fill:${light}}.b{fill:${mix(light, '#ffffff', LIGHT_TINT)}}` +
    `@media(prefers-color-scheme:dark){.a{fill:${dark}}.b{fill:${mix(dark, GRAPHITE.light.paper, DARK_SOFT)}}}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><style>${style}</style>${body}</svg>`
}

/**
 * The `<link>` a page head carries for a favicon, with the SVG embedded in it.
 *
 * Quoted with `"`, which `encodeURIComponent` always escapes, so no SVG can end the
 * attribute early.
 */
export function faviconLink(svg: string): string {
  return `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(svg)}">`
}
