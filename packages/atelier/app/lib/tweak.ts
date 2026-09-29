/**
 * `useTweak` — a design writing back to one of its own knobs.
 *
 * The knob is the state. A design is still a function of its props and holds no
 * state of its own; this is only the other half of the wire, so a real control
 * *in* the design — a tab strip, a segmented switch, a disclosure — can put the
 * value it was clicked to into the same slot the panel writes.
 *
 * That is the whole feature, and the reason it is not `useState`. A design that
 * keeps a tab in local state has two truths: the panel says list, the screen
 * says grid, and the saved handoff records whichever one the panel happens to
 * hold. With one slot there is nothing to reconcile — the panel follows the
 * click, `atelier shot --set` can still reach the state nobody clicked, and the
 * saved JSON says what was on screen.
 *
 *   import { useTweak } from 'atelier'
 *
 *   export default function Design({ view }: Props<typeof controls>) {
 *     const setView = useTweak('view')
 *     return <Tabs value={view} onChange={setView} />
 *   }
 *
 * **Write what state records, not what the props carry.** For a control with
 * options that is the option's *name* — `setView('grid')`, never the class
 * string `grid` resolves to. The two are the same word often enough to hide the
 * difference, so the writer checks: a value that is not one of the names throws
 * from the click rather than falling through `resolve` and rendering something
 * slightly wrong with nothing said. `frame.tsx`'s window handler reports it.
 *
 * Scopes take a dotted path — `useTweak('solid.bg')` — one level, the same depth
 * the manifest has.
 *
 * NOTE — like `./inject.ts`, this module's consumers are design files in other
 * repositories, reached through `atelier/tweak` and re-exported by
 * `.atelier/atelier.ts`. It is not free to change shape the way the rest of
 * `app/lib` is, and it is in `knip.json`'s `entry` array because nothing in this
 * repo imports it: the Vite plugin answers a specifier with it.
 */
import { createContext, useCallback, useContext } from 'react'
import { controlAt, optionsOf, type Control, type Controls, type Primitive } from './controls'

export type TweakWriter = (path: string, value: Primitive) => void

/**
 * What the frame provides: the manifest to check a write against, and where to
 * put it. The manifest travels with the writer rather than being read from
 * anywhere else, because these two are the same answer — a writer checking one
 * design's paths against another's would be worse than not checking at all.
 */
export type TweakBinding = { controls: Controls; write: TweakWriter }

export const TweakContext = createContext<TweakBinding | null>(null)

/**
 * Every path a design asked for this session.
 *
 * Recorded rather than validated here so the complaint can go through the lint
 * channel with the rest of the manifest checks — `checkTweaks` holds the
 * manifest and filters this down to the paths that name nothing. Accumulating
 * across an HMR edit is why it is filtered there rather than recorded here: a
 * knob renamed mid-session would otherwise leave its old path complaining
 * forever.
 */
const asked = new Set<string>()

/** Read after the commit, by `app/frame.tsx`. */
export function getTweakReport(): string[] {
  return [...asked]
}

/**
 * Why this value cannot be written to this control, or null if it can.
 *
 * The membership check is the one worth having. Everything else here is a
 * mistake that shows up immediately — a string where a number goes draws
 * visibly wrong — but a name that is not an option falls straight through
 * `resolve` untouched, which is indistinguishable on screen from a design that
 * simply looks like that.
 */
function refuse(control: Control, value: Primitive): string | null {
  const options = optionsOf(control)
  // A free palette's value space is deliberately larger than its option list —
  // that is what the hatch is — so a colour it does not hold is a legal write.
  const free = control.type === 'color' && control.free === true

  if (options && !free) {
    const names = Object.keys(options)
    if (!(String(value) in options)) {
      return `"${String(value)}" is not one of ${names.join(', ')} — write the option's name, which is what state records, rather than the value it resolves to`
    }
    return null
  }

  const wanted =
    control.type === 'range' ? 'number' : control.type === 'toggle' ? 'boolean' : 'string'
  if (typeof value !== wanted) {
    return `a ${control.type} holds a ${wanted}, and this is a ${typeof value}`
  }
  return null
}

/**
 * The setter for one knob. Stable across renders, so it can be handed to a
 * memoised child or listed in a dependency array.
 *
 * The path is checked twice on purpose, and the two answers go to different
 * places. A path that names no knob is a *manifest* problem — the design and its
 * controls disagree — so it goes to the lint channel, where every other one
 * goes, and shows up in the panel and in `atelier shot` without breaking the
 * render. A bad *write* has no such channel: the lint is read once shortly after
 * load, long before anything is clicked, so it throws instead — the frame's
 * `window.onerror` reports it, the boundary is not involved, and the design
 * stays on screen.
 */
export function useTweak(path: string): (value: Primitive) => void {
  const binding = useContext(TweakContext)
  asked.add(path)

  return useCallback(
    (value: Primitive) => {
      if (binding === null) {
        throw new Error(
          `atelier: useTweak("${path}") — no design frame above this component. A design is rendered by atelier; this hook does nothing anywhere else.`,
        )
      }
      const control = controlAt(binding.controls, path)
      if (control === null) {
        throw new Error(
          `atelier: useTweak("${path}") — this design's controls declare no such knob. Add it to the manifest, or write the path the manifest uses.`,
        )
      }
      const wrong = refuse(control, value)
      if (wrong !== null) throw new Error(`atelier: useTweak("${path}") — ${wrong}`)

      binding.write(path, value)
    },
    [binding, path],
  )
}
