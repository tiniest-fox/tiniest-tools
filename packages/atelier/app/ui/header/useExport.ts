// # An export, from choosing to result
//
// The state behind the Export menu, which the desk hangs from a cell and a phone puts in a sheet.

import { useEffect, useState } from 'react'
import {
  askPublish,
  askUnsaved,
  fileName,
  type ExportChoice,
  type ExportDesign,
  type ExportTarget,
} from '../../lib/exporting'
import { clearHeld, startExport, useHeld } from '../../lib/held'
import { saveValues } from '../../lib/save'
import { useToast } from '../Toast'
import type { Check, ExportMenuProps, Phase, Verbs } from './ExportMenu'

/**
 * An export from choosing to result, whatever its menu hangs from.
 *
 * The desk's cell and the phone's sheet are two places for one menu, so the state it
 * moves through and everything its verbs do are here, and neither can come to differ
 * from the other about when it asks to save or what a dismissal clears. A caller owns
 * only whether the menu is open: it says so with `shown`, is told to shut by `close`,
 * and calls `choose` when it opens with nothing held.
 */
export function useExport({
  target,
  shown,
  close,
  onSaved,
}: {
  target: ExportTarget
  shown: boolean
  close: () => void
  /** Told after "Save and export" has written, for a screen that marks what is unsaved. */
  onSaved?: () => void
}): { choose: () => void; menu: Omit<ExportMenuProps, 'leave'> } {
  const say = useToast()
  const held = useHeld()
  const [phase, setPhase] = useState<Phase>({ at: 'closed' })
  const [choice, setChoice] = useState<ExportChoice>({
    tweakable: false,
    sealed: false,
    r2: false,
  })
  const { check, ask } = usePublishCheck(target.ref)
  const [differ, setDiffer] = useState<ExportDesign[]>([])

  // The menu was closed under a choice — clicked elsewhere, Escape, or another
  // cell opened. Forget the choice in progress, so the next open starts
  // at choosing rather than on a stale "save first?".
  useEffect(() => {
    if (phase.at !== 'closed' && !shown) setPhase({ at: 'closed' })
  }, [shown, phase.at])

  const fail = (err: unknown) =>
    setPhase({ at: 'failed', error: err instanceof Error ? err.message : String(err) })

  const grab = (href: string, name: string) => download(href, name, say)

  const whichDiffer = async () => {
    const ids = await askUnsaved(target.designs)
    return target.designs.filter((design) => ids.includes(design.id))
  }

  /** Onto the choosing form, asking what it needs. */
  const choose = () => {
    setPhase({ at: 'choose' })
    ask()
    whichDiffer().then(setDiffer, fail)
  }

  const publishing = choice.r2 && check !== null && check !== 'asking' && check.blocked === null

  const run = () => {
    setPhase({ at: 'closed' })
    const count = target.designs.length
    startExport(
      {
        ref: target.ref,
        title: target.title,
        // The study by name as well as in the ref: "Round v1" is not unique
        // across studies, and the screen behind this may be another one entirely.
        sub: target.alone
          ? `${target.study} · ${target.ref}`
          : `${target.study} · ${target.ref} · ${count} design${count === 1 ? '' : 's'}`,
      },
      choice,
      (answer) => {
        if (answer.download !== null) grab(answer.download, fileName(answer.file))
      },
    )
  }

  const afterSave = () => (publishing ? setPhase({ at: 'publish' }) : run())

  const verbs: Verbs = {
    setChoice,
    // Asked again here rather than trusted from the open: in focus the panel is
    // still live beside the menu, and a knob may have moved since.
    start: () => {
      whichDiffer().then(
        (now) => (now.length > 0 ? setPhase({ at: 'save', differ: now }) : afterSave()),
        fail,
      )
    },
    saveThen: (list) => {
      Promise.all(
        list.map((design) =>
          design.values === null ? Promise.resolve() : saveValues(design.id, design.values),
        ),
      ).then(() => {
        say(`Saved ${list.map((design) => design.name).join(', ')}`)
        onSaved?.()
        afterSave()
      }, fail)
    },
    skipSave: afterSave,
    publish: run,
    back: () => setPhase({ at: 'choose' }),
    cancel: () => {
      setPhase({ at: 'closed' })
      close()
    },
    fresh: () => {
      clearHeld()
      choose()
    },
    dismiss: () => {
      clearHeld()
      setPhase({ at: 'closed' })
      close()
    },
    again: grab,
    copy: (text, label) => {
      navigator.clipboard.writeText(text).then(
        () => say(`Copied ${label}`),
        () => say('Clipboard blocked — nothing was copied', 'error'),
      )
    },
  }

  return { choose, menu: { target, held, phase, choice, check, differ, verbs } }
}

/**
 * Whether this can be published, asked when the choosing form opens.
 *
 * An unblocked answer is kept for the life of the control, because `wrangler whoami` takes
 * seconds; a blocked one is asked again every time, because the reason it gives — log in —
 * is a step the person may just have taken.
 */
function usePublishCheck(ref: string): { check: Check | null; ask: () => void } {
  const [check, setCheck] = useState<Check | null>(null)
  const ask = () => {
    if (check !== null && (check === 'asking' || check.blocked === null)) return
    setCheck('asking')
    askPublish(ref).then(setCheck, (err: unknown) =>
      setCheck({
        blocked: err instanceof Error ? err.message : String(err),
        bucket: null,
        key: '',
      }),
    )
  }
  return { check, ask }
}

/**
 * The file, saved — or a word about why it could not be. A download that fails is a verb
 * that did not work rather than an export that did not happen, so it goes to the toast like
 * the copy verbs and leaves the result standing: `new export` beside it is the way out when
 * the file has gone.
 */
function download(href: string, name: string, say: ReturnType<typeof useToast>): void {
  fetchFile(href, name).catch((err: unknown) =>
    say(
      `Could not download ${name} — ${err instanceof Error ? err.message : String(err)}`,
      'error',
    ),
  )
}

/**
 * Saves the file, without leaving the page — a reload closes the menu and,
 * mid-export, strands the result the page is waiting for.
 *
 * **Fetched rather than handed to an `<a href>` straight off**, because that
 * anchor saves whatever comes back, 404 body included. A held result outlives
 * its file — deleted by hand, cleared by `atelier prune`, or belonging to a
 * checkout that had this port first — and a person pressing `download again`
 * then got the route's refusal saved as a text file and no word on screen.
 * So the answer is read first, and a refusal is thrown with what the server
 * said in it.
 */
async function fetchFile(href: string, name: string): Promise<void> {
  const res = await fetch(href)
  if (!res.ok) {
    const said = await res.text().catch(() => '')
    throw new Error(said.trim().length > 0 ? said.trim() : `the gallery answered ${res.status}`)
  }
  const url = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = url
  // The name has to be given here: a blob URL carries no `content-disposition`
  // for the browser to take it from, which the route's own response did.
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // Revoked a turn later, not here: the click reads the blob after this returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
