/// <reference types="vite/client" />

declare module 'virtual:atelier-manifest' {
  export type ManifestVariant = { id: string; name: string }
  export type ManifestProject = {
    id: string
    month: string
    slug: string
    title: string
    variants: ManifestVariant[]
  }
  export const projects: ManifestProject[]
  export const loaders: Record<string, () => Promise<Record<string, unknown>>>
}

declare module 'virtual:atelier-css'
