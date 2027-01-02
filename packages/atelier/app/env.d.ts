/// <reference types="vite/client" />

declare module 'virtual:atelier-manifest' {
  export type ManifestDesign = {
    id: string
    name: string
    basename: string
    /** The picture that still depicts it, or null. Kept current by `app/lib/pictures.ts`. */
    preview: Picture | null
  }
  /** A design's picture. Declared first in `src/lib/previews.ts`. */
  export type Picture = {
    /** Changes whenever the picture does. */
    version: string
    /** The gallery's own, of the whole page a card shows, rather than one saved or shot. */
    page: boolean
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
    /** Oldest round first, so the last entry is the current one. Empty while it has only references. */
    rounds: ManifestRound[]
    /** It has references to show. Never true in an export. */
    inspiration: boolean
    /**
     * `.atelier/proof/` rather than a study: a flat directory of looks at
     * components that already exist. Nothing here is dated, claimed or kept, which
     * is why it is a flag rather than a study the collection could show — it has
     * its own screen off the spine, and the collection filters it out by this.
     */
    proof: boolean
  }
  export const studies: ManifestStudy[]
  export const loaders: Record<string, () => Promise<Record<string, unknown>>>

  /**
   * A knob the checker derived from a component's props type.
   *
   * Declared here a second time — `src/lib/catalogue.ts` has the original — for the same
   * reason `ManifestStudy` is: the two halves cannot import from each other. Renaming a
   * field on one side is not caught by the other's lint pass.
   *
   * `absent` is what the component renders when the prop is not passed, read off its own
   * parameter destructuring. It is not the default; it is what unset *means*, and it is
   * the only thing here the manifest could not have guessed.
   */
  export type CatalogueKnob = CatalogueOnly & {
    name: string
    optional: boolean
    absent?: string
  } & (
      | { type: 'text'; default: string }
      | { type: 'number'; default: number }
      | { type: 'toggle'; default: boolean }
      | { type: 'enum'; options: Record<string, string>; default: string }
      /**
       * A prop no type could describe, answered by values somebody wrote.
       *
       * The option's value is a list of fixture ids rather than one, because an array
       * prop takes several: `all` sends every match and each name sends itself alone.
       */
      | {
          type: 'fixture'
          options: Record<string, string[]>
          default: string
          list: boolean
          from: string[]
        }
    )

  /**
   * The branches a prop belongs to, absent when it belongs to all of them.
   *
   * A union props type — `AsButton | AsLink` — is one component, so it is one entry, and
   * the branch becomes a knob. The props both shapes share are always there; the ones
   * that are not are gated on that knob and left out of what is sent.
   */
  type CatalogueOnly = { only?: string[] }

  /** One shape the props can take, and what stops that shape rendering. */
  export type CatalogueBranch = { label: string; blockedBy: string | null }

  /** A prop no panel can hold, and what the entry passes instead. */
  export type CatalogueFixed = CatalogueOnly &
    (
      | { name: string; kind: 'callback' }
      | { name: string; kind: 'component'; required: boolean }
      | { name: string; kind: 'const'; value: string }
    )

  export type CatalogueEntry = {
    /** `client/src/components/Chip`, and the address: `?cat=…`. */
    id: string
    name: string
    file: string
    isDefault: boolean
    /** The shapes its props can take when the type is a union; empty when it is not. */
    branches: CatalogueBranch[]
    knobs: CatalogueKnob[]
    fixed: CatalogueFixed[]
    /** A required prop no type can supply. The entry needs a fixture or a preview. */
    blockedBy: string | null
    /** A `<Component>.preview.tsx` sits beside it. */
    preview: boolean
  }

  /**
   * The catalogue's first survey is still running, so an empty `catalogue` is not yet an
   * answer. Only the live dev server says so; a built gallery's stream brings its catalogue.
   */
  export const surveying: boolean
  export const catalogue: CatalogueEntry[]
  export const entryLoaders: Record<string, () => Promise<Record<string, unknown>>>
  export const previewLoaders: Record<string, () => Promise<Record<string, unknown>>>
  /** Keyed by the fixture file, not the entry — one file feeds every prop it fits. */
  export const fixtureLoaders: Record<string, () => Promise<Record<string, unknown>>>
  /**
   * The host's providers, wrapped around every entry — `null` when it declares none.
   *
   * Catalogue only. Designs are frozen snapshots and must keep drawing what they drew, so
   * wrapping an old round in today's providers would change it without anyone touching it.
   */
  export const wrapperLoader: (() => Promise<Record<string, unknown>>) | null

  /**
   * The host's component server, for `RemoteComponent` — `null` when the config
   * names none, which is the default and not an error until a design renders one.
   *
   * The origin only. Requests go through `/__atelier/remote`, so the endpoint
   * stays on the server side; what the browser needs the host's address *for* is
   * telling a stylesheet the host serves from one a CDN does. They arrive resolved.
   *
   * `failed` is a host whose port could not be looked up: the config names one,
   * so `null` would be the wrong report, and the reason — the command and what
   * it printed — is what a design that renders one throws.
   */
  export const remote: { origin: string; stylesheets: string[] } | { failed: string } | null
  /**
   * What `atelier export` captured, for a build — `null` on the dev server.
   *
   * Every fragment the round's designs showed at the values the file opens on,
   * keyed as `app/lib/remote.tsx` keys a request, plus the host's stylesheets
   * folded into one with their fonts and images embedded. `RemoteComponent`
   * looks up rather than fetches when this is set; a miss is an error.
   */
  export const captured: { fragments: Record<string, string>; css: string } | null
}

declare module 'virtual:atelier-css'
