import assert from 'node:assert/strict'
import { it } from 'node:test'
import { fileTree } from '../src/file-tree.ts'

it('folds a lone directory into its parent and lists directories before files', () => {
  const tree = fileTree([
    { path: 'app/controllers/admin/a.rb' },
    { path: 'app/models/b.rb' },
    { path: 'c.md' },
  ])
  assert.deepEqual(
    tree.dirs.map((d) => [d.name, d.dirs.map((x) => x.name)]),
    [['app', ['controllers/admin', 'models']]],
  )
  assert.deepEqual(
    tree.files.map((f) => f.name),
    ['c.md'],
  )
})
