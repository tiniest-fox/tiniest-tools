import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Group, Review } from '../src/record/model.ts'
import { promptOf, whereLabel } from '../src/page/prompt.ts'
import { REVIEW } from './support.ts'

/*
 * The prompt the ask control copies: what it says it is about, the pointer to the author's
 * account, and the extra sentence a group or the whole PR takes.
 */

const group = (id: string, title: string, other = false): Group => ({
  id,
  title,
  text: '',
  other,
  pieces: [],
  notes: [],
  concerns: [],
})

const REV: Review = {
  ...REVIEW,
  groups: [
    group('a', 'First'),
    group('live', 'Record what is live'),
    group('other', 'Other', true),
  ],
}
const HEAD = 'hhhhhhh'
const LINE = { kind: 'line', path: 'app/x/loader.rb', side: 'RIGHT', from: 533, to: 533 } as const
const POINTER = `\`margin review 7 --json\` is the author's account: a claim, not proof. The code at ${HEAD} is the evidence; read it with \`git show ${HEAD}:<path>\`.`

describe('promptOf', () => {
  it('names the line, the head and the account, and nothing past the diff', () => {
    assert.equal(
      promptOf(REV, LINE, '  Why here?\n'),
      `Question on o/r#7 at ${HEAD}, about app/x/loader.rb:533:\n\nWhy here?\n\n${POINTER}`,
    )
  })

  it('writes a range with a dash, and a removed line as the old side', () => {
    const p = promptOf(REV, { ...LINE, side: 'LEFT', from: 548, to: 553 }, 'q')
    assert.match(p, /about app\/x\/loader\.rb:548-553 \(old side\):/)
  })

  it('sends a group or the whole PR past the diff', () => {
    const wide = ' Look past the diff, at history and the code around it.'
    const g = promptOf(REV, { kind: 'group', id: 'live' }, 'q')
    assert.match(g, /about group 2, “Record what is live”:/)
    assert.ok(g.endsWith(POINTER + wide))
    const c = promptOf(REV, { kind: 'cover' }, 'q')
    assert.match(c, /about the whole PR:/)
    assert.ok(c.endsWith(POINTER + wide))
  })

  it('names the remote when the review was read from one other than origin', () => {
    assert.match(
      promptOf({ ...REV, remote: 'local' }, LINE, 'q'),
      /`margin review 7 --remote local --json`/,
    )
  })
})

describe('whereLabel', () => {
  it('heads the box with the file and line, the group number, or this PR', () => {
    assert.equal(whereLabel(REV, LINE), 'loader.rb:533')
    assert.equal(whereLabel(REV, { ...LINE, side: 'LEFT', to: 535 }), 'loader.rb:533-535 (old)')
    assert.equal(whereLabel(REV, { kind: 'group', id: 'live' }), 'group 2')
    assert.equal(whereLabel(REV, { kind: 'cover' }), 'this PR')
  })
})
