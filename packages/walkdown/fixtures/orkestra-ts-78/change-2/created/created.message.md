---
title: The trak opens on a question, and the plan later turns it into work
line: The step that read this first, four entries in, answered it instead of doing its own job.
---

```yaml excerpt
src: captured
where: quiet-emerald-capybara · log.jsonl line 1 · TrakCreated.description
how: The trak's opening message, as the person typed it. `Trak.description` is never edited after this.
text: "Remind me: did we add the ability for the composer to pitch a new trak?"
```

```yaml excerpt
src: captured
where: quiet-emerald-capybara · log.jsonl line 30 · AgentReturned step 4
how: The ui-prototype step's first reply, with the prompt as it was before this change.
text: |-
  No — not built. It is decided, and this trak is the one building it.

  - `handOff` appears nowhere in `src/`, `shared/` or `client/`. […]
  - `2-think-through` settled the shape: one optional `handOff` field […]

  The build is step 6. I am at step 4, the UI prototype for the hand-off card
  and the finishing gate, and have filed nothing yet.
```

```yaml excerpt
src: captured
where: quiet-emerald-capybara · log.jsonl line 31 · HumanActed, Chat
how: What the person had to type to move it on.
text: right, let's design it
```
