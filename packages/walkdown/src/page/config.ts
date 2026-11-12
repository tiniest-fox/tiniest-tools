import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'
import { toolFavicon } from '@tiniestfox/kit/ui/favicon'

/*
 * walkdown in the shared design language: white ground, coral, Fraunces. Everything the
 * kit derives from these three — the neutrals, the claim-kind hues' tints and text, coral's
 * text and hover, the shared faces — reaches the page as `--tf-*` through `tokens.css`, and
 * `theme.css` names each for Tailwind.
 *
 * The additions are what only the page draws. Diff lines and syntax hues are the kit's.
 */
export const WALKDOWN: ToolConfig = {
  ground: 'white',
  // Coral clears nothing as text in light and is its own text shade in dark; the kit solves both.
  accent: { light: '#ff8a65', dark: '#ff8a65' },
  serif: { family: "'Fraunces', Georgia, serif", weight: 500 },
  additions: {
    // A `shift`'s After panel's hue. Dark keeps it; nobody has looked at that.
    sand: { light: '#d97706', dark: '#d97706' },
    // A gallery's full-screen view is dark in both schemes: a screenshot reads best there.
    sheet: { light: '#0a0a0b', dark: '#0a0a0b' },
    'on-sheet': { light: '#fafafa', dark: '#fafafa' },
    /*
     * A chart's series, first then second, from the data-chart round
     * (`.atelier/2026-10/data-chart/2026-10-01-final/`): a categorical pair, each clearing 3:1
     * on white as a mark, so a series is never ink, muted or coral, which already mean
     * something on the page. Dark is each hue's 400; nobody has looked at it.
     */
    'series-blue': { light: '#0b6bcb', dark: '#60a5fa' },
    'series-amber': { light: '#d97706', dark: '#fbbf24' },
  },
}

/**
 * walkdown's favicon: a staircase going down left to right, with a ball above its top step.
 * The mark chosen in `.atelier/2026-11/tool-favicons/2026-11-12-final/desk-objects.tsx`, at its saved values, in the kit's two tones of coral.
 */
export const FAVICON = toolFavicon(
  WALKDOWN,
  '<path class="a" d="M6 30H35.33V51.33H64.67V72.67H94V94H6Z"/>' +
    '<circle class="b" cx="20.67" cy="17" r="11"/>',
)

const HEADER = `/*
 * Generated from \`src/page/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under walkdown's config, which \`theme.css\` maps onto Tailwind.
 */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(WALKDOWN)
}
