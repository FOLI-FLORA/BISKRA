---
name: GitHub Pages with Replit API
description: The store owner chose GitHub Pages and a Replit-hosted API without a custom domain.
---

The store owner chose to serve the storefront from `https://foli-flora.github.io/BISKRA/` and host its API in Replit, without a custom domain.

**Why:** The user chose GitHub Pages for the storefront and Replit for the API, and explicitly asked to proceed without a custom domain.

**How to apply:** Use the published Replit API URL, never its development URL; allow only the GitHub Pages origin with credentialed CORS and a secure partitioned session cookie. Verify admin login in supported browsers before cutover.
