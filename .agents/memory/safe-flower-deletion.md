---
name: Safe flower deletion
description: Safety rule for removing flower varieties used by orders and inventory reservations.
---

Keep archive/restore as the reversible way to hide a flower. Permit permanent deletion only when no nonterminal order references the flower and no stock remains reserved.

**Why:** Order state transitions need the referenced flower record to fulfill, cancel, or release inventory safely.

**How to apply:** Before permanently deleting a flower from Firebase state, check both open order references and reserved quantity within the same state transaction.
