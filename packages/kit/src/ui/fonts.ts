/*
 * The shared faces' files, for a tool that inlines them into what it builds rather than
 * serving `fonts.css` beside it — walkdown's page is one self-contained file. The same
 * files `fonts.css` declares, with what its `@font-face` rules say about each; a test holds
 * the two together, so a face added to one and not the other fails rather than falls back.
 */

export interface FontFile {
  readonly family: string
  readonly style: 'normal' | 'italic'
  /** A CSS `font-weight` value: one weight, or a variable file's range. */
  readonly weight: string
  /** The `unicode-range` its rule carries, or `null` for a file that covers everything asked of it. */
  readonly unicodeRange: string | null
  readonly url: URL
}

/** The latin subset's range, as Fontsource cuts it; a tool's own face split the same way takes it. */
export const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
/** The latin-ext subset's range, as Fontsource cuts it. */
export const LATIN_EXT =
  'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'

const file = (name: string): URL => new URL(`./fonts/${name}.woff2`, import.meta.url)

export const FONT_FILES: readonly FontFile[] = [
  {
    family: 'Instrument Sans',
    style: 'normal',
    weight: '400 700',
    unicodeRange: LATIN,
    url: file('instrument-sans-latin-wght-normal'),
  },
  {
    family: 'Instrument Sans',
    style: 'normal',
    weight: '400 700',
    unicodeRange: LATIN_EXT,
    url: file('instrument-sans-latin-ext-wght-normal'),
  },
  {
    family: 'Instrument Sans',
    style: 'italic',
    weight: '400 700',
    unicodeRange: LATIN,
    url: file('instrument-sans-latin-wght-italic'),
  },
  {
    family: 'Instrument Sans',
    style: 'italic',
    weight: '400 700',
    unicodeRange: LATIN_EXT,
    url: file('instrument-sans-latin-ext-wght-italic'),
  },
  {
    family: 'Monaspace Neon',
    style: 'normal',
    weight: '400',
    unicodeRange: null,
    url: file('monaspace-neon-latin-400-normal'),
  },
  {
    family: 'Monaspace Neon',
    style: 'normal',
    weight: '500',
    unicodeRange: null,
    url: file('monaspace-neon-latin-500-normal'),
  },
]
