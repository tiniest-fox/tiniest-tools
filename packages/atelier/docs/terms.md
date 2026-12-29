# Terms

**Updated 2026-12-29.** One word per thing, so the code, the chrome and
`templates/skill/` read as one vocabulary. Anything in `.atelier/` older than this date
may use different words, and may not render against today's harness.

## The hierarchy

Four levels, and each is a different unit of choice:

| | in the chrome | in the code | what it is | you keep |
|---|---|---|---|---|
| **study** | "Studies", "Study" | `Study` | a named design question, returned to over time | — |
| **round** | "Rounds", `v1` | `Round` | one attempt at it — a set of designs made together | — |
| **design** | "Designs" | `Design` | one `.tsx` file: one position, with a name, a claim and an argument | one |
| **specimen** | the caption on each paper | `Specimen` | one framed thing a design draws | all, or one |

Read the last column downward. A study and a round are containers and you keep neither. A
**design** is what you choose between — that is what a round's grid is for. A **specimen**
is what a design produces, and whether you keep all of them or one depends on what the
design is doing:

- **inventory** — one thing under every input it has to survive: a field at rest, focused,
  in error, disabled; a mark at six sizes; a fluid row at three widths. All of them
  survive, and the set is the deliverable. Nothing is being chosen.
- **comparison** — three treatments of the same control, the members being *candidates*.
  One survives. Name the knobs belonging to each with `scopes`, so the handoff can be
  narrowed to the winner.

Nothing in the code distinguishes those, and nothing needs to: the difference is what you
do next, not what the harness draws. Both are first-class — an inventory is not a
comparison that failed to pick a winner — and `scopes` is the only thing that tells them
apart on the page.

*Study* is meant in the atelier sense — preparatory work toward a finished piece, made
repeatedly and kept. That is what `.atelier/` mostly holds.

## The settled round

A study's rounds are its attempts, numbered `v1`, `v2`, `v3`. One more round may sit
beside them, called **`final`**, and it is not an attempt: it is the design that was
chosen, written out by `atelier pick` with every output knob replaced by the value chosen
for it. No `controls` and no panel — what was decided is fixed in the file, and what is
left adjustable is its state knobs, held in the design's own state so a control in it
still moves. It renders like anything else, so the choice can be looked at rather than
described.

**It is outside the numbering, and that is what keeps it out of the way.** `latest` means
the last round somebody worked in, so a bare `?p=<slug>` still opens the round holding the
argument rather than the derivative of it. `final` is reached by naming it. The cost is
the one `vN` already carries: a design may not be called `final`.

**It is derived and it is kept.** Derived because it is regenerated from a design and
its saved values, and nothing in it is authored — the round it came from is the record.
Kept with the study, in the archive or in git, because it says *this is what was chosen when the choosing happened*, which is a
fact about that day rather than a claim about today's source tree. It does not go stale so
much as stay true about a moment; what makes it wrong is the decision moving and the round
staying, which is why `templates/skill/` requires a pick to be updated or removed when
someone changes their mind.

**A specimen set makes the inventory-or-comparison distinction cost something.** Freezing
the set is right for an inventory, where every state ships; taking one candidate is right
for a comparison, where one survived. Nothing can tell them apart, so the person picking
says which, and `scopes` is what makes the second one honest — the winner's knobs travel
and the losers' are dropped.

A study settles on one design most of the time, so picking again replaces what is there.
`--add` is for the study that genuinely settled on two — a grid and a sheet
tuned separately, both shipped, is the worked case.

## The prototype and the fitting

Two shapes a round can take. Both are one design, and the reasons differ.

A **prototype** is one design at full fidelity, built to be clicked rather than compared.
Its navigation is knobs — which screen you are on, and anything that changes what the
screen is *for* — and everything below that is ordinary React state. **It sits inside the
hierarchy**, unlike a proof: a study above it and a round holding it, because what it
draws does not exist yet and what the clicking settles is kept. It can be settled like any
other round, because a spine marked `state: true` stays live in the picked file rather than
freezing to one screen.

A **fitting** is one design drawn into a system that already decided. Nothing is being
chosen between — the surrounding product answered the questions a round would ask, and
this design's job is to obey them. Its opposite is **dialling**, also one design and
arriving from the other direction: descending out of a round that already happened, the
question still open, the manifest generous.

Not **maquette** or **cartoon**, which fit the metaphor better and would need a gloss at
every use. Not **extending** or **placing** for a fitting: the first describes the
codebase rather than the design, and the second names only the case that is a comparison.
`templates/skill/references/prototype.md` and `templates/skill/references/comparing.md`
are the operative accounts.

## The proof

`.atelier/proof/` is a flat directory of `.tsx` files. Each imports a component the source
tree already has and renders it against a fixture, so you can look at the built thing. A
**proof** is what you check with and then delete — the sense is the trial pull, not the
verification.

**It sits beside the hierarchy rather than under it.** There is no study above a proof and
no specimen below it: the four levels are what a study is made of, and this is not one.
Nothing is being chosen, so nothing is kept — no claim, no argument, no date, and no round
to belong to.

**It is its own screen, reached from the spine, and never appears on the collection.** That
is the same standing the catalogue has and it follows from the same fact: the collection is
the record, and a proof is by definition not part of it. It still has no grid — there is
nothing to choose between — so its screen is a list of files, and each opens the focus
screen a design gets. Its entry in the spine exists only while `.atelier/proof/` holds
something, and carries a count, because nothing prunes a proof.

The rules a round lives by are the ones a proof inverts, which is why it carries its own
brief rather than a paragraph in the other one. `notes/2026-08/the-proof.md` is that
argument, and `notes/2026-08/a-place-for-scratch.md` is why it stopped being a band on the
collection.

## The catalogue

Every component the source tree declares, with knobs derived from its props types. Where
the collection holds decisions, the catalogue holds what exists. One of its entries is an
**entry**, not a design — nothing about it was chosen and nothing about it is kept.

It sits beside the hierarchy the way a proof does, and for the same reason: no study above
and no specimen below. `templates/skill/references/catalogue.md` is the operative account.

## Reference and set

A **reference** is a website or picture a study draws on: its link, a picture of it, the
agent's **line** saying what to look at, and what the person made of it. A study's references
are its **set**, called *Inspiration* on screen and `inspiration` in commands and addresses.

**The set belongs to the study and sits beside its rounds.** Every round draws on the same one,
and it can exist before the first. A reference is known by its number, which never changes and
is never given to another.

**Approved** is the only verdict, and it can be taken back. A reference without it is **not
approved**, which says nothing about whether the person liked it, so there is no *rejected* or
*disliked*. An approval is the person's even where the agent wrote it down, and is marked when
it did.

A reference is **covered** when a dialog or another layer is probably over the page in its
picture.

Not **ref**, which is a study's address in the commands and a git ref in the archive.
`templates/skill/references/inspiration.md` is the operative account.

## Pin and pass

A **pin** is one point on a design, or on a reference's picture, with one line of the user's
words on it. A **pass** is the pins dropped before they are sent — the unit you write or
abandon, never a thing the design keeps.

The distinction is what stops this becoming an annotation layer. A pass is ephemeral by
construction: it holds words that have not landed anywhere yet, and it leaves by being
appended to the `notes.md` of the round or reference, or by being dropped. Nothing about a
design changes because someone pinned it, and no file records a pin except the one that
already records everything else said about the round.

What a pin on a design carries is **the point, what the point resolved to, and what is true
about it** — the element and its own text, so the line can be traced back to the source; its box and its
colours, so *too small* has a number. Those are three jobs and none substitutes for another:
the coordinate reaches what has no name, the identity finds the `.tsx`, the measurements
make the complaint checkable. `notes/2026-08/pointing-at-a-design.md` is the argument.
A reference's picture has no elements, so a pin on one carries the point alone.

Not **annotation** or **comment**, which every other tool in this space uses and which both
suggest something that stays attached.

## Fixture and wrapper

Both were in use before either was defined, which is why they are here rather than invented.

A **fixture** is sample data written so a component can be looked at — the value a proof
renders against, the data a round argues with, and in the catalogue a typed value matched
to a prop by assignability. One sense throughout: *sample data, written by a person, for
looking at something.* The catalogue's is that sense plus a matching rule, not a second
meaning.

A **wrapper** is the context a component needs before it will run at all — providers, a
router, a query client. It supplies context and draws nothing, which is what separates it
from chrome. A round imports one; the catalogue is given one by configuration.

Not **mount**, which this vocabulary used to say and which React has already spent on
something else: mounting is attaching to the DOM, and every reader arrives knowing that.

## Host server and fragment

The **host server** is the host repo's own application, running, asked to render what
atelier cannot import — a Rails ViewComponent. It answers at an **endpoint**, and what it
answers is a **fragment**: one component's markup, with no document around it.
`RemoteComponent` is the element that puts a fragment on screen inside a design, so the
design is still what you choose between and the fragment is one part of what it draws.

Not **renderer**, which is how the idea arrived: atelier renders the design, and the host
server renders one element of it. `templates/skill/references/remote.md` is the operative
account.

## Frames

What a design is *sized by*, declared as `meta.frame`. Three answers, and they divide by
**who decides the width**.

| | |
|---|---|
| **page** | the chrome decides — viewport presets, zoom, fit, no caption. A whole screen, or how one responds across sizes. The default |
| **fit** | nobody decides — laid out at the viewport like a page, and the *picture* cropped to what it actually painted. For looking at something whose width you do not yet want to commit to |
| **widget** | the design decides — a declared width and ground, no viewport. A part, shown at a width you choose |

A page and a fit both go to the stage; only a widget goes to the sheet, because only a
widget has a number for the sheet to lay a track out at. That is also why a **specimen may
not be a fit** any more than it may be a page: a measurement arrives too late.

A fit cannot invent a container. A component that takes its width from the pane holding it
has no width of its own to measure, and the file has to reproduce that pane — the same way
it reproduces the class names the component's layout is keyed to.

The choice is a judgement about what is being looked at rather than a fact about the
component. A fluid part becomes a **widget** the moment you want it beside its siblings on
one sheet with a claim under it — you pick a width so there is something to compare, the
way you pick a ground. It is a **fit** while you are still only looking. Responsiveness is
one reason to want a page, not the definition of one.

The **stage** is where Viewport, Zoom and Fit mean something, and it draws both a page and
a fit. The **specimen sheet** draws a widget at true size, with its claim and its argument
on the canvas beside it. Neither a page nor a fit gets a caption: there is no margin to put
one in that is not taken from the design.

**Ground** is the colour behind a widget, declared as `frame.ground`. Omit it and the
harness paints its own product surface rather than a colour the design chose — deliberately
not a hard-coded white, so that the one place the surface is defined stays the only place.
It is one colour, not two: the gallery has no theme, so nothing about a design changes with
the chrome's palette or the machine's. A design for which dark is part of the question
declares a knob for it and takes `pad: 0`, because the padding around a widget is painted
by the harness and cannot follow a knob. See `templates/skill/SKILL.md`.

**Widget and specimen are not synonyms.** A widget is the *scale*; a specimen is one
*exhibit* of it. Four states of one field are four specimens of one widget, not four
widgets. Every specimen is a widget — `frame: 'page'` on one is an error, because a page has
no width of its own for the sheet to use — and every widget is drawn as a specimen cell,
since a design with no `specimens` export is a set of one. They pick out the same things on
screen and answer different questions about them.

## Screens

| | in the code | address | |
|---|---|---|---|
| **collection** | `index` | a bare URL | every study there is, on this machine or in the archive. Where the tool starts and returns to |
| **grid** | `grid` | `?p=<round>` | the round's designs — name, claim, argument, thumbnail. The *reading* surface |
| **inspiration** | `inspiration` | `?p=<study>/inspiration` | a study's references, to approve and write on; `/<n>` after it opens one |
| **focus · stage** | `focus` | `?d=<design>` | one page at a chosen viewport and zoom |
| **focus · sheet** | `focus` | `?d=<design>` | a design's specimens at true size under one panel. The *examining* surface |
| **record** | `record` | `?r=<record>` | one archived copy of a study, dated and never changed: its rounds as stored pictures, to read or restore |
| **catalogue** | `catalogue` | `?cat=` | what the source tree declares. One parameter, three depths: empty is the index, a path is a directory, an id is an entry |
| **proof** | `proof` | `?p=proof/v1` | the files in `.atelier/proof/`, one card each |

The last two are the screens that are not levels of a study, which is why both are reached
from the spine rather than by stepping inward from the collection.

The collection is **`index`** in code — `Screen = 'index'`, `StudiesIndex`, `.at-index` —
and that is deliberate rather than a leftover: *collection* is what it holds, *index* is what
a list view is called. Focus is one `Screen` and two pictures; which you get is decided by
`meta.frame`, not by the URL.

**Expanded** is a mode of focus and of a catalogue entry rather than a screen: the same
thing with the chrome gone and the browser window to itself, at the size it already had.
Its address is `full` beside the screen's own — empty for the whole page, sheet or entry,
a specimen's key for that specimen alone. The grid has no expanded mode.

Two surfaces hold the chrome and the division between them is a rule rather than a layout.
The **spine** is the column down the left edge and holds **places you could go**; the
**header** is the strip across the top and every cell in it is **about the thing on screen**.
That is what pays for the spine carrying no words: an unlabelled glyph there is never a
viewport, because a viewport is not a place. Not a *rail* — that word already means the
horizontal strips of tabs under the header. `notes/2026-08/the-spine.md`.

**Export is the one cell that leaves the screen behind, and only after you act.** The result
of an export you started stays in it, on every round and design you move to, until you
dismiss it — so it names what it exported rather than what is on screen.

Both refs are loose — `?p=checkout` is that study's newest *numbered* round, `?d=ledger` is a
design by name — and both are rewritten to full ids once the page loads. A settled round is
never what a loose ref lands on; `?p=checkout/final` is how you reach it. `?s=` carries a specific set
of knob values.

Inside a frame, `?i=<specimen>` names one specimen. The chrome names one only as
`full=<specimen>`, because a specimen is something you expand, not something you focus.

## What a design exports

| | |
|---|---|
| `default` | the component. One widget, or one page |
| `specimens` | several framed things instead of a default export |
| `controls` | the knob manifest — one level deep; a nested object is a **scope** |
| `meta` | `name`, `claim`, `why`, `frame`, `minWidth`, `desktopOnly` |

A knob in that manifest is one of two kinds. An **output knob** is a decision about the
thing being built; a **state knob**, marked `state: true`, is where the design was left
standing — which screen, whether the drawer is open. Both are knobs to the panel, the saved
file, `?s=` and `atelier shot --set`; what tells them apart is the copied JSON, which drops
state because nobody implements `screen: "cart"`, and `atelier pick`, which holds a state
knob live rather than freezing it. `templates/skill/references/controls.md` is the
operative account.

A **scope** is a named part of a design: a panel section, and a `data-atelier="<name>"` in
the markup, checked in both directions. A scope is not a knob — it holds them, and
`sectionsOf` counts what is inside. A scope is not a specimen either, though a specimen may
claim one.
