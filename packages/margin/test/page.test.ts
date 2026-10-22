import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { PKG_ROOT } from '../src/lib/paths.ts'
import type { Group, Piece, Row } from '../src/record/model.ts'
import { tokensCss } from '../src/page/config.ts'
import { draftKey, keptJson, parseKept } from '../src/page/drafts.ts'
import { draftsIn, notesOf } from '../src/page/pieces.ts'

/*
 * What the page works out without a browser: how concerns pair with notes, which drawn rows a
 * range names, and what it reads back from storage.
 */

const line = (sign: ' ' | '+' | '-', old: number | null, now: number | null): Row => ({
  kind: 'line',
  sign,
  text: `line ${now ?? old}`,
  old,
  new: now,
  inDiff: true,
})

/** Lines 10–14 with line 12 changed: old 12 removed, new 12 added. */
const PIECE: Piece = {
  path: 'src/a.ts',
  reason: 'why',
  status: 'modified',
  added: 1,
  removed: 1,
  rows: [
    line(' ', 10, 10),
    line(' ', 11, 11),
    line('-', 12, null),
    line('+', null, 12),
    line(' ', 13, 13),
    line(' ', 14, 14),
  ],
}

const mark = (side: 'new' | 'old', from: number, to: number, text: string) => ({
  path: 'src/a.ts',
  side,
  from,
  to,
  text,
})

const draft = (at: number, side: 'RIGHT' | 'LEFT') => ({
  path: 'src/a.ts',
  line: at,
  side,
  body: 'b',
  outside: false,
})

const GROUP: Group = {
  id: 'g',
  title: 'G',
  text: '',
  other: false,
  pieces: [PIECE],
  notes: [mark('new', 11, 13, 'the note')],
  concerns: [mark('new', 12, 12, 'inside the note'), mark('new', 14, 14, 'on its own')],
}

describe('the page', () => {
  it('hangs a concern inside a note under it, and draws one outside every note alone', () => {
    const notes = notesOf(GROUP, PIECE)
    assert.deepEqual(
      notes.map((n) => [n.text, n.from, n.to, n.concern, n.marks ?? [], n.tone]),
      [
        ['the note', 1, 4, false, [3], undefined],
        ['on its own', 5, 5, true, [], 'risk'],
      ],
    )
    assert.deepEqual(
      notes[0]?.attached.map((a) => [a.text, a.anchor]),
      [['inside the note', { path: 'src/a.ts', line: 12, side: 'RIGHT' }]],
    )
  })

  it('names a removed line by its old number, on the left', () => {
    const old = { ...GROUP, notes: [mark('old', 12, 12, 'the removed line')], concerns: [] }
    const [n] = notesOf(old, PIECE)
    assert.deepEqual(
      [n?.from, n?.to, n?.anchor],
      [2, 2, { path: 'src/a.ts', line: 12, side: 'LEFT' }],
    )
  })

  it('counts only the drafts on lines a piece draws', () => {
    assert.equal(draftsIn([draft(12, 'RIGHT'), draft(12, 'LEFT'), draft(40, 'RIGHT')], [PIECE]), 2)
  })

  it('reads back what it stored, and takes anything unreadable as nothing kept', () => {
    const kept = {
      drafts: [{ path: 'a', line: 1, side: 'LEFT' as const, body: 'b', outside: true }],
      summary: 's',
      verdict: 'approve' as const,
    }
    assert.deepEqual(parseKept(keptJson(kept)), kept)
    assert.equal(keptJson({ drafts: [], summary: '', verdict: 'comment' }), null)
    assert.deepEqual(parseKept('{"drafts":[{"path":1}],"verdict":"merge"}'), {
      drafts: [],
      summary: '',
      verdict: 'comment',
    })
    assert.deepEqual(parseKept('not json').drafts, [])
    assert.equal(draftKey(kept.drafts[0] ?? { path: '', line: 0, side: 'RIGHT' }), 'LEFT:a:1')
  })

  it('tokens.css is what the config makes — run `pnpm tokens` when it is not', () => {
    assert.equal(fs.readFileSync(path.join(PKG_ROOT, 'src/page/tokens.css'), 'utf8'), tokensCss())
  })
})
