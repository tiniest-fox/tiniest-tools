# One model, many views (Structurizr, LikeC4)

The architecture is modelled once; each diagram is a view onto it.

## What it is

A scenario lives in a view "without polluting the model". LikeC4's dynamic views have numbered
steps, allow `par`, `alt` and `loop`, carry Markdown notes, and can jump to another view.
Structurizr has dynamic views too. Structurizr's server costs £300–2,400 a month; LikeC4 is
MIT.

## Ideas for walkdown

- Steps with notes, branches and loops, and links to another view: one candidate for how a flow
  could drill down.
- A shared model would rule out a flow that defines its own nodes, as walkdown's does.

## What people say

- "Why would I use this over Mermaid?" —
  [HN 32880003](https://news.ycombinator.com/item?id=32880003)

## Sources

- [LikeC4: dynamic views](https://likec4.dev/dsl/views/dynamic/)
- [Structurizr: dynamic view](https://docs.structurizr.com/dsl/cookbook/dynamic-view/)
- [Structurizr pricing](https://docs.structurizr.com/server/pricing)

Structurizr's "vNext" open-core terms are unsettled: the Patreon post returned 403.
