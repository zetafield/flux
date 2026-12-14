---
"@zetafield/create-flux": patch
---

The help text's examples pass `--yes` after `--`. npm reads a bare `-y` as its own flag, so the prompts still appeared.
