// # longhand's theme
//
// longhand in the shared design language: white ground, coral, Fraunces — the values the
// document-view study was drawn and chosen in (`.atelier/2026-10/doc-view/2026-10-22-final/`,
// which read walkdown's theme). Everything the kit derives from them reaches the view as
// `--tf-*` through `tokens.css`, and `view.css` reads them. No additions: a replaced chunk's
// orange is the shared palette's `risk`. Only light was looked at; dark is the kit's
// derivation, unseen.

import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'
import { toolFavicon } from '@tiniestfox/kit/ui/favicon'

/** longhand's ground, accent and serif. */
export const LONGHAND: ToolConfig = {
  ground: 'white',
  accent: { light: '#ff8a65', dark: '#ff8a65' },
  serif: { family: "'Fraunces', Georgia, serif", weight: 500 },
}

/** The nib's outline, before its slit and breather hole are cut. */
const NIB = 'M50 92L26 54C24 40 31 24 34 6H66C69 24 76 40 74 54Z'

/**
 * longhand's favicon: a pen nib tilted to write, its slit and breather hole cut out and its
 * collar in the second tone. The mark chosen in `.atelier/2026-11/tool-favicons/2026-11-12-final/desk-objects.tsx`, at its saved values, in the kit's
 * two tones of coral.
 */
export const FAVICON = toolFavicon(
  LONGHAND,
  '<g transform="rotate(-20 50 50)">' +
    '<defs><clipPath id="collar"><rect width="100" height="26"/></clipPath></defs>' +
    `<path class="a" fill-rule="evenodd" d="${NIB}M44 50a6 6 0 1 0 12 0a6 6 0 1 0 -12 0ZM48.2 58H51.8L50.6 92H49.4Z"/>` +
    `<path class="b" clip-path="url(#collar)" d="${NIB}"/>` +
    '</g>',
)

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
