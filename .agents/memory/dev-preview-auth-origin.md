---
name: Replit preview sign-in origin
description: CSRF/CORS origin handling for the admin sign-in in preview and production.
---

Allow the exact active Replit preview origin only in development. Keep production admin requests restricted to the configured public storefront origin.

**Why:** The admin login rejects cross-site requests by origin; development previews use a different Replit host than the published GitHub Pages storefront.

**How to apply:** Pass the current development preview origin into the Replit API adapter only when `NODE_ENV` is development, and do not broaden the production Worker allowlist.

After a successful password response, confirm the session endpoint reports `authenticated: true` before navigating to the protected admin route. Cache that confirmed session, and show an error if the browser did not establish it.

**Why:** A successful login response alone does not prove the browser retained the session cookie; a silent redirect can make login appear unresponsive.

**How to apply:** Use the session check immediately after login and make failure visible on the sign-in form.
