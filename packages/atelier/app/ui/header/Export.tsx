import { useEffect, useState } from 'react'
import {
  askPublish,
  askUnsaved,
  type ExportChoice,
  type ExportDesign,
  type ExportTarget,
} from '../../lib/exporting'
import { clearHeld, startExport, useHeld } from '../../lib/held'
import { saveValues } from '../../lib/save'
import { useToast } from '../Toast'
import { Cell } from './Cell'
import { ExportMenu, type Check, type Phase, type Verbs } from './ExportMenu'
import './export.css'

/**
 * The Export cell: its own cell right after Prompt, and a menu hanging from it
 * that holds every state — choosing, save first, the publish confirmation, and
 * the result: waiting, done or failed. The placement is
 * `.atelier/2026-09/export-control/2026-09-11-v1/beside-prompt.tsx`; what a
 * result does is `2026-09-11-final/result-holds.tsx`.
 *
 * It acts on what Prompt names: the round on its grid, the design alone in
 * focus. The strip's one menu owner (`useMenu` in `PrimaryRail`) decides whether
 * the menu is open, so clicking elsewhere, Escape or opening Viewport closes it
 * like any other.
 *
 * **Until it is dismissed, the result is the control.** The most recent export
 * lives in `held.ts` rather than here, because this cell is keyed by what the
 * screen would export and remounts when that changes. While a result is held
 * the cell reads its state alone — Exporting…, Ready, Failed — and the menu
 * opens onto the result on every screen, naming what it exported. `new export`
 * clears it onto the choosing form; `dismiss` clears it and closes. A waiting
 * result offers neither: the CLI builds one at a time in a checkout.
 */
export function ExportCell({
  target,
  menu,
}: {
  target: ExportTarget
  menu: { open: string | null; toggle: (id: string) => void; close: () => void }
}) {
  const say = useToast()
  const held = useHeld()
  const [phase, setPhase] = useState<Phase>({ at: 'closed' })
  const [choice, setChoice] = useState<ExportChoice>({
    tweakable: false,
    sealed: false,
    r2: false,
  })
  const [check, setCheck] = useState<Check | null>(null)
  const [differ, setDiffer] = useState<ExportDesign[]>([])

  const shown = menu.open === 'export'

  // The strip closed the menu under a choice — clicked elsewhere, Escape, or
  // another cell opened. Forget the choice in progress, so the next open starts
  // at choosing rather than on a stale "save first?".
  useEffect(() => {
    if (phase.at !== 'closed' && !shown) setPhase({ at: 'closed' })
  }, [shown, phase.at])

  const fail = (err: unknown) =>
    setPhase({ at: 'failed', error: err instanceof Error ? err.message : String(err) })

  const whichDiffer = async () => {
    const ids = await askUnsaved(target.designs)
    return target.designs.filter((design) => ids.includes(design.id))
  }

  /**
   * Onto the choosing form, asking what it needs. An unblocked publish answer
   * is kept for the life of the cell, because `wrangler whoami` takes seconds;
   * a blocked one is asked again every time, because the reason it gives —
   * log in — is a step the person may just have taken.
   */
  const choose = () => {
    setPhase({ at: 'choose' })
    if (check === null || (check !== 'asking' && check.blocked !== null)) {
      setCheck('asking')
      askPublish(target.ref).then(setCheck, (err: unknown) =>
        setCheck({
          blocked: err instanceof Error ? err.message : String(err),
          bucket: null,
          key: '',
        }),
      )
    }
    whichDiffer().then(setDiffer, fail)
  }

  const toggle = () => {
    if (!shown && held === null) choose()
    menu.toggle('export')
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
        if (answer.download !== null) download(answer.download)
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
        afterSave()
      }, fail)
    },
    skipSave: afterSave,
    publish: run,
    back: () => setPhase({ at: 'choose' }),
    cancel: () => {
      setPhase({ at: 'closed' })
      menu.close()
    },
    fresh: () => {
      clearHeld()
      choose()
    },
    dismiss: () => {
      clearHeld()
      setPhase({ at: 'closed' })
      menu.close()
    },
    again: download,
    copy: (text, label) => {
      navigator.clipboard.writeText(text).then(
        () => say(`Copied ${label}`),
        () => say('Clipboard blocked — nothing was copied', 'error'),
      )
    },
  }

  const said = word(held?.at ?? null, target.short)
  return (
    <Cell label="Export" value={said.word} icon={said.icon} on={shown} onClick={toggle}>
      {shown && (
        <div className="at-export" data-atelier="export">
          <ExportMenu
            target={target}
            held={held}
            phase={phase}
            choice={choice}
            check={check}
            differ={differ}
            verbs={verbs}
          />
        </div>
      )}
    </Cell>
  )
}

/** What the cell says: a held result's state alone, or what the screen would export. */
function word(
  held: 'waiting' | 'done' | 'failed' | null,
  short: string,
): { word: string; icon: 'file' | 'check' | 'warn' } {
  if (held === 'waiting') return { word: 'Exporting…', icon: 'file' }
  if (held === 'done') return { word: 'Ready', icon: 'check' }
  if (held === 'failed') return { word: 'Failed', icon: 'warn' }
  return { word: short, icon: 'file' }
}

/**
 * Points the browser at the file. Same origin and sent as an attachment, so
 * this saves it without leaving the page — and without a reload, which closes
 * the menu and, mid-export, strands the result the page is waiting for.
 */
function download(href: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = ''
  document.body.append(link)
  link.click()
  link.remove()
}
