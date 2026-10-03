import { messageOf } from '@tiniestfox/kit/errors'
import { useEffect, useState } from 'react'
import type { TakeFile, TakeView } from '../experiment/model.ts'
import { getInput } from './api.ts'
import { sizeOf } from './lookups.ts'
import { Prose } from './marks.tsx'
import { InputTable } from './table.tsx'

/*
 * Inputs: every file in the take's `inputs/`, with the agent's note on each from `files.yaml`. CSV and JSONL
 * are tables, through the same route as exhibits; other text is shown as it is written; a
 * file that is not text is named with its size.
 */

/** An input as this tab names it: by its path under `inputs/`. */
type Input = TakeFile & { readonly name: string }

const formatOf = (f: Input): string =>
  f.format ?? (f.text ? (f.name.split('.').at(-1) ?? 'text') : 'not text')

const inputsOf = (take: TakeView): Input[] =>
  take.files.flatMap((f) =>
    f.kind === 'input' ? [{ ...f, name: f.path.slice(f.path.indexOf('/') + 1) }] : [],
  )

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
  const inputs = inputsOf(take)
  const input = inputs.find((i) => i.name === picked) ?? inputs.at(0)
  if (input === undefined) {
    return (
      <div className="sr-norecord" style={{ padding: '18px 20px', fontSize: 13 }}>
        This take has no inputs/ folder, so it declared no inputs.
      </div>
    )
  }
  return (
    <div className="sr-pane">
      {inputs.length > 1 ? (
        <div className="sr-files">
          {inputs.map((i) => (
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
      {input.note === null ? null : (
        <div className="sr-says">
          <Prose text={input.note} />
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
