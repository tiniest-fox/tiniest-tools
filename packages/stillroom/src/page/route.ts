/*
 * Where the page is, in its address: `#stage/<phase>`, `#bench/<phase>/<take>`,
 * `#bench/<phase>`, `#glossary/<n>`, or the board. In the address so a reload — the way to
 * see the latest run — comes back to the same place.
 */

export type Route =
  | { readonly screen: 'board' }
  | { readonly screen: 'stage'; readonly phase: string }
  | {
      readonly screen: 'bench'
      /** `<phase>/<take>`; `null` when the address names no take. */
      readonly take: string | null
      /**
       * A phase opened with no take named, so that a phase with no takes can be opened at
       * all; `null` when `take` names one, or when the address names neither.
       */
      readonly phase: string | null
    }
  | { readonly screen: 'glossary'; readonly term: number | null }

export function parseRoute(hash: string): Route {
  const [screen = '', ...rest] = decodeURIComponent(hash.replace(/^#/, '')).split('/')
  if (screen === 'stage' && rest.length === 1 && rest[0] !== '')
    return { screen, phase: rest[0] ?? '' }
  if (screen === 'bench') {
    if (rest.length === 2) return { screen, take: rest.join('/'), phase: null }
    const phase = rest.length === 1 && rest[0] !== '' ? (rest[0] ?? null) : null
    return { screen, take: null, phase }
  }
  if (screen === 'glossary') {
    const n = Number(rest[0])
    return { screen, term: rest.length === 1 && Number.isInteger(n) ? n : null }
  }
  return { screen: 'board' }
}

export function hrefOf(route: Route): string {
  if (route.screen === 'board') return '#'
  if (route.screen === 'stage') return `#stage/${route.phase}`
  if (route.screen === 'bench')
    return route.take !== null
      ? `#bench/${route.take}`
      : route.phase !== null
        ? `#bench/${route.phase}`
        : '#bench'
  return route.term === null ? '#glossary' : `#glossary/${route.term}`
}
