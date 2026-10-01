import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'

/*
 * stillroom in the shared design language: white ground, a still teal, Literata — the
 * values picked in the review round (`.atelier/2026-10/stillroom-review/2026-10-01-final/`).
 * Everything the kit derives from these three reaches the page as `--tf-*` through
 * `tokens.css`, and `page.css` reads them. No additions: the page draws nothing the shared
 * palette lacks. Only light was looked at; dark is the kit's derivation, unseen.
 */
export const STILLROOM: ToolConfig = {
  ground: 'white',
  accent: { light: '#2a7f7a', dark: '#4fb0a9' },
  serif: { family: "'Literata', Georgia, serif", weight: 500 },
}

const HEADER = `/*
 * Generated from \`src/page/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under stillroom's config, which \`page.css\` reads.
 */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(STILLROOM)
}
