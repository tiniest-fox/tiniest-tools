# Where a direction comes from when nobody supplied one

*August 2026 — drafted, nothing built.* A proposal for `SKILL.md`'s *Before you open a study*
and for `references/comparing.md`. Neither has been changed.

The companion to `earning-a-place.md`. That note is about what survives on screen once a
design exists; this one is about the step before, where the design is still a category name.

## The diagnosis

*"We need an admin dashboard."* No comps, maybe some relevant components in the repo, and what
comes back is a generic admin dashboard.

**It is generic because the brief is a category name, and a category name returns the
category's median.** That is not a failure of taste or of effort. There is nothing in "admin
dashboard" to be faithful to, so the only thing left to be faithful to is the average of every
admin dashboard ever seen.

This is why a list of tropes cannot fix it. A trope list says which median to avoid; it does
not say where else to stand. Avoiding cream-and-serif with nothing to replace it just lands on
the next entry down the list.

What follows are four ways to turn a category name into something specific enough to have a
point of view. They are ordered by cost, and the first two are free.

## 1. Design from the subject, not the category

"Admin dashboard" is the category. The subject is freight, or payments, or lab samples — and
the host repo already says which, in its domain types, its fixtures and its customer names.

`artifact-design` states the principle: *"The subject's own world — its materials, instruments,
vernacular — is where distinctive choices come from."* A freight admin screen has waybills,
manifests and dispatch boards behind it. A payments one has ledgers, statements and
reconciliation. Those carry real conventions — column orders, abbreviations, what gets totalled
where — and none of them are in the category.

**The catalogue is the shortest route to this and is already built.** `catalogue.md`: *"A study
is where you decide something; the catalogue is where you look at what exists."* Before
reaching anywhere else, the most relevant answer to *what should this look like* is usually
*what the rest of this product looks like*, it is local, and it costs nothing.

## 2. Make *who and when* the axis of the round

`SKILL.md` already says to scope the job: *"'Build me a reporting graph' needs who reads it and
what they should walk away knowing, because those decide what it plots."* It frames this as
something to settle in conversation before opening the study.

**Settling it is right. Collapsing it to one answer is what costs you the round.** For a
screen with several audiences, the answers are the fan-out:

- the night-shift operator, who needs one number and an alarm
- the manager on a weekly review, who needs trend and comparison
- the support agent mid-call, who needs one customer and their last five events

Three genuinely different screens rather than three treatments of one. This is the
highest-value move here, because structural divergence is exactly what step 2 asks for —
*"Vary the structural idea: information hierarchy, navigation model, density, what gets
emphasis"* — and rarely gets.

It also composes with `comparing.md`'s existing test. If sweeping a knob to its extreme turns
design A into design B they were never two, and three audiences cannot be swept into each
other.

## 3. The transplant

Draw it as the thing it most resembles that already has a visual tradition: a dispatch board, a
trading terminal, a ward chart, a mixing desk, a results page.

This repo already ships one. `terminal.tsx` claims *"Draw it like the system it plugs into"*,
and its `why` argues the fit and names the cost in the same breath — it *"buys instant
credibility with operators and pays for it twice"*. That is the form the move should take: a
transplant is a claim, not a costume.

No research, one file, and the round is built to hold it beside three sober ones.

## 4. The dark horse — question the brief, not the treatment

The strongest version of a distant direction does not look strange. **It refuses a premise.**

For *"we need an admin dashboard"*, the premises worth refusing are that it is a dashboard,
that it is a screen, and that anyone visits it:

- an **inbox of exceptions** — nothing is shown that is working, so the empty state is success
- a **digest** that arrives rather than being visited, and the screen is only where you go to
  disagree with it
- a **single number**, wall-sized, with everything else one keystroke away
- **no new surface at all** — the work appears in whatever the person already has open

Each of these is a real answer to the need behind the request, and none is reachable by varying
the treatment of a dashboard. This is the direction most likely to be rejected and the one most
likely to change what gets built, and those two facts are the same fact.

**One per round, and it still carries a `claim` and a `why` that names its cost.** A dark horse
that cannot say what it gives up is not a direction, it is a provocation.

## Why a round can afford this and a single generation cannot

**A round can afford a direction that fails.** Three sober and one distant costs one extra
file, and the human is the gate. A single-shot generator has to be right the first time, and a
thing that has to be right the first time converges on the median — which is precisely the
behaviour the diagnosis at the top describes.

atelier has this structural advantage and does not currently claim it anywhere.
`comparing.md` tells you when two directions are secretly one; nothing tells you that one of
them should sit further out than is comfortable. That sentence is the smallest change on this
page and probably the most valuable.

## Should the skill send it to the web?

**Yes for behaviour, no for look, and conflating those two is the mistake that made this
question hard.**

**Look does not survive the trip.** `WebFetch` converts a page to markdown, and a visual
reference in prose is a description the model could have written from priors with no page
involved — its own taste, laundered through a URL and returned wearing a citation. Worse than
having no reference, because it reads as evidence. If a look is to be researched it has to be
*seen*: playwright is already a dependency, and a named product's real site is one `goto` and
one shot. What must not happen is the model choosing *which* sites are worth looking at, since
selection carries every prior the exercise was meant to escape.

**Behaviour survives the trip intact, and this is where the win is.** *What states does a data
table have? What must a bulk-select handle? What is the keyboard contract for a combobox? What
happens when the list is empty, or has one row, or twelve thousand?* That is text, it is
authoritative, and the model's priors on it are thin — which is the opposite of the situation
with aesthetics.

The evidence for this is `earning-a-place.md` itself: every useful thing in that note came from
text sources on the web, and the model's unaided version of those rules was wrong three times.

Three conditions, and they are what separate this from a search that returns listicles:

- **Named sources, not open search.** The WAI-ARIA Authoring Practices Guide for interaction
  contracts, the GOV.UK Design System for form and question patterns, NN/g for pattern
  articles. Open search on a design question returns SEO content, and a survey run for this
  repo in August 2026 had to instruct every agent to discard it.
- **At the brief, because it changes the inventory rather than the treatment.** What a pattern
  reference buys is the list of states that must exist — which is `specimens`, not style. The
  `example-field-states` study is the worked case: v1's four states *"were four modes of one
  comfortable string, so all four passed"*, and what v2 added was content that breaks the
  layout. A pattern reference is the cheapest way to find that out before drawing rather than
  after.
- **One lookup, not a survey.** The question is *what does a data table need*, not *what is the
  best dashboard*. The second is a taste question wearing a research question's clothes.

And the limit that keeps it from becoming the thing it replaced: **a pattern list says what to
cover, never what it should look like.** It is an inventory, and the moment it is read as a
rubric it is doing the same job as an adjective — which `SKILL.md` already refuses, on the
grounds that *"nobody can say whether a design is inviting until it is on screen."*

## What not to do

**Adjective brainstorms.** Already refused, and for a reason that applies here exactly:
*"An adjective is a search key, not a rubric."* Adjectives generated before any reference
produce a differently-worded median.

**Design galleries.** Dribbble, Behance, Awwwards are aspirational, unrepresentative, and
heavily present in the corpus that produced the median in the first place. They return it with
a citation attached.

## Where this would go

- **Sections 1, 2 and 4 into `SKILL.md`, *Before you open a study*** — beside the existing
  comps line, which currently ends at *"name the world yourself and let them reject the name"*
  and has no next step.
- **Section 3 and the dark horse into `references/comparing.md`**, which is the file about the
  round rather than the design, and already owns the question of when two directions are really
  two.
- **The web conditions into `SKILL.md` step 2**, where the specimen inventory is decided.
- **`refs/`** — `IDEAS.md` already carries *a directory inside a round for comps, listed by
  `atelier brief`*, on the grounds that the skill asks for comps and there is nowhere to put
  them. Looking and keeping what you looked at are one change, not two. Note that `.atelier/`
  is committed by default, so anything dropped there becomes a file in the host's repo.
