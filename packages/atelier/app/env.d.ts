/// <reference types="vite/client" />

declare module 'virtual:atelier-manifest' {
  export type ManifestVariant = {
    id: string
    name: string
    basename: string
    /** A PNG exists and is newer than the variant, so the index can show it. */
    preview: boolean
  }
  export type ManifestProject = {
    id: string
    month: string
    slug: string
    title: string
    /** Newest mtime across the project's variant files, in ms. */
    updated: number
    variants: ManifestVariant[]
  }
  export const projects: ManifestProject[]
  export const loaders: Record<string, () => Promise<Record<string, unknown>>>
}

declare module 'virtual:atelier-css'
