import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'

/*
 * walkdown in the shared design language: white ground, coral, Fraunces. Everything the
 * kit derives from these three — the neutrals, the claim-kind hues' tints and text, coral's
 * text and hover, the shared faces — reaches the page as `--tf-*` through `tokens.css`, and
 * `theme.css` names each for Tailwind.
 *
 * The additions are what only the page draws. Diff lines are the kit's; their syntax hues
 * are not, because nothing else sets code in colour.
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
     * Syntax colour, from the annotated-code round. Light is GitHub Light's hues (keyword
     * #cf222e, string #0a3069, number and constant #0550ae, JSX tag #116329, capitalised
     * name #953800, call #8250df, comment #6e7781), each mixed toward black until it clears
     * 4.5:1 on `added-bg` and on `removed-bg`, since `diff` colours a removed line too; call
     * and comment are the two that moved. Dark is GitHub Dark's, as published: each already
     * clears 4.5:1 on the dark diff grounds and on `raised`. Nobody has looked at dark.
     */
    'syntax-keyword': { light: '#cf222e', dark: '#ff7b72' },
    'syntax-string': { light: '#0a3069', dark: '#a5d6ff' },
    'syntax-constant': { light: '#0550ae', dark: '#79c0ff' },
    'syntax-tag': { light: '#116329', dark: '#7ee787' },
    'syntax-name': { light: '#953800', dark: '#ffa657' },
    'syntax-call': { light: '#7f4edb', dark: '#d2a8ff' },
    'syntax-comment': { light: '#656d77', dark: '#8b949e' },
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

const HEADER = `/*
 * Generated from \`src/page/config.ts\` by \`pnpm tokens\`; a test fails until it is rerun.
 * The shared \`--tf-*\` values under walkdown's config, which \`theme.css\` maps onto Tailwind.
 */
`

/** What `tokens.css` holds. */
export function tokensCss(): string {
  return HEADER + themeCss(WALKDOWN)
}
