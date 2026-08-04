# What the field shipped, and what the research says about judging design

*August 2026 — surveyed, nothing built.* Several of these argue atelier should **not** have
the thing, which is why they are here rather than absent.

Things atelier could become, argued from outside it. An entry here starts from evidence
about the world — what the research says about judging design, what the rest of the field
shipped — and has to argue that atelier wants the thing at all.

Two of its numbers did not survive later checking, and per the rule that a dated note is
never edited, they are corrected in `reading-a-render.md` rather than here: the token ratio
quoted for snapshots against screenshots is a vendor claim with the screenshot figure three
to four times too high, and DesignRepair's 86.6/89.3 is its *repair* row rather than its
detection row.

Cite the skill by file and section, never by line number.

Written from a survey of the field and the literature. Where a claim is
load-bearing the source is named inline. Where a source could not be verified it says so —
several of these numbers are the whole argument for an entry, and an entry built on a
number nobody checked is worse than no entry.

## What the evidence actually says

Four findings do most of the work below, so they are here once rather than in each entry.

**A model cannot reliably judge its own render.** DesignBench measures UI-issue detection
across nine models given *both* the code and the picture: **0.2714** average accuracy, best
in class 0.3951. The same models repair the problems competently once told what they are —
the failure is diagnosis, not correction. Design2Code's self-revision loop is flat for
frontier models (GPT-4o 93.0 → 92.7) and destroys small ones (Idefics2-8B 23.6 → 12.3).
Sketch2Code found gains plateau after two or three rounds, and that *model-generated*
critique questions **lower** visual similarity by 1.12% while expert questions raise it by
0.58%. Anthropic's own *Harness design for long-running application development* (24 Mar
2026) says it in prose: agents *"reliably skew positive when grading their own work"*, and
this is *"particularly pronounced for subjective tasks like design"*.

**A written rubric is what closes that gap.** DesignRepair, on the same task DesignBench
scores 0.27 on, reaches **86.6% precision / 89.3% recall** — by retrieving against an
explicit Material Design 3 knowledge base rather than asking the model to look and think.
Anthropic's post reaches the same shape from experience: *"'Is this design beautiful?' is
hard to answer consistently, but 'does this follow our principles for good design?' gives
Claude something concrete to grade against."*

**Pictures are the expensive way to ask most questions.** Both browser-automation vendors
defaulted to the accessibility tree and made pixels opt-in; Chrome DevTools MCP's tool
reference says, verbatim, *"Prefer taking a snapshot over taking a screenshot."* Playwright
MCP's published table puts a snapshot at ~200–400 tokens against ~3,000–5,000 for a
screenshot. Separately, VL-RewardBench (CVPR 2025) found models fail *"predominantly at
basic visual perception tasks rather than reasoning tasks"* — which is exactly the class of
question a design review asks.

**Showing several is the thing that works, not making several.** Dow et al., CHI 2011
(N=84) ran the control the famous 2010 paper lacks: make 3 / share 3, make 3 / **share 1**,
make 1 / share 1. Share-Best was not significantly better than Share-One. The benefit came
from *sharing* multiple. Tohidi, Buxton et al. (CHI 2006, N=48) found reviewers shown three
designs give significantly *fewer* positive comments than reviewers shown one alone — the
grid is what stops a rubber stamp. Both papers carry a warning worth keeping: Tohidi's own
conclusion is that showing alternatives *"is a means to identify problems, not provide
solutions."*

One more, pointing the other way, because it is the risk the whole tool runs. Wadinambiarachchi
et al. (CHI 2024, N=60) found generative tools *increased* fixation and produced fewer, less
varied ideas. Doshi & Hauser (*Science Advances*, 2024, 293 writers) found AI assistance
makes individuals more creative and the collective output measurably **more similar** — and
their "here are five AI ideas" condition did not rescue diversity. Dow's benefit came from a
*human* generating divergent options. An agent generating them sits on the wrong side of
that line unless the human has real authorship over where the alternatives go — which is
what `templates/skill/references/comparing.md`'s insistence on one declared **axis** per
round is actually for. It reads as a craft rule. It is the safety property.

## Step 3 asks the agent to do the one thing it is measured to be bad at

`templates/skill/SKILL.md`, Workflow step 3, says: *"Read them, critique them honestly, and
fix what is wrong."* That is unaided self-diagnosis of a render, which is the 0.2714 number
above, and iterating on it is the flat-to-harmful loop. The skill is asking for the weakest
available check and then relying on it as the gate before the user sees anything.

Two things make this cheap to fix rather than fundamental. The evaluator has to be a
different context — the skill already knows how to do that, in the same section, but only
for *routine* looks and only to save tokens (*"When a look is routine — 'did that land?' —
send a subagent"*). And the evaluator needs something concrete to grade against, which
atelier already has and does not use: `meta.claim` is the design's stated position,
`meta.why` names what it gives up, and `atelier brief` prints both alongside the round's
notes and axis.

So the question a fresh evaluator should be handed is not *is this good* but **does this
design deliver the claim it makes, and where does it fail its own argument** — which is a
rubric the design wrote about itself.

Three ways out, cheapest first:

1. **Skill change only.** Rewrite step 3 to say the self-critique pass is known unreliable,
   and prescribe a subagent that has not seen the design get written, handed the shot, the
   brief and the design's own `meta`. Free, and it is the whole of the measured effect —
   DesignRepair's gain came from the rubric, not from a better model.
2. **A principles file the evaluator retrieves against**, seeded by `init` alongside the
   skill and meant to be edited per repo. This is the literal shape of the DesignRepair
   result and of Google's DESIGN.md (open-sourced 21 Apr 2026), which encodes design
   *reasoning* so an agent knows what a colour is *for*. Costs a new generated file and the
   question of who owns it.
3. **`atelier review <ref>`** — a command that shoots, then hands the pictures plus
   `brief --json` to an evaluator and prints the verdict. Convenient, and it buys nothing
   that 1 and 2 do not; the value is in the separation and the rubric, not the plumbing.

Recommend 1 now and 2 once a second repo exists to prove the principles file is worth
owning. Leave 3 unbuilt — a command implies the tool has an opinion about the evaluator,
and it does not yet.

One thing to hold on to while writing it: MLLM-as-a-Judge (ICML 2024) found models track
human preference well on **pairwise comparison** and poorly on absolute scoring and ranking.
Whatever this becomes, it must ask *A or B* and never *rate this out of ten*.

## Every look atelier offers an agent is a picture

There is no text rendering of a design anywhere in the tool. `atelier brief` describes the
*manifest* — what was declared — and nothing describes the *render*. Confirmed by search:
nothing in `app/` or `src/` reads `innerText`, `textContent`, `getComputedStyle`, or an
accessibility tree.

That is the opposite of where the field went, and it costs certainty rather than only
tokens. "Does the CTA clear 4.5:1 against what is actually behind it" is answered today by
spending ~1,500 tokens on an image and then asking a model to eyeball a contrast ratio — the
exact perception task VL-RewardBench says it fails at — while atelier **already ships
`contrast()`** and has nothing rendered to point it at.

The seam exists. `app/lib/validate.ts`'s `checkTags` already walks the live DOM inside the
frame, which is the only place holding both the manifest and the markup, and `atelier shot`
already boots the server, the browser and the frame to get there.

**`atelier read <ref>`**, then: the box tree, computed type and colour per text node, the
actual painted backdrop behind each, and the facts derived from those — measured contrast,
overflow, clipped text, zero-height boxes, and each `data-atelier` region with its real
geometry. Call it 300–600 tokens against 1,518 for a full shot, answering a different class
of question with certainty instead of with a guess.

Two things follow that are worth more than the token saving.

It gives the control-manifest log's third failure mode — the design that *kept rendering,
degraded* — a detector for the part of it that is mechanical. A scope that vanished,
contrast that collapsed, a box that went to zero height. Not all of it, and the advice to
read the pictures survives, but that failure currently has nothing at all.

And it gives `pnpm check:examples` a real exit code, which it does not have today.
**`atelier shot` never exits non-zero.** A blocked capture prints `no PNG written — nothing
worth looking at` and returns normally (`src/cli/shot.ts:204`, `printResults`), and
`bin/atelier.ts:9` only exits 1 on a thrown error. So the command passes when every example
fails to render, and `CLAUDE.md` claims of it that *"a broken import or a render throw shows
up as a non-zero exit"*. It does not. The one-line fix — set `process.exitCode` when
`strict` blocked anything — is independent of everything in this entry and belongs in
the to-dos, not here.

Worth adding while in there: axe-core inside the frame, reported down the channel the
manifest lint already uses. It is a small addition to a mechanism that exists, and it is the
other half of the checks a picture answers badly.

## Nothing catches a value that silently fails to apply

`.atelier/2026-07/chrome-type/2026-07-31-v2/shared.tsx:59` records it happening here: *"SF
Compact was in this list until a render proved it silently"* fell back. A knob was set, the
design rendered, the picture looked plausible, and the value had done nothing.

No screenshot answers this, because the failure is that the two screenshots are the same.
`--sweep` puts several values on one sheet and is the closest thing, but it asks *which of
these is right* and the question here is *did any of these do anything at all*.

**`atelier shot <ref> --diff pad=sm,lg`** — render twice, compare, and report in text:
identical, or N changed regions and which `data-atelier` they fell inside. Perhaps fifty
tokens for an answer that a pair of full shots costs three thousand to fail to give, because
the agent has to notice the sameness itself.

Two things to decide before building. Whether the output is ever an image — a diff mask is
a picture of nothing most of the time, and the text answer is the whole value. And whether
this generalises to two *rounds* rather than two values, which is the version that would
catch a contract change degrading ten designs at once, and is a different command with a
different cost.

The field is moving here: Bit shipped control-value diffing between versions (v1.13.177, 12
May 2026) and is the only product surveyed that has it.

## A round cannot leave the machine it was made on

`.atelier/` is gitignored, so a round is invisible to everyone but the person sitting at
that checkout. No PR artifact, no link for a colleague, nothing in the repo's history saying
why the checkout page looks like that.

This repo has already hit the problem and solved it by hand, for itself only. `CLAUDE.md`:
*"Force-add a round into `.atelier/` when shipped code cites it — a comment saying settled in
`.atelier/…` that points at an untracked directory is a dead reference everywhere but the
machine it was written on."* That is the right instinct and it does not ship to hosts.

**`atelier export <ref>`** — one self-contained HTML file. The shots, the brief, each
design's name, claim and why, the saved values, the notes. Openable by someone with no Node
and no checkout; droppable into a PR description or a message. Mechanically it is the shot
pipeline plus `brief --json` plus a template, and it is the clearest single thing on this
list for *"a standard part of development workflows"*.

Nothing in the survey produces this. It is the one unclaimed capability found.

Keep it distinct from its agent-facing cousin, which is a machine-readable round manifest —
Storybook ships `/manifests/components.json` for exactly that and publishes a 27%-fewer-tokens
result for its MCP work. `atelier brief --json` already seeds ours. Two different readers,
two different artifacts; collapsing them gets a document that serves neither.

## The human cannot point at the design

They can drag knobs, save, and then describe what they mean in chat. `notes.md` — which
`templates/skill/SKILL.md` correctly calls the cheapest thing in the tool and the only one
that survives a context clear — is writable only by the agent, through the CLI. So the
user's own words reach the record only if the agent retypes them, and the pointing is lost
either way.

The whole field converged on this in eight months: v0's annotations (19 Jun 2026), Lovable's
draw-and-comment, Figma Make's annotate (30 Jul 2026), Magic Patterns' text and image nodes.
And atelier has the mechanism nobody else does — `data-atelier` is validated in both
directions against the live DOM, so a click lands on a *named* region by construction rather
than on a coordinate.

Two shapes, and they are not the same size:

1. **A pin on a specimen that appends to `notes.md`**, carrying the design id, the specimen
   and the region it landed in. Small, and it closes the gap that matters — the record.
2. **Click-to-edit**, where selecting a region opens the knobs scoped to it. Larger, listed
   as Open in the control-manifest log, and the bigger ergonomic gap against the field.

Recommend 1. It is most of the value, it needs no new concept, and 2 becomes obvious or
unnecessary once people have used it.

There is a caution from Tohidi worth writing into whatever ships: what reviewers produce
when shown alternatives is *problems*, not solutions. `templates/skill/SKILL.md`'s "When
they come back with something" table routes feedback by altitude and treats it as
directional — *narrower, softer, less round* → a knob they should be dragging. That is
still the right thing to *do*; it is optimistic about what the words mean, and a pin that
says **where** is worth more than an adjective that says how.

## Comps and references have nowhere to live

`templates/skill/SKILL.md`, "Before you open a study", says to ask for comps as links or
images. There is nowhere in a round to put them. If the user pastes three screenshots they
live in the conversation and die with it — which is precisely the failure `notes.md` exists
to prevent, reintroduced by the same document that prevents it.

A `refs/` directory inside a round, listed by `atelier brief`. Nearly free, and it closes a
hole the skill opens.

Two things to decide. Whether a ref is copied in or linked — a URL rots and an image is
bytes in a scratch directory, and the round is supposed to be self-contained. And whether
`brief` prints filenames or descriptions, given that a list of PNG names tells a compacted
session almost nothing.

## The handoff stops at the JSON

Workflow step 5 is *"read `saved/<design>.json` for the exact values they landed on, and
implement the real thing in the actual source tree."* That is the entire last mile, for a
design that already exists as working React that renders.

The obvious version of this is wrong and should be said so out loud. A design is not an
implementation: fake data, no state, no error handling, and a structure chosen to make an
argument rather than to be maintained. An `atelier land` emitting plausible production
components invites shipping a mockup, and it fights `.atelier/`-is-scratch, which is load
bearing everywhere else.

What is genuinely mechanical and genuinely lossless is the **values**. So `atelier land
<ref> --print`, emitting the saved state as a constants object, CSS custom properties, or a
Tailwind theme fragment — the part a human would otherwise retype out of a JSON file, and
nothing more.

Leave the component version unbuilt until a second repo has asked for it, on the same
grounds the to-dos use for seeding prop objects from a type: one round is not enough
evidence, and the expensive version is only worth it if it is right often enough to edit
rather than replace.

## Not recommended

**An absolute design score.** MLLM-as-a-Judge found models diverge from human preference on
scoring and ranking while tracking it on pairwise comparison. A number would look like
progress and measure nothing.

**Ingesting the host's design tokens to constrain a closed-space round.** The idea is
everywhere — Bolt's Design System Agents, Builder's token-populated menus, Magic Patterns
seeding from an npm library — and Tailwind v4 makes it nearly free, since tokens are
greppable CSS variables. What stopped it going in the list above: **nobody has published any
measurement that registries-as-context improves agent output.** Not Figma, not shadcn, not
MUI. The cost side is measured from three directions; the benefit side is an assumption the
whole field is making at once. Revisit when someone publishes, or when a closed-space round
here has actually gone wrong for want of it.

**A CI gate over frozen rounds.** A round that injects live host code rots, and nothing
detects it — but the to-dos already argue a round is a record rather than a maintained
artifact, and a gate would make every old round a thing that can break the build. The
tension is real and the gate is the wrong end of it.

## What the survey says is already taken

Recorded so no entry here claims novelty it does not have.

| | who has it |
|---|---|
| typed knob manifest driving a live panel | Unity 2012 (`[Range]`, `PropertyDrawer`), dat.GUI 2011, Storybook Controls 2020, Leva 2021 |
| saving chosen control state to a file | Storybook 8.1 (23 May 2024) — AST-writes a **runnable CSF3 story**, arguably a better artifact than JSON |
| URL-addressable knob state | Storybook `&args=`, Ladle `?arg-foo=`, Bit `livecontrols` |
| model-authored knobs over generated design | **Claude Design** (Anthropic Labs, 17 Apr 2026), whose Jun 2026 direct-manipulation editor is justified on the same token economics as the control-manifest log |
| agent writes designs into a gitignored scratch dir, local gallery, variant flag | **SuperDesign** — `.superdesign/`, `--mode branch`, MIT. Same shape, one layer shallower, shipped first |
| several directions at once | Lovable (3), Magic Patterns (4), Subframe (1–4), Anima (3) |

And the thing worth sitting with rather than answering quickly: **v0 removed its
multi-variant grid** in favour of linear version history, and Figma Code Layers and Google
Stitch both chose duplicate-then-diverge on a canvas instead. Three serious teams looked at
fan-out and picked something else. The likely material difference is that theirs was
model-directed and disposable where a round is human-directed and persistent — but that is
an argument atelier should be able to make out loud, not an assumption.

What the survey did not find anywhere else: a unit of choice that is a competing *direction*
rather than a state; artifacts that carry the *argument* (`claim`, `why`, `notes`, `brief`);
the options-present open/closed distinction; bidirectional scope↔tag validation against the
live DOM; page-versus-widget as a declared property deciding which screen frames it; and a
workflow document that **prices its own review loop**. No other tool's documentation prices
looking at all.

## Sources

Verified against primary sources on 2026-08-04 unless marked. The parallel-prototyping
papers were read as author-hosted PDFs; ACM DL returns 403 to automated fetches.

- Dow, Glassco, Kass, Schwarz, Schwartz & Klemmer. Parallel prototyping leads to better
  design results, more divergence, and increased self-efficacy. *TOCHI* 17(4), Art. 18, 2010.
  doi:10.1145/1879831.1879836
- Dow, Fortuna, Schwartz, Altringer, Schwartz & Klemmer. Prototyping dynamics: sharing
  multiple designs improves exploration, group rapport, and results. *CHI 2011*.
  doi:10.1145/1978942.1979359
- Tohidi, Buxton, Baecker & Sellen. Getting the right design and the design right. *CHI
  2006*. doi:10.1145/1124772.1124960
- Wadinambiarachchi, Kelly, Pareek, Zhou & Velloso. The Effects of Generative AI on Design
  Fixation and Divergent Thinking. *CHI 2024*. doi:10.1145/3613904.3642919
- Doshi & Hauser. Generative AI enhances individual creativity but reduces the collective
  diversity of novel content. *Science Advances* 10(28), 2024. doi:10.1126/sciadv.adn5290
- Suh, Chen, Min, Li & Xia. Luminate: Structured Generation and Exploration of Design Space
  with LLMs. *CHI 2024*. doi:10.1145/3613904.3642400
- Chen et al. MLLM-as-a-Judge. *ICML 2024*. arXiv:2402.04788
- Li et al. VL-RewardBench. *CVPR 2025*. arXiv:2411.17451
- Si et al. Design2Code. *NAACL 2025*. arXiv:2403.03163 — cite §4.3, which contradicts the
  introduction
- DesignRepair. *ICSE 2025*. arXiv:2411.01606
- Anthropic. Harness design for long-running application development, 24 Mar 2026
- Anthropic. Vision token formula — `⌈w/28⌉ × ⌈h/28⌉`, 1568px / 2576px tier caps.
  `platform.claude.com/docs/en/build-with-claude/vision`
- Chrome DevTools MCP tool reference; Playwright MCP snapshots doc — both a11y-tree-first

**Not verified this session, and load-bearing nowhere above:** DesignBench's provenance and
venue; Sketch2Code's exact percentages; the date v0 removed fan-out. Check before citing
any of the three.
