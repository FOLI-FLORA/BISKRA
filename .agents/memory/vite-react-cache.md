---
name: Vite React dependency cache
description: Resolve runtime React version mismatches that persist after package versions are aligned.
---

When the installed `react` and `react-dom` versions match but the browser reports an older pair, inspect the artifact's `node_modules/.vite/deps/_metadata.json`. If it still points to the old peer versions, remove only that artifact's `.vite` cache and restart its managed web workflow.

**Why:** Vite can keep optimized bundles from before a pnpm peer-version change, so the package tree looks correct while the preview still loads stale React code.

**How to apply:** Check the resolved package tree first; clear the artifact cache only when its optimizer metadata is stale, then restart and verify the preview.
