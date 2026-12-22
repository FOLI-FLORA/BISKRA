---
name: Firebase numeric-key normalization
description: Realtime Database REST may represent numeric-key records as sparse arrays and omit null object fields.
---

Firebase Realtime Database REST can return numeric-only object keys as arrays with null placeholders, and it omits null-valued object properties. Count and iterate only non-null records, and treat absent nullable IDs like explicit `null`.

**Why:** During the store migration, sparse order and inventory keys inflated raw key counts, and a custom bouquet's omitted `productId: null` caused cancellation to try releasing product stock.

**How to apply:** Normalize order and inventory collections before API iteration; use nullish checks for optional product IDs; verify imported records by content and non-null counts rather than raw array lengths.
