---
name: Replit preview sign-in origin
description: CSRF/CORS origin handling for the admin sign-in in preview and production.
---

Allow the exact active Replit preview origin only in development. Keep production admin requests restricted to the configured public storefront origin.

**Why:** The admin login rejects cross-site requests by origin; development previews use a different Replit host than the published GitHub Pages storefront.

**How to apply:** Pass the current development preview origin into the Replit API adapter only when `NODE_ENV` is development, and do not broaden the production Worker allowlist.
