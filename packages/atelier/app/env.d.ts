/// <reference types="vite/client" />

declare module 'virtual:atelier-manifest' {
  export type ManifestVariant = {
    id: string
    name: string
    basename: string
    /** A PNG exists and is newer than the variant, so the index can show it. */
    preview: boolean
  }
  /** One round of a project. Self-contained: its own designs, saves and shots. */
  export type ManifestVersion = {
    id: string
    /** "v1", "v2" — also the directory name. */
    name: string
    /** When `atelier new` scaffolded this round, in ms. */
    created: number
    variants: ManifestVariant[]
  }
  export type ManifestProject = {
    id: string
    /** The `YYYY-MM` directory it lives in. Storage, not ordering. */
    month: string
    slug: string
    title: string
    /** When its newest round was made, in ms — what the index sorts and groups by. */
    created: number
    /** Oldest round first, so the last entry is the current one. */
    versions: ManifestVersion[]
  }
  export const projects: ManifestProject[]
  export const loaders: Record<string, () => Promise<Record<string, unknown>>>
}

declare module 'virtual:atelier-css'
