import type { ExportTarget } from '../../lib/exporting'
import { Cell } from './Cell'
import { ExportMenu } from './ExportMenu'
import { useExport } from './useExport'
import './export.css'

/**
 * The Export cell: its own cell right after Prompt, and a menu hanging from it
 * that holds every state — choosing, save first, the publish confirmation, and
 * the result: waiting, done or failed.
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
  const shown = menu.open === 'export'
  const { choose, menu: inside } = useExport({ target, shown, close: menu.close })
  const { held } = inside

  const toggle = () => {
    if (!shown && held === null) choose()
    menu.toggle('export')
  }

  const said = word(held?.at ?? null, target.short)
  return (
    <Cell label="Export" value={said.word} icon={said.icon} on={shown} onClick={toggle}>
      {shown && (
        <div className="at-export" data-atelier="export">
          <ExportMenu {...inside} />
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
