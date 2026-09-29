# What earns its place on screen

*August 2026 — surveyed and drafted, nothing built.* The rules below are a proposal for
`templates/skill/SKILL.md` step 2. None of them are in the skill yet.

Where a claim is load-bearing the source is named inline with its verification state. Several
of these rules started as assertions of taste and did not survive contact with the
literature; the corrections are recorded at the end rather than quietly folded in, because
the wrong versions are the ones an agent would otherwise reinvent.

The trigger was a question about whether to adopt `impeccable.style`. The answer was no —
its detector half is a taste blacklist, and a blacklist of forms dates within a year. What
was worth taking is the layer underneath: principles about what earns a place on screen,
which is what this note is.

## The rules, in their compact form

This is the set that would go into the skill. Everything after it is why.

**They are defaults, and they rank last.** The order is the user's own words, then `HOUSE.md`,
then these — and the skill already establishes the middle term, since Workflow step 0 says
`HOUSE.md` is never overwritten by the tool and wins wherever it disagrees about anything
local. A default only ever occupies the space where nobody has decided. That space is never
empty in practice: a skill that says nothing here does not produce a neutral design, it
produces whatever the model reaches for unprompted, which is the thing the dated section at
the foot of this note is about.

**Density and structure**

1. **Everything on screen is paid for by everything else on it.**
   Not an argument for fewer elements — each one dims the rest, so it has to be worth the
   dimming.
2. **Tight by default; expansion is argued in `claim`.**
   Anything on screen that `claim` does not reach is a default rather than a decision.
3. **Structure states something whether or not it is true.**
   Numbering claims a sequence, proximity claims kinship, a box claims a set. Use them only
   where the claim holds — `01 / 02 / 03` over three parallel features is the common case,
   and it is a claim that is simply false.
4. **Irrelevant is cut, rarely needed is deferred, and deferral is not a hiding place.**
   Two different verdicts, not one. Never defer something most people need.

**State**

5. **Prefer the carrier already there — order, weight, the value itself, absence.**
   Ask what would say it without adding an element, before adding one.
6. **Mark one state; read the other from its absence.**
   Tag the unfinished rows and let the finished ones go bare, or the reverse. Not both.
7. **A colour difference carries state only if it also differs in lightness by 3:1 — and
   never if the hue is the meaning.**
   Ink against muted usually clears it and a background swap clears it easily. Red-for-invalid
   against green-for-valid never does, at any ratio, and needs text or a shape.
8. **Ask what prominence the state earned, not whether to mark it.**
   Loud for a state that changes what someone does; quiet for descriptive metadata.

**Copy**

9. **No word without weight. That is not the same as fewer words.**
   A long label carrying specific weight beats a short one carrying none.
10. **A line fails by being generic, not by being long.**
    *An error occurred*, `Submit`, `OK`, `Learn more`, a subtitle restating the title above
    it.
11. **A detail line explaining a control means the control is misnamed.**
    Fix the label and delete the line. Name the outcome: `Publish`, then *Published*.
12. **Put the explanation at the field, not above it and not behind a link.**
    A definition, an example or a format hint belongs where the question is asked. Anywhere
    else on the page it is not read.
13. **A supplementary explanatory line is the one most likely to be worthless.**
    Not the label or the message itself — the extra sentence under it. One restatement can
    pay for itself; the passage after it does not.

**Where the rules stop**

14. **None of this reaches affordance.**
    Anything you can click keeps its signifiers. Their cost shows up in interaction and never
    in a static specimen.
15. **All of it is weakest on a page that is read rather than operated.**
    On marketing and editorial, a line carrying no information may be carrying rhetoric.

## Why this belongs in atelier rather than in a generic UX document

**A round is structurally blind to this class of decision.** Four directions vary hierarchy,
density, navigation model and emphasis — the things step 2 already asks you to vary. All four
inherit the same `shared.tsx` fixture, so all four carry the same redundant subtitle, the same
status pill, the same unjustified helper line. The redundancy is *constant across the
comparison*, which is precisely why the comparison cannot see it. It survives every direction
and ships with the winner.

**`claim` is the enforcement mechanism, and it already exists.** Tight is the default;
anything beyond it is argued for in `claim`; anything on screen that `claim` does not reach is
a default rather than a decision. Nothing needs building — `meta.claim` and `meta.why` are
already written as you go, and this gives them a second job.

**A saturated direction is worth having, and it is the fix rather than the exception.** A
design whose claim *is* density — every attribute visible, nothing behind a click — has argued
for its redundancy and keeps it. Three tight directions and one saturated one turn density
into a variable the round can see, instead of a constant it cannot. That belongs in
`comparing.md` as a direction worth having.

**Turning state into a knob is the same cop-out as the badge, one layer up.** `CLAUDE.md`
already names the pressure the tooling exerts — *"static specimens, with every state turned
into a knob."* A `showBadge: boolean` is the badge question dodged, and worse than dodged: a
value gets chosen and `atelier pick` writes it down, so the default acquires the appearance of
a decision.

## Rule by rule

### 1. Everything on screen is paid for by everything else on it

The original draft said *absent is the default*. That formulation is wrong and the canon says
so twice.

Nielsen's own wording of heuristic 8 is a **cost** rule, not a scarcity rule: *"Every extra
unit of information in an interface competes with the relevant units of information and
diminishes their relative visibility."* (1994, reviewed 2024,
`nngroup.com/articles/ten-usability-heuristics/`.)

NN/g's later restatement rules the scarcity reading out explicitly: *"minimalist does **not**
refer to a site that is following the minimalism trend"*, and *"a minimalist design contains
**all necessary** elements to support user tasks"*. Fessenden, 2021,
`nngroup.com/articles/aesthetic-minimalist-design/`.

Tufte goes further and puts the burden on structure rather than subtraction: *"the quantity of
detail is an issue completely separate from the difficulty of reading. Clutter and confusion
are failures of design, not attributes of information."* And in the same book: *"A most
unconventional design strategy is revealed: to clarify, add detail."* *Envisioning
Information*, 1990 — wording verified against the scanned book, page numbers not verified.

Tufte's erasure maxims carry a qualifier the popular version drops: *"Erase non-data-ink,
**within reason**."* *The Visual Display of Quantitative Information*, 1983. His own sparkline
work raises density while cutting ink, which is the point — the principle is a **ratio**.

**Not available as a justification:** cognitive load. Miller's 7±2 is a limit on immediate
memory and absolute judgment, not a screen budget; Miller himself wrote *"I have been
persecuted by an integer."* NN/g: designers *"misuse this finding to justify unnecessary
design limitations"* (`nngroup.com/articles/chunking/`). Argue restraint from competition for
attention, never from memory.

### 2. Tight by default; expansion is argued in `claim`

GOV.UK says the same thing about status tags, and it is worth quoting rather than paraphrasing
because it names the escape: *"start with the smallest number of statuses you think might
work, then add more if your user research shows there's a need for them."* GOV.UK Design
System, Tag.

The cost GOV.UK names is **memory**, not visual noise: *"The more you add, the harder it is
for users to remember them."*

### 3. Structure states something whether or not it is true

The draft said *structure encodes something true*. The stronger and more useful form is that it
encodes something regardless, so an accidental grouping is a false statement rather than a
missed opportunity.

Proximity *"can overpower competing visual cues such as similarity of color or shape"* (NN/g,
`nngroup.com/articles/gestalt-proximity/`), and *"items within a boundary are perceived as a
group and assumed to share some common characteristic or functionality"*
(`nngroup.com/articles/common-region/`).

That extends the rule past numbered markers to proximity, enclosure and shared colour.
Numbered markers only where the content is a sequence; an enclosure only around things that
belong together; a divider only at a real break.

### 4. Irrelevant is cut, rarely needed is deferred, and deferral is not a hiding place

Heuristic 8's actual phrase is *"irrelevant **or rarely needed**"* — two different verdicts,
which the draft collapsed into one. Progressive disclosure is the mechanism for the second:
*"Progressive disclosure defers advanced or rarely used features to a secondary screen"*
(Nielsen, 2006).

The guard matters as much as the rule. GOV.UK, Details component: *"Do not use the details
component to hide information that the majority of your users will need."* With the research
note that *"Some users avoid clicking the link to show more details, as they think it will
take them away from the page."*

### 5–8. State

The draft claimed *state belongs in the thing, not beside it*. It survives as a default and
needed one clause added.

**Absence is a legitimate carrier, and only GOV.UK says so.** *"Sometimes a single status is
enough… you may only need a 'Completed' tag. Because the user understands that if something
does not have a tag, that means it's incomplete."* Corroborated by their own shipped Task list
markup, where `Completed` is plain text and only `Incomplete` gets a tag — so the invariant is
"one state gets the marker", not which one. Note the Tag page's prose and the Task list markup
disagree about which state to mark, which is itself the evidence that the choice is free.

**The value itself is a legitimate carrier.** Adobe Spectrum, under a heading reading *Don't
display multiple badges*: *"If your design requires multiple badges, consider using regular
text metadata and reserve a single badge for only the most important status, category, or
meaning instead."* Spectrum's *"regular text metadata"* is our *the value itself*.

**Colour is a carrier only under two conditions, and the first draft of this rule got both
wrong.** WCAG 1.4.1 is Level A, unchanged in wording since 2008: *"Color is not used as the
only visual means of conveying information, indicating an action, prompting a response, or
distinguishing a visual element."* The Understanding document closes the screen-reader escape
— *"This criterion requires a visible alternative to color"*, and it *"does not directly
address the needs of users with assistive technologies"*.

But it also opens one the first draft missed: *"If content is conveyed through the use of
colors that differ not only in their hue, but that also have a significant difference in
lightness, then this counts as an additional visual distinction, as long as the difference in
relative luminance between the colors leads to a contrast ratio of 3:1 or greater."*
**Lightness is the additional visual means**, at 3:1 measured between the two colours rather
than against the ground. A background inversion clears it on two counts, since it is both a
large luminance shift and a filled region where there was none.

The exception is the half worth keeping: *"if content relies on the user's ability to
accurately perceive or differentiate a particular color an additional visual indicator will be
required regardless of the contrast ratio between those colors. For example, knowing whether an
outline is green for valid or red for invalid."* So *this one is emphasised* may ride on
lightness; *this one is the error* may not, at any ratio.

Three shipped systems state it as design instruction rather than as compliance. Atlassian:
*"Don't use color alone to signify an important attribute. Instead, use clear labels and, if
relevant, a supporting icon."* Spectrum Status Light: *"Color alone is not enough to
communicate the status… Do not change the text color to match the dot."* Apple HIG: *"Avoid
relying solely on color to differentiate between objects, indicate interactivity, or
communicate essential information."*

**The required text can be terse.** WCAG's own sufficient technique G14 is satisfied by *"a
code identifying the track in text: T1 for Track 1, T2 for Track 2, and T3 for Track 3."* The
standard demands text, never a badge component.

**Prominence is the better question than presence.** Atlassian splits the two components: a
lozenge is for a state that *"affects prioritization, action, interpretation or product
understanding"*, a tag for *"descriptive metadata"*, and their Tag page says *"Don't use tags
to communicate status."* That reframes the binary as a hierarchy question and absorbs the
dilution worry without needing a rule against badges. Their dilution line: *"Don't overuse
filled icons as it reduces the impact of critical status indicators."*

**The field is not unanimous.** IBM Carbon runs the other way — *"It is recommended to use
multiple colors to denote different categories or labels"* — with no colour-alone caution in
its Tag docs at all. Material 3 makes no dilution argument anywhere and argues the opposite for
chips: *"Don't display a single chip by itself. Chips should appear in a set."* Do not present
this as settled.

### 9–13. Copy

**The rule is not fewer words.** NN/g's link-label test is the best-formed version in the
literature, and concision is *last* of its four criteria, after specific, sincere and
substantial: *"There is no maximum word count for links. They can be as long as they need to be
to achieve those other three priorities — but no longer than that."* With the example that
settles it: *"Learn more is only 2 words, but doesn't fulfill any of those goals."* Moran,
2019, `nngroup.com/articles/better-link-labels/`.

Apple states the same as an instruction: *"Check each word to be sure it needs to be there. If
you can use fewer words, do so."*

**Genericness is the measured failure mode.** Shneiderman ran five controlled experiments and
the variable that moved was specificity, not length: *"Messages with increased specificity
generated 28 percent better repair scores."* His concrete rewrite is the whole rule in one
line — *"Instead of 'INVALID DATA' in an inventory application, try 'Dress sizes range from 5
to 16.'"* CACM 25(9), 1982.

The same paper's guidelines figure settles the minimal-versus-explanatory argument by refusing
both extremes. Should not be: *"WORDY … GENERAL … CRYPTIC"*. Should be: *"BRIEF … CONSTRUCTIVE,
SPECIFIC"*. Anyone citing Shneiderman for verbose copy is misciting him.

*Verification:* the ACM DL blocks automated fetch; these strings were read from an OCR'd copy
via a Wayback `if_` replay of the publisher PDF. The study design was independently
corroborated. One human eyeball on the PDF before this is quoted in shipped documentation.

**A detail line explaining a control means the control is misnamed.** Microsoft's UX guide is
the sharpest statement of it: *"Don't map generic labels to their specific meaning with text in
the content area. Instead, use specific commit button labels."* And *"Users should be able to
understand the options by reading the button text alone."*

Apple gives the causal direction outright: *"Avoid explaining alert buttons. If your alert text
and button titles are clear, you don't need to explain what the buttons do."* Also *"Avoid
using OK as the default button title… A specific button title like 'Erase,' 'Convert,' 'Clear,'
or 'Delete' helps people understand the action they're taking."*

**Put the explanation at the field.** Three unrelated literatures converge here.
Shneiderman's *"Dress sizes range from 5 to 16"*; GOV.UK's format hint sitting under the date
field; and the Canada.ca optimisation studies, whose CRA summary explains the failure in one
line — *"people rarely followed the links."*

**A supplementary explanatory line is the one most likely to be worthless.** Measured on
exactly what an agent does: *"GPT-4 generated error messages outperformed conventional compiler error messages in
only 1 of the 6 tasks… Handwritten explanations still outperform LLM and conventional error
messages, both on objective and subjective measures."* Santos and Becker, UKICER 2024, n=106,
within-subjects, randomised. Verified verbatim from the arXiv abstract.

The dividing line is dosage rather than direction. The study that added **worked code
examples** found *"no significant effect"* (Denny, Luxton-Reilly and Carpenter, ITiCSE 2014 —
its title is the finding: *"Enhancing Syntax Error Messages Appears Ineffectual"*). The study
that added **one restated sentence and no code** reduced errors materially (Becker et al.,
*Computer Science Education* 26(2–3), 2016, ~200 students, ~50,000 errors). That is the
justify-itself rule as an empirical result: one line can pay for itself, the passage after it
does not.

*Verification:* Becker's headline percentage was read from an author manuscript via Wayback,
not at the publisher. ERIC confirms direction and design verbatim — *"the intervention group
experienced reductions in the number of overall errors, errors per student, and several
repeated error metrics."* Quote the direction, not the number.

**"Nobody reads it" is not available as an excuse.** Eye tracking, n=56: *"participants read
error messages and the difficulty of reading these messages is comparable to the difficulty of
reading source code… participants allocate a substantial portion of their total task to reading
error messages (13%–25%)."* Barik et al., ICSE 2017. The authors flag R² = 0.16 themselves.

### 14–15. Where the rules stop

**Affordance is out of scope, and this is the most important limit here.** Signifiers are the
cues that mark a thing as operable, and their cost appears only in interaction. NN/g measured
it: weak signifiers cost *"22% more time"* and *"25% more fixations"* (eye tracking, 71
participants, 9 modified page pairs, 2017). A restraint rule evaluated by looking at a static
specimen will delete them systematically — which is exactly how atelier is used. Anything you
can click is out of scope.

Norman's underlying framing: *"Forget affordances: what people need, and what design must
provide, are signifiers."* (*ACM Interactions*, 2008.)

**Helper text has a positive case and a legal floor.** GOV.UK: *"Use hint text to show
information that helps the majority of users answer the question, like how their information
will be used, or where to find it."* And when it cannot be short, the remedy is to restructure
the page rather than delete the explanation — their Question pages pattern has a section headed
*"Asking complex questions without using hint text."*

WCAG 3.3.2 is **Level A**: *"Labels or instructions are provided when content requires user
input."* A format hint earns its place by default.

IBM Carbon defaults the helper line **on**: *"Helper text is the preferred method of assisting
users because it is always visible for the user to reference without additional effort."*

**The scanning premise is partial.** Front-loading is justified by scanning behaviour, and
lower-literacy users *"don't scan text"* — *"They must read word for word"* (NN/g, 2005, n=50).
The same article warns against overshooting: cut *"unless eliminating it requires you to chop
content into unnaturally short sections, which can be even more confusing."*

**Plain is not short.** GOV.UK's evidence is that simpler wins *more* with experts, not less:
*"the more educated the person and the more specialist their knowledge, the greater their
preference for plain English."* And specialist terms are kept and explained rather than
removed: *"You just need to explain what they mean the first time you use them."*

## What we assert without support

Named here so the skill does not borrow authority it has not got.

**One badge repeated down every row of a table already filtered to that state.** This is the
sharpest example in the whole set and **no primary source addresses it.** The general dilution
rule has four sources; this specific case has none.

**That removing a helper line, subtitle, card description or caption is an improvement.**
Nothing measures it anywhere. The error-message literature is the nearest proxy and it measures
specificity, not length.

**That a control's label should name its outcome.** Every source for it — Apple, Microsoft,
GOV.UK, NN/g — is expert assertion. No controlled experiment on button-label specificity was
found. If the skill line implies evidence, it should not.

**That concision helps.** One controlled measurement exists: Morkes and Nielsen, 1997, n=51,
one tourism site, body prose rather than UI microcopy, reporting the concise condition *"58%
better"*. Twenty-nine years old and thin. The companion 2008 figure — *"users will read about
20% of the text on the average page"* — measures reading, not comprehension or task success.

## Rejected, with the reason

**Impeccable's slop half — about 36 rules.** A taste blacklist: cream palettes, italic serif
display, kicker labels, extreme radius, purple gradients. These are legitimate directions a
designer may choose, and a detector firing on them inside a round argues with the human at the
exact moment the human is choosing. Its quality half is objective and is a separate question —
line length, line height, minimum size, heading order, `opacity: 0` left at rest — of which
`atelier read` already covers roughly a third.

**A cliché list in the skill.** The `artifact-design` skill carries a good one, correctly
scoped: *"Where the user pins down a visual direction, follow it exactly… Where nothing is
specified, don't spend that freedom on one of these defaults."* It was rejected here anyway
because it is a list of **forms**, and forms date. It would be right in August 2026 and wrong
by the following summer, installed into every host repo by `init`.

Rejected from the skill, not from the record — the list itself is at the foot of this note,
under *What generated interfaces looked like in August 2026*, where the file's own first line
dates it. Refusing to write it down anywhere would not have been neutrality; it would have
left the same defaults in place unnamed.

**"Absent is the default."** Contradicted twice, by NN/g on necessary elements and by Tufte on
clutter being a failure of design. Replaced by rule 1.

**"Nothing says the same thing twice."** Retired as a justification, though its examples
survive under rules 5–8. The accessibility objection to repetition is scoped to a *hidden*
string duplicating *visible* text — null `alt`, redundant `aria-label`. Against a colour-coded
row a visible badge is not a second copy, it is the **only** copy in the accessibility tree.
The W3C guidance runs the other way: *"Rule 2: Prefer Visible Text."*

**"Minimal copy."** Replaced by rule 9. *Minimal words* and *no padding* are separable claims
and only the second is supported.

## Two things that were wrong along the way

Recorded because they are the shape of error this subject produces.

**The Canada.ca studies are not A/B tests** and none of them isolate plain-language rewriting.
Every one is a whole-prototype redesign tested against a whole live site, with different
participants in each round. Wording, navigation, structure, disclosure and in several cases a
new interactive tool all move together. The programme's own stated expectation is *"gains of
between 10 and 20 percentage points"*, which makes the 45- and 50-point swings look like large
bundles rather than typical effects. The only defensible claim from the corpus is rule 12.

**Removing content did not hurt in the one case that looked like a counterweight.** The
"starting a business" study removed links to guides, business plans and checklists, and task
success rose from 52% to 88%. A search of that corpus for a case where cutting hurt found none.

## What generated interfaces looked like in August 2026

**A dated list, and it belongs in a dated file.** These are forms rather than principles, so
they will read as period detail within a year or two — which is the argument for keeping them
here, where the first line of the file says when it was written, and out of `SKILL.md`, which
has no such disclaimer and would carry them silently into every host repo long after they
stopped being true.

The reason to write them down at all is that refusing to is not neutrality. Where the skill
says nothing, the model does not produce an unmarked design; it produces the defaults below.
Naming them is what makes them a choice rather than a groove.

Recorded from the `artifact-design` skill shipped with Claude Code, whose own scoping line is
the one to keep with them: *"Where the user pins down a visual direction, follow it exactly —
their words always win, including when they ask for one of these looks. Where nothing is
specified, don't spend that freedom on one of these defaults."*

- Warm cream (#F4F1EA) with a serif display and a terracotta accent
- Near-black with a lone acid-green or vermilion pop
- Broadsheet hairline rules with dense columns
- A purple-to-blue gradient hero on white
- Inter or Space Grotesk as the "safe" face
- Emoji as section markers
- Everything centred
- `rounded-lg` everywhere
- An accent bar or rail on rounded cards

Two of these are already in this repo's own shipped examples, which is the honest test of
whether the list describes anything real: `broadsheet` is the third with a terracotta accent
on cream, and `atmosphere` opens with an uppercase letter-spaced pill above the headline. Both
were chosen rather than defaulted into — `atmosphere`'s own `why` says *"it is the treatment
most likely to read as generic, because everyone selling calm has reached for this"* — which is
exactly the distinction the list exists to force.

`impeccable.style` ships a longer version of this as 59 detector rules. About 36 of them are
this kind of thing, and the reason they are not worth taking wholesale is in *Rejected, with
the reason* above: as prose a form list is a default, and as a check that fires it is an
argument with someone who has already decided.

## Where this would go

- **The compact rules into `templates/skill/SKILL.md`, step 2**, after *"Vary the structural
  idea"* — not into a `references/` file. `SKILL.md` line 122 says to read what the decision
  table asks for and no more, so a reference file is read conditionally, and this class of
  failure is not conditional.
- **The citations stay here.** The skill carries rules; the note carries the argument. That is
  what keeps the insert near fifteen lines instead of a hundred.
- **One line into `references/comparing.md`** for the saturated direction, which is the part
  that makes density visible to a round rather than constant across it.

## Sources worth not re-finding

Blocked or moved, so the next survey does not spend the time again. ACM DL returns 403 to
automated fetch — Wayback `if_` replay of the publisher PDF works. `blog.canada.ca` fails TLS
verification, its certificate covering only GitHub hosts; the same posts are readable at
`blog.tbs.alpha.canada.ca`. Shopify Polaris content guidance is retired and 301s to
`shopify.dev`, so the widely-cited `{verb}+{noun}` button rule has no live primary source and
should not be cited. IBM Carbon's data-visualisation accessibility page is gone. W3C's *Using
ARIA* became a Discontinued Draft in February 2026, and *"No ARIA is better than Bad ARIA"* now
lives in the APG Read Me First.

Not reached at all, and the highest-value remaining targets: Becker et al. 2019, *Compiler
Error Messages Considered Unhelpful*, which classifies error-message guidelines by evidence
tier — historical, anecdotal, empirical — and Denny et al., CHI 2021, *On Designing Programming
Error Messages for Novices: Readability and its Constituent Factors*, which by title is the most
on-point source that exists for wording.
