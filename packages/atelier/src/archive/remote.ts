// # Which repository pushed refs really go to
//
// Somebody agrees to a repository, and git can be told to use another address than the one it
// is given: `url.<base>.insteadOf` rewrites every address, and `pushInsteadOf` only where it
// pushes. So what is confirmed, and what is pushed to, is the address after those rules.

import { git } from '@tiniestfox/kit/git'
import { repositoryAt } from '../lib/gitAddress.ts'
import { CONFIG } from '../lib/hostConfig.ts'
import { DIR } from '../lib/paths.ts'
import type { Remote } from './refs.ts'

/** A remote, and why nothing may be sent to it whoever agrees, or null. */
export type Destination = Remote & { astray: string | null }

/**
 * The remote that pushed refs go to: the one named, else the repository's own `origin`.
 *
 * `origin` can push over another address than it fetches from, and that one is used when it
 * leads to the same repository. Otherwise the fetch address is pushed to as well, and where a
 * rule would send even that to another repository, nothing may be sent.
 */
export function remoteOf(root: string, named: string | null): Destination {
  const fetch = named ?? git(root, ['remote', 'get-url', 'origin']) ?? ''
  if (fetch === '') {
    throw new Error(
      `this repository has no git remote called origin to push refs to — name one with "archive.remote" in ${DIR}/${CONFIG}`,
    )
  }
  const own = named === null ? git(root, ['remote', 'get-url', '--push', 'origin']) : null
  // Git rewrites whatever it is handed, `get-url`'s answer included, so that is what is asked.
  const used = rewriter(root)
  const repository = repositoryAt(used(fetch, 'fetch'), root)
  const pushedTo = (url: string): string => repositoryAt(used(url, 'push'), root)
  const push = [own ?? fetch, fetch].find((url) => pushedTo(url) === repository)
  const astray =
    push === undefined
      ? `nothing was sent, because git here reads from ${repository} but would push to ${pushedTo(fetch)}. ` +
        'A "url.<base>.insteadOf" or "pushInsteadOf" rule in your git config does that: ' +
        'change it, or name the repository you mean with "archive.remote"'
      : null
  return { fetch, push: push ?? fetch, repository, astray }
}

/** Rewrites from one kind of rule: what to put in place of each prefix, by base. */
type Rules = Map<string, string[]>

/**
 * What git turns an address into before it uses it.
 *
 * Worked out from the config because git will only say it for fetching: `ls-remote --get-url`
 * has no counterpart for a push to a bare address.
 */
function rewriter(root: string): (url: string, way: 'fetch' | 'push') => string {
  const always: Rules = new Map()
  const pushing: Rules = new Map()
  const said = git(root, ['config', '-z', '--get-regexp', String.raw`^url\..*\.(push)?insteadof$`])
  for (const entry of (said ?? '').split('\0')) {
    const [, base, only, prefix] = /^url\.([^]*)\.(push)?insteadof\n([^]*)$/i.exec(entry) ?? []
    if (base === undefined || prefix === undefined) continue
    const rules = only === undefined ? always : pushing
    rules.set(base, [...(rules.get(base) ?? []), prefix])
  }
  // A push rule that matches is the only one used; `insteadOf` is for when none does.
  return (url, way) =>
    (way === 'push' ? rewritten(url, pushing) : null) ?? rewritten(url, always) ?? url
}

/** An address under the longest prefix that matches, the first of equals, or null for none. */
function rewritten(url: string, rules: Rules): string | null {
  let best: { base: string; length: number } | null = null
  for (const [base, prefixes] of rules) {
    for (const { length } of prefixes.filter((prefix) => url.startsWith(prefix))) {
      if (best === null || length > best.length) best = { base, length }
    }
  }
  return best === null ? null : `${best.base}${url.slice(best.length)}`
}
