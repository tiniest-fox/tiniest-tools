import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'
import { toolFavicon } from '@tiniestfox/kit/ui/favicon'

/*
 * stillroom in the shared design language: white ground, iris, Literata. The ground and
 * serif are the review round's (`.atelier/2026-10/stillroom-review/2026-10-01-final/`); iris
 * replaced its teal in the Board round (`.atelier/2026-10/stillroom-board/2026-10-02-final/`).
 * Everything the kit derives from these three reaches the page as `--tf-*` through
 * `tokens.css`, and `page.css` reads them. No additions: the page draws nothing the shared
 * palette lacks. Only light was looked at; dark is the kit's derivation, unseen.
 */
export const STILLROOM: ToolConfig = {
  ground: 'white',
  accent: { light: '#4f46c8', dark: '#8c86e6' },
  serif: { family: "'Literata', Georgia, serif", weight: 500 },
}

/** The flask's outline: a round body, its neck and its lip. */
const FLASK =
  '<circle cx="46" cy="62" r="32"/><rect x="37" y="12" width="18" height="30"/>' +
  '<rect x="32" y="8" width="28" height="8" rx="2"/>'

/**
 * stillroom's favicon: a round-bottomed flask, glass above the liquid line and liquid below
 * it, with a gap between the two. The mark chosen in `.atelier/2026-11/tool-favicons/2026-11-12-final/desk-objects.tsx`, at its saved values, in the
 * kit's two tones of iris.
 */
export const FAVICON = toolFavicon(
  STILLROOM,
  '<defs><clipPath id="up"><rect width="100" height="58.5"/></clipPath>' +
    '<clipPath id="dn"><rect y="61.5" width="100" height="100"/></clipPath></defs>' +
    `<g class="a" clip-path="url(#up)">${FLASK}</g><g class="b" clip-path="url(#dn)">${FLASK}</g>`,
)

const HEADER = `/*
 * Generated from \`src/page/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under stillroom's config, which \`page.css\` reads.
 */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(STILLROOM)
}
