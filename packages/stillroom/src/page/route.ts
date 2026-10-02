/*
 * Where the page is, in its address: `#stage/<phase>`, `#bench/<phase>/<take>`,
 * `#glossary/<n>`, or the board. In the address so a reload — the way to see the latest run —
 * comes back to the same place.
 */

export type Route =
  | { readonly screen: 'board' }
  | { readonly screen: 'stage'; readonly phase: string }
  | { readonly screen: 'bench'; readonly take: string | null }
  | { readonly screen: 'glossary'; readonly term: number | null }

export function parseRoute(hash: string): Route {
  const [screen = '', ...rest] = decodeURIComponent(hash.replace(/^#/, '')).split('/')
  if (screen === 'stage' && rest.length === 1 && rest[0] !== '')
    return { screen, phase: rest[0] ?? '' }
  if (screen === 'bench') return { screen, take: rest.length === 2 ? rest.join('/') : null }
  if (screen === 'glossary') {
    const n = Number(rest[0])
    return { screen, term: rest.length === 1 && Number.isInteger(n) ? n : null }
  }
  return { screen: 'board' }
}

export function hrefOf(route: Route): string {
  if (route.screen === 'board') return '#'
  if (route.screen === 'stage') return `#stage/${route.phase}`
  if (route.screen === 'bench') return route.take === null ? '#bench' : `#bench/${route.take}`
  return route.term === null ? '#glossary' : `#glossary/${route.term}`
}
