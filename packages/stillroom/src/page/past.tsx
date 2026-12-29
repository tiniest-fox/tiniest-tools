// # A past copy, and commands to copy
//
// The line over a record opened from the archive. The page never restores anything: it shows
// the command that does, since every change goes through the agent or a terminal.

import { Icon } from '@tiniestfox/kit/ui/icons'
import { useState } from 'react'
import type { PastCopy } from '../experiment/model.ts'
import { dayAndTime } from './lookups.ts'

/** A command to run in a terminal, copied by pressing it. */
export function Command({ text }: { text: string }) {
  const [said, setSaid] = useState('Copy')
  return (
    <button
      type="button"
      className="sr-btn sr-command"
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setSaid('Copied'),
          () => setSaid('Not copied'),
        )
      }}
    >
      <code>{text}</code>
      <Icon name={said === 'Copied' ? 'check' : 'copy'} size={12} />
      <span>{said}</span>
    </button>
  )
}

/** Says this is a past copy, from when and by whom, with the command that brings it back. */
export function PastBar({ past }: { past: PastCopy }) {
  return (
    <div className="sr-past" role="note">
      <Icon name="archive" size={14} />
      <span className="sr-pastsay">
        <b>A past copy, archived {dayAndTime(past.archived)}</b> by {past.by}. It never changes, and
        it is not among the experiments here.
      </span>
      <Command text={`stillroom restore ${past.ref}`} />
    </div>
  )
}
