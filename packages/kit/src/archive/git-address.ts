// # Naming a git repository by its address
//
// One repository has many spellings: over https, over ssh, with `.git` or without. A person
// agrees to a repository rather than to a spelling, so spellings that can only be one
// repository are read down to one name.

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

/** Hosts that name a repository by owner and name, so every spelling of a path is one. */
const HOSTED = new Set(['github.com', 'gitlab.com', 'bitbucket.org'])

/**
 * What a remote's address points at, as `github.com/acme/shop`.
 *
 * It holds no password, so it can be printed and committed. A folder on this machine is its
 * whole path; `cwd` is what a relative one is relative to. Wherever two spellings could be two
 * repositories they get two names, case included: the worst of that is being asked twice, and
 * the worst of the other is records sent where nobody agreed to.
 */
export function repositoryAt(url: string, cwd: string): string {
  const [, scheme = '', user = '', host = '', port, at = ''] = URL_FORM.exec(url) ?? []
  const kind = scheme.toLowerCase()
  if (kind === 'file') return path.resolve('/', at)
  if (kind !== '') {
    const odd = port !== undefined && port !== USUAL[kind]
    const server = `${host.toLowerCase()}${odd ? `:${port}` : ''}`
    return /^(git\+)?ssh(\+git)?$/.test(kind)
      ? overSsh(server, user, at.startsWith('~') ? at : `/${at}`)
      : `${server}/${bare(at)}`
  }
  if (path.isAbsolute(url)) return path.resolve(url)
  const [, login = '', server, there = ''] = SHORT_FORM.exec(url) ?? []
  return server === undefined ? path.resolve(cwd, url) : overSsh(server.toLowerCase(), login, there)
}

/**
 * A repository reached over ssh, by the path the server is asked for.
 *
 * On somebody's own server that is a path on its disk, absolute or from the home folder of
 * whoever logs in: `host:/srv/shop.git` and `host:~git/srv/shop.git`. The rest is as written,
 * since `shop` and `shop.git` can both be there.
 */
function overSsh(server: string, login: string, at: string): string {
  if (HOSTED.has(server)) return `${server}/${bare(at)}`
  const asked = at.replace(/\/+$/, '')
  if (asked.startsWith('/')) return `${server}:${asked.replace(/^\/+/, '/')}`
  // Only the name: an address can hold a password after it.
  const home = `~${login.replace(/:.*$/, '')}`
  if (!asked.startsWith('~')) return `${server}:${home}/${asked}`
  return `${server}:${asked.replace(/^~(?=\/|$)/, home)}`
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
