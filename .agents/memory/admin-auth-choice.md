---
name: Shared admin password choice
description: The store owner chose one shared password instead of individual Clerk accounts for admin access.
---

The store owner chose one fixed shared password for the admin panel only, rather than separate administrator accounts.

**Why:** The user explicitly chose this after the shared-password security and accountability tradeoffs were explained.

**How to apply:** Keep the password in Replit Secrets, never in source code. Limit this authentication method to admin routes and use server-verified sessions.
