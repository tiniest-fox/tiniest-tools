# CodeRabbit Change Stack

A reading order for one pull request, worked out by a model. The closest outside analogue to
walkdown.

## What it is

Announced 13 May 2026. It groups a PR into cohorts, then into layers, ordered "so foundations
come before the code that depends on them". Each layer has a summary anchored to line ranges,
and sequence, state or ER diagrams where they help. It is pitched against reading files in
alphabetical order.

## Ideas for walkdown

- Change Stack orders by dependency; walkdown orders by argument. The difference is the pitch.
- Its order is inferred, not chosen by the author, and it lives in CodeRabbit's app rather than
  in a portable file.

## What people say

No independent reaction was found. Settling it means searching HN Algolia and
r/ExperiencedDevs.

## Sources

- [Introducing Change Stack](https://www.coderabbit.ai/blog/introducing-change-stack-the-first-ai-native-code-review-interface)
- [Change Stack docs](https://docs.coderabbit.ai/change-stack)

See also [coderabbit-walkthroughs.md](coderabbit-walkthroughs.md),
[codesee-review-maps.md](codesee-review-maps.md).
