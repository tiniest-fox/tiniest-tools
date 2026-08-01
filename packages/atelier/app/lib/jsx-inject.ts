/**
 * The shim the Vite plugin puts in place of `react/jsx-runtime` for host-repo
 * files, so every element they create passes through `resolve()` on its way to
 * React. `./inject.ts` holds the rules and all the state; this file is only the
 * seam.
 *
 * Kept apart from `inject.ts` for one reason: the module a variant reaches
 * through `atelier/inject` then has no relationship to the JSX runtime at all,
 * so there is no self-import cycle in the graph to guard against. The plugin
 * excludes every importer under `app/`, which covers this file's own imports
 * below along with the whole gallery chrome — a bug in here cannot take the
 * gallery down with it.
 *
 * There is no JSX in this file, and there must not be: it would compile to an
 * import of the very module being replaced.
 */
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime'
import * as devRuntime from 'react/jsx-dev-runtime'
import type { ElementType, Key, ReactElement } from 'react'
import { resolve } from './inject'

export { Fragment }

/**
 * Namespace import rather than a named one: `jsxDEV` is absent from React's
 * production build, and a named import would fail the module rather than the
 * call — which never happens, because the dev runtime is only ever used by a dev
 * transform.
 */
const reactJsxDEV = (devRuntime as { jsxDEV?: (...args: unknown[]) => ReactElement }).jsxDEV

export function jsx(type: ElementType, props: unknown, key?: Key): ReactElement {
  return reactJsx(resolve(type, props) as ElementType, props, key)
}

export function jsxs(type: ElementType, props: unknown, key?: Key): ReactElement {
  return reactJsxs(resolve(type, props) as ElementType, props, key)
}

/**
 * Rest args rather than the six the dev runtime declares — `max-params` is five,
 * and `isStaticChildren`/`source`/`self` are opaque to the shim anyway.
 */
export function jsxDEV(type: ElementType, props: unknown, ...rest: unknown[]): ReactElement {
  if (reactJsxDEV === undefined) return reactJsx(resolve(type, props) as ElementType, props)
  return reactJsxDEV(resolve(type, props), props, ...rest)
}
