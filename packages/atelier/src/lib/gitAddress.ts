// # Naming a git repository by its address
//
// One repository has many spellings: over https, over ssh, with `.git` or without. A person
// agrees to a repository rather than to a spelling, so each is read down to one name.

import path from 'node:path'

/** `scheme://user@host:port/path`, each part as written. */
const URL_FORM = /^([a-z][a-z0-9+.-]*):\/\/(?:([^/]*)@)?(\[[^\]]+\]|[^/:]*)(?::(\d+))?\/(.*)$/i

/** `user@host:path`, the short form ssh takes. */
const SHORT_FORM = /^(?:([^/@:]+)@)?(\[[^\]]+\]|[^/:@]+):(?!\/\/)(.+)$/

/** The ports a scheme means when it names none. */
const USUAL: Record<string, string> = { https: '443', http: '80', ssh: '22', git: '9418' }

/** A path without what git treats as optional. */
const bare = (at: string): string =>
  at
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')

/**
 * What a remote's address points at, as `github.com/acme/shop`.
 *
 * It holds no login, so it can be printed and committed. A folder on this machine is its
 * whole path; `cwd` is what a relative one is relative to. Case is kept in the path, since
 * some hosts tell `Shop` from `shop`, and the worst of being wrong is being asked twice.
 */
export function repositoryAt(url: string, cwd: string): string {
  const [, scheme = '', , host = '', port, at = ''] = URL_FORM.exec(url) ?? []
  if (scheme.toLowerCase() === 'file') return path.resolve('/', at)
  if (scheme !== '') {
    const odd = port !== undefined && port !== USUAL[scheme.toLowerCase()]
    return `${host.toLowerCase()}${odd ? `:${port}` : ''}/${bare(at)}`
  }
  if (path.isAbsolute(url)) return path.resolve(url)
  const [, , server, there = ''] = SHORT_FORM.exec(url) ?? []
  return server === undefined ? path.resolve(cwd, url) : `${server.toLowerCase()}/${bare(there)}`
}

/**
 * Why an address cannot go in a committed file, or null when it can.
 *
 * It never repeats the address, since the reason may be that it holds a password. A remote's
 * nickname is refused because it means something only in the clone that set it.
 */
export function addressProblem(url: string): string | null {
  const secret =
    'holds a login, and this file is committed — take out everything before the "@", and let git ask its own credential helper'
  const form = URL_FORM.exec(url)
  if (form !== null) {
    const [, scheme = '', user, host, , at = ''] = form
    const kind = scheme.toLowerCase()
    if (!['https', 'http', 'ssh', 'git', 'file'].includes(kind)) {
      return 'must be an https, ssh, git or file address'
    }
    // Over ssh a bare name before the "@" is only who to log in as. Over https it can be a token.
    if (user !== undefined && (kind !== 'ssh' || user.includes(':'))) return secret
    if (/[?#]/.test(at)) return 'must not have a "?" or "#" part, which is where tokens go'
    if (kind !== 'file' && host === '') return 'names no host'
    return bare(at) === '' ? 'names no repository' : null
  }
  if (/^[^/]*:[^/]*@/.test(url)) return secret
  if (path.isAbsolute(url) || (SHORT_FORM.test(url) && !/^-|::/.test(url))) return null
  return 'must be a git URL, such as "git@github.com:acme/designs.git" — a remote’s nickname means nothing in another clone'
}

/** Text with the login taken out of any address in it, for whatever git printed. */
export const withoutLogins = (text: string): string => text.replace(/:\/\/[^/\s'"]*@/g, '://')
