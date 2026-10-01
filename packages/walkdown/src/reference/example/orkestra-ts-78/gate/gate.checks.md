---
title: Every check the step is held to runs before the gate decides
line: The checks run in the order the step names them, and each one's exit code is kept.
---

- A check that fails does not stop the ones after it.
- Output is kept only for a check that fails.
