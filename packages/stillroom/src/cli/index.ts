import type { Tool } from '@tiniestfox/kit/cli'
import { archive } from './archive.ts'
import { check } from './check.ts'
import { history } from './history.ts'
import { init, refreshSkill } from './init.ts'
import { note } from './note.ts'
import { open } from './open.ts'
import { restore } from './restore.ts'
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
            "serve every experiment from one port instead: an index at / that lists them, and each experiment's page under /<name>/. Reads the folders on every request, so an experiment created since shows on a reload. Lists the repository's archived experiments beside them, and opens a past copy of any without adding it to yours",
          ],
        },
      ],
    },
    archive: {
      run: archive,
      forms: [
        {
          usage: 'archive <experiment> [--leave-out <path>]… [--put-back <path>]…',
          says: [
            'store the whole experiment, as it stands, as a dated record that never changes, in the place .experiments/stillroom.config.json names: hidden refs on a git remote, hidden refs in this clone, or a private R2 bucket. Hidden files, the response cache and __pycache__ are never in one. Going to a remote or a bucket, it stops until a person has agreed to this experiment going there, and lists what would go',
            '--leave-out keeps a file, named by its path in the experiment, out of this record and every later one, and with it any copy holding the same contents, wherever it is; the page says so wherever it would be drawn. --put-back lets those contents go again, from every file holding them, and has to be agreed to again',
          ],
        },
        {
          usage: 'archive <experiment> --confirm',
          says: [
            'for a person to run, never an agent: agree to this experiment going to the place the config names. Lists what would go and who could read it, and sends nothing itself. Lapses when the experiment is renamed or the place changes',
          ],
        },
      ],
    },
    history: {
      run: history,
      forms: [
        {
          usage: 'history [<experiment>[@<date>]] [--json]',
          says: [
            "what the archive holds for this repository, whether or not the experiment was ever in this checkout: every record, or one record's stages, files and what it went without",
          ],
        },
      ],
    },
    restore: {
      run: restore,
      forms: [
        {
          usage: 'restore <experiment>[@<date>]',
          says: [
            'bring an archived experiment back among these, whole, to go on with: its newest record, or the one from that date. Never writes over an experiment that is already here',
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
