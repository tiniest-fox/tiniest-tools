import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { InputFile, TakeView } from '../experiment/model.ts'
import { getInput } from './api.ts'
import { sizeOf } from './lookups.ts'
import { Prose } from './marks.tsx'
import { InputTable } from './table.tsx'

/*
 * Inputs: every file in the take's `inputs/`, with the agent's line on each. CSV and JSONL
 * are tables, through the same route as exhibits; other text is shown as it is written; a
 * file that is not text is named with its size.
 */

const formatOf = (f: InputFile): string =>
  f.format ?? (f.text ? (f.name.split('.').at(-1) ?? 'text') : 'not text')

function Text({ take, input }: { take: TakeView; input: string }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setText(null)
    getInput(take.path, input).then(
      (t) => live && setText(t),
      (e: unknown) => live && setText(`could not read ${input}: ${messageOf(e)}`),
    )
    return () => {
      live = false
    }
  }, [take.path, input])
  return <pre className="sr-pre sr-inputtext">{text ?? '…'}</pre>
}

export function InputsTab({ take }: { take: TakeView }) {
  const [picked, setPicked] = useState<string | null>(null)
  const input = take.inputs.find((i) => i.name === picked) ?? take.inputs.at(0)
  if (input === undefined) {
    return (
      <div className="sr-norecord" style={{ padding: '18px 20px', fontSize: 13 }}>
        This take has no inputs/ folder, so it declared no inputs.
      </div>
    )
  }
  return (
    <div className="sr-pane">
      {take.inputs.length > 1 ? (
        <div className="sr-files">
          {take.inputs.map((i) => (
            <button
              key={i.name}
              type="button"
              className="sr-file"
              aria-current={i.name === input.name}
              onClick={() => setPicked(i.name)}
            >
              {i.name}
            </button>
          ))}
        </div>
      ) : null}
      <code className="sr-mono sr-muted" style={{ fontSize: 11.5 }}>
        {input.name} · {formatOf(input)} · {sizeOf(input.size)} · in the take’s inputs/, copied
        forward by take
      </code>
      {input.says === null ? null : (
        <div className="sr-says">
          <Prose text={input.says} />
        </div>
      )}
      {input.format !== null ? (
        <InputTable key={input.name} take={take} input={input.name} />
      ) : input.text ? (
        <Text take={take} input={input.name} />
      ) : null}
    </div>
  )
}
