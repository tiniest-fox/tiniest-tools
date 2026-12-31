// # Export, at phone width
//
// The menu is the desk's; only where it sits is here.

import { useEffect } from 'react'
import type { ExportTarget } from '../../lib/exporting'
import '../header/export.css'
import { ExportMenu } from '../header/ExportMenu'
import { useExport } from '../header/useExport'
import { Sheet } from './Sheet'

/**
 * Export on a phone: the desk cell's own menu, in a sheet.
 *
 * Mounted for as long as the screen has something to export rather than while the sheet
 * is up, so what it has learnt about publishing is asked once and not on every opening.
 */
export function PhoneExport({
  target,
  open,
  onClose,
  onSaved,
}: {
  target: ExportTarget
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { choose, menu } = useExport({ target, shown: open, close: onClose, onSaved })
  const { held } = menu
  useEffect(() => {
    if (open && held === null) choose()
    // oxlint-disable-next-line react/exhaustive-deps -- on opening, not on a result being cleared
  }, [open])
  if (!open) return null
  return (
    <Sheet label="Export" onClose={onClose}>
      <ExportMenu {...menu} leave={onClose} />
    </Sheet>
  )
}
