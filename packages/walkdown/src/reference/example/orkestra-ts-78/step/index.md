---
# A claim with supporting claims is a folder, and its index.md lists them.
context: [starting a step, composing its prompt] # optional: where in the pipeline it runs
title: The step prompt opens on its own instruction
line: The instruction moves from about 1,900 words down to line 1.
claims: [step.plan, step.lead] # step.plan.md and step.lead/, beside this file
---

```yaml flow
# The fence's second word names the figure; its body is the figure's fields, as YAML.
steps: [step.plan, step.lead] # this claim's own claims. No hops: joined in the order listed
code: # the code a step runs, by the step's name: drawn in full under its row
  step.lead:
    lines: [src/prompts/templates/step.md#1]
    key: [src/prompts/templates/step.md#1:4] # the lines a map's station shows: one to three
payload: payloads/prompt.yaml # a YAML file beside this one: the data the flow carries
```

A plain `yaml` fence, or one in any other language, is prose:

```yaml
not: a figure
```

```yaml table
columns: [surface, what this change puts there]
rows:
  - [Prompt, '`# This step` and the instruction are the first lines']
  - [UI, Nothing.]
caption: Every surface the change could reach.
```
