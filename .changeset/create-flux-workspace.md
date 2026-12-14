---
"@zetafield/create-flux": patch
---

In a pnpm workspace, the new site depends on `workspace:*` only when the workspace has `@zetafield/flux` in it. Before, any pnpm workspace got `workspace:*`, so installing failed in workspaces without Flux.
