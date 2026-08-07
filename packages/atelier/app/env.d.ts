/// <reference types="vite/client" />

declare module 'virtual:atelier-manifest' {
  export type ManifestDesign = {
    id: string
    name: string
    basename: string
    /** A PNG exists and is newer than the design, so the index can show it. */
    preview: boolean
  }
  /** One round of a study. Self-contained: its own designs, saves and shots. */
  export type ManifestRound = {
    id: string
    /** "v1", "v2" — also the directory name. */
    name: string
    /** When `atelier new` scaffolded this round, in ms. */
    created: number
    designs: ManifestDesign[]
  }
  export type ManifestStudy = {
    id: string
    /** The `YYYY-MM` directory it lives in. Storage, not ordering. */
    month: string
    slug: string
    title: string
    /** When its newest round was made, in ms — what the index sorts and groups by. */
    created: number
    /** Oldest round first, so the last entry is the current one. */
    rounds: ManifestRound[]
    /**
     * `.atelier/proof/` rather than a study: a flat directory of looks at
     * components that already exist. It gets its own section on the collection
     * and is not a day in it — nothing here is dated, claimed or kept.
     */
    proof: boolean
  }
  export const studies: ManifestStudy[]
  export const loaders: Record<string, () => Promise<Record<string, unknown>>>
}

declare module 'virtual:atelier-css'
