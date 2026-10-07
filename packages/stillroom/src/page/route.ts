/*
 * Where the page is, in its address: `#bench/<stage>/<take>`, `#bench/<stage>`,
 * `#bench/<stage>/<take>/exhibits/<exhibit>[/<lens>]`, `#glossary/<n>`, `#results`, or the
 * board. In the address so a reload — the way to see the latest run — comes back to the same
 * place. Each part is encoded on its own, so an exhibit under a folder keeps its slash.
 */

/** An exhibit a card's table opened, and the lens it was seen through. */
export interface ExhibitAt {
  readonly name: string
  readonly lens: string | null
}

export type Route =
  | {
      readonly screen: 'board'
      /** Results rather than the stage list; not asked for, the stage list. */
      readonly tab?: 'stages' | 'results'
    }
  | {
      readonly screen: 'bench'
      /** `<stage>/<take>`; `null` when the address names no take. */
      readonly take: string | null
      /**
       * A stage opened with no take named, so that a stage with no takes can be opened at
       * all; `null` when `take` names one, or when the address names neither.
       */
      readonly stage: string | null
      /** An exhibit to open on Exhibits, as a card's table links to it; not asked for, none. */
      readonly exhibit?: ExhibitAt
    }
  | { readonly screen: 'glossary'; readonly term: number | null }

const EXHIBITS = 'exhibits'

const decoded = (part: string): string => {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

export function parseRoute(hash: string): Route {
  const [screen = '', ...rest] = hash.replace(/^#/, '').split('/').map(decoded)
  // A stage had a page of its own once; an address kept from then opens it on the Bench.
  if (screen === 'stage' && rest.length === 1 && rest[0] !== '')
    return { screen: 'bench', take: null, stage: rest[0] ?? null }
  if (screen === 'bench') {
    const [stage = '', take = '', tab, name, lens] = rest
    if (rest.length >= 4 && rest.length <= 5 && tab === EXHIBITS && name !== undefined)
      return {
        screen,
        take: `${stage}/${take}`,
        stage: null,
        exhibit: { name, lens: lens ?? null },
      }
    if (rest.length === 2) return { screen, take: rest.join('/'), stage: null }
    const one = rest.length === 1 && rest[0] !== '' ? (rest[0] ?? null) : null
    return { screen, take: null, stage: one }
  }
  if (screen === 'glossary') {
    const n = Number(rest[0])
    return { screen, term: rest.length === 1 && Number.isInteger(n) ? n : null }
  }
  if (screen === 'results') return { screen: 'board', tab: 'results' }
  return { screen: 'board' }
}

const encoded = (parts: readonly string[]): string => parts.map(encodeURIComponent).join('/')

export function hrefOf(route: Route): string {
  if (route.screen === 'board') return route.tab === 'results' ? '#results' : '#'
  if (route.screen === 'bench') {
    if (route.take === null)
      return route.stage !== null ? `#bench/${encoded([route.stage])}` : '#bench'
    const at = route.exhibit
    const view = at === undefined ? [] : [EXHIBITS, at.name, ...(at.lens === null ? [] : [at.lens])]
    return `#bench/${encoded([...route.take.split('/'), ...view])}`
  }
  return route.term === null ? '#glossary' : `#glossary/${route.term}`
}
