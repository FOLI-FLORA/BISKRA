---
name: Customer and confirmed delivery dates
description: Distinction between dates requested by customers and dates confirmed by the store.
---

Keep the customer's requested delivery date unchanged. Store the admin-confirmed delivery date separately, and use the confirmed date for order priority when set; otherwise fall back to the customer's requested date.

**Why:** The user asked to keep the existing customer-selected date while allowing the admin to choose the date delivery is promised.

**How to apply:** Admin scheduling, order display, and priority sorting must preserve both values instead of overwriting the customer's request.
