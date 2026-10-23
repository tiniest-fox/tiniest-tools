import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'

/*
 * margin in the shared design language: white ground, iris, Literata — stillroom's accent and
 * serif, which the PR review round chose for this page
 * (`.atelier/2026-10/pr-review-page/2026-10-22-final/group-rail-v2.tsx`). Everything the kit
 * derives from them reaches the page as `--tf-*` through `tokens.css`, and `page.css` reads
 * them. No additions: the page draws nothing the shared palette lacks. Only light was looked
 * at; dark is the kit's derivation, unseen.
 */
export const MARGIN: ToolConfig = {
  ground: 'white',
  accent: { light: '#4f46c8', dark: '#8c86e6' },
  serif: { family: "'Literata', Georgia, serif", weight: 500 },
}

const HEADER = `/*
 * Generated from \`src/page/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under margin's config, which \`page.css\` reads.
 */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(MARGIN)
}
