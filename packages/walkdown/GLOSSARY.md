# GLOSSARY.md

The words walkdown uses, in the record format, the schema's descriptions, `read`'s text,
the view model and the page. Use these and no others. "Surface", "element" and "item" are
no longer walkdown's words, and neither is "path" or "view" for a lens.

## The record

| word | means |
|---|---|
| record | one folder: the central claim in its `index.md`, whose header adds `walkdown`, `slug`, `base`, `head`, `questions` and the fields the top page's header draws: `prs`, `change`, `motivation`, `before` and `after`. The folder's name is the central claim's id |
| diff | what a record with a `base` walks: `base..head`, a direct diff of the two trees, in which every hunk id is numbered. Drawn in the header's Kind cell as `diff` |
| snapshot | a record of the code at one commit, `head`, with no `base` and so no diff: its header carries `motivation` alone, and its code is source references |
| slug | the record's name in its repository: the header strip draws it, and `publish` puts the page at `<repo>/<slug>.html` |
| change kind | what the whole change is, when it is one of three: `fix`, `feature` or `refactor`, drawn as `bug fix`, `new functionality` or `refactor`. Not a claim's kind |
| claim file | one claim on disk: a YAML header between `---` lines, then its body as markdown. `<id>.md` for a claim with no supporting claims, `<id>/index.md` for one with them |
| claim | `id`, `kind`, `title`, `line`, `body`, `code` and `claims`. The only node in the record. Its id is its file or folder name |
| central claim | the root claim, drawn as the top page |
| supporting claim | a claim under another: a file or folder beside its parent's `index.md`, listed in order by that header's `claims:`. Each has exactly one parent |
| kind | what a supporting claim is, when it is one of five: `tradeoff`, `open`, `risk`, `breaking` or `measured` |
| plain claim | a claim with no kind |
| typed claim | a claim with a kind |
| leaf | a claim of a title, an optional line and at most one markdown block: no figure, no code, no supporting claims |
| line | the one-sentence blurb under a title. Optional: a claim without one draws its title alone |
| body | an ordered list of blocks: the markdown under a claim file's header |
| block | a markdown chunk, or a figure |
| figure | a block to look at: `before-after`, `shift`, `excerpt`, `cases`, `sketch`, `snippet`, `table`, `image`, `gallery`, `atlas`, `flow`, `walkthrough` or, on the central claim, `guide`. Written as a fence, ```` ```yaml flow ````, holding its fields as YAML |
| flow | a figure naming some of its claim's supporting claims as steps, with hops between them. A claim has at most one flow or walkthrough |
| walkthrough | a figure of a decision: steps as a flow's are, and options out of each, walked one at a time. It never goes back. A claim has at most one flow or walkthrough |
| option | a hop of a walkthrough, drawn as a card: a label, a rule, what taking it means, and what it narrows |
| question | a walkthrough label step with options out of it |
| outcome | a walkthrough step with no option out, where the walk ends and its example is drawn |
| walkthrough table | the data a walkthrough decides on: a YAML file beside the claim, named by its `table`, holding rows, typed columns, fields over and under them, what each step reads and writes, and an example per outcome |
| table address | in a walkthrough table, what an option narrows and a step reads or writes: `row.column`, a column, a row or a field |
| narrowing | what an option pins in the table, by table address; drawn in place of the cell's placeholder once the pick is made |
| example | one real case reaching an outcome: its input, the values that sent it there, and what came of it. Keyed by the outcome, or by the option into it, `from → to` |
| guide | a figure on the central claim only, drawn last on the top page: the claims about the whole change, then numbered concepts, and every claim again by kind on a second tab. At rest it shows no code and no long prose. Not the format guide, `FORMAT.md` |
| concept | a supporting claim of the central claim that the guide names: a numbered heading over the claims under it and a directory tree of its files. It has no page, body, `code` or `kind`; its address scrolls to it |
| guide file | a file a concept lists: its path, one sentence (`says`) and the lines chosen from it. Listed with no lines, it opens whole. A file belongs to one concept |
| frame | what a guide's claim or file opens into, in place: its own row becomes the head and the rest grows under it. One is open at a time |
| page row | a claim a guide lists that opens its own page instead of a frame, because it has claims outside its figures or its figures draw a claim with a page: drawn as the claim row every page draws |
| atlas | a figure laying out some of its claim's supporting claims as entries a reader browses one at a time, peers rather than steps in an order: an atlas rail of their names beside one atlas card for the entry picked. Its entries are drawn in it and not again as rows |
| atlas entry | a supporting claim an atlas names: its `group`, its value for each attribute and its `excerpt` are written in the atlas fence, not in its own header. It may not also be a flow step, an annotation's claim or another entry |
| step | a supporting claim a flow or a walkthrough names, or a label step. The first is the start |
| label step | a flow step that is words rather than a claim, set in mono: a value, or a point the flow passes. Unnumbered, with no address; it opens a claim's page only when it names one. Hops name it by its words |
| span | a scope over a run of a flow's steps, such as a transaction: a name, an optional short line, and the steps it holds, whole ranks in reading order. Drawn as a box around them; one may sit inside another |
| reference | a markdown link to `#` and a claim's id, `[words](#id)`, in any markdown of the record. It may name any claim; a click opens that claim's page, or for a leaf, a concept or a claim a guide opens in place, the page it is drawn on |
| hop | an arrow from one step to another. Left out, the steps are joined in the order listed |
| loop | a hop back to a step on the way from the start to its source |
| lens | a named subset of a flow's steps a reader picks: its steps and hops stay lit, the rest fade. Its hops are those it lists, or those its payload's stages take, or with neither every hop with both ends in it. Need not be a connected route; on a fan it names readers, and the start is always lit. A flow with no `lenses` has one, the whole flow |
| payload | example data followed through a flow: a YAML file beside the claim, named by a lens's `payload`, or the flow's when it has no lenses. At most one per lens |
| stage | the payload after one step, in the order it passes them. A step taken twice round a loop is two stages, each a pass |
| stage table | a stage written as a `table` in place of `data`: a row per candidate, its name first, and a column per score. A cell that differs from the table the step received is drawn as changed |
| code | a claim's hunk ids (`path#n`) and source references, drawn as folded files |
| hunk | a piece of the record's diff |
| source reference | code named by path rather than by hunk: `path` for the whole file at `head`, or `path:82-92` over the file's own line numbers. Accepted wherever a hunk id is, in a diff or a snapshot; drawn as a source block |
| slice | the part of a hunk an id keeps, over its printed lines: `path#n:12-30`, or ranges in order, `:4-6,9`. Lines left out between ranges are elided, drawn as `⋯` |
| snippet | a figure of code from git, by hunk id or source reference: the code after the change, or at `head`, one block per id. Code is never pasted |
| gallery | a figure of screenshots in named groups, each shot a label over its picture. A click opens a shot full screen, where the arrows page through every shot |
| shot | one screenshot in a gallery: a label, a file, an alt and a caption drawn only full screen |
| annotation | a supporting claim tied to a range of a snippet's lines, drawn as its row beside the pinned code, lighting them while it is read. A snippet with annotations is an annotated snippet |
| annotated text | an `excerpt`, a case block or a `sketch` with annotations: the text laid out as an annotated snippet's code is, its annotations counting the lines as drawn, a diff's removed and added lines alike |
| cases | a figure of named examples that go different ways, picked from a strip as a flow's lenses are, each one or more annotated texts stacked. Not to be confused with a walkthrough's example |
| sketch | a figure of the whole change or snapshot in pseudo-code, in the top page's body only: a dashed box with no line numbers, each group of lines an annotation whose claim has the real code |
| data table | a `table` read from a CSV in the record folder, with a one-line note saying whether it is the whole data or a sample |
| chart | a bar or line chart drawn into a data table from one or two of its numeric columns. It holds no data of its own |
| step code | the code a flow step runs, named in the flow's `code` by step: its `lines`, drawn whole under the step's row, and its key lines; or its key lines alone, drawn wherever its `lines` would be |
| key lines | the one to three lines of a step's code that do the work, drawn in its station on a map |
| glossary | the record's terms: `glossary.yaml` beside the root `index.md`, a list of entries, each a `term`, its `aliases` and a `definition`. Not this file |
| term | a word the glossary defines. It matches its own words and its aliases, as whole words in any case, the longest first |

## The page

| word | means |
|---|---|
| claim page | an opened claim: the top page, or the page of a claim under it, drawn in place of the page before |
| header | the top page's fixed head, the same shape on every record: a strip of the slug over the title, then under the line a facts row (Kind, Change, Commits or Commit, Pull requests, an empty cell left out), why the change was made, and for a diff what was so before and after it, a sentence each. Not a claim file's YAML header |
| claim row | a claim drawn closed, which opens its claim page. A leaf's row shows its markdown in place instead, and a leaf has no page |
| evidence | the icons and counts on a row: every claim beneath it by kind, then the files its code touches |
| preview | a row's page's figures drawn small, right of its text; the claim's code counts as one figure, `code` |
| lead | the preview's first and largest thumbnail: the page's most telling figure by rank |
| tile | a smaller thumbnail under the lead; from four figures, a `+n` tile counts the rest |
| strip | the preview where a row is too narrow for the lead: every figure a small tile under the line |
| thumbnail | a figure drawn small from its own numbers, with a few letters on its parts where they fit |
| outline | the record's claim tree beside every page, holding only claims with a page of their own; the page being read is lit in it. Under a record with a guide it also lists each concept, which scrolls to it and is never lit. On a phone, the `INDEX` menu |
| trail | the line over a claim page's title: back through the reader's history, the claim's place in the tree, then prev and next through its siblings |
| section | a heading over some of a page's rows, written `- section: <heading>` among a claim's `claims`; the top page's also label the outline. A central claim with a guide takes none: its concepts are its sections |
| context | where in the pipeline a claim runs, as a breadcrumb of words over its row and its page's title |
| lit row | the row of a leaf a link landed on: a leaf has no page, so its address opens the page its row is on. A leaf atlas entry has no row; its address picks its atlas card |
| mark | a term's faint dotted underline, on every occurrence in the page's prose. Hover shows its card, a tap does on a phone |
| card | a term's word, aliases and definition, over the page by a mark, with a link to its entry |
| glossary page | the auto-page at `#glossary`: each term, its aliases, its definition and the claims that use it |
| files page | the auto-page at `#files`: every file the diff changed, and every file a source reference names, as a drawn tree under a house, each file tagged with the claims that show it |
| auto-page | a page the outline lists under the claim tree, after a rule, that no claim is: the glossary page and the files page |
| address | a claim's `id`, printed small; on a built page, also what follows `#` in the page's URL |
| reading order | a flow's or a walkthrough's steps by rank, then the branch that ends soonest (the fewest hops to a step with none out; one that only loops back never ends), then the order written, then the claims its snippets' annotations name, then the page's atlas entries in the atlas's order, then the supporting claims outside all of these in the order written. "Step n of N", prev and next, and `read` follow it |
| rank | a step's longest path from the start, over hops that are not loops |
| Rail | how a flow with no fork, no join and no loop is drawn: numbered rows on a rule |
| Split | how any other flow is drawn: a pinned map of stations beside the steps |
| Fan | how a flow is drawn whose start has a hop to every other step and no other hop, none labelled: the start pinned on the left, its readers as boxed claim rows off one stem |
| reader | a step of a fan other than its start. Unnumbered, in the order written; a `breaking` reader is one the value damages |
| station | a step's box on Split's map; 232px wide on a map with code, and as tall as its key lines need |
| code block | a snippet's or a step's code drawn from one hunk id: the file and its `Ln–m` over the lines, and a `code \| diff` switch |
| source block | a code block drawn from a source reference: no tint and no switch, `@ <short sha>` where the switch would sit; a whole file shows its path alone |
| atlas rail | an atlas's list of its entries' names under their group headings, beside the atlas card, the picked one lit; on a phone, a scrolling row of chips over it. Not Rail, the flow's form |
| atlas card | the one entry an atlas draws in full: its group and `‹ n / N ›` in its header, then the entry's row facts, its attribute values, the first paragraph of its body (a leaf's whole markdown), its files, its excerpt and `Open` to its page. As tall as the tallest entry's. Not a term's card |
| lens strip | the buttons over a flow with lenses, one per lens, the picked one ink-filled |
| START, END | where a lens begins, at its first step in reading order, and where it ends, after each lit step no lit hop leaves. A fan has no START |
| flow's bar | the flow's heading, its lens strip and, on a phone, Split's stop bar, pinned while the flow scrolls under it |
| stage | the payload after one step, drawn under the step's row and before its code: only what changed, the rest folded |
| pass | one run of a lens: the payload starts the next each time it comes round a loop's hop back. The column reads on into the next with no band or name: a step reached again is a back-line with its stage. Passes light the map; the page never names one |
| last pick | the line over a walkthrough's step once a fork is passed: the question, the pick as a chip that goes back to it, and its rule |
| walk | the steps a reader has taken through a walkthrough, from the start, drawn as its trail |
| placeholder | what a walkthrough table's cell shows before a pick pins it: its range, or what it holds in italics |
