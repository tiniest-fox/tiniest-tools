import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'
import { toolFavicon } from '@tiniestfox/kit/ui/favicon'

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

/**
 * margin's favicon: a page with its corner folded and a note tab sticking out past its right
 * edge. The mark chosen in `.atelier/2026-11/tool-favicons/2026-11-12-final/desk-objects.tsx`, at its saved values, in the kit's two tones of iris. Not
 * the gate's lockup (`mark.ts`), which is drawn in the page's own colours.
 */
export const FAVICON = toolFavicon(
  MARGIN,
  '<path class="a" d="M14 6H60L78 24V94H14Z"/><path class="b" d="M60 6V24H78Z"/>' +
    '<rect class="b" x="70" y="67" width="26" height="18" rx="3"/>',
)

const HEADER = `/*
 * Generated from \`src/page/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under margin's config, which \`page.css\` reads.
 */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(MARGIN)
}
