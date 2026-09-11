import { useEffect, useState } from 'react'
import {
  askPublish,
  askUnsaved,
  runExport,
  type ExportChoice,
  type ExportDesign,
  type ExportTarget,
} from '../../lib/exporting'
import { saveValues } from '../../lib/save'
import { useToast } from '../Toast'
import { Cell } from './Cell'
import { ExportMenu, type Check, type Phase, type Verbs } from './ExportMenu'
import './export.css'

/**
 * The Export cell: its own cell right after Prompt, and a menu hanging from it
 * that holds every state — choosing, save first, the publish confirmation,
 * waiting, done and failure. Settled in
 * `.atelier/2026-09/export-control/2026-09-11-final`.
 *
 * It acts on what Prompt names: the round on its grid, the design alone in
 * focus. The strip's one menu owner (`useMenu` in `PrimaryRail`) decides whether
 * the menu is *open* while a choice is being made, so clicking elsewhere or
 * opening Viewport closes it like any other. **A result is not a menu.** Once
 * the export is running, done or failed, the menu stays whatever is clicked,
 * until it is dismissed — a password shown once and a failure's whole message
 * are the two things this control exists to keep on screen.
 *
 * Keyed by ref where it is rendered, so stepping to another round or design
 * while a result waits drops it: the file is still in `.atelier/.exports/`,
 * and the alternative — a result about one thing under a strip naming another
 * — was never drawn. `notes.md` in the round lists it as open.
 */
export function ExportCell({
  target,
  menu,
}: {
  target: ExportTarget
  menu: { open: string | null; toggle: (id: string) => void; close: () => void }
}) {
  const say = useToast()
  const [phase, setPhase] = useState<Phase>({ at: 'closed' })
  const [choice, setChoice] = useState<ExportChoice>({
    tweakable: false,
    sealed: false,
    r2: false,
  })
  // Asked once, on the first open, and kept: `wrangler whoami` takes seconds.
  const [check, setCheck] = useState<Check | null>(null)
  const [differ, setDiffer] = useState<ExportDesign[]>([])

  const settled = phase.at === 'waiting' || phase.at === 'done' || phase.at === 'failed'
  const shown = settled || (phase.at !== 'closed' && menu.open === 'export')

  // The strip closed the menu under a choice — clicked elsewhere, Escape, or
  // another cell opened. Forget the choice in progress, so the next open starts
  // at choosing rather than on a stale "save first?".
  useEffect(() => {
    if (!settled && phase.at !== 'closed' && menu.open !== 'export') setPhase({ at: 'closed' })
  }, [menu.open, settled, phase.at])

  const fail = (err: unknown) =>
    setPhase({ at: 'failed', error: err instanceof Error ? err.message : String(err) })

  const whichDiffer = async () => {
    const ids = await askUnsaved(target.designs)
    return target.designs.filter((design) => ids.includes(design.id))
  }

  const open = () => {
    setPhase({ at: 'choose' })
    menu.toggle('export')
    if (check === null) {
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
    if (settled) return
    if (phase.at === 'closed') open()
    else menu.toggle('export')
  }

  const publishing = choice.r2 && check !== null && check !== 'asking' && check.blocked === null

  const run = () => {
    setPhase({ at: 'waiting' })
    runExport(target.ref, choice).then((answer) => {
      setPhase({ at: 'done', answer })
      if (answer.download !== null) download(answer.download)
    }, fail)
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
    dismiss: () => {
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

  const said = word(phase, target.short)
  return (
    <Cell label="Export" value={said.word} icon={said.icon} on={shown} onClick={toggle}>
      {shown && (
        <div className="at-export" data-atelier="export">
          <ExportMenu
            target={target}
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

/** What the cell itself says while it is not open onto a choice. */
function word(phase: Phase, short: string): { word: string; icon: 'file' | 'check' | 'warn' } {
  if (phase.at === 'waiting') return { word: 'Exporting…', icon: 'file' }
  if (phase.at === 'done') return { word: 'Ready', icon: 'check' }
  if (phase.at === 'failed') return { word: 'Failed', icon: 'warn' }
  return { word: short, icon: 'file' }
}

/**
 * Points the browser at the file. Same origin and sent as an attachment, so
 * this saves it without leaving the page — and without a reload, which would
 * drop the result the menu is showing.
 */
function download(href: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = ''
  document.body.append(link)
  link.click()
  link.remove()
}
