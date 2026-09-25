# Status

Where walkdown stands, written after the Core build (commits `dc0b8af` and `1d1ecca`) so
the work can resume from here. `README.md` says what walkdown is; this file says what is
left. Replace it rather than append to it.

## What exists

| part | state |
|---|---|
| Record format | A zod schema in `src/record/schema.ts`, format version 1, with a description on every field and a `questions:` field the page never shows. A record is a tree of claims (`id`, `title`, `line`, `body`, `code`, `claims`); a body is markdown strings and figures (`before-after`, `shift`, `excerpt`, `table`, `image`, `flow`). On disk it is a folder of claim files: a YAML header and a markdown body each, with figures as ```` ```yaml <type> ```` fences. `src/record/load.ts` assembles the tree and a map of where each part was written, so every problem names a file and a line. `GLOSSARY.md` has the words |
| `hunks` | Assigns `path#n` ids from one pinned `git diff` against the first parent. Against orkestra-ts `291b2ffe` it lists 24 hunks |
| `check` | Validates ids, anchors, flows and images, resolves hunk refs with `--repo`, and warns about hunks nothing names. A flow's steps are the claim's own supporting claims, its hops name steps, every step is reachable from the start, and a claim has one flow at most. A field the format does not name is refused by name |
| `read` | Prints the view model page by page, headed by level and by what each page opens from, with each flow's steps in reading order, their branches and loops. It takes a record folder only |
| `build` | Writes one self-contained HTML page: the bundled script and stylesheet with the three typefaces as woff2, and one JSON element holding the record and the hunks it names, marked with the format version. The browser builds the view from it. Image figures are embedded as data URLs. Refuses a record `check --repo` reports errors for. #78 builds to about 800 KB |
| `reference` | Markdown generated from the schema's descriptions; `--json` prints JSON Schema |
| `init <dir>` | Writes the skill into `<dir>`, with the format guide as `references/format.md`, and keeps it current. The skill has the six authoring stages |
| View model | `src/view/model.ts`. It is the contract between `read` and the renderer: every claim page (the top page, each drawer) draws its heading, its body blocks, then its supporting claims outside its flow as rows; a flow's steps are rows inside the flow, in reading order. Every row opens a drawer, to any depth. Hunk refs are resolved into files with counts and numbered lines |
| Fixtures | `fixtures/orkestra-ts-78/`, the walkdown of orkestra-ts #78 (`291b2ffe`): two changes and the real-trak walkthrough, each a Rail flow, all 24 hunks named. `fixtures/orkestra-ts-91/`, invented: a flow that forks three ways, joins and loops, and a gate that forks and joins |

## What passes

Checked on 2026-09-24:

- `pnpm verify` passes with zero warnings: fmt, tsc, oxlint, knip, and the tests.
- `node bin/walkdown.ts check fixtures/orkestra-ts-78 --repo <orkestra-ts>` prints `ok`.
- `pnpm build` emits `dist/bin/walkdown.js` and bundles the page into `dist/page/`.
- `build` on #78 writes a page that opens from disk with the network blocked, and its
  claims, spines, close, prev/next and file folding all work.
- One crit on #78 answered all 8 agreed questions from `read` alone. It marked one answer
  partial, because change 2 has no open-items page.

## Unfinished or known broken

- The renderer draws claim pages, claim rows, every figure, Rail and Split, and the stacked
  drawer (`src/page/`), in the page `build` writes. Stages, `kind`, `edges`, `axes`, `when`
  and `kind: schema` left the format. No `preview`.
- The skill's last stage reviews through `build`, because `preview` is not built; it is
  rewritten when `preview` is.
- `read` cannot read a built page's embedded JSON. The payload is shaped so it can later.
- There is no git remote, and nothing is published to npm. The person does both after v1
  has produced one real walkdown.

## Left for v1, in order

1. **Review Core.** Review the two commits above.
2. **Run the visual-language round.** Compare three directions side by side on #78's
   content, laid out by hand: a technical document, a developer tool, and a whiteboard
   sketch. Run it only after a high-level approach is agreed. The round ends in a token
   set for light and dark that follows the system setting, and a glyph and a colour for
   each note kind. Take nothing from the prototypes or the Orkestra client. The visuals
   may echo the name but must not be contrived.
3. **Build the renderer, with specimens and the 390px overflow check.**
   - React components with Tailwind and the tokens from step 2.
   - It is plain: keep the prototypes' information and navigation, not their tuned
     layout. That means drawers that open from the right and stack, previous and next
     through the flow, notes drawn in place, and folded hunks that read clearly as
     something to open. The top page and drawers are the only screens: own pages and
     notes pages are gone.
   - The top page carries the record's title, its top-level detail and the flow's hops.
     A map that follows the scroll holds only the hops.
   - It draws flows as Rail or Split. It follows the view model, so any level `read`
     shows is a level the page has.
   - Specimens are small record-YAML snippets that the schema validates, rendered in
     atelier at desk and phone widths. An automated check fails when any specimen scrolls
     sideways at 390px.
   - An image block is a screenshot or SVG file. Embedded HTML and custom components are
     out.
4. **Add `preview`.** `build` is done.
   - `preview` serves a record locally and rebuilds on save. It has no pins and no
     in-page feedback; feedback reaches the agent through chat.
   - `read` may also learn to read a built page here.
5. **Write the authoring skill that `init` installs.** Written (`templates/skill/SKILL.md`),
   reviewing through `build` until `preview` exists. The plan it was written from:
   1. The agent and the person agree the key questions. The agent always proposes some,
      starting from reference questions, and stays open to new ones.
   2. They agree the shape. A value followed through steps gives a flow. Independent
      changes each get their own record. Anything else is claims under claims.
   3. The agent drafts the record and runs `check`.
   4. The crit: a reviewer subagent that did not write the record answers the agreed
      questions from `read`'s output and says where it does not know. The author fixes
      what it got wrong or could not answer.
   5. The person reviews the record in `preview` and gives feedback in chat.

   The skill says how a record is authored, what the components are, and best practice.
   It limits nothing the agent reads or runs, and it knows nothing of Orkestra. Hunk
   coverage is a warning, and the response to it is the agent's judgement. The page
   never shows the questions; they decide coverage and the wording of headers.
6. **Prove v1 on one real merged PR from orkestra-ts that is not a fixture.** Author it
   with the skill, check it, and build it. #95, with its provider fork, is a candidate now
   that branching flows are drawn.

## After v1, in order

1. **Publish and republish.**
   - `publish` uploads to Cloudflare R2 with `wrangler`, copying atelier's approach: one
     bucket per repository named after the git remote, recorded in config.
   - A page is sealed behind a password by default, and a flag publishes it unsealed.
     The password is the merged commit's full SHA. The address is keyed by record id and
     never contains the SHA.
   - Sealing encrypts only the embedded record JSON. `republish` rebuilds every
     published page with the current renderer and stylesheet, keeps the ciphertext, and
     uploads to the same address without knowing any password.
2. **The schema spine.** The changed shapes are drawn as field tables, with each field's
   type before beside after, and a separate block for a property of the collection that
   no field carries. A field's popout holds its rules, worked cases, notes and code. The
   #85 fixture is written here. It returns to the format through its own design round.
3. **Axes, with variant maps and the case block.** A UI prototype round comes first. A
   record declares independent axes, and any value may be a variant keyed by a subset of
   axis values. The most specific variant wins. Axes may show or hide items, edges and
   notes. `check` refuses a record where two equally specific variants both match. #95's
   scenario picker and its Claude/Codex choice are the cases to prove it on.
