import type { Tool } from '@tiniestfox/kit/cli'
import { check } from './check.ts'
import { init, refreshSkill } from './init.ts'
import { note } from './note.ts'
import { open } from './open.ts'
import { run } from './run.ts'
import { take } from './take.ts'

export const STILLROOM: Tool = {
  name: 'stillroom',
  summary: "a local place where an agent's data experiment lives and a person reads it",
  commands: {
    take: {
      run: take,
      forms: [
        {
          usage: 'take <experiment>/<stage>/<take> [--from <take>]',
          says: [
            "scaffold a take: copy the source take's code, pipeline.yaml, inputs, lenses, files.yaml and gold.yaml, leave its notes, exhibits and runs behind, and write a fresh take.yaml that records it as from. The source is the stage's newest take unless --from names one (<take>, or <stage>/<take>)",
          ],
        },
      ],
    },
    run: {
      run,
      forms: [
        {
          usage: 'run <experiment>/<stage>/<take> [--trial | --labelled]',
          says: [
            "run the take's pipeline.yaml: each step whose code, config or input contents changed runs, from the repository root with STILLROOM_TAKE set, and every other step reuses its exhibit. Keeps the run in runs/<n>/: its kind, commit, timing, input hashes, each step's outcome, and the steps' stderr with the repository root taken out. Prints the take's link on the page. Exits non-zero when a step failed",
            "--trial cuts the table the pipeline names in rows to a small sample, spread across the columns its trial names, to see that the code works; --labelled cuts it to the rows the take's gold set labels, to see how well it scores. With neither, every row runs. The take keeps only its latest run's tables",
          ],
        },
      ],
    },
    note: {
      run: note,
      forms: [
        {
          usage: 'note <experiment>/<stage>/<take> <text | ->',
          says: [
            "append a note, in markdown, to the take's notes.jsonl, stamped with the time and the take's latest run. Notes are only ever added to, so the page can show when each was written. - reads the text from stdin",
          ],
        },
      ],
    },
    check: {
      run: check,
      forms: [
        {
          usage: 'check <experiment> [--json]',
          says: ['what is wrong with the files: errors fail it, warnings and notes do not'],
        },
      ],
    },
    open: {
      run: open,
      forms: [
        {
          usage: 'open <experiment> [--port <n>]',
          says: [
            'serve the read-only page in the foreground, on a port the experiment keeps from one open to the next, reading the folder on every request. Ctrl-C stops it',
          ],
        },
        {
          usage: 'open [--port <n>]',
          says: [
            "serve every experiment from one port instead: an index at / that lists them, and each experiment's page under /<name>/. Reads the folders on every request, so an experiment created since shows on a reload",
          ],
        },
      ],
    },
    init: {
      run: init,
      forms: [
        {
          usage: 'init [<dir>]',
          says: [
            'write the skill into <dir>, .claude/skills/stillroom by default. Every other command keeps a copy at the default place current',
          ],
        },
      ],
    },
  },
  before: (command, _argv, cwd) => {
    if (command !== 'init') refreshSkill(cwd)
  },
  footer: `
  An experiment is a folder, .experiments/<name>/ at the repository root, which git
  ignores. The agent writes its words and structure as files; the skill says which.`,
}
