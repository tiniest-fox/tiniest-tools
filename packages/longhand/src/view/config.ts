// # longhand's theme
//
// longhand in the shared design language: white ground, coral, Fraunces — the values the
// document-view study was drawn and chosen in (`.atelier/2026-10/doc-view/2026-10-22-final/`,
// which read walkdown's theme). Everything the kit derives from them reaches the view as
// `--tf-*` through `tokens.css`, and `view.css` reads them. No additions: a replaced chunk's
// orange is the shared palette's `risk`. Only light was looked at; dark is the kit's
// derivation, unseen.

import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'

/** longhand's ground, accent and serif. */
export const LONGHAND: ToolConfig = {
  ground: 'white',
  accent: { light: '#ff8a65', dark: '#ff8a65' },
  serif: { family: "'Fraunces', Georgia, serif", weight: 500 },
}

/** The comment that opens `tokens.css`, which gives it its title. */
const HEADER = `/* # longhand's tokens
 *
 * Generated from \`src/view/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under longhand's config, which \`view.css\` reads. */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(LONGHAND)
}
