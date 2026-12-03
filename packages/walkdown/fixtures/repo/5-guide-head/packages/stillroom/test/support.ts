import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'

/** A throwaway repository with one commit, and `.experiments/<name>/` written from `files`. */
export function repoWith(files: Readonly<Record<string, string>>): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stillroom-')))
  const git = (...args: string[]): void => {
    execFileSync('git', args, { cwd: root, stdio: 'ignore' })
  }
  git('init', '-q')
  git(
    '-c',
    'user.email=t@example.com',
    '-c',
    'user.name=t',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'start',
  )
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(root, '.experiments', rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  return root
}

/** Every file under `dir` with its contents, to show nothing changed. */
export function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name)
      if (e.isDirectory()) walk(full)
      else
        out[path.relative(dir, full)] =
          `${fs.statSync(full).mtimeMs}:${fs.readFileSync(full, 'utf8')}`
    }
  }
  walk(dir)
  return out
}

/** A stream that keeps what is written to it. */
export function sink(): { stream: PassThrough; text: () => string } {
  const stream = new PassThrough()
  const chunks: Buffer[] = []
  stream.on('data', (c: Buffer) => chunks.push(c))
  return { stream, text: () => Buffer.concat(chunks).toString('utf8') }
}

/** A command that runs Node on a script, the way an agent's code would be run. */
export const node = (script: string): string[] => [process.execPath, '-e', script]

export const EXPERIMENT = {
  'mite/experiment.yaml':
    'title: Reader interest\nasked: which stories do readers want?\nphases: [label, score]\n',
  'mite/aim.md': 'Find which **story** a reader wants next.\n',
  'mite/glossary.yaml':
    '- term: story\n  aliases: [stories]\n  definition: a group of headlines about one event\n  not: headline\n',
  'mite/label/phase.yaml': 'title: Label stories\nkept: take-1\n',
  'mite/label/take-1/take.yaml':
    'created: 2026-10-01T10:00:00.000Z\nintent: label the stories by hand\nverdict: labelled 3 stories\n',
  'mite/label/take-1/notes.jsonl':
    '{"at":"2026-10-01T00:00:00Z","run":null,"text":"Labelled 3 stories by hand."}\n',
  'mite/label/take-1/code.py': 'print("label")\n',
  'mite/label/take-1/inputs/prompt.json': '{"template": "{{story}}"}\n',
  'mite/label/take-1/lenses.yaml':
    'stories.csv:\n  - id: big\n    name: Big ones\n    description: three or more readers\n    where: [{col: readers, op: gte, value: 3}]\n    sort: {col: readers, dir: desc}\n',
  'mite/label/take-1/exhibits/stories.csv':
    'story,readers,note\nsleep,5,"two\nlines"\nfood,1,\nplay,3,"has ""quotes"""\n',
  'mite/label/take-1/runs/1/run.json':
    '{"command":"python code.py","commit":"abc","started":"2026-10-01T10:00:00.000Z","finished":"2026-10-01T10:00:05.000Z","exit":0,"signal":null}\n',
  'mite/label/take-1/runs/1/stdout.log': 'label\n',
  'mite/score/phase.yaml': 'title: Score\npurpose: score each story\n',
}

/**
 * The sample experiment with a gold set: `label/gold-1` files one, keyed by story, and
 * take-1's `stories.csv` joins to it with its `verdict` as the answer. `sleep` agrees, `food`
 * disagrees, `rest` has no answer and `play` is not labelled.
 */
export const GOLD = {
  ...EXPERIMENT,
  'mite/label/take-1/exhibits/stories.csv':
    'story,readers,verdict\nsleep,5,yes\nfood,1,yes\nplay,3,no\nrest,0,\n',
  'mite/label/take-1/lenses.yaml':
    'stories.csv:\n  - id: big\n    name: Big ones\n    where: [{col: readers, op: gte, value: 3}]\n    sort: {col: readers, dir: desc}\n',
  'mite/label/take-1/gold.yaml': 'joins:\n  stories.csv: {gold: label/gold-1, answer: verdict}\n',
  'mite/label/take-1/files.yaml':
    'inputs/prompt.json: {note: the template each story is sent through}\n',
  'mite/label/take-1/inputs/labels.csv': 'story,why\nsleep,asked\n',
  'mite/label/gold-1/take.yaml':
    'created: 2026-10-01T09:00:00.000Z\nintent: label stories by hand\n',
  'mite/label/gold-1/gold.yaml': 'files: gold.csv\nkey: story\n',
  'mite/label/gold-1/exhibits/gold.csv':
    'story,split,label,reason\nsleep,tune,yes,obvious\nfood,holdout,no,\nrest,tune,no,quiet\n',
}
