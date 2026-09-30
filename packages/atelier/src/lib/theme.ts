import { themeCss, type ToolConfig } from '@tiniestfox/kit/ui/theme'

/*
 * atelier's side of the shared design language: the three choices every tiniestfox tool
 * makes, and the colours only atelier needs. Everything else — the Graphite neutrals, the
 * supporting hues, the warning, the shared faces and every derived shade — comes from the
 * kit, so a change to the palette lands here and in walkdown together. Settled in
 * `.atelier/2026-09/design-language/2026-09-29-final/`.
 *
 * Here rather than in `app/`, because two things read it: the Vite plugin, which writes it
 * into the chrome's stylesheet, and the sealed export's gate, which is built here and has
 * no access to the chrome.
 */
export const ATELIER: ToolConfig = {
  ground: 'paper',
  // Plum at its light value reads as a bruise on a dark ground; the filled cells survive
  // it but plum-as-text does not. Lifted, not swapped.
  accent: { light: '#6d2f56', dark: '#a9548a' },
  serif: { family: "'Zilla Slab', Rockwell, Georgia, serif", weight: 500 },
  additions: {
    // The mark's second half: a pigment beside the plum rather than a tint of it, and in
    // dark the plum mixed most of the way to paper. Chosen in
    // `.atelier/2026-08/atelier-icon/2026-08-01-v3`.
    'mark-tint': { light: '#c9a1b4', dark: '#b89aab' },
    // The switch's thumb. Not the raised surface in dark: a thumb cut from the panel
    // would vanish into its own track, so it reads by being the lighter of the two.
    thumb: { light: '#ffffff', dark: '#d9d6ce' },
    // A failed save, a toast that went wrong. Not the shared breaking hue, which names a
    // kind of change rather than an error. Nothing has re-solved it for dark, which is
    // why an export's failure leads with the warning instead, and why the gate lifts it.
    danger: { light: '#b3261e', dark: '#b3261e' },
  },
}

/**
 * The chrome's theme, as the stylesheet `chrome.css` is served with. Appended to that file
 * rather than injected by the page, so every document that loads the chrome's sheet —
 * the gallery, an export, and a design or proof that renders chrome components — gets
 * the colours with it rather than a page with none.
 */
export const THEME_CSS = themeCss(ATELIER)
